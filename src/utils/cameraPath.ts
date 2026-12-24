/**
 * Camera path intelligence for flat 2D layers.
 *
 * Pure and deterministic: no randomness, no clock, no DOM. Poses follow the
 * existing camera convention (see cameraMotion.ts): x/y are the focus point
 * in percent of frame width/height, zoom is a scale factor (1 = full frame).
 * Zoom is interpolated in log space so zoom speed feels constant and the
 * zoom rate audited below is |d(ln zoom)/dt|.
 */
import type { CameraPose } from './cameraMotion';

export type { CameraPose };

export interface CameraPathKeyframe {
  timeSec: number;
  pose: CameraPose;
}

export type CameraPathInterpolation = 'catmull-rom' | 'eased';

export interface CameraPath {
  keyframes: CameraPathKeyframe[];
  /** Derived from the last keyframe when omitted. */
  durationSec?: number;
  /**
   * 'catmull-rom' (default): finite-difference tangents, C1 velocity
   * continuity through every keyframe. 'eased': smoothstep per segment,
   * velocity eases to zero at each keyframe.
   */
  interpolation?: CameraPathInterpolation;
  intent?: CameraMoveIntent;
}

export interface CameraVelocity {
  /** Focus velocity, percent of frame per second. */
  xPctPerSec: number;
  yPctPerSec: number;
  panSpeedPctPerSec: number;
  /** Signed d(ln zoom)/dt; positive while pushing in. */
  zoomRatePerSec: number;
}

export interface MotionComfortLimits {
  maxPanSpeedPctPerSec: number;
  maxZoomRatePerSec: number;
}

export const DEFAULT_MOTION_COMFORT_LIMITS: MotionComfortLimits = {
  maxPanSpeedPctPerSec: 7,
  maxZoomRatePerSec: 0.14,
};

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const EPS = 1e-9;

const finite = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Sanitize a pose and keep the focus inside the visible frame at its zoom. */
export function sanitizeCameraPose(pose: Partial<CameraPose> | undefined): CameraPose {
  const zoom = clamp(finite(pose?.zoom ?? 1, 1), MIN_ZOOM, MAX_ZOOM);
  const margin = Math.min(50, 50 / zoom);
  return {
    x: clamp(finite(pose?.x ?? 50, 50), margin, 100 - margin),
    y: clamp(finite(pose?.y ?? 50, 50), margin, 100 - margin),
    zoom,
  };
}

interface NormKey { timeSec: number; x: number; y: number; lnZoom: number }

function normalizeKeyframes(path: CameraPath): NormKey[] {
  const raw = (path?.keyframes ?? [])
    .map((k) => ({ timeSec: Math.max(0, finite(k?.timeSec, 0)), pose: sanitizeCameraPose(k?.pose) }))
    .sort((a, b) => a.timeSec - b.timeSec);
  const keys: NormKey[] = [];
  for (const k of raw) {
    const norm: NormKey = { timeSec: k.timeSec, x: k.pose.x, y: k.pose.y, lnZoom: Math.log(k.pose.zoom) };
    if (keys.length && k.timeSec - keys[keys.length - 1].timeSec <= EPS) keys[keys.length - 1] = norm;
    else keys.push(norm);
  }
  if (!keys.length) keys.push({ timeSec: 0, x: 50, y: 50, lnZoom: 0 });
  return keys;
}

export function cameraPathDurationSec(path: CameraPath): number {
  const keys = normalizeKeyframes(path);
  const declared = finite(path?.durationSec ?? NaN, NaN);
  return Math.max(keys[keys.length - 1].timeSec, Number.isFinite(declared) ? Math.max(0, declared) : 0);
}

/**
 * Tangents d(value)/dt at each key; zero tangents give eased segments.
 * Catmull-Rom keeps finite-difference tangents at interior keys (C1 through
 * the move), but the first/last key tangent is zero: the pose is held at
 * rest outside the keyframe range, so a secant endpoint tangent made the
 * camera jump from rest to full speed on the first frame and stop dead on
 * the last (a two-key path was exactly linear). Zero endpoints ease the
 * move in and out of rest; a two-key path becomes smoothstep, peak speed
 * 1.5x average, inside the comfort headroom generateCameraMove allows.
 */
