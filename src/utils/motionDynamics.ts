/**
 * MotionForge physics-dynamics intelligence.
 *
 * Pure, deterministic helpers for spring motion, secondary follow-through,
 * pendulum / gravity motion, volume-preserving squash-and-stretch and
 * collision-free separation of moving items. No rendering, no clocks, no
 * randomness: identical inputs always produce identical outputs, and every
 * numeric input is sanitised so outputs stay finite.
 */

export interface Vec2 {
  x: number;
  y: number;
}

/* ------------------------------------------------------------------ */
/* Sanitising helpers                                                  */
/* ------------------------------------------------------------------ */

const finite = (value: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const clamp = (value: number, min: number, max: number, fallback: number): number =>
  Math.min(max, Math.max(min, finite(value, fallback)));

const MAX_COORD = 1e6;
const sanitizeVec = (v: Vec2 | undefined, fallback: Vec2 = { x: 0, y: 0 }): Vec2 => ({
  x: clamp(v?.x ?? fallback.x, -MAX_COORD, MAX_COORD, fallback.x),
  y: clamp(v?.y ?? fallback.y, -MAX_COORD, MAX_COORD, fallback.y),
});

/* ------------------------------------------------------------------ */
/* Springs                                                             */
/* ------------------------------------------------------------------ */

export type DampingRegime = 'underdamped' | 'critically-damped' | 'overdamped';

export interface SpringCoefficients {
  /** Spring constant k (force per unit displacement). */
  stiffness: number;
  /** Damping coefficient c (force per unit velocity). */
  damping: number;
  /** Mass m. */
  mass: number;
}

export interface SpringParams extends SpringCoefficients {
  /** Damping ratio zeta: <1 under, =1 critical, >1 over. */
  dampingRatio: number;
  /** Undamped natural frequency, radians per second. */
  naturalFrequencyRadPerSec: number;
  /** Undamped natural frequency, cycles per second. */
  naturalFrequencyHz: number;
  regime: DampingRegime;
}

export interface SpringDesignInput {
  /** Time by which the spring should have settled, seconds. */
  settleTimeSec: number;
  /**
   * Target fractional overshoot past the destination (0.1 = 10%).
   * 0 (default) designs a critically damped spring with no overshoot.
   */
  overshoot?: number;
  /** Mass the coefficients are designed for. Default 1. */
  mass?: number;
  /**
   * Settled means "within this fraction of the initial displacement".
   * Default 0.02 (2%).
   */
  settleTolerance?: number;
  /**
   * Explicit damping-ratio override. Values above 1 design an overdamped
   * spring (overshoot is then ignored); values below 1 override overshoot.
   */
  dampingRatio?: number;
}

export interface DesignedSpring extends SpringParams {
  settleTimeSec: number;
  /** Overshoot fraction the design targets (0 when zeta >= 1). */
  overshoot: number;
  settleTolerance: number;
}

export function classifyDampingRatio(dampingRatio: number): DampingRegime {
  const zeta = clamp(dampingRatio, 0, 1e6, 1);
  if (Math.abs(zeta - 1) <= 1e-4) return 'critically-damped';
  return zeta < 1 ? 'underdamped' : 'overdamped';
}

/** Analyse raw stiffness/damping/mass coefficients. */
export function analyzeSpring(coefficients: SpringCoefficients): SpringParams {
  const mass = clamp(coefficients?.mass, 1e-4, 1e6, 1);
  const stiffness = clamp(coefficients?.stiffness, 1e-6, 1e9, 100);
  const damping = clamp(coefficients?.damping, 0, 1e9, 0);
  const wn = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  return {
    stiffness,
    damping,
    mass,
    dampingRatio: zeta,
    naturalFrequencyRadPerSec: wn,
    naturalFrequencyHz: wn / (2 * Math.PI),
    regime: classifyDampingRatio(zeta),
  };
}

/** Normalised displacement-from-target y(t)/y0 for a unit spring, v0 = 0. */
function unitSpringDisplacement(zeta: number, wn: number, t: number): number {
  if (t <= 0) return 1;
  if (zeta < 1) {
    const wd = wn * Math.sqrt(1 - zeta * zeta);
    return (
      Math.exp(-zeta * wn * t) *
      (Math.cos(wd * t) + ((zeta * wn) / wd) * Math.sin(wd * t))
    );
  }
  if (Math.abs(zeta - 1) <= 1e-9) {
    return Math.exp(-wn * t) * (1 + wn * t);
  }
  const spread = Math.sqrt(zeta * zeta - 1);
  const r1 = -wn * (zeta - spread);
  const r2 = -wn * (zeta + spread);
  const a = -r2 / (r1 - r2);
  const b = 1 - a;
  return a * Math.exp(r1 * t) + b * Math.exp(r2 * t);
}

/**
 * Design stiffness/damping/mass from a settle time and an overshoot target.
 *
 * zeta comes from the classic overshoot relation
 * Mp = exp(-pi*zeta/sqrt(1-zeta^2)); wn is then chosen so the response is
 * inside `settleTolerance` of the target by `settleTimeSec` (envelope-exact
 * when underdamped, solved by bisection when critically/over damped, where
 * the error is monotone in wn).
 */
export function designSpring(input: SpringDesignInput): DesignedSpring {
  const settleTimeSec = clamp(input?.settleTimeSec, 0.01, 600, 0.5);
  const settleTolerance = clamp(input?.settleTolerance ?? 0.02, 1e-4, 0.5, 0.02);
  const mass = clamp(input?.mass ?? 1, 1e-4, 1e6, 1);
  const overshootInput = clamp(input?.overshoot ?? 0, 0, 0.95, 0);

  let zeta: number;
  if (input?.dampingRatio !== undefined && Number.isFinite(input.dampingRatio)) {
    zeta = clamp(input.dampingRatio, 0.01, 10, 1);
  } else if (overshootInput <= 1e-6) {
    zeta = 1;
  } else {
    const logMp = Math.log(overshootInput);
    zeta = -logMp / Math.sqrt(Math.PI * Math.PI + logMp * logMp);
  }
  zeta = clamp(zeta, 0.01, 10, 1);

  let wn: number;
  if (zeta < 1) {
    // Envelope exp(-zeta*wn*t)/sqrt(1-zeta^2) <= tolerance at t = settle.
    const arg = settleTolerance * Math.sqrt(1 - zeta * zeta);
    wn = -Math.log(Math.min(0.999999, Math.max(1e-12, arg))) / (zeta * settleTimeSec);
  } else {
    // Bisection: error at settle time decreases monotonically with wn.
    let lo = 1e-6;
    let hi = 1;
    while (Math.abs(unitSpringDisplacement(zeta, hi, settleTimeSec)) > settleTolerance && hi < 1e7) {
      hi *= 2;
    }
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (Math.abs(unitSpringDisplacement(zeta, mid, settleTimeSec)) > settleTolerance) lo = mid;
      else hi = mid;
    }
    wn = hi;
  }
  wn = clamp(wn, 1e-4, 1e5, 10);

  const stiffness = mass * wn * wn;
  const damping = 2 * zeta * mass * wn;
  const overshoot =
    zeta >= 1 ? 0 : Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
  return {
    stiffness,
    damping,
    mass,
    dampingRatio: zeta,
    naturalFrequencyRadPerSec: wn,
    naturalFrequencyHz: wn / (2 * Math.PI),
    regime: classifyDampingRatio(zeta),
    settleTimeSec,
    overshoot,
    settleTolerance,
  };
}

