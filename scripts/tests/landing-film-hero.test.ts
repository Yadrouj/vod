import test from 'node:test';
import assert from 'node:assert/strict';
import { selectLandingFilmHero } from '../../lib/landing-film-hero';
import type { VodCard } from '../../lib/types';
import type { TrendingTitle } from '../../lib/imdb-trending';
import type { HeroArtwork } from '../../lib/hero-art';
import sharp from 'sharp';
import { worldCinema } from '../../lib/world-cinema';
import { filmLandingContent, landingJsonLd } from '../../lib/landing-seo';
const now = Date.parse('2026-11-25T12:00:00Z');
const card = (id: string, type='movie'): VodCard => ({id,imdbCode:id,type,title:id,linksCount:4,posterUrl:'/poster.jpg',genres:[],year:2026,imdbVotes:1000,imdbRating:8,countries:[],languages:[],backdropUrl:null,runtimeMinutes:null,overview:null,qualities:[],groups:[]});
const art = (id: string): HeroArtwork => ({url:`/media/hero/${id}.jpg`,width:3840,height:2160,validatedAt:'2026-11-25T11:00:00Z',sourceUrl:'https://www.imdb.com/',provider:'catalog'});
const trend = (id: string, rank: number, current=false, type: 'movie'|'series'='movie'): TrendingTitle => ({...card(id,type),popularity:{rank,kind:type,current,observedAt:current?'2026-11-25T11:00:00Z':'2026-11-22T00:00:00Z',sourceUrl:`https://www.imdb.com/chart/${type==='movie'?'moviemeter':'tvmeter'}/`}});

test('editorial picks come before movie ranks with their own high resolution stills', async () => {
 const premier = card('tt13918446', 'series'), indian = card('tt23849204'), classic = card('old-iranian-1348046');
 const items = [classic, card('other'), premier, indian];
 const trends = [trend(indian.id, 1), trend(premier.id, 1, true, 'series'), trend('other', 2)];
 const artwork = Object.fromEntries(items.map(item => [item.id, art(item.id)]));
 const result = selectLandingFilmHero(trends, items, artwork, now);
 assert.deepEqual(result.map(item => item.id), [premier.id, indian.id, classic.id, 'other']);
 assert.deepEqual(result.map(item => item.feature), ['premiere', 'india', 'classics', undefined]);
 assert.deepEqual(result.map(item => item.popularity?.rank), [undefined, undefined, undefined, 2]);
 for (const item of result.slice(0, 3)) {
  const image = await sharp('public' + item.backdropUrl).metadata();
  assert.ok(image.width >= 1920 && image.height >= 800 && image.width / image.height >= 1.5);
 }
 const unavailable = [{...premier, linksCount:0}, {...indian, fullLengthLinksCount:0}, {...classic, groups:['Trailer']}];
 assert.deepEqual(selectLandingFilmHero(trends, unavailable, artwork, now), []);
});

test('locale-specific picks leave other languages and shared catalogue order intact', () => {
 const items = [card('tt13918446', 'series'), card('tt23849204'), card('old-iranian-1348046'), card('tt33764258')];
 const before = structuredClone(items);
 const artwork = Object.fromEntries(items.map(item => [item.id, art(item.id)]));
 for (const [locale, expected, language] of [
  ['fa', ['premiere','india','classics'], 'fa-IR'], ['hi', ['india','premiere','classics'], 'hi-IN'],
  ['en', ['world','premiere','india','classics'], 'en'], ['fa', ['premiere','india','classics'], 'fa-IR'],
 ] as const) {
  const result = selectLandingFilmHero([], items, artwork, now, locale);
  assert.deepEqual(result.flatMap(entry=>entry.feature ? [entry.feature] : []), expected);
  assert.deepEqual(items, before);
  assert.equal(landingJsonLd(filmLandingContent(locale),'/')['@graph'][0].inLanguage, language);
 }
 assert.deepEqual(selectLandingFilmHero([], items, {}, now, 'en').map(entry=>entry.feature), ['premiere','india','classics']);
});

test('world cinema limits each country to one available film with enough votes and no duplicate placement', () => {
 const film = (id:string, country:string, score:number) => ({...card(id),countries:[country],imdbRating:score,imdbVotes:12_000});
 const items = [
  film('uk','UK',9.1),film('uk2','United Kingdom',8.9),film('iran','Iran',9.3),film('india','India',9.5),
  film('cn','China',7.9),film('viewed','Finland',8.5),film('other','Japan',9.2),
  {...film('missing','Spain',8.8),linksCount:0}, {...film('preview','Germany',8.9),groups:['Trailers']},
  {...film('votes','France',9.2),imdbVotes:20}, {...film('future','Korea',9.2),year:2028},
 ];
 assert.deepEqual(worldCinema(items,new Set(['viewed']),now).map(item=>item.id),['other','uk','cn']);
});

