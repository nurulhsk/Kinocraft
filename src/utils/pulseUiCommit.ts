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
 const byCaption=new Map<string,Scene[]>();
 for(const s of current){const k=captionKey(s);if(k)byCaption.set(k,[...(byCaption.get(k)??[]),s]);}
 const used=new Set<Scene>();
 return generated.map((gen,i)=>{
  let old:Scene|undefined;
  const queue=byCaption.get(captionKey(gen));
  if(queue)old=queue.find(s=>!used.has(s));
  if(!old&&generated.length===current.length&&!used.has(current[i]))old=current[i];
  if(!old)return gen;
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
  const kept=gen.elements.filter(e=>{
   const k=elementKey(e);const n=consume.get(k)??0;
   if(n>0){consume.set(k,n-1);return false;}
   return true;
  });
  // Her layers keep their own identity/position; regenerated layers
  // she never touched come from the new build.
  const elements=[...kept,...manual].sort((a,b)=>a.zIndex-b.zIndex);
  const merged:Scene={...gen,elements};
  if(old.manualDeleted?.length)merged.manualDeleted=[...old.manualDeleted];
  if(old.manualFields?.length){
   merged.manualFields=[...old.manualFields];
   for(const f of old.manualFields)(merged as unknown as Record<string,unknown>)[f]=(old as unknown as Record<string,unknown>)[f];
  }
  if(old.transitionSource==='manual'&&!merged.manualFields?.includes('transition')){
   merged.transition=old.transition;merged.transitionDuration=old.transitionDuration;
   merged.transitionSource='manual';merged.transitionReason=undefined;
  }
  return merged;
 });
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
