import { writeFile } from "node:fs/promises";
import { findMusicTrack, loadMusicIndex } from "../lib/music";

// Editorial order: familiar classics, Yalda and Shab-e Chelleh songs, DJ sets.
// The IDs refer to the current SarvNema archive, not external search URLs.
const ids = [
  "remiixbaz-fdd5b6625a6526", "remiixbaz-9eb350624baeaf", "roz-05d8478674520e",
  "roz-b1dcb40be09972", "roz-a2cf435afaaabb", "roz-5eb93a380cc1b6",
  "roz-5f52e8e18ffbfb", "roz-0d8ccbde01ea66",
  "roz-1af3e9c5fae1e9", "classic-e3934b09b0e890", "roz-34b3c3b8cf9760",
  "roz-fd7ea6fe276f79", "roz-be1d89ffbf0151", "roz-1a81d94857ed41", "roz-c26460f3f9cf0e",
  "roz-96509c959ca8f2", "roz-159ee9ac2f9ace", "roz-ba200674b7f0b2", "roz-95b5b0affeeae4",
  "roz-bc5bcf3ed7558c", "roz-cc1d7520bcdd38", "roz-7651d80b5c1722", "roz-80afe301585a32",
  "roz-25b006878c8690", "roz-a7ae268cdd28bc", "roz-ddf094c991b186", "roz-79ccc5a393ee52",
  "roz-7b6b7419168c2c", "roz-39c93420c01d62", "roz-969d3cc777042c", "roz-fb2ee1866afb9e",
  "roz-96c2bf51ddda4c", "roz-68eb5682f8de88", "roz-094fc02ff0f5cc", "roz-28248a739ed09b",
  "roz-e3b34f76790c72", "roz-635feb4bf2764e", "roz-2b802b66bd8fe0", "roz-672b169b22af4e",
  "roz-6c83b22fb42719", "roz-fde2a9133608e3", "roz-7cf5c618fe33de", "roz-c432ffb8c92325",
  "roz-c40225159b5839", "roz-24cafe75523032", "roz-299fd565c50e9b", "roz-3a117459481c95",
  "roz-23deb5b81f2a3a", "roz-4dd75f6dbff777", "roz-c479f304a0b483", "roz-50bc8e117e601a",
  "roz-a1a063300f2a98", "roz-d3b8dd0189dff3", "roz-e7f78e80e0f00d", "roz-de47bd17d27837",
  "musicfa-57457364393ffc", "musicfa-58755dd78d1460", "musicfa-b44d92c705c2b3", "musicfa-7846f4b8f17def",
  "musicfa-5f49ec66b1e4ca",
];

async function main() {
  const catalog = await loadMusicIndex();
  const tracks = new Map();
  for (const id of ids) {
    const track = findMusicTrack(catalog, id);
    if (!track) { console.warn("Missing:", id); continue; }
    const sources = track.sources.filter(source =>
      source.available !== false && source.playback !== false &&
      source.url.startsWith("https://") &&
      (source.kind === "stream" || /\.(?:mp3|m4a|aac|ogg|opus|flac|wav)(?=$|[?#])/i.test(source.url)),
    );
    if (sources.length) tracks.set(track.id, { ...track, sources, description: null });
    else console.warn("No playable audio:", id);
  }
  if (tracks.size < 50) throw new Error(`Only ${tracks.size} distinct playable tracks`);
  const result = `[\n${[...tracks.values()].map(track => JSON.stringify(track)).join(",\n")}\n]\n`;
  await writeFile("lib/data/yalda-tracks.json", result);
  console.log(`Built the Yalda collection with ${tracks.size} tracks`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
