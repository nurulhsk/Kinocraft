import type {CanvasElement,Scene} from '../types/studio';
import type {ShotDirection} from './shotDirection';
import {editorialIsNegated} from './editorialLanguage';

/** A native shot composition uses existing vector geometry, not a look
 * preset or a background camera. Only one complete, literal object can
 * be reframed. Relational and multi-object shots must retain their layout. */
const protectedLayer=(e:CanvasElement)=>!!(e.locked||e.manualEdit||e.manualAdded||e.manualFields?.length||e.agentEdited);
const detailSource=/\b(?:close[- ]?up|close view|in detail|tiny|small|single|fine detail|texture|surface detail)\b|খুব ছোট|ক্ষুদ্র|ছোট|সূক্ষ্ম|কাছ থেকে|बारीक|सूक्ष्म|छोट[ाीे]|करीब से/iu;
const relationship=/\b(?:beside|near|next to|by|along|on|under|above|over|with|between|towards?|through|in|around|against|rests? at|approach\w*|reach\w*|grow\w*|shrinks?|fall\w*|roll\w*|moves?)\b|পাশে|কাছে|উপরে|নীচে|মধ্যে|দিকে|चलती|पास|पर|में|नीचे|ऊपर|बगल|ओर/iu;
const isBackground=(e:CanvasElement)=>e.fullBleed||/^Vector Forge \/ Background\b/.test(e.label);
const visible=(e:CanvasElement)=>!e.hidden&&e.opacity>.01;
const valid=(e:CanvasElement)=>[e.x,e.y,e.width,e.height].every(Number.isFinite)&&e.width>0&&e.height>0;
export function applyPulseSourceShotFraming(scene:Scene,shot?:ShotDirection):Scene{
  if(scene.manualAdded||scene.manualFields?.includes('elements')||editorialIsNegated(scene.caption)||!detailSource.test(scene.caption)||relationship.test(scene.caption.replace(/\bin detail\b/giu,'')))return scene;
  // An anti-repetition shot suggestion alone is not visual evidence. A
  // deliberate local-source detail can be interpreted across languages.
  if(shot?.shot==='two-shot-contrast'||shot?.shot==='wide-establishing'&&/\b(?:landscape|village|scene|wide)\b/i.test(scene.caption))return scene;
  const layers=scene.elements.filter(visible);
  const objects=layers.filter(e=>e.semanticVisualObject);
  if(objects.length===0||layers.some(e=>!e.semanticVisualObject&&!isBackground(e)&&e.type!=='heading'&&e.type!=='body'))return scene;
  const ids=new Set(objects.map(e=>e.semanticVisualObject!.groupId));
  if(ids.size!==1||objects.some(e=>protectedLayer(e)||!valid(e)||e.semanticVisualObject!.editorialRole!=='subject'||!!e.motionTracks||e.layerLink||e.physicsMotion))return scene;
  if(objects.filter(e=>e.semanticVisualObject!.role==='primary').length!==1)return scene;
  if(scene.elements.some(e=>!visible(e)&&e.semanticVisualObject?.groupId===objects[0].semanticVisualObject!.groupId))return scene;
  const xmin=Math.min(...objects.map(e=>e.x)),ymin=Math.min(...objects.map(e=>e.y)),xmax=Math.max(...objects.map(e=>e.x+e.width)),ymax=Math.max(...objects.map(e=>e.y+e.height));
  const w=xmax-xmin,h=ymax-ymin;
  // Preserve relative positions of all parts, don't crop if the intended
  // insert cannot fit the caption-safe shot, and preserve authored media.
  const scale=Math.min(86/w,72/h,1.65);
  if(!Number.isFinite(scale)||scale<1.12)return scene;
  const dx=50-(xmin+xmax)/2*scale,dy=44-(ymin+ymax)/2*scale;
  const changed=new Set(objects.map(e=>e.id));
  return {...scene,elements:scene.elements.map(e=>changed.has(e.id)?{...e,x:e.x*scale+dx,y:e.y*scale+dy,width:e.width*scale,height:e.height*scale}:e)};
}
