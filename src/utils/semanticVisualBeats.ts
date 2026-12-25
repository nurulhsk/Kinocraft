import type {CanvasElement,DetectedBeat,DetectedPause,Scene,SceneCaptionRow} from '../types/studio';
import type {SubtitleCue} from './subtitles';

export interface SemanticVisualAnchor {
 sourceText:string;
 role:'subject'|'context'|'evidence'|'action'|'continuation';
}
export interface SemanticVisualTiming {
 basis:'word'|'cue-estimated'|'scene-context'|'continuation';
 /** The original absolute narration clock. Estimated times are never emitted as recognized words. */
 sourceStartSec:number;
 sourceEndSec:number;
}
export interface SemanticTimingInput {
 beats?:readonly DetectedBeat[];
 pauses?:readonly DetectedPause[];
}
const epsilon=.000001;
const words=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/’/g,"'").match(/[\p{N}]+(?:[,.][\p{N}]+)*|[\p{L}\p{M}\p{N}]+(?:'[\p{L}\p{M}\p{N}]+)*/gu)??[];
const normalized=(s:string)=>words(s).join(' ');
const close=(a:number,b:number)=>Math.abs(a-b)<.003;
const round=(n:number)=>Math.round(n*1e6)/1e6;
const hand=(e:CanvasElement)=>!!(e.manualAdded||e.manualEdit||e.manualFields?.length||e.agentEdited||e.locked);
const generated=(e:CanvasElement)=>/^(?:PulseCut |Director |Repo |Vector Forge \/ |AssetVault · |Sentence illustration \/ |Narrated )/i.test(e.label);
const filler=new Set('visual object subject illustration part element shape graphic image background icon pattern native vector scene diagram artwork depth literal annotation symbol context motion comparison editorial the a an and of in to for on with from'.split(' '));
const evidence=(e:CanvasElement)=>e.type==='heading'||e.type==='body';
function phraseAt(tokens:readonly string[],query:readonly string[]){
 if(!query.length||query.length>tokens.length)return -1;
 return tokens.findIndex((_,i)=>query.every((w,j)=>tokens[i+j]===w));
}
/** Exact token-for-token ASR or user-supplied verified word timing only.
 * A segment containing several words cannot establish each word's onset. */
export function verifiedCueWords(cue:SubtitleCue):SubtitleCue['wordTimes']|undefined{
 const ws=cue.wordTimes,tokens=words(cue.text);
 if(!ws?.length||ws.length!==tokens.length)return;
 const valid=ws.every((w,i)=>words(w.text).length===1&&normalized(w.text)===tokens[i]&&
  Number.isFinite(w.startSec)&&Number.isFinite(w.endSec)&&w.startSec>=cue.startSec-epsilon&&w.endSec<=cue.endSec+epsilon&&
  w.endSec>w.startSec&&(!i||w.startSec>=ws[i-1].endSec-epsilon));
 return valid?ws.map(w=>({...w})):undefined;
}
function activeSpeech(start:number,end:number,pauses:readonly DetectedPause[]){
 let cursor=start;const spans:{start:number;end:number}[]=[];
 for(const p of [...pauses].sort((a,b)=>a.startSec-b.startSec)){
  if(!Number.isFinite(p.startSec)||!Number.isFinite(p.endSec)||p.endSec<=p.startSec)continue;
  const lo=Math.max(start,p.startSec),hi=Math.min(end,p.endSec);
  if(hi<=lo||hi<=cursor)continue;
  if(lo>cursor)spans.push({start:cursor,end:lo});
  cursor=Math.max(cursor,hi);
 }
 if(cursor<end)spans.push({start:cursor,end});
 return spans.length?spans:[{start,end}];
}
export function resolveSemanticLayerWindow(cue:SubtitleCue,anchor:SemanticVisualAnchor,input:SemanticTimingInput={}):SemanticVisualTiming|undefined {
 const start=cue.startSec,end=cue.endSec;
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return;
 if(anchor.role==='continuation')return {basis:'continuation',sourceStartSec:start,sourceEndSec:end};
 if(anchor.role==='context'&&!anchor.sourceText.trim())return {basis:'scene-context',sourceStartSec:start,sourceEndSec:end};
 const tokens=words(cue.text),query=words(anchor.sourceText),i=phraseAt(tokens,query);
 if(i<0||anchor.role==='action'&&tokens.slice(i+1).some((_,j)=>query.every((w,k)=>tokens[i+1+j+k]===w)))return;
 const actual=verifiedCueWords(cue);
 if(actual)return {basis:'word',sourceStartSec:actual[i].startSec,sourceEndSec:actual[i+query.length-1].endSec};
 // Cue-only input: interpolate over measured active-speech spans. An accent
 // is never treated as a recognized word. No estimated wordTimes are stored.
 const spans=activeSpeech(start,end,input.pauses??[]);
 const total=spans.reduce((n,s)=>n+s.end-s.start,0);
 const weights=tokens.map(w=>Math.max(1,Array.from(w).length));
 const denominator=weights.reduce((n,w)=>n+w,0);
 const elapsed=(at:number)=>weights.slice(0,at).reduce((n,w)=>n+w,0)/denominator*total;
 function locate(offset:number,forEnd:boolean){
  if(offset<=0)return spans[0].start;
  for(const span of spans){
   const length=span.end-span.start;
   if(offset<length-epsilon||forEnd&&offset<=length+epsilon)return span.start+Math.min(length,offset);
   offset-=length;
  }
  return spans[spans.length-1].end;
 }
 return {basis:'cue-estimated',sourceStartSec:round(locate(elapsed(i),false)),sourceEndSec:round(locate(elapsed(i+query.length),true))};
}
function inferredAnchor(e:CanvasElement,cue:SubtitleCue):SemanticVisualAnchor|undefined{
 if(e.semanticVisualAnchor&&(e.semanticVisualAnchor.sourceText.trim()||e.semanticVisualAnchor.role==='context'||e.semanticVisualAnchor.role==='continuation'))return e.semanticVisualAnchor;
 if(!generated(e))return;
 const tokens=words(cue.text);
 const label=words(evidence(e)&&e.text?.trim()?e.text:e.label.replace(/^(?:PulseCut [^·:]+[·:]|Director [^·:]+[·:]|Repo [^/]+\/|Vector Forge \/|AssetVault · |Sentence illustration \/ )\s*/i,''));
 // Literal matched phrases only, not approximate synonym/keyword expansion.
 for(let n=Math.min(label.length,5);n>0;n--)for(let i=0;i+n<=label.length;i++){
  const p=label.slice(i,i+n);
  if(p.every(w=>filler.has(w))||n===1&&p[0].length<2)continue;
  if(phraseAt(tokens,p)>=0)return {sourceText:p.join(' '),role:e.semanticVisualAnchor?.role??(evidence(e)?'evidence':'subject')};
 }
 return;
}
function timeLayer(e:CanvasElement,s:Scene,cue:SubtitleCue,sceneStart:number,input:SemanticTimingInput):CanvasElement{
 if(e.hidden||hand(e)||s.manualAdded||s.manualFields?.includes('elements'))return e;
 const anchor=inferredAnchor(e,cue);if(!anchor)return e;
 const timing=resolveSemanticLayerWindow(cue,anchor,input);if(!timing)return e;
 const old=e.clipWindow??{start:0,end:s.duration};
 // Context and continuing subjects hold from the scene/cue; an explicitly
 // named subject starts with its actual/estimated speech, never earlier.
 const localStart=anchor.role==='context'&&!anchor.sourceText.trim()?old.start:Math.max(0,timing.sourceStartSec-sceneStart);
 const localEnd=Math.min(s.duration,old.end>localStart?old.end:s.duration);
 if(localEnd-localStart<epsilon)return e;
 // Existing author and native track definitions are preserved; generated
 // clip clock changes are bounded by the source and actual scene duration.
 const span=localEnd-localStart;
 return {...e,semanticVisualAnchor:anchor,semanticVisualTiming:timing,clipWindow:{start:round(localStart),end:round(localEnd)},delay:0,
  ...(anchor.role==='continuation'?{animation:'none' as const,animDuration:0}:e.animation!=='none'?{animDuration:Math.min(e.animDuration??.3,span*.45)}:{}),
  ...(e.exitAnimation&&e.exitAnimation!=='none'?{exitDuration:Math.min(e.exitDuration??.3,span*.35)}:{})};
}
function localRow(c:SubtitleCue,sceneStart:number):SceneCaptionRow{
 const actual=verifiedCueWords(c);
 return {text:c.text,startSec:round(c.startSec-sceneStart),endSec:round(c.endSec-sceneStart),...(actual?{wordTimes:actual.map(w=>({...w,startSec:round(w.startSec-sceneStart),endSec:round(w.endSec-sceneStart)}))}:{})};
}
/** No scene-count recipe. Merge only an unmistakably incomplete syntactic
 * clause that continues in the next cue and has no significant real breath.
 * A complete sentence always remains eligible for its own visual scene. */
export function continuesCaptionClause(a:SubtitleCue,b:SubtitleCue,pauses:readonly DetectedPause[]=[]):boolean{
 if(b.startSec-a.endSec>.35||pauses.some(p=>p.durationMs>=450&&p.startSec<a.endSec+.2&&p.endSec>b.startSec-.2))return false;
 const left=a.text.trim(),right=b.text.trim();
 if(!left||!right||/[.!?।॥。！？]$/u.test(left))return false;
 const dangling=/[,;:]$|\b(?:of|to|from|with|on|in|into|onto|at|by|like|as|past|along|through|about|over|under|across|toward|towards|and|or|than|the|a|an|which|whose|because|that|if)$/iu.test(left)||
  /(?:^|\s)(?:থেকে|দিকে|সঙ্গে|জন্য|মধ্যে|মতো|এবং|কিন্তু|যে|কারণ|से|में|पर|के|की|को|तक|जैसे|और|लेकिन|कि|क्योंकि)$/u.test(left);
 const continuation=/^(?:its|their|his|her|our|your|it|them|the|a|an|you|which|who|that|where|and|or|because)\b/iu.test(right)||
  /^(?:তার|তাদের|এর|এটি|এটা|ওটা|যে|এবং|তাকে|সে|उसके|उनके|इसके|वह|यह|और|जो|कि|आप|तुम)/u.test(right)||
  /^[\p{Ll}]/u.test(right)||(!/[\p{Lu}\p{Ll}]/u.test(right[0])&&dangling);
 return dangling&&continuation;
}
const sameWorld=(a:Scene,b:Scene)=>a.backgroundType===b.backgroundType&&a.backgroundColor===b.backgroundColor&&a.backgroundGradient===b.backgroundGradient&&a.backgroundImage===b.backgroundImage;
const groupedCompatible=(a:Scene,b:Scene)=>!a.manualAdded&&!b.manualAdded&&!a.manualFields?.length&&!b.manualFields?.length&&!a.cameraMotion?.manual&&!b.cameraMotion?.manual&&a.transitionSource!=='manual'&&b.transitionSource!=='manual'&&sameWorld(a,b)&&!a.elements.some(hand)&&!b.elements.some(hand);
function layerContent(e:CanvasElement){
 // Identical still geometry can carry seamlessly across a split caption.
 // Do not coalesce linked, animated or different layouts.
 if(e.layerLink||e.motionTracks||e.physicsMotion||e.depthMotion||e.dataMotion||e.geoMotion||e.typeMotion||e.particleForge||e.sceneParts?.length||e.exitAnimation&&e.exitAnimation!=='none'||e.loopAnimation&&e.loopAnimation!=='none')return;
 const {id,label,animation,animDuration,delay,clipWindow,semanticVisualTiming,semanticVisualAnchor,zIndex,...stable}=e;
 return JSON.stringify([label,stable]);
}
function mergeScenes(a:Scene,b:Scene):Scene{
 const offset=a.duration;const elements=[...a.elements];const allIds=new Set(elements.map(e=>e.id));
 const remap=new Map<string,string>();
 for(const e of b.elements){let id=e.id;for(let i=2;allIds.has(id);i++)id=b.id+'-'+e.id+'-'+i;remap.set(e.id,id);allIds.add(id);}
 for(const original of b.elements){
  const w=original.clipWindow??{start:0,end:b.duration};
  const e={...original,id:remap.get(original.id)!,clipWindow:{start:round(offset+w.start),end:round(offset+w.end)},...(original.layerLink?{layerLink:{...original.layerLink,parentId:remap.get(original.layerLink.parentId)??original.layerLink.parentId}}:{})};
  // A linked parent must stay on its own source clip; deduplicating
  // it would leave later independently editable children orphaned.
  const key=b.elements.some(child=>child.layerLink?.parentId===original.id)?undefined:layerContent(original);
  const previous=key&&!original.hidden&&w.start<=epsilon?elements.find(x=>!x.hidden&&layerContent(x)===key&&close((x.clipWindow??{end:offset}).end,offset)):undefined;
  if(previous){
   const index=elements.indexOf(previous);
   elements[index]={...previous,clipWindow:{start:previous.clipWindow?.start??0,end:e.clipWindow.end}};
  }else elements.push(e);
 }
 // Original first-cue tracks retain their own clip length, not the
 // combined duration. Every subsequent timing is offset, never stretched.
 const first=elements.map(e=>e.clipWindow?e:{...e,clipWindow:{start:0,end:offset}});
 const rows=[...(a.captionRows??[]),...(b.captionRows??[]).map(r=>({...r,startSec:round(r.startSec+offset),endSec:round(r.endSec+offset),...(r.wordTimes?{wordTimes:r.wordTimes.map(w=>({...w,startSec:round(w.startSec+offset),endSec:round(w.endSec+offset)}))}:{})}))];
 return {...a,duration:round(offset+b.duration),caption:a.caption+' '+b.caption,captionRows:rows,captionWindow:{startSec:rows[0].startSec,endSec:rows[rows.length-1].endSec},elements:first};
}
/** Fresh builds should not carry hidden, superseded preliminary artwork.
 * This is not a general layer deletion rule: generated meaningful native
 * data, imported media, hand work and linked parents remain intact. */
function pruneObsoleteDrafts(s:Scene):Scene{
 if(s.manualAdded||s.manualFields?.includes('elements')||!s.elements.some(e=>!e.hidden&&e.semanticVisualAnchor&&!hand(e)))return s;
 const parents=new Set(s.elements.flatMap(e=>e.layerLink?[e.layerLink.parentId]:[]));
 const placeholder=/^(?:Decorative pattern|Accent rule|Narration excerpt|Narration context|Relationship heading|Comparison panel|Narrated comparison|Topic illustration|Illustration stage|Color accent|Sentence illustration \/ )/i;
 const discard=(e:CanvasElement)=>e.hidden&&!hand(e)&&!parents.has(e.id)&&!e.layerLink&&!e.semanticVisualAnchor&&!e.dataMotion&&!e.geoMotion&&!e.documentary&&!e.sceneParts?.length&&!e.imageUrl&&!e.soundFx&&
  (placeholder.test(e.label)||/^AssetVault · /i.test(e.label)&&['pattern-visual','vector-icon','graphic-shape'].includes(e.type));
 return {...s,elements:s.elements.filter(e=>!discard(e))};
}
/** Final voiceover-only pass. Called after actual engine substitution and
 * before native motion compilation/transaction. Original caption/time rows
 * remain exact; no old project or legacy/Qwen edits. */
export function finalizeSemanticVoiceover(scenes:readonly Scene[],cues:readonly SubtitleCue[],input:SemanticTimingInput={}):Scene[]{
 let elapsed=0;
 const timed=scenes.map((s,i)=>{
  const at=elapsed;elapsed+=s.duration;
  const source=cues.length===scenes.length?cues[i]:undefined;
  const c=source??{text:s.caption,startSec:at+(s.captionWindow?.startSec??0),endSec:at+(s.captionWindow?.endSec??s.duration)};
  if(!s.caption.trim()||s.manualAdded||s.manualFields?.includes('elements'))return s;
  return {...s,elements:s.elements.map(e=>timeLayer(e,s,c,at,input)),...(source?{captionRows:[localRow(c,at)]}:{})};
 });
 if(cues.length!==timed.length||!cues.length)return timed.map(pruneObsoleteDrafts);
 const result:Scene[]=[];
 for(let i=0;i<timed.length;i++){
  const s=timed[i],a=result[result.length-1];
  if(i&&a&&continuesCaptionClause(cues[i-1],cues[i],input.pauses)&&groupedCompatible(a,s)&&a.captionRows?.length&&s.captionRows?.length){
   result[result.length-1]=mergeScenes(a,s);
  }else result.push(s);
 }
 return result.map(pruneObsoleteDrafts);
}
