import type { Composition, D, Pt } from './sentenceDraw';
import type { SettingPalette } from './sentenceSettings';
import type { VectorPath } from './vectorForge';

/**
 * Flat texture, light, designed colour and emotion grading for Vector
 * Forge drawings.
 *
 * Colour is designed, not filled: every palette has roles (quiet
 * background, midground, ground anchor, hero/accent) with a value
 * hierarchy between them — background sits light-and-quiet or
 * dark-and-quiet, the hero/accent carries the highest saturation and
 * contrast in the frame, and nothing else competes with it. Palettes
 * are chosen per script topic/setting/emotion (`designedPalette`,
 * `paletteForScript`, `designedPaletteForSetting`), any incoming
 * palette can be pulled back into hierarchy (`enforceValueHierarchy`,
 * applied by `gradeSettingPalette`), and `auditPalette` reports the
 * failures this replaces: flat saturated background blocks, a green
 * field standing in for the sea, a grey road dominating an interior,
 * an accent that does not out-contrast its ground.
 *
 * Texture goes only where the eye goes: hatch/stipple/grain accept a
 * focal point and thin out away from it, grain inks are muted toward
 * each other so paper tooth never reads as sparkle, and
 * `withoutSparkleNoise` strips decorative sparkle paths outright.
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
  /** Gap between lines, fraction of short side. Default 0.045. */
  spacing?: number;
  /** Stroke width, fraction of short side. Default 0.0038. */
  weight?: number;
  /** 0..1 hand-drawn wobble on line placement. Default 0.18. */
  jitter?: number;
  /**
   * Focal point (frame fractions): hatch segments are clipped to a disc
   * around it, so tone gathers where the eye goes and the rest of the
   * shape stays clean flat colour. Omit for even tone.
   */
  focus?: Pt;
  /** Focal disc radius, fraction of short side. Default 0.34. */
  focusRadius?: number;
  seed?: number;
}

export interface StippleOptions {
  /** Target dot count before falloff rejection. Default 56, capped 320. */
  density?: number;
  /** Dot radius, fraction of short side. Default 0.005. */
  dotSize?: number;
  /** 0..1 — dots thin out toward `falloffToward`. Default 0 (even). */
  falloff?: number;
  falloffToward?: LightDirection;
  /** Focal point: dots cluster near it and thin with distance. */
  focus?: Pt;
  /** Focal radius, fraction of short side. Default 0.34. */
  focusRadius?: number;
  seed?: number;
}

export interface GrainOptions {
  /** Dot count. Default 48, capped 240 — grain is tooth, not confetti. */
  density?: number;
  /** Dot radius, fraction of short side. Default 0.0022. */
  dotSize?: number;
  /**
   * Second ink alternated with the main colour (paper tooth). Both inks
   * are muted toward each other before painting, so a white alt ink can
   * never sparkle against a dark ground.
   */
  altColor?: string;
  region?: TextureRegion;
  /**
   * Focal point (frame fractions, usually the hero): most grain gathers
   * near it and only a sparse remainder crosses the frame. Without a
   * focus the grain stays sparse, tiny and low-contrast.
   */
  focus?: Pt;
  /** Focal radius, fraction of short side. Default 0.36. */
  focusRadius?: number;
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
  /**
   * Restore value hierarchy while grading (quiet background, hero
   * leading on saturation/contrast; large background blocks in
   * `gradePaths` are muted). Default true; strength 0 disables it too.
   */
  valueHierarchy?: boolean;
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
    id: 'joy', label: 'Joy — warm', saturation: 1.42, lightness: 0.045, contrast: 1.04,
    cast: '#ffb347', castAmount: 0.12,
    description: 'Warm golden cast, lifted saturation and light.',
  },
  sorrow: {
    id: 'sorrow', label: 'Sorrow — desaturated blue', saturation: 0.42, lightness: -0.03, contrast: 0.92,
    cast: '#5b7fa6', castAmount: 0.3,
    description: 'Colour drains toward blue-grey; contrast softens.',
  },
  fear: {
    id: 'fear', label: 'Fear — dark contrast', saturation: 0.62, lightness: -0.11, contrast: 1.4,
    cast: '#1d2b3a', castAmount: 0.22,
    description: 'Shadows crush, highlights stay hard, cold cast.',
  },
  hope: {
    id: 'hope', label: 'Hope — dawn', saturation: 1.12, lightness: 0.07, contrast: 0.96,
    cast: '#ffc9a3', castAmount: 0.24, accent: '#dd7a34',
    description: 'Dawn peach-gold cast; shadows lift like first light.',
  },
  anger: {
    id: 'anger', label: 'Anger — red accent', saturation: 0.72, lightness: -0.05, contrast: 1.22,
    cast: '#4a2320', castAmount: 0.18, accent: '#c22e2e',
    description: 'World desaturates and darkens; reds alone stay hot.',
  },
};

/**
 * Texture follows feeling but never covers the frame: densities are a
 * focal accent (pass `focus` to the painters), not an all-over noise
 * layer. Even fear — the heaviest recipe — stays sparse.
 */
