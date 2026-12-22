/**
 * Professional loudness intelligence for KinoCraft's audio engine.
 *
 * Pure and deterministic: no external dependencies, no I/O, no mutation of
 * inputs. Everything is estimated from a peak waveform envelope (one linear
 * peak amplitude per bucket, 1.0 = 0 dBFS, values above 1.0 mean the source
 * already clips). A peak envelope carries no spectral information, so the
 * loudness figures are LUFS-*like* estimates in the spirit of BS.1770/EBU
 * R128 — gated integration, short-term loudness and loudness range follow
 * those standards' structure, but there is no K-weighting filter. The
 * calibration anchor is exact for a sine: a full-scale sine reads
 * -3.01 LUFS-like, matching BS.1770. `peakToRmsDb` lets callers who know
 * their envelope's crest characteristics (e.g. 100 ms speech buckets) tune
 * the peak-to-RMS assumption instead of the sine default.
 */

export type LoudnessTargetPreset = 'dialogue' | 'streaming' | 'broadcast';

/** Integrated-loudness targets: dialogue-first online, streaming, broadcast. */
export const LOUDNESS_TARGETS_DB: Record<LoudnessTargetPreset, number> = {
  dialogue: -16,
  streaming: -14,
  broadcast: -23,
};

/** Default true-peak ceiling; normalization never predicts above this. */
export const DEFAULT_TRUE_PEAK_CEILING_DBTP = -1;

const SINE_PEAK_TO_RMS_DB = 10 * Math.log10(2); // 3.0103 dB

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const finiteOr = (v: number | undefined, fallback: number) =>
  v !== undefined && Number.isFinite(v) ? v : fallback;
const levelOrNull = (v: number | null | undefined): number | null =>
  v !== undefined && v !== null && Number.isFinite(v) ? v : null;
const dbToLinear = (db: number) => Math.pow(10, db / 20);

/* ------------------------------------------------------------------ */
/* Measurement                                                         */
/* ------------------------------------------------------------------ */

export interface MeasureLoudnessOptions {
  /** Seconds covered by each peak bucket. Default 0.1. */
  bucketSec?: number;
  /** Assumed peak-to-RMS distance inside a bucket. Default 3.01 (sine). */
  peakToRmsDb?: number;
  /** Peak level at/below which a bucket counts as silence. Default -60 dBFS. */
  silenceThresholdDb?: number;
  /** BS.1770 absolute gate. Default -70 LUFS. */
  absoluteGateLufs?: number;
  /** BS.1770 relative gate below the ungated level. Default 10 LU. */
  relativeGateLu?: number;
  /** Flat calibration offset added to loudness figures. Default 0. */
  calibrationDb?: number;
}

export type LoudnessWarning = 'silence' | 'clipping' | 'very-quiet' | 'high-crest';

export interface LoudnessMeasurement {
  bucketCount: number;
  durationSec: number;
  /** Gated integrated loudness estimate; null when nothing passes the gate. */
  integratedLufs: number | null;
  /** Loudest 3 s short-term loudness; null for silence. */
  shortTermMaxLufs: number | null;
  /** EBU-style loudness range (10th–95th percentile of gated short-term). */
  loudnessRangeLu: number | null;
  /** Estimated true peak including inter-bucket overshoot; null for silence. */
  truePeakDbtp: number | null;
  samplePeakDbfs: number | null;
  /** Ungated RMS level over the whole envelope; null for silence. */
  rmsDbfs: number | null;
  /** True peak minus ungated RMS level; null when either is unknown. */
  crestFactorDb: number | null;
  /** Fraction of buckets at/below the silence threshold, 0..1. */
  silenceRatio: number;
  /** Buckets at or over full scale (peak >= 1.0). */
  clippedBuckets: number;
  clippingRatio: number;
  /** Fraction of 400 ms blocks surviving both BS.1770 gates, 0..1. */
  gatedBlockRatio: number;
  warnings: LoudnessWarning[];
}

/** Mean-square power of each sliding window, via prefix sums. O(n). */
function windowPowers(meanSquare: readonly number[], window: number, hop: number): number[] {
  const n = meanSquare.length;
  if (n === 0) return [];
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + meanSquare[i];
  const mean = (start: number, end: number) => (prefix[end] - prefix[start]) / (end - start);
  if (n <= window) return [mean(0, n)];
  const powers: number[] = [];
  for (let start = 0; start + window <= n; start += hop) powers.push(mean(start, start + window));
  // End-aligned final window so the tail is never ignored.
  if ((n - window) % hop !== 0) powers.push(mean(n - window, n));
  return powers;
}

