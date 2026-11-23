import type {VodLink} from "@/lib/types";
import {editionOptions,sourcePublisher} from "@/lib/player-editions";
import {releaseKindLabels,sortedQualities} from "@/lib/release-options";
export function PlayerEditionPicker({variants,choice,onChoose,fa}:{variants:{source:VodLink;index:number}[];choice:number;onChoose:(index:number)=>void;fa:boolean}){
  const {rows,selected,kinds,qualities,sources}=editionOptions(variants,choice);
  if(!selected)return null;
  return <div className="player-series-choice-grid" data-player-editions>
    <label><span>{fa?"نوع نسخه":"Edition"}</span><select className="select" value={selected.kind} onChange={e=>{
      const matches=rows.filter(r=>r.kind===e.target.value),best=sortedQualities(matches.map(r=>r.quality))[0];
      onChoose((matches.find(r=>r.quality===selected.quality)??matches.find(r=>r.quality===best)??matches[0]).index);
    }}>{kinds.map(k=><option key={k} value={k}>{releaseKindLabels[k][fa?0:1]}</option>)}</select></label>
    <label><span>{fa?"کیفیت تصویر":"Quality"}</span><select className="select" value={selected.quality} onChange={e=>onChoose(rows.find(r=>r.kind===selected.kind&&r.quality===e.target.value)!.index)}>
      {qualities.map(q=><option key={q} value={q}>{q||(fa?"کیفیت اعلام نشده":"Unspecified")}</option>)}</select></label>
    <label><span>{fa?"ناشر نسخه":"Publisher"}</span><select className="select" value={selected.index} onChange={e=>onChoose(Number(e.target.value))}>
      {sources.map(({source,index},i)=><option key={index} value={index}>{[sourcePublisher(source,fa),source.release,source.size,sources.length>1?"#"+(i+1):null].filter(Boolean).join(" · ")}</option>)}</select></label>
  </div>;
}