export interface SpringMotionInput {
  from: number;
  to: number;
  initialVelocity?: number;
}

export interface SpringSample {
  t: number;
  value: number;
  velocity: number;
}

/** Analytic spring state at time t (seconds, clamped to >= 0). */
export function springAt(
  spring: SpringCoefficients,
  motion: SpringMotionInput,
  t: number,
): SpringSample {
  const { dampingRatio: zeta, naturalFrequencyRadPerSec: wn } = analyzeSpring(spring);
  const time = clamp(t, 0, 3600, 0);
  const from = clamp(motion?.from, -MAX_COORD, MAX_COORD, 0);
  const to = clamp(motion?.to, -MAX_COORD, MAX_COORD, 0);
  const v0 = clamp(motion?.initialVelocity ?? 0, -MAX_COORD, MAX_COORD, 0);
  const y0 = from - to;
  if (time === 0) return { t: 0, value: from, velocity: v0 };

  let y: number;
  let v: number;
  if (zeta < 1 - 1e-9) {
    const wd = wn * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * wn * time);
    const cos = Math.cos(wd * time);
    const sin = Math.sin(wd * time);
    const b = (v0 + zeta * wn * y0) / wd;
    y = decay * (y0 * cos + b * sin);
    v = decay * ((b * wd - zeta * wn * y0) * cos - (y0 * wd + zeta * wn * b) * sin);
  } else if (zeta > 1 + 1e-9) {
    const spread = Math.sqrt(zeta * zeta - 1);
    const r1 = -wn * (zeta - spread);
    const r2 = -wn * (zeta + spread);
    const a = (v0 - r2 * y0) / (r1 - r2);
    const b = y0 - a;
    const e1 = Math.exp(r1 * time);
    const e2 = Math.exp(r2 * time);
    y = a * e1 + b * e2;
    v = a * r1 * e1 + b * r2 * e2;
  } else {
    const decay = Math.exp(-wn * time);
    const slope = v0 + wn * y0;
    y = decay * (y0 + slope * time);
    v = decay * (v0 - wn * slope * time);
  }
  return {
    t: time,
    value: clamp(to + y, -MAX_COORD * 10, MAX_COORD * 10, to),
    velocity: clamp(v, -MAX_COORD * 10, MAX_COORD * 10, 0),
  };
}

