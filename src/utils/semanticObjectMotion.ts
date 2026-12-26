import type { CanvasElement, Scene, DetectedBeat, DetectedPause } from '../types/studio';
import { editorialWords, editorialIsNegated, editorialClauses } from './editorialLanguage';
import { protectedPulseTransition, resolvePulseBoundary } from './pulseTransitionPolicy';
import { normalizeTracks, type MotionTracks } from './motionComposer';
import { resolveSemanticLayerWindow } from './semanticVisualBeats';
import { planPulseSourceContract,pulseSourceSpatialRelation } from './pulseSourceContract';
import {sourceGraphMotionOwners} from './pulseSourceGraph';
import {literalPhysicalActionSpan,literalScopedDirection,literalActionIsStopped} from './offlineMotionExecution';

/** Native editable animation over an existing, source-timed scene graph.
 * No geometry, words, audio, subject or scene duration is manufactured here.
 * Timing is provided by the semantic visual planner; cue-level timing is
 * explicitly approximate. All output uses shared renderer motion tracks. */
type AnchorRole='subject'|'context'|'evidence'|'action'|'continuation';
type SourceTiming={basis:'word'|'cue-estimated'|'scene-context'|'continuation';sourceStartSec:number;sourceEndSec:number};
type DirectedLayer=CanvasElement & {semanticVisualAnchor?:{sourceText:string;role:AnchorRole};semanticVisualTiming?:SourceTiming};
type Signals={beats?:readonly DetectedBeat[];pauses?:readonly DetectedPause[]};
type Timing={begin:number;end:number;span:number;cueStart:number;cueEnd:number;basis:SourceTiming['basis']};
const finite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const clamp=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,x));
const prefix=/^(?:PulseCut |Director |Repo |Vector Forge \/ |AssetVault · |Sentence illustration \/ )/u;
const backdrop=/\b(?:background|sky|atmosphere|horizon|ground plane|seabed|water surface)\b|পটভূমি|আকাশ|पृष्ठभूमि|आकाश/u;
const stationary=/\b(?:still|stationary|motionless|unchanged|fixed|resting|remains?)\b|স্থির|অপরিবর্তিত|स्थिर|गतिहीन/u;
const direction=[
 {axis:'y' as const,sign:1,pattern:/\b(?:sinks?|descends?|dives?|falls?|moves? down|downward)\b|ডুবে|নিচে নামে|নীচে নামে|তলিয়ে|তলিয়ে|डूब|नीचे उतर|नीचे गिर/u},
 {axis:'y' as const,sign:-1,pattern:/\b(?:rises?|ascends?|moves? up|upward)\b|উপরে ওঠে|ওপরে ওঠে|ऊपर उठ|ऊपर चढ़/u},
 {axis:'x' as const,sign:1,pattern:/\b(?:moves? right|to the right|rightwards?)\b|ডানদিকে|ডান দিকে|दाईं ओर|दाहिनी ओर/u},
 {axis:'x' as const,sign:-1,pattern:/\b(?:moves? left|to the left|leftwards?)\b|বাঁদিকে|বামদিকে|বাম দিকে|बाईं ओर/u},
];
const grow=/\b(?:grows?|expands?|enlarges?|swells?)\b|বড় হয়|বড় হচ্ছে|বৃদ্ধি পায়|फैलता|फैलती|बढ़ता|बढ़ती/u;
const shrink=/\b(?:shrinks?|contracts?|gets smaller)\b|ছোট হয়|সংকুচিত|सिकुड़|छोटा होता/u;
const explicitExit=/\b(?:vanishes?|disappears?|fades away|leaves? the (?:frame|scene|view))\b|অদৃশ্য হয়|চলে যায়|गायब हो|ओझल हो/u;
const excluded=(e:CanvasElement)=>!!(e.semanticVisualObject||e.hidden||e.locked||e.manualAdded||e.manualEdit||e.agentEdited||e.manualFields?.length||e.layerLink||e.depthMotion||e.physicsMotion||e.particleForge||e.typeMotion||e.dataMotion||e.geoMotion||e.documentary||e.sceneParts?.length||e.graphicKind
 ||Object.values(e.motionTracks??{}).some(keys=>keys?.length)
 ||(e.loopAnimation&&e.loopAnimation!=='none')||(e.exitAnimation&&e.exitAnimation!=='none')
 ||!prefix.test(e.label)||e.type!=='image'&&e.type!=='vector-icon'&&e.type!=='shape');
