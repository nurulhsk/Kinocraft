import test from 'node:test';import assert from 'node:assert/strict';
import {extractAcousticFeatures,analyzeVoiceoverToBlueprints} from './voiceoverEngine';
const audio=(duration:number,breaks:readonly [number,number][])=>{const rate=16000,p=new Float32Array(rate*duration);for(let i=0;i<p.length;i++){const t=i/rate;if(!breaks.some(([a,b])=>t>=a&&t<b))p[i]=.2*Math.sin(i*.17);}return extractAcousticFeatures(p,rate);};
const base={cutMode:'hybrid' as const,minPauseMs:240,beatSensitivity:.65,visualStyle:'documentary' as const,visualCuePlanning:true};
test('one coherent spoken sentence is not split merely because a max-cadence duration or breath is exceeded',()=>{
 const transcript='A train moves slowly along the railway track towards the distant station through the broad valley.';
 const p=audio(13,[[4,4.3],[8,8.3]]);
 const r=analyzeVoiceoverToBlueprints(p,{...base,transcript});
 assert.equal(r.segments.length,1);assert.equal(r.segments[0].caption,transcript);assert.equal(r.segments[0].durationSec,13);
});
test('infeasibly dense caption text preserves all source words rather than fabricating extra acoustic scenes',()=>{
 const transcript='One bird. A train. A boat. The sun. A tree. A river.';
 const p=audio(2,[]);
 const r=analyzeVoiceoverToBlueprints(p,{...base,transcript});
 assert.equal(r.segments.map(s=>s.caption).join(' '),transcript);
 assert.ok(r.segments.length<=3);assert.equal(r.segments.reduce((sum,s)=>sum+s.durationSec,0),2);
});
