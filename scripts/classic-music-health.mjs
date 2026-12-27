import { setTimeout as delay } from "node:timers/promises";
import { auditUrl, checkMetadata } from "./audit-catalog-endpoints.mjs";

const publishers = new Map([
  ["dl5.download1music.ir", "download1music"],
  ["dl.sevilmusics.com", "sevilmusics"],
  ["dl.aftabmusic.com", "aftabmusic"],
  ["dl.mehrdl.top", "musics-mehr"],
  ["dl.music-irani.com", "musics-mehr"],
]);
const missing = new Set(["HTTP-404", "HTTP-410"]);

// A WordPress listing can outlive its music file. Check only known publishers,
// one HEAD at a time per host. Keep previous decisions through outages.
export async function reviewClassicMusic(tracks, previous, {
  inspect = checkMetadata, wait = delay, deadline = Date.now() + 180_000,
} = {}) {
  const prior = new Map(previous.flatMap(t => t.sources.map(s => [s.url, s])));
  const stats = { checked: 0, confirmed: 0, missing: 0, inconclusive: 0, skipped: 0 };
  const queues = new Map();
  for (const track of tracks) for (const source of track.sources) {
    const old = prior.get(source.url);
    if (old?.available !== undefined) source.available = old.available;
    if (old?.checkedAt) source.checkedAt = old.checkedAt;
    const url = auditUrl(source.url);
    if (!url || !publishers.has(url.hostname) || publishers.get(url.hostname) !== source.provider ||
        !/\.(mp3|m4a|aac|flac)$/i.test(url.pathname)) {
      stats.skipped++;
      continue;
    }
    const queue = queues.get(url.hostname) ?? [];
    queue.push({ source, url });
    queues.set(url.hostname, queue);
  }
  await Promise.all([...queues.values()].map(async queue => {
    let consecutiveFailures = 0;
    for (const [i, { source, url }] of queue.entries()) {
      if (i) await wait(450);
      if (consecutiveFailures >= 3 || Date.now() >= deadline) {
        stats.skipped += queue.length - i;
        break;
      }
      let result = await inspect(url);
      stats.checked++;
      if (missing.has(result)) {
        await wait(1_000);
        result = Date.now() < deadline ? await inspect(url) : "deferred";
      }
      if (result === "media-headers") {
        source.available = true;
        source.checkedAt = new Date().toISOString();
        stats.confirmed++;
        consecutiveFailures = 0;
      } else if (missing.has(result)) {
        source.available = false;
        source.checkedAt = new Date().toISOString();
        stats.missing++;
        consecutiveFailures = 0;
      } else {
        stats.inconclusive++;
        if (result === "HTTP-429" || result === "unroutable") consecutiveFailures = 3;
        else if (result === "network-error" || result === "timeout" || result.startsWith("HTTP-5")) consecutiveFailures++;
        else consecutiveFailures = 0;
      }
    }
  }));
  return stats;
}
