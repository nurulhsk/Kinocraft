import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import {planPulseMotionDraft} from './pulseMotionDraft';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {createBlankProject} from '../data/templates';
import {executePulsePlan} from './pulseExecution';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {applyPulseFinalOperations} from './pulseFinalOperations';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {applyHandElementPatch} from './manualEdit';
import {motionPose} from './motionComposer';
function run(captions:string[]){
 const cues=captions.map((text,i)=>({text,startSec:i*3,endSec:(i+1)*3}));
 const scenes=captions.map((caption,i)=>({id:`draft-${i}`,title:caption,caption,duration:3,captionWindow:{startSec:0,endSec:3},captionRows:[{text:caption,startSec:0,endSec:3}],backgroundType:'solid',backgroundColor:'#334455',transition:'cut',...planPulseMotionDraft(captions,i,`draft-${i}`,3,'16:9')} as Scene));
 assert.ok(scenes.every(s=>s.motionDraft));
 const r=executePulsePlan([scenes,getBuiltInAssetCatalog(),[],[],'16:9',cues],false,undefined,true);
 const local=directOfflineEditorialScenes(r.scenes,'16:9');assert.ok(local.quality.ok,local.quality.issues.join('; '));
 const final=applyPulseFinalOperations(local.scenes,local.summary,undefined,createBlankProject('motion draft'),cues,true,{mode:'offline',voiceover:true,autoMusic:false,enableAutoFoley:false,filmStyle:'auto'});
 assertGeneratedScenes(final.scenes,captions.length*3,cues);
 assert.ok(r.operationTrace.every(t=>t.operation!=='vector-illustration'));
 return final.scenes;
}
test('a conceptual stream preserves the same editable carrier poses across split and reconnect; no automatic illustration fallback',()=>{
 const scenes=run(['A signal flows as one stream.','An interruption splits the stream into separate paths.','The paths reconnect and the signal resumes.']);
 const parts=scenes.map(s=>s.elements.filter(e=>e.label.startsWith('Carrier · part')));assert.deepEqual(parts.map(e=>e.length),[12,12,12]);
 for(const scene of parts)for(const time of [0,.6,1.5,2.7,3]){const poses=scene.map(e=>({...motionPose(e,time,3),width:e.width,height:e.height}));assert.equal(new Set(poses.map(p=>p.x+','+p.y)).size,12);assert.ok(poses.every(p=>p.x>=0&&p.y>=0&&p.x+p.width<=100&&p.y+p.height<=80));}
 for(let i=0;i<12;i++){
  const begin=motionPose(parts[0][i],3,3),splitStart=motionPose(parts[1][i],0,3),splitEnd=motionPose(parts[1][i],3,3),joinStart=motionPose(parts[2][i],0,3),joinEnd=motionPose(parts[2][i],3,3);
  assert.equal(begin.x,parts[0][i].x);assert.equal(begin.y,parts[0][i].y);
  assert.deepEqual(begin,splitStart);assert.deepEqual(splitEnd,joinStart);assert.deepEqual(begin,joinEnd);assert.notEqual(splitEnd.x,begin.x);
 }
});
test('actual source requests reserve separate empty media slots; a content-only replacement preserves every geometry and motion field',()=>{
 const scenes=run(['Show a photograph of the railway bridge.','Then show footage of water passing underneath.']);
 assert.deepEqual(scenes.map(s=>s.elements.map(e=>e.reservedMedia?.kind)),[['image'],['video']]);
 for(const s of scenes){const before=s.elements[0];assert.equal(before.imageUrl,undefined);assert.equal(s.elements.length,1);const after=applyHandElementPatch(before,{imageUrl:'blob:replacement',mediaKind:'image'});for(const k of ['id','x','y','width','height','delay','clipWindow','motionTracks','rotation','opacity','zIndex'] as const)assert.deepEqual(after[k],before[k],k);}
 assert.equal(planPulseMotionDraft(['A broken bridge splits in two.'],0,'x',3,'16:9'),undefined);
 assert.equal(planPulseMotionDraft(['Do not show a photograph of the bridge.'],0,'x',3,'16:9'),undefined);
});
