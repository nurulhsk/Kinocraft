import type { AudioMasterConfig } from '../types/studio';
import { normalizeAudioMaster } from './audioMaster';
import type { PulseSegmentBrain } from './pulseAdvancedDirector';
import type { PulseSegmentDecision } from './pulseSceneDirector';
import { decideMusicEqPocket } from './audioDynamics';
import { planAmbienceContinuity, requestsSilence, type AmbienceBedKind } from './audioAmbienceSync';

/**
 * Audio Engine autonomous intelligence (owner order 2026-12-22:
 * Vector Forge done for now; next engine to most-advanced autonomous
 * professional level). PulseCut instructs tone/arc/energy per segment;
 * the Audio Engine itself decides the mix: music intensity, ducking,
 * loudness target, EQ pocket, compression, ambience level, foley
 * budget and transition sound — with voice intelligibility as the
 * hard constraint. Autonomous is the default; a manual AudioMaster
 * config (enabled by the user) always wins and is never overwritten.
 * Deterministic, offline, no external model/API. Nothing inbuilt is
 * removed: VoxScore, KinetiFoley and AudioMaster keep executing, this
 * layer only decides their parameters professionally.
 */

export interface AudioSegmentMix {
  segmentIndex: number;
  /** Normal offline voiceover requests apply accompaniment decisions only:
   * preserve the existing narration gain and processing path. Old saved
   * full-mix metadata intentionally retains its established behavior. */
  scope?: 'accompaniment-only';
  /** Music bed level 0..1 before ducking. */
  musicLevel: number;
  /** Music ducking depth under narration, dB (positive = reduction). */
  duckDepthDb: number;
  duckAttackMs: number;
  duckHoldMs: number;
  duckReleaseMs: number;
  duckLookaheadMs: number;
  /** Foley level 0..1 and cue budget for the segment. */
  foleyLevel: number;
  foleyBudget: number;
  /** Ambience bed level dB under voice (negative), 0 = none. */
  ambienceDb: number;
  ambienceBed: AmbienceBedKind;
  /** Integrated loudness target for dialogue, LUFS. */
  loudnessTargetLufs: number;
  truePeakCeilingDbtp: number;
  /** Music EQ pocket cut in the speech presence band. */
  eqPocket: { freqHz: number; gainDb: number; q: number };
  voiceChain: {
    highPassHz: number;
    presenceGainDb: number;
    deEssDb: number;
    compThresholdDb: number;
    compRatio: number;
    compAttackMs: number;
    compReleaseMs: number;
  };
  transition: 'none' | 'whoosh' | 'stinger' | 'riser' | 'breath';
  transitionLevelDb: number;
  /** Speech density 0..1 (words per second, normalised). */
  speechDensity: number;
  silence: boolean;
  reasons: string[];
}

