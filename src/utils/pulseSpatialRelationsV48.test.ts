import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applyPulseGroupSourceMotion} from './semanticObjectMotion';
import {generatedArtworkFootprint} from './vectorComposition';
import {buildPulseSourceGraph,sourceGraphMotionOwners} from './pulseSourceGraph';
import {literalActionIsStopped} from './offlineMotionExecution';
import {applyPulseSourceGraphLayout,planPulseSourceContract} from './pulseSourceContract';
const cat=getBuiltInAssetCatalog();
function actual(text:string,ratio:'16:9'|'9:16'='16:9'){
 const cue={text,startSec:0,endSec:6},base:Scene={id:'v48',title:text,caption:text,duration:6,captionWindow:{startSec:0,endSec:6},backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]};
 const r=executePulsePlan([[base],cat,[],[],ratio,[cue]],false,undefined,true),d=directOfflineEditorialScenes(r.scenes,ratio),timed=finalizeSemanticVoiceover(d.scenes,[cue]),motion=applyPulseGroupSourceMotion(timed);
 return {before:timed[0],after:motion.scenes[0],coverage:d.decisions[0].sourceCoverage,animated:motion.animated};
}
const group=(s:Scene,subject:string)=>s.elements.filter(e=>!e.hidden&&e.semanticVisualObject?.subject===subject);
const paint=(items:ReturnType<typeof group>)=>{const parts=items.map(e=>{const b=generatedArtworkFootprint(e.vectorGraphic!)!;return{l:e.x+b.minX*e.width/1000,r:e.x+b.maxX*e.width/1000,t:e.y+b.minY*e.height/1000,b:e.y+b.maxY*e.height/1000};});return{l:Math.min(...parts.map(p=>p.l)),r:Math.max(...parts.map(p=>p.r)),t:Math.min(...parts.map(p=>p.t)),b:Math.max(...parts.map(p=>p.b))};};
test('actual open basket contains three distinct native subjects through painted rim and foreground occlusion',()=>{
 for(const ratio of ['16:9','9:16'] as const)for(const [text,subject] of [
 ['A red apple rests inside a basket.','apple'],['A small ball sits within a basket.','ball'],['A green bottle stands inside a basket.','bottle'],
 ] as const){
  const a=actual(text,ratio),actor=group(a.after,subject),basket=group(a.after,'basket');
  assert.ok(actor.length&&basket.length,text+' '+ratio);
  assert.equal(a.coverage?.relationAssessment?.kind,'inside');assert.equal(a.coverage?.relationAssessment?.represented,true);
  const front=basket.find(e=>e.vectorGraphic!.paths.some(p=>p.name==='Body'))!,rim=basket.find(e=>e.vectorGraphic!.paths.some(p=>p.name==='Accent / rim'))!;
  assert.ok(front&&rim);const x=paint(actor),r=paint([rim]);
  assert.ok(x.l>=r.l-.5&&x.r<=r.r+.5);assert.ok(x.t<r.t&&x.b>r.t);
  assert.ok(actor.every(e=>e.zIndex<front.zIndex),'real front paint must occlude contained object');
  assert.ok(Math.abs((r.l+r.r)/2-50)<10,'coherent centered containment shot');
  assert.equal(a.after.duration,6);assert.equal(a.animated,0);
 }
});
test('explicit closed opaque container shows its closed native body, not a falsely visible beside object',()=>{
 for(const ratio of ['16:9','9:16'] as const){
 const a=actual('A small apple is inside a closed box.',ratio);
 assert.ok(group(a.after,'box').length);assert.equal(group(a.after,'apple').length,0);
 assert.ok(a.after.elements.some(e=>e.hidden&&e.semanticVisualObject?.subject==='apple'));
 assert.equal(a.coverage?.relationAssessment?.represented,false);assert.equal(a.coverage?.relationAssessment?.concealed,true);
 assert.ok(a.coverage?.unresolved.includes('apple'));assert.equal(a.animated,0);
 }
});
test('known rim is not a generic solid platform and an attachment is not top support',()=>{
 const a=actual('A bottle rests on a basket.');
 assert.equal(a.coverage?.relationAssessment?.mode,'support');assert.equal(a.coverage?.relationAssessment?.represented,false);
 const b=actual('A clock hangs on a tree.');
 assert.equal(b.coverage?.relationAssessment?.mode,'attachment');assert.equal(b.coverage?.relationAssessment?.represented,false);
 const attached=actual('A clock is attached to a box.');assert.equal(attached.coverage?.relationAssessment?.mode,'attachment');assert.equal(attached.coverage?.relationAssessment?.represented,false);
 const c=actual('A small apple sits atop a box.');
 assert.equal(c.coverage?.relationAssessment?.represented,true);
});
test('ordinary directional adverbs no longer invent patients and actual group translates',()=>{
 for(const ratio of ['16:9','9:16'] as const)for(const [text,subject,sign] of [
 ['A wooden box slides rightward.','box',1],['A leaf drifts leftwards.','leaf',-1],['A bicycle moves rightward beside a tree.','bicycle',1],
 ] as const){
 const a=actual(text,ratio);assert.deepEqual(a.coverage?.unresolved,[]);assert.equal(a.animated,1,text+' '+ratio);
 const owner=group(a.after,subject).filter(e=>e.motionTracks?.x?.length);assert.ok(owner.length);
 assert.ok(owner.every(e=>Math.sign(e.motionTracks!.x!.at(-1)!.value-e.motionTracks!.x![0].value)===sign));
 const graph=buildPulseSourceGraph(text);assert.ok(!graph.nodes.some(n=>/^(?:left|right)wards?$/i.test(n.text)));
 assert.equal(sourceGraphMotionOwners(graph)[0].node.role,'actor');
 }
});
test('explicit stop is one source action, not a fabricated object/action continuation; real generated fallback holds',()=>{
 for(const caption of ['A train comes to a stop.','A bird stops flying upward.','A cart stops moving to the right.']){
  const graph=buildPulseSourceGraph(caption);assert.equal(graph.actions[0].lemma,'stop');
  assert.equal(sourceGraphMotionOwners(graph).length,0);
  assert.ok(!graph.nodes.some(n=>/^(?:a stop|moving|flying)$/iu.test(n.text)));
  const a=actual(caption);assert.equal(a.animated,0);
  assert.ok(a.after.elements.filter(e=>!e.hidden&&(e.semanticVisualObject||/Sentence illustration \/ .+ \/ Hero /.test(e.label))).every(e=>!e.motionTracks?.x?.length&&!e.motionTracks?.y?.length&&!e.motionTracks?.scale?.length&&(!e.loopAnimation||e.loopAnimation==='none')));
 }
 assert.equal(literalActionIsStopped('A bus waits at a bus stop.'),false);
 assert.equal(literalActionIsStopped('A leaf moves to the right.'),false);
});
test('authored geometry is not rearranged or concealed by containment correction',()=>{
 const source='A red apple rests inside a basket.',a=actual(source);
 const actor=group(a.after,'apple')[0];const locked={...a.after,elements:a.after.elements.map(e=>e.id===actor.id?{...e,locked:true}:e)};
 assert.equal(applyPulseSourceGraphLayout(locked,planPulseSourceContract(source)),locked);
});
