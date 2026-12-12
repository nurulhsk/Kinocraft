import test from 'node:test';
import assert from 'node:assert/strict';
import { trimCueBoundary, validateCues } from './subtitles';
const cues=[{startSec:0,endSec:1,text:'one'},{startSec:2,endSec:3,text:'two'},{startSec:4,endSec:5,text:'three'}];
test('drag trimming clamps to neighbors and preserves original source',()=>{
 assert.equal(trimCueBoundary(cues,1,'start',-10,6)[1].startSec,1);
 assert.equal(trimCueBoundary(cues,1,'end',10,6)[1].endSec,4);
 assert.equal(cues[1].startSec,2);
 assert.equal(trimCueBoundary(cues,1,'start',4,6)[1].startSec,2.999);
 assert.equal(trimCueBoundary(cues,1,'end',1,6)[1].endSec,2.001);
});
test('drag trimming rounds to milliseconds and clamps to audio duration',()=>{
 const next=trimCueBoundary(cues,2,'end',999,6);assert.equal(next[2].endSec,6);assert.equal(validateCues(next,6),null);
 assert.equal(trimCueBoundary(cues,1,'start',1.45678,6)[1].startSec,1.457);
 assert.deepEqual(trimCueBoundary(cues,1,'end',NaN,6),cues);
});