function tangents(keys: NormKey[], interpolation: CameraPathInterpolation): NormKey[] {
  if (interpolation === 'eased' || keys.length < 2) {
    return keys.map(() => ({ timeSec: 0, x: 0, y: 0, lnZoom: 0 }));
  }
  const tan = keys.map((k, i) => {
    if (i === 0 || i === keys.length - 1) {
      return { timeSec: 0, x: 0, y: 0, lnZoom: 0 };
    }
    const prev = keys[Math.max(0, i - 1)];
    const next = keys[Math.min(keys.length - 1, i + 1)];
    const dt = Math.max(EPS, next.timeSec - prev.timeSec);
    void k;
    return {
      timeSec: 0,
      x: (next.x - prev.x) / dt,
      y: (next.y - prev.y) / dt,
      lnZoom: (next.lnZoom - prev.lnZoom) / dt,
    };
  });
  // Monotone limiting (Fritsch–Carlson): a raw finite-difference tangent
  // overshoots on uneven keys — a flat segment before a jump made the
  // camera drift ~0.9% of frame backwards first, and zoom dipped ~3%
  // before a push-in. Per segment and dimension, a tangent opposing the
  // segment direction (or any tangent on a flat segment) zeroes, and
  // alpha^2+beta^2 > 9 scales both down. Limiting only shrinks tangents,
  // so a later segment's limit cannot break an earlier segment, and the
  // shared tangent keeps C1 continuity. Each dimension then stays inside
  // its segment's endpoint range: no reverse drift, no zoom dip.
  for (const field of ['x', 'y', 'lnZoom'] as const) {
    for (let i = 0; i < keys.length - 1; i++) {
      const h = Math.max(EPS, keys[i + 1].timeSec - keys[i].timeSec);
      const secant = (keys[i + 1][field] - keys[i][field]) / h;
      if (secant === 0) {
        tan[i][field] = 0;
        tan[i + 1][field] = 0;
        continue;
      }
      if (tan[i][field] / secant < 0) tan[i][field] = 0;
      if (tan[i + 1][field] / secant < 0) tan[i + 1][field] = 0;
      const alpha = tan[i][field] / secant;
      const beta = tan[i + 1][field] / secant;
      const mag = alpha * alpha + beta * beta;
      if (mag > 9) {
        const tau = 3 / Math.sqrt(mag);
        tan[i][field] *= tau;
        tan[i + 1][field] *= tau;
      }
    }
  }
  return tan;
}

interface Sampled { x: number; y: number; lnZoom: number; vx: number; vy: number; vLnZoom: number }

function sampleNorm(path: CameraPath, timeSec: number): Sampled {
  const keys = normalizeKeyframes(path);
  const t = finite(timeSec, 0);
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (keys.length === 1 || t <= first.timeSec) {
    return { x: first.x, y: first.y, lnZoom: first.lnZoom, vx: 0, vy: 0, vLnZoom: 0 };
  }
  if (t >= last.timeSec) {
    return { x: last.x, y: last.y, lnZoom: last.lnZoom, vx: 0, vy: 0, vLnZoom: 0 };
  }
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].timeSec) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const tan = tangents(keys, path.interpolation ?? 'catmull-rom');
  const ma = tan[i];
  const mb = tan[i + 1];
  const h = Math.max(EPS, b.timeSec - a.timeSec);
  const u = (t - a.timeSec) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  // Cubic Hermite basis and its derivative w.r.t. u.
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  const d00 = 6 * u2 - 6 * u;
  const d10 = 3 * u2 - 4 * u + 1;
  const d01 = -6 * u2 + 6 * u;
  const d11 = 3 * u2 - 2 * u;
  const value = (p0: number, p1: number, m0: number, m1: number) =>
    h00 * p0 + h10 * h * m0 + h01 * p1 + h11 * h * m1;
  const deriv = (p0: number, p1: number, m0: number, m1: number) =>
    (d00 * p0 + d10 * h * m0 + d01 * p1 + d11 * h * m1) / h;
  return {
    x: value(a.x, b.x, ma.x, mb.x),
    y: value(a.y, b.y, ma.y, mb.y),
    lnZoom: value(a.lnZoom, b.lnZoom, ma.lnZoom, mb.lnZoom),
    vx: deriv(a.x, b.x, ma.x, mb.x),
    vy: deriv(a.y, b.y, ma.y, mb.y),
    vLnZoom: deriv(a.lnZoom, b.lnZoom, ma.lnZoom, mb.lnZoom),
  };
}

