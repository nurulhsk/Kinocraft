/**
 * Particle emission intelligence for MotionForge.
 *
 * Pure, deterministic and seeded: the same inputs always produce the same
 * plan and the same sampled particles, so a frame can be reproduced exactly
 * during scrubbing, export and tests. This module decides *how* particles
 * are emitted (rate, burst vs continuous, lifetime, life curves, forces,
 * performance budget, mood presets); rendering stays with particleForge.
 *
 * Coordinates and speeds are in normalized canvas units (0..1 across the
 * frame, units/second), matching particleFrame() in particleForge.ts.
 */
import { PARTICLE_PRESETS, type ParticleKind, type ParticleSettings } from './particleForge';

export type { ParticleKind };

export type DeviceTier = 'low' | 'medium' | 'high';
export type EmissionMode = 'continuous' | 'burst';
export type SceneMood =
  | 'calm'
  | 'joyful'
  | 'celebration'
  | 'dramatic'
  | 'mysterious'
  | 'melancholy'
  | 'tense'
  | 'tech';

export interface Vec2 {
  x: number;
  y: number;
}

/** One point on a size/opacity-over-life curve. `at` is life fraction 0..1. */
export interface CurveKeyframe {
  at: number;
  value: number;
}
export type LifeCurve = readonly CurveKeyframe[];

/**
 * Forces acting on every particle in a plan.
 * gravity/wind are accelerations in normalized units/second^2 (positive y
 * is down, as on canvas). drag is an exponential velocity decay rate
 * (1/second). turbulence is a seeded sinusoidal wander amplitude in
 * normalized units; it is windowed to zero at birth and death so a
 * respawning particle never jumps.
 */
export interface ForceField {
  gravity: Vec2;
  wind: Vec2;
  drag: number;
  turbulence: number;
}

export interface EmitterArea {
  /** Centre of the spawn area, normalized coordinates. */
  x: number;
  y: number;
  /** Half-extents of the spawn area; 0 spawns from a point/line. */
  spreadX: number;
  spreadY: number;
}

export interface EmissionPlan {
  kind: ParticleKind;
  mode: EmissionMode;
  seed: number;
  /** Mean emission rate. Continuous: particles/second. Burst: burstCount / burstIntervalSeconds. */
  ratePerSecond: number;
  /** Particles released per burst (0 in continuous mode). */
  burstCount: number;
  /** Seconds between burst starts (0 in continuous mode). Always >= lifetime, so bursts never stack past the cap. */
  burstIntervalSeconds: number;
  lifetimeSeconds: number;
  /** Fractional lifetime jitter, 0..0.9 (seeded per particle). */
  lifetimeVariance: number;
  /** Hard cap on simultaneously alive particles; never exceeded by sampling. */
  maxParticles: number;
  /** Particle slots actually simulated (<= maxParticles). */
  slotCount: number;
  emitter: EmitterArea;
  /** Mean initial speed, normalized units/second. */
  initialSpeed: number;
  /** Fractional initial-speed jitter, 0..0.9 (seeded per particle). */
  speedVariance: number;
  /** Mean initial direction, radians (0 = +x, PI/2 = down). */
  directionRadians: number;
  /** Total angular spread around the direction, radians (2*PI = radial). */
  spreadRadians: number;
  /** Base radius in the same units as ParticleSettings.size. */
  baseSize: number;
  sizeOverLife: LifeCurve;
  /** Peak opacity before the life curve and fade envelope, 0..1. */
  baseOpacity: number;
  opacityOverLife: LifeCurve;
  forces: ForceField;
  /** Fraction of life spent fading in / out. Opacity is exactly 0 at both ends of life. */
  fadeInFraction: number;
  fadeOutFraction: number;
  /**
   * Continuous plans are pre-warmed (particles already spread across their
   * life at t=0) and faded in globally over this many seconds, so the
   * effect never pops on at scene start. Burst plans ignore this: their
   * per-particle envelope already starts at 0.
   */
  sceneFadeInSeconds: number;
  prewarm: boolean;
}

export interface EmissionPlanInput {
  kind: ParticleKind;
  seed?: number;
  mode?: EmissionMode;
  /** 0..1 scene energy; scales rate/speed up and lifetime down. Default 0.5. */
  energy?: number;
  /** Desired alive-particle cap (e.g. from decidePerformanceBudget). */
  maxParticles?: number;
  ratePerSecond?: number;
  burstCount?: number;
  lifetimeSeconds?: number;
  emitter?: Partial<EmitterArea>;
  forces?: Partial<ForceField>;
  baseSize?: number;
  baseOpacity?: number;
  prewarm?: boolean;
}

