import type {CanvasElement,DetectedBeat,DetectedPause,Scene,SceneCaptionRow} from '../types/studio';
import {validateCues,type SubtitleCue} from './subtitles';
import {editorialQuantities,editorialIsNegated} from './editorialLanguage';
import {synchronizePulseVisualObjectTiming} from './pulseVisualObjectIdentity';
import {establishPulseStaticDependencyTiming} from './pulseSourceContract';
import {buildPulseSourceGraph} from './pulseSourceGraph';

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
 if(e.semanticVisualObject?.role==='component')return;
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
function timeLayer(e:CanvasElement,s:Scene,cue:SubtitleCue,sceneStart:number,input:SemanticTimingInput,anchorOverride?:SemanticVisualAnchor):CanvasElement{
 if(e.hidden||hand(e)||s.manualAdded||s.manualFields?.includes('elements')||e.semanticVisualObject?.groupId&&s.elements.some(part=>part.semanticVisualObject?.groupId===e.semanticVisualObject?.groupId&&hand(part)))return e;
 const anchor=anchorOverride??inferredAnchor(e,cue);if(!anchor)return e;
 // Source-bound context has an explicit physical relationship to the
 // subject. Establish track, water, road or ground before its object enters.
 // This is a static setting decision, not a claim about recognized words.
 const establishing=anchor.role==='context'&&/^PulseCut context · /u.test(e.label)&&e.animation==='none'&&!e.motionTracks&&!e.layerLink;
 const timing=establishing?{basis:'scene-context' as const,sourceStartSec:cue.startSec,sourceEndSec:cue.endSec}:resolveSemanticLayerWindow(cue,anchor,input);if(!timing)return e;
 const old=e.clipWindow??{start:0,end:s.duration};
 // Context and continuing subjects hold from the scene/cue; an explicitly
 // named subject starts with its actual/estimated speech, never earlier.
 const localStart=establishing?0:anchor.role==='context'&&!anchor.sourceText.trim()?old.start:Math.max(0,timing.sourceStartSec-sceneStart);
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
 if(b.startSec-a.endSec>.35||hasBoundaryBreath(a,b,pauses))return false;
 const left=a.text.trim(),right=b.text.trim();
 if(!left||!right||/[.!?।॥。！？]$/u.test(left))return false;
 // Punctuation alone is not grammatical evidence: a comma may split
 // two independent visual beats. A dependent lead-in is different.
 const terminal=left.replace(/[,;:]$/u,'').trim();
 const dangling=/\b(?:of|to|from|with|on|in|into|onto|at|by|like|as|past|along|through|about|over|under|across|toward|towards|near|and|or|than|the|a|an|which|whose|because|that|if|is|are|was|were|has|have|had|can|cannot|could|would|should|will|must)$/iu.test(terminal)||
  /(?:^|\s)(?:থেকে|দিকে|সঙ্গে|জন্য|মধ্যে|মতো|এবং|কিন্তু|যে|কারণ|से|में|पर|के|की|को|तक|जैसे|और|लेकिन|कि|क्योंकि)$/u.test(terminal);
 const dependentLead=/^(?:if|when|while|although|because|unless|after|before|as soon as)\b/iu.test(terminal)||
  /^(?:যদি|যখন|যদিও|কারণ|যতক্ষণ|আগে|পরে|अगर|यदि|जब|हालाँकि|क्योंकि|जैसे ही)(?![\p{L}\p{M}])/u.test(terminal);
 const measuredLead=/^(?:at|after|before|within|in)\s+[\p{N},.]+\s+(?:meters?|metres?|kilometers?|kilometres?|km|m|seconds?|minutes?|hours?|years?)$/iu.test(terminal);
 const completeIdiom=/\b(?:there (?:it|he|she) is|here (?:it|he|she) is|as it is|how it is|as they are)$/iu.test(terminal);
 const strongDangling=dangling&&!completeIdiom;
 // A named location/person may start with capitals. The preceding
 // unfinished grammar supplies the evidence, not lower-case spelling.
 return strongDangling||(/,$/u.test(left)&&(dependentLead||measuredLead));
}
/** A measured breath must actually occupy the boundary, not merely
 * occur after the following cue has already begun. */