function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 1) return sorted[0];
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function measureLoudness(
  peaks: readonly number[],
  options: MeasureLoudnessOptions = {},
): LoudnessMeasurement {
  const bucketSec = Math.max(0.001, finiteOr(options.bucketSec, 0.1));
  const peakToRmsDb = clamp(finiteOr(options.peakToRmsDb, SINE_PEAK_TO_RMS_DB), 0, 24);
  const silenceThresholdDb = finiteOr(options.silenceThresholdDb, -60);
  const absoluteGate = finiteOr(options.absoluteGateLufs, -70);
  const relativeGateLu = Math.max(0, finiteOr(options.relativeGateLu, 10));
  const calibrationDb = finiteOr(options.calibrationDb, 0);

  // Sanitize: non-finite or negative peaks are silence; >1 is kept so that
  // clipping stays visible instead of being clamped away.
  const clean = peaks.map((p) => (Number.isFinite(p) && p > 0 ? p : 0));
  const n = clean.length;
  const rmsFactor = Math.pow(10, -peakToRmsDb / 10);
  const meanSquare = clean.map((p) => p * p * rmsFactor);
  const powerToLufs = (power: number) =>
    power > 0 ? 10 * Math.log10(power) + calibrationDb : -Infinity;

  const bucketsFor = (sec: number) => clamp(Math.round(sec / bucketSec), 1, Math.max(1, n));
  const hop = bucketsFor(0.1);

  // Integrated loudness: 400 ms blocks, 75% overlap, two-stage gating.
  const blockPowers = windowPowers(meanSquare, bucketsFor(0.4), hop);
  const absGated = blockPowers.filter((p) => powerToLufs(p) > absoluteGate);
  let integratedLufs: number | null = null;
  let gatedBlockRatio = 0;
  if (absGated.length > 0) {
    const ungated = absGated.reduce((a, b) => a + b, 0) / absGated.length;
    const relativeThreshold = powerToLufs(ungated) - relativeGateLu;
    const gated = absGated.filter((p) => powerToLufs(p) > relativeThreshold);
    const kept = gated.length > 0 ? gated : absGated;
    integratedLufs = powerToLufs(kept.reduce((a, b) => a + b, 0) / kept.length);
    gatedBlockRatio = blockPowers.length > 0 ? kept.length / blockPowers.length : 0;
  }

  // Short-term loudness: 3 s windows. Max plus EBU loudness range.
  const shortTermPowers = windowPowers(meanSquare, bucketsFor(3), hop);
  const shortTerm = shortTermPowers.map(powerToLufs).filter((v) => Number.isFinite(v));
  const shortTermMaxLufs = shortTerm.length > 0 ? Math.max(...shortTerm) : null;
  let loudnessRangeLu: number | null = null;
  const stAbsGated = shortTermPowers.filter((p) => powerToLufs(p) > absoluteGate);
  if (stAbsGated.length > 0) {
    const meanPower = stAbsGated.reduce((a, b) => a + b, 0) / stAbsGated.length;
    const relThreshold = powerToLufs(meanPower) - 20; // EBU Tech 3342 relative gate
    const gated = stAbsGated
      .map(powerToLufs)
      .filter((v) => v > relThreshold)
      .sort((a, b) => a - b);
    loudnessRangeLu =
      gated.length >= 2 ? Math.max(0, percentile(gated, 0.95) - percentile(gated, 0.1)) : 0;
  }

  // Sample peak and true-peak estimate. Parabolic interpolation between
  // neighbouring bucket peaks estimates inter-sample overshoot, capped at
  // +1.5 dB over the sample peak so a lone spike cannot invent headroom loss.
  let samplePeak = 0;
  let truePeak = 0;
  let clippedBuckets = 0;
  const silenceLinear = dbToLinear(silenceThresholdDb);
  let silentBuckets = 0;
  for (let i = 0; i < n; i++) {
    const p = clean[i];
    if (p > samplePeak) samplePeak = p;
    if (p >= 1) clippedBuckets++;
    if (p <= silenceLinear) silentBuckets++;
    if (i > 0 && i < n - 1 && p > 0 && p >= clean[i - 1] && p >= clean[i + 1]) {
      const a = clean[i - 1];
      const c = clean[i + 1];
      const denom = a - 2 * p + c;
      if (denom < 0) {
        const delta = (0.5 * (a - c)) / denom;
        const vertex = p - 0.25 * (a - c) * delta;
        truePeak = Math.max(truePeak, Math.min(vertex, p * dbToLinear(1.5)));
      }
    }
  }
  truePeak = Math.max(truePeak, samplePeak);
  const samplePeakDbfs = samplePeak > 0 ? 20 * Math.log10(samplePeak) : null;
  const truePeakDbtp = truePeak > 0 ? 20 * Math.log10(truePeak) : null;

  const overallPower = n > 0 ? meanSquare.reduce((a, b) => a + b, 0) / n : 0;
  const rmsDbfs = overallPower > 0 ? powerToLufs(overallPower) : null;
  const crestFactorDb =
    truePeakDbtp !== null && rmsDbfs !== null ? truePeakDbtp - rmsDbfs : null;

  const warnings: LoudnessWarning[] = [];
  if (integratedLufs === null) warnings.push('silence');
  if (clippedBuckets > 0) warnings.push('clipping');
  if (integratedLufs !== null && integratedLufs < -35) warnings.push('very-quiet');
  if (crestFactorDb !== null && crestFactorDb > 20) warnings.push('high-crest');

  return {
    bucketCount: n,
    durationSec: n * bucketSec,
    integratedLufs,
    shortTermMaxLufs,
    loudnessRangeLu,
    truePeakDbtp,
    samplePeakDbfs,
    rmsDbfs,
    crestFactorDb,
    silenceRatio: n > 0 ? silentBuckets / n : 1,
    clippedBuckets,
    clippingRatio: n > 0 ? clippedBuckets / n : 0,
    gatedBlockRatio,
    warnings,
  };
}

