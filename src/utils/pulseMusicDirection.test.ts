import test from 'node:test';
import assert from 'node:assert/strict';
import {directPulseMusic} from './pulseMusicDirection';
import {planPulseEmotion} from './pulseEmotion';
import {createDefaultBackgroundMusicConfig} from './voxScoreEngine';
const scenes=[{id:'a',caption:'Peaceful morning',duration:8},{id:'b',caption:'Emergency',duration:2}];
const cues=planPulseEmotion(scenes);
test('duration weighted royalty bed first, profile and volume kept',()=>{const m=directPulseMusic(scenes,cues,true,undefined,null);assert.equal(m?.source,'custom');assert.match(m?.customAudioUrl??'',/Shining_Ending/);assert.equal(m?.profile,'ambient-breathe');assert.equal(m?.baseVolume,.22);assert.match(m?.bgmCredits??'',/CC0-1\.0/);});
test('opt in and preserve existing selection',()=>{assert.equal(directPulseMusic(scenes,cues,false,undefined,null),undefined);assert.equal(directPulseMusic(scenes,cues,true,createDefaultBackgroundMusicConfig(),null),undefined);assert.equal(directPulseMusic(scenes,cues,true,undefined,'track-minimal-beat'),undefined);});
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
