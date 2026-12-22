/**
 * audioDynamics — professional dynamics / EQ decision intelligence.
 *
 * Pure, deterministic decision functions for the audio engine: given measured
 * narration statistics and mix intent, decide the voice chain (high-pass,
 * presence EQ, de-esser, compressor, limiter), the EQ "pocket" carved out of
 * music/foley so speech stays intelligible, a sidechain ducking gain envelope,
 * and transition crossfade behaviour.
 *
 * These functions only *decide* parameters; rendering/playback engines apply
 * them. No external dependencies, no I/O, no randomness: identical inputs
 * always produce identical decisions, and every output is clamped to a sane,
 * bounded professional range (see AUDIO_DYNAMICS_BOUNDS) even for malformed
 * input, so a bad measurement can never produce a destructive setting.
 */

/* ------------------------------------------------------------------ helpers */

const clamp = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;

const unit = (v: number | undefined, fallback: number): number =>
  v === undefined || !Number.isFinite(v) ? fallback : Math.min(1, Math.max(0, v));

const round = (v: number, places = 2): number => {
  const f = 10 ** places;
  const r = Math.round(v * f) / f;
  return r === 0 ? 0 : r; // never hand back -0
};

/** Convert a gain in decibels to a linear amplitude multiplier. */
export function gainDbToLinear(db: number): number {
  return Number.isFinite(db) ? 10 ** (db / 20) : 1;
}

/** Hard output bounds every decision in this module respects. */
export const AUDIO_DYNAMICS_BOUNDS = {
  highPassHz: [60, 160],
  presenceHz: [2_800, 5_600],
  presenceGainDb: [-2, 5],
  deEssHz: [5_000, 9_000],
  deEssThresholdDb: [-32, -6],
  deEssMaxReductionDb: [0, 9],
  compressorThresholdDb: [-34, -10],
  compressorRatio: [1.5, 8],
  compressorAttackMs: [2, 30],
  compressorReleaseMs: [80, 500],
  compressorKneeDb: [0, 24],
  makeupGainDb: [0, 14],
  limiterCeilingDbfs: [-3, -0.3],
  pocketGainDb: [-10, 0],
  pocketHz: [1_200, 5_000],
  pocketQ: [0.5, 2],
  duckDepthDb: [0, 18],
  transitionLevelDb: [-32, -8],
} as const;

/* ------------------------------------------------------------- voice chain */

export interface NarrationStats {
  /** Highest narration peak, dBFS (<= 0). */
  peakDbfs: number;
  /** Long-term narration RMS level, dBFS (<= peak). */
  rmsDbfs: number;
  /**
   * Sibilance proxy, 0..1: share/strength of energy in the 5–9 kHz band
   * relative to the voice body. Optional; when omitted a gentle, conservative
   * de-ess safety setting is chosen instead of assuming a harsh voice.
   */
  sibilanceRatio?: number;
  /**
   * Low-frequency/rumble proxy, 0..1: share of energy below ~150 Hz
   * (handling noise, room boom, plosives). Drives the high-pass corner.
   */
  lowFreqRatio?: number;
  /** Fraction of time speech is actually present, 0..1. */
  speechDensity?: number;
}

export interface VoiceChainOptions {
  /** Target long-term narration RMS after the chain, dBFS. Default -18. */
  targetRmsDbfs?: number;
  /** Requested limiter ceiling, dBFS. Default -1. */
  ceilingDbfs?: number;
}

export interface EqBandDecision {
  frequencyHz: number;
  gainDb: number;
  q: number;
}

export interface VoiceChainDecision {
  highPass: { frequencyHz: number; slopeDbPerOctave: 12 | 18 | 24; q: number };
  presenceEq: EqBandDecision;
  deEsser: {
    enabled: boolean;
    frequencyHz: number;
    /** Band level (dBFS) above which sibilance reduction engages. */
    thresholdDb: number;
    maxReductionDb: number;
    q: number;
  };
  compressor: {
    thresholdDb: number;
    ratio: number;
    attackMs: number;
    releaseMs: number;
    kneeDb: number;
    makeupGainDb: number;
  };
  limiter: { ceilingDbfs: number; releaseMs: number; lookaheadMs: number };
  diagnostics: {
    /** peak − RMS; high values mean a peaky, uneven delivery. */
    crestFactorDb: number;
    /** Estimated average gain reduction the compressor will produce, dB. */
    estimatedGainReductionDb: number;
  };
}