function hasBoundaryBreath(a:SubtitleCue,b:SubtitleCue,pauses:readonly DetectedPause[]):boolean {
 const midpoint=(a.endSec+b.startSec)/2;
 return pauses.some(p=>p.durationMs>=450&&p.startSec<=midpoint+.025&&p.endSec>=midpoint-.025);
}
export function continuesNarratedSubject(a:string,b:string):boolean {
 // Complete sentences can be the same visual beat. Require explicit repeated
 // subject or a clear leading same-object reference; do not infer from a
 // shared auxiliary word, punctuation, or a style/setting hint.
 if(/[?？]$/u.test(a.trim())||/^(?:later|meanwhile|elsewhere|the next|years? later|পরদিন|অন্যদিকে|अगले दिन|इस बीच)/iu.test(b.trim()))return false;
 const left=words(a),right=words(b);
 const articles=new Set(['a','an','the','একটি','একটা','একজন','एक','वह']);
 const first=(row:string[])=>articles.has(row[0])?row[1]:row[0];
 const prior=first(left),next=first(right);
 const abstract=new Set(['there','this','that','these','those','one','two','first','second','now','then','today','সে','এটি','ওটা','এই','वह','यह','वे']);
 if(!prior||prior.length<3||abstract.has(prior))return false;
 if(prior===next)return true;
 return articles.has(left[0]??'')&&['it','he','she','এটি','সেটি','সে','वह','यह'].includes(right[0]??'');
}
/** A short connective phrase is a cue for narration flow, not a request
 * to draw a separate thing. A number+unit can be an overlay on an adjacent
 * named topic, but two substantive independent subjects never merge here. */
export function continuesNonvisualPrefix(left:string,right:string,leftDuration:number,pauseMs:number,gapSec=0):boolean {
 if(!Number.isFinite(leftDuration)||leftDuration>3.2||leftDuration<=0||gapSec>.8||pauseMs>=900||!right.trim())return false;
 const text=normalized(left),next=normalized(right);
 if(editorialIsNegated(left)||editorialIsNegated(right))return false;
 const bridge=/^(?:and )?(?:keep going|let(?:'s| us) (?:go|continue|see|look|move on)|now (?:watch|listen|for the (?:important|next|interesting) part)|here(?:'s| is) (?:why|the (?:craziest|important|interesting|surprising|best|next) part)|this is the point|on to the next part|এবার আসল কথায় আসি|এবার আসল কথায় আসি|এবার দেখা যাক|এবার এগিয়ে যাই|अब असली बात|अब आगे बढ़ते हैं|अब देखिए)$/iu.test(text);
 if(bridge)return words(right).length>0;
 const figures=editorialQuantities(left);
 const bare=text.replace(/^(?:approximately|almost|about|প্রায়|প্রায়|लगभग|करीब) /u,'');
 const exactMeasurement=figures.length===1&&!!figures[0].unit&&bare===normalized(figures[0].literal);
 if(!exactMeasurement||editorialQuantities(right).length||/[?？]$/u.test(right.trim()))return false;
 const nextTokens=words(right);
 // A compact name/label can carry an evidence overlay, not an independent
 // action, assertion or numerical claim.
 return nextTokens.length>=1&&nextTokens.length<=5&&!/\b(?:is|are|was|were|has|have|will|would|can|could|does|do|goes|went|moves|arrives|runs|walks|swims|appears|vanishes|falls|rises|opens|closes)\b|(?:^|\s)(?:হয়|হলো|ছিল|আছে|করে|গেল|है|हैं|था|गया)(?![\p{L}\p{M}])/iu.test(next);
}
/** A complete explicit SOV event has its own editable action clock.
 * Repeated actor identity alone is not permission to fuse independent
 * placement/transfer predicates. Deliberately bounded to the same
 * source-role marker + finite predicate contract supported by the
 * local semantic compiler. Neither punctuation nor asset names suffice.
 * Default only; Deep Dive, Documentary and old caption paths retain
 * their previous grouping. */
