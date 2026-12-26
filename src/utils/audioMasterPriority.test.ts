import test from 'node:test';
import assert from 'node:assert/strict';
import {masterMusic,masterGains} from './audioMaster';
import {createDefaultBackgroundMusicConfig,computeVoxScoreReactionAtTime,extractVoiceEnvelopeCurve} from './voxScoreEngine';
import type {Scene,VideoProject} from '../types/studio';
const timeline=8;
const waveform=Array.from({length:321},(_,i)=>((i/40>=2&&i/40<3)||(i/40>=5&&i/40<6))?.9:.05);
const scene:Scene={id:'s',title:'S',duration:8,backgroundType:'solid',backgroundColor:'#000',transition:'fade',caption:'',elements:[]};
const p:VideoProject={id:'p',name:'test',category:'test',aspectRatio:'16:9',updatedAt:'',audioTrackId:'track-minimal-beat',audioVolume:1,audioMuted:false,showCaptions:false,scenes:[scene],voiceover:{name:'synthetic',audioUrl:'data:audio/wav,x',durationSec:8,waveform,beatTimes:[],pauseTimes:[],cutMode:'hybrid',visualStyle:'documentary'},backgroundMusic:{...createDefaultBackgroundMusicConfig('track-minimal-beat'),baseVolume:1,fadeInSec:0,fadeOutSec:0}};
const raw=(project:VideoProject,t:number)=>computeVoxScoreReactionAtTime({config:project.backgroundMusic!,envelope:extractVoiceEnvelopeCurve(project.voiceover,project.scenes),timeSec:t,totalDurationSec:timeline});
const music=(project:VideoProject,t:number)=>masterMusic(project,raw(project,t)).targetGain;
const directed={silence:false,musicLevel:.9,foleyLevel:.5,foleyBudget:3,duckDepthDb:15,duckAttackMs:30,duckHoldMs:150,duckReleaseMs:350,duckLookaheadMs:180,eqPocket:{freqHz:2200,gainDb:-8,q:1},voiceChain:{highPassHz:70,presenceGainDb:1,compThresholdDb:-18,compRatio:2,compAttackMs:20,compReleaseMs:120},loudnessTargetLufs:-16,truePeakCeilingDbtp:-1};
test('adaptive full-level bed stays <= .018 during actual speech and <= .09 during pause',()=>{assert.ok(raw(p,2.5).targetGain>.2);assert.ok(music(p,2.5)<=.0180001);assert.ok(music(p,1)<=.09);assert.ok(music(p,1)>music(p,2.5)*3);assert.equal(masterGains(p,2.5).voice,1);});
test('lookahead anticipates phrase; hold and release avoid bloom between words',()=>{assert.ok(music(p,1.88)<music(p,1.5));assert.ok(music(p,3.1)<music(p,3.75));assert.ok(music(p,3.75)<=music(p,4));});
test('legacy missing waveform remains protected across attached voice duration',()=>{const legacy={...p,voiceover:{...p.voiceover!,waveform:[]}};assert.ok(music(legacy,2.5)<=.0180001);});
test('directed audio never raises quiet bed or forced minimum',()=>{const project={...p,scenes:[{...scene,pulseAudioMix:directed} as Scene]};const r=raw(project,2.5);const result=masterMusic(project,{...r,targetGain:.004});assert.ok(result.targetGain<=.004&&result.targetGain>0);});
test('master volume and voice controls preserve monotone music level; narration gain unchanged',()=>{const low={...p,backgroundMusic:{...p.backgroundMusic!,baseVolume:.2}};assert.ok(music(low,2.5)<music(p,2.5));const manual={...p,audioMaster:{enabled:true,voice:1,music:.5,foley:.5,musicDuck:.5,foleyDuck:.5,headroom:.9}};assert.ok(music(manual,2.5)<music(p,2.5));assert.equal(masterGains(manual,2.5).voice,.9);});
test('explicit muted or disabled music never resurrected; directed silence preserved',()=>{assert.equal(music({...p,audioMuted:true},2.5),0);assert.equal(music({...p,backgroundMusic:{...p.backgroundMusic!,enabled:false}},2.5),0);assert.equal(music({...p,audioMaster:{enabled:true,voice:1,music:0,foley:1,musicDuck:0,foleyDuck:0,headroom:1}},2.5),0);assert.equal(music({...p,scenes:[{...scene,pulseAudioMix:{...directed,silence:true}} as Scene]},2.5),0);});
test('music-only and explicit non-reactive manual playback retain prior target',()=>{const noVoice={...p,voiceover:null};assert.equal(music(noVoice,2.5),raw(noVoice,2.5).targetGain);const manual={...p,backgroundMusic:{...p.backgroundMusic!,reactiveEnabled:false}};assert.equal(music(manual,2.5),raw(manual,2.5).targetGain);});

test('no actual selected music must not invent an adaptive bed; a selected legacy track remains protected',()=>{
 const r=raw(p,2.5);
 const noBed={...p,audioTrackId:null,backgroundMusic:undefined};
 assert.equal(masterMusic(noBed,r),r);
 const legacy={...p,backgroundMusic:undefined};
 assert.ok(masterMusic(legacy,r).targetGain<=.0180001);
});
