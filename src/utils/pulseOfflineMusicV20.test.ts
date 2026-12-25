import test from 'node:test';
import assert from 'node:assert/strict';
import {directPulseMusic} from './pulseMusicDirection';
import {planPulseEmotion} from './pulseEmotion';
import {AUDIO_TRACKS} from '../data/library';
const scenes=[{id:'one',duration:4,caption:'A river flows gently through the village.'},{id:'two',duration:4,caption:'Wildlife rests on the quiet bank.'}];
test('selected offline music returns an enabled, playable local library configuration without network',()=>{
 const prior=globalThis.fetch;globalThis.fetch=(()=>{throw Error('No network')}) as typeof fetch;
 try{
  const music=directPulseMusic(scenes,planPulseEmotion(scenes),true,undefined,null,null,{localOnly:true});
  assert.ok(music?.enabled);assert.equal(music.source,'library');assert.ok(AUDIO_TRACKS.some(t=>t.id===music.trackId));
  assert.equal(music.customAudioUrl,undefined);assert.equal(music.bgmCredits,undefined);
  assert.ok(music.baseVolume>=.5);
 }finally{globalThis.fetch=prior;}
});
test('offline auto music honors disable and explicitly silent scenes',()=>{
 assert.equal(directPulseMusic(scenes,planPulseEmotion(scenes),false,undefined,null,null,{localOnly:true}),undefined);
 const silent=[{id:'zero',caption:'Complete silence. No music or sound.',duration:4}];
 assert.equal(directPulseMusic(silent,planPulseEmotion(silent),true,undefined,null,null,{localOnly:true}),undefined);
});
import {VoxScoreAudioEngine,computeVoxScoreReactionAtTime,extractVoiceEnvelopeCurve} from './voxScoreEngine';
import {applyGeneratedProjectCommit} from './manualEdit';
import type {Scene,VideoProject} from '../types/studio';
test('offline direction reaches VoxScore oscillator scheduling after the actual project commit',()=>{
 const concrete:Scene[]=scenes.map(s=>({...s,title:s.caption,backgroundType:'solid',backgroundColor:'#234567',transition:'cut',elements:[]}));
 const music=directPulseMusic(concrete,planPulseEmotion(concrete),true,undefined,null,null,{localOnly:true})!;
 const initial:VideoProject={id:'music-route',name:'music-route',category:'test',aspectRatio:'16:9',updatedAt:'',audioTrackId:null,audioMuted:false,audioVolume:1,showCaptions:false,scenes:concrete};
 const project=applyGeneratedProjectCommit(initial,{scenes:concrete,backgroundMusic:music,audioTrackId:music.trackId});
 assert.equal(project.backgroundMusic,music);
 const track=AUDIO_TRACKS.find(t=>t.id===project.audioTrackId)!;assert.ok(track);
 const starts:number[]=[],positiveGains:number[]=[];
 const param=()=>({value:0,setValueAtTime(v:number){this.value=v;},setTargetAtTime(v:number){this.value=v;},linearRampToValueAtTime(v:number){if(v>0.002)positiveGains.push(v);this.value=v;},exponentialRampToValueAtTime(v:number){if(v>0.002)positiveGains.push(v);this.value=v;}});
 const node=()=>({gain:param(),frequency:param(),detune:param(),Q:param(),threshold:param(),knee:param(),ratio:param(),connect(){},disconnect(){},start(t:number){starts.push(t);},stop(){}});
 class RecordedAudioContext {
  currentTime=0;state='running';destination=node();createGain=node;createBiquadFilter=node;createDynamicsCompressor=node;createOscillator=node;
 }
 const original=Object.getOwnPropertyDescriptor(globalThis,'window');
 Object.defineProperty(globalThis,'window',{value:{AudioContext:RecordedAudioContext},configurable:true});
 try{
  const ctx=new RecordedAudioContext();
  const engine=new VoxScoreAudioEngine(ctx as unknown as OfflineAudioContext,ctx.destination as unknown as AudioNode);
  const envelope=extractVoiceEnvelopeCurve(undefined,concrete);
  const reaction=(t:number)=>computeVoxScoreReactionAtTime({config:music,envelope,timeSec:t,totalDurationSec:8});
  engine.startLibraryTrack(track,reaction(0),0,{duration:8,reaction,offset:0});
  assert.ok(starts.length>12,'VoxScore must schedule real oscillator starts');
  assert.ok(starts.every(t=>t>=0&&t<8));assert.ok(positiveGains.length>10);
 }finally{if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');}
});
