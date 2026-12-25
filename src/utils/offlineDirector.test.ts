import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOfflinePlans, compileOfflineScenes } from './offlineDirector';
import { analyzeVoiceoverToBlueprints, extractAcousticFeatures } from './voiceoverEngine';
import type { VoiceoverVisualStyle } from '../types/studio';
const cues = [ {startSec:0.5,endSec:2,text:'Forest loss increased by 40%.'}, {startSec:3,endSec:4,text:'Coal versus solar'}, {startSec:5,endSec:6,text:'In 1945 the event happened.'}, {startSec:7,endSec:8,text:'বিদ্যুৎ ও পরিবেশ'}, {startSec:9,endSec:10,text:'कीमत २० प्रतिशत बढ़ी।'} ];
const profile = extractAcousticFeatures(new Float32Array(16000*11).map((_,i)=>Math.sin(i*.12)*.2),16000);
const bp = analyzeVoiceoverToBlueprints(profile,{cutMode:'hybrid',minPauseMs:200,beatSensitivity:.5,visualStyle:'documentary',audioName:'test',subtitleCues:cues}).segments;
test('offline plans use exact captions, literal figures and explicit comparisons',()=>{
 const p=buildOfflinePlans(bp,'documentary'); assert.equal(p.length,cues.length); assert.deepEqual(p.map(x=>x.caption),cues.map(x=>x.text));
 assert.equal(p[0].metricValue,'40%'); assert.equal(p[0].lucideIconName,'TreePine'); assert.equal(p[1].beforeText,'Coal'); assert.equal(p[1].afterText,'solar'); assert.equal(p[2].metricLabel,'Year mentioned'); assert.equal(p[3].metricValue,undefined); assert.equal(p[4].metricValue,'२० प्रतिशत'); assert.ok(p.every(x=>!x.chartValues && x.transition==='cut'));
});
test('all four styles preserve timing, caption, coherent palette and unique editable layer IDs',()=>{
 for(const style of ['editorial','kinetic','documentary','data'] as VoiceoverVisualStyle[]){
 const plans=buildOfflinePlans(bp,style); const scenes=compileOfflineScenes(bp,plans,style,false);
 assert.deepEqual(scenes.map(s=>s.duration),bp.map(b=>b.durationSec)); assert.deepEqual(scenes.map(s=>s.caption),cues.map(c=>c.text)); assert.equal(new Set(scenes.map(s=>s.backgroundColor)).size,1); const els=scenes.flatMap(s=>s.elements); assert.equal(new Set(els.map(e=>e.id)).size,els.length); assert.ok(els.every(e=>e.x>=0&&e.y>=0&&e.x+e.width<=100&&e.y+e.height<=100)); assert.ok(!els.some(e=>e.chartValues)); assert.ok(!els.some(e=>e.soundFx));
 }
});
test('mismatched plan counts are rejected',()=>assert.throws(()=>compileOfflineScenes(bp,[],'data',false),/out of sync/));
test('foley option does not change scene timing',()=>{const p=buildOfflinePlans(bp,'editorial'); const s=compileOfflineScenes(bp,p,'editorial',true); assert.deepEqual(s.map(x=>x.duration),bp.map(x=>x.durationSec));});
test('industrial narration selects a factory and abstract narration omits unrelated icons',()=>{
 const segments=[{...bp[0],caption:'Suddenly an industrial corporation becomes a guardian of nature.'},{...bp[1],caption:'But what does this really mean?'}];
 const plans=buildOfflinePlans(segments,'documentary');
 assert.equal(plans[0].lucideIconName,'Factory'); assert.equal(plans[1].lucideIconName,'');
 const scenes=compileOfflineScenes(segments,plans,'documentary',false);
 assert.ok(scenes[0].elements.some(e=>e.lucideIconName==='Factory')); assert.ok(!scenes[1].elements.some(e=>e.type==='vector-icon')); assert.ok(!scenes.flatMap(s=>s.elements).some(e=>e.chartValues));
});
test('explicit discourse relations preserve both clauses and original connector',()=>{
 const segments=['Factories release pollutants therefore rivers become contaminated.','Coal is finite but solar energy is renewable.','Water evaporates then clouds form.','Pollution increases because factories discharge waste.'].map(caption=>({...bp[0],caption}));
 const plans=buildOfflinePlans(segments,'documentary');
 assert.deepEqual(plans.map(p=>p.calloutTag),['therefore','but','then','because']);
 assert.ok(plans.every(p=>p.beforeText&&p.afterText&&!p.chartValues));
 const scenes=compileOfflineScenes(segments,plans,'documentary',false);
 assert.ok(scenes.every(s=>s.elements.some(e=>e.label==='Original narration connector')));
});
test('uncertain or negated causation is not promoted to factual diagrams',()=>{
 const segments=['Factories may cause water pollution.','Factories do not cause this effect.','Could this cause water pollution?'].map(caption=>({...bp[0],caption}));
 assert.ok(buildOfflinePlans(segments,'data').every(p=>!p.calloutTag&&!p.beforeText));
});
test('owner verdict: comparison sides own distinct layer identities',()=>{
 const segments=[{...bp[0],caption:'A whale is bigger than a bus but smaller than a ship'}];
 const scenes=compileOfflineScenes(segments,buildOfflinePlans(segments,'editorial'),'editorial',false);
 const labels=scenes[0].elements.map(e=>e.label);
 assert.equal(new Set(labels).size,labels.length,'no identical Layers panel rows');
 // First side keeps its exact label; second side is named by side and words.
 assert.ok(labels.includes('Comparison panel'));
 assert.ok(labels.some(l=>l.startsWith('Comparison panel · right:')));
 assert.ok(labels.includes('Narrated comparison'));
 assert.ok(labels.some(l=>l.startsWith('Narrated comparison · right:')));
});
