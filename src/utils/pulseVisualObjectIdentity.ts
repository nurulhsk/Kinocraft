import type { CanvasElement } from '../types/studio';
import type { VectorLayerManifestEntry } from './vectorDirectedDrawing';
import { editorialIsNegated } from './editorialLanguage';

/** Metadata on freshly generated PulseCut objects. Each independently editable
 * part keeps its own ID and transform. An object has one representative,
 * not one fabricated hero per wheel/leg/window. No layerLink or ghost layer. */
export interface PulseVisualSourceMention {
  sourceText: string;
  sourceIndex: number; // UTF-16 offset into original caption
  editorialRole: 'subject'|'context';
}
export interface PulseVisualObjectIdentity extends PulseVisualSourceMention {
  groupId: string;
  subject: string; // existing native producer canonical object
  role: 'primary'|'component';
  partId: string;
  entranceOffsetSec: number;
  /** Proven exact source adjective and only the native painted paths it owns. */
  sourceColor?: {color:string;sourceText:string;sourceIndex:number;pathIds:string[]};
}
const word = /[\p{L}\p{M}\p{N}]/u;
const norm = (s:string)=>s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
const likelySetting = /^(?:sky|river|ocean wave|tree|house|mountain|bridge|lighthouse|farm|city skyline|rain cloud|garden|road|railway|forest|village)$/i;
/** Source text comes from the adapter's actual caption-matcher hit, not an
 * English canonical name. Expand local-script inflection to the complete
 * spoken token (গাছের, नदी) so the timing pass can find the literal. */
export function pulseVisualSourceMention(caption:string,matched:string,index:number,subject:string):PulseVisualSourceMention|undefined{
 if(!matched||!Number.isInteger(index)||index<0||caption.slice(index,index+matched.length)!==matched||editorialIsNegated(caption))return;
 let start=index,end=index+matched.length;
 while(start>0&&word.test(caption[start-1]))start--;
 while(end<caption.length&&word.test(caption[end]))end++;
 const sourceText=caption.slice(start,end).trim();
 if(!sourceText)return;
 const before=caption.slice(0,start),after=caption.slice(end);
 // A named location under an explicit preposition/postposition can support
 // the actor without outranking it. Other nouns stand as their own subject.
 const relation= /\b(?:near|beside|by|on|in|along|under|over|above|around|across|through|at)\s+(?:(?:a|an|the|its|this|that)\s+)?$/i.test(before)
  || /^\s*(?:পাশে|কাছে|মধ্যে|উপরে|ভিতরে|তীরে|में|पर|पास|किनारे|बगल|के पास)(?![\p{L}\p{M}])/u.test(after);
 return {sourceText,sourceIndex:start,editorialRole:likelySetting.test(subject)&&relation?'context':'subject'};
}

/** Suppress only exact, named scenic collateral which is already generated
 * as its own sibling. The component may instead be a structural part of the
 * enclosing object (e.g. a wheel, body, roof, or door); never remove those. */
export function isDuplicatePulseScenicProp(subject:string,entry:Pick<VectorLayerManifestEntry,'name'|'role'>,siblings:ReadonlySet<string>):boolean{
 const own=norm(subject),name=norm(entry.name);
 const scenic=/^(?:boat|fishing boat|cottage|house|tree|bird|cloud|sun|moon)$/;
 return scenic.test(name)&&siblings.has(name)&&!(' '+own+' ').includes(' '+name+' ')
  &&entry.role!=='subject'&&entry.role!=='background'&&entry.role!=='shadow';
}

/** A producer may draw a location as collateral alongside its subject.
 * Exact native path semantics distinguish fixed scene support from body
 * components: railway sleepers/rails, or the aerial field's patchwork.
 * A vehicle's mechanical track is not a railway track; a farm's own
 * field is its subject, not a scene collateral. */
export function isFixedPulseScenicPart(subject:string,entry:Pick<VectorLayerManifestEntry,'name'|'role'>,pathNames:readonly string[]):boolean{
 const own=norm(subject),name=norm(entry.name),paths=pathNames.map(norm);
 if(name===own||entry.role==='subject'||!paths.length)return false;
 if(entry.role==='background')return true;
 return name==='track'&&paths.every(p=>/^track (?:rail|sleeper)(?: |$)/.test(p))||
        name==='field'&&paths.every(p=>/^field (?:patchwork below|golden plot|green plot|winding river)$/.test(p));
}

/** Rank structural representation, not largest bounding box (cable/sun
 * rays/limbs are often larger than the actual deck/disc/body). Existing
 * part roles and names are used; no new visual template or subject rule. */