export interface SpringTrajectoryInput extends SpringMotionInput {
  durationSec: number;
  /** Samples per second. Default 60. Total samples are bounded. */
  sampleRateHz?: number;
}

const MAX_SAMPLES = 10000;

function sampleTimes(durationSec: number, sampleRateHz: number | undefined): number[] {
  const duration = clamp(durationSec, 0, 3600, 1);
  const rate = clamp(sampleRateHz ?? 60, 1, 1000, 60);
  const count = Math.min(MAX_SAMPLES, Math.max(2, Math.round(duration * rate) + 1));
  const times: number[] = [];
  for (let i = 0; i < count; i++) times.push((duration * i) / (count - 1));
  return times;
}

/** Sampled spring trajectory from t=0 to t=durationSec inclusive. */
export function sampleSpring(
  spring: SpringCoefficients,
  input: SpringTrajectoryInput,
): SpringSample[] {
  return sampleTimes(input?.durationSec, input?.sampleRateHz).map((t) =>
    springAt(spring, input, t),
  );
}

/* ------------------------------------------------------------------ */
/* Inertia / follow-through secondary lag chain                        */
/* ------------------------------------------------------------------ */

export interface FollowThroughInput {
  /** Leader position at each step (step duration = dtSec). */
  leaderPositions: readonly Vec2[];
  /** Seconds between leader samples. Default 1/60. */
  dtSec?: number;
  /** Number of secondary links trailing the leader. Default 3. */
  linkCount?: number;
  /** Per-link spring stiffness toward the point ahead of it. Default 90. */
  stiffness?: number;
  /** Per-link damping. Default: critically damped for the stiffness/mass. */
  damping?: number;
  mass?: number;
  /** Starting position of every link. Default: first leader position. */
  initialPosition?: Vec2;
}

export interface FollowThroughResult {
  /** frames[i] = link positions after leader step i (leader excluded). */
  frames: Vec2[][];
  finalPositions: Vec2[];
  /** Largest distance any link ever sat from the leader. */
  maxLag: number;
  /** Distance from the last link to the final leader position. */
  finalLag: number;
}

/**
 * Secondary-motion lag chain: each link is a spring-damper chasing the point
 * ahead of it (link 0 chases the leader), producing inertia/follow-through
 * that ripples down the chain. Integrated with bounded substeps.
 */
