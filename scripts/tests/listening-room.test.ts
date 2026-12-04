import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import room from '../../lib/data/listening-room.json';
import openers from '../../lib/data/listening-room-openers.json';
import {loadMoodPlaylists,resolveMoodPlaylistTracks,hasPlayablePlaylistSource} from '../../lib/mood-playlists';
import {albumTracks} from '../../lib/album-library';
import type {MusicTrack} from '../../lib/music-types';

test('50 distinct editions, each with 50 audio recordings, credit and multiple voices',async()=>{
  const index=await loadMoodPlaylists(), saved=room.playlists;
  const raw=JSON.parse(gunzipSync(readFileSync('lib/data/listening-room-tracks.json.gz')).toString()) as MusicTrack[];
  const baseline=new Set(raw.map(t=>t.id));
  assert.equal(new Set(saved.map(p=>p.id)).size,50);
  assert.equal(new Set(saved.map(p=>p.mood)).size,5);
  assert.ok(baseline.size>=2250);
  for(const p of saved){
    assert.equal(p.trackIds[0],openers[p.id as keyof typeof openers]);
    assert.equal(index.playlists.filter(x=>x.id===p.id).length,1);
    assert.equal(new Set(p.trackIds).size,50);assert.equal(p.trackIds.length,50);
    const tracks=await resolveMoodPlaylistTracks(p,p.trackIds);
    assert.deepEqual(tracks.map(t=>t.id),p.trackIds);
    assert.ok(tracks.every(t=>baseline.has(t.id)&&hasPlayablePlaylistSource(t)));
    assert.equal(albumTracks(tracks,'audio').length,50);
    assert.equal(new Set(tracks.map(t=>t.artist.slug)).size,p.artistCount);
    assert.ok(p.artistCount>=2 && p.inspiration.url.startsWith('https://'));
    for(const other of saved)if(p.id!==other.id)assert.ok(other.trackIds.filter(id=>p.trackIds.includes(id)).length<20);
  }
});
