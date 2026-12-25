import test from 'node:test';import assert from 'node:assert/strict';
import {planVisualCueSpans,finalizeSemanticVoiceover} from './semanticVisualBeats';
import {analyzeVoiceoverToBlueprints,extractAcousticFeatures} from './voiceoverEngine';
import {assertGeneratedScenes} from './pulseGenerationSafety';
import {exportProjectSubtitles} from './captionEngine';
import {parseSrt} from './subtitles';
import type {CanvasElement,Scene,DetectedPause} from '../types/studio';
const cue=(text:string,startSec:number,endSec:number)=>({text,startSec,endSec});
const pause=(startSec:number,endSec:number):DetectedPause=>({startSec,endSec,midSec:(startSec+endSec)/2,durationMs:(endSec-startSec)*1000,depth:1});
test('full stop and SRT boundary do not force a new visual scene for a continuing subject',()=>{
 const cues=[cue('A train approaches.',0,2),cue('The train slows down.',2,4),cue('A bicycle comes along.',4.6,6.8)];
 const spans=planVisualCueSpans(cues,7,[pause(4.05,4.55)]);
 assert.equal(spans.length,2);assert.equal(spans[0].captionRows.length,2);
 assert.equal(spans[1].startSec,4.3);assert.equal(spans[1].captionRows[0].startSec,.3);
 assert.equal(spans[1].boundaryReason,'vocal-pause');
});
test('strong breath separates even a recurring subject; unrelated complete thoughts stay separate',()=>{
 const a=cue('The train approaches.',0,2),b=cue('The train stops.',2.3,4);
 assert.equal(planVisualCueSpans([a,b],4.5,[pause(1.95,2.45)]).length,2);
 assert.equal(planVisualCueSpans([a,cue('The bicycle stops.',2,4)],4.5,[]).length,2);
});
test('preplanned source rows and visual scenes use exact SRT timings; second cue object cannot enter during first',()=>{
 const cues=[{...cue('A boat passes by',0,2),wordTimes:[cue('A',0,.2),cue('boat',.3,.7),cue('passes',.9,1.4),cue('by',1.5,1.9)]},{...cue('the lighthouse.',2,4),wordTimes:[cue('the',2.1,2.4),cue('lighthouse',2.7,3.5)]}];
 const [span]=planVisualCueSpans(cues,4.5,[]);
 const make=(id:string,sourceText:string):CanvasElement=>({id,type:'shape',shapeKind:'rect',label:'PulseCut object · '+id,x:20,y:20,width:20,height:20,color:'#fff',fontSize:20,opacity:1,animation:'fade',delay:0,zIndex:2,semanticVisualAnchor:{sourceText,role:'subject'}});
 const s:Scene={id:'one',title:'one',caption:span.caption,duration:span.durationSec,captionWindow:span.captionWindow,captionRows:span.captionRows,backgroundType:'solid',backgroundColor:'#123456',transition:'cut',elements:[make('boat','boat'),make('light','lighthouse')]};
 const result=finalizeSemanticVoiceover([s],cues);
 assertGeneratedScenes(result,4.5,cues);
 assert.equal(result.length,1);assert.equal(result[0].elements[0].clipWindow?.start,.3);assert.equal(result[0].elements[1].clipWindow?.start,2.7);assert.equal(result[0].elements[1].semanticVisualTiming?.basis,'word');
 assert.deepEqual(parseSrt(exportProjectSubtitles(result,'srt')),cues.map(({wordTimes,...c})=>c));
});
test('analysis returns actual scene grouping before layer-building, with same original caption rows and exact duration',()=>{
 const pcm=new Float32Array(16000*7);
 for(let i=0;i<pcm.length;i++)if(i<16000*4||i>=16000*4.6)pcm[i]=.2*Math.sin(i*.12);
 const profile=extractAcousticFeatures(pcm,16000);
 const cues=[cue('The train approaches.',0,2),cue('The train stops.',2,4),cue('A bicycle rolls.',4.6,6.8)];
 const r=analyzeVoiceoverToBlueprints(profile,{cutMode:'pauses',minPauseMs:250,beatSensitivity:.6,visualStyle:'documentary',subtitleCues:cues,visualCuePlanning:true});
 assert.equal(r.segments.length,2);assert.equal(r.visualSceneSpans?.[0].captionRows.length,2);assert.equal(r.segments.reduce((n,s)=>n+s.durationSec,0),7);
 assert.equal(r.segments[0].caption,'The train approaches. The train stops.');
});

test('script-only mode also treats full stop as candidate, not mandatory visual cut',()=>{
 const pcm=new Float32Array(16000*7);
 for(let i=0;i<pcm.length;i++)if(i<16000*4||i>=16000*4.6)pcm[i]=.2*Math.sin(i*.12);
 const profile=extractAcousticFeatures(pcm,16000);
 const r=analyzeVoiceoverToBlueprints(profile,{cutMode:'pauses',minPauseMs:250,beatSensitivity:.6,visualStyle:'documentary',transcript:'The train approaches. The train stops. A bicycle rolls.',visualCuePlanning:true});
 assert.equal(r.segments.length,2);assert.equal(r.segments[0].caption,'The train approaches. The train stops.');
});
