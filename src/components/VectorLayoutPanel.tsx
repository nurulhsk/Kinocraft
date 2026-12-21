import {useId,useState} from 'react';
import {layoutVectorPaths,vectorLayoutKeyRestriction,vectorLayoutRestriction,VECTOR_LAYOUT_CLIP_MESSAGE,type AlignEdge,type LayoutAxis} from '../utils/vectorLayout';
import type {VectorGraphic} from '../utils/vectorForge';
type Props={graphic:VectorGraphic;activeIndex:number;onChange:(graphic:VectorGraphic)=>void};
const button='rounded border border-white/20 px-2 py-1 hover:bg-white/10 disabled:opacity-40';
export function VectorLayoutPanel({graphic,activeIndex,onChange}:Props){
 const [indexSet,setIndexSet]=useState<number[]>([]);
 const [axis,setAxis]=useState<LayoutAxis>('x');
 const [target,setTarget]=useState<'canvas'|'selection'|'key'>('canvas');
 const [error,setError]=useState('');
 const id=useId();
 const checked=indexSet.filter(i=>graphic.paths[i]);
 const selected=checked.length?checked:[activeIndex];
 const alignmentPaths=target==='key'?checked.filter(i=>i!==activeIndex):selected;
 const distributionIssue=selected.map(i=>vectorLayoutRestriction(graphic,i)).find(Boolean);
 const selectionIssue=(target==='key'?vectorLayoutKeyRestriction(graphic,activeIndex):'')||
  alignmentPaths.map(i=>vectorLayoutRestriction(graphic,i)).find(Boolean);
 const run=(kind:'align'|'distribute',edge:AlignEdge='center')=>{
  const result=kind==='distribute'?layoutVectorPaths(graphic,selected,{kind,axis}):
   layoutVectorPaths(graphic,alignmentPaths,target==='key'?{kind,axis,edge,to:'key',key:activeIndex}:{kind,axis,edge,to:target});
  if(result.ok){onChange(result.graphic);setError('');}else setError(result.message);
 };
 return <details className="rounded border border-white/15 p-2 text-sm">
  <summary className="cursor-pointer">Align and distribute paths</summary>
  <fieldset className="mt-2 max-h-32 overflow-auto" aria-describedby={id}>
   <legend>Paths</legend>
   <p id={id} className="text-xs text-white/65">For fixed-reference alignment, check the paths to move and choose the reference in the Path menu. Distribution needs at least 3.</p>
   {graphic.paths.map((path,i)=>{
    const restriction=vectorLayoutRestriction(graphic,i);
    return <label key={i} className="block"><input type="checkbox" checked={checked.includes(i)} disabled={Boolean(restriction)&&!checked.includes(i)}
     onChange={event=>{setIndexSet(previous=>event.target.checked?[...previous,i]:previous.filter(id=>id!==i));setError('');}}/> {i+1}. {path.name}{restriction&&<span className="text-xs text-white/65"> · {restriction===VECTOR_LAYOUT_CLIP_MESSAGE?'Clip linked':'Locked or hidden'}</span>}</label>;
   })}
  </fieldset>
  <div className="my-2 flex flex-wrap gap-2">
   <label>Axis <select className="bg-[#1a1e27]" value={axis} onChange={event=>setAxis(event.target.value as LayoutAxis)}>
    <option value="x">Horizontal</option><option value="y">Vertical</option>
   </select></label>
   <label>Align to <select className="bg-[#1a1e27]" value={target} onChange={event=>setTarget(event.target.value as typeof target)}>
    <option value="canvas">Artboard</option><option value="selection">Selection</option><option value="key">Active path (fixed reference)</option>
   </select></label>
  </div>
  {target==='key'&&<p className="mb-2 text-xs text-white/75">Fixed reference: {graphic.paths[activeIndex]?.name??'None'}. Only checked paths other than this reference move.</p>}
  <div className="flex flex-wrap gap-2">
   {(['start','center','end'] as const).map((edge,i)=><button key={edge} className={button} type="button" disabled={Boolean(selectionIssue)||alignmentPaths.length<(target==='selection'?2:1)}
    onClick={()=>run('align',edge)}>Align {(axis==='x'?['left','center','right']:['top','middle','bottom'])[i]}</button>)}
   <button className={button} type="button" disabled={Boolean(distributionIssue)||selected.length<3} onClick={()=>run('distribute')}>Distribute equal gaps</button>
  </div>
  {selectionIssue?<p className="mt-2 text-white/75" role="status">{selectionIssue}</p>:error&&<p className="mt-2 text-red-300" role="alert">{error}</p>}
 </details>;
}
