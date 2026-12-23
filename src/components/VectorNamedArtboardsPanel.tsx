import {useEffect,useState} from 'react';
import type {VectorGraphic} from '../utils/vectorForge';
import {addVectorArtboard,updateVectorArtboard,removeVectorArtboard,MAX_VECTOR_ARTBOARDS,type VectorArtboardFrame,type VectorArtboardDraft,type VectorNamedArtboard} from '../utils/vectorNamedArtboards';
const field='w-full rounded border border-white/20 bg-[#12151c] px-2 py-1 text-xs';
const button='rounded border border-white/20 px-2 py-1 text-xs hover:bg-white/10 disabled:opacity-40';
const full={x:0,y:0,width:1000,height:1000};
type DraftText={name:string;x:string;y:string;width:string;height:string;margin:string};
function initialDraft(board:VectorNamedArtboard|undefined,frame:VectorArtboardFrame|undefined,boards:readonly VectorNamedArtboard[]):DraftText{
 let n=1;while(boards.some(b=>b.name.toLowerCase()==='artboard '+n))n++;
 const rect=board??frame??full;
 return {name:board?.name??'Artboard '+n,x:String(rect.x),y:String(rect.y),width:String(rect.width),height:String(rect.height),margin:String(board?.margin??0)};
}
function readDraft(input:DraftText):VectorArtboardDraft{
 const numeric=(key:Exclude<keyof DraftText,'name'>)=>{
  if(!input[key].trim())throw Error('Fill every artboard geometry field.');
  return Number(input[key]);
 };
 return {name:input.name,x:numeric('x'),y:numeric('y'),width:numeric('width'),height:numeric('height'),margin:numeric('margin')};
}
export function VectorNamedArtboardsPanel({graphic,activeId,guideFrame,onSelect,onApply,disabled=false}:{
 graphic:VectorGraphic;activeId?:string;guideFrame?:VectorArtboardFrame;
 onSelect:(id:string|null)=>void;onApply:(before:VectorGraphic,after:VectorGraphic)=>void;disabled?:boolean;
}){
 const boards=graphic.artboards??[],active=boards.find(b=>b.id===activeId);
 const [draft,setDraft]=useState(()=>initialDraft(active,guideFrame,boards));
 const [problem,setProblem]=useState('');
 // Artboard editing is a local draft; a single Apply/Add/Delete commits
 // one history snapshot. Unrelated artwork edits do not reset typed values.
 useEffect(()=>{
  setDraft(initialDraft(active,guideFrame,boards));setProblem('');
 },[active?.id,active?.name,active?.x,active?.y,active?.width,active?.height,active?.margin,
   guideFrame?.x,guideFrame?.y,guideFrame?.width,guideFrame?.height,boards.length]);
 const run=(op:'add'|'update'|'remove')=>{
  setProblem('');
  try{
   if(op==='add'){
    const next=addVectorArtboard(graphic,readDraft(draft));
    onApply(graphic,next);onSelect(next.artboards!.at(-1)!.id);
   }else if(active&&op==='update')onApply(graphic,updateVectorArtboard(graphic,active.id,readDraft(draft)));
   else if(active){
    const next=removeVectorArtboard(graphic,active.id);
    onApply(graphic,next); // Keep the requested ID; parent falls back now and Undo can restore that exact active board.
   }
  }catch(error){setProblem(error instanceof Error?error.message:'Could not edit the named artboard.');}
 };
 return <details className="space-y-2 rounded border border-white/15 p-2 text-xs">
  <summary className="cursor-pointer text-sm">Document artboards ({boards.length})</summary>
  <p className="text-white/65">Named export frames are saved with the drawing. They share the editable 1000 × 1000 artwork; moving a frame does not move the artwork. Select a frame for guides, snapping and SVG export.</p>
  <fieldset className="space-y-2" disabled={disabled}>
   <label className="block">Active artboard <select className={field} value={active?.id??''} onChange={e=>onSelect(e.target.value||null)}>
    <option value="">Preset / full drawing guide</option>
    {boards.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
   </select></label>
   <label className="block">Artboard name<input className={field} maxLength={80} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
   <div className="grid grid-cols-2 gap-2">
    {([['x','X'],['y','Y'],['width','Width'],['height','Height'],['margin','Safe margin']] as const).map(([key,label])=><label key={key}>{label}<input type="number" step="any" min={key==='width'||key==='height'?1:0} max={1000} className={field} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>)}
   </div>
   <div className="flex flex-wrap gap-2">
    <button className={button} type="button" disabled={boards.length>=MAX_VECTOR_ARTBOARDS} onClick={()=>run('add')}>Add artboard</button>
    <button className={button} type="button" disabled={!active} onClick={()=>run('update')}>Apply artboard change</button>
    <button className={button} type="button" disabled={!active} onClick={()=>run('remove')}>Remove artboard</button>
   </div>
   {problem&&<p role="alert" className="text-red-300">{problem}</p>}
  </fieldset>
 </details>;
}
