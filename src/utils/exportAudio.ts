import {hasPulseAudioMix} from './pulseAudioRuntime';
import {createPulseVoiceGraph} from './pulseVoiceGraph';
import {inspectProjectAudio,inspectPulseAudio} from './pulseAudioValidation';
import { masterGains, masterMusic } from './audioMaster';
import { boundedMediaTask } from './mediaSafety';
import type { VideoProject } from '../types/studio';
import { AUDIO_TRACKS } from '../data/library';
import { VoxScoreAudioEngine, computeVoxScoreReactionAtTime, createDefaultBackgroundMusicConfig, extractVoiceEnvelopeCurve } from './voxScoreEngine';
import { KinetiFoleyAudioEngine, createRecentFoleyIndex } from './kinetiFoley';
export async function prepareExportAudio(project: VideoProject, duration: number, signal?:AbortSignal) {
  signal?.throwIfAborted();
  if (project.audioMuted) return null;
  const audioIssues=[...inspectProjectAudio(project),...inspectPulseAudio(project.scenes)];
  if(audioIssues.length) console.warn('Audio preflight inspection',audioIssues);
  const ctx = new AudioContext();
  const destination = ctx.createMediaStreamDestination();
  const mixBus = ctx.createDynamicsCompressor();
  mixBus.threshold.value = -3; mixBus.knee.value = 5; mixBus.ratio.value = 12;
  mixBus.connect(destination);
  const music = new VoxScoreAudioEngine(ctx, mixBus);
  const foley = new KinetiFoleyAudioEngine(ctx, mixBus);
  const originalConfig = project.backgroundMusic ?? createDefaultBackgroundMusicConfig(project.audioTrackId);
  const config = project.audioMaster?.enabled && (project.audioMaster.music===0 || project.audioMaster.headroom===0) ? {...originalConfig,enabled:false} : originalConfig;
  const envelope = extractVoiceEnvelopeCurve(project.voiceover, project.scenes);
  const reaction = (timeSec: number) => masterMusic(project, computeVoxScoreReactionAtTime({config, envelope, timeSec, totalDurationSec: duration}));
  const track = AUDIO_TRACKS.find(t => t.id === (config.trackId ?? project.audioTrackId));
  const decode = (url: string) => boundedMediaTask(async active=>{const res=await fetch(url,{signal:active});if(!res.ok)throw Error('Audio asset unavailable');const bytes=await res.arrayBuffer();active.throwIfAborted();return ctx.decodeAudioData(bytes);},signal,60000,'Audio preparation timed out');
  let voice: AudioBuffer | undefined, custom: AudioBuffer | undefined;
  try {
    await boundedMediaTask(()=>ctx.resume(),signal,15000,'Audio context could not start');
    if (project.voiceover?.audioUrl) voice = await decode(project.voiceover.audioUrl);
    if (config.enabled && config.source === 'custom') {
      if (!config.customAudioUrl) throw new Error('Custom music is missing');
      custom = await decode(config.customAudioUrl);
    }
    if (config.enabled && config.source === 'library' && !track) throw new Error('Music track is missing');
    signal?.throwIfAborted();
  } catch (error) { destination.stream.getTracks().forEach(t=>t.stop()); await ctx.close().catch(()=>{}); throw error; }
  const recentFoley=createRecentFoleyIndex(project.scenes);
  let voiceGraph:ReturnType<typeof createPulseVoiceGraph>|undefined;
  let last = -0.001;
  let startedAt = 0;
  return {
    stream: destination.stream,
    time() { return Math.max(0, ctx.currentTime - startedAt); },
    start() {
      startedAt = ctx.currentTime;
      if(voice){const source=ctx.createBufferSource();source.buffer=voice;if(hasPulseAudioMix(project)){voiceGraph=createPulseVoiceGraph(ctx,mixBus);source.connect(voiceGraph.input);voiceGraph.update(project,0);}else{const gain=ctx.createGain();gain.gain.value=Math.max(0,Math.min(1,masterGains(project,0).voice));source.connect(gain);gain.connect(mixBus);}source.start();}
      if (config.enabled) { if (custom) music.startBuffer(custom, reaction(0)); else if (track) music.startLibraryTrack(track, reaction(0)); }
    },
    tick(time: number) {
      if(!Number.isFinite(time)||time<=last)return;
      voiceGraph?.update(project,time);
      if (config.enabled) music.updateReaction(reaction(time));
      for(const cue of recentFoley(last,time,Math.max(0,time-last))){if(time-cue.cueTimeSec>.25)throw Error('Audio cue missed recording deadline; retry offline export');foley.triggerCue(cue,masterGains(project,cue.cueTimeSec).foley);}
      last = time;
    },
    async close() { music.stop(); destination.stream.getTracks().forEach(t => t.stop()); await ctx.close(); }
  };
}
