import {applyPulseSourceAttributes} from './pulseSourceAttributes';
import {pulseSourceCoverage} from './pulseSourceContract';
import type { CanvasElement, Scene } from '../types/studio';
import { predict,baselinePredict } from '../../model/editorialRanker.mjs';
import {localFocusTarget,localFocusTreatment} from './offlineFocusMotion';
import {directionTarget,offlineMotionTreatment} from './offlineMotionExecution';
import {editorialClauses,editorialIsNegated,editorialQuantities,editorialWords} from './editorialLanguage';

/** First-party editorial policy adapter. It is not a general language model.
 * Existing engine-built objects are the only selectable visual candidates.
 * No Qwen, fetch, remote asset, audio generation or cached model plan. */
export type OfflineRoute='illustration'|'comparison'|'data'|'map'|'mechanism'|'documentary'|'typography'|'abstract';
type Motion='still'|'reveal'|'action'|'compare'|'chart-grow'|'trace'|'camera-push'|'type-emphasis';
type Pace='quiet'|'steady'|'energetic';
type Axis = {label:string|null;confidence:number;accepted:boolean;candidateAccepted?:boolean;ranked?:readonly {label:string;confidence:number}[]};
type Prediction = {route:Axis;motion:Axis;pace:Axis;modelVersion?:string};
export interface OfflineEditorialDecision {
 sceneId:string; language:'bn'|'hi'|'en'|'mixed'|'other'; route:OfflineRoute|'review';
 motion:Motion;pace:Pace; advisoryMotion?:string; advisoryPace?:string; confidence:number; provenance:'first-party-trained'|'deterministic-fallback';
 modelVersion:string; targetLayerId?:string; appliedTreatment:boolean; semanticRoles:readonly {role:string;layerId:string}[]; supportedModelRoute?:boolean; sourceText:string; quantities:readonly string[];
 motionExecution?:{scope:string;reason:string;intent:string|null;keyCount:number;cueSec?:number;model:string;confidence:number};
 explicitNegation:boolean; review:readonly string[]; sourceCoverage?:ReturnType<typeof pulseSourceCoverage>;
 modelAppliedAxes:readonly ('route'|'pace'|'motion')[]; axisConfidence:Readonly<{route:number;motion:number;pace:number}>;
}
const ROUTES: readonly OfflineRoute[]=['illustration','comparison','data','map','mechanism','documentary','typography','abstract'];
const MOTIONS: readonly Motion[]=['still','reveal','action','compare','chart-grow','trace','camera-push','type-emphasis'];
const PACES: readonly Pace[]=['quiet','steady','energetic'];
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const clamp=(n:number,a:number,b:number)=>Math.min(Math.max(n,a),b);
const bn=/\p{Script=Bengali}/u,hi=/\p{Script=Devanagari}/u,latin=/\p{Script=Latin}/u;
function language(text:string):OfflineEditorialDecision['language'] {
 const b=bn.test(text),h=hi.test(text),e=latin.test(text);
 return Number(b)+Number(h)+Number(e)>1?'mixed':b?'bn':h?'hi':e?'en':'other';
}
export function literalQuantities(text:string):string[]{
 return editorialQuantities(text).map(q=>q.literal);
}
/** Keep original source text; these small lexical signals are safeguards,
 * not claims of complete multilingual SVO/coreference understanding. */