/** Pose at a time; holds the first/last keyframe pose outside the range. */
export function sampleCameraPath(path: CameraPath, timeSec: number): CameraPose {
  const s = sampleNorm(path, timeSec);
  return sanitizeCameraPose({ x: s.x, y: s.y, zoom: Math.exp(s.lnZoom) });
}

/**
 * Analytic velocity at a time. In catmull-rom mode the left and right
 * velocities at an interior keyframe are identical (C1 continuity);
 * outside the keyframe range the held pose has zero velocity.
 */
export function cameraPathVelocity(path: CameraPath, timeSec: number): CameraVelocity {
  const s = sampleNorm(path, timeSec);
  return {
    xPctPerSec: s.vx,
    yPctPerSec: s.vy,
    panSpeedPctPerSec: Math.hypot(s.vx, s.vy),
    zoomRatePerSec: s.vLnZoom,
  };
}

export function cameraPathStartPose(path: CameraPath): CameraPose {
  const keys = normalizeKeyframes(path);
  return sanitizeCameraPose({ x: keys[0].x, y: keys[0].y, zoom: Math.exp(keys[0].lnZoom) });
}

export function cameraPathEndPose(path: CameraPath): CameraPose {
  const keys = normalizeKeyframes(path);
  const k = keys[keys.length - 1];
  return sanitizeCameraPose({ x: k.x, y: k.y, zoom: Math.exp(k.lnZoom) });
}

// ---------------------------------------------------------------------------
// Move generation
// ---------------------------------------------------------------------------

export type CameraMoveIntent =
  | 'static'
  | 'push-in'
  | 'pull-back'
  | 'pan-left'
  | 'pan-right'
  | 'tilt-up'
  | 'tilt-down'
  | 'drift'
  | 'arc';

export interface GenerateCameraMoveOptions {
  /** 0..1, default 0.6. Scales travel distance / zoom change. */
  intensity?: number;
  /** Travel direction for drift/arc, degrees; 0 = right, -90 = up. Default -20. */
  directionDeg?: number;
  /** Comfort caps applied while generating, so the move starts out legal. */
  limits?: Partial<MotionComfortLimits>;
}

function resolveLimits(limits?: Partial<MotionComfortLimits>): MotionComfortLimits {
  return {
    maxPanSpeedPctPerSec: Math.max(0.01, finite(limits?.maxPanSpeedPctPerSec ?? NaN, DEFAULT_MOTION_COMFORT_LIMITS.maxPanSpeedPctPerSec)),
    maxZoomRatePerSec: Math.max(0.001, finite(limits?.maxZoomRatePerSec ?? NaN, DEFAULT_MOTION_COMFORT_LIMITS.maxZoomRatePerSec)),
  };
}

/**
 * Build a comfort-capped move from a start pose and an intent. Pan/tilt move
 * the focus point (pan-right = focus travels right, tilt-up = focus rises).
 * Travel and zoom change are scaled down when the duration is too short to
 * do them within the comfort limits, rather than exceeding the limits.
 */
