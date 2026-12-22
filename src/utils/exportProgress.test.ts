import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeExportProgress as p} from './exportProgress';
test('progress never regresses during an export',()=>{assert.equal(p(50,20),50);assert.equal(p(0,30.9),30);});
test('engine completion is capped until a usable output is published',()=>{assert.equal(p(95,100),99);assert.equal(p(99,200),99);});
test('invalid progress cannot break the progress bar',()=>{assert.equal(p(20,NaN),20);assert.equal(p(20,Infinity),20);assert.equal(p(NaN,-10),0);});
