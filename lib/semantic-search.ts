import { Worker } from "node:worker_threads";
import { existsSync } from "node:fs";
import path from "node:path";
import { TtlLruCache } from "./runtime-cache";

export type SemanticHit = { id: string; score: number };
type Job = { resolve: (hits: SemanticHit[]) => void; timer: ReturnType<typeof setTimeout> };
const root = path.resolve(process.env.VOD_SEMANTIC_DIR || "data/discovery");
const cache = new TtlLruCache<string, SemanticHit[]>(400, 10 * 60_000);
const pending = new Map<number, Job>();
let worker: Worker | undefined;
let serial = 0;
let idle: ReturnType<typeof setTimeout> | undefined;

export function semanticSearchAvailable() {
  return existsSync(path.join(root, "semantic-manifest.json")) && existsSync(path.join(root, "semantic-model", "onnx", "model_quantized.onnx"));
}
function stop(current: Worker) {
  if (worker !== current) return;
  worker = undefined;
  clearTimeout(idle);
  for (const job of pending.values()) { clearTimeout(job.timer); job.resolve([]); }
  pending.clear();
  void current.terminate().catch(() => undefined);
}
function idleAfter(current: Worker) {
  clearTimeout(idle);
  if (!pending.size) { idle = setTimeout(() => stop(current), 45_000); idle.unref(); }
}
function start() {
  if (worker) return worker;
  const current = new Worker(path.resolve("scripts/semantic-search-worker.mjs"), {workerData:{root}});
  current.on("message", ({id,hits}:{id:number;hits:SemanticHit[]}) => {
    const job = pending.get(id);
    if (job) {
      pending.delete(id); clearTimeout(job.timer);
      job.resolve(Array.isArray(hits) ? hits : []);
    }
    idleAfter(current);
  });
  current.on("error", () => stop(current));
  current.on("exit", () => stop(current));
  current.unref();
  return worker = current;
}

export async function searchSemantic(query: string): Promise<SemanticHit[]> {
  const key = query.trim().slice(0, 160);
  if (!key || !semanticSearchAvailable()) return [];
  const previous = cache.get(key);
  if (previous) return previous;
  // The model's WASM heap and native allocations are outside V8's JS heap.
  // Leave production enough room for streaming and the large catalogue caches.
  const reserve=(worker?300:900)*1024*1024;
  const limit=process.constrainedMemory?.()||0;
  const available=process.availableMemory?.();
  if((limit&&process.memoryUsage.rss()+reserve>limit)||(available!==undefined&&available<reserve)){
    if(worker&&!pending.size)stop(worker);
    return [];
  }
  if (pending.size >= 3) return [];
  try {
    const current = start(), id = ++serial;
    clearTimeout(idle);
    const hits = await new Promise<SemanticHit[]>(resolve => {
      const timer = setTimeout(() => stop(current), 25000);
      pending.set(id, {resolve,timer});
      current.postMessage({id,query:key});
    });
    if (hits.length) cache.set(key,hits);
    return hits;
  } catch { return []; }
}
