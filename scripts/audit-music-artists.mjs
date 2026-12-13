import {createRequire} from 'node:module';
import {register} from 'tsx/cjs/api';
import {mkdir,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
register();
const require=createRequire(import.meta.url);
const {loadMusicArtistIndex,findMusicArtist}=require('../lib/music.ts');
const {loadCreatorProfiles,findSingerProfile}=require('../lib/creator-profiles.ts');
const {projectMusic,musicSuggestionReader}=require('../lib/music-suggest.ts');
const {searchText}=require('../lib/typo-search.ts');
const {resolveArtistIdentity,singerIdentityTerms}=require('../lib/music-artist-identity.ts');
const started=performance.now();
const [catalog,creators]=await Promise.all([loadMusicArtistIndex(),loadCreatorProfiles()]);
if (!catalog.tracks.length) throw Error('Empty music catalog; audit not run.');
const snapshot=projectMusic(catalog,'identity-audit');
const find=musicSuggestionReader(snapshot,creators.singers);
const tracks=new Map(snapshot.tracks.map(t=>[t.id,t]));
const failures=[],ambiguous=[],terms=new Set();
let checked=0,variants=0,bilingual=0;
for (const artist of catalog.artists) {
  const names=[artist.slug,artist.name,...artist.aliases??[]];
  if (names.some(n=>/[\u0600-\u06ff]/u.test(n)) && names.some(n=>/[a-z]/i.test(n))) bilingual++;
  if (findMusicArtist(catalog,artist.slug)?.slug!==artist.slug) failures.push({kind:'profile',slug:artist.slug});
  for (const id of catalog.artistTrackIds[artist.slug]??[]) {
    if (!tracks.get(id)?.artistIds.includes(artist.slug)) failures.push({kind:'membership',slug:artist.slug,id});
  }
  for (const name of names) {
    if (name.trim().length<2) continue;
    for (const query of new Set([name,name.replace(/ی/g,'ي').replace(/ک/g,'ك')])) {
      if (terms.has(query)) continue;
      terms.add(query);
      const expected=resolveArtistIdentity(catalog.artists,query,searchText);
      if (!expected) {if(ambiguous.length<30)ambiguous.push(query);continue;}
      const result=find(query,6,true);
      checked++; if(query!==name)variants++;
      if (result.artists[0]?.imdbCode!=='artist:'+expected.slug)
        failures.push({kind:'suggestion',query,expected:expected.slug,actual:result.artists[0]?.imdbCode});
      for (const item of result.items) if (item.type!=='Album' && !tracks.get(item.imdbCode)?.artistIds.includes(expected.slug))
        failures.push({kind:'foreign-track',query,expected:expected.slug,id:item.imdbCode});
    }
  }
}
let curated=0;
for (const singer of creators.singers) for (const term of singerIdentityTerms(singer)) {
  curated++;
  if(findSingerProfile(creators,term)?.slug!==singer.slug)failures.push({kind:'curated-profile',query:term,expected:singer.slug});
}
const report={at:new Date().toISOString(),artists:catalog.artists.length,tracks:catalog.tracks.length,
  bilingualProfiles:bilingual,identityQueries:checked,arabicKeyboardVariants:variants,curatedTerms:curated,
  ambiguousExamples:ambiguous,failures,elapsedMs:Math.round(performance.now()-started),
  note:'Tests all stored names/slugs/verified aliases; does not invent translations or merge distinct artists sharing a name.'};
await mkdir('.media-cache/music-identity-audit',{recursive:true});
await writeFile('.media-cache/music-identity-audit/report.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({...report,failures:failures.slice(0,20)},null,2));
if(failures.length)process.exitCode=1;
