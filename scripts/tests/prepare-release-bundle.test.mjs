import assert from 'node:assert/strict';
import test from 'node:test';
import { combineVideoSources, compactPublisherListing, compatibleMusicAttribution, isIndividualMusicRelease, selectVideoUpdates, verifyMusicSources } from '../prepare-release-bundle.mjs';
import { mergeMeloobitTracks } from '../meloobit-source.mjs';

test('renewable pages keep counts without shipping expired signatures or dropping other providers', () => {
  const item = { sourcePageUrl: 'https://familymovie.tr/?movie=film_1',
    links: [{ sourceProvider: 'familymovie', url: 'https://cdn.example/film.mkv?expires=123' }] };
  assert.deepEqual(compactPublisherListing(item), {sourcePageUrl: item.sourcePageUrl, links: [], publisherLinkCount: 1});
  const mixed = { ...item, links: [...item.links, {sourceProvider:'moviesho'}] };
  assert.equal(compactPublisherListing(mixed), mixed);
  const untrusted = {...item, sourcePageUrl:'https://other.example/?movie=film_1'};
  assert.equal(compactPublisherListing(untrusted), untrusted);
});

const track = (id, url) => ({ id, title: 'Song', persianTitle: 'آهنگ', kind: 'track', artist: { name: 'Singer', slug: 'singer', sourceUrl: 'https://publisher.test/' }, artists: [{ name: 'Singer', slug: 'singer', sourceUrl: 'https://publisher.test/' }], sourceUrl: 'https://publisher.test/song/', sources: [{ url, kind: 'download', provider: 'meloobit' }] });

test('archive directory indexes, publisher pages and trailers cannot masquerade as playable releases',()=>{
  const entry={id:'tt1234567',title:'Series',links:[{url:'https://cdn.test/SoftSub/S01/1080p.BluRay'},{url:'https://publisher.test/title/'},{url:'https://cdn.test/trailer.mp4',mediaKind:'trailer'},{url:'https://cdn.test/S01E02.mp4'}]};
  const result=combineVideoSources([{items:[entry]}]);
  assert.deepEqual(result[0].links.map(link=>link.url),['https://cdn.test/S01E02.mp4']);
  assert.equal(combineVideoSources([{items:[{...entry,links:entry.links.slice(0,3)}]}]).length,0);
});

test('video batches exclude takedowns, merge only exact IDs and retain publisher pages', () => {
  const first = { id: 'tt1234567', imdbCode: 'tt1234567', title: 'Film', sourcePageUrl: 'https://first.test/', links: [{ url: 'https://cdn.test/a.mkv' }] };
  const second = { ...first, sourcePageUrl: 'https://second.test/', links: [{ url: 'https://cdn.test/b.mkv' }] };
  const result = combineVideoSources([{ items: [first, { ...first, id: 'tt33184638', imdbCode: 'tt33184638' }] }, { items: [second] }]);
  assert.equal(result.length, 1); assert.equal(result[0].links.length, 2);
  assert.deepEqual(result[0].curatedSourcePages, ['https://first.test/', 'https://second.test/']);
});

test('bounded audio probes inspect a prefix, deduplicate URLs, reject HTML/image/private targets', async () => {
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url, ...options });
    return url.includes('html') ? new Response('<html>not a file</html>', { headers: { 'content-type': 'text/html' } })
      : url.includes('image') ? new Response(Buffer.from('ID3not-an-audio-file'), { headers: { 'content-type': 'image/png' } })
      : new Response(Buffer.from('ID3audio-prefix'), { status: 206, headers: { 'content-type': 'audio/mpeg' } });
  };
  const source = [track('one', 'https://cdn.test/a.mp3'), track('same', 'https://cdn.test/a.mp3'), track('bad', 'https://cdn.test/html'), track('picture', 'https://cdn.test/image'), track('private', 'http://127.0.0.1/private')];
  const result = await verifyMusicSources(source, { fetchImpl, gapMs: 0 });
  assert.deepEqual(result.tracks.map(t => t.id).sort(), ['one', 'same']);
  assert.equal(requests.length, 3);
  assert.ok(requests.every(request => request.headers.Range === 'bytes=0-4095' && request.redirect === 'error'));
  assert.ok(result.tracks.every(t => t.sources.every(s => s.available === true && s.checkedAt && s.kind === 'stream')));
});

test('same-named remix and original recordings do not collapse during batch matching', () => {
  const original = track('original', 'https://cdn.test/Song.mp3');
  const remix = track('remix', 'https://cdn.test/Song_Remix.mp3'); remix.sources[0].available = true;
  assert.equal(mergeMeloobitTracks([original], [remix]).length, 2);
});

