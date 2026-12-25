import test from 'node:test';
import assert from 'node:assert/strict';
import { directPulseVectorScene, pulseVectorSceneElements } from './pulseVectorForgeProducer';
const box={x:0,y:0,width:100,height:100};
function ids(caption:string){
 const r=directPulseVectorScene({caption,durationSec:4,template:'scene',presentation:'scene',flatStyle:true}); assert.ok(r);
 const els=pulseVectorSceneElements(r,box,'group',0);
 return new Set(els.filter(e=>e.semanticVisualObject?.subject==='person'&&e.semanticVisualObject?.role==='primary').map(e=>e.semanticVisualObject?.groupId));
}
test('a narrated gathering includes multiple actual distinct human instances, not one portrait',()=>{
 for(const text of ['The next day, people gather by a bridge.','মানুষ জড়ো হয় সেতুর কাছে।','लोग इकट्ठा होते हैं पुल के पास।'])assert.ok(ids(text).size>=2,text);
});
test('specific headcount and singular subject retain authority',()=>{
 assert.equal(ids('Two people gather near a bridge.').size,2);
 assert.equal(ids('A person stands near a bridge.').size,1);
});
import { detailForSentence } from './sentenceDetails';
test('neutral bank deposits do not imply debt distress or a shackle',()=>{
 for(const text of ['A bank receives a loan deposit.','The bank approves a loan.','The borrower repays the bank loan.'])assert.ok(!detailForSentence(text).includes('debt-chain'),text);
 assert.ok(detailForSentence('The borrower struggles to repay a bank loan.').includes('debt-chain'));
});
test('a mention of river, rising water or waves does not invent a boat',()=>{
 for(const text of ['The river dries because the rain stops.','The riverbank floods.','The waves rise near the shore.'])assert.ok(!detailForSentence(text).includes('river-boat'),text);
 assert.ok(detailForSentence('The ferry crosses the river.').includes('river-boat'));
});
test('literal floodwater does not invent rescue events, houses or active precipitation',()=>{
 const caption='The bank of the river floods.';
 const r=directPulseVectorScene({caption,durationSec:4,template:'scene',presentation:'scene',flatStyle:true});assert.ok(r);
 const layers=pulseVectorSceneElements(r,box,'flood',0); const labels=layers.map(e=>e.label);
 assert.ok(labels.some(l=>/flood water/i.test(l)),labels.join(','));
 assert.ok(labels.every(l=>!/(rescue boat|house|storm cloud|\/ rain$)/i.test(l)),labels.join(','));
});
test('flood with an independently planned boat never duplicates the stock rescue boat',()=>{
 const caption='A boat floats on the river during a flood.';
 const r=directPulseVectorScene({caption,durationSec:4,template:'scene',presentation:'scene',flatStyle:true});assert.ok(r);
 const layers=pulseVectorSceneElements(r,box,'flood-boat',0);
 const boats=layers.filter(e=>e.semanticVisualObject?.subject==='boat'&&e.semanticVisualObject?.role==='primary');assert.equal(boats.length,1);
 assert.ok(!layers.some(e=>/rescue boat/i.test(e.label)));
});
