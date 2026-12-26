"""Build the local multilingual E5 index from SarvNema's catalogue metadata."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
from time import monotonic

MODEL = "Xenova/multilingual-e5-small"
REVISION = "761b726dd34fb83930e26aab4e9ac3899aa1fa78"
DIMENSION = 384
MAX_TOKENS = 160

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("data/discovery"))
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--threads", type=int, default=min(8, os.cpu_count() or 2))
    args = parser.parse_args()
    root = args.root
    documents = json.loads((root / "semantic-documents.json").read_text("utf-8-sig"))
    model = root / "semantic-model"
    rows = [[d["id"], hashlib.sha256(d["text"].encode("utf-8")).hexdigest()[:20]] for d in documents]
    vectors = np.zeros((len(rows), DIMENSION), dtype=np.int8)
    missing = list(range(len(rows)))
    manifest_path = root / "semantic-manifest.json"
    try:
        prior = json.loads(manifest_path.read_text("utf-8"))
        if prior.get("revision") == REVISION and prior.get("dimension") == DIMENSION and prior.get("maxTokens") == MAX_TOKENS:
            old = np.fromfile(root / prior["file"], dtype=np.int8).reshape(-1, DIMENSION)
            lookup = {tuple(row): i for i, row in enumerate(prior["rows"])}
            missing = []
            for i, row in enumerate(rows):
                position = lookup.get(tuple(row))
                if position is None:
                    missing.append(i)
                else:
                    vectors[i] = old[position]
    except (OSError, ValueError, KeyError):
        pass
    print(f"Documents {len(rows)}, encoding {len(missing)}, reusing {len(rows)-len(missing)}", flush=True)
    if missing:
        tokenizer = Tokenizer.from_file(str(model / "tokenizer.json"))
        tokenizer.enable_truncation(max_length=MAX_TOKENS)
        tokenizer.enable_padding(pad_id=1, pad_token="<pad>")
        options = ort.SessionOptions()
        options.intra_op_num_threads = args.threads
        options.inter_op_num_threads = 1
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        session = ort.InferenceSession(str(model / "onnx/model_quantized.onnx"), sess_options=options, providers=["CPUExecutionProvider"])
        input_names = {x.name for x in session.get_inputs()}
        # Group similar lengths to avoid wasting inference on padding.
        missing.sort(key=lambda i: len(documents[i]["text"]))
        start = monotonic()
        for offset in range(0, len(missing), args.batch):
            indices = missing[offset:offset+args.batch]
            encoded = tokenizer.encode_batch([documents[i]["text"] for i in indices])
            ids = np.asarray([i.ids for i in encoded], dtype=np.int64)
            mask = np.asarray([i.attention_mask for i in encoded], dtype=np.int64)
            feeds = {"input_ids": ids, "attention_mask": mask}
            if "token_type_ids" in input_names:
                feeds["token_type_ids"] = np.asarray([i.type_ids for i in encoded], dtype=np.int64)
            hidden = session.run(None, feeds)[0]
            embedding = (hidden * mask[:, :, None]).sum(1) / mask.sum(1, keepdims=True)
            embedding /= np.maximum(np.linalg.norm(embedding, axis=1, keepdims=True), 1e-12)
            vectors[indices] = np.clip(np.rint(embedding * 127), -127, 127).astype(np.int8)
            done = min(offset+args.batch, len(missing))
            if offset == 0 or done == len(missing) or offset % (args.batch * 25) == 0:
                print(f"{done}/{len(missing)} encoded in {monotonic()-start:.1f}s", flush=True)
    generation = hashlib.sha256(json.dumps(rows, separators=(",",":")).encode()).hexdigest()[:16]
    filename = f"semantic-vectors-{generation}.i8"
    temporary = root / (filename + ".tmp")
    vectors.tofile(temporary)
    os.replace(temporary, root / filename)
    manifest = {"version":1,"model":MODEL,"revision":REVISION,"dimension":DIMENSION,"maxTokens":MAX_TOKENS,"file":filename,"rows":rows}
    temporary_manifest = root / "semantic-manifest.json.tmp"
    temporary_manifest.write_text(json.dumps(manifest, separators=(",",":")), encoding="utf-8")
    os.replace(temporary_manifest, manifest_path)
    print(f"Indexed {len(rows)} titles, {vectors.nbytes} bytes, {filename}", flush=True)

if __name__ == "__main__":
    main()
