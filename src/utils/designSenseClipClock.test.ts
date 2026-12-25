import test from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement, Scene, VideoProject} from '../types/studio';
import {reviewScene,applyLayoutFixes} from './designSense';
import {clipVisible,clipWindow} from './layerClips';
import {clipMotionClock} from './bridgeMotionClock';
import {computeElementAnimationState} from './timeline';

const layer=(more:Partial<CanvasElement>={}):CanvasElement=>({id:'tree',type:'image',label:'Tree',x:20,y:20,width:30,height:30,color:'#fff',fontSize:16,opacity:1,animation:'fade',delay:.6,clipWindow:{start:1,end:1.5},zIndex:1,...more});
const scene=(elements:CanvasElement[],duration=1.5):Scene=>({id:'s',title:'Scene',duration,backgroundType:'solid',backgroundColor:'#223344',transition:'cut',caption:'Tree',elements});
const project=(s:Scene):VideoProject=>({id:'p',name:'Test',category:'Test',aspectRatio:'16:9',updatedAt:'',audioTrackId:null,audioVolume:1,audioMuted:false,showCaptions:false,scenes:[s]});
function visibleSamples(el:CanvasElement,duration:number){
 const opacity:number[]=[];
 for(let f=0;f<Math.ceil(duration*60);f++){
   const t=f/60;
   if(!clipVisible(el,t,duration))continue;
   const clock=clipMotionClock(clipWindow(el,duration),t);
   opacity.push(computeElementAnimationState(el,clock.time,clock.duration).opacity);
 }
 return opacity;
}
test('time review matches 30 renderer frames for an entrance wholly beyond its clip',()=>{
 const e=layer(),s=scene([e]),p=project(s),samples=visibleSamples(e,s.duration);
 assert.equal(samples.length,30);assert.equal(Math.max(...samples),0);
 assert.ok(reviewScene(s,p).some(i=>i.id.endsWith(':never-appears')));
});
test('static layer ignores entrance delay; clipped animated layer with usable hold is not falsely rejected',()=>{
 for(const e of [layer({animation:'none',delay:20}),layer({delay:.1,clipWindow:{start:1,end:2.8}})]){
  const s=scene([e],3),samples=visibleSamples(e,s.duration);
  assert.ok(Math.max(...samples)>.9);
  assert.ok(!reviewScene(s,project(s)).some(i=>i.id.endsWith(':never-appears')));
 }
});
test('disjoint actual entrance time eliminates false simultaneous overlap across clipped text',()=>{
 const a=layer({id:'a',type:'heading',text:'Before',delay:0,clipWindow:{start:0,end:1.4}});
 const b=layer({id:'b',type:'heading',text:'After',delay:.5,clipWindow:{start:1,end:2.2}});
 const s=scene([a,b],3);
 assert.ok(!reviewScene(s,project(s)).some(i=>i.title==='Possible text overlap'));
 assert.ok(visibleSamples(a,s.duration).some(o=>o>0)&&visibleSamples(b,s.duration).some(o=>o>0));
});
test('manual timing remains user-owned, with no auto-correction',()=>{
 const e=layer({manualFields:['delay','clipWindow'],locked:true}),s=scene([e]),p=project(s);
 assert.ok(!reviewScene(s,p).some(i=>i.id.endsWith(':never-appears')));
 assert.strictEqual(applyLayoutFixes(p,[]).scenes[0],s);
});