/* ------------------------------------------------------------------ */
/* Normalization decision                                              */
/* ------------------------------------------------------------------ */

export interface NormalizationOptions {
  /** Explicit target; wins over `preset`. Default -16 (dialogue). */
  targetLufs?: number;
  preset?: LoudnessTargetPreset;
  /** True-peak ceiling, clamped to <= 0. Default -1 dBTP. */
  truePeakCeilingDbtp?: number;
  /** Maximum boost. Default +12 dB. */
  maxGainDb?: number;
  /** Maximum cut. Default -24 dB (the ceiling may force a deeper cut). */
  minGainDb?: number;
  /** Allow a limiter to absorb overshoot instead of capping gain. Default true. */
  allowLimiter?: boolean;
  /** Most gain reduction the limiter may be asked for. Default 3 dB. */
  maxLimiterGainReductionDb?: number;
}

export type NormalizationBound =
  | 'target'
  | 'gain-limit'
  | 'true-peak-ceiling'
  | 'limiter-limit'
  | 'silence';

export interface LimiterDecision {
  required: boolean;
  /** Limiter threshold, set at the true-peak ceiling. */
  thresholdDbtp: number;
  /** Gain reduction the limiter must deliver at the loudest peak. */
  gainReductionDb: number;
}

export interface NormalizationDecision {
  gainDb: number;
  gainLinear: number;
  targetLufs: number;
  /** Integrated loudness after gain (limiter assumed to touch peaks only). */
  predictedIntegratedLufs: number | null;
  /** Guaranteed <= ceiling when the input true peak is known. */
  predictedTruePeakDbtp: number | null;
  limiter: LimiterDecision;
  targetReached: boolean;
  /** Signed predicted-minus-target; null for silence. */
  loudnessErrorDb: number | null;
  /** How far below target the result lands, 0 when reached/exceeded. */
  shortfallDb: number;
  boundedBy: NormalizationBound;
  reason: string;
}

const resolveTarget = (options: NormalizationOptions): number =>
  finiteOr(
    options.targetLufs,
    options.preset ? LOUDNESS_TARGETS_DB[options.preset] : LOUDNESS_TARGETS_DB.dialogue,
  );

