import {useState} from 'react';
import {vectorDataUrl,type VectorGraphic} from '../utils/vectorForge';
import {editableVectorMaskIndices,previewVectorClipEdit,type VectorClipEdit} from '../utils/vectorClipEditing';

const button='rounded-md border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10 disabled:opacity-40';
const select='mt-1 block w-full rounded border border-white/20 bg-[#12151c] px-2 py-1.5 text-xs';
const checker={backgroundColor:'#334155',backgroundImage:'conic-gradient(#253143 25%, #334155 0 50%, #253143 0 75%, #334155 0)',backgroundSize:'16px 16px'};
type Draft={before:VectorGraphic;after:VectorGraphic;url:string;message:string};
const message=(error:unknown)=>error instanceof Error?error.message:'Unable to prepare the clipping edit.';

export function VectorClipLinkPanel({graphic,target,onChange,disabled=false}:{
 graphic:VectorGraphic;target:number;
 onChange:(before:VectorGraphic,after:VectorGraphic)=>void;
 disabled?:boolean;
}){
 const existing=graphic.clips?.find(c=>c.target===target);
 const sources=editableVectorMaskIndices(graphic,target);
 const [source,setSource]=useState(existing?.source===undefined?'':String(existing.source));
 const [rule,setRule]=useState<'nonzero'|'evenodd'>(existing?.rule??'nonzero');
 const [hide,setHide]=useState(false);
 const [pending,setPending]=useState<Draft>();
 const [error,setError]=useState('');
 const [status,setStatus]=useState('');
 const draft=pending?.before===graphic?pending:undefined;
 const targetIsMask=Boolean(graphic.clips?.some(c=>c.source===target));
 const canMake=!disabled&&!targetIsMask&&sources.length>0;
 const chosen=source!==''&&sources.includes(Number(source));
 const canHide=canMake&&chosen&&!graphic.paths[Number(source)]?.locked&&!graphic.paths[Number(source)]?.hidden;
 function invalidate(){setPending(undefined);setError('');setStatus('');}
 function preview(action:VectorClipEdit){
  invalidate();
  try{
   const after=previewVectorClipEdit(graphic,target,action);
   setPending({before:graphic,after,url:vectorDataUrl(after),
    message:action.kind==='unlink'?'Clipping link removed.':'Clipping link applied.'});
  }catch(e){setError(message(e));}
 }
 function apply(){
  if(disabled||!draft)return;
  onChange(draft.before,draft.after);setPending(undefined);setHide(false);
  setStatus(draft.message);
 }
 return <details className="space-y-2 rounded-md border border-white/15 p-2 text-sm">
  <summary className="cursor-pointer">Clipping mask</summary>
  {existing&&<p className="text-xs text-white/70">Current mask: {graphic.paths[existing.source].name} ({existing.rule==='evenodd'?'even–odd':'nonzero'}).</p>}
  {targetIsMask?<p className="text-xs text-white/70">This path masks other artwork. A mask can’t also be clipped.</p>
   :!sources.length?<p className="text-xs text-white/70">Draw another closed path to use as a mask.</p>:<>
   <p className="text-xs text-white/65">Choose a closed layer. Only the selected artwork is clipped; the mask’s own paint stays unchanged by default.</p>
   <label className="block text-xs">Mask path
    <select aria-label="Mask path" className={select} disabled={!canMake} value={chosen?source:''} onChange={event=>{
     invalidate();setHide(false);const value=event.target.value;setSource(value);
     setRule(value===''?'nonzero':graphic.paths[Number(value)].fillRule??'nonzero');
    }}>
     <option value="">Choose a closed mask</option>
     {sources.map(i=><option value={i} key={i}>{graphic.paths[i].name} (path {i+1})</option>)}
    </select>
   </label>
   <label className="block text-xs">Clipping rule
    <select aria-label="Clipping rule" className={select} disabled={!canMake||!chosen} value={rule}
      onChange={event=>{invalidate();setRule(event.target.value==='evenodd'?'evenodd':'nonzero');}}>
     <option value="nonzero">Nonzero winding</option><option value="evenodd">Even–odd</option>
    </select>
   </label>
   <label className="flex items-center gap-2 text-xs">
    <input type="checkbox" checked={hide&&canHide} disabled={!canHide} onChange={event=>{invalidate();setHide(event.target.checked);}}/> Hide the mask’s own paint
   </label>
   {hide&&<p className="text-xs text-white/65">Sets mask opacity to zero without deleting paint. Removing the link does not restore opacity; use Undo vector edit or Path appearance.</p>}
   <button className={button} type="button" disabled={!canMake||!chosen} onClick={()=>preview({kind:'link',source:Number(source),rule,hideMaskPaint:hide&&canHide})}>Preview clipping</button>
  </>}
  {existing&&<button className={button} type="button" disabled={disabled} onClick={()=>preview({kind:'unlink'})}>Preview removing clip</button>}
  {draft&&<div className="space-y-2 rounded border border-white/15 p-2">
   <p className="text-xs text-white/65">Preview only. Your drawing is unchanged until you apply.</p>
   <img alt="Unapplied clipping preview" className="h-32 w-full object-contain" src={draft.url} style={checker}/>
   <div className="flex flex-wrap gap-2">
    <button className={button} type="button" disabled={disabled} onClick={apply}>Apply clipping change</button>
    <button className={button} type="button" onClick={invalidate}>Cancel clipping preview</button>
   </div>
  </div>}
  {status&&<p role="status" className="text-xs text-white/80">{status}</p>}
  {error&&<p role="alert" className="text-xs text-red-300">{error}</p>}
 </details>;
}
