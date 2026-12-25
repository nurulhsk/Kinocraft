import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {composeSourceBoundContext} from './sourceBoundContextComposition';
import {applyPulseContextActionMotion} from './pulseContextActionMotion';
import {motionPose} from './motionComposer';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applySemanticMotion} from './semanticObjectMotion';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {applyPulseFilmStyle} from './pulseFilmStyle';
const scene=(caption:string,i=0,duration=5):Scene=>({id:'context-'+i,title:caption,caption,duration,captionWindow:{startSec:0,endSec:duration},backgroundType:'solid',backgroundColor:'#233443',transition:'cut',elements:[]});
const examples=[
 ['A train approaches the railway station on the tracks.','train'],
 ['শহরের রাস্তায় একটি সাইকেল চলছে।','bicycle'],
 ['नदी में नाव तैरती है।','boat'],
 ['বাগানে মৌমাছি ফুলের কাছে উড়ে যায়।','bee'],
 ['A boat floats on the river near a forest.','boat'],
] as const;
for(const ratio of ['16:9','9:16'] as const)test('independent actor tracks use supported geometry and preserve all scenery: '+ratio,()=>{
 for(const [caption,actor] of examples){
  const input=composeSourceBoundContext(scene(caption),ratio,0);assert.ok(input,caption);
  const raw=JSON.stringify(input);
  const {scenes,animatedActors}=applyPulseContextActionMotion([input]);assert.equal(animatedActors,1,caption);
  const result=scenes[0],before=input.elements.find(e=>e.label==='PulseCut context · '+actor)!,after=result.elements.find(e=>e.id===before.id)!;
  assert.deepEqual(result.elements.filter(e=>e.id!==before.id),input.elements.filter(e=>e.id!==before.id));assert.equal(JSON.stringify(input),raw);
  assert.deepEqual(after.vectorGraphic,before.vectorGraphic);assert.equal(result.backgroundColor,input.backgroundColor);assert.equal(result.cameraMotion,input.cameraMotion);
  const poses=Array.from({length:61},(_,i)=>motionPose(after,i/12,result.duration));
  assert.ok(poses.some(p=>Math.abs(p.x-poses[0].x)>.3||Math.abs(p.y-poses[0].y)>.3),caption);
  assert.ok(poses.every(p=>p.x>=1&&p.y>=1&&p.x+after.width<=99&&p.y+after.height<=97&&p.opacity===1),caption);
  if(actor==='train'||actor==='bicycle')assert.ok(poses.every(p=>p.y===before.y),caption+' wheels stay on support');
  if(actor==='boat')assert.ok(poses.every(p=>p.x===before.x&&p.y+after.height>=59&&p.y+after.height<=96),'buoyancy stays on water, no invented travel');
 }
});
test('voiceover action starts only at verified spoken verb, not scene start',()=>{
 const caption='A train approaches the railway station on the tracks.';
 const s=composeSourceBoundContext(scene(caption),'16:9',0)!;
 const cue={text:caption,startSec:0,endSec:5,wordTimes:caption.split(' ').map((text,i)=>({text,startSec:[0,.25,1.6,2,2.3,2.8,3.2,3.6,4.1][i],endSec:[.2,.55,1.95,2.2,2.7,3.1,3.5,4,4.6][i]}))};
 const timed=finalizeSemanticVoiceover([s],[cue]);
 const result=applyPulseContextActionMotion(timed);assert.equal(result.animatedActors,1);
 const e=result.scenes[0].elements.find(e=>e.label==='PulseCut context · train')!;
 const w=e.clipWindow??{start:0,end:5},span=w.end-w.start;
 const pose=(t:number)=>motionPose(e,t-w.start,span);
 assert.equal(pose(.8).x,pose(1.55).x,'must hold before actual verb');
 assert.ok(Math.abs(pose(3.5).x-pose(1.55).x)>1,'motion after actual verb');
 assertGeneratedScenes(result.scenes,5,[cue]);
});
test('no movement from static, negated, uncertain or omitted verbs; respect authored tracks',()=>{
 for(const caption of ['A boat on the river near a forest.','A boat stays anchored on the river.','A boat might float on the river.','A boat does not float on the river.','A bicycle on the road.','A man runs near a train on the railway track.','A train on the railway and a man runs.']){
  const s=composeSourceBoundContext(scene(caption),'16:9',0);if(s)assert.equal(applyPulseContextActionMotion([s]).animatedActors,0,caption);
 }
 const s=composeSourceBoundContext(scene(examples[0][0]),'16:9',0)!;
 const target=s.elements.find(e=>e.label==='PulseCut context · train')!;target.manualEdit=true;
 assert.equal(applyPulseContextActionMotion([s]).animatedActors,0);
 target.manualEdit=false;target.motionTracks={x:[{at:0,value:target.x,easing:'linear'},{at:1,value:target.x+1,easing:'linear'}]};
 assert.equal(applyPulseContextActionMotion([s]).animatedActors,0);
});
test('actual PulseCut scene construction to final native motion and selected style retains source clock',()=>{
 const input=examples.map(([caption],i)=>scene(caption,i));
 const cues=input.map((s,i)=>({text:s.caption,startSec:i*5,endSec:(i+1)*5}));
 const native=executePulsePlan([input,getBuiltInAssetCatalog(),[],[],'16:9',cues],false,undefined,true);
 const editor=directOfflineEditorialScenes(native.scenes,'16:9');
 assert.equal(editor.quality.ok,true,editor.quality.issues.join(';'));
 const timed=finalizeSemanticVoiceover(editor.scenes,cues);
 const motion=applyPulseContextActionMotion(timed);assert.equal(motion.animatedActors,examples.length);
 const final=applyPulseFilmStyle(applySemanticMotion(motion.scenes), 'auto').scenes;
 assertGeneratedScenes(final,25,cues);
 for(let i=0;i<final.length;i++){
  const e=final[i].elements.find(e=>e.label==='PulseCut context · '+examples[i][1])!;
  assert.ok(Object.keys(e.motionTracks??{}).length);
  assert.equal(final[i].caption,input[i].caption);assert.equal(final[i].duration,5);
 }
});
