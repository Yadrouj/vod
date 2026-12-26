import { parentPort, workerData } from "node:worker_threads";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { createSemanticModel, DIMENSION, MODEL_REVISION } from "./semantic-model.mjs";

const root = workerData.root;
const manifestPath = path.join(root, "semantic-manifest.json");
let current;
let model;
let lastCheck = 0;
async function index() {
  if (current && Date.now() - lastCheck < 30000) return current;
  const info = await stat(manifestPath);
  lastCheck = Date.now();
  if (current?.mtime === info.mtimeMs) return current;
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (manifest.version !== 1 || manifest.revision !== MODEL_REVISION || manifest.dimension !== DIMENSION ||
      !/^semantic-vectors-[a-f0-9]{16}\.i8$/.test(manifest.file) || !Array.isArray(manifest.rows) ||
      manifest.rows.length > 150000) throw Error("Invalid semantic index");
  const data = await readFile(path.join(root, manifest.file));
  if (data.length !== manifest.rows.length * DIMENSION) throw Error("Incomplete semantic index");
  current = {
    mtime: info.mtimeMs, ids: manifest.rows.map(row => row[0]),
    vectors: new Int8Array(data.buffer, data.byteOffset, data.byteLength),
  };
  return current;
}
async function search(query) {
  const snapshot = await index();
  model ||= await createSemanticModel(root);
  const vector = await model.embed("query: " + query);
  const top = [];
  for (let i = 0; i < snapshot.ids.length; i++) {
    let score = 0;
    const offset = i * DIMENSION;
    for (let d = 0; d < DIMENSION; d++) score += vector[d] * snapshot.vectors[offset + d];
    score /= 127;
    top.push({ id: snapshot.ids[i], score });
  }
  return top.sort((a,b)=>b.score-a.score).slice(0,600);
}
// Limit inference to one active query; the main process caps the pending queue.
let chain = Promise.resolve();
parentPort.on("message", ({ id, query }) => {
  chain = chain.then(async () => {
    try { parentPort.postMessage({ id, hits: await search(query) }); }
    catch { parentPort.postMessage({ id, hits: [] }); }
  });
});
