import test from 'node:test';
import assert from 'node:assert/strict';
import {getBuiltInAssetCatalog} from '../data/assetCatalog';
import type {Scene} from '../types/studio';
import {detectSceneSubjectsForDirector} from './pulseVectorForgeProducer';
import {compileOfflineScenes,buildOfflinePlans} from './offlineDirector';
import {analyzeVoiceoverToBlueprints,extractAcousticFeatures} from './voiceoverEngine';
import {executePulsePlan} from './pulseExecution';
import {finalizeSemanticVoiceover} from './semanticVisualBeats';
import {applyPulseGroupSourceMotion} from './semanticObjectMotion';
const catalog=getBuiltInAssetCatalog();
function generate(text:string,ratio:'16:9'|'9:16'='16:9'){
 const cues=[{text,startSec:0,endSec:6}],s:Scene={id:'v42',title:text,caption:text,duration:6,captionWindow:{startSec:0,endSec:6},backgroundType:'solid',backgroundColor:'#334455',transition:'cut',elements:[]};
 return finalizeSemanticVoiceover(executePulsePlan([[s],catalog,[],[],ratio,cues],false,undefined,true).scenes,cues)[0];
}
test('literal subjects no longer conflate words with related stock illustrations; manual conceptual route remains distinct',()=>{
 for(const [text,unwanted] of [['Memories can change.','peacock'],['The Roman roads connect towns.','car'],['Expenses rise every year.','potted plant'],['আমাদের সমাজে অনেক পরিবর্তন হয়েছে।','person'],['समय बीतता है।','wall clock']] as const){
  assert.ok(!detectSceneSubjectsForDirector(text,true).includes(unwanted),text);
 }
 for(const [text,subject] of [['A peacock spreads its wings.','peacock'],['A car stops.','car'],['ঘড়ি থেমে যায়।','wall clock'],['एक आदमी खड़ा है।','person']] as const)
  assert.ok(detectSceneSubjectsForDirector(text,true).includes(subject),text);
});
test('ordinary source fallback respects literal locations and no random inferred setting',()=>{
 const captions=['Memories can change.','Savings shrink as expenses grow.','Merchants traded spices in the market.'];
 const profile=extractAcousticFeatures(new Float32Array(16000*6).map((_,i)=>Math.sin(i*.12)*.2),16000);
 const base=analyzeVoiceoverToBlueprints(profile,{cutMode:'hybrid',minPauseMs:200,beatSensitivity:.5,visualStyle:'documentary',audioName:'fixture',subtitleCues:[{text:captions[0],startSec:0,endSec:6}]}).segments[0];
 const blue=captions.map((caption,index)=>({...base,index,caption,durationSec:6,startSec:index*6,endSec:(index+1)*6,sceneSeed:index+1}));
 const scenes=compileOfflineScenes(blue,buildOfflinePlans(blue,'documentary'),'documentary',false,{aspectRatio:'16:9',vectorForgeGraphics:true,sourceDirected:true});
 for(const s of scenes.slice(0,2))assert.ok(!s.elements.some(e=>!e.hidden&&/Setting (?:background|midground) \/ (?:Market|Kitchen|Office|Home|Workshop)/i.test(e.label)),s.caption);
 assert.ok(scenes[2].elements.some(e=>!e.hidden&&/Setting (?:background|midground) \/ Market/i.test(e.label)));
});
test('source-owned rigid native action animates complete editable group with shared clock across scripts and orientations',()=>{
 for(const ratio of ['16:9','9:16'] as const)for(const text of ['The balloon rises upward.','The apple moves to the right.','বেলুন উপরে ওঠে।','गुब्बारा ऊपर उठता है।','The flower grows.']){
  const s=generate(text,ratio),result=applyPulseGroupSourceMotion([s]);
  assert.equal(result.animated,1,text+' '+ratio);
  const changed=result.scenes[0].elements.filter(e=>e.motionTracks&&e.semanticVisualObject);
  assert.ok(changed.length>=2,text);
  for(const e of changed){const old=s.elements.find(p=>p.id===e.id)!;assert.deepEqual(e.clipWindow,old.clipWindow);assert.deepEqual(e.vectorGraphic,old.vectorGraphic);assert.ok(e.motionTracks?.x||e.motionTracks?.y||e.motionTracks?.scale);}
  assert.equal(applyPulseGroupSourceMotion(result.scenes).animated,0,'idempotent');
 }
});
test('uncertain, negative, static and manually edited or non-owner objects are never animated',()=>{
 for(const text of ['The balloon will not rise.','The balloon might rise.','The kite rests to the right.','The balloon rises?','A bird flies to the right of a clock.']){
  const s=generate(text);assert.equal(applyPulseGroupSourceMotion([s]).animated,0,text);
 }
 const s=generate('The balloon rises upward.');const locked={...s,elements:s.elements.map(e=>e.semanticVisualObject?{...e,locked:true}:e)};assert.equal(applyPulseGroupSourceMotion([locked]).scenes[0],locked);
});
