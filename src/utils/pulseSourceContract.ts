import {literalPersonClass} from './scriptDiscourse';
import {buildPulseSourceGraph,type PulseSourceGraph,type SourceGraphNode} from './pulseSourceGraph';
import {generatedArtworkFootprint} from './vectorComposition';
import {flattenNodes} from './vectorIllustratorControls';
import {pointInRing} from './vectorPathfinderStudio';
import {literalPhysicalActionSpan,literalActionIsStopped} from './offlineMotionExecution';
import {collectExistingPainterRoles} from './pulseExistingPainterRoles';
import type {CanvasElement,Scene,AspectRatio} from '../types/studio';
import type {PulseVisualSourceMention} from './pulseVisualObjectIdentity';
import {analyzeSemantics} from './scriptSemantics';
import {literalGeneralSettingMatch} from './sentenceGeneral';
import {sentenceIllustrationElements} from './sentenceIllustration';
import {editorialIsNegated,editorialWords} from './editorialLanguage';
import {collectPulseLiteralMentions,collectPulseCanonicalMentions,directPulseExactRoleGraphic,directPulseHumanClassGraphic,directPulseVectorGraphic,pulseVectorForgeElements,sourceBoundVectorSlot,type PulseVectorForgeProduction} from './pulseVectorForgeProducer';

// One pre-production evidence model, derived from exact source spans. The
// parser may abstain. Existing engine capabilities are candidates, never
// proof of source completion until independent real layers are checked.
type SourceSurfaceQualifier='front'|'side'|'back'|'cover'|'panel'|'wall'|'face'|'surface';
export interface PulseClaim {surfaceQualifier?:SourceSurfaceQualifier;role:'actor'|'patient'|'context'|'subject'|'instrument'|'destination';mention:PulseVisualSourceMention;subject?:string;count:number;provider?:'painter'|'human-class';graphNodeId?:string;classExact?:boolean;gender?:'male'|'female'|'neutral'}
export interface PulseSourceContract {claims:PulseClaim[];action:string|null;asserted:boolean;caption:string;graph:PulseSourceGraph}
const words=(s:string)=>[...s.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu)];
const token=(s:string)=>s.normalize('NFC').toLowerCase();
const nonReferent=/^(?:it|they|we|you|he|she|this|that|these|those|something|someone|nothing|everything|what|which|who|there|এটা|ওটা|সে|তারা|এটি|এগুলো|यह|वह|वे|हम|आप|कुछ)$/iu;
function exactSpan(caption:string,phrase:string):PulseVisualSourceMention|undefined{
 const src=words(caption),query=editorialWords(phrase);if(!query.length||query.length>10||nonReferent.test(phrase.trim()))return;
 const hits=src.flatMap((_,i)=>query.every((q,j)=>token(src[i+j]?.[0]??'')===q)?[i]:[]);
 if(hits.length!==1)return;
 const a=src[hits[0]],b=src[hits[0]+query.length-1],start=a.index!,end=b.index!+b[0].length;
 return {sourceText:caption.slice(start,end),sourceIndex:start,editorialRole:'subject'};
}
function overlaps(a:PulseVisualSourceMention,b:PulseVisualSourceMention){return a.sourceIndex<b.sourceIndex+b.sourceText.length&&b.sourceIndex<a.sourceIndex+a.sourceText.length;}
// Local postpositions own a spatial relationship after the named target,
// not an unrelated action elsewhere in the line. Exact two-role cases
// only, because the current offline parser cannot disambiguate complex
// Bengali/Hindi argument structure reliably.
type LocalRelation='above'|'below'|'left'|'right'|'beside'|'toward'|'away';
function localizedRelationAfter(caption:string,mention:PulseVisualSourceMention):LocalRelation|undefined{
 const tail=caption.slice(mention.sourceIndex+mention.sourceText.length);
 const patterns:[LocalRelation,RegExp][]=[
  ['away',/^\s*(?:থেকে\s+দূরে|থেকে\s+সরে|से\s+दूर)/u],
  ['toward',/^\s*(?:দিকে|এর দিকে|की\s+ओर|की\s+तरफ)/u],
  ['above',/^\s*(?:উপরে|ওপরে|এর\s+উপরে|के\s+ऊपर)/u],
  ['below',/^\s*(?:নিচে|নীচে|এর\s+নিচে|के\s+नीचे)/u],
  ['left',/^\s*(?:বাঁদিকে|বামদিকে|বাম\s+দিকে|के\s+बाईं\s+ओर)/u],
  ['right',/^\s*(?:ডানদিকে|ডান\s+দিকে|के\s+दाईं\s+ओर)/u],
  ['beside',/^\s*(?:পাশে|কাছে|এর\s+পাশে|के\s+पास|के\s+बगल\s+में)/u],
 ];
 return patterns.find(([,rx])=>rx.test(tail))?.[0];
}
/** Preserve the explicitly named host when a relational noun phrase
 * names one of its physical faces: "door front", "front of a door".
 * This is not a generic compound exception: no inferred feature, new
 * asset or face is created, and actual contact still needs native paint. */
