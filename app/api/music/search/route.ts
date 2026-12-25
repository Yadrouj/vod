import { suggestMusicAsync } from "@/lib/music-search-worker";
import { checkRateLimit, clientIp, publicCacheHeaders, rateLimitedResponse } from "@/lib/runtime-cache";
import { indianQuickSuggestions } from "@/lib/indian-catalog";

export async function GET(request:Request) {
  const startedAt=performance.now();
  const p=new URL(request.url).searchParams, q=(p.get("q")??"").trim().slice(0,160);
  const headers=publicCacheHeaders({browserSeconds:30,edgeSeconds:120});
  if(q.length<2)return Response.json({items:[],artists:[],corrections:[],matchedQuery:"",mode:"none"},{headers});
  const rate=checkRateLimit(`music-search:${clientIp(request)}`,120,60000);
  if(!rate.allowed)return rateLimitedResponse(rate);
  const n=Number(p.get("limit")??12),limit=Number.isFinite(n)?Math.min(20,Math.max(6,Math.floor(n))):12;
  try{
    const artists = p.get("includeArtists")==="1";
    const quick = indianQuickSuggestions(q,limit,artists);
    const pending = Promise.resolve().then(() => suggestMusicAsync(q,limit,artists));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const results = quick ? await Promise.race([
      pending.catch(() => quick),
      new Promise<typeof quick>(resolve => { timer = setTimeout(() => resolve(quick), 650); }),
    ]).finally(() => clearTimeout(timer)) : await pending;
    return Response.json(results,{headers:{...headers,...(results === quick ? {"Cache-Control":"private, max-age=5"} : {}),"Server-Timing":`search;dur=${(performance.now()-startedAt).toFixed(1)}`}});
  }
  catch{return Response.json({error:"Music search is temporarily busy"},{status:503,headers:{"Retry-After":"2","Cache-Control":"no-store"}});}
}
