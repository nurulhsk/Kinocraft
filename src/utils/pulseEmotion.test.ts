import test from 'node:test';
import assert from 'node:assert/strict';
import {planPulseEmotion} from './pulseEmotion';
const plan=(...captions:string[])=>planPulseEmotion(captions.map((caption,i)=>({id:String(i),caption,duration:4})));
test('recognizes explicit emotional cues',()=>assert.deepEqual(plan('A peaceful morning','A threat approaches','An emergency','Deep grief','An unexplained mystery','Renewed hope').map(x=>x.emotion),['calm','tension','urgency','sadness','curiosity','hope']));
test('neutral on ambiguous, negated or unsupported cues',()=>assert.ok(plan('No danger','Fear and grief','Perhaps urgent','A table','শান্ত সকাল').every(x=>x.emotion==='neutral')));
test('intensity progression resets at chapter boundary',()=>assert.deepEqual(plan('Calm','Danger','Chapter 2: grief','Emergency').map(x=>x.change),['steady','rise','steady','rise']));
test('deterministic, repeated words do not inflate evidence',()=>{const a=plan('Fear fear fear and grief');assert.equal(a[0].emotion,'neutral');assert.deepEqual(a,plan('Fear fear fear and grief'));});
test('invalid duration neutral',()=>assert.equal(planPulseEmotion([{id:'x',caption:'Emergency',duration:NaN}])[0].emotion,'neutral'));
test('script meaning colours BGM sections, neutral lines carry (owner 2026-12-24)',()=>{
 const sea=plan('Mount Everest under the ocean','The pressure would crush it','A ship sank in the darkness','Nobody has seen the bottom');
 assert.equal(sea[0].emotion,'curiosity');
 assert.equal(sea[1].emotion,'tension');
 assert.equal(sea[2].emotion,'tension');
 assert.equal(sea[3].emotion,'tension','section carry, no snap to neutral');
 assert.equal(plan('A table and a chair')[0].emotion,'neutral');
});
test('owner verdict: negation scopes to its word, absence lines still colour BGM',()=>{
 const seq=plan('The advertisement promised a greener tomorrow','Then a small village built its own solar roof','No sunlight reaches the bottom of the sea','Families could not drink the water','The factory kept burning coal','But the town slowly learned to grow food again','No danger here');
 assert.deepEqual(seq.map(x=>x.emotion),['curiosity','hope','tension','tension','tension','hope','neutral']);
 assert.equal(plan('A candle burned in the small home')[0].emotion,'calm');
 assert.equal(plan('No one asked where the money went')[0].emotion,'curiosity');
});
test('owner verdict: event emotion beats scenery, valence follows subject',()=>{
 const one=(caption:string)=>plan(caption)[0].emotion;
 // Scenery must not calm a disaster; alarm votes must not cancel.
 assert.equal(one('The river flooded the fields and washed away the bridge'),'tension');
 assert.equal(one('A storm is coming and the boats must return now'),'urgency');
 assert.equal(one('Within seconds the fire spread through the market'),'urgency');
 assert.equal(one('Earthquake tremors shook the buildings at midnight'),'tension');
 // Rising is only good news for some subjects.
 assert.equal(one('Prices kept rising while wages stayed the same'),'tension');
 assert.equal(one('The price of rice doubled in a single year'),'tension');
 assert.equal(one('Hope rising in the village'),'hope');
 // Joy/achievement events colour the bed; scenery alone stays calm.
 assert.equal(one('Clean water finally reached every home in the village'),'hope');
 assert.equal(one('They planted a thousand trees along the road'),'hope');
 assert.equal(one('She studied every night and passed the exam'),'hope');
 assert.equal(one('At dawn the village woke to birdsong'),'calm');
 assert.equal(one('A candle burned in the small home'),'calm');
 assert.equal(one('No flood reached the village this year'),'calm');
});
test('owner verdict: disaster/relief events vote, scenery does not calm them',()=>{
 const one=(caption:string)=>plan(caption)[0].emotion;
 assert.equal(one('The bridge gave way and three workers were swept into the river'),'tension');
 assert.equal(one('The forest burned for nine days and the villages choked on ash'),'tension');
 assert.equal(one('Debt collectors knocked on the door every morning'),'tension');
 assert.equal(one('Her hands shook as she opened the letter'),'tension');
 assert.equal(one('The train was late and the platform filled with angry crowds'),'tension');
 assert.equal(one('The factory promised jobs but the river turned black'),'tension');
 assert.equal(one('The old woman waited at the station every evening for a son who never returned'),'sadness');
 assert.equal(one('The children finally got clean water at school'),'hope');
 assert.equal(one('The medicine reached the island just in time'),'hope');
 assert.equal(one('The exam results came and the whole class cheered'),'hope');
 assert.equal(one('After ten years the well was dug again and water returned'),'hope');
 // Guards: domestic burning/sweeping stays calm.
 assert.equal(one('A candle burned in the small home'),'calm');
 assert.equal(one('She swept the floor of the quiet home in the morning'),'calm');
});