function independentLocalEvents(a:string,b:string):boolean {
 const signature=(value:string)=>{
  const ts=words(value);if(ts.length<4||!/[।॥.!?]$/u.test(value.trim()))return;
  const localBn=/[\p{Script=Bengali}]/u.test(value),localHi=/[\p{Script=Devanagari}]/u.test(value);
  if(localBn===localHi||/[\p{Script=Latin}]/u.test(value))return;
  if(localBn){
   const m=ts.findIndex(t=>/^(?:থেকে|মধ্যে|ভিতরে|ভেতরে|উপরে|ওপরে|ওপর|উপর|দিকে|পর্যন্ত|বরাবর)$/u.test(t));
   if(m>0&&/^(?:রাখে|রাখল|রাখছে|রাখেন|ঢালে|ঢালছে|ঢালল|ঢালেন|ভরে|ভরছে|ভরল|পাঠায়|পাঠায়|পাঠাচ্ছে|যায়|যায়|যাচ্ছে|গড়ায়|গড়ায়|হয়|হয়|বসে|আছে)$/u.test(ts.at(-1)??''))return ts.slice(m-1).join(' ');
  }else{
   const m=ts.findIndex(t=>/^(?:से|तक|में|पर|अंदर|ऊपर|पार|ओर|तरफ)$/u.test(t));
   if(m>0&&/^(?:है|हैं|था|थी|थे)$/u.test(ts.at(-1)??'')&&/^(?:रखता|रखती|रखते|डालता|डालती|डालते|भरता|भरती|भरते|बहता|बहती|जाता|जाती|जाते|भेजता|भेजती|बैठा|बैठी|लुढ़कता|लुढ़कती|करता|करती)$/u.test(ts.at(-2)??''))return ts.slice(m-1).join(' ');
   if(m>0&&/^(?:रखा|रखी|डाला|डाली)$/u.test(ts.at(-1)??''))return ts.slice(m-1).join(' ');
  }
 };
 const x=signature(a),y=signature(b);return !!x&&!!y&&x!==y;
}
/** A complete cue's editable semantic action must not be swallowed
 * by a different complete cue merely because the first word recurs.
 * Use exact syntactic actor/patient spans and a finite asserted action,
 * rather than 'Solar' matching both solar electricity and solar panel.
 * Incomplete display fragments keep their existing recovery path.
 * Default-only: other styles are unaffected. */
function independentEnglishEvents(a:string,b:string):boolean {
 const complete=(v:string)=>/[.!?]$/u.test(v.trim())&&/[\p{Script=Latin}]/u.test(v);
 if(!complete(a)||!complete(b))return false;
 const signature=(v:string)=>{
  const g=buildPulseSourceGraph(v);if(g.language!=='en')return;
  const clean=(s:string)=>normalized(s).replace(/^(?:a|an|the|this|that) /u,'');
  const actions=g.actions.filter(x=>x.asserted&&x.lemma&&x.actorId);
  const parts=actions.flatMap(x=>{
   const actor=g.nodes.find(n=>n.id===x.actorId&&n.confidence==='syntax');
   const patient=g.nodes.find(n=>n.id===x.patientId&&n.confidence==='syntax');
   if(!actor)return [];
   const contextual=g.edges.filter(e=>e.asserted&&(e.from===actor.id||e.from===patient?.id)).map(e=>[e.relation,clean(g.nodes.find(n=>n.id===e.to)?.text??'')].join(':'));
   return [[clean(actor.text),x.lemma,patient?clean(patient.text):'',...contextual].join('|')];
  });
  return {asserted:g.asserted,signature:parts.join(';'),complete:parts.length>0,hasActor:g.nodes.some(n=>n.role==='actor'&&n.confidence==='syntax')};
 };
 const x=signature(a),y=signature(b);
 if(!x||!y)return false;
 // A new complete explicit negated assertion is not the continuation
 // of a prior positive action (both captions still retain their timing).
 if(x.complete&&y.hasActor&&editorialIsNegated(b))return true;
 if(!y.complete)return false;
 // An independent asserted new action cannot be absorbed by a preceding
 // conditional/abstract sentence which has no corresponding action.
 return !x.complete||!x.asserted&&y.asserted||x.signature!==y.signature;
}
export interface VisualCueSpan {
 startSec:number;endSec:number;durationSec:number;caption:string;
 captionWindow:{startSec:number;endSec:number};captionRows:SceneCaptionRow[];
 cue:SubtitleCue;boundaryReason:'opening'|'vocal-pause'|'semantic-shift';
}
/** One visual scene plan, independent of the immutable source SRT rows.
 * Related adjacent cues become one scene before any engine creates artwork.
 * Distinct subjects still cut; a real pause in a legal caption gap sets the
 * visual cut, while caption timestamps remain exactly as supplied. */
