import { sampleNarrationPeak, boundedEnvelopeCount, validEnvelopeMarkers } from './narrationEnvelope';
import {planMusicContinuity,musicContinuityGain,type MusicDirectionPoint} from './pulseMusicContinuity';
import { loopDrift } from './unifiedSync';
import { sceneDurationSec } from './subtitles';
import type {
  AudioTrack,
  BackgroundMusicConfig,
  Scene,
  VoiceoverTrackMeta,
  VoxScoreProfileId,
} from '../types/studio';
import { getTotalDuration } from './timeline';

export interface VoxScoreProfileMeta {
  id: VoxScoreProfileId;
  label: string;
  tagline: string;
  duckDepth: number;
  vocalPocketDb: number;
  pauseBloom: number;
  lookaheadMs: number;
  releaseMs: number;
  stemShedding: boolean;
  beatSyncAccents: boolean;
}

export const VOXSCORE_PROFILES: VoxScoreProfileMeta[] = [
  {
    id: 'broadcast-duck',
    label: 'Broadcast Duck',
    tagline: 'Clean studio ducking + surgical 2.2 kHz vocal clarity pocket',
    duckDepth: 0.68,
    vocalPocketDb: -7.5,
    pauseBloom: 0.24,
    lookaheadMs: 180,
    releaseMs: 420,
    stemShedding: true,
    beatSyncAccents: true,
  },
  {
    id: 'cinema-swell',
    label: 'Cinema Swell',
    tagline: 'Deep dramatic swells in breath pauses with lush pad warmth',
    duckDepth: 0.74,
    vocalPocketDb: -6.0,
    pauseBloom: 0.4,
    lookaheadMs: 240,
    releaseMs: 680,
    stemShedding: true,
    beatSyncAccents: false,
  },
  {
    id: 'podcast-pocket',
    label: 'Podcast Pocket',
    tagline: 'Maximum narration intelligibility with deep vocal-band carving',
    duckDepth: 0.78,
    vocalPocketDb: -10.5,
    pauseBloom: 0.16,
    lookaheadMs: 200,
    releaseMs: 520,
    stemShedding: true,
    beatSyncAccents: false,
  },
  {
    id: 'beat-sync',
    label: 'Beat-Sync Drive',
    tagline: 'Punchy reactive groove that locks rhythmic hits to vocal emphasis',
    duckDepth: 0.56,
    vocalPocketDb: -5.5,
    pauseBloom: 0.3,
    lookaheadMs: 120,
    releaseMs: 260,
    stemShedding: false,
    beatSyncAccents: true,
  },
  {
    id: 'ambient-breathe',
    label: 'Ambient Breathe',
    tagline: 'Gentle organic breathing bed with soft filter modulation',
    duckDepth: 0.46,
    vocalPocketDb: -4.0,
    pauseBloom: 0.22,
    lookaheadMs: 260,
    releaseMs: 850,
    stemShedding: true,
    beatSyncAccents: false,
  },
];

export const VOXSCORE_PROFILE_MAP: Record<VoxScoreProfileId, VoxScoreProfileMeta> =
  VOXSCORE_PROFILES.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<VoxScoreProfileId, VoxScoreProfileMeta>
  );

export function createDefaultBackgroundMusicConfig(
  trackId: string | null = 'track-minimal-beat'
): BackgroundMusicConfig {
  const profile = VOXSCORE_PROFILE_MAP['broadcast-duck'];
  return {
    enabled: Boolean(trackId),
    source: 'library',
    trackId,
    baseVolume: 0.66,
    reactiveEnabled: true,
    profile: profile.id,
    duckDepth: profile.duckDepth,
    vocalPocketDb: profile.vocalPocketDb,
    pauseBloom: profile.pauseBloom,
    lookaheadMs: profile.lookaheadMs,
    releaseMs: profile.releaseMs,
    stemShedding: profile.stemShedding,
    beatSyncAccents: profile.beatSyncAccents,
    fadeInSec: 0.8,
    fadeOutSec: 1.4,
  };
}

