import test from 'node:test';
import assert from 'node:assert/strict';
import {groupArtistProfiles,groupMusicCatalog} from '../../lib/music-artist-groups';
import {findMusicArtist,musicForArtistIndex,searchMusic} from '../../lib/music';
import {projectMusic,musicSuggestionReader} from '../../lib/music-suggest';
import {findSingerProfile} from '../../lib/creator-profiles';
import {mergeDiscoverySuggestions,type SearchSuggestion} from '../../lib/discovery-search-results';
import type {MusicArtist,MusicArtistIndex,MusicTrack} from '../../lib/music-types';
import type {SingerIdentity} from '../../lib/music-artist-identity';
import type {CreatorProfiles} from '../../lib/creator-profile-types';

const artist=(slug:string,name:string,aliases:string[]=[]):MusicArtist=>({slug,name,aliases,coverUrl:null,sourceUrl:'',trackIds:[],categories:[]});
const song=(id:string,artists:MusicArtist[]):MusicTrack=>({id,kind:'track',title:id,persianTitle:id,artists,artist:artists[0],sourceUrl:'',coverUrl:null,description:null,publishedAt:null,category:'Music',folder:{root:'Music',year:null,month:null,day:null},sources:[]});
const verified:SingerIdentity[]=[{slug:'googoosh',name:'Googoosh',nameFa:'گوگوش',artistSlugs:['گوگوش','full-googoosh'],aliases:['Full Googoosh']}];
const index=(artists:MusicArtist[],tracks:MusicTrack[]):MusicArtistIndex=>({version:1,source:'multi-source',scope:'artist',updatedAt:'',scanned:{musicPages:0,videoPages:0,full:false},artists,tracks,categories:[],artistTrackIds:{}});

test('both canonical languages, legacy slugs and Arabic keyboard variants share verified profiles',()=>{
  const a=artist('گوگوش','گوگوش'),b=artist('full-googoosh','Full Googoosh');
  const catalog=groupMusicCatalog(index([a,b],[song('first',[a]),song('second',[b])]),verified);
  const find=musicSuggestionReader(projectMusic(catalog,'fixture'),verified);
  for (const q of ['Googoosh','گوگوش','full-googoosh']) {
    assert.equal(findMusicArtist(catalog,q)?.slug,'googoosh');
    assert.deepEqual(musicForArtistIndex(catalog,q).map(t=>t.id),['first','second']);
    assert.equal(find(q,8,true).artists[0].href,'/music/artists/googoosh');
    assert.deepEqual(new Set(find(q,8,false).items.map(t=>t.imdbCode)),new Set(['first','second']));
  }
  const habib=groupMusicCatalog(index([artist('habib','حبیب')],[song('habib-song',[artist('habib','حبیب')])]));
  assert.equal(findMusicArtist(habib,'حبيب')?.name,'حبیب');
});

test('an old contaminated membership map and cross-alias cannot add another singer’s solo songs',()=>{
  const hamid=artist('hamid-hiraad','حمید هیراد',['راغب','حمید-هیراد']);
  const ragheb=artist('ragheb','راغب',['حمید-هیراد','راغب']);
  const raw=index([hamid,ragheb],[song('hamid-only',[hamid]),song('ragheb-only',[ragheb]),song('duet',[hamid,ragheb])]);
  raw.artistTrackIds={ragheb:['hamid-only','ragheb-only','duet'],'hamid-hiraad':['hamid-only','ragheb-only','duet']};
  const catalog=groupMusicCatalog(raw);
  assert.deepEqual(new Set(musicForArtistIndex(catalog,'ragheb').map(t=>t.id)),new Set(['ragheb-only','duet']));
  assert.deepEqual(new Set(searchMusic(catalog,'راغب').map(t=>t.id)),new Set(['ragheb-only','duet']));
  const find=musicSuggestionReader(projectMusic(catalog,'fixture'));
  assert.ok(find('راغب',8,true).items.every(t=>t.imdbCode!=='hamid-only'));
  assert.ok(find('حمید هیراد',8,true).items.every(t=>t.imdbCode!=='ragheb-only'));
});

