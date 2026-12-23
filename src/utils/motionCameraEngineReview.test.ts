import test from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement, Scene} from '../types/studio';
import type {EngineReviewRequest, EngineReviewReply} from './engineLocalReviewProtocol';
import {applyPulseEngineDecisions} from './pulseSceneApply';
import {computeElementAnimationState} from './timeline';
import {cameraAtTime} from './cameraMotion';
import {motionPose} from './motionComposer';
import {gsap} from 'gsap';
import {interpolate} from 'remotion';
import {prepareMotionCameraReview,applyMotionCameraReview,type MotionCameraReviewOwnership} from './motionCameraEngineReview';

const layer=(id:string,fields:Partial<CanvasElement>={}):CanvasElement=>({
  id,label:'Generated layer',type:'shape',shapeKind:'rect',x:15,y:20,width:50,height:40,
  color:'#fff',fontSize:20,opacity:1,zIndex:0,animation:'fade',easing:'ease-out',
  animDuration:.8,delay:0,clipWindow:{start:.25,end:2.25},...fields,
});
const scene=(id='scene'):Scene=>({id,title:'Narration',caption:'A river rises.',duration:3,
  captionWindow:{startSec:0,endSec:3},backgroundType:'solid',backgroundColor:'#111',
  transition:'cut',elements:[layer('owned'),layer('manual',{animation:'zoom-in'}),
    layer('locked',{locked:true}),layer('manual-track',{motionTracks:{scale:[{at:0,value:1,easing:'linear'}]}})],
});
const own:MotionCameraReviewOwnership={motionLayerIds:['owned','locked','manual-track'],generatedCamera:false};
const reply=(request:EngineReviewRequest,correction:unknown):EngineReviewReply=>({
  requestId:request.requestId,sceneId:request.sceneId,engine:request.engine,correction,
});

test('injecting model MotionForge correction changes actual entrance evaluation and editable fields',async()=>{
  const input=scene(),old=structuredClone(input);
  const request=prepareMotionCameraReview(input,'motion-forge','motion-1',own);
  assert.ok(request);
  const model=async(r:EngineReviewRequest)=>reply(r,{action:'adjust',actions:[{
    layerId:'owned',animation:'slide-up',easing:'linear',animDuration:.6,delay:.2
  }]});
  const result=applyMotionCameraReview(input,request,await model(request),own);
  assert.equal(result.applied,true,result.reason);
  assert.equal(result.scene.elements[0].animation,'slide-up');
  assert.equal(result.scene.elements[0].animDuration,.6);
  assert.notDeepEqual(computeElementAnimationState(result.scene.elements[0],.4,2),
    computeElementAnimationState(input.elements[0],.4,2));
  assert.deepEqual(result.scene.elements[0].clipWindow,input.elements[0].clipWindow);
  assert.deepEqual(result.scene.elements.slice(1),input.elements.slice(1));
  assert.equal(result.scene.duration,input.duration);assert.equal(result.scene.caption,input.caption);
  assert.deepEqual(result.scene.captionWindow,input.captionWindow);assert.deepEqual(input,old);
});

test('invalid, stale, non-owned and out-of-window motion proposals preserve original atomically',()=>{
  const input=scene(),request=prepareMotionCameraReview(input,'motion-forge','motion-2',own)!;
  for(const actions of [
    [{layerId:'manual',animation:'fade'}],
    [{layerId:'locked',animation:'fade'}],
    [{layerId:'manual-track',animation:'fade'}],
    [{layerId:'owned',animation:'script-inject'}],
    [{layerId:'owned',animation:'typewriter'}],
    [{layerId:'owned',animDuration:.6,delay:1.8}],
    [{layerId:'owned',animDuration:Number.NaN}],
    [{layerId:'owned',animation:null}],
    [{layerId:'owned',animation:'slide-up'},{layerId:'manual',animation:'fade'}],
    [{layerId:'owned',animation:'slide-up',clipWindow:{start:0,end:10}}],
  ]){
    const result=applyMotionCameraReview(input,request,reply(request,{action:'adjust',actions}),own);
    assert.equal(result.applied,false);assert.strictEqual(result.scene,input);
  }
  const changed={...input,elements:input.elements.map(el=>el.id==='owned'?{...el,delay:.1}:el)};
  const stale=applyMotionCameraReview(changed,request,reply(request,{action:'adjust',actions:[{layerId:'owned',animation:'slide-up'}]}),own);
  assert.strictEqual(stale.scene,changed);
  assert.equal(applyMotionCameraReview(input,request,{...reply(request,{action:'keep'}),sceneId:'another'},own).applied,false);
});

