import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { applyMusicReleaseBundle } from '../../lib/bundled-music-release';
import { newUploadedMusic, uploadedMusic, uploadedMusicPath } from '../../lib/uploaded-music';
import { createMusicLandingSelection } from '../../lib/music-landing-selection';
import type { MusicIndex } from '../../lib/music-types';

const track = uploadedMusic.tracks[0];
test('supplied MP3 and cover remain byte-identical; attribution and release date are not invented', () => {
  const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
  assert.equal(hash('public'+uploadedMusicPath(track.sources[0].url)), 'c1f6e803cd49450bf3fb22baade3e6ff5626caf4c8ccc69679051a252faba82e');
  assert.equal(hash('public'+track.coverUrl),'d914e7df68d44f07521fcceaa8a7b8c4ad070deb667c6427ab757954b58e7250');
  assert.equal(track.persianTitle, 'خداحافظ ای جوانی');
  assert.equal(track.publishedAt, null);
  assert.doesNotMatch(track.artist.name,/MusicViral/i);
});
test('uploaded release overlays full, home, landing and artist scopes exactly once', () => {
  for (const scope of [undefined,'home','landing','artist']) {
    const base = {version:1,source:'multi-source',updatedAt:'2026-12-04T00:00:00Z',scanned:{musicPages:0,videoPages:0,full:false},
      tracks:[],artists:[],categories:[],...(scope?{scope,archiveStats:{tracks:0,artists:0,videos:0}}:{}),
      ...(scope==='artist'?{artistTrackIds:{}}:{})} as MusicIndex;
    const index = applyMusicReleaseBundle(base,uploadedMusic);
    assert.equal(index.tracks.filter(t=>t.id===track.id).length,1);
    assert.equal(applyMusicReleaseBundle(index,uploadedMusic),index);
  }
});
test('new-items placement expires after a week and cannot repeat in hero or another rail', () => {
  const added = Date.parse(track.addedAt!);
  assert.equal(newUploadedMusic(added-1).length,0);
  assert.equal(newUploadedMusic(added+1000)[0].id,track.id);
  assert.equal(newUploadedMusic(added+7*86400000).length,0);
  const selection = createMusicLandingSelection();
  assert.equal(selection.take(newUploadedMusic(added+1000),12).length,1);
  assert.equal(selection.take([track],12).length,0);
});
test('only exact first-party immutable uploads bypass the relay, using the current app origin', () => {
  assert.match(uploadedMusicPath(track.sources[0].url)!,/^\/media\/music\/uploads\/[a-f0-9]{64}\.mp3$/);
  for (const url of [track.sources[0].url.replace('sarvnema.ir','evil.test'),
    track.sources[0].url.replace('https:','http:'),track.sources[0].url+'?token=secret',
    track.sources[0].url.replace('sarvnema.ir','user:password@sarvnema.ir'),
    '/media/music/uploads/file.mp3','https://sarvnema.ir/api/music/media'])
    assert.equal(uploadedMusicPath(url),null);
});
