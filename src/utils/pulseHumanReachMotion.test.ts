import test from 'node:test';
import assert from 'node:assert/strict';
import type {AspectRatio,CanvasElement,Scene} from '../types/studio';
import {applyPulseEngineDecisions} from './pulseSceneApply';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {applyPulseHumanReachMotion} from './pulseHumanReachMotion';
import {motionPose} from './motionComposer';
const caption='A person reaches upward beside a tree.';
function generated(c=caption,ratio:AspectRatio='16:9'){
 const s:Scene={id:'reach',title:'reach',caption:c,duration:6,captionWindow:{startSec:0,endSec:6},elements:[],backgroundType:'solid',backgroundColor:'#152030',transition:'cut'};
 const r=directOfflineEditorialScenes(applyPulseEngineDecisions([s],undefined,ratio,undefined,{enableAutoFoley:false}).scenes,ratio);
 assert.ok(r.quality.ok);return r.scenes[0];
}
test('raising arm uses the actual shoulder pivot across all four canvas ratios, at every 60fps sample',()=>{
 for(const aspect of ['16:9','9:16','1:1','4:5'] as const){
  const s=generated(caption,aspect),r=applyPulseHumanReachMotion([s],aspect);
  assert.equal(r.reaches,1,aspect);
  const out=r.scenes[0],arm=out.elements.find(e=>e.semanticVisualObject?.partId==='arm-near')!,original=s.elements.find(e=>e.id===arm.id)!;
  assert.ok(out.elements.filter(e=>e.id!==arm.id).every(e=>e===s.elements.find(o=>o.id===e.id)));
  assert.deepEqual(arm.vectorGraphic,original.vectorGraphic);assert.deepEqual(arm.clipWindow,original.clipWindow);
  const [w,h]=aspect.split(':').map(Number),ratio=w/h,path=arm.vectorGraphic!.paths.find(p=>p.pathId==='near-arm')!;
  const px=arm.x+arm.width*(path.nodes[0].x+path.nodes[5].x)/2000,py=arm.y+arm.height*(path.nodes[0].y+path.nodes[5].y)/2000;
  const dx=(px-arm.x-arm.width/2)*ratio,dy=py-arm.y-arm.height/2;
  const len=arm.clipWindow!.end-arm.clipWindow!.start;
  assert.equal(motionPose(arm,0,len).rotation,30);assert.equal(motionPose(arm,len,len).rotation,0);
  for(let f=0;f<=Math.floor(len*60);f++){
   const p=motionPose(arm,f/60,len),r=p.rotation*Math.PI/180;
   const x=p.x+arm.width/2+(dx*Math.cos(r)-dy*Math.sin(r))/ratio,y=p.y+arm.height/2+dx*Math.sin(r)+dy*Math.cos(r);
   assert.ok(Math.hypot((x-px)*ratio,y-py)<.015,`pivot drift ${aspect} ${f}`);
  }
  assert.equal(applyPulseHumanReachMotion([out],aspect).reaches,0);
 }
});
test('no reach inferred for negation, ambiguous actors, unsupported action or edited arm',()=>{
 const s=generated(),change=(p:Partial<CanvasElement>)=>({...s,elements:s.elements.map(e=>e.semanticVisualObject?.partId==='arm-near'?{...e,...p}:e)});
 for(const v of [generated('A person walks right beside a tree.'),{...s,caption:'A person is not reaching upward beside a tree.'},{...s,caption:'A person reaches upward beside a tree?'},change({manualEdit:true}),change({motionTracks:{rotation:[{at:0,value:0,easing:'hold'}]}})]){
  assert.equal(applyPulseHumanReachMotion([v],'16:9').reaches,0,v.caption);
 }
});

test('recorded cue keeps verified word onset and preserves exact caption rows',async()=>{
 const {finalizeSemanticVoiceover}=await import('./semanticVisualBeats');
 const words=caption.split(' ');
 const wordTimes=words.map((text,i)=>({text,startSec:i*.7,endSec:i*.7+.5}));
 const timed=finalizeSemanticVoiceover([generated()],[{text:caption,startSec:0,endSec:6,wordTimes}])[0];
 const r=applyPulseHumanReachMotion([timed],'16:9');assert.equal(r.reaches,1);
 const arm=r.scenes[0].elements.find(e=>e.semanticVisualObject?.partId==='arm-near')!,len=arm.clipWindow!.end-arm.clipWindow!.start;
 assert.deepEqual(r.scenes[0].captionRows,timed.captionRows);
 assert.ok(arm.clipWindow!.start+arm.motionTracks!.rotation![1].at*len>=2*.7);
 assert.equal(motionPose(arm,0,len).rotation,30);
 assert.equal(motionPose(arm,len,len).rotation,0);
});
