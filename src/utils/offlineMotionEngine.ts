import {resolveSemanticLayerWindow} from './semanticVisualBeats';
import type {CanvasElement,Scene} from '../types/studio';
import {predict,baselinePredict} from '../../model/editorialRanker.mjs';
import {predictMotion} from '../../model/motionRankerV03.mjs';
import {editorialClauses,editorialIsNegated,editorialWords,editorialQuantities} from './editorialLanguage';
import {physicsOffset,normalizePhysics,type PhysicsMode} from './physicsMotion';
import {normalizeTracks,type MotionKey} from './motionComposer';
import {validateMotionTracks} from './motionValidation';
import {normalizeParticles,type ParticleKind} from './particleForge';
import {normalizeTypeMotion,splitText,typeMotionSettledTime,type TypeMotionSettings} from './typeMotion';
import type {TypeSegmentPlan} from './typeIntelligence';
import {offlineLayerHasVisibleGeometry} from './offlineIntelligence';

const authored=(e:CanvasElement)=>!!(e.hidden||e.locked||e.manualAdded||e.manualEdit||e.manualFields?.length||e.agentEdited||e.motionTracks||e.physicsMotion||e.depthMotion||e.layerLink||e.typeMotion||e.dataMotion||e.geoMotion||e.sceneParts?.length||e.graphicKind?.startsWith('vm-')||e.graphicKind?.startsWith('sb-')||e.fullBleed);
const env=/\b(?:background|environment|ground|sky|river|tree|landscape|shadow)\b|আকাশ|জমি|নদী|पृष्ठभूमि|आकाश|भूमि/u;
const isGenerated=(e:CanvasElement)=>/^(?:PulseCut |Director |Repo |Vector Forge \/ )/.test(e.label);
const window=(e:CanvasElement,s:Scene)=>e.clipWindow??{start:0,end:s.duration};
const DROP=/\b(?:falls?|falling|drops?|dropped|dropped down)\b|পড়ে|পড়ে|পড়ল|পড়ল|নিচে পড়|নিচে পড়|गिरता|गिरती|गिरा|गिरी|गिर गया|गिर गई/u;
const BOUNCE=/\b(?:bounces?|bouncing|rebounds?|rebounding)\b|লাফিয়ে ওঠ|লাফিয়ে ওঠ|বাউন্স|उछल|टप्पा/u;
const ABSTRACT_MOTION=/\b(?:price|prices|sales|temperature|rate|value|score|pressure|percent|ratio|growth|inflation|market|stocks?|population)\b|দাম|মূল্য|তাপমাত্রা|হার|শতাংশ|দর|कीमत|मूल्य|तापमान|दर|प्रतिशत|बाजार/u;
const TARGET=/^(?:pulsecut object\s*[·:–-]\s*|vector forge\s*\/\s*)([^/]+)$/u;
const GENERIC=/^(?:object|subject|visual|illustration|graphic|image|shape|part|element|detail|outline|body|layer|foreground|background)$/u;
const subject=(e:CanvasElement)=>{
 // Final native contextual physical primitive carries the exact source
 // noun, including localized text. Never target an unrelated scenic prop.
 if(e.label==='PulseCut context · ball'&&e.semanticVisualAnchor?.role==='subject'&&!e.semanticVisualObject)return editorialWords(e.semanticVisualAnchor.sourceText);
 const m=e.label.toLowerCase().normalize('NFC').match(TARGET);return m&&!GENERIC.test(m[1].trim())&&!env.test(m[1])?editorialWords(m[1]):[];
};
const names=(text:string,name:string[])=>{const w=editorialWords(text);return name.length>0&&name.length<=4&&w.some((_,i)=>name.every((t,j)=>w[i+j]===t||(j===name.length-1&&/[\p{Script=Bengali}]/u.test(t)&&['টি','টা','টির','টার','কে'].some(x=>w[i+j]===t+x))));};
const visible=(e:CanvasElement,s:Scene)=>{const w=window(e,s);return !e.hidden&&e.opacity>.01&&[e.x,e.y,e.width,e.height,e.delay,w.start,w.end].every(Number.isFinite)&&e.width>0&&e.height>0&&w.start>=0&&w.end>w.start&&w.end<=s.duration+.001;};
export function literalPhysicsCue(text:string):'gravity'|'bounce'|undefined{
 const clauses=editorialClauses(text),positive=clauses.filter(c=>!editorialIsNegated(c)&&!ABSTRACT_MOTION.test(c));
 if(positive.some(c=>BOUNCE.test(c)))return 'bounce';if(positive.some(c=>DROP.test(c)))return 'gravity';
}
/** Only affirmed concrete atmospheric occurrences, not mood metaphors,
 * weather absence, or mere topic mentions. */