export function applyVoxScoreProfile(
  config: BackgroundMusicConfig,
  profileId: VoxScoreProfileId
): BackgroundMusicConfig {
  const meta = VOXSCORE_PROFILE_MAP[profileId];
  return {
    ...config,
    profile: profileId,
    duckDepth: meta.duckDepth,
    vocalPocketDb: meta.vocalPocketDb,
    pauseBloom: meta.pauseBloom,
    lookaheadMs: meta.lookaheadMs,
    releaseMs: meta.releaseMs,
    stemShedding: meta.stemShedding,
    beatSyncAccents: meta.beatSyncAccents,
  };
}

export interface VoiceEnvelopeData {
  musicDirection?: MusicDirectionPoint[];
  source: 'voiceover' | 'caption-cadence';
  durationSec: number;
  samples: number[];
  pauseTimes: number[];
  beatTimes: number[];
}

/**
 * Extracts a normalized [0..1] narration speech energy envelope across the full video timeline.
 * - Uses the real decoded VoiceoverTrackMeta waveform + pauses + beats whenever attached.
 * - Otherwise synthesizes a deterministic speech cadence envelope from scene captions so
 *   creators can preview and sculpt VoxScore reactivity even before uploading a voiceover.
 */
export function extractVoiceEnvelopeCurve(
  voiceover: VoiceoverTrackMeta | null | undefined,
  scenes: Scene[],
  sampleCount = 96
): VoiceEnvelopeData {
  const count = boundedEnvelopeCount(sampleCount);
  const timelineDuration = Math.max(1, getTotalDuration(scenes));

  if (voiceover && voiceover.waveform?.length > 0 && Number.isFinite(voiceover.durationSec) && voiceover.durationSec > 0) {
    const src = voiceover.waveform;
    const samples: number[] = [];
    for (let i = 0; i < count; i++) {
      const timeSec = (i / Math.max(1, count - 1)) * timelineDuration;
      samples.push(Number(sampleNarrationPeak(src,voiceover.durationSec,timeSec).toFixed(4)));
    }
    return {
      musicDirection: planMusicContinuity(scenes),
      source: 'voiceover',
      durationSec: timelineDuration,
      samples,
      pauseTimes: validEnvelopeMarkers(voiceover.pauseTimes,Math.min(timelineDuration,voiceover.durationSec)),
      beatTimes: validEnvelopeMarkers(voiceover.beatTimes,Math.min(timelineDuration,voiceover.durationSec)),
    };
  }

  // Deterministic caption-cadence envelope fallback (models natural breaths at scene boundaries)
  const samples: number[] = [];
  const pauseTimes: number[] = [];
  const beatTimes: number[] = [];

  let cursor = 0;
  const sceneSpans = scenes.map((s) => {
    const start = cursor;
    const dur = sceneDurationSec(s);
    cursor += dur;
    return { start, end: cursor, dur, words: s.caption.trim().split(/\s+/).filter(Boolean).length };
  });

  sceneSpans.forEach((span, idx) => {
    if (idx > 0) pauseTimes.push(Number(span.start.toFixed(2)));
    if (span.words > 0) {
      beatTimes.push(Number((span.start + Math.min(0.6, span.dur * 0.22)).toFixed(2)));
      if (span.dur > 2.5) {
        beatTimes.push(Number((span.start + span.dur * 0.62).toFixed(2)));
      }
    }
  });

  for (let i = 0; i < count; i++) {
    const timeSec = (i / Math.max(1, count - 1)) * timelineDuration;
    const span = sceneSpans.find((s) => timeSec >= s.start && timeSec <= s.end);
    if (!span || span.words === 0) {
      samples.push(0.06);
      continue;
    }
    const localT = (timeSec - span.start) / span.dur;
    // Natural breath pause at start (0..0.11) and end (0.86..1.0) of each scene + mid-sentence breath
    if (localT < 0.11 || localT > 0.86 || (localT > 0.46 && localT < 0.56)) {
      samples.push(0.09);
    } else {
      const syllableWave = 0.55 + 0.34 * Math.abs(Math.sin(timeSec * 5.2 + span.words * 0.4));
      samples.push(Number(Math.max(0.12, Math.min(0.95, syllableWave)).toFixed(4)));
    }
  }

  return {
    musicDirection: planMusicContinuity(scenes),
    source: 'caption-cadence',
    durationSec: timelineDuration,
    samples,
    pauseTimes,
    beatTimes,
  };
}