export function followThroughChain(input: FollowThroughInput): FollowThroughResult {
  const leader = (input?.leaderPositions ?? []).slice(0, MAX_SAMPLES).map((p) => sanitizeVec(p));
  const linkCount = Math.round(clamp(input?.linkCount ?? 3, 1, 64, 3));
  const dt = clamp(input?.dtSec ?? 1 / 60, 1e-4, 1, 1 / 60);
  const mass = clamp(input?.mass ?? 1, 1e-4, 1e6, 1);
  const stiffness = clamp(input?.stiffness ?? 90, 1e-4, 1e6, 90);
  const damping =
    input?.damping !== undefined && Number.isFinite(input.damping)
      ? clamp(input.damping, 0, 1e6, 0)
      : 2 * Math.sqrt(stiffness * mass);
  const start = sanitizeVec(input?.initialPosition, leader[0] ?? { x: 0, y: 0 });

  const positions: Vec2[] = Array.from({ length: linkCount }, () => ({ ...start }));
  const velocities: Vec2[] = Array.from({ length: linkCount }, () => ({ x: 0, y: 0 }));
  const wn = Math.sqrt(stiffness / mass);
  const substeps = Math.min(500, Math.max(1, Math.ceil(dt / Math.min(0.01, 0.2 / wn))));
  const h = dt / substeps;

  const frames: Vec2[][] = [];
  let maxLag = 0;
  for (const target of leader) {
    for (let s = 0; s < substeps; s++) {
      // Snapshot targets so every link chases the same instant.
      const anchors = [target, ...positions.slice(0, -1).map((p) => ({ ...p }))];
      for (let i = 0; i < linkCount; i++) {
        const ax =
          (stiffness * (anchors[i].x - positions[i].x) - damping * velocities[i].x) / mass;
        const ay =
          (stiffness * (anchors[i].y - positions[i].y) - damping * velocities[i].y) / mass;
        velocities[i].x = clamp(velocities[i].x + ax * h, -MAX_COORD, MAX_COORD, 0);
        velocities[i].y = clamp(velocities[i].y + ay * h, -MAX_COORD, MAX_COORD, 0);
        positions[i].x = clamp(positions[i].x + velocities[i].x * h, -MAX_COORD, MAX_COORD, 0);
        positions[i].y = clamp(positions[i].y + velocities[i].y * h, -MAX_COORD, MAX_COORD, 0);
      }
    }
    frames.push(positions.map((p) => ({ ...p })));
    for (const p of positions) {
      maxLag = Math.max(maxLag, Math.hypot(p.x - target.x, p.y - target.y));
    }
  }

  const lastLeader = leader[leader.length - 1] ?? start;
  const lastLink = positions[positions.length - 1] ?? start;
  return {
    frames,
    finalPositions: positions.map((p) => ({ ...p })),
    maxLag,
    finalLag: Math.hypot(lastLink.x - lastLeader.x, lastLink.y - lastLeader.y),
  };
}

/* ------------------------------------------------------------------ */
/* Pendulum                                                            */
/* ------------------------------------------------------------------ */

export interface PendulumInput {
  /** Rod length (same units as gravity). */
  length: number;
  /** Gravitational acceleration. Default 9.81. */
  gravity?: number;
  /** Starting angle from straight-down, radians. */
  initialAngleRad: number;
  initialAngularVelocity?: number;
  /** Viscous angular damping coefficient. Default 0 (never settles). */
  damping?: number;
  durationSec: number;
  sampleRateHz?: number;
  /** Settle thresholds. Defaults: 0.001 rad and 0.001 rad/s. */
  settleAngleRad?: number;
  settleAngularVelocity?: number;
}

export interface PendulumSample {
  t: number;
  angleRad: number;
  angularVelocity: number;
  /** Bob position relative to the pivot, y pointing down. */
  position: Vec2;
}

export interface PendulumResult {
  samples: PendulumSample[];
  /** Small-angle period 2*pi*sqrt(L/g), seconds. */
  periodSec: number;
  settled: boolean;
  /** First time after which the bob stays within the settle thresholds. */
  settleTimeSec: number | null;
}