function sourceSurfaceQualifier(graph:PulseSourceGraph,caption:string,mention:PulseVisualSourceMention):SourceSurfaceQualifier|undefined{
 const node=graph.nodes.find(n=>n.start<=mention.sourceIndex&&n.end>=mention.sourceIndex+mention.sourceText.length);
 if(!node||!['context','destination','patient'].includes(node.role)||
   !graph.edges.some(e=>e.to===node.id&&e.asserted&&(e.relation==='on'||e.relation==='toward')))return;
 const before=caption.slice(node.start,mention.sourceIndex).toLowerCase().trimStart(),after=caption.slice(mention.sourceIndex+mention.sourceText.length,node.end).toLowerCase().trim();
 const tail=after.match(/^(?:['’]s\s+)?(?:the\s+)?(front|side|back|cover|panel|wall|face|surface)(?:\s+(?:panel|wall|face|surface))?$/u);
 const prefix=before.match(/^(?:(?:the|a|an)\s+)?(front|side|back|cover|panel|wall|face|surface)(?:\s+(?:panel|wall|face|surface))?\s+of\s+(?:(?:the|a|an|this|that)\s+)?(?:[\p{L}\p{M}]+\s+)?$/u);
 if(tail||prefix)return (tail?.[1]??prefix?.[1]) as SourceSurfaceQualifier;
}
export function planPulseSourceContract(caption:string):PulseSourceContract{
 const graph=buildPulseSourceGraph(caption);const asserted=graph.asserted;
 const sem=analyzeSemantics([caption])[0],claims:PulseClaim[]=[];
 const physical=asserted?literalPhysicalActionSpan(caption):undefined;
 const agentSpan=sem?.agent?exactSpan(caption,sem.agent):undefined;
 const agent=agentSpan&&physical&&physical.index>=agentSpan.sourceIndex&&physical.index<agentSpan.sourceIndex+agentSpan.sourceText.length?null:sem?.agent;
 const roles=[['actor',agent],['patient',sem?.patient],['context',sem?.place]] as const;
 const literal=collectPulseLiteralMentions(caption);
 const painter=collectExistingPainterRoles(caption).filter(p=>{
  if(sourceSurfaceQualifier(graph,caption,p.mention))return true;
  // When the proposition names a compound (e.g. a ball bearing), do
  // not silently substitute a selected path group for only its prefix.
  const spans=[sem?.agent,sem?.patient].flatMap(t=>t?[exactSpan(caption,t)]:[]).filter((m):m is PulseVisualSourceMention=>!!m);
  // A matched physical verb is stronger than a mistaken earlier noun
  // lemma ("bearing" parsed as bear; "left" parsed as leave). The first
  // named noun must actually own the proposition before that action.
  if(physical&&/^[a-z]+$/i.test(physical.text)&&p.mention.sourceIndex<physical.index){
   const tail=caption.slice(p.mention.sourceIndex+p.mention.sourceText.length,physical.index).trim();
   if(tail&&/^[\p{L}\p{M}]+$/u.test(tail)&&! /^(?:slowly|quickly|gently|steadily|smoothly|silently|suddenly|is|was|will|can)$/iu.test(tail))return false;
  }
  return !spans.some(m=>(!physical||physical.index>=m.sourceIndex+m.sourceText.length)&&overlaps(m,p.mention)&&m.sourceIndex+m.sourceText.length>p.mention.sourceIndex+p.mention.sourceText.length&&/^[\p{L}\p{M}]+/u.test(caption.slice(p.mention.sourceIndex+p.mention.sourceText.length,m.sourceIndex+m.sourceText.length).trim()));
 });
 const actual=[...literal,...collectPulseCanonicalMentions(caption).filter(c=>!literal.some(l=>overlaps(l.mention,c.mention)))];
 // A specific real native recipe wins over a narrower or inferred role.
 // A literal painter supplies only an otherwise uncovered source object.
 const graphOwn=(m:PulseVisualSourceMention)=>graph.nodes.find(n=>n.start<=m.sourceIndex&&n.end>=m.sourceIndex+m.sourceText.length);
 const all=[...actual,...painter.filter(c=>!actual.some(l=>overlaps(l.mention,c.mention))).map(c=>({...c,provider:'painter' as const}))];
 for(const found of all){
  const node=graphOwn(found.mention),surfaceQualifier=sourceSurfaceQualifier(graph,caption,found.mention);
  // Keep actual whole noun phrases. A material/modifier token ("paper
  // cup", "ball bearing") cannot become an extra standalone object.
  // Tentative parses and explicit lists retain prior literal evidence.
  if(!surfaceQualifier&&node?.confidence==='syntax'&&node.headStart>=found.mention.sourceIndex+found.mention.sourceText.length&&
    !/[,;&]|\b(?:and|or|of)\b|আর|এবং|और/u.test(node.text))continue;
  const matched=roles.find(([,text])=>{const span=text?exactSpan(caption,text):undefined;return !!span&&overlaps(span,found.mention);});
  claims.push({role:node?.confidence==='syntax'?node.role:matched?.[0]??(found.mention.editorialRole==='context'?'context':'subject'),mention:found.mention,subject:found.subject,count:found.count,...(node?{graphNodeId:node.id}:{}),...(surfaceQualifier?{surfaceQualifier}:{}),...('provider' in found&&found.provider==='painter'?{provider:'painter' as const}: {})});
 }
 if(asserted&&graph.nodes.some(n=>n.confidence==='syntax')){
  for(const node of graph.nodes.filter(n=>n.confidence==='syntax')){
   if(!claims.some(c=>c.graphNodeId===node.id||c.mention.sourceIndex>=node.start&&c.mention.sourceIndex+c.mention.sourceText.length<=node.end)){
    const person=literalPersonClass(caption.slice(node.headStart,node.headEnd));
    const mention={sourceText:node.text,sourceIndex:node.start,editorialRole:node.role==='context'||node.role==='destination'?'context' as const:'subject' as const};
    claims.push({role:node.role,mention,count:1,graphNodeId:node.id,...(person?{subject:'person',provider:'human-class' as const,classExact:person.exact,gender:person.gender}:{})});
   }
  }
 }else if(asserted)for(const [role,text] of roles){
  const span=text?exactSpan(caption,text):undefined;
  if(span&&!/^(?:upward|downward|left|right|up|down|here|there|away|fast|slowly|today|tomorrow|yesterday|above|below)$/iu.test(span.sourceText)&&!claims.some(c=>overlaps(c.mention,span)))claims.push({role,mention:{...span,editorialRole:role==='context'?'context':'subject'},count:1});
 }
 // Explicit physical relation complements may be absent from the old
 // SVO parser (e.g. "moves toward ..."). Preserve the source endpoint,
 // including an unsupported noun, rather than silently reporting success.
 if(asserted&&!graph.nodes.some(n=>n.confidence==='syntax')){
  const actor=claims.find(c=>c.role==='actor')??claims.find(c=>c.role==='subject');
  const link=/\b(?:towards?|away from|above|over|below|under|beneath|beside|next to|alongside|near|to the left of|to the right of|left of|right of|on|in|at)\s+((?:(?:the|a|an|this|that)\s+)?[\p{L}\p{M}]+(?:[ -][\p{L}\p{M}]+){0,3})/giu;
  if(actor)for(const match of caption.matchAll(link)){
   const raw=match[1],base=match.index!+match[0].lastIndexOf(raw);
   if(base<=actor.mention.sourceIndex||!raw)continue;
   const suffix=raw.split(/\s+(?:and|but|while|with|by|because|as|then|where|that|which|when|on|in|at|to|from)\b/iu)[0].trim();
   if(!suffix||/^(?:the|a|an|this|that)$/iu.test(suffix))continue;
   const m={sourceText:suffix,sourceIndex:base,editorialRole:'context' as const};
   const known=claims.find(c=>c!==actor&&overlaps(c.mention,m));
   if(known){if(!/^\b(?:on|in|at)\b/iu.test(match[0]))known.role='patient';}
   else claims.push({role:'context',mention:m,count:1});
  }
 }
 claims.sort((a,b)=>a.mention.sourceIndex-b.mention.sourceIndex);
 if(asserted&&!graph.edges.length&&/[\p{Script=Bengali}\p{Script=Devanagari}]/u.test(caption)){
  const named=claims.filter(c=>!!c.subject);
  if(named.length===2&&named.every(c=>c.count===1)&&localizedRelationAfter(caption,named[1].mention)){
   // A verified local postposition after the second role supplies the
   // spatial target even when the old SOV verb lexicon missed the action.
   named[0].role='actor';named[1].role='patient';
  }
 }

 return {claims,caption,action:asserted?graph.actions[0]?.lemma??graph.actions[0]?.text??sem?.action??physical?.text??null:null,asserted,graph};
}

export type PulseSpatialRelation='above'|'below'|'left'|'right'|'beside'|'toward'|'away'|'on'|'inside';
export function pulseSourceSpatialRelation(plan:PulseSourceContract){
 if(!plan.asserted)return;
 for(const edge of plan.graph.edges.filter(e=>e.asserted&&['above','below','left','right','beside','toward','away','on','inside'].includes(e.relation))){
  const actor=plan.claims.find(c=>c.graphNodeId===edge.from&&!!c.subject),target=plan.claims.find(c=>c.graphNodeId===edge.to&&!!c.subject);
  if(actor&&target&&actor!==target&&actor.count===1&&target.count===1)return {actor,target,kind:edge.relation as PulseSpatialRelation};
 }
 const actor=plan.claims.find(c=>c.role==='actor'),target=plan.claims.find(c=>c.role==='patient');
 if(!actor||!target||actor===target||actor.count!==1||target.count!==1)return;
 const left=actor.mention.sourceIndex<target.mention.sourceIndex?actor:target,right=left===actor?target:actor;
 const middle=plan.caption.slice(left.mention.sourceIndex+left.mention.sourceText.length,right.mention.sourceIndex).toLowerCase();
 // A relation is explicit, not inferred from two names. Exact English
 // prepositions only here; other supported localized context routes keep
 // priority until independently grounded role morphology is available.
 const patterns:[PulseSpatialRelation,RegExp][]=[
  ['away',/\baway from\b/u],['toward',/\b(?:towards?|approaches?)\b/u],
  ['left',/\b(?:to the left of|left of)\b/u],['right',/\b(?:to the right of|right of)\b/u],
  ['above',/\b(?:above|over)\b/u],['below',/\b(?:below|under|beneath)\b/u],
  ['beside',/\b(?:beside|near|next to|alongside)\b/u],
 ];
 const local=localizedRelationAfter(plan.caption,target.mention);
 const kind=patterns.find(([,rx])=>rx.test(middle))?.[0]??local;if(!kind)return;
 // Do not turn a figurative "argues over" or conceptual comparison into
 // a physical location merely because an incidental noun matches.
 if(!local&&!/^(?:be|fly|move|roll|float|drift|hover|sit|stand|rest|walk|run|swim|sail|cross|hang|rise|fall|approach|travel|pull|go|stay|lie)$/u.test(plan.action??''))return;
 return {actor,target,kind};
}
export interface PulseSourceCandidate {claim:PulseClaim;production:PulseVectorForgeProduction}
export function discoverPulseSourceCandidates(plan:PulseSourceContract,durationSec:number):PulseSourceCandidate[]{
 if(!plan.asserted)return [];
 return plan.claims.flatMap(claim=>{
  const setting=literalGeneralSettingMatch(plan.caption);
  if(!claim.subject||claim.role==='context'&&setting&&setting.sourceText.includes(claim.mention.sourceText)||claim.count<1||claim.count>4)return []; // complete counted/environmental native paths retain priority
  const actorAction=plan.graph.actions.find(a=>a.actorId===claim.graphNodeId&&a.asserted);
  let production=claim.provider==='human-class'?directPulseHumanClassGraphic(plan.caption,claim.mention,durationSec,actorAction?.lemma??null,claim.gender??'neutral'):directPulseExactRoleGraphic(plan.caption,claim.mention,durationSec,claim.subject);
  // Reuse a producer's existing source-owned pose rather than losing
  // it while splitting a multi-object sentence into individual requests.
  if(production&&claim.provider!=='human-class'&&claim.role==='actor'&&actorAction?.lemma&&/^(?:sit|walk|run|reach)$/u.test(actorAction.lemma)){
   const pose=({sit:'sitting',walk:'walking',run:'running',reach:'reaching upward'} as Record<string,string>)[actorAction.lemma];
   if(actorAction.lemma!=='reach'||/\bupward\b/iu.test(plan.caption)){
    const posed=directPulseVectorGraphic({caption:claim.mention.sourceText+' '+pose,durationSec,sourceDirected:true});
    if(posed?.subject===production.subject)production={...posed,sourceMention:claim.mention};
   }
  }
  if(!production||claim.subject&&production.subject!==claim.subject)return [];
  // A source-stated held/carried patient owns its own candidate. A
  // stock prop inside the existing actor artwork cannot become a second
  // unrelated carried object (many native human recipes include a bag).
  if(claim.role==='actor'&&(/^(?:hold|carry|lift|take|give)$/u.test(plan.action??'')&&plan.claims.some(c=>c.role==='patient'&&c.subject)||plan.claims.some(c=>c.role==='instrument'&&c.subject))){
   const separate=plan.claims.filter(c=>(c.role==='patient'||c.role==='instrument')&&c.subject);
   const kept=production.manifest.filter(entry=>{
    if(entry.role==='subject'||entry.role==='shadow'||entry.role==='background')return true;
    const named=[...collectPulseLiteralMentions(entry.name),...collectPulseCanonicalMentions(entry.name),...collectExistingPainterRoles(entry.name)].find(r=>r.mention.sourceText.toLowerCase()===entry.name.toLowerCase());
    return !named||named.subject===production!.subject||plan.claims.some(c=>!separate.includes(c)&&c.subject===named.subject);
   });
   if(kept.length&&kept.length!==production.manifest.length)production={...production,manifest:kept};
  }
  // Source action owns a recovered object. An automatic decorative
  // sway/float loop would otherwise block the real physical action adapter.
  if(literalPhysicalActionSpan(plan.caption)||literalActionIsStopped(plan.caption)){
   const clear=<T extends {animation?:{loop?:unknown}}>(part:T):T=>part.animation?{...part,animation:{...part.animation,loop:'none'}}:part;
   production={...production,manifest:production.manifest.map(clear),direction:{...production.direction,parts:production.direction.parts?.map(clear)}};
  }
  return [{claim,production}];
 });
}
const hand=(e:CanvasElement)=>e.locked||e.manualAdded||e.manualEdit||e.manualFields?.length||e.agentEdited;
const same=(a:PulseVisualSourceMention,b:PulseVisualSourceMention)=>overlaps(a,b);
const nativeGroups=(scene:Scene)=>scene.elements.filter(e=>!e.hidden&&e.opacity>.01&&e.semanticVisualObject?.role==='primary'&&e.vectorGraphic?.paths.length);
export function pulseSourceCoverage(scene:Scene,plan=planPulseSourceContract(scene.caption),hasGeometry:(e:CanvasElement)=>boolean=e=>!!e.vectorGraphic?.paths.some(p=>!p.hidden&&(p.appearance?.opacity??1)>.01&&p.nodes?.length>=2)){
 const groups=nativeGroups(scene).filter(hasGeometry);
 const visuallyOwned=plan.claims.filter(c=>groups.filter(e=>e.semanticVisualObject&&same(e.semanticVisualObject,c.mention)&&(!c.subject||e.semanticVisualObject.subject===c.subject)).length>=c.count||scene.elements.some(e=>!e.hidden&&e.opacity>.01&&hasGeometry(e)&&e.semanticVisualAnchor&&/^PulseCut (?:context|setting|object) · /u.test(e.label)&&e.semanticVisualAnchor.sourceText&&scene.caption.includes(e.semanticVisualAnchor.sourceText)&&exactSpan(scene.caption,e.semanticVisualAnchor.sourceText)&&overlaps(exactSpan(scene.caption,e.semanticVisualAnchor.sourceText)!,c.mention)));
 const approximated=visuallyOwned.filter(c=>c.provider==='human-class'&&!c.classExact);
 const covered=visuallyOwned.filter(c=>!approximated.includes(c));
 const relation=pulseSourceSpatialRelation(plan);
 const a=relation?groupsFor(scene,relation.actor):[],b=relation?groupsFor(scene,relation.target):[];
 const concealed=!!relation&&relation.kind==='inside'&&!a.length&&b.length>0&&/\b(?:closed|sealed|taped)\s+(?:wooden\s+|cardboard\s+)?(?:box|carton)\b/iu.test(plan.caption)&&scene.elements.some(e=>e.hidden&&e.semanticVisualObject?.role==='primary'&&same(e.semanticVisualObject,relation.actor.mention));
 const relationAssessment=relation&&b.length&&(a.length||concealed)&&['inside','on','above','below','left','right','beside'].includes(relation.kind)?{
  actor:relation.actor.mention.sourceText,target:relation.target.mention.sourceText,kind:relation.kind,
  ...(relation.kind==='on'?{mode:contactMode(plan,b)?'attachment':'support',...(relation.target.surfaceQualifier?{surfaceQualifier:relation.target.surfaceQualifier}:{})}:{}),
  ...(concealed?{concealed:true}:{}),
  represented:relation.kind==='inside'?a.length>0&&visiblyContained(a,b):relation.kind==='on'&&contactMode(plan,b)?visiblyContacting(a,b,plan):relation.kind==='on'&&!actualSupportSurface(b,plan)?false:spatiallySatisfied(boxOf(a,true),relation.kind==='on'?actualSupportSurface(b,plan)??boxOf(b,true):boxOf(b,true),relation.kind)
 }:undefined;
 return {...(relationAssessment?{relationAssessment}:{}),required:plan.claims.map(c=>c.mention.sourceText),covered:covered.map(c=>c.mention.sourceText),approximated:approximated.map(c=>c.mention.sourceText),unresolved:plan.claims.filter(c=>!covered.includes(c)).map(c=>c.mention.sourceText),action:plan.action,asserted:plan.asserted};
}
/** Independent source role candidate recovery. Only replace non-authored
 * automatic visuals when this actually adds source ownership. Do not
 * redraw established native special scenes, environmental contexts,
 * multiple counts, or imported media; no arbitrary asset substitution. */
export function composePulseSourceCandidates(scene:Scene,plan:PulseSourceContract,candidates:readonly PulseSourceCandidate[],ratio:AspectRatio,index:number):Scene{
 if(!plan.asserted||!candidates.length||scene.manualAdded||scene.manualFields?.length||scene.backgroundType==='image'||!!scene.backgroundImage||scene.elements.some(e=>!e.hidden&&hand(e)))return scene;
 const existing=nativeGroups(scene);
 const missing=candidates.filter(c=>existing.filter(e=>e.semanticVisualObject&&same(e.semanticVisualObject,c.claim.mention)&&e.semanticVisualObject.subject===c.production.subject).length<c.claim.count);
 if(!missing.length||existing.some(e=>!candidates.some(c=>same(e.semanticVisualObject!,c.claim.mention)&&e.semanticVisualObject!.subject===c.production.subject)))return scene;
 // Don't add a second partial graphic on top of existing complete
 // scene-specific context, evidence or author media.
 if(scene.elements.some(e=>!e.hidden&&(e.graphicKind||e.geoMotion||e.dataMotion||e.documentary||(e.semanticVisualAnchor?.role==='context'&&!!e.semanticVisualAnchor.sourceText&&/^PulseCut /u.test(e.label))||e.physicsMotion||e.label.startsWith('PulseCut context')||e.label.startsWith('PulseCut ocean'))))return scene;
 const expanded=candidates.flatMap(c=>Array.from({length:c.claim.count},()=>c));
 if(expanded.length>4)return scene;
 const relation=pulseSourceSpatialRelation(plan);
 const faceContact=relation?.kind==='on'&&isVerticalContact(plan,expanded.find(c=>c.claim===relation.target)?.production.graphic.paths??[]);
 const slots=expanded.map((c,i)=>{
  if(expanded.length>2&&relation&&!faceContact&&['on','above','below'].includes(relation.kind)&&expanded.includes(expanded.find(x=>x.claim===relation.actor)!)&&expanded.includes(expanded.find(x=>x.claim===relation.target)!)){
   if(c.claim===relation.actor)return relation.kind==='below'?{x:51,y:47,width:38,height:31}:{x:53,y:9,width:35,height:31};
   if(c.claim===relation.target)return relation.kind==='below'?{x:48,y:6,width:44,height:35}:{x:48,y:45,width:44,height:33};
   if(c.claim.role==='actor')return {x:5,y:12,width:39,height:65};
   if(c.claim.role==='instrument')return {x:32,y:12,width:18,height:23};
  }
  if(expanded.length===2&&relation){
   const actor=c.claim===relation.actor;
   if(relation.kind==='above'||relation.kind==='below'||relation.kind==='on'&&!faceContact){
    const high=relation.kind==='above'||relation.kind==='on'?actor:!actor;
    return high?{x:actor?12:24,y:5,width:50,height:32}:{x:24,y:41,width:57,height:38};
   }
   if(relation.kind==='left'||relation.kind==='right'){
    const left=relation.kind==='left'?actor:!actor;
    return {x:left?7:53,y:15,width:39,height:61};
   }
  }
  return expanded.length===1?{x:10,y:12,width:80,height:65}:expanded.length===2?{x:8+i*45,y:15,width:39,height:61}:{x:8+(i%2)*45,y:9+Math.floor(i/2)*38,width:39,height:35};
 });
 const prefix=scene.id+'-source-contract-'+index;
 // Some existing vector recipes include scenery whose paths have no
 // emitted manifest part. Frame the visible committed parts only.
 const actualDrawing=(production:PulseVectorForgeProduction)=>{
  const ids=new Set(production.manifest.flatMap(p=>p.pathIds));
  const paths=production.graphic.paths.filter(p=>ids.has(p.pathId??''));
  return paths.length&&!production.graphic.clips?.length?{title:production.graphic.title,paths}:production.graphic;
 };
 const create=(c:PulseSourceCandidate,i:number,slot=slots[i])=>pulseVectorForgeElements(c.production,sourceBoundVectorSlot(actualDrawing(c.production),slot,ratio,true,.88),prefix+'-'+i,10+i*20);
 let parts=expanded.flatMap((c,i)=>create(c,i));
 // A positive held-object composition can reuse an actual named hand
 // in the existing native artwork. This is static source staging, not
 // a new grasp rig or a claim of simulated contact.
 const hold=/^(?:hold|carry)$/u.test(plan.action??'')&&expanded.length===2;
 const operation=expanded.length===3&&expanded.some(c=>c.claim.role==='actor')&&expanded.some(c=>c.claim.role==='patient')&&expanded.some(c=>c.claim.role==='instrument');
 if(hold||operation){
  const ai=expanded.findIndex(c=>c.claim.role==='actor'),pi=expanded.findIndex(c=>c.claim.role===(operation?'instrument':'patient'));
  if(ai>=0&&pi>=0&&ai!==pi){
   const actor=create(expanded[ai],ai,operation?{x:5,y:9,width:49,height:69}:{x:20,y:9,width:60,height:69});
   const hands=actor.flatMap(e=>e.vectorGraphic?.paths.filter(p=>/^(?:Arm \/ (?:left|right) hand|Person arm (?:left|right) \/ Person hand (?:left|right))$/i.test(p.name)).flatMap(p=>{
    const f=generatedArtworkFootprint({title:e.label,paths:[p]});return f?[{x:e.x+(f.minX+f.maxX)*e.width/2000,y:e.y+(f.minY+f.maxY)*e.height/2000}]:[];
   })??[]);
   if(hands.length){
    const hand=hands.sort((a,b)=>b.x-a.x)[0],h=27,w=Math.min(32,h/(ratio==='16:9'?16/9:ratio==='9:16'?9/16:1));
    const patient=create(expanded[pi],pi,{x:Math.max(2,Math.min(98-w,hand.x-w*.26)),y:Math.max(2,Math.min(80-h,hand.y-h*.58)),width:w,height:h});
    const target=operation?expanded.flatMap((c,i)=>i!==ai&&i!==pi?create(c,i,{x:56,y:28,width:39,height:49}):[]):[];
    const held=[...actor,...patient,...target];
    if(held.every(e=>e.x>=-.01&&e.y>=-.01&&e.x+e.width<=100.01&&e.y+e.height<=100.01))parts=held;
   }
  }
 }
 const generated=parts.filter(e=>e.semanticVisualObject?.role==='primary');
 // Every accepted candidate must exist as actual editable independent geometry.
 if(generated.length!==expanded.length||parts.some(e=>e.x<-.01||e.y<-.01||e.x+e.width>100.01||e.y+e.height>100.01))return scene;
 const hide=(e:CanvasElement)=>!hand(e)&&(/^(?:Sentence illustration \/ |AssetVault · |Illustration stage|Color accent|Character ·|Subject ·|Topic illustration|Decorative pattern|Accent rule|Vector Forge \/ )/u.test(e.label)||e.label==='PulseCut kinetic headline');
 const setting=literalGeneralSettingMatch(plan.caption);
 // Actual stated setting uses the existing painter's separate background
 // and midground layers, never its unused generic hero.
 const drafted=setting?sentenceIllustrationElements(plan.caption,index,prefix+'-setting',0,ratio,{captions:[plan.caption],index:0,sourceDirected:true}):undefined;
 const context=drafted&&setting?drafted.elements.filter(e=>e.type==='image'&&/\/ Setting (?:background|midground)(?: \/|$)/u.test(e.label)).map(e=>({...e,label:e.label.replace(/^Sentence illustration \/ [^/]+ \/ /,'PulseCut setting · '),animation:'none' as const,delay:0,loopAnimation:'none' as const,motionTracks:undefined,semanticVisualAnchor:{sourceText:setting.sourceText,role:'context' as const}})):[];
 const high=Math.max(0,...context.map(e=>e.zIndex));
 return {...scene,...(context.length&&drafted?{backgroundType:'solid' as const,backgroundColor:drafted.background}:{}),elements:[...scene.elements.map(e=>hide(e)?{...e,hidden:true}:e),...context,...parts.map(e=>({...e,zIndex:e.zIndex+high+1}))]};
}


type GraphBox={left:number;right:number;top:number;bottom:number};
const boxOf=(items:CanvasElement[],paint:boolean):GraphBox=>{
 const bounds=items.map(e=>{
  const f=paint&&e.vectorGraphic?generatedArtworkFootprint(e.vectorGraphic):undefined;
  return f?{left:e.x+f.minX*e.width/1000,right:e.x+f.maxX*e.width/1000,top:e.y+f.minY*e.height/1000,bottom:e.y+f.maxY*e.height/1000}:{left:e.x,right:e.x+e.width,top:e.y,bottom:e.y+e.height};
 });
 return {left:Math.min(...bounds.map(b=>b.left)),right:Math.max(...bounds.map(b=>b.right)),top:Math.min(...bounds.map(b=>b.top)),bottom:Math.max(...bounds.map(b=>b.bottom))};
};
const groupsFor=(scene:Scene,claim:PulseClaim)=>{
 const p=nativeGroups(scene).find(e=>e.semanticVisualObject&&same(e.semanticVisualObject,claim.mention)&&(!claim.subject||claim.subject===e.semanticVisualObject.subject));
 const id=p?.semanticVisualObject?.groupId;
 return id?scene.elements.filter(e=>!e.hidden&&e.semanticVisualObject?.groupId===id):[];
};
/** Find actual open rim and occluding front of an existing editable
 * container. A mere closed box/cap or generic outer bounding rectangle
 * cannot certify containment. */
function nativeContainerOpening(parts:CanvasElement[]){
 const rims=parts.flatMap(e=>e.vectorGraphic?.paths.filter(p=>/^(?:Accent \/ rim|Body \/ rim|Rim)$/iu.test(p.name)&&p.closed&&p.fill!=='none').flatMap(p=>{
  const f=generatedArtworkFootprint({title:e.label,paths:[p]});
  return f?[{left:e.x+f.minX*e.width/1000,right:e.x+f.maxX*e.width/1000,top:e.y+f.minY*e.height/1000,bottom:e.y+f.maxY*e.height/1000}]:[];
 })??[]);
 const front=parts.filter(e=>e.vectorGraphic?.paths.some(p=>/^(?:Body|Body \/ front|Container body \/ front)$/iu.test(p.name)&&p.closed&&p.fill!=='none'));
 if(rims.length!==1||!front.length||parts.some(e=>e.vectorGraphic?.paths.some(p=>/\b(?:lid|cap|tape seam|closed top)\b/iu.test(p.name))))return;
 const rim=rims[0],face=boxOf(front,true);
 if(rim.right-rim.left<2||face.bottom-face.top<3||rim.top>face.top+2||rim.bottom<face.top-2)return;
 return {rim,face,frontZ:Math.min(...front.map(e=>e.zIndex))};
}
function visiblyContained(actor:CanvasElement[],container:CanvasElement[]){
 const opening=nativeContainerOpening(container);if(!opening)return false;
 const a=boxOf(actor,true),r=opening.rim,h=a.bottom-a.top;
 return h>1&&a.left>=r.left-.5&&a.right<=r.right+.5&&a.top<r.top-.5&&a.bottom>r.top+.5&&
   a.bottom<=opening.face.bottom+.5&&Math.min(...actor.map(e=>e.zIndex))<opening.frontZ&&
   Math.max(...actor.map(e=>e.zIndex))<opening.frontZ;
}
const mountAction=/^(?:hang|mount|attach|fix|nail|fasten|affix|pin|tape|secure|stick)$/u;
/** Actual existing face names, not a caption-to-stock-object guess. These
 * are opaque vertical surfaces, not generic actor bounding boxes. */
const verticalFaceName=/^(?:(?:Door body \/ )?House door|(?:House|Building|Wall) \/ (?:wall|side wall|front wall)|Trunk \/ trunk|(?:Door|Cabinet) \/ (?:panel|front panel|door panel)|(?:Wall panel|Door panel))$/iu;
/** Exact native face semantics; generic attachment cannot silently pick a
 * side or back. The explicit surface qualifier selects only a matching
 * actually painted path. */
function matchesContactFace(name:string,qualifier:SourceSurfaceQualifier|undefined):boolean{
 const n=name.toLowerCase().replace(/\s+/g,' ').trim();
 if(!qualifier)return verticalFaceName.test(name);
 if(qualifier==='front')return /(?:^| \/ )(?:front|[a-z]+ front|front wall|front panel|front face|house door|door panel|wall)$/u.test(n)&&!/(?:side|back) wall$/u.test(n);
 if(qualifier==='side')return /(?:^| \/ )(?:side|[a-z]+ side|side wall|side panel|side face)$/u.test(n);
 if(qualifier==='back')return /(?:^| \/ )(?:back|[a-z]+ back|back wall|back panel|back face)$/u.test(n);
 if(qualifier==='cover')return /(?:^| \/ )(?:cover|[a-z]+ cover)$/u.test(n);
 if(qualifier==='panel')return /(?:^| \/ )(?:panel|front panel|side panel|door panel|house door)$/u.test(n);
 if(qualifier==='wall')return /(?:^| \/ )(?:wall|front wall|side wall|back wall)$/u.test(n);
 return verticalFaceName.test(name)||/(?:^| \/ )(?:front|[a-z]+ front|face|front face)$/u.test(n);
}
function relationQualifier(plan:PulseSourceContract){return pulseSourceSpatialRelation(plan)?.target.surfaceQualifier;}
const explicitTop=/\b(?:atop|on top of|on the top of)\b/iu;
const featureContact=/\b(?:from|on|onto|to|through|in|inside)\s+(?:the |a |an )?(?:[\p{L}\p{M}]+[’']s?\s+)?(?:door\s+)?(?:knob|handle|hook|hinge|lock|keyhole|rim)\b/iu;
function isVerticalContact(plan:PulseSourceContract,paths:readonly {name:string;closed:boolean;fill:string}[]){
 if(explicitTop.test(plan.caption))return false;
 return mountAction.test(plan.action??'')||(!!relationQualifier(plan)||paths.some(p=>p.closed&&p.fill!=='none'&&verticalFaceName.test(p.name)))&&
  /^(?:be|rest|lie|put|place|set)$/u.test(plan.action??'');
}
const collateralShadow=(e:CanvasElement)=>!!e.vectorGraphic?.paths.length&&e.vectorGraphic.paths.every(p=>/^Ground shadow(?: \/|$)/iu.test(p.name));
type ContactPoint={x:number;y:number};
type ContactFace={bounds:GraphBox;ring:ContactPoint[];z:number;name:string;elementId:string;pathIndex:number};
function paintedFaceBounds(e:CanvasElement,p:NonNullable<CanvasElement['vectorGraphic']>['paths'][number]):GraphBox|undefined{
 const f=generatedArtworkFootprint({title:e.label,paths:[p]});
 return f?{left:e.x+f.minX*e.width/1000,right:e.x+f.maxX*e.width/1000,top:e.y+f.minY*e.height/1000,bottom:e.y+f.maxY*e.height/1000}:undefined;
}
function contactFaces(parts:CanvasElement[],qualifier?:SourceSurfaceQualifier):ContactFace[]{
 return parts.flatMap(e=>e.vectorGraphic?.paths.filter(p=>p.closed&&p.fill!=='none'&&matchesContactFace(p.name,qualifier)&&!p.contours?.length&&!p.hidden&&(p.appearance?.opacity??1)>.8).flatMap(p=>{
  const bounds=paintedFaceBounds(e,p);if(!bounds||bounds.right-bounds.left<2||bounds.bottom-bounds.top<4)return [];
  const ring=flattenNodes(p.nodes,true,8).map(v=>({x:e.x+v.x*e.width/1000,y:e.y+v.y*e.height/1000}));
  return [{bounds,ring,z:e.zIndex,name:p.name,elementId:e.id,pathIndex:e.vectorGraphic!.paths.indexOf(p)}];
 })??[]);
}
function contactObstacles(parts:CanvasElement[],face?:ContactFace,qualifier?:SourceSurfaceQualifier){
 return parts.flatMap(e=>e.vectorGraphic?.paths.filter((p,index)=>p.closed&&p.fill!=='none'&&
   !(face?.elementId===e.id&&face.pathIndex===index)&&
   ((!matchesContactFace(p.name,qualifier)&&/\b(?:window|door knob|knob|handle|hinge|door frame|door|lock|keyhole|plinth|sill)\b/iu.test(p.name))||
   !!face&&((e.zIndex>face.z)||e.id===face.elementId&&index>face.pathIndex)&&
    /\b(?:page|tape|bookmark|window|screen|display|door|knob|handle|hinge|lock|keyhole)\b/iu.test(p.name)&&(p.appearance?.opacity??1)>.7)).flatMap(p=>{
  const bounds=paintedFaceBounds(e,p);return bounds?[bounds]:[];
 })??[]);
}
/** The painted footprint, not transparent padding, must remain in
 * the real filled polygon and avoid actual visual hardware/features. */
function fitsContactFace(box:GraphBox,face:ContactFace,obstacles:GraphBox[]){
 const margin=Math.min(.65,(face.bounds.right-face.bounds.left)*.04,(face.bounds.bottom-face.bounds.top)*.04);
 if(box.left<face.bounds.left+margin||box.right>face.bounds.right-margin||box.top<face.bounds.top+margin||box.bottom>face.bounds.bottom-margin)return false;
 const xs=[box.left,(box.left+box.right)/2,box.right],ys=[box.top,(box.top+box.bottom)/2,box.bottom];
 if(!xs.every(x=>ys.every(y=>pointInRing(face.ring,x,y))))return false;
 return !obstacles.some(o=>collides(box,o));
}
function contactMode(plan:PulseSourceContract,target:CanvasElement[]){
 return isVerticalContact(plan,target.flatMap(e=>e.vectorGraphic?.paths??[]));
}
function visiblyContacting(actor:CanvasElement[],target:CanvasElement[],plan:PulseSourceContract){
 if(featureContact.test(plan.caption))return false; // no pretend knob/lock insertion
 const painted=actor.filter(e=>!e.hidden&&!collateralShadow(e));
 if(!painted.length)return false;
 const box=boxOf(painted,true),qualifier=relationQualifier(plan);
 return contactFaces(target,qualifier).some(face=>fitsContactFace(box,face,contactObstacles(target,face,qualifier))&&painted.every(e=>e.zIndex>face.z));
}

function actualSupportSurface(target:CanvasElement[],plan:PulseSourceContract){
 const open=nativeContainerOpening(target);
 // An arched handle is not a horizontal supporting surface. Only the
 // literal rim, when stated, authorizes rim contact; otherwise abstain.
 if(open)return /\bon (?:the )?rim of\b/iu.test(plan.caption)?open.rim:undefined;
 return boxOf(target,true);
}
function spatiallySatisfied(a:GraphBox,b:GraphBox,kind:PulseSpatialRelation){
 if(kind==='inside')return false;
 if(kind==='on')return a.bottom>=b.top-3&&a.bottom<=b.top+3&&(a.left+a.right)/2>=b.left&&(a.left+a.right)/2<=b.right;
 if(kind==='above')return a.bottom<b.top-.5;
 if(kind==='below')return b.bottom<a.top-.5;
 if(kind==='left')return a.right<b.left-.5;
 if(kind==='right')return b.right<a.left-.5;
 return a.right<b.left-.5||b.right<a.left-.5;
}
const collides=(a:GraphBox,b:GraphBox)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
/** Scene graph layout is separate from production: keep the existing
 * full-source native rig/paths whenever its relationship is already
 * correct. Only a contradicted explicit relation triggers native group
 * placement, preserving all original part IDs, paint and cue windows. */
export function applyPulseSourceGraphLayout(scene:Scene,plan:PulseSourceContract):Scene{
 const relation=pulseSourceSpatialRelation(plan);if(!relation||scene.manualAdded||scene.manualFields?.length)return scene;
 if(scene.elements.some(e=>!e.hidden&&(/^(?:Vector Forge \/ Environment|PulseCut context ·|PulseCut ocean|PulseCut setting ·)/u.test(e.label)||e.fullBleed&&e.semanticVisualAnchor?.role==='context')&&e.opacity>.01))return scene;
 const a=groupsFor(scene,relation.actor),b=groupsFor(scene,relation.target);
 if(!a.length||!b.length||a===b||a[0].semanticVisualObject?.groupId===b[0].semanticVisualObject?.groupId)return scene;
 const mount=relation.kind==='on'&&contactMode(plan,b);
 const protectedGroup=(e:CanvasElement)=>hand(e)||e.motionTracks&&Object.values(e.motionTracks).some(v=>v?.length)||e.layerLink||e.physicsMotion||e.depthMotion||e.graphicKind||e.exitAnimation&&e.exitAnimation!=='none';
 if([...a,...b].some(protectedGroup))return scene;
 const av=boxOf(a,true),bv=boxOf(b,true),support=relation.kind==='on'&&!mount?actualSupportSurface(b,plan):undefined;
 if(relation.kind==='on'&&!mount&&!support)return scene;
 if(relation.kind==='inside'?visiblyContained(a,b):mount?visiblyContacting(a,b,plan):spatiallySatisfied(av,support??bv,relation.kind))return scene;
 type Slot={x:number;y:number;width:number;height:number};
 function fit(items:CanvasElement[],slot:Slot,limit=1.25){
  const old=boxOf(items,false),w=old.right-old.left,h=old.bottom-old.top;
  const scale=Math.min(slot.width/w,slot.height/h,limit);
  const dx=slot.x+(slot.width-w*scale)/2-old.left*scale,dy=slot.y+(slot.height-h*scale)/2-old.top*scale;
  return items.map(e=>({...e,x:e.x*scale+dx,y:e.y*scale+dy,width:e.width*scale,height:e.height*scale}));
 }
 let aa:CanvasElement[],bb:CanvasElement[];
 if(relation.kind==='inside'){
  // Only actual source-owned open-vessel geometry can represent a
  // visible contained object. Align its center to the opening and
  // paint the container front above the lower portion: real occlusion,
  // not an arbitrary overlay or a fake closed-box cutaway.
  if(!/^(?:be|sit|stand|rest|lie|remain|stay)$/u.test(plan.action??''))return scene;
  if(!nativeContainerOpening(b)){
   // A closed opaque carton is the only truthful visible object if
   // the source explicitly says its contents are inside it. Leave
   // manual or imported layers untouched, and never fabricate cutaway.
   const explicitClosure=/\b(?:closed|sealed|taped)\s+(?:wooden\s+|cardboard\s+)?(?:box|carton)\b/iu.test(plan.caption);
   const closedTop=b.some(e=>e.vectorGraphic?.paths.some(p=>/^Box shell \/ Box top$/iu.test(p.name)));
   if(explicitClosure&&closedTop){
    const ids=new Set(a.map(e=>e.id));
    const centerSafe=nativeGroups(scene).length===2&&!scene.elements.some(e=>!e.hidden&&hand(e));
    const centered=centerSafe?fit(b,{x:12,y:10,width:76,height:70}):b,replacements=new Map(centered.map(e=>[e.id,e]));
    return {...scene,elements:scene.elements.map(e=>ids.has(e.id)?{...e,hidden:true}:replacements.get(e.id)??e)};
   }
   return scene;
  }
  bb=fit(b,{x:21,y:11,width:58,height:68});
  const opening=nativeContainerOpening(bb);if(!opening)return scene;
  const r=opening.rim,w=r.right-r.left,h=opening.face.bottom-opening.face.top;
  const scale=Math.min(1,w*.68/Math.max(.01,av.right-av.left),h*.9/Math.max(.01,av.bottom-av.top));
  const dx=(r.left+r.right)/2-(av.left+av.right)/2*scale,dy=r.top+(av.bottom-av.top)*scale*.38-av.bottom*scale;
  const topZ=Math.max(...a.map(e=>e.zIndex));
  aa=a.map(e=>({...e,x:e.x*scale+dx,y:e.y*scale+dy,width:e.width*scale,height:e.height*scale,zIndex:opening.frontZ-1-(topZ-e.zIndex)}));
 }else if(mount){
  const qualifier=relationQualifier(plan);
  if(featureContact.test(plan.caption)||!contactFaces(b,qualifier).length)return scene;
  // Reframe only these two actual source groups into a readable
  // contact shot, preserving every source path and relative transform.
  const centered=nativeGroups(scene).length===2&&!scene.elements.some(e=>!e.hidden&&hand(e));
  bb=centered?fit(b,{x:12,y:5,width:76,height:76},2.6):b;
  const faces=contactFaces(bb,qualifier);
  const visual=a.filter(e=>!collateralShadow(e));if(!visual.length)return scene;
  const source=boxOf(visual,true),w=source.right-source.left,h=source.bottom-source.top;
  const z=Math.max(...bb.map(e=>e.zIndex))+1,minZ=Math.min(...visual.map(e=>e.zIndex));
  let placed:CanvasElement[]|undefined;let bestScore=-Infinity;
  for(const face of faces){
   const r=face.bounds,sw=r.right-r.left,sh=r.bottom-r.top,obstacles=contactObstacles(bb,face,qualifier);
   for(const ratio of [.66,.55,.44,.34,.26]){
    const scale=Math.min(1,sw*ratio/Math.max(.01,w),sh*ratio/Math.max(.01,h));
    if(Math.min(w*scale,h*scale)<3.2||Math.max(w*scale,h*scale)<6)continue;
    for(const fy of [.45,.30,.58,.72,.18,.82])for(const fx of [.50,.35,.65,.22,.78]){
     const dx=r.left+sw*fx-(source.left+source.right)*scale/2,dy=r.top+sh*fy-(source.top+source.bottom)*scale/2;
     const trial=visual.map(e=>({...e,x:e.x*scale+dx,y:e.y*scale+dy,width:e.width*scale,height:e.height*scale,zIndex:z+e.zIndex-minZ}));
     const q=boxOf(trial,true);
     if(!fitsContactFace(q,face,obstacles)||trial.some(e=>e.x<0||e.y<0||e.x+e.width>100||e.y+e.height>100))continue;
     const score=(q.right-q.left)*(q.bottom-q.top)-Math.abs(fx-.5)*2-Math.abs(fy-.45)*2;
     if(score>bestScore){bestScore=score;placed=trial;}
    }
   }
  }
  if(!placed)return scene;
  aa=[...placed,...a.filter(collateralShadow).map(e=>({...e,hidden:true}))];
 }else if(relation.kind==='on'){
  // Actual painted support and subject footprint, not their transparent
  // crop padding. Use only a safe static contact arrangement. Do not
  // imply a physical simulation or fabricated contact animation.
  bb=b;
  const support=actualSupportSurface(b,plan);if(!support)return scene;
  const scale=Math.min(1,(support.right-support.left)*.87/Math.max(.01,av.right-av.left));
  const dx=(support.left+support.right)/2-(av.left+av.right)/2*scale,dy=support.top+.7-av.bottom*scale;
  aa=a.map(e=>({...e,x:e.x*scale+dx,y:e.y*scale+dy,width:e.width*scale,height:e.height*scale}));
 }else if(relation.kind==='above'||relation.kind==='below'){
  const top={x:15,y:7,width:70,height:30},bottom={x:13,y:43,width:74,height:37};
  aa=fit(a,relation.kind==='above'?top:bottom);bb=fit(b,relation.kind==='above'?bottom:top);
 }else{
  const left={x:6,y:13,width:39,height:63},right={x:55,y:13,width:39,height:63};
  aa=fit(a,relation.kind==='right'?right:left);bb=fit(b,relation.kind==='right'?left:right);
 }
 if([...aa,...bb].filter(e=>!e.hidden).some(e=>e.x<-.01||e.y<-.01||e.x+e.width>100.01||e.y+e.height>100.01))return scene;
 const anew=boxOf(aa.filter(e=>!e.hidden),true),bnew=boxOf(bb,true);
 const newSupport=relation.kind==='on'&&!mount?actualSupportSurface(bb,plan):undefined;
 if(relation.kind==='inside'?!visiblyContained(aa,bb):mount?!visiblyContacting(aa,bb,plan):relation.kind==='on'&&!newSupport||!spatiallySatisfied(anew,newSupport??bnew,relation.kind))return scene;
 const ids=new Set([...a,...b].map(e=>e.id));
 const others=nativeGroups(scene).filter(e=>!ids.has(e.id)).map(e=>boxOf(scene.elements.filter(x=>!x.hidden&&x.semanticVisualObject?.groupId===e.semanticVisualObject?.groupId),true));
 if(others.some(o=>(!collides(av,o)&&collides(anew,o))||(!collides(bv,o)&&collides(bnew,o))))return scene;
 const replacements=new Map([...aa,...bb].map(e=>[e.id,e]));
 return {...scene,elements:scene.elements.map(e=>replacements.get(e.id)??e)};
}

/** A verified static support/containment is a visual dependency, not two
 * unrelated role arrivals. Establish the actual native support no later
 * than its dependent object inside the SAME original cue. The original
 * source timing evidence and caption/audio clocks are kept verbatim;
 * only automatic visual clip/entrance handles may change. */
export function establishPulseStaticDependencyTiming(scene:Scene):Scene{
 if(scene.manualAdded||scene.manualFields?.length||!scene.captionRows?.length)return scene;
 const plan=planPulseSourceContract(scene.caption),relation=pulseSourceSpatialRelation(plan);
 if(!relation||!['on','inside'].includes(relation.kind)||!plan.asserted||
    !/^(?:be|sit|stand|rest|lie|remain|stay|hang|mount|attach|fix|nail|fasten|affix|pin|tape|secure|stick)$/u.test(plan.action??''))return scene;
 const assessment=pulseSourceCoverage(scene,plan).relationAssessment;
 if(!assessment||!assessment.represented&&!assessment.concealed)return scene;
 const countPhrase=(text:string,phrase:string)=>{const all=editorialWords(text),needle=editorialWords(phrase);return needle.length?all.reduce((n,_,i)=>n+Number(needle.every((word,j)=>all[i+j]===word)),0):0;};
 const actorRows=scene.captionRows.filter(row=>countPhrase(row.text,relation.actor.mention.sourceText)===1);
 const targetRows=scene.captionRows.filter(row=>countPhrase(row.text,relation.target.mention.sourceText)===1);
 if(actorRows.length!==1||targetRows.length!==1||actorRows[0]!==targetRows[0])return scene;
 const row=actorRows[0];
 if(!Number.isFinite(row.startSec)||!Number.isFinite(row.endSec)||row.startSec<-.001||row.endSec>scene.duration+.001||row.endSec<=row.startSec)return scene;
 const a=groupsFor(scene,relation.actor),b=groupsFor(scene,relation.target);
 const primary=(parts:CanvasElement[])=>parts.find(e=>e.semanticVisualObject?.role==='primary');
 const actor=primary(a),target=primary(b);
 if(!target?.clipWindow||!target.semanticVisualTiming||!assessment.concealed&&(!actor?.clipWindow||!actor.semanticVisualTiming))return scene;
 const unsafe=(e:CanvasElement)=>hand(e)||!e.clipWindow||!e.semanticVisualTiming||
  !!e.motionTracks&&Object.values(e.motionTracks).some(v=>v?.length)||e.layerLink||e.physicsMotion||e.depthMotion||e.particleForge||e.typeMotion||e.dataMotion||e.geoMotion||e.documentary||e.graphicKind||e.fullBleed||e.sceneParts?.length||e.exitAnimation&&e.exitAnimation!=='none';
 if([...a,...b].some(unsafe))return scene;
 const onset=assessment.concealed?Math.max(0,row.startSec):actor!.clipWindow!.start;
 if(onset<row.startSec-.003||onset>row.endSec-.06||target.clipWindow.end<=onset+.06||
    b.some(e=>e.clipWindow!.end<=onset+.06))return scene;
 const latestVisible=Math.max(...b.map(e=>e.clipWindow!.start+Math.max(0,e.delay)+(e.animation==='none'?0:e.animDuration??.3)));
 const establish=latestVisible>onset+.001;
 const replacements=new Map<string,CanvasElement>();
 if(establish){
  for(const e of b)replacements.set(e.id,{...e,clipWindow:{start:Math.min(e.clipWindow!.start,onset),end:e.clipWindow!.end},
   // Establish a static, fully visible supporting scene before the
   // object; do not present native slide/scale as moving its surface.
   animation:'none',delay:0,animDuration:0,loopAnimation:'none'});
 }
 // A fade is non-spatial; native slide/zoom can move a dependent away
 // from its actual support during entrance. Preserve the actor's
 // original onset, source timing and part geometry, but reveal together.
 if(a.length&&!assessment.concealed&&a.some(e=>e.animation!=='none'&&e.animation!=='fade'||e.delay>.001||e.loopAnimation&&e.loopAnimation!=='none')){
  const fade=a.some(e=>e.animation!=='none');
  for(const e of a)replacements.set(e.id,{...e,animation:fade?'fade':'none',delay:0,animDuration:fade?Math.min(.25,(e.clipWindow!.end-e.clipWindow!.start)*.4):0,loopAnimation:'none'});
 }
 return replacements.size?{...scene,elements:scene.elements.map(e=>replacements.get(e.id)??e)}:scene;
}
