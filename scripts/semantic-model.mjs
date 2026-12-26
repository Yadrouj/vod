import { readFile } from "node:fs/promises";
import path from "node:path";
import { Tokenizer } from "@huggingface/tokenizers";
import * as ort from "onnxruntime-web/wasm";

export const MODEL_REVISION = "761b726dd34fb83930e26aab4e9ac3899aa1fa78";
export const DIMENSION = 384;
export const MAX_TOKENS = 160;

export async function createSemanticModel(root) {
  const modelPath = path.join(root, "semantic-model");
  const [tokenizer, config] = await Promise.all([
    readFile(path.join(modelPath, "tokenizer.json"), "utf8").then(JSON.parse),
    readFile(path.join(modelPath, "tokenizer_config.json"), "utf8").then(JSON.parse),
  ]);
  const encoder = new Tokenizer(tokenizer, config);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  const session = await ort.InferenceSession.create(await readFile(path.join(modelPath, "onnx/model_quantized.onnx")), {
    executionProviders: ["wasm"], graphOptimizationLevel: "all",
  });
  async function embed(text) {
    const encoded = encoder.encode(text, { add_special_tokens: true });
    const ids = Array.from(encoded.ids);
    if (ids.length > MAX_TOKENS) ids.splice(MAX_TOKENS - 1, ids.length - MAX_TOKENS + 1, ids.at(-1));
    if (!ids.length) throw Error("Empty model input");
    const shape = [1, ids.length];
    const feeds = {
      input_ids: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), shape),
      attention_mask: new ort.Tensor("int64", new BigInt64Array(ids.length).fill(1n), shape),
    };
    if (session.inputNames.includes("token_type_ids")) feeds.token_type_ids = new ort.Tensor("int64", new BigInt64Array(ids.length), shape);
    const outputs = await session.run(feeds);
    const output = outputs.last_hidden_state ?? outputs[session.outputNames[0]];
    const pooled = new Float32Array(DIMENSION);
    const values = output.data;
    if (values.length !== ids.length * DIMENSION) throw Error("Unexpected semantic vector size");
    for (let token = 0; token < ids.length; token++) {
      for (let d = 0; d < DIMENSION; d++) pooled[d] += values[token * DIMENSION + d];
    }
    let norm = 0;
    for (const value of pooled) norm += value * value;
    norm = Math.sqrt(norm);
    if (!Number.isFinite(norm) || norm <= 0) throw Error("Invalid semantic vector");
    for (let i = 0; i < DIMENSION; i++) pooled[i] /= norm;
    for (const value of Object.values(outputs)) value.dispose();
    return pooled;
  }
  return { embed, close: () => session.release() };
}
