import {test} from 'node:test';
import assert from 'node:assert/strict';
import {whisperChunksToCues,whisperSegmentsToCues} from './whisperCues';
import {validateCues,parseSrt,serializeSrt} from './subtitles';
test('Whisper cues retain multilingual text and split at punctuation',()=>{const c=whisperChunksToCues([{text:'বাংলা',timestamp:[0,.4]},{text:' কথা।',timestamp:[.4,.9]},{text:' हिंदी।',timestamp:[1,1.5]}],2,8);assert.deepEqual(c.map(x=>x.text),['বাংলা কথা।','हिंदी।']);assert.equal(validateCues(c,2),null);assert.equal(parseSrt(serializeSrt(c))[0].endSec,.9);});
test('Whisper cues keep long silent gaps separate and clamp overlaps and duration',()=>{const c=whisperChunksToCues([{text:'a',timestamp:[0,.5]},{text:' b',timestamp:[.4,.8]},{text:' c',timestamp:[2,5]}],3,30);assert.equal(c.length,2);assert.equal(c[0].wordTimes?.[1].startSec,.5);assert.equal(c[1].startSec,2);assert.equal(c[1].endSec,3);assert.equal(validateCues(c,3),null);});
test('malformed and out-of-range chunks cannot create invalid captions',()=>{const c=whisperChunksToCues([{text:'x',timestamp:[NaN,1]},{text:'x',timestamp:[-1,1]},{text:'x',timestamp:[0,null]},{text:'x',timestamp:[5,6]},{text:' valid',timestamp:[0,.2]}],1,0);assert.equal(c.length,1);assert.equal(c[0].text,'valid');assert.equal(validateCues(c,1),null);});

test('standard Whisper segment timestamps preserve multilingual text without fake word timings',()=>{
 const c=whisperSegmentsToCues([{text:' বাংলা কথা। ',timestamp:[0,2.5]},{text:' हिंदी वाक्य।',timestamp:[4,6]}],8);
 assert.deepEqual(c,[{startSec:0,endSec:2.5,text:'বাংলা কথা।'},{startSec:4,endSec:6,text:'हिंदी वाक्य।'}]);
 assert.equal(validateCues(c,8),null);assert.deepEqual(parseSrt(serializeSrt(c)),c);
});
test('missing Whisper segment ends are bounded by the next start or audio duration',()=>{
 const c=whisperSegmentsToCues([{text:'First',timestamp:[.2,null]},{text:'Second',timestamp:[2,null]}],5.1234);
 assert.deepEqual(c,[{startSec:.2,endSec:2,text:'First'},{startSec:2,endSec:5.123,text:'Second'}]);
 assert.equal(validateCues(c,5.1234),null);
});
test('segment conversion rejects malformed intervals and clamps overlaps',()=>{
 const c=whisperSegmentsToCues([{text:'bad',timestamp:[NaN,1]},{text:'bad',timestamp:[1,0]},{text:'one',timestamp:[0,2]},{text:'two',timestamp:[1.9,9]},{text:'late',timestamp:[8,10]}],4);
 assert.deepEqual(c,[{startSec:0,endSec:2,text:'one'},{startSec:2,endSec:4,text:'two'}]);
 assert.equal(validateCues(c,4),null);
});
