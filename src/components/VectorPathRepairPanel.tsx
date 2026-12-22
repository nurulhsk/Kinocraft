import {MAX_VECTOR_PATHS} from '../utils/vectorLimits';
import {isVectorClipLinked,replaceUnlinkedVectorPath} from '../utils/vectorClip';
import {useId,useState} from 'react';
import {VectorGradientPaint} from './VectorGradientControls';
import {pathData,validateVectorGraphic,type VectorGraphic,type VectorPath} from '../utils/vectorForge';
import {vectorStrokeProps} from '../utils/vectorStroke';
import {simplifyExactVectorBezierPath} from '../utils/vectorBezierSimplify';
import {splitClosedVectorPath} from '../utils/vectorClosedPathSplit';

const field='rounded-md border border-white/20 bg-[#12151c] px-2 py-1.5 w-full';
const button='rounded-md border border-white/20 px-2 py-1.5 hover:bg-white/10 disabled:opacity-40';
type Draft={source:VectorGraphic; index:number; next:VectorGraphic; replacement:VectorPath[]; summary:string};

function viewBox(path:VectorPath):string {
  const points=path.nodes.flatMap(p=>[[p.x,p.y],...(p.in?[p.in]:[]),...(p.out?[p.out]:[])]);
  const x0=Math.min(...points.map(p=>p[0])),x1=Math.max(...points.map(p=>p[0]));
  const y0=Math.min(...points.map(p=>p[1])),y1=Math.max(...points.map(p=>p[1]));
  const pad=Math.max(24,path.width*2,(x1-x0+y1-y0)*.04);
  return `${x0-pad} ${y0-pad} ${x1-x0+2*pad} ${y1-y0+2*pad}`;
}
function Preview({paths,box,label,id,kind}:{paths:VectorPath[];box:string;label:string;id:string;kind:'before'|'after'}){
  return <svg role="img" aria-label={label} viewBox={box} className="w-full h-28 bg-[#10141b] border border-white/15 rounded"
    style={{display:'block',width:'100%',maxHeight:140}}>
    <defs>{paths.map((p,i)=>p.gradient&&p.closed?<VectorGradientPaint key={i} id={`${id}-${i}`} gradient={p.gradient}/>:null)}</defs>
    {paths.map((p,i)=><path key={i} data-repair-preview={kind} d={pathData(p)}
      fill={p.gradient&&p.closed?`url(#${id}-${i})`:p.fill} fillRule={p.fillRule} {...vectorStrokeProps(p)}/>)}
    {paths.flatMap((p,i)=>p.nodes.map((node,n)=><circle key={`${i}-${n}`} aria-hidden="true" cx={node.x} cy={node.y}
      r={3.5} fill="#66e0c2" stroke="#10141b" strokeWidth={1} vectorEffect="non-scaling-stroke"/>))}
  </svg>;
}

