import { D, L, type Layer, type Pt } from './sentenceDraw';
import type { SettingPalette } from './sentenceSettings';
import type { VectorPath } from './vectorForge';

/**
 * Composition intelligence for Vector Forge sentence illustrations.
 *
 * Flat Illustrator-style planes only — no gradients, no 3D, no anime.
 * Everything here speaks the sentenceDraw descriptor format: fractional
 * coordinates (x of frame width, y of frame height), heroes described by
 * (cx, baseY, h) exactly as HeroFn painters receive them, colours taken
 * from the scene's SettingPalette so composition never imposes a house
 * look. The module plans and checks a frame; it does not replace the
 * hero/setting painters — see composeScene + compositionLayers for the
 * intended wiring into generalComposition().
 */

// ---------------------------------------------------------------- types

export type Emotion =
  | 'neutral' | 'calm' | 'joy' | 'hope' | 'wonder'
  | 'lonely' | 'grief' | 'tension' | 'warning';

export type ShotScale = 'wide' | 'medium' | 'close-up';
export type Gaze = 'left' | 'right' | 'centre';
export type ThirdsAnchor =
  | 'left-third' | 'right-third' | 'centre'
  | 'upper-left' | 'upper-right' | 'lower-left' | 'lower-right';
export type LeadingLineKind = 'path' | 'river' | 'road' | 'rail' | 'shadow';
export type FramingKind = 'branch' | 'window' | 'doorway' | 'none';
export type HierarchyRole = 'hero' | 'secondary' | 'background' | 'foreground';

/** Hero/secondary placement in HeroFn terms, plus derived width. */
export interface Placement {
  cx: number;        // centre x, fraction of frame width
  baseY: number;     // ground line the subject stands on, fraction of height
  h: number;         // height, fraction of frame height
  w: number;         // width, fraction of frame width
  anchor: ThirdsAnchor;
  /** Eye/focal point (upper third of the subject) — where lines aim. */
  focal: Pt;
}

export interface LeadingLine {
  kind: LeadingLineKind;
  from: Pt;          // near end, usually on a frame edge
  to: Pt;            // vanishing end, at/near the hero
  widthNear: number; // band width at `from`, fraction of frame width
  widthFar: number;  // band width at `to`
}

export interface NegativeSpacePlan {
  /** Share of the frame that should stay empty (0..1). */
  targetRatio: number;
  /** Multiplier on the shot's base hero height. */
  heroScale: number;
  /** Where the emptiness sits relative to the hero. */
  bias: 'above' | 'around' | 'ahead-of-gaze' | 'minimal';
  /** Horizon height that produces that emptiness. */
  horizonY: number;
}

export interface ValueBands {
  background: string;
  secondary: string;
  hero: string;
  /** Framing silhouette — strong value, but only ever at the edges. */
  foreground: string;
  /** Relative luminance 0..1 of each band. */
  values: Record<HierarchyRole, number>;
  /** |value − background| per role: hero must exceed secondary. */
  separation: { hero: number; secondary: number };
  /** True when hero > secondary > background in separation. */
  ordered: boolean;
}

export interface CompositionInput {
  landscape: boolean;
  palette: SettingPalette;
  emotion?: Emotion;
  shot?: ShotScale;
  /** Direction the hero faces/moves — hero is placed with look-room. */
  gaze?: Gaze;
  /** Scene setting name (sentenceSettings SceneSetting) for framing choice. */
  setting?: string;
  secondaryCount?: number;
  /** Hero width/height in physical units; default 0.75. */
  heroAspect?: number;
  /** Rotates thirds side / framing side between scenes. */
  variant?: number;
  leadingKind?: LeadingLineKind;
  framing?: FramingKind;
}