/** Damped pendulum, RK4-integrated at bounded substeps. */
export function samplePendulum(input: PendulumInput): PendulumResult {
  const length = clamp(input?.length, 1e-4, 1e6, 1);
  const gravity = clamp(input?.gravity ?? 9.81, 0, 1e6, 9.81);
  const damping = clamp(input?.damping ?? 0, 0, 1e6, 0);
  const settleAngle = clamp(input?.settleAngleRad ?? 0.001, 0, Math.PI, 0.001);
  const settleOmega = clamp(input?.settleAngularVelocity ?? 0.001, 0, 1e6, 0.001);
  let angle = clamp(input?.initialAngleRad, -Math.PI * 100, Math.PI * 100, 0);
  let omega = clamp(input?.initialAngularVelocity ?? 0, -1e6, 1e6, 0);

  const accel = (a: number, w: number) => -(gravity / length) * Math.sin(a) - damping * w;
  const times = sampleTimes(input?.durationSec, input?.sampleRateHz);
  const samples: PendulumSample[] = [];
  let previousT = 0;
  for (const t of times) {
    const span = t - previousT;
    if (span > 0) {
      const steps = Math.min(2000, Math.max(1, Math.ceil(span / 0.001)));
      const h = span / steps;
      for (let i = 0; i < steps; i++) {
        const k1a = omega;
        const k1w = accel(angle, omega);
        const k2a = omega + (k1w * h) / 2;
        const k2w = accel(angle + (k1a * h) / 2, omega + (k1w * h) / 2);
        const k3a = omega + (k2w * h) / 2;
        const k3w = accel(angle + (k2a * h) / 2, omega + (k2w * h) / 2);
        const k4a = omega + k3w * h;
        const k4w = accel(angle + k3a * h, omega + k3w * h);
        angle += (h / 6) * (k1a + 2 * k2a + 2 * k3a + k4a);
        omega += (h / 6) * (k1w + 2 * k2w + 2 * k3w + k4w);
        angle = clamp(angle, -Math.PI * 1000, Math.PI * 1000, 0);
        omega = clamp(omega, -1e6, 1e6, 0);
      }
    }
    previousT = t;
    samples.push({
      t,
      angleRad: angle,
      angularVelocity: omega,
      position: { x: length * Math.sin(angle), y: length * Math.cos(angle) },
    });
  }

  let settleTimeSec: number | null = null;
  for (let i = samples.length - 1; i >= 0; i--) {
    const s = samples[i];
    if (Math.abs(s.angleRad) <= settleAngle && Math.abs(s.angularVelocity) <= settleOmega) {
      settleTimeSec = s.t;
    } else break;
  }
  return {
    samples,
    periodSec: gravity > 0 ? 2 * Math.PI * Math.sqrt(length / gravity) : 0,
    settled: settleTimeSec !== null,
    settleTimeSec,
  };
}

/* ------------------------------------------------------------------ */
/* Gravity drop with restitution                                       */
/* ------------------------------------------------------------------ */

export interface GravityDropInput {
  /** Starting height above the floor (>= 0). */
  height: number;
  gravity?: number;
  /** Bounciness 0..1. Default 0.5. */
  restitution?: number;
  /** Initial vertical velocity, positive = upward. Default 0. */
  initialVelocity?: number;
  durationSec: number;
  sampleRateHz?: number;
  /** Impact speed at/below which the drop is considered settled. Default 0.05. */
  settleVelocity?: number;
}

export interface GravityDropSample {
  t: number;
  /** Height above the floor (>= 0). */
  height: number;
  /** Vertical velocity, positive = upward. */
  velocity: number;
  resting: boolean;
}

export interface GravityDropResult {
  samples: GravityDropSample[];
  bounceCount: number;
  bounceTimesSec: number[];
  settled: boolean;
  settleTimeSec: number | null;
  /** Apex height reached after each bounce. */
  bounceApexHeights: number[];
}