export function planVisualCueSpans(cues:readonly SubtitleCue[],duration:number,pauses:readonly DetectedPause[],assembleClauses=false):VisualCueSpan[] {
 const problem=validateCues(cues,duration);if(problem)throw Error(problem);
 const groups:SubtitleCue[][]=[];
 for(const [i,cue] of cues.entries()){
  const previous=cues[i-1];
  const boundary=(previous?previous.endSec+cue.startSec:0)/2;
  const pauseMs=Math.max(0,...pauses.filter(p=>p.startSec<=boundary+.025&&p.endSec>=boundary-.025).map(p=>p.durationMs));
  const openGroup=groups[groups.length-1];
  // Caption recognition emits display-length fragments, not editorial cuts.
  // In the Default explainer, recover short dependent phrases across touching
  // cue boundaries. Original cue rows and absolute timestamps are immutable.
  // Do not bridge a sentence-stop, long gap, or a new capitalized subject.
  const recoverFragment=assembleClauses&&previous&&openGroup&&
    cue.endSec-openGroup[0].startSec<=8.5&&cue.startSec-previous.endSec<=.5&&
    !/[.!?।॥。！？]$/u.test(previous.text.trim())&&
    !/^\p{Lu}/u.test(cue.text.trim())&&(
      words(cue.text).length<=5||words(previous.text).length<=4||
      /^(?:to|of|from|with|on|in|into|onto|at|by|as|along|through|about|over|under|across|towards?|near|and|or|which|whose|because|that|if|when)\b/iu.test(cue.text.trim())||
      /(?:^|\s)(?:থেকে|দিকে|সঙ্গে|জন্য|মধ্যে|মতো|এবং|কিন্তু|যে|কারণ|से|में|पर|के|की|को|तक|जैसे|और|लेकिन|कि|क्योंकि)$/u.test(previous.text.trim()));
  // A one/two-word terminal fragment completes the preceding sentence,
  // even if the display-length target was already reached. It is not a
  // stand-alone visual beat. Preserve the original row and its timing.
  const terminalTail=assembleClauses&&previous&&openGroup&&words(cue.text).length<=2&&
    cue.startSec-previous.endSec<=.5&&cue.endSec-cue.startSec<=2.4&&
    !/[.!?।॥。！？]$/u.test(previous.text.trim())&&/[.!?।॥。！？]$/u.test(cue.text.trim())&&
    !/^\p{Lu}/u.test(cue.text.trim())&&!editorialIsNegated(cue.text)&&!editorialQuantities(cue.text).length;
  const explicitRecap=assembleClauses&&previous&&openGroup&&
    cue.endSec-openGroup[0].startSec<=12&&cue.startSec-previous.endSec<=.55&&
    /^(?:these (?:changes|systems|processes|responses|components)|this (?:process|system|mechanism)|those (?:changes|systems|processes)|এই (?:পরিবর্তন|প্রক্রিয়া|ব্যবস্থা)গুলি)\b/iu.test(cue.text.trim())&&
    !hasBoundaryBreath(previous,cue,pauses);
  const independent=assembleClauses&&previous&&(independentLocalEvents(previous.text,cue.text)||independentEnglishEvents(previous.text,cue.text));
  const continues=previous&&!independent&&(
   explicitRecap||terminalTail||recoverFragment||continuesNonvisualPrefix(previous.text,cue.text,previous.endSec-previous.startSec,pauseMs,cue.startSec-previous.endSec)||
   continuesCaptionClause(previous,cue,pauses)||
   cue.startSec-previous.endSec<=.35&&!hasBoundaryBreath(previous,cue,pauses)&&continuesNarratedSubject(previous.text,cue.text));
  if(continues)groups[groups.length-1].push(cue);else groups.push([cue]);
 }
 const boundaries:{time:number;reason:VisualCueSpan['boundaryReason']}[]=[{time:0,reason:'opening'}];
 const ms=(n:number)=>Math.round(n*1000)/1000;
 for(let i=1;i<groups.length;i++){
  const a=groups[i-1].at(-1)!,b=groups[i][0];
  const lo=a.endSec,hi=b.startSec;
  const overlap=pauses.map(p=>({start:Math.max(p.startSec,lo),end:Math.min(p.endSec,hi)})).filter(p=>p.end-p.start>=.05).sort((x,y)=>(y.end-y.start)-(x.end-x.start))[0];
  const time=overlap?Math.min(hi,Math.max(lo,ms((overlap.start+overlap.end)/2))):hi;
  boundaries.push({time,reason:overlap||hasBoundaryBreath(a,b,pauses)?'vocal-pause':'semantic-shift'});
 }
 return groups.map((rows,i)=>{
  const start=boundaries[i].time,end=boundaries[i+1]?.time??duration;
  const caption=rows.map(c=>c.text).join(' ');
  const wordGroups=rows.map(verifiedCueWords);
  const cue:SubtitleCue={text:caption,startSec:rows[0].startSec,endSec:rows.at(-1)!.endSec,...(wordGroups.every(Boolean)?{wordTimes:wordGroups.flatMap(w=>w??[])}:{})};
  const captionRows=rows.map(c=>localRow(c,start));
  return {startSec:start,endSec:end,durationSec:ms(end-start),caption,captionWindow:{startSec:captionRows[0].startSec,endSec:captionRows.at(-1)!.endSec},captionRows,cue,boundaryReason:boundaries[i].reason};
 });
}
const sameWorld=(a:Scene,b:Scene)=>a.backgroundType===b.backgroundType&&a.backgroundColor===b.backgroundColor&&a.backgroundGradient===b.backgroundGradient&&a.backgroundImage===b.backgroundImage;
const groupedCompatible=(a:Scene,b:Scene)=>!a.manualAdded&&!b.manualAdded&&!a.manualFields?.length&&!b.manualFields?.length&&!a.cameraMotion?.manual&&!b.cameraMotion?.manual&&a.transitionSource!=='manual'&&b.transitionSource!=='manual'&&sameWorld(a,b)&&!a.elements.some(hand)&&!b.elements.some(hand);
function layerContent(e:CanvasElement){
 // Identical still geometry can carry seamlessly across a split caption.
 // Do not coalesce linked, animated or different layouts.
 if(e.semanticVisualObject||e.layerLink||e.motionTracks||e.physicsMotion||e.depthMotion||e.dataMotion||e.geoMotion||e.typeMotion||e.particleForge||e.sceneParts?.length||e.exitAnimation&&e.exitAnimation!=='none'||e.loopAnimation&&e.loopAnimation!=='none')return;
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
 // When a confirmed incomplete clause spans two subtitles, maintain
 // the old source-grounded still subject until its complement is spoken.
 // No continuation duplicates, tracks, linked groups, native motion or
 // authored exit are changed. Newly named objects keep their own onset.
 const linkedParents=new Set(a.elements.flatMap(e=>e.layerLink?[e.layerLink.parentId]:[]));
 const laterAnchors=b.elements.filter(e=>!e.hidden).map(e=>e.semanticVisualAnchor);
 const hasExplicitCarry=laterAnchors.some(x=>x?.role==='continuation');
 const first=elements.map(e=>{
  const window=e.clipWindow??{start:0,end:offset};
  const current=e.clipWindow?e:{...e,clipWindow:window};
  const anchor=e.semanticVisualAnchor;
  const old=a.elements.find(x=>x.id===e.id);
  if(!old||e.hidden||e.fullBleed||e.type!=='image'||!(e.vectorForge||e.vectorGraphic)||!anchor?.sourceText||
   anchor.role!=='subject'||!e.semanticVisualTiming||!layerContent(e)||linkedParents.has(e.id)||hasExplicitCarry||
   !close(window.end,offset)||laterAnchors.some(x=>x&&normalized(x.sourceText)===normalized(anchor.sourceText)))return current;
  return {...current,clipWindow:{start:window.start,end:round(offset+b.duration)}};
 });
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
 // New offline planner already made the boundary decisions before artwork.
 // Resolve each generated layer against the original row that owns its
 // words; never stretch a real cue into a guessed combined word clock.
 if(cues.length&&scenes.length&&scenes.every(s=>s.captionRows?.length)){
  let start=0;
  return scenes.map(s=>{
   const at=start;start+=s.duration;
   if(s.motionDraft||s.manualAdded||s.manualFields?.includes('elements'))return s;
   const rows=s.captionRows!.map(r=>({text:r.text,startSec:round(at+r.startSec),endSec:round(at+r.endSec),...(r.wordTimes?{wordTimes:r.wordTimes.map(w=>({...w,startSec:round(at+w.startSec),endSec:round(at+w.endSec)}))}:{})}));
   const merged:SubtitleCue={text:s.caption,startSec:rows[0].startSec,endSec:rows.at(-1)!.endSec};
   const elements=s.elements.map(e=>{
    const anchor=inferredAnchor(e,merged);if(!anchor)return e;
    if(anchor.role==='context'&&!anchor.sourceText.trim()||anchor.role==='continuation')return timeLayer(e,s,merged,at,input,anchor);
    const matches=rows.filter(r=>phraseAt(words(r.text),words(anchor.sourceText))>=0);
    if(anchor.role==='action'&&matches.length>1)return e;
    return timeLayer(e,s,matches[0]??merged,at,input,anchor);
   });
   return establishPulseStaticDependencyTiming(pruneObsoleteDrafts({...s,elements:synchronizePulseVisualObjectTiming(elements,s.duration)}));
  });
 }
 let elapsed=0;
 const timed=scenes.map((s,i)=>{
  const at=elapsed;elapsed+=s.duration;
  const source=cues.length===scenes.length?cues[i]:undefined;
  const c=source??{text:s.caption,startSec:at+(s.captionWindow?.startSec??0),endSec:at+(s.captionWindow?.endSec??s.duration)};
  if(!s.caption.trim()||s.manualAdded||s.manualFields?.includes('elements'))return s;
  return {...s,elements:synchronizePulseVisualObjectTiming(s.elements.map(e=>timeLayer(e,s,c,at,input)),s.duration),...(source?{captionRows:[localRow(c,at)]}:{})};
 });
 if(cues.length!==timed.length||!cues.length)return timed.map(s=>establishPulseStaticDependencyTiming(pruneObsoleteDrafts(s)));
 const result:Scene[]=[];
 for(let i=0;i<timed.length;i++){
  const s=timed[i],a=result[result.length-1];
  if(i&&a&&continuesCaptionClause(cues[i-1],cues[i],input.pauses)&&groupedCompatible(a,s)&&a.captionRows?.length&&s.captionRows?.length){
   result[result.length-1]=mergeScenes(a,s);
  }else result.push(s);
 }
 return result.map(s=>establishPulseStaticDependencyTiming(pruneObsoleteDrafts(s)));
}
