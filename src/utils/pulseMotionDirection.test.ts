import test from 'node:test';
import assert from 'node:assert/strict';
import {pulseEntranceOrder,canCarryPulseVisual} from './pulseMotionDirection';
import type {CanvasElement} from '../types/studio';
test('reflective entrances prefer restrained zoom without pop',()=>{const order=pulseEntranceOrder('vector-icon',[20,20,40,40],'statement','quiet memory',false);assert.equal(order[0],'zoom-in');assert.ok(!order.includes('pop'));});
test('semantic direction takes precedence over reflective mood',()=>{assert.equal(pulseEntranceOrder('vector-icon',[20,20,40,40],'statement','memory grows',false)[0],'slide-up');});
test('match cut rejects non-neutral motion endpoints',()=>{const e={type:'image',label:'AssetVault · Forest',x:10,y:10,width:50,height:50,clipWindow:{start:0,end:5},exitAnimation:'none'} as CanvasElement;assert.ok(canCarryPulseVisual(e,e,5,true));assert.equal(canCarryPulseVisual({...e,motionTracks:{x:[{at:1,value:5,easing:'linear'}]}},e,5,true),false);});