export function decideNormalization(
  measurement: Pick<LoudnessMeasurement, 'integratedLufs' | 'truePeakDbtp'>,
  options: NormalizationOptions = {},
): NormalizationDecision {
  const targetLufs = resolveTarget(options);
  const ceiling = Math.min(0, finiteOr(options.truePeakCeilingDbtp, DEFAULT_TRUE_PEAK_CEILING_DBTP));
  const maxGainDb = Math.max(0, finiteOr(options.maxGainDb, 12));
  const minGainDb = Math.min(0, finiteOr(options.minGainDb, -24));
  const allowLimiter = options.allowLimiter !== false;
  const maxGrDb = allowLimiter
    ? Math.max(0, finiteOr(options.maxLimiterGainReductionDb, 3))
    : 0;

  const integrated = levelOrNull(measurement.integratedLufs);
  const truePeak = levelOrNull(measurement.truePeakDbtp);
  const idleLimiter: LimiterDecision = {
    required: false,
    thresholdDbtp: ceiling,
    gainReductionDb: 0,
  };

  if (integrated === null) {
    return {
      gainDb: 0,
      gainLinear: 1,
      targetLufs,
      predictedIntegratedLufs: null,
      predictedTruePeakDbtp: truePeak,
      limiter: idleLimiter,
      targetReached: false,
      loudnessErrorDb: null,
      shortfallDb: 0,
      boundedBy: 'silence',
      reason: 'No measurable loudness; silence is never boosted.',
    };
  }

  const desiredGainDb = targetLufs - integrated;
  const boundedGainDb = clamp(desiredGainDb, minGainDb, maxGainDb);
  // Headroom before the ceiling; unknown true peak means no ceiling pressure.
  const headroomDb = truePeak !== null ? ceiling - truePeak : Infinity;

  let gainDb = boundedGainDb;
  let gainReductionDb = 0;
  let boundedBy: NormalizationBound =
    boundedGainDb !== desiredGainDb ? 'gain-limit' : 'target';

  if (boundedGainDb > headroomDb) {
    const excessDb = boundedGainDb - headroomDb;
    if (excessDb <= maxGrDb) {
      // Full target gain; the limiter absorbs the overshoot.
      gainReductionDb = excessDb;
      boundedBy = 'true-peak-ceiling';
    } else {
      // Even a fully-worked limiter cannot make the target gain safe.
      // The ceiling wins over every other bound, including minGainDb.
      gainDb = headroomDb + maxGrDb;
      gainReductionDb = maxGrDb;
      boundedBy = allowLimiter ? 'limiter-limit' : 'true-peak-ceiling';
    }
  }

  const predictedIntegratedLufs = integrated + gainDb;
  const predictedTruePeakDbtp =
    truePeak !== null ? truePeak + gainDb - gainReductionDb : null;
  const loudnessErrorDb = predictedIntegratedLufs - targetLufs;
  const targetReached = Math.abs(loudnessErrorDb) <= 0.25;
  const shortfallDb = Math.max(0, -loudnessErrorDb);

  const reason =
    boundedBy === 'target'
      ? `Gain reaches ${targetLufs} LUFS within the ${ceiling} dBTP ceiling.`
      : boundedBy === 'gain-limit'
        ? `Gain bounded to [${minGainDb}, +${maxGainDb}] dB; target not fully reachable.`
        : boundedBy === 'true-peak-ceiling' && gainReductionDb > 0
          ? `Limiter at ${ceiling} dBTP absorbs ${gainReductionDb.toFixed(1)} dB so the target gain stays clip-free.`
          : boundedBy === 'true-peak-ceiling'
            ? `Gain capped by the ${ceiling} dBTP ceiling; no limiter allowed.`
            : `Limiter limit of ${maxGrDb} dB reached; gain reduced to protect the ${ceiling} dBTP ceiling.`;

  return {
    gainDb,
    gainLinear: dbToLinear(gainDb),
    targetLufs,
    predictedIntegratedLufs,
    predictedTruePeakDbtp,
    limiter: {
      required: gainReductionDb > 0,
      thresholdDbtp: ceiling,
      gainReductionDb,
    },
    targetReached,
    loudnessErrorDb,
    shortfallDb,
    boundedBy,
    reason,
  };
}

/** Convenience: measure a peak envelope and decide normalization in one call. */
export function planNormalization(
  peaks: readonly number[],
  options: NormalizationOptions & { measure?: MeasureLoudnessOptions } = {},
): { measurement: LoudnessMeasurement; decision: NormalizationDecision } {
  const measurement = measureLoudness(peaks, options.measure);
  return { measurement, decision: decideNormalization(measurement, options) };
}

/* ------------------------------------------------------------------ */
/* Dialogue intelligibility                                            */
/* ------------------------------------------------------------------ */