test('each locale renders eight distinct available titles and landscapes with dated Top 250 ranks',async()=>{
 const ranked = ['tt0111161','tt0068646','tt0468569','tt0167260','tt0110912'];
 const items = [card('tt13918446','series'), card('tt23849204'), card('old-iranian-1348046'), card('tt33764258'), ...ranked.map(id=>card(id))];
 const artwork = {tt33764258: {...art('tt33764258'), url:'/media/hero/tt33764258-studio-20261125.jpg'}};
 for (const locale of ['fa','hi','en'] as const) {
  const result = selectLandingFilmHero([trend('tt0468569',100)],items,artwork,now,locale);
  assert.equal(result.length,8);
  assert.equal(new Set(result.map(item=>item.imdbCode)).size,8);
  assert.equal(new Set(result.map(item=>item.backdropUrl)).size,8);
  const chart=result.filter(item=>item.top250);
  assert.deepEqual(chart.map(item=>item.top250?.rank),locale==='en'?[1,2,3,5]:[1,2,3,5,9]);
  for(const item of chart) {
   assert.equal(item.popularity,undefined);
   assert.equal(item.top250?.reviewedOn,'2026-12-25');
   const image = await sharp('public'+item.backdropUrl).metadata();
   assert.ok(image.width>=1920&&image.height>=800);
  }
 }
 const fallback=selectLandingFilmHero([],items.filter(item=>item.imdbCode!=='tt0111161'),artwork,now,'en');
 assert.equal(fallback.length,8);
 assert.equal(fallback.at(-1)?.top250?.rank,9);
});

test('unfeatured catalogs use at most eight movies in MOVIEmeter order, never mixing TV ranks or all-time ratings',()=>{
 const catalog=Array.from({length:11},(_,i)=>card(`m${i}`));
 const artwork=Object.fromEntries([...catalog,card('tv','series')].map(i=>[i.id,art(i.id)]));
 const trends=[trend('tv',1,true,'series'),...catalog.map((i,n)=>trend(i.id,n+4,true)).reverse()];
 const result=selectLandingFilmHero(trends,[card('tv','series'),...catalog],artwork,now);
 assert.deepEqual(result.map(i=>i.id),['m0','m1','m2','m3','m4','m5','m6','m7']);
 assert.deepEqual(result.map(i=>i.popularity?.rank),[4,5,6,7,8,9,10,11]);
});
test('recent search-cache evidence keeps its date and false live label; live catalog metadata wins',()=>{
 const catalog=['a','b','c','d'].map(cardId=>({...card(cardId),persianTitle:'نام زنده'}));
 const result=selectLandingFilmHero(catalog.map((c,i)=>trend(c.id,i+1)),catalog,Object.fromEntries(catalog.map(c=>[c.id,art(c.id)])),now);
 assert.equal(result.length,4);assert.equal(result[0].persianTitle,'نام زنده');
 assert.equal(result[0].popularity?.current,false);assert.equal(result[0].popularity?.observedAt,'2026-11-22T00:00:00Z');
});
test('only three valid chart films need no filler; missing pages, unavailable files and duplicate/low-resolution art are skipped',()=>{
 const catalog=['a','b','c','d','e'].map(id=>card(id));catalog[4].linksCount=0;
 const artwork=Object.fromEntries(catalog.map(c=>[c.id,art(c.id)]));artwork.d={...artwork.c};
 const result=selectLandingFilmHero([trend('missing',1),...catalog.map((c,i)=>trend(c.id,i+2))],catalog,artwork,now);
 assert.deepEqual(result.map(c=>c.id),['a','b','c']);
 assert.equal(selectLandingFilmHero([trend('a',1)],catalog,{a:{...art('a'),width:1280}},now).length,0);
});
test('old/future chart evidence is not relabeled as a current trend during fallback',()=>{
 const catalog=[card('a')],artwork={a:art('a')};
 for(const observedAt of ['2026-11-01T00:00:00Z','2026-11-26T00:00:00Z']){
  const item=trend('a',1);item.popularity.observedAt=observedAt;
  assert.equal(selectLandingFilmHero([item],catalog,artwork,now)[0].popularity,undefined);
 }
});
