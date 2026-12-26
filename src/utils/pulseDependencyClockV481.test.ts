import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene} from '../types/studio';
import type {SubtitleCue} from './subtitles';
import {executePulsePlan} from './pulseExecution';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover,resolveSemanticLayerWindow} from './semanticVisualBeats';
import {establishPulseStaticDependencyTiming} from './pulseSourceContract';
import {applyPulseSourceRoleReveals} from './pulseSequentialShot';
const cat=getBuiltInAssetCatalog();
function initial(caption:string,ratio:'16:9'|'9:16'='16:9',duration=6,cues:SubtitleCue[]=[{text:caption,startSec:0,endSec:duration}]){
 const base:Scene={id:'dep',title:caption,caption,duration,captionWindow:{startSec:cues[0].startSec,endSec:cues.at(-1)!.endSec},captionRows:cues.map(c=>({text:c.text,startSec:c.startSec,endSec:c.endSec,...(c.wordTimes?{wordTimes:c.wordTimes}:{})})),backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]};
 // Existing actual offline engine builds the visual roles first.
 const r=executePulsePlan([[base],cat,[],[],ratio,[{text:caption,startSec:cues[0].startSec,endSec:cues.at(-1)!.endSec}]],false,undefined,true);
 return directOfflineEditorialScenes(r.scenes,ratio).scenes[0];
}
const objects=(s:Scene,subject:string)=>s.elements.filter(e=>!e.hidden&&e.semanticVisualObject?.subject===subject);
const primary=(s:Scene,subject:string)=>objects(s,subject).find(e=>e.semanticVisualObject?.role==='primary')!;
test('verified static native support/containment is established by dependent onset, source time remains original',()=>{
 for(const ratio of ['16:9','9:16'] as const)for(const [caption,owner,target] of [
 ['A red apple rests inside a basket.','apple','basket'],['A small ball sits within a basket.','ball','basket'],['A green bottle stands inside a basket.','bottle','basket'],['A small apple sits atop a box.','apple','box'],
 ] as const){
  const cue={text:caption,startSec:0,endSec:6},base=initial(caption,ratio),s=finalizeSemanticVoiceover([base],[cue])[0],a=primary(s,owner),b=primary(s,target);
  assert.ok(a&&b,caption+' '+ratio);
  assert.ok(b.clipWindow!.start<=a.clipWindow!.start+.001);
  assert.ok(objects(s,target).every(e=>e.animation==='none'&&e.delay===0&&e.clipWindow!.start<=a.clipWindow!.start+.001));
  assert.ok(objects(s,owner).every(e=>['none','fade'].includes(e.animation)&&e.delay===0));
  const timing=resolveSemanticLayerWindow(cue,{sourceText:b.semanticVisualObject!.sourceText,role:'subject'});
  assert.ok(timing&&timing.sourceStartSec>b.clipWindow!.start);
  assert.deepEqual(b.semanticVisualTiming,timing);
  assert.deepEqual(s.captionRows,[{text:caption,startSec:0,endSec:6}]);assert.equal(s.duration,6);
 }
});
test('verified original word timestamps stay exact although visual support is established earlier',()=>{
 const caption='A book rests on a box.',cue:SubtitleCue={text:caption,startSec:0,endSec:4,wordTimes:[
  {text:'A',startSec:0,endSec:.3},{text:'book',startSec:.3,endSec:.95},{text:'rests',startSec:1,endSec:1.55},{text:'on',startSec:1.6,endSec:2},{text:'a',startSec:2.05,endSec:2.2},{text:'box',startSec:2.25,endSec:3.25}
 ]};
 for(const ratio of ['16:9','9:16'] as const){
 const s=finalizeSemanticVoiceover([initial(caption,ratio,4,[cue])],[cue])[0],a=primary(s,'book'),b=primary(s,'box');assert.ok(a&&b);
 assert.ok(b.clipWindow!.start<=a.clipWindow!.start+.001);
 assert.equal(b.semanticVisualTiming?.sourceStartSec,2.25);assert.equal(b.semanticVisualTiming?.basis,'word');
 assert.deepEqual(s.captionRows?.[0].wordTimes,cue.wordTimes);
 }
});
test('opaque concealed closed container establishes at its original meaningful cue start, not late blank scene',()=>{
 const caption='A small apple is inside a closed box.',cue={text:caption,startSec:.4,endSec:5.8},s=finalizeSemanticVoiceover([initial(caption,'16:9',6,[cue])],[cue])[0],b=primary(s,'box');
 assert.ok(b);assert.equal(objects(s,'apple').length,0);assert.equal(b.clipWindow!.start,.4);
 assert.ok(b.semanticVisualTiming!.sourceStartSec>2);assert.deepEqual(s.captionRows,[{text:caption,startSec:.4,endSec:5.8}]);assert.equal(s.duration,6);
});
test('dependency does not cross separately timed caption rows or change unrelated source role arrival',()=>{
 const caption='A red apple rests inside a basket.',cues=[{text:'A red apple rests',startSec:0,endSec:2.3},{text:'inside a basket.',startSec:2.4,endSec:6}];
 const scene=initial(caption,'16:9',6,cues);
 const s=finalizeSemanticVoiceover([{...scene,captionRows:cues.map(c=>({...c}))}],cues)[0],a=primary(s,'apple'),b=primary(s,'basket');
 assert.ok(a&&b);assert.ok(b.clipWindow!.start>=2.4);assert.ok(a.clipWindow!.start<b.clipWindow!.start);
 assert.deepEqual(s.captionRows,cues);assert.equal(establishPulseStaticDependencyTiming(s),s);
 const hold='A girl carries a blue bag.',q={text:hold,startSec:0,endSec:6},held=finalizeSemanticVoiceover([initial(hold)],[q])[0];
 assert.ok(primary(held,'bag')!.clipWindow!.start>primary(held,'person')!.clipWindow!.start);
 assert.equal(establishPulseStaticDependencyTiming(held),held);
 const reveal=applyPulseSourceRoleReveals([held]);assert.ok(reveal.reveals>=1);
});
test('unverified support and protected native timing are not rewritten',()=>{
 const caption='A bottle rests on a basket.',cue={text:caption,startSec:0,endSec:6},s=finalizeSemanticVoiceover([initial(caption)],[cue])[0];
 assert.ok(primary(s,'basket')!.clipWindow!.start>primary(s,'bottle')!.clipWindow!.start);
 assert.equal(establishPulseStaticDependencyTiming(s),s);
 const valid='A red apple rests inside a basket.',q={text:valid,startSec:0,endSec:6},v=finalizeSemanticVoiceover([initial(valid)],[q])[0],p=primary(v,'basket');
 const locked={...v,elements:v.elements.map(e=>e.id===p.id?{...e,locked:true}:e)};
 assert.equal(establishPulseStaticDependencyTiming(locked),locked);
});