export function editorialContext(text:string) {
 const words=text.normalize('NFKC').toLowerCase();
 const clauses=editorialClauses(words);
 const negative=editorialIsNegated;
 const silence=/\b(?:silence|silent|no sound)\b|নীরব|নিঃশব্দ|मौन|खामोश|कोई आवाज़ नहीं/u.test(words);
 return {language:language(text),quantities:literalQuantities(text),explicitNegation:clauses.some(negative),silence,clauses,positiveClauses:clauses.filter(c=>!negative(c))};
}
const ENVIRONMENT_ROLES: readonly {role:string;words:RegExp}[]=[
 {role:'tree',words:/\btrees?\b|গাছ|पेड़|वृक्ष/u},
 {role:'house',words:/\b(?:houses?|cottages?|huts?)\b|বাড়ি|ঘর|घर|झोपड़ी/u},
 {role:'ground',words:/\b(?:ground|soil)\b|মাটি|জমি|ज़मीन|मिट्टी/u},
 {role:'river',words:/\brivers?\b|নদী|नदी/u},
 {role:'canal',words:/\bcanals?\b|খাল|नहर/u},
 {role:'plant',words:/\b(?:plants?|bushes?|shrubs?)\b|গুল্ম|চারা|पौधे|झाड़ी/u},
 {role:'mountain',words:/\b(?:mountains?|hills?)\b|পাহাড়|पहाड़|पर्वत/u},
 {role:'bridge',words:/\bbridges?\b|সেতু|ব্রিজ|पुल/u},
 {role:'cloud',words:/\bclouds?\b|মেঘ|बादल/u},
 {role:'sky',words:/\bsky\b|আকাশ|आकाश/u},
 {role:'sun',words:/\bsun\b|সূর্য|सूरज|सूर्य/u},
 {role:'path',words:/\b(?:paths?|roads?)\b|রাস্তা|পথ|सड़क|रास्ता/u},
];
export function offlineEnvironmentRoles(text:string):string[]{
 const c=editorialContext(text),positive=c.positiveClauses.join(' ');
 // 'Earth' in a celestial relationship is an object, not a soil layer.
 const earthTerrain=/\bearth\b/i.test(positive)&&/\b(?:beneath|under|soil|roots?|dirt|ground|dig\w*|earthy|mud)\b/i.test(positive)&&!/\b(?:orbit\w*|planet|solar system|galaxy|telescope|spacecraft)\b/i.test(positive);
 return ENVIRONMENT_ROLES.filter(r=>r.words.test(positive)||r.role==='ground'&&earthTerrain).map(r=>r.role);
}
export function offlineElementRole(e:CanvasElement):string|undefined {
 // New producer contract is label-visible for editability. Do not infer
 // several editable objects from the internal paths of one illustration.
 const label=e.label.toLowerCase();
 const producer=label.match(/^vector forge \/ environment \/ ([a-z-]+) \/ \d+$/u);
 if(producer)return producer[1]==='land'?'ground':producer[1];
 if(label==='vector forge / background / sky'||label==='pulsecut background · sky')return 'sky';
 const explicit=label.match(/^pulsecut (?:object|environment)\s*[·:–-]\s*([a-z-]+)/u);
 if(explicit)return explicit[1];
 return ENVIRONMENT_ROLES.find(r=>r.words.test(label))?.role;
}
function layerRoles(s:Scene):{role:string;layerId:string}[]{
 return s.elements.flatMap(e=>{
  const role=offlineElementRole(e);
  return role&&within(e,s)&&offlineLayerRoute(e)?[{role,layerId:e.id}]:[];
 });
}
const protectedLayer=(e:CanvasElement)=>!!(e.hidden||e.locked||e.manualEdit||e.manualAdded||e.manualFields?.length||e.agentEdited);
const generatedLayer=(e:CanvasElement)=>/^(?:PulseCut |Director |Repo |Vector Forge \/ Environment \/ )/.test(e.label);
const within=(e:CanvasElement,s:Scene)=>{
 const w=e.clipWindow??{start:0,end:s.duration};
 return finite(w.start)&&finite(w.end)&&w.start>=0&&w.end>w.start&&w.end<=s.duration+.001
 &&finite(e.delay)&&e.delay>=0&&e.delay < w.end-w.start
 &&finite(e.x)&&finite(e.y)&&finite(e.width)&&finite(e.height)&&e.width>0&&e.height>0
 &&e.x+e.width>0&&e.y+e.height>0&&e.x<100&&e.y<100&&finite(e.opacity)&&e.opacity>.01&&!e.hidden;
};
const painted=(v:unknown)=>typeof v==='string'&&!/^(?:none|transparent|#00000000)$/i.test(v);
export function offlineLayerHasVisibleGeometry(e:CanvasElement):boolean {
 if(e.vectorForge?.paths?.some(p=>{
  if(!finite(p.opacity)||p.opacity<=.01||(!painted(p.fill)&&!(painted(p.stroke)&&p.strokeWidth>0)))return false;
  const nums=(p.d.match(/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi)??[]).map(Number);
  const pairs=nums.flatMap((n,i)=>i%2===0&&i+1<nums.length?[n+','+nums[i+1]]:[]);
  return nums.length>=4&&nums.every(finite)&&new Set(pairs).size>1&&/[LCHVQSTA]/i.test(p.d);
 }))return true;
 return !!e.vectorGraphic?.paths?.some(p=>{
  if(p.hidden||(p.appearance?.opacity??1)<=.01)return false;
  const nodes=p.nodes??[];
  const visiblePaint=p.paintStack?.length?p.paintStack.some(paint=>paint.enabled!==false&&(paint.kind==='stroke'?paint.width>0&&(paint.strokeStyle?.opacity??1)>.01:(paint.opacity??1)>.01&&p.closed)):
   (p.closed&&(painted(p.fill)||!!p.gradient&&(!p.gradient.kind||p.gradient.stops.some(stop=>(stop.opacity??1)>.01))))||(painted(p.stroke)&&p.width>0&&(p.strokeStyle?.opacity??1)>.01);
  return nodes.length>=2&&nodes.every(n=>finite(n.x)&&finite(n.y))&&nodes.some(n=>n.x!==nodes[0].x||n.y!==nodes[0].y)&&visiblePaint;
 });
}
/** Conservative guard: no numeric evidence is accepted without a
 * corresponding literal in the source. This is not factual verification. */
export function offlineLayerEvidenceMatches(e:CanvasElement,s:Scene):boolean{
 const csv=e.dataMotion?.csv??(e.geoMotion?.unit?e.geoMotion.csv:undefined);
 if(!csv)return true;
 const parsed=csv.trim().split(/\r?\n/).slice(1).flatMap(row=>row.split(',').slice(1).map(v=>v.trim()).filter(v=>/^[+\-]?\d+(?:\.\d+)?$/.test(v)).map(Number));
 const values=editorialQuantities(s.caption).map(q=>q.value);
 return parsed.length>0&&parsed.every(n=>values.includes(n));
}
export function offlineLayerRoute(e:CanvasElement):OfflineRoute|undefined {
 const kind=e.graphicKind??'';
 if(e.dataMotion)return kind==='dm-compare'?'comparison':'data';
 if(e.geoMotion)return 'map';
 if(e.documentary)return 'documentary';
 if(kind.startsWith('vm-')||kind.startsWith('sb-')||e.sceneParts?.length)return 'mechanism';
 // `diagram=true` can mean transparent VectorForge rendering, not semantic
 // evidence. Never elevate generic illustration to protected mechanism.
 // A stale preview URL cannot rescue an invisible editable vector document.
 if(e.vectorForge||e.vectorGraphic)return offlineLayerHasVisibleGeometry(e)?'illustration':undefined;
 if(e.type==='image'&&e.imageUrl)return 'illustration';
 if(e.type==='heading'&&e.typeMotion)return 'typography';
 return undefined;
}
/** A directed, independently editable kinetic headline is creative
 * video content, not a subtitle or generic narration duplicate. */
export function isDirectedKineticHeadline(e:CanvasElement,s:Scene):boolean {
 return e.label==='PulseCut kinetic headline'&&e.type==='heading'&&!!e.typeMotion&&
  !!e.text?.trim()&&e.text.trim()===s.caption.trim()&&within(e,s)&&e.width>=40&&e.height>=10;
}
function meaningfulCandidates(s:Scene) {
 return s.elements.flatMap(e=>{
  const route=offlineLayerRoute(e);
  if(e.semanticVisualObject?.role==='component'||!route||!within(e,s)||!offlineLayerEvidenceMatches(e,s)||/\b(background|caption|review needed)\b/i.test(e.label))return [];
  return [{e,route}];
 });
}
// Rank source-grounded foreground roles ahead of decorative geometry. An
// anchor must actually occur in the spoken text; a label or a large rectangle
// alone cannot make scenery the editorial focus. Existing explicit motion
// intent is still the strongest signal.
function sourceTargetRank(e:CanvasElement,s:Scene):[number,number] {
 const anchor=e.semanticVisualAnchor;
 if(!anchor)return [1,Number.MAX_SAFE_INTEGER];
 if(anchor.role==='context')return [0,Number.MAX_SAFE_INTEGER];
 const words=editorialWords(s.caption),phrase=editorialWords(anchor.sourceText);
 const at=phrase.length?words.findIndex((_,i)=>phrase.every((w,j)=>words[i+j]===w||(
  j===phrase.length-1&&/\p{Script=Bengali}/u.test(w)&&['টি','টা','টির','টার','কে','ে','র'].some(suffix=>words[i+j]===w+suffix)))):-1;
 if(at<0)return [anchor.role==='continuation'?1:0,Number.MAX_SAFE_INTEGER];
 return [anchor.role==='subject'||anchor.role==='action'||anchor.role==='evidence'?3:2,at];
}
function compareTarget(a:CanvasElement,b:CanvasElement,s:Scene):number {
 const explicit=Number(directionTarget(b,s)||localFocusTarget(b,s))-Number(directionTarget(a,s)||localFocusTarget(a,s));
 if(explicit)return explicit;
 const [ar,ai]=sourceTargetRank(a,s),[br,bi]=sourceTargetRank(b,s);
 return br-ar||ai-bi||b.width*b.height-a.width*a.height;
}
function evidenceRoute(r:OfflineRoute){return r==='data'||r==='comparison'||r==='map'||r==='documentary'||r==='mechanism';}
function fallbackMotion(route:OfflineRoute):Motion {
 return route==='data'?'chart-grow':route==='comparison'?'compare':route==='map'||route==='mechanism'?'trace':route==='typography'?'type-emphasis':route==='documentary'?'still':'reveal';
}
function motionEligible(route:OfflineRoute,m:Motion):boolean {
 if(m==='still'||m==='reveal')return true;
 if(m==='chart-grow')return route==='data';
 if(m==='compare')return route==='comparison';
 if(m==='trace')return route==='map'||route==='mechanism';
 if(m==='type-emphasis')return route==='typography';
 if(m==='action')return route==='illustration'||route==='mechanism';
 // Whole-frame camera movement would drag the static background.
 return false;
}
function applyTreatment(e:CanvasElement,s:Scene,m:Motion,p:Pace):CanvasElement {
 if(e.semanticVisualObject||e.semanticVisualAnchor?.role==='context'||protectedLayer(e)||!generatedLayer(e)||/^Vector Forge \/ Environment \/ /.test(e.label)||e.motionTracks||e.physicsMotion||e.depthMotion||e.layerLink||e.typeMotion)return e;
 // Native data/map/diagram animation owns its own keyframes. Do not
 // replace it with generic entrance; only adjust outer layer safely.
 if(e.dataMotion||e.geoMotion||e.graphicKind?.startsWith('vm-')||e.sceneParts?.length)return e;
 const w=e.clipWindow??{start:0,end:s.duration};
 const span=w.end-w.start-e.delay;
 if(span<.35)return e;
 if(m==='still')return e.animation==='none'&&(!e.loopAnimation||e.loopAnimation==='none')?e:{...e,animation:'none',loopAnimation:'none'};
 const dur=clamp(p==='quiet'?.8:p==='energetic'?.3:.55,.18,Math.min(1.2,span*.7));
 const animation=m==='action'?'slide-up':m==='type-emphasis'?'typewriter':'fade';
 return e.animation===animation&&e.easing==='ease-out'&&e.animDuration===dur&&e.loopAnimation==='none'?e:{...e,animation,easing:'ease-out',animDuration:dur,loopAnimation:'none'};
}
function validAxis(a:Axis|undefined,allowed:readonly string[]):boolean {
 return !!a&&typeof a.label==='string'&&a.accepted===true&&finite(a.confidence)&&a.confidence>=0&&a.confidence<=1&&allowed.includes(a.label);
}
export interface OfflineQuality {ok:boolean;issues:string[]}
export function inspectOfflineSceneSet(scenes:readonly Scene[]):OfflineQuality {
 const issues:string[]=[];
 if(!scenes.length)issues.push('No scenes generated.');
 const ids=new Set<string>();
 for(const s of scenes){
  if(ids.has(s.id))issues.push(s.id+': duplicate scene ID');
  ids.add(s.id);
  if(!finite(s.duration)||s.duration<=0)issues.push(s.id+': invalid duration');
  const w=s.captionWindow;
  if(w&&(!finite(w.startSec)||!finite(w.endSec)||w.startSec<0||w.endSec<w.startSec||w.endSec>s.duration+.001))issues.push(s.id+': invalid caption window');
  const candidates=meaningfulCandidates(s).filter(c=>c.route!=='abstract'&&(c.route!=='typography'||isDirectedKineticHeadline(c.e,s)));
  if(s.caption.trim()&&!candidates.length&&!s.motionDraft)issues.push(s.id+': needs meaningful visible illustration, evidence or authorized media; caption-only not accepted');
  const expected=offlineEnvironmentRoles(s.caption);
  // A narration naming several concrete landscape entities requires distinct
  // editable visual layers; one boxed illustration is not role coverage.
  if(expected.length>=2&&!s.motionDraft){const have=new Set(layerRoles(s).map(r=>r.role));const missing=expected.filter(r=>!have.has(r));if(missing.length)issues.push(s.id+': scene needs independent editable environment layers: '+missing.join(', '));}
  if(s.elements.some(e=>!e.hidden&&within(e,s)&&!offlineLayerEvidenceMatches(e,s)))issues.push(s.id+': numeric evidence does not match narrated literal values');
  if(s.elements.some(e=>!e.hidden&&[e.x,e.y,e.width,e.height,e.opacity,e.delay].some(v=>!finite(v))))issues.push(s.id+': non-finite visible layer geometry/timing');
 }
 return {ok:issues.length===0,issues};
}
/** Uses actual engine output candidates. This initial milestone ranks the
 * available visual and applies bounded treatment to its editable generated
 * layer; engine-specific literal payloads and hand edits are never rebuilt.
 * It does not fabricate a chart, location, illustration, audio or facts. */
export function directOfflineEditorialScenes(scenes:readonly Scene[],aspect:string):{scenes:Scene[];decisions:OfflineEditorialDecision[];quality:OfflineQuality;summary:string} {
 void aspect;
 const decisions:OfflineEditorialDecision[]=[];
 const directed=scenes.map((s,i)=>{
  const ctx=editorialContext(s.caption);
  const semanticRoles=layerRoles(s);
  const sourceCoverage=pulseSourceCoverage(s,undefined,offlineLayerHasVisibleGeometry);
  const candidates=meaningfulCandidates(s);
  const available=[...new Set(candidates.map(c=>c.route))];
  const review:string[]=[];
  if(sourceCoverage.unresolved.length)review.push('Unresolved literal source roles: '+sourceCoverage.unresolved.join(', '));
  if(sourceCoverage.relationAssessment&&!sourceCoverage.relationAssessment.represented)review.push('Unresolved physical relationship: '+sourceCoverage.relationAssessment.actor+' '+sourceCoverage.relationAssessment.kind+' '+sourceCoverage.relationAssessment.target);
  // Structured existing evidence takes precedence; the learned policy may
  // never discard an already verified literal route in favor of decoration.
  const evidence=candidates.filter(c=>evidenceRoute(c.route));
  const visibleVisuals=candidates.filter(c=>c.route!=='typography');
  const eligible=evidence.length?evidence:visibleVisuals.length?visibleVisuals:candidates.filter(c=>isDirectedKineticHeadline(c.e,s));
  const routes=[...new Set(eligible.map(c=>c.route))];
  const context={previous:scenes[i-1]?.caption,next:scenes[i+1]?.caption,availableRoutes:routes};
  const baseline=baselinePredict(s.caption,context,s.duration);
  let p:Prediction|undefined;
  try{p=predict(s.caption,context,s.duration) as Prediction;}catch{review.push('Local model unavailable; deterministic fallback used');}
  const trainedRoute=validAxis(p?.route,routes);
  const fallbackRoute:OfflineRoute|'review'=baseline.route.label&&routes.includes(baseline.route.label)?baseline.route.label:routes.length?routes[0]:'review';
  const targetRoute:OfflineRoute|'review'=trainedRoute?p!.route.label as OfflineRoute:fallbackRoute;
  const target=eligible.filter(c=>c.route===targetRoute).sort((a,b)=>compareTarget(a.e,b.e,s))[0];
  // The independent gate qualified route and pace, not motion. A model
  // preference cannot manufacture candidate geometry or a native rig.
  // Preserve native motion/scene parts and choose a deterministic safe
  // entrance/hold. An explicit stationary/absent action earns a hold.
  let motion:Motion=targetRoute==='review'?'still':fallbackMotion(targetRoute);
  if(targetRoute!=='review'&&baseline.route.label===targetRoute&&baseline.motion.label==='still')motion='still';
  const basePace:Pace=PACES.includes(baseline.pace.label)?baseline.pace.label:'steady';
  const paceAccepted=validAxis(p?.pace,PACES);
  const pace:Pace=paceAccepted?p!.pace.label as Pace:basePace;
  const motionSuggestion=targetRoute!=='review'&&p?.motion?.candidateAccepted&&typeof p.motion.label==='string'&&MOTIONS.includes(p.motion.label as Motion)&&motionEligible(targetRoute,p.motion.label as Motion)?p.motion.label as Motion:undefined;
  if(ctx.silence)motion='still';
  if(!target){review.push('No actual eligible visual layer: '+available.join(', '));}
  if(ctx.explicitNegation&&targetRoute==='illustration'&&baseline.motion.label==='still'){
    motion='still';review.push('Negated/non-moving action held; no fabricated object action.');
  }
  if(motionSuggestion&&motionSuggestion!==motion)review.push('Learned motion remains advisory: independent qualification did not pass.');
  const baseTreated=target&&!s.manualAdded?applyTreatment(target.e,s,motion,pace):undefined;
  const localCandidate=target&&!target.e.semanticVisualObject&&baseTreated&&targetRoute==='illustration'?localFocusTreatment(target.e,baseTreated,s):undefined;
  const localFocus=ctx.silence&&localCandidate?.motion!=='still'?undefined:localCandidate;
  const execution=target&&!target.e.semanticVisualObject&&baseTreated&&targetRoute!=='review'?offlineMotionTreatment(target.e,baseTreated,s,targetRoute,context.previous,motion,ctx.silence):undefined;
  const treated=localFocus?.element??execution?.element??baseTreated;
  const baseMotion=motion;motion=localFocus?.motion??execution?.motion??motion;
  const appliedTreatment=!!treated&&treated!==target?.e;
  const baselineTreatment=target&&!s.manualAdded?applyTreatment(target.e,s,baseMotion,basePace):undefined;
  const modelAppliedAxes:('route'|'pace'|'motion')[]=[];
  // Explicit directional guard independently authorizes translation; no learned-motion credit.
  if(target&&!s.manualAdded&&!protectedLayer(target.e)&&trainedRoute&&routes.length>1&&targetRoute!==fallbackRoute)modelAppliedAxes.push('route');
  if(target&&paceAccepted&&pace!==basePace&&appliedTreatment&&treated?.animDuration!==baselineTreatment?.animDuration)modelAppliedAxes.push('pace');
  const confidence=trainedRoute?p!.route.confidence:0;
  const axisConfidence={route:p?.route?.confidence??0,motion:p?.motion?.confidence??0,pace:p?.pace?.confidence??0};
  const declaredPace=paceAccepted&&pace!==basePace&&!modelAppliedAxes.includes('pace')?basePace:pace;
  decisions.push({sceneId:s.id,language:ctx.language,sourceText:s.caption,quantities:ctx.quantities,explicitNegation:ctx.explicitNegation,
    route:targetRoute,motion,pace:declaredPace,...(motionSuggestion?{advisoryMotion:motionSuggestion}:{}),...(paceAccepted&&pace!==declaredPace?{advisoryPace:pace}:{}),confidence,provenance:modelAppliedAxes.length?'first-party-trained':'deterministic-fallback',modelVersion:p?.modelVersion??'unavailable',
    ...(target?{targetLayerId:target.e.id}:{}),appliedTreatment,semanticRoles,sourceCoverage,supportedModelRoute:trainedRoute,review,modelAppliedAxes,axisConfidence,...(execution?{motionExecution:{scope:localFocus?.scope??execution.scope,reason:localFocus?.reason??execution.reason,intent:localFocus?.intent??execution.intent,keyCount:localFocus?.keyCount??execution.keyCount,cueSec:localFocus?.cueSec??execution.cueSec,model:execution.model,confidence:execution.confidence}}:{})});
  if(s.motionDraft||s.manualAdded||!target)return s;
  const elements=s.elements.map(e=>e.id===target.e.id&&treated?treated:e);
  return applyPulseSourceAttributes({...s,elements});
 });
 const quality=inspectOfflineSceneSet(directed);
 const learned=decisions.filter(d=>d.provenance==='first-party-trained').length;
 const required=decisions.reduce((n,d)=>n+(d.sourceCoverage?.required.length??0),0);
 const unresolved=decisions.reduce((n,d)=>n+(d.sourceCoverage?.unresolved.length??0),0);
 return {scenes:directed,decisions,quality,summary:`Offline editorial director: ${learned}/${scenes.length} scenes used a qualified first-party route or pacing decision; ${scenes.length-learned} fallback; ${quality.issues.length} technical quality issues. Source roles: ${required-unresolved}/${required} identified roles visually grounded; ${unresolved} unresolved (not a complete interpretation guarantee).`};
}
