import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildNarratedProcessScene,planNarratedProcess,readProcessCues} from './editorialProcess';
import {captionAtSceneTime,exportProjectSubtitles} from './captionEngine';
import {computeElementAnimationState,getTotalDuration} from './timeline';

const text=['First pour the water into a pot.','Then heat the water slowly.','Next filter the water through a sieve.','Finally collect the water in a bottle.'];
const starts=[.16,5.855,9.78,15.61],duration=21.645;
const raw=text.map((caption,i)=>({text:caption,startSec:starts[i],endSec:starts[i+1]??duration,
 wordTimes:caption.split(' ').map((word,j)=>({text:word,startSec:starts[i]+j*.49,endSec:starts[i]+j*.49+.33}))}));

test('process creates one audio-length scene with distinct editable layers and exact onsets',()=>{
 const input=readProcessCues(raw);
 const snapshot=structuredClone(input);
 for(const ratio of ['16:9','9:16','4:5'] as const){
  const out=buildNarratedProcessScene(input,duration,ratio,'process')!;
  assert.equal(out.elements.length,15);
  assert.equal(getTotalDuration([out]),duration);
  assert.equal(new Set(out.elements.map(l=>l.id)).size,15);
  assert.deepEqual(out.elements.filter(l=>l.label.endsWith(' label')).map(l=>l.delay),raw.map(r=>r.wordTimes[1].startSec));
  assert.deepEqual(out.elements.filter(l=>l.label.endsWith(' handoff')).map(l=>l.delay),raw.slice(1).map(r=>r.wordTimes[1].startSec));
  assert.equal(new Set(out.elements.filter(l=>l.label.endsWith(' apparatus')).map(l=>l.imageUrl)).size,4);
  assert.ok(out.elements.every(l=>!l.soundFx&&!l.locked));
  for(const e of out.elements){
   assert.equal(computeElementAnimationState(e,e.delay-.01,out.duration).opacity,0);
   assert.equal(computeElementAnimationState(e,e.delay+.21,out.duration).opacity,1);
   if(e.diagram)assert.match(e.imageUrl!,/^data:image\/svg\+xml;/);
  }
  // Rows keep their verified word onsets so row karaoke follows
  // the spoken word instead of estimated row timing.
  assert.deepEqual(out.captionRows,raw);
  assert.deepEqual(captionAtSceneTime(out,starts[2]+.2)?.wordTimes?.map(w=>w.startSec),
   raw[2].wordTimes.map(w=>Number((w.startSec-starts[2]).toFixed(3))));
  assert.deepEqual(captionAtSceneTime(out,0),undefined);
  assert.equal(captionAtSceneTime(out,starts[2]+.2)?.text,text[2]);
 }
 assert.deepEqual(input,snapshot);
});
test('supports three explicit operations and fails closed without valid verified source word timings',()=>{
 assert.deepEqual(planNarratedProcess('First heat water. Then filter it. Finally collect it.')?.steps.map(s=>s.operation),['heat','filter','collect']);
 assert.equal(planNarratedProcess('First heat water. Then maybe filter it. Finally collect it.'),undefined);
 assert.throws(()=>readProcessCues(raw.map((row,i)=>i===2?{...row,wordTimes:undefined}:row)));
 assert.throws(()=>readProcessCues(raw.map((row,i)=>i===2?{...row,text:'Next filter oil through a sieve.'}:row)));
 assert.throws(()=>readProcessCues(raw.map((row,i)=>i===2?{...row,wordTimes:row.wordTimes.map(w=>({...w,startSec:row.startSec}))}:row)));
 assert.equal(buildNarratedProcessScene(readProcessCues(raw),duration+.96,'16:9','x'),undefined);
 assert.deepEqual(captionAtSceneTime({caption:'Old caption',duration:4},2),{text:'Old caption',time:2,duration:4,startSec:0,wordTimes:undefined,highlights:undefined});
});

test('SRT/WebVTT preserve source rows and timing; editing the caption intentionally invalidates old alignment',()=>{
 const supported=buildNarratedProcessScene(readProcessCues(raw),duration,'16:9','timed')!;
 const preceding={...supported,caption:'An introduction.',captionRows:undefined,duration:2};
 const srt=exportProjectSubtitles([preceding,supported],'srt',2);
 const vtt=exportProjectSubtitles([preceding,supported],'vtt',2);
 const fixed=['00:02.160 --> 00:07.855','00:07.855 --> 00:11.780','00:11.780 --> 00:17.610','00:17.610 --> 00:23.645'];
 for(const [i,window] of fixed.entries()){
  assert.ok(vtt.includes(window.replace(/^/,'00:').replace(' --> ',' --> 00:')+'\n'+raw[i].text));
  assert.ok(srt.includes(window.replace(/\./g,',').replace(/^/,'00:').replace(' --> ',' --> 00:')+'\n'+raw[i].text));
 }
 assert.equal(captionAtSceneTime({...supported,caption:'Edited transcript.'},8)?.text,'Edited transcript.');
 assert.ok(exportProjectSubtitles([{...supported,caption:'Edited transcript.'}],'srt').includes('Edited transcript.'));
 assert.ok(!exportProjectSubtitles([{...supported,caption:'Edited transcript.'}],'srt').includes(raw[0].text));
});
