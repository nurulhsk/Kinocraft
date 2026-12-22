import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getConceptIllustrations} from '../data/conceptIllustrations';
import {pulseVisualFamily,pulseCompatibilityBonus} from './pulseVisualCompatibility';
test('known editorial illustrations share a style',()=>{const [a,b]=getConceptIllustrations();assert.equal(pulseVisualFamily(a),'editorial-flat');assert.equal(pulseCompatibilityBonus(b,[a]),1.5);});
test('custom and mixed groups do not imply a style',()=>{const [a,b]=getConceptIllustrations();const custom={...a,isCustom:true};assert.equal(pulseVisualFamily(custom),undefined);assert.equal(pulseCompatibilityBonus(b,[a,custom]),0);assert.equal(pulseCompatibilityBonus(b,[]),0);});