/**
 * Ballistic drop solved analytically between bounces: each impact reflects
 * velocity by the restitution coefficient until the impact speed falls to
 * the settle threshold, after which the item rests on the floor.
 */
export function sampleGravityDrop(input: GravityDropInput): GravityDropResult {
  const gravity = clamp(input?.gravity ?? 9.81, 0, 1e6, 9.81);
  const restitution = clamp(input?.restitution ?? 0.5, 0, 1, 0.5);
  const settleVelocity = clamp(input?.settleVelocity ?? 0.05, 0, 1e6, 0.05);
  const duration = clamp(input?.durationSec, 0, 3600, 1);
  let height = clamp(input?.height, 0, MAX_COORD, 0);
  let velocity = clamp(input?.initialVelocity ?? 0, -MAX_COORD, MAX_COORD, 0);

  interface Segment {
    startT: number;
    startHeight: number;
    startVelocity: number;
    endT: number;
    resting: boolean;
  }
  const segments: Segment[] = [];
  const bounceTimesSec: number[] = [];
  const bounceApexHeights: number[] = [];
  let settleTimeSec: number | null = null;
  let t = 0;

  if (gravity <= 0) {
    // No gravity: drift (or rest) in a straight line, never below floor.
    if (height <= 0 && velocity <= 0) {
      settleTimeSec = 0;
      segments.push({ startT: 0, startHeight: 0, startVelocity: 0, endT: duration, resting: true });
    } else {
      segments.push({ startT: 0, startHeight: height, startVelocity: velocity, endT: duration, resting: false });
    }
  } else {
    for (let bounce = 0; bounce <= 1000; bounce++) {
      if (height <= 0 && velocity <= 0) {
        settleTimeSec = t;
        segments.push({ startT: t, startHeight: 0, startVelocity: 0, endT: duration, resting: true });
        break;
      }
      // Time until height returns to 0: h + v*dt - g*dt^2/2 = 0.
      const impactSpeed = Math.sqrt(velocity * velocity + 2 * gravity * height);
      const dtImpact = (velocity + impactSpeed) / gravity;
      const impactT = t + dtImpact;
      if (impactT >= duration) {
        segments.push({ startT: t, startHeight: height, startVelocity: velocity, endT: duration, resting: false });
        break;
      }
      segments.push({ startT: t, startHeight: height, startVelocity: velocity, endT: impactT, resting: false });
      bounceTimesSec.push(impactT);
      t = impactT;
      height = 0;
      const rebound = impactSpeed * restitution;
      if (rebound <= settleVelocity || restitution <= 0) {
        settleTimeSec = t;
        segments.push({ startT: t, startHeight: 0, startVelocity: 0, endT: duration, resting: true });
        break;
      }
      velocity = rebound;
      bounceApexHeights.push((rebound * rebound) / (2 * gravity));
      if (bounce === 1000) {
        segments.push({ startT: t, startHeight: 0, startVelocity: velocity, endT: duration, resting: false });
      }
    }
  }

  const samples = sampleTimes(duration, input?.sampleRateHz).map((sampleT) => {
    const segment =
      segments.find((s) => sampleT <= s.endT) ?? segments[segments.length - 1];
    if (!segment || segment.resting) {
      return { t: sampleT, height: 0, velocity: 0, resting: true };
    }
    const dt = Math.max(0, sampleT - segment.startT);
    const h = segment.startHeight + segment.startVelocity * dt - 0.5 * gravity * dt * dt;
    return {
      t: sampleT,
      height: Math.max(0, clamp(h, 0, MAX_COORD * 10, 0)),
      velocity: clamp(segment.startVelocity - gravity * dt, -MAX_COORD, MAX_COORD, 0),
      resting: false,
    };
  });

  return {
    samples,
    bounceCount: bounceTimesSec.length,
    bounceTimesSec,
    settled: settleTimeSec !== null,
    settleTimeSec,
    bounceApexHeights,
  };
}

/* ------------------------------------------------------------------ */
/* Squash and stretch (volume preserving)                              */
/* ------------------------------------------------------------------ */

