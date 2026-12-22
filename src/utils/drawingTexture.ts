import type { Composition, D, Pt } from './sentenceDraw';
import type { SettingPalette } from './sentenceSettings';
import type { VectorPath } from './vectorForge';

/**
 * Flat texture, light and emotion grading for Vector Forge drawings.
 *
 * Everything here is flat Illustrator language only: hatch lines, stipple
 * dots, 2–3 hard value steps for shadow, a hard rim-light band, dot grain
 * and palette transforms. No gradients, no blur, no 3D shading, no anime
 * cel gloss — value changes happen in discrete printed steps, the way a
 * screen-print or risograph illustration does it.
 *
 * Coordinates follow sentenceDraw: points are fractions (x of frame width,
 * y of frame height), sizes/widths are fractions of the short side, and
 * every painter takes the shared `D` kit and returns plain `VectorPath[]`
 * (hex fill/stroke or 'none') ready to drop into a `Layer`.
 *
 * All randomness is seeded and deterministic: same seed, same texture,
 * so a re-render never reshuffles the grain under the viewer.
 */

// ---------------------------------------------------------------- types

/** Where the light comes FROM. Shadow falls on the opposite side. */
export type LightDirection =
  | 'left' | 'right' | 'top' | 'bottom'
  | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export type HatchStyle = 'diagonal' | 'cross' | 'horizontal' | 'vertical';

export type EmotionGrade = 'neutral' | 'joy' | 'sorrow' | 'fear' | 'hope' | 'anger';

/** Fractional rectangle: x/y top-left, w/h size, all frame fractions. */
export interface TextureRegion { x: number; y: number; w: number; h: number }

export interface HatchOptions {
  style?: HatchStyle;
  /** Line angle in degrees (0 = horizontal). Default -45 (rising diagonal). */
  angleDeg?: number;
  /** Gap between lines, fraction of short side. Default 0.035. */
  spacing?: number;
  /** Stroke width, fraction of short side. Default 0.0045. */
  weight?: number;
  /** 0..1 hand-drawn wobble on line placement. Default 0.25. */
  jitter?: number;
  seed?: number;
}

export interface StippleOptions {
  /** Target dot count before falloff rejection. Default 90, capped 600. */
  density?: number;
  /** Dot radius, fraction of short side. Default 0.006. */
  dotSize?: number;
  /** 0..1 — dots thin out toward `falloffToward`. Default 0 (even). */
  falloff?: number;
  falloffToward?: LightDirection;
  seed?: number;
}

export interface GrainOptions {
  /** Dot count. Default 140, capped 800. */
  density?: number;
  /** Dot radius, fraction of short side. Default 0.0035. */
  dotSize?: number;
  /** Second ink alternated with the main colour (paper tooth). */
  altColor?: string;
  region?: TextureRegion;
  seed?: number;
}

export interface ShadowOptions {
  /** Hard value steps: 2 or 3. Default 2. */
  steps?: 2 | 3;
  lightFrom?: LightDirection;
  /** Fraction of the shape's extent the shadow covers. Default 0.45. */
  coverage?: number;
  /** Total darkening at the deepest step, 0..1. Default 0.42. */
  depth?: number;
}

export interface RimOptions {
  lightFrom?: LightDirection;
  /** Band width as fraction of the shape's extent. Default 0.09. */
  width?: number;
  /** 1 hard band, or 2 (outer band brighter). Default 1. */
  steps?: 1 | 2;
}

export interface GradeOptions {
  /** 0 = identity, 1 = full grade. Default 1. */
  strength?: number;
}

/** Descriptor for one emotion grade — the transform, as data. */
export interface EmotionGradeSpec {
  id: EmotionGrade;
  label: string;
  /** Saturation multiplier. */
  saturation: number;
  /** Lightness shift, -1..1. */
  lightness: number;
  /** Contrast around mid-lightness; 1 = unchanged. */
  contrast: number;
  /** Colour every hue is pulled toward (the grade's cast). */
  cast: string;
  /** How strongly the cast is mixed in, 0..1. */
  castAmount: number;
  /** Accent colour the grade forces on palette accents, if any. */
  accent?: string;
  description: string;
}

