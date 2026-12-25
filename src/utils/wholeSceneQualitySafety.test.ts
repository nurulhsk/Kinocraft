import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement,Scene} from '../types/studio';
import {sceneQualityGate,fixQualityIssues} from '../optional/repoLinks/qualityGate';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {analyzeVoiceoverToBlueprints,type AcousticProfile} from './voiceoverEngine';

const layer=(patch:Partial<CanvasElement>={}):CanvasElement=>({id:'layer',label:'Tree',type:'shape',
 x:10,y:10,width:20,height:25,color:'#335500',fontSize:15,opacity:1,animation:'fade',delay:0,zIndex:1,...patch});
const scene=(patch:Partial<Scene>={},elements=[layer()]):Scene=>({id:'s',title:'Tree',
 duration:4,backgroundType:'solid',backgroundColor:'#fff',caption:'Tree',transition:'cut',transitionDuration:0,
 elements,...patch});

test('whole invisible scene fails quality and generation gates',()=>{
 for(const invisible of [layer({hidden:true}),layer({opacity:0}),layer({width:0}),layer({x:NaN}),layer({clipWindow:{start:9,end:10}}),layer({clipWindow:{start:1,end:1.5},delay:.6}),layer({opacity:1,motionTracks:{opacity:[{at:0,value:0,easing:'linear'},{at:1,value:0,easing:'linear'}]}})]){
   const s=scene({},[invisible]);assert.equal(sceneQualityGate([s])[0].ok,false);
   assert.throws(()=>assertGeneratedScenes([s],4),/visible layer/);
 }
});
test('hidden auxiliary or genuinely animated opacity does not make a scene invalid',()=>{
 const hidden=layer({id:'hidden',hidden:true});const dynamic=layer({id:'dynamic',opacity:0,motionTracks:{opacity:[{at:0,value:0,easing:'linear'},{at:.5,value:1,easing:'linear'}]}});
 const s=scene({},[hidden,dynamic]);assert.equal(sceneQualityGate([s])[0].ok,true);
 assert.doesNotThrow(()=>assertGeneratedScenes([s],4));
});
test('valid hard cuts, including no-reason and manual cuts, stay zero and pass',()=>{
 const a=scene(),b=scene({id:'next'}),c=scene({id:'manual',transitionSource:'manual'});
 const input=[a,b,c];assert.ok(sceneQualityGate(input).every(x=>x.ok));
 assert.deepEqual(fixQualityIssues(input).map(s=>s.transitionDuration),[0,0,0]);
 assert.equal(fixQualityIssues(input)[1].transition,'cut');assert.equal(fixQualityIssues(input)[2].transition,'cut');
 assert.equal(sceneQualityGate([scene({transition:'dissolve',transitionDuration:0})])[0].ok,false);
});
test('clip-local late repair is bounded and manual or locked choices never change',()=>{
 const late=layer({clipWindow:{start:2,end:3},delay:1.2});
 const locked=layer({id:'locked',locked:true,clipWindow:{start:2,end:3},delay:1.2});
 const manual=layer({id:'manual',manualAdded:true,clipWindow:{start:2,end:3},delay:1.2});
 const s=scene({},[late,locked,manual]);const corrected=fixQualityIssues([s])[0];
 assert.ok(corrected.elements[0].delay<1);assert.deepEqual(corrected.elements.slice(1),[locked,manual]);
 assert.deepEqual(s.elements[0],late);assert.equal(late.delay,1.2);
});
test('voiceover duration is mandatory even with no cues, and all cue/window times are finite',()=>{
 const valid=scene();assert.doesNotThrow(()=>assertGeneratedScenes([valid],4));
 assert.throws(()=>assertGeneratedScenes([valid],10),/timeline does not match/);
 const cues=[{startSec:0,endSec:1,text:'Tree'}];
 const nan=scene({captionWindow:{startSec:NaN,endSec:NaN}});
 assert.throws(()=>assertGeneratedScenes([nan],4,cues),/window is invalid/);
 assert.throws(()=>assertGeneratedScenes([scene({captionWindow:{startSec:0,endSec:5}})],4),/window is invalid/);
 assert.throws(()=>assertGeneratedScenes([scene({captionRows:[{text:'Tree',startSec:0,endSec:10}]})],4),/row is invalid/);
 assert.doesNotThrow(()=>assertGeneratedScenes([scene({captionWindow:{startSec:0,endSec:1}})],4,cues));
});
test('voiceover analysis uses one exact timeline clock, including duplicate cuts and short source',()=>{
 // Precomputed acoustic feature metadata only; no audio waveform generation,
 // encoder, model call or media export.
 const profile=(durationSec:number):AcousticProfile=>({
  durationSec, frameDurationSec:.025,rms:Array(Math.ceil(durationSec/.025)).fill(.2),
  flux:Array(Math.ceil(durationSec/.025)).fill(0),zcr:Array(Math.ceil(durationSec/.025)).fill(.03),
  noiseFloor:.02,peakRms:.2,meanRms:.2,waveform:Array(120).fill(.3)});
 for(const durationSec of [.733,5.137,14.789]){
  const result=analyzeVoiceoverToBlueprints(profile(durationSec),{
    cutMode:'pauses',minPauseMs:250,beatSensitivity:.6,visualStyle:'documentary',
    transcript:'A tree stands near the house',manualCutsSec:[1.1234,1.1234,2.3577]});
  assert.ok(result.segments.length>0);
  assert.ok(result.segments.every(s=>s.durationSec>0));
  assert.ok(Math.abs(result.segments.reduce((a,s)=>a+s.durationSec,0)-durationSec)<1e-9);
  for(let i=1;i<result.segments.length;i++)assert.equal(result.segments[i-1].endSec,result.segments[i].startSec);
 }
});