export interface DialogueLevels {
  voiceLufs: number | null;
  musicLufs?: number | null;
  noiseLufs?: number | null;
}

export interface IntelligibilityOptions {
  /** Desired voice-over-music distance. Default 14 dB. */
  targetHeadroomDb?: number;
}

export type IntelligibilityGrade =
  | 'excellent'
  | 'good'
  | 'fair'
  | 'poor'
  | 'unintelligible';

export interface IntelligibilityReport {
  /** 0..100. Driven by voice-to-background ratio and absolute voice level. */
  score: number;
  grade: IntelligibilityGrade;
  /** Voice minus power-summed music+noise; null with no background. */
  snrDb: number | null;
  /** Voice minus music as-is; null when either is unknown. */
  currentHeadroomDb: number | null;
  /** Music level that would give the target headroom under the voice. */
  recommendedMusicLufs: number | null;
  /**
   * Signed music adjustment to reach the recommendation. Never positive:
   * music already low enough is left alone, not raised into the voice.
   */
  recommendedMusicAdjustmentDb: number | null;
  /** Signed room between current music and the recommended ceiling. */
  availableHeadroomDb: number | null;
  summary: string;
}

export function dialogueIntelligibility(
  levels: DialogueLevels,
  options: IntelligibilityOptions = {},
): IntelligibilityReport {
  const targetHeadroomDb = clamp(finiteOr(options.targetHeadroomDb, 14), 0, 40);
  const voice = levelOrNull(levels.voiceLufs);
  const music = levelOrNull(levels.musicLufs);
  const noise = levelOrNull(levels.noiseLufs);

  if (voice === null) {
    return {
      score: 0,
      grade: 'unintelligible',
      snrDb: null,
      currentHeadroomDb: null,
      recommendedMusicLufs: null,
      recommendedMusicAdjustmentDb: null,
      availableHeadroomDb: null,
      summary: 'No measurable voice; nothing to make intelligible.',
    };
  }

  const backgroundPowers = [music, noise]
    .filter((v): v is number => v !== null)
    .map((v) => Math.pow(10, v / 10));
  const backgroundLufs =
    backgroundPowers.length > 0
      ? 10 * Math.log10(backgroundPowers.reduce((a, b) => a + b, 0))
      : null;
  const snrDb = backgroundLufs !== null ? voice - backgroundLufs : null;

  // Logistic in SNR: 50 at +6 dB, ~88 at +14 dB, ~18 at 0 dB. A voice far
  // below programme level is hard to follow however clean the ratio, so the
  // score tapers when the voice itself sinks under -23 LUFS.
  const snrScore = snrDb === null ? 100 : 100 / (1 + Math.exp(-(snrDb - 6) / 4));
  const levelFactor = voice >= -23 ? 1 : clamp((voice + 40) / 17, 0.1, 1);
  const score = Math.round(clamp(snrScore * levelFactor, 0, 100));
  const grade: IntelligibilityGrade =
    score >= 85 ? 'excellent' : score >= 70 ? 'good' : score >= 50 ? 'fair' : score >= 30 ? 'poor' : 'unintelligible';

  const recommendedMusicLufs = voice - targetHeadroomDb;
  const currentHeadroomDb = music !== null ? voice - music : null;
  const availableHeadroomDb = music !== null ? recommendedMusicLufs - music : null;
  const recommendedMusicAdjustmentDb =
    availableHeadroomDb !== null ? Math.min(0, availableHeadroomDb) : null;

  const summary =
    music === null
      ? `Voice at ${voice.toFixed(1)} LUFS with no music underneath; keep music at or below ${recommendedMusicLufs.toFixed(1)} LUFS for ${targetHeadroomDb} dB of headroom.`
      : recommendedMusicAdjustmentDb !== null && recommendedMusicAdjustmentDb < 0
        ? `Music is only ${(currentHeadroomDb ?? 0).toFixed(1)} dB under the voice; duck it ${Math.abs(recommendedMusicAdjustmentDb).toFixed(1)} dB to ${recommendedMusicLufs.toFixed(1)} LUFS.`
        : `Music sits ${(currentHeadroomDb ?? 0).toFixed(1)} dB under the voice, meeting the ${targetHeadroomDb} dB headroom target.`;

  return {
    score,
    grade,
    snrDb,
    currentHeadroomDb,
    recommendedMusicLufs,
    recommendedMusicAdjustmentDb,
    availableHeadroomDb,
    summary,
  };
}

