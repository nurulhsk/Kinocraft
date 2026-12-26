import test from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement,Scene} from '../types/studio';
import {applyPulseEngineDecisions} from './pulseSceneApply';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {applyPulseSequentialScriptShots} from './pulseSequentialShot';
import {motionPose} from './motionComposer';

const text='First a bicycle, then a boat, finally a flower.';
function scene(caption=text,duration=6,id='ordered'):Scene{return{id,title:'Ordered script test',caption,duration,captionWindow:{startSec:0,endSec:duration},elements:[],backgroundType:'solid',backgroundColor:'#152030',transition:'cut'};}
function generated(caption=text,duration=6,aspect:'16:9'|'9:16'|'1:1'|'4:5'='16:9'){
 const input=scene(caption,duration);
 const s=applyPulseEngineDecisions([input],undefined,aspect,undefined,{enableAutoFoley:false}).scenes;
 const result=directOfflineEditorialScenes(s,aspect);assert.ok(result.quality.ok,JSON.stringify(result.quality));
 return result.scenes[0];
}
const primary=(s:Scene)=>s.elements.filter(e=>e.semanticVisualObject?.role==='primary');
test('actual existing VectorForge output is revealed in literal script order with cue-estimated time (not invented word time)',()=>{
 const s=generated();const result=applyPulseSequentialScriptShots([s]);assert.equal(result.reveals,3);
 const [out]=result.scenes;assert.deepEqual(primary(out).map(e=>e.clipWindow?.start),[1,3,5]);
 assert.equal(out.duration,s.duration);assert.equal(out.caption,s.caption);assert.deepEqual(out.captionWindow,s.captionWindow);
 assert.deepEqual(out.elements.map(e=>e.id),s.elements.map(e=>e.id));
 assert.ok(primary(out).every(e=>e.semanticVisualTiming?.basis==='cue-estimated'));
 assert.ok(primary(out).every(e=>e.motionTracks?.x?.length&&e.motionTracks?.opacity?.length));
 assert.ok(out.elements.filter(e=>!e.semanticVisualObject).every(e=>e===s.elements.find(o=>o.id===e.id)));
});
test('complete native editable object groups remain attached at every reveal frame, settle in time, no geometry or paint modification',()=>{
 for(const ratio of ['16:9','9:16','1:1','4:5'] as const){const original=generated(text,6,ratio),r=applyPulseSequentialScriptShots([original]);assert.equal(r.reveals,3,ratio);
  const out=r.scenes[0];for(const p of primary(out)){
   const parts=out.elements.filter(e=>e.semanticVisualObject?.groupId===p.semanticVisualObject!.groupId);assert.ok(parts.length>1);
   const span=p.clipWindow!.end-p.clipWindow!.start;
   for(const e of parts){assert.deepEqual(e.clipWindow,p.clipWindow);const old=original.elements.find(x=>x.id===e.id)!;assert.deepEqual(e.vectorGraphic,old.vectorGraphic);assert.deepEqual(e.vectorForge,old.vectorForge);assert.deepEqual([e.x,e.y,e.width,e.height,e.zIndex],[old.x,old.y,old.width,old.height,old.zIndex]);
    for(let f=0;f<=Math.ceil(span*60);f++){const t=Math.min(span,f/60),pp=motionPose(p,t,span),ep=motionPose(e,t,span);assert.ok(Math.abs((ep.x-pp.x)-(e.x-p.x))<1e-5);assert.ok(ep.x>=1-1e-6&&ep.x+e.width<=99+1e-6);}
    assert.equal(motionPose(e,0,span).opacity,0);assert.equal(motionPose(e,span-.49,span).opacity,e.opacity);assert.equal(motionPose(e,span-.49,span).x,e.x);
   }
  }
 }
});
test('no fabricated sequence when marker, subject, duration, media, author or native movement conditions do not qualify',()=>{
 const original=generated();
 const alter=(patch:Partial<CanvasElement>)=>({...original,elements:original.elements.map((e)=>e.semanticVisualObject?.role==='component'&&e.semanticVisualObject.subject==='bicycle'?{...e,...patch}:e)});
 for(const s of [generated('A bicycle, a boat, and a flower.'),generated(text,3),{...original,caption:'First a bicycle, then a boat, finally a flower?'},
  {...original,caption:'First a bicycle does not move, then a boat, finally a flower.'},
  {...original,manualAdded:true},alter({manualEdit:true}),alter({motionTracks:{x:[{at:0,value:10,easing:'hold'}]}}),alter({vectorForge:undefined,vectorGraphic:undefined}),
  {...original,elements:original.elements.filter(e=>e.semanticVisualObject?.subject!=='boat')}]){const r=applyPulseSequentialScriptShots([s]);assert.equal(r.reveals,0,s.caption);assert.equal(r.scenes[0],s);}
});
test('absolute estimated source clock advances across scenes, clip windows remain scene-relative; reapplying is idempotent',()=>{
 const preceding=scene('An introduction.',4,'prior'),s=generated();
 const r=applyPulseSequentialScriptShots([preceding,s]);assert.equal(r.reveals,3);assert.equal(r.scenes[0],preceding);
 assert.deepEqual(primary(r.scenes[1]).map(e=>e.semanticVisualTiming?.sourceStartSec),[5,7,9]);
 assert.deepEqual(primary(r.scenes[1]).map(e=>e.clipWindow?.start),[1,3,5]);
 const again=applyPulseSequentialScriptShots(r.scenes);assert.equal(again.reveals,0);assert.equal(again.scenes[1],r.scenes[1]);
});

