import {entirelySilentDirection} from './pulseSilence';
import type {BackgroundMusicConfig, Scene, VoxScoreProfileId} from '../types/studio';
import type {AudioEmotion, AudioEmotionCue} from './pulseEmotion';
import {AUDIO_TRACKS} from '../data/library';
import {applyVoxScoreProfile,createDefaultBackgroundMusicConfig} from './voxScoreEngine';
const choices:Record<AudioEmotion,[string,VoxScoreProfileId,number]>={
 neutral:['track-editorial-pulse','podcast-pocket',.25],
 calm:['track-lofi-focus','ambient-breathe',.22],
 sadness:['track-lofi-focus','podcast-pocket',.18],
 curiosity:['track-ambient-glass','broadcast-duck',.25],
 tension:['track-cinematic-rise','cinema-swell',.25],
 urgency:['track-kinetic-spark','beat-sync',.22],
 hope:['track-cinematic-rise','cinema-swell',.28],
};
/** Opt-in, one existing library bed per project. Never replace an existing selection. */
export function directPulseMusic(scenes:readonly (Pick<Scene,'id'|'duration'>&Partial<Pick<Scene,'caption'>>)[], cues:readonly AudioEmotionCue[], enabled:boolean, current:BackgroundMusicConfig|undefined, legacyTrack:string|null|undefined):BackgroundMusicConfig|undefined {
 if(!enabled||current?.enabled||current?.trackId||current?.customAudioUrl||legacyTrack||!scenes.length||entirelySilentDirection(scenes))return undefined;
 const byId=new Map(cues.map(c=>[c.sceneId,c]));
 const weights=new Map<AudioEmotion,number>();let total=0;
 for(const s of scenes){if(!Number.isFinite(s.duration)||s.duration<=0)continue;const e=byId.get(s.id)?.emotion??'neutral';weights.set(e,(weights.get(e)??0)+s.duration);total+=s.duration;}
 if(!total)return undefined;
 const ranked=[...weights.entries()].sort((a,b)=>b[1]-a[1]);
 const emotion=ranked[0][1]>total*.5?ranked[0][0]:'neutral';
 const [track,profile,baseVolume]=choices[emotion];
 if(!AUDIO_TRACKS.some(t=>t.id===track))return undefined;
 return {...applyVoxScoreProfile(createDefaultBackgroundMusicConfig(track),profile),baseVolume,narrativeContinuity:true};
}
