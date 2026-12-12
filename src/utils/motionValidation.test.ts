import test from 'node:test';import assert from 'node:assert/strict';
import {validateMotionTracks} from './motionValidation';
import {listMotionPresets} from './motionPresetLibrary';
import {listChoreographies} from './motionChoreographyLibrary';
import {fitMotionPreset,fitMotionChoreography} from './motionPresetControls';
test('all registered presets and choreography roles fit ordinary clips',()=>{for(const p of listMotionPresets()){assert.deepEqual(validateMotionTracks(p.tracks),[]);assert.ok(fitMotionPreset(p.id,{clipDuration:3}));}for(const c of listChoreographies())assert.ok(fitMotionChoreography(c.id,{clipDuration:3}));});
test('rejects unsafe values and renderer precision collisions',()=>{assert.deepEqual(validateMotionTracks({scale:[{at:0,value:0,easing:'linear'},{at:.00001,value:1,easing:'linear'}]}),['motion-value-range','motion-key-resolution']);});
test('rejects fitted keys too close for native renderer',()=>{assert.equal(fitMotionPreset('focus-pulse',{clipDuration:1000,duration:.001}),undefined);});