export function generateCameraMove(
  startPose: CameraPose,
  intent: CameraMoveIntent,
  durationSec: number,
  options: GenerateCameraMoveOptions = {},
): CameraPath {
  const start = sanitizeCameraPose(startPose);
  const duration = clamp(finite(durationSec, 4), 0.1, 3600);
  const intensity = clamp(finite(options.intensity ?? 0.6, 0.6), 0, 1);
  const limits = resolveLimits(options.limits);
  // Peak Hermite speed can exceed the average; keep headroom under the cap.
  const maxTravel = limits.maxPanSpeedPctPerSec * duration * 0.65;
  // Zero endpoint tangents make a two-key move smoothstep: peak rate is
  // 1.5x average, so the budget factor must stay under 1/1.5.
  const maxLnZoom = limits.maxZoomRatePerSec * duration * 0.65;
  const key = (timeSec: number, pose: CameraPose): CameraPathKeyframe => ({ timeSec, pose: sanitizeCameraPose(pose) });
  const finish = (keyframes: CameraPathKeyframe[]): CameraPath => ({
    keyframes, durationSec: duration, interpolation: 'catmull-rom', intent,
  });

  if (intent === 'static' || intensity === 0) {
    return finish([key(0, start), key(duration, start)]);
  }

  if (intent === 'push-in' || intent === 'pull-back') {
    const wanted = Math.log(1 + 0.45 * intensity);
    const delta = Math.min(wanted, maxLnZoom) * (intent === 'push-in' ? 1 : -1);
    const endZoom = clamp(start.zoom * Math.exp(delta), MIN_ZOOM, MAX_ZOOM);
    return finish([key(0, start), key(duration, { ...start, zoom: endZoom })]);
  }

  if (intent === 'pan-left' || intent === 'pan-right' || intent === 'tilt-up' || intent === 'tilt-down') {
    const horizontal = intent === 'pan-left' || intent === 'pan-right';
    const sign = intent === 'pan-right' || intent === 'tilt-down' ? 1 : -1;
    const travel = Math.min((horizontal ? 16 : 12) * intensity, maxTravel);
    const end = horizontal
      ? { ...start, x: start.x + sign * travel }
      : { ...start, y: start.y + sign * travel };
    return finish([key(0, start), key(duration, end)]);
  }

  const angle = (finite(options.directionDeg ?? -20, -20) * Math.PI) / 180;
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);

  if (intent === 'drift') {
    const travel = Math.min(7 * intensity, maxTravel);
    const zoomDelta = Math.min(Math.log(1 + 0.1 * intensity), maxLnZoom);
    const mid = {
      x: start.x + dirX * travel * 0.5,
      y: start.y + dirY * travel * 0.5,
      zoom: start.zoom * Math.exp(zoomDelta * 0.5),
    };
    const end = {
      x: start.x + dirX * travel,
      y: start.y + dirY * travel,
      zoom: start.zoom * Math.exp(zoomDelta),
    };
    return finish([key(0, start), key(duration / 2, mid), key(duration, end)]);
  }

  // arc: chord along the direction, bulging perpendicular to it, with a
  // gentle zoom swell at the apex — a curved sweep around the subject.
  const chord = Math.min(15 * intensity, maxTravel * 0.68);
  const bulge = Math.min(5 * intensity, maxTravel * 0.27);
  const perpX = -dirY;
  const perpY = dirX;
  const zoomDelta = Math.min(Math.log(1 + 0.14 * intensity), maxLnZoom * 0.45);
  const keys: CameraPathKeyframe[] = [];
  for (let s = 0; s <= 4; s++) {
    const u = s / 4;
    const swell = Math.sin(Math.PI * u);
    keys.push(key(duration * u, {
      x: start.x + dirX * chord * u + perpX * bulge * swell,
      y: start.y + dirY * chord * u + perpY * bulge * swell,
      zoom: start.zoom * Math.exp(zoomDelta * (0.5 * u + 0.5 * swell)),
    }));
  }
  return finish(keys);
}

// ---------------------------------------------------------------------------
// Handheld micro-movement
// ---------------------------------------------------------------------------

export type HandheldMood = 'calm' | 'documentary' | 'subtle' | 'handheld' | 'energetic';

export interface HandheldOptions {
  seed?: number | string;
  mood?: HandheldMood;
  enabled?: boolean;
  /** Requested focus wobble in percent of frame; hard-capped. Default 0.35. */
  amplitudePct?: number;
  /** Requested zoom wobble as a fraction (0.01 = 1%); hard-capped. Default 0.006. */
  zoomAmplitude?: number;
  /** When given, wobble tapers to zero at both shot ends (match-cut safe). */
  shotDurationSec?: number;
}

export const HANDHELD_MAX_AMPLITUDE_PCT = 1;
export const HANDHELD_MAX_ZOOM_AMPLITUDE = 0.02;