/** Recommended texture recipe per emotion — density follows feeling. */
export interface EmotionTextureSpec {
  emotion: EmotionGrade;
  hatch: HatchStyle | 'none';
  hatchSpacing: number;
  stippleDensity: number;
  grainDensity: number;
  shadowSteps: 2 | 3;
  shadowDepth: number;
  rim: boolean;
}

export const EMOTION_GRADES: Record<EmotionGrade, EmotionGradeSpec> = {
  neutral: {
    id: 'neutral', label: 'Neutral', saturation: 1, lightness: 0, contrast: 1,
    cast: '#808080', castAmount: 0, description: 'No grade; palette as drawn.',
  },
  joy: {
    id: 'joy', label: 'Joy — warm', saturation: 1.55, lightness: 0.045, contrast: 1.04,
    cast: '#ffb347', castAmount: 0.12,
    description: 'Warm golden cast, lifted saturation and light.',
  },
  sorrow: {
    id: 'sorrow', label: 'Sorrow — desaturated blue', saturation: 0.42, lightness: -0.03, contrast: 0.92,
    cast: '#5b7fa6', castAmount: 0.3,
    description: 'Colour drains toward blue-grey; contrast softens.',
  },
  fear: {
    id: 'fear', label: 'Fear — dark contrast', saturation: 0.62, lightness: -0.11, contrast: 1.45,
    cast: '#1d2b3a', castAmount: 0.22,
    description: 'Shadows crush, highlights stay hard, cold cast.',
  },
  hope: {
    id: 'hope', label: 'Hope — dawn', saturation: 1.12, lightness: 0.07, contrast: 0.96,
    cast: '#ffc9a3', castAmount: 0.24, accent: '#ff9e5e',
    description: 'Dawn peach-gold cast; shadows lift like first light.',
  },
  anger: {
    id: 'anger', label: 'Anger — red accent', saturation: 0.72, lightness: -0.05, contrast: 1.22,
    cast: '#4a2320', castAmount: 0.18, accent: '#c22e2e',
    description: 'World desaturates and darkens; reds alone stay hot.',
  },
};

export const EMOTION_TEXTURES: Record<EmotionGrade, EmotionTextureSpec> = {
  neutral: { emotion: 'neutral', hatch: 'diagonal', hatchSpacing: 0.04, stippleDensity: 50, grainDensity: 90, shadowSteps: 2, shadowDepth: 0.36, rim: false },
  joy: { emotion: 'joy', hatch: 'none', hatchSpacing: 0.055, stippleDensity: 70, grainDensity: 60, shadowSteps: 2, shadowDepth: 0.28, rim: true },
  sorrow: { emotion: 'sorrow', hatch: 'horizontal', hatchSpacing: 0.03, stippleDensity: 40, grainDensity: 110, shadowSteps: 2, shadowDepth: 0.34, rim: false },
  fear: { emotion: 'fear', hatch: 'cross', hatchSpacing: 0.024, stippleDensity: 110, grainDensity: 220, shadowSteps: 3, shadowDepth: 0.58, rim: true },
  hope: { emotion: 'hope', hatch: 'none', hatchSpacing: 0.05, stippleDensity: 90, grainDensity: 70, shadowSteps: 2, shadowDepth: 0.26, rim: true },
  anger: { emotion: 'anger', hatch: 'diagonal', hatchSpacing: 0.026, stippleDensity: 60, grainDensity: 160, shadowSteps: 3, shadowDepth: 0.5, rim: true },
};

export function emotionTexture(emotion: EmotionGrade): EmotionTextureSpec {
  return { ...EMOTION_TEXTURES[emotion] };
}

// ---------------------------------------------------------------- colour

const HEX = /^#[0-9a-f]{6}$/i;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface Rgb { r: number; g: number; b: number }
interface Hsl { h: number; s: number; l: number }

