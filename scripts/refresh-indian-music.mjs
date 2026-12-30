import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { writeJsonAtomic } from "./atomic-json.mjs";

// Reviewed selections from the India storefront. Keep translated names keyed
// by recording so different film versions cannot inherit one another's credit.
const selections = [
  [6849017264, "ودینگ بارات مشاپ", "वेडिंग बारात मैशअप"],
  [6852311665, "نا جانه کیون", "ना जाने क्यूँ"],
  [6852432480, "دنیای کاکا، انور مالک", "Kaaka"],
  [6851731237, "تیرادهی", "Gladiators"],
  [6851410192, "کاری کاری بدرا", "कारी कारी बदरा"],
  [6850747986, "آنداما چانداما", "Dada"],
  [6849118466, "رایز سانگ", "Slum Dog 33 Temple Road"],
  [6849017385, "پارتی سال نو ۲۰۲۶", "New Year Party"],
  [6850495939, "تامله دامن", "थाम ले दामन"],
  [6850495940, "او داتا ره", "ओ दाता रे"],
  [6850304203, "تو میل جایه", "तू मिल जाए"],
  [6850304205, "تره بینا پیا", "तेरे बिना पिया"],
  [6850304207, "کرو سواگت", "करो स्वागत"],
  [6850304209, "دی کال هیم کینگ", "They Call Him King"],
  [6850304206, "فامباد", "Phambad"],
  [6849017657, "رون جون", "रुनझुन"],
  [6847462332, "عشق نچاوه، تکنو میکس", "इश्क नचावे"],
  [6846029233, "جلوه‌گر", "जलवागर"],
  [6845893519, "یتو", "Moonwalk"],
  [6844573446, "اچهی اچهی", "अच्छी अच्छी"],
  [6844527298, "نامامی گنگه", "नमामि गंगे"],
  [6840304154, "جیمیکی", "ஜிமிக்கி"],
  [6836760847, "تری مری", "ਤੇਰੀ ਮੇਰੀ"],
  [6841286267, "کوتو کوتو", "కొట్టు కొట్టు"],
];

export function releaseMetadata(song, [id, persianTitle, alias]) {
  if (song?.kind !== "song" || song.trackId !== id || !song.trackName?.trim() || !song.artistName?.trim()
      || !song.collectionName?.trim() || !Number.isFinite(Date.parse(song.releaseDate))) {
    throw new Error("Missing song metadata for " + id);
  }
  const source = new URL(song.trackViewUrl);
  if (source.origin !== "https://music.apple.com" || !/^\/in\/album\/[^/]+\/\d+$/.test(source.pathname)
      || source.searchParams.get("i") !== String(id) || source.username || source.password) {
    throw new Error("Invalid Apple Music page for " + id);
  }
  const artUrl = song.artworkUrl100.replace(/\/100x100bb\.jpg$/, "/250x250bb.jpg");
  if (!/^https:\/\/is\d+-ssl\.mzstatic\.com\/image\/thumb\/Music\d+\/[^?#]+\/250x250bb\.jpg$/.test(artUrl)) {
    throw new Error("Unexpected cover URL for " + id);
  }
  const title = song.trackName.replace(/\s*\(From ".*"\)$/u, "").trim();
  const album = song.collectionName.replace(/ - Single$/, "").trim();
  const key = createHash("sha256").update(artUrl).digest("hex").slice(0, 16);
  return {
    appleId: id, title, persianTitle, artist: song.artistName, publishedAt: song.releaseDate,
    aliases: [...new Set([alias, album, song.primaryGenreName].filter(value => value && value !== title))],
    artwork: {
      path: "/media/music-india/apple-" + key + ".webp",
      sourceUrl: source.origin + source.pathname + "?i=" + id,
      artist: song.artistName, album, credit: "Apple Music", artUrl, width: 250, height: 250,
    },
  };
}

async function request(url) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error("Apple Music returned " + response.status + " for " + url);
  return response;
}

async function ensureCover(artwork) {
  const file = path.join("public", artwork.path);
  const previous = await readFile(file).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (previous?.length) return;
  const response = await request(artwork.artUrl);
  if (response.headers.get("content-type")?.split(";")[0] !== "image/jpeg") {
    throw new Error("Invalid album artwork for " + artwork.sourceUrl);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 4 || bytes.readUInt16BE() !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) {
    throw new Error("Incomplete album artwork for " + artwork.sourceUrl);
  }
  const temporary = file + "." + process.pid + ".tmp";
  const { default: sharp } = await import("sharp");
  const { data, info } = await sharp(bytes).webp({ lossless: true }).toBuffer({ resolveWithObject: true });
  if (info.width !== artwork.width || info.height !== artwork.height) throw new Error("Unexpected cover dimensions");
  await writeFile(temporary, data);
  await rename(temporary, file);
}

async function main() {
  const ids = selections.map(([id]) => id).join(",");
  const response = await request("https://itunes.apple.com/lookup?country=in&id=" + ids + "&entity=song");
  const { results } = await response.json();
  const songs = new Map(results.map(song => [song.trackId, song]));
  const tracks = selections.map(selection => releaseMetadata(songs.get(selection[0]), selection));
  tracks.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const covers = [...new Map(tracks.map(track => [track.artwork.path, track.artwork])).values()];
  await mkdir("public/media/music-india", { recursive: true });
  for (let i = 0; i < covers.length; i += 4) {
    await Promise.all(covers.slice(i, i + 4).map(ensureCover));
  }

  const file = "lib/data/indian-releases.json";
  const previous = await readFile(file, "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (!previous || JSON.stringify(JSON.parse(previous).tracks) !== JSON.stringify(tracks)) {
    await writeJsonAtomic(file, { updatedAt: new Date().toISOString(), tracks });
  }
  console.log(JSON.stringify({ file, tracks: tracks.length, covers: covers.length }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