/**
 * Decide a complete narration voice chain from measured statistics.
 *
 * Philosophy: transparency first. The high-pass only rises as far as the
 * measured rumble justifies, presence boost is withdrawn (and shifted down,
 * away from the sibilance band) as the voice gets harsher, the compressor
 * threshold/ratio/knee follow crest factor rather than absolute loudness, and
 * makeup gain is capped so the limiter is a safety net, never the leveller.
 */
export function decideVoiceChain(
  stats: NarrationStats,
  options: VoiceChainOptions = {},
): VoiceChainDecision {
  const peak = clamp(stats?.peakDbfs, -60, 0);
  // RMS can never exceed the peak; keep at least a minimal crest.
  const rms = Math.min(clamp(stats?.rmsDbfs, -70, 0), peak - 1);
  const crest = clamp(peak - rms, 2, 32);
  const sibilanceKnown = stats?.sibilanceRatio !== undefined && Number.isFinite(stats.sibilanceRatio);
  const sibilance = unit(stats?.sibilanceRatio, 0.3);
  const lowFreq = unit(stats?.lowFreqRatio, 0.3);
  const density = unit(stats?.speechDensity, 0.6);
  const targetRms = clamp(options.targetRmsDbfs ?? -18, -26, -13);
  const ceiling = clamp(options.ceilingDbfs ?? -1, ...AUDIO_DYNAMICS_BOUNDS.limiterCeilingDbfs);

  // High-pass: 70 Hz for a clean recording, up to ~140 Hz under heavy rumble.
  const highPassHz = Math.round(clamp(70 + lowFreq * 70, ...AUDIO_DYNAMICS_BOUNDS.highPassHz));
  const slopeDbPerOctave: 12 | 18 | 24 = lowFreq > 0.75 ? 24 : lowFreq > 0.45 ? 18 : 12;

  // Presence: boost intelligibility, but back off and move down in frequency
  // as sibilance rises so we never amplify the harshness we then de-ess.
  const presenceGain = clamp(3.4 - sibilance * 4.2, ...AUDIO_DYNAMICS_BOUNDS.presenceGainDb);
  const presenceEq: EqBandDecision = {
    frequencyHz: Math.round(clamp(4_700 - sibilance * 1_300, ...AUDIO_DYNAMICS_BOUNDS.presenceHz)),
    gainDb: round(presenceGain),
    // Broader (lower Q) for bigger boosts: gentle shelf-like lift, no honk.
    q: round(clamp(1.5 - Math.max(0, presenceGain) * 0.13, 0.8, 1.6)),
  };

  // De-esser: threshold tracks the measured peak, dropping as sibilance
  // grows; unknown sibilance gets a high-threshold safety net only.
  const deEsser = {
    enabled: !sibilanceKnown || sibilance >= 0.18,
    frequencyHz: Math.round(clamp(6_200 + sibilance * 1_800, ...AUDIO_DYNAMICS_BOUNDS.deEssHz)),
    thresholdDb: round(
      clamp(peak - 5 - sibilance * 11, ...AUDIO_DYNAMICS_BOUNDS.deEssThresholdDb),
    ),
    maxReductionDb: round(
      clamp(sibilanceKnown ? 1.5 + sibilance * 6.5 : 3, ...AUDIO_DYNAMICS_BOUNDS.deEssMaxReductionDb),
    ),
    q: round(clamp(2.4 - sibilance * 0.8, 1.2, 2.6)),
  };

  // Compressor: threshold anchored near the target level (not raw loudness,
  // so quiet and loud takes converge), ratio/knee from crest factor.
  const levelError = rms - targetRms; // > 0: narration already loud
  const thresholdDb = clamp(
    targetRms - 2 + levelError * 0.35 - Math.max(0, crest - 14) * 0.2,
    ...AUDIO_DYNAMICS_BOUNDS.compressorThresholdDb,
  );
  const ratio = clamp(
    2.1 + Math.max(0, crest - 9) * 0.14 + Math.max(0, levelError) * 0.04,
    ...AUDIO_DYNAMICS_BOUNDS.compressorRatio,
  );
  const attackMs = clamp(14 - sibilance * 6 - Math.max(0, crest - 14) * 0.4, ...AUDIO_DYNAMICS_BOUNDS.compressorAttackMs);
  // Dense speech needs the compressor recovered before the next phrase;
  // sparse speech can breathe with a longer, smoother release.
  const releaseMs = clamp(330 - density * 150, ...AUDIO_DYNAMICS_BOUNDS.compressorReleaseMs);
  const kneeDb = clamp(19 - crest * 0.55, ...AUDIO_DYNAMICS_BOUNDS.compressorKneeDb);

  // Makeup: close the gap to target RMS plus roughly half the estimated
  // average gain reduction, but never push the compressed peak into the
  // limiter ceiling — headroom is preserved for the limiter to be inaudible.
  const peakOvershoot = Math.max(0, peak - thresholdDb);
  const averageOvershoot = Math.max(0, rms - thresholdDb);
  const estimatedGainReductionDb =
    (0.65 * averageOvershoot + 0.35 * peakOvershoot) * (1 - 1 / ratio) * 0.6;
  const headroomCap = ceiling - 0.5 - (peak - estimatedGainReductionDb);
  // Signed level gap: narration already above target earns no makeup, even
  // though the compressor will still be working on its peaks.
  const makeupGainDb = clamp(
    Math.min(targetRms - rms + estimatedGainReductionDb, Math.max(0, headroomCap)),
    ...AUDIO_DYNAMICS_BOUNDS.makeupGainDb,
  );

  return {
    highPass: { frequencyHz: highPassHz, slopeDbPerOctave, q: 0.71 },
    presenceEq,
    deEsser,
    compressor: {
      thresholdDb: round(thresholdDb),
      ratio: round(ratio),
      attackMs: round(Math.max(attackMs, 2), 1),
      // Release always comfortably exceeds attack: no pumping, no distortion.
      releaseMs: Math.round(Math.max(releaseMs, attackMs * 8)),
      kneeDb: round(kneeDb, 1),
      makeupGainDb: round(makeupGainDb),
    },
    limiter: {
      ceilingDbfs: round(ceiling),
      releaseMs: Math.round(clamp(70 + crest * 3, 60, 180)),
      lookaheadMs: round(clamp(1.5 + Math.max(0, crest - 12) * 0.2, 1, 5), 1),
    },
    diagnostics: {
      crestFactorDb: round(crest, 1),
      estimatedGainReductionDb: round(estimatedGainReductionDb),
    },
  };
}

