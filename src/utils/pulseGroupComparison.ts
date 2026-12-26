import type {CanvasElement,Scene} from '../types/studio';
import {normalizeTracks,type MotionTracks} from './motionComposer';
import {editorialIsNegated} from './editorialLanguage';

// Opposing literal size changes are an editable choreography, not a data
// measurement. Contract: two independently generated source-matched native
// objects, opposite physical size verbs, no authored/conflicting motion.
const grammar=/^\s*(?:(?:the|a|an)\s+)?([\p{L}]+)\s+(grows?|expands?|shrinks?)\s*,?\s+(?:while|whereas|but|and)\s+(?:(?:the|a|an)\s+)?([\p{L}]+)\s+(grows?|expands?|shrinks?)\s*[.!]?\s*$/iu;
const isGrow=(s:string)=>!/^shrink/i.test(s);
const hand=(p:CanvasElement)=>!!(p.hidden||p.locked||p.manualEdit||p.manualAdded||p.agentEdited||p.manualFields?.length||p.motionTracks||p.layerLink||p.physicsMotion||p.depthMotion||p.particleForge||p.typeMotion||p.dataMotion||p.geoMotion||p.fullBleed||p.sceneParts?.length||p.soundFx?.enabled||p.exitAnimation&&p.exitAnimation!=='none'||p.loopAnimation&&p.loopAnimation!=='none');
const finite=(n:number)=>Number.isFinite(n);
const norm=(s:string)=>s.normalize('NFC').toLowerCase();

export function applyPulseGroupComparisons(scenes:readonly Scene[]):{scenes:Scene[];comparisons:number}{
 let comparisons=0;
 const result=scenes.map(s=>{
  if(s.manualAdded||s.manualFields?.includes('elements')||!finite(s.duration)||editorialIsNegated(s.caption))return s;
  const m=grammar.exec(s.caption);if(!m||isGrow(m[2])===isGrow(m[4])||norm(m[1])===norm(m[3]))return s;
  const groups=new Map<string,CanvasElement[]>();
  for(const e of s.elements){const id=e.semanticVisualObject?.groupId;if(id)groups.set(id,[...(groups.get(id)??[]),e]);}
  if(groups.size!==2)return s;
  const plans:Array<{parts:CanvasElement[];cx:number;cy:number;clip:{start:number;end:number};grow:boolean}>=[];
  for(const parts of groups.values()){
   const primaries=parts.filter(p=>p.semanticVisualObject?.role==='primary');
   if(primaries.length!==1||parts.length<2||new Set(parts.map(p=>p.id)).size!==parts.length||parts.some(hand))return s;
   const p=primaries[0],id=p.semanticVisualObject!,anchor=p.semanticVisualAnchor;
   if(!anchor||anchor.role!=='subject'||anchor.sourceText!==id.sourceText||id.editorialRole!=='subject'||!Number.isInteger(id.sourceIndex)||s.caption.slice(id.sourceIndex,id.sourceIndex+id.sourceText.length)!==id.sourceText)return s;
   const index=norm(id.sourceText)===norm(m[1])?0:norm(id.sourceText)===norm(m[3])?1:-1;
   if(index<0||plans[index]||!p.clipWindow)return s;
   const clip=p.clipWindow;
   if(![clip.start,clip.end].every(finite)||clip.start<0||clip.end>s.duration+.001||clip.end<=clip.start)return s;
   if(parts.some(e=>!e.vectorGraphic&&!e.vectorForge||e.semanticVisualObject?.sourceIndex!==id.sourceIndex||e.semanticVisualObject?.sourceText!==id.sourceText||!e.clipWindow||Math.abs(e.clipWindow.start-clip.start)>.001||Math.abs(e.clipWindow.end-clip.end)>.001||![e.x,e.y,e.width,e.height,e.opacity,e.delay,e.animDuration??0].every(finite)||e.width<=0||e.height<=0||e.opacity<=0))return s;
   const l=Math.min(...parts.map(e=>e.x)),r=Math.max(...parts.map(e=>e.x+e.width)),t=Math.min(...parts.map(e=>e.y)),b=Math.max(...parts.map(e=>e.y+e.height));
   if(l<0||r>100||t<0||b>100)return s;
   plans[index]={parts,cx:(l+r)/2,cy:(t+b)/2,clip,grow:isGrow(index===0?m[2]:m[4])};
  }
  if(plans.length!==2||!plans[0]||!plans[1])return s;
  // Wait until all native entrances settle, then use one absolute
  // choreography window. Both groups retain their initial source cue.
  const start=Math.max(...plans.flatMap(p=>p.parts.map(e=>p.clip.start+Math.max(0,e.delay)+Math.max(0,e.animDuration??0))))+.06;
  const end=Math.min(...plans.map(p=>p.clip.end))-.4;
  if(end-start<.7)return s;
  const replacements=new Map<string,CanvasElement>();
  for(const p of plans){
   const len=p.clip.end-p.clip.start,begin=(start-p.clip.start)/len,land=(end-p.clip.start)/len;
   const initial=p.grow?.82:1,final=p.grow?1:.82;
   for(const e of p.parts){
    // Export/preview scale each layer around its own center. Compensate
    // its position around the same group centroid with the SAME easing
    // and scale samples, so adjoining vector parts never drift apart.
    const tx=(v:number)=>p.cx+(e.x+e.width/2-p.cx)*v-e.width/2;
    const ty=(v:number)=>p.cy+(e.y+e.height/2-p.cy)*v-e.height/2;
    const track=(f:(v:number)=>number)=>[{at:0,value:f(initial),easing:'hold' as const},{at:begin,value:f(initial),easing:'smooth' as const},{at:land,value:f(final),easing:'hold' as const},{at:1,value:f(final),easing:'hold' as const}];
    const tracks:MotionTracks=normalizeTracks({x:track(tx),y:track(ty),scale:track(v=>v)});
    replacements.set(e.id,{...e,motionTracks:tracks});
   }
  }
  comparisons++;return {...s,elements:s.elements.map(e=>replacements.get(e.id)??e)};
 });
 return {scenes:result,comparisons};
}
