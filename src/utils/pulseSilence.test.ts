import test from 'node:test';
import assert from 'node:assert/strict';
import {requestsPulseSilence,entirelySilentDirection} from './pulseSilence';
import {directPulseMusic} from './pulseMusicDirection';
import {pulseFoleyBudget} from './pulseAudioDirection';
test('explicit silence, not ordinary pauses or ambiguous language',()=>{for(const t of ['A moment of silence','Let there be silence','Remain in silence'])assert.equal(requestsPulseSilence(t),true);for(const t of ['A quiet morning','A pause','Not a moment of silence','Could we observe silence?'])assert.equal(requestsPulseSilence(t),false);});
test('only entirely explicit silence suppresses automatic music',()=>{const s={id:'a',caption:'Let there be silence',duration:4};assert.equal(entirelySilentDirection([s]),true);assert.equal(directPulseMusic([s],[],true,undefined,null),undefined);assert.ok(directPulseMusic([s,{...s,id:'b',caption:'A new day'}],[],true,undefined,null));assert.equal(entirelySilentDirection([]),false);assert.equal(entirelySilentDirection([{...s,duration:NaN}]),false);});
test('new silence cues suppress new Foley',()=>assert.equal(pulseFoleyBudget({caption:'Let there be silence',duration:5}),0));
