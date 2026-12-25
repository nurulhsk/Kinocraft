import type { CanvasElement, Scene, DetectedBeat, DetectedPause } from '../types/studio';
import { editorialWords, editorialIsNegated } from './editorialLanguage';
import { normalizeTracks, type MotionTracks } from './motionComposer';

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
const temporalShift=/^\s*(?:years? later|months? later|days? later|the next (?:morning|day|evening)|much later|after several (?:years|days)|পরদিন|অনেক বছর পরে|বছর পরে|कई साल बाद|अगले दिन|कुछ दिन बाद)(?![\p{L}\p{M}])/iu;
const spatialShift=/^\s*(?:meanwhile|elsewhere|in another (?:place|region|city)|at the other end|অন্যদিকে|অন্য জায়গায়|इस बीच|दूसरी जगह)(?![\p{L}\p{M}])/iu;
const excluded=(e:CanvasElement)=>!!(e.hidden||e.locked||e.manualAdded||e.manualEdit||e.agentEdited||e.manualFields?.length||e.layerLink||e.depthMotion||e.physicsMotion||e.particleForge||e.typeMotion||e.dataMotion||e.geoMotion||e.documentary||e.sceneParts?.length||e.graphicKind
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
 const uniqueAction=a.role==='action'&&countAnchor(e,s)===1&&!editorialIsNegated(source)&&!stationary.test(source);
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
function bridge(previous:Scene|undefined,current:Scene,globalStart:number,lastAuto:boolean,signals:Signals):Scene {
 if(!previous||current.manualAdded||current.transitionSource==='manual'||current.manualFields?.some(k=>['transition','transitionDuration','transitionSource'].includes(k)))return current;
 if(current.transition!=='cut'&&current.transitionSource!=='smart')return current; // existing legacy/authored selection
 if(lastAuto||current.duration<1.3||previous.duration<1.0)return current;
 // Only a stated place/time discontinuity plus a real gap qualifies;
 // no generic every-N-scene transition or simulated audio pause.
 const first=current.captionRows?.[0],last=previous.captionRows?.at(-1);
 if(!first||!last||!finite(first.startSec)||!finite(last.endSec))return current;
 const cue=first.text.normalize('NFC');
 if(editorialIsNegated(cue))return current;
 const type=temporalShift.test(cue)?'dip-black':spatialShift.test(cue)?'wipe':undefined;
 if(!type)return current;
 const trailing=Math.max(0,previous.duration-last.endSec),leading=Math.max(0,first.startSec);
 const measured=(signals.pauses??[]).filter(p=>finite(p.startSec)&&finite(p.endSec)&&p.startSec<=globalStart+.02&&p.endSec>=globalStart+.25).sort((a,b)=>b.endSec-a.endSec)[0];
 const quietLeading=measured?Math.min(leading,measured.endSec-globalStart):leading;
 if(quietLeading<.25||trailing+quietLeading<.36)return current;
 const duration=Math.min(.5,quietLeading-.02,current.duration*.24);
 if(duration<.2)return current;
 return {...current,transition:type,transitionDuration:Math.floor(duration*1000)/1000,transitionSource:'smart',transitionReason:type==='dip-black'?'Explicit elapsed-time change with source cue gap':'Explicit place change with source cue gap'};
}
export function applySemanticMotion(scenes:readonly Scene[],signals:Signals={}):Scene[]{
 let start=0,lastAuto=false;
 const motion:Scene[]=[];
 for(let i=0;i<scenes.length;i++){
  const s=scenes[i];
  if(!finite(s.duration)||s.duration<=0){motion.push(s);continue;}
  const elements=s.manualAdded?s.elements:s.elements.map(e=>editLayer(e,s,start,signals));
  const updated=elements.some((e,i)=>e!==s.elements[i])?{...s,elements}:s;
  const result=bridge(i?motion[i-1]:undefined,updated,start,lastAuto,signals);
  lastAuto=result!==updated&&result.transition!=='cut';
  motion.push(result);start+=s.duration;
 }
 return motion;
}
