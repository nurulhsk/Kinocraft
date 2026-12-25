import { sampleNarrationPeak, boundedEnvelopeCount, validEnvelopeMarkers } from './narrationEnvelope';
import {planMusicContinuity,musicContinuityGain,type MusicDirectionPoint} from './pulseMusicContinuity';
import {bgmBedWeightsAt,royaltyPreviewFallbackTrackId,type BgmSectionBed} from './pulseBgmSections';
import {AUDIO_TRACKS} from '../data/library';
import { sceneDurationSec } from './subtitles';
import type {
  AudioTrack,
  BackgroundMusicConfig,
  Scene,
  VoiceoverTrackMeta,
  VoxScoreProfileId,
} from '../types/studio';
import { getTotalDuration } from './timeline';

export interface BedLoopIteration {
  /** Seconds from playback start when this iteration begins. */
  startAt: number;
  /** Buffer position this iteration starts from. */
  bufferOffset: number;
  /** Equal-power fade-in already in progress / to run, seconds. */
  fadeInSec: number;
  /** Fade-in curve position at startAt, 0..1 (chunk restarts). */
  fadeInFrom: number;
  /** Equal-power fade-out at the iteration tail, seconds. */
  fadeOutSec: number;
  fadeOutFrom: number;
}

/**
 * Loop plan for a music bed: iterations overlap by one fade so the
 * tail crossfades into the head (equal power) instead of the hard
 * wrap of source.loop, which audibly cuts beds whose ends do not
 * match. Period is duration-fade, so phase is offset mod period and
 * offline export chunks restarting at `offset` land on the same
 * musical position as one continuous render — including mid-fade,
 * where the previous iteration's tail is still sounding.
 */
export function bedLoopPlan(
  bufferDuration: number,
  offset: number,
  horizonSec: number,
): { fadeSec: number; periodSec: number; iterations: BedLoopIteration[] } {
  const duration = Math.max(0.1, bufferDuration);
  const fadeSec = Math.min(2, duration / 4);
  const periodSec = duration - fadeSec;
  const phase = ((offset % periodSec) + periodSec) % periodSec;
  const iterations: BedLoopIteration[] = [];
  // Previous iteration tail still crossfading at the start point —
  // only once a full cycle has elapsed. At the video start there is
  // no previous tail to crossfade from, so the first head plays at
  // full loop gain: the reaction's own fadeInSec owns the intro.
  // Fading the loop in too double-faded the bed (reaction 0.8s x
  // loop 2s sine) and BGM was near-silent for the first second —
  // Alisha hears "no background music" (2026-12-24).
  if (phase < fadeSec && offset >= periodSec) {
    iterations.push({
      startAt: 0,
      bufferOffset: periodSec + phase,
      fadeInSec: 0,
      fadeInFrom: 1,
      fadeOutSec: fadeSec - phase,
      fadeOutFrom: phase / fadeSec,
    });
  }
  for (let startAt = -phase; startAt < horizonSec; startAt += periodSec) {
    const bufferOffset = startAt < 0 ? phase : 0;
    const fadeInElapsed = startAt < 0 ? Math.min(phase, fadeSec) : 0;
    // First-ever iteration (chunk restart inside cycle 0 included):
    // no tail precedes it, so no loop fade-in — see above.
    const firstEver = offset < periodSec && startAt === -phase;
    iterations.push({
      startAt: Math.max(0, startAt),
      bufferOffset,
      fadeInSec: firstEver ? 0 : fadeSec - fadeInElapsed,
      fadeInFrom: firstEver ? 1 : fadeInElapsed / fadeSec,
      fadeOutSec: fadeSec,
      fadeOutFrom: 0,
    });
  }
  return { fadeSec, periodSec, iterations };
}

/** Equal-power gain at fade position x (0..1). */
export function bedLoopFadeGain(kind: 'in' | 'out', x: number): number {
  const clamped = Math.max(0, Math.min(1, x));
  return kind === 'in'
    ? Math.sin((clamped * Math.PI) / 2)
    : Math.cos((clamped * Math.PI) / 2);
}

export interface PreviewBedVoice {
  /** Alternating element slot; head and tail never share one. */
  slot: 0 | 1;
  /** Buffer position this voice should be at, seconds. */
  positionSec: number;
  /** Equal-power loop gain, before section weight. */
  gain: number;
}