export function VectorPathRepairPanel({graphic,index,onApply}:{graphic:VectorGraphic;index:number;onApply:(next:VectorGraphic,index:number)=>void}){
  const id=useId().replace(/:/g,'');
  const [mode,setMode]=useState<'simplify'|'seam'>('simplify');
  const [first,setFirst]=useState(0);
  const [second,setSecond]=useState(2);
  const [rawDraft,setDraft]=useState<Draft>();
  const [error,setError]=useState('');
  const path=graphic.paths[index];
  if(!path)return null;
  const clipLinked=isVectorClipLinked(graphic,index);
  const unsupported=clipLinked?'Path Repair leaves clipped artwork and shared masks unchanged.':
    path.contours?.length?'Select a single contour. Path Repair leaves compound paths and their holes unchanged.':
    mode==='seam'&&!path.closed?'Seam split needs a closed path.':
    mode==='seam'&&path.strokeStyle?.dash?.length?'Remove the dash pattern before splitting a closed seam.':'';
  const draft=!unsupported&&rawDraft?.source===graphic&&rawDraft.index===index?rawDraft:undefined;
  const invalidate=()=>{setDraft(undefined);setError('');};
  function preview(){
    if(unsupported)return;
    invalidate();
    try{
      let replacement:VectorPath[],summary:string;
      if(mode==='simplify'){
        const result=simplifyExactVectorBezierPath(path);
        if(!result.removedCount)throw new Error('No exact Bézier subdivisions could be removed. The path is unchanged.');
        replacement=[result.path];
        summary=`${result.removedCount} redundant ${result.removedCount===1?'anchor':'anchors'} removed without reshaping the curve.`;
      }else{
        if(graphic.paths.length>=MAX_VECTOR_PATHS)throw new Error(`Seam split would exceed the drawing’s ${MAX_VECTOR_PATHS}-path limit.`);
        replacement=splitClosedVectorPath(path,first,second);
        summary='Two editable closed paths. The original curves are retained; the new seam is straight.';
      }
      const next=replaceUnlinkedVectorPath(graphic,index,replacement);
      validateVectorGraphic(next);
      setDraft({source:graphic,index,next,replacement,summary});
    }catch(e){setError(e instanceof Error?e.message:'Could not preview this path repair.');}
  }
  return <details className="text-sm border border-white/15 rounded-md p-2">
    <summary className="cursor-pointer">Path Repair</summary>
    {clipLinked||path.contours?.length?<p role="status" className="text-xs text-white/65 mt-2">{unsupported}</p>:<>
      <p className="text-xs text-white/65 my-2">Preview an exact curve cleanup or a new seam before editing the drawing.</p>
      <label className="block">Repair operation
        <select className={field} value={mode} onChange={e=>{setMode(e.target.value==='seam'?'seam':'simplify');invalidate();}}>
          <option value="simplify">Simplify exact Bézier subdivisions</option>
          <option value="seam">Split closed path along seam</option>
        </select>
      </label>
      {unsupported?<p className="text-xs text-white/65 mt-2" role="status">{unsupported}</p>:<>
        {mode==='seam'&&<div className="grid grid-cols-2 gap-2 mt-2">
          <label>First seam anchor<select className={field} value={first} onChange={e=>{setFirst(Number(e.target.value));invalidate();}}>
            {path.nodes.map((_,i)=><option key={i} value={i}>Point {i+1}</option>)}
          </select></label>
          <label>Second seam anchor<select className={field} value={second} onChange={e=>{setSecond(Number(e.target.value));invalidate();}}>
            {path.nodes.map((_,i)=><option key={i} value={i}>Point {i+1}</option>)}
          </select></label>
        </div>}
        {mode==='seam'&&(path.gradient||path.width>0&&path.stroke!=='none')&&<p className="text-xs text-white/65 mt-2">
          Strokes follow the new seam. Gradients are recalculated for each piece.
        </p>}
        <button type="button" className={`mt-2 ${button}`} onClick={preview}>{mode==='seam'?'Preview closed seam':'Preview exact simplification'}</button>
      </>}
      {error&&<p className="text-red-300 mt-2" role="alert">{error}</p>}
      {draft&&<div className="mt-2">
        <div className="grid grid-cols-2 gap-2">
          <figure><figcaption className="text-xs text-white/65 mb-1">Before</figcaption>
            <Preview paths={[path]} box={viewBox(path)} label="Path repair before" id={`${id}-before`} kind="before"/>
          </figure>
          <figure><figcaption className="text-xs text-white/65 mb-1">After</figcaption>
            <Preview paths={draft.replacement} box={viewBox(path)} label="Path repair after" id={`${id}-after`} kind="after"/>
          </figure>
        </div>
        <p className="text-xs text-white/65 mt-2" role="status">{draft.summary} The drawing is unchanged until Apply.</p>
        <div className="flex flex-wrap gap-2 mt-2">
          <button type="button" className={button} onClick={()=>{onApply(draft.next,draft.index);invalidate();}}>Apply path repair</button>
          <button type="button" className={button} onClick={invalidate}>Cancel repair preview</button>
        </div>
      </div>}
    </>}
  </details>;
}