export interface SampledParticle {
  index: number;
  cycle: number;
  ageSeconds: number;
  /** 0 at birth, 1 at death. */
  lifeFraction: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  /** Final opacity 0..1: baseOpacity * opacity curve * fade envelope * scene envelope. Exactly 0 at birth and death. */
  opacity: number;
}

export interface SampleOptions {
  /** When given, particles also fade out globally before the scene ends. */
  sceneDurationSeconds?: number;
}

export interface PerformanceBudgetInput {
  canvasWidth: number;
  canvasHeight: number;
  deviceTier: DeviceTier;
  /** Caller's desired count; the budget never exceeds it. */
  requestedCount?: number;
  /** Expensive kinds (smoke gradients, network links) get fewer particles. */
  kind?: ParticleKind;
}

export interface PerformanceBudget {
  deviceTier: DeviceTier;
  areaMegapixels: number;
  /** Particles allowed per megapixel at this tier before the tier cap. */
  densityPerMegapixel: number;
  /** Absolute tier cap, applied however large the canvas is. */
  tierCap: number;
  recommendedCount: number;
  cappedBy: 'area' | 'tier-cap' | 'request' | 'minimum';
  /** Relative per-frame cost estimate (count weighted by kind cost). */
  relativeCost: number;
}

export interface PresetDecisionInput {
  mood: SceneMood;
  /** 0..1. Default 0.5. */
  energy?: number;
  seed?: number;
  deviceTier?: DeviceTier;
  canvasWidth?: number;
  canvasHeight?: number;
}

export interface PresetDecision {
  mood: SceneMood;
  energy: number;
  kind: ParticleKind;
  /** Ready to hand to particleForge's drawParticles/normalizeParticles. */
  settings: ParticleSettings;
  plan: EmissionPlan;
  budget: PerformanceBudget;
  rationale: string;
}

/** Absolute alive-particle caps per tier. High matches particleForge's count cap of 300. */
export const DEVICE_TIER_CAPS: Readonly<Record<DeviceTier, number>> = {
  low: 90,
  medium: 180,
  high: 300,
};

const TIER_DENSITY_PER_MEGAPIXEL: Readonly<Record<DeviceTier, number>> = {
  low: 55,
  medium: 110,
  high: 200,
};

const TIER_MINIMUM: Readonly<Record<DeviceTier, number>> = {
  low: 6,
  medium: 10,
  high: 16,
};

/** Relative draw cost per particle, from how particleForge renders each kind. */
const KIND_COST: Readonly<Record<ParticleKind, number>> = {
  dust: 1, rain: 1, snow: 1, sparks: 1, smoke: 1.8, bubbles: 1.2,
  data: 1, stars: 1, embers: 1, network: 2.2, pollen: 1, burst: 1,
};

const clamp = (v: number, lo: number, hi: number, fallback: number): number =>
  Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
const clamp01 = (v: number, fallback: number): number => clamp(v, 0, 1, fallback);
const smoothstep = (u: number): number => {
  const t = clamp01(u, 0);
  return t * t * (3 - 2 * t);
};

/** Deterministic hash -> [0,1), same family as particleForge's rand(). */
function rand(seed: number, i: number, cycle: number, k: number): number {
  let n =
    Math.imul(seed + 1, 0x9e3779b1) ^
    Math.imul(i + 1, 0x85ebca6b) ^
    Math.imul(cycle + 1, 0x27d4eb2f) ^
    Math.imul(k + 1, 0xc2b2ae35);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
}

function normalizeKind(kind: ParticleKind): ParticleKind {
  return PARTICLE_PRESETS.includes(kind) ? kind : 'dust';
}
function normalizeTier(tier: DeviceTier | undefined): DeviceTier {
  return tier === 'low' || tier === 'high' ? tier : 'medium';
}

/** Build a 3-keyframe life curve: start -> peak (at peakAt) -> end. */
export function makeLifeCurve(start: number, peak: number, end: number, peakAt = 0.35): LifeCurve {
  const at = clamp(peakAt, 0.05, 0.95, 0.35);
  const value = (v: number) => Math.max(0, Number.isFinite(v) ? v : 0);
  return [
    { at: 0, value: value(start) },
    { at, value: value(peak) },
    { at: 1, value: value(end) },
  ];
}

