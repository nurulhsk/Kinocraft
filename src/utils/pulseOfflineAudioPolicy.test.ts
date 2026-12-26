import test from 'node:test';
import assert from 'node:assert/strict';
import type {Scene,VideoProject} from '../types/studio';
import type {AudioSegmentMix} from './audioEngineIntelligence';
import {finishOfflineAudioDirection} from './pulseOfflineAudioPolicy';
import {planPulseEngineInstructions} from './pulseEngineContract';
import {applyGeneratedProjectCommit} from './manualEdit';
import {createBlankProject} from '../data/templates';
import {createDefaultBackgroundMusicConfig,type VoxScoreReactionState} from './voxScoreEngine';
import {masterGains,masterMusic,AUDIO_MASTER_PRESETS} from './audioMaster';
import {hasPulseAudioMix,pulseDirectedMusicOffAt,pulseDirectedSilenceAt} from './pulseAudioRuntime';
import {requestsPulseMusicOff,requestsPulseAccompanimentSilence,entirelySilentDirection} from './pulseSilence';
const scenes=(...caps:string[]):Scene[]=>caps.map((caption,i)=>({id:'s'+i,title:caption,caption,duration:5,elements:[],backgroundType:'solid',backgroundColor:'#223344',transition:'cut'}));
const project=(s:Scene[]):VideoProject=>({...createBlankProject('audit'),scenes:s,voiceover:{name:'narration',audioUrl:'voice',durationSec:s.length*5,waveform:[1,1,1,1,1],beatTimes:[],pauseTimes:[],cutMode:'hybrid',visualStyle:'documentary'}});
const plans=(s:Scene[])=>{const p=planPulseEngineInstructions(s.map(x=>x.caption),s.map(x=>({durationSec:x.duration,visualBeatsSec:[]})));return s.map((x,i)=>({sceneId:x.id,caption:x.caption,durationSec:x.duration,mix:p.instructions.find(x=>x .operation==='audio-mix'&&x.segmentIndex===i)?.payload.mix as AudioSegmentMix|undefined}));};
const commit=(p:VideoProject,r:ReturnType<typeof finishOfflineAudioDirection>)=>applyGeneratedProjectCommit(p,{scenes:r.scenes,...(r.music?{backgroundMusic:r.music,audioTrackId:r.music.trackId}:{})});
const reaction=(timeSec:number)=>({timeSec,targetGain:.4,duckReductionDb:-2} as VoxScoreReactionState);
test('ordinary blank and previous automatic beds disabled by explicit music opt-out, no new mix/effects',()=>{
 const s=scenes('A train reaches a station.'),p=project(s);assert.ok(p.audioTrackId);
 for(const prior of [p,{...p,backgroundMusic:createDefaultBackgroundMusicConfig('track-ambient-glass')}]) {
  const r=finishOfflineAudioDirection(s,plans(s),prior,false,false,undefined),q=commit(prior,r);
  assert.equal(q.backgroundMusic?.enabled,false);assert.equal(q.audioTrackId,null);assert.equal(q.backgroundMusic?.trackId,null);assert.equal(q.scenes[0].pulseAudioMix,undefined);
  assert.equal(masterMusic(q,reaction(.5)).targetGain,0);assert.equal(masterGains(q,.5).voice,p.audioVolume);
  assert.deepEqual(q.scenes,s);assert.deepEqual(q.voiceover,p.voiceover);assert.equal(q.audioVolume,p.audioVolume);
 }
});
test('manual selected track/off and own custom soundtrack are not replaced by automatic opt-out',()=>{
 const s=scenes('A calm river flows.'),p=project(s),manual={...createDefaultBackgroundMusicConfig('track-cinematic-rise'),manualChoice:true};
 for(const b of [manual,{...manual,enabled:false},{...createDefaultBackgroundMusicConfig(null),source:'custom' as const,enabled:true,customAudioUrl:'blob:owner'}]){
  const prior={...p,backgroundMusic:b,audioTrackId:b.trackId};
  const r=finishOfflineAudioDirection(s,plans(s),prior,false,false),q=commit(prior,r);
  assert.equal(r.music,undefined);assert.deepEqual(q.backgroundMusic,b);assert.equal(q.audioTrackId,b.trackId);assert.equal(q.scenes[0].pulseAudioMix,undefined);
 }
});
test('true music opt-in retains validated accompaniment mix without reprocessing voice or generating ambience/Foley',()=>{
 const s=scenes('A train reaches a station.'),p=project(s),bed=createDefaultBackgroundMusicConfig('track-editorial-pulse');
 const r=finishOfflineAudioDirection(s,plans(s),p,true,false,bed),q=commit(p,r),m=q.scenes[0].pulseAudioMix!;
 assert.equal(q.backgroundMusic,bed);assert.equal(q.audioTrackId,bed.trackId);assert.equal(m.scope,'accompaniment-only');assert.equal(m.ambienceBed,'none');assert.equal(m.transition,'none');assert.equal(m.foleyBudget,0);
 assert.equal(masterGains(q,.5).voice,p.audioVolume);assert.equal(masterGains(q,.5).foley,p.audioVolume);assert.equal(hasPulseAudioMix(q),false,'no full voice graph');
 assert.ok(masterMusic(q,reaction(.5)).targetGain>0);assert.ok(masterMusic(q,reaction(.5)).targetGain<.4);assert.deepEqual(q.scenes[0].elements,s[0].elements);
});
test('source silence mutes accompaniment only, even manual master, preserves voice and manual soundtrack settings',()=>{
 const s=scenes('Complete silence. No music or sound.'),p=project(s);
 const b=createDefaultBackgroundMusicConfig('track-editorial-pulse');
 const r=finishOfflineAudioDirection(s,plans(s),p,true,true,b),q=commit(p,r);
 assert.equal(q.backgroundMusic?.enabled,false);assert.equal(q.audioTrackId,null);assert.equal(q.scenes[0].pulseAudioMix?.silence,true);
 assert.equal(pulseDirectedSilenceAt(q,.5),true);assert.equal(masterGains(q,.5).voice,p.audioVolume);assert.equal(masterGains(q,.5).foley,0);assert.equal(masterMusic(q,reaction(.5)).targetGain,0);
 const manual={...p,backgroundMusic:{...b,manualChoice:true},audioMaster:AUDIO_MASTER_PRESETS.Balanced};
 const m=commit(manual,finishOfflineAudioDirection(s,plans(s),manual,false,true));
 assert.equal(m.backgroundMusic,manual.backgroundMusic);assert.equal(pulseDirectedSilenceAt(m,.5),true);assert.equal(masterGains(m,.5).voice,masterGains(manual,.5).voice);
 assert.equal(masterGains(m,.5).foley,0);assert.equal(masterMusic(m,reaction(.5)).targetGain,0);
});
test('music-only source instruction does not silence narrated physical effects; explicit quiet not ambiguous narration',()=>{
 const s=scenes('A bell rings. No music.'),p=project(s),bed=createDefaultBackgroundMusicConfig('track-editorial-pulse');
 const q=commit(p,finishOfflineAudioDirection(s,plans(s),p,true,true,bed));
 assert.equal(q.backgroundMusic?.enabled,false);assert.equal(pulseDirectedMusicOffAt(q,.5),true);assert.equal(pulseDirectedSilenceAt(q,.5),false);assert.ok(masterGains(q,.5).foley>0);assert.equal(masterGains(q,.5).voice,p.audioVolume);
 assert.equal(requestsPulseMusicOff('No music.'),true);assert.equal(requestsPulseMusicOff('There was no music in the town.'),false);
 for(const text of ['A silent night','Could we observe silence?','We did not remain in silence.'])assert.equal(requestsPulseAccompanimentSilence(text),false,text);
});
test('mixed source silent interval gates only that interval and preserves same source timeline',()=>{
 const s=scenes('A train reaches a station.','A moment of silence.','A flower opens.'),p=project(s),bed=createDefaultBackgroundMusicConfig('track-editorial-pulse');
 const q=commit(p,finishOfflineAudioDirection(s,plans(s),p,true,false,bed));
 assert.equal(q.backgroundMusic?.enabled,true);assert.equal(pulseDirectedSilenceAt(q,5.5),true);assert.equal(masterMusic(q,reaction(5.5)).targetGain,0);assert.equal(masterGains(q,5.5).voice,p.audioVolume);
 assert.ok(masterMusic(q,reaction(.5)).targetGain>0&&masterMusic(q,reaction(10.5)).targetGain>0);assert.equal(pulseDirectedSilenceAt(q,.5),false);
 assert.deepEqual(q.scenes.map(({pulseAudioMix,...rest})=>rest),s);
});
test('invalid or mis-ordered plan cannot fabricate audio metadata, explicit manual scene untouched',()=>{
 const s=scenes('A train reaches the station.'),p=project(s),bed=createDefaultBackgroundMusicConfig('track-editorial-pulse'),m=plans(s)[0]!;
 const invalid=[{...m,sceneId:'other'}];assert.equal(finishOfflineAudioDirection(s,invalid,p,true,false,bed).scenes[0].pulseAudioMix,undefined);
 const authored=[{...s[0],manualAdded:true}];assert.equal(finishOfflineAudioDirection(authored,[m],p,true,true,bed).scenes[0],authored[0]);
});

