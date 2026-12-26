import type {CanvasElement,Scene} from '../types/studio';
import {editorialClauses,editorialIsNegated,editorialWords} from './editorialLanguage';
import {predictMotion,strongMotionBaseline,type MotionCandidateType} from '../../model/motionRankerV03.mjs';
import type {Motion,Route} from '../../model/editorialRanker.d.mts';
import {normalizeTracks} from './motionComposer';

/** Scoped action beats, not invented joints, camera movements or full-scene slides.
 * The fitted classifier can suggest intent; execution requires demonstrable
 * editable target geometry, explicit matching subject and a unique direction. */
const TARGETS=[
 {name:'cart',words:/\b(?:cart|trolley)\b|ঠেলাগাড়ি|ঠেলাগাড়ি|গাড়ি|गाड़ी|ठेला/u},
 {name:'ball',words:/\bball\b|বল|गेंद/u},
 {name:'boat',words:/\bboat\b|নৌকা|नाव/u},
 {name:'bird',words:/\bbird\b|পাখি|पक्षी|चिड़िया/u},
 {name:'box',words:/\bbox\b|বাক্স|डिब्बा/u},
 {name:'car',words:/\bcar\b|মোটরগাড়ি|कार/u},
 {name:'person',words:/\b(?:person|man|woman|child)\b|মানুষ|মহিলা|শিশু|व्यक्ति|महिला|बच्चा/u},
];
const DIRS=[
 {axis:'x' as const,sign:1,words:/\b(?:to the right|rightward|rightwards|moves right|rolls right|slides right|drifts right)\b|ডানদিকে|ডান দিকে|ডানে|दाईं ओर|दाहिनी ओर|दाएँ|दाएं/u},
 {axis:'x' as const,sign:-1,words:/\b(?:to the left|leftward|leftwards|moves left|rolls left|slides left|drifts left)\b|বাঁদিকে|বামদিকে|বাম দিকে|বামে|বাঁয়ে|बाईं ओर|बाएँ|बाएं/u},
 {axis:'y' as const,sign:-1,words:/\b(?:upward|upwards|moves up|rises up|flies up)\b|উপরে|ওপরে|ऊपर/u},
 {axis:'y' as const,sign:1,words:/\b(?:downward|downwards|moves down|falls down|slides down)\b|নিচে|নীচে|नीचे/u},
];
const ACTION=/\b(?:moves?|rolls?|slides?|glides?|drifts?|travels?|fly|flies|rises?|falls?|floats?|walks?|runs?|pushes?|pulls?)\b|গড়িয়ে|গড়িয়ে|চলে|সরে|যায়|যায়|ভেসে|উড়ে|ওঠে|নামে|गुड़|लुढ़क|खिसक|चल|सरक|जाती|जाता|उड़|बह|गिर/u;
/** An action explicitly stopped/ceased is not affirmative ongoing motion.
 * Avoid noun phrases such as 'bus stop' and unrelated prior clauses. */
export function literalActionIsStopped(text:string):boolean{
 const n=text.normalize('NFC').toLowerCase();
 return /\b(?:stop(?:s|ped|ping)?|ceas(?:e|es|ed|ing)|halt(?:s|ed|ing)?)\s+(?:to\s+)?(?:mov\w*|roll\w*|slid\w*|glid\w*|drift\w*|travel\w*|fl(?:y|ies|ying)|ris\w*|fall\w*|float\w*|walk\w*|run\w*|grow\w*|shrink\w*)\b|\b(?:comes?|came)\s+to\s+(?:a\s+)?(?:stop|halt)\b/u.test(n);
}
const STATIONARY=/\b(?:stationary|motionless|still|does not move|never moves)\b|স্থির|নড়ে না|নড়ে না|স্থিরভাবে|स्थिर|हिलती नहीं|हिलता नहीं/u;
/** Existing multilingual explicit-motion grammar, exposed to the native
 * whole-object adapter so local direction words are not defined twice. */
export function literalPhysicalActionSpan(text:string){
 if(editorialIsNegated(text)||STATIONARY.test(text)||literalActionIsStopped(text))return;
 const hit=text.match(ACTION);return hit?.index===undefined?undefined:{text:hit[0],index:hit.index};
}
export function literalScopedDirection(text:string){
 if(editorialIsNegated(text)||STATIONARY.test(text)||literalActionIsStopped(text)||!ACTION.test(text))return;
 const dirs=DIRS.filter(d=>d.words.test(text));return dirs.length===1?{axis:dirs[0].axis,sign:dirs[0].sign,pattern:dirs[0].words}:undefined;
}