/**
 * Preview twin of bedLoopPlan: which voices sound at project time t
 * in a continuous render from 0. Two media elements alternate per
 * iteration so the tail crossfades into the head exactly as export
 * does — preview no longer hard-wraps (audible cut) nor drifts from
 * export's musical position (period is duration-fade, not duration).
 */
export function previewBedLoopVoices(durationSec: number, projectTimeSec: number): PreviewBedVoice[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return [];
  const duration = Math.max(0.1, durationSec);
  const fadeSec = Math.min(2, duration / 4);
  const periodSec = duration - fadeSec;
  const t = Math.max(0, Number.isFinite(projectTimeSec) ? projectTimeSec : 0);
  const iteration = Math.floor(t / periodSec);
  const phase = t - iteration * periodSec;
  const slot = (iteration % 2) as 0 | 1;
  if (phase >= fadeSec) return [{ slot, positionSec: phase, gain: 1 }];
  const x = phase / fadeSec;
  const voices: PreviewBedVoice[] = [
    // Iteration 0 has no tail to crossfade from: full loop gain,
    // the reaction fade owns the intro (export parity, bedLoopPlan).
    { slot, positionSec: phase, gain: iteration === 0 ? 1 : bedLoopFadeGain('in', x) },
  ];
  if (iteration > 0) {
    voices.push({
      slot: (1 - slot) as 0 | 1,
      positionSec: periodSec + phase,
      gain: bedLoopFadeGain('out', x),
    });
  }
  return voices;
}

/**
 * Bed element for createMediaElementSource. crossOrigin MUST be set
 * before src: `new Audio(url)` starts a no-CORS load, and a
 * cross-origin bed (Wikimedia royalty-free) loaded that way is
 * origin-tainted, so the media-element source outputs pure silence
 * — element playing, gain up, nothing heard (Alisha 2026-12-24:
 * no background music in preview). Setting the attribute after
 * construction does not re-fetch with CORS.
 */