/** Smoothly interpolated curve value; clamps to the endpoints outside 0..1. */
export function evaluateLifeCurve(curve: LifeCurve, lifeFraction: number): number {
  if (curve.length === 0) return 0;
  const u = clamp01(lifeFraction, 0);
  const first = curve[0]!;
  const last = curve[curve.length - 1]!;
  if (u <= first.at) return first.value;
  if (u >= last.at) return last.value;
  for (let i = 1; i < curve.length; i++) {
    const b = curve[i]!;
    if (u <= b.at) {
      const a = curve[i - 1]!;
      const span = b.at - a.at;
      const local = span > 0 ? (u - a.at) / span : 1;
      return a.value + (b.value - a.value) * smoothstep(local);
    }
  }
  return last.value;
}

/**
 * Fade in/out envelope over a particle's life: exactly 0 at birth and at
 * death, 1 through the middle, smoothstep ramps in between. Because every
 * particle's opacity is multiplied by this, particles can never pop in or
 * out, whatever their size/opacity curves do.
 */
export function fadeEnvelope(lifeFraction: number, fadeInFraction: number, fadeOutFraction: number): number {
  const u = clamp01(lifeFraction, 0);
  if (u <= 0 || u >= 1) return 0;
  const fadeIn = clamp(fadeInFraction, 0.01, 0.9, 0.2);
  const fadeOut = clamp(fadeOutFraction, 0.01, 0.9, 0.3);
  const inRamp = smoothstep(u / fadeIn);
  const outRamp = smoothstep((1 - u) / fadeOut);
  return Math.min(inRamp, outRamp);
}

/**
 * Performance budget: how many particles this canvas/tier can carry while
 * staying smooth. Count scales with canvas area, is divided by the kind's
 * draw cost, and is hard-capped per tier so a low-end device stays smooth
 * even on a huge canvas. For the same canvas and kind, low < medium < high
 * (unless the caller's requestedCount caps all of them).
 */
export function decidePerformanceBudget(input: PerformanceBudgetInput): PerformanceBudget {
  const tier = normalizeTier(input.deviceTier);
  const width = clamp(input.canvasWidth, 1, 16384, 1280);
  const height = clamp(input.canvasHeight, 1, 16384, 720);
  const areaMegapixels = (width * height) / 1_000_000;
  const density = TIER_DENSITY_PER_MEGAPIXEL[tier];
  const tierCap = DEVICE_TIER_CAPS[tier];
  const cost = KIND_COST[normalizeKind(input.kind ?? 'dust')];

  const byArea = Math.floor((density * areaMegapixels) / cost);
  let count = byArea;
  let cappedBy: PerformanceBudget['cappedBy'] = 'area';
  if (count > tierCap) {
    count = tierCap;
    cappedBy = 'tier-cap';
  }
  if (input.requestedCount !== undefined && Number.isFinite(input.requestedCount)) {
    const requested = Math.max(0, Math.floor(input.requestedCount));
    if (requested < count) {
      count = requested;
      cappedBy = 'request';
    }
  }
  const minimum = Math.min(TIER_MINIMUM[tier], tierCap);
  if (count < minimum && cappedBy !== 'request') {
    count = minimum;
    cappedBy = 'minimum';
  }
  count = Math.max(0, Math.min(tierCap, count));
  return {
    deviceTier: tier,
    areaMegapixels,
    densityPerMegapixel: density,
    tierCap,
    recommendedCount: count,
    cappedBy,
    relativeCost: count * cost,
  };
}

interface KindDefaults {
  mode: EmissionMode;
  lifetimeSeconds: number;
  initialSpeed: number;
  directionRadians: number;
  spreadRadians: number;
  emitter: EmitterArea;
  forces: ForceField;
  baseSize: number;
  baseOpacity: number;
  sizeCurve: [number, number, number];
  opacityCurve: [number, number, number];
  fadeInFraction: number;
  fadeOutFraction: number;
}

const DOWN = Math.PI / 2;
const UP = -Math.PI / 2;

