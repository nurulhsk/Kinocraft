import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSrt, serializeSrt, estimateScriptCues, cueSceneSpans, validateCues, sceneCaptionTiming } from './subtitles';
import { analyzeVoiceoverToBlueprints, buildScenesFromBlueprints, type AcousticProfile } from './voiceoverEngine';
import { getTotalDuration, getSceneAtTime, getSceneStartTime } from './timeline';
import { exportProjectSubtitles } from './captionEngine';
const profile: AcousticProfile = {durationSec: 4, frameDurationSec: .5, rms:[0,.7,.7,0,0,.7,.7,0], flux:Array(8).fill(.01), zcr:Array(8).fill(.1), noiseFloor:.01, peakRms:.7, meanRms:.35, waveform:Array(120).fill(.4)};
const cues = [{startSec:.5,endSec:1.5,text:'বাংলা কথা।'},{startSec:2.5,endSec:3.5,text:'हिंदी बात।'}];
test('SRT preserves multilingual text, milliseconds, multiline cues, BOM and CRLF',()=>{
  const input='\uFEFF1\r\n00:00:00,501 --> 00:00:01,525\r\nবাংলা\r\nকথা\r\n\r\n2\r\n01:00:02,500 --> 01:00:03,999\r\nहिंदी';
  const parsed=parseSrt(input); assert.equal(parsed[0].text,'বাংলা\nকথা'); assert.equal(parsed[1].startSec,3602.5); assert.deepEqual(parseSrt(serializeSrt(parsed)),parsed);
});
test('SRT rejects overlapping, reversed, malformed and out-of-duration timing',()=>{
  assert.throws(()=>parseSrt('1\n00:00:02,000 --> 00:00:01,000\nWrong'));
  assert.throws(()=>parseSrt('not SRT')); assert.ok(validateCues([{...cues[0],endSec:3},cues[1]])); assert.ok(validateCues(cues,3));
});
test('script alignment follows active speech and preserves words',()=>{
  const result=estimateScriptCues('one two. six ten.',profile,2);
  assert.deepEqual(result.map(c=>c.text),['one two.','six ten.']); assert.equal(result[0].startSec,.5); assert.equal(result[0].endSec,1.5); assert.equal(result[1].startSec,2.5); assert.equal(result[1].endSec,3.5);
  assert.throws(()=>estimateScriptCues('hello',{...profile,rms:Array(8).fill(0)}));
});
test('cue locks preserve gaps, total duration and exact SRT export through scene generation',()=>{
  const spans=cueSceneSpans(cues,4);
  const analysis=analyzeVoiceoverToBlueprints(profile,{cutMode:'hybrid',minPauseMs:240,beatSensitivity:.65,visualStyle:'documentary',subtitleCues:cues,manualCutsSec:[1.25]});
  assert.deepEqual(analysis.cutTimesSec,[2.5]); assert.deepEqual(analysis.segments.map(s=>s.caption),cues.map(c=>c.text));
  const scenes=buildScenesFromBlueprints(analysis.segments,'documentary').map((s,i)=>({...s,duration:spans[i].durationSec,captionWindow:spans[i].captionWindow,transition:'cut' as const}));
  assert.equal(getTotalDuration(scenes),4); assert.equal(getSceneAtTime(scenes,2.6)?.sceneIndex,1); assert.deepEqual(sceneCaptionTiming(scenes[0]),{start:.5,end:1.5,duration:1}); assert.deepEqual(parseSrt(exportProjectSubtitles(scenes,'srt')),cues);
});
test('sub-half-second scene intervals do not drift',()=>{
  const short=[{startSec:0,endSec:.1,text:'a'},{startSec:.2,endSec:.3,text:'b'},{startSec:.4,endSec:.49,text:'c'}];
  const spans=cueSceneSpans(short,.5);
  const scenes=spans.map((s,i)=>({id:String(i),title:s.caption,duration:s.durationSec,caption:s.caption,captionWindow:s.captionWindow,backgroundType:'solid' as const,backgroundColor:'#000',transition:'cut' as const,elements:[]}));
  assert.ok(Math.abs(getTotalDuration(scenes)-.5)<1e-9); assert.equal(getSceneStartTime(scenes,2),.4); assert.deepEqual(parseSrt(exportProjectSubtitles(scenes,'srt')),short);
});

test('karaoke SRT word tags parse to wordTimes and clean text',()=>{
  const parsed=parseSrt('1\n00:00:01,000 --> 00:00:03,000\n<00:00:01,200>hello <00:00:01,800>brave <00:00:02,400>world\n\n2\n00:00:03,500 --> 00:00:04,500\nplain cue');
  assert.equal(parsed[0].text,'hello brave world');
  assert.deepEqual(parsed[0].wordTimes,[
    {startSec:1.2,endSec:1.8,text:'hello'},
    {startSec:1.8,endSec:2.4,text:'brave'},
    {startSec:2.4,endSec:3,text:'world'},
  ]);
  assert.equal(parsed[1].wordTimes,undefined);
  assert.ok(validateCues([{startSec:0,endSec:2,text:'a b',wordTimes:[{startSec:1.5,endSec:1.6,text:'b'},{startSec:0.5,endSec:0.6,text:'a'}]}]));
});
test('word onsets drive scene cut, caption window, rows and scene-relative wordTimes',()=>{
  const timed=[
    {startSec:0.5,endSec:3,text:'hello brave world.',wordTimes:[
      {startSec:1.2,endSec:1.8,text:'hello'},{startSec:1.8,endSec:2.4,text:'brave'},{startSec:2.4,endSec:2.7,text:'world.'}]},
    {startSec:3.5,endSec:5,text:'Next scene here.',wordTimes:[
      {startSec:4,endSec:4.4,text:'Next'},{startSec:4.4,endSec:4.7,text:'scene'},{startSec:4.7,endSec:4.9,text:'here.'}]},
  ];
  const spans=cueSceneSpans(timed,6);
  // Scene 2 starts at its first spoken word (4.0), not the cue box (3.5);
  // caption windows follow first/last word, not cue padding.
  assert.equal(spans[0].startSec,0); assert.equal(spans[0].endSec,4);
  assert.deepEqual(spans[0].captionWindow,{startSec:1.2,endSec:2.7});
  assert.equal(spans[1].startSec,4); assert.equal(spans[1].durationSec,2);
  assert.deepEqual(spans[1].captionWindow,{startSec:0,endSec:0.9});
  assert.deepEqual(spans[1].wordTimes?.map(w=>[w.text,w.startSec,w.endSec]),
    [['Next',0,0.4],['scene',0.4,0.7],['here.',0.7,0.9]]);
  assert.deepEqual(spans[0].captionRows,[{text:'hello brave world.',startSec:1.2,endSec:2.7}]);
});
