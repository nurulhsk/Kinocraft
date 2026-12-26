import type {CanvasElement,Scene} from '../types/studio';
import {editorialIsNegated} from './editorialLanguage';
import {normalizeTracks} from './motionComposer';

// Explicit approach staging. Animate the independently editable mobile
// subject only; the named destination and background remain stationary.
// Do not invent arrival/contact, vehicle wheel behavior or camera motion.
const departure=/^\s*(?:(?:the|a|an)\s+)?([\p{L}]+)\s+(?:moves?\s+away\s+from|sails?\s+away\s+from|pulls?\s+away\s+from)\s+(?:(?:the|a|an)\s+)?([\p{L}]+)\s*[.!]?\s*$/iu;
const phrase=/^\s*(?:(?:the|a|an)\s+)?([\p{L}]+)\s+(?:approach(?:es)?|moves?\s+toward(?:s)?|flies\s+toward(?:s)?|sails?\s+toward(?:s)?)\s+(?:(?:the|a|an)\s+)?([\p{L}]+)\s*[.!]?\s*$/iu;
const BARRIER=(e:CanvasElement)=>!!(e.hidden||e.locked||e.manualEdit||e.manualAdded||e.agentEdited||e.manualFields?.length||e.motionTracks||e.layerLink||e.physicsMotion||e.depthMotion||e.particleForge||e.typeMotion||e.dataMotion||e.geoMotion||e.fullBleed||e.sceneParts?.length||e.soundFx?.enabled||e.exitAnimation&&e.exitAnimation!=='none'||e.loopAnimation&&e.loopAnimation!=='none');
const norm=(s:string)=>s.normalize('NFC').toLowerCase();
const finite=(n:number)=>Number.isFinite(n);

export function applyPulseApproachMotion(scenes:readonly Scene[]):{scenes:Scene[];approaches:number;departures:number}{
 let approaches=0,departures=0;
 const result=scenes.map(s=>{
  if(s.manualAdded||s.manualFields?.includes('elements')||!finite(s.duration)||editorialIsNegated(s.caption))return s;
  const departing=departure.exec(s.caption);const m=departing??phrase.exec(s.caption);if(!m||norm(m[1])===norm(m[2]))return s;
  const groups=new Map<string,CanvasElement[]>();
  for(const e of s.elements){const id=e.semanticVisualObject?.groupId;if(id)groups.set(id,[...(groups.get(id)??[]),e]);}
  if(groups.size!==2)return s;
  type Group={parts:CanvasElement[];subject:string;clip:{start:number;end:number};bounds:{l:number;r:number;t:number;b:number}};
  const selected:Group[]=[];
  for(const parts of groups.values()){
   const primary=parts.filter(e=>e.semanticVisualObject?.role==='primary');
   if(primary.length!==1||parts.length<2||parts.some(BARRIER)||new Set(parts.map(e=>e.id)).size!==parts.length)return s;
   const p=primary[0],id=p.semanticVisualObject!,a=p.semanticVisualAnchor;
   if(!a||a.sourceText!==id.sourceText||a.role!=='subject'||!Number.isInteger(id.sourceIndex)||s.caption.slice(id.sourceIndex,id.sourceIndex+id.sourceText.length)!==id.sourceText)return s;
   const index=norm(id.sourceText)===norm(m[1])?0:norm(id.sourceText)===norm(m[2])?1:-1;
   if(index<0||selected[index]||!p.clipWindow)return s;
   const clip=p.clipWindow;
   if(![clip.start,clip.end].every(finite)||clip.start<0||clip.end>s.duration+.001||clip.start>=clip.end)return s;
   if(parts.some(e=>!e.vectorForge&&!e.vectorGraphic||e.semanticVisualObject?.sourceIndex!==id.sourceIndex||e.semanticVisualObject?.sourceText!==id.sourceText||!e.clipWindow||Math.abs(e.clipWindow.start-clip.start)>.001||Math.abs(e.clipWindow.end-clip.end)>.001||![e.x,e.y,e.width,e.height,e.opacity,e.delay,e.animDuration??0].every(finite)||e.width<=0||e.height<=0||e.opacity<=0))return s;
   const bounds={l:Math.min(...parts.map(e=>e.x)),r:Math.max(...parts.map(e=>e.x+e.width)),t:Math.min(...parts.map(e=>e.y)),b:Math.max(...parts.map(e=>e.y+e.height))};
   if(bounds.l<0||bounds.r>100||bounds.t<0||bounds.b>100)return s;
   selected[index]={parts,subject:id.subject,clip,bounds};
  }
  if(selected.length!==2||!selected[0]||!selected[1])return s;
  const [actor,target]=selected;
  // Only independently editable floating vessels in this version.
  // Stay on the original waterline. Flying and wheeled actors need
  // independent articulation, so they abstain until that is verified.
  if(!/^(?:boat|fishing boat|ship|sailboat)$/i.test(actor.subject))return s;
  const a=actor.bounds,b=target.bounds;
  const gx=b.l>a.r?b.l-a.r:b.r<a.l?b.r-a.l:0;
  // One axis that already separates the groups. This prevents crossing
  // even a partial bound at any intermediate frame.
  const axis='x',gap=gx;
  if(Math.abs(gap)<4)return s;
  // Departure is the inverse literal relation, still without implying
  // that the vessel arrived or exited the frame. Reserve a visible
  // margin; do not move the destination, background or waterline.
  const sign=Math.sign(gap)*(departing?-1:1);
  const room=sign>0?99-a.r:a.l-1;
  const amount=sign*Math.min(12,departing?room:Math.abs(gap)*.65,room);
  if(Math.abs(amount)<2)return s;
  const start=Math.max(...selected.flatMap(g=>g.parts.map(e=>g.clip.start+Math.max(0,e.delay)+Math.max(0,e.animDuration??0))))+.08;
  const end=Math.min(actor.clip.end,target.clip.end)-.45;
  if(end-start<.8)return s;
  const len=actor.clip.end-actor.clip.start,begin=(start-actor.clip.start)/len,land=(end-actor.clip.start)/len;
  const replacements=new Map<string,CanvasElement>();
  for(const e of actor.parts){const base=e[axis];const motionTracks=normalizeTracks({[axis]:[{at:0,value:base,easing:'hold'},{at:begin,value:base,easing:'smooth'},{at:land,value:base+amount,easing:'hold'},{at:1,value:base+amount,easing:'hold'}]});replacements.set(e.id,{...e,motionTracks});}
  if(departing)departures++;else approaches++;return {...s,elements:s.elements.map(e=>replacements.get(e.id)??e)};
 });
 return{scenes:result,approaches,departures};
}