test('recorded ordered reveal preserves verified word onsets and exact subtitle rows, including nonzero scene offsets',async()=>{
 const {applyPulseSequentialVoiceoverShots}=await import('./pulseSequentialShot');
 const {finalizeSemanticVoiceover}=await import('./semanticVisualBeats');
 const prior=scene('Introduction.',4,'prior');
 const wordTimes=text.split(' ').map((text,i)=>({text,startSec:4+i*.6,endSec:4+i*.6+.4}));
 const cue={text,startSec:4,endSec:10,wordTimes};
 const timed=finalizeSemanticVoiceover([prior,generated(text,6)],[{text:'Introduction.',startSec:0,endSec:4},cue]);
 assert.equal(timed.length,2);
 const original=timed[1],rows=JSON.stringify(original.captionRows),snapshot=JSON.stringify(timed);
 const out=applyPulseSequentialVoiceoverShots(timed);
 assert.equal(out.reveals,3);
 const result=out.scenes[1];
 assert.equal(JSON.stringify(timed),snapshot);
 assert.equal(JSON.stringify(result.captionRows),rows);
 assert.equal(result.duration,6);
 assert.deepEqual(primary(result).map(e=>e.clipWindow?.start),[1.2,3,4.8]);
 assert.deepEqual(primary(result).map(e=>e.semanticVisualTiming?.basis),['word','word','word']);
 for(const p of primary(result)){
  const members=result.elements.filter(e=>e.semanticVisualObject?.groupId===p.semanticVisualObject?.groupId);
  for(const e of members){
   assert.deepEqual(e.clipWindow,p.clipWindow);
   assert.deepEqual(e.semanticVisualTiming,p.semanticVisualTiming);
   assert.equal(motionPose(e,0,e.clipWindow!.end-e.clipWindow!.start).opacity,0);
   assert.ok(e.motionTracks?.x?.length);
  }
 }
 const again=applyPulseSequentialVoiceoverShots(out.scenes);assert.equal(again.reveals,0);
});
test('recorded subtitle-only sequence stays estimated and rejects missing, stale, mismatched or authored clocks',async()=>{
 const {applyPulseSequentialVoiceoverShots}=await import('./pulseSequentialShot');
 const {finalizeSemanticVoiceover}=await import('./semanticVisualBeats');
 const timed=finalizeSemanticVoiceover([generated(text,6)],[{text,startSec:0,endSec:6}])[0];
 const r=applyPulseSequentialVoiceoverShots([timed],{});
 assert.equal(r.reveals,3);assert.ok(primary(r.scenes[0]).every(e=>e.semanticVisualTiming?.basis==='cue-estimated'));
 assert.deepEqual(primary(r.scenes[0]).map(e=>e.clipWindow),primary(timed).map(e=>e.clipWindow));
 const modify=(patch:Partial<CanvasElement>)=>({...timed,elements:timed.elements.map(e=>e.semanticVisualObject?.role==='primary'?{...e,...patch}:e)});
 for(const s of [{...timed,captionRows:undefined},{...timed,captionRows:[{text:'Different words',startSec:0,endSec:6}]},
   modify({semanticVisualTiming:{basis:'word',sourceStartSec:1,sourceEndSec:2}}),modify({clipWindow:{start:0,end:6}}),modify({manualEdit:true})]){
  assert.equal(applyPulseSequentialVoiceoverShots([s]).reveals,0);
 }
});