export interface AudioMixPlan {
  version: 1;
  segments: AudioSegmentMix[];
  /** Whole-video AudioMaster config derived autonomously. */
  master: AudioMasterConfig;
  qc: { checked: number; repairs: string[] };
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const round2 = (v: number) => Math.round(v * 100) / 100;


export function speechDensityOf(caption: string, durationSec: number): number {
  const words = caption.trim().split(/\s+/).filter(Boolean).length;
  if (!words || !Number.isFinite(durationSec) || durationSec <= 0) return 0;
  // ~2.6 words/sec is dense narration; normalise against it.
  return clamp(words / durationSec / 2.6, 0, 1);
}

/** Decide one segment's mix from PulseCut's instruction. */
export function decideSegmentMix(
  decision: PulseSegmentDecision,
  brain: PulseSegmentBrain | undefined,
  previous?: AudioSegmentMix,
): AudioSegmentMix {
  const reasons: string[] = [];
  const energy = clamp(brain?.energy ?? 0.4, 0, 1);
  const musicIntensity = clamp(brain?.musicIntensity ?? 0.4, 0, 1);
  const emotion = clamp(brain?.emotionIntensity ?? 0.35, 0, 1);
  const density = speechDensityOf(decision.caption, decision.timing.durationSec);
  const silence = requestsSilence(decision.caption) || /\bno music\b/i.test(decision.caption);
  const arc = decision.arc;
  const tone = decision.tone;

  // Music level is a SECTION trim on top of VoxScore's own
  // baseVolume + speech ducking, not a second absolute level:
  // the old 0.22-based scale multiplied three attenuations
  // together and the royalty bed landed near 0.03-0.05 under
  // voice — present on paper, inaudible to Alisha (2026-12-24).
  // Floor keeps every non-silent section's bed hearable; VoxScore
  // ducking still protects the words.
  let musicLevel = 0.55 + musicIntensity * 0.45 + (arc === 'conflict' ? 0.08 : arc === 'turn' ? 0.04 : 0);
  musicLevel *= 1 - density * 0.18;
  if (tone === 'loss' || tone === 'fear') musicLevel *= 0.85;
  if (silence) musicLevel = 0;
  musicLevel = clamp(musicLevel, silence ? 0 : 0.45, 0.95);
  reasons.push(silence ? 'silence directed: music and foley stand down'
    : `music ${musicLevel.toFixed(2)} from intensity ${musicIntensity.toFixed(2)}, density ${density.toFixed(2)}`);

  // Ducking: deeper + faster when speech dense; gentle bloom release
  // on breath/pause beats so music breathes between lines.
  const duckDepthDb = silence ? 0 : round2(clamp(6 + density * 7 + emotion * 2, 5, 15));
  const duckAttackMs = Math.round(clamp(90 - density * 55, 25, 120));
  const duckHoldMs = Math.round(clamp(140 + density * 160, 120, 340));
  const duckReleaseMs = Math.round(clamp(
    brain?.retentionBeat === 'breath' ? 700 : 380 + (1 - energy) * 320, 300, 900));
  const duckLookaheadMs = Math.round(clamp(60 + density * 90, 50, 180));

  // Foley: budget by duration/energy, level under voice, none in silence.
  const dur = decision.timing.durationSec;
  const foleyBudget = silence || dur < 1.2 ? 0
    : dur >= 4 && energy > 0.65 ? 2 : 1;
  // Same gain-budget rule for Foley: cue volume (~0.55) and the
  // speech duck already attenuate, so this trim needs an audible
  // floor or layer in/out sounds vanish under narration.
  const foleyLevel = silence ? 0 : round2(clamp(0.7 + energy * 0.25 - density * 0.1, 0.6, 0.9));

  // Ambience sits well under voice; a touch more in calm/wonder.
  const ambienceDb = silence ? 0
    : round2(clamp(-30 + (tone === 'wonder' || tone === 'relief' ? 5 : 0) + energy * 3 - density * 4, -34, -20));

  // Loudness: dialogue-forward target, climax may sit 1 LU hotter,
  // never past true-peak ceiling.
  const loudnessTargetLufs = arc === 'conflict' ? -15 : tone === 'loss' ? -17 : -16;
  const truePeakCeilingDbtp = -1;

  // EQ pocket in music at speech presence, decided by the dynamics
  // module from duck depth + speech density.
  const pocket = decideMusicEqPocket({ duckDepthDb, speechDensity: density }).pocket;
  const eqPocket = silence
    ? { freqHz: pocket.frequencyHz, gainDb: 0, q: pocket.q }
    : { freqHz: pocket.frequencyHz, gainDb: round2(clamp(pocket.gainDb, -9, -1)), q: pocket.q };

  // Voice chain: firmer compression when pacing is rapid/dense,
  // gentler for slow emotional lines.
  const rapid = brain?.pacing === 'rapid' || density > 0.75;
  const voiceChain = {
    highPassHz: tone === 'loss' ? 70 : 80,
    presenceGainDb: round2(clamp(1.5 + density * 2.5, 1, 4.5)),
    deEssDb: round2(clamp(1 + density * 2, 0.5, 3.5)),
    compThresholdDb: Math.round(clamp(-20 + density * 4 - emotion * 2, -24, -14)),
    compRatio: round2(clamp(rapid ? 3.5 : 2.4 + density, 2, 4.5)),
    compAttackMs: rapid ? 6 : 12,
    compReleaseMs: Math.round(clamp(160 + (1 - energy) * 140, 140, 340)),
  };

  // Transition sound: chapter/topic shift earns a stinger, turn a
  // riser, breath a soft breath, ordinary cuts stay clean.
  let transition: AudioSegmentMix['transition'] = 'none';
  if (!silence && decision.index > 0) {
    if (decision.topicShift || decision.chapter) transition = 'stinger';
    else if (arc === 'turn') transition = 'riser';
    else if (brain?.retentionBeat === 'pattern-interrupt') transition = 'whoosh';
    else if (brain?.retentionBeat === 'breath') transition = 'breath';
  }
  const transitionLevelDb = transition === 'none' ? 0
    : round2(clamp(-16 + energy * 5, -18, -9));
  if (transition !== 'none') reasons.push(`${transition} transition at ${transitionLevelDb} dB`);

  const mix: AudioSegmentMix = {
    segmentIndex: decision.index,
    musicLevel: round2(musicLevel),
    duckDepthDb, duckAttackMs, duckHoldMs, duckReleaseMs, duckLookaheadMs,
    foleyLevel, foleyBudget, ambienceDb, ambienceBed: 'none',
    loudnessTargetLufs, truePeakCeilingDbtp,
    eqPocket, voiceChain, transition, transitionLevelDb,
    speechDensity: round2(density), silence, reasons,
  };

  // Continuity: music level may not jump abruptly between neighbours
  // (a human mixer rides the fader, never slams it), except into or
  // out of directed silence.
  if (previous && !silence && !previous.silence) {
    const maxStep = arc === 'conflict' || arc === 'turn' ? 0.22 : 0.14;
    const delta = mix.musicLevel - previous.musicLevel;
    if (Math.abs(delta) > maxStep) {
      mix.musicLevel = round2(previous.musicLevel + Math.sign(delta) * maxStep);
      mix.reasons.push(`music step smoothed to ${mix.musicLevel} for continuity`);
    }
  }
  return mix;
}

/** Whole-video autonomous mix plan + derived AudioMaster config. */
export function planAutonomousAudioMix(
  decisions: readonly PulseSegmentDecision[],
  brainSegments: readonly PulseSegmentBrain[] = [],
): AudioMixPlan {
  const segments: AudioSegmentMix[] = [];
  for (const d of decisions) {
    segments.push(decideSegmentMix(d, brainSegments[d.index], segments[segments.length - 1]));
  }
  // Ambience beds with continuity (persist/crossfade, never abrupt),
  // decided from caption + energy by the ambience module.
  const beds = planAmbienceContinuity(decisions.map((d, i) => ({
    caption: d.caption,
    durationSec: d.timing.durationSec,
    energy: brainSegments[i]?.energy ?? 0.5,
  })));
  segments.forEach((s, i) => {
    const bed = beds[i];
    if (bed && !s.silence) {
      s.ambienceBed = bed.bed;
      if (bed.levelDb !== null) s.ambienceDb = round2(clamp(bed.levelDb, -34, -18));
      if (bed.bed !== 'none') s.reasons.push(`ambience ${bed.bed} at ${s.ambienceDb}dB (${bed.continuity})`);
    }
  });
  const repairs: string[] = [];
  // QC: voice intelligibility floor — if music + shallow duck would
  // mask dense speech anywhere, deepen duck and note the repair.
  for (const s of segments) {
    if (!s.silence && s.speechDensity > 0.7 && s.musicLevel > 0.55 && s.duckDepthDb < 10) {
      s.duckDepthDb = 11;
      s.reasons.push('QC: duck deepened to protect dense narration');
      repairs.push(`segment ${s.segmentIndex}: duck deepened for intelligibility`);
    }
    if (s.transition !== 'none' && s.transitionLevelDb > -9) {
      s.transitionLevelDb = -9;
      repairs.push(`segment ${s.segmentIndex}: transition level capped`);
    }
  }
  const audible = segments.filter(s => !s.silence);
  const avg = (f: (s: AudioSegmentMix) => number) =>
    audible.length ? audible.reduce((a, s) => a + f(s), 0) / audible.length : 0;
  const master = normalizeAudioMaster({
    enabled: true,
    voice: 1,
    music: round2(clamp(avg(s => s.musicLevel) + 0.15, 0.2, 0.85)),
    foley: round2(clamp(avg(s => s.foleyLevel) + 0.1, 0.2, 0.85)),
    // AudioMaster duck is a 0..1 fraction; map mean dB depth onto it.
    musicDuck: round2(clamp(avg(s => s.duckDepthDb) / 18, 0.25, 0.8)),
    foleyDuck: round2(clamp(avg(s => s.duckDepthDb) / 22, 0.2, 0.7)),
    headroom: 0.9,
  });
  return { version: 1, segments, master, qc: { checked: segments.length, repairs } };
}

/**
 * Autonomous default with manual override winning: if the user has
 * enabled their own AudioMaster config, return it untouched; only
 * when they have not does the engine's derived master apply.
 */
export function effectiveAudioMaster(
  manual: AudioMasterConfig | undefined,
  plan: AudioMixPlan,
): { config: AudioMasterConfig; source: 'manual' | 'autonomous' } {
  if (manual?.enabled) return { config: normalizeAudioMaster(manual), source: 'manual' };
  return { config: plan.master, source: 'autonomous' };
}
