import type {VideoProject} from '../types/studio';
import {masterGains} from './audioMaster';
import {pulseAudioMixAt} from './pulseAudioRuntime';
/** Same real voice processing graph for preview, streamed and offline export. */
export function createPulseVoiceGraph(ctx:BaseAudioContext,output:AudioNode){
 const input=ctx.createGain(),dry=ctx.createGain(),wet=ctx.createGain(),gain=ctx.createGain(),hp=ctx.createBiquadFilter(),presence=ctx.createBiquadFilter(),compressor=ctx.createDynamicsCompressor();
 hp.type='highpass';hp.Q.value=.707;presence.type='peaking';presence.frequency.value=3200;presence.Q.value=1.2;compressor.knee.value=10;
 input.connect(dry);dry.connect(gain);input.connect(hp);hp.connect(presence);presence.connect(compressor);compressor.connect(wet);wet.connect(gain);gain.connect(output);
 dry.gain.value=1;wet.gain.value=0;let initial=true;
 const set=(p:AudioParam,value:number,at:number)=>{if(initial)p.setValueAtTime(value,at);else p.setTargetAtTime(value,at,.02);};
 return {input,update(project:VideoProject,time:number,at=ctx.currentTime){
  const directed=pulseAudioMixAt(project,time),mix=directed?.scope==='accompaniment-only'?undefined:directed;set(gain.gain,masterGains(project,time).voice,at);set(dry.gain,mix?0:1,at);
  // Wet path carries compressor makeup (+~1dB): compression with
  // no makeup only ever makes the voice smaller (Alisha
  // 2026-12-24: voiceover faded). The compressor sits before this
  // gain, so peaks are already tamed; master headroom still holds.
  set(wet.gain,mix?1.12:0,at);
  if(mix){const c=mix.voiceChain;set(hp.frequency,c.highPassHz,at);set(presence.gain,c.presenceGainDb,at);set(compressor.threshold,c.compThresholdDb,at);set(compressor.ratio,c.compRatio,at);set(compressor.attack,c.compAttackMs/1000,at);set(compressor.release,c.compReleaseMs/1000,at);}
  initial=false;
 },bypass(volume:number){const at=ctx.currentTime;set(dry.gain,1,at);set(wet.gain,0,at);set(gain.gain,Math.max(0,Math.min(1,volume)),at);initial=false;}};
}
