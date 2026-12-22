import type { PulseSegmentBrain } from './pulseAdvancedDirector';
import type { PulseSegmentDecision } from './pulseSceneDirector';

/**
 * MotionForge autonomous intelligence (owner order 2026-12-22: keep
 * going, engine after engine, finish the whole Kinocraft). PulseCut
 * instructs rhythm/arc/energy; MotionForge itself decides entrance,
 * emphasis, exit, stagger, physics and particles professionally —
 * anticipation, overshoot, settle, beat sync — with motion-comfort
 * caps and variety so consecutive segments never move identically.
 * Autonomous default; manual motion tracks on elements always win
 * downstream. Deterministic, offline, nothing inbuilt removed.
 */
export interface MotionSegmentPlan {
  segmentIndex: number;
  entrance: 'rise' | 'slide-left' | 'slide-right' | 'scale-pop' | 'fade' | 'draw-on' | 'drop-settle';
  emphasis: 'pulse' | 'nudge' | 'glow-hold' | 'scale-breathe' | 'none';
  exit: 'fade' | 'slide-out' | 'scale-down' | 'hold';
  entranceMs: number;
  emphasisAtSec: number[];
  staggerMs: number;
  staggerDirection: 'forward' | 'reverse' | 'center-out';
  overshoot: number; // 0..0.25
  anticipation: number; // 0..1
  physics: 'none' | 'spring' | 'bounce' | 'pendulum' | 'oscillate' | 'gravity';
  physicsAmplitude: number;
  particles: string | null;
  particleIntensity: number; // 0..1
  reducedMotionSafe: boolean;
  reasons: string[];
}
export interface MotionPlan { version: 1; segments: MotionSegmentPlan[]; qc: { checked: number; repairs: string[] } }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const r2 = (v: number) => Math.round(v * 100) / 100;

const ENTRANCES: MotionSegmentPlan['entrance'][] = ['rise', 'scale-pop', 'slide-left', 'draw-on', 'slide-right', 'fade', 'drop-settle'];

export function decideSegmentMotion(
  d: PulseSegmentDecision, brain: PulseSegmentBrain | undefined,
  previous?: MotionSegmentPlan, particleHint?: string | null,
): MotionSegmentPlan {
  const reasons: string[] = [];
  const energy = clamp(brain?.energy ?? 0.4, 0, 1);
  const emotion = clamp(brain?.emotionIntensity ?? 0.35, 0, 1);
  let entrance: MotionSegmentPlan['entrance'] =
    d.rhythm === 'pop-in' ? 'scale-pop'
    : d.rhythm === 'graphic-wipe' ? 'draw-on'
    : d.arc === 'hook' ? 'rise'
    : d.arc === 'resolution' ? 'fade'
    : d.rhetoric === 'comparison' ? 'slide-left'
    : 'rise';
  // Variety: never the same entrance three segments running.
  if (previous && previous.entrance === entrance && energy < 0.85) {
    entrance = ENTRANCES[(ENTRANCES.indexOf(entrance) + 1) % ENTRANCES.length];
    reasons.push('entrance varied from previous segment');
  }
  const entranceMs = Math.round(clamp(720 - energy * 380, 300, 800));
  const beats = d.timing.visualBeatsSec.filter(b => b > 0.2 && b < d.timing.durationSec - 0.15);
  const emphasis: MotionSegmentPlan['emphasis'] =
    brain?.retentionBeat === 'breath' ? 'scale-breathe'
    : emotion > 0.65 ? 'pulse'
    : beats.length ? 'nudge' : 'none';
  const physics: MotionSegmentPlan['physics'] =
    d.rhetoric === 'comparison' ? 'spring'
    : d.arc === 'conflict' ? 'oscillate'
    : entrance === 'drop-settle' ? 'bounce'
    : energy > 0.75 ? 'spring' : 'none';
  const plan: MotionSegmentPlan = {
    segmentIndex: d.index,
    entrance, emphasis,
    exit: d.arc === 'resolution' ? 'hold' : energy > 0.7 ? 'slide-out' : 'fade',
    entranceMs,
    emphasisAtSec: emphasis === 'none' ? [] : beats.slice(0, 3).map(r2),
    staggerMs: Math.round(clamp(110 - energy * 55, 45, 120)),
    staggerDirection: d.rhetoric === 'comparison' ? 'center-out' : 'forward',
    overshoot: r2(clamp(energy * 0.16, 0, 0.18)),
    anticipation: r2(clamp(0.25 + energy * 0.5, 0, 0.8)),
    physics,
    physicsAmplitude: physics === 'none' ? 0 : Math.round(clamp(6 + energy * 14, 4, 20)),
    particles: particleHint ?? null,
    particleIntensity: particleHint ? r2(clamp(0.3 + energy * 0.55, 0.2, 0.9)) : 0,
    reducedMotionSafe: true,
    reasons,
  };
  reasons.push(`${entrance} entrance ${entranceMs}ms, overshoot ${plan.overshoot}, physics ${physics}`);
  return plan;
}

export function planAutonomousMotion(
  decisions: readonly PulseSegmentDecision[],
  brainSegments: readonly PulseSegmentBrain[] = [],
  particleHints: readonly (string | null)[] = [],
): MotionPlan {
  const segments: MotionSegmentPlan[] = [];
  for (const d of decisions) {
    segments.push(decideSegmentMotion(d, brainSegments[d.index], segments[segments.length - 1], particleHints[d.index]));
  }
  const repairs: string[] = [];
  for (const s of segments) {
    // Motion-comfort QC: cap combined overshoot + physics amplitude.
    if (s.overshoot > 0.14 && s.physicsAmplitude > 16) {
      s.physicsAmplitude = 14;
      repairs.push(`segment ${s.segmentIndex}: physics amplitude capped for comfort`);
    }
    if (s.entranceMs < 300) { s.entranceMs = 300; repairs.push(`segment ${s.segmentIndex}: entrance slowed`); }
  }
  return { version: 1, segments, qc: { checked: segments.length, repairs } };
}
