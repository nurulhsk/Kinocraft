import {test} from 'node:test';
import assert from 'node:assert/strict';
import {visibleSceneRange as range} from './visibleSceneRange';
const spans=Array.from({length:1000},(_,i)=>({start:i*3,duration:3}));
test('large timeline mounts only viewport plus overscan',()=>{const r=range(spans,48,14400,360);assert.deepEqual(r,{start:98,end:105});assert.ok(r.end-r.start<10);});
test('hidden or invalid viewports mount no thumbnails',()=>{assert.deepEqual(range(spans,48,0,0),{start:0,end:0});assert.deepEqual(range(spans,NaN,0,360),{start:0,end:0});});
test('exact clip boundaries and end-of-timeline clamp correctly',()=>{assert.deepEqual(range(spans,10,30,30,0),{start:1,end:2});assert.deepEqual(range(spans,10,29990,360),{start:991,end:1000});});
