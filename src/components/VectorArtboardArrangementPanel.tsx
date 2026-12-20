import {useEffect,useMemo,useState} from 'react';
import {arrangeVectorArtboard,type ArtboardAnchor,type ArtboardRect} from '../utils/vectorArtboardFit';
import {applyVectorRepeat,previewVectorRepeat,type RepeatGhost,type RepeatGrid} from '../utils/vectorRepeat';
import type {VectorGraphic} from '../utils/vectorForge';

type Props={graphic:VectorGraphic;activeIndex:number;safeFrame?:ArtboardRect;onChange:(graphic:VectorGraphic)=>void;
 onGhosts:(ghosts:RepeatGhost[])=>void};
const button='rounded border border-white/20 px-2 py-1 hover:bg-white/10 disabled:opacity-40';
const field='w-full rounded border border-white/20 bg-[#12151c] px-2 py-1';
const empty:RepeatGhost[]=[];
const frame={x:0,y:0,width:1000,height:1000};

export function VectorArtboardArrangementPanel({graphic,activeIndex,safeFrame,onChange,onGhosts}:Props){
 const [selected,setSelected]=useState<number[]>([]);
 const [horizontal,setHorizontal]=useState<ArtboardAnchor['horizontal']>('center');
 const [vertical,setVertical]=useState<ArtboardAnchor['vertical']>('middle');
 const [margin,setMargin]=useState('40');
 const [upscale,setUpscale]=useState(true);
 const [frameError,setFrameError]=useState('');
 const [repeat,setRepeat]=useState({rows:'2',columns:'2',stepX:'140',stepY:'140',turn:'0',scale:'100'});
 const [draft,setDraft]=useState(false);
 const [repeatError,setRepeatError]=useState('');
 const picked=selected.filter(i=>graphic.paths[i]);
 const place=(mode:'fit'|'place')=>{
  if(!margin.trim())return setFrameError('Enter a safe margin.');
  const result=arrangeVectorArtboard(graphic,picked.length?picked:[activeIndex],
   {rect:safeFrame??frame,margin:Number(margin),mode,allowUpscale:upscale,anchor:{horizontal,vertical}});
  if(!result.ok)return setFrameError(result.message);
  setFrameError('');onChange(result.graphic);
 };
 const grid=useMemo(():RepeatGrid|null=>{
  if(Object.values(repeat).some(v=>!v.trim()||!Number.isFinite(Number(v))))return null;
  return {rows:Number(repeat.rows),columns:Number(repeat.columns),columnStep:{x:Number(repeat.stepX),y:0,
   rotation:Number(repeat.turn),scale:Number(repeat.scale)/100},rowStep:{x:0,y:Number(repeat.stepY)}};
 },[repeat]);
 const preview=useMemo(()=>draft&&grid?previewVectorRepeat(graphic,activeIndex,grid):undefined,[draft,grid,graphic,activeIndex]);
 useEffect(()=>{onGhosts(preview?.ok?preview.ghosts:empty);},[onGhosts,preview]);
 useEffect(()=>()=>onGhosts(empty),[onGhosts]);
 const apply=()=>{
  if(!grid)return;
  const result=applyVectorRepeat(graphic,activeIndex,grid);
  if(!result.ok)return setRepeatError(result.message);
  setRepeatError('');setDraft(false);onChange(result.graphic);
 };
 const feedback=repeatError||(draft&&!grid?'Enter a number for each repeat value.':preview&&!preview.ok?preview.message:'');
 return <div className="space-y-2">
  <details className="rounded border border-white/15 p-2 text-sm">
   <summary className="cursor-pointer">Safe-frame placement</summary>
   <fieldset className="my-2 max-h-24 overflow-auto">
    <legend>Paths to arrange</legend>
    <p className="text-xs text-white/65">If none are checked, use the active path.</p>
    {graphic.paths.map((path,i)=><label key={i} className="block"><input type="checkbox" checked={picked.includes(i)}
     onChange={e=>setSelected(list=>e.target.checked?[...list,i]:list.filter(n=>n!==i))}/> {i+1}. {path.name}</label>)}
   </fieldset>
   <p className="text-xs text-white/65">{safeFrame?'Uses the chosen artboard’s safe guide.':'Uses the 1000 × 1000 artboard.'}</p>
   <div className="my-2 grid grid-cols-2 gap-2">
    <label>Horizontal anchor<select className={field} value={horizontal} onChange={e=>setHorizontal(e.target.value as typeof horizontal)}>
     <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
    </select></label>
    <label>Vertical anchor<select className={field} value={vertical} onChange={e=>setVertical(e.target.value as typeof vertical)}>
     <option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option>
    </select></label>
    <label>Extra safe margin<input type="number" className={field} min="0" value={margin} onChange={e=>setMargin(e.target.value)}/></label>
    <label className="self-end pb-1"><input type="checkbox" checked={upscale} onChange={e=>setUpscale(e.target.checked)}/> Allow enlargement</label>
   </div>
   <div className="flex flex-wrap gap-2">
    <button type="button" className={button} onClick={()=>place('fit')}>Fit to safe frame</button>
    <button type="button" className={button} onClick={()=>place('place')}>Place without scaling</button>
   </div>
   {frameError&&<p role="alert" className="mt-2 text-red-300">{frameError}</p>}
  </details>
  <details className="rounded border border-white/15 p-2 text-sm" onToggle={e=>{if(!e.currentTarget.open)setDraft(false);}}>
   <summary className="cursor-pointer">Step &amp; repeat path</summary>
   <p className="my-2 text-xs text-white/65">Rows and columns include the active path. Turn and scale apply per column.</p>
   <div className="mb-2 grid grid-cols-2 gap-2">
    {([['rows','Repeat rows'],['columns','Repeat columns'],['stepX','Column spacing'],['stepY','Row spacing'],['turn','Turn per column (°)'],['scale','Scale per column (%)']] as const)
     .map(([key,label])=><label key={key}>{label}<input type="number" className={field} step={key==='rows'||key==='columns'?1:'any'}
      value={repeat[key]} onChange={e=>{setRepeat(config=>({...config,[key]:e.target.value}));setRepeatError('');}}/></label>)}
   </div>
   <div className="flex flex-wrap gap-2">
    {!draft?<button type="button" className={button} onClick={()=>{setRepeatError('');setDraft(true);}}>Preview repeat</button>:<>
     <button type="button" className={button} disabled={!preview?.ok} onClick={apply}>Apply repeat</button>
     <button type="button" className={button} onClick={()=>{setRepeatError('');setDraft(false);}}>Cancel repeat</button>
    </>}
   </div>
   {preview?.ok&&<p role="status" className="mt-2 text-xs text-white/65">{preview.ghosts.length} draft copies</p>}
   {feedback&&<p role="alert" className="mt-2 text-red-300">{feedback}</p>}
  </details>
 </div>;
}
