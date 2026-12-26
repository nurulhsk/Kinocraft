import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover,resolveSemanticLayerWindow} from './semanticVisualBeats';
import {applyPulseGroupSourceMotion} from './semanticObjectMotion';
import {generatedArtworkFootprint} from './vectorComposition';
import {flattenNodes} from './vectorIllustratorControls';
import {pointInRing} from './vectorPathfinderStudio';
import {applyPulseSourceGraphLayout,planPulseSourceContract} from './pulseSourceContract';
const cat=getBuiltInAssetCatalog();
function actual(caption:string,ratio:'16:9'|'9:16'='16:9'){
 const cue={text:caption,startSec:0,endSec:6},base:Scene={id:'contact',title:caption,caption,duration:6,captionWindow:{startSec:0,endSec:6},captionRows:[cue],backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]};
 const r=executePulsePlan([[base],cat,[],[],ratio,[cue]],false,undefined,true),d=directOfflineEditorialScenes(r.scenes,ratio),s=applyPulseGroupSourceMotion(finalizeSemanticVoiceover(d.scenes,[cue]));
 return {scene:s.scenes[0],coverage:d.decisions[0].sourceCoverage,animated:s.animated};
}
const group=(s:Scene,subject:string)=>s.elements.filter(e=>!e.hidden&&e.semanticVisualObject?.subject===subject);
const primary=(s:Scene,subject:string)=>group(s,subject).find(e=>e.semanticVisualObject?.role==='primary')!;
const paint=(parts:ReturnType<typeof group>)=>{
 const p=parts.map(e=>{const f=generatedArtworkFootprint(e.vectorGraphic!)!;return{l:e.x+f.minX*e.width/1000,r:e.x+f.maxX*e.width/1000,t:e.y+f.minY*e.height/1000,b:e.y+f.maxY*e.height/1000};});
 return{l:Math.min(...p.map(x=>x.l)),r:Math.max(...p.map(x=>x.r)),t:Math.min(...p.map(x=>x.t)),b:Math.max(...p.map(x=>x.b))};
};
const overlap=(a:ReturnType<typeof paint>,b:ReturnType<typeof paint>)=>a.l<b.r&&a.r>b.l&&a.t<b.b&&a.b>b.t;

test('explicit qualified attachment verbs select real painted native front and side paths',()=>{
 for(const [caption,subject,host,qualifier,pathName] of [
 ['A small clock is affixed to the front of a box.','wall clock','box','front','Box shell / Box front'],
 ['A wrench is pinned on the front panel of a door.','wrench','door','front','Door body / House door'],
 ['A small lock is fastened on a box side.','lock','box','side','Box shell / Box side'],
 ['A lantern is taped to the face of a door.','lantern','door','face','Door body / House door'],
 ] as const){
  const x=actual(caption),a=group(x.scene,subject),b=group(x.scene,host);
  assert.deepEqual(x.coverage?.unresolved,[],caption);
  assert.equal(x.coverage?.relationAssessment?.surfaceQualifier,qualifier,caption);
  assert.equal(x.coverage?.relationAssessment?.represented,true,caption);
  const face=b.find(e=>e.vectorGraphic!.paths.some(p=>p.name===pathName));
  assert.ok(face,caption+': '+b.flatMap(e=>e.vectorGraphic!.paths.map(p=>p.name)).join(','));
  const path=face.vectorGraphic!.paths.find(p=>p.name===pathName)!;
  const polygon=flattenNodes(path.nodes,true,8).map(v=>({x:face.x+v.x*face.width/1000,y:face.y+v.y*face.height/1000}));
  const q=paint(a);
  for(const xx of [q.l,q.r])for(const yy of [q.t,q.b])assert.ok(pointInRing(polygon,xx,yy),caption);
  assert.ok(a.every(e=>e.zIndex>face.zIndex),caption);
  assert.ok(b.every(e=>e.clipWindow!.start<=primary(x.scene,subject).clipWindow!.start+.001),caption);
  assert.deepEqual(primary(x.scene,host).semanticVisualTiming,resolveSemanticLayerWindow({text:caption,startSec:0,endSec:6},{sourceText:primary(x.scene,host).semanticVisualObject!.sourceText,role:'subject'}));
  assert.equal(x.animated,0);assert.equal(x.scene.caption,caption);assert.equal(x.scene.duration,6);
 }
});
test('active source fastening keeps actor separate and relates patient to qualified host',()=>{
 const caption='A boy fastens a key to the front of a door.',plan=planPulseSourceContract(caption),x=actual(caption);
 const edge=plan.graph.edges.find(e=>e.relation==='on')!;
 assert.equal(plan.graph.nodes.find(n=>n.id===edge.from)?.role,'patient');
 assert.equal(plan.graph.nodes.find(n=>n.id===edge.to)?.role,'context');
 assert.equal(plan.claims.find(c=>c.subject==='door')?.surfaceQualifier,'front');
 assert.equal(x.coverage?.relationAssessment?.represented,true);
 assert.ok(group(x.scene,'key').length&&group(x.scene,'door').length);
 assert.equal(x.animated,0);
});
test('occluded and unrecognized host features must abstain; negation and support remain unambiguous',()=>{
 const cover=actual('A leaf is attached to the cover of a book.');
 assert.equal(cover.coverage?.relationAssessment?.surfaceQualifier,'cover');
 assert.equal(cover.coverage?.relationAssessment?.represented,false);
 const knob=actual('A key is attached to a door knob.');
 assert.ok(!knob.coverage?.relationAssessment?.represented);
 assert.ok(knob.coverage?.unresolved.length);
 const neg=actual('A key is not attached to the front of a door.');
 assert.ok(!neg.coverage?.relationAssessment?.represented);
 const top=actual('A bottle sits atop a wooden box.');
 assert.equal(top.coverage?.relationAssessment?.mode,'support');
 assert.equal(top.coverage?.relationAssessment?.represented,true);
 const side=actual('A key lies beside the front of a door.');
 assert.equal(side.coverage?.relationAssessment?.kind,'beside');
 assert.ok(!overlap(paint(group(side.scene,'key')),paint(group(side.scene,'door'))));
});
