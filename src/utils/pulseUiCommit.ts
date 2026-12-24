import type {Scene,CanvasElement,AspectRatio,VoiceoverVisualStyle} from '../types/studio';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {getSceneStartTime} from './timeline';
import {compileScriptScenes,type ScriptBeat} from './scriptToScene';
/** The automatic storyboard starts with clean scene shells, not generic icons, characters or repeated caption layers. The manual layout choice remains available. */
export function buildScriptPulseInput(beats:readonly ScriptBeat[],style:VoiceoverVisualStyle,ratio:AspectRatio,automatic:boolean):Scene[]{
 const scenes=compileScriptScenes(beats,style,ratio);return automatic?scenes.map(s=>({...s,elements:[]})):scenes;
}
const captionKey=(s:Scene)=>s.caption.trim().toLowerCase().replace(/\s+/g,' ');
const elementKey=(e:CanvasElement)=>`${e.type}|${e.label}`;
/**
 * Owner verdict 2026-12-24: manual edits must survive Build Scenes.
 * Regeneration rebuilds every layer, so anything she touched by hand
 * (manualEdit layers, layers she added, generated layers she deleted,
 * scene fields she changed, manual transitions) is carried from the
 * current timeline onto the matching regenerated scene — matched by
 * caption, falling back to position when the scene count is unchanged.
 * Untouched generated layers still refresh with the new direction.
 */