export function createBedAudioElement(
  url: string,
  make: () => HTMLAudioElement = () => new Audio(),
): HTMLAudioElement {
  const el = make();
  el.crossOrigin = 'anonymous';
  el.loop = false; // loop is the crossfade plan, not a hard wrap
  el.preload = 'auto';
  el.src = url;
  return el;
}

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
  const timelineDuration = Math.max(1, getTotalDuration(scenes));
  // Resolution must follow duration, not a fixed 96 samples for the
  // whole video: at 10 minutes that is one sample per 6.3s, so a
  // real 1.2s breath pause never appears in the envelope at all —
  // ducking lookahead (<=0.4s) and pause bloom were blind on any
  // long video, preview and export alike. ~8 samples/sec keeps a
  // >=0.5s pause visible and lookahead honest; the requested count
  // stays a floor, and the 16384 cap still gives <=0.23s spacing
  // on a full hour.
  const count = boundedEnvelopeCount(
    Math.max(boundedEnvelopeCount(sampleCount), Math.ceil(timelineDuration * 8) + 1)
  );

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

  // Samples walk the timeline monotonically, so a span pointer
  // replaces a per-sample scan (16384 samples x ~1000 scenes on a
  // long video). Boundary rule unchanged: the earlier span wins.
  let spanIdx = 0;
  for (let i = 0; i < count; i++) {
    const timeSec = (i / Math.max(1, count - 1)) * timelineDuration;
    while (spanIdx < sceneSpans.length - 1 && timeSec > sceneSpans[spanIdx].end) spanIdx++;
    const candidate = sceneSpans[spanIdx];
    const span = candidate && timeSec >= candidate.start && timeSec <= candidate.end ? candidate : undefined;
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
  sectionBeds?: BgmSectionBed[];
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
    targetGain: config.narrativeContinuity ? targetGain * musicContinuityGain(envelope.musicDirection,t) : targetGain,
    duckReductionDb,
    vocalPocketCutDb,
    lowpassHz: Math.max(2200, Math.min(16000, lowpassHz)),
    stems: { bass, pad, melody, percussion },
    phase,
    ...(config.narrativeContinuity&&config.sectionBeds?.length?{sectionBeds:config.sectionBeds as BgmSectionBed[]}:{}),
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
  private projectTime = 0;
  private clockStepSeconds = 0;
  private lastClockStep = -1;
  private libraryBus: GainNode | null = null;
  private synthTimer: number | null = null;
  private step = 0;
  private activeMode: 'none' | 'library' | 'custom' = 'none';
  private activeTrack: AudioTrack | null = null;

  private customUrl: string | null = null;
  // Preview beds (primary custom + section royalty): two alternating
  // elements per url so the loop tail crossfades into the head with
  // export's period/gains (previewBedLoopVoices), weighted by section.
  private bedVoices = new Map<string, {
    voices: { el: HTMLAudioElement; gain: GainNode }[];
    weight: number;
  }>();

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
      this.masterGain.gain.value = 0; // start muted until the first evaluated reaction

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
    const playStep = (scheduledTime?: number, projectTime?: number) => {
      if (!this.ctx || !this.busInput || this.activeMode !== 'library' || !this.activeTrack) return;
      const now = scheduledTime ?? this.ctx.currentTime;
      const dur = stepMs / 1000;
      const stems = this.currentReaction.stems;
      const stepIdx = this.step;
      this.step += 1;
      // Section-wise beds: crossfade between emotion beds at section
      // boundaries; one bed elsewhere. No section plan = active track.
      const weights = bgmBedWeightsAt(this.currentReaction.sectionBeds, projectTime ?? this.projectTime);
      const beds = weights.length
        ? weights.map(w => ({ track: AUDIO_TRACKS.find(t => t.id === w.trackId) ?? this.activeTrack!, weight: w.weight }))
        : [{ track: this.activeTrack, weight: 1 }];
      for (const bed of beds) {
      const notes = bed.track.notes;
      const noteFreq = notes[stepIdx % notes.length];
      const rootFreq = notes[0];
      const bedWeight = bed.weight;

      // STEM 1: Warm Sub-Bass Pulse (every 2 steps, keeps emotional weight under narration)
      if (stepIdx % 2 === 0 && stems.bass > 0.05) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(rootFreq * 0.5, now);
        const peak = 0.22 * stems.bass * bedWeight;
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
          const peak = 0.065 * stems.pad * bedWeight;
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
        const peak = 0.14 * stems.melody * bedWeight;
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
        const peak = (isAccent ? 0.18 : 0.09) * stems.percussion * bedWeight;
        kg.gain.setValueAtTime(Math.max(0.002, peak), now);
        kg.gain.exponentialRampToValueAtTime(0.0006, now + 0.11);
        kick.connect(kg);
        kg.connect(this.libraryBus ?? this.busInput);
        kick.start(now);
        kick.stop(now + 0.12);
      }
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
        playStep(Math.max(0,t-offset),t);
      }
    } else if (projectClock) {
      this.clockStep = playStep; this.clockStepSeconds = stepMs / 1000; this.lastClockStep = -1;
    } else {
      playStep();
      this.synthTimer = window.setInterval(() => playStep(), stepMs);
    }
  }

  private bufferSources: AudioBufferSourceNode[] = [];

  public startBuffer(buffer: AudioBuffer, reaction: VoxScoreReactionState, offset = 0, horizonSec = 7200): AudioBufferSourceNode {
    this.stop();
    const ctx = this.ensureGraph();
    if (!ctx || !this.busInput) throw new Error('Music audio graph unavailable');
    this.activeMode = 'custom';
    this.updateReaction(reaction, true);
    // Crossfaded loop iterations instead of source.loop's hard wrap:
    // a bed whose head/tail do not match no longer cuts at the loop.
    const plan = bedLoopPlan(buffer.duration, offset, Math.max(1, horizonSec));
    const now = ctx.currentTime;
    let first: AudioBufferSourceNode | null = null;
    for (const iteration of plan.iterations) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      const startAt = now + iteration.startAt;
      const remaining = buffer.duration - iteration.bufferOffset;
      const fadeCurve = (kind: 'in' | 'out', from: number) => {
        const points = new Float32Array(33);
        for (let i = 0; i < points.length; i++) {
          points[i] = bedLoopFadeGain(kind, from + (1 - from) * (i / (points.length - 1)));
        }
        return points;
      };
      if (iteration.fadeInSec > 0) {
        gain.gain.setValueCurveAtTime(fadeCurve('in', iteration.fadeInFrom), startAt, iteration.fadeInSec);
      } else if (iteration.fadeOutFrom > 0) {
        gain.gain.value = bedLoopFadeGain('out', iteration.fadeOutFrom);
      }
      if (iteration.fadeOutSec > 0) {
        const fadeOutStart = startAt + Math.max(0, remaining - iteration.fadeOutSec);
        gain.gain.setValueCurveAtTime(
          fadeCurve('out', iteration.fadeOutFrom),
          fadeOutStart,
          iteration.fadeOutSec,
        );
      }
      source.connect(gain);
      gain.connect(this.busInput);
      source.start(startAt, iteration.bufferOffset);
      source.stop(startAt + remaining + 0.05);
      this.bufferSources.push(source);
      first ??= source;
    }
    return first!;
  }

  /**
   * Royalty bed unreachable in preview (offline/hotlink): carry the
   * video on the procedural section beds, exactly as export does,
   * instead of silent BGM. A user's own custom music never swaps.
   * Project-clock mode: syncProjectTime keeps driving the steps.
   */
  private royaltyPreviewFallback(url: string): void {
    if (this.activeMode !== 'custom') return;
    const trackId = royaltyPreviewFallbackTrackId(url, this.currentReaction.sectionBeds);
    const track = trackId ? AUDIO_TRACKS.find(t => t.id === trackId) : undefined;
    if (!track) return;
    console.warn('Royalty-free BGM unavailable in preview, procedural beds used', url);
    this.startLibraryTrack(track, this.currentReaction, this.projectTime, undefined, true);
  }

  /** Two alternating preview elements for a bed url, created once. */
  private ensureBedVoices(url: string) {
    let entry = this.bedVoices.get(url);
    if (entry || !this.ctx || !this.busInput || !('createMediaElementSource' in this.ctx)) return entry;
    const voices: { el: HTMLAudioElement; gain: GainNode }[] = [];
    for (let i = 0; i < 2; i++) {
      const el = createBedAudioElement(url);
      el.addEventListener('error', () => {
        // Only a sounding bed's failure swaps to procedural; a muted
        // section bed erroring on preload must not kill the primary.
        if ((this.bedVoices.get(url)?.weight ?? 0) > 0.03) this.royaltyPreviewFallback(url);
      });
      try {
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        this.ctx.createMediaElementSource(el).connect(gain);
        gain.connect(this.busInput);
        voices.push({ el, gain });
      } catch { /* element stays silent; other voice may carry */ }
    }
    if (!voices.length) return undefined;
    entry = { voices, weight: 0 };
    this.bedVoices.set(url, entry);
    return entry;
  }

  /** Section weights wanted now: plan weights, else primary at 1. */
  private wantedBedWeights(): Map<string, number> {
    const wanted = new Map<string, number>();
    const beds = this.currentReaction.sectionBeds;
    if (beds?.some(s => s.url)) {
      for (const w of bgmBedWeightsAt(beds, this.projectTime)) {
        if (w.url) wanted.set(w.url, (wanted.get(w.url) ?? 0) + w.weight);
      }
    } else if (this.customUrl) {
      wanted.set(this.customUrl, 1);
    }
    return wanted;
  }

  /** Drive one bed's voices to export-parity position/gain at time. */
  private driveBed(url: string, timeSec: number, weight: number): void {
    const entry = this.ensureBedVoices(url);
    if (!entry || !this.ctx) return;
    entry.weight = weight;
    const now = this.ctx.currentTime;
    if (weight <= 0.03) {
      for (const voice of entry.voices) {
        voice.gain.gain.setTargetAtTime(0, now, 0.03);
        if (!voice.el.paused) voice.el.pause();
      }
      return;
    }
    // A reused element that already errored never fires 'error' again.
    if (entry.voices.some(v => v.el.error)) { this.royaltyPreviewFallback(url); return; }
    const duration = entry.voices[0].el.duration;
    const planned = previewBedLoopVoices(duration, timeSec);
    for (let slot = 0; slot < entry.voices.length; slot++) {
      const voice = entry.voices[slot];
      // Metadata not ready: first voice carries at weight until the
      // next drive can place both voices on the plan.
      const plan = planned.find(v => v.slot === slot)
        ?? (!planned.length && slot === 0 ? { positionSec: timeSec, gain: 1 } : undefined);
      if (!plan) {
        voice.gain.gain.setTargetAtTime(0, now, 0.03);
        if (!voice.el.paused) voice.el.pause();
        continue;
      }
      voice.gain.gain.setTargetAtTime(weight * plan.gain, now, 0.015);
      const drift = voice.el.currentTime - plan.positionSec;
      if (voice.el.paused || Math.abs(drift) > 0.08) {
        try { voice.el.currentTime = plan.positionSec; } catch { /* metadata not ready */ }
        voice.el.playbackRate = 1;
      } else {
        voice.el.playbackRate = Math.abs(drift) > 0.02
          ? Math.max(0.97, Math.min(1.03, 1 - drift * 0.4)) : 1;
      }
      if (voice.el.paused) void voice.el.play().catch(() => {});
    }
  }

  private driveAllBeds(timeSec: number): void {
    if (this.exportContext || this.activeMode !== 'custom') return;
    const wanted = this.wantedBedWeights();
    for (const url of wanted.keys()) this.ensureBedVoices(url);
    for (const url of this.bedVoices.keys()) {
      this.driveBed(url, timeSec, wanted.get(url) ?? 0);
      if (this.activeMode !== 'custom') return; // fallback swapped mode
    }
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
    this.customUrl = url;
    this.projectTime = startTimeSec;
    this.ensureBedVoices(url);
    if (initialReaction) this.updateReaction(initialReaction, true);
    this.projectTime = startTimeSec;
    this.driveAllBeds(startTimeSec);
  }

  /**
   * Smoothly modulates master gain, 2.2 kHz vocal-pocket EQ cut, and lowpass filter
   * in real time with zero audio clicks.
   */
  public updateReaction(reaction: VoxScoreReactionState, immediate = false, scheduledTime?: number): void {
    this.currentReaction = reaction;
    if (!this.ctx || !this.masterGain || !this.vocalPocketFilter || !this.toneFilter) return;

    const now = scheduledTime ?? this.ctx.currentTime;
    const tc = reaction.phase === 'speech-duck' ? 0.025 : 0.12;
    const gainValue =
      this.activeMode === 'custom'
        ? (Number.isFinite(reaction.targetGain)?Math.max(0,Math.min(1,reaction.targetGain)):0)
        : (Number.isFinite(reaction.targetGain)?Math.max(0,Math.min(1,reaction.targetGain))*0.62:0);

    // Preview beds: section weights + loop crossfade exactly as
    // export. Export engines (exportContext set) render buffers and
    // must never spawn media elements alongside them.
    if (!this.exportContext && this.activeMode === 'custom') {
      this.projectTime = reaction.timeSec;
      this.driveAllBeds(reaction.timeSec);
    }

    if(immediate)this.masterGain.gain.setValueAtTime(gainValue,now);
    else this.masterGain.gain.setTargetAtTime(gainValue, now, tc);
    this.vocalPocketFilter.gain.setTargetAtTime(reaction.vocalPocketCutDb, now, tc);
    this.vocalPocketFilter.frequency.setTargetAtTime(reaction.pocketFrequencyHz??2200,now,tc);
    this.vocalPocketFilter.Q.setTargetAtTime(reaction.pocketQ??1.4,now,tc);
    this.toneFilter.frequency.setTargetAtTime(reaction.lowpassHz, now, tc);
  }

  /** Editor transport only; audition and offline synthesis retain their existing paths. */
  public syncProjectTime(time: number): void {
    this.projectTime = time;
    if (this.clockStep && this.clockStepSeconds > 0) {
      const step = Math.floor(time / this.clockStepSeconds);
      if (step !== this.lastClockStep) { this.step = step; this.lastClockStep = step; this.clockStep(); }
    }
    this.driveAllBeds(time);
  }

  public stop(): void {
    for (const source of this.bufferSources) {
      try { source.stop(); } catch { /* already ended */ }
      source.disconnect();
    }
    this.bufferSources = [];
    this.clockStep = null;
    this.libraryBus?.disconnect(); this.libraryBus = null;
    if (this.synthTimer !== null) {
      window.clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    for (const entry of this.bedVoices.values()) {
      entry.weight = 0;
      for (const voice of entry.voices) {
        voice.el.playbackRate = 1;
        voice.el.pause();
      }
    }
    this.activeMode = 'none';
    this.activeTrack = null;
  }
}

export const voxScoreEngine = new VoxScoreAudioEngine();