const ATMOS:readonly {kind:ParticleKind;occurrence:RegExp;mention:RegExp}[]=[
 {kind:'rain',occurrence:/\b(?:rain (?:falls|begins|starts|pours|is (?:falling|pouring))|raining|raindrops (?:fall|drip|are falling))\b|বৃষ্টি (?:পড়ছে|পড়ছে|হচ্ছে|নামল|পড়ল|পড়ল)|बारिश (?:हो रही|होने लगी|शुरू हुई)|बारिश बरस/u,mention:/\brain\b|rainfall|raining|বৃষ্টি|बारिश/u},
 {kind:'snow',occurrence:/\b(?:snow falls|snowing|snowflakes fall)\b|তুষার পড়ছে|তুষারপাত হচ্ছে|बर्फ गिर रही|बर्फबारी हो रही/u,mention:/\bsnow\b|snowing|তুষার|बर्फ/u},
 {kind:'dust',occurrence:/\b(?:dust rises|dust swirls|dust blows)\b|ধুলো উড়ছে|ধুলো উড়ছে|धूल उड़ रही/u,mention:/\bdust\b|ধুলো|धूल/u},
];
export function literalAtmosphereCue(text:string):ParticleKind|undefined{
 const clauses=editorialClauses(text);
 const viable=ATMOS.filter(a=>clauses.some(c=>!editorialIsNegated(c)&&a.occurrence.test(c))&&!clauses.some(c=>editorialIsNegated(c)&&a.mention.test(c)));
 return viable.length===1?viable[0].kind:undefined;
}
function sourceBeat(s:Scene,clause:string){
 const words=editorialWords(s.caption),target=editorialWords(clause);let index=words.findIndex((_,i)=>target.slice(0,Math.min(target.length,3)).every((w,j)=>words[i+j]===w));if(index<0)index=0;
 const c=s.captionWindow??{startSec:0,endSec:s.duration};return c.startSec+(c.endSec-c.startSec)*index/Math.max(1,words.length);
}
function uniqueTarget(s:Scene){
 const clauses=editorialClauses(s.caption),objects=s.elements.filter(e=>visible(e,s)&&subject(e).length);
 const candidates=objects.filter(e=>!authored(e)&&isGenerated(e)&&offlineLayerHasVisibleGeometry(e)).flatMap(e=>{
  const label=subject(e),matches=clauses.filter(c=>!editorialIsNegated(c)&&!ABSTRACT_MOTION.test(c)&&names(c,label)&&(DROP.test(c)||BOUNCE.test(c)));
  if(matches.length!==1||clauses.some(c=>editorialIsNegated(c)&&names(c,label)))return [];
  const clause=matches[0];
  if(objects.filter(o=>names(clause,subject(o))).length!==1)return [];
  return [{e,clause,mode:BOUNCE.test(clause)?'bounce' as const:'gravity' as const}];
 });
 return candidates.length===1?candidates[0]:undefined;
}
/** Bake the real PhysicsMotion evaluator to editable, bounded 60fps
 * MotionComposer keys. Source beat is approximate unless a true word
 * clock exists. No fabricated external video tracking or articulation. */