export type VoxScorePhase = 'speech-duck' | 'pause-bloom' | 'beat-accent' | 'fade' | 'steady';

export interface VoxScoreStemMix {
  bass: number; // 0 - 1
  pad: number; // 0 - 1
  melody: number; // 0 - 1 (auto-sheds during speech)
  percussion: number; // 0 - 1 (boosts on vocal beats)
}

export interface VoxScoreReactionState {
  pocketFrequencyHz?: number;
  pocketQ?: number;
  timeSec: number;
  voiceActivity: number; // 0 - 1 (predictive lookahead smoothed)
  isPauseBloom: boolean;
  isBeatAccent: boolean;
  targetGain: number; // 0 - 1 final reactive gain multiplier
  duckReductionDb: number; // <= 0 dB
  vocalPocketCutDb: number; // 0 to -12 dB at 2.2 kHz
  lowpassHz: number; // 2400 Hz (warm under voice) -> 14800 Hz (open bloom)
  stems: VoxScoreStemMix;
  phase: VoxScorePhase;
}

function sampleEnvelopeAt(envelope: VoiceEnvelopeData, timeSec: number): number {
  const { samples, durationSec } = envelope;
  if (samples.length === 0 || durationSec <= 0) return 0;
  const clamped = Math.max(0, Math.min(durationSec, timeSec));
  const idx = (clamped / durationSec) * (samples.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(samples.length - 1, lo + 1);
  const frac = idx - lo;
  return samples[lo] * (1 - frac) + samples[hi] * frac;
}

/**
 * Pure real-time DSP director computation for VoxScore™ at timestamp `timeSec`.
 * Computes predictive lookahead ducking, 2.2 kHz vocal-pocket spectral EQ carving,
 * pause bloom swell, 4-stem adaptive instrumentation shedding, and fade envelopes.
 */
export function computeVoxScoreReactionAtTime(params: {
  config: BackgroundMusicConfig;
  envelope: VoiceEnvelopeData;
  timeSec: number;
  totalDurationSec: number;
}): VoxScoreReactionState {
  const { config, envelope, timeSec, totalDurationSec } = params;
  const safeTotal = Math.max(0.5, totalDurationSec);
  const t = Math.max(0, Math.min(safeTotal, timeSec));

  // Fade-in & Fade-out boundary multiplier
  let fadeMult = 1;
  if (config.fadeInSec > 0.05 && t < config.fadeInSec) {
    fadeMult = Math.min(fadeMult, t / config.fadeInSec);
  }
  if (config.fadeOutSec > 0.05 && safeTotal - t < config.fadeOutSec) {
    fadeMult = Math.min(fadeMult, Math.max(0, (safeTotal - t) / config.fadeOutSec));
  }

  if (!config.enabled) {
    return {
      timeSec: t,
      voiceActivity: 0,
      isPauseBloom: false,
      isBeatAccent: false,
      targetGain: 0,
      duckReductionDb: 0,
      vocalPocketCutDb: 0,
      lowpassHz: 14000,
      stems: { bass: 0, pad: 0, melody: 0, percussion: 0 },
      phase: 'steady',
    };
  }

  const baseVol = Math.max(0, Math.min(1, config.baseVolume));

  if (!config.reactiveEnabled) {
    const steadyGain = Number((baseVol * fadeMult).toFixed(4));
    return {
      timeSec: t,
      voiceActivity: 0,
      isPauseBloom: false,
      isBeatAccent: false,
      targetGain: steadyGain,
      duckReductionDb: 0,
      vocalPocketCutDb: 0,
      lowpassHz: 14500,
      stems: { bass: 0.85, pad: 0.8, melody: 0.85, percussion: 0.78 },
      phase: fadeMult < 0.92 ? 'fade' : 'steady',
    };
  }

  // 1. Predictive lookahead voice activity sampling
  const lookaheadSec = Math.max(0, Math.min(0.4, config.lookaheadMs / 1000));
  const releaseSec = Math.max(0.1, Math.min(1.2, config.releaseMs / 1000));

  const nowEnergy = sampleEnvelopeAt(envelope, t);
  const aheadHalf = sampleEnvelopeAt(envelope, Math.min(safeTotal, t + lookaheadSec * 0.55));
  const aheadFull = sampleEnvelopeAt(envelope, Math.min(safeTotal, t + lookaheadSec));
  const trailingTail =
    sampleEnvelopeAt(envelope, Math.max(0, t - releaseSec * 0.32)) * 0.72;

  const peakSpeech = Math.max(nowEnergy, aheadHalf * 0.96, aheadFull * 0.88, trailingTail);
  // Soft gate threshold (below 0.17 = breath pause / silence)
  const speechThreshold = 0.17;
  const voiceActivity = Math.max(
    0,
    Math.min(1, (peakSpeech - speechThreshold) / (0.78 - speechThreshold))
  );

  // 2. Detect Breath Pause Bloom & Vocal Beat Accents
  const nearExplicitPause = envelope.pauseTimes.some((p) => Math.abs(p - t) <= 0.34);
  const isPauseBloom = voiceActivity < 0.16 && (nowEnergy < 0.18 || nearExplicitPause);

  const isBeatAccent =
    config.beatSyncAccents &&
    envelope.beatTimes.some((b) => t >= b - 0.05 && t <= b + 0.18);

  // 3. Compute Adaptive Music Gain
  const duckDepth = Math.max(0, Math.min(0.9, config.duckDepth));
  const duckFactor = 1 - voiceActivity * duckDepth;
  const bloomBoost = isPauseBloom ? 1 + Math.max(0, Math.min(0.45, config.pauseBloom)) : 1;
  const beatBump = isBeatAccent ? 1.07 : 1;

  const rawReactiveGain = Math.min(1, baseVol * duckFactor * bloomBoost * beatBump) * fadeMult;
  const targetGain = Number(Math.max(0, Math.min(1, rawReactiveGain)).toFixed(4));

  const ratioVsBase = baseVol > 0.001 ? Math.max(0.05, (targetGain / baseVol) / Math.max(0.05, fadeMult)) : 1;
  const duckReductionDb = Number((20 * Math.log10(ratioVsBase)).toFixed(1));

  // 4. Vocal-Pocket Spectral EQ Carve at 2.2 kHz (0 dB in pause, up to vocalPocketDb during speech)
  const maxPocketCut = Math.min(0, Math.max(-12, config.vocalPocketDb));
  const vocalPocketCutDb = Number((maxPocketCut * Math.pow(voiceActivity, 0.85)).toFixed(1));

  // 5. Adaptive Lowpass Tone Warmth (intimate warm bed under narration, crystal bright in pauses)
  const lowpassHz = Math.round(14800 - voiceActivity * 11200 + (isPauseBloom ? 800 : 0));

  // 6. 4-Stem Adaptive Arrangement Mixing
  const bass = Number(Math.min(1, 0.72 + (1 - voiceActivity) * 0.2 + (isBeatAccent ? 0.12 : 0)).toFixed(3));
  const pad = Number(Math.min(1, 0.42 + (1 - voiceActivity) * 0.48 + (isPauseBloom ? 0.12 : 0)).toFixed(3));
  const melody = config.stemShedding
    ? Number(Math.max(0.08, Math.min(1, 1 - voiceActivity * 0.88 + (isPauseBloom ? 0.14 : 0))).toFixed(3))
    : Number(Math.max(0.38, 1 - voiceActivity * 0.42).toFixed(3));
  const percussion = Number(
    Math.min(
      1,
      0.34 + (1 - voiceActivity) * 0.36 + (isBeatAccent ? 0.35 : 0)
    ).toFixed(3)
  );

  let phase: VoxScorePhase = 'steady';
  if (fadeMult < 0.88) {
    phase = 'fade';
  } else if (isBeatAccent && voiceActivity < 0.72) {
    phase = 'beat-accent';
  } else if (voiceActivity >= 0.25) {
    phase = 'speech-duck';
  } else if (isPauseBloom) {
    phase = 'pause-bloom';
  }

  return {
    timeSec: t,
    voiceActivity: Number(voiceActivity.toFixed(3)),
    isPauseBloom,
    isBeatAccent,
    targetGain: config.narrativeContinuity && config.source === 'library' ? targetGain * musicContinuityGain(envelope.musicDirection,t) : targetGain,
    duckReductionDb,
    vocalPocketCutDb,
    lowpassHz: Math.max(2200, Math.min(16000, lowpassHz)),
    stems: { bass, pad, melody, percussion },
    phase,
  };
}

export interface VoxScoreCurvePoint {
  timeSec: number;
  voiceEnergy: number;
  musicGain: number;
  vocalPocketDb: number;
  phase: VoxScorePhase;
}

/**
 * Generates the complete timeline automation curve for the interactive Dual Voice-vs-Music Visualizer.
 */
export function computeVoxScoreTimelineCurve(
  config: BackgroundMusicConfig,
  voiceover: VoiceoverTrackMeta | null | undefined,
  scenes: Scene[],
  sampleCount = 64
): {
  envelope: VoiceEnvelopeData;
  points: VoxScoreCurvePoint[];
} {
  const count = boundedEnvelopeCount(sampleCount);
  const totalDuration = Math.max(1, getTotalDuration(scenes));
  const envelope = extractVoiceEnvelopeCurve(voiceover, scenes, count);
  const points: VoxScoreCurvePoint[] = [];

  for (let i = 0; i < count; i++) {
    const timeSec = (i / Math.max(1, count - 1)) * totalDuration;
    const reaction = computeVoxScoreReactionAtTime({
      config,
      envelope,
      timeSec,
      totalDurationSec: totalDuration,
    });
    points.push({
      timeSec: Number(timeSec.toFixed(2)),
      voiceEnergy: envelope.samples[i] ?? 0,
      musicGain: reaction.targetGain,
      vocalPocketDb: reaction.vocalPocketCutDb,
      phase: reaction.phase,
    });
  }

  return { envelope, points };
}

/**
 * Real-time Web Audio Multi-Stem Adaptive Music & Custom-File Reactive DSP Engine.
 * Signal Graph:
 *   [4-Stem Synth Bus OR Custom <audio> Track]
 *     -> Lowpass Tone Filter (2.4 kHz - 15 kHz)
 *     -> Vocal-Pocket Peaking EQ (2.2 kHz, Q 1.4, 0 to -12 dB)
 *     -> Master Reactive Gain
 *     -> Soft Dynamics Compressor -> Destination
 */
export class VoxScoreAudioEngine {
  constructor(private readonly exportContext?: AudioContext | OfflineAudioContext, private readonly output?: AudioNode) {}
  private ctx: AudioContext | OfflineAudioContext | null = null;
  private busInput: GainNode | null = null;
  private toneFilter: BiquadFilterNode | null = null;
  private vocalPocketFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private clockStep: ((time?: number) => void) | null = null;
  private clockStepSeconds = 0;
  private lastClockStep = -1;
  private libraryBus: GainNode | null = null;
  private synthTimer: number | null = null;
  private step = 0;
  private activeMode: 'none' | 'library' | 'custom' = 'none';
  private activeTrack: AudioTrack | null = null;

  private customAudioEl: HTMLAudioElement | null = null;
  private customSourceNode: MediaElementAudioSourceNode | null = null;
  private customUrl: string | null = null;

  private currentReaction: VoxScoreReactionState = {
    timeSec: 0,
    voiceActivity: 0,
    isPauseBloom: false,
    isBeatAccent: false,
    targetGain: 0.65,
    duckReductionDb: 0,
    vocalPocketCutDb: 0,
    lowpassHz: 14000,
    stems: { bass: 0.85, pad: 0.78, melody: 0.82, percussion: 0.72 },
    phase: 'steady',
  };

  private ensureGraph(): AudioContext | OfflineAudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = this.exportContext ?? new AudioCtx();
      this.busInput = this.ctx.createGain();
      this.busInput.gain.value = 1;

      this.toneFilter = this.ctx.createBiquadFilter();
      this.toneFilter.type = 'lowpass';
      this.toneFilter.frequency.value = 14000;
      this.toneFilter.Q.value = 0.7;

      // Surgical 2.2 kHz human speech presence band carve
      this.vocalPocketFilter = this.ctx.createBiquadFilter();
      this.vocalPocketFilter.type = 'peaking';
      this.vocalPocketFilter.frequency.value = 2200;
      this.vocalPocketFilter.Q.value = 1.4;
      this.vocalPocketFilter.gain.value = 0;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.4;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 3;

      this.busInput.connect(this.toneFilter);
      this.toneFilter.connect(this.vocalPocketFilter);
      this.vocalPocketFilter.connect(this.masterGain);
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.output ?? this.ctx.destination);
    }

    if (this.ctx instanceof AudioCtx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public startLibraryTrack(
    track: AudioTrack,
    initialReaction?: VoxScoreReactionState,
    startTimeSec = 0,
    offline?: { duration: number; reaction: (time: number) => VoxScoreReactionState; offset?: number },
    projectClock = false
  ): void {
    this.stop();
    const ctx = this.ensureGraph();
    if (!ctx || !this.busInput) return;

    this.activeMode = 'library';
    this.activeTrack = track;
    this.step = Math.floor(startTimeSec / Math.max(0.15, 30 / track.bpm));

    if (initialReaction) {
      this.updateReaction(initialReaction, true);
    }

    // 8th-note studio pulse derived from track BPM
    const stepMs = Math.max(150, Math.round((60 / track.bpm) * 500));

    if (projectClock) { this.libraryBus = ctx.createGain(); this.libraryBus.connect(this.busInput); }
    const playStep = (scheduledTime?: number) => {
      if (!this.ctx || !this.busInput || this.activeMode !== 'library' || !this.activeTrack) return;
      const now = scheduledTime ?? this.ctx.currentTime;
      const dur = stepMs / 1000;
      const notes = this.activeTrack.notes;
      const noteFreq = notes[this.step % notes.length];
      const rootFreq = notes[0];
      const stems = this.currentReaction.stems;
      const stepIdx = this.step;
      this.step += 1;

      // STEM 1: Warm Sub-Bass Pulse (every 2 steps, keeps emotional weight under narration)
      if (stepIdx % 2 === 0 && stems.bass > 0.05) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(rootFreq * 0.5, now);
        const peak = 0.22 * stems.bass;
        g.gain.setValueAtTime(0.0008, now);
        g.gain.linearRampToValueAtTime(peak, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0008, now + dur * 1.8);
        osc.connect(g);
        g.connect(this.libraryBus ?? this.busInput);
        osc.start(now);
        osc.stop(now + dur * 1.85);
      }

      // STEM 2: Lush Harmony Pad Chord (every 4 steps, blooms in breath pauses)
      if (stepIdx % 4 === 0 && stems.pad > 0.05) {
        const chordRatios = [1, 1.25, 1.5];
        chordRatios.forEach((ratio, idx) => {
          if (!this.ctx || !this.busInput) return;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(rootFreq * ratio, now);
          osc.detune.setValueAtTime((idx - 1) * 5, now);
          const peak = 0.065 * stems.pad;
          g.gain.setValueAtTime(0.0006, now);
          g.gain.linearRampToValueAtTime(peak, now + dur * 0.6);
          g.gain.exponentialRampToValueAtTime(0.0006, now + dur * 3.8);
          osc.connect(g);
          g.connect(this.libraryBus ?? this.busInput);
          osc.start(now);
          osc.stop(now + dur * 3.9);
        });
      }

      // STEM 3: Melodic Pluck (dynamically sheds back during dense speech!)
      if (stems.melody > 0.14) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(noteFreq, now);
        const peak = 0.14 * stems.melody;
        g.gain.setValueAtTime(0.0008, now);
        g.gain.exponentialRampToValueAtTime(Math.max(0.002, peak), now + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0006, now + dur * 0.88);
        osc.connect(g);
        g.connect(this.libraryBus ?? this.busInput);
        osc.start(now);
        osc.stop(now + dur * 0.92);
      }

      // STEM 4: Tactile Percussion / Beat-Sync Accent
      if (stems.percussion > 0.12 && (stepIdx % 2 === 1 || this.currentReaction.isBeatAccent)) {
        const kick = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        kick.type = 'sine';
        const isAccent = this.currentReaction.isBeatAccent;
        kick.frequency.setValueAtTime(isAccent ? 150 : 115, now);
        kick.frequency.exponentialRampToValueAtTime(42, now + 0.09);
        const peak = (isAccent ? 0.18 : 0.09) * stems.percussion;
        kg.gain.setValueAtTime(Math.max(0.002, peak), now);
        kg.gain.exponentialRampToValueAtTime(0.0006, now + 0.11);
        kick.connect(kg);
        kg.connect(this.libraryBus ?? this.busInput);
        kick.start(now);
        kick.stop(now + 0.12);
      }
    };

    if (offline) {
      const offset = offline.offset ?? 0;
      const stepSec = stepMs / 1000;
      const first = Math.ceil(offset / stepSec - 1e-9);
      this.step = first;
      for (let i = first; i * stepSec < offset + offline.duration; i++) {
        const t = i * stepSec;
        this.currentReaction = offline.reaction(t);
        playStep(Math.max(0,t-offset));
      }
    } else if (projectClock) {
      this.clockStep = playStep; this.clockStepSeconds = stepMs / 1000; this.lastClockStep = -1;
    } else {
      playStep();
      this.synthTimer = window.setInterval(() => playStep(), stepMs);
    }
  }

  public startBuffer(buffer: AudioBuffer, reaction: VoxScoreReactionState, offset = 0): AudioBufferSourceNode {
    this.stop();
    const ctx = this.ensureGraph();
    if (!ctx || !this.busInput) throw new Error('Music audio graph unavailable');
    this.activeMode = 'custom';
    this.updateReaction(reaction, true);
    const source = ctx.createBufferSource();
    source.buffer = buffer; source.loop = true; source.connect(this.busInput); source.start(0,offset % buffer.duration);
    return source;
  }

  public startCustomAudio(
    url: string,
    startTimeSec = 0,
    initialReaction?: VoxScoreReactionState
  ): void {
    this.stop();
    const ctx = this.ensureGraph();
    if (!ctx || !this.busInput) return;

    if (!('createMediaElementSource' in ctx)) throw new Error('Live music requires a real-time audio context');
    this.activeMode = 'custom';
    if (!this.customAudioEl || this.customUrl !== url) {
      if (this.customAudioEl) {
        this.customAudioEl.pause();
      }
      const el = new Audio(url);
      el.crossOrigin = 'anonymous';
      el.loop = true;
      el.preload = 'auto';
      this.customAudioEl = el;
      this.customUrl = url;
      try {
        this.customSourceNode = ctx.createMediaElementSource(el);
        this.customSourceNode.connect(this.busInput);
      } catch {
        // Fallback if browser restricts MediaElementSource
      }
    }

    if (initialReaction) {
      this.updateReaction(initialReaction, true);
    }

    if (this.customAudioEl) {
      try {
        const dur = this.customAudioEl.duration;
        this.customAudioEl.currentTime =
          Number.isFinite(dur) && dur > 0 ? startTimeSec % dur : Math.max(0, startTimeSec);
      } catch {
        // Ignore seek before metadata ready
      }
      void this.customAudioEl.play().catch(() => {});
    }
  }

  /**
   * Smoothly modulates master gain, 2.2 kHz vocal-pocket EQ cut, and lowpass filter
   * in real time with zero audio clicks.
   */
  public updateReaction(reaction: VoxScoreReactionState, immediate = false, scheduledTime?: number): void {
    this.currentReaction = reaction;
    if (!this.ctx || !this.masterGain || !this.vocalPocketFilter || !this.toneFilter) return;

    const now = scheduledTime ?? this.ctx.currentTime;
    const tc = immediate ? 0.015 : reaction.phase === 'speech-duck' ? 0.045 : 0.12;
    const gainValue =
      this.activeMode === 'custom'
        ? (Number.isFinite(reaction.targetGain)?Math.max(0,Math.min(1,reaction.targetGain)):0)
        : (Number.isFinite(reaction.targetGain)?Math.max(0,Math.min(1,reaction.targetGain))*0.62:0);

    this.masterGain.gain.setTargetAtTime(gainValue, now, tc);
    this.vocalPocketFilter.gain.setTargetAtTime(reaction.vocalPocketCutDb, now, tc);
    this.vocalPocketFilter.frequency.setTargetAtTime(reaction.pocketFrequencyHz??2200,now,tc);
    this.vocalPocketFilter.Q.setTargetAtTime(reaction.pocketQ??1.4,now,tc);
    this.toneFilter.frequency.setTargetAtTime(reaction.lowpassHz, now, tc);
  }

  /** Editor transport only; audition and offline synthesis retain their existing paths. */
  public syncProjectTime(time: number): void {
    if (this.clockStep && this.clockStepSeconds > 0) {
      const step = Math.floor(time / this.clockStepSeconds);
      if (step !== this.lastClockStep) { this.step = step; this.lastClockStep = step; this.clockStep(); }
    }
    const el = this.customAudioEl;
    if (this.activeMode !== 'custom' || !el || !Number.isFinite(el.duration) || el.duration <= 0 || el.seeking) return;
    const target = time % el.duration;
    const drift = loopDrift(el.currentTime, target, el.duration);
    if (Math.abs(drift) > .08) { try { el.currentTime = target; } catch { return; } el.playbackRate = 1; }
    else el.playbackRate = Math.abs(drift) > .02 ? Math.max(.97, Math.min(1.03, 1 + drift * .4)) : 1;
  }

  public stop(): void {
    this.clockStep = null;
    this.libraryBus?.disconnect(); this.libraryBus = null;
    if (this.customAudioEl) this.customAudioEl.playbackRate = 1;
    if (this.synthTimer !== null) {
      window.clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    if (this.customAudioEl) {
      this.customAudioEl.pause();
    }
    this.activeMode = 'none';
    this.activeTrack = null;
  }
}

export const voxScoreEngine = new VoxScoreAudioEngine();