export interface SquashStretchInput {
  /** Velocity vector, or a plain speed. */
  velocity: Vec2 | number;
  /** Speed at which the effect reaches ~76% of maxStretch. Default 500. */
  referenceSpeed?: number;
  /** Maximum fractional stretch along the motion. Default 0.35. */
  maxStretch?: number;
}

export interface SquashStretch {
  speed: number;
  /** Direction of motion, radians (0 for a scalar speed / at rest). */
  angleRad: number;
  /** Fractional amount applied (0 at rest, -> maxStretch at high speed). */
  amount: number;
  /** Scale along the motion axis (>1 stretching, <1 squashing). */
  alongMotion: number;
  /** Scale perpendicular to the motion; alongMotion * perpendicular = 1. */
  perpendicular: number;
}

function squashStretch(velocity: Vec2 | number, input: SquashStretchInput, sign: 1 | -1): SquashStretch {
  const referenceSpeed = clamp(input?.referenceSpeed ?? 500, 1e-6, 1e9, 500);
  const maxStretch = clamp(input?.maxStretch ?? 0.35, 0, 0.95, 0.35);
  let speed: number;
  let angleRad = 0;
  if (typeof velocity === 'number') {
    speed = Math.abs(clamp(velocity, -MAX_COORD, MAX_COORD, 0));
  } else {
    const v = sanitizeVec(velocity);
    speed = Math.hypot(v.x, v.y);
    angleRad = speed > 0 ? Math.atan2(v.y, v.x) : 0;
  }
  const amount = maxStretch * Math.tanh(speed / referenceSpeed);
  const alongMotion = 1 + sign * amount;
  return {
    speed,
    angleRad,
    amount,
    alongMotion,
    perpendicular: 1 / alongMotion,
  };
}

/** Stretch along the direction of travel, squash across it; area preserved. */
export function squashAndStretch(input: SquashStretchInput): SquashStretch {
  return squashStretch(input?.velocity ?? 0, input, 1);
}

/** Compress along the impact axis, bulge across it; area preserved. */
export function impactSquash(input: SquashStretchInput): SquashStretch {
  return squashStretch(input?.velocity ?? 0, input, -1);
}

/* ------------------------------------------------------------------ */
/* Collision-free separation                                           */
/* ------------------------------------------------------------------ */

export interface SeparableItem {
  id?: string;
  position: Vec2;
  velocity?: Vec2;
  radius: number;
}

export interface SeparationBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface SeparationOptions {
  /** Repulsion iterations (bounded). Default 50. */
  iterations?: number;
  /** Extra clearance required between item edges. Default 0. */
  minGap?: number;
  /** Optional box every item must stay inside. */
  bounds?: SeparationBounds;
  /** Advance items by velocity * dtSec before separating. Default 0. */
  dtSec?: number;
}

export interface SeparationResult {
  items: SeparableItem[];
  iterationsUsed: number;
  /** True when no pair overlaps (within 1e-6) after separation. */
  resolved: boolean;
  /** Smallest centre-to-centre distance, or null with fewer than 2 items. */
  minPairDistance: number | null;
  /** Largest remaining edge overlap (0 when resolved). */
  maxOverlap: number;
}

/**
 * Push overlapping circular items apart with bounded pairwise repulsion
 * iterations. Coincident items separate along a deterministic golden-angle
 * direction. Inputs are never mutated.
 */
