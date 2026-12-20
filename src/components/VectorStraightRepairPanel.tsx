import {useEffect,useState} from 'react';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {MAX_REPAIR_TOLERANCE,planVectorStraightRepairInGraphic,straightRepairGraphicRestriction,type VectorStraightRepairPlan} from '../utils/vectorStraightPathRepair';

const button='rounded-md border border-white/20 px-2 py-1.5 hover:bg-white/10 disabled:opacity-40';
const PREVIEW_DELAY=220;
type Draft={source:VectorGraphic;tolerance:number;anchor:number;plan?:(VectorStraightRepairPlan&{graphic:VectorGraphic});error?:string};

export function VectorStraightRepairPanel({graphic,index,anchor,disabled,onApply}:{graphic:VectorGraphic;index:number;anchor:number;disabled:boolean;onApply:(next:VectorGraphic,anchor:number)=>void}){
  const [open,setOpen]=useState(false);
  const [tolerance,setTolerance]=useState(2);
  const [rawDraft,setDraft]=useState<Draft>();
  const path=graphic.paths[index];
  const unsupported=straightRepairGraphicRestriction(graphic,index);
  const selectedAnchor=path?Math.max(0,Math.min(path.nodes.length-1,anchor)):0;
  useEffect(()=>{
    if(!open||disabled||!path||unsupported)return;
    const timer=window.setTimeout(()=>{
      try{setDraft({source:graphic,tolerance,anchor:selectedAnchor,plan:planVectorStraightRepairInGraphic(graphic,index,tolerance,selectedAnchor)});}
      catch(e){setDraft({source:graphic,tolerance,anchor:selectedAnchor,error:e instanceof Error?e.message:'Could not simplify this path.'});}
    },PREVIEW_DELAY);
    return ()=>window.clearTimeout(timer);
  },[open,disabled,graphic,index,path,selectedAnchor,tolerance,unsupported]);
  if(!path)return null;
  const draft=open&&!disabled&&!unsupported&&rawDraft?.source===graphic&&rawDraft.tolerance===tolerance&&rawDraft.anchor===selectedAnchor?rawDraft:undefined;
  const plan=draft?.plan;
  return <details className="text-sm border border-white/15 rounded-md p-2" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer">Simplify straight path</summary>
    {unsupported?<p className="text-xs text-white/65 mt-2" role="status">{unsupported}</p>:<>
      <p className="text-xs text-white/65 my-2">Remove unnecessary points within the tolerance. Corners, the selected anchor and the path’s topology stay intact.</p>
      <label className="block mt-2">Simplification tolerance
        <input aria-label="Simplification tolerance" className="w-full" type="range" min={0} max={MAX_REPAIR_TOLERANCE} step={.25}
          value={tolerance} disabled={disabled} onChange={e=>setTolerance(Number(e.target.value))}/>
      </label>
      <output className="text-xs text-white/65">{tolerance} artboard units</output>
      {draft?.error&&<p role="alert" className="text-red-300 mt-2">{draft.error}</p>}
      {!draft&&open&&!disabled&&<p role="status" className="text-xs text-white/65 mt-2">Checking path geometry…</p>}
      {plan&&(
        plan.removedCount>0?<div className="mt-2">
          <div className="grid grid-cols-2 gap-2">
            <figure><figcaption className="text-xs text-white/65 mb-1">Before · {path.nodes.length}</figcaption>
              <img alt="Straight path before simplification" src={vectorDataUrl({title:'Before simplification',paths:[path]})}
                className="block w-full aspect-square bg-[#10141b] border border-white/15 rounded"/></figure>
            <figure><figcaption className="text-xs text-white/65 mb-1">After · {plan.after.nodes.length}</figcaption>
              <img alt="Unapplied straight path simplification" src={vectorDataUrl({title:'After simplification',paths:[plan.after]})}
                className="block w-full aspect-square bg-[#10141b] border border-white/15 rounded"/></figure>
          </div>
          <p role="status" className="text-xs text-white/65 mt-2">{plan.removedCount} removable {plan.removedCount===1?'anchor':'anchors'}; measured deviation ≤ {Math.ceil(plan.maxDeviation*1000)/1000} units. Nothing changes until Apply.</p>
          <button type="button" className={`mt-2 ${button}`} disabled={disabled} onClick={()=>onApply(plan.graphic,plan.selectedAnchor)}>Apply simplification</button>
          <p className="text-xs text-white/65 mt-1">Use the workspace’s Undo vector edit to revert.</p>
        </div>:<p role="status" className="text-xs text-white/65 mt-2">No safe points to remove at this tolerance.</p>
      )}
    </>}
  </details>;
}
