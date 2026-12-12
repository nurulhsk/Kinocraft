import {inspectProjectAudio,inspectPulseAudio} from './pulseAudioValidation';
import { masterGains, masterMusic } from './audioMaster';
import { sceneDurationSec } from './subtitles';
import type { VideoProject } from '../types/studio';
import { AUDIO_TRACKS } from '../data/library';
import { VoxScoreAudioEngine, computeVoxScoreReactionAtTime, createDefaultBackgroundMusicConfig, extractVoiceEnvelopeCurve } from './voxScoreEngine';
import { KinetiFoleyAudioEngine, collectFoleyCuesInWindow } from './kinetiFoley';
import { getSceneStartTime } from './timeline';
export async function prepareExportAudio(project: VideoProject, duration: number) {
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
  const decode = async (url: string) => { const res = await fetch(url); if (!res.ok) throw new Error('Audio asset unavailable'); return ctx.decodeAudioData(await res.arrayBuffer()); };
  let voice: AudioBuffer | undefined, custom: AudioBuffer | undefined;
  try {
    await ctx.resume();
    if (project.voiceover?.audioUrl) voice = await decode(project.voiceover.audioUrl);
    if (config.enabled && config.source === 'custom') {
      if (!config.customAudioUrl) throw new Error('Custom music is missing');
      custom = await decode(config.customAudioUrl);
    }
    if (config.enabled && config.source === 'library' && !track) throw new Error('Music track is missing');
  } catch (error) { await ctx.close(); throw error; }
  let last = -0.001;
  let startedAt = 0;
  return {
    stream: destination.stream,
    time() { return Math.max(0, ctx.currentTime - startedAt); },
    start() {
      startedAt = ctx.currentTime;
      if (voice) { const source = ctx.createBufferSource(); source.buffer = voice; const gain = ctx.createGain(); gain.gain.value = Math.max(0, Math.min(1, masterGains(project,0).voice)); source.connect(gain); gain.connect(mixBus); source.start(); }
      if (config.enabled) { if (custom) music.startBuffer(custom, reaction(0)); else if (track) music.startLibraryTrack(track, reaction(0)); }
    },
    tick(time: number) {
      if (config.enabled) music.updateReaction(reaction(time));
      for (let i = 0; i < project.scenes.length; i++) {
        const start = getSceneStartTime(project.scenes, i);
        const scene = project.scenes[i];
        const sceneDuration = sceneDurationSec(scene);
        if (time >= start && last < start + sceneDuration) {
          for (const cue of collectFoleyCuesInWindow(scene, Math.max(-0.001, last - start), Math.min(sceneDuration, time - start))) foley.triggerCue(cue, masterGains(project,start+cue.cueTimeSec).foley);
        }
      }
      last = time;
    },
    async close() { music.stop(); destination.stream.getTracks().forEach(t => t.stop()); await ctx.close(); }
  };
}
