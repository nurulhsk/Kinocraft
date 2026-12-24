import test from 'node:test';
import assert from 'node:assert/strict';
import {directPulseMusic} from './pulseMusicDirection';
import {planPulseEmotion} from './pulseEmotion';
import {createDefaultBackgroundMusicConfig} from './voxScoreEngine';
const scenes=[{id:'a',caption:'Peaceful morning',duration:8},{id:'b',caption:'Emergency',duration:2}];
const cues=planPulseEmotion(scenes);
test('duration weighted royalty bed first, profile and volume kept',()=>{const m=directPulseMusic(scenes,cues,true,undefined,null);assert.equal(m?.source,'custom');assert.match(m?.customAudioUrl??'',/Shining_Ending/);assert.equal(m?.profile,'ambient-breathe');assert.equal(m?.baseVolume,.55);assert.match(m?.bgmCredits??'',/CC0-1\.0/);});
test('opt in; inbuilt/legacy replaced by royalty',()=>{assert.equal(directPulseMusic(scenes,cues,false,undefined,null),undefined);assert.match(directPulseMusic(scenes,cues,true,createDefaultBackgroundMusicConfig(),null)?.customAudioUrl??'',/wikimedia/);assert.match(directPulseMusic(scenes,cues,true,undefined,'track-minimal-beat')?.customAudioUrl??'',/wikimedia/);});
test('mixed emotion uses neutral bed',()=>assert.equal(directPulseMusic(scenes.map(s=>({...s,duration:4})),cues,true,undefined,null)?.profile,'podcast-pocket'));
test('empty or invalid duration no selection',()=>{assert.equal(directPulseMusic([],[],true,undefined,null),undefined);assert.equal(directPulseMusic([{id:'a',duration:NaN}],cues,true,undefined,null),undefined);});
test('royalty-free bed first for sadness, licence record retained',()=>{
 const sad=[{id:'a',caption:'Grief and mourning',duration:10},{id:'b',caption:'Sorrow',duration:10}];
 const m=directPulseMusic(sad,planPulseEmotion(sad),true,undefined,null);
 assert.equal(m?.source,'custom');assert.match(m?.customAudioUrl??'',/upload\.wikimedia\.org/);
 assert.match(m?.bgmCredits??'',/CC0-1\.0/);
});
test('section emotion changes keep a royalty bed per section, credits for all',()=>{
 const story=[
  {id:'a',caption:'What mystery hides here, wonder and curiosity',duration:12},
  {id:'b',caption:'Grief and mourning, sorrow and loss',duration:12},
  {id:'c',caption:'Hope rises, triumph and joy at last',duration:12}];
 const m=directPulseMusic(story,planPulseEmotion(story),true,undefined,null);
 assert.equal(m?.source,'custom');
 assert.ok((m?.sectionBeds?.length??0)>1,'section beds present');
 assert.ok(m?.sectionBeds?.every(s=>s.url?.includes('upload.wikimedia.org')),'every section royalty');
 assert.ok(new Set(m?.sectionBeds?.map(s=>s.url)).size>1,'bed actually changes by section');
 assert.ok((m?.bgmCredits?.match(/CC0-1\.0/g)?.length??0)>1,'credits for every bed');
});
test('disabled/inbuilt old-project config re-directed to royalty, own custom preserved',()=>{
 const disabled={...createDefaultBackgroundMusicConfig('track-minimal-beat'),enabled:false};
 const m=directPulseMusic(scenes,cues,true,disabled,'track-minimal-beat');
 assert.equal(m?.enabled,true);assert.ok((m?.baseVolume??0)>=.5,'audible pre-duck volume');
 const inbuilt=directPulseMusic(scenes,cues,true,createDefaultBackgroundMusicConfig('track-minimal-beat'),'track-minimal-beat');
 assert.equal(inbuilt?.source,'custom');assert.match(inbuilt?.customAudioUrl??'',/wikimedia/);
 const own={...createDefaultBackgroundMusicConfig(),source:'custom' as const,enabled:true,customAudioUrl:'blob:mine',bgmCredits:''};
 assert.equal(directPulseMusic(scenes,cues,true,own,null),undefined);
});
test('owner verdict: hand-chosen BGM survives regeneration, auto inbuilt still replaced',()=>{
 // Library track she picked + VoxScore tuning she applied.
 const hand={...createDefaultBackgroundMusicConfig('track-minimal-beat'),enabled:true,baseVolume:.21,reactiveEnabled:false,narrativeContinuity:false,manualChoice:true};
 assert.equal(directPulseMusic(scenes,cues,true,hand,'track-minimal-beat'),undefined,'manual library pick not overwritten by auto bed');
 // BGM she switched off stays off.
 assert.equal(directPulseMusic(scenes,cues,true,{...hand,enabled:false},null),undefined,'manual off not re-enabled');
 // Same config without the manual marker is an auto/inbuilt leftover: royalty bed still replaces it.
 const {manualChoice:_m,...auto}=hand;
 assert.match(directPulseMusic(scenes,cues,true,auto,'track-minimal-beat')?.customAudioUrl??'',/wikimedia/);
});
test('clear plurality mood wins the bed, not neutral (owner 2026-12-24)',()=>{
 const wonder=[
  {id:'a',caption:'Why does the ocean hide a secret world?',duration:6},
  {id:'b',caption:'Imagine the unknown beneath the sea',duration:6},
  {id:'c',caption:'The report lists the numbers',duration:6},
  {id:'d',caption:'A quiet morning in the village',duration:6}];
 const m=directPulseMusic(wonder,planPulseEmotion(wonder),true,undefined,null);
 assert.match(m?.customAudioUrl??'',/Green_Pig/,'curiosity bed for a wonder script');
});
