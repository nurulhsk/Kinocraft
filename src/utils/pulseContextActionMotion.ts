import type {CanvasElement,Scene} from '../types/studio';
import {editorialClauses,editorialIsNegated,editorialWords} from './editorialLanguage';
import {normalizeTracks,type MotionKey,type MotionTracks} from './motionComposer';
import {resolveSemanticLayerWindow} from './semanticVisualBeats';
import type {SubtitleCue} from './subtitles';

/** MotionForge for source-bound context actors. The composition already
 * contains a physically supported, independent editable subject. Animate
 * that actor only, after the final caption/clip clock; never pan scenery. */
type Actor='train'|'bicycle'|'boat'|'bee';
type Profile={actor:Actor;subject:RegExp;action:RegExp;support:string};
const profiles:readonly Profile[]=[
 {actor:'train',subject:/\btrain\b|ট্রেন|রেলগাড়ি|ट्रेन|रेलगाड़ी/iu,action:/\b(?:approach(?:es|ed|ing)?|reach(?:es|ed|ing)?|arriv(?:es|ed|ing)|travels?|rolls?|moves?|runs?|moving|travelling)\b|এগিয়ে|এগিয়ে|পৌঁছায়|পৌঁছেছে|চলছে|চলে|আসছে|पहुँचता|पहुँची|चलती|चलता|आती|आता|बढ़ती|बढ़ता/iu,support:'railway ballast and track'},
 {actor:'bicycle',subject:/\b(?:bicycle|bike)\b|সাইকেল|साइकिल/iu,action:/\b(?:travels?|rolls?|moves?|rides?|cycling|moving|travelling)\b|চলছে|চলে|এগিয়ে|এগিয়ে|चलती|चलता|बढ़ती|बढ़ता/iu,support:'street road surface'},
 {actor:'boat',subject:/\b(?:boat|rowboat|ferry)\b|নৌকা|নাও|नाव|नौका/iu,action:/\b(?:floats?|floating|drifts?|drifting|sails?|sailing|glides?|moves?)\b|ভাসছে|ভাসে|ভেসে|চলছে|तैरती|तैरता|बहती|बहता|चलती|चलता/iu,support:'river water surface'},
 {actor:'bee',subject:/\bbee\b|মৌমাছি|मधुमक्खी/iu,action:/\b(?:flies|flying|flutters?|hovers?|approach(?:es|ed|ing)?)\b|উড়ে|উড়ে|উড়ছে|উড়ছে|উড়তে|उड़ती|उड़ता|मंडराती|मंडराता/iu,support:'garden ground'},
];
const noAction=/\b(?:stationary|motionless|still|parked|stops?|stopped|resting|docked|anchored|as if|instead of|imagine|might|could|would|if)\b|স্থির|থেমে|দাঁড়িয়ে|দাঁড়িয়ে|নোঙর|যেন|যদি|स्थिर|रुकी|रुका|ठहरी|अगर|जैसे/iu;
const dirs=[{sign:-1,rx:/\b(?:to the left|leftwards?|moves? left|drifts? left)\b|বাঁদিকে|বামদিকে|বামে|बाईं ओर|बाएँ|बाएं/iu},{sign:1,rx:/\b(?:to the right|rightwards?|moves? right|drifts? right)\b|ডানদিকে|ডানে|दाईं ओर|दाएँ|दाएं/iu}];
const authored=(e:CanvasElement)=>!!(e.locked||e.hidden||e.manualEdit||e.manualAdded||e.agentEdited||e.manualFields?.length||e.layerLink||e.physicsMotion||e.depthMotion||e.motionTracks||e.typeMotion||e.particleForge||e.fullBleed||e.semanticVisualObject);
const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
const valid=(n:number)=>Number.isFinite(n);
const visible=(e:CanvasElement)=>!e.hidden&&e.opacity>.01&&e.width>0&&e.height>0;
const prefix='PulseCut context · ';
function actionFor(caption:string,p:Profile){
 if(editorialIsNegated(caption)||noAction.test(caption)||/[?？]/u.test(caption))return;
 const clauses=editorialClauses(caption).filter(c=>p.subject.test(c)&&p.action.test(c));
 if(clauses.length!==1||profiles.filter(q=>q.subject.test(clauses[0])).length!==1)return;
 const clause=clauses[0],subject=clause.match(p.subject),hit=clause.match(p.action),action=hit?.[0];
 if(!subject||!hit||!action||clause.toLocaleLowerCase().split(action.toLocaleLowerCase()).length!==2||
   clause.toLocaleLowerCase().split(subject[0].toLocaleLowerCase()).length!==2)return;
 // The action belongs to this actor: it must follow its explicit mention,
 // with no intervening clause or competing human/animal referent.
 const end=(subject.index??0)+subject[0].length,at=hit.index??0;
 if(at<end)return;
 const between=clause.slice(end,at);
 if(editorialWords(between).length>8||/\b(?:and|while|when|but|person|man|woman|child|driver|bird|animal)\b|এবং|কিন্তু|যখন|মানুষ|মহিলা|শিশু|और|लेकिन|जब|आदमी|महिला|बच्चा/iu.test(between))return;
 const direction=dirs.filter(d=>d.rx.test(clause));
 if(direction.length>1)return;
 return {action,sign:direction[0]?.sign,clause};
}
function actionClock(s:Scene,action:string){
 // Voiceover captionRows carry scene-relative verified words. Script
 // storyboards use the existing caption clock and explicitly estimated cue
 // interpolation; never manufacture word timestamps.
 const rows:SubtitleCue[]=s.captionRows?.length?s.captionRows.map(r=>({...r,wordTimes:r.wordTimes?.map(w=>({...w}))})):
  [{text:s.caption,startSec:s.captionWindow?.startSec??0,endSec:s.captionWindow?.endSec??s.duration}];
 const tokens=editorialWords(action);
 const matching=rows.filter(r=>{const words=editorialWords(r.text);return words.some((_,i)=>tokens.every((t,j)=>words[i+j]===t));});
 if(matching.length!==1)return;
 return resolveSemanticLayerWindow(matching[0],{sourceText:action,role:'action'});
}
function makeTracks(s:Scene,e:CanvasElement,p:Profile):MotionTracks|undefined{
 if(!valid(s.duration)||s.duration<1.15||!visible(e)||authored(e)||!e.vectorGraphic||e.semanticVisualAnchor?.role!=='subject'||
   !p.subject.test(e.semanticVisualAnchor.sourceText)||!s.elements.some(o=>visible(o)&&(o.label===prefix+p.support||p.actor==='boat'&&o.label===prefix+'dock water surface')))return;
 if(s.elements.filter(x=>visible(x)&&x.label===e.label).length!==1)return;
 const action=actionFor(s.caption,p);if(!action)return;
 const cue=actionClock(s,action.action);if(!cue)return;
 const w=e.clipWindow??{start:0,end:s.duration},span=w.end-w.start;
 if(![w.start,w.end,e.delay,e.x,e.y,e.width,e.height].every(valid)||span<1||w.start<0||w.end>s.duration+.001||e.x<1||e.y<1||e.x+e.width>99||e.y+e.height>97)return;
 const begin=clamp(Math.max(w.start+e.delay,cue.sourceStartSec),w.start,w.end)-w.start;
 const finish=Math.min(span-.10,Math.max(begin+.7,cue.sourceEndSec-w.start+.8,begin+(span-begin)*.88));
 if(finish-begin<.55)return;
 const at=(t:number)=>clamp(t/span,0,1);
 const keys=(points:readonly [number,number][],base:number):MotionKey[]=>{
  const out:MotionKey[]=[{at:0,value:base,easing:'hold'}];
  for(const [t,value] of points){
   const key={at:at(t),value,easing:'smooth' as const};
   if(Math.abs(key.at-out.at(-1)!.at)<.0001)out[out.length-1]=key;else out.push(key);
  }
  if(out.at(-1)!.at<1)out.push({at:1,value:out.at(-1)!.value,easing:'hold'});
  return out;
 };
 const out:MotionTracks={};
 if(p.actor==='train'||p.actor==='bicycle'){
  // Lateral travel follows the actual existing horizontal support. A
  // direction explicitly spoken wins; otherwise screen staging is simply
  // left-to-right toward the established composition, not a geographic fact.
  const sign=action.sign??1,room=sign>0?e.x-2:98-e.x-e.width;
  const distance=Math.min(p.actor==='train'?18:24,room,(finish-begin)*10);
  if(distance<2)return;
  const startX=e.x-sign*distance;
  out.x=keys([[begin,startX],[finish,e.x]],startX);
 }else if(p.actor==='boat'){
  // No directional travel inferred from "floats": gentle buoyancy only.
  // Keep hull contact inside the existing river surface for every frame.
  const bottom=e.y+e.height,amp=Math.min(1.6,bottom-59,96-bottom,e.y-2);
  if(amp<.6)return;
  const center=e.y,period=Math.min(2.1,finish-begin),cycles=Math.max(1,Math.min(2,Math.floor((finish-begin)/period)));
  const points:[number,number][]=[[begin,center]];
  for(let i=0;i<cycles;i++){const a=begin+(finish-begin)*i/cycles,b=begin+(finish-begin)*(i+1)/cycles;
   points.push([a+(b-a)*.25,center-amp],[a+(b-a)*.5,center],[a+(b-a)*.75,center+amp],[b,center]);}
  out.y=keys(points,center);
  if(action.sign){const dx=Math.min(8,action.sign>0?97-e.x-e.width:e.x-3);if(dx>=2)out.x=keys([[begin,e.x],[finish,e.x+dx*action.sign]],e.x);}
 }else{
  // The bee is a separate subject and the flower remains planted. Use one
  // small airborne arc toward the flower's existing position; no collision.
  const flower=s.elements.find(x=>visible(x)&&x.label===prefix+'flower');
  if(!flower)return;
  const gap=flower.x-(e.x+e.width),sign=action.sign??(flower.x>e.x?1:-1);
  const room=sign>0?98-e.x-e.width:e.x-2;
  const separatedVertically=e.y+e.height+2<flower.y||e.y-3>flower.y+flower.height;
  const travel=Math.min(8,Math.max(0,room),!separatedVertically&&sign>0&&gap>0?gap*.65:8);
  const dy=Math.min(2.5,e.y-10,72-(e.y+e.height));
  if(travel<2||dy<.6)return;
  const mid=begin+(finish-begin)*.48;
  out.x=keys([[begin,e.x],[mid,e.x+sign*travel*.5],[finish,e.x+sign*travel]],e.x);
  out.y=keys([[begin,e.y],[mid,e.y-dy],[finish,e.y]],e.y);
 }
 return normalizeTracks(out);
}
export function applyPulseContextActionMotion(scenes:readonly Scene[]):{scenes:Scene[];animatedActors:number}{
 let animatedActors=0;
 return {scenes:scenes.map(s=>{
  if(s.manualAdded||s.manualFields?.includes('elements'))return s;
  const elements=s.elements.map(e=>{
   const p=profiles.find(p=>e.label===prefix+p.actor);if(!p)return e;
   const motionTracks=makeTracks(s,e,p);if(!motionTracks||!Object.keys(motionTracks).length)return e;
   animatedActors++;return {...e,motionTracks,animation:'none' as const,animDuration:0,loopAnimation:'none' as const};
  });
  return elements.some((e,i)=>e!==s.elements[i])?{...s,elements}:s;
 }),animatedActors};
}
