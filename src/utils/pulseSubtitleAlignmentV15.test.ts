import test from 'node:test';import assert from 'node:assert/strict';
import {extractAcousticFeatures} from './voiceoverEngine';
import {estimateScriptCues} from './subtitles';
test('estimated SRT respects a measured sentence breath despite unequal text lengths',()=>{
 const rate=16000,pcm=new Float32Array(rate*5);
 for(let i=0;i<pcm.length;i++){const t=i/rate;if(t<1.8||t>=2.65&&t<4.8)pcm[i]=.2*Math.sin(i*.12);}
 const profile=extractAcousticFeatures(pcm,rate);
 const cues=estimateScriptCues('A seed grows. Many green leaves appear one by one.',profile,30);
 assert.equal(cues.length,2);assert.ok(cues[0].endSec<=1.82,JSON.stringify(cues));assert.ok(cues[1].startSec>=2.62,JSON.stringify(cues));
 assert.ok(cues.every(c=>c.wordTimes===undefined));
});
