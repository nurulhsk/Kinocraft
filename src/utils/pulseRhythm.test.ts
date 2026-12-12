import test from 'node:test';
import assert from 'node:assert/strict';
import {pulseRhythm} from './pulseRhythm';
import {pulseDecisionPolicy} from './pulseDecisionPolicy';
const order=['zoom-in','slide-up'] as const;
test('ordinary repeated entrance varies',()=>{assert.equal(pulseRhythm('river',4,false,pulseDecisionPolicy('river','statement',false,false),[...order],'zoom-in').ordered[0],'slide-up');});
test('protected direction and emphasis retain priority',()=>{for(const [text,emphasis] of [['growth',false],['river',true]] as const)assert.equal(pulseRhythm(text,4,emphasis,pulseDecisionPolicy(text,'statement',false,false),[...order],'zoom-in').ordered[0],'zoom-in');});
test('reflective pace slower, short clips bounded',()=>{const p=pulseDecisionPolicy('quiet','statement',false,false);assert.equal(pulseRhythm('quiet',4,false,p,[...order],undefined).duration,.38);assert.ok(pulseRhythm('quiet',.2,false,p,[...order],undefined).duration<=.071);});
