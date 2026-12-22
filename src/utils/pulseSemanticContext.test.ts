import {test} from 'node:test';
import assert from 'node:assert/strict';
import {semanticTokens,contextualConcept} from './pulseSemanticContext';
test('ambiguous words do not default to literal illustrations',()=>{assert.equal(contextualConcept(['bank'],0).ambiguous,true);assert.equal(contextualConcept(['mouse'],0).ambiguous,true);});
test('contrast separates competing meanings',()=>{const t=semanticTokens('bank loan but bank river water');assert.equal(contextualConcept(t,0).match?.concept.id,'financial-bank');assert.equal(contextualConcept(t,3).match?.concept.id,'river-bank');});
test('Hindi and Bengali phrases preserve token positions',()=>{for(const phrase of ['বন উজাড়','वनों की कटाई']){const t=semanticTokens(phrase);assert.equal(contextualConcept(t,0).match?.concept.id,'deforestation');assert.equal(contextualConcept(t,0).match?.length,t.length);}});
test('abstract phrases resolve to curated representations',()=>{assert.equal(contextualConcept(semanticTokens('working memory'),0).match?.concept.id,'memory-cognition');});
test('unknown words are not incorrectly marked ambiguous',()=>assert.equal(contextualConcept(['unknown'],0).ambiguous,false));
