import {useMemo,useState} from 'react';
import {previewVectorSwatchMap} from '../utils/vectorRecolor';
import {MAX_VECTOR_HARMONY_SWATCHES,suggestVectorPalette,vectorHarmonyInitial,VECTOR_HARMONIES,type VectorHarmony} from '../utils/vectorPaletteHarmony';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';

function HarmonyEditor({graphic,onApply}:{graphic:VectorGraphic;onApply:(graphic:VectorGraphic)=>void}){
 const available=useMemo(()=>vectorHarmonyInitial(graphic),[graphic]);
 const [chosen,setChosen]=useState(available.selected);
 const [query,setQuery]=useState('');
 const [seed,setSeed]=useState(available.seed);
 const [scheme,setScheme]=useState<VectorHarmony>('analogous');
 const [keepNeutrals,setKeepNeutrals]=useState(true);
 const [overrides,setOverrides]=useState<Record<string,string>>({});
 const [preview,setPreview]=useState<{base:VectorGraphic;next:VectorGraphic;url:string;count:number;paths:number}>();
 const [notice,setNotice]=useState('');
 const [problem,setProblem]=useState('');
 const seen=new Set(available.swatches.map(s=>s.color));
 const matches=available.swatches.filter(s=>s.color.includes(query.trim().toLowerCase()));
 const selected=chosen.filter(color=>seen.has(color));
 const suggestions=selected.length?suggestVectorPalette(selected,seed,scheme,keepNeutrals):[];
 const invalidate=(resetOverrides=false)=>{
  setPreview(undefined);setNotice('');setProblem('');
  if(resetOverrides)setOverrides({});
 };
 const requestPreview=()=>{
  try{
   setPreview(undefined);setProblem('');setNotice('');
   const mapped=previewVectorSwatchMap(graphic,suggestions.map(row=>({from:row.from,to:overrides[row.from]??row.to})));
   if(!mapped.changeCount){setNotice('None of the selected colors will change.');return;}
   setPreview({base:graphic,next:mapped.artwork,url:vectorDataUrl(mapped.artwork),count:mapped.changeCount,paths:mapped.pathCount});
  }catch(err){setProblem(err instanceof Error?err.message:'Could not preview harmony.');}
 };
 const active=preview?.base===graphic?preview:undefined;
 return <fieldset className="space-y-2"><legend>Palette harmony</legend>
  {available.swatches.length?<>
   <label>Harmony scheme <select aria-label="Harmony scheme" value={scheme} onChange={e=>{invalidate(true);setScheme(e.target.value as VectorHarmony);}}>
     {Object.entries(VECTOR_HARMONIES).map(([key,value])=><option value={key} key={key}>{value.name}</option>)}
   </select></label>
   <label>Harmony seed color <input type="color" value={seed} onChange={e=>{invalidate(true);setSeed(e.target.value);}}/></label>
   <label><input type="checkbox" checked={keepNeutrals} onChange={e=>{invalidate(true);setKeepNeutrals(e.target.checked);}}/> Keep near-neutral swatches</label>
   <p className="text-xs text-white/65">Select up to six authored colors. Locked or hidden paths, lighting, and opacity stay unchanged; edits below override a suggested color.</p>
   {available.swatches.length>24&&<label className="block">Find artwork color <input type="search" placeholder="#abcdef" value={query}
     onChange={e=>setQuery(e.target.value)} /></label>}
   <div className="flex flex-wrap max-h-28 overflow-auto gap-1">
    {matches.slice(0,96).map(({color,count})=><button key={color} type="button" aria-pressed={selected.includes(color)}
     disabled={!selected.includes(color)&&selected.length===MAX_VECTOR_HARMONY_SWATCHES}
     aria-label={`Harmony source ${color}`} title={`${color} · ${count}`}
     onClick={()=>{invalidate();setChosen(selected.includes(color)?selected.filter(c=>c!==color):[...selected,color]);}}
     className={`h-7 w-7 rounded border ${selected.includes(color)?'border-white ring-2 ring-cyan-300':'border-white/30'}`}
     style={{backgroundColor:color}}/>)}
   </div>
   {matches.length>96&&<p className="text-xs text-white/65">Showing 96 matching colors. Search by hex to find others.</p>}
   {!matches.length&&<p className="text-xs text-white/65">No matching colors.</p>}
   <ul className="space-y-1">
    {suggestions.map(row=><li key={row.from} className="flex items-center gap-2">
      <span className="h-5 w-5 rounded" style={{backgroundColor:row.from}}/>
      <span>{row.from}</span>
      <label>Suggested color for {row.from} <input type="color" value={overrides[row.from]??row.to}
        onChange={e=>{invalidate();setOverrides({...overrides,[row.from]:e.target.value});}}/></label>
    </li>)}
   </ul>
   <button className={button} type="button" disabled={!suggestions.length} onClick={requestPreview}>Preview palette harmony</button>
   {active&&<section className="space-y-2 rounded border border-white/15 p-2" aria-label="Palette harmony proposal">
     <img alt="Harmony artwork preview" className="h-28 w-full object-contain" src={active.url}/>
     <p>{active.count} color {active.count===1?'use':'uses'} across {active.paths} {active.paths===1?'path':'paths'} will change.</p>
     <button type="button" className={button} onClick={()=>{if(preview?.base!==graphic)return;onApply(active.next);setPreview(undefined);setNotice('Palette harmony applied.');}}>Apply palette harmony</button>
     <button type="button" className={button} onClick={()=>setPreview(undefined)}>Cancel harmony preview</button>
   </section>}
  </>:<p>No authored paint colors to harmonize.</p>}
  {notice&&<p role="status">{notice}</p>}{problem&&<p role="alert">{problem}</p>}
 </fieldset>;
}

export function VectorPaletteHarmonyPanel({graphic,onApply}:{graphic:VectorGraphic;onApply:(graphic:VectorGraphic)=>void}){
 const [open,setOpen]=useState(false);
 return <details className="space-y-2 rounded-md border border-white/15 p-2 text-sm" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>Palette harmony suggestions</summary>
  {open&&<HarmonyEditor graphic={graphic} onApply={onApply}/>}
 </details>;
}