const MOOD_SCALE: Record<HandheldMood, number> = {
  calm: 0,
  documentary: 0,
  subtle: 0.5,
  handheld: 1,
  energetic: 1.6,
};

function hashSeed(seed: number | string): number {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic phase/frequency table derived from the seed. */
function seededOscillators(seed: number | string, count: number): { phase: number; freq: number }[] {
  let state = hashSeed(seed) || 1;
  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return Array.from({ length: count }, () => ({
    phase: next() * Math.PI * 2,
    freq: 0.25 + next() * 0.7,
  }));
}

/**
 * Add subtle seeded handheld wobble to a pose. The same seed and time always
 * give the same pose. Calm/documentary moods (or enabled:false) return the
 * pose unchanged. Offsets never exceed the hard amplitude caps.
 */
export function applyHandheld(pose: CameraPose, timeSec: number, options: HandheldOptions = {}): CameraPose {
  const base = sanitizeCameraPose(pose);
  const mood = options.mood ?? 'handheld';
  const scale = MOOD_SCALE[mood] ?? 1;
  if (options.enabled === false || scale === 0) return base;
  const amp = Math.min(HANDHELD_MAX_AMPLITUDE_PCT, Math.abs(finite(options.amplitudePct ?? 0.35, 0.35)) * scale);
  const zoomAmp = Math.min(HANDHELD_MAX_ZOOM_AMPLITUDE, Math.abs(finite(options.zoomAmplitude ?? 0.006, 0.006)) * scale);
  if (amp === 0 && zoomAmp === 0) return base;

  const t = finite(timeSec, 0);
  let envelope = 1;
  const shot = finite(options.shotDurationSec ?? NaN, NaN);
  if (Number.isFinite(shot) && shot > 0) {
    const fade = Math.min(0.6, shot / 2);
    const smooth = (v: number) => { const c = clamp(v, 0, 1); return c * c * (3 - 2 * c); };
    envelope = smooth(t / fade) * smooth((shot - t) / fade);
    if (envelope === 0) return base;
  }

  const osc = seededOscillators(options.seed ?? 1, 6);
  const wave = (a: { phase: number; freq: number }, b: { phase: number; freq: number }): number =>
    0.65 * Math.sin(2 * Math.PI * a.freq * t + a.phase)
    + 0.35 * Math.sin(2 * Math.PI * (b.freq + 0.5) * t + b.phase);
  return sanitizeCameraPose({
    x: base.x + amp * envelope * wave(osc[0], osc[1]),
    y: base.y + amp * envelope * wave(osc[2], osc[3]),
    zoom: base.zoom * Math.exp(zoomAmp * envelope * wave(osc[4], osc[5])),
  });
}

// ---------------------------------------------------------------------------
// Parallax for flat layers
// ---------------------------------------------------------------------------

export interface ParallaxLayerInput {
  id: string;
  /** 0 = far background (does not move), 1 = foreground (full counter-move). */
  depthFactor: number;
}

export interface ParallaxLayerOffset {
  id: string;
  depthFactor: number;
  /** Layer translation in percent of frame, opposite the camera travel. */
  offsetXPct: number;
  offsetYPct: number;
  /** Layer scale from camera zoom, attenuated by depth. */
  scale: number;
}

/**
 * Offset for one flat layer relative to a reference pose (default frame
 * centre at zoom 1). Larger depthFactor = nearer layer = moves more against
 * the camera and scales more with zoom; ordering is strictly monotonic.
 */
export function parallaxLayerOffset(
  pose: CameraPose,
  depthFactor: number,
  referencePose: CameraPose = { x: 50, y: 50, zoom: 1 },
): Omit<ParallaxLayerOffset, 'id'> {
  const p = sanitizeCameraPose(pose);
  const ref = sanitizeCameraPose(referencePose);
  const depth = clamp(finite(depthFactor, 0), 0, 1.5);
  return {
    depthFactor: depth,
    offsetXPct: -(p.x - ref.x) * depth + 0,
    offsetYPct: -(p.y - ref.y) * depth + 0,
    scale: Math.exp(Math.log(p.zoom / ref.zoom) * depth),
  };
}

export function parallaxLayerOffsets(
  pose: CameraPose,
  layers: ParallaxLayerInput[],
  referencePose?: CameraPose,
): ParallaxLayerOffset[] {
  return (layers ?? []).map((layer) => ({
    id: layer.id,
    ...parallaxLayerOffset(pose, layer.depthFactor, referencePose),
  }));
}

// ---------------------------------------------------------------------------
// Motion-comfort audit and repair
// ---------------------------------------------------------------------------

export interface MotionComfortViolation {
  kind: 'pan-speed' | 'zoom-rate';
  peak: number;
  limit: number;
  atTimeSec: number;
}

export interface MotionComfortAudit {
  ok: boolean;
  durationSec: number;
  peakPanSpeedPctPerSec: number;
  peakZoomRatePerSec: number;
  limits: MotionComfortLimits;
  violations: MotionComfortViolation[];
}

export function auditMotionComfort(path: CameraPath, limits?: Partial<MotionComfortLimits>): MotionComfortAudit {
  const resolved = resolveLimits(limits);
  const duration = cameraPathDurationSec(path);
  const keys = normalizeKeyframes(path);
  const start = keys[0].timeSec;
  const end = keys[keys.length - 1].timeSec;
  const samples = Math.max(32, Math.min(960, Math.ceil(Math.max(0, end - start) * 120)));
  let peakPan = 0;
  let peakPanAt = start;
  let peakZoom = 0;
  let peakZoomAt = start;
  for (let s = 0; s <= samples; s++) {
    const t = start + ((end - start) * s) / samples;
    const v = cameraPathVelocity(path, t);
    if (v.panSpeedPctPerSec > peakPan) { peakPan = v.panSpeedPctPerSec; peakPanAt = t; }
    if (Math.abs(v.zoomRatePerSec) > peakZoom) { peakZoom = Math.abs(v.zoomRatePerSec); peakZoomAt = t; }
  }
  const violations: MotionComfortViolation[] = [];
  if (peakPan > resolved.maxPanSpeedPctPerSec) {
    violations.push({ kind: 'pan-speed', peak: peakPan, limit: resolved.maxPanSpeedPctPerSec, atTimeSec: peakPanAt });
  }
  if (peakZoom > resolved.maxZoomRatePerSec) {
    violations.push({ kind: 'zoom-rate', peak: peakZoom, limit: resolved.maxZoomRatePerSec, atTimeSec: peakZoomAt });
  }
  return {
    ok: violations.length === 0,
    durationSec: duration,
    peakPanSpeedPctPerSec: peakPan,
    peakZoomRatePerSec: peakZoom,
    limits: resolved,
    violations,
  };
}

export interface MotionComfortRepair {
  path: CameraPath;
  /** Factor the timeline was stretched by; 1 when already comfortable. */
  slowedBy: number;
  auditBefore: MotionComfortAudit;
  auditAfter: MotionComfortAudit;
}

/**
 * Repair by slowing: stretch keyframe times until pan speed and zoom rate
 * fit the limits. Poses (including both endpoints) are preserved exactly;
 * only timing changes, so the shot gets longer.
 */
export function repairMotionComfort(path: CameraPath, limits?: Partial<MotionComfortLimits>): MotionComfortRepair {
  const auditBefore = auditMotionComfort(path, limits);
  let current: CameraPath = {
    ...path,
    keyframes: normalizeKeyframes(path).map((k) => ({
      timeSec: k.timeSec,
      pose: sanitizeCameraPose({ x: k.x, y: k.y, zoom: Math.exp(k.lnZoom) }),
    })),
  };
  let slowedBy = 1;
  let auditAfter = auditBefore;
  for (let attempt = 0; attempt < 6 && !auditAfter.ok; attempt++) {
    const ratio = Math.max(
      auditAfter.peakPanSpeedPctPerSec / auditAfter.limits.maxPanSpeedPctPerSec,
      auditAfter.peakZoomRatePerSec / auditAfter.limits.maxZoomRatePerSec,
    );
    const factor = Math.max(1.01, ratio * 1.03);
    slowedBy *= factor;
    current = {
      ...current,
      durationSec: cameraPathDurationSec(current) * factor,
      keyframes: current.keyframes.map((k) => ({ timeSec: k.timeSec * factor, pose: k.pose })),
    };
    auditAfter = auditMotionComfort(current, limits);
  }
  return { path: current, slowedBy, auditBefore, auditAfter };
}

// ---------------------------------------------------------------------------
// Match-cut continuity
// ---------------------------------------------------------------------------

/** Framing distance in percent-equivalent units (zoom counted in log space). */
export function framingDistance(a: CameraPose, b: CameraPose): number {
  const pa = sanitizeCameraPose(a);
  const pb = sanitizeCameraPose(b);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y, 50 * Math.log(pa.zoom / pb.zoom));
}

