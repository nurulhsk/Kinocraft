import test from 'node:test';
import assert from 'node:assert/strict';
import type {CanvasElement,Scene} from '../types/studio';
import {applyPulseEngineDecisions} from './pulseSceneApply';
import {directOfflineEditorialScenes} from './offlineIntelligence';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applyOfflineNarratedFoley} from './pulseOfflineNarratedFoley';
import {collectFoleyCuesInWindow,createDefaultLayerSoundFx} from './kinetiFoley';

function generated(caption='The dog barked.',withWords=true){
 const s:Scene={id:'s',title:caption,caption,duration:5,captionWindow:{startSec:0,endSec:5},elements:[],backgroundType:'solid',backgroundColor:'#152030',transition:'cut'};
 const actual=directOfflineEditorialScenes(applyPulseEngineDecisions([s],undefined,'16:9',undefined,{enableAutoFoley:false}).scenes,'16:9').scenes;
 const words=caption.trim().split(/\s+/);
 const row={text:caption,startSec:0,endSec:5,...(withWords?{wordTimes:words.map((text,i)=>({text,startSec:i*4/words.length,endSec:(i+1)*4/words.length}))}:{})};
 return finalizeSemanticVoiceover(actual,[row])[0];
}
const primary=(s:Scene)=>s.elements.find(e=>e.semanticVisualObject?.role==='primary')!;
test('explicit local Foley routes an actual rendered native subject to KinetiFoley at verified spoken onset',()=>{
 for(const [caption,preset] of [['The dog barked.','pro-dog-bark'],['The train whistled.','pro-train-whistle'],['The bee buzzed.','pro-bee-buzz'],['The car honked.','pro-car-horn']] as const){
  const s=generated(caption),before=JSON.stringify(s);
  assert.equal(applyOfflineNarratedFoley([s]).scenes[0],s);
  const r=applyOfflineNarratedFoley([s],true);
  assert.equal(r.cues,1,caption);
  const [cue]=collectFoleyCuesInWindow(r.scenes[0],-1,5);
  assert.equal(cue.element.id,primary(s).id);
  assert.equal(cue.element.soundFx?.preset,preset);assert.equal(cue.cueTimeSec,s.captionRows![0].wordTimes![2].startSec);
  assert.equal(JSON.stringify(s),before);
  assert.equal(applyOfflineNarratedFoley(r.scenes,true).cues,0);
 }
});
test('without verified word timing cue falls in its own source row, not the scene midpoint',()=>{
 const s=generated('The dog barked.',false);
 const row={text:s.caption,startSec:2,endSec:4};
 const r=applyOfflineNarratedFoley([{...s,captionRows:[row]}],true);
 assert.equal(r.cues,1);assert.equal(primary(r.scenes[0]).soundFx?.narrationCueSec,3.667);
});
test('no fabricated, absent, ambiguous, hidden, late or manually protected sound host',()=>{
 const s=generated(),host=primary(s);
 const patch=(o:Partial<CanvasElement>)=>({...s,elements:s.elements.map(e=>e.id===host.id?{...e,...o}:e)});
 const noHosts={...s,elements:s.elements.filter(e=>e.id!==host.id)};
 for(const v of [generated('The dog did not bark.'),generated('Imagine the dog barked.'),generated('The dog is here.'),generated('The bell rang.'),noHosts,patch({hidden:true}),patch({locked:true}),patch({manualEdit:true}),patch({clipWindow:{start:4,end:5}}),patch({opacity:0}),patch({soundFx:{...createDefaultLayerSoundFx(),enabled:false}}),{...s,elements:[...s.elements,{...host,id:'duplicate'}]}]){
  const r=applyOfflineNarratedFoley([v],true);assert.equal(r.cues,0,v.caption);assert.equal(r.scenes[0],v);
 }
});

test('literal inverted honk uses a visible car at the exact verified verb, and never preplays a late host',()=>{
 // Original editable car from the real native pipeline, held on
 // screen before the next narration clause begins.
 const original=generated('The car honked.'),host=primary(original);
 const caption='Behind her honked the car horn';
 const wordTimes=caption.split(' ').map((text,i)=>({text,startSec:.25+i*.65,endSec:.65+i*.65}));
 const s={...original,caption,captionRows:[{text:caption,startSec:0,endSec:5,wordTimes}],elements:original.elements.map(e=>e.id===host.id?{...e,clipWindow:{start:0,end:5},animation:'none' as const,delay:0}:e)};
 const r=applyOfflineNarratedFoley([s],true);assert.equal(r.cues,1);
 const [cue]=collectFoleyCuesInWindow(r.scenes[0],-1,5);assert.equal(cue.element.id,host.id);assert.equal(cue.element.soundFx?.preset,'pro-car-horn');assert.equal(cue.cueTimeSec,wordTimes[2].startSec);
 const late={...s,elements:s.elements.map(e=>e.id===host.id?{...e,clipWindow:{start:3,end:5}}:e)};
 assert.equal(applyOfflineNarratedFoley([late],true).cues,0);
});

test('native horn is owned by the narrated vehicle, not an incidental alias on stage',()=>{
 const original=generated('The car honked.'),host=primary(original);
 const make=(caption:string)=>({...original,caption,captionRows:[{text:caption,startSec:0,endSec:5}],elements:original.elements.map(e=>e.id===host.id?{...e,clipWindow:{start:0,end:5},animation:'none' as const,delay:0}:e)});
 for(const caption of ['The truck honked.','The bus honked beside the car.','The van honked.','The car and truck honked.','It honked beside the car.']){
   const s=make(caption);const r=applyOfflineNarratedFoley([s],true);assert.equal(r.cues,0,caption);assert.equal(r.scenes[0],s);
 }
 for(const caption of ['The car honked.','The car honked beside the truck.','Behind her honked the car horn']){
   const s=make(caption),r=applyOfflineNarratedFoley([s],true);assert.equal(r.cues,1,caption);assert.equal(primary(r.scenes[0]).soundFx?.preset,'pro-car-horn');
 }
 const previous=make('The car waited.'),later=make('It honked.');
 assert.equal(applyOfflineNarratedFoley([previous,later],true).cues,1);
 const ambiguous=make('The car waited beside the truck.');
 assert.equal(applyOfflineNarratedFoley([ambiguous,later],true).cues,0);
});


test('offline native physical Foley cannot bind an explicitly different object alias on stage',()=>{
 const fish=generated('The fish swims.'),host=primary(fish);
 assert.ok(host?.semanticVisualObject?.subject.toLowerCase().includes('fish'),'actual editable fish subject fixture');
 const caption='She fried the egg beside the fish.';
 const held={...fish,caption,captionRows:[{text:caption,startSec:0,endSec:5}],elements:fish.elements.map(e=>e.id===host.id?{...e,clipWindow:{start:0,end:5},animation:'none' as const,delay:0}:e)};
 const result=applyOfflineNarratedFoley([held],true);
 assert.equal(result.cues,0,'frying an egg does not make the visible fish its source');
 assert.equal(result.scenes[0],held);
});