const phraseMatches=(text:string,phrase:string)=>{
 const words=editorialWords(text);const wanted=editorialWords(phrase);
 if(!wanted.length)return 0;
 return words.reduce((n,_,i)=>n+Number(wanted.every((w,j)=>words[i+j]===w)),0);
};
function anchorTiming(e:DirectedLayer,s:Scene,start:number):Timing|undefined {
 const a=e.semanticVisualAnchor,t=e.semanticVisualTiming,w=e.clipWindow??{start:0,end:s.duration};
 if(!a||!t||!finite(t.sourceStartSec)||!finite(t.sourceEndSec)||t.sourceEndSec<t.sourceStartSec||!finite(w.start)||!finite(w.end)||w.start<0||w.end>s.duration+.002||w.end-w.start<.18||!finite(e.delay)||e.delay<0||e.delay>=w.end-w.start)return;
 if(t.basis!=='scene-context'&&t.basis!=='continuation'){
  // No time guessed from the order of layers or from a random hash.
  const source=s.captionRows?.length?s.captionRows.map(row=>row.text).join(' '):s.caption;
  if(!a.sourceText.trim()||phraseMatches(source,a.sourceText)!==1||t.sourceStartSec<start-.002||t.sourceEndSec>start+s.duration+.002)return;
 }
 const begin=w.start,end=w.end,span=end-begin;
 return {begin,end,span,cueStart:clamp(t.sourceStartSec-start-begin,0,span),cueEnd:clamp(t.sourceEndSec-start-begin,0,span),basis:t.basis};
}
const between=(a:number,b:number,c:number)=>a>=b-.001&&a<=c+.001;
function hasSafeGeometry(e:CanvasElement){
 return [e.x,e.y,e.width,e.height,e.opacity].every(finite)&&e.width>0&&e.height>0&&e.opacity>.01&&e.opacity<=1&&e.x>=0&&e.y>=0&&e.x+e.width<=100.002&&e.y+e.height<=100.002;
}
const rect=(e:CanvasElement,scale=1,dx=0,dy=0)=>({x:e.x+dx-e.width*(scale-1)/2,y:e.y+dy-e.height*(scale-1)/2,w:e.width*scale,h:e.height*scale});
const overlap=(a:ReturnType<typeof rect>,b:ReturnType<typeof rect>)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
function safeTransform(e:CanvasElement,s:Scene,scale=1,dx=0,dy=0){
 const original=rect(e),target=rect(e,scale,dx,dy);
 if(target.x<.25||target.y<.25||target.x+target.w>99.75||target.y+target.h>99.75)return false;
 return !s.elements.some(o=>o.id!==e.id&&!o.hidden&&!o.fullBleed&&!backdrop.test(o.label.toLowerCase())&&hasSafeGeometry(o)&&(!overlap(original,rect(o))&&overlap(target,rect(o))));
}
const countAnchor=(e:DirectedLayer,s:Scene)=>s.elements.filter(raw=>{const x=raw as DirectedLayer;return !x.hidden&&x.semanticVisualAnchor?.sourceText.normalize('NFC').toLowerCase()===e.semanticVisualAnchor?.sourceText.normalize('NFC').toLowerCase()&&x.semanticVisualAnchor?.role==='action'}).length;
function editLayer(raw:CanvasElement,s:Scene,start:number,signals:Signals):CanvasElement {
 const e=raw as DirectedLayer;
 if(excluded(e)||!e.semanticVisualAnchor||!e.semanticVisualTiming||!hasSafeGeometry(e))return e;
 const a=e.semanticVisualAnchor,t=anchorTiming(e,s,start);if(!t)return e;
 const source=a.sourceText.normalize('NFC').toLowerCase();
 // Background planes and ongoing referents should never "enter again"
 // simply because a subtitle was split. Use the unaltered full geometry.
 if(e.fullBleed||backdrop.test(e.label.toLowerCase())||t.basis==='scene-context'||t.basis==='continuation'||a.role==='continuation')return e;
 // Respect native nontrivial producer entrances. Only plain/fade/zoom defaults
 // may be refined on a source-bound generated layer, not authored motion.
 if(!['none','fade','zoom-in'].includes(e.animation))return e;
 const cue=Math.max(t.cueStart,e.delay);
 const room=t.span-cue;
 if(room<.28)return e;
 const duration=clamp((t.cueEnd-t.cueStart)*.30,.20,Math.min(.66,room*.58));
 const entranceEnd=cue+duration;
 if(entranceEnd>=t.span-.06)return e;
 const pos=(n:number)=>clamp(n/t.span,0,1);
 const tracks:MotionTracks={opacity:[{at:0,value:0,easing:'hold'},{at:pos(cue),value:0,easing:'smooth'},{at:pos(entranceEnd),value:e.opacity,easing:'hold'},{at:1,value:e.opacity,easing:'hold'}]};
 // Context is an establishing visual, not a kinetic illustration.
 // A subject's center grows into view, with a larger, clearly visible
 // change than the old generic fade. No invented translation.
 if(a.role==='subject'&&e.width<90&&e.height<90&&!stationary.test(source)){
  tracks.scale=[{at:0,value:.87,easing:'hold'},{at:pos(cue),value:.87,easing:'smooth'},{at:pos(entranceEnd),value:1,easing:'hold'},{at:1,value:1,easing:'hold'}];
 }
 // The short action anchor may be only a verb (e.g. fall), while
 // the denial lives elsewhere in its clause (will not fall). Check the
 // actual clause that owns this anchor, not an unrelated preceding clause.
 const actionClauses=editorialClauses(s.captionRows?.length?s.captionRows.map(r=>r.text).join(' '):s.caption).filter(c=>phraseMatches(c,a.sourceText)>0);
 const affirmedAction=actionClauses.length===1&&!editorialIsNegated(actionClauses[0]);
 const uniqueAction=a.role==='action'&&countAnchor(e,s)===1&&affirmedAction&&!editorialIsNegated(source)&&!stationary.test(source);
 const tail=Math.min(t.span-.10,Math.max(entranceEnd,t.cueEnd));
 // Only actual described motion, and only a single editable referent.
 // Do not move an anatomical subpart or an entire grouped scene.
 if(uniqueAction&&tail-entranceEnd>=.28&&!e.fullBleed&&e.width<80&&e.height<80){
  const dirs=direction.filter(d=>d.pattern.test(source));
  if(dirs.length===1){
   const d=dirs[0],base=e[d.axis];
   const room=d.sign>0?99.75-base-(d.axis==='x'?e.width:e.height):base-.25;
   let distance=Math.min(8,room,(tail-entranceEnd)*8);
   while(distance>=2&&!safeTransform(e,s,1,d.axis==='x'?distance*d.sign:0,d.axis==='y'?distance*d.sign:0))distance-=.5;
   if(distance>=2)tracks[d.axis]=[{at:0,value:base,easing:'hold'},{at:pos(entranceEnd),value:base,easing:'smooth'},{at:pos(tail),value:base+distance*d.sign,easing:'hold'},{at:1,value:base+distance*d.sign,easing:'hold'}];
  }else if(!dirs.length&&grow.test(source)!==shrink.test(source)){
   const scale=grow.test(source)?1.10:.90;
   if(safeTransform(e,s,scale))tracks.scale=[{at:0,value:1,easing:'hold'},{at:pos(entranceEnd),value:1,easing:'smooth'},{at:pos(tail),value:scale,easing:'hold'},{at:1,value:scale,easing:'hold'}];
  }
  // An explicitly disappearing subject can leave at the source interval
  // end. Never add decorative exits to every scene.
  if(explicitExit.test(source)&&tail-entranceEnd>=.45&&t.cueEnd<=t.span+.001){
   const exitEnd=Math.min(t.span,Math.max(tail,entranceEnd+.40)),exitStart=Math.max(entranceEnd+.10,exitEnd-.30);
   if(exitEnd-exitStart>=.18) tracks.opacity=[...tracks.opacity!.slice(0,3),{at:pos(exitStart),value:e.opacity,easing:'smooth'},{at:pos(exitEnd),value:0,easing:'hold'},{at:1,value:0,easing:'hold'}];
  }
 }
 // Fine emphasis only when measured acoustic beat lies within a word-timed
 // phrase and this is genuine evidence. No fake beats from SRT.
 if(a.role==='evidence'&&t.basis==='word'&&!editorialIsNegated(source)&&!stationary.test(source)&&!tracks.scale&&safeTransform(e,s,1.045)){
  const beats=(signals.beats??[]).filter(b=>finite(b.timeSec)&&finite(b.strength)&&b.isPrimary&&b.strength>=.65&&between(b.timeSec,start+t.begin+t.cueStart,start+t.begin+t.cueEnd))
   .sort((a,b)=>b.strength-a.strength||a.timeSec-b.timeSec);
  const hit=beats[0],local=hit?hit.timeSec-start-t.begin:NaN;
  if(finite(local)&&local-.16>=entranceEnd&&local+.28<=t.span)tracks.scale=[{at:0,value:1,easing:'hold'},{at:pos(local-.16),value:1,easing:'smooth'},{at:pos(local),value:1.045,easing:'smooth'},{at:pos(local+.28),value:1,easing:'hold'},{at:1,value:1,easing:'hold'}];
 }
 return {...e,animation:'none',delay:0,loopAnimation:'none',exitAnimation:'none',motionTracks:normalizeTracks(tracks)};
}
export function applySemanticMotion(scenes:readonly Scene[],signals:Signals={}):Scene[]{
 let start=0,lastAuto=false;
 const motion:Scene[]=[];
 for(let i=0;i<scenes.length;i++){
  const s=scenes[i];
  if(!finite(s.duration)||s.duration<=0){motion.push(s);continue;}
  const elements=s.manualAdded?s.elements:s.elements.map(e=>editLayer(e,s,start,signals));
  const updated=elements.some((e,i)=>e!==s.elements[i])?{...s,elements}:s;
  const result=resolvePulseBoundary(i?motion[i-1]:undefined,updated,start,lastAuto,signals.pauses);
  lastAuto=!protectedPulseTransition(result)&&result.transitionSource==='smart'&&result.transition==='dip-black';
  motion.push(result);start+=s.duration;
 }
 return motion;
}


