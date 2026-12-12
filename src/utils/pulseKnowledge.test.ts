import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolvePulseConcept} from './pulseKnowledge';
test('clause boundaries prevent unrelated sense evidence',()=>{const t='bank deposit but bank river water'.split(' ');assert.equal(resolvePulseConcept(t,0,[0,2])?.concept.id,'financial-bank');assert.equal(resolvePulseConcept(t,3,[3,6])?.concept.id,'river-bank');});
test('near evidence outranks equally numerous distant evidence',()=>assert.equal(resolvePulseConcept('water the old bank loan'.split(' '),3)?.concept.id,'financial-bank'));
test('new senses resolve without guessing when evidence is absent',()=>{assert.equal(resolvePulseConcept(['cell','membrane'],0)?.concept.id,'biological-cell');assert.equal(resolvePulseConcept(['cell','voltage'],0)?.concept.id,'battery-cell');assert.equal(resolvePulseConcept(['cell'],0),undefined);});
test('concept aliases cannot cross explicit clause bounds',()=>{assert.equal(resolvePulseConcept(['forest','loss'],0,[0,1]),undefined);assert.equal(resolvePulseConcept(['photosynthesis'],0,[1,2]),undefined);assert.equal(resolvePulseConcept(['forest','loss'],0,[0,2])?.concept.id,'deforestation');});