/* ------------------------------------------------- music / foley EQ pocket */

export interface UnderVoiceEqInput {
  /**
   * How far the bed is ducked under speech, as a positive magnitude in dB
   * (a negative value is accepted and read as its magnitude). 0..18.
   */
  duckDepthDb: number;
  /** Fraction of time speech is present, 0..1. Default 0.6. */
  speechDensity?: number;
  /** Centre of the voice's presence/intelligibility band, Hz, if known. */
  voicePresenceHz?: number;
}

export interface MusicEqPocketDecision {
  /** Main intelligibility pocket carved out of the music (gainDb <= 0). */
  pocket: EqBandDecision;
  /** Secondary low-mid cut so music warmth does not mask voice body. */
  lowMidCut: EqBandDecision;
}

/**
 * EQ pocket for music under voice. The cut deepens with both duck depth
 * (a deeply ducked bed can afford — and needs — more spectral room carved
 * rather than just turning down) and speech density (near-continuous speech
 * needs a permanent pocket; sparse speech only a shallow one so the music
 * does not sound hollow in the gaps). Denser speech also widens the pocket
 * (lower Q) and centres it slightly higher, over the consonant band.
 */
export function decideMusicEqPocket(input: UnderVoiceEqInput): MusicEqPocketDecision {
  const depth = clamp(Math.abs(input?.duckDepthDb ?? 0), ...AUDIO_DYNAMICS_BOUNDS.duckDepthDb);
  const density = unit(input?.speechDensity, 0.6);
  const baseHz = 2_150 + density * 650;
  const pocketHz =
    input?.voicePresenceHz !== undefined && Number.isFinite(input.voicePresenceHz)
      ? 0.6 * clamp(input.voicePresenceHz, ...AUDIO_DYNAMICS_BOUNDS.pocketHz) + 0.4 * baseHz
      : baseHz;
  const pocketGain = clamp(-(depth * 0.34 + density * 2.6), ...AUDIO_DYNAMICS_BOUNDS.pocketGainDb);
  return {
    pocket: {
      frequencyHz: Math.round(clamp(pocketHz, ...AUDIO_DYNAMICS_BOUNDS.pocketHz)),
      gainDb: round(pocketGain),
      q: round(clamp(1.65 - density * 0.75 - depth * 0.02, ...AUDIO_DYNAMICS_BOUNDS.pocketQ)),
    },
    lowMidCut: {
      frequencyHz: 320,
      gainDb: round(clamp(-(depth * 0.14 + density * 1.1), -5, 0)),
      q: 0.9,
    },
  };
}