export interface MatchCutOptions {
  /** 0 = keep intended start, 1 = start exactly on the previous end. Default 0.75. */
  strength?: number;
  /** Hard cap on focus deviation from the previous end pose, percent. Default 6. */
  maxDeviationPct?: number;
  /** Hard cap on zoom ratio versus the previous end pose. Default 1.15. */
  maxZoomRatio?: number;
}

/**
 * Start pose for the next shot that begins near the previous shot's end
 * framing: blend the intended start toward the previous end, then cap the
 * remaining deviation so the cut reads as continuous.
 */
export function matchCutStartPose(
  previousEndPose: CameraPose,
  intendedStartPose: CameraPose,
  options: MatchCutOptions = {},
): CameraPose {
  const prev = sanitizeCameraPose(previousEndPose);
  const intended = sanitizeCameraPose(intendedStartPose);
  const strength = clamp(finite(options.strength ?? 0.75, 0.75), 0, 1);
  const maxDeviation = Math.max(0, finite(options.maxDeviationPct ?? 6, 6));
  const maxZoomRatio = Math.max(1, finite(options.maxZoomRatio ?? 1.15, 1.15));

  let x = lerp(intended.x, prev.x, strength);
  let y = lerp(intended.y, prev.y, strength);
  const dx = x - prev.x;
  const dy = y - prev.y;
  const dist = Math.hypot(dx, dy);
  if (dist > maxDeviation && dist > EPS) {
    x = prev.x + (dx / dist) * maxDeviation;
    y = prev.y + (dy / dist) * maxDeviation;
  }
  const lnZoom = clamp(
    lerp(Math.log(intended.zoom), Math.log(prev.zoom), strength),
    Math.log(prev.zoom / maxZoomRatio),
    Math.log(prev.zoom * maxZoomRatio),
  );
  return sanitizeCameraPose({ x, y, zoom: Math.exp(lnZoom) });
}

