import { pulseDraftTransition } from './pulseTransitionPolicy';
import {preservePulseIdentity} from './pulseVisualIdentity';
import {pulseBackground} from './pulseBackground';
import {stylePulseStatistic} from './pulseTypography';
import {directPulseColors} from './pulseColorDirection';
import {applyPulseLibraryMotion} from "./pulseLibraryMotion";
import { curatedAssetPhrases } from '../data/assetSemanticMetadata';
import { pulseRhythm } from './pulseRhythm';
import { pulseStoryReference } from './pulseStoryContinuity';
import {isPulseScaffolding,isPulseRestatement} from './pulseVisualNecessity';
import {pulseTransformationSubjects,choreographPulseTransformation} from './pulseTransformation';
import { pulseCausalSubjects, choreographPulseCause } from './pulseCausal';
import { choreographPulsePair } from "./pulseChoreography";
import { pulseDecisionPolicy, policyEntranceHistory } from './pulseDecisionPolicy';
import { preferredPulseEntrance, type PulsePreferences } from './pulsePreferences';
import { planPulseChapters, recentVisualPenalty } from './pulseLongForm';
import { pulseStoryMotifs } from './pulseStorytelling';
import { contextualConcept } from './pulseSemanticContext';
import { routePulseOperations } from './pulseEngineRouting';
import { validateTemplateSelection } from './pulseCommands';
import {canonicalTerms,exactAsset} from './pulseAssetNames';
import {isRealPulsePhoto,isCompiledPulseIllustration,hasVisiblePulsePhoto} from './pulseVisualRetention';
import { pulseEntranceOrder, pulseMeaningTracks, canCarryPulseVisual } from './pulseMotionDirection';
import { refinePulseHierarchy, emphasizePulseSubject } from './pulseVisualHierarchy';
import { choosePulseCandidate } from './pulseCandidateEvaluation';
import { optimizePulseComposition, spacePulseComposition } from './pulseMultiPass';
import { planPulseNarrative } from './pulseNarrative';
import { planPulseObjectMotion } from './pulseCinematic';
import { sceneDurationSec, sceneCaptionTiming, type SubtitleCue } from './subtitles';
import type { MotionTracks } from './motionComposer';
import type { CanvasElement, DetectedBeat, DetectedPause, LibraryAsset, Scene, AspectRatio } from '../types/studio';

