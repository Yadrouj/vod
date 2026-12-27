// Inspect every stored link, then sample each host with HEAD only. This
// distinguishes a good URL from a reachable host without fetching media.
import http from "node:http";
import https from "node:https";
import { lookup } from "node:dns/promises";
import { opendir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { publicIPv4 } from "./telegram-file-delivery.mjs";

export function auditUrl(raw) {
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol) || url.port || url.username || url.password ||
        !url.hostname.includes(".") || !/^[a-z0-9.-]+[.][a-z]{2,}$/i.test(url.hostname)) return;
    return url;
  } catch { return; }
}

export async function checkMetadata(url, resolve = lookup, transport = url.protocol === "https:" ? https : http) {
  try {
    const addresses = await resolve(url.hostname, { family: 4, all: true });
    if (!addresses.length || addresses.some(({address}) => !publicIPv4(address))) return "unroutable";
    return await new Promise((done, fail) => {
      const request = transport.request(url, {
        method: "HEAD", signal: AbortSignal.timeout(7000), agent: false,
        headers: { "User-Agent": "SarvNema catalogue health check/1.0" },
        lookup: (_, opts, callback) => opts?.all ? callback(null, [addresses[0]]) : callback(null, addresses[0].address, 4),
      }, response => {
        const code = response.statusCode;
        const type = String(response.headers["content-type"] || "").split(";")[0].toLowerCase();
        response.destroy();
        // Do not follow redirects or retry with a GET, including for HTTP 405.
        if (code >= 200 && code < 300) {
          if (type.startsWith("text/") || type.includes("json")) return done("non-media");
          if (/^(video|audio)\//.test(type) || type === "application/octet-stream") return done("media-headers");
          return done("unknown-type");
        }
        done(code >= 300 && code < 400 ? "redirect" : "HTTP-" + code);
      });
      request.on("error", fail);
      request.end();
    });
  } catch (e) {
    return e?.name === "AbortError" ? "timeout" : "network-error";
  }
}

async function audit(directory, kind, size) {
  const hosts = new Map();
  let records = 0, links = 0, invalid = 0, noLinks = 0;
  function inspect(items) {
    records++;
    if (!items?.length) noLinks++;
    for (const item of items || []) {
      links++;
      const url = auditUrl(item.url);
      if (!url) { invalid++; continue; }
      const entry = hosts.get(url.hostname) || { host: url.hostname, links: 0, sample: [] };
      // Reservoir sampling keeps memory bounded even for large providers.
      entry.links++;
      const slot = entry.links <= size ? entry.links - 1 : Math.floor(Math.random() * entry.links);
      if (slot < size) entry.sample[slot] = url;
      hosts.set(url.hostname, entry);
    }
  }
  if (kind === "music") {
    const music = JSON.parse(await readFile(join(directory, "music-index.json"), "utf8"));
    for (const row of music.tracks) inspect(row.sources);
  } else {
    const dir = await opendir(join(directory,"titles"));
    for await (const file of dir) if (file.isFile() && file.name.endsWith(".json")) {
      inspect(JSON.parse(await readFile(join(directory, "titles", file.name), "utf8")).links);
    }
  }
  const work = [...hosts.values()].sort((a,b) => b.links - a.links);
  const results = [];
  let cursor = 0;
  async function worker() {
    while (cursor < work.length) {
      const {host, links, sample} = work[cursor++];
      const checks = {};
      for (const url of sample) {
        const state = await checkMetadata(url);
        checks[state] = (checks[state] || 0) + 1;
        if (state === "HTTP-429" || state === "unroutable") break;
      }
      results.push({host, links, checks});
    }
  }
  await Promise.all(Array.from({length: 5}, worker));
  return { kind, records, links, invalid, noLinks, hosts: results.sort((a,b) => b.links - a.links) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = process.env.VOD_DATA_DIR || "public/data";
  const sampleSize = Math.min(10, Math.max(1, Math.floor(Number(process.env.LINK_AUDIT_SAMPLES) || 3)));
  const video = await audit(directory, "video", sampleSize);
  const music = await audit(directory, "music", sampleSize);
  console.log(JSON.stringify({ checkedAt: new Date().toISOString(), sampleSize, video, music }, null, 2));
}
