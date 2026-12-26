import { archiveQuery, archiveTorrents, boundedText, type ArchiveTorrent, type TorrentSearch } from "./archive-torrents";
import { contentRestriction } from "./content-restrictions.mjs";

const distributions = [
  {
    key: "ubuntu", url: "https://releases.ubuntu.com/24.04/",
    filename: /^ubuntu-24\.04(?:\.\d{1,3}){0,2}-(desktop|live-server)-amd64\.iso\.torrent$/,
  },
  {
    key: "debian", url: "https://cdimage.debian.org/debian-cd/current/amd64/bt-cd/",
    filename: /^debian-(?:edu-|mac-)?\d{1,2}(?:\.\d{1,3}){1,2}-amd64-netinst\.iso\.torrent$/,
  },
] as const;

type Distribution = typeof distributions[number];
const suffix = ".iso.torrent";
const archSource="https://archlinux.org/download/";
const archId=/^distro-archlinux-(20\d{2}\.\d{2}\.\d{2})$/;

async function archDirectory(fetcher:typeof fetch){
  const response=await fetcher(archSource,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5000),headers:{Accept:"text/html","User-Agent":"SarvNema/1.0 (+https://sarvnema.ir) metadata search"}});
  const html=await boundedText(response,512000);
  const files=new Map<string,ArchiveTorrent>();
  for(const match of html.matchAll(/href=["'](\/releng\/releases\/(20\d{2}\.\d{2}\.\d{2})\/torrent\/)["']/g)){
    const release=match[2],id="distro-archlinux-"+release;
    files.set(id,{id,title:"Arch Linux "+release,type:"software",year:Number(release.slice(0,4)),size:null,license:"Publisher",licenseUrl:archSource,sourceUrl:archSource,downloadUrl:new URL(match[1],archSource).href});
  }
  return [...files.values()];
}

// The two publisher directories contain filenames relative to a fixed path.
// Never follow links, accept arbitrary hosts, or derive URLs from a search.
async function directory(source: Distribution, fetcher: typeof fetch) {
  const response = await fetcher(source.url, {
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5_000),
    headers: { Accept: "text/html", "User-Agent": "SarvNema/1.0 (+https://sarvnema.ir) metadata search" },
  });
  const html = await boundedText(response, 256_000);
  const files = new Map<string, ArchiveTorrent>();
  for (const match of html.matchAll(/<a(?:\s+[^<>]*?)?\s+href\s*=\s*(["'])([a-z0-9.-]{1,100})\1/gi)) {
    const filename = match[2];
    if (!source.filename.test(filename)) continue;
    const base = filename.slice(0, -suffix.length);
    const id = "distro-" + base;
    const title = base.split("-").map(part => part === "amd64" ? "AMD64" : part[0].toUpperCase() + part.slice(1)).join(" ");
    files.set(id, {
      id, title, type: "software", year: null, size: null, license: "Publisher", licenseUrl: source.url,
      sourceUrl: source.url, downloadUrl: source.url + filename,
    });
  }
  return [...files.values()].sort((a, b) => source.key === "ubuntu"
    ? b.id.localeCompare(a.id, "en", { numeric: true }) : a.id.localeCompare(b.id, "en", { numeric: true }));
}

function queryWords(query: string) {
  return archiveQuery(query).replace(/اوبونتو|اوبانتو/g, "ubuntu").replace(/دبیان/g, "debian")
    .split(" ").filter(word => !["linux", "iso", "torrent", "lts", "download", "لینوکس", "تورنت", "دانلود"].includes(word));
}

export async function searchTorrents(input: TorrentSearch, fetcher: typeof fetch = fetch): Promise<ArchiveTorrent[]> {
  if ("item" in input) {
    if (!input.item.startsWith("distro-")) return archiveTorrents(input, fetcher);
    if(archId.test(input.item))return (await archDirectory(fetcher)).filter(file=>file.id===input.item);
    const source = distributions.find(value => value.filename.test(input.item.slice(7) + suffix));
    if (!source) return [];
    return (await directory(source, fetcher)).filter(file => file.id === input.item);
  }
  if (contentRestriction(input.query)) return [];
  const words = queryWords(input.query);
  const arch=words.includes("archlinux")||words.includes("arch");
  const publishers = distributions.filter(source => words.includes(source.key));
  if ((!publishers.length&&!arch) || input.type !== "all" && input.type !== "software") return archiveTorrents(input, fetcher);

  const filters = words.filter(word => !publishers.some(source => source.key === word));
  const requests = publishers.map(async source => {
    const files = await directory(source, fetcher);
    return files.filter(file => {
      const parts = archiveQuery(file.title).split(" ");
      return filters.every(word => parts.includes(word));
    });
  });
  const archRequest=arch?[archDirectory(fetcher).then(files=>files.filter(file=>words.filter(word=>!["arch","archlinux"].includes(word)).every(word=>archiveQuery(file.title).split(" ").includes(word))))]:[];
  const settled = await Promise.allSettled([...requests,...archRequest, archiveTorrents(input, fetcher)]);
  const results = settled.flatMap(result => result.status === "fulfilled" ? result.value : []);
  if (!results.length && settled.some(result => result.status === "rejected")) throw new Error("Torrent directory unavailable");
  return results;
}