const KIND_DEFAULTS: Readonly<Record<ParticleKind, KindDefaults>> = {
  dust: {
    mode: 'continuous', lifetimeSeconds: 7, initialSpeed: 0.015, directionRadians: 0, spreadRadians: Math.PI * 2,
    emitter: { x: 0.5, y: 0.5, spreadX: 0.5, spreadY: 0.5 },
    forces: { gravity: { x: 0, y: 0.001 }, wind: { x: 0.004, y: 0 }, drag: 0.25, turbulence: 0.012 },
    baseSize: 2.2, baseOpacity: 0.55, sizeCurve: [0.7, 1, 0.8], opacityCurve: [0.6, 1, 0.6],
    fadeInFraction: 0.25, fadeOutFraction: 0.35,
  },
  rain: {
    mode: 'continuous', lifetimeSeconds: 1.6, initialSpeed: 0.45, directionRadians: DOWN - 0.12, spreadRadians: 0.06,
    emitter: { x: 0.5, y: 0.02, spreadX: 0.55, spreadY: 0.02 },
    forces: { gravity: { x: 0, y: 0.55 }, wind: { x: -0.05, y: 0 }, drag: 0.35, turbulence: 0.002 },
    baseSize: 1.6, baseOpacity: 0.7, sizeCurve: [1, 1, 0.9], opacityCurve: [1, 1, 0.9],
    fadeInFraction: 0.08, fadeOutFraction: 0.18,
  },
  snow: {
    mode: 'continuous', lifetimeSeconds: 9, initialSpeed: 0.03, directionRadians: DOWN, spreadRadians: 0.5,
    emitter: { x: 0.5, y: 0.02, spreadX: 0.55, spreadY: 0.02 },
    forces: { gravity: { x: 0, y: 0.012 }, wind: { x: 0.008, y: 0 }, drag: 0.6, turbulence: 0.02 },
    baseSize: 2.6, baseOpacity: 0.9, sizeCurve: [0.8, 1, 0.9], opacityCurve: [0.8, 1, 0.8],
    fadeInFraction: 0.15, fadeOutFraction: 0.25,
  },
  sparks: {
    mode: 'burst', lifetimeSeconds: 1.1, initialSpeed: 0.32, directionRadians: UP, spreadRadians: Math.PI * 1.4,
    emitter: { x: 0.5, y: 0.72, spreadX: 0.06, spreadY: 0.02 },
    forces: { gravity: { x: 0, y: 0.42 }, wind: { x: 0.01, y: 0 }, drag: 0.9, turbulence: 0.006 },
    baseSize: 1.8, baseOpacity: 1, sizeCurve: [1.1, 0.9, 0.3], opacityCurve: [1, 0.9, 0.2],
    fadeInFraction: 0.05, fadeOutFraction: 0.45,
  },
  smoke: {
    mode: 'continuous', lifetimeSeconds: 8, initialSpeed: 0.035, directionRadians: UP, spreadRadians: 0.4,
    emitter: { x: 0.5, y: 0.95, spreadX: 0.18, spreadY: 0.03 },
    forces: { gravity: { x: 0, y: -0.014 }, wind: { x: 0.012, y: 0 }, drag: 0.45, turbulence: 0.03 },
    baseSize: 9, baseOpacity: 0.32, sizeCurve: [0.35, 1.15, 1.9], opacityCurve: [0.5, 1, 0.25],
    fadeInFraction: 0.2, fadeOutFraction: 0.45,
  },
  bubbles: {
    mode: 'continuous', lifetimeSeconds: 6, initialSpeed: 0.045, directionRadians: UP, spreadRadians: 0.35,
    emitter: { x: 0.5, y: 0.97, spreadX: 0.5, spreadY: 0.02 },
    forces: { gravity: { x: 0, y: -0.02 }, wind: { x: 0.004, y: 0 }, drag: 0.7, turbulence: 0.014 },
    baseSize: 3.4, baseOpacity: 0.75, sizeCurve: [0.6, 1, 1.15], opacityCurve: [0.7, 1, 0.7],
    fadeInFraction: 0.15, fadeOutFraction: 0.25,
  },
  data: {
    mode: 'continuous', lifetimeSeconds: 3.2, initialSpeed: 0.16, directionRadians: DOWN, spreadRadians: 0.02,
    emitter: { x: 0.5, y: 0.02, spreadX: 0.5, spreadY: 0.02 },
    forces: { gravity: { x: 0, y: 0.05 }, wind: { x: 0, y: 0 }, drag: 0.15, turbulence: 0 },
    baseSize: 1.8, baseOpacity: 0.85, sizeCurve: [0.9, 1, 0.8], opacityCurve: [0.8, 1, 0.5],
    fadeInFraction: 0.12, fadeOutFraction: 0.3,
  },
  stars: {
    mode: 'continuous', lifetimeSeconds: 10, initialSpeed: 0.006, directionRadians: 0, spreadRadians: Math.PI * 2,
    emitter: { x: 0.5, y: 0.45, spreadX: 0.5, spreadY: 0.45 },
    forces: { gravity: { x: 0, y: 0 }, wind: { x: 0.002, y: 0 }, drag: 0.3, turbulence: 0.004 },
    baseSize: 1.9, baseOpacity: 0.95, sizeCurve: [0.7, 1.15, 0.7], opacityCurve: [0.4, 1, 0.4],
    fadeInFraction: 0.3, fadeOutFraction: 0.4,
  },
  embers: {
    mode: 'continuous', lifetimeSeconds: 4.5, initialSpeed: 0.07, directionRadians: UP, spreadRadians: 0.7,
    emitter: { x: 0.5, y: 0.95, spreadX: 0.35, spreadY: 0.03 },
    forces: { gravity: { x: 0, y: -0.03 }, wind: { x: 0.016, y: 0 }, drag: 0.55, turbulence: 0.022 },
    baseSize: 2, baseOpacity: 0.95, sizeCurve: [1, 0.85, 0.35], opacityCurve: [1, 0.9, 0.15],
    fadeInFraction: 0.1, fadeOutFraction: 0.5,
  },
  network: {
    mode: 'continuous', lifetimeSeconds: 12, initialSpeed: 0.012, directionRadians: 0, spreadRadians: Math.PI * 2,
    emitter: { x: 0.5, y: 0.5, spreadX: 0.42, spreadY: 0.42 },
    forces: { gravity: { x: 0, y: 0 }, wind: { x: 0, y: 0 }, drag: 0.2, turbulence: 0.01 },
    baseSize: 2.4, baseOpacity: 0.9, sizeCurve: [0.85, 1, 0.85], opacityCurve: [0.7, 1, 0.7],
    fadeInFraction: 0.25, fadeOutFraction: 0.35,
  },
  pollen: {
    mode: 'continuous', lifetimeSeconds: 8, initialSpeed: 0.022, directionRadians: 0.4, spreadRadians: Math.PI,
    emitter: { x: 0.5, y: 0.55, spreadX: 0.5, spreadY: 0.45 },
    forces: { gravity: { x: 0, y: 0.004 }, wind: { x: 0.01, y: -0.002 }, drag: 0.5, turbulence: 0.018 },
    baseSize: 2.3, baseOpacity: 0.8, sizeCurve: [0.7, 1.05, 0.8], opacityCurve: [0.6, 1, 0.6],
    fadeInFraction: 0.25, fadeOutFraction: 0.35,
  },
  burst: {
    mode: 'burst', lifetimeSeconds: 1.8, initialSpeed: 0.38, directionRadians: UP, spreadRadians: Math.PI * 2,
    emitter: { x: 0.5, y: 0.55, spreadX: 0.01, spreadY: 0.01 },
    forces: { gravity: { x: 0, y: 0.3 }, wind: { x: 0, y: 0 }, drag: 1.1, turbulence: 0.004 },
    baseSize: 2.6, baseOpacity: 1, sizeCurve: [1.15, 0.95, 0.4], opacityCurve: [1, 0.9, 0.2],
    fadeInFraction: 0.05, fadeOutFraction: 0.5,
  },
};

