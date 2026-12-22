import test from 'node:test';import assert from 'node:assert/strict';import {normalizeTracks,sampleTrack,motionPose,putKey,removeKey} from './motionComposer';import type {CanvasElement} from '../types/studio';
const keys=[{at:0,value:10,easing:'linear' as const},{at:1,value:30,easing:'linear' as const}];
test('linear interpolation and endpoint hold',()=>{assert.equal(sampleTrack(keys,.25,0),15);assert.equal(sampleTrack(keys,-1,0),10);assert.equal(sampleTrack(keys,2,0),30);});
test('hold switches exactly at next key',()=>{const k=[{...keys[0],easing:'hold' as const},keys[1]];assert.equal(sampleTrack(k,.99,0),10);assert.equal(sampleTrack(k,1,0),30);});
test('easing applies per segment',()=>{assert.equal(sampleTrack([{...keys[0],easing:'ease-in'},keys[1]],.5,0),15);assert.equal(sampleTrack([{...keys[0],easing:'ease-out'},keys[1]],.5,0),25);});
test('invalid keys, limits, duplicates and sorting',()=>{assert.deepEqual(normalizeTracks({opacity:[{at:2,value:10},{at:0,value:-1},{at:0,value:.4},{at:NaN,value:1}]}),{opacity:[{at:0,value:.4,easing:'linear'},{at:1,value:1,easing:'linear'}]});});
test('independent tracks and normalized duration',()=>{const el={x:10,y:20,opacity:1,rotation:5,motionTracks:{x:keys}} as CanvasElement;assert.deepEqual(motionPose(el,2,4),{x:20,y:20,opacity:1,rotation:5,scale:1});assert.deepEqual(motionPose(el,1,2),motionPose(el,2,4));});
test('legacy pose identity',()=>{const el={x:2,y:3,opacity:.8} as CanvasElement;assert.deepEqual(motionPose(el,1,2),{x:2,y:3,rotation:0,opacity:.8,scale:1});});
test('editing immutable, replacement and deletion',()=>{const a={x:keys};const b=putKey(a,'x',{at:0,value:50,easing:'smooth'});assert.equal(a.x[0].value,10);assert.equal(b.x?.[0].value,50);assert.equal(removeKey(b,'x',0).x?.length,1);});
test('JSON preset roundtrip',()=>{const tracks={x:keys};assert.deepEqual(normalizeTracks(JSON.parse(JSON.stringify(tracks))),tracks);});

test('shared engine sampling preserves reverse seeking and overshoot',()=>{
 const track=[{at:0,value:10,easing:'ease-out' as const},{at:1,value:30,easing:'linear' as const}];
 const first=sampleTrack(track,.25,0);
 assert.ok(Math.abs(first-18.75)<1e-9);
 assert.equal(sampleTrack(track,1,0),30);
 assert.equal(sampleTrack(track,.25,0),first);
 const overshoot=[{at:0,value:0,easing:'bezier' as const,curve:[.25,2,.6,2] as [number,number,number,number]},{at:1,value:10,easing:'linear' as const}];
 assert.ok(sampleTrack(overshoot,.65,0)>10);
});