/* ------------------------------------------------------------------ */
/* Segment loudness continuity                                         */
/* ------------------------------------------------------------------ */

export type SegmentRole = 'dialogue' | 'normal' | 'climax' | 'quiet' | 'music' | 'effects';

export interface LoudnessSegment {
  id?: string;
  /** Null marks a silent segment; its gain is interpolated, never boosted. */
  integratedLufs: number | null;
  truePeakDbtp?: number | null;
  role?: SegmentRole;
  /** Explicit arc offset from target, clamped to ±climaxAllowanceDb. */
  arcOffsetDb?: number;
}

export interface ContinuityOptions {
  targetLufs?: number;
  preset?: LoudnessTargetPreset;
  /** Largest allowed gain change between adjacent segments. Default 3 dB. */
  maxStepDb?: number;
  /** How far a climax may sit above (quiet below) target. Default 2 dB. */
  climaxAllowanceDb?: number;
  maxGainDb?: number;
  minGainDb?: number;
  truePeakCeilingDbtp?: number;
  /**
   * When true (default) smoothing may raise neighbours toward a loud-gain
   * segment (least-squares ride). When false gains only ever move down from
   * their desired value.
   */
  allowNeighbourBoost?: boolean;
}

export interface SegmentGain {
  index: number;
  id: string | null;
  role: SegmentRole;
  silent: boolean;
  roleTargetLufs: number;
  /** Gain before continuity smoothing; null for silent segments. */
  desiredGainDb: number | null;
  gainDb: number;
  gainLinear: number;
  predictedLufs: number | null;
  /** True when the true-peak ceiling is what holds this gain down. */
  truePeakCapped: boolean;
}

export interface ContinuityPlan {
  segments: SegmentGain[];
  targetLufs: number;
  maxStepDb: number;
  /** Largest actual adjacent gain step after smoothing. */
  maxAdjacentStepDb: number;
  stepLimitRespected: boolean;
  /** True when smoothing moved at least one gain by more than 0.01 dB. */
  smoothed: boolean;
}

/**
 * Per-segment gains toward a common target, smoothed so neighbours never
 * jump by more than `maxStepDb`. Arc-aware: climax segments aim up to
 * `climaxAllowanceDb` above target, quiet segments the same below. The
 * true-peak ceiling is a hard cap smoothing can never raise a gain past.
 */
