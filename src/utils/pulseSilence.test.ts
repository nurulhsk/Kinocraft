import test from 'node:test';
import assert from 'node:assert/strict';
import {requestsPulseSilence,entirelySilentDirection} from './pulseSilence';
import {directPulseMusic} from './pulseMusicDirection';
import {pulseFoleyBudget} from './pulseAudioDirection';
test('explicit silence, not ordinary pauses or ambiguous language',()=>{for(const t of ['A moment of silence','Let there be silence','Remain in silence'])assert.equal(requestsPulseSilence(t),true);for(const t of ['A quiet morning','A pause','Not a moment of silence','Could we observe silence?'])assert.equal(requestsPulseSilence(t),false);});
test('only entirely explicit silence suppresses automatic music',()=>{const s={id:'a',caption:'Let there be silence',duration:4};assert.equal(entirelySilentDirection([s]),true);assert.equal(directPulseMusic([s],[],true,undefined,null),undefined);assert.ok(directPulseMusic([s,{...s,id:'b',caption:'A new day'}],[],true,undefined,null));assert.equal(entirelySilentDirection([]),false);assert.equal(entirelySilentDirection([{...s,duration:NaN}]),false);});
test('new silence cues suppress new Foley',()=>assert.equal(pulseFoleyBudget({caption:'Let there be silence',duration:5}),0));
import {captionIsAbsentOrNonEvent} from './pulseSilence';
test('owner verdict: absent and non-event captions are directed silent, present scenes are not',()=>{
 for(const t of [
  'The ferry failed to arrive that morning.',
  'The bell almost rang, but the rope snapped.',
  'She dreamed the thunder cracked over the hills.',
  'The dog did not bark at the gate.',
  'The rain nearly fell, then the clouds moved on.',
  'The bridge was never built over the gorge.',
  'The lighthouse had vanished from the point.',
  'Imagine a bell ringing over the sleeping harbour.',
  'The train never came to the station.',
  'Workers failed to build the bridge.',
 ])assert.equal(captionIsAbsentOrNonEvent(t),true,t);
 for(const t of [
  'The ferry was not late for the crossing.',
  'It was not a ferry but a train that crossed the causeway.',
  'The kit held no nets, only hooks and lines.',
  'No bridge crossed the wide river.',
  'Prices doubled in five years.',
  'Prices nearly doubled in five years.',
  'Almost every boat sank in the storm.',
  'The rain hammered the tin roof all night.',
  'The bell did not ring, then it rang at dawn.',
  'The ferry failed to arrive, so women rowed across the river.',
  'She dreamed of home, then the bell rang at dawn.',
  'No machinery starts',
  'Tomorrow the bell will ring at dawn.',
  'The boat did not sink that winter.',
 ])assert.equal(captionIsAbsentOrNonEvent(t),false,t);
});