/**
 * Decide a complete emission plan for a kind. Energy (0..1) scales rate and
 * speed up and lifetime down. The plan is internally consistent: in
 * continuous mode rate * lifetime <= maxParticles (steady state fits the
 * cap), and in burst mode burstCount <= maxParticles with bursts spaced at
 * least one lifetime apart.
 */
export function planEmission(input: EmissionPlanInput): EmissionPlan {
  const kind = normalizeKind(input.kind);
  const d = KIND_DEFAULTS[kind];
  const energy = clamp01(input.energy ?? 0.5, 0.5);
  const mode: EmissionMode = input.mode === 'burst' || input.mode === 'continuous' ? input.mode : d.mode;
  const seed = Math.round(clamp(input.seed ?? 1, 0, 2147483647, 1));

  const lifetimeSeconds = clamp(
    input.lifetimeSeconds ?? d.lifetimeSeconds * (1.25 - 0.5 * energy),
    0.2, 30, d.lifetimeSeconds,
  );
  const maxParticles = Math.round(clamp(input.maxParticles ?? 120, 1, DEVICE_TIER_CAPS.high, 120));

  let ratePerSecond: number;
  let burstCount = 0;
  let burstIntervalSeconds = 0;
  let slotCount: number;
  if (mode === 'burst') {
    const wanted = input.burstCount ?? Math.round(maxParticles * (0.45 + 0.55 * energy));
    burstCount = Math.round(clamp(wanted, 1, maxParticles, maxParticles));
    // A quieter scene bursts less often; never closer than one lifetime.
    burstIntervalSeconds = lifetimeSeconds * (1.05 + (1 - energy) * 1.6);
    ratePerSecond = burstCount / burstIntervalSeconds;
    slotCount = burstCount;
  } else {
    const steadyRate = (maxParticles / lifetimeSeconds) * (0.55 + 0.45 * energy);
    ratePerSecond = clamp(input.ratePerSecond ?? steadyRate, 0.01, 1000, steadyRate);
    // Slots are what actually respawn; keep steady state within the cap.
    slotCount = Math.max(1, Math.min(maxParticles, Math.round(ratePerSecond * lifetimeSeconds)));
    ratePerSecond = slotCount / lifetimeSeconds;
  }

  const forces: ForceField = {
    gravity: input.forces?.gravity ?? { ...d.forces.gravity },
    wind: input.forces?.wind ?? { ...d.forces.wind },
    drag: clamp(input.forces?.drag ?? d.forces.drag, 0, 8, d.forces.drag),
    turbulence: clamp(input.forces?.turbulence ?? d.forces.turbulence, 0, 0.25, d.forces.turbulence),
  };
  const emitter: EmitterArea = {
    x: clamp(input.emitter?.x ?? d.emitter.x, -0.25, 1.25, d.emitter.x),
    y: clamp(input.emitter?.y ?? d.emitter.y, -0.25, 1.25, d.emitter.y),
    spreadX: clamp(input.emitter?.spreadX ?? d.emitter.spreadX, 0, 0.75, d.emitter.spreadX),
    spreadY: clamp(input.emitter?.spreadY ?? d.emitter.spreadY, 0, 0.75, d.emitter.spreadY),
  };

  return {
    kind,
    mode,
    seed,
    ratePerSecond,
    burstCount,
    burstIntervalSeconds,
    lifetimeSeconds,
    lifetimeVariance: 0.35,
    maxParticles,
    slotCount,
    emitter,
    initialSpeed: d.initialSpeed * (0.7 + 0.6 * energy),
    speedVariance: 0.45,
    directionRadians: d.directionRadians,
    spreadRadians: d.spreadRadians,
    baseSize: clamp(input.baseSize ?? d.baseSize, 0.5, 12, d.baseSize),
    sizeOverLife: makeLifeCurve(...d.sizeCurve),
    baseOpacity: clamp01(input.baseOpacity ?? d.baseOpacity, d.baseOpacity),
    opacityOverLife: makeLifeCurve(...d.opacityCurve),
    forces,
    // Fractions, but with minimum absolute durations: a 5% fade-in on a
    // 1.4s burst particle would still flash on within a few frames.
    fadeInFraction: clamp(Math.max(d.fadeInFraction, 0.28 / lifetimeSeconds), 0.01, 0.5, d.fadeInFraction),
    fadeOutFraction: clamp(Math.max(d.fadeOutFraction, 0.45 / lifetimeSeconds), 0.01, 0.6, d.fadeOutFraction),
    sceneFadeInSeconds: Math.min(0.8, lifetimeSeconds * 0.3),
    prewarm: input.prewarm ?? true,
  };
}

