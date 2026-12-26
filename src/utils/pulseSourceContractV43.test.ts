import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applyPulseGroupSourceMotion} from './semanticObjectMotion';
import {planPulseSourceContract,pulseSourceCoverage,pulseSourceSpatialRelation} from './pulseSourceContract';
const catalog=getBuiltInAssetCatalog();
function actual(text:string,ratio:'16:9'|'9:16'='16:9',original?:Scene){
 const cue={text,startSec:0,endSec:6},scene:Scene=original??{id:'v43',title:text,caption:text,duration:6,captionWindow:{startSec:0,endSec:6},backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]};
 const r=executePulsePlan([[scene],catalog,[],[],ratio,[cue]],false,undefined,true);
 const edited=directOfflineEditorialScenes(r.scenes,ratio),timed=finalizeSemanticVoiceover(edited.scenes,[cue]);
 return {r,edited,timed,motion:applyPulseGroupSourceMotion(timed)};
}
const primary=(s:Scene)=>s.elements.filter(e=>!e.hidden&&e.semanticVisualObject?.role==='primary');
test('pre-production recovers existing manual native canonical geometry, counts and exact original source identity',()=>{
 for(const [caption,subjects] of [['A farmer watches a bird.',['farmer','bird']],['Two birds sit.',['bird','bird']],['The old man carries a basket.',['elderly','basket']],['দুটি পাখি বসে।',['bird','bird']],['दो पक्षी बैठे हैं।',['bird','bird']]] as const){
  const a=actual(caption),s=a.timed[0];
  assert.deepEqual(primary(s).map(e=>e.semanticVisualObject!.subject),subjects,caption);
  assert.equal(a.r.enginePlan.instructions.find(i=>i.role==='primary')?.operation,'vector-illustration');
  assert.deepEqual(a.edited.decisions[0].sourceCoverage?.unresolved,[]);
  assert.equal(new Set(primary(s).map(e=>e.semanticVisualObject!.groupId)).size,subjects.length);
  for(const e of primary(s)){const o=e.semanticVisualObject!;assert.equal(caption.slice(o.sourceIndex,o.sourceIndex+o.sourceText.length),o.sourceText);assert.ok(e.vectorGraphic?.paths.length);}
  assert.equal(s.caption,caption);assert.equal(s.duration,6);
  assert.ok(a.edited.quality.ok);
 }
});
test('source relative staging and actual editable group motion use named actor/target roles, not background',()=>{
 for(const ratio of ['16:9','9:16'] as const)for(const [caption,kind] of [['A bird flies over a house.','above'],['A bird flies toward a tree.','toward'],['A bird flies away from a house.','away']] as const){
  const a=actual(caption,ratio),s=a.motion.scenes[0],actor=primary(s).find(e=>e.semanticVisualObject!.subject==='bird')!,target=primary(s).find(e=>e!==actor)!;
  assert.equal(pulseSourceSpatialRelation(planPulseSourceContract(caption))?.kind,kind);
  assert.equal(a.motion.animated,1,caption+' '+ratio);
  assert.ok(actor.motionTracks?.x?.length,caption);
  assert.ok(!target.motionTracks?.x&&!target.motionTracks?.y);
  if(kind==='above')assert.ok(actor.y+actor.height<target.y,caption);
  const keys=actor.motionTracks!.x!;assert.ok(kind==='away'?keys.at(-1)!.value<keys[0].value:keys.at(-1)!.value>keys[0].value);
  assert.deepEqual(s.captionRows,a.timed[0].captionRows);assert.equal(s.duration,6);
 }
});
test('existing multilingual direction contract drives actual canonical object motion; same stationary source remains still',()=>{
 for(const caption of ['পাখি উপরে উড়ে যায়।','पक्षी ऊपर उड़ता है।']){
  const a=actual(caption);assert.equal(a.motion.animated,1,caption);const p=primary(a.motion.scenes[0])[0];assert.ok(p.motionTracks?.y?.length);
  assert.ok(p.motionTracks!.y!.at(-1)!.value<p.motionTracks!.y![0].value);
 }
 assert.equal(actual('দুটি পাখি বসে।').motion.animated,0);
});
test('literal location painter is used without reintroducing an unrelated generic hero',()=>{
 const caption='A woman carries a basket in a market.',a=actual(caption),s=a.timed[0];
 assert.deepEqual(primary(s).map(e=>e.semanticVisualObject!.subject),['woman','basket']);
 assert.ok(s.elements.some(e=>!e.hidden&&e.label.startsWith('PulseCut setting · ')&&e.semanticVisualAnchor?.sourceText.includes('market')));
 assert.deepEqual(a.edited.decisions[0].sourceCoverage?.unresolved,[]);
 assert.equal(a.motion.animated,0,'unsupported carry articulation must not be fabricated');
});
test('unsupported role stays unresolved even when another named actor can be generated; generic art cannot satisfy literal coverage',()=>{
 for(const [caption,missing] of [['An astronaut holds a telescope.','An astronaut'],['A motor spins a fan.','A motor'],['A tiny bird rests on a branch.','a branch']] as const){
  const a=actual(caption);assert.ok(a.edited.decisions[0].sourceCoverage?.unresolved.includes(missing),caption);
  assert.equal(a.motion.animated,0,caption);
  assert.ok(a.edited.decisions[0].review.some(r=>r.includes('Unresolved literal source roles')));
 }
 const a=actual('An astronaut holds a telescope.');assert.deepEqual(primary(a.timed[0]).map(e=>e.semanticVisualObject!.subject),['telescope']);
 const h={...a.timed[0],elements:a.timed[0].elements.map(e=>e.semanticVisualObject?{...e,hidden:true}:e)};
 assert.ok(pulseSourceCoverage(h).unresolved.includes('telescope'));
});
test('negation, hypothetical and manual source protection; native factual mechanism remains prioritized',()=>{
 for(const caption of ['A bird might fly over a house.','A bird will not fly over a house.'])assert.equal(actual(caption).motion.animated,0);
 const base=actual('A bird flies over a house.').timed[0];const manual={...base,elements:base.elements.map(e=>e.semanticVisualObject?{...e,locked:true}:e)};
 assert.equal(actual(base.caption,'16:9',manual).motion.animated,0);
 const blood=actual('How blood circulates');assert.ok(blood.timed[0].elements.some(e=>!e.hidden&&e.graphicKind==='vm-blood-circulation'));
});
