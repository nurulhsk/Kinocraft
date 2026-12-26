import test from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement,Scene} from '../types/studio';
import {applyPulseEngineDecisions} from './pulseSceneApply';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {applyPulseGroupComparisons} from './pulseGroupComparison';
import {motionPose} from './motionComposer';
const caption='The tree grows while the flower shrinks.';
function generated(text=caption,ratio:'16:9'|'9:16'|'1:1'|'4:5'='16:9'){
 const s:Scene={id:'comparison',title:'Comparison',caption:text,duration:6,captionWindow:{startSec:0,endSec:6},elements:[],backgroundType:'solid',backgroundColor:'#152030',transition:'cut'};
 const r=directOfflineEditorialScenes(applyPulseEngineDecisions([s],undefined,ratio,undefined,{enableAutoFoley:false}).scenes,ratio);
 assert.ok(r.quality.ok);return r.scenes[0];
}
test('literal opposing editable vector groups share one size-change clock and remain rigid at 60fps',()=>{
 for(const ratio of ['16:9','9:16','1:1','4:5'] as const){
  const s=generated(caption,ratio),result=applyPulseGroupComparisons([s]);assert.equal(result.comparisons,1,ratio);
  const out=result.scenes[0];assert.deepEqual(out.elements.map(e=>e.id),s.elements.map(e=>e.id));
  for(const primary of out.elements.filter(e=>e.semanticVisualObject?.role==='primary')){
   const parts=out.elements.filter(e=>e.semanticVisualObject?.groupId===primary.semanticVisualObject?.groupId);
   const clip=primary.clipWindow!,len=clip.end-clip.start,expectedUp=primary.semanticVisualObject?.subject==='tree';
   assert.ok(parts.length>1);assert.equal(motionPose(primary,0,len).scale,expectedUp?.82:1);assert.equal(motionPose(primary,len,len).scale,expectedUp?1:.82);
   for(const part of parts){
    const old=s.elements.find(e=>e.id===part.id)!;assert.deepEqual(part.vectorGraphic,old.vectorGraphic);assert.deepEqual(part.vectorForge,old.vectorForge);assert.deepEqual(part.clipWindow,old.clipWindow);
    for(let f=0;f<=Math.floor(len*60);f++){
     const t=f/60,a=motionPose(primary,t,len),b=motionPose(part,t,len);
     assert.ok(Math.abs(a.scale-b.scale)<1e-7);
     assert.ok(Math.abs((b.x+part.width/2-a.x-primary.width/2)-(part.x+part.width/2-primary.x-primary.width/2)*a.scale)<1e-5);
     assert.ok(Math.abs((b.y+part.height/2-a.y-primary.height/2)-(part.y+part.height/2-primary.y-primary.height/2)*a.scale)<1e-5);
    }
   }
  }
  assert.equal(applyPulseGroupComparisons(result.scenes).comparisons,0);
 }
});
test('comparison abstains on unsupported data, uncertain claims, missing, authored or already moving parts',()=>{
 const s=generated(),alter=(patch:Partial<CanvasElement>)=>({...s,elements:s.elements.map(e=>e.semanticVisualObject?.role==='component'?{...e,...patch}:e)});
 for(const scene of [generated('The tree grows and the flower grows.'),{...s,caption:'The tree might grow while the flower shrinks.'},{...s,caption:'The tree increases while the flower decreases.'},{...s,caption:'The tree grows while the flower shrinks?'},alter({manualEdit:true}),alter({motionTracks:{scale:[{at:0,value:1,easing:'hold'}]}}),{...s,elements:s.elements.filter(e=>e.semanticVisualObject?.subject!=='flower')}]){
  const r=applyPulseGroupComparisons([scene]);assert.equal(r.comparisons,0,scene.caption);assert.equal(r.scenes[0],scene);
 }
});
