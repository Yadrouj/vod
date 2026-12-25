import test from 'node:test';
import assert from 'node:assert/strict';
import { selectLandingFilmHero } from '../../lib/landing-film-hero';
import type { VodCard } from '../../lib/types';
import type { TrendingTitle } from '../../lib/imdb-trending';
import type { HeroArtwork } from '../../lib/hero-art';
import sharp from 'sharp';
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

test('unfeatured catalogs use at most four movies in MOVIEmeter order, never mixing TV ranks or all-time ratings',()=>{
 const catalog=Array.from({length:6},(_,i)=>card(`m${i}`));
 const artwork=Object.fromEntries([...catalog,card('tv','series')].map(i=>[i.id,art(i.id)]));
 const trends=[trend('tv',1,true,'series'),...catalog.map((i,n)=>trend(i.id,n+4,true)).reverse()];
 const result=selectLandingFilmHero(trends,[card('tv','series'),...catalog],artwork,now);
 assert.deepEqual(result.map(i=>i.id),['m0','m1','m2','m3']);
 assert.deepEqual(result.map(i=>i.popularity?.rank),[4,5,6,7]);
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
