import {pulseAudioMixAt,pulseDirectedSilenceAt,pulseDirectedMusicOffAt,pulseNarrationActivity,pulseVoiceTrim} from './pulseAudioRuntime';
import type { VideoProject, AudioMasterConfig } from '../types/studio';
import type { VoxScoreReactionState } from './voxScoreEngine';
import { sampleNarrationPeak } from './narrationEnvelope';
const unit=(v:number,fallback=1)=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):fallback;
export const DEFAULT_AUDIO_MASTER:AudioMasterConfig={enabled:false,voice:1,music:.65,foley:.7,musicDuck:.35,foleyDuck:.5,headroom:.9};
export const AUDIO_MASTER_PRESETS:Record<string,AudioMasterConfig>={
 Documentary:{enabled:true,voice:1,music:.45,foley:.55,musicDuck:.5,foleyDuck:.65,headroom:.9},
 Balanced:{...DEFAULT_AUDIO_MASTER,enabled:true},
 Energetic:{enabled:true,voice:1,music:.85,foley:.85,musicDuck:.25,foleyDuck:.35,headroom:.85},
 'Voice only':{enabled:true,voice:1,music:0,foley:0,musicDuck:0,foleyDuck:0,headroom:.95}
};
export function normalizeAudioMaster(c?:Partial<AudioMasterConfig>):AudioMasterConfig{
 const d=DEFAULT_AUDIO_MASTER;return {enabled:c?.enabled===true,voice:unit(c?.voice??d.voice),music:unit(c?.music??d.music),foley:unit(c?.foley??d.foley),musicDuck:unit(c?.musicDuck??d.musicDuck,d.musicDuck),foleyDuck:unit(c?.foleyDuck??d.foleyDuck,d.foleyDuck),headroom:unit(c?.headroom??d.headroom,d.headroom)};
}
/** Use the actual attached track's peak envelope, not caption cadence. Smooth lookahead/hold. */
export function narrationActivity(p:VideoProject,t:number):number{
 const v=p.voiceover;if(!v?.audioUrl||!Number.isFinite(v.durationSec)||v.durationSec<=0||!Number.isFinite(t)||t<0||t>=v.durationSec||!v.waveform?.length)return 0;
 const sample=(time:number)=>sampleNarrationPeak(v.waveform,v.durationSec,time);
 const peak=Math.max(sample(t+.08),sample(t),sample(t-.12)*.85,sample(t-.25)*.5);
 return unit((peak-.07)/.28,0);
}
// SFX peak chain (measured 2026-12-24, Alisha: no SFX heard at
// layer in/out/transition): directed cue volume ~.55 x this foley
// master x playback phase factor x preset's own rendered peak
// (movement presets peak .30-.58, RMS .07-.14). The old chain also
// multiplied sqrt(music duck) here — duckDepthDb is the MUSIC bed's
// speech duck, and applying it to short Foley transients buried
// them near .05 peak / .015 RMS under narration. Foley level is
// already directed under voice via cue volume + foleyLevel, so no
// second duck; directed silence still zeroes it.
export function masterGains(p:VideoProject,t:number){
 const c=normalizeAudioMaster(p.audioMaster);if(p.audioMuted)return {voice:0,music:0,foley:0,activity:0};if(!c.enabled){const m=pulseAudioMixAt(p,t);if(!m)return {voice:unit(p.audioVolume),music:1,foley:unit(p.audioVolume),activity:0};const activity=pulseNarrationActivity(p,t,m),duck=Math.pow(10,-m.duckDepthDb*activity/20);return {voice:unit(p.audioVolume)*(m.scope==='accompaniment-only'?1:.9*pulseVoiceTrim(p,m)),music:m.silence?0:m.musicLevel*.9*duck,foley:m.silence?0:unit(p.audioVolume)*(m.scope==='accompaniment-only'?1:m.foleyLevel*.9),activity};}
 const activity=c.voice>0&&p.audioVolume>0?narrationActivity(p,t):0;
 // Directed silence is the story's decision, not a level: her
 // manual sliders set how loud music/foley are, they do not
 // resurrect accompaniment over a mourning/silence scene (probe
 // 2026-12-24: enabling Balanced brought music .38 / foley .32
 // back over directed silence; auto path and ambience already
 // honoured it). Voice is never touched.
 const silent=pulseDirectedSilenceAt(p,t);
 return {voice:unit(p.audioVolume)*c.voice*c.headroom,music:pulseDirectedMusicOffAt(p,t)?0:c.music*c.headroom*(1-activity*c.musicDuck),foley:silent?0:unit(p.audioVolume)*c.foley*c.headroom*(1-activity*c.foleyDuck),activity};
}
/**
 * Narration priority is a ceiling, never a volume floor. Normalized
 * waveform bars are activity, not calibrated source loudness, so use a
 * conservative full-scale music cap and never boost the narration.
 * Keep the bed low even in short pauses, anticipate speech, then release
 * gradually. Apply only during adaptive/directed mixing; explicit
 * non-reactive manual music remains under the user's control.
 */