export function preserveManualEdits(current:readonly Scene[],generated:readonly Scene[]):Scene[]{
 // Scenes she added/duplicated by hand are not match sources for
 // regenerated scenes (a duplicate shares its original's caption);
 // they are carried over whole below.
 const matchable=current.filter(s=>!s.manualAdded);
 // Generated scenes she deleted by hand stay deleted: tombstones
 // (normalized captions, count-aware) filter the regenerated list.
 // Re-adding a scene with that caption by hand cancels one tombstone.
 const sceneTombstones=new Map<string,number>();
 for(const s of current)for(const k of s.manualDeletedScenes??[])sceneTombstones.set(k,(sceneTombstones.get(k)??0)+1);
 for(const s of current)if(s.manualAdded){const k=captionKey(s);const n=sceneTombstones.get(k)??0;if(n>0)sceneTombstones.set(k,n-1);}
 const survivingGenerated=generated.filter(gen=>{
  // Reload re-direct regenerates from the current scenes themselves
  // (same ids): those are her timeline, never tombstone-filtered.
  if(current.some(s=>s.id===gen.id))return true;
  const k=captionKey(gen);const n=sceneTombstones.get(k)??0;
  if(n>0){sceneTombstones.set(k,n-1);return false;}
  return true;
 });
 const byCaption=new Map<string,Scene[]>();
 // A caption she edited by hand no longer equals the generated
 // caption — match by the caption it had before her edit.
 for(const s of matchable){const k=s.manualCaptionOrigin??captionKey(s);if(k)byCaption.set(k,[...(byCaption.get(k)??[]),s]);}
 const used=new Set<Scene>();
 const mergedWithOld=survivingGenerated.map((gen,i)=>{
  let old:Scene|undefined;
  const queue=byCaption.get(captionKey(gen));
  if(queue)old=queue.find(s=>!used.has(s));
  if(!old&&survivingGenerated.length===matchable.length&&!used.has(matchable[i]))old=matchable[i];
  if(!old)return{scene:gen,old:undefined,genIndex:i};
  used.add(old);
  const manual=old.elements.filter(e=>e.manualEdit);
  // Count-aware: each deletion / edited original consumes ONE
  // regenerated layer with that key — deleting or duplicating one of
  // several same-label layers must not wipe the rest. Layers she
  // added/duplicated consume none: the generated original stays too.
  // manualOrigin keeps matching working after she renames a layer.
  const consume=new Map<string,number>();
  const bump=(k:string)=>consume.set(k,(consume.get(k)??0)+1);
  for(const k of old.manualDeleted??[])bump(k);
  for(const e of manual)if(!e.manualAdded)bump(e.manualOrigin??elementKey(e));
  // Field-level manual layers (bulk style/layout/direction choices)
  // merge onto the regenerated layer: her chosen fields win, the
  // rest (text, geometry, motion) refreshes with the new build.
  // Whole-layer manual edits and deletions consume the regenerated
  // layer outright, as before.
  const fieldLevel=new Map<string,CanvasElement[]>();
  for(const e of manual)if(!e.manualAdded&&e.manualFields?.length){
   const k=e.manualOrigin??elementKey(e);fieldLevel.set(k,[...(fieldLevel.get(k)??[]),e]);
  }
  const mergedFieldLevel=new Set<CanvasElement>();
  const kept:CanvasElement[]=[];
  for(const e of gen.elements){
   const k=elementKey(e);const n=consume.get(k)??0;
   if(n<=0){kept.push(e);continue;}
   consume.set(k,n-1);
   const donor=fieldLevel.get(k)?.find(d=>!mergedFieldLevel.has(d));
   if(!donor)continue;
   mergedFieldLevel.add(donor);
   const mergedLayer:CanvasElement={...e,manualEdit:true,manualOrigin:donor.manualOrigin??k,manualFields:[...donor.manualFields!]};
   for(const f of donor.manualFields!)(mergedLayer as unknown as Record<string,unknown>)[f]=(donor as unknown as Record<string,unknown>)[f];
   kept.push(mergedLayer);
  }
  // Her whole layers keep their own identity/position; field-level
  // layers whose regenerated counterpart vanished ride along whole
  // rather than losing her choice; untouched layers refresh.
  const carried=manual.filter(e=>!mergedFieldLevel.has(e));
  const elements=[...kept,...carried].sort((a,b)=>a.zIndex-b.zIndex);
  const merged:Scene={...gen,elements};
  if(old.manualDeleted?.length)merged.manualDeleted=[...old.manualDeleted];
  if(old.manualDeletedScenes?.length)merged.manualDeletedScenes=[...old.manualDeletedScenes];
  if(old.manualOrder!==undefined)merged.manualOrder=old.manualOrder;
  if(old.manualCaptionOrigin)merged.manualCaptionOrigin=old.manualCaptionOrigin;
  if(old.manualFields?.length){
   merged.manualFields=[...old.manualFields];
   for(const f of old.manualFields)(merged as unknown as Record<string,unknown>)[f]=(old as unknown as Record<string,unknown>)[f];
  }
  if(old.transitionSource==='manual'&&!merged.manualFields?.includes('transition')){
   merged.transition=old.transition;merged.transitionDuration=old.transitionDuration;
   merged.transitionSource='manual';merged.transitionReason=undefined;
  }
  return{scene:merged,old,genIndex:i};
 });
 // Her hand-set scene order wins over script order. Unmatched new
 // scenes keep their generated position as their order key.
 if(mergedWithOld.some(m=>m.old?.manualOrder!==undefined)){
  mergedWithOld.sort((a,b)=>(a.old?.manualOrder??a.genIndex)-(b.old?.manualOrder??b.genIndex));
 }
 const mergedScenes=mergedWithOld.map(m=>m.scene);
 // Tombstones whose carrier scene did not survive matching ride on
 // the first remaining scene, so the deletion is not forgotten.
 const carriedTombstones=current.flatMap(s=>s.manualDeletedScenes??[]);
 if(carriedTombstones.length&&mergedScenes.length&&!mergedScenes.some(s=>s.manualDeletedScenes?.length)){
  mergedScenes[0]={...mergedScenes[0],manualDeletedScenes:carriedTombstones};
 }
 // Carry her hand-added/duplicated scenes over whole, near where she
 // put them. Skip any already in the generated list by id (reload
 // re-direct regenerates from the same scenes — no doubling there).
 const generatedIds=new Set(generated.map(s=>s.id));
 current.forEach((s,index)=>{
  if(s.manualAdded&&!generatedIds.has(s.id))mergedScenes.splice(Math.min(index,mergedScenes.length),0,s);
 });
 return mergedScenes;
}
/** Generation is transactional: only validated new scenes become editable. */
export function prepareGeneratedTimelineCommit(current:readonly Scene[],generated:readonly Scene[],replace:boolean){
 const duration=generated.reduce((sum,s)=>sum+s.duration,0);assertGeneratedScenes(generated,duration);
 const scenes=replace?preserveManualEdits(current,generated):[...current,...generated];
 if(new Set(scenes.map(s=>s.id)).size!==scenes.length)throw Error('Duplicate scene identity. Existing timeline was not changed.');
 const sceneIndex=replace?0:current.length;
 return {scenes,sceneIndex,time:getSceneStartTime(scenes,sceneIndex)};
}
/** A model review is optional, never permission to discard already validated work. */
export async function retainValidatedGeneration<T>(baseline:T,validate:(v:T)=>void,review:((v:T)=>Promise<T>)|undefined,signal:AbortSignal,onRejected:(message:string)=>void):Promise<T>{
 signal.throwIfAborted();validate(baseline);
 if(!review)return baseline;
 try{const reviewed=await review(structuredClone(baseline));signal.throwIfAborted();validate(reviewed);return reviewed;}
 catch(error){signal.throwIfAborted();onRejected(error instanceof Error?error.message:String(error));return baseline;}
}