/**
 * Rework the next shot's path so it opens on a match cut from the previous
 * shot (path or end pose). The first keyframe moves to the match pose;
 * later non-final keyframes absorb a decaying share of that shift so the
 * entry stays smooth, and the final pose is untouched.
 */
export function planMatchCut(
  previous: CameraPath | CameraPose,
  nextPath: CameraPath,
  options: MatchCutOptions = {},
): CameraPath {
  const prevEnd = 'keyframes' in previous ? cameraPathEndPose(previous) : sanitizeCameraPose(previous);
  const keys = normalizeKeyframes(nextPath).map((k) => ({
    timeSec: k.timeSec,
    pose: sanitizeCameraPose({ x: k.x, y: k.y, zoom: Math.exp(k.lnZoom) }),
  }));
  if (!keys.length) return { ...nextPath, keyframes: keys };
  const originalFirst = keys[0].pose;
  const matchedFirst = matchCutStartPose(prevEnd, originalFirst, options);
  const shiftX = matchedFirst.x - originalFirst.x;
  const shiftY = matchedFirst.y - originalFirst.y;
  const shiftLnZoom = Math.log(matchedFirst.zoom / originalFirst.zoom);
  const keyframes = keys.map((k, i) => {
    if (i === 0) return { timeSec: k.timeSec, pose: matchedFirst };
    if (i === keys.length - 1) return k;
    const share = 0.4 ** i;
    return {
      timeSec: k.timeSec,
      pose: sanitizeCameraPose({
        x: k.pose.x + shiftX * share,
        y: k.pose.y + shiftY * share,
        zoom: k.pose.zoom * Math.exp(shiftLnZoom * share),
      }),
    };
  });
  return { ...nextPath, keyframes };
}