export interface FoleyEqTrimDecision {
  /** Overall foley trim under speech, dB (<= 0). */
  gainDb: number;
  /** Keep foley rumble out of the voice's low end. */
  highPassHz: number;
  /** Presence cut so foley detail (keys, paper, footsteps) never competes
   *  with consonants. */
  presenceCut: EqBandDecision;
  /** Gentle top-end roll-off; lower when speech is dense. */
  lowPassHz: number;
}

/**
 * Foley trim under voice: foley is storytelling detail, so it is trimmed
 * less aggressively than music in level, but its presence band is cut and
 * its extremes are fenced off as speech density rises.
 */
export function decideFoleyEqTrim(input: UnderVoiceEqInput): FoleyEqTrimDecision {
  const depth = clamp(Math.abs(input?.duckDepthDb ?? 0), ...AUDIO_DYNAMICS_BOUNDS.duckDepthDb);
  const density = unit(input?.speechDensity, 0.6);
  return {
    gainDb: round(clamp(-(depth * 0.22 + density * 1.4), -7, 0)),
    highPassHz: Math.round(clamp(85 + density * 115, 60, 240)),
    presenceCut: {
      frequencyHz: 3_800,
      gainDb: round(clamp(-(depth * 0.12 + density * 2), -6, 0)),
      q: 1.1,
    },
    lowPassHz: Math.round(clamp(14_000 - density * 5_000, 7_000, 16_000)),
  };
}

/* --------------------------------------------------- sidechain ducking env */

export interface DuckingParams {
  /** Maximum ducking depth, positive magnitude in dB. Default 9. */
  depthDb?: number;
  /** Time to duck down once speech starts, ms. Default 40. */
  attackMs?: number;
  /** Time the duck is held after speech stops before recovering, ms.
   *  Prevents chatter/pumping between words. Default 220. */
  holdMs?: number;
  /** Recovery time back to unity, ms. Always enforced >= attack (and
   *  >= 80 ms) so the bed never pumps. Default 380. */
  releaseMs?: number;
  /** Duck this far ahead of the speech onset, ms. Default 80. */
  lookaheadMs?: number;
  /** Spacing between activity samples, ms. Default 10. */
  sampleIntervalMs?: number;
  /** Activity (0..1) below which narration counts as silence. Default 0.12. */
  activityThreshold?: number;
}

export interface NormalizedDuckingParams {
  depthDb: number;
  attackMs: number;
  holdMs: number;
  releaseMs: number;
  lookaheadMs: number;
  sampleIntervalMs: number;
  activityThreshold: number;
}

