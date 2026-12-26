import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {buildPulseSourceGraph,sourceGraphMotionOwners} from './pulseSourceGraph';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applyPulseGroupSourceMotion} from './semanticObjectMotion';
import {applyPulseSourceRoleReveals} from './pulseSequentialShot';
import {choosePulseFilmLook} from './pulseFilmStyle';
import {generatedArtworkFootprint} from './vectorComposition';
const catalog=getBuiltInAssetCatalog();
const base=(caption:string):Scene=>({id:'v45',title:caption,caption,duration:6,captionWindow:{startSec:0,endSec:6},backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]});
function actual(text:string,ratio:'16:9'|'9:16'='16:9'){
 const cue={text,startSec:0,endSec:6},r=executePulsePlan([[base(text)],catalog,[],[] ,ratio,[cue]],false,undefined,true),review=directOfflineEditorialScenes(r.scenes,ratio),timed=finalizeSemanticVoiceover(review.scenes,[cue]),motion=applyPulseGroupSourceMotion(timed),arrivals=applyPulseSourceRoleReveals(motion.scenes);
 return {r,review,timed,motion,arrivals};
}
const primary=(s:Scene)=>s.elements.filter(e=>!e.hidden&&e.semanticVisualObject?.role==='primary');
const groups=(s:Scene,e:ReturnType<typeof primary>[number])=>s.elements.filter(x=>!x.hidden&&x.semanticVisualObject?.groupId===e.semanticVisualObject!.groupId);
const paint=(s:Scene,e:ReturnType<typeof primary>[number])=>{
 const parts=groups(s,e).map(p=>{const b=generatedArtworkFootprint(p.vectorGraphic!)!;return{l:p.x+b.minX*p.width/1000,r:p.x+b.maxX*p.width/1000,t:p.y+b.minY*p.height/1000,b:p.y+b.maxY*p.height/1000};});
 return{l:Math.min(...parts.map(p=>p.l)),r:Math.max(...parts.map(p=>p.r)),t:Math.min(...parts.map(p=>p.t)),b:Math.max(...parts.map(p=>p.b))};
};
test('source syntax names unknown actors, patients, instruments and support relationships independently of drawing catalog',()=>{
 const t='A mechanic tightens a loose bolt with a wrench.',g=buildPulseSourceGraph(t);
 assert.deepEqual(g.nodes.map(n=>[n.role,n.text]),[['actor','A mechanic'],['patient','a loose bolt'],['instrument','a wrench']]);
 assert.equal(g.actions[0].text,'tightens');assert.equal(g.edges[0].relation,'with');
 for(const n of g.nodes)assert.equal(t.slice(n.start,n.end),n.text);
 const b=buildPulseSourceGraph('A boy puts a book on a desk.');
 assert.equal(b.edges[0].relation,'on');assert.equal(b.edges[0].from,b.nodes.find(n=>n.role==='patient')!.id);
 const a=actual(t);assert.deepEqual(a.review.decisions[0].sourceCoverage?.unresolved,['A mechanic','a loose bolt']);
 assert.deepEqual(primary(a.timed[0]).map(e=>e.semanticVisualObject!.subject),['wrench']);assert.equal(a.motion.animated,0);
});
test('unknown compound head never promotes a known material or token to a separate fabricated physical object',()=>{
 for(const [text,nouns,forbidden] of [
  ['A ball bearing rolls to the left.',['A ball bearing'],'ball'],
  ['A red paper cup is on the table.',['A red paper cup','the table'],'paper'],
 ] as const){
  const a=actual(text);assert.deepEqual(a.review.decisions[0].sourceCoverage?.unresolved,nouns);
  assert.ok(!primary(a.timed[0]).some(e=>e.semanticVisualObject!.subject===forbidden));assert.equal(a.motion.animated,0);
 }
});
test('actual source graph distinguishes moving patient from actor and keeps other literal role motionless',()=>{
 for(const [text,owner] of [['A worker pushes a box to the right.','a box'],['A box slides left beside a bucket.','A box'],['A green leaf falls beside a bottle.','A green leaf']] as const){
  const graph=buildPulseSourceGraph(text);assert.equal(sourceGraphMotionOwners(graph)[0].node.text,owner);
  const a=actual(text),s=a.motion.scenes[0],moving=primary(s).filter(e=>e.motionTracks?.x||e.motionTracks?.y);
  assert.equal(moving.length,1,text);assert.equal(a.motion.animated,1,text);
  assert.equal(moving[0].semanticVisualObject!.subject,text.includes('leaf')?'leaf':'box');
  assert.equal(s.caption,text);assert.equal(s.duration,6);
  assert.ok(primary(s).filter(e=>e!==moving[0]).every(e=>!e.motionTracks?.x&&!e.motionTracks?.y));
 }
});
test('actual source graph stages known support/contact and existing detailed native character classes',()=>{
 for(const ratio of ['16:9','9:16'] as const){
  const s=actual('A child sits on a box.',ratio).timed[0],a=primary(s).find(e=>e.semanticVisualObject!.subject==='child')!,b=primary(s).find(e=>e.semanticVisualObject!.subject==='box')!;
  assert.ok(a&&b);const aa=paint(s,a),bb=paint(s,b);
  assert.ok(Math.abs(aa.b-bb.t)<=3,'actual painted support contact '+ratio+': '+aa.b+' '+bb.t);
  assert.ok((aa.l+aa.r)/2>=bb.l&&(aa.l+aa.r)/2<=bb.r,ratio);
  const girl=actual('A girl carries a bag.',ratio),g=primary(girl.timed[0]),person=g.find(e=>e.semanticVisualObject!.subject==='person')!;
  assert.ok(person);assert.ok(groups(girl.timed[0],person).flatMap(e=>e.vectorGraphic!.paths).length>45,'detailed existing native human, not generic icon');
  assert.deepEqual(girl.review.decisions[0].sourceCoverage?.unresolved,[]);
  assert.equal(girl.motion.animated,0,'no fabricated gait/grasp');
 }
});
test('ordinary role arrival uses final original cue clock without magic sequence and preserves primary physical motion',()=>{
 const a=actual('A girl carries a bag.');
 assert.equal(a.arrivals.reveals,1);
 const bag=primary(a.arrivals.scenes[0]).find(e=>e.semanticVisualObject!.subject==='bag')!;
 assert.ok(bag.motionTracks?.opacity?.length);assert.ok(bag.clipWindow!.start>.18);
 const parts=groups(a.arrivals.scenes[0],bag);assert.ok(parts.every(e=>JSON.stringify(e.motionTracks?.opacity)===JSON.stringify(bag.motionTracks?.opacity)));
 assert.deepEqual(a.arrivals.scenes[0].captionRows,a.timed[0].captionRows);
 const b=actual('A worker pushes a box to the right.');const moving=primary(b.arrivals.scenes[0]).find(e=>e.semanticVisualObject!.subject==='box')!;
 assert.ok(moving.motionTracks?.x?.length,'source action remains after arrival');
});
test('film grammar activates only real complete source operation roles, not exact style words or missing objects',()=>{
 const a=actual('A worker strikes a box with a wrench.'),s=a.arrivals.scenes[0];
 assert.deepEqual(new Set(primary(s).map(e=>e.semanticVisualObject!.subject)),new Set(['worker','box','wrench']));
 assert.equal(a.arrivals.reveals,2);
 assert.equal(choosePulseFilmLook([s],'auto').sceneLooks?.[0].look,'reference-engineering-briefing-board');
 const u=actual('A mechanic tightens a loose bolt with a wrench.').arrivals.scenes[0];
 assert.ok(!choosePulseFilmLook([u],'auto').sceneLooks?.[0].reason.includes('actor, patient and instrument operation'));
 assert.equal(choosePulseFilmLook([s],'classic').look,'classic');
});