test('a remixer or band member never becomes a vocalist-wide alias through a translated display name',()=>{
  const vocal=artist('آصف-آریا','آصف آریا');
  const dj=artist('dj-siako','آصف آریا',['آصف-آریا','asef-aria']);
  const solo=artist('asef-aria','آصف آریا',['آصف-آریا']);
  const catalog=groupMusicCatalog(index([vocal,dj,solo],[song('solo',[solo]),song('remix',[dj])]));
  const find=musicSuggestionReader(projectMusic(catalog,'fixture'));
  assert.equal(find('dj siako',8,true).artists[0].title,'DJ Siako');
  assert.deepEqual(find('dj siako',8,false).items.map(t=>t.imdbCode),['remix']);
  assert.deepEqual(searchMusic(catalog,'آصف آریا').map(t=>t.id),['solo']);
});

test('group ownership and primary alias resolution are independent of input ordering',()=>{
  const raw=[artist('راغب','راغب'),artist('ragheb','راغب',['راغب','حمید-هیراد']),
    artist('حمید-هیراد','حمید هیراد'),artist('hamid-hiraad','حمید هیراد',['حمید-هیراد','راغب'])];
  const result=(values:MusicArtist[])=>groupArtistProfiles(values).profiles.map(a=>[a.slug,a.aliases]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
  assert.deepEqual(result(raw),result([...raw].reverse()));
});

test('recovered compilation performers acquire directory profiles and memberships',()=>{
  const various=artist('various-artists','Various Artists');
  const raw=index([various],[{...song('compilation',[various]),title:'Dreaming Hiker --- Morning',persianTitle:'Dreaming Hiker --- Morning'}]);
  const catalog=groupMusicCatalog(raw);
  assert.equal(findMusicArtist(catalog,'dreaming-hiker')?.name,'Dreaming Hiker');
  assert.equal(musicForArtistIndex(catalog,'dreaming-hiker')[0].title,'Morning');
});

test('curated lookups include both canonical names even when aliases omit them',()=>{
  const singers=[{...verified[0],artistSlugs:[],aliases:[]}];
  for (const name of ['Googoosh','گوگوش','googoosh'])
    assert.equal(findSingerProfile({singers} as unknown as CreatorProfiles,name)?.slug,'googoosh');
});

test('normalization never overrides the exact ID of a different accented or numeric performer',()=>{
  const accented=artist('rāvi','Rāvi'),plain=artist('ravi','راوی');
  const catalog=groupMusicCatalog(index([accented,plain],[song('accented-song',[accented]),song('plain-song',[plain])]));
  const find=musicSuggestionReader(projectMusic(catalog,'accent-fixture'));
  for(const [query,id] of [['rāvi','accented-song'],['ravi','plain-song']]){
    assert.equal(find(query,8,false).items[0].imdbCode,id);
    assert.equal(searchMusic(catalog,query)[0].id,id);
  }
});

test('the All search puts an exact singer before coincidental film matches without reordering cinema',()=>{
  const film=(id:string):SearchSuggestion=>({imdbCode:id,title:id,type:'movie',year:2026,posterUrl:null,imdbRating:8});
  const singer={...film('artist:حبیب'),type:'artist',title:'حبیب',exactMatch:true,href:'/music/artists/%D8%AD%D8%A8%DB%8C%D8%A8'};
  const films=[film('Habibi'),film('Habib Movie')];
  const result=mergeDiscoverySuggestions({items:films},{artists:[singer],items:[]});
  assert.equal(result.artists?.[0],singer);
  assert.deepEqual(result.items,films);
  const partial=mergeDiscoverySuggestions({items:films},{artists:[{...singer,exactMatch:false}]});
  assert.deepEqual(partial.items?.slice(0,2),films);
});