test('merged finalized voiceover rows keep their independent clocks, even across silent gaps',async()=>{
 const {applyPulseSequentialVoiceoverShots}=await import('./pulseSequentialShot');
 const {finalizeSemanticVoiceover}=await import('./semanticVisualBeats');
 const rows=[
  {text:'First a bicycle,',startSec:0,endSec:1.5,wordTimes:[{text:'First',startSec:0,endSec:.25},{text:'a',startSec:.25,endSec:.4},{text:'bicycle,',startSec:.7,endSec:1.2}]},
  {text:'then a boat,',startSec:2,endSec:3.4},
  {text:'finally a flower.',startSec:4,endSec:5.2,wordTimes:[{text:'finally',startSec:4,endSec:4.2},{text:'a',startSec:4.2,endSec:4.4},{text:'flower.',startSec:4.6,endSec:5.1}]},
 ];
 const prior={...scene('Introduction.',4,'prior'),captionRows:[{text:'Introduction.',startSec:0,endSec:4}]};
 const raw={...generated(text,6),captionRows:rows};
 const cues=[{text:'Introduction.',startSec:0,endSec:4},...rows.map(r=>({...r,startSec:r.startSec+4,endSec:r.endSec+4,wordTimes:r.wordTimes?.map(w=>({...w,startSec:w.startSec+4,endSec:w.endSec+4}))}))];
 const timed=finalizeSemanticVoiceover([prior,raw],cues);
 const original=timed[1],result=applyPulseSequentialVoiceoverShots(timed);
 assert.equal(result.reveals,3);
 const out=result.scenes[1];
 assert.deepEqual(out.captionRows,original.captionRows);
 assert.deepEqual(primary(out).map(e=>e.clipWindow?.start),primary(original).map(e=>e.clipWindow?.start));
 assert.deepEqual(primary(out).map(e=>e.semanticVisualTiming?.basis),['word','cue-estimated','word']);
 const starts=primary(out).map(e=>e.clipWindow!.start);
 assert.ok(Math.abs(starts[0]-.7)<.003&&starts[1]>2&&starts[1]<3.4&&Math.abs(starts[2]-4.6)<.003,JSON.stringify(starts));
 for(const p of primary(out))for(const e of out.elements.filter(x=>x.semanticVisualObject?.groupId===p.semanticVisualObject?.groupId)){
  const span=e.clipWindow!.end-e.clipWindow!.start;
  assert.deepEqual(e.clipWindow,p.clipWindow);
  for(let f=0;f<=Math.floor(span*60);f++){const t=f/60;assert.ok(Math.abs((motionPose(e,t,span).x-motionPose(p,t,span).x)-(e.x-p.x))<1e-5);}
 }
 for(const bad of [
  [{...rows[0],endSec:2.2},...rows.slice(1)],
  [...rows.slice(0,2),{...rows[2],text:'finally another flower.'}],
  [{...rows[0],startSec:-.1},...rows.slice(1)],
  [...rows.slice(0,2),{...rows[2],endSec:7}],
 ]){
  const invalid={...original,captionRows:bad};
  const result=applyPulseSequentialVoiceoverShots([timed[0],invalid]);assert.equal(result.reveals,0);assert.equal(result.scenes[1],invalid);
 }
});