function parseHex(color: string): Rgb {
  if (!HEX.test(color)) throw new TypeError(`drawingTexture: expected #rrggbb colour, got "${color}"`);
  const n = parseInt(color.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function toHex({ r, g, b }: Rgb): string {
  const c = (v: number) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}
function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === R) h = ((G - B) / d + (G < B ? 6 : 0)) * 60;
  else if (max === G) h = ((B - R) / d + 2) * 60;
  else h = ((R - G) / d + 4) * 60;
  return { h, s, l };
}
function hslToRgb({ h, s, l }: Hsl): Rgb {
  const H = ((h % 360) + 360) % 360 / 360, S = clamp01(s), L = clamp01(l);
  if (S === 0) { const v = L * 255; return { r: v, g: v, b: v }; }
  const q = L < 0.5 ? L * (1 + S) : L + S - L * S, p = 2 * L - q;
  const f = (t: number) => {
    let T = t; if (T < 0) T += 1; if (T > 1) T -= 1;
    if (T < 1 / 6) return p + (q - p) * 6 * T;
    if (T < 1 / 2) return q;
    if (T < 2 / 3) return p + (q - p) * (2 / 3 - T) * 6;
    return p;
  };
  return { r: f(H + 1 / 3) * 255, g: f(H) * 255, b: f(H - 1 / 3) * 255 };
}

/** Mix two hex colours; t=0 gives a, t=1 gives b. */
export function mixColor(a: string, b: string, t: number): string {
  const A = parseHex(a), B = parseHex(b), k = clamp01(t);
  return toHex({ r: A.r + (B.r - A.r) * k, g: A.g + (B.g - A.g) * k, b: A.b + (B.b - A.b) * k });
}

/** amount > 0 lightens toward white, < 0 darkens toward black (flat steps). */
export function shadeColor(color: string, amount: number): string {
  const k = clamp(amount, -1, 1);
  return k >= 0 ? mixColor(color, '#ffffff', k) : mixColor(color, '#000000', -k);
}

/** Perceived luminance 0..1 — for checking value order of flat steps. */
export function luminance(color: string): number {
  const { r, g, b } = parseHex(color);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * Flat value steps from a base colour: [base, shade, (deep shade)].
 * 2–3 discrete printed values — the only "shading" this kit allows.
 */
export function valueSteps(base: string, steps: 2 | 3 = 2, depth = 0.42): string[] {
  parseHex(base);
  return shadeSteps(base, steps, depth);
}

/** [base, …count-1 evenly spaced shades down to depth]. */
function shadeSteps(base: string, count: number, depth: number): string[] {
  const d = clamp(depth, 0.05, 0.9);
  return Array.from({ length: count }, (_, i) =>
    i === 0 ? base.toLowerCase() : shadeColor(base, -(d * i) / (count - 1 || 1)));
}

/** Flat light steps: [base, light, (bright)] for rim/highlight bands. */
export function lightSteps(base: string, steps: 2 | 3 = 2, lift = 0.45): string[] {
  parseHex(base);
  const d = clamp(lift, 0.05, 0.9);
  return Array.from({ length: steps }, (_, i) =>
    i === 0 ? base.toLowerCase() : shadeColor(base, (d * i) / (steps - 1 || 1)));
}

// ---------------------------------------------------------------- seeded rng

function rng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- geometry
// Work in "short-side space" (x*W/S, y*H/S) so angles, spacing and dot
// sizes mean the same in 16:9 and 9:16, then convert back to fractions.

type V = [number, number];
const toSpace = (d: D, [x, y]: Pt): V => [(x * d.W) / d.S, (y * d.H) / d.S];
const fromSpace = (d: D, [x, y]: V): Pt => [(x * d.S) / d.W, (y * d.S) / d.H];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1];

const LIGHT_VECTORS: Record<LightDirection, V> = {
  left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1],
  'top-left': [-0.7071, -0.7071], 'top-right': [0.7071, -0.7071],
  'bottom-left': [-0.7071, 0.7071], 'bottom-right': [0.7071, 0.7071],
};

const regionPts = (r: TextureRegion): Pt[] => [
  [r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h],
];