export const EMOTION_TEXTURES: Record<EmotionGrade, EmotionTextureSpec> = {
  neutral: { emotion: 'neutral', hatch: 'diagonal', hatchSpacing: 0.05, stippleDensity: 24, grainDensity: 36, shadowSteps: 2, shadowDepth: 0.32, rim: false },
  joy: { emotion: 'joy', hatch: 'none', hatchSpacing: 0.06, stippleDensity: 20, grainDensity: 18, shadowSteps: 2, shadowDepth: 0.24, rim: true },
  sorrow: { emotion: 'sorrow', hatch: 'horizontal', hatchSpacing: 0.042, stippleDensity: 20, grainDensity: 44, shadowSteps: 2, shadowDepth: 0.3, rim: false },
  fear: { emotion: 'fear', hatch: 'cross', hatchSpacing: 0.034, stippleDensity: 48, grainDensity: 72, shadowSteps: 3, shadowDepth: 0.5, rim: true },
  hope: { emotion: 'hope', hatch: 'none', hatchSpacing: 0.055, stippleDensity: 28, grainDensity: 24, shadowSteps: 2, shadowDepth: 0.22, rim: true },
  anger: { emotion: 'anger', hatch: 'diagonal', hatchSpacing: 0.036, stippleDensity: 32, grainDensity: 56, shadowSteps: 3, shadowDepth: 0.44, rim: true },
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

/**
 * amount > 0 lightens, < 0 darkens — in HSL, not by mixing toward
 * white/black, so a shaded colour keeps its hue family instead of
 * going chalky or muddy grey. Light steps lose a little saturation
 * (printed tint), shadow steps gain a little and cool slightly toward
 * blue, the way flat illustration shadow actually behaves.
 */
export function shadeColor(color: string, amount: number): string {
  const k = clamp(amount, -1, 1);
  if (k === 0) return color.toLowerCase();
  const { h, s, l } = rgbToHsl(parseHex(color));
  if (k > 0) {
    return toHex(hslToRgb({ h, s: s * (1 - k * 0.38), l: l + (1 - l) * k * 0.92 }));
  }
  const cool = ((240 - h + 540) % 360) - 180; // signed turn toward blue
  return toHex(hslToRgb({
    h: h + cool * 0.05 * -k,
    s: clamp01(s * (1 - k * 0.16)),
    l: l * (1 + k * 0.94),
  }));
}

/** Perceived luminance 0..1 — for checking value order of flat steps. */
export function luminance(color: string): number {
  const { r, g, b } = parseHex(color);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** WCAG relative luminance 0..1 (gamma-correct) — for contrast ratios. */
export function relativeLuminance(color: string): number {
  const { r, g, b } = parseHex(color);
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Contrast ratio 1..21 between two colours — the hero-vs-ground test. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a), lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** HSL saturation 0..1. Background roles stay low; the accent leads. */
export function saturationOf(color: string): number {
  return rgbToHsl(parseHex(color)).s;
}

/** HSL hue 0..360 (0 for greys). */
export function hueOf(color: string): number {
  return rgbToHsl(parseHex(color)).h;
}

/** HSL lightness 0..1 — the value step a colour sits on. */
export function lightnessOf(color: string): number {
  return rgbToHsl(parseHex(color)).l;
}

/** Chroma 0..1 (max-min channel): perceived colourfulness at any value.
 *  A pale cream has high HSL saturation but low chroma — it is quiet. */
export function chromaOf(color: string): number {
  const { r, g, b } = parseHex(color);
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
}

export interface TuneOptions {
  /** Absolute saturation to set — the way to re-colour a grey. */
  saturation?: number;
  /** Absolute hue to set (degrees), before `hueShift`. */
  hue?: number;
  /** Degrees to rotate the hue by. */
  hueShift?: number;
  /** Saturation multiplier. */
  saturationScale?: number;
  /** Saturation ceiling 0..1. */
  saturationMax?: number;
  /** Saturation floor 0..1 (only lifts already-chromatic colours). */
  saturationMin?: number;
  /** Absolute lightness to set 0..1. */
  lightness?: number;
  /** Lightness floor/ceiling 0..1 — clamp the value step. */
  lightnessMin?: number;
  lightnessMax?: number;
}

/** Tune one colour's hue/saturation/value without leaving its family. */
export function tuneColor(color: string, opts: TuneOptions): string {
  const hsl = rgbToHsl(parseHex(color));
  let { h, s, l } = hsl;
  if (opts.hue !== undefined) h = opts.hue;
  if (opts.hueShift) h += opts.hueShift;
  if (opts.saturation !== undefined) s = opts.saturation;
  if (opts.saturationScale !== undefined) s *= opts.saturationScale;
  if (opts.saturationMax !== undefined) s = Math.min(s, opts.saturationMax);
  if (opts.saturationMin !== undefined && hsl.s > 0.08) s = Math.max(s, opts.saturationMin);
  if (opts.lightness !== undefined) l = opts.lightness;
  if (opts.lightnessMin !== undefined) l = Math.max(l, opts.lightnessMin);
  if (opts.lightnessMax !== undefined) l = Math.min(l, opts.lightnessMax);
  return toHex(hslToRgb({ h, s: clamp01(s), l: clamp01(l) }));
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
  const spacing = clamp(opts.spacing ?? 0.045, 0.01, 0.25);
  const weight = clamp(opts.weight ?? 0.0038, 0.001, 0.03);
  const jitter = clamp(opts.jitter ?? 0.18, 0, 1);
  const focus = opts.focus ? toSpace(d, opts.focus) : null;
  const focusRadius = clamp(opts.focusRadius ?? 0.34, 0.05, 1.2);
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
        let t0 = ts[s] + inset, t1 = ts[s + 1] - inset;
        if (focus) {
          // Clip the segment to the focal disc: tone only where the
          // eye goes, clean flat colour everywhere else.
          const rel: V = [origin[0] - focus[0], origin[1] - focus[1]];
          const b = dot(rel, dir), c = dot(rel, rel) - focusRadius * focusRadius;
          const disc = b * b - c;
          if (disc <= 0) continue;
          const root = Math.sqrt(disc);
          t0 = Math.max(t0, -b - root);
          t1 = Math.min(t1, -b + root);
        }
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
  const density = Math.round(clamp(opts.density ?? 56, 0, 320));
  const dotSize = clamp(opts.dotSize ?? 0.005, 0.0015, 0.03);
  const falloff = clamp(opts.falloff ?? 0, 0, 1);
  const toward = LIGHT_VECTORS[opts.falloffToward ?? 'right'];
  const focus = opts.focus ? toSpace(d, opts.focus) : null;
  const focusRadius = clamp(opts.focusRadius ?? 0.34, 0.05, 1.2);
  const rand = rng(opts.seed ?? 1);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const [tLo, tHi] = projectionRange(d, pts, toward);
  const out: VectorPath[] = [];
  let guard = density * 60 + 100;
  while (out.length < density && guard-- > 0) {
    const p: Pt = [x0 + rand() * (x1 - x0), y0 + rand() * (y1 - y0)];
    if (!pointInPolygon(p, pts)) continue;
    if (focus) {
      // Density falls with distance from the focal point; far dots are
      // mostly rejected so stipple reads as shading on the subject,
      // not noise across the shape.
      const sp = toSpace(d, p);
      const dist = Math.hypot(sp[0] - focus[0], sp[1] - focus[1]) / focusRadius;
      if (rand() > Math.exp(-dist * dist * 1.6)) continue;
    }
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
 * Paper grain — sparse, tiny, low-contrast dots. The two inks are muted
 * toward each other first, so grain can never sparkle (a white alt ink
 * over a dark ground becomes a tint of that ground). With a `focus`
 * (the hero), most dots gather there and only a sparse remainder
 * crosses the frame; texture belongs where the eye goes, not spread
 * evenly over everything. Lay it as the top layer of a composition.
 */
export function grainOverlay(d: D, name: string, color: string, opts: GrainOptions = {}): VectorPath[] {
  parseHex(color);
  if (opts.altColor) parseHex(opts.altColor);
  const region = opts.region ?? { x: 0, y: 0, w: 1, h: 1 };
  const density = Math.round(clamp(opts.density ?? 48, 0, 240));
  const dotSize = clamp(opts.dotSize ?? 0.0022, 0.0008, 0.008);
  const mainInk = opts.altColor ? mixColor(color, opts.altColor, 0.18) : color.toLowerCase();
  const altInk = opts.altColor ? mixColor(opts.altColor, color, 0.62) : undefined;
  const focusRadius = clamp(opts.focusRadius ?? 0.36, 0.05, 1.2);
  const rand = rng(opts.seed ?? 1);
  const out: VectorPath[] = [];
  for (let i = 0; i < density; i++) {
    let cx: number, cy: number;
    if (opts.focus && rand() < 0.82) {
      // Gaussian-ish cluster around the focal point (short-side units,
      // converted back to frame fractions per axis).
      const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5;
      cx = opts.focus[0] + (gauss() * focusRadius * d.S) / d.W;
      cy = opts.focus[1] + (gauss() * focusRadius * d.S) / d.H;
      cx = clamp(cx, region.x, region.x + region.w);
      cy = clamp(cy, region.y, region.y + region.h);
    } else {
      cx = region.x + rand() * region.w;
      cy = region.y + rand() * region.h;
    }
    const r = dotSize * (0.6 + rand() * 0.8);
    const fill = altInk && i % 2 === 1 ? altInk : mainInk;
    out.push(d.ellipse(`${name} grain ${i + 1}`, cx, cy, r, r, fill));
  }
  return out;
}

/** Grain gathered at the hero — the only grain a frame normally needs. */
export function focalGrain(
  d: D, name: string, color: string, focus: Pt, opts: GrainOptions = {},
): VectorPath[] {
  return grainOverlay(d, name, color, { density: 36, ...opts, focus });
}

/** Decorative sparkle paths are noise, not meaning — identify them. */
export function isSparkleNoise(path: VectorPath): boolean {
  return /sparkle/i.test(path.name);
}

/**
 * Strip decorative sparkle paths from a layer/composition path list.
 * `keep` (name pattern) exempts a sparkle that carries meaning — a
 * named glint on the hero object, say. Everything else is untouched.
 */
export function withoutSparkleNoise(
  paths: readonly VectorPath[], opts: { keep?: RegExp } = {},
): VectorPath[] {
  return paths.filter((p) => !isSparkleNoise(p) || (opts.keep?.test(p.name) ?? false));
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

// ---------------------------------------------------------------- designed palettes
//
// A palette is a set of ROLES with a value hierarchy, not six saturated
// blocks. Light scenes: paper/wall/sky lightest and quietest, then far,
// mid, and a darker ground anchor; the hero/accent is the most saturated
// colour and out-contrasts both sky and ground, so the eye lands there
// first. Dark scenes invert the ladder and the hero is the brightest
// thing in frame. `enforceValueHierarchy` pulls any palette into those
// bands (clamping, never repainting — a palette already in band is
// returned near-identical), `auditPalette` names the violations, and
// the topic palettes below are hand-designed starting points per
// script subject, with semantic roles (water is blue, an interior
// floor is warm wood) so a setting can never inherit the wrong world.

export type PaletteTopic =
  | 'sea-coast' | 'river' | 'field-village' | 'interior-home'
  | 'money-editorial' | 'history-heritage' | 'cosmic-science'
  | 'forest-nature' | 'urban-night' | 'clinical-care'
  | 'warning-crisis' | 'minimal-question' | 'warm-memory' | 'market-street';

export type HarmonyScheme =
  | 'analogous' | 'complementary' | 'split-complementary'
  | 'triadic' | 'monochromatic' | 'warm-cool';

/**
 * A SettingPalette plus the roles a designed frame needs. It is a
 * superset: pass it anywhere a SettingPalette is expected, and use the
 * extra roles where the painter knows what it is drawing (water,
 * floor, foliage) instead of forcing `mid`/`ground` to mean everything.
 */
export interface DesignedPalette extends SettingPalette {
  /** The subject colour: highest saturation + contrast in frame. */
  hero: string;
  heroDark: string;
  heroLight: string;
  /** Outline / darkest anchor. */
  ink: string;
  /** Lightest quiet surface (paper, chart, page). */
  paper: string;
  /** Water body colour — always blue-family, never field green. */
  water: string;
  waterDeep: string;
  /** Interior floor — warm material, never road grey. */
  floor: string;
  foliage: string;
  /** Secondary supporting colour, deliberately quieter than hero. */
  support: string;
  topic: PaletteTopic;
  harmony: HarmonyScheme;
  tone: 'light' | 'dark';
  emotion: EmotionGrade;
}

interface TopicSpec {
  harmony: HarmonyScheme;
  tone: 'light' | 'dark';
  colors: Omit<DesignedPalette, 'heroDark' | 'heroLight' | 'waterDeep' | 'topic' | 'harmony' | 'tone' | 'emotion'>;
}

const TOPIC_PALETTES: Record<PaletteTopic, TopicSpec> = {
  // Teal sea against a coral hero: complementary, sea reads as water.
  'sea-coast': {
    harmony: 'complementary', tone: 'light',
    colors: {
      sky: '#dceef2', far: '#9fc6cf', mid: '#3e7d8c', ground: '#75624a',
      accent: '#d95d39', wall: '#e8e0cc', hero: '#d95d39', ink: '#17333d',
      paper: '#f4efe4', water: '#2f7285', floor: '#d6c096', foliage: '#5d7d5a',
      support: '#7da8b0',
    },
  },
  'river': {
    harmony: 'analogous', tone: 'light',
    colors: {
      sky: '#e2efe4', far: '#a9c8ae', mid: '#5d8a6b', ground: '#4c5b3a',
      accent: '#d97b3f', wall: '#eef0dc', hero: '#cf6a35', ink: '#22331f',
      paper: '#f6f3e6', water: '#4a7d84', floor: '#8a7a55', foliage: '#4d7a4a',
      support: '#7a9a7d',
    },
  },
  'field-village': {
    harmony: 'warm-cool', tone: 'light',
    colors: {
      sky: '#f6e7c8', far: '#dec08a', mid: '#8a9a58', ground: '#6e5636',
      accent: '#b8432f', wall: '#f3e2c4', hero: '#b8432f', ink: '#3a2817',
      paper: '#faf0da', water: '#6d8a7d', floor: '#9c7a4e', foliage: '#6d8a4a',
      support: '#c98a4b',
    },
  },
  // Warm wood floor, sage support, brick hero — no grey road indoors.
  'interior-home': {
    harmony: 'warm-cool', tone: 'light',
    colors: {
      sky: '#dfe8e4', far: '#c4b49a', mid: '#9a7a58', ground: '#6e4f33',
      accent: '#b84a32', wall: '#f2e6d2', hero: '#a83e2a', ink: '#33241a',
      paper: '#faf3e3', water: '#7d9a9c', floor: '#8a623e', foliage: '#6d8560',
      support: '#7d8a6d',
    },
  },
  'money-editorial': {
    harmony: 'complementary', tone: 'light',
    colors: {
      sky: '#e8edf2', far: '#b6c2cf', mid: '#5d7086', ground: '#33424f',
      accent: '#d98a26', wall: '#f4f5f2', hero: '#c47a1e', ink: '#1c2733',
      paper: '#fbfaf6', water: '#5d7d8c', floor: '#7a6a55', foliage: '#6d8568',
      support: '#4a6b7d',
    },
  },
  'history-heritage': {
    harmony: 'monochromatic', tone: 'light',
    colors: {
      sky: '#ecdcbc', far: '#cbb083', mid: '#9a7a4e', ground: '#5f4626',
      accent: '#8c3b2e', wall: '#f0e2c6', hero: '#8c3b2e', ink: '#38260f',
      paper: '#f6ecd6', water: '#7d8471', floor: '#7a5c38', foliage: '#7a7d52',
      support: '#a8793a',
    },
  },
  'cosmic-science': {
    harmony: 'complementary', tone: 'dark',
    colors: {
      sky: '#121a36', far: '#2c3a66', mid: '#4a5f9e', ground: '#1a2244',
      accent: '#f0c24e', wall: '#232e52', hero: '#f0c24e', ink: '#0b1026',
      paper: '#e8e4d2', water: '#2c4a6e', floor: '#2a3358', foliage: '#3d6b6b',
      support: '#7d9ac4',
    },
  },
  'forest-nature': {
    harmony: 'analogous', tone: 'light',
    colors: {
      sky: '#dcefe2', far: '#a3c8ab', mid: '#55855f', ground: '#2f5238',
      accent: '#e08a3e', wall: '#eef4e6', hero: '#d97b34', ink: '#1d3323',
      paper: '#f4f6e8', water: '#4a7d7a', floor: '#6e5c3e', foliage: '#3e7048',
      support: '#7da87d',
    },
  },
  'urban-night': {
    harmony: 'split-complementary', tone: 'dark',
    colors: {
      sky: '#241e42', far: '#453a6e', mid: '#6d5a9e', ground: '#1e1836',
      accent: '#ff8a6b', wall: '#322a52', hero: '#ff8a6b', ink: '#14102a',
      paper: '#e6e0f0', water: '#2c3a5e', floor: '#3a3352', foliage: '#3d6b5e',
      support: '#5ec4b8',
    },
  },
  'clinical-care': {
    harmony: 'analogous', tone: 'light',
    colors: {
      sky: '#e2f0f0', far: '#b0d2d0', mid: '#6da3a0', ground: '#3d6b68',
      accent: '#d96a4e', wall: '#f2f8f6', hero: '#cf5c40', ink: '#1d3a3a',
      paper: '#fafcf8', water: '#6da8b0', floor: '#9aa88e', foliage: '#6d9a7d',
      support: '#7db0a8',
    },
  },
  'warning-crisis': {
    harmony: 'warm-cool', tone: 'light',
    colors: {
      sky: '#e9e2d4', far: '#c2b49a', mid: '#857257', ground: '#453a2c',
      accent: '#c22e2e', wall: '#f0eadc', hero: '#c22e2e', ink: '#241d12',
      paper: '#f6f0e0', water: '#6d7a72', floor: '#6e5c48', foliage: '#6d7256',
      support: '#8a7a5c',
    },
  },
  'minimal-question': {
    harmony: 'monochromatic', tone: 'light',
    colors: {
      sky: '#f0ede4', far: '#d5cfbd', mid: '#a39a82', ground: '#6e6046',
      accent: '#3f6b8c', wall: '#f8f5ec', hero: '#3f6b8c', ink: '#2e2b24',
      paper: '#fbf9f2', water: '#7d97a3', floor: '#8a7d63', foliage: '#8a9478',
      support: '#9aa3a8',
    },
  },
  'warm-memory': {
    harmony: 'analogous', tone: 'light',
    colors: {
      sky: '#fde9d2', far: '#f0c294', mid: '#cf9258', ground: '#8a5a30',
      accent: '#b8432f', wall: '#fdf0dc', hero: '#b8432f', ink: '#40260f',
      paper: '#fff6e6', water: '#8aa39a', floor: '#a87a4e', foliage: '#7d9a5e',
      support: '#c98a5e',
    },
  },
  'market-street': {
    harmony: 'split-complementary', tone: 'light',
    colors: {
      sky: '#f2e4c4', far: '#d9b47e', mid: '#a87a4e', ground: '#654628',
      accent: '#c2502e', wall: '#f4e8ce', hero: '#c2502e', ink: '#36240f',
      paper: '#faf0d8', water: '#6d8a84', floor: '#8a6a42', foliage: '#6d8a52',
      support: '#3e7d74',
    },
  },
};

export const PALETTE_TOPICS = Object.keys(TOPIC_PALETTES) as PaletteTopic[];

/** Role bands: [lightnessMin, lightnessMax, saturationMax] per tone. */
const ROLE_BANDS: Record<'light' | 'dark', Record<string, [number, number, number]>> = {
  light: {
    sky: [0.84, 0.93, 0.55], wall: [0.88, 0.95, 0.45], paper: [0.92, 0.98, 0.35],
    far: [0.64, 0.77, 0.44], mid: [0.42, 0.57, 0.5], support: [0.4, 0.62, 0.46],
    ground: [0.21, 0.34, 0.48], floor: [0.27, 0.44, 0.5],
    water: [0.3, 0.5, 0.58], foliage: [0.3, 0.52, 0.52],
    accent: [0.33, 0.6, 0.8], hero: [0.33, 0.6, 0.8],
    ink: [0.04, 0.23, 0.55],
  },
  dark: {
    sky: [0.06, 0.16, 0.62], wall: [0.13, 0.22, 0.52], paper: [0.86, 0.96, 0.24],
    far: [0.22, 0.33, 0.52], mid: [0.34, 0.47, 0.54], support: [0.4, 0.6, 0.52],
    ground: [0.09, 0.19, 0.52], floor: [0.13, 0.25, 0.48],
    water: [0.18, 0.36, 0.56], foliage: [0.24, 0.42, 0.46],
    accent: [0.56, 0.73, 0.85], hero: [0.56, 0.73, 0.85],
    ink: [0.02, 0.1, 0.6],
  },
};

const BACKGROUND_ROLES = ['sky', 'wall', 'paper', 'far'];
const HERO_ROLES = ['accent', 'hero'];

export function paletteTone(palette: SettingPalette): 'light' | 'dark' {
  return luminance(palette.sky) < 0.3 && luminance(palette.wall) < 0.38 ? 'dark' : 'light';
}

export interface HierarchyOptions {
  tone?: 'light' | 'dark';
  /** 0 = identity, 1 = fully in band. Default 1. */
  strength?: number;
}

/**
 * Pull a palette into value hierarchy: background roles quiet and at
 * their value pole, midground muted, ground a darker anchor, and the
 * hero/accent the most saturated, highest-contrast colour against both
 * sky and ground. Only known roles are touched; unknown keys and
 * non-colour values pass through. Input is not mutated.
 */
export function enforceValueHierarchy(palette: DesignedPalette, opts?: HierarchyOptions): DesignedPalette;
export function enforceValueHierarchy<T extends Record<string, string>>(palette: T, opts?: HierarchyOptions): T;
export function enforceValueHierarchy<T extends Record<string, string>>(
  palette: T, opts: HierarchyOptions = {},
): T {
  const strength = clamp01(opts.strength ?? 1);
  if (strength === 0) return { ...palette };
  const tone = opts.tone
    ?? (palette.sky && palette.wall && HEX.test(palette.sky) && HEX.test(palette.wall)
      ? paletteTone(palette as unknown as SettingPalette) : 'light');
  const bands = ROLE_BANDS[tone];
  const out: Record<string, string> = { ...palette };

  for (const [role, value] of Object.entries(palette)) {
    const band = bands[role];
    if (!band || !HEX.test(value)) continue;
    const tuned = tuneColor(value, {
      lightnessMin: band[0], lightnessMax: band[1], saturationMax: band[2],
      // The hero leads on saturation; a near-grey accent (stark ink)
      // is left alone by tuneColor's chromatic-only floor.
      saturationMin: HERO_ROLES.includes(role) ? 0.52 : undefined,
    });
    out[role] = mixColor(value, tuned, strength);
  }

  {
    const warmHue = out.wall && saturationOf(out.wall) > 0.12 ? hueOf(out.wall) : 32;
    for (const role of ['ground', 'floor']) {
      if (out[role] && HEX.test(out[role])
        && (isGreyDominant(out[role]) || saturationOf(out[role]) < 0.08)) {
        out[role] = mixColor(out[role],
          tuneColor(out[role], { hue: warmHue, saturation: tone === 'light' ? 0.27 : 0.22 }), strength);
      }
    }
  }

  // Saturation leadership: no background/midground role may out-saturate
  // the hero, or the eye goes to the backdrop instead of the subject.
  const heroKey = HERO_ROLES.find((r) => out[r] && HEX.test(out[r]));
  if (heroKey && saturationOf(out[heroKey]) > 0.2) {
    const cap = Math.max(0.18, saturationOf(out[heroKey]) - 0.1);
    for (const role of [...BACKGROUND_ROLES, 'mid', 'ground', 'support']) {
      if (out[role] && HEX.test(out[role]) && saturationOf(out[role]) > cap) {
        out[role] = mixColor(out[role], tuneColor(out[role], { saturationMax: cap }), strength);
      }
    }
    // Contrast leadership: hero must read against ground (moderate
    // ratio) and sky (strong ratio). No single value is 2.6:1 against
    // both a near-white sky and a dark ground, and chasing it turns
    // the hero muddy near-black — hue/saturation carries the rest.
    // Moves preserve saturation (a lightened hero stays vivid, never
    // pastel) and take whichever direction actually gains contrast.
    const targets: [string, number][] = [['ground', 1.65], ['sky', 2.7]];
    for (const [against, target] of targets) {
      if (!out[against] || !HEX.test(out[against])) continue;
      let hero = out[heroKey];
      for (let i = 0; i < 6 && contrastRatio(hero, out[against]) < target; i++) {
        const l = lightnessOf(hero);
        const chroma = chromaOf(hero);
        const candidates = [l - 0.055, l + 0.055]
          .filter((nl) => tone === 'light' ? nl >= 0.28 && nl <= 0.62 : nl >= 0.46 && nl <= 0.8)
          .map((nl) => tuneColor(hero, {
            lightness: nl,
            saturation: clamp(chroma / Math.max(0.25, 1 - Math.abs(2 * nl - 1)), 0, 0.85),
          }));
        const best = candidates.sort((a, b) =>
          contrastRatio(b, out[against]) - contrastRatio(a, out[against]))[0];
        if (!best || contrastRatio(best, out[against]) <= contrastRatio(hero, out[against])) break;
        hero = best;
      }
      out[heroKey] = mixColor(out[heroKey], hero, strength);
    }
    if (heroKey === 'accent' && out.hero && HEX.test(out.hero)) out.hero = out.accent;
  }
  // Derived steps always agree with their base colour.
  if (out.hero && HEX.test(out.hero)) {
    if (out.heroDark) out.heroDark = shadeColor(out.hero, -0.38);
    if (out.heroLight) out.heroLight = shadeColor(out.hero, 0.38);
  }
  if (out.water && HEX.test(out.water) && out.waterDeep) {
    out.waterDeep = shadeColor(out.water, -0.34);
  }
  return out as T;
}

export interface PaletteAudit {
  ok: boolean;
  tone: 'light' | 'dark';
  /** Machine-readable failure codes, e.g. 'sea-reads-green'. */
  issues: string[];
  luminance: Record<string, number>;
  saturation: Record<string, number>;
  /** Hero/accent contrast against sky and ground (the eye-landing test). */
  accentContrast: { sky: number; ground: number };
}

const isGreyDominant = (c: string) =>
  saturationOf(c) < 0.16 && lightnessOf(c) > 0.28 && lightnessOf(c) < 0.68;
const isGreenFamily = (c: string) => {
  const { r, g, b } = parseHex(c);
  const h = hueOf(c);
  return saturationOf(c) > 0.14 && h >= 65 && h <= 165 && g >= b;
};

/**
 * Audit a palette against the hierarchy rules. With a topic/setting it
 * also catches semantic failures: water that reads as a green field,
 * an interior floor that reads as road grey.
 */
export function auditPalette(
  palette: Record<string, string> | DesignedPalette,
  opts: { topic?: PaletteTopic; setting?: string } = {},
): PaletteAudit {
  const pal = palette as Record<string, string>;
  const issues: string[] = [];
  const lum: Record<string, number> = {};
  const sat: Record<string, number> = {};
  for (const [role, value] of Object.entries(palette)) {
    if (!HEX.test(value)) continue;
    lum[role] = luminance(value);
    sat[role] = saturationOf(value);
  }
  const tone = pal.sky && pal.wall ? paletteTone(palette as unknown as SettingPalette) : 'light';
  const heroKey = HERO_ROLES.find((r) => pal[r] && HEX.test(pal[r]));
  const heroSat = heroKey ? sat[heroKey] : 0;

  for (const role of BACKGROUND_ROLES) {
    if (pal[role] && HEX.test(pal[role]) && chromaOf(pal[role]) > 0.38) {
      issues.push(`background-too-saturated:${role}`);
    }
  }
  if (tone === 'light') {
    if (lum.sky !== undefined && lum.sky < 0.62) issues.push('background-not-quiet-light:sky');
    if (lum.far !== undefined && lum.mid !== undefined && lum.far <= lum.mid) issues.push('value-order:far-not-lighter-than-mid');
    if (lum.mid !== undefined && lum.ground !== undefined && lum.mid <= lum.ground) issues.push('value-order:mid-not-lighter-than-ground');
  } else {
    if (lum.sky !== undefined && lum.sky > 0.3) issues.push('background-not-quiet-dark:sky');
    if (lum.mid !== undefined && lum.far !== undefined && lum.mid <= lum.far) issues.push('value-order:mid-not-lighter-than-far');
    if (lum.far !== undefined && lum.sky !== undefined && lum.far <= lum.sky) issues.push('value-order:far-not-lighter-than-sky');
  }
  if (heroKey && heroSat > 0.2) {
    const heroChroma = chromaOf(pal[heroKey]);
    for (const role of [...BACKGROUND_ROLES, 'mid', 'ground']) {
      if (pal[role] && HEX.test(pal[role]) && chromaOf(pal[role]) > heroChroma - 0.04) {
        issues.push(`accent-not-most-saturated:${role}`);
      }
    }
  }
  const accentContrast = {
    sky: heroKey && pal.sky ? contrastRatio(pal[heroKey], pal.sky) : 1,
    ground: heroKey && pal.ground ? contrastRatio(pal[heroKey], pal.ground) : 1,
  };
  if (heroKey && accentContrast.sky < 2.4) issues.push('accent-low-contrast:sky');
  if (heroKey && accentContrast.ground < 1.5) issues.push('accent-low-contrast:ground');
  if (pal.ground && isGreyDominant(pal.ground)) issues.push('ground-grey-dominant');

  const topic = opts.topic ?? (palette as Partial<DesignedPalette>).topic;
  if (topic === 'sea-coast' || topic === 'river') {
    const waterRoles = topic === 'sea-coast' ? ['water', 'mid'] : ['water'];
    for (const role of waterRoles) {
      if (pal[role] && isGreenFamily(pal[role])) issues.push(`sea-reads-green:${role}`);
    }
    if (topic === 'sea-coast' && pal.ground && isGreenFamily(pal.ground)) {
      issues.push('sea-shore-reads-field:ground');
    }
  }
  const interior = topic === 'interior-home' || topic === 'warm-memory'
    || ['home-interior', 'kitchen', 'classroom', 'library', 'hospital-room', 'office', 'bank-hall', 'workshop']
      .includes(opts.setting ?? '');
  if (interior) {
    for (const role of ['floor', 'ground']) {
      if (pal[role] && isGreyDominant(pal[role])) issues.push(`interior-floor-grey:${role}`);
    }
  }
  return { ok: issues.length === 0, tone, issues, luminance: lum, saturation: sat, accentContrast };
}

export interface HarmonyColors {
  base: string; support: string; accent: string;
  deep: string; paper: string; ink: string;
}

/**
 * Harmony rules as data: hues are placed by scheme, then value and
 * saturation are assigned by role (accent saturated and mid-value,
 * support quieter, paper/ink at the poles) — harmony is never just
 * "six hues at full saturation".
 */
export function harmonyColors(base: string, scheme: HarmonyScheme): HarmonyColors {
  const { h } = rgbToHsl(parseHex(base));
  const offsets: Record<HarmonyScheme, [number, number]> = {
    analogous: [32, -32], complementary: [28, 180],
    'split-complementary': [150, 210], triadic: [120, 240],
    monochromatic: [0, 0], 'warm-cool': [24, 168],
  };
  const [supportOff, accentOff] = offsets[scheme];
  const at = (hue: number, s: number, l: number) => toHex(hslToRgb({ h: hue, s, l }));
  return {
    base: at(h, Math.min(saturationOf(base), 0.46), 0.46),
    support: at(h + supportOff, 0.34, 0.54),
    accent: at(h + accentOff, scheme === 'monochromatic' ? 0.62 : 0.68, 0.44),
    deep: at(h, 0.4, 0.26),
    paper: at(h, 0.18, 0.93),
    ink: at(h, 0.32, 0.14),
  };
}

const TOPIC_RULES: [PaletteTopic, RegExp][] = [
  ['sea-coast', /\b(?:sea|ocean|coast|coastal|beach|tide|wave|waves|boat|fisherman|fisher|shore|sailor|harbou?r|lighthouse)\b|(?:সমুদ্র|সাগর|উপকূল|নৌকা|समुद्र|सागर|तट|नाव)/i],
  ['river', /\b(?:river|riverbank|stream|canal|ghat|ferry)\b|(?:নদী|নদীর|খাল|नदी|घाट)/i],
  ['cosmic-science', /\b(?:space|planet|mars|moon|stars?|galaxy|universe|satellite|orbit|astronaut|telescope|scientists?|laboratory|microscope|bacteria|virus|dna|gene|robot|artificial intelligence|algorithm)\b|(?:মহাকাশ|গ্রহ|নক্ষত্র|अंतरिक्ष|ग्रह|तारा)/i],
  ['clinical-care', /\b(?:hospital|doctor|patient|medicine|vaccine|disease|illness|treatment|surgery|clinic|nurse|health|medical)\b|(?:হাসপাতাল|ডাক্তার|রোগ|अस्पताल|डॉक्टर|बीमारी)/i],
  ['money-editorial', /\b(?:money|salary|bank|price|prices|business|company|corporation|economy|investment|savings?|debt|loan|rent|budget|income|profit|stock|shares|subscription|charges|fees|groceries|spending|account)\b|(?:টাকা|ব্যাংক|বাজেট|ऋण|पैसा|बैंक|बजट)/i],
  ['history-heritage', /\b(?:centuries|century|ancient|history|historical|king|queen|empire|dynasty|ruins|monument|heritage|independence|years ago|old times|past|war|battle|soldiers?)\b|(?:ইতিহাস|প্রাচীন|রাজা|इतिहास|प्राचीन|राजा)/i],
  ['warning-crisis', /\b(?:danger|dangerous|warning|crisis|collapse|destroy|destruction|threat|disaster|death|killed|violence|attack)\b|(?:বিপদ|সংকট|खतरा|संकट)/i],
  ['urban-night', /\b(?:phone|smartphone|social media|instagram|youtube|app|apps|screen|feed|videos?|city|metro|traffic|neon|night life|creators?)\b|(?:শহর|মোবাইল|शहर|मोबाइल)/i],
  ['forest-nature', /\b(?:climate|forest|rain|flood|monsoon|mangrove|tree|trees|nature|environment|soil|seed|drought|storm)\b|(?:বন|জঙ্গল|বৃষ্টি|जंगल|बारिश|पेड़)/i],
  ['field-village', /\b(?:village|villagers?|goat|cow|buffalo|hut|courtyard|pond|tubewell|clay|earthen|bamboo|paddy|granary|embankment|farmer|harvest|crop|field|farm)\b|(?:গ্রাম|কৃষক|ফসল|मैदान|गांव|गाँव|किसान|फसल)/i],
  ['market-street', /\b(?:market|bazaar|shop|stall|street|vendor)\b|(?:বাজার|দোকান|बाज़ार|बाजार|दुकान)/i],
  ['interior-home', /\b(?:kitchen|bedroom|room|inside|interior|sofa|table)\b|(?:রান্নাঘর|ঘর|कमरा|रसोई)/i],
  ['warm-memory', /\b(?:mother|father|family|children|childhood|home|grandmother|grandfather|daughter|son|cooked|meal|memory|remember)\b|(?:মা|পরিবার|স্মৃতি|माँ|परिवार|याद)/i],
  ['minimal-question', /\b(?:why|question|wonder|meaning|truth|silence|quiet|feeling|dream|mind|soul|existence)\b|(?:কেন|প্রশ্ন|মন|क्यों|सवाल|मन)/i],
];

/** Topic for a whole script — most specific subject wins (sea before nature). */
export function topicForScript(text: string): PaletteTopic {
  let best: PaletteTopic = 'money-editorial';
  let bestScore = 0;
  for (const [topic, rx] of TOPIC_RULES) {
    const hits = new Set((text.match(new RegExp(rx.source, 'gi')) ?? []).map((m) => m.toLowerCase())).size;
    // Earlier (more specific) rules win ties.
    if (hits > bestScore) { bestScore = hits; best = topic; }
  }
  return best;
}

const SETTING_TOPICS: Record<string, PaletteTopic> = {
  'home-interior': 'interior-home', kitchen: 'interior-home',
  'hospital-room': 'clinical-care', office: 'money-editorial',
  'bank-hall': 'money-editorial', library: 'history-heritage',
  classroom: 'minimal-question', workshop: 'market-street',
  street: 'market-street', market: 'market-street', station: 'market-street',
  field: 'field-village', garden: 'forest-nature', riverbank: 'river',
  'night-street': 'urban-night', rooftop: 'urban-night',
};

export function topicForSetting(setting: string): PaletteTopic {
  return SETTING_TOPICS[setting] ?? 'interior-home';
}

function buildDesigned(
  topic: PaletteTopic,
  colors: TopicSpec['colors'],
  emotion: EmotionGrade,
  strength: number,
): DesignedPalette {
  const spec = TOPIC_PALETTES[topic];
  const graded: Record<string, string> = { ...colors };
  if (emotion !== 'neutral' && strength > 0) {
    // Role-aware grading: the background barely moves, the hero takes
    // the full grade — emotion recolours the subject, not the backdrop
    // into a saturated block.
    for (const [role, value] of Object.entries(colors)) {
      const roleStrength = BACKGROUND_ROLES.includes(role) ? strength * 0.55
        : HERO_ROLES.includes(role) ? strength : strength * 0.8;
      graded[role] = gradeColor(value, emotion, { strength: roleStrength });
    }
    const accent = EMOTION_GRADES[emotion].accent;
    if (accent) {
      graded.accent = mixColor(graded.accent, accent, 0.7 * strength);
      graded.hero = mixColor(graded.hero, accent, 0.7 * strength);
    }
    if (emotion === 'hope') graded.sky = mixColor(graded.sky, '#ffd9b0', 0.4 * strength);
    if (emotion === 'fear') graded.sky = mixColor(graded.sky, '#16222f', 0.45 * strength);
  }
  // Sorrow/fear desaturate, but material roles keep their hue family:
  // a drained grey floor is the failure this design replaces.
  for (const role of ['ground', 'floor', 'water']) {
    if (saturationOf(graded[role]) < 0.17 && saturationOf(colors[role as keyof TopicSpec['colors']]) >= 0.17) {
      graded[role] = tuneColor(graded[role], {
        hue: hueOf(colors[role as keyof TopicSpec['colors']]), saturation: 0.24,
      });
    }
  }
  const palette: DesignedPalette = {
    ...(graded as TopicSpec['colors']),
    heroDark: shadeColor(graded.hero, -0.38),
    heroLight: shadeColor(graded.hero, 0.38),
    waterDeep: shadeColor(graded.water, -0.34),
    topic, harmony: spec.harmony, tone: spec.tone, emotion,
  };
  // Fear can flip a light topic dark; hierarchy follows the result.
  const tone = emotion === 'fear' && strength >= 0.7 ? 'dark' : spec.tone;
  return { ...enforceValueHierarchy(palette, { tone }), tone };
}

export interface DesignedPaletteOptions {
  /** Emotion grade strength 0..1. Default 1 for designedPalette, 0.45 from a base. */
  strength?: number;
}

/** Hand-designed palette for a topic, graded by emotion, hierarchy held. */
export function designedPalette(
  topic: PaletteTopic, emotion: EmotionGrade = 'neutral', opts: DesignedPaletteOptions = {},
): DesignedPalette {
  return buildDesigned(topic, TOPIC_PALETTES[topic].colors, emotion, clamp01(opts.strength ?? 1));
}

/** Designed palette chosen from the script's own subject words. */
export function paletteForScript(
  text: string, emotion: EmotionGrade = 'neutral', opts: DesignedPaletteOptions = {},
): DesignedPalette {
  return designedPalette(topicForScript(text), emotion, opts);
}

/**
 * Designed palette for a setting. With a base palette (the script's
 * style palette) its identity is kept but repaired: hierarchy enforced
 * and semantic roles corrected — a riverbank's green `mid` becomes
 * water, an interior's grey `ground` becomes warm floor — with the
 * missing designed roles filled from the topic palette. Without a
 * base, the topic palette for the setting is used as-is.
 */
export function designedPaletteForSetting(
  setting: string,
  base?: SettingPalette,
  emotion: EmotionGrade = 'neutral',
  opts: DesignedPaletteOptions = {},
): DesignedPalette {
  const topic = topicForSetting(setting);
  if (!base) return designedPalette(topic, emotion, opts);
  const strength = clamp01(opts.strength ?? 0.45);
  const topicColors = TOPIC_PALETTES[topic].colors;
  const repaired: Record<string, string> = {
    ...topicColors, ...base,
    hero: base.accent,
    ink: shadeColor(base.ground, -0.55),
    paper: tuneColor(base.wall, { lightnessMin: 0.93, saturationMax: 0.18 }),
    support: tuneColor(base.far, { saturationMax: 0.36 }),
  };
  if (topic === 'sea-coast' || topic === 'river') {
    const waterHue = topic === 'sea-coast' ? 196 : 188;
    if (isGreenFamily(repaired.mid)) repaired.mid = tuneColor(repaired.mid, { hue: waterHue });
    if (isGreenFamily(repaired.far)) repaired.far = tuneColor(repaired.far, { hue: waterHue + 4, saturationMax: 0.34 });
    repaired.water = tuneColor(repaired.mid, { hue: waterHue, lightnessMax: 0.46 });
    if (isGreenFamily(repaired.ground) || isGreyDominant(repaired.ground)) {
      repaired.ground = tuneColor(repaired.ground, { hue: 38, saturation: 0.32, lightnessMin: 0.3, lightnessMax: 0.4 });
    }
    repaired.floor = topicColors.floor; // sand/shore, not field
  }
  if (topic === 'interior-home' || topic === 'warm-memory' || topic === 'clinical-care') {
    for (const role of ['ground', 'floor']) {
      if (isGreyDominant(repaired[role]) || saturationOf(repaired[role]) < 0.18) {
        repaired[role] = tuneColor(repaired[role], {
          hue: 28, saturation: 0.38, lightnessMin: 0.32, lightnessMax: 0.46,
        });
      }
    }
    if (saturationOf(repaired.wall) > 0.3) repaired.wall = tuneColor(repaired.wall, { saturationMax: 0.24 });
  }
  return buildDesigned(topic, repaired as TopicSpec['colors'], emotion, strength);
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
 * string-keyed colour record (detail tints etc.); input is not mutated,
 * and non-colour values (a DesignedPalette's topic/tone metadata) pass
 * through untouched. Anger forces the accent red, hope warms the sky
 * toward dawn. A setting-shaped palette (sky + accent) is then pulled
 * back into value hierarchy — grading must never leave a saturated
 * background block competing with the hero — with a strength floor, so
 * even a gentle 0.45 emotion grade fully repairs the hierarchy while
 * the cast itself stays gentle. Pass `valueHierarchy: false` to grade
 * colours exactly as given.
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
    if (!HEX.test(value)) { out[key] = value; continue; }
    // Background roles take a gentler grade than the hero roles.
    const roleStrength = BACKGROUND_ROLES.includes(key) ? strength * 0.7 : strength;
    let graded = gradeColor(value, emotion, { strength: roleStrength });
    if (spec.accent && (key === 'accent' || key === 'hero')) {
      graded = mixColor(graded, spec.accent, 0.75 * strength);
    }
    if (emotion === 'hope' && key === 'sky') graded = mixColor(graded, '#ffd9b0', 0.45 * strength);
    if (emotion === 'fear' && key === 'sky') graded = mixColor(graded, '#16222f', 0.5 * strength);
    out[key] = graded;
  }
  const settingShaped = HEX.test(out.sky ?? '') && HEX.test(out.accent ?? '');
  if (settingShaped && strength > 0 && opts.valueHierarchy !== false) {
    // Full-strength fear flips the scene dark; hierarchy follows it
    // instead of dragging the sky back to quiet-light.
    const tone = emotion === 'fear' && strength >= 0.6 ? 'dark' as const : undefined;
    return enforceValueHierarchy(out, { strength: Math.max(0.75, strength), tone }) as T;
  }
  return out as T;
}

/** Convenience typed for the setting palette used across sentence scenes. */
export function gradeSettingPalette(
  palette: SettingPalette, emotion: EmotionGrade, opts: GradeOptions = {},
): SettingPalette {
  return gradePalette(palette, emotion, opts);
}

/**
 * Recolour every fill/stroke of a path list; geometry and names
 * untouched. With value hierarchy on (default), a fill covering a
 * large share of the frame is a background block and is muted toward
 * its value pole — light blocks go quiet-light, dark blocks
 * quiet-dark, saturation capped — while small fills (the hero, its
 * accent details) keep their saturation and lead. This is what stops
 * a graded frame reading as flat saturated slabs with the subject
 * lost among them.
 */
export function gradePaths(paths: readonly VectorPath[], emotion: EmotionGrade, opts: GradeOptions = {}): VectorPath[] {
  const strength = clamp01(opts.strength ?? 1);
  const hierarchy = strength > 0 && opts.valueHierarchy !== false;
  const paint = (c: string) => (c === 'none' || !HEX.test(c) ? c : gradeColor(c, emotion, opts));
  return paths.map((p) => {
    let fill = paint(p.fill);
    if (hierarchy && HEX.test(fill) && p.nodes.length >= 3) {
      const xs = p.nodes.map((n) => n.x), ys = p.nodes.map((n) => n.y);
      const area = ((Math.max(...xs) - Math.min(...xs)) / 1000)
        * ((Math.max(...ys) - Math.min(...ys)) / 1000);
      if (area > 0.18) {
        const light = lightnessOf(fill) >= 0.5;
        const quiet = tuneColor(fill, {
          saturationMax: 0.4,
          lightnessMin: light ? 0.8 : undefined,
          lightnessMax: light ? undefined : 0.4,
        });
        fill = mixColor(fill, quiet, Math.max(0.6, strength));
      }
    }
    return { ...p, fill, stroke: paint(p.stroke) };
  });
}

/**
 * Grade a whole composition (layers, texts, background) in one call.
 * The background is quieted to its value pole and text is pushed
 * until it reads against that background — hierarchy, not just a cast.
 */
export function gradeComposition(comp: Composition, emotion: EmotionGrade, opts: GradeOptions = {}): Composition {
  const strength = clamp01(opts.strength ?? 1);
  let background = gradeColor(comp.background, emotion, opts);
  if (strength > 0 && opts.valueHierarchy !== false && HEX.test(background)) {
    const light = luminance(comp.background) >= 0.42;
    const quiet = tuneColor(background, {
      saturationMax: 0.3,
      lightnessMin: light ? 0.85 : undefined,
      lightnessMax: light ? undefined : 0.16,
    });
    background = mixColor(background, quiet, Math.max(0.65, strength));
  }
  return {
    background,
    texts: comp.texts.map((t) => {
      let color = gradeColor(t.color, emotion, opts);
      if (strength > 0 && HEX.test(color) && HEX.test(background)) {
        for (let i = 0; i < 6 && contrastRatio(color, background) < 3; i++) {
          color = shadeColor(color, luminance(background) >= 0.42 ? -0.16 : 0.16);
        }
      }
      return { ...t, color };
    }),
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
  /** Focal point for hatch/stipple — texture gathers on the subject. */
  focus?: Pt;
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
    out.push(...hatchInPolygon(d, name, pts, grade(color ?? shadeColor(base, -0.28)),
      { seed, focus: opts.focus, ...rest }));
  }
  if (opts.stipple) {
    const { color, ...rest } = opts.stipple;
    out.push(...stippleInPolygon(d, name, pts, grade(color ?? shadeColor(base, -0.24)),
      { seed: seed + 7, density: recipe.stippleDensity, focus: opts.focus, ...rest }));
  }
  const rim = opts.rim ?? recipe.rim;
  if (rim) {
    out.push(...rimLightBand(d, name, pts, gradedBase, undefined, {
      lightFrom, ...(rim === true ? {} : rim),
    }));
  }
  return out;
}