/** Clamp ducking parameters to sane ranges and enforce release >= attack. */
export function normalizeDuckingParams(params: DuckingParams = {}): NormalizedDuckingParams {
  const attackMs = clamp(params.attackMs ?? 40, 5, 300);
  return {
    depthDb: clamp(Math.abs(params.depthDb ?? 9), ...AUDIO_DYNAMICS_BOUNDS.duckDepthDb),
    attackMs,
    holdMs: clamp(params.holdMs ?? 220, 0, 800),
    // No pumping: recovery is never faster than the duck, nor faster than
    // 80 ms regardless of what was requested.
    releaseMs: clamp(Math.max(params.releaseMs ?? 380, attackMs, 80), 80, 1_600),
    lookaheadMs: clamp(params.lookaheadMs ?? 80, 0, 400),
    sampleIntervalMs: clamp(params.sampleIntervalMs ?? 10, 1, 1_000),
    activityThreshold: unit(params.activityThreshold, 0.12),
  };
}

/**
 * Sidechain ducking envelope: narration activity samples (0..1) in, gain in
 * dB per sample out (0 = unity, negative = ducked).
 *
 * - Lookahead shifts the target earlier so the bed is already down when the
 *   first consonant lands.
 * - Attack/release are one-pole smoothers, so the curve is click-free and
 *   the per-sample step is bounded.
 * - Hold freezes recovery after speech stops, so rapid word gaps or toggling
 *   activity cannot make the bed pump — during a toggle train the envelope
 *   only ever stays or deepens until speech truly ends.
 * - Pure silence yields exact unity (all zeros).
 */
export function sidechainDuckingEnvelope(
  activity: readonly number[],
  params: DuckingParams = {},
): number[] {
  const p = normalizeDuckingParams(params);
  const n = activity?.length ?? 0;
  if (n === 0) return [];
  const dt = p.sampleIntervalMs;
  const lookaheadSamples = Math.round(p.lookaheadMs / dt);

  // Target gain per sample, smoothstepped above the activity threshold so
  // quiet speech ducks proportionally less than full-level speech.
  const target = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const a = unit(activity[i], 0);
    const over = clamp((a - p.activityThreshold) / Math.max(1e-6, 1 - p.activityThreshold), 0, 1);
    const shaped = over * over * (3 - 2 * over);
    target[i] = -p.depthDb * shaped;
  }

  const attackAlpha = 1 - Math.exp(-dt / p.attackMs);
  const releaseAlpha = 1 - Math.exp(-dt / p.releaseMs);
  const out = new Array<number>(n);
  let gain = 0;
  let msSinceActive = Number.POSITIVE_INFINITY;
  for (let i = 0; i < n; i++) {
    const ahead = i + lookaheadSamples < n ? target[i + lookaheadSamples] : 0;
    if (ahead <= -0.05) {
      msSinceActive = 0;
    } else {
      msSinceActive += dt;
    }
    if (ahead < gain) {
      gain += (ahead - gain) * attackAlpha;
    } else if (ahead > gain && msSinceActive > p.holdMs) {
      gain += (ahead - gain) * releaseAlpha;
      if (gain > -0.01) gain = 0; // settle exactly on unity, no endless tail
    }
    out[i] = round(clamp(gain, -p.depthDb, 0), 4);
  }
  return out;
}

/* ------------------------------------------------------- transition fades */

export interface CrossfadePoint {
  /** Position through the fade, 0..1. */
  t: number;
  fadeOut: number;
  fadeIn: number;
}

/**
 * Equal-power crossfade curve: fadeOut = cos(t·π/2), fadeIn = sin(t·π/2),
 * so fadeOut² + fadeIn² = 1 at every point and perceived loudness stays
 * constant through the transition (unlike a linear fade, which dips).
 */
export function equalPowerCrossfade(points = 17): CrossfadePoint[] {
  const count = Math.max(2, Math.min(1_001, Math.round(Number.isFinite(points) ? points : 17)));
  const out: CrossfadePoint[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const angle = (t * Math.PI) / 2;
    out.push({
      t,
      fadeOut: i === 0 ? 1 : i === count - 1 ? 0 : Math.cos(angle),
      fadeIn: i === 0 ? 0 : i === count - 1 ? 1 : Math.sin(angle),
    });
  }
  return out;
}