export function compilePhysicsBeat(s:Scene,previous?:string){
 if(s.manualAdded||s.manualFields?.includes('elements'))return;
 const target=uniqueTarget(s);if(!target)return;
 const {e,clause,mode}=target,w=window(e,s),span=w.end-w.start,room=98-e.y-e.height;
 const amplitude=Math.min(7,room);if(amplitude<2||span<1.2||e.x<2||e.x+e.width>98||e.y<2)return;
 // A new pass-through collision can obscure another independent object.
 if(s.elements.some(o=>o.id!==e.id&&visible(o,s)&&!env.test(o.label.toLowerCase())&&!o.fullBleed&&
   e.x<o.x+o.width&&e.x+e.width>o.x&&e.y+e.height<=o.y&&e.y+e.height+amplitude>o.y))return;
 const context={previous,availableRoutes:['illustration']};let pace='steady',version='unavailable',paceAdvice:string|undefined;
 try{const p=predict(s.caption,context,s.duration),b=baselinePredict(s.caption,context,s.duration);pace=b.pace.label;version=p.modelVersion;paceAdvice=p.pace.accepted&&p.pace.label?p.pace.label:undefined;}catch{}
 let actionAccepted=false;
 try{const p=predictMotion(s.caption,{route:'illustration',candidateType:'editable-vector',previous},s.duration);actionAccepted=p.accepted&&p.label==='action';}catch{}
 // Explicit physics and actual geometry remain mandatory, even when the
 // learned action head accepted. v0.2 pace was qualified for an
 // entrance only, not ballistic speed; the native physics timing uses
 // deterministic source pace while learned pace remains advisory.
 // Use actual verified caption row/word clock when available; otherwise
 // retain the existing cue-estimated timing, never fabricate word data.
 const verb=(mode==='bounce'?BOUNCE:DROP).exec(clause)?.[0];
 const actionRows=verb?s.captionRows?.filter(row=>editorialWords(row.text).some(t=>editorialWords(verb).includes(t))):undefined;
 const actual=verb&&actionRows?.length===1?resolveSemanticLayerWindow({...actionRows[0],wordTimes:actionRows[0].wordTimes?.map(w=>({...w}))},{sourceText:verb,role:'action'}):undefined;
 const actionStart=actual?.sourceStartSec??sourceBeat(s,clause);
 const start=Math.max(e.delay+(e.animation==='none'?0:e.animDuration??.55),actionStart-w.start,.12);
 const speed=pace==='quiet'?1.1:pace==='energetic'?1.8:1.4;
 const physical=normalizePhysics({mode,amplitude,speed,damping:.7,restitution:mode==='bounce'?.32:.15,angle:0})!;
 const settle=mode==='bounce'?(1+2*.32/(1-.32))/speed:(1+2*.15)/speed;
 const samples=Math.ceil(settle*60),finish=start+samples/60;
 const tail=e.exitAnimation&&e.exitAnimation!=='none'?Math.max(.12,e.exitDuration??.35):.12;
 if(finish>span-tail||samples>190)return;
 const keys:MotionKey[]=[{at:0,value:e.y,easing:'hold'}];
 for(let f=0;f<=samples;f++){
  const off=physicsOffset(physical,f/60);keys.push({at:(start+f/60)/span,value:e.y+off.y,easing:f===samples?'hold':'linear'});
 }
 keys.push({at:1,value:e.y+amplitude,easing:'hold'});
 // Force final held position after full procedural settle; any key
 // rounding conflict is a rejected, not clamped, track.
 keys[keys.length-2].value=e.y+amplitude;
 const motionTracks=normalizeTracks({y:keys});if(validateMotionTracks(motionTracks).length)return;
 const element={...e,motionTracks,loopAnimation:'none' as const};
 return {element,mode,amplitude,startSec:w.start+start,finishSec:w.start+finish,keyCount:motionTracks.y?.length??0,pace,paceAdvice,paceModel:false,actionAccepted,version};
}
export function applyPulseFinalPhysics(scenes:readonly Scene[]):{scenes:Scene[];animated:number}{
 let animated=0;
 return {scenes:scenes.map((s,i)=>{
  const result=compilePhysicsBeat(s,scenes[i-1]?.caption);
  if(!result)return s;
  animated++;return {...s,elements:s.elements.map(e=>e.id===result.element.id?result.element:e)};
 }),animated};
}
export function createAtmosphereLayer(s:Scene){
 if(s.manualAdded||s.manualFields?.includes('elements')||s.elements.some(e=>e.particleForge))return;
 const kind=literalAtmosphereCue(s.caption);if(!kind)return;
 const clue=editorialClauses(s.caption).find(c=>!editorialIsNegated(c)&&ATMOS.find(a=>a.kind===kind)!.occurrence.test(c))!;
 const delay=Math.max(0,sourceBeat(s,clue));if(delay+.65>s.duration)return;
 const p=normalizeParticles({kind,count:kind==='rain'?48:kind==='snow'?36:24,speed:kind==='rain'?.8:.6,size:kind==='dust'?2:1.8,seed:17,color:kind==='dust'?'#c6af90':'#e8eef3'})!;
 const ids=new Set(s.elements.map(e=>e.id));let id=s.id+'-offline-atmosphere';for(let n=2;ids.has(id);n++)id=s.id+'-offline-atmosphere-'+n;
 return {id,type:'shape',label:'PulseCut atmosphere · '+kind,x:0,y:0,width:100,height:78,color:'#ffffff',fontSize:16,opacity:.72,animation:'fade',animDuration:.22,easing:'ease-out',delay,zIndex:Math.max(1,...s.elements.map(e=>e.zIndex))+1,shapeKind:'rect',particleForge:p} satisfies CanvasElement;
}
/** Fit native TypeMotion against actual visible clip and literal text.
 * Use a word/line reveal for complex scripts; avoid count-up on invented
 * or multi-value text; never animate an authored layer. */
