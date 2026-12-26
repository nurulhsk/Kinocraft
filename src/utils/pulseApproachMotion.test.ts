import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene,CanvasElement} from '../types/studio';
import {applyPulseEngineDecisions} from './pulseSceneApply';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {applyPulseApproachMotion} from './pulseApproachMotion';
import {motionPose} from './motionComposer';
function generated(caption:string,ratio:'16:9'|'9:16'|'1:1'|'4:5'='16:9'){
 const s:Scene={id:'approach',title:'approach',caption,duration:6,captionWindow:{startSec:0,endSec:6},elements:[],backgroundType:'solid',backgroundColor:'#152030',transition:'cut'};
 const r=directOfflineEditorialScenes(applyPulseEngineDecisions([s],undefined,ratio,undefined,{enableAutoFoley:false}).scenes,ratio);assert.ok(r.quality.ok);return r.scenes[0];
}
test('native boat approaches stationary lighthouse or bridge; group remains attached without collision',()=>{
 for(const [caption,subject] of [['The boat approaches the lighthouse.','boat'],['The boat approaches the bridge.','boat']]){
  const s=generated(caption),result=applyPulseApproachMotion([s]);assert.equal(result.approaches,1,caption);
  const out=result.scenes[0],parts=out.elements.filter(e=>e.semanticVisualObject?.subject===subject),target=out.elements.filter(e=>e.semanticVisualObject&&e.semanticVisualObject.subject!==subject);
  assert.ok(parts.length>1&&target.length>1);assert.ok(target.every(e=>e===s.elements.find(o=>o.id===e.id)));
  assert.ok(out.elements.filter(e=>!e.semanticVisualObject).every(e=>e===s.elements.find(o=>o.id===e.id)));
  const primary=parts.find(e=>e.semanticVisualObject?.role==='primary')!,clip=primary.clipWindow!,len=clip.end-clip.start;
  const axis=primary.motionTracks?.x?'x':'y',dim=axis==='x'?'width':'height';
  if(subject==='boat')assert.equal(axis,'x');
  const before=motionPose(primary,0,len)[axis],after=motionPose(primary,len,len)[axis];
  assert.ok(Math.abs(after-before)>2);
  const bound=(e:CanvasElement[])=>[Math.min(...e.map(p=>p[axis])),Math.max(...e.map(p=>p[axis]+p[dim]))];
  const fixed=bound(target),bounds=bound(parts);
  for(let f=0;f<=Math.floor(len*60);f++){
   const t=f/60,d=motionPose(primary,t,len)[axis]-primary[axis];
   assert.ok(bounds[1]+d<fixed[0]||bounds[0]+d>fixed[1]);
   for(const e of parts){
    const old=s.elements.find(o=>o.id===e.id)!;assert.deepEqual(e.vectorGraphic,old.vectorGraphic);assert.deepEqual(e.vectorForge,old.vectorForge);assert.deepEqual(e.clipWindow,old.clipWindow);
    assert.ok(Math.abs(motionPose(e,t,len)[axis]-e[axis]-d)<1e-5);
   }
  }
  assert.equal(applyPulseApproachMotion(result.scenes).approaches,0);
 }
});
test('uncertain, mismatched, wheeled, or authored approach is not invented',()=>{
 const s=generated('The boat approaches the lighthouse.');
 for(const v of [generated('The bicycle approaches the bridge.'),generated('The bee approaches the flower.'),{...s,caption:'The boat might approach the lighthouse.'},{...s,caption:'The boat approaches the lighthouse?'},{...s,caption:'The boat approaches the flower.'},{...s,elements:s.elements.map(e=>e.semanticVisualObject?.subject==='boat'?{...e,manualEdit:true}:e)}]){
  assert.equal(applyPulseApproachMotion([v]).scenes[0],v);
 }
});

test('literal boat departure increases distance while remaining on waterline and inside the visible frame',()=>{
 for(const ratio of ['16:9','9:16','1:1','4:5'] as const){
  const input=generated('The boat sails away from the lighthouse.',ratio);
  const result=applyPulseApproachMotion([input]);
  assert.equal(result.departures,1,ratio);assert.equal(result.approaches,0);
  const out=result.scenes[0],boat=out.elements.filter(e=>e.semanticVisualObject?.subject==='boat'),lighthouse=out.elements.filter(e=>e.semanticVisualObject?.subject==='lighthouse');
  assert.ok(boat.length>1&&lighthouse.length>1);
  assert.ok(lighthouse.every(e=>e===input.elements.find(o=>o.id===e.id)));
  const p=boat.find(e=>e.semanticVisualObject?.role==='primary')!,len=p.clipWindow!.end-p.clipWindow!.start;
  const fixed=lighthouse.find(e=>e.semanticVisualObject?.role==='primary')!;
  assert.ok(Math.abs(motionPose(p,len,len).x-fixed.x)>Math.abs(motionPose(p,0,len).x-fixed.x));
  for(let f=0;f<=Math.floor(len*60);f++){
   const t=f/60,dx=motionPose(p,t,len).x-p.x;
   for(const e of boat){const pose=motionPose(e,t,len);assert.ok(Math.abs(pose.x-e.x-dx)<1e-5);assert.ok(pose.x>=1-1e-6&&pose.x+e.width<=99+1e-6);assert.equal(pose.y,e.y);}
  }
 }
});
