import test from 'node:test';
import assert from 'node:assert/strict';
import {detectAssertedPulseEffects,pulseEffectOccurrence} from './pulseAssertedEffects';
import {eventSfxFor,modelPulseEffectFor} from '../optional/repoLinks/director';
import {detectSfxEvents,spokenWordTime} from './pulseSfxDirection';
test('later real named action replaces rejected first named event, at the original spoken index',()=>{
 const cases:[string,string,number][]=[
  ['The bell did not ring, then the dog barked.','pro-dog-bark',8],
  ['The bell did not ring, then it exploded.','pro-deep-impact',7],
  ['The bell did not ring, then it rang.','pro-bike-bell',7],
  ['The pump failed to stop and the tank overflowed.','pro-water-flow',8],
  ['The dog did not bark and the bell rang.','pro-bike-bell',8],
 ];
 for(const [text,preset,wordIndex] of cases){
  const r=detectAssertedPulseEffects(text);
  assert.equal(r[0]?.preset,preset,text);
  assert.equal(r[0]?.wordIndex,wordIndex,text);
  const legacy=eventSfxFor(text);
  assert.equal(legacy?.preset,preset,text);
  assert.equal(legacy?.wordIndex,wordIndex,text);
  assert.ok(spokenWordTime({caption:text,duration:5},wordIndex)>2.5);
 }
});
test('wrong optional model cue cannot override the actual asserted effect or time; model null stays null',()=>{
 const text='The bell did not ring, then the dog barked.';
 assert.equal(modelPulseEffectFor(text,'bell')?.preset,'pro-dog-bark');
 assert.equal(modelPulseEffectFor(text,'bell')?.wordIndex,8);
 assert.equal(modelPulseEffectFor(text,null),null);
 assert.equal(modelPulseEffectFor('The bell did not ring','bell'),null);
 assert.equal(modelPulseEffectFor('The bell rang at dawn','bell')?.preset,'pro-bike-bell');
 assert.equal(pulseEffectOccurrence('The bell rang then the bell rang','rang',6),1);
});
test('localized negated effect is not emitted; later asserted dog or bell event is recognized',()=>{
 const cases:[string,string][]=[
  ['ঘণ্টা বাজেনি, কিন্তু কুকুর ডাকল।','pro-dog-bark'],
  ['घंटी नहीं बजी, फिर कुत्ता भौंका।','pro-dog-bark'],
  ['কুকুর ডাকেনি, কিন্তু ঘণ্টা বাজল।','pro-bike-bell'],
  ['कुत्ता नहीं भौंका, फिर घंटी बजी।','pro-bike-bell']
 ];
 for(const [text,preset] of cases){
  const r=detectAssertedPulseEffects(text);
  assert.equal(r.length,1,text);
  assert.equal(r[0].preset,preset,text);
  assert.equal(eventSfxFor(text)?.preset,preset,text);
 }
 for(const text of ['ঘণ্টা বাজেনি','घंटी नहीं बजी','A moment of silence','The dog never barked']){
  assert.deepEqual(detectAssertedPulseEffects(text),[],text);
  assert.equal(eventSfxFor(text),null,text);
 }
});
test('existing ordinary affirmative, precise silence and owner near-miss behavior remains intact',()=>{
 for(const text of ['The bell rang at dawn.','The farmer rang the bell.','The train rolled along the track.','The dog barked and the rain fell.'])
  assert.deepEqual(detectAssertedPulseEffects(text),detectSfxEvents(text),text);
 for(const text of ['The bell almost rang, but the rope snapped.','She dreamed the thunder cracked.','The ferry failed to arrive.','Let there be silence'])
  assert.deepEqual(detectAssertedPulseEffects(text),[],text);
 assert.equal(eventSfxFor('bell')?.preset,'pro-bike-bell','bare model token remains available');
});
import {enhanceGeneratedScenes} from '../optional/repoLinks/pulseBridge';
import {finalizePulseFoley} from './pulseFoleyPolicy';
import type {Scene} from '../types/studio';
const fixture=(caption:string):Scene=>({id:'s',title:'Test',caption,duration:5,backgroundType:'solid',backgroundColor:'#223344',transition:'cut',elements:[]});
test('actual legacy bridge metadata does not substitute denied cues and lands later asserted timing',()=>{
 const r=enhanceGeneratedScenes([fixture('The bell did not ring, then the dog barked.')]).scenes[0];
 const sounds=r.elements.flatMap(e=>e.soundFx?[e.soundFx]:[]);
 assert.ok(sounds.some(e=>e.preset==='pro-dog-bark'&&(e.narrationCueSec??0)>3));
 assert.ok(!sounds.some(e=>e.preset==='pro-bike-bell'));
});
test('pure localized named-sound denial also suppresses generic automatic cue metadata when opt-in is checked',()=>{
 for(const caption of ['ঘণ্টা বাজেনি','घंटी नहीं बजी']){
  const r=enhanceGeneratedScenes([fixture(caption)]).scenes;
  assert.ok(r[0].elements.every(e=>!e.soundFx),caption);
  assert.ok(finalizePulseFoley(r,true)[0].elements.every(e=>!e.soundFx),caption);
 }
});
