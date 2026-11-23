import test from "node:test";
import assert from "node:assert/strict";
import {editionOptions,sourcePublisher} from "../../lib/player-editions";
import {projectMusic,musicSuggestionReader} from "../../lib/music-suggest";
import type {VodLink} from "../../lib/types";
import type {MusicTrack} from "../../lib/music-types";
import {selectRankedSuggestions,compareSearchRank} from "../../lib/vod-search-order";
import {resolveMusicSearch} from "../../lib/music";
import type {MusicIndex} from "../../lib/music-types";

test("picker selects real variants, sorts qualities and never labels a CDN as a publisher",()=>{
  const link=(group:string,quality:string|null):VodLink=>({url:"https://cdn.example/a.mkv",sourceUrl:"https://publisher.example/film/a",group,quality,size:null,release:null,label:""});
  const variants=[link("Dubbed","720p"),link("SoftSub","1080p"),link("Dubbed","1080p"),link("Dubbed",null)].map((source,index)=>({source,index:index+10}));
  const result=editionOptions(variants,10);
  assert.deepEqual(result.kinds,["dubbed","softsub"]);assert.deepEqual(result.qualities,["1080p","720p",""]);
  assert.deepEqual(result.sources.map(o=>o.index),[10]);
  assert.equal(sourcePublisher(variants[0].source,false),"publisher.example");
  assert.equal(sourcePublisher({...variants[0].source,sourceUrl:null},false),"Publisher not listed");
  assert.equal(sourcePublisher({...variants[0].source,sourceProvider:"f2my"},true),"فیلم‌تو‌مدیا");
});
test("compact music search preserves corrections, performer lookup, ranking, and does not store source files",()=>{
  const artist={name:"ABBA",slug:"abba",sourceUrl:"https://example.org/artist",aliases:["آبا"]};
  const make=(id:string,title:string,playCount=0):MusicTrack=>({id,title,persianTitle:title,kind:"track",artist,artists:[artist],playCount,coverUrl:null,description:null,category:"Pop",publishedAt:null,sourceUrl:artist.sourceUrl,folder:{root:"Music",year:null,month:null,day:null},sources:[{url:"https://private.example/file?token=secret",label:"Original",kind:"stream"}]});
  const snapshot=projectMusic({tracks:[make("a","Dancing Queen"),make("b","Dancing Queen Live",10)],artists:[{...artist,coverUrl:null,trackIds:["a","b"],categories:[]}]},"fixture");
  assert.doesNotMatch(JSON.stringify(snapshot),/private\.example|token=secret/);
  const search=musicSuggestionReader(snapshot);
  assert.equal(search("Dancing Queen",8,false).items[0].imdbCode,"a");
  assert.equal(search("dancng quuen",8,false).items[0].imdbCode,"a");
  assert.equal(search("آبا",8,true).artists[0].trackCount,2);
  const catalog:MusicIndex={version:1,source:"multi-source",updatedAt:"",scanned:{musicPages:0,videoPages:0,full:false},tracks:[make("a","Dancing Queen"),make("b","Dancing Queen Live")],artists:[],categories:["Pop"]};
  assert.deepEqual(resolveMusicSearch(catalog,"dancing queen","track","Pop").items.map(t=>t.id),["a","b"]);
  assert.equal(resolveMusicSearch(catalog,"dancng quuen").items[0].id,"a");
  assert.deepEqual(resolveMusicSearch(catalog,"","video","Pop").items,[]);
});
test("bounded suggestions agree with full sort including duplicate IDs outside the first page",()=>{
  const rows=Array.from({length:800},(_,i)=>({title:i%31===0?"House":"House "+i,imdbCode:"tt"+i%500,year:1980+i%40,type:i%3?"movie":"series",imdbRating:(i%99)/10}));
  const sorted=[...rows].sort(compareSearchRank("house")), ids=new Set<string>();
  const unique=sorted.filter(r=>!ids.has(r.imdbCode)&&Boolean(ids.add(r.imdbCode)));
  for(const k of ["all","movie","series"] as const)assert.deepEqual(selectRankedSuggestions(rows,8,k,"house"),unique.filter(r=>k==="all"||r.type===k).slice(0,8));
});