function narrationPriorityActivity(p:VideoProject,t:number):number {
 const v=p.voiceover;
 if(!v?.audioUrl||!Number.isFinite(v.durationSec)||v.durationSec<=0||!Number.isFinite(t)||t<0)return 0;
 if(!v.waveform?.length)return t<v.durationSec?1:Math.max(0,1-(t-v.durationSec)/.65);
 const energy=(at:number)=>unit((sampleNarrationPeak(v.waveform,v.durationSec,at)-.055)/.18,0);
 let activity=energy(t);
 for(let d=.025;d<=.18;d+=.025)activity=Math.max(activity,energy(t+d)*unit((.18-d)/.06,0));
 for(let d=.05;d<=.85;d+=.05)activity=Math.max(activity,energy(t-d)*unit(1-Math.max(0,d-.25)/.60,0));
 return activity;
}
function protectNarration(p:VideoProject,r:VoxScoreReactionState):VoxScoreReactionState {
 const v=p.voiceover;
 if(!v?.audioUrl||!Number.isFinite(v.durationSec)||v.durationSec<=0)return r;
 // A project with no selected music has no adaptive bed to protect.
 if(!p.backgroundMusic&&!p.audioTrackId)return r;
 const adaptive=p.backgroundMusic?.reactiveEnabled!==false || !!pulseAudioMixAt(p,r.timeSec);
 if(!adaptive)return r;
 const voice=masterGains(p,r.timeSec).voice;
 if(voice<=0)return r; // user intentionally disabled narration
 const a=narrationPriorityActivity(p,r.timeSec);
 const requested=unit(p.backgroundMusic?.baseVolume??.66,0);
 const manual=p.audioMaster?.enabled?normalizeAudioMaster(p.audioMaster).music:1;
 // Full-scale imported beds have no level bound except their samples.
 // At maximum slider: -35dB gain under speech, -21dB during a long pause.
 // Lower base/master sliders proportionally lower that ceiling.
 const ceiling=voice*requested*manual*(.09-.072*a);
 const prior=unit(r.targetGain,0),targetGain=Math.min(prior,ceiling);
 if(targetGain===prior)return r;
 const reduction=20*Math.log10(Math.max(.0001,targetGain/Math.max(.0001,prior)));
 return {...r,targetGain,
  duckReductionDb:(Number.isFinite(r.duckReductionDb)?Math.min(0,r.duckReductionDb):0)+reduction,
  vocalPocketCutDb:Math.min(Number.isFinite(r.vocalPocketCutDb)?r.vocalPocketCutDb:0,-6*a),
  phase:a>.15&&r.phase!=='fade'?'speech-duck':r.phase,
 };
}
export function masterMusic(p:VideoProject,r:VoxScoreReactionState):VoxScoreReactionState{
 if(p.audioMuted||p.backgroundMusic?.enabled===false||pulseDirectedMusicOffAt(p,r.timeSec))return {...r,targetGain:0};
 if(!p.audioMaster?.enabled){
  const m=pulseAudioMixAt(p,r.timeSec);
  if(!m)return protectNarration(p,r);
  const g=masterGains(p,r.timeSec);
  const existing=Number.isFinite(r.duckReductionDb)?Math.min(1,Math.pow(10,r.duckReductionDb/20)):1;
  const residual=existing>0?Math.min(1,Math.pow(10,-m.duckDepthDb*g.activity/20)/existing):1;
  const factor=m.silence?0:.9*m.musicLevel*residual;
  // Never impose a minimum gain: it used to undo low requested levels,
  // fades and deep speech ducking (quiet music was raised back to .10).
  return protectNarration(p,{...r,targetGain:unit(r.targetGain,0)*factor,
   vocalPocketCutDb:Math.min(Number.isFinite(r.vocalPocketCutDb)?r.vocalPocketCutDb:0,m.eqPocket.gainDb*g.activity),
   pocketFrequencyHz:m.eqPocket.freqHz,pocketQ:m.eqPocket.q,
   duckReductionDb:(Number.isFinite(r.duckReductionDb)?Math.min(0,r.duckReductionDb):0)+20*Math.log10(Math.max(.0001,factor))});
 }
 const c=normalizeAudioMaster(p.audioMaster);
 const activity=masterGains(p,r.timeSec).activity;
 const desired=1-activity*c.musicDuck;
 const existing=Number.isFinite(r.duckReductionDb)?Math.min(1,Math.pow(10,r.duckReductionDb/20)):1;
 const residual=existing>0?Math.min(1,desired/existing):1;
 const factor=c.music*c.headroom*residual;
 return protectNarration(p,{...r,targetGain:unit(r.targetGain,0)*factor,duckReductionDb:(Number.isFinite(r.duckReductionDb)?Math.min(0,r.duckReductionDb):0)+20*Math.log10(Math.max(.0001,factor))});
}

/**
 * Export mix bus = peak limiter only, never a voice compressor
 * (Alisha 2026-12-24: voiceover faded). Both exports summed voice,
 * BGM, SFX and ambience into a -3dB / 12:1 / knee-5 compressor:
 * her sea voice peaks near -0.45dBTP, so the bus applied ~2.4dB
 * of gain reduction on speech peaks with a .25s release — the
 * exported voice pumped and sat quieter than preview, and every
 * BGM/SFX peak pushed the voice down with it. Preview has no such
 * bus, so export must not re-voice the narration either. A -1dB
 * ceiling (the mix plan's truePeakCeilingDbtp) at 20:1 with a hard
 * knee and fast attack only catches coincident peaks that would
 * otherwise hard-clip in the int16 conversion; speech peaks see
 * at most ~0.5dB momentary reduction, no pumping.
 */
export const EXPORT_MIX_LIMITER={thresholdDb:-1,kneeDb:0,ratio:20,attackSec:.001,releaseSec:.1} as const;
export function createExportMixBus(ctx:BaseAudioContext,output:AudioNode):DynamicsCompressorNode{
 const bus=ctx.createDynamicsCompressor();
 bus.threshold.value=EXPORT_MIX_LIMITER.thresholdDb;
 bus.knee.value=EXPORT_MIX_LIMITER.kneeDb;
 bus.ratio.value=EXPORT_MIX_LIMITER.ratio;
 bus.attack.value=EXPORT_MIX_LIMITER.attackSec;
 bus.release.value=EXPORT_MIX_LIMITER.releaseSec;
 bus.connect(output);
 return bus;
}