test('a parser availability flag is not media-prefix evidence, while a fresh proved prefix can be reused', async () => {
  const claimed = track('claimed', 'https://cdn.test/claimed.mp3');
  claimed.sources[0].available = true; claimed.sources[0].checkedAt = new Date().toISOString();
  let requests = 0;
  const invalid = await verifyMusicSources([claimed], { gapMs: 0, fetchImpl: async () => {
    requests++; return new Response('<html>missing file</html>', { headers: { 'content-type': 'text/html' } });
  } });
  assert.equal(requests, 1); assert.equal(invalid.tracks.length, 0);
  const proved = structuredClone(claimed); proved.sources[0].verification = 'media-prefix-v1';
  const reused = await verifyMusicSources([proved], { gapMs: 0, fetchImpl: async () => { throw Error('must reuse checked evidence'); } });
  assert.equal(reused.tracks.length, 1); assert.equal(reused.checks[0].reused, true);
});

test('ambiguous same-title/year source IDs do not create duplicate new cards or cross-attach files', () => {
  const old = { id: 'familymovie-a', title: 'Film', originalTitle: 'Film', type: 'movie', year: 2026, links: [{ url: 'https://one.test/a.mp4' }] };
  const fresh = { ...old, id: 'moviesho-new', persianTitle: 'فیلم نمونه', links: [{ url: 'https://two.test/b.mp4' }] };
  assert.deepEqual(selectVideoUpdates([old, fresh], [old]).selected, [old]);
  assert.deepEqual(selectVideoUpdates([old, fresh], []).selected, [fresh]);
  assert.equal(selectVideoUpdates([old, fresh], []).heldBack.length, 1);
  const distinct = [{ ...old, id: 'tt1234567' }, { ...fresh, id: 'tt7654321' }];
  assert.deepEqual(selectVideoUpdates(distinct, []).selected, distinct);
});

test('a stale sidebar singer is not propagated over checked primary-article attribution', () => {
  const original = track('old', 'https://cdn.test/song.mp3');
  const unrelated = { ...original, artist: { ...original.artist, name: 'Another Singer', slug: 'another-singer' }, artists: [{ ...original.artist, name: 'Another Singer', slug: 'another-singer' }] };
  assert.equal(compatibleMusicAttribution(original, [original]), true);
  assert.equal(compatibleMusicAttribution(original, [unrelated]), false);
});

test('generic-artist multi-song lists stay out of single releases, but one mix in two bitrates remains valid', () => {
  const mix = { ...track('mix','https://cdn.test/Weekend%20Mix%20(128).mp3'), artist:{ name:'Different Artist' }, artists:[{ name:'Different Artist' }], sources:[
    { url:'https://cdn.test/Weekend%20Mix%20(128).mp3' }, { url:'https://cdn.test/Weekend%20Mix%20(320).mp3' },
  ] };
  assert.equal(isIndividualMusicRelease(mix), true);
  assert.equal(isIndividualMusicRelease({ ...mix, sources:[...mix.sources,{url:'https://cdn.test/Another%20Singer%20-%20Other%20Song.mp3'}] }), false);
  assert.equal(isIndividualMusicRelease(track('song','https://cdn.test/Song.mp3')), true);
});

test('numbered teasers and trailer folders never produce a full episode', () => {
  const links = ['Trailers/tt1234567.mp4', 'series/Crash.2024.Teaser1.mp4', 'series/S01E01.mkv'].map(file => ({
    url: 'https://cdn.test/' + file, mediaKind: 'video',
  }));
  assert.deepEqual(combineVideoSources([{ items: [{id:'tt1234567',links}] }])[0].links, [links[2]]);
});

test('metadata-only checks require substantial media headers and never request a body', async () => {
  const urls = ['audio.mp3', 'generic.mp3', 'deny.mp3', 'tiny.mp3', 'page'];
  const fetchImpl = async (url, options) => {
    assert.equal(options.method, 'HEAD');
    return {
      url, status: 200, headers: new Headers({
        'content-type': url.includes('deny') ? 'text/html' : url.includes('audio') ? 'audio/mpeg' : 'application/octet-stream',
        'content-length': url.includes('tiny') ? '8' : '4250011',
        'accept-ranges': 'bytes',
      }),
    };
  };
  const verified = await verifyMusicSources(urls.map(id => track(id, 'https://cdn.test/' + id)), { headersOnly: true, fetchImpl, gapMs: 0 });
  assert.deepEqual(verified.tracks.map(t => t.id).sort(), ['audio.mp3', 'generic.mp3']);
  assert.ok(verified.checks.every(c => c.verification === 'headers-v1'));
});
