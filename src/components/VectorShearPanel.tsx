import {useState} from 'react';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {shearVectorPath,vectorShearRestriction} from '../utils/vectorShear';

export function VectorShearPanel({graphic,index,disabled,onApply}:{graphic:VectorGraphic;index:number;disabled:boolean;onApply:(next:VectorGraphic)=>void}){
 const [open,setOpen]=useState(false);
 const [axis,setAxis]=useState<'x'|'y'>('x');
 const [angle,setAngle]=useState('0');
 const [pivot,setPivot]=useState('500');
 const issue=vectorShearRestriction(graphic,index);
 let preview:VectorGraphic|undefined;
 let error='';
 if(open&&!issue)try{
  if(!angle.trim()||!pivot.trim())throw new Error('Enter both the angle and pivot.');
  preview=shearVectorPath(graphic,index,{axis,degrees:Number(angle),pivot:Number(pivot)});
 }catch(e){error=e instanceof Error?e.message:'Skew could not be previewed.';}
 const control='border border-white/20 rounded bg-[#12151c] p-1 w-full';
 return <details className="text-sm border border-white/15 rounded-md p-2" onToggle={e=>setOpen(e.currentTarget.open)}>
   <summary className="cursor-pointer">Skew · editable geometry</summary>
   {open&&(issue?<p role="status">{issue}</p>:<>
    <p className="mt-2 text-xs text-white/65">Skew moves anchors and Bézier handles together. Solid fills and compound holes remain editable.</p>
    <div className="grid grid-cols-3 gap-2 my-2">
     <label>Direction<select className={control} value={axis} onChange={e=>setAxis(e.target.value==='x'?'x':'y')} disabled={disabled}><option value="x">Horizontal</option><option value="y">Vertical</option></select></label>
     <label>Angle °<input className={control} type="number" min={-75} max={75} step="any" value={angle} onChange={e=>setAngle(e.target.value)} disabled={disabled}/></label>
     <label>Fixed {axis==='x'?'Y':'X'}<input className={control} type="number" min={0} max={1000} step="any" value={pivot} onChange={e=>setPivot(e.target.value)} disabled={disabled}/></label>
    </div>
    <div className="grid grid-cols-2 gap-2">
     <figure><figcaption>Before</figcaption><img className="w-full border border-white/15" src={vectorDataUrl(graphic)} alt="Original before skew"/></figure>
     <figure><figcaption>Preview</figcaption><img className="w-full border border-white/15" src={vectorDataUrl(preview??graphic)} alt="Unapplied skew preview"/></figure>
    </div>
    {error&&<p role="alert" className="text-red-300">{error}</p>}
    <button type="button" className="border border-white/20 rounded px-2 py-1 mt-2 disabled:opacity-40" disabled={disabled||!preview||preview===graphic} onClick={()=>{if(preview&&preview!==graphic&&!disabled){onApply(preview);setAngle('0');}}}>Apply skew</button>
   </>)}
 </details>;
}
