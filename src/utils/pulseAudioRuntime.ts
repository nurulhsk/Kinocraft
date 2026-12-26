import type {AudioSegmentMix} from './audioEngineIntelligence';
import type {Scene,VideoProject} from '../types/studio';
import {sceneDurationSec} from './subtitles';
import {sampleNarrationPeak} from './narrationEnvelope';
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
const range=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
export function validPulseAudioMix(v:unknown):v is AudioSegmentMix {
 if(!v||typeof v!=='object')return false;
 const m=v as AudioSegmentMix,e=m.eqPocket,c=m.voiceChain;
 return typeof m.silence==='boolean'&&range(m.musicLevel,0,1)&&range(m.foleyLevel,0,1)&&range(m.foleyBudget,0,8)&&range(m.duckDepthDb,0,24)&&range(m.duckAttackMs,1,400)&&range(m.duckHoldMs,0,1000)&&range(m.duckReleaseMs,1,2000)&&range(m.duckLookaheadMs,0,400)&&!!e&&range(e.freqHz,100,12000)&&range(e.gainDb,-24,0)&&range(e.q,.1,10)&&!!c&&range(c.highPassHz,20,200)&&range(c.presenceGainDb,-6,9)&&range(c.compThresholdDb,-50,0)&&range(c.compRatio,1,20)&&range(c.compAttackMs,1,200)&&range(c.compReleaseMs,1,2000)&&range(m.loudnessTargetLufs,-40,-8)&&range(m.truePeakCeilingDbtp,-12,0);
}
export function pulseAudioMixAt(project:VideoProject,time:number):AudioSegmentMix|undefined {
 if(project.audioMaster?.enabled||!Number.isFinite(time)||time<0)return;
 let start=0;for(const s of project.scenes){const end=start+sceneDurationSec(s);if(time<end)return validPulseAudioMix(s.pulseAudioMix)?s.pulseAudioMix:undefined;start=end;}
}
export function hasPulseAudioMix(p:VideoProject){return !p.audioMaster?.enabled&&p.scenes.some(s=>validPulseAudioMix(s.pulseAudioMix)&&s.pulseAudioMix.scope!=='accompaniment-only');}
/** Independently suppress a soundtrack during an explicit music-only
 * directive, without treating its narrated physical events as absent. */
export function pulseDirectedMusicOffAt(project:VideoProject,time:number):boolean {
 if(!Number.isFinite(time)||time<0)return false;
 let start=0;for(const s of project.scenes){const end=start+sceneDurationSec(s);if(time<end){const m=s.pulseAudioMix;return validPulseAudioMix(m)&&(m.silence||m.scope==='accompaniment-only'&&m.musicLevel===0);}start=end;}
 return false;
}
/** Directed silence at t, readable even when her manual AudioMaster
 *  is enabled (pulseAudioMixAt hides the whole mix then, which let
 *  manual sliders resurrect music/foley over a silence scene). */
export function pulseDirectedSilenceAt(project:VideoProject,time:number):boolean {
 if(!Number.isFinite(time)||time<0)return false;
 let start=0;for(const s of project.scenes){const end=start+sceneDurationSec(s);if(time<end)return validPulseAudioMix(s.pulseAudioMix)&&s.pulseAudioMix.silence;start=end;}
 return false;
}
export function pulseNarrationActivity(p:VideoProject,t:number,m:AudioSegmentMix):number {
 const v=p.voiceover;if(!v?.audioUrl||!v.waveform?.length||!Number.isFinite(v.durationSec)||v.durationSec<=0||!Number.isFinite(t)||t<0||p.audioVolume<=0)return 0;
 const peak=(at:number)=>at<0||at>=v.durationSec?0:clamp((sampleNarrationPeak(v.waveform,v.durationSec,at)-.07)/.28,0,1);
 let activity=peak(t);const ahead=m.duckLookaheadMs/1000,attack=m.duckAttackMs/1000,hold=m.duckHoldMs/1000,release=m.duckReleaseMs/1000;
 for(let d=.025;d<=ahead+.0001;d+=.025)activity=Math.max(activity,peak(t+d)*clamp((ahead-d+.025)/attack,0,1));
 for(let d=.05;d<=hold+release+.0001;d+=.05)activity=Math.max(activity,peak(t-d)*clamp(1-Math.max(0,d-hold)/release,0,1));return activity;
}
export function attachPulseAudioMix(scenes:readonly Scene[],segments:readonly AudioSegmentMix[]):Scene[]{if(scenes.length!==segments.length||segments.some(m=>!validPulseAudioMix(m)))throw new Error('Invalid generated audio plan');return scenes.map((s,i)=>({...s,pulseAudioMix:structuredClone(segments[i])}));}
/**
 * Voice trim: unity, always. The stored waveform is NORMALIZED
 * display bars (voiceoverEngine: localPeak/peakRms in [0.05,1]),
 * not absolute peaks — it carries no source level. The old trim
 * fed those bars to measureLoudness as if absolute, read a normal
 * narration as about -6.5 LUFS, and attenuated the voice by
 * ~9.5 dB (master ~0.30 before compression): Alisha 2026-12-24,
 * voiceover too faded, very little sound. Until a real absolute
 * level is stored with the track, no trim decision is possible,
 * so the voice plays at the user's volume with headroom only.
 * BGM/SFX stay under it via ducking and their own levels.
 */
export function pulseVoiceTrim(_p:VideoProject,_m:AudioSegmentMix):number{
 return 1;
}
