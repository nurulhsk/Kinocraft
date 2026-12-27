import {hasPulseAudioMix} from './pulseAudioRuntime';
import {createPulseVoiceGraph} from './pulseVoiceGraph';
import {inspectProjectAudio,inspectPulseAudio} from './pulseAudioValidation';
import { createExportMixBus, masterGains, masterMusic } from './audioMaster';
import { boundedMediaTask } from './mediaSafety';
import type { VideoProject } from '../types/studio';
import { AUDIO_TRACKS } from '../data/library';
import { VoxScoreAudioEngine, computeVoxScoreReactionAtTime, createDefaultBackgroundMusicConfig, extractVoiceEnvelopeCurve } from './voxScoreEngine';
import { KinetiFoleyAudioEngine, createRecentFoleyIndex } from './kinetiFoley';
import { proceduralFallbackForRoyalty, sectionBedWeightAt, type BgmSectionBed } from './pulseBgmSections';
import { PulseAmbienceEngine } from './pulseAmbienceRender';
// Realtime export on a low-end machine stalls; a cue arriving late
// must never kill the whole export (it did: "Audio cue missed
// recording deadline"). Play it if still near its layer moment
// (same .6s budget as preview), drop only truly stale cues.
export function foleyCueLatenessAction(latenessSec:number):'play'|'drop'{return latenessSec<=.6?'play':'drop';}
export async function prepareExportAudio(project: VideoProject, duration: number, signal?:AbortSignal) {
  signal?.throwIfAborted();
  if (project.audioMuted) return null;
  const audioIssues=[...inspectProjectAudio(project),...inspectPulseAudio(project.scenes)];
  if(audioIssues.length) console.warn('Audio preflight inspection',audioIssues);
  const ctx = new AudioContext();
  const destination = ctx.createMediaStreamDestination();
  const mixBus = createExportMixBus(ctx, destination);
  const music = new VoxScoreAudioEngine(ctx, mixBus);
  const ambience = new PulseAmbienceEngine(ctx, mixBus);
  const foley = new KinetiFoleyAudioEngine(ctx, mixBus);
  const originalConfig = project.backgroundMusic ?? createDefaultBackgroundMusicConfig(project.audioTrackId);
  let config = project.audioMaster?.enabled && (project.audioMaster.music===0 || project.audioMaster.headroom===0) ? {...originalConfig,enabled:false} : originalConfig;
  const envelope = extractVoiceEnvelopeCurve(project.voiceover, project.scenes);
  const reaction = (timeSec: number) => masterMusic(project, computeVoxScoreReactionAtTime({config, envelope, timeSec, totalDurationSec: duration}));
  let track = AUDIO_TRACKS.find(t => t.id === (config.trackId ?? project.audioTrackId));
  const decode = (url: string) => boundedMediaTask(async active=>{const res=await fetch(url,{signal:active});if(!res.ok)throw Error('Audio asset unavailable');const bytes=await res.arrayBuffer();active.throwIfAborted();return ctx.decodeAudioData(bytes);},signal,60000,'Audio preparation timed out');
  let voice: AudioBuffer | undefined, custom: AudioBuffer | undefined;
  // Section royalty beds: decode every section bed, crossfade by
  // section weight in tick (preview parity), not one bed whole video.
  const sectionUrls=[...new Set((config.sectionBeds??[]).map(s=>s.url).filter((u):u is string=>!!u))];
  const sectionBuffers=new Map<string,AudioBuffer>();
  const bedEngines=new Map<string,VoxScoreAudioEngine>();
  const bedReaction=(url:string,timeSec:number)=>{const r=reaction(timeSec);return {...r,targetGain:r.targetGain*sectionBedWeightAt(config.sectionBeds as BgmSectionBed[]|undefined,url,timeSec)};};
  try {
    await boundedMediaTask(()=>ctx.resume(),signal,15000,'Audio context could not start');
    if (project.voiceover?.audioUrl) voice = await decode(project.voiceover.audioUrl);
    if (config.enabled && config.source === 'custom') {
      if (!config.customAudioUrl) throw new Error('Custom music is missing');
      try {
        custom = await decode(config.customAudioUrl);
        for(const url of sectionUrls) sectionBuffers.set(url,url===config.customAudioUrl?custom:await decode(url));
      } catch (error) {
        // Royalty bed unreachable (offline/hotlink): fall back to the
        // procedural section beds instead of killing the export.
        // User custom music and aborts still fail loudly.
        const fallback = signal?.aborted ? null : proceduralFallbackForRoyalty(config);
        if (!fallback) throw error;
        console.warn('Royalty-free BGM unavailable, procedural beds used', error);
        config = fallback; custom = undefined; sectionBuffers.clear();
        track = AUDIO_TRACKS.find(t => t.id === config.trackId);
      }
    }
    if (config.enabled && config.source === 'library' && !track) throw new Error('Music track is missing');
    signal?.throwIfAborted();
  } catch (error) { destination.stream.getTracks().forEach(t=>t.stop()); await ctx.close().catch(()=>{}); throw error; }
  const recentFoley=createRecentFoleyIndex(project.scenes);
  let voiceGraph:ReturnType<typeof createPulseVoiceGraph>|undefined;
  let last = -0.001;
  let startedAt = 0;
  let reservedThrough=-.001;
  const reserveFoley=(time:number)=>{
    const end=Math.min(duration,time+.32),lower=Math.max(reservedThrough,time-.02);
    if(end<=lower)return;
    for(const cue of recentFoley(lower,end,end-lower+.001)){const at=startedAt+cue.cueTimeSec;if(at>=ctx.currentTime-.02)foley.triggerCue(cue,masterGains(project,cue.cueTimeSec).foley,Math.max(ctx.currentTime,at));}
    reservedThrough=end;
  };
  return {
    stream: destination.stream,
    time() { return Math.max(0, ctx.currentTime - startedAt); },
    start() {
      startedAt = ctx.currentTime;
      ambience.start(project, 0);
      if(voice){const source=ctx.createBufferSource();source.buffer=voice;if(hasPulseAudioMix(project)){voiceGraph=createPulseVoiceGraph(ctx,mixBus);source.connect(voiceGraph.input);voiceGraph.update(project,0);}else{const gain=ctx.createGain();gain.gain.value=Math.max(0,Math.min(1,masterGains(project,0).voice));source.connect(gain);gain.connect(mixBus);}source.start(startedAt);}
      // Reserve future sounds against the same export audio clock; no
      // stale replay if a fallback realtime capture stalls for >320ms.
      reserveFoley(0);
      if (config.enabled) {
        if (sectionBuffers.size>1) for(const [url,buffer] of sectionBuffers){const engine=new VoxScoreAudioEngine(ctx,mixBus);bedEngines.set(url,engine);engine.startBuffer(buffer,bedReaction(url,0),0,duration);}
        else if (custom) music.startBuffer(custom, reaction(0),0,duration);
        else if (track) music.startLibraryTrack(track, reaction(0));
      }
    },
    tick(time: number) {
      if(!Number.isFinite(time)||time<=last)return;
      voiceGraph?.update(project,time);
      ambience.update(project,time);
      if (config.enabled) { if(bedEngines.size) for(const [url,engine] of bedEngines) engine.updateReaction(bedReaction(url,time)); else music.updateReaction(reaction(time)); }
      reserveFoley(time);
      last = time;
    },
    async close() { ambience.stop(); music.stop(); for(const engine of bedEngines.values()) engine.stop(); destination.stream.getTracks().forEach(t => t.stop()); await ctx.close(); }
  };
}
