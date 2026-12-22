import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sampleNarrationPeak as sample,boundedEnvelopeCount,validEnvelopeMarkers} from './narrationEnvelope';
test('peak interpolation clamps malformed waveform samples',()=>{assert.equal(sample([NaN,1],10,5),.5);assert.equal(sample([-2,4],10,5),.5);assert.equal(sample([Infinity],10,1),0);});
test('narration is silent beyond track bounds and invalid durations',()=>{for(const t of [-1,10,11,NaN,Infinity])assert.equal(sample([1,1],10,t),0);for(const d of [0,-1,NaN,Infinity])assert.equal(sample([1],d,0),0);});
test('envelope sizes and timestamps remain bounded',()=>{assert.equal(boundedEnvelopeCount(Infinity),96);assert.equal(boundedEnvelopeCount(1e9),16384);assert.equal(boundedEnvelopeCount(16.6),17);assert.deepEqual(validEnvelopeMarkers([-1,0,2,5,NaN,Infinity],5),[0,2]);});
