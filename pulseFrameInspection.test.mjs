import test from 'node:test';import assert from 'node:assert/strict';import {inspectPixels,sampleFrame} from './pulseFrameInspection.mjs';
test('uniform black flagged',()=>assert.deepEqual(inspectPixels(new Uint8Array(300)).flags,['near-uniform','very-dark','low-luminance-variation']));
test('high contrast not flagged',()=>assert.deepEqual(inspectPixels(Uint8Array.from([0,0,0,255,255,255])).flags,[]));
test('sampling bounded and includes endpoints',()=>{for(const n of [1,24,25,100,108000]){const a=Array.from({length:n},(_,i)=>i).filter(i=>sampleFrame(i,n));assert.ok(a.length<=25);assert.equal(a[0],0);assert.equal(a.at(-1),n-1);}});
import {planSceneSamples} from './pulseFrameInspection.mjs';
test('scene samples include short scenes and stay within scene boundaries',()=>{assert.deepEqual(planSceneSamples([{duration:10},{duration:.1,captionWindow:{}},{duration:2}],30,363),[{index:150,sceneIndex:0},{index:302,sceneIndex:1},{index:333,sceneIndex:2}]);});
test('long projects have bounded evenly distributed samples',()=>{const s=Array.from({length:1000},()=>({duration:1}));const a=planSceneSamples(s,30,30000);assert.equal(a.length,240);assert.equal(a[0].sceneIndex,0);assert.equal(a.at(-1).sceneIndex,999);assert.equal(new Set(a.map(x=>x.index)).size,240);});
test('sub-frame scenes without rendered frames are skipped',()=>{const a=planSceneSamples([{duration:.001,captionWindow:{}},{duration:.001,captionWindow:{}},{duration:1}],30,31);assert.deepEqual(a.map(x=>x.sceneIndex),[0,2]);});
