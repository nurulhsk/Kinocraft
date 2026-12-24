/**
 * MotionForge timing intelligence.
 *
 * Pure, deterministic helpers for professional animation timing: an easing
 * library (cubic-bezier presets plus back / elastic / bounce), anticipation +
 * overshoot + settle keyframe plans, stagger scheduling with narration-beat
 * synchronisation, duration decisions from distance / energy / pacing,
 * reduced-motion variants, and a motion-sickness safety audit of a pose curve.
 *
 * Conventions:
 * - Times are in seconds, angles in degrees, positions in pixels unless the
 *   caller consistently uses another unit (the audit caps are then in that
 *   unit per second).
 * - Easing inputs are progress values; anything outside [0, 1] is clamped and
 *   every easing returns exactly 0 at 0 and exactly 1 at 1.
 * - Overshooting easings are hard-bounded, so no easing can fling a layer an
 *   unbounded distance past its target.
 * - Invalid numbers never propagate: every public entry point sanitises its
 *   inputs to finite values.
 */

// ---------------------------------------------------------------------------
// Small numeric helpers
// ---------------------------------------------------------------------------

const finiteOr = (value: number | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const clamp = (value: number | undefined, min: number, max: number, fallback: number): number =>
  Math.min(max, Math.max(min, finiteOr(value, fallback)));

const clamp01 = (value: number): number => clamp(value, 0, 1, 0);

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Hard output bound for every overshooting easing. */
export const MAX_EASING_OVERSHOOT = 0.35;

const boundEasing = (value: number): number =>
  clamp(value, -MAX_EASING_OVERSHOOT, 1 + MAX_EASING_OVERSHOOT, 0);

// ---------------------------------------------------------------------------
// Easing library
// ---------------------------------------------------------------------------

export interface CubicBezier {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type BezierEasingName =
  | 'linear'
  | 'ease'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'ease-in-cubic'
  | 'ease-out-cubic'
  | 'ease-in-out-cubic'
  | 'ease-out-quint'
  | 'ease-in-out-quint'
  | 'gentle'
  | 'snappy'
  | 'dramatic';

export type BackEasingName = 'back-in' | 'back-out' | 'back-in-out';
export type ElasticEasingName = 'elastic-in' | 'elastic-out' | 'elastic-in-out';
export type BounceEasingName = 'bounce-in' | 'bounce-out' | 'bounce-in-out';

export type EasingName =
  | BezierEasingName
  | BackEasingName
  | ElasticEasingName
  | BounceEasingName;

/**
 * Cubic-bezier control points for the bezier presets, tuned for documentary /
 * explainer motion: `gentle` barely accelerates (calm camera-adjacent moves),
 * `snappy` arrives fast and settles long (UI-like emphasis), `dramatic`
 * holds, then commits.
 *
 * Every preset belongs to the same bounded-velocity family as the renderer
 * (timeline/transitions/camera sine easings): peak velocity stays under
 * ~2.25x the average, so no preset is stuck-then-rush. The stock CSS /
 * easings.net cubic and quint curves peak at 3-6x (ease-out-quint covers
 * 76% of travel in the first quarter; snappy 83%) — that lurch is exactly
 * the jitter the sine rounds removed from the renderer, so the names keep
 * their strength ordering (quint commits harder than cubic, cubic harder
 * than the sine pair) while the curves stay inside the family. Ease-in and
 * ease-out are exact mirrors, as are the cubic pair. The in-out variants
 * keep zero endpoint velocity (y1 = 0, y2 = 1) so keyframe joins and
 * turnarounds pass through rest instead of spiking acceleration.
 */
export const BEZIER_EASING_PRESETS: Readonly<Record<BezierEasingName, CubicBezier>> =
  Object.freeze({
    linear: { x1: 0, y1: 0, x2: 1, y2: 1 },
    ease: { x1: 0.35, y1: 0.25, x2: 0.35, y2: 1 },
    'ease-in': { x1: 0.47, y1: 0, x2: 0.745, y2: 0.715 },
    'ease-out': { x1: 0.255, y1: 0.285, x2: 0.53, y2: 1 },
    'ease-in-out': { x1: 0.37, y1: 0, x2: 0.63, y2: 1 },
    'ease-in-cubic': { x1: 0.5, y1: 0, x2: 0.7, y2: 0.5 },
    'ease-out-cubic': { x1: 0.3, y1: 0.5, x2: 0.5, y2: 1 },
    'ease-in-out-cubic': { x1: 0.52, y1: 0, x2: 0.48, y2: 1 },
    'ease-out-quint': { x1: 0.3, y1: 0.6, x2: 0.4, y2: 1 },
    'ease-in-out-quint': { x1: 0.55, y1: 0, x2: 0.45, y2: 1 },
    gentle: { x1: 0.35, y1: 0.45, x2: 0.45, y2: 1 },
    snappy: { x1: 0.35, y1: 0.65, x2: 0.45, y2: 1 },
    dramatic: { x1: 0.46, y1: 0, x2: 0.4, y2: 1 },
  });

export const EASING_NAMES: readonly EasingName[] = Object.freeze([
  ...(Object.keys(BEZIER_EASING_PRESETS) as BezierEasingName[]),
  'back-in',
  'back-out',
  'back-in-out',
  'elastic-in',
  'elastic-out',
  'elastic-in-out',
  'bounce-in',
  'bounce-out',
  'bounce-in-out',
]);

const isBezierName = (name: EasingName): name is BezierEasingName =>
  Object.prototype.hasOwnProperty.call(BEZIER_EASING_PRESETS, name);

/**
 * Evaluate a CSS-style cubic-bezier easing at progress `t`.
 * x control points are clamped to [0, 1] (as in CSS, keeping x monotonic so
 * the curve is a function); y control points are clamped to [-0.6, 1.6] and
 * the output is hard-bounded to [-MAX_EASING_OVERSHOOT, 1 + that].
 */
export function cubicBezierEasing(bezier: CubicBezier, t: number): number {
  const progress = clamp01(t);
  if (progress === 0 || progress === 1) return progress;
  const x1 = clamp(bezier?.x1, 0, 1, 0.25);
  const x2 = clamp(bezier?.x2, 0, 1, 0.25);
  const y1 = clamp(bezier?.y1, -0.6, 1.6, 0.1);
  const y2 = clamp(bezier?.y2, -0.6, 1.6, 1);

  const sampleX = (u: number): number => {
    const v = 1 - u;
    return 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u;
  };
  const sampleY = (u: number): number => {
    const v = 1 - u;
    return 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u;
  };
  const sampleDerivativeX = (u: number): number => {
    const v = 1 - u;
    return 3 * v * v * x1 + 6 * v * u * (x2 - x1) + 3 * u * u * (1 - x2);
  };

  // Newton-Raphson first (fast, deterministic), bisection as the fallback.
  let u = progress;
  let solved = false;
  for (let i = 0; i < 8; i += 1) {
    const error = sampleX(u) - progress;
    if (Math.abs(error) < 1e-7) {
      solved = true;
      break;
    }
    const derivative = sampleDerivativeX(u);
    if (Math.abs(derivative) < 1e-7) break;
    u -= error / derivative;
    if (u < 0 || u > 1) break;
  }
  if (!solved) {
    let lo = 0;
    let hi = 1;
    u = progress;
    for (let i = 0; i < 32; i += 1) {
      const x = sampleX(u);
      if (Math.abs(x - progress) < 1e-7) break;
      if (x < progress) lo = u;
      else hi = u;
      u = (lo + hi) / 2;
    }
  }
  return boundEasing(sampleY(clamp01(u)));
}

export interface EasingOptions {
  /** Back-easing strength (CSS/GSAP `s`). Default 1.70158, clamped 0..2.5. */
  backStrength?: number;
  /** Elastic amplitude. Default 1, clamped 1..1.6. */
  elasticAmplitude?: number;
  /** Elastic period in progress units. Default 0.4, clamped 0.15..0.8. */
  elasticPeriod?: number;
}

/**
 * True damped spring released from rest: zero initial velocity, one
 * overshoot whose size is set by the damping ratio `zeta`, then a settle
 * that lands exactly on 1 (the linear term cancels the spring's small
 * residual at t = 1). This is the same family the renderer uses for its
 * spring/elastic easings (timeline.ts) and lyric elastic scale.
 *
 * The stock easings.net back/elastic curves this replaces were NOT
 * released from rest: back-out started at 4.7x average velocity and
 * covered 13.7% of travel in the first 60fps frame of a 0.55s entrance;
 * elastic-out peaked at 11.3x, covered 28% in that first frame and
 * overshot 27.5% — and at the clamped amplitude/period extremes it
 * peaked at 63x and jumped 135% of travel in one frame, slamming into
 * the hard output bound. recommendEasing directs back/elastic for
 * high-energy enter/exit/emphasis, so those lurches were reachable by
 * direction, not only by hand-picking. The spring forms keep the same
 * character and option ordering (more strength/amplitude = more
 * overshoot, shorter period = faster oscillation) with bounded velocity.
 */
const dampedSpring = (progress: number, zeta: number, omegaN: number): number => {
  const omegaD = omegaN * Math.sqrt(1 - zeta * zeta);
  const ratio = zeta / Math.sqrt(1 - zeta * zeta);
  const raw = (u: number): number =>
    1 -
    Math.exp(-zeta * omegaN * u) *
      (Math.cos(omegaD * u) + ratio * Math.sin(omegaD * u));
  return raw(progress) + (1 - raw(1)) * progress;
};

/**
 * Back easing: pulls back (in), overshoots (out), or both. Output bounded.
 * Strength maps to spring damping: the default 1.70158 keeps the stock
 * ~10% overshoot, maximum strength ~19%, near-zero strength barely
 * overshoots — but every strength is released from rest (peak velocity
 * ~3.1-4.2x, first 60fps frame of a 0.55s entrance ~2.5% of travel).
 */
export function backEasing(
  t: number,
  variant: 'in' | 'out' | 'in-out' = 'out',
  strength = 1.70158,
): number {
  const progress = clamp01(t);
  if (progress === 0 || progress === 1) return progress;
  const s = clamp(strength, 0, 2.5, 1.70158);
  const zeta = clamp(0.85 - 0.147 * s, 0.45, 0.85, 0.6);
  if (variant === 'out') return boundEasing(dampedSpring(progress, zeta, 7.5));
  if (variant === 'in') return boundEasing(1 - dampedSpring(1 - progress, zeta, 7.5));
  // In-out compresses each half into half the travel, which would halve
  // the under/overshoot; a looser spring compensates, as the stock
  // curve's 1.525x strength factor did.
  const looseZeta = Math.max(0.34, zeta - 0.12);
  if (progress < 0.5) {
    return boundEasing((1 - dampedSpring(1 - 2 * progress, looseZeta, 7.5)) / 2);
  }
  return boundEasing(0.5 + dampedSpring(2 * progress - 1, looseZeta, 7.5) / 2);
}

/**
 * Elastic easing: looser damped spring around the target, swinging back
 * below it before settling. Output bounded. Amplitude maps to damping
 * (default ~17% overshoot like the renderer's elastic, maximum ~24%);
 * period maps to spring frequency, clamped so even the shortest period
 * stays bounded (peak velocity < ~6.5x instead of the stock 63x).
 */
export function elasticEasing(
  t: number,
  variant: 'in' | 'out' | 'in-out' = 'out',
  amplitude = 1,
  period = 0.4,
): number {
  const progress = clamp01(t);
  if (progress === 0 || progress === 1) return progress;
  const a = clamp(amplitude, 1, 1.6, 1);
  const p = clamp(period, 0.15, 0.8, 0.4);
  const zeta = 0.5 - (a - 1) * (0.08 / 0.6);
  const omegaN = clamp(8.66 * Math.sqrt(0.4 / p), 6.5, 11, 8.66);
  if (variant === 'out') return boundEasing(dampedSpring(progress, zeta, omegaN));
  if (variant === 'in') return boundEasing(1 - dampedSpring(1 - progress, zeta, omegaN));
  // In-out: looser spring compensates the halved travel (see backEasing).
  const looseZeta = Math.max(0.32, zeta - 0.08);
  if (progress < 0.5) {
    return boundEasing((1 - dampedSpring(1 - 2 * progress, looseZeta, omegaN)) / 2);
  }
  return boundEasing(0.5 + dampedSpring(2 * progress - 1, looseZeta, omegaN) / 2);
}

/** Bounce easing: gravity bounces settling on the target. Output in [0, 1]. */
export function bounceEasing(
  t: number,
  variant: 'in' | 'out' | 'in-out' = 'out',
): number {
  const progress = clamp01(t);
  if (progress === 0 || progress === 1) return progress;
  const bounceOut = (u: number): number => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (u < 1 / d1) return n1 * u * u;
    if (u < 2 / d1) return n1 * (u -= 1.5 / d1) * u + 0.75;
    if (u < 2.5 / d1) return n1 * (u -= 2.25 / d1) * u + 0.9375;
    return n1 * (u -= 2.625 / d1) * u + 0.984375;
  };
  if (variant === 'out') return clamp01(bounceOut(progress));
  if (variant === 'in') return clamp01(1 - bounceOut(1 - progress));
  if (progress < 0.5) return clamp01((1 - bounceOut(1 - 2 * progress)) / 2);
  return clamp01(0.5 + bounceOut(2 * progress - 1) / 2);
}

/** Evaluate any named easing at progress `t`. Unknown names fall back to ease-out. */
export function easingByName(
  name: EasingName,
  t: number,
  options: EasingOptions = {},
): number {
  const progress = clamp01(t);
  if (progress === 0 || progress === 1) return progress;
  if (isBezierName(name)) return cubicBezierEasing(BEZIER_EASING_PRESETS[name], progress);
  switch (name) {
    case 'back-in':
      return backEasing(progress, 'in', options.backStrength);
    case 'back-out':
      return backEasing(progress, 'out', options.backStrength);
    case 'back-in-out':
      return backEasing(progress, 'in-out', options.backStrength);
    case 'elastic-in':
      return elasticEasing(progress, 'in', options.elasticAmplitude, options.elasticPeriod);
    case 'elastic-out':
      return elasticEasing(progress, 'out', options.elasticAmplitude, options.elasticPeriod);
    case 'elastic-in-out':
      return elasticEasing(progress, 'in-out', options.elasticAmplitude, options.elasticPeriod);
    case 'bounce-in':
      return bounceEasing(progress, 'in');
    case 'bounce-out':
      return bounceEasing(progress, 'out');
    case 'bounce-in-out':
      return bounceEasing(progress, 'in-out');
    default:
      return cubicBezierEasing(BEZIER_EASING_PRESETS['ease-out'], progress);
  }
}

/** True for easings that leave [0, 1] (back / elastic). Bounce stays inside. */
export function isOvershootingEasing(name: EasingName): boolean {
  return name.startsWith('back-') || name.startsWith('elastic-');
}

export interface EasingExtrema {
  min: number;
  max: number;
  /** How far below 0 the easing dips (>= 0). */
  undershoot: number;
  /** How far above 1 the easing rises (>= 0). */
  overshoot: number;
}

/** Deterministically sample an easing to measure its under/overshoot. */
export function easingExtrema(
  name: EasingName,
  options: EasingOptions = {},
  samples = 400,
): EasingExtrema {
  const count = Math.round(clamp(samples, 8, 10000, 400));
  let min = 0;
  let max = 1;
  for (let i = 0; i <= count; i += 1) {
    const value = easingByName(name, i / count, options);
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { min, max, undershoot: Math.max(0, -min), overshoot: Math.max(0, max - 1) };
}

/** Sample an easing into `count` evenly spaced values, endpoints included. */
export function sampleEasing(
  name: EasingName,
  count = 17,
  options: EasingOptions = {},
): number[] {
  const n = Math.max(2, Math.round(clamp(count, 2, 10001, 17)));
  return Array.from({ length: n }, (_, i) => easingByName(name, i / (n - 1), options));
}

export type MotionIntent = 'enter' | 'exit' | 'move' | 'emphasis';

/**
 * Pick an easing from intent + energy (0 = calm, 1 = punchy). Entrances
 * decelerate, exits accelerate away, moves ease both ends; high energy earns
 * a bounded overshoot. Reduced motion never overshoots.
 */
export function recommendEasing(input: {
  intent: MotionIntent;
  energy?: number;
  reducedMotion?: boolean;
}): EasingName {
  const energy = clamp01(input?.energy ?? 0.5);
  if (input?.reducedMotion) return input.intent === 'exit' ? 'ease-in' : 'ease-out';
  switch (input?.intent) {
    case 'exit':
      return energy > 0.7 ? 'back-in' : 'ease-in-cubic';
    case 'move':
      return energy > 0.7 ? 'dramatic' : 'ease-in-out-cubic';
    case 'emphasis':
      return energy > 0.7 ? 'elastic-out' : 'back-out';
    case 'enter':
    default:
      if (energy > 0.75) return 'back-out';
      if (energy > 0.45) return 'snappy';
      return 'ease-out-cubic';
  }
}

// ---------------------------------------------------------------------------
// Poses and anticipation / overshoot / settle keyframe plans
// ---------------------------------------------------------------------------

export interface Pose {
  x: number;
  y: number;
  scale: number;
  rotationDeg: number;
  opacity: number;
}

export const IDENTITY_POSE: Readonly<Pose> = Object.freeze({
  x: 0,
  y: 0,
  scale: 1,
  rotationDeg: 0,
  opacity: 1,
});

/** Fill a partial pose with identity defaults and sanitise every field. */
export function normalizePose(pose: Partial<Pose> | undefined): Pose {
  return {
    x: finiteOr(pose?.x, 0),
    y: finiteOr(pose?.y, 0),
    scale: clamp(pose?.scale, 0.01, 20, 1),
    rotationDeg: finiteOr(pose?.rotationDeg, 0),
    opacity: clamp(pose?.opacity, 0, 1, 1),
  };
}

const poseAtFactor = (from: Pose, to: Pose, factor: number): Pose => ({
  x: lerp(from.x, to.x, factor),
  y: lerp(from.y, to.y, factor),
  scale: clamp(lerp(from.scale, to.scale, factor), 0.01, 20, 1),
  rotationDeg: lerp(from.rotationDeg, to.rotationDeg, factor),
  opacity: clamp(lerp(from.opacity, to.opacity, factor), 0, 1, 1),
});

export type KeyframePhase = 'start' | 'anticipation' | 'overshoot' | 'settle' | 'end';

export interface MotionKeyframe {
  phase: KeyframePhase;
  /** Normalised position inside the plan, 0..1. */
  offset: number;
  timeSec: number;
  pose: Pose;
  /** Easing used from this keyframe to the next; null on the last keyframe. */
  easingToNext: EasingName | null;
}

export interface KeyframePlan {
  startSec: number;
  endSec: number;
  durationSec: number;
  from: Pose;
  to: Pose;
  /** Fraction of the travel pulled back before launching (0..0.25). */
  anticipation: number;
  /** Fraction of the travel passed beyond the target (0..0.2). */
  overshoot: number;
  keyframes: MotionKeyframe[];
}

export interface KeyframePlanInput {
  from: Partial<Pose>;
  to: Partial<Pose>;
  startSec?: number;
  durationSec: number;
  /** 0 = calm (barely any anticipation), 1 = punchy. Default 0.5. */
  energy?: number;
  /** Override anticipation fraction (0..0.25). */
  anticipation?: number;
  /** Override overshoot fraction (0..0.2). */
  overshoot?: number;
}

/**
 * Build a five-beat keyframe plan: start -> anticipation (pull back against
 * the direction of travel) -> overshoot (pass the target) -> settle (fall
 * slightly short) -> end exactly on target. Amounts scale with energy and
 * are capped, so even maximum energy stays tasteful. A zero-delta move
 * produces keyframes that never invent motion.
 */
export function planAnticipationOvershoot(input: KeyframePlanInput): KeyframePlan {
  const from = normalizePose(input?.from);
  const to = normalizePose(input?.to);
  const startSec = Math.max(0, finiteOr(input?.startSec, 0));
  const durationSec = clamp(input?.durationSec, 0.01, 60, 0.6);
  const energy = clamp01(input?.energy ?? 0.5);
  const anticipation = clamp(input?.anticipation, 0, 0.25, 0.04 + 0.07 * energy);
  const overshoot = clamp(input?.overshoot, 0, 0.2, 0.03 + 0.06 * energy);
  const settle = overshoot * 0.35;

  // Higher energy anticipates quicker and overshoots later (more hang time).
  const anticipationOffset = clamp(0.24 - 0.1 * energy, 0.1, 0.3, 0.19);
  const overshootOffset = clamp(0.66 + 0.1 * energy, 0.55, 0.82, 0.71);
  const settleOffset = clamp(overshootOffset + (1 - overshootOffset) * 0.55, 0.8, 0.95, 0.87);

  // Every segment eases in-out: anticipation and overshoot are turnarounds,
  // so velocity must pass through zero there rather than jump between
  // segments (which would spike acceleration at the joins).
  const beats: Array<{ phase: KeyframePhase; offset: number; factor: number; easing: EasingName | null }> = [
    { phase: 'start', offset: 0, factor: 0, easing: 'ease-in-out' },
    { phase: 'anticipation', offset: anticipationOffset, factor: -anticipation, easing: 'ease-in-out' },
    { phase: 'overshoot', offset: overshootOffset, factor: 1 + overshoot, easing: 'ease-in-out' },
    { phase: 'settle', offset: settleOffset, factor: 1 - settle, easing: 'ease-in-out' },
    { phase: 'end', offset: 1, factor: 1, easing: null },
  ];

  return {
    startSec,
    endSec: startSec + durationSec,
    durationSec,
    from,
    to,
    anticipation,
    overshoot,
    keyframes: beats.map((beat) => ({
      phase: beat.phase,
      offset: beat.offset,
      timeSec: startSec + beat.offset * durationSec,
      // Opacity should not dip/rise with anticipation/overshoot factors
      // beyond its own endpoints; poseAtFactor already clamps it to [0, 1],
      // and pinning the anticipation beat to the start opacity keeps fades clean.
      pose:
        beat.phase === 'anticipation'
          ? { ...poseAtFactor(from, to, beat.factor), opacity: from.opacity }
          : poseAtFactor(from, to, beat.factor),
      easingToNext: beat.easing,
    })),
  };
}

/** Sample a keyframe plan at an absolute time; holds before start / after end. */
export function sampleKeyframePlan(plan: KeyframePlan, timeSec: number): Pose {
  const frames = plan?.keyframes ?? [];
  if (frames.length === 0) return normalizePose(undefined);
  const t = finiteOr(timeSec, plan.startSec);
  if (t <= frames[0].timeSec) return { ...frames[0].pose };
  const last = frames[frames.length - 1];
  if (t >= last.timeSec) return { ...last.pose };
  for (let i = 0; i < frames.length - 1; i += 1) {
    const a = frames[i];
    const b = frames[i + 1];
    if (t >= a.timeSec && t <= b.timeSec) {
      const span = b.timeSec - a.timeSec;
      const local = span > 0 ? (t - a.timeSec) / span : 1;
      const eased = easingByName(a.easingToNext ?? 'linear', local);
      return {
        x: lerp(a.pose.x, b.pose.x, eased),
        y: lerp(a.pose.y, b.pose.y, eased),
        scale: clamp(lerp(a.pose.scale, b.pose.scale, eased), 0.01, 20, 1),
        rotationDeg: lerp(a.pose.rotationDeg, b.pose.rotationDeg, eased),
        opacity: clamp(lerp(a.pose.opacity, b.pose.opacity, eased), 0, 1, 1),
      };
    }
  }
  return { ...last.pose };
}

// ---------------------------------------------------------------------------
// Stagger scheduling (with narration-beat synchronisation)
// ---------------------------------------------------------------------------

export type StaggerDirection = 'forward' | 'reverse' | 'center-out' | 'edges-in' | 'seeded';
export type BeatSyncMode = 'none' | 'nearest' | 'next' | 'previous';

export interface NarrationWord {
  startSec: number;
  endSec?: number;
  /** Emphasis 0..1 from the narration analysis, if available. */
  stress?: number;
  text?: string;
}

/**
 * Extract musical beats from narration word timings: the first word, stressed
 * words, and words that start a phrase after a pause. Beats closer than
 * `minGapSec` are merged, keeping the more stressed one.
 */
export function narrationBeats(
  words: readonly NarrationWord[],
  options: { minGapSec?: number; stressThreshold?: number; pauseSec?: number } = {},
): number[] {
  const minGap = clamp(options.minGapSec, 0, 5, 0.18);
  const stressThreshold = clamp(options.stressThreshold, 0, 1, 0.55);
  const pause = clamp(options.pauseSec, 0, 10, 0.45);
  const sorted = (words ?? [])
    .filter((w) => Number.isFinite(w?.startSec))
    .map((w) => ({
      startSec: Math.max(0, w.startSec),
      endSec: Math.max(0, finiteOr(w.endSec, w.startSec)),
      stress: clamp01(w.stress ?? 0),
    }))
    .sort((a, b) => a.startSec - b.startSec);

  const candidates: Array<{ timeSec: number; stress: number }> = [];
  sorted.forEach((word, i) => {
    const phraseStart = i > 0 && word.startSec - sorted[i - 1].endSec >= pause;
    if (i === 0 || word.stress >= stressThreshold || phraseStart) {
      candidates.push({ timeSec: word.startSec, stress: word.stress });
    }
  });

  const beats: Array<{ timeSec: number; stress: number }> = [];
  for (const candidate of candidates) {
    const previous = beats[beats.length - 1];
    if (previous && candidate.timeSec - previous.timeSec < minGap) {
      if (candidate.stress > previous.stress) beats[beats.length - 1] = candidate;
    } else {
      beats.push(candidate);
    }
  }
  return beats.map((b) => b.timeSec);
}

export interface StaggerOptions {
  /** Item ids (or objects with ids). Takes precedence over `count`. */
  items?: readonly (string | { id: string })[];
  count?: number;
  startSec?: number;
  itemDurationSec?: number;
  /** Delay between successive items. Derived from totalWindowSec if omitted. */
  intervalSec?: number;
  /** Fit the whole stagger (including the last item) inside this window. */
  totalWindowSec?: number;
  direction?: StaggerDirection;
  /** Seed for the deterministic 'seeded' direction. Default 1. */
  seed?: number;
  /** Narration beats to snap starts onto (see narrationBeats). */
  beatsSec?: readonly number[];
  beatSync?: BeatSyncMode;
  /** Furthest a start may move to reach a beat. Default ~0.6 * interval. */
  maxBeatShiftSec?: number;
  /** Minimum gap between successive starts, enforced even after beat snapping. */
  minGapSec?: number;
}

export interface StaggerEntry {
  id: string;
  /** Index in the caller's original order. */
  index: number;
  /** Position in the stagger sequence (0 = first to start). */
  order: number;
  startSec: number;
  endSec: number;
  /** The beat this start snapped to, or null if unsnapped / sync off. */
  beatSec: number | null;
  /** startSec minus the un-snapped ideal start (0 when unsnapped). */
  shiftedSec: number;
}

export interface StaggerSchedule {
  /** Entries in the caller's original item order. */
  entries: StaggerEntry[];
  /** Item ids in start order. */
  sequence: string[];
  intervalSec: number;
  startSec: number;
  endSec: number;
  spanSec: number;
}

const seededOrder = (count: number, seed: number): number[] => {
  // mulberry32: tiny deterministic PRNG, same seed -> same shuffle.
  let state = (Math.floor(finiteOr(seed, 1)) >>> 0) || 1;
  const random = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
};

const staggerSequence = (count: number, direction: StaggerDirection, seed: number): number[] => {
  const indices = Array.from({ length: count }, (_, i) => i);
  const centre = (count - 1) / 2;
  switch (direction) {
    case 'reverse':
      return indices.reverse();
    case 'center-out':
      return indices.sort(
        (a, b) => Math.abs(a - centre) - Math.abs(b - centre) || a - b,
      );
    case 'edges-in':
      return indices.sort(
        (a, b) => Math.abs(b - centre) - Math.abs(a - centre) || a - b,
      );
    case 'seeded':
      return seededOrder(count, seed);
    case 'forward':
    default:
      return indices;
  }
};

/**
 * Schedule a stagger: each item starts `intervalSec` after the previous one
 * in the chosen direction, optionally snapped onto narration beats. Beat
 * snapping never reorders the sequence and always honours `minGapSec`; a
 * start that cannot reach a beat within `maxBeatShiftSec` stays ideal.
 */
export function scheduleStagger(options: StaggerOptions = {}): StaggerSchedule {
  const ids: string[] = options.items
    ? options.items.map((item, i) =>
        typeof item === 'string' ? item : String(item?.id ?? `item-${i}`),
      )
    : Array.from(
        { length: Math.round(clamp(options.count, 0, 10000, 0)) },
        (_, i) => `item-${i}`,
      );
  const count = ids.length;
  const startSec = Math.max(0, finiteOr(options.startSec, 0));
  const itemDurationSec = clamp(options.itemDurationSec, 0.01, 60, 0.5);
  const direction = options.direction ?? 'forward';
  const sequence = staggerSequence(count, direction, options.seed ?? 1);
  const rank = new Array<number>(count);
  sequence.forEach((index, order) => {
    rank[index] = order;
  });

  let intervalSec: number;
  if (options.intervalSec !== undefined) {
    intervalSec = clamp(options.intervalSec, 0, 10, 0.08);
  } else if (options.totalWindowSec !== undefined && count > 1) {
    const window = clamp(options.totalWindowSec, itemDurationSec, 600, itemDurationSec);
    intervalSec = Math.max(0, (window - itemDurationSec) / (count - 1));
  } else {
    intervalSec = 0.08;
  }

  const beatSync = options.beatSync ?? (options.beatsSec?.length ? 'nearest' : 'none');
  const beats = [...new Set((options.beatsSec ?? []).filter(Number.isFinite))]
    .map((b) => Math.max(0, b))
    .sort((a, b) => a - b);
  const maxShift = clamp(options.maxBeatShiftSec, 0, 10, Math.max(0.05, intervalSec * 0.6));
  const minGap = clamp(options.minGapSec, 0, 10, 0);

  const snapToBeat = (ideal: number): number | null => {
    if (beatSync === 'none' || beats.length === 0) return null;
    let best: number | null = null;
    for (const beat of beats) {
      const shift = beat - ideal;
      if (Math.abs(shift) > maxShift) continue;
      if (beatSync === 'next' && shift < -1e-9) continue;
      if (beatSync === 'previous' && shift > 1e-9) continue;
      if (best === null || Math.abs(shift) < Math.abs(best - ideal)) best = beat;
    }
    return best;
  };

  // Resolve starts in sequence order so min-gap enforcement is well-defined.
  const resolved = new Array<{ startSec: number; beatSec: number | null; ideal: number }>(count);
  let previousStart = Number.NEGATIVE_INFINITY;
  for (const index of sequence) {
    const ideal = startSec + rank[index] * intervalSec;
    let beat = snapToBeat(ideal);
    let start = beat ?? ideal;
    const earliest = previousStart + minGap;
    if (start < earliest) {
      // Snapping collided with the previous start: try the next reachable
      // beat, otherwise fall back to the earliest legal unsnapped start.
      const nextBeat =
        beatSync === 'none'
          ? undefined
          : beats.find((b) => b >= earliest && Math.abs(b - ideal) <= maxShift);
      if (nextBeat !== undefined) {
        beat = nextBeat;
        start = nextBeat;
      } else {
        beat = null;
        start = earliest;
      }
    }
    resolved[index] = { startSec: start, beatSec: beat, ideal };
    previousStart = start;
  }

  const entries: StaggerEntry[] = ids.map((id, index) => ({
    id,
    index,
    order: rank[index],
    startSec: resolved[index].startSec,
    endSec: resolved[index].startSec + itemDurationSec,
    beatSec: resolved[index].beatSec,
    shiftedSec: resolved[index].startSec - resolved[index].ideal,
  }));
  const endSec = entries.reduce((max, e) => Math.max(max, e.endSec), startSec);
  return {
    entries,
    sequence: sequence.map((index) => ids[index]),
    intervalSec,
    startSec,
    endSec,
    spanSec: endSec - startSec,
  };
}

// ---------------------------------------------------------------------------
// Duration decision
// ---------------------------------------------------------------------------

export type Pacing = 'calm' | 'standard' | 'brisk' | 'urgent';

const PACING_MULTIPLIER: Readonly<Record<Pacing, number>> = Object.freeze({
  calm: 1.35,
  standard: 1,
  brisk: 0.78,
  urgent: 0.58,
});

export interface DurationInput {
  /** Travel distance in pixels. */
  distancePx?: number;
  /** Frame diagonal the distance is judged against. Default 2203 (1920x1080). */
  viewportDiagonalPx?: number;
  /** Absolute rotation change in degrees. */
  rotationDeg?: number;
  /** End/start scale ratio (2 = doubles, 0.5 = halves). Default 1. */
  scaleRatio?: number;
  /** 0 = calm, 1 = punchy. Higher energy moves faster. Default 0.5. */
  energy?: number;
  pacing?: Pacing;
  /** Visual complexity 0..1; complex moves get reading time. Default 0. */
  complexity?: number;
  minSec?: number;
  maxSec?: number;
  /** Snap the result to this frame rate's grid. Default 60 (owner: everything 60fps, no jitter); 0 disables. */
  fps?: number;
}

export interface DurationDecision {
  durationSec: number;
  /** Duration before frame snapping. */
  rawDurationSec: number;
  /** distancePx / viewportDiagonalPx, clamped 0..2. */
  normalizedDistance: number;
  factors: {
    travelSec: number;
    rotationSec: number;
    scaleSec: number;
    complexitySec: number;
    energyFactor: number;
    pacingFactor: number;
  };
  /** Machine-readable reasons, e.g. 'long-travel', 'high-energy'. */
  rationale: string[];
}

/**
 * Decide how long a move should take. Duration grows with the square root of
 * normalised travel distance (perceived speed stays roughly constant), plus
 * allowances for rotation, scale change and complexity; energy and pacing
 * scale the whole thing. Result is clamped and snapped to the frame grid.
 */
export function decideDuration(input: DurationInput = {}): DurationDecision {
  const diagonal = clamp(input.viewportDiagonalPx, 100, 20000, 2203);
  const distance = clamp(input.distancePx, 0, 100000, 0);
  const normalizedDistance = clamp(distance / diagonal, 0, 2, 0);
  const energy = clamp01(input.energy ?? 0.5);
  const pacing = input.pacing ?? 'standard';
  const pacingFactor = PACING_MULTIPLIER[pacing] ?? 1;
  const complexity = clamp01(input.complexity ?? 0);

  const travelSec = 0.24 + 0.62 * Math.sqrt(Math.min(normalizedDistance, 1.5));
  const rotationSec = Math.min(Math.abs(finiteOr(input.rotationDeg, 0)) / 180, 1) * 0.18;
  const scaleRatio = clamp(input.scaleRatio, 0.05, 20, 1);
  const scaleSec = Math.min(Math.abs(Math.log2(scaleRatio)), 2) * 0.09;
  const complexitySec = complexity * 0.12;
  const energyFactor = 1.18 - 0.48 * energy;

  const minSec = clamp(input.minSec, 0.01, 10, 0.14);
  const maxSec = Math.max(minSec, clamp(input.maxSec, minSec, 30, 2.4));
  const raw = (travelSec + rotationSec + scaleSec + complexitySec) * energyFactor * pacingFactor;
  const rawDurationSec = clamp(raw, minSec, maxSec, minSec);

  const fps = clamp(input.fps, 0, 240, 60);
  let durationSec = rawDurationSec;
  const rationale: string[] = [];
  if (normalizedDistance >= 0.6) rationale.push('long-travel');
  else if (normalizedDistance <= 0.15) rationale.push('short-travel');
  if (rotationSec >= 0.09) rationale.push('large-rotation');
  if (scaleSec >= 0.045) rationale.push('scale-change');
  if (complexity >= 0.6) rationale.push('complex-visual');
  if (energy >= 0.7) rationale.push('high-energy');
  else if (energy <= 0.3) rationale.push('low-energy');
  if (pacing !== 'standard') rationale.push(`${pacing}-pacing`);
  if (raw !== rawDurationSec) rationale.push('clamped');
  if (fps > 0) {
    const snapped = Math.round(rawDurationSec * fps) / fps;
    if (snapped >= minSec && snapped <= maxSec && snapped !== rawDurationSec) {
      durationSec = snapped;
      rationale.push('frame-snapped');
    }
  }

  return {
    durationSec,
    rawDurationSec,
    normalizedDistance,
    factors: { travelSec, rotationSec, scaleSec, complexitySec, energyFactor, pacingFactor },
    rationale,
  };
}

// ---------------------------------------------------------------------------
// Reduced-motion variant
// ---------------------------------------------------------------------------

export interface MotionSpec {
  startSec: number;
  durationSec: number;
  from: Pose;
  to: Pose;
  easing: EasingName;
}

export interface ReducedMotionOptions {
  /** Fraction of the original travel kept. Default 0.25, clamped 0..1. */
  amplitudeScale?: number;
  /** Fraction of the original duration kept. Default 0.7, clamped 0.1..1. */
  durationScale?: number;
}

export interface ReducedMotionSpec extends MotionSpec {
  reducedMotion: true;
  amplitudeScale: number;
  durationScale: number;
  /** True when an overshooting easing was replaced with a calm one. */
  removedOvershoot: boolean;
}

/**
 * Reduced-motion variant of a move: the layer still ends exactly on target
 * (so layout/state are unchanged) but starts much closer to it, takes less
 * time, never rotates, and never overshoots. Opacity fades are preserved.
 */
export function reducedMotionVariant(
  spec: MotionSpec,
  options: ReducedMotionOptions = {},
): ReducedMotionSpec {
  const from = normalizePose(spec?.from);
  const to = normalizePose(spec?.to);
  const amplitudeScale = clamp(options.amplitudeScale, 0, 1, 0.25);
  const durationScale = clamp(options.durationScale, 0.1, 1, 0.7);
  const removedOvershoot = isOvershootingEasing(spec?.easing ?? 'ease-out');
  return {
    startSec: Math.max(0, finiteOr(spec?.startSec, 0)),
    durationSec: Math.max(0.05, clamp(spec?.durationSec, 0.01, 60, 0.6) * durationScale),
    from: {
      x: to.x - (to.x - from.x) * amplitudeScale,
      y: to.y - (to.y - from.y) * amplitudeScale,
      scale: clamp(to.scale - (to.scale - from.scale) * amplitudeScale, 0.01, 20, 1),
      rotationDeg: to.rotationDeg,
      opacity: from.opacity,
    },
    to,
    easing: removedOvershoot ? 'ease-out' : (spec?.easing ?? 'ease-out'),
    reducedMotion: true,
    amplitudeScale,
    durationScale,
    removedOvershoot,
  };
}

/**
 * Reduced-motion variant of a keyframe plan: every keyframe's deviation from
 * the final pose is scaled down (anticipation/overshoot become a whisper),
 * rotation is locked to the final rotation, and times are compressed. The
 * final keyframe is unchanged apart from its earlier arrival.
 */
export function reducedMotionPlan(
  plan: KeyframePlan,
  options: ReducedMotionOptions = {},
): KeyframePlan {
  const amplitudeScale = clamp(options.amplitudeScale, 0, 1, 0.25);
  const durationScale = clamp(options.durationScale, 0.1, 1, 0.7);
  const to = normalizePose(plan?.to);
  const startSec = Math.max(0, finiteOr(plan?.startSec, 0));
  const durationSec = Math.max(0.05, clamp(plan?.durationSec, 0.01, 60, 0.6) * durationScale);
  const damp = (pose: Pose): Pose => ({
    x: to.x + (pose.x - to.x) * amplitudeScale,
    y: to.y + (pose.y - to.y) * amplitudeScale,
    scale: clamp(to.scale + (pose.scale - to.scale) * amplitudeScale, 0.01, 20, 1),
    rotationDeg: to.rotationDeg,
    opacity: pose.opacity,
  });
  return {
    startSec,
    endSec: startSec + durationSec,
    durationSec,
    from: damp(normalizePose(plan?.from)),
    to,
    anticipation: (plan?.anticipation ?? 0) * amplitudeScale,
    overshoot: (plan?.overshoot ?? 0) * amplitudeScale,
    keyframes: (plan?.keyframes ?? []).map((frame) => ({
      ...frame,
      timeSec: startSec + frame.offset * durationSec,
      pose: damp(frame.pose),
      easingToNext:
        frame.easingToNext && isOvershootingEasing(frame.easingToNext)
          ? 'ease-out'
          : frame.easingToNext,
    })),
  };
}

// ---------------------------------------------------------------------------
// Motion-sickness safety audit
// ---------------------------------------------------------------------------

export interface PoseSample extends Partial<Pose> {
  timeSec: number;
}

export interface MotionCaps {
  /** Max translational speed, px/s. */
  maxVelocityPxPerSec: number;
  /** Max translational acceleration, px/s^2. */
  maxAccelerationPxPerSec2: number;
  /** Max rotation speed, deg/s. */
  maxAngularVelocityDegPerSec: number;
  /** Max |d(log scale)/dt|, per second (1 = e-fold per second). */
  maxScaleRatePerSec: number;
}

export const DEFAULT_MOTION_CAPS: Readonly<MotionCaps> = Object.freeze({
  maxVelocityPxPerSec: 2400,
  maxAccelerationPxPerSec2: 14000,
  maxAngularVelocityDegPerSec: 180,
  maxScaleRatePerSec: 2.5,
});

export type MotionViolationKind = 'velocity' | 'acceleration' | 'angular-velocity' | 'scale-rate';

export interface MotionViolation {
  kind: MotionViolationKind;
  /** Time of the worst offending segment. */
  timeSec: number;
  /** Worst measured value. */
  value: number;
  cap: number;
  /** value / cap (> 1). */
  severity: number;
  /** How many segments exceeded this cap. */
  segmentCount: number;
}

export interface MotionSafetyAudit {
  safe: boolean;
  caps: MotionCaps;
  sampleCount: number;
  durationSec: number;
  peakVelocityPxPerSec: number;
  peakAccelerationPxPerSec2: number;
  peakAngularVelocityDegPerSec: number;
  peakScaleRatePerSec: number;
  /** Worst violation per kind, empty when safe. */
  violations: MotionViolation[];
  /**
   * Stretch the duration by this factor (>= 1) to satisfy every cap:
   * velocity scales as 1/k, acceleration as 1/k^2 under a time stretch.
   */
  recommendedDurationScale: number;
}

export type MotionCurveInput =
  | { samples: readonly PoseSample[] }
  | {
      sample: (timeSec: number) => Partial<Pose>;
      durationSec: number;
      startSec?: number;
      sampleRateHz?: number;
    };

const wrapAngleDelta = (degrees: number): number => {
  let delta = degrees % 360;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
};

/**
 * Audit a pose curve (sampled poses, or a sampling function) against
 * motion-sickness caps on velocity, acceleration, angular velocity and
 * scale rate. Reports peaks, the worst violation of each kind, and the
 * duration stretch that would make the move safe.
 */
export function auditMotionSafety(
  input: MotionCurveInput,
  capsInput: Partial<MotionCaps> = {},
): MotionSafetyAudit {
  const caps: MotionCaps = {
    maxVelocityPxPerSec: clamp(capsInput.maxVelocityPxPerSec, 1, 1e9, DEFAULT_MOTION_CAPS.maxVelocityPxPerSec),
    maxAccelerationPxPerSec2: clamp(capsInput.maxAccelerationPxPerSec2, 1, 1e12, DEFAULT_MOTION_CAPS.maxAccelerationPxPerSec2),
    maxAngularVelocityDegPerSec: clamp(capsInput.maxAngularVelocityDegPerSec, 0.01, 1e6, DEFAULT_MOTION_CAPS.maxAngularVelocityDegPerSec),
    maxScaleRatePerSec: clamp(capsInput.maxScaleRatePerSec, 0.001, 1e4, DEFAULT_MOTION_CAPS.maxScaleRatePerSec),
  };

  let rawSamples: PoseSample[];
  if ('samples' in input && Array.isArray(input.samples)) {
    rawSamples = [...input.samples];
  } else if ('sample' in input && typeof input.sample === 'function') {
    const startSec = Math.max(0, finiteOr(input.startSec, 0));
    const durationSec = clamp(input.durationSec, 0, 3600, 0);
    const rate = clamp(input.sampleRateHz, 1, 480, 120);
    const steps = Math.min(20000, Math.max(1, Math.ceil(durationSec * rate)));
    rawSamples = Array.from({ length: steps + 1 }, (_, i) => {
      const timeSec = startSec + (durationSec * i) / steps;
      return { ...input.sample(timeSec), timeSec };
    });
  } else {
    rawSamples = [];
  }

  const samples = rawSamples
    .filter((s) => Number.isFinite(s?.timeSec))
    .map((s) => ({ timeSec: s.timeSec, pose: normalizePose(s) }))
    .sort((a, b) => a.timeSec - b.timeSec)
    .filter((s, i, all) => i === 0 || s.timeSec > all[i - 1].timeSec);

  const audit: MotionSafetyAudit = {
    safe: true,
    caps,
    sampleCount: samples.length,
    durationSec:
      samples.length > 1 ? samples[samples.length - 1].timeSec - samples[0].timeSec : 0,
    peakVelocityPxPerSec: 0,
    peakAccelerationPxPerSec2: 0,
    peakAngularVelocityDegPerSec: 0,
    peakScaleRatePerSec: 0,
    violations: [],
    recommendedDurationScale: 1,
  };
  if (samples.length < 2) return audit;

  interface Segment {
    midTimeSec: number;
    vx: number;
    vy: number;
    speed: number;
    angularSpeed: number;
    scaleRate: number;
  }
  const segments: Segment[] = [];
  for (let i = 0; i < samples.length - 1; i += 1) {
    const a = samples[i];
    const b = samples[i + 1];
    const dt = b.timeSec - a.timeSec;
    const vx = (b.pose.x - a.pose.x) / dt;
    const vy = (b.pose.y - a.pose.y) / dt;
    segments.push({
      midTimeSec: (a.timeSec + b.timeSec) / 2,
      vx,
      vy,
      speed: Math.hypot(vx, vy),
      angularSpeed: Math.abs(wrapAngleDelta(b.pose.rotationDeg - a.pose.rotationDeg)) / dt,
      scaleRate: Math.abs(Math.log(b.pose.scale / a.pose.scale)) / dt,
    });
  }

  const worst = new Map<MotionViolationKind, MotionViolation>();
  const record = (kind: MotionViolationKind, timeSec: number, value: number, cap: number): void => {
    if (value <= cap) return;
    const existing = worst.get(kind);
    if (!existing) {
      worst.set(kind, { kind, timeSec, value, cap, severity: value / cap, segmentCount: 1 });
    } else {
      existing.segmentCount += 1;
      if (value > existing.value) {
        existing.value = value;
        existing.timeSec = timeSec;
        existing.severity = value / cap;
      }
    }
  };

  for (const segment of segments) {
    audit.peakVelocityPxPerSec = Math.max(audit.peakVelocityPxPerSec, segment.speed);
    audit.peakAngularVelocityDegPerSec = Math.max(
      audit.peakAngularVelocityDegPerSec,
      segment.angularSpeed,
    );
    audit.peakScaleRatePerSec = Math.max(audit.peakScaleRatePerSec, segment.scaleRate);
    record('velocity', segment.midTimeSec, segment.speed, caps.maxVelocityPxPerSec);
    record('angular-velocity', segment.midTimeSec, segment.angularSpeed, caps.maxAngularVelocityDegPerSec);
    record('scale-rate', segment.midTimeSec, segment.scaleRate, caps.maxScaleRatePerSec);
  }
  for (let i = 0; i < segments.length - 1; i += 1) {
    const a = segments[i];
    const b = segments[i + 1];
    const dt = b.midTimeSec - a.midTimeSec;
    if (dt <= 0) continue;
    const acceleration = Math.hypot(b.vx - a.vx, b.vy - a.vy) / dt;
    audit.peakAccelerationPxPerSec2 = Math.max(audit.peakAccelerationPxPerSec2, acceleration);
    record('acceleration', b.midTimeSec, acceleration, caps.maxAccelerationPxPerSec2);
  }

  audit.violations = [...worst.values()].sort((a, b) => b.severity - a.severity);
  audit.safe = audit.violations.length === 0;
  audit.recommendedDurationScale = Math.max(
    1,
    audit.peakVelocityPxPerSec / caps.maxVelocityPxPerSec,
    Math.sqrt(audit.peakAccelerationPxPerSec2 / caps.maxAccelerationPxPerSec2),
    audit.peakAngularVelocityDegPerSec / caps.maxAngularVelocityDegPerSec,
    audit.peakScaleRatePerSec / caps.maxScaleRatePerSec,
  );
  return audit;
}
