import test from 'node:test';
import assert from 'node:assert/strict';
import {planPulseChapters,recentVisualPenalty} from './pulseLongForm';
test('explicit chapter boundaries',()=>assert.deepEqual(planPulseChapters(['Forest growth','Forest trees','Chapter 2: Ocean','Ocean currents']),[0,0,1,1]));
test('sustained topic shift after eight scenes',()=>assert.deepEqual(planPulseChapters([...Array(8).fill('forest trees'),'ocean currents','ocean waves']),[0,0,0,0,0,0,0,0,1,1]));
test('short tangent does not create chapter',()=>assert.deepEqual(planPulseChapters([...Array(8).fill('forest trees'),'ocean currents','forest trees']),Array(10).fill(0)));
test('recent repetition penalty decays',()=>{assert.equal(recentVisualPenalty(undefined,8),0);assert.ok(recentVisualPenalty(7,8)>recentVisualPenalty(5,8));assert.equal(recentVisualPenalty(0,8),0);});
