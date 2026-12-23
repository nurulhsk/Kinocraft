import {sceneDurationSec} from './subtitles';
import type {VideoProject,Scene} from '../types/studio';
import {AUDIO_TRACKS} from '../data/library';
import {FOLEY_PRESET_MAP,sceneFoleyReservations} from './kinetiFoley';
import type {PulseQualityIssue} from './pulseQuality';
const range=(v:number,min=0,max=1)=>Number.isFinite(v)&&v>=min&&v<=max;
/** Advisory only. No audio decoding, gain changes or timing edits. */
export function inspectPulseAudio(scenes:readonly Scene[]):PulseQualityIssue[]{
 const issues:PulseQualityIssue[]=[];let offset=0;let tails:{start:number;end:number}[]=[];
 for(const s of scenes){
  const report=(code:string,layerId?:string)=>issues.push({sceneId:s.id,layerId,code,corrected:false});
  if(!Number.isFinite(s.duration)||s.duration<=0){report('audio-invalid-duration');tails=[];continue;}
  const active=s.elements.filter(e=>!e.hidden&&e.soundFx?.enabled);
  const valid=active.filter(e=>{const f=e.soundFx!;const ok=range(f.volume)&&range(f.pitchShift,-12,12)&&range(f.brightness)&&range(f.delayOffsetMs,-150,300)&&(f.spatialPan==='auto'||range(f.spatialPan,-1,1))&&Object.prototype.hasOwnProperty.call(FOLEY_PRESET_MAP,f.preset)&&['on-enter','on-exit','enter-and-exit','loop-pulse'].includes(f.trigger)&&(f.narrationCueSec===undefined||range(f.narrationCueSec,0,sceneDurationSec(s)));if(!ok)report('audio-invalid-foley',e.id);return ok;});
  if(valid.filter(e=>e.soundFx!.volume>0).length>2)report('audio-dense-foley');
  // Avoid expanding unbounded or malformed loop schedules during advisory inspection.
  const bounded=sceneDurationSec(s)<=120&&valid.length<=256;
  if(!bounded&&valid.length)report('audio-foley-schedule-uninspected');
  const reservations=bounded?sceneFoleyReservations({...s,elements:valid},offset):[];
  tails=tails.filter(r=>r.end>offset);
  for(const r of reservations.sort((a,b)=>a.start-b.start)){if(tails.some(t=>t.start<r.end&&r.start<t.end))report('audio-overlapping-foley');tails.push(r);}
  offset+=sceneDurationSec(s);
 }
 return issues;
}
export function inspectProjectAudio(p:VideoProject):string[]{
 const issues:string[]=[];const m=p.backgroundMusic;const a=p.audioMaster;
 if(!range(p.audioVolume))issues.push('audio-invalid-project-gain');
 if(a&&[a.voice,a.music,a.foley,a.musicDuck,a.foleyDuck,a.headroom].some(v=>!range(v)))issues.push('audio-invalid-master-gain');
 if(m?.enabled){if(!range(m.baseVolume)||!range(m.duckDepth,0,.9)||!range(m.pauseBloom,0,.45))issues.push('audio-invalid-music-gain');
 if(m.source==='custom'?!m.customAudioUrl:!AUDIO_TRACKS.some(t=>t.id===(m.trackId??p.audioTrackId)))issues.push('audio-missing-music-source');}
 if(!p.audioMuted&&a?.enabled&&a.headroom===0)issues.push('audio-master-silent');
 if(!p.audioMuted&&p.voiceover?.audioUrl&&p.audioVolume>0&&a?.enabled&&a.voice===0)issues.push('audio-narration-muted');
 return issues;
}
