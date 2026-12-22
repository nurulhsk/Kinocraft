import {MAX_VECTOR_PATHS} from '../utils/vectorLimits';
import {isVectorClipLinked,replaceUnlinkedVectorPath} from '../utils/vectorClip';
import {useState} from 'react';
import {pathData,validateVectorGraphic,type VectorGraphic,type VectorPath} from '../utils/vectorForge';
import {vectorStrokeProps} from '../utils/vectorStroke';
import {splitVectorPathAtArc} from '../utils/vectorArcPathSplit';
import {trimVectorPath} from '../utils/vectorPathTrim';

const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 w-full';
const button='rounded-md border border-white/20 px-2 py-1.5 hover:bg-white/10 disabled:opacity-40';

type Draft={
  source:VectorGraphic;
  index:number;
  next:VectorGraphic;
  pieces:VectorPath[];
  cuts:{x:number;y:number}[];
  status:string;
};
function previewBox(path:VectorPath):string {
  const coords=path.nodes.flatMap(n=>[[n.x,n.y],...(n.in?[n.in]:[]),...(n.out?[n.out]:[])]);
  const x0=Math.min(...coords.map(p=>p[0])),y0=Math.min(...coords.map(p=>p[1]));
  const x1=Math.max(...coords.map(p=>p[0])),y1=Math.max(...coords.map(p=>p[1]));
  const pad=Math.max(28,path.width*2,(x1-x0+y1-y0)*.04);
  return `${x0-pad} ${y0-pad} ${x1-x0+2*pad} ${y1-y0+2*pad}`;
}

export function VectorPathArcPanel({graphic,index,onApply}:{graphic:VectorGraphic;index:number;onApply:(next:VectorGraphic,index:number)=>void}){
  const [mode,setMode]=useState<'trim'|'divide'>('trim');
  const [first,setFirst]=useState('20');
  const [last,setLast]=useState('80');
  const [divide,setDivide]=useState('50');
  const [rawDraft,setDraft]=useState<Draft>();
  const [error,setError]=useState('');
  const path=graphic.paths[index];
  if(!path)return null;
  const unsupported=isVectorClipLinked(graphic,index)?'Remove this path’s clipping link before trimming or dividing it.':
    path.contours?.length?'Select a single open contour to trim or divide. Compound paths are not supported.':
    path.closed?'Select an open path to trim or divide.':
    path.strokeStyle?.dash?.length?'Remove the dash pattern before trimming or dividing.':'';
  const draft=!unsupported&&rawDraft?.source===graphic&&rawDraft.index===index?rawDraft:undefined;
  const invalidate=()=>{setDraft(undefined);setError('');};
  function preview(){
    if(unsupported)return;
    invalidate();
    try{
      let pieces:VectorPath[],cuts:{x:number;y:number}[],status:string;
      if(mode==='trim'){
        if(!first.trim()||!last.trim())throw new Error('Enter both trim percentages.');
        const result=trimVectorPath(path,{startPercent:Number(first),endPercent:Number(last)});
        if(!result.changed)throw new Error('The selected range already covers the entire path.');
        pieces=[result.path];cuts=[result.start,result.end];status=`Keep ${Number(first)}%–${Number(last)}% of the path.`;
      }else{
        if(!divide.trim())throw new Error('Enter a divide percentage.');
        if(graphic.paths.length>=MAX_VECTOR_PATHS)throw new Error(`Divide would exceed the drawing’s ${MAX_VECTOR_PATHS}-path limit.`);
        const result=splitVectorPathAtArc(path,{fraction:Number(divide)/100});
        pieces=result.pieces;cuts=[result.location];status=`Two editable paths divided at ${Number(divide)}%.`;
      }
      // Validate the complete drawing, then preserve untouched paths by reference.
      const candidate=replaceUnlinkedVectorPath(graphic,index,pieces);
      validateVectorGraphic(candidate);
      setDraft({source:graphic,index,next:candidate,pieces,cuts,status});
    }catch(e){setError(e instanceof Error?e.message:'Could not preview this path operation.');}
  }
  return <details className="text-sm border border-white/15 rounded-md p-2">
    <summary className="cursor-pointer">Trim or divide by distance</summary>
    {unsupported?<p className="text-xs text-white/65 mt-2" role="status">{unsupported}</p>:<>
      <p className="text-xs text-white/65 my-2">Percentages follow the length of the curve, not the number of anchors. Preview before applying.</p>
      <label className="block">Path operation
        <select className={field} value={mode} onChange={e=>{setMode(e.target.value==='divide'?'divide':'trim');invalidate();}}>
          <option value="trim">Trim to range</option><option value="divide">Divide into two paths</option>
        </select>
      </label>
      {mode==='trim'?<div className="grid grid-cols-2 gap-2 mt-2">
        <label>Trim start (%)<input className={field} type="number" min={0} max={100} step="any" value={first} onChange={e=>{setFirst(e.target.value);invalidate();}}/></label>
        <label>Trim end (%)<input className={field} type="number" min={0} max={100} step="any" value={last} onChange={e=>{setLast(e.target.value);invalidate();}}/></label>
      </div>:<label className="block mt-2">Divide at (%)<input className={field} type="number" min={0} max={100} step="any" value={divide} onChange={e=>{setDivide(e.target.value);invalidate();}}/></label>}
      <button type="button" className={`mt-2 ${button}`} onClick={preview}>{mode==='trim'?'Preview trim':'Preview divide'}</button>
      {error&&<p className="text-red-300 mt-2" role="alert">{error}</p>}
      {draft&&<div className="mt-2">
        <svg role="img" aria-label="Unapplied path preview" viewBox={previewBox(path)} className="w-full h-32 bg-[#10141b] border border-white/15 rounded"
          style={{display:'block',width:'100%',maxHeight:150}}>
          <path d={pathData(path)} fill="none" stroke="#a3afbd" strokeWidth={1} strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>
          {draft.pieces.map((p,i)=><path key={i} data-arc-preview-piece={i} d={pathData(p)} fill={p.fill} {...vectorStrokeProps(p)}/>)}
          {draft.cuts.map((c,i)=><circle key={i} cx={c.x} cy={c.y} r={5} fill="#66e0c2" stroke="#10141b" strokeWidth={1} vectorEffect="non-scaling-stroke"/>)}
        </svg>
        <p className="text-xs text-white/65 mt-2" role="status">{draft.status} The drawing is unchanged until Apply.</p>
        <div className="flex flex-wrap gap-2 mt-2">
          <button type="button" className={button} onClick={()=>{onApply(draft.next,draft.index);invalidate();}}>{mode==='trim'?'Apply trim':'Apply divide'}</button>
          <button type="button" className={button} onClick={invalidate}>Cancel path preview</button>
        </div>
      </div>}
    </>}
  </details>;
}