test('actual generated MotionForge output can be reviewed, then changes remain editable',()=>{
  const initial=scene('generated');
  const output=applyPulseEngineDecisions([initial],undefined,'16:9',null,{generatedInput:true}).scenes[0];
  const ownership={motionLayerIds:output.elements.filter(e=>!e.locked&&e.id!=='manual').map(e=>e.id),generatedCamera:false};
  const request=prepareMotionCameraReview(output,'motion-forge','actual-output',ownership);
  assert.ok(request);
  const context=request.context as {layers:Array<{layerId:string;animation:string;spanSec:number}>};
  const target=context.layers[0];
  const result=applyMotionCameraReview(output,request,reply(request,{action:'adjust',actions:[{
    layerId:target.layerId,animation:target.animation==='fade'?'slide-up':'fade',easing:'linear',
    animDuration:Math.min(.5,target.spanSec),delay:0
  }]}),ownership);
  assert.equal(result.applied,true,result.reason);
  assert.equal(result.scene.elements.length,output.elements.length);
  assert.ok(result.scene.elements.some(e=>e.id===target.layerId&&e.animation!==target.animation));
  assert.equal(result.scene.duration,output.duration);
});

test('generated CameraMotion correction changes actual camera sample without increasing budget',async()=>{
  const input=scene();
  input.cameraMotion={enabled:true,from:{x:50,y:50,zoom:1},to:{x:50,y:50,zoom:1.6},
    easing:'smooth',start:0,end:100};
  input.elements[0].depthMotion={factor:1.28};
  input.elements[1].depthMotion={factor:1.4}; // manually retained depth
  const ownership={motionLayerIds:['owned'],generatedCamera:true,generatedDepthLayerIds:['owned']};
  const before=structuredClone(input);
  const request=prepareMotionCameraReview(input,'camera-motion','camera-1',ownership);
  assert.ok(request);
  const model=async(r:EngineReviewRequest)=>reply(r,{action:'adjust',strength:.5,easing:'linear',depthStrength:.5});
  const result=applyMotionCameraReview(input,request,await model(request),ownership);
  assert.equal(result.applied,true,result.reason);
  assert.equal(cameraAtTime(result.scene.cameraMotion,3,3).zoom,1.3);
  assert.equal(result.scene.cameraMotion?.start,0);assert.equal(result.scene.cameraMotion?.end,100);
  assert.ok(Math.abs(result.scene.elements[0].depthMotion!.factor-1.14)<1e-12);
  assert.deepEqual(result.scene.elements[1],input.elements[1]);assert.deepEqual(input,before);
  assert.equal(prepareMotionCameraReview(scene('locked-camera'),'camera-motion','new-camera',ownership),null);
  assert.equal(prepareMotionCameraReview(input,'camera-motion','manual-camera',{...ownership,generatedCamera:false}),null);
  for(const correction of [
    {action:'adjust',strength:1.5}, {action:'adjust',depthStrength:Number.POSITIVE_INFINITY},
    {action:'adjust',easing:'random'}, {action:'enable'}, {action:'adjust',to:{x:90,y:90,zoom:4}},
  ]) assert.strictEqual(applyMotionCameraReview(input,request,reply(request,correction),ownership).scene,input);
  const disabled=applyMotionCameraReview(input,request,reply(request,{action:'disable'}),ownership);
  assert.equal(disabled.applied,true);assert.equal(disabled.scene.cameraMotion,undefined);
  assert.equal(disabled.scene.elements[0].depthMotion,undefined);
  assert.deepEqual(disabled.scene.elements[1].depthMotion,input.elements[1].depthMotion);
});

test('active keyed-motion sampler evaluates actual GSAP easing and Remotion interpolation at clip-local time',()=>{
 const animated=layer('keyed',{motionTracks:{x:[{at:0,value:10,easing:'ease-in'},{at:1,value:70,easing:'linear'}],
   y:[{at:0,value:20,easing:'ease-out'},{at:1,value:60,easing:'linear'}]}});
 const length=animated.clipWindow!.end-animated.clipWindow!.start;
 // Both StageCanvas and videoExporter consume motionPose(el, clipTime, span).
 const time=.5,ratio=time/length;
 const pose=motionPose(animated,time,length);
 const expectedX=interpolate(gsap.parseEase('power1.in')(ratio),[0,1],[10,70]);
 const expectedY=interpolate(gsap.parseEase('power1.out')(ratio),[0,1],[20,60]);
 assert.ok(Math.abs(pose.x-expectedX)<1e-12);assert.ok(Math.abs(pose.y-expectedY)<1e-12);
 assert.equal(motionPose(animated,0,length).x,10);
 assert.equal(motionPose(animated,length,length).x,70);
 assert.notEqual(pose.x,motionPose(animated,time+animated.clipWindow!.start,length).x);
});