export function separateItems(
  items: readonly SeparableItem[],
  options: SeparationOptions = {},
): SeparationResult {
  const iterations = Math.round(clamp(options?.iterations ?? 50, 1, 200, 50));
  const minGap = clamp(options?.minGap ?? 0, 0, MAX_COORD, 0);
  const dt = clamp(options?.dtSec ?? 0, 0, 60, 0);
  const rawBounds = options?.bounds;
  const bounds: SeparationBounds | null = rawBounds
    ? {
        minX: clamp(rawBounds.minX, -MAX_COORD, MAX_COORD, -MAX_COORD),
        minY: clamp(rawBounds.minY, -MAX_COORD, MAX_COORD, -MAX_COORD),
        maxX: clamp(rawBounds.maxX, -MAX_COORD, MAX_COORD, MAX_COORD),
        maxY: clamp(rawBounds.maxY, -MAX_COORD, MAX_COORD, MAX_COORD),
      }
    : null;
  if (bounds && bounds.maxX < bounds.minX) [bounds.minX, bounds.maxX] = [bounds.maxX, bounds.minX];
  if (bounds && bounds.maxY < bounds.minY) [bounds.minY, bounds.maxY] = [bounds.maxY, bounds.minY];

  const work = (items ?? []).slice(0, 5000).map((item) => {
    const position = sanitizeVec(item?.position);
    const velocity = item?.velocity ? sanitizeVec(item.velocity) : undefined;
    if (velocity && dt > 0) {
      position.x = clamp(position.x + velocity.x * dt, -MAX_COORD, MAX_COORD, position.x);
      position.y = clamp(position.y + velocity.y * dt, -MAX_COORD, MAX_COORD, position.y);
    }
    return {
      id: item?.id,
      position,
      velocity,
      radius: clamp(item?.radius, 0, MAX_COORD, 0),
    } satisfies SeparableItem;
  });

  const clampToBounds = (item: SeparableItem) => {
    if (!bounds) return;
    const loX = bounds.minX + item.radius;
    const hiX = bounds.maxX - item.radius;
    const loY = bounds.minY + item.radius;
    const hiY = bounds.maxY - item.radius;
    item.position.x = loX <= hiX ? clamp(item.position.x, loX, hiX, loX) : (bounds.minX + bounds.maxX) / 2;
    item.position.y = loY <= hiY ? clamp(item.position.y, loY, hiY, loY) : (bounds.minY + bounds.maxY) / 2;
  };
  work.forEach(clampToBounds);

  const measure = () => {
    let minPairDistance: number | null = null;
    let maxOverlap = 0;
    for (let i = 0; i < work.length; i++) {
      for (let j = i + 1; j < work.length; j++) {
        const dx = work[j].position.x - work[i].position.x;
        const dy = work[j].position.y - work[i].position.y;
        const dist = Math.hypot(dx, dy);
        minPairDistance = minPairDistance === null ? dist : Math.min(minPairDistance, dist);
        maxOverlap = Math.max(maxOverlap, work[i].radius + work[j].radius + minGap - dist);
      }
    }
    return { minPairDistance, maxOverlap: Math.max(0, maxOverlap) };
  };

  let iterationsUsed = 0;
  for (let iteration = 0; iteration < iterations; iteration++) {
    iterationsUsed = iteration + 1;
    let moved = false;
    for (let i = 0; i < work.length; i++) {
      for (let j = i + 1; j < work.length; j++) {
        const a = work[i];
        const b = work[j];
        const required = a.radius + b.radius + minGap;
        let dx = b.position.x - a.position.x;
        let dy = b.position.y - a.position.y;
        let dist = Math.hypot(dx, dy);
        if (dist >= required) continue;
        if (dist < 1e-9) {
          // Deterministic separation direction for coincident items.
          const angle = (i * work.length + j) * 2.399963229728653;
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          dist = 0;
        } else {
          dx /= dist;
          dy /= dist;
        }
        const push = (required - dist) / 2;
        a.position.x = clamp(a.position.x - dx * push, -MAX_COORD, MAX_COORD, a.position.x);
        a.position.y = clamp(a.position.y - dy * push, -MAX_COORD, MAX_COORD, a.position.y);
        b.position.x = clamp(b.position.x + dx * push, -MAX_COORD, MAX_COORD, b.position.x);
        b.position.y = clamp(b.position.y + dy * push, -MAX_COORD, MAX_COORD, b.position.y);
        clampToBounds(a);
        clampToBounds(b);
        moved = true;
      }
    }
    if (!moved) break;
  }

  const { minPairDistance, maxOverlap } = measure();
  return {
    items: work,
    iterationsUsed,
    resolved: maxOverlap <= 1e-6,
    minPairDistance,
    maxOverlap,
  };
}