const words = (s:string): string[] => s.toLowerCase().normalize('NFKC').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const stop = new Set('visual artwork procedural backdrop graphic shape vector svg editorial studio icon image photo illustration the a an of to in is are was were and or but it this that for with from on as by be have has had not at we you they he she icon image photo graphic vector illustration'.split(' '));
const terms = (s:string) => [...new Set(words(s).filter(w=>w.length>1&&!stop.has(w)))];
const aliases: Record<string,string> = {'পানি':'water','জল':'water','নদী':'river','গাছ':'tree','বন':'forest','টাকা':'money','কারখানা':'factory','বিদ্যুৎ':'electricity','पानी':'water','नदी':'river','पेड़':'tree','जंगल':'forest','पैसा':'money','कारखाना':'factory','बिजली':'electricity'};
const concepts: Record<string,string[]> = {water:['droplets','waves'],river:['waves','water'],forest:['tree','pine'],tree:['pine','leaf'],money:['coins','wallet'],electricity:['zap','battery'],energy:['zap','battery'],power:['zap'],pollution:['factory','smog'],technology:['computer','circuit'],death:['skull'],love:['heart'],fear:['shield'],time:['clock'],life:['heart','sprout'],human:['person','users'],people:['users'],earth:['globe'],world:['globe'],school:['book','graduation'],work:['briefcase'],home:['house'],night:['moon'],sun:['sun'],food:['utensils'],travel:['map','compass'],music:['music','audio']};
Object.assign(aliases, {'মানুষ':'human','জীবন':'life','মৃত্যু':'death','ভালোবাসা':'love','সময়':'time','পৃথিবী':'earth','সূর্য':'sun','চাঁদ':'moon','বাড়ি':'home','খাবার':'food','मनुष्य':'human','जीवन':'life','मृत्यु':'death','प्यार':'love','समय':'time','पृथ्वी':'earth','सूरज':'sun','चाँद':'moon','घर':'home','भोजन':'food'});
Object.assign(concepts,{moon:['moon'],science:['atom','microscope'],space:['planet','orbit','rocket'],health:['heart','stethoscope'],computer:['monitor','laptop'],ocean:['waves','fish'],rain:['cloud','droplets'],growth:['sprout','trending'],war:['shield','swords'],poverty:['wallet','house'],communication:['message','phone']});
// Phrase-level intent: modifiers are not independent visual subjects.
const phraseConcepts: Record<string,string[]> = {
 'clean energy':['solar panel','wind','zap','battery'], 'renewable energy':['solar panel','wind','zap'],
 'clean technology':['cpu','circuit board','microchip','computer'], 'clean transportation':['electric car','car front','bus','train front','bike'],
 'electric vehicle':['car front','car','battery charging'], 'solar energy':['solar panel','sun'],
 'earth rotates':['globe','earth'],
};
const modifiers=new Set('clean renewable sustainable green modern new old important major global local electric digital advanced very more less its rotates rotate rotating axis around through bringing make makes use uses using'.split(' '));
function visualIntents(text:string, focusFrom:number) {
 const matches=[...text.toLowerCase().normalize('NFKC').matchAll(/[\p{L}\p{M}\p{N}]+/gu)];
 const tokens=matches.map(m=>m[0]);
 const result:{query:string; alternatives:string[]; at:number; key:string; explicit:boolean; semantic?:boolean}[]=[];

 for(let j=0;j<tokens.length;j++){
  const w=tokens[j];
  const phrase=Object.keys(phraseConcepts).find(p=>tokens.slice(j,j+words(p).length).join(' ')===p);
  if(phrase){result.push({query:phrase,alternatives:phraseConcepts[phrase],at:j,key:phrase,explicit:true});j+=words(phrase).length-1;continue;}
  const {match:semantic,ambiguous}=contextualConcept(tokens,j,focusFrom);
  // An unresolved polyseme is not an explicit visual instruction.
  // Abstain from this word, then continue looking for grounded subjects.
  if(ambiguous)continue;
  if(semantic){const {concept,length}=semantic;result.push({query:tokens.slice(j,j+length).join(' '),alternatives:[...concept.representations],at:j,key:concept.id,explicit:false,semantic:true});j+=length-1;continue;}
  if(stop.has(w)||modifiers.has(w)||w.length<2)continue;
  const root=aliases[w]??w;
  result.push({query:w,alternatives:[],at:j,key:root,explicit:false});
 }
 return result;
}
const expand = (s:string) => [...new Set(terms(s).flatMap(w=>{const root=aliases[w]??w;const singular=root.replace(/s$/,'');return [w,root,singular,...(concepts[root]??concepts[singular]??[])];}))];
const safeAsset = (a:LibraryAsset) => {const t=a.elementTemplate;return !t.hidden && !t.layerLink && (t.type==='vector-icon'&&!!t.lucideIconName || t.type==='image'&&!!(t.imageUrl||t.vectorForge) || t.type==='pattern-visual'&&!!t.patternKind || t.type==='graphic-shape'&&!!t.graphicShapeKind) && !t.chartValues && !t.dataMotion && !t.geoMotion && !t.documentary;};
export function buildPulseAssetIndex(catalog:readonly LibraryAsset[]) {
 return catalog.filter(safeAsset).map(asset=>({asset,name:new Set(terms(asset.name)),canonicalName:new Set(canonicalTerms(asset.name)),tags:new Set(terms(asset.tags.join(' '))), description:new Set(terms(asset.description)), curated:curatedAssetPhrases(asset).map(p=>words(p))}));
}
type Index = ReturnType<typeof buildPulseAssetIndex>;
function visualKey(a:LibraryAsset){const t=a.elementTemplate;return t.lucideIconName?`icon:${t.lucideIconName}`:t.imageUrl?`image:${t.imageUrl}`:t.patternKind?`pattern:${t.patternKind}`:t.graphicShapeKind?`shape:${t.graphicShapeKind}`:a.id;}
function pick(index:Index, text:string, used:Set<string>, previous:Set<string>, covered:Set<string>, recent:ReadonlyMap<string,number>, sceneIndex:number, ratio:AspectRatio, selected:readonly LibraryAsset[], statistic:boolean, contextTokens:readonly string[], at:number) {
 const direct=terms(text), query=expand(text); const shortlist:{asset:LibraryAsset;score:number}[]=[];
 for(const item of index){const key=visualKey(item.asset);if(used.has(key))continue;
 const literal=direct.filter(w=>item.name.has(w)); const exact=query.filter(w=>item.name.has(w)); const tags=query.filter(w=>item.tags.has(w));
 const semanticPhrase=item.curated.some(p=>p.length===1?direct.includes(p[0]):p.some(w=>direct.includes(w))&&contextTokens.some((_,i)=>i<=at&&at<i+p.length&&p.every((w,j)=>contextTokens[i+j]===w)));
 if(!exact.length && (!item.asset.isCustom||!tags.length) && !semanticPhrase)continue;
 const fresh=exact.filter(w=>!covered.has(w)).length;
 const representation=item.asset.elementTemplate.type==='image'?5:item.asset.elementTemplate.type==='vector-icon'?3: -8;
 const value=representation+(semanticPhrase?18:0)+literal.length*12+exact.length*5+fresh*6+Math.min(3,tags.length)*2+Math.min(2,query.filter(w=>item.description.has(w)).length)+(item.asset.isCustom?4:0)+(item.asset.elementTemplate.type==='image'?3:0)-(previous.has(key)?9:recentVisualPenalty(recent.get(key),sceneIndex))-Math.max(0,item.name.size-exact.length)*2;
 if(value>0){shortlist.push({asset:item.asset,score:value});shortlist.sort((a,b)=>b.score-a.score);if(shortlist.length>4)shortlist.pop();}}
 return choosePulseCandidate(shortlist,selected,ratio,statistic);
}
export function selectPulseAccents(beats:readonly DetectedBeat[], pauses:readonly DetectedPause[], start:number,duration:number) {
 const selected:number[]=[];
 const candidates=beats.filter(b=>Number.isFinite(b.timeSec)&&b.timeSec>=start+.25&&b.timeSec<=start+duration-.55&&b.strength>=.48&&!pauses.some(p=>b.timeSec>=p.startSec&&b.timeSec<=p.endSec)).sort((a,b)=>Number(b.isPrimary)-Number(a.isPrimary)||b.strength-a.strength||a.timeSec-b.timeSec);
 for(const b of candidates){const t=b.timeSec-start;if(selected.every(v=>Math.abs(v-t)>=.8))selected.push(t);if(selected.length>=Math.min(3,Math.max(1,Math.floor(duration/1.5))))break;}
 return selected.sort((a,b)=>a-b);
}
export function directPulseLayers(scenes:readonly Scene[], catalog:readonly LibraryAsset[], beats:readonly DetectedBeat[], pauses:readonly DetectedPause[], ratio:AspectRatio, cues:readonly SubtitleCue[]=[], preferences:PulsePreferences={enabled:false,counts:{}}):Scene[] {
 const sortedPauses=[...pauses].sort((a,b)=>a.startSec-b.startSec);
 const index=buildPulseAssetIndex(catalog); const narrative=planPulseNarrative(scenes.map(s=>s.caption)); const recurringAssets=new Map<string,LibraryAsset>(); const chapters=planPulseChapters(scenes.map(s=>s.caption)); const recent=new Map<string,number>(); let start=0; let previous=new Set<string>(); let previousScene:Scene|undefined; let previousAssets:LibraryAsset[]=[];
 return scenes.map((scene,sceneIndex)=>{
 if(sceneIndex>0&&chapters[sceneIndex]!==chapters[sceneIndex-1]){recurringAssets.clear();}
 const d=sceneDurationSec(scene), text=scene.caption.trim(), used=new Set<string>(), covered=new Set<string>(), elements:CanvasElement[]=[];
 // Actual already-selected media is not an empty compiler draft. Preserve
 // it here instead of replacing it with a generic AssetVault icon.
 if(scene.motionDraft||hasVisiblePulsePhoto(scene)){start+=d;previousScene=scene;previous=new Set();previousAssets=[];return scene;}
 const accents=selectPulseAccents(beats,pauses,start,d); const portrait=ratio!=='16:9';
 const add=(props:Partial<CanvasElement>&Pick<CanvasElement,'type'|'label'|'x'|'y'|'width'|'height'>)=>{elements.push({id:`${scene.id}-directed-${elements.length}`,color:'#F4F6F8',fontSize:32,opacity:1,animation:'none',delay:0,zIndex:elements.length,...props});};
 const fallback = (kind: 'pattern-visual'|'graphic-shape') => {
 const candidates=index.filter(i=>i.asset.elementTemplate.type===kind&&!used.has(visualKey(i.asset)));
 return candidates.sort((a,b)=>(recent.get(visualKey(a.asset))??-1)-(recent.get(visualKey(b.asset))??-1))[0]?.asset;
 };
 // Estimate word onsets within the caption's actual speech window, excluding breath pauses.
 const timing=sceneCaptionTiming(scene);
 const tokens=words(text);
 const spans:{start:number;end:number}[]=[];
 let cursor=timing.start;
 for(const p of sortedPauses){
 const lo=Math.max(timing.start,p.startSec-start), hi=Math.min(timing.end,p.endSec-start);
 if(hi<=lo||hi<=cursor)continue;
 if(lo>cursor)spans.push({start:cursor,end:lo});cursor=Math.max(cursor,hi);
 }
 if(cursor<timing.end)spans.push({start:cursor,end:timing.end});
 const activeDuration=spans.reduce((n,p)=>n+p.end-p.start,0);
 const weights=tokens.map(w=>Math.max(1,Array.from(w).length));
 const total=weights.reduce((a,b)=>a+b,0)||1;
 let consumed=0;
 const onsets=weights.map(w=>{let remaining=activeDuration*consumed/total;consumed+=w;
 for(const p of spans){const len=p.end-p.start;if(remaining<len)return p.start+remaining;remaining-=len;}
 return timing.start+(timing.end-timing.start)*(consumed-w)/total;});
 // Use recognized timestamps only when the entire cue still matches the spoken tokens.
 const cue=cues[sceneIndex];
 const recognized=(cue?.wordTimes??[]).flatMap(w=>words(w.text).map(token=>({token,time:w.startSec,end:w.endSec})));
 const aligned=cue?.text===scene.caption&&recognized.length===tokens.length&&recognized.length>0&&recognized.every((w,i)=>w.token===tokens[i]&&Number.isFinite(w.time)&&Number.isFinite(w.end)&&w.end>=w.time&&w.time>=start+timing.start-.002&&w.time<=start+timing.end+.002&&(!i||w.time>=recognized[i-1].time));
 if(aligned)recognized.forEach((w,i)=>{onsets[i]=Math.max(timing.start,Math.min(timing.end,w.time-start));});
 const assets:LibraryAsset[]=[];const entries:number[]=[];
 const remember=(a:LibraryAsset,entry:number)=>{assets.push(a);entries.push(entry);used.add(visualKey(a));terms(a.name).forEach(w=>covered.add(w));};
 const context=narrative[sceneIndex];
 const reference=pulseStoryReference(text,previousAssets,sceneIndex>0&&chapters[sceneIndex]===chapters[sceneIndex-1]);
 const proposedRoutes=routePulseOperations(text,catalog,d-timing.start);
 const routes=validateTemplateSelection(scene.id,proposedRoutes,catalog)?proposedRoutes:[];
 const routed=routes.length>0;
 for(const route of routes)remember(route,timing.start);
 const intents=visualIntents(text,context.focusFrom).filter(v=>!context.negated.has(v.at));
 const seenConcepts=new Set<string>();
 const explicit=intents.filter(v=>v.explicit);
 // A plain clause normally has one focal subject; explicit lists retain each item.
 const listLike=/[,;]|\b(?:and|or)\b|এবং|और/u.test(text)||tokens.filter(w=>!stop.has(w)&&!modifiers.has(w)).length===tokens.length;
 // Prefer an approved metaphor only when the complete idiom is present and its asset exists.
 const motifs=pulseStoryMotifs(text,context.negated).filter(m=>m.visuals.some(v=>{const q=terms(v);return index.some(a=>q.length>0&&a.name.size===q.length&&q.every(w=>a.name.has(w)));}));
 const storyIntents=motifs.map(m=>({query:m.phrase,alternatives:[...m.visuals],at:m.at,key:`motif:${m.phrase}`,explicit:true,semantic:false}));
 const causal=pulseCausalSubjects(text);
 const causalIntents=causal&&!explicit.length&&!storyIntents.length?[causal.causeAt,causal.effectAt].map(at=>intents.find(v=>v.at===at)).filter((v):v is typeof intents[number]=>!!v):[];
 const transformation=pulseTransformationSubjects(text);
 const transformationIntents=transformation&&!explicit.length&&!storyIntents.length?[transformation.sourceAt,transformation.targetAt].map(at=>intents.find(v=>v.at===at)).filter((v):v is typeof intents[number]=>!!v):[];
 const causalPair=causalIntents.length===2||transformationIntents.length===2;
 const candidates=explicit.length?explicit:storyIntents.length?storyIntents:transformationIntents.length===2?transformationIntents:causalPair?causalIntents:intents;
 // Contrast and causal clauses can contain two meaningful focal subjects, not arbitrary filler.
 const relational=!causalPair&&!listLike&&!explicit.length&&context.focusFrom>0&&['contrast','cause'].includes(context.relation);
 const selectedSides=new Set<number>();
 let lastSelected:typeof intents[number]|undefined;
 for(const intent of routed?[]:candidates){
 const side=Number(intent.at>=context.focusFrom);
 if(seenConcepts.has(intent.key)||(relational&&selectedSides.has(side)))continue;
 if(!causalPair&&!relational&&!intent.explicit&&!intent.semantic&&context.relation==='statement'){
  if(isPulseScaffolding(intent.query,intent.at,tokens))continue;
  if(lastSelected&&candidates.some(target=>target.at>=intent.at&&isPulseRestatement(lastSelected!.query,target.query,tokens.slice(lastSelected!.at+1,target.at))))continue;
 }
 const entry=Math.min(onsets[intent.at]??timing.start,Math.max(timing.start,d-(aligned?.001:.08)));
 // A whole, exactly named raster asset in any supported script outranks
 // a symbolic representation. Never infer that a loose tag is a photo
 // match, and keep contextual/negation checks before the lookup.
 let match:LibraryAsset|undefined=exactAsset(index,intent.query,used,visualKey,true);
 if(!match&&intent.explicit){
  // Match complete phrases before individual aliases; never select a generic modifier.
  for(const phrase of [intent.query,...intent.alternatives]){
   const q=terms(phrase);
   match=index.filter(v=>!used.has(visualKey(v.asset))&&q.length>0&&q.every(w=>v.name.has(w))&&v.name.size===q.length).sort((a,b)=>Number(b.asset.elementTemplate.type==='image')-Number(a.asset.elementTemplate.type==='image')||Number(!!b.asset.isCustom)-Number(!!a.asset.isCustom)||a.asset.id.localeCompare(b.asset.id))[0]?.asset;
   if(match)break;
  }
 }
 if(!match&&intent.semantic){
  for(const representation of intent.alternatives){
   const q=terms(representation);
   match=index.filter(v=>!used.has(visualKey(v.asset))&&q.length>0&&q.every(w=>v.name.has(w))&&v.name.size===q.length).sort((a,b)=>Number(b.asset.elementTemplate.type==='image')-Number(a.asset.elementTemplate.type==='image')||Number(!!b.asset.isCustom)-Number(!!a.asset.isCustom)||a.asset.id.localeCompare(b.asset.id))[0]?.asset;
   if(match)break;
  }
 }
 if(!match&&!intent.explicit&&!intent.semantic){
 const remembered=context.recurring.has(intent.query)?recurringAssets.get(intent.key):undefined;
 match=reference&&terms(reference.name).includes(intent.query)&&!used.has(visualKey(reference))?reference:remembered&&!used.has(visualKey(remembered))?remembered:pick(index,intent.query,used,previous,covered,recent,sceneIndex,ratio,assets,/\d\s*(?:%|percent|million|billion|crore|lakh)/i.test(text),tokens,intent.at);
 }
 if(!match)continue;
 remember(match,entry);lastSelected=intent;seenConcepts.add(intent.key);selectedSides.add(side);
 if(context.recurring.has(intent.query))recurringAssets.set(intent.key,match);
 if(!causalPair&&!listLike&&!explicit.length&&!relational)break;
 }
 const compiled=scene.elements.filter(e=>!e.hidden&&isCompiledPulseIllustration(e));
 const chosenRealPhoto=assets.some(a=>isRealPulsePhoto(a.elementTemplate));
 if(compiled.length&&!routed&&!chosenRealPhoto){
  // Keep the source compiler's intentional composition, not a replacement
  // generic icon. The downstream engine may still replace an unsupported
  // draft with verified source-grounded independent artwork.
  start+=d;previousScene=scene;previous=used;previousAssets=assets;return scene;
 }
 if(!assets.length){const abstract=fallback('pattern-visual')??fallback('graphic-shape');if(abstract)remember(abstract,0);}
 const usedEntrances:CanvasElement['animation'][]=[];
 const figure=routed?undefined:text.match(/[\p{Nd}]+(?:[.,][\p{Nd}]+)*(?:\s*(?:%|percent\b|million\b|billion\b|crore\b|lakh\b|শতাংশ|কোটি|লক্ষ|प्रतिशत|करोड़|लाख))/iu)?.[0];
 const statistic=!!figure&&d>=1.5;
 const baseline=optimizePulseComposition(assets,ratio,context.relation,statistic);
 const policy=pulseDecisionPolicy(text,context.relation,routed,listLike);
 const spacedLayouts=spacePulseComposition(refinePulseHierarchy(assets,ratio,context.relation,statistic,baseline,policy.protectedLayout),statistic,policy.protectedLayout||!!causalPair||relational||explicit.length>0);
 const layouts=emphasizePulseSubject(text,assets,spacedLayouts,statistic,routed||context.relation!=='statement'||causalPair||relational||explicit.length>0||storyIntents.length>0);
 const assetLayer=(asset:LibraryAsset,i:number)=>{
 const t=structuredClone(asset.elementTemplate);
 const onset=entries[i];
 // Small anticipation only inside the same active speech span; never reveal in a breath or leading silence.
 const speechSpan=spans.find(p=>onset>=p.start&&onset<p.end);
 const entry=aligned||i===0?onset:Math.max(speechSpan?.start??onset,entries[i-1],onset-.09);
 // Keep the composition intact through breath pauses and until the next scene.
 const end=d, length=end-entry;
 
 const tracks:MotionTracks={};
 const emphasis=beats.some(b=>b.strength>=.72&&Math.abs(b.timeSec-start-onset)<=.18);
 const rhythm=pulseRhythm(text,length,emphasis,policy,pulseEntranceOrder(t.type,layouts[i],context.relation,text,emphasis),i===0&&previousScene?.elements.filter(e=>e.label.startsWith('AssetVault · ')).length===1?previousScene.elements.find(e=>e.label.startsWith('AssetVault · '))?.animation:undefined);
 const motionDuration=routed?Math.min(emphasis?.18:.24,Math.max(.03,length*.35)):rhythm.duration;
 const active=accents.filter(v=>v>entry+motionDuration+.12&&v<Math.min(end-.5,(entries[i+1]??end)-.25));
 if(active.length){tracks.scale=[{at:0,value:1,easing:'linear'},...active.flatMap(v=>[{at:(v-entry-.12)/length,value:1,easing:'ease-out' as const},{at:(v-entry)/length,value:i===0?1.06:1.04,easing:'smooth' as const},{at:(v-entry+.25)/length,value:1,easing:'linear' as const}]),{at:1,value:1,easing:'linear'}];}

 const ordered=rhythm.ordered;
 const animation=preferredPulseEntrance(preferences,t.type,ordered,policyEntranceHistory(policy,usedEntrances),policy.protectPreference(emphasis));
 usedEntrances.push(animation);
 // Native exits fade during the last .45s; reserve them for a genuine final tail.
 const exit:NonNullable<CanvasElement['exitAnimation']>=sceneIndex===scenes.length-1&&d-timing.end>=.45&&length>=1.2?'fade-out':'none';
 // A sole source-matched native module is the visual, not a small icon.
 // Keep its canvas large and leave the native caption band available.
 const [x,y,width,height]=routed&&assets.length===1?[4,5,92,76]:layouts[i];
 add({...t,type:t.type,label:`AssetVault · ${asset.name}`,x,y,width,height,locked:false,hidden:false,layerLink:undefined,physicsMotion:undefined,depthMotion:undefined,motionTracks:!policy.allowMeaningTracks?undefined:pulseMeaningTracks(text,assets.length,length,motionDuration,tracks),particleForge:undefined,soundFx:undefined,loopAnimation:'none',exitAnimation:exit,animation,easing:'ease-out',animDuration:motionDuration,delay:0,clipWindow:{start:entry,end},text:undefined,...(t.type==='vector-icon'?{badgeStyle:'minimal' as const}:{})});
 };
 assets.forEach(assetLayer);
 if(!choreographPulseTransformation(text,elements,routed)&&!choreographPulsePair(text,elements,routed))choreographPulseCause(text,elements,routed);
 applyPulseLibraryMotion(text,elements,policy.protectedLayout||statistic);
 // Only literal figures with units, not full narration duplicated as headings.

 if(figure&&d>=1.5){const figureToken=words(figure)[0];const figureIndex=figureToken?tokens.indexOf(figureToken):-1;const entry=onsets[figureIndex]??timing.start;if(d-entry>=.35)add({type:'heading',label:'Narrated statistic',text:figure,x:8,y:82,width:84,height:12,fontSize:portrait?34:42,animation:'slide-up',exitAnimation:sceneIndex===scenes.length-1&&d-timing.end>=.45&&d-entry>=1.2?'fade-out':'none',animDuration:.18,clipWindow:{start:entry,end:d}});}
 const backgroundColor=pulseBackground(scene,elements,assets,policy.protectedLayout||statistic||!!causalPair||relational||explicit.length>0||storyIntents.length>0);
 const styledScene={...scene,backgroundColor};
 for(let i=0;i<elements.length;i++)elements[i]=stylePulseStatistic(elements[i],styledScene,portrait);
 if(!policy.protectedLayout){const styled=directPulseColors([{...styledScene,elements}],assets)[0];for(let i=0;i<elements.length;i++)elements[i]=styled.elements[i];}
 const identity=preservePulseIdentity(styledScene,elements,assets,previousScene,previousAssets,sceneIndex>0&&chapters[sceneIndex]===chapters[sceneIndex-1],policy.protectedLayout||statistic||!!causalPair||relational||explicit.length>0||storyIntents.length>0);
 for(let i=0;i<elements.length;i++)elements[i]=identity[i];
 // Background never moves (owner 2026-12-24): the lean-in/out
 // lives on the separate object layer, not a whole-frame camera.
 // A camera the user set by hand stays hers.
 const objectMotion=policy.allowCamera?planPulseObjectMotion(elements,d,context,text,previousScene?.elements):undefined;
 if(objectMotion)for(let i=0;i<elements.length;i++)elements[i]=objectMotion[i];
 // Only her hand-set camera (manual marker) survives; an unmarked
 // enabled camera is an older auto build's leftover.
 const cameraMotion=scene.cameraMotion?.enabled&&scene.cameraMotion.manual?scene.cameraMotion:undefined;
 // A true match cut is safe only when both scenes have identical static geometry,
 // the new clip already starts at the boundary, and neither camera moves.
 const sameBackground=!!previousScene&&previousScene.backgroundType==='solid'&&scene.backgroundType==='solid'&&previousScene.backgroundColor===backgroundColor;
 if(previousScene&&!previousScene.cameraMotion?.enabled&&!cameraMotion?.enabled&&policy.allowCarry){
  for(const e of elements){if(e.type==='heading'||e.type==='animated-graphic')continue;const old=previousScene.elements.find(p=>p.label===e.label);if(canCarryPulseVisual(old,e,sceneDurationSec(previousScene),sameBackground))e.animation='none';}
 }
 for(const key of used)recent.set(key,sceneIndex); previous=used;start+=d;
 // A matched photo supersedes compiled artwork visually, but its existing
 // editable layers remain in the draft, hidden rather than discarded.
 const priorCompiled=chosenRealPhoto?scene.elements.filter(isCompiledPulseIllustration).map(e=>({...e,hidden:true})):[];
 const result:Scene={...styledScene,elements:[...priorCompiled,...elements],cameraMotion,...pulseDraftTransition(scene)};
 previousAssets=assets;previousScene=result;return result;
 });
}
