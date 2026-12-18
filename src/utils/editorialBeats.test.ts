import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planEditorialBeats,projectEditorialCaptions} from './editorialBeats';
import {sceneCaptionAt,cueSceneSpans} from './subtitles';
import {composeEditorialRelation} from './editorialRelation';
import type {Scene} from '../types/studio';
const raw=[{text:'The battery drains',startSec:.22,endSec:1.52},{text:'because the screen stays bright.',startSec:1.61,endSec:3.82},{text:'What can we change?',startSec:4.87,endSec:6.25},{text:'Reduce display brightness.',startSec:6.58,endSec:7.95}];
const scenes=(cues=raw)=>cueSceneSpans(planEditorialBeats(cues,8.4),8.4).map((s,i)=>({id:String(i),title:s.caption,caption:s.caption,captionWindow:s.captionWindow,duration:s.endSec-s.startSec,backgroundType:'solid',backgroundColor:'#121212',transition:'cut',elements:[]} satisfies Scene));
test('combine unfinished phrase with cause; retain standalone question/payoff and full timeline',()=>{
 const groups=planEditorialBeats(raw,8.4);
 assert.equal(groups.length,3);
 assert.ok(groups[0].text.includes('because'));
 assert.equal(scenes().reduce((n,s)=>n+s.duration,0),8.4);
});
test('exact raw caption windows are independent of visuals and silence',()=>{
 const input=scenes(),snap=JSON.stringify(raw);
 const p=projectEditorialCaptions(input,raw,8.4);
 assert.equal(sceneCaptionAt(p[0],0),undefined);
 assert.equal(sceneCaptionAt(p[0],.22)?.text,raw[0].text);
 assert.equal(sceneCaptionAt(p[0],1.55),undefined);
 assert.equal(sceneCaptionAt(p[0],1.61)?.text,raw[1].text);
 assert.equal(sceneCaptionAt(p[0],4.5),undefined);
 assert.equal(sceneCaptionAt(p.at(-1)!,p.at(-1)!.duration-.01),undefined);
 assert.equal(JSON.stringify(raw),snap);
 const changed=raw.map((c,i)=>i===1?{...c,text:'Edited caption',startSec:1.65}:c);
 const out=projectEditorialCaptions(p,changed,8.4);
 assert.equal(sceneCaptionAt(out[0],1.66)?.text,'Edited caption');
 assert.deepEqual(out.map(s=>s.elements),p.map(s=>s.elements));
 assert.deepEqual(out.map(s=>s.caption),p.map(s=>s.caption));
});
test('straddling caption is legible in both scenes without extending voice timing',()=>{
 const out=projectEditorialCaptions(scenes(),[{text:'Long caption across the cut',startSec:4.5,endSec:5.1}],8.4);
 assert.equal(out[0].captionCues?.[0].sourceIndex,0);
 assert.equal(out[1].captionCues?.[0].sourceIndex,0);
 assert.equal(out[0].captionCues?.[0].endSec,out[0].duration);
 assert.equal(out[1].captionCues?.[0].startSec,0);
});
test('legacy captions continue to render with no generated track',()=>{
 const old={...scenes()[0],caption:'Legacy',captionWindow:undefined};
 assert.equal(sceneCaptionAt(old,1)?.text,'Legacy');assert.equal(sceneCaptionAt(old,1)?.timed,false);
});
test('causality poses separated editable nodes and connector only for definite spoken relation',()=>{
 const layers=composeEditorialRelation('The screen runs dark because the battery depleted.','16:9',.2,1,4);
 assert.equal(layers.length,5);
 assert.equal(layers[4].lucideIconName,'arrow-left');
 assert.equal(layers[4].clipWindow?.start,1);
 assert.ok(layers[4].motionTracks?.scale?.length===3);
 assert.ok(layers.some(l=>l.text?.includes('battery depleted')));
 assert.deepEqual(composeEditorialRelation('It might go dark because something failed?','16:9',.2,1,4),[]);
});

test('export SRT preserves the raw cue across scene boundaries only once',async()=>{
 const {exportProjectSubtitles}=await import('./captionEngine');
 const projected=projectEditorialCaptions(scenes(),[{text:'Exact cross-cut cue',startSec:4.5,endSec:5.1}],8.4);
 assert.equal(exportProjectSubtitles(projected,'srt'),'1\n00:00:04,500 --> 00:00:05,100\nExact cross-cut cue\n');
});

test('an explicitly separate question does not invalidate an unpunctuated completed statement',()=>{
 const groups=planEditorialBeats([{text:'The anode stops because the charge is exhausted',startSec:0,endSec:3.2},{text:'What happens next?',startSec:3.3,endSec:4.5}],4.7);
 assert.equal(groups.length,2);
});
test('a shorter visual timeline can reproject the raw voiceover track without modifying cues',()=>{
 const original=JSON.stringify(raw);
 const short=projectEditorialCaptions(scenes().slice(0,1),raw,8.4,false);
 assert.equal(short.length,1);
 assert.equal(short[0].captionCues?.length,2);
 assert.equal(JSON.stringify(raw),original);
});