export function planSegmentContinuity(
  segments: readonly LoudnessSegment[],
  options: ContinuityOptions = {},
): ContinuityPlan {
  const targetLufs = resolveTarget(options);
  const maxStepDb = Math.max(0, finiteOr(options.maxStepDb, 3));
  const allowance = Math.max(0, finiteOr(options.climaxAllowanceDb, 2));
  const maxGainDb = Math.max(0, finiteOr(options.maxGainDb, 12));
  const minGainDb = Math.min(0, finiteOr(options.minGainDb, -24));
  const ceiling = Math.min(
    0,
    finiteOr(options.truePeakCeilingDbtp, DEFAULT_TRUE_PEAK_CEILING_DBTP),
  );
  const allowNeighbourBoost = options.allowNeighbourBoost !== false;

  const n = segments.length;
  const roleTargets: number[] = [];
  const desired: (number | null)[] = [];
  const lower: number[] = [];
  const upper: number[] = [];
  const truePeakCaps: (number | null)[] = [];

  for (const segment of segments) {
    const role = segment.role ?? 'normal';
    const roleOffset =
      segment.arcOffsetDb !== undefined && Number.isFinite(segment.arcOffsetDb)
        ? clamp(segment.arcOffsetDb, -allowance, allowance)
        : role === 'climax'
          ? allowance
          : role === 'quiet'
            ? -allowance
            : 0;
    const roleTarget = targetLufs + roleOffset;
    roleTargets.push(roleTarget);

    const truePeak = levelOrNull(segment.truePeakDbtp);
    const cap = truePeak !== null ? ceiling - truePeak : null;
    truePeakCaps.push(cap);
    // The ceiling may force a gain below minGainDb; safety wins.
    const segLower = cap !== null ? Math.min(minGainDb, cap) : minGainDb;
    const segUpper = cap !== null ? Math.min(maxGainDb, cap) : maxGainDb;
    lower.push(segLower);
    upper.push(segUpper);

    const integrated = levelOrNull(segment.integratedLufs);
    desired.push(
      integrated === null
        ? null
        : clamp(roleTarget - integrated, segLower, segUpper),
    );
  }

  // Silent segments inherit an interpolated gain so audio returning after
  // them does not jump; they never constrain their neighbours.
  const gains: number[] = new Array(n).fill(0);
  const audible = desired.map((d, i) => (d !== null ? i : -1)).filter((i) => i >= 0);
  for (let i = 0; i < n; i++) {
    if (desired[i] !== null) {
      gains[i] = desired[i] as number;
    } else if (audible.length === 0) {
      gains[i] = 0;
    } else {
      const before = [...audible].reverse().find((j) => j < i);
      const after = audible.find((j) => j > i);
      if (before !== undefined && after !== undefined) {
        const t = (i - before) / (after - before);
        gains[i] = (desired[before] as number) * (1 - t) + (desired[after] as number) * t;
      } else {
        gains[i] = desired[(before ?? after) as number] as number;
      }
    }
    gains[i] = clamp(gains[i], lower[i], upper[i]);
    if (!allowNeighbourBoost && desired[i] !== null) {
      upper[i] = Math.min(upper[i], desired[i] as number);
    }
  }

  // Least-squares ride: the gains closest to desired subject to
  // |g[i+1]-g[i]| <= maxStepDb and each segment's bounds. Dykstra's
  // algorithm (projection onto the intersection of the bound box and each
  // adjacent-pair slab, with correction terms) finds that optimum; plain
  // cyclic projection would stop at an arbitrary feasible, asymmetric ride.
  if (n > 1) {
    const boxCorrection = new Array<number>(n).fill(0);
    const pairCorrections = Array.from({ length: n - 1 }, () =>
      new Array<number>(n).fill(0),
    );
    for (let iteration = 0; iteration < 2000; iteration++) {
      let maxChange = 0;
      const project = (correction: number[], apply: (v: number[]) => void) => {
        const shifted = gains.map((g, i) => g + correction[i]);
        const before = [...shifted];
        apply(shifted);
        for (let i = 0; i < n; i++) {
          correction[i] = before[i] - shifted[i];
          maxChange = Math.max(maxChange, Math.abs(shifted[i] - gains[i]));
          gains[i] = shifted[i];
        }
      };
      project(boxCorrection, (v) => {
        for (let i = 0; i < n; i++) v[i] = clamp(v[i], lower[i], upper[i]);
      });
      for (let i = 0; i < n - 1; i++) {
        project(pairCorrections[i], (v) => {
          const diff = v[i + 1] - v[i];
          const excess = Math.abs(diff) - maxStepDb;
          if (excess > 0) {
            const shift = (Math.sign(diff) * excess) / 2;
            v[i] += shift;
            v[i + 1] -= shift;
          }
        });
      }
      if (maxChange <= 1e-12) break;
    }
    // If the bounds make the step limit infeasible Dykstra cannot settle;
    // the ceiling/bounds still win in the reported gains.
    for (let i = 0; i < n; i++) gains[i] = clamp(gains[i], lower[i], upper[i]);
  }

  let maxAdjacentStepDb = 0;
  for (let i = 0; i < n - 1; i++) {
    maxAdjacentStepDb = Math.max(maxAdjacentStepDb, Math.abs(gains[i + 1] - gains[i]));
  }

  const planned: SegmentGain[] = segments.map((segment, i) => {
    const integrated = levelOrNull(segment.integratedLufs);
    const cap = truePeakCaps[i];
    return {
      index: i,
      id: segment.id ?? null,
      role: segment.role ?? 'normal',
      silent: integrated === null,
      roleTargetLufs: roleTargets[i],
      desiredGainDb: desired[i],
      gainDb: gains[i],
      gainLinear: dbToLinear(gains[i]),
      predictedLufs: integrated !== null ? integrated + gains[i] : null,
      truePeakCapped:
        cap !== null &&
        desired[i] !== null &&
        roleTargets[i] - (integrated as number) > cap &&
        gains[i] >= cap - 1e-9,
    };
  });

  return {
    segments: planned,
    targetLufs,
    maxStepDb,
    maxAdjacentStepDb,
    stepLimitRespected: maxAdjacentStepDb <= maxStepDb + 1e-9,
    smoothed: planned.some(
      (s) => s.desiredGainDb !== null && Math.abs(s.gainDb - s.desiredGainDb) > 0.01,
    ),
  };
}