export type TransitionType = 'cut' | 'pop' | 'wipe' | 'chapter';

export interface TransitionInput {
  type: TransitionType;
  /** Length of the shorter neighbouring scene, seconds; caps the fade so it
   *  can never swallow a short scene. */
  sceneDurationSec?: number;
  /** Music tempo; pop/wipe/chapter fades breathe with the beat. */
  tempoBpm?: number;
  /** True when narration runs across the boundary: shorten the fade so the
   *  voice is never smeared, and tuck transition sounds further under it. */
  narrationAcrossBoundary?: boolean;
}

export interface TransitionDecision {
  type: TransitionType;
  /** Crossfade duration, ms. A cut still gets a micro-fade against clicks. */
  crossfadeMs: number;
  curve: 'equal-power';
  /** Stinger level relative to voice level, dB (negative = under voice). */
  stingerLevelDb: number;
  /** Whoosh level relative to voice level, dB (negative = under voice). */
  whooshLevelDb: number;
  /** How far before the visual cut the audio transition starts, ms. */
  preRollMs: number;
}

const TRANSITION_BASE: Record<
  TransitionType,
  { crossfadeMs: number; stingerLevelDb: number; whooshLevelDb: number; preRollRatio: number }
> = {
  // Hard cut: only a click-guard micro-fade, transition sounds barely there.
  cut: { crossfadeMs: 12, stingerLevelDb: -20, whooshLevelDb: -26, preRollRatio: 0 },
  // Pop: snappy accent, stinger forward but still under the voice.
  pop: { crossfadeMs: 180, stingerLevelDb: -14, whooshLevelDb: -19, preRollRatio: 0.35 },
  // Wipe: the whoosh carries the move, so it sits highest here.
  wipe: { crossfadeMs: 460, stingerLevelDb: -17, whooshLevelDb: -15, preRollRatio: 0.5 },
  // Chapter: a real breath between sections; stinger may bloom, whoosh recedes.
  chapter: { crossfadeMs: 1_250, stingerLevelDb: -11, whooshLevelDb: -21, preRollRatio: 0.4 },
};

/** Decide crossfade duration and transition-sound levels for a scene change. */
export function decideTransition(input: TransitionInput): TransitionDecision {
  const type: TransitionType =
    input?.type in TRANSITION_BASE ? input.type : 'cut';
  const base = TRANSITION_BASE[type];

  let crossfadeMs = base.crossfadeMs;
  if (type !== 'cut' && input.tempoBpm !== undefined && Number.isFinite(input.tempoBpm)) {
    // Faster music, snappier transitions (bounded so tempo never dominates).
    crossfadeMs *= clamp(120 / clamp(input.tempoBpm, 40, 220), 0.75, 1.33);
  }
  if (input.narrationAcrossBoundary && type !== 'cut') crossfadeMs *= 0.7;
  if (input.sceneDurationSec !== undefined && Number.isFinite(input.sceneDurationSec)) {
    // Never let a fade consume more than a quarter of a short scene.
    crossfadeMs = Math.min(crossfadeMs, Math.max(12, input.sceneDurationSec * 1_000 * 0.25));
  }
  crossfadeMs = Math.round(clamp(crossfadeMs, 8, 2_500));

  const tuck = input.narrationAcrossBoundary ? 3 : 0;
  const level = (db: number) =>
    round(clamp(db - tuck, ...AUDIO_DYNAMICS_BOUNDS.transitionLevelDb), 1);
  return {
    type,
    crossfadeMs,
    curve: 'equal-power',
    stingerLevelDb: level(base.stingerLevelDb),
    whooshLevelDb: level(base.whooshLevelDb),
    preRollMs: Math.round(crossfadeMs * base.preRollRatio),
  };
}

/** Convenience: decision + sampled equal-power curve for one transition. */
export function transitionCrossfade(
  input: TransitionInput,
  points = 17,
): { decision: TransitionDecision; curve: CrossfadePoint[] } {
  return { decision: decideTransition(input), curve: equalPowerCrossfade(points) };
}