export function choosePulseObjectRepresentative(subject:string,entries:readonly VectorLayerManifestEntry[]):string|undefined{
 const canonical=norm(subject);
 const structure=/(?:^| )(?:body|frame|torso|hull|deck|trunk|canopy|chassis|shell|disc|disk|building|housing|core|cabinet|face|panel|pot|base|stem)(?: |$)/;
 const accessory=/(?:^| )(?:shadow|cable|mast|sail|flag|ray|rays|window|wheel|wheels|leg|legs|arm|arms|tail|beam|smoke|cloud|highlight|glow|accent|markings|ring|water|sea|ground)(?: |$)/;
 const scored=entries.flatMap((entry,index)=>{
  const name=norm(entry.name),exact=name===canonical;
  if(entry.role==='background'||entry.role==='shadow'||!entry.pathIds.length||(!exact&&/^(?:ground|water|sea|sky|floor|background|horizon)$/.test(name)))return [];
  const area=Math.max(0,entry.bounds.right-entry.bounds.left)*Math.max(0,entry.bounds.bottom-entry.bounds.top);
  if(area<=0)return [];
  const named=!!canonical&&(' '+name+' ').includes(' '+canonical+' ');
  const core=structure.test(name),decor=accessory.test(name);
  const score=Number(exact)*1200+Number(named)*450+Number(core)*600+Number(entry.role==='subject')*350
    - Number(decor&&!core)*500 - Number(entry.role==='highlight')*200 + Math.min(100,area/10000) + Math.min(15,entry.pathIds.length);
  return [{entry,index,score,recognized:exact||named||core||entry.role==='subject'}];
 });
 scored.sort((a,b)=>b.score-a.score||a.index-b.index);
 const best=scored[0];
 // A producer that names no structural part at all must abstain from
 // guessing a hero from decoration. A single substantive path is enough.
 return best&&(best.recognized||scored.length===1||best.score>0)?best.entry.id:undefined;
}

const hand=(e:CanvasElement)=>!!(e.manualAdded||e.manualEdit||e.manualFields?.length||e.agentEdited||e.locked);
const round=(n:number)=>Math.round(n*1e6)/1e6;
/** Call AFTER the primary's literal cue timing has been resolved, BEFORE
 * applying object motion or merging cue scenes. Components share the
 * primary's visibility window and preserve only the native relative
 * entrance offset. No part re-enters independently for a continuation.
 * Does not assign a second source anchor or modify geometry/path data.
 * An authored part protects its complete group. */
export function synchronizePulseVisualObjectTiming(elements:readonly CanvasElement[], sceneDuration:number):CanvasElement[]{
 const byGroup=new Map<string,CanvasElement[]>();
 for(const e of elements){const id=e.semanticVisualObject?.groupId;if(id)byGroup.set(id,[...(byGroup.get(id)??[]),e]);}
 const replacements=new Map<string,CanvasElement>();
 for(const parts of byGroup.values()){
  if(parts.some(hand)||new Set(parts.map(e=>e.id)).size!==parts.length)continue;
  const primary=parts.filter(e=>e.semanticVisualObject?.role==='primary');
  if(primary.length!==1||primary[0].hidden)continue;
  const p=primary[0],w=p.clipWindow,t=p.semanticVisualTiming;
  if(!w||!t||!Number.isFinite(w.start)||!Number.isFinite(w.end)||w.start<0||w.end>sceneDuration+.001||w.end<=w.start)continue;
  const span=w.end-w.start;
  const continuing=p.semanticVisualAnchor?.role==='continuation'||t.basis==='continuation';
  // Preserve component order, but compress the producer's absolute
  // stagger into the actual spoken object's remaining screen time. A
  // bridge heard at the end of a sentence must not lose its cables.
  const offsets=parts.filter(e=>e!==p&&!e.hidden&&e.semanticVisualObject?.role==='component').map(e=>Math.max(0,Number.isFinite(e.semanticVisualObject!.entranceOffsetSec)?e.semanticVisualObject!.entranceOffsetSec:0));
  const maxOffset=Math.max(0,...offsets);
  const offsetScale=maxOffset>0?Math.min(1,span*.22/maxOffset):1;
  for(const part of parts){
   if(part===p||part.hidden||part.semanticVisualObject?.role!=='component')continue;
   const offset=part.semanticVisualObject.entranceOffsetSec;
   const delay=continuing?0:round(Math.min(Math.max(0,Number.isFinite(offset)?offset:0)*offsetScale,Math.max(0,span-0.05)));
   const {semanticVisualAnchor:_independentClaim,...base}=part;
   replacements.set(part.id,{
    ...base,clipWindow:{start:w.start,end:w.end},semanticVisualTiming:{...t},delay,
    ...(continuing?{animation:'none' as const,animDuration:0}:part.animation!=='none'?{animDuration:Math.min(part.animDuration??.3,Math.max(.01,(span-delay)*.45))}:{}),
    ...(part.exitAnimation&&part.exitAnimation!=='none'?{exitDuration:Math.min(part.exitDuration??.3,span*.35)}:{}),
   });
  }
 }
 return elements.map(e=>replacements.get(e.id)??e);
}
