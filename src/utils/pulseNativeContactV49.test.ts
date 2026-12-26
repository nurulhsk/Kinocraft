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
test('real native door face receives explicit source objects without top-floating or covering knob',()=>{
 for(const ratio of ['16:9','9:16'] as const)for(const [caption,subject] of [
 ['A brass key rests on a wooden door.','key'],['A small clock is mounted on a door.','wall clock'],['A lantern hangs on a door.','lantern'],['A key is attached to a door.','key'],['A wrench rests on a wooden door.','wrench']
 ] as const){
  const x=actual(caption,ratio),s=x.scene,a=group(s,subject),b=group(s,'door'),face=b.find(e=>e.vectorGraphic!.paths.some(p=>p.name==='Door body / House door'))!,knob=b.find(e=>e.vectorGraphic!.paths.some(p=>p.name==='Door knob / Door knob'))!;
  assert.ok(a.length&&face&&knob,caption+' '+ratio);
  assert.deepEqual(x.coverage?.unresolved,[]);
  assert.equal(x.coverage?.relationAssessment?.mode,'attachment');assert.equal(x.coverage?.relationAssessment?.represented,true,caption+' '+ratio);
  const q=paint(a),polygon=flattenNodes(face.vectorGraphic!.paths[0].nodes,true,8).map(v=>({x:face.x+v.x*face.width/1000,y:face.y+v.y*face.height/1000}));
  for(const xx of [q.l,q.r])for(const yy of [q.t,q.b])assert.ok(pointInRing(polygon,xx,yy));
  assert.ok(!overlap(q,paint([knob])));assert.ok(a.every(e=>e.zIndex>face.zIndex));
  assert.ok(a.every(e=>!/^Vector Forge \/ Ground shadow$/.test(e.label)));
  assert.ok(b.every(e=>e.clipWindow!.start<=primary(s,subject).clipWindow!.start+.001&&e.animation==='none'));
  const doorTiming=resolveSemanticLayerWindow({text:caption,startSec:0,endSec:6},{sourceText:primary(s,'door').semanticVisualObject!.sourceText,role:'subject'});
  assert.deepEqual(primary(s,'door').semanticVisualTiming,doorTiming);
  assert.equal(x.animated,0);
 }
});
test('existing house wall face can receive source clock without covering door/windows',()=>{
 const x=actual('A clock is mounted on a house.'),s=x.scene,a=group(s,'wall clock'),h=group(s,'house');
 assert.equal(x.coverage?.relationAssessment?.represented,true);assert.ok(a.length&&h.length);
 const wall=h.find(e=>e.vectorGraphic!.paths.some(p=>p.name==='House / wall'))!;
 assert.ok(wall&&a.every(e=>e.zIndex>wall.zIndex));
});
test('explicit atop, beside and unsupported surface controls do not become face mounts',()=>{
 const beside=actual('A small key lies beside a door.');
 assert.equal(beside.coverage?.relationAssessment?.kind,'beside');assert.ok(!overlap(paint(group(beside.scene,'key')),paint(group(beside.scene,'door'))));
 const top=actual('A bird sits on top of a door.');
 assert.equal(top.coverage?.relationAssessment?.mode,'support');assert.equal(top.coverage?.relationAssessment?.represented,true);
 const box=actual('A bottle rests atop a box.');
 assert.equal(box.coverage?.relationAssessment?.mode,'support');assert.equal(box.coverage?.relationAssessment?.represented,true);
 const unknown=actual('A clock is attached to a box.');
 assert.equal(unknown.coverage?.relationAssessment?.represented,false);
 const neg=actual('A clock is not attached to the door.');
 assert.ok(!neg.coverage?.relationAssessment?.represented);
});
test('manually edited attachment geometry is not moved by automatic relation layout',()=>{
 const caption='A key is attached to a door.',s=actual(caption).scene,k=primary(s,'key'),locked={...s,elements:s.elements.map(e=>e.id===k.id?{...e,locked:true}:e)};
 assert.equal(applyPulseSourceGraphLayout(locked,planPulseSourceContract(caption)),locked);
});
