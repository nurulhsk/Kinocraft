import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clipWindow,clipVisible,editClip,snapClipDelta} from './layerClips';
test('legacy layers fill the scene',()=>{assert.deepEqual(clipWindow({},5),{start:0,end:5});assert.equal(clipVisible({},5,5),true)});
test('trimmed clips are visible only inside window',()=>{const e={clipWindow:{start:1,end:3}};assert.equal(clipVisible(e,0,5),false);assert.equal(clipVisible(e,1,5),true);assert.equal(clipVisible(e,3,5),false);assert.equal(clipVisible({...e,hidden:true},2,5),false)});
test('movement preserves duration and clamps',()=>{assert.deepEqual(editClip({start:1,end:3},'move',10,5),{start:3,end:5});assert.deepEqual(editClip({start:1,end:3},'move',-10,5),{start:0,end:2})});
test('trim respects minimum length and boundaries',()=>{const w={start:1,end:3};assert.equal(editClip(w,'start',10,5).start,3-1/30);assert.equal(editClip(w,'end',10,5).end,5);assert.equal(editClip(w,'end',-10,5).end,1+1/30)});
test('snap uses nearest edge',()=>{assert.equal(snapClipDelta({start:1,end:3},'move',.91,[4],.2),1)});
test('shortened scene clamps stale windows',()=>{assert.deepEqual(clipWindow({clipWindow:{start:4,end:5}},3),{start:3,end:3});assert.equal(clipVisible({clipWindow:{start:4,end:5}},3,3),false)});
