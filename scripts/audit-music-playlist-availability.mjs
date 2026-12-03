// Offline reference and declared-source audit; does not probe remote media.
import { hasPlayablePlaylistSource, loadMoodPlaylists, loadMoodTracks } from "../lib/mood-playlists.ts";
import { loadMusicIndex, normalizeMusicTrack } from "../lib/music.ts";

const [catalog, moodTracks, { playlists }] = await Promise.all([
  loadMusicIndex(), loadMoodTracks(), loadMoodPlaylists(),
]);
const catalogById = new Map(catalog.tracks.map(track => [track.id, track]));
const aliases = new Map();
for (const track of catalog.tracks) for (const id of track.idAliases ?? []) {
  aliases.set(id, aliases.has(id) && aliases.get(id) !== track ? null : track);
}
const moodById = new Map(moodTracks.map(track => [track.id, track]));
const counts = { playlists: playlists.length, references: 0, missing: 0, catalogReplacements: 0, withoutPlayableSource: 0 };
const examples = [];
const playable = track => hasPlayablePlaylistSource(normalizeMusicTrack(track));
for (const playlist of playlists) for (const id of playlist.trackIds) {
  counts.references++;
  const selected = (playlist.selection === "library-tags" ? catalogById : moodById).get(id);
  if (selected && playable(selected)) continue;
  const canonical = catalogById.get(id) ?? aliases.get(id);
  const status = canonical && playable(canonical) ? "catalogReplacements" : selected ? "withoutPlayableSource" : "missing";
  counts[status]++;
  if (examples.length < 6) examples.push({ playlist: playlist.id, id, status });
}
console.log(JSON.stringify({ ...counts, examples }, null, 2));
