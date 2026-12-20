import {test} from 'node:test';
import assert from 'node:assert/strict';
import {alternateTreatment,treatedVectorPrompt} from './vectorTreatment';
test('alternative treatments are genuinely different instructions for the same brief',()=>{
 const brief='জল রাখার নীল ট্যাংকি, দুটো পাইপ থাকবে';
 const a=treatedVectorPrompt(brief,'clean'), b=treatedVectorPrompt(brief,alternateTreatment('clean'));
 assert.notEqual(a,b);assert.ok(a.endsWith(brief)&&b.endsWith(brief));
 assert.equal(alternateTreatment('dimensional'),'clean');
});
test('the full source text is retained at the length limit',()=>{
 const brief='x'.repeat(3000);
 assert.equal(treatedVectorPrompt(brief,'clean'),brief);
 assert.throws(()=>treatedVectorPrompt('','clean'));
});
