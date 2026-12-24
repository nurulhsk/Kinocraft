import test from 'node:test';
import assert from 'node:assert/strict';
import {alignSongLyrics,applySongWordTimes,beatPulse,buildSongScenes,validateSongWords} from './songLyrics';
import {getTotalDuration,getSceneStartTime} from './timeline';
const word=(text:string,startSec:number,endSec:number)=>({text,startSec,endSec});
test('aligns repeated Bengali choruses sequentially',()=>{const cues=alignSongLyrics('তুমি আমি\nতুমি আমি',[word('তুমি',1,2),word('আমি',2,3),word('তুমি',5,6),word('আমি',6,7)]);assert.deepEqual(cues.map(c=>[c.startSec,c.endSec]),[[1,3],[5,7]]);});
test('preserves written Hindi punctuation and rejects unmatched lyrics',()=>{const w=[word('कुछ',1,2),word('बातें।',2,3)];assert.equal(alignSongLyrics('कुछ बातें!',w)[0].text,'कुछ बातें!');assert.throws(()=>alignSongLyrics('कुछ और',w),/could not be matched/);});
test('song scenes preserve total length, gaps, and scene relative word and beat times',()=>{let i=0;const cues=[{text:'Hello',startSec:2,endSec:3,words:[word('Hello',2,3)]},{text:'Again',startSec:5,endSec:6}];const b=buildSongScenes(cues,8,()=>String(++i),[2.5,4,5.25]);assert.equal(getTotalDuration(b.scenes),8);assert.equal(getSceneStartTime(b.scenes,1),5);assert.deepEqual(b.scenes[0].captionWindow,{startSec:2,endSec:3});assert.deepEqual(b.wordTimes['1'],[word('Hello',0,1)]);assert.deepEqual(b.beatTimes,{'1':[.5],'2':[.25]});});
test('word timings override estimates only if current text and timing are valid',()=>{const w=[{rawText:'Hi',startSec:.2,endSec:.6}];assert.deepEqual(applySongWordTimes(w,[word('Hi',0,1)],1),[{rawText:'Hi',startSec:0,endSec:1}]);assert.equal(applySongWordTimes(w,[word('Bye',0,1)],1),w);assert.equal(applySongWordTimes(w,[word('Hi',0,2)],1),w);});
test('rejects out of bounds or overlapping manual word timestamps',()=>{const c={text:'a b',startSec:0,endSec:3,words:[word('a',0,2),word('b',1,3)]};assert.match(validateSongWords([c])!,/invalid word/);assert.throws(()=>buildSongScenes([c],3,()=> 'id'));});
test('beat pulse is deterministic and bounded',()=>{assert.equal(beatPulse([1,2],.87),0);assert.equal(beatPulse([1,2],1),1);assert.ok(beatPulse([1,2],1.1)<1);assert.equal(beatPulse([1,2],1.3),0);});
test('beat pulse never pops: peak on the beat, bounded 60fps step',()=>{
 // Anticipation rise before the beat, settle after it; the
 // old exp decay jumped 0->1 in one frame (8% scale pop).
 assert.ok(beatPulse([1],.94)>0&&beatPulse([1],.94)<.6,'rises before the beat');
 assert.ok(beatPulse([1],1.11)>0&&beatPulse([1],1.11)<.6,'settles after the beat');
 let peak=0,prev=beatPulse([1,1.25],.7);
 for(let i=1;i<=90;i++){const v=beatPulse([1,1.25],.7+i/60);peak=Math.max(peak,Math.abs(v-prev));prev=v;}
 assert.ok(peak<.25,`max 60fps pulse step ${peak}`);
 assert.equal(beatPulse([NaN],1),0);assert.equal(beatPulse([1],NaN),0);
});