function pointInPolygon([x, y]: Pt, pts: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Clip a polygon (space coords) to the half-plane dot(p,u) >= t (or <= t). */
function clipHalfPlane(pts: V[], u: V, t: number, keepAbove: boolean): V[] {
  const out: V[] = [];
  const side = (p: V) => (keepAbove ? dot(p, u) - t : t - dot(p, u));
  for (let i = 0; i < pts.length; i++) {
    const cur = pts[i], prev = pts[(i + pts.length - 1) % pts.length];
    const sc = side(cur), sp = side(prev);
    if (sc >= 0) {
      if (sp < 0) { const k = sp / (sp - sc); out.push([prev[0] + (cur[0] - prev[0]) * k, prev[1] + (cur[1] - prev[1]) * k]); }
      out.push(cur);
    } else if (sp >= 0) {
      const k = sp / (sp - sc); out.push([prev[0] + (cur[0] - prev[0]) * k, prev[1] + (cur[1] - prev[1]) * k]);
    }
  }
  return out;
}

/** Slice of a shape between two projections along u — one flat band. */
function bandPath(d: D, name: string, pts: Pt[], u: V, lo: number, hi: number, fill: string): VectorPath | null {
  let poly = pts.map((p) => toSpace(d, p));
  poly = clipHalfPlane(poly, u, lo, true);
  poly = clipHalfPlane(poly, u, hi, false);
  if (poly.length < 3) return null;
  return d.poly(name, poly.map((p) => fromSpace(d, p)), fill);
}

function projectionRange(d: D, pts: Pt[], u: V): [number, number] {
  const ts = pts.map((p) => dot(toSpace(d, p), u));
  return [Math.min(...ts), Math.max(...ts)];
}

// ---------------------------------------------------------------- hatching

/**
 * Hatch lines clipped inside a polygon — the classic flat tone.
 * 'cross' lays a second family at +90°. Lines are open stroked paths,
 * fill 'none', exactly like D.line output.
 */
export function hatchInPolygon(
  d: D, name: string, pts: Pt[], color: string, opts: HatchOptions = {},
): VectorPath[] {
  parseHex(color);
  if (pts.length < 3) return [];
  const style = opts.style ?? 'diagonal';
  const baseAngle = style === 'horizontal' ? 0 : style === 'vertical' ? 90 : (opts.angleDeg ?? -45);
  const angles = style === 'cross' ? [baseAngle, baseAngle + 90] : [baseAngle];
  const spacing = clamp(opts.spacing ?? 0.035, 0.008, 0.25);
  const weight = clamp(opts.weight ?? 0.0045, 0.001, 0.03);
  const jitter = clamp(opts.jitter ?? 0.25, 0, 1);
  const rand = rng(opts.seed ?? 1);
  const poly = pts.map((p) => toSpace(d, p));
  const out: VectorPath[] = [];

  for (const angleDeg of angles) {
    const a = (angleDeg * Math.PI) / 180;
    const dir: V = [Math.cos(a), Math.sin(a)];
    const normal: V = [-dir[1], dir[0]];
    const cs = poly.map((p) => dot(p, normal));
    const lo = Math.min(...cs), hi = Math.max(...cs);
    const count = Math.min(220, Math.floor((hi - lo) / spacing));
    for (let i = 1; i <= count; i++) {
      const c = lo + i * spacing + (rand() - 0.5) * spacing * jitter;
      if (c >= hi) continue;
      // Intersect the infinite line {p : dot(p,normal)=c} with the polygon.
      const ts: number[] = [];
      for (let e = 0; e < poly.length; e++) {
        const p = poly[e], q = poly[(e + 1) % poly.length];
        const dp = dot(p, normal) - c, dq = dot(q, normal) - c;
        if ((dp < 0 && dq >= 0) || (dp >= 0 && dq < 0)) {
          const k = dp / (dp - dq);
          ts.push(dot([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k], dir));
        }
      }
      ts.sort((x, y) => x - y);
      const origin: V = [normal[0] * c, normal[1] * c];
      for (let s = 0; s + 1 < ts.length; s += 2) {
        const inset = spacing * 0.18;
        const t0 = ts[s] + inset, t1 = ts[s + 1] - inset;
        if (t1 - t0 < spacing * 0.25) continue;
        const p0 = fromSpace(d, [origin[0] + dir[0] * t0, origin[1] + dir[1] * t0]);
        const p1 = fromSpace(d, [origin[0] + dir[0] * t1, origin[1] + dir[1] * t1]);
        out.push(d.line(`${name} hatch ${out.length + 1}`, [p0, p1], color, weight));
      }
    }
  }
  return out;
}

/** Hatch a fractional rectangle (wall, ground band, sky patch…). */
export function hatchFill(
  d: D, name: string, region: TextureRegion, color: string, opts: HatchOptions = {},
): VectorPath[] {
  return hatchInPolygon(d, name, regionPts(region), color, opts);
}

// ---------------------------------------------------------------- stipple & grain

/**
 * Stipple dots inside a polygon. With falloff, dots thin toward one side
 * — a printed tone gradient made only of dots, never a smooth blend.
 */
export function stippleInPolygon(
  d: D, name: string, pts: Pt[], color: string, opts: StippleOptions = {},
): VectorPath[] {
  parseHex(color);
  if (pts.length < 3) return [];
  const density = Math.round(clamp(opts.density ?? 90, 0, 600));
  const dotSize = clamp(opts.dotSize ?? 0.006, 0.0015, 0.03);
  const falloff = clamp(opts.falloff ?? 0, 0, 1);
  const toward = LIGHT_VECTORS[opts.falloffToward ?? 'right'];
  const rand = rng(opts.seed ?? 1);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const [tLo, tHi] = projectionRange(d, pts, toward);
  const out: VectorPath[] = [];
  let guard = density * 30 + 100;
  while (out.length < density && guard-- > 0) {
    const p: Pt = [x0 + rand() * (x1 - x0), y0 + rand() * (y1 - y0)];
    if (!pointInPolygon(p, pts)) continue;
    if (falloff > 0) {
      const t = tHi > tLo ? (dot(toSpace(d, p), toward) - tLo) / (tHi - tLo) : 0;
      if (rand() < falloff * t) continue; // thinner toward the falloff side
    }
    const r = dotSize * (0.7 + rand() * 0.6);
    out.push(d.ellipse(`${name} stipple ${out.length + 1}`, p[0], p[1], r, r, color));
  }
  return out;
}

/** Stipple a fractional rectangle. */
export function stippleFill(
  d: D, name: string, region: TextureRegion, color: string, opts: StippleOptions = {},
): VectorPath[] {
  return stippleInPolygon(d, name, regionPts(region), color, opts);
}

/**
 * Paper grain over a region (default: whole frame) — sparse tiny dots in
 * one or two inks. Lay it as the top layer of a composition.
 */
export function grainOverlay(d: D, name: string, color: string, opts: GrainOptions = {}): VectorPath[] {
  parseHex(color);
  if (opts.altColor) parseHex(opts.altColor);
  const region = opts.region ?? { x: 0, y: 0, w: 1, h: 1 };
  const density = Math.round(clamp(opts.density ?? 140, 0, 800));
  const dotSize = clamp(opts.dotSize ?? 0.0035, 0.001, 0.02);
  const rand = rng(opts.seed ?? 1);
  const out: VectorPath[] = [];
  for (let i = 0; i < density; i++) {
    const cx = region.x + rand() * region.w;
    const cy = region.y + rand() * region.h;
    const r = dotSize * (0.6 + rand() * 0.8);
    const fill = opts.altColor && i % 2 === 1 ? opts.altColor : color;
    out.push(d.ellipse(`${name} grain ${i + 1}`, cx, cy, r, r, fill));
  }
  return out;
}

// ---------------------------------------------------------------- flat light

/**
 * Flat shadow steps on a shape: the side away from the light is sliced
 * into 2–3 hard value bands, darkest at the shadow edge. Paint these
 * directly over the shape's base fill.
 */
export function shadowBands(
  d: D, name: string, pts: Pt[], base: string, opts: ShadowOptions = {},
): VectorPath[] {
  if (pts.length < 3) return [];
  const steps = opts.steps ?? 2;
  const coverage = clamp(opts.coverage ?? 0.45, 0.05, 0.95);
  const depth = clamp(opts.depth ?? 0.42, 0.05, 0.9);
  const light = LIGHT_VECTORS[opts.lightFrom ?? 'top-left'];
  const shadowDir: V = [-light[0], -light[1]];
  const [lo, hi] = projectionRange(d, pts, shadowDir);
  const extent = hi - lo;
  if (extent <= 0) return [];
  const shades = shadeSteps(base, steps + 1, depth).slice(1);
  const out: VectorPath[] = [];
  for (let i = 0; i < steps; i++) {
    // Band i runs from the inner edge of the shadow toward the dark edge.
    const bandLo = hi - extent * coverage * ((steps - i) / steps);
    const bandHi = hi - extent * coverage * ((steps - i - 1) / steps);
    const p = bandPath(d, `${name} shadow step ${i + 1}`, pts, shadowDir, bandLo, bandHi, shades[i]);
    if (p) out.push(p);
  }
  return out;
}

/**
 * Rim light as a flat band hugging the light-facing edge of a shape —
 * one hard printed stripe, optionally with a brighter outer stripe.
 * `color` defaults to a lifted step of `base`.
 */
export function rimLightBand(
  d: D, name: string, pts: Pt[], base: string, color?: string, opts: RimOptions = {},
): VectorPath[] {
  if (pts.length < 3) return [];
  parseHex(base);
  if (color) parseHex(color);
  const light = LIGHT_VECTORS[opts.lightFrom ?? 'top-left'];
  const width = clamp(opts.width ?? 0.09, 0.02, 0.4);
  const steps = opts.steps ?? 1;
  const [lo, hi] = projectionRange(d, pts, light);
  const extent = hi - lo;
  if (extent <= 0) return [];
  const outer = color ?? shadeColor(base, 0.55);
  const inner = color ? shadeColor(color, -0.18) : shadeColor(base, 0.32);
  const out: VectorPath[] = [];
  if (steps === 2) {
    const p = bandPath(d, `${name} rim light inner`, pts, light, hi - extent * width, hi - extent * width * 0.45, inner);
    if (p) out.push(p);
  }
  const p = bandPath(d, `${name} rim light`, pts, light, hi - extent * width * (steps === 2 ? 0.45 : 1), hi, outer);
  if (p) out.push(p);
  return out;
}

// ---------------------------------------------------------------- emotion grading

/**
 * Grade one colour. Anger is special: reds are boosted while everything
 * else desaturates, so the red accent survives the grade. Hope lifts
 * shadows (dawn), fear crushes them (contrast) — still flat palette
 * transforms, applied per colour, never a photographic filter.
 */
export function gradeColor(color: string, emotion: EmotionGrade, opts: GradeOptions = {}): string {
  const rgb = parseHex(color);
  const strength = clamp01(opts.strength ?? 1);
  if (emotion === 'neutral' || strength === 0) return color.toLowerCase();
  const spec = EMOTION_GRADES[emotion];
  // Cast first, then saturation/light/contrast — so a warm cast on a green
  // does not muddy it before the saturation lift can act.
  const casted = mixColor(color, spec.cast, spec.castAmount * strength * (emotion === 'anger' ? 0.6 : 1));
  const hsl = rgbToHsl(parseHex(casted));
  const orig = rgbToHsl(rgb);

  let sat = hsl.s * (1 + (spec.saturation - 1) * strength);
  let light = hsl.l + spec.lightness * strength;
  const contrast = 1 + (spec.contrast - 1) * strength;
  light = 0.5 + (light - 0.5) * contrast;
  if (emotion === 'hope') light += (1 - orig.l) * 0.1 * strength; // dawn lifts shadows most
  if (emotion === 'anger') {
    const redness = Math.max(0, 1 - Math.min(Math.abs(orig.h), 360 - Math.abs(orig.h)) / 45);
    sat = orig.s * (1 - 0.55 * strength) + redness * orig.s * 0.9 * strength;
    light += redness * 0.03 * strength;
  }
  return toHex(hslToRgb({ h: hsl.h, s: clamp01(sat), l: clamp01(light) }));
}

/**
 * Grade a whole palette, key by key. Works on SettingPalette and on any
 * string-keyed colour record (detail tints etc.); input is not mutated.
 * Anger forces the accent red, hope warms the sky toward dawn.
 */
export function gradePalette(palette: SettingPalette, emotion: EmotionGrade, opts?: GradeOptions): SettingPalette;
export function gradePalette<T extends Record<string, string>>(palette: T, emotion: EmotionGrade, opts?: GradeOptions): T;
export function gradePalette<T extends Record<string, string>>(
  palette: T, emotion: EmotionGrade, opts: GradeOptions = {},
): T {
  const strength = clamp01(opts.strength ?? 1);
  const spec = EMOTION_GRADES[emotion];
  const out = {} as Record<string, string>;
  for (const [key, value] of Object.entries(palette)) {
    let graded = gradeColor(value, emotion, opts);
    if (spec.accent && key === 'accent') graded = mixColor(graded, spec.accent, 0.75 * strength);
    if (emotion === 'hope' && key === 'sky') graded = mixColor(graded, '#ffd9b0', 0.45 * strength);
    if (emotion === 'fear' && key === 'sky') graded = mixColor(graded, '#16222f', 0.5 * strength);
    out[key] = graded;
  }
  return out as T;
}

/** Convenience typed for the setting palette used across sentence scenes. */
export function gradeSettingPalette(
  palette: SettingPalette, emotion: EmotionGrade, opts: GradeOptions = {},
): SettingPalette {
  return gradePalette(palette, emotion, opts);
}

/** Recolour every fill/stroke of a path list; geometry and names untouched. */
export function gradePaths(paths: readonly VectorPath[], emotion: EmotionGrade, opts: GradeOptions = {}): VectorPath[] {
  const paint = (c: string) => (c === 'none' ? c : gradeColor(c, emotion, opts));
  return paths.map((p) => ({ ...p, fill: paint(p.fill), stroke: paint(p.stroke) }));
}

/** Grade a whole composition (layers, texts, background) in one call. */
export function gradeComposition(comp: Composition, emotion: EmotionGrade, opts: GradeOptions = {}): Composition {
  return {
    background: gradeColor(comp.background, emotion, opts),
    texts: comp.texts.map((t) => ({ ...t, color: gradeColor(t.color, emotion, opts) })),
    layers: comp.layers.map((l) => ({ ...l, paths: gradePaths(l.paths, emotion, opts) })),
  };
}

// ---------------------------------------------------------------- combined painter

export interface TexturedShapeOptions {
  emotion?: EmotionGrade;
  gradeStrength?: number;
  lightFrom?: LightDirection;
  /** false = no shadow bands. Default: emotion recipe or 2 steps. */
  shadow?: ShadowOptions | false;
  /** true = rim band in a lifted step of the base. Default per emotion. */
  rim?: boolean | RimOptions;
  hatch?: (HatchOptions & { color?: string }) | false;
  stipple?: (StippleOptions & { color?: string }) | false;
  seed?: number;
}

/**
 * One-call flat textured shape, painted back-to-front:
 * base fill → shadow steps → hatch → stipple → rim band.
 * With an emotion, colours are graded and texture density follows the
 * emotion recipe unless overridden. Returns paths for a single Layer.
 */
export function texturedShape(
  d: D, name: string, pts: Pt[], base: string, opts: TexturedShapeOptions = {},
): VectorPath[] {
  parseHex(base);
  const emotion = opts.emotion ?? 'neutral';
  const recipe = EMOTION_TEXTURES[emotion];
  const grade = (c: string) => gradeColor(c, emotion, { strength: opts.gradeStrength });
  const gradedBase = grade(base);
  const lightFrom = opts.lightFrom ?? 'top-left';
  const seed = opts.seed ?? 1;
  const out: VectorPath[] = [d.poly(name, pts, gradedBase)];

  if (opts.shadow !== false) {
    out.push(...shadowBands(d, name, pts, gradedBase, {
      steps: recipe.shadowSteps, depth: recipe.shadowDepth, lightFrom, ...(opts.shadow ?? {}),
    }));
  }
  const hatchOpts = opts.hatch === undefined
    ? (recipe.hatch === 'none' ? false : { style: recipe.hatch, spacing: recipe.hatchSpacing })
    : opts.hatch;
  if (hatchOpts) {
    const { color, ...rest } = hatchOpts;
    out.push(...hatchInPolygon(d, name, pts, grade(color ?? shadeColor(base, -0.35)), { seed, ...rest }));
  }
  if (opts.stipple) {
    const { color, ...rest } = opts.stipple;
    out.push(...stippleInPolygon(d, name, pts, grade(color ?? shadeColor(base, -0.3)), { seed: seed + 7, ...rest }));
  }
  const rim = opts.rim ?? recipe.rim;
  if (rim) {
    out.push(...rimLightBand(d, name, pts, gradedBase, undefined, {
      lightFrom, ...(rim === true ? {} : rim),
    }));
  }
  return out;
}