const ENV=/\b(?:background|landscape|environment|sky|ground|river|mountain|cloud|house|tree)\b|পটভূমি|আকাশ|জমি|নদী|পাহাড়|বাড়ি|গাছ|पृष्ठभूमि|आकाश|भूमि|नदी|पहाड़|घर|पेड़/u;
const immutable=(e:CanvasElement)=>!!(e.hidden||e.locked||e.manualEdit||e.manualAdded||e.manualFields?.length||e.agentEdited||e.motionTracks||e.physicsMotion||e.depthMotion||e.layerLink||e.typeMotion||e.dataMotion||e.geoMotion||e.sceneParts?.length||e.graphicKind?.startsWith('vm-')||e.graphicKind?.startsWith('sb-')||e.fullBleed||ENV.test(e.label.toLowerCase())||!/^(?:PulseCut |Director |Repo )/.test(e.label));
function candidate(e:CanvasElement):MotionCandidateType{
 if(e.dataMotion)return 'structured-chart';if(e.geoMotion)return 'structured-map';if(e.sceneParts?.length||e.graphicKind?.startsWith('vm-')||e.graphicKind?.startsWith('sb-'))return 'mechanism';
 if(e.typeMotion)return 'typography';if(e.vectorForge||e.vectorGraphic)return 'editable-vector';return 'unknown';
}
function actionMatch(e:CanvasElement,s:Scene){
 const label=e.label.normalize('NFC').toLowerCase();
 const aliases=TARGETS.filter(t=>t.words.test(label));if(aliases.length!==1)return;
 const clauses=editorialClauses(s.caption);
 const affirmative=clauses.filter(c=>!editorialIsNegated(c)&&!literalActionIsStopped(c)&&aliases[0].words.test(c)&&ACTION.test(c));
 // Multiple named subjects in one clause or repeated contrary cues are
 // ambiguous; do not assign one object's direction to another.
 if(affirmative.length!==1)return;
 const clause=affirmative[0];
 if(TARGETS.filter(t=>t.words.test(clause)).length!==1)return;
 const dirs=DIRS.filter(d=>d.words.test(clause));if(dirs.length!==1)return;
 // English 'right' in a correction is not enough; phrase and motion
 // verb required. Negated or stationary cue anywhere for this target
 // prevents an invented translation.
 if(clauses.some(c=>aliases[0].words.test(c)&&(editorialIsNegated(c)||STATIONARY.test(c)||literalActionIsStopped(c))))return;
 return {dir:dirs[0],clause,object:aliases[0].name};
}
export function directionTarget(e:CanvasElement,s:Scene){
 const match=!immutable(e)&&!!(e.vectorForge||e.vectorGraphic)&&actionMatch(e,s);
 if(!match)return false;
 const alias=TARGETS.find(t=>t.name===match.object)!;
 // Two identically named objects make the referent unclear, including a
 // locked/manual one. No automatic object motion in this case.
 return s.elements.filter(layer=>!layer.hidden&&alias.words.test(layer.label.toLowerCase())).length===1;
}
export function offlineMotionTreatment(original:CanvasElement,treated:CanvasElement,s:Scene,route:Route,previous:string|undefined,fallback:Motion,quiet:boolean){
 const context={previous,route,candidateType:candidate(original)};
 let p:ReturnType<typeof predictMotion>;
 try{p=predictMotion(s.caption,context,s.duration);}catch{p={label:null,confidence:0,ranked:[],threshold:1,unknown:true,candidateAccepted:false,accepted:false,modelVersion:'unavailable',baseline:strongMotionBaseline(s.caption,context)};}
 const base={element:treated,motion:fallback,intent:p.accepted?p.label:p.baseline,confidence:p.confidence,model:p.modelVersion,learned:false,keyCount:0,cueSec:undefined as number|undefined,scope:'none',reason:'No executable scoped action'};
 if(s.manualAdded||immutable(original))return {...base,element:original,reason:'Native, authored, or environmental layer preserved'};
 if(quiet)return {...base,reason:'Silent/stationary treatment preserved'};
 if(route!=='illustration'||!(original.vectorForge||original.vectorGraphic))return base;
 const match=directionTarget(original,s)&&actionMatch(original,s);if(!match)return base;
 const w=original.clipWindow??{start:0,end:s.duration},span=w.end-w.start;
 if(!Number.isFinite(span)||span<.7)return base;
 const {dir,clause,object}=match,axis=dir.axis,initial=original[axis],extent=axis==='x'?original.width:original.height;
 // A tiny in-frame object translation is intentionally bounded. The
 // layer stays entirely inside the stage; the camera and other layers
 // are never altered.
 const room=dir.sign===1?98-initial-extent:initial-2;
 const distance=Math.min(axis==='x'?8:6,room);if(!Number.isFinite(distance)||distance<2)return base;
 const words=editorialWords(s.caption),first=editorialWords(clause)[0],index=Math.max(0,words.indexOf(first));
 const caption=s.captionWindow??{startSec:0,endSec:s.duration};
 const approximate=caption.startSec+(caption.endSec-caption.startSec)*index/Math.max(words.length,1);
 const start=Math.max(original.delay+(treated.animation==='none'?0:treated.animDuration??.55),approximate-w.start,span*.12);
 const tail=treated.exitAnimation&&treated.exitAnimation!=='none'?Math.max(.12,treated.exitDuration??.35):.12;
 const end=Math.min(span-tail,start+Math.max(.4,Math.min(1.2,span*.34)));
 if(end-start<.35)return base;
 const destination=initial+dir.sign*distance;
 const motionTracks=normalizeTracks({[axis]:[{at:0,value:initial,easing:'hold'},{at:start/span,value:initial,easing:'smooth'},{at:end/span,value:destination,easing:'hold'},{at:1,value:destination,easing:'hold'}]});
 const element={...treated,motionTracks,loopAnimation:'none' as const};
 return {...base,element,motion:'action' as const,intent:'action' as const,learned:p.accepted&&p.label==='action'&&p.baseline!=='action',keyCount:4,cueSec:w.start+start,scope:'object:'+object,reason:'Explicit direction and unique editable target; estimated source beat'};
}
