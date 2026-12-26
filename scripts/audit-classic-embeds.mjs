// node scripts/audit-classic-embeds.mjs [--refresh | --offline]
// Reuses the catalogue's curated references and the metadata-only YouTube
// probe. An oEmbed response cannot verify playback, duration or download rights.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { tsImport } from "tsx/esm/api";
import { contentRestriction } from "../lib/content-restrictions.mjs";
import { probeYouTubeMetadata, youtubeNetworkState } from "./youtube-source-audit-lib.mjs";

const output = ".media-cache/classic-embeds";
const json = async file => JSON.parse(await readFile(file, "utf8"));
const validId = id => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id);
const aliases = new Map([
  ["old-iranian-1353043", "old-iranian-1353042"], // The Traveler, two catalogue entries
  ["old-iranian-1357033", "tt0077296"], // Caravans, canonical source ID
]);

export async function classicInventory() {
  const { enrichOldIranianFilm } = await tsImport("../lib/old-iranian-media.ts", import.meta.url);
  const root = process.env.VOD_DATA_DIR || "public/data";
  const index = await json(path.join(root, "vod-old-iranian.json"));
  const alternatives = new Map((await json("lib/data/classic-film-sources.json")).map(row =>
    [row.id, row.files?.length ? "file" : "publisher"]));
  const films = new Map();
  for (const card of index.items) {
    if (!/^old-iranian-\d+$/.test(card.id)) continue;
    let raw;
    try { raw = await json(path.join(root, "titles", card.id + ".json")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    const film = enrichOldIranianFilm(raw || card);
    if (contentRestriction(film)) continue;
    const id = aliases.get(card.id) || card.id;
    const row = films.get(id) || { id, catalogIds: [], title: film.title, titleFa: film.persianTitle || null,
      alternative: alternatives.get(id) || null, videoIds: [] };
    row.catalogIds.push(card.id);
    for (const video of film.youtubeVideos || []) {
      if (validId(video.videoId) && !contentRestriction(video) && !row.videoIds.includes(video.videoId)) {
        row.videoIds.push(video.videoId);
      }
    }
    films.set(id, row);
  }
  // Give the titles with no reviewed alternative first access to the request budget.
  return [...films.values()].sort((a, b) => Number(!!a.alternative) - Number(!!b.alternative));
}

function fresh(check) {
  const age = Date.now() - Date.parse(check?.checkedAt);
  const ttl = check?.state === "metadata-visible" ? 7 * 86400_000 : check?.status === 404 ? 86400_000 : 600_000;
  return age >= 0 && age < ttl && check.status !== 429;
}

async function save(file, value) {
  const temp = file + "." + process.pid + ".tmp";
  await writeFile(temp, JSON.stringify(value, null, 2) + "\n");
  await rename(temp, file);
}

export async function inspectMetadata(ids, { cacheDir, network, refresh = false, probe = probeYouTubeMetadata }) {
  const checks = new Map(), queue = [];
  const file = id => path.join(cacheDir, Buffer.from(id).toString("hex") + ".json");
  await mkdir(cacheDir, { recursive: true });
  for (const id of new Set(ids.filter(validId))) {
    const saved = refresh ? null : await json(file(id)).catch(() => null);
    if (saved?.videoId === id && fresh(saved)) checks.set(id, saved);
    else queue.push(id);
  }
  const cached = checks.size;
  let next = 0, nextStart = 0, errors = 0, stopped = network !== "public-dns" ? network : null;
  async function worker() {
    while (!stopped && next < queue.length) {
      const videoId = queue[next++];
      const start = Math.max(nextStart, Date.now());
      nextStart = start + 225;
      await sleep(Math.max(0, start - Date.now()));
      if (stopped) return;
      const check = { videoId, ...await probe(videoId), checkedAt: new Date().toISOString() };
      errors = check.state === "network-unverified" || check.status >= 500 ? errors + 1 : 0;
      if (check.status === 429) stopped = "rate-limited";
      if (errors >= 10) stopped = "network-unverified";
      checks.set(videoId, check);
      await save(file(videoId), check);
      if ((checks.size - cached) % 50 === 0) console.log(JSON.stringify({ checked: checks.size, pending: queue.length - next }));
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return { checks, cached, stopped };
}

export function summarize(films, checks) {
  const status = ids => !ids.length ? "no-reference" :
    ids.some(id => checks.get(id)?.state === "metadata-visible") ? "metadata-visible" :
    ids.every(id => checks.has(id)) ? "metadata-unverified" : "unchecked";
  const rows = films.map(film => ({ ...film, status: status(film.videoIds) }));
  const references = new Map(), responses = {};
  for (const film of films) for (const id of film.videoIds) {
    if (!references.has(id)) references.set(id, []);
    references.get(id).push(film.id);
  }
  const sharedReferences = [...references].filter(([, filmIds]) => filmIds.length > 1)
    .map(([videoId, filmIds]) => ({ videoId, filmIds, title: checks.get(videoId)?.title || null }));
  for (const check of checks.values()) {
    const key = check.status ? "http-" + check.status : check.state;
    responses[key] = (responses[key] || 0) + 1;
  }
  const count = items => Object.fromEntries(["metadata-visible", "metadata-unverified", "unchecked", "no-reference"]
    .map(state => [state, items.filter(row => row.status === state).length]));
  const noAlternative = rows.filter(row => !row.alternative);
  return { summary: { titles: rows.length, byTitle: count(rows), withoutAlternative: noAlternative.length,
    withoutAlternativeByTitle: count(noAlternative), uniqueVideoIds: references.size, sharedVideoIds: sharedReferences.length, responses,
    checked: checks.size, visibleVideoIds: [...checks.values()].filter(row => row.state === "metadata-visible").length },
    films: rows, sharedReferences, checks: Object.fromEntries(checks) };
}

async function main() {
  const films = await classicInventory();
  const network = process.argv.includes("--offline") ? "offline" : (await youtubeNetworkState()).state;
  const ids = films.flatMap(row => row.videoIds);
  console.log(JSON.stringify({ titles: films.length, videos: new Set(ids).size, network }));
  const { checks, cached, stopped } = await inspectMetadata(ids, { cacheDir: path.join(output, "cache"),
    network, refresh: network === "public-dns" && process.argv.includes("--refresh") });
  const report = { checkedAt: new Date().toISOString(), scope: "YouTube oEmbed metadata only. Playback and downloads unverified.",
    network, cached, stopped, ...summarize(films, checks) };
  await save(path.join(output, "report.json"), report);
  console.log(JSON.stringify({ ...report.summary, cached, stopped, output }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error("Classic metadata audit failed. Check the local catalog and cache paths."); process.exitCode = 1; });
}
