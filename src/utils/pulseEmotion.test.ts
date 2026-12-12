import test from 'node:test';
import assert from 'node:assert/strict';
import {planPulseEmotion} from './pulseEmotion';
const plan=(...captions:string[])=>planPulseEmotion(captions.map((caption,i)=>({id:String(i),caption,duration:4})));
test('recognizes explicit emotional cues',()=>assert.deepEqual(plan('A peaceful morning','A threat approaches','An emergency','Deep grief','An unexplained mystery','Renewed hope').map(x=>x.emotion),['calm','tension','urgency','sadness','curiosity','hope']));
test('neutral on ambiguous, negated or unsupported cues',()=>assert.ok(plan('No danger','Fear and grief','Perhaps urgent','A table','শান্ত সকাল').every(x=>x.emotion==='neutral')));
test('intensity progression resets at chapter boundary',()=>assert.deepEqual(plan('Calm','Danger','Chapter 2: grief','Emergency').map(x=>x.change),['steady','rise','steady','rise']));
test('deterministic, repeated words do not inflate evidence',()=>{const a=plan('Fear fear fear and grief');assert.equal(a[0].emotion,'neutral');assert.deepEqual(a,plan('Fear fear fear and grief'));});
test('invalid duration neutral',()=>assert.equal(planPulseEmotion([{id:'x',caption:'Emergency',duration:NaN}])[0].emotion,'neutral'));
