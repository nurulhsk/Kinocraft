import type {CanvasElement,Scene} from '../types/studio';
import {editorialClauses,editorialIsNegated,editorialWords} from './editorialLanguage';
import {normalizeTracks} from './motionComposer';

/** Deterministic, explicit subject-local editorial intent. No model
 * promotion, no general image understanding, no scene camera changes.
 * Exact producer labels, never invented objects or fixed subject catalog. */
const CLOSE=/\b(?:zoom (?:in|into|closer|on)|push in|close[ -]up|look closer|closer view|enlarge|magnify)\b|জুম কর|কাছে থেকে দেখ|আরও কাছে দেখ|বড় করে দেখ|বড় করে দেখ|ম্যাগনিফাই|ज़ूम कर|जूम कर|करीब से दिख|पास से दिख|बड़ा करके दिख|क्लोज़[ -]?अप/u;
const HOLD=/\b(?:keep .* (?:still|stationary|motionless|fixed)|hold .* (?:still|stationary|fixed)|(?:stay|remain|remains|stays) (?:still|motionless|fixed))\b|স্থির রাখ|স্থির থাক|নাড়াবে না|নড়াবে না|স্থির দেখ|स्थिर रख|स्थिर दिख|बिना हिलाए|हिलाना मत/u;
const NO_FOCUS=/\b(?:do not|don't|never|no)\s+(?:zoom|enlarge|magnify|push|crop)\b|জুম (?:করো না|করা যাবে না|নয়)|জুম নয়|बड़ा मत|ज़ूम मत|ज़ूम नहीं|जूम मत/u;
const WHOLE=/\b(?:whole scene|entire scene|whole frame|entire frame|all layers|background|landscape)\b|পুরো দৃশ্য|পুরো ফ্রেম|সব লেয়ার|পুরো ব্যাকগ্রাউন্ড|पूरा दृश्य|पूरा फ्रेम|सभी लेयर|पृष्ठभूमि/u;
const ENV=/\b(?:background|environment|landscape|sky|ground|river|mountain|cloud|house|tree|shadow|atmosphere)\b|আকাশ|জমি|নদী|পাহাড়|বাড়ি|গাছ|पृष्ठभूमि|आकाश|भूमि|नदी|पहाड़|घर|पेड़/u;
const GENERIC=/^(?:object|subject|visual|illustration|graphic|image|shape|part|element|detail|outline|body|layer|foreground|background)(?: \d+)?$/iu;
const protectedLayer=(e:CanvasElement)=>!!(e.hidden||e.locked||e.manualEdit||e.manualAdded||e.manualFields?.length||e.agentEdited||e.motionTracks||e.physicsMotion||e.depthMotion||e.layerLink||e.typeMotion||e.dataMotion||e.geoMotion||e.sceneParts?.length||e.graphicKind?.startsWith('vm-')||e.graphicKind?.startsWith('sb-')||e.fullBleed||ENV.test(e.label.toLowerCase()));
const valid=(e:CanvasElement,s:Scene)=>!protectedLayer(e)&&!!(e.vectorForge||e.vectorGraphic)&&e.opacity>.01&&e.width>0&&e.height>0&&[e.x,e.y,e.width,e.height,e.delay].every(Number.isFinite)&&!s.manualAdded;
function subject(e:CanvasElement):string[]|undefined{
 const m=e.label.normalize('NFC').toLowerCase().match(/^(?:pulsecut object\s*[·:–-]\s*|vector forge\s*\/\s*)([^/]+)$/u);if(!m)return;
 const value=m[1].trim();if(GENERIC.test(value)||ENV.test(value))return;
 const tokens=editorialWords(value);if(tokens.length<1||tokens.length>4||tokens.some(t=>t.length<2||/^\d+$/u.test(t)))return;
 return tokens;
}
function mentions(words:readonly string[],tokens:readonly string[]):boolean{
 // Exact contiguous sequence, with a small explicit common Bengali
 // definite/possessive suffix set only on the final noun.
 const tail=tokens[tokens.length-1];
 return words.some((w,i)=>tokens.every((token,j)=>words[i+j]===token||(j===tokens.length-1&&/[\p{Script=Bengali}]/u.test(tail)&&['টি','টা','টির','টার','কে'].some(s=>words[i+j]===token+s))));
}
function focusIntent(e:CanvasElement,s:Scene){
 if(!valid(e,s))return;
 const tokens=subject(e);if(!tokens)return;
 const caption=s.caption.normalize('NFC').toLowerCase();
 const clauses=editorialClauses(caption);
 if(clauses.some(c=>WHOLE.test(c)&&CLOSE.test(c)&&!editorialIsNegated(c)))return; // never infer a scene-wide camera
 const targetClauses=clauses.filter(c=>mentions(editorialWords(c),tokens));
 if(targetClauses.some(c=>NO_FOCUS.test(c)||editorialIsNegated(c)&&CLOSE.test(c)))return;
 const cues=targetClauses.filter(c=>(!editorialIsNegated(c)&&CLOSE.test(c))||HOLD.test(c));
 if(cues.length!==1)return;
 const clue=cues[0];
 const focus=CLOSE.test(clue),hold=HOLD.test(clue);
 if(focus===hold)return; // mixed local focus/hold instruction is ambiguous
 // All visible labels (including a protected/manual counterpart) count
 // as possible referents; cannot silently choose just one.
 const references=s.elements.filter(layer=>!layer.hidden&&subject(layer)&&mentions(editorialWords(clue),subject(layer)!));
 if(references.length!==1||references[0].id!==e.id)return;
 return {kind:focus?'focus':'hold',tokens,clue} as const;
}
export const localFocusTarget=(e:CanvasElement,s:Scene)=>!!focusIntent(e,s);
export function localFocusTreatment(e:CanvasElement,treated:CanvasElement,s:Scene){
 const intent=focusIntent(e,s);if(!intent)return;
 const label=intent.tokens.join(' ');
 if(intent.kind==='hold'){
   const element={...e,animation:'none' as const,loopAnimation:'none' as const,exitAnimation:'none' as const};
   return {element,motion:'still' as const,intent:'still' as const,scope:'object:'+label,keyCount:0,cueSec:undefined as number|undefined,reason:'Explicit object hold; no automatic entrance, exit or loop'};
 }
 const window=e.clipWindow??{start:0,end:s.duration},span=window.end-window.start;
 if(!Number.isFinite(span)||span<1.1||e.width>=90||e.height>=90)return;
 const bounds=(scale:number)=>({x:e.x-e.width*(scale-1)/2,y:e.y-e.height*(scale-1)/2,w:e.width*scale,h:e.height*scale});
 const inside=(b:ReturnType<typeof bounds>)=>b.x>=2&&b.y>=2&&b.x+b.w<=98&&b.y+b.h<=98;
 const overlaps=(a:ReturnType<typeof bounds>,b:ReturnType<typeof bounds>)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
 const original=bounds(1);
 const other=s.elements.filter(o=>o.id!==e.id&&!o.hidden&&o.opacity>.01&&o.width>0&&o.height>0&&!(o.fullBleed||ENV.test(o.label.toLowerCase()))&&[o.x,o.y,o.width,o.height].every(Number.isFinite));
 let endScale=1.10;
 // No newly overlapping foreground object; initial overlap may be
 // intentionally layered artwork, so retain its authored relation.
 while(endScale>=1.035&&(!inside(bounds(endScale))||other.some(o=>{const b={x:o.x,y:o.y,w:o.width,h:o.height};return !overlaps(original,b)&&overlaps(bounds(endScale),b);})))endScale-=.005;
 if(endScale<1.035)return;
 const words=editorialWords(s.caption),first=editorialWords(intent.clue)[0],index=Math.max(0,words.indexOf(first));
 const cap=s.captionWindow??{startSec:0,endSec:s.duration};
 const cue=cap.startSec+(cap.endSec-cap.startSec)*index/Math.max(words.length,1)-window.start;
 const entrance=treated.animation==='none'?0:treated.animDuration??.55;
 const start=Math.max(e.delay+entrance,cue,span*.12);
 const tail=treated.exitAnimation&&treated.exitAnimation!=='none'?Math.max(.12,treated.exitDuration??.35):.12;
 const end=Math.min(span-tail,start+Math.min(1.7,Math.max(.65,span*.4)));
 if(end-start<.6)return;
 const scale=normalizeTracks({scale:[{at:0,value:1,easing:'hold'},{at:start/span,value:1,easing:'smooth'},{at:end/span,value:Number(endScale.toFixed(3)),easing:'hold'},{at:1,value:Number(endScale.toFixed(3)),easing:'hold'}]});
 const element={...treated,motionTracks:scale,loopAnimation:'none' as const};
 return {element,motion:'camera-push' as const,intent:'camera-push' as const,scope:'object:'+label,keyCount:4,cueSec:window.start+start,reason:'Scoped object focus; bounded center scale, no scene camera movement'};
}