export function fitNativeTypeBeat(e:CanvasElement,s:Scene,plan:TypeSegmentPlan,previous?:string){
 if(s.manualAdded||authored(e)||!isGenerated(e)||!visible(e,s)||!['heading','body'].includes(e.type)||!e.text?.trim())return;
 const source=e.text.trim(),literal=editorialWords(source),script=editorialWords(s.caption);
 // Headline can be exact contiguous excerpt, never invented type.
 if(!literal.length||!script.some((_,i)=>literal.every((t,j)=>script[i+j]===t)))return;
 const w=window(e,s),span=w.end-w.start-e.delay;
 const budget=span-Math.min(.8,Math.max(.3,span*.25));if(budget<.25)return;
 let pace='steady';try{const p=predict(s.caption,{previous,availableRoutes:['typography']},s.duration);if(p.pace.accepted&&p.pace.label)pace=p.pace.label;}catch{}
 const complex=/[^\u0000-\u024f]/u.test(source);let split:TypeMotionSettings['split']=complex?'word':plan.split==='character'?'character':'word';
 let effect:TypeMotionSettings['effect']=plan.effect;
 const numeric=editorialQuantities(source);
 if(effect==='counter'&&(numeric.length!==1||!/^([^\d-]*)(-?\d[\d,]*(?:\.\d+)?)([^\d]*)$/.test(source)))effect='fade';
 if(['orbit','flip','drop'].includes(effect))effect='rise';
 let count=splitText(source,split).filter(x=>/\S/u.test(x)).length;
 if(count>16){split='word';count=splitText(source,split).filter(x=>/\S/u.test(x)).length;}
 const duration=Math.min(.7,budget,pace==='quiet'?.65:pace==='energetic'?.32:.5);
 const stagger=Math.min(.07,Math.max(0,(budget-duration)/Math.max(1,count-1)));
 const settings=normalizeTypeMotion({effect,split,duration,stagger,distance:18,reverse:false,accent:e.color,startValue:0})!;
 if(typeMotionSettledTime(source,settings)>budget+.001)return;
 return {...e,animation:'none' as const,loopAnimation:'none' as const,typeMotion:settings};
}
