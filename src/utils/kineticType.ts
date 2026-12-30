// Kinetic Typography core: letter path points, keyframes, easing,
// 1:1 point interpolation. Pure functions, no DOM, unit-testable.
export type PointType = 'M' | 'L' | 'C' | 'Q' | 'Z';
export interface PathPoint {
  type: PointType;
  x: number; y: number;
  x1?: number; y1?: number;
  x2?: number; y2?: number;
}
export type EasingName = 'linear' | 'easeInOut' | 'bounce' | 'elastic';
export interface KineticKeyframe {
  time: number;
  points: PathPoint[];
  fill: string;
  easing: EasingName;
}
export const EASINGS: Record<EasingName, (t: number) => number> = {
  linear: t => t,
  easeInOut: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  bounce: t => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
  elastic: t => (t === 0 || t === 1 ? t
    : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
};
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
    });
  }
  return out;
}

const hexMix = (a: string, b: string, t: number): string => {
  const pa = /^#([0-9a-f]{6})$/i.exec(a), pb = /^#([0-9a-f]{6})$/i.exec(b);
  if (!pa || !pb) return t < 0.5 ? a : b;
  const va = parseInt(pa[1], 16), vb = parseInt(pb[1], 16);
  const ch = (shift: number) => Math.round(((va >> shift) & 255) + (((vb >> shift) & 255) - ((va >> shift) & 255)) * t);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
};

/** Sample a letter at a time: interpolated points + fill. The easing
 *  stored on a keyframe governs the segment ENDING at that keyframe. */
export function sampleLetter(
  base: PathPoint[], baseFill: string, keyframes: KineticKeyframe[], time: number,
): { points: PathPoint[]; fill: string } {
  if (!keyframes.length) return { points: base, fill: baseFill };
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  if (time <= sorted[0].time) return { points: sorted[0].points, fill: sorted[0].fill };
  const last = sorted[sorted.length - 1];
  if (time >= last.time) return { points: last.points, fill: last.fill };
  for (let i = 1; i < sorted.length; i++) {
    if (time <= sorted[i].time) {
      const prev = sorted[i - 1], next = sorted[i];
      const span = next.time - prev.time || 1;
      const raw = (time - prev.time) / span;
      const eased = EASINGS[next.easing](Math.min(1, Math.max(0, raw)));
      return {
        points: interpolatePoints(prev.points, next.points, eased),
        fill: hexMix(prev.fill, next.fill, eased),
      };
    }
  }
  return { points: last.points, fill: last.fill };
}

export const formatTime = (seconds: number): string => {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
};

export interface KineticLetter { char: string; base: PathPoint[] }
export interface KineticTextData {
  letters: KineticLetter[];
  keyframes: Record<number, KineticKeyframe[]>;
  fill: string;
  fontName: string;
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