/** Execute the remaining ordinary, explicit physical source action on one
 * complete editable native referent. Specialized choreography/physics and
 * existing authored tracks have priority. A group is the unit of movement,
 * never an arbitrary single vector part or background. */
export function applyPulseGroupSourceMotion(scenes:readonly Scene[],signals:Signals={}):{scenes:Scene[];animated:number}{
 let start=0,animated=0;
 const result=scenes.map(s=>{
  const sceneStart=start;start+=s.duration;
  if(s.manualAdded||s.manualFields?.includes('elements')||!finite(s.duration))return s;
  const groups=new Map<string,CanvasElement[]>();
  for(const e of s.elements){const id=e.semanticVisualObject?.groupId;if(id&&!e.hidden)groups.set(id,[...(groups.get(id)??[]),e]);}
  const primary=(parts:CanvasElement[])=>parts.find(e=>e.semanticVisualObject?.role==='primary');
  const allPrimaries=[...groups.values()].map(primary).filter((e):e is CanvasElement=>!!e);
  const contract=planPulseSourceContract(s.caption),sourceRelation=pulseSourceSpatialRelation(contract);
  // A one-clause explicit stop can otherwise retain native decorative
  // loop/slide or an abstract fallback's precomputed position drift.
  // Hold only its generated actor/fallback; never alter an authored rig,
  // unrelated actor, or a preceding affirmative movement clause.
  const stopped=contract.graph.actions.length===1&&contract.graph.actions[0].lemma==='stop'&&editorialClauses(s.caption).length===1&&literalActionIsStopped(s.caption);
  if(stopped){
   const actor=contract.graph.nodes.find(n=>n.id===contract.graph.actions[0].actorId);
   const elements=s.elements.map(e=>{
    const id=e.semanticVisualObject;
    const sourceOwner=!!actor&&!!id&&id.sourceIndex>=actor.start&&id.sourceIndex+id.sourceText.length<=actor.end;
    const fallback=!id&&/^Sentence illustration \/ .+ \/ Hero /u.test(e.label);
    if(e.hidden||(!sourceOwner&&!fallback)||e.locked||e.manualAdded||e.manualEdit||e.agentEdited||e.manualFields?.length||e.layerLink||e.depthMotion||e.physicsMotion||e.particleForge||e.typeMotion||e.dataMotion||e.geoMotion||e.documentary||e.sceneParts?.length||e.graphicKind)return e;
    const transform=Object.entries(e.motionTracks??{}).some(([k,v])=>k!=='opacity'&&v?.length);
    const entrance=e.animation==='none'||e.animation==='fade'?e.animation:'fade' as const;
    if(!transform&&entrance===e.animation&&(!e.loopAnimation||e.loopAnimation==='none'))return e;
    return {...e,animation:entrance,loopAnimation:'none' as const,...(transform?{motionTracks:e.motionTracks?.opacity?.length?{opacity:e.motionTracks.opacity}:undefined}:{})};
   });
   if(elements.some((e,i)=>e!==s.elements[i]))return {...s,elements};
   return s;
  }
  const rows=s.captionRows?.length?s.captionRows.map(r=>({text:r.text,startSec:r.startSec,endSec:r.endSec,...(r.wordTimes?{wordTimes:[...r.wordTimes]}:{})})):[{text:s.caption,startSec:sceneStart,endSec:sceneStart+s.duration}];
  const updated=new Map<string,CanvasElement>();
  for(const parts of groups.values()){
   const p=primary(parts),id=p?.semanticVisualObject;
   if(!p||!id||id.editorialRole!=='subject'||p.semanticVisualAnchor?.role!=='subject'||parts.filter(e=>e.semanticVisualObject?.role==='primary').length!==1)continue;
   // If syntax identifies the actor, a known patient/instrument must
   // never inherit the unknown actor's motion just because it is the
   // only native drawing available in this source.
   const motionOwners=sourceGraphMotionOwners(contract.graph);
   const graphOwner=motionOwners.find(a=>a.node.start<=id.sourceIndex&&a.node.end>=id.sourceIndex+id.sourceText.length);
   if(motionOwners.length&&!graphOwner)continue;
   const explicitGraphOwner=!!graphOwner;
   if(parts.some(e=>!e.vectorGraphic||!hasSafeGeometry(e)||e.fullBleed||e.locked||e.manualAdded||e.manualEdit||e.agentEdited||e.manualFields?.length||e.layerLink||e.depthMotion||e.physicsMotion||e.particleForge||e.typeMotion||e.dataMotion||e.geoMotion||e.documentary||e.sceneParts?.length||Object.values(e.motionTracks??{}).some(k=>k?.length)||e.loopAnimation&&e.loopAnimation!=='none'||e.exitAnimation&&e.exitAnimation!=='none'))continue;
   // Never infer the actor of a clause with two separately named native
   // subjects. Existing approach/comparison/rig paths own those relations.
   const claims=rows.flatMap(row=>editorialClauses(row.text).filter(c=>phraseMatches(c,id.sourceText)===1).map(c=>({row,c})));
   if(claims.length!==1)continue;
   const {row,c}=claims[0];
   const otherPrimaries=allPrimaries.filter(other=>other!==p&&phraseMatches(c,other.semanticVisualObject!.sourceText));
   const relationActor=sourceRelation&&sourceRelation.actor.mention.sourceIndex===id.sourceIndex;
   const relationTarget=relationActor&&otherPrimaries.length===1&&otherPrimaries[0].semanticVisualObject?.sourceIndex===sourceRelation.target.mention.sourceIndex?otherPrimaries[0]:undefined;
   const relative=relationTarget&&sourceRelation&&['above','below','toward','away'].includes(sourceRelation.kind)&&( /\b(?:flies|fly|moves?|floats?|drifts?|sails?|approaches?)\b/u.test(c)||(/[\p{Script=Bengali}\p{Script=Devanagari}]/u.test(c)&&!!literalPhysicalActionSpan(c)&&/উড়ে|উড়ে|ভেসে|ভাসে|সরে|उड़|बह|सरक/u.test(c)))?sourceRelation.kind:undefined;
   if(/\b(?:to\s+the\s+)?(?:left|right)\s+of\b/u.test(c)||literalActionIsStopped(c)||editorialIsNegated(c)||stationary.test(c)||row.text.includes('?')||/\b(?:might|may|could|would|should|if|imagines?|suppose)\b|হয়তো|হয়তো|যদি|शायद|अगर/u.test(c)||otherPrimaries.length&&!relative&&!explicitGraphOwner)continue;
   // A positional description is not motion: right/left requires a
   // physical action verb, not “stands to the right”.
   const active=/\b(?:moves?|rolls?|travels?|flies|fly|slides?|runs?|walks?|drifts?|flows?|swims?|approaches?|sinks?|descends?|dives?|falls?|rises?|ascends?)\b|চলে|গড়ায়|গড়ায়|ওড়ে|উড়ে|উড়ে|নামে|ওঠে|ভাসে|সরে|चलती|चलता|लुढ़क|उड़|बहती|बहता|गिर|उतर|उठ|सरक/u;
   const knownDirections=direction.filter(d=>d.pattern.test(c));
   const shared=literalScopedDirection(c);const dirs=knownDirections.length?knownDirections:shared?[shared]:[];
   const growth=grow.test(c),shrinking=shrink.test(c);
   if(dirs.length>1||dirs.length===1&&(!active.test(c)&&!literalPhysicalActionSpan(c)||growth||shrinking)||!dirs.length&&!relative&&growth===shrinking)continue;
   const hit=c.match(dirs.length?dirs[0].pattern:relative?active:growth?grow:shrink);if(!hit||hit.index===undefined)continue;
   // Localized stems carry inflected verb suffixes. Timing must use the
   // exact full original word, not a partial token or fabricated word time.
   const activeHit=c.match(active);
   const sourceAt=c.indexOf(id.sourceText.normalize('NFC').toLowerCase());
   if(sourceAt<0||!graphOwner?.patientMotion&&(sourceAt>hit.index||(dirs.length||relative)&&activeHit?.index!==undefined&&activeHit.index<sourceAt))continue;
   const after=hit.index+hit[0].length;const action=hit[0]+(c.slice(after).match(/^[\p{L}\p{M}]+/u)?.[0]??'');
   const timing=resolveSemanticLayerWindow(row,{sourceText:action,role:'action'},signals);if(!timing)continue;
   const clip=p.clipWindow??{start:0,end:s.duration};
   if(parts.some(e=>Math.abs((e.clipWindow?.start??0)-clip.start)>.001||Math.abs((e.clipWindow?.end??s.duration)-clip.end)>.001)||clip.end<=clip.start)continue;
   const begin=Math.max(clip.start+.02,timing.sourceStartSec-sceneStart,...parts.map(e=>clip.start+e.delay+(e.animDuration??0)));
   const end=Math.min(clip.end-.06,Math.max(timing.sourceEndSec-sceneStart,begin+.45));if(end-begin<.24)continue;
   const l=Math.min(...parts.map(e=>e.x)),r=Math.max(...parts.map(e=>e.x+e.width)),t=Math.min(...parts.map(e=>e.y)),b=Math.max(...parts.map(e=>e.y+e.height));
   const cx=(l+r)/2,cy=(t+b)/2,box={x:l,y:t,w:r-l,h:b-t};
   // Existing source geometry must fit the target frame. Test the
   // entire actor path against independently staged subjects, not scenery
   // that correctly surrounds the actor.
   const collision=(target:typeof box)=>[...groups.values()].some(other=>other!==parts&&other.some(e=>!overlap(box,rect(e))&&overlap(target,rect(e))));
   const legal=(target:typeof box)=>target.x>=.25&&target.y>=.25&&target.x+target.w<=99.75&&target.y+target.h<=99.75&&!collision(target);
   let dx=0,dy=0,initial=1,final=1;
   if(relative&&relationTarget&&!dirs.length){
    const targetParts=groups.get(relationTarget.semanticVisualObject!.groupId)!;
    const tl=Math.min(...targetParts.map(e=>e.x)),tr=Math.max(...targetParts.map(e=>e.x+e.width)),tt=Math.min(...targetParts.map(e=>e.y)),tb=Math.max(...targetParts.map(e=>e.y+e.height));
    if((relative==='above'&&b>tt)||(relative==='below'&&t<tb))continue;
    const gapX=tl>r?tl-r:tr<l?tr-l:0,gapY=tt>b?tt-b:tb<t?tb-t:0;
    const crossing=relative==='above'||relative==='below';
    const axis=crossing||Math.abs(gapX)>=Math.abs(gapY)?'x':'y';
    const gap=crossing?(tl+tr)/2-cx:axis==='x'?gapX:gapY;
    const sign=Math.sign(gap)*(relative==='away'?-1:1);
    if(!sign)continue;
    let amount=Math.min(12,Math.abs(gap)*(crossing||relative==='away'?1:.65),(end-begin)*18);
    while(amount>=2){dx=axis==='x'?amount*sign:0;dy=axis==='y'?amount*sign:0;if(legal({...box,x:l+dx,y:t+dy})&&!collision({x:Math.min(l,l+dx),y:Math.min(t,t+dy),w:box.w+Math.abs(dx),h:box.h+Math.abs(dy)}))break;amount-=.5;}
    if(amount<2)continue;
   }else if(dirs.length){
    const d=dirs[0];let distance=Math.min(10,(end-begin)*15);
    while(distance>=2){dx=d.axis==='x'?d.sign*distance:0;dy=d.axis==='y'?d.sign*distance:0;if(legal({...box,x:l+dx,y:t+dy})&&!collision({x:Math.min(l,l+dx),y:Math.min(t,t+dy),w:box.w+Math.abs(dx),h:box.h+Math.abs(dy)}))break;distance-=.5;}
    if(distance<2)continue;
   }else{initial=growth?.82:1;final=growth?1:.82;if(!legal({x:cx-box.w*initial/2,y:cy-box.h*initial/2,w:box.w*initial,h:box.h*initial})||!legal({x:cx-box.w*final/2,y:cy-box.h*final/2,w:box.w*final,h:box.h*final}))continue;}
   const span=clip.end-clip.start,position=(x:number)=>(x-clip.start)/span;
   const track=(a:number,z:number)=>[{at:0,value:a,easing:'hold' as const},{at:position(begin),value:a,easing:'smooth' as const},{at:position(end),value:z,easing:'hold' as const},{at:1,value:z,easing:'hold' as const}];
   for(const e of parts){
    const tracks:MotionTracks={};
    if(dx)tracks.x=track(e.x,e.x+dx);
    if(dy)tracks.y=track(e.y,e.y+dy);
    if(!dirs.length&&!relative){
     const x=(v:number)=>cx+(e.x+e.width/2-cx)*v-e.width/2,y=(v:number)=>cy+(e.y+e.height/2-cy)*v-e.height/2;
     tracks.x=track(x(initial),x(final));tracks.y=track(y(initial),y(final));tracks.scale=track(initial,final);
    }
    updated.set(e.id,{...e,motionTracks:normalizeTracks(tracks)});
   }
   animated++;
  }
  return updated.size?{...s,elements:s.elements.map(e=>updated.get(e.id)??e)}:s;
 });
 return {scenes:result,animated};
}