test('actual post-plan merge cannot borrow a neighboring mix; unchanged source is reindexed; explicit final source remains authoritative',()=>{
 const source=scenes('A train reaches the station.','A continuation of that scene.','A flower opens.');
 const p=project(source),bed=createDefaultBackgroundMusicConfig('track-editorial-pulse'),original=plans(source);
 const merged=[{...source[0],caption:source[0].caption+' '+source[1].caption,duration:10},source[2]];
 const q=finishOfflineAudioDirection(merged,original,p,true,false,bed).scenes;
 assert.equal(q[0].pulseAudioMix,undefined,'old short scene plan cannot apply to merged source');
 assert.equal(q[1].pulseAudioMix?.segmentIndex,1);assert.equal(q[1].pulseAudioMix?.musicLevel,original[2].mix?.musicLevel);
 const finalSilence=[{...source[0],caption:'Complete silence. No music or sound.',duration:10}];
 assert.equal(finishOfflineAudioDirection(finalSilence,original,p,false,false).scenes[0].pulseAudioMix?.silence,true);
 const joined=[{...source[0],caption:'A moment of silence. Then the bell rang.',duration:10}];
 assert.equal(requestsPulseAccompanimentSilence(joined[0].caption),false);assert.equal(entirelySilentDirection(joined),false);
 assert.equal(finishOfflineAudioDirection(joined,original,p,true,true,bed).scenes[0].pulseAudioMix,undefined);
});
