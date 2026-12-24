import {hasPulseAudioMix} from './pulseAudioRuntime';
import {createPulseVoiceGraph} from './pulseVoiceGraph';
import {inspectProjectAudio,inspectPulseAudio} from './pulseAudioValidation';
import { createExportMixBus, masterGains, masterMusic } from './audioMaster';
import type { VideoProject } from '../types/studio';
import { AUDIO_TRACKS } from '../data/library';
import { VoxScoreAudioEngine, computeVoxScoreReactionAtTime, createDefaultBackgroundMusicConfig, extractVoiceEnvelopeCurve } from './voxScoreEngine';
import { KinetiFoleyAudioEngine, collectFoleyCuesInWindow } from './kinetiFoley';
import { sceneDurationSec } from './subtitles';
import { proceduralFallbackForRoyalty, sectionBedWeightAt, type BgmSectionBed } from './pulseBgmSections';
import { PulseAmbienceEngine, hasAmbience } from './pulseAmbienceRender';

const RATE = 48000;
const CHUNK = 10 * RATE;
const WARMUP = 5 * RATE;
export function hasOfflineAudio(project: VideoProject): boolean {
  if (project.audioMuted) return false;
  const originalConfig = project.backgroundMusic ?? createDefaultBackgroundMusicConfig(project.audioTrackId);
  const config = project.audioMaster?.enabled && (project.audioMaster.music===0 || project.audioMaster.headroom===0) ? {...originalConfig,enabled:false} : originalConfig;
  return Boolean(project.voiceover?.audioUrl || config.enabled || hasAmbience(project) || project.scenes.some(s => s.elements.some(e => !e.hidden && e.soundFx?.enabled)));
}
/** Abort promptly even where Web Audio itself cannot interrupt decoding/rendering. */
function abortable<T>(task: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return task;
  return new Promise((resolve,reject) => {
    const abort=()=>reject(signal.reason ?? new DOMException('Aborted','AbortError'));
    signal.addEventListener('abort',abort,{once:true});
    task.then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
    if(signal.aborted) abort();
  });
}
/** Stream bounded PCM blocks; the overlap warms filters and allows prior sound tails to finish. */
export async function streamOfflineAudio(project: VideoProject, duration: number, write: (offset:number, bytes:Uint8Array)=>Promise<void>, signal?:AbortSignal):Promise<void> {
  if (!hasOfflineAudio(project)) return;
  const audioIssues=[...inspectProjectAudio(project),...inspectPulseAudio(project.scenes)];
  if(audioIssues.length) console.warn('Audio preflight inspection',audioIssues);
  signal?.throwIfAborted();
  const originalConfig = project.backgroundMusic ?? createDefaultBackgroundMusicConfig(project.audioTrackId);
  let config = project.audioMaster?.enabled && (project.audioMaster.music===0 || project.audioMaster.headroom===0) ? {...originalConfig,enabled:false} : originalConfig;
  const envelope = extractVoiceEnvelopeCurve(project.voiceover, project.scenes);
  const reaction = (timeSec: number) => masterMusic(project, computeVoxScoreReactionAtTime({config, envelope, timeSec, totalDurationSec: duration}));
  const decoder = new OfflineAudioContext(2,1,RATE);
  const decode = async (url:string) => {
    const res = await fetch(url,{signal}); if(!res.ok) throw new Error('Audio asset unavailable');
    return abortable(decoder.decodeAudioData(await res.arrayBuffer()),signal);
  };
  const voice = project.voiceover?.audioUrl ? await decode(project.voiceover.audioUrl) : undefined;
  let custom:AudioBuffer|undefined;
  let track = AUDIO_TRACKS.find(t => t.id === (config.trackId ?? project.audioTrackId));
  // Section royalty beds crossfade by section weight (preview parity).
  const sectionUrls=[...new Set((config.sectionBeds??[]).map(s=>s.url).filter((u):u is string=>!!u))];
  const sectionBuffers=new Map<string,AudioBuffer>();
  const bedReaction=(url:string,timeSec:number)=>{const r=reaction(timeSec);return {...r,targetGain:r.targetGain*sectionBedWeightAt(config.sectionBeds as BgmSectionBed[]|undefined,url,timeSec)};};
  if(config.enabled && config.source==='custom') {
    if(!config.customAudioUrl) throw new Error('Custom music is missing');
    try { custom=await decode(config.customAudioUrl); for(const url of sectionUrls) sectionBuffers.set(url,url===config.customAudioUrl?custom:await decode(url)); }
    catch (error) {
      // Royalty bed unreachable (offline/hotlink): procedural section
      // beds instead of a dead export. User custom/abort still throw.
      const fallback = signal?.aborted ? null : proceduralFallbackForRoyalty(config);
      if (!fallback) throw error;
      console.warn('Royalty-free BGM unavailable, procedural beds used', error);
      config = fallback; custom = undefined; sectionBuffers.clear();
      track = AUDIO_TRACKS.find(t => t.id === config.trackId);
    }
  }
  if(config.enabled && config.source!=='custom' && !track) throw new Error('Music track is missing');
  const length=Math.round(duration*RATE);
  for(let offset=0;offset<length;offset+=CHUNK){
    signal?.throwIfAborted();
    const count=Math.min(CHUNK,length-offset);
    const begin=Math.max(0,offset-WARMUP), end=offset+count, from=begin/RATE, to=end/RATE;
    const ctx=new OfflineAudioContext(2,end-begin,RATE);
    const mix=createExportMixBus(ctx,ctx.destination);
    if(voice&&from<voice.duration){const source=ctx.createBufferSource();source.buffer=voice;if(hasPulseAudioMix(project)){const graph=createPulseVoiceGraph(ctx,mix);source.connect(graph.input);graph.update(project,from,0);for(let i=Math.floor(from*20)+1;i/20<to;i++)graph.update(project,i/20,i/20-from);}else{const gain=ctx.createGain();gain.gain.value=Math.max(0,Math.min(1,masterGains(project,0).voice));source.connect(gain);gain.connect(mix);}source.start(0,from);}
    if(config.enabled){
      if(sectionBuffers.size>1){
        for(const [url,buffer] of sectionBuffers){
          const engine=new VoxScoreAudioEngine(ctx,mix);
          engine.startBuffer(buffer,bedReaction(url,from),from,to-from);
          for(let i=Math.floor(from*20)+1;i/20<to;i++)engine.updateReaction(bedReaction(url,i/20),false,i/20-from);
        }
      } else {
        const music=new VoxScoreAudioEngine(ctx,mix);
        if(custom) music.startBuffer(custom,reaction(from),from,to-from);
        else if(track) music.startLibraryTrack(track,reaction(from),from,{duration:to-from,reaction,offset:from});
        for(let i=Math.floor(from*20)+1;i/20<to;i++)music.updateReaction(reaction(i/20),false,i/20-from);
      }
    }
    const ambience=new PulseAmbienceEngine(ctx,mix);ambience.start(project,from,0);for(let i=Math.floor(from*20)+1;i/20<to;i++)ambience.update(project,i/20,i/20-from);
    const foley=new KinetiFoleyAudioEngine(ctx,mix);let start=0;
    for(const scene of project.scenes){const sec=sceneDurationSec(scene);if(start+sec>=from && start<to){for(const cue of collectFoleyCuesInWindow(scene,Math.max(-.001,from-start-1e-8),Math.min(sec,to-start))){const t=start+cue.cueTimeSec;if(t>=from && t<to)foley.triggerCue(cue,masterGains(project,t).foley,t-from);}}start+=sec;}
    const audio=await abortable(ctx.startRendering(),signal);
    signal?.throwIfAborted();
    const bytes=new Uint8Array(count*4);const view=new DataView(bytes.buffer);const left=audio.getChannelData(0),right=audio.getChannelData(1);
    for(let i=0;i<count;i++){const j=offset-begin+i;view.setInt16(i*4,Math.round(Math.max(-1,Math.min(1,left[j]))*32767),true);view.setInt16(i*4+2,Math.round(Math.max(-1,Math.min(1,right[j]))*32767),true);}
    await write(offset,bytes);signal?.throwIfAborted();
  }
}