const MOOD_KINDS: Readonly<Record<SceneMood, { low: ParticleKind; high: ParticleKind; rationale: string }>> = {
  calm: { low: 'dust', high: 'pollen', rationale: 'slow drifting motes keep a calm scene alive without drawing focus' },
  joyful: { low: 'pollen', high: 'bubbles', rationale: 'light rising particles read as playful and bright' },
  celebration: { low: 'sparks', high: 'burst', rationale: 'radial bursts punctuate celebratory beats' },
  dramatic: { low: 'smoke', high: 'embers', rationale: 'embers and smoke add weight and danger' },
  mysterious: { low: 'stars', high: 'smoke', rationale: 'sparse points and slow smoke keep the scene unreadable' },
  melancholy: { low: 'snow', high: 'rain', rationale: 'falling precipitation carries a quiet, heavy mood' },
  tense: { low: 'dust', high: 'sparks', rationale: 'still air at low energy, sharp sparks as tension rises' },
  tech: { low: 'network', high: 'data', rationale: 'linked nodes and falling data read as systems and information' },
};

/**
 * Decide preset parameters from scene mood and energy, budgeted for the
 * canvas and device tier. Returns particleForge-compatible settings plus
 * the full emission plan, so existing rendering and the new sampler agree.
 */
export function decidePreset(input: PresetDecisionInput): PresetDecision {
  const mood: SceneMood = input.mood in MOOD_KINDS ? input.mood : 'calm';
  const energy = clamp01(input.energy ?? 0.5, 0.5);
  const pick = MOOD_KINDS[mood];
  const kind = energy >= 0.55 ? pick.high : pick.low;
  const budget = decidePerformanceBudget({
    canvasWidth: input.canvasWidth ?? 1920,
    canvasHeight: input.canvasHeight ?? 1080,
    deviceTier: normalizeTier(input.deviceTier),
    kind,
  });
  const plan = planEmission({
    kind,
    energy,
    seed: input.seed,
    maxParticles: Math.max(1, budget.recommendedCount),
  });
  const settings: ParticleSettings = {
    kind,
    count: Math.max(1, Math.min(DEVICE_TIER_CAPS.high, plan.slotCount)),
    speed: clamp(0.55 + energy * 0.9, 0, 4, 1),
    size: plan.baseSize,
    seed: plan.seed,
    color: '#ffffff',
  };
  return {
    mood,
    energy,
    kind,
    settings,
    plan,
    budget,
    rationale: `${mood} at energy ${energy.toFixed(2)} -> ${kind}: ${pick.rationale}; ` +
      `${plan.mode} emission, ${plan.slotCount} particles within the ${budget.deviceTier} budget of ${budget.recommendedCount}.`,
  };
}

