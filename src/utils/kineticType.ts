// Kinetic Typography core: letter path points, keyframes, easing,
// 1:1 point interpolation. Pure functions, no DOM, unit-testable.
export type PointType = 'M' | 'L' | 'C' | 'Q' | 'Z';
export interface PathPoint {
  type: PointType;
  x: number; y: number;
  x1?: number; y1?: number;
  x2?: number; y2?: number;
  /** Anchor renders as a smooth (curve) point rather than a corner. */
  smooth?: boolean;
}
export type EasingName =
  | 'linear' | 'easeIn' | 'easeOut' | 'easeInOut'
  | 'anticipation' | 'overshoot' | 'bounce' | 'elastic' | 'custom';
export interface KineticKeyframe {
  time: number;
  points: PathPoint[];
  fill: string;
  easing: EasingName;
  /** Custom cubic-bezier control points [x1, y1, x2, y2]; when set on a
   *  keyframe it governs the segment ENDING at that keyframe, taking
   *  precedence over `easing`. */
  bezier?: [number, number, number, number];
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  /** Letter offset / transform applied on top of the morphed points. */
  x?: number;
  y?: number;
  scale?: number;
  rotation?: number;
}

const BACK = 1.70158;
export const EASINGS: Record<EasingName, (t: number) => number> = {
  linear: t => t,
  easeIn: t => t * t * t,
  easeOut: t => 1 - Math.pow(1 - t, 3),
  easeInOut: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  // Back-in: pulls backwards before moving forwards.
  anticipation: t => (t === 0 || t === 1 ? t : t * t * ((BACK + 1) * t - BACK)),
  // Back-out: shoots past the target, then settles back.
  overshoot: t => (t === 0 || t === 1 ? t : 1 + (BACK + 1) * Math.pow(t - 1, 3) + BACK * Math.pow(t - 1, 2)),
  bounce: t => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
  elastic: t => (t === 0 || t === 1 ? t
    : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  // Identity fallback: real custom curves live in KineticKeyframe.bezier.
  custom: t => t,
};

/** Evaluate a CSS-style cubic-bezier easing: solve x(u) = t for u
 *  (Newton-Raphson with a bisection fallback), then return y(u).
 *  x1/x2 are clamped to [0, 1] as in CSS; y may overshoot freely. */
export function cubicBezierEasing(x1: number, y1: number, x2: number, y2: number, t: number): number {
  const cx1 = Math.min(1, Math.max(0, x1));
  const cx2 = Math.min(1, Math.max(0, x2));
  const clamped = Math.min(1, Math.max(0, t));
  if (clamped === 0 || clamped === 1) return clamped;
  if (cx1 === y1 && cx2 === y2) return clamped; // diagonal = identity
  const bez = (a: number, b: number, u: number) => {
    const v = 1 - u;
    return 3 * v * v * u * a + 3 * v * u * u * b + u * u * u;
  };
  const slope = (a: number, b: number, u: number) => {
    const v = 1 - u;
    return 3 * v * v * a + 6 * v * u * (b - a) + 3 * u * u * (1 - b);
  };
  let u = clamped;
  for (let i = 0; i < 8; i++) {
    const err = bez(cx1, cx2, u) - clamped;
    if (Math.abs(err) < 1e-6) return bez(y1, y2, u);
    const d = slope(cx1, cx2, u);
    if (Math.abs(d) < 1e-6) break;
    u -= err / d;
    if (u < 0 || u > 1) break;
  }
  // Bisection fallback: x(u) is monotonic for x1, x2 in [0, 1].
  let lo = 0, hi = 1;
  u = clamped;
  for (let i = 0; i < 40; i++) {
    const x = bez(cx1, cx2, u);
    if (Math.abs(x - clamped) < 1e-7) break;
    if (x < clamped) lo = u; else hi = u;
    u = (lo + hi) / 2;
  }
  return bez(y1, y2, u);
}

export interface EasingPreset {
  name: EasingName;
  label: string;
  bezier?: [number, number, number, number];
}
/** Presets for the easing picker / curve editor. Bounce and elastic have
 *  no single cubic-bezier equivalent, so they carry no bezier. */
export const EASING_PRESETS: EasingPreset[] = [
  { name: 'linear', label: 'Linear', bezier: [0, 0, 1, 1] },
  { name: 'easeIn', label: 'Ease In', bezier: [0.42, 0, 1, 1] },
  { name: 'easeOut', label: 'Ease Out', bezier: [0, 0, 0.58, 1] },
  { name: 'easeInOut', label: 'Ease In Out', bezier: [0.42, 0, 0.58, 1] },
  { name: 'anticipation', label: 'Anticipation', bezier: [0.36, 0, 0.66, -0.56] },
  { name: 'overshoot', label: 'Overshoot', bezier: [0.34, 1.56, 0.64, 1] },
  { name: 'bounce', label: 'Bounce' },
  { name: 'elastic', label: 'Elastic' },
];

export const clonePoints = (points: PathPoint[]): PathPoint[] => points.map(p => ({ ...p }));

export function pointsToPath(points: PathPoint[]): string {
  let d = '';
  for (const p of points) {
    if (p.type === 'M') d += `M${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    else if (p.type === 'L') d += `L${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    else if (p.type === 'C') d += `C${(p.x1 ?? p.x).toFixed(1)} ${(p.y1 ?? p.y).toFixed(1)} ${(p.x2 ?? p.x).toFixed(1)} ${(p.y2 ?? p.y).toFixed(1)} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    else if (p.type === 'Q') d += `Q${(p.x1 ?? p.x).toFixed(1)} ${(p.y1 ?? p.y).toFixed(1)} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    else d += 'Z';
  }
  return d;
}

/** Interpolate two point arrays 1:1. Same length is guaranteed by
 *  construction (keyframes clone the letter's base points); if a
 *  mismatch ever occurs the shorter length wins instead of glitching. */
export function interpolatePoints(a: PathPoint[], b: PathPoint[], t: number): PathPoint[] {
  const n = Math.min(a.length, b.length);
  const mix = (u: number | undefined, v: number | undefined) =>
    u === undefined || v === undefined ? u : u + (v - u) * t;
  const out: PathPoint[] = [];
  for (let i = 0; i < n; i++) {
    const p = a[i], q = b[i];
    out.push({
      type: p.type,
      x: p.x + (q.x - p.x) * t,
      y: p.y + (q.y - p.y) * t,
      x1: mix(p.x1, q.x1), y1: mix(p.y1, q.y1),
      x2: mix(p.x2, q.x2), y2: mix(p.y2, q.y2),
      smooth: p.smooth,
    });
  }
  return out;
}

const hexMix = (a: string, b: string, t: number): string => {
  const pa = /^#([0-9a-f]{6})$/i.exec(a), pb = /^#([0-9a-f]{6})$/i.exec(b);
  if (!pa || !pb) return t < 0.5 ? a : b;
  const va = parseInt(pa[1], 16), vb = parseInt(pb[1], 16);
  const ch = (shift: number) => Math.min(255, Math.max(0,
    Math.round(((va >> shift) & 255) + (((vb >> shift) & 255) - ((va >> shift) & 255)) * t)));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
};

export interface SampledLetter {
  points: PathPoint[];
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
}
const kfProps = (kf: KineticKeyframe) => ({
  stroke: kf.stroke ?? 'none',
  strokeWidth: kf.strokeWidth ?? 0,
  opacity: kf.opacity ?? 1,
  x: kf.x ?? 0,
  y: kf.y ?? 0,
  scale: kf.scale ?? 1,
  rotation: kf.rotation ?? 0,
});
const DEFAULT_PROPS = { stroke: 'none', strokeWidth: 0, opacity: 1, x: 0, y: 0, scale: 1, rotation: 0 };

/** Sample a letter at a time: interpolated points + fill + stroke /
 *  opacity / transform props. The easing (or custom bezier) stored on a
 *  keyframe governs the segment ENDING at that keyframe. */
export function sampleLetter(
  base: PathPoint[], baseFill: string, keyframes: KineticKeyframe[], time: number,
): SampledLetter {
  if (!keyframes.length) return { points: base, fill: baseFill, ...DEFAULT_PROPS };
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  if (time <= sorted[0].time) return { points: sorted[0].points, fill: sorted[0].fill, ...kfProps(sorted[0]) };
  const last = sorted[sorted.length - 1];
  if (time >= last.time) return { points: last.points, fill: last.fill, ...kfProps(last) };
  for (let i = 1; i < sorted.length; i++) {
    if (time <= sorted[i].time) {
      const prev = sorted[i - 1], next = sorted[i];
      const span = next.time - prev.time || 1;
      const raw = Math.min(1, Math.max(0, (time - prev.time) / span));
      const eased = next.bezier
        ? cubicBezierEasing(next.bezier[0], next.bezier[1], next.bezier[2], next.bezier[3], raw)
        : EASINGS[next.easing](raw);
      const a = kfProps(prev), b = kfProps(next);
      const mix = (u: number, v: number) => u + (v - u) * eased;
      return {
        points: interpolatePoints(prev.points, next.points, eased),
        fill: hexMix(prev.fill, next.fill, eased),
        stroke: hexMix(a.stroke, b.stroke, eased),
        strokeWidth: mix(a.strokeWidth, b.strokeWidth),
        opacity: mix(a.opacity, b.opacity),
        x: mix(a.x, b.x),
        y: mix(a.y, b.y),
        scale: mix(a.scale, b.scale),
        rotation: mix(a.rotation, b.rotation),
      };
    }
  }
  return { points: last.points, fill: last.fill, ...kfProps(last) };
}

export const formatTime = (seconds: number): string => {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
};

export interface KineticLetter { char: string; base: PathPoint[] }
export interface KineticShape {
  id: string;
  kind: 'circle' | 'oval' | 'rounded-rect' | 'polygon' | 'freehand';
  /** Index of the letter this shape is attached to, or null for free. */
  parentLetter: number | null;
  x: number; y: number; w: number; h: number;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  points?: { x: number; y: number }[];
}
export interface KineticTextData {
  letters: KineticLetter[];
  keyframes: Record<number, KineticKeyframe[]>;
  fill: string;
  fontName: string;
  shapes?: KineticShape[];
  background?: {
    type: 'none' | 'solid' | 'gradient' | 'transparent';
    color: string;
    color2?: string;
  };
  motionBlur?: boolean;
  onionSkin?: boolean;
  audio?: { name: string; duration: number; peaks: number[] };
}
export function kineticBounds(letters: KineticLetter[]) {
  let maxX = 100;
  for (const l of letters) for (const pt of l.base) maxX = Math.max(maxX, pt.x);
  return { width: maxX + 10, height: 150, yOffset: 115 };
}
export function fallbackLetters(text: string): KineticLetter[] {
  return [...text].map((char, i) => {
    const x = i * 90;
    return { char, base: char === ' ' ? [] : [
      { type: 'M' as const, x, y: 0 }, { type: 'L' as const, x: x + 70, y: 0 },
      { type: 'L' as const, x: x + 70, y: -100 }, { type: 'L' as const, x, y: -100 },
      { type: 'Z' as const, x, y: 0 },
    ]};
  });
}
export function seedKineticKeyframes(letters: KineticLetter[], fill: string, duration: number): Record<number, KineticKeyframe[]> {
  const map: Record<number, KineticKeyframe[]> = {};
  const mid = Math.max(0.1, duration / 2), end = Math.max(mid + 0.1, duration);
  letters.forEach((letter, li) => {
    if (!letter.base.length) return;
    const warped = letter.base.map((pt, pi) => ({ ...pt,
      x: pt.x + Math.sin(pi * 1.7 + li) * 7,
      y: pt.y + Math.cos(pi * 1.3 + li * 2) * 9 - 6,
      x1: pt.x1 === undefined ? undefined : pt.x1 + Math.sin(pi + li) * 7,
      y1: pt.y1 === undefined ? undefined : pt.y1 - 8,
      x2: pt.x2 === undefined ? undefined : pt.x2 + Math.cos(pi) * 7,
      y2: pt.y2 === undefined ? undefined : pt.y2 - 8,
    }));
    map[li] = [
      { time: 0, points: clonePoints(letter.base), fill, easing: 'easeInOut' },
      { time: mid, points: warped, fill: '#FF784B', easing: 'easeInOut' },
      { time: end, points: clonePoints(letter.base), fill, easing: 'easeInOut' },
    ];
  });
  return map;
}
/** Insert or replace the keyframe at (near) time for one letter. */
export function upsertKineticKeyframe(data: KineticTextData, letter: number, kf: KineticKeyframe): KineticTextData {
  const list = [...(data.keyframes[letter] ?? [])].filter(k => Math.abs(k.time - kf.time) > 0.03);
  list.push(kf); list.sort((a, b) => a.time - b.time);
  return { ...data, keyframes: { ...data.keyframes, [letter]: list } };
}
export function moveKineticKeyframe(data: KineticTextData, letter: number, from: number, to: number): KineticTextData {
  const list = (data.keyframes[letter] ?? []).map(k => Math.abs(k.time - from) < 0.001 ? { ...k, time: to } : k)
    .sort((a, b) => a.time - b.time);
  return { ...data, keyframes: { ...data.keyframes, [letter]: list } };
}
export function deleteKineticKeyframe(data: KineticTextData, letter: number, time: number): KineticTextData {
  const list = (data.keyframes[letter] ?? []).filter(k => Math.abs(k.time - time) > 0.001);
  return { ...data, keyframes: { ...data.keyframes, [letter]: list } };
}
export function setKineticEasing(data: KineticTextData, letter: number, time: number, easing: EasingName): KineticTextData {
  const list = (data.keyframes[letter] ?? []).map(k => Math.abs(k.time - time) < 0.001 ? { ...k, easing } : k);
  return { ...data, keyframes: { ...data.keyframes, [letter]: list } };
}

const cloneKeyframe = (kf: KineticKeyframe, time = kf.time): KineticKeyframe => ({
  ...kf,
  time,
  points: clonePoints(kf.points),
  ...(kf.bezier ? { bezier: [...kf.bezier] as [number, number, number, number] } : {}),
});

/** Paste a (cloned) keyframe onto a letter at a new time, replacing any
 *  keyframe already (near) there. The source keyframe is never aliased. */
export function pasteKineticKeyframe(
  data: KineticTextData, letter: number, kf: KineticKeyframe, time: number,
): KineticTextData {
  return upsertKineticKeyframe(data, letter, cloneKeyframe(kf, time));
}

/** Upsert keyframe properties (stroke, opacity, transform, easing,
 *  bezier, ...) at a time. An existing keyframe keeps its time, points,
 *  fill and easing unless props explicitly overrides them; a new
 *  keyframe is seeded from fallbackPoints / fallbackFill. */
export function setKineticKeyframeProps(
  data: KineticTextData, letter: number, time: number,
  props: Partial<KineticKeyframe>, fallbackPoints: PathPoint[], fallbackFill: string,
): KineticTextData {
  const list = [...(data.keyframes[letter] ?? [])];
  const idx = list.findIndex(k => Math.abs(k.time - time) <= 0.03);
  const existing = idx >= 0 ? list[idx] : undefined;
  const merged: KineticKeyframe = {
    time: existing ? existing.time : time,
    points: clonePoints(existing ? existing.points : fallbackPoints),
    fill: existing ? existing.fill : fallbackFill,
    easing: existing ? existing.easing : 'easeInOut',
    ...(existing ?? {}),
    ...props,
  };
  // Identity fields always come from the existing keyframe / arguments,
  // never from a stray props.time; points/fill only change when props
  // explicitly carries them.
  merged.time = existing ? existing.time : time;
  merged.points = clonePoints(props.points ?? (existing ? existing.points : fallbackPoints));
  merged.fill = props.fill ?? (existing ? existing.fill : fallbackFill);
  if (merged.bezier) merged.bezier = [...merged.bezier] as [number, number, number, number];
  if (idx >= 0) list[idx] = merged; else list.push(merged);
  list.sort((a, b) => a.time - b.time);
  return { ...data, keyframes: { ...data.keyframes, [letter]: list } };
}

/** Offset every letter's keyframes by letterIndex * delay (stagger),
 *  clamped into [0, duration]. Keyframes that collide on the same time
 *  after clamping are deduped, keeping the latest original. */
export function staggerKineticKeyframes(
  data: KineticTextData, delay: number, duration: number,
): KineticTextData {
  const end = Math.max(0, duration);
  const keyframes: Record<number, KineticKeyframe[]> = {};
  for (const [key, list] of Object.entries(data.keyframes)) {
    const letter = Number(key);
    const byTime = new Map<string, KineticKeyframe>();
    for (const kf of [...list].sort((a, b) => a.time - b.time)) {
      const time = Math.min(end, Math.max(0, kf.time + letter * delay));
      byTime.set(time.toFixed(3), { ...kf, time });
    }
    keyframes[letter] = [...byTime.values()].sort((a, b) => a.time - b.time);
  }
  return { ...data, keyframes };
}

// --- Anchor point editing -------------------------------------------------

/** Previous anchor before `index`, skipping Z and wrapping to the end of
 *  the path (the closing segment ends back at the first point). */
function prevAnchorIndex(points: PathPoint[], index: number): number {
  for (let step = 1; step <= points.length; step++) {
    const i = ((index - step) % points.length + points.length) % points.length;
    if (points[i].type !== 'Z') return i;
  }
  return -1;
}

const midPt = (ax: number, ay: number, bx: number, by: number) => ({ x: (ax + bx) / 2, y: (ay + by) / 2 });

/** Split the segment ending at `segmentIndex` in one point array at its
 *  midpoint. Returns a new array, or null when there is no segment to
 *  split. Curve handles are split (de Casteljau at t=0.5) so the drawn
 *  shape does not change. */
function insertIntoPoints(points: PathPoint[], segmentIndex: number): PathPoint[] | null {
  if (points.length < 2 || segmentIndex < 0 || segmentIndex >= points.length) return null;
  const target = points[segmentIndex];
  // A segment never ends at an M except the closing segment, which ends
  // back at the very first point (segmentIndex 0, previous anchor wraps).
  if (target.type === 'M' && segmentIndex !== 0) return null;
  const prevIdx = prevAnchorIndex(points, segmentIndex);
  if (prevIdx < 0 || prevIdx === segmentIndex) return null;
  const prev = points[prevIdx];
  const out = clonePoints(points);
  // Where the new anchor lands: before the segment's end point, except
  // for the closing segment (index 0), where it goes before the trailing
  // Z (or at the end) so the path still starts with M.
  let insertAt = segmentIndex;
  if (segmentIndex === 0) {
    insertAt = points.length;
    for (let i = points.length - 1; i > 0; i--) {
      if (points[i].type === 'Z') { insertAt = i; break; }
    }
  }
  if (target.type === 'C') {
    const p0 = { x: prev.x, y: prev.y };
    const p1 = { x: target.x1 ?? target.x, y: target.y1 ?? target.y };
    const p2 = { x: target.x2 ?? target.x, y: target.y2 ?? target.y };
    const p3 = { x: target.x, y: target.y };
    const a = midPt(p0.x, p0.y, p1.x, p1.y);
    const b = midPt(p1.x, p1.y, p2.x, p2.y);
    const c = midPt(p2.x, p2.y, p3.x, p3.y);
    const d = midPt(a.x, a.y, b.x, b.y);
    const e = midPt(b.x, b.y, c.x, c.y);
    const m = midPt(d.x, d.y, e.x, e.y);
    out[segmentIndex] = { ...out[segmentIndex], x1: e.x, y1: e.y, x2: c.x, y2: c.y };
    out.splice(insertAt, 0, { type: 'C', x: m.x, y: m.y, x1: a.x, y1: a.y, x2: d.x, y2: d.y });
  } else if (target.type === 'Q') {
    const ctrl = { x: target.x1 ?? target.x, y: target.y1 ?? target.y };
    const a = midPt(prev.x, prev.y, ctrl.x, ctrl.y);
    const b = midPt(ctrl.x, ctrl.y, target.x, target.y);
    const m = midPt(a.x, a.y, b.x, b.y);
    out[segmentIndex] = { ...out[segmentIndex], x1: b.x, y1: b.y };
    out.splice(insertAt, 0, { type: 'Q', x: m.x, y: m.y, x1: a.x, y1: a.y });
  } else {
    // L, Z (closing line) and the wrapped closing segment to index 0.
    const m = midPt(prev.x, prev.y, target.x, target.y);
    out.splice(insertAt, 0, { type: 'L', x: m.x, y: m.y });
  }
  return out;
}

/** Insert a midpoint anchor on the segment ending at `segmentIndex`,
 *  in the letter's base points AND every keyframe of that letter (each
 *  at its own interpolated position), keeping all point arrays the same
 *  length for 1:1 morphing. Invalid segments return data unchanged. */
export function insertAnchorPoint(
  data: KineticTextData, letter: number, segmentIndex: number,
): KineticTextData {
  const target = data.letters[letter];
  if (!target) return data;
  const base = insertIntoPoints(target.base, segmentIndex);
  if (!base) return data;
  const letters = data.letters.map((l, i) => (i === letter ? { ...l, base } : l));
  const list = (data.keyframes[letter] ?? []).map(kf => {
    const points = insertIntoPoints(kf.points, segmentIndex);
    return points ? { ...kf, points } : kf;
  });
  return { ...data, letters, keyframes: { ...data.keyframes, [letter]: list } };
}

/** Delete an anchor from the base points AND every keyframe of the
 *  letter. M/Z anchors and deletions that would leave fewer than three
 *  anchors are refused (data returned unchanged). */
export function deleteAnchorPoint(
  data: KineticTextData, letter: number, pointIndex: number,
): KineticTextData {
  const target = data.letters[letter];
  if (!target || pointIndex < 0 || pointIndex >= target.base.length) return data;
  const point = target.base[pointIndex];
  if (point.type === 'M' || point.type === 'Z') return data;
  const anchors = target.base.filter(p => p.type !== 'Z').length;
  if (anchors <= 3) return data;
  const remove = (points: PathPoint[]) =>
    pointIndex < points.length ? points.filter((_, i) => i !== pointIndex) : clonePoints(points);
  const letters = data.letters.map((l, i) => (i === letter ? { ...l, base: remove(l.base) } : l));
  const list = (data.keyframes[letter] ?? []).map(kf => ({ ...kf, points: remove(kf.points) }));
  return { ...data, letters, keyframes: { ...data.keyframes, [letter]: list } };
}

/** Transform a group of anchors (and their handles) about the group's
 *  centroid: move by (dx, dy); scale by factor 1 + dx/100; rotate by dx
 *  degrees (clockwise, SVG direction). Unselected points are untouched. */
export function transformAnchorGroup(
  points: PathPoint[], indices: number[],
  mode: 'move' | 'scale' | 'rotate', dx: number, dy: number,
): PathPoint[] {
  const selected = new Set(indices.filter(i => i >= 0 && i < points.length));
  if (!selected.size) return points.map(p => ({ ...p }));
  let cx = 0, cy = 0;
  for (const i of selected) { cx += points[i].x; cy += points[i].y; }
  cx /= selected.size; cy /= selected.size;
  const factor = 1 + dx / 100;
  const rad = (dx * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const map = (x: number, y: number) => {
    if (mode === 'move') return { x: x + dx, y: y + dy };
    if (mode === 'scale') return { x: cx + (x - cx) * factor, y: cy + (y - cy) * factor };
    return {
      x: cx + (x - cx) * cos - (y - cy) * sin,
      y: cy + (x - cx) * sin + (y - cy) * cos,
    };
  };
  return points.map((p, i) => {
    if (!selected.has(i)) return p;
    const anchor = map(p.x, p.y);
    const out: PathPoint = { ...p, x: anchor.x, y: anchor.y };
    if (p.x1 !== undefined && p.y1 !== undefined) {
      const h = map(p.x1, p.y1); out.x1 = h.x; out.y1 = h.y;
    }
    if (p.x2 !== undefined && p.y2 !== undefined) {
      const h = map(p.x2, p.y2); out.x2 = h.x; out.y2 = h.y;
    }
    return out;
  });
}

// --- Animated SVG export --------------------------------------------------

const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (n: number) => Number(n.toFixed(2)).toString();

function shapeToSvg(shape: KineticShape): string {
  const paint = `fill="${escAttr(shape.fill)}"`
    + (shape.stroke && shape.stroke !== 'none'
      ? ` stroke="${escAttr(shape.stroke)}" stroke-width="${num(shape.strokeWidth ?? 1)}"` : '')
    + (shape.opacity !== undefined && shape.opacity !== 1 ? ` opacity="${num(shape.opacity)}"` : '');
  const cx = shape.x + shape.w / 2, cy = shape.y + shape.h / 2;
  switch (shape.kind) {
    case 'circle':
    case 'oval':
      return `<ellipse cx="${num(cx)}" cy="${num(cy)}" rx="${num(Math.abs(shape.w) / 2)}" ry="${num(Math.abs(shape.h) / 2)}" ${paint}/>`;
    case 'rounded-rect':
      return `<rect x="${num(shape.x)}" y="${num(shape.y)}" width="${num(shape.w)}" height="${num(shape.h)}" rx="${num(Math.min(Math.abs(shape.w), Math.abs(shape.h)) * 0.2)}" ${paint}/>`;
    case 'polygon': {
      const pts = shape.points && shape.points.length >= 3 ? shape.points : [
        { x: cx, y: shape.y }, { x: shape.x + shape.w, y: shape.y + shape.h },
        { x: shape.x, y: shape.y + shape.h },
      ];
      return `<polygon points="${pts.map(p => `${num(p.x)},${num(p.y)}`).join(' ')}" ${paint}/>`;
    }
    case 'freehand': {
      if (!shape.points || shape.points.length < 2) return '';
      const d = shape.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${num(p.x)} ${num(p.y)}`).join('') + 'Z';
      return `<path d="${d}" ${paint}/>`;
    }
  }
}

/** Bake a sampled letter's x/y/scale/rotation (about its base bbox
 *  centre) into its points, so one SMIL `d` animation carries it all. */
function bakeTransform(sample: SampledLetter, base: PathPoint[]): PathPoint[] {
  if (!sample.x && !sample.y && sample.scale === 1 && !sample.rotation) return sample.points;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of base) {
    if (p.type === 'Z') continue;
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  if (!Number.isFinite(minX)) return sample.points;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const rad = (sample.rotation * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const map = (x: number, y: number) => {
    const sx = (x - cx) * sample.scale, sy = (y - cy) * sample.scale;
    return { x: cx + sx * cos - sy * sin + sample.x, y: cy + sx * sin + sy * cos + sample.y };
  };
  return sample.points.map(p => {
    const anchor = map(p.x, p.y);
    const out: PathPoint = { ...p, x: anchor.x, y: anchor.y };
    if (p.x1 !== undefined && p.y1 !== undefined) { const h = map(p.x1, p.y1); out.x1 = h.x; out.y1 = h.y; }
    if (p.x2 !== undefined && p.y2 !== undefined) { const h = map(p.x2, p.y2); out.x2 = h.x; out.y2 = h.y; }
    return out;
  });
}

/** Standalone animated SVG (SMIL): each letter's path `d` and fill are
 *  sampled across the duration and animated; shapes and the background
 *  are included. Loops indefinitely. */
export function animatedSvgExport(
  data: KineticTextData, duration: number, width = 1920, height = 1080,
): string {
  const dur = Math.max(0.1, duration);
  const frames = Math.min(121, Math.max(2, Math.round(dur * 30) + 1));
  const keyTimes = Array.from({ length: frames }, (_, i) => (i / (frames - 1)).toFixed(4)).join(';');
  const animate = (attr: string, values: string[]) =>
    `<animate attributeName="${attr}" dur="${num(dur)}s" repeatCount="indefinite" keyTimes="${keyTimes}" values="${escAttr(values.join(';'))}"/>`;

  // Fit letter + shape bounds into the canvas, centred, 5% padding.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x: number, y: number) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  };
  for (const l of data.letters) for (const p of l.base) if (p.type !== 'Z') grow(p.x, p.y);
  for (const s of data.shapes ?? []) { grow(s.x, s.y); grow(s.x + s.w, s.y + s.h); }
  if (!Number.isFinite(minX)) { minX = 0; minY = -100; maxX = 100; maxY = 0; }
  const bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
  const scale = Math.min((width * 0.9) / bw, (height * 0.9) / bh);
  const tx = width / 2 - ((minX + maxX) / 2) * scale;
  const ty = height / 2 - ((minY + maxY) / 2) * scale;

  const bg = data.background;
  let defs = '';
  let bgRect = '';
  if (bg?.type === 'solid') {
    bgRect = `<rect width="${width}" height="${height}" fill="${escAttr(bg.color)}"/>`;
  } else if (bg?.type === 'gradient') {
    defs = `<defs><linearGradient id="kinocraft-bg" x1="0" y1="0" x2="1" y2="1">`
      + `<stop offset="0" stop-color="${escAttr(bg.color)}"/>`
      + `<stop offset="1" stop-color="${escAttr(bg.color2 ?? bg.color)}"/>`
      + `</linearGradient></defs>`;
    bgRect = `<rect width="${width}" height="${height}" fill="url(#kinocraft-bg)"/>`;
  }

  const letterSvgs: string[] = [];
  data.letters.forEach((letter, li) => {
    if (!letter.base.length) return;
    const samples = Array.from({ length: frames }, (_, i) =>
      sampleLetter(letter.base, data.fill, data.keyframes[li] ?? [], (dur * i) / (frames - 1)));
    const ds = samples.map(s => pointsToPath(bakeTransform(s, letter.base)));
    const fills = samples.map(s => s.fill);
    const first = samples[0];
    let inner = animate('d', ds) + animate('fill', fills);
    if (samples.some(s => s.opacity !== 1)) inner += animate('opacity', samples.map(s => num(s.opacity)));
    if (samples.some(s => s.stroke !== 'none')) {
      inner += animate('stroke', samples.map(s => s.stroke));
      inner += animate('stroke-width', samples.map(s => num(s.strokeWidth * s.scale)));
    }
    letterSvgs.push(
      `<path d="${escAttr(ds[0])}" fill="${escAttr(first.fill)}"`
      + (first.stroke !== 'none'
        ? ` stroke="${escAttr(first.stroke)}" stroke-width="${num(first.strokeWidth * first.scale)}"` : '')
      + (first.opacity !== 1 ? ` opacity="${num(first.opacity)}"` : '')
      + `>${inner}</path>`,
    );
  });

  const shapeSvgs = (data.shapes ?? []).map(shapeToSvg).filter(Boolean);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`
    + defs + bgRect
    + `<g transform="translate(${num(tx)} ${num(ty)}) scale(${num(scale)})">`
    + letterSvgs.join('') + shapeSvgs.join('')
    + `</g></svg>`;
}

// --- Project serialize / parse ---------------------------------------------

export function serializeKineticProject(data: KineticTextData, text: string): string {
  return JSON.stringify({ kind: 'kinocraft-kinetic', version: 1, text, data });
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const optNum = (v: unknown) => v === undefined || isNum(v);
const optStr = (v: unknown) => v === undefined || typeof v === 'string';
const optBool = (v: unknown) => v === undefined || typeof v === 'boolean';

function validPoint(p: unknown): boolean {
  return isObj(p)
    && (p.type === 'M' || p.type === 'L' || p.type === 'C' || p.type === 'Q' || p.type === 'Z')
    && isNum(p.x) && isNum(p.y)
    && optNum(p.x1) && optNum(p.y1) && optNum(p.x2) && optNum(p.y2)
    && optBool(p.smooth);
}
const validPoints = (v: unknown): boolean => Array.isArray(v) && v.every(validPoint);

function validKeyframe(kf: unknown): boolean {
  return isObj(kf)
    && isNum(kf.time) && validPoints(kf.points) && typeof kf.fill === 'string'
    && typeof kf.easing === 'string' && kf.easing in EASINGS
    && (kf.bezier === undefined
      || (Array.isArray(kf.bezier) && kf.bezier.length === 4 && kf.bezier.every(isNum)))
    && optStr(kf.stroke) && optNum(kf.strokeWidth) && optNum(kf.opacity)
    && optNum(kf.x) && optNum(kf.y) && optNum(kf.scale) && optNum(kf.rotation);
}

function validShape(s: unknown): boolean {
  return isObj(s)
    && typeof s.id === 'string'
    && (s.kind === 'circle' || s.kind === 'oval' || s.kind === 'rounded-rect'
      || s.kind === 'polygon' || s.kind === 'freehand')
    && (s.parentLetter === null || isNum(s.parentLetter))
    && isNum(s.x) && isNum(s.y) && isNum(s.w) && isNum(s.h)
    && typeof s.fill === 'string'
    && optStr(s.stroke) && optNum(s.strokeWidth) && optNum(s.opacity)
    && (s.points === undefined
      || (Array.isArray(s.points) && s.points.every(p => isObj(p) && isNum(p.x) && isNum(p.y))));
}

/** Parse + validate a serializeKineticProject payload. Returns null for
 *  anything malformed instead of throwing. */
export function parseKineticProject(json: string): { text: string; data: KineticTextData } | null {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return null; }
  if (!isObj(raw) || raw.kind !== 'kinocraft-kinetic' || raw.version !== 1) return null;
  if (typeof raw.text !== 'string' || !isObj(raw.data)) return null;
  const d = raw.data;
  if (!Array.isArray(d.letters)
    || !d.letters.every(l => isObj(l) && typeof l.char === 'string' && validPoints(l.base))) return null;
  if (!isObj(d.keyframes)
    || !Object.values(d.keyframes).every(list => Array.isArray(list) && list.every(validKeyframe))) return null;
  if (typeof d.fill !== 'string' || typeof d.fontName !== 'string') return null;
  if (d.shapes !== undefined && !(Array.isArray(d.shapes) && d.shapes.every(validShape))) return null;
  if (d.background !== undefined) {
    const b = d.background;
    if (!isObj(b)
      || !(b.type === 'none' || b.type === 'solid' || b.type === 'gradient' || b.type === 'transparent')
      || typeof b.color !== 'string' || !optStr(b.color2)) return null;
  }
  if (!optBool(d.motionBlur) || !optBool(d.onionSkin)) return null;
  if (d.audio !== undefined) {
    const a = d.audio;
    if (!isObj(a) || typeof a.name !== 'string' || !isNum(a.duration)
      || !Array.isArray(a.peaks) || !a.peaks.every(isNum)) return null;
  }
  return { text: raw.text, data: d as unknown as KineticTextData };
}
