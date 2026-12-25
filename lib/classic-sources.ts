import verified from "./data/classic-film-sources.json";
import { aparatPlayer } from "./publisher-player";
import type { VodItem, VodLink } from "./types";
import { contentRestriction } from "./content-restrictions.mjs";

export const classicSources = verified.filter(row => !contentRestriction({title:row.en, persianTitle:row.fa}));
const byId = new Map(classicSources.map(row=>[row.id,row]));
export const classicSource = (id:string) => byId.get(id);

export function applyClassicSource(item: VodItem): VodItem {
  const row = byId.get(item.imdbCode) ?? byId.get(item.id);
  if (!row) return item;
  if (row.aparat && row.checkedAt) {
    const player = aparatPlayer(row.aparat);
    return player && player.sourceUrl === row.source ? {
      ...item, publisherName:"Aparat", publisherSourceUrl:row.source,
      publisherPlayer:{ ...player, checkedAt:row.checkedAt },
    } : item;
  }
  const existing = new Set(item.links.map(link => link.url));
  const files: VodLink[] = [];
  for (const file of row.files) {
    const commons = file.url.startsWith("https://upload.wikimedia.org/wikipedia/commons/");
    if (existing.has(file.url) || !(commons ? file.url.endsWith(".webm") :
        /^https:\/\/archive\.org\/download\/the-lovers-wind-(?:persian|english)\/[^/?#]+\.mp4$/.test(file.url))) continue;
    const provider = commons ? "Wikimedia Commons" : "Internet Archive";
    const quality = file.height ? file.height+"p" : null;
    files.push({
      label: [provider,quality, file.lang === "fa" ? "فارسی" : "English"].filter(Boolean).join(" · "),
      sourceUrl: "source" in file ? file.source : row.source, sourceHost: new URL(file.url).hostname, verifiedAt:file.checkedAt,
      url:file.url, group:provider, quality, release: commons ? "WebM" : "MP4",
      size: Math.round(file.bytes / 1048576) + " MB",
    });
  }
  if (!files.length) return item;
  return { ...item, links:[...files, ...item.links], publisherName:files[0].group, publisherSourceUrl:row.source };
}