function sceneEnvelope(plan: EmissionPlan, time: number, options?: SampleOptions): number {
  // Burst plans need no scene fade-in (their per-particle envelope starts
  // at 0), but they still need the scene-end fade below: a burst still
  // alive when the scene ends would otherwise cut out at full opacity.
  let envelope =
    plan.mode === 'burst' || !plan.prewarm
      ? 1
      : smoothstep(time / Math.max(0.01, plan.sceneFadeInSeconds));
  const duration = options?.sceneDurationSeconds;
  if (duration !== undefined && Number.isFinite(duration) && duration > 0) {
    // Bounded by the scene's own length too, so a short scene is not
    // spent mostly fading out.
    const fadeOut = Math.max(
      0.01,
      Math.min(0.8, plan.lifetimeSeconds * 0.3, duration * 0.4),
    );
    envelope *= smoothstep((duration - time) / fadeOut);
  }
  return envelope;
}

/**
 * Sample every alive particle at time t (seconds from scene start).
 * Deterministic in (plan, t): scrubbing back and forth reproduces frames
 * exactly. Motion is integrated analytically under gravity + wind with
 * exponential drag, plus seeded turbulence windowed to zero at birth/death.
 * Positions may drift slightly outside 0..1; opacity is already 0 by the
 * time a particle dies, so nothing visibly pops at the edges.
 */
