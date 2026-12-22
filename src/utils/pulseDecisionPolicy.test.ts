import test from 'node:test';
import assert from 'node:assert/strict';
import {pulseDecisionPolicy,policyEntranceHistory} from './pulseDecisionPolicy';
import {preferredPulseEntrance} from './pulsePreferences';
test('semantic direction overrides variety and preferences',()=>{const p=pulseDecisionPolicy('growth','statement',false,true);assert.equal(preferredPulseEntrance({enabled:true,counts:{'image:pop':10}},'image',['slide-up','pop'],policyEntranceHistory(p,['slide-up']),p.protectPreference(false)),'slide-up');});
test('reflective mood protects native choice from learned preference',()=>{const p=pulseDecisionPolicy('memory','statement',false,false);assert.equal(p.protectPreference(false),true);});
test('engine routing protects layout, camera, tracks and carry',()=>{const p=pulseDecisionPolicy('map','continuation',true,false);assert.equal(p.protectedLayout,true);assert.equal(p.allowCamera,false);assert.equal(p.allowCarry,false);assert.equal(p.allowMeaningTracks,false);});
test('ordinary scene permits preferences and camera; list protects layout',()=>{const p=pulseDecisionPolicy('river','statement',false,false);assert.equal(p.protectPreference(false),false);assert.equal(p.allowCamera,true);assert.equal(pulseDecisionPolicy('river and tree','statement',false,true).protectedLayout,true);});
