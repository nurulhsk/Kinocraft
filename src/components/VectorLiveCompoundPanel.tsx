import {useState} from 'react';
import type {VectorGraphic} from '../utils/vectorForge';
import {LIVE_COMPOUND_MODES,createLiveCompound,changeLiveCompound,finishLiveCompound,type VectorLiveCompoundMode} from '../utils/vectorLiveCompound';
const labels:Record<VectorLiveCompoundMode,string>={'unite':'Unite','minus-front':'Minus Front','intersect':'Intersect','exclude':'Exclude'};
const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
export function VectorLiveCompoundPanel({graphic,index,disabled,onApply}:{graphic:VectorGraphic;index:number;disabled:boolean;onApply:(before:VectorGraphic,next:VectorGraphic,index:number)=>void}){
 const path=graphic.paths[index],live=path?.liveCompound;
 const [mode,setMode]=useState<VectorLiveCompoundMode>(live?.mode??'unite');
 const [other,setOther]=useState('');
 const [source,setSource]=useState<0|1>(0);
 const [dx,setDx]=useState('0'),[dy,setDy]=useState('0'),[error,setError]=useState('');
 const selectedMode=live?.mode??mode;
 const run=(action:()=>{graphic:VectorGraphic;index:number})=>{try{const changed=action();onApply(graphic,changed.graphic,changed.index);setError('');setDx('0');setDy('0');}catch(e){setError(e instanceof Error?e.message:'Could not update live compound.');}};
 if(!path)return null;
 return <details className="text-sm border border-white/15 rounded-md p-2" open={!!live}>
 <summary className="cursor-pointer">Live Pathfinder</summary>
 <fieldset disabled={disabled||!!path.locked||!!path.hidden} className="space-y-2 mt-2">
 <p className="text-xs text-white/65">{live?'Both original paths remain editable as sources. Expand to edit the result directly or release to restore the two sources.':'Combine two adjacent, simple solid straight paths without discarding their source geometry.'}</p>
 <div className="grid grid-cols-2 gap-1">{LIVE_COMPOUND_MODES.map(m=><button key={m} type="button" className={button} aria-pressed={selectedMode===m} onClick={()=>live?run(()=>changeLiveCompound(graphic,index,m)):setMode(m)}>{labels[m]}</button>)}</div>
 {live?<><label className="block">Operand<select aria-label="Live compound operand" className="w-full bg-[#12151c] border border-white/20 p-1" value={source} onChange={e=>setSource(Number(e.target.value) as 0|1)}>{live.sources.map((p,i)=><option key={i} value={i}>{i===0?'Back':'Front'}: {p.name}</option>)}</select></label>
 <div className="grid grid-cols-2 gap-2">{[['X',dx,setDx],['Y',dy,setDy]].map(([label,value,set])=><label key={String(label)}>{String(label)} offset<input aria-label={String(label)+' source offset'} className="w-full bg-[#12151c] border border-white/20 p-1" type="number" value={String(value)} onChange={e=>(set as (s:string)=>void)(e.target.value)}/></label>)}</div>
 <button type="button" className={button} disabled={!dx.trim()||!dy.trim()||!Number.isFinite(Number(dx))||!Number.isFinite(Number(dy))||(Number(dx)===0&&Number(dy)===0)} onClick={()=>run(()=>changeLiveCompound(graphic,index,live.mode,source,Number(dx),Number(dy)))}>Move operand</button>
 <div className="flex gap-2"><button type="button" className={button} onClick={()=>run(()=>finishLiveCompound(graphic,index,'release'))}>Release sources</button><button type="button" className={button} onClick={()=>run(()=>finishLiveCompound(graphic,index,'expand'))}>Expand result</button></div></>:<>
 <label className="block">Other path<select aria-label="Adjacent Pathfinder path" className="w-full bg-[#12151c] border border-white/20 p-1" value={other} onChange={e=>setOther(e.target.value)}><option value="">Choose adjacent path</option>{[index-1,index+1].filter(i=>graphic.paths[i]).map(i=><option key={i} value={i}>{graphic.paths[i].name}</option>)}</select></label>
 <button type="button" className={button} disabled={other===''} onClick={()=>run(()=>createLiveCompound(graphic,index,Number(other),mode))}>Make live compound</button></>}
 {error&&<p role="alert" className="text-xs text-red-300">{error}</p>}
 </fieldset>
 </details>;
}
