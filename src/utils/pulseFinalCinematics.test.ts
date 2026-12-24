import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planNativeCamera,planSilentBridge} from './pulseFinalCinematics';
import {cameraAtTime} from './cameraMotion';
import type {CanvasElement,Scene} from '../types/studio';
const context={role:'opening',relation:'statement'} as const;
const layer={type:'image',vectorForge:{paths:[]},x:10,y:12,width:80,height:60,animation:'none'} as unknown as CanvasElement;
test('native camera fits translated layers throughout a scene',()=>{
 const moving={...layer,x:20,width:20,motionTracks:{x:[{at:0,value:20,easing:'linear' as const},{at:1,value:65,easing:'linear' as const}]}};
 const c=planNativeCamera([layer,moving],5,context)!;assert.ok(c.enabled);assert.ok(c.to.zoom>1);
 for(let i=0;i<=100;i++){const p=cameraAtTime(c,i/20,5),margin=50/p.zoom;assert.ok(p.x-margin<=10&&p.x+margin>=90&&p.y-margin<=12&&p.y+margin>=72);}
 assert.equal(planNativeCamera([layer,moving],5,context,c),undefined);
 assert.equal(planNativeCamera([layer],5,{...context,role:'closing'})?.to.zoom,1);
});
test('camera declines unsafe geometry and competing motion',()=>{
 assert.equal(planNativeCamera([{...layer,x:0}],5,context),undefined);
 assert.equal(planNativeCamera([{...layer,motionTracks:{rotation:[{at:0,value:10,easing:'linear'}]}}],5,context),undefined);
 assert.equal(planNativeCamera([layer],2,context),undefined);
 assert.equal(planNativeCamera([layer],5,{...context,relation:'contrast'}),undefined);
});
const prev={duration:5,captionWindow:{startSec:0,endSec:4.5},transition:'cut',transitionSource:'smart'} as Scene;
const next={duration:5,captionWindow:{startSec:.6,endSec:4.8},transition:'cut',transitionSource:'smart'} as Scene;
test('owner verdict: narration gap never auto-converts a clean cut to dissolve',()=>{
 assert.equal(planSilentBridge(prev,next,context),undefined);
 assert.equal(next.transition,'cut');
});
test('owner verdict: development scenes stay locked, zoom is gentle and earned',()=>{
 assert.equal(planNativeCamera([layer],5,{role:'development',relation:'statement'}),undefined);
 assert.equal(planNativeCamera([layer],5,{role:'development',relation:'cause'}),undefined);
 assert.equal(planNativeCamera([layer],5,{role:'development',relation:'example'}),undefined);
 const open=planNativeCamera([layer],5,context)!;assert.ok(open.to.zoom<=1.025);
 const close=planNativeCamera([layer],5,{role:'closing',relation:'statement'})!;assert.ok(close.from.zoom<=1.025&&close.to.zoom===1);
});
test('protects manual transitions, speech boundaries, camera moves and continuity',()=>{
 assert.equal(planSilentBridge(prev,{...next,transitionSource:'manual'},context),undefined);
 assert.equal(planSilentBridge(prev,{...next,captionWindow:undefined},context),undefined);
 assert.equal(planSilentBridge(prev,{...next,captionWindow:{startSec:.1,endSec:4}},context),undefined);
 assert.equal(planSilentBridge({...prev,captionWindow:{startSec:0,endSec:5}},next,context),undefined);
 assert.equal(planSilentBridge(prev,next,{...context,relation:'continuation'}),undefined);
 assert.equal(planSilentBridge(prev,{...next,cameraMotion:planNativeCamera([layer],5,context)},context),undefined);
});