export function sampleParticles(
  plan: EmissionPlan,
  timeSeconds: number,
  options?: SampleOptions,
): SampledParticle[] {
  const time = Math.max(0, Number.isFinite(timeSeconds) ? timeSeconds : 0);
  const envelope = sceneEnvelope(plan, time, options);
  const { gravity, wind, drag, turbulence } = plan.forces;
  const accel = { x: gravity.x + wind.x, y: gravity.y + wind.y };
  const out: SampledParticle[] = [];

  for (let i = 0; i < plan.slotCount; i++) {
    let cycle: number;
    let age: number;
    let lifetime: number;
    if (plan.mode === 'burst') {
      const interval = Math.max(plan.burstIntervalSeconds, plan.lifetimeSeconds);
      cycle = Math.floor(time / interval);
      const stagger = rand(plan.seed, i, cycle, 6) * 0.08 * plan.lifetimeSeconds;
      age = time - cycle * interval - stagger;
      lifetime = plan.lifetimeSeconds * (1 - rand(plan.seed, i, cycle, 5) * plan.lifetimeVariance);
      if (age < 0 || age >= lifetime) continue;
    } else if (plan.prewarm) {
      // Stagger slots evenly across one lifetime (plus seeded jitter) so
      // births are spread out instead of pulsing once per lifetime.
      const phase = (i + rand(plan.seed, i, 0, 7)) / plan.slotCount;
      const total = time / plan.lifetimeSeconds + phase;
      cycle = Math.floor(total);
      lifetime = plan.lifetimeSeconds * (1 - rand(plan.seed, i, cycle, 5) * plan.lifetimeVariance);
      age = (total - cycle) * plan.lifetimeSeconds;
      if (age >= lifetime) continue;
    } else {
      const birth = i / Math.max(plan.ratePerSecond, 0.01) +
        rand(plan.seed, i, 0, 7) / Math.max(plan.ratePerSecond, 0.01);
      if (time < birth) continue;
      const elapsed = time - birth;
      cycle = Math.floor(elapsed / plan.lifetimeSeconds);
      lifetime = plan.lifetimeSeconds * (1 - rand(plan.seed, i, cycle, 5) * plan.lifetimeVariance);
      age = elapsed - cycle * plan.lifetimeSeconds;
      if (age >= lifetime) continue;
    }

    const lifeFraction = clamp01(age / lifetime, 0);
    const originX = plan.emitter.x + (rand(plan.seed, i, cycle, 0) * 2 - 1) * plan.emitter.spreadX;
    const originY = plan.emitter.y + (rand(plan.seed, i, cycle, 1) * 2 - 1) * plan.emitter.spreadY;
    const angle = plan.directionRadians +
      (rand(plan.seed, i, cycle, 2) - 0.5) * plan.spreadRadians;
    const speed = plan.initialSpeed *
      (1 + (rand(plan.seed, i, cycle, 3) * 2 - 1) * plan.speedVariance);
    const v0 = { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed };

    // Analytic integration: v' = a - drag*v.
    let dispV: number; // displacement factor for initial velocity
    let dispA: number; // displacement factor for constant acceleration
    let velV: number;
    let velA: number;
    if (drag > 1e-6) {
      const decay = Math.exp(-drag * age);
      dispV = (1 - decay) / drag;
      dispA = age / drag - (1 - decay) / (drag * drag);
      velV = decay;
      velA = (1 - decay) / drag;
    } else {
      dispV = age;
      dispA = 0.5 * age * age;
      velV = 1;
      velA = age;
    }

    // Seeded turbulence, windowed by sin(pi*u) so it vanishes at both ends
    // of life and respawns never jump.
    const window = Math.sin(Math.PI * lifeFraction);
    const phaseA = rand(plan.seed, i, cycle, 4) * Math.PI * 2;
    const freq = 1.6 + rand(plan.seed, i, cycle, 8) * 1.8;
    const turbX = turbulence * window * Math.sin(freq * age + phaseA);
    const turbY = turbulence * window * Math.cos(freq * 0.83 * age + phaseA * 1.7);
    // Exact derivative of the turbulence offset, so reported velocity is
    // the velocity of the reported position (streaks/motion direction
    // drawn from vx/vy must not point against the actual travel).
    const windowRate = (Math.PI / lifetime) * Math.cos(Math.PI * lifeFraction);
    const turbVx =
      turbulence *
      (windowRate * Math.sin(freq * age + phaseA) +
        window * freq * Math.cos(freq * age + phaseA));
    const turbVy =
      turbulence *
      (windowRate * Math.cos(freq * 0.83 * age + phaseA * 1.7) -
        window * freq * 0.83 * Math.sin(freq * 0.83 * age + phaseA * 1.7));

    const opacity = clamp01(
      plan.baseOpacity *
        evaluateLifeCurve(plan.opacityOverLife, lifeFraction) *
        fadeEnvelope(lifeFraction, plan.fadeInFraction, plan.fadeOutFraction) *
        envelope,
      0,
    );

    out.push({
      index: i,
      cycle,
      ageSeconds: age,
      lifeFraction,
      x: originX + v0.x * dispV + accel.x * dispA + turbX,
      y: originY + v0.y * dispV + accel.y * dispA + turbY,
      vx: v0.x * velV + accel.x * velA + turbVx,
      vy: v0.y * velV + accel.y * velA + turbVy,
      size: plan.baseSize * evaluateLifeCurve(plan.sizeOverLife, lifeFraction),
      opacity,
    });
  }
  return out;
}