export interface CompositionPlan {
  hero: Placement;
  secondary: Placement[];
  horizonY: number;
  negativeSpace: NegativeSpacePlan;
  /** Subject-free share of the frame, 1 − subject bounding boxes (0..1). */
  negativeRatio: number;
  leadingLines: LeadingLine[];
  framing: FramingKind;
  framingSide: 'left' | 'right';
  /** hero height ÷ tallest secondary height (Infinity when none). */
  scaleContrast: number;
  values: ValueBands;
  thumbnail: ThumbnailReport;
  /** Structural identity, palette excluded — for repeat QC. */
  signature: string;
}

export interface ThumbnailInput {
  heroFill: string;
  backgroundFill: string;
  heroHeight: number;          // fraction of frame height
  heroWidth?: number;          // fraction of frame width
  heroCx?: number;
  secondaryFill?: string;
  secondaryHeight?: number;
}

export interface ThumbnailReport {
  score: number;               // 0..100
  grade: 'A' | 'B' | 'C' | 'D';
  pass: boolean;               // score >= 70
  parts: { contrast: number; size: number; separation: number };
  issues: string[];
}

// ---------------------------------------------------------------- colour

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;

function parseHex(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [128, 128, 128];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (rgb: [number, number, number]) =>
  '#' + rgb.map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0')).join('');

/** Mix two flat fills; t=0 is `a`, t=1 is `b`. */
export function mixColor(a: string, b: string, t: number): string {
  const A = parseHex(a), B = parseHex(b), k = clamp(t, 0, 1);
  return toHex([0, 1, 2].map((i) => A[i] + (B[i] - A[i]) * k) as [number, number, number]);
}

/** WCAG relative luminance 0..1 — the "value" a thumbnail reads first. */
export function valueOf(hex: string): number {
  const lin = parseHex(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

/** Absolute value separation between two fills, 0..1. */
export const valueSeparation = (a: string, b: string) => Math.abs(valueOf(a) - valueOf(b));

/** Push a fill toward black/white until it sits at a target luminance. */
export function adjustToValue(hex: string, target: number): string {
  const goal = clamp(target, 0.005, 0.97);
  const pole = valueOf(hex) > goal ? '#000000' : '#ffffff';
  let lo = 0, hi = 1;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    const v = valueOf(mixColor(hex, pole, mid));
    if ((pole === '#000000' && v > goal) || (pole === '#ffffff' && v < goal)) lo = mid;
    else hi = mid;
  }
  return mixColor(hex, pole, (lo + hi) / 2);
}

/**
 * Visual hierarchy as value bands: hero separates from the background
 * most, secondary less, background stays quiet. On a light sky the hero
 * goes dark; on a dark sky the hero goes light — either way the eye
 * lands hero > secondary > background at any size. Colours are derived
 * from the scene palette (accent for hero, mid for secondary), only
 * their value is disciplined.
 */
export function hierarchyValues(palette: SettingPalette): ValueBands {
  const background = palette.sky;
  const bgV = valueOf(background);
  const lightBg = bgV >= 0.32;
  const heroTarget = lightBg ? Math.max(0.03, bgV - 0.55) : Math.min(0.9, bgV + 0.45);
  const secondaryTarget = lightBg ? Math.max(heroTarget + 0.14, bgV - 0.27) : Math.min(heroTarget - 0.14, bgV + 0.2);
  const hero = adjustToValue(palette.accent, heroTarget);
  const secondary = adjustToValue(palette.mid, secondaryTarget);
  // Framing is a silhouette: darker than everything, edge-only area.
  const foreground = adjustToValue(palette.ground, lightBg ? Math.max(0.015, heroTarget - 0.1) : Math.max(0.01, bgV - 0.07));
  const values: Record<HierarchyRole, number> = {
    background: r3(bgV), secondary: r3(valueOf(secondary)),
    hero: r3(valueOf(hero)), foreground: r3(valueOf(foreground)),
  };
  const separation = {
    hero: r3(Math.abs(values.hero - values.background)),
    secondary: r3(Math.abs(values.secondary - values.background)),
  };
  return {
    background, secondary, hero, foreground, values, separation,
    ordered: separation.hero > separation.secondary + 0.08 && separation.secondary > 0.1,
  };
}

/** Check fills a painter already chose against the hierarchy rule. */
export function checkValueHierarchy(fills: {
  background: string; secondary?: string; hero: string;
}): { ordered: boolean; separation: { hero: number; secondary: number }; issues: string[] } {
  const hero = valueSeparation(fills.hero, fills.background);
  const secondary = fills.secondary ? valueSeparation(fills.secondary, fills.background) : 0;
  const issues: string[] = [];
  if (hero < 0.25) issues.push('hero value is too close to the background — darken/lighten the hero fill');
  if (fills.secondary && secondary >= hero - 0.08) {
    issues.push('secondary competes with the hero in value — move it toward the background value');
  }
  if (fills.secondary && secondary < 0.08) {
    issues.push('secondary merges into the background — separate its value slightly');
  }
  return { ordered: issues.length === 0, separation: { hero: r3(hero), secondary: r3(secondary) }, issues };
}

// ------------------------------------------------------- thirds & placing

export const THIRDS = [1 / 3, 2 / 3] as const;

/** Intersection points of the rule-of-thirds grid. */
export function thirdsPoints(): { anchor: ThirdsAnchor; point: Pt }[] {
  return [
    { anchor: 'upper-left', point: [THIRDS[0], THIRDS[0]] },
    { anchor: 'upper-right', point: [THIRDS[1], THIRDS[0]] },
    { anchor: 'lower-left', point: [THIRDS[0], THIRDS[1]] },
    { anchor: 'lower-right', point: [THIRDS[1], THIRDS[1]] },
  ];
}

const NEGATIVE: Record<Emotion, NegativeSpacePlan> = {
  neutral: { targetRatio: 0.42, heroScale: 1, bias: 'around', horizonY: 0.62 },
  calm: { targetRatio: 0.55, heroScale: 0.85, bias: 'above', horizonY: 0.7 },
  joy: { targetRatio: 0.3, heroScale: 1.12, bias: 'minimal', horizonY: 0.58 },
  hope: { targetRatio: 0.5, heroScale: 0.92, bias: 'ahead-of-gaze', horizonY: 0.66 },
  wonder: { targetRatio: 0.52, heroScale: 0.9, bias: 'above', horizonY: 0.68 },
  lonely: { targetRatio: 0.68, heroScale: 0.6, bias: 'around', horizonY: 0.74 },
  grief: { targetRatio: 0.64, heroScale: 0.66, bias: 'above', horizonY: 0.72 },
  tension: { targetRatio: 0.34, heroScale: 1.08, bias: 'minimal', horizonY: 0.56 },
  warning: { targetRatio: 0.36, heroScale: 1.05, bias: 'minimal', horizonY: 0.58 },
};

/** How much emptiness an emotion needs, and what it does to the hero. */
export function negativeSpaceFor(emotion: Emotion = 'neutral'): NegativeSpacePlan {
  return { ...NEGATIVE[emotion] };
}

const SHOT_H: Record<ShotScale, number> = { wide: 0.44, medium: 0.58, 'close-up': 0.78 };
const SHOT_BASE: Record<ShotScale, number> = { wide: 0.86, medium: 0.9, 'close-up': 0.98 };

function placement(
  landscape: boolean, cx: number, baseY: number, h: number,
  aspect: number, anchor: ThirdsAnchor,
): Placement {
  // Same convention as sentenceGeneral: portrait heroes shrink so the
  // subject keeps physical proportions in a tall frame.
  let height = landscape ? h : h * 0.62;
  const frameAspect = landscape ? 1000 / 562 : 562 / 1000; // W/H of D's frame
  let w = (height * aspect) / frameAspect;
  if (w > 0.88) { height *= 0.88 / w; w = 0.88; }
  const margin = w / 2 + 0.03;
  const x = clamp(cx, margin, 1 - margin);
  const y = clamp(baseY, height + 0.02, 1.0);
  return {
    cx: r3(x), baseY: r3(y), h: r3(height), w: r3(w), anchor,
    focal: [r3(x), r3(y - height * 0.72)],
  };
}

/**
 * Rule-of-thirds hero placement with look-room: a hero facing right
 * sits on the left third so the frame opens ahead of the gaze. Centre
 * placement is reserved for close-ups and joy, where symmetry is the
 * point. Lonely/grief heroes shrink into negative space; they are
 * never centred-and-large.
 */
export function placeHero(input: CompositionInput): Placement {
  const emotion = input.emotion ?? 'neutral';
  const shot = input.shot ?? 'medium';
  const gaze = input.gaze ?? 'centre';
  const neg = negativeSpaceFor(emotion);
  const h = clamp(SHOT_H[shot] * neg.heroScale, 0.16, 0.86);
  const baseY = emotion === 'lonely' || emotion === 'grief'
    ? Math.min(SHOT_BASE[shot], 0.84) : SHOT_BASE[shot];
  let cx: number, anchor: ThirdsAnchor;
  if (shot === 'close-up' || (emotion === 'joy' && gaze === 'centre')) {
    cx = 0.5; anchor = 'centre';
  } else if (gaze === 'right') {
    cx = THIRDS[0]; anchor = 'left-third';
  } else if (gaze === 'left') {
    cx = THIRDS[1]; anchor = 'right-third';
  } else {
    const left = ((input.variant ?? 0) % 2 + 2) % 2 === 0;
    cx = left ? THIRDS[0] : THIRDS[1];
    anchor = left ? 'left-third' : 'right-third';
  }
  return placement(input.landscape, cx, baseY, h, input.heroAspect ?? 0.75, anchor);
}

/**
 * Secondary subjects: opposite third, set further back (higher baseY
 * line = deeper in the flat scene), and held to a scale ratio so the
 * hero dominates by size as well as value.
 */
export function placeSecondary(
  input: CompositionInput, hero: Placement, count: number,
): Placement[] {
  const out: Placement[] = [];
  const ratio = 2.0; // target hero:secondary height — see scaleContrastOf
  for (let i = 0; i < Math.min(count, 3); i++) {
    const shrink = ratio * Math.pow(1.45, i);
    const h = (hero.h / shrink) / (input.landscape ? 1 : 0.62);
    const opposite = hero.cx <= 0.5;
    const cx = i === 0
      ? (opposite ? THIRDS[1] : THIRDS[0])
      : clamp(hero.cx + (opposite ? 0.42 : -0.42) * (i === 1 ? 1 : -0.55), 0.1, 0.9);
    const p = placement(
      input.landscape, cx, hero.baseY - 0.05 - i * 0.04, h,
      (input.heroAspect ?? 0.75) * 0.9, cx < 0.5 ? 'left-third' : 'right-third',
    );
    // Keep clear air between hero and secondary silhouettes.
    const minGap = (hero.w + p.w) / 2 + 0.06;
    if (Math.abs(p.cx - hero.cx) < minGap) {
      const dir = p.cx >= hero.cx ? 1 : -1;
      const moved = placement(input.landscape, hero.cx + dir * minGap, p.baseY, h,
        (input.heroAspect ?? 0.75) * 0.9, p.anchor);
      out.push(moved);
    } else out.push(p);
  }
  return out;
}

/** Hero dominance by size. >=1.6 reads clearly; >=2.2 is dramatic. */
export function scaleContrastOf(heroH: number, secondaryHeights: number[]): {
  ratio: number; verdict: 'none' | 'weak' | 'clear' | 'dramatic';
} {
  const tallest = Math.max(0, ...secondaryHeights);
  if (!tallest) return { ratio: Infinity, verdict: 'none' };
  const ratio = heroH / tallest;
  return {
    ratio: r3(ratio),
    verdict: ratio < 1.6 ? 'weak' : ratio < 2.2 ? 'clear' : 'dramatic',
  };
}

// ---------------------------------------------------------- leading lines

const LEADING_BY_SETTING: Record<string, LeadingLineKind> = {
  field: 'path', garden: 'path', riverbank: 'river', street: 'road',
  'night-street': 'road', station: 'rail', rooftop: 'shadow',
  market: 'path', 'home-interior': 'shadow', kitchen: 'shadow',
  office: 'shadow', 'bank-hall': 'shadow', classroom: 'shadow',
  'hospital-room': 'shadow', workshop: 'shadow', library: 'shadow',
};

/**
 * Lines that walk the eye to the hero: a tapered ground band (path /
 * river / road / rail) converging on the hero's base, plus one diagonal
 * (fence, shore, long shadow) entering from the corner opposite the
 * hero so the frame is crossed, not just pointed at.
 */
export function leadingLinesFor(
  hero: Placement, kind: LeadingLineKind = 'path',
): LeadingLine[] {
  const spread = clamp(hero.w * 0.9, 0.16, 0.34);
  const band: LeadingLine = {
    kind,
    from: [r3(clamp(hero.cx - spread, -0.05, 1.05)), 1.02],
    to: [r3(hero.cx - hero.w * 0.18), r3(Math.min(0.99, hero.baseY))],
    widthNear: r3(spread * 2), widthFar: r3(Math.max(0.05, hero.w * 0.36)),
  };
  const cornerX = hero.cx <= 0.5 ? 1.02 : -0.02;
  const diagonal: LeadingLine = {
    kind: 'shadow',
    from: [cornerX, 0.98],
    to: [r3(hero.cx + (hero.cx <= 0.5 ? hero.w * 0.4 : -hero.w * 0.4)), r3(hero.baseY - 0.04)],
    widthNear: 0.1, widthFar: 0.025,
  };
  return [band, diagonal];
}

/** Flat tapered band between two points — the drawn form of a line. */
function bandPoly(d: D, name: string, line: LeadingLine, fill: string): VectorPath {
  const [fx, fy] = line.from, [tx, ty] = line.to;
  const dx = tx - fx, dy = ty - fy;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const near = line.widthNear / 2, far = line.widthFar / 2;
  // Slight S-curve through a mid point so paths/rivers feel drawn, not ruled.
  const bend = line.kind === 'river' || line.kind === 'path' ? 0.035 : 0;
  const mx = (fx + tx) / 2 + nx * bend, my = (fy + ty) / 2 + ny * bend;
  const midW = (near + far) / 2;
  return d.blob(name, [
    [fx + nx * near, fy + ny * near], [mx + nx * midW, my + ny * midW],
    [tx + nx * far, ty + ny * far], [tx - nx * far, ty - ny * far],
    [mx - nx * midW, my - ny * midW], [fx - nx * near, fy - ny * near],
  ], fill);
}

/** Draw leading lines as flat shapes in palette-derived fills. */
export function drawLeadingLines(
  d: D, lines: LeadingLine[], palette: SettingPalette,
): VectorPath[] {
  const out: VectorPath[] = [];
  for (const line of lines) {
    if (line.kind === 'river') {
      out.push(bandPoly(d, 'Leading river', line, mixColor(palette.sky, '#5da8c8', 0.65)));
      out.push(bandPoly(d, 'Leading river light', { ...line, widthNear: line.widthNear * 0.45, widthFar: line.widthFar * 0.45 },
        mixColor(palette.sky, '#ffffff', 0.35)));
    } else if (line.kind === 'road') {
      out.push(bandPoly(d, 'Leading road', line, adjustToValue(palette.ground, valueOf(palette.ground) + 0.06)));
      for (let i = 0; i < 4; i++) {
        const t = 0.12 + i * 0.22;
        const x = line.from[0] + (line.to[0] - line.from[0]) * t;
        const y = line.from[1] + (line.to[1] - line.from[1]) * t;
        const s = 0.012 + (1 - t) * 0.02;
        out.push(d.poly(`Road dash ${i + 1}`,
          [[x - s * 0.3, y], [x + s * 0.3, y], [x + s * 0.2, y - s * 1.6], [x - s * 0.2, y - s * 1.6]],
          mixColor(palette.wall, '#ffffff', 0.4)));
      }
    } else if (line.kind === 'rail') {
      out.push(bandPoly(d, 'Leading rail bed', line, mixColor(palette.ground, palette.mid, 0.4)));
      for (let i = 0; i < 5; i++) {
        const t = 0.08 + i * 0.2;
        const x = line.from[0] + (line.to[0] - line.from[0]) * t;
        const y = line.from[1] + (line.to[1] - line.from[1]) * t;
        const wdt = (line.widthNear + (line.widthFar - line.widthNear) * t) / 2;
        out.push(d.poly(`Rail sleeper ${i + 1}`,
          [[x - wdt, y], [x + wdt, y], [x + wdt * 0.92, y - 0.016], [x - wdt * 0.92, y - 0.016]],
          palette.ground));
      }
    } else if (line.kind === 'shadow') {
      out.push(bandPoly(d, 'Leading shadow', line,
        adjustToValue(palette.ground, Math.max(0.02, valueOf(palette.ground) - 0.05))));
    } else {
      out.push(bandPoly(d, 'Leading path', line, mixColor(palette.wall, palette.far, 0.45)));
      out.push(bandPoly(d, 'Leading path edge',
        { ...line, widthNear: line.widthNear * 1.12, widthFar: line.widthFar * 1.12 },
        mixColor(palette.mid, palette.ground, 0.3)));
      // Edge band must sit under the path surface.
      out.splice(out.length - 2, 0, out.pop()!);
    }
  }
  return out;
}

// ------------------------------------------------------ foreground framing

const INTERIOR = new Set(['home-interior', 'kitchen', 'office', 'bank-hall',
  'classroom', 'hospital-room', 'workshop', 'library']);
const OUTDOOR = new Set(['field', 'garden', 'riverbank', 'street',
  'night-street', 'market', 'rooftop', 'station']);

/** Framing that belongs to the place: branch outside, window/door in. */
export function framingForSetting(setting = '', emotion: Emotion = 'neutral', variant = 0): FramingKind {
  if (emotion === 'lonely' || emotion === 'grief') return 'none'; // emptiness is the frame
  if (INTERIOR.has(setting)) return variant % 2 === 0 ? 'window' : 'doorway';
  if (OUTDOOR.has(setting)) return 'branch';
  return variant % 3 === 0 ? 'branch' : 'none';
}

/**
 * Foreground framing silhouettes. They live at the frame edges and
 * never cross the centre: a branch reaching from a top corner, a window
 * frame with sill, or a doorway jamb with an arched head. Flat fills,
 * one inner-edge tone for separation from the background.
 */
export function drawForegroundFrame(
  d: D, kind: FramingKind, palette: SettingPalette,
  side: 'left' | 'right' = 'left',
): VectorPath[] {
  if (kind === 'none') return [];
  const values = hierarchyValues(palette);
  const dark = values.foreground;
  const edge = adjustToValue(palette.ground, valueOf(dark) + 0.09);
  const s = side === 'left' ? 1 : -1;
  const x0 = side === 'left' ? 0 : 1;
  const out: VectorPath[] = [];

  if (kind === 'branch') {
    const leaf = adjustToValue(mixColor(palette.ground, '#2e5d3a', 0.55), valueOf(dark) + 0.04);
    out.push(d.blob('Foreground branch', [
      [x0 - 0.04 * s, -0.03], [x0 + 0.34 * s, 0.05], [x0 + 0.42 * s, 0.1],
      [x0 + 0.3 * s, 0.11], [x0 + 0.12 * s, 0.09], [x0 - 0.04 * s, 0.07],
    ], dark));
    out.push(d.line('Foreground twig', [
      [x0 + 0.18 * s, 0.06], [x0 + 0.3 * s, 0.16], [x0 + 0.36 * s, 0.24],
    ], dark, 0.012));
    out.push(d.line('Foreground twig two', [
      [x0 + 0.08 * s, 0.07], [x0 + 0.14 * s, 0.18],
    ], dark, 0.01));
    const leaves: [number, number, number][] = [
      [0.36, 0.13, 0.055], [0.28, 0.2, 0.045], [0.4, 0.22, 0.04],
      [0.16, 0.16, 0.05], [0.07, 0.1, 0.045], [0.22, 0.08, 0.04],
    ];
    leaves.forEach(([lx, ly, r], i) =>
      out.push(d.ellipse(`Foreground leaf cluster ${i + 1}`, x0 + lx * s, ly, r, r * 0.78, leaf)));
    return out;
  }

  if (kind === 'window') {
    const bar = 0.045;
    out.push(d.rect('Window frame left', 0, 0, bar, 1, 0, dark));
    out.push(d.rect('Window frame right', 1 - bar, 0, bar, 1, 0, dark));
    out.push(d.rect('Window frame top', 0, 0, 1, 0.06, 0, dark));
    // Sill: flat trapezoid ledge, wider at the bottom edge.
    out.push(d.poly('Window sill', [[-0.02, 1.02], [0.06, 0.93], [0.94, 0.93], [1.02, 1.02]], dark));
    out.push(d.rect('Window sill light', 0.06, 0.93, 0.88, 0.014, 0, edge));
    out.push(d.rect('Window frame inner edge', bar, 0.06, 0.01, 0.87, 0, edge));
    out.push(d.rect('Window frame inner edge right', 1 - bar - 0.01, 0.06, 0.01, 0.87, 0, edge));
    return out;
  }

  // doorway: thick jambs + segmented arch head, opening stays clear.
  const jamb = 0.1;
  out.push(d.rect('Doorway jamb left', 0, 0.12, jamb, 0.9, 0, dark));
  out.push(d.rect('Doorway jamb right', 1 - jamb, 0.12, jamb, 0.9, 0, dark));
  const arch: Pt[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI - (i / 10) * Math.PI;
    arch.push([0.5 + Math.cos(a) * 0.52, 0.14 - Math.sin(a) * 0.16]);
  }
  for (let i = 10; i >= 0; i--) {
    const a = Math.PI - (i / 10) * Math.PI;
    arch.push([0.5 + Math.cos(a) * (0.5 - jamb), 0.14 - Math.sin(a) * 0.1]);
  }
  out.push(d.poly('Doorway arch', arch, dark));
  out.push(d.rect('Doorway jamb light', jamb, 0.14, 0.012, 0.88, 0, edge));
  out.push(d.rect('Doorway jamb light right', 1 - jamb - 0.012, 0.14, 0.012, 0.88, 0, edge));
  return out;
}

// --------------------------------------------------- thumbnail readability

const ramp = (v: number, lo: number, hi: number) => clamp((v - lo) / (hi - lo), 0, 1) * 100;

/**
 * Will this frame read at thumbnail size? Scores the three things that
 * survive shrinking: value contrast hero-vs-background (40), hero size
 * (35), and separation from anything competing (25). Issues are written
 * as fixes, so a failing plan can be repaired, not just rejected.
 */
export function thumbnailReadability(input: ThumbnailInput): ThumbnailReport {
  const issues: string[] = [];
  const contrastV = valueSeparation(input.heroFill, input.backgroundFill);
  const contrast = ramp(contrastV, 0.08, 0.45);
  if (contrastV < 0.25) issues.push('hero does not separate from the background in value — push the hero fill darker/lighter');

  const w = input.heroWidth ?? input.heroHeight * 0.45;
  const area = w * input.heroHeight;
  let size = area < 0.1 ? ramp(area, 0.015, 0.1) : area > 0.42 ? ramp(0.75 - area, 0, 0.33) : 100;
  if (input.heroHeight < 0.24) { size = Math.min(size, 45); issues.push('hero is too small to read at thumbnail size — enlarge it or cut negative space'); }
  else if (area < 0.05) issues.push('hero occupies very little of the frame — negative space is costing thumbnail readability');
  if (area > 0.5) issues.push('hero fills the frame — it will crop at thumbnail size, pull the shot back');

  let separation = 85; // nothing competing
  if (input.secondaryFill && input.secondaryHeight) {
    const sizeRatio = input.heroHeight / Math.max(0.01, input.secondaryHeight);
    const valueGap = valueSeparation(input.heroFill, input.secondaryFill);
    separation = ramp(sizeRatio, 1.1, 2.0) * 0.6 + ramp(valueGap, 0.03, 0.2) * 0.4;
    if (sizeRatio < 1.6) issues.push('secondary is nearly hero-sized — shrink it to at most 5/8 of the hero height');
    if (valueGap < 0.1) issues.push('hero and secondary share a value — move the secondary toward the background');
  }
  const cx = input.heroCx ?? 0.5;
  if (cx < w / 2 + 0.02 || cx > 1 - w / 2 - 0.02) {
    separation = Math.min(separation, 55);
    issues.push('hero touches the frame edge — move it onto a thirds line');
  }

  const score = Math.round(contrast * 0.4 + size * 0.35 + separation * 0.25);
  return {
    score,
    grade: score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D',
    pass: score >= 70,
    parts: { contrast: Math.round(contrast), size: Math.round(size), separation: Math.round(separation) },
    issues,
  };
}

// ------------------------------------------------------------- whole plan

/**
 * Plan one frame end to end: thirds placement, negative space for the
 * emotion, scale contrast, leading lines, foreground framing, value
 * hierarchy and a thumbnail check of the result.
 */
export function composeScene(input: CompositionInput): CompositionPlan {
  const emotion = input.emotion ?? 'neutral';
  const variant = input.variant ?? 0;
  const hero = placeHero(input);
  const secondary = placeSecondary(input, hero, input.secondaryCount ?? 1);
  const neg = negativeSpaceFor(emotion);
  const occupied = hero.w * hero.h + secondary.reduce((a, p) => a + p.w * p.h, 0);
  const kind = input.leadingKind ?? LEADING_BY_SETTING[input.setting ?? ''] ?? 'path';
  const framing = input.framing ?? framingForSetting(input.setting, emotion, variant);
  const values = hierarchyValues(input.palette);
  const thumbnail = thumbnailReadability({
    heroFill: values.hero, backgroundFill: values.background,
    heroHeight: hero.h, heroWidth: hero.w, heroCx: hero.cx,
    secondaryFill: secondary.length ? values.secondary : undefined,
    secondaryHeight: secondary[0]?.h,
  });
  return {
    hero, secondary,
    horizonY: neg.horizonY,
    negativeSpace: neg,
    negativeRatio: r3(clamp(1 - occupied, 0, 1)),
    leadingLines: leadingLinesFor(hero, kind),
    framing,
    framingSide: hero.cx <= 0.5 ? 'right' : 'left',
    scaleContrast: scaleContrastOf(hero.h, secondary.map((p) => p.h)).ratio,
    values, thumbnail,
    signature: `${hero.anchor}|${input.shot ?? 'medium'}|${emotion}|${kind}|${framing}|s${secondary.length}`,
  };
}

/**
 * Drawn layers for a plan, in sentenceDraw Layer format. Insert
 * `leading` above the setting midground (under the hero) and `framing`
 * as the frontmost layer. Empty layers are omitted.
 */
export function compositionLayers(
  d: D, plan: CompositionPlan, palette: SettingPalette,
): Layer[] {
  const layers: Layer[] = [];
  const leading = drawLeadingLines(d, plan.leadingLines, palette);
  if (leading.length) layers.push(L('Composition leading lines', leading, 'slide-up', 0.1));
  const framing = drawForegroundFrame(d, plan.framing, palette, plan.framingSide);
  if (framing.length) layers.push(L(`Foreground frame ${plan.framing}`, framing, 'fade', 0.3));
  return layers;
}
