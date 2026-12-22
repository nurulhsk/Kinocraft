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
  /** Scene family for the detail-density cap; derived from setting if absent. */
  sceneType?: SceneType;
  /** Candidate elements the caller wants to draw — audited + decluttered in the plan. */
  elements?: CompositionElement[];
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
  /** Hierarchy budget this frame was planned under (1 hero, <=2 supporting). */
  budget: HierarchyBudget;
  /** Clarity audit of the planned frame (or of input.elements when supplied). */
  clarity: ClarityReport;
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
  /** Optional clutter census — when supplied, clarity joins the score. */
  supportingCount?: number;
  detailCount?: number;
  sparkleCount?: number;
  negativeRatio?: number;
}

export interface ThumbnailReport {
  score: number;               // 0..100
  grade: 'A' | 'B' | 'C' | 'D';
  pass: boolean;               // score >= 70
  parts: { contrast: number; size: number; separation: number; clarity: number };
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
  // Readability floor: a hero under ~1/3 of frame height does not read,
  // however much negative space the emotion wants — lonely/grief wide
  // shots are the one deliberate exception (emptiness is the subject).
  const floor = (emotion === 'lonely' || emotion === 'grief') && shot === 'wide'
    ? 0.24 : shot === 'wide' ? 0.36 : shot === 'medium' ? 0.5 : 0.7;
  const h = clamp(SHOT_H[shot] * neg.heroScale, floor, 0.86);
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
  for (let i = 0; i < Math.min(count, MAX_SUPPORTING); i++) {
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

  // Clutter census: every extra supporting/detail/sparkle element and
  // every point of negative space below ~0.35 costs thumbnail clarity —
  // at 120px wide, clutter is indistinguishable from the subject.
  let clarity = 100;
  const census = input.supportingCount !== undefined || input.detailCount !== undefined
    || input.sparkleCount !== undefined || input.negativeRatio !== undefined;
  if (census) {
    clarity -= Math.max(0, (input.supportingCount ?? 0) - MAX_SUPPORTING) * 18;
    clarity -= Math.max(0, (input.detailCount ?? 0) - 2) * 10;
    clarity -= (input.sparkleCount ?? 0) * 7;
    if (input.negativeRatio !== undefined && input.negativeRatio < 0.35) {
      clarity -= (0.35 - input.negativeRatio) * 160;
      issues.push('frame is too full — cut background/detail elements until a third of the frame is empty');
    }
    if ((input.supportingCount ?? 0) > MAX_SUPPORTING) {
      issues.push(`more than ${MAX_SUPPORTING} supporting elements compete with the hero — keep the two the sentence names`);
    }
    if ((input.sparkleCount ?? 0) > 0) {
      issues.push('sparkles read as noise at thumbnail size — remove them unless the sentence is about light/joy');
    }
    clarity = clamp(clarity, 0, 100);
  }
  const score = Math.round(census
    ? contrast * 0.34 + size * 0.3 + separation * 0.21 + clarity * 0.15
    : contrast * 0.4 + size * 0.35 + separation * 0.25);
  return {
    score,
    grade: score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D',
    pass: score >= 70,
    parts: {
      contrast: Math.round(contrast), size: Math.round(size),
      separation: Math.round(separation), clarity: Math.round(clarity),
    },
    issues,
  };
}

// ------------------------------------------------- composition clarity
//
// The round-1 render failed on clutter, not drawing: giant detail
// objects, tiny people, random sparkles, road/fence/tent in scenes they
// don't belong to, and detail competing with the hero until nothing
// read. This section is the budget that prevents that. Any module can
// describe what it *wants* to draw as CompositionElement[] and get back
// what it *may* draw: auditComposition() scores a candidate frame,
// suppressClutter() repairs it (drop / shrink / quiet, with reasons),
// and hierarchyBudgetFor() + scaleRelationships() give the numbers up
// front so painters can size things correctly the first time.
//
// The hierarchy budget, in one line: 1 hero, at most 2 supporting
// elements, a quiet background, and at least a third of the frame empty.

/** Hard cap: a third supporting element always competes with the hero. */
export const MAX_SUPPORTING = 2;

export type SceneType =
  | 'portrait' | 'object' | 'interior' | 'place' | 'landscape' | 'crowd' | 'abstract';

export type ElementRole =
  | 'hero' | 'supporting' | 'person' | 'detail'
  | 'background' | 'setting-prop' | 'sparkle' | 'overlay' | 'framing';

/** Anything a painter wants to put in the frame, in frame fractions. */
export interface CompositionElement {
  /** Stable id / kind name, e.g. 'road', 'tent', 'cracked-pot', 'witness'. */
  kind: string;
  role: ElementRole;
  cx?: number;                 // centre x (default 0.5)
  baseY?: number;              // ground line (default 0.92)
  h: number;                   // height, fraction of frame height
  w?: number;                  // width, fraction of frame width (default 0.6h)
  fill?: string;
  /** 0..1 — how directly the sentence names this. 1 = named, 0 = filler. */
  relevance?: number;
  /** True when the sentence explicitly names it (overrides setting affinity). */
  explicit?: boolean;
  /** Settings this element belongs in; overrides the built-in affinity table. */
  allowedSettings?: string[];
  /** Repairs applied by suppressClutter, e.g. 'shrunk to 0.55× hero'. */
  adjusted?: string[];
}

export interface HierarchyBudget {
  hero: 1;
  maxSupporting: number;
  maxPeople: number;
  maxDetailMarks: number;      // small marks on/around the hero
  maxSparkles: number;
  maxOverlays: number;
  maxBackgroundElements: number;
  /** Supporting/detail height ceiling, as a ratio of hero height. */
  maxSupportingHeightRatio: number;
  /** Person height floor, fraction of frame height — below this, unreadable. */
  minPersonHeight: number;
  /** Share of the frame that must stay empty. */
  minNegativeRatio: number;
  /** Background fills may separate from the sky by at most this value. */
  maxBackgroundSeparation: number;
  /** Hero must beat the strongest competitor's separation by this margin. */
  minFocalMargin: number;
}

export interface ClarityContext {
  setting?: string;
  sceneType?: SceneType;
  shot?: ShotScale;
  emotion?: Emotion;
  backgroundFill?: string;
  landscape?: boolean;
}

export type DropReason =
  | 'extra-hero' | 'over-budget' | 'wrong-setting' | 'random-sparkle'
  | 'competes-with-hero' | 'duplicate-kind' | 'too-small-to-read'
  | 'negative-space' | 'detail-density';

export interface DroppedElement { element: CompositionElement; reason: DropReason; fix: string }

export interface ClarityReport {
  score: number;               // 0..100
  grade: 'A' | 'B' | 'C' | 'D';
  pass: boolean;               // score >= 70 and no hard violation
  budget: HierarchyBudget;
  counts: Record<ElementRole, number>;
  negativeRatio: number;
  /** Hero separation minus strongest competitor separation (null: no fills). */
  focalMargin: number | null;
  violations: string[];
  fixes: string[];
  dropped: DroppedElement[];
}

/** Scene family from a sentenceSettings name (+ shot for portraits). */
export function sceneTypeForSetting(setting = '', shot: ShotScale = 'medium'): SceneType {
  if (shot === 'close-up') return 'portrait';
  if (INTERIOR.has(setting)) return 'interior';
  if (setting === 'field' || setting === 'riverbank' || setting === 'garden') return 'landscape';
  if (setting === 'market' || setting === 'station') return 'crowd';
  if (OUTDOOR.has(setting)) return 'place';
  return 'object';
}

const BUDGETS: Record<SceneType, Omit<HierarchyBudget, 'hero'>> = {
  // A face/object filling the frame tolerates almost nothing else.
  portrait: { maxSupporting: 1, maxPeople: 1, maxDetailMarks: 3, maxSparkles: 0, maxOverlays: 1, maxBackgroundElements: 2, maxSupportingHeightRatio: 0.5, minPersonHeight: 0.34, minNegativeRatio: 0.3, maxBackgroundSeparation: 0.18, minFocalMargin: 0.16 },
  object: { maxSupporting: 2, maxPeople: 1, maxDetailMarks: 4, maxSparkles: 0, maxOverlays: 1, maxBackgroundElements: 3, maxSupportingHeightRatio: 0.55, minPersonHeight: 0.3, minNegativeRatio: 0.38, maxBackgroundSeparation: 0.2, minFocalMargin: 0.14 },
  interior: { maxSupporting: 2, maxPeople: 2, maxDetailMarks: 4, maxSparkles: 0, maxOverlays: 1, maxBackgroundElements: 4, maxSupportingHeightRatio: 0.6, minPersonHeight: 0.3, minNegativeRatio: 0.34, maxBackgroundSeparation: 0.2, minFocalMargin: 0.13 },
  place: { maxSupporting: 2, maxPeople: 2, maxDetailMarks: 3, maxSparkles: 0, maxOverlays: 1, maxBackgroundElements: 4, maxSupportingHeightRatio: 0.62, minPersonHeight: 0.28, minNegativeRatio: 0.36, maxBackgroundSeparation: 0.22, minFocalMargin: 0.13 },
  // Landscapes may carry more quiet background, never more subjects.
  landscape: { maxSupporting: 2, maxPeople: 2, maxDetailMarks: 2, maxSparkles: 0, maxOverlays: 1, maxBackgroundElements: 6, maxSupportingHeightRatio: 0.62, minPersonHeight: 0.26, minNegativeRatio: 0.42, maxBackgroundSeparation: 0.2, minFocalMargin: 0.13 },
  crowd: { maxSupporting: 2, maxPeople: 4, maxDetailMarks: 2, maxSparkles: 0, maxOverlays: 1, maxBackgroundElements: 3, maxSupportingHeightRatio: 0.7, minPersonHeight: 0.24, minNegativeRatio: 0.3, maxBackgroundSeparation: 0.22, minFocalMargin: 0.12 },
  abstract: { maxSupporting: 1, maxPeople: 0, maxDetailMarks: 3, maxSparkles: 1, maxOverlays: 1, maxBackgroundElements: 2, maxSupportingHeightRatio: 0.5, minPersonHeight: 0.3, minNegativeRatio: 0.45, maxBackgroundSeparation: 0.18, minFocalMargin: 0.16 },
};

/**
 * The budget for one frame. Sparkles are zero by default — they are
 * only ever earned by joy/wonder, and even then capped at two. Grief,
 * lonely, tension and warning frames get *less* of everything and more
 * empty frame; a wide shot may carry one more background element than
 * a close-up, never another subject.
 */
export function hierarchyBudgetFor(ctx: ClarityContext = {}): HierarchyBudget {
  const sceneType = ctx.sceneType ?? sceneTypeForSetting(ctx.setting, ctx.shot);
  const b: HierarchyBudget = { hero: 1, ...BUDGETS[sceneType] };
  const emotion = ctx.emotion ?? 'neutral';
  if (emotion === 'joy' || emotion === 'wonder') b.maxSparkles = Math.max(b.maxSparkles, 2);
  if (emotion === 'grief' || emotion === 'lonely') {
    b.maxSupporting = Math.min(b.maxSupporting, 1);
    b.maxSparkles = 0; b.maxDetailMarks = Math.min(b.maxDetailMarks, 2);
    b.minNegativeRatio = Math.max(b.minNegativeRatio, 0.55);
  }
  if (emotion === 'tension' || emotion === 'warning') {
    b.maxSparkles = 0; b.maxDetailMarks = Math.min(b.maxDetailMarks, 3);
  }
  if (ctx.shot === 'wide') b.maxBackgroundElements += 1;
  if (ctx.shot === 'close-up') {
    b.maxSupporting = Math.min(b.maxSupporting, 1);
    b.maxBackgroundElements = Math.min(b.maxBackgroundElements, 2);
    b.maxSparkles = 0;
  }
  if (ctx.landscape === false) { // tall frame: less room sideways
    b.maxBackgroundElements = Math.max(1, b.maxBackgroundElements - 1);
    b.minPersonHeight *= 0.72; // portrait figures shrink with the hero
  }
  return b;
}

/** Detail-density cap alone, for painters that only add marks/texture. */
export function detailDensityCap(ctx: ClarityContext = {}): {
  maxDetailMarks: number; maxSparkles: number; maxBackgroundElements: number;
  minNegativeRatio: number;
} {
  const b = hierarchyBudgetFor(ctx);
  return {
    maxDetailMarks: b.maxDetailMarks, maxSparkles: b.maxSparkles,
    maxBackgroundElements: b.maxBackgroundElements, minNegativeRatio: b.minNegativeRatio,
  };
}

// ------------------------------------------------------ scale relationships

export interface ScaleRelationships {
  heroH: number;
  supportingIdealH: number;    // ~0.45× hero: present, clearly subordinate
  supportingMaxH: number;
  detailMaxH: number;          // sentence detail objects are supporting, not co-heroes
  personMinH: number;          // below this a person is a smudge
  personIdealH: number;
  personMaxH: number;          // a non-hero person never outgrows the hero
  backgroundMaxH: number;
  sparkleMaxH: number;
}

/**
 * How big everything may be relative to the hero. The two round-1 scale
 * failures were detail objects at 0.62 of frame height beside a hero
 * shrunk to support them, and witness people too small to read — both
 * are impossible inside these numbers.
 */
export function scaleRelationships(heroH: number, ctx: ClarityContext = {}): ScaleRelationships {
  const b = hierarchyBudgetFor(ctx);
  return {
    heroH: r3(heroH),
    supportingIdealH: r3(heroH * 0.45),
    supportingMaxH: r3(heroH * b.maxSupportingHeightRatio),
    detailMaxH: r3(heroH * Math.min(0.55, b.maxSupportingHeightRatio)),
    personMinH: r3(Math.min(b.minPersonHeight, heroH * 0.55)),
    personIdealH: r3(clamp(heroH * 0.68, b.minPersonHeight, heroH * 0.8)),
    personMaxH: r3(heroH * 0.85),
    backgroundMaxH: r3(heroH * 0.9),
    sparkleMaxH: 0.06,
  };
}

// ------------------------------------------------- wrong-scene suppression

/**
 * Where setting props belong. A road through a kitchen, a fence across
 * a bank hall, a tent in a classroom: each is a setting painter leaking
 * into the wrong scene. Unknown kinds are unrestricted; a sentence that
 * explicitly names the thing overrides the table (and then it counts
 * against the supporting budget like any other subject).
 */
export const ELEMENT_SETTING_AFFINITY: Record<string, string[]> = {
  road: ['street', 'night-street', 'station', 'market'],
  fence: ['field', 'garden', 'riverbank', 'night-street'],
  tent: ['field', 'garden', 'riverbank'],
  boat: ['riverbank'],
  'river-boat': ['riverbank'],
  tree: ['field', 'garden', 'riverbank', 'street', 'market', 'rooftop'],
  clouds: ['field', 'garden', 'riverbank', 'street', 'market', 'rooftop', 'station', 'night-street'],
  lamp: ['street', 'night-street', 'market', 'station', 'rooftop'],
  bench: ['street', 'market', 'station', 'garden', 'riverbank'],
  'bus-stop': ['street', 'night-street', 'station'],
  crops: ['field', 'garden'],
  'wheat-sheaf': ['field', 'garden', 'market'],
  bicycle: ['street', 'market', 'field', 'garden', 'station'],
  'hospital-cross': ['hospital-room'],
  'school-bag': ['classroom', 'home-interior'],
  'book-stack': ['library', 'classroom', 'home-interior', 'office'],
  'water-tap': ['kitchen', 'home-interior', 'field', 'garden'],
  'factory-smoke': ['street', 'field', 'rooftop'],
  'mountain-flag': ['field', 'riverbank', 'rooftop'],
};

export function isElementAllowedInSetting(el: CompositionElement, setting?: string): boolean {
  if (!setting || el.explicit) return true;
  const allowed = el.allowedSettings ?? ELEMENT_SETTING_AFFINITY[el.kind];
  return !allowed || allowed.includes(setting);
}

// ------------------------------------------------------- focal contrast

/**
 * Focal contrast: the hero must separate from the background *more than
 * anything else does*, by a margin. A dark fence or a saturated detail
 * object with hero-level separation steals the eye however small it is.
 */
export function focalContrast(
  heroFill: string, backgroundFill: string,
  competitors: { kind: string; fill?: string }[] = [],
): { heroSeparation: number; strongest: { kind: string; separation: number } | null; margin: number } {
  const heroSeparation = valueSeparation(heroFill, backgroundFill);
  let strongest: { kind: string; separation: number } | null = null;
  for (const c of competitors) {
    if (!c.fill) continue;
    const separation = valueSeparation(c.fill, backgroundFill);
    if (!strongest || separation > strongest.separation) strongest = { kind: c.kind, separation: r3(separation) };
  }
  return {
    heroSeparation: r3(heroSeparation), strongest,
    margin: r3(heroSeparation - (strongest?.separation ?? 0)),
  };
}

/** Pull a fill toward the background until it is quiet (separation <= cap). */
export function quietBackgroundFill(fill: string, backgroundFill: string, maxSeparation = 0.2): string {
  const sep = valueSeparation(fill, backgroundFill);
  if (sep <= maxSeparation) return fill;
  const bgV = valueOf(backgroundFill);
  const dir = valueOf(fill) > bgV ? 1 : -1;
  return adjustToValue(fill, bgV + dir * maxSeparation);
}

// --------------------------------------------------------- negative space

const bbox = (el: CompositionElement) => {
  const w = el.w ?? el.h * 0.6, cx = el.cx ?? 0.5, baseY = el.baseY ?? 0.92;
  return { x0: cx - w / 2, x1: cx + w / 2, y0: baseY - el.h, y1: baseY, w };
};

/** Empty share of the frame, by grid-sampled union of element boxes. */
export function measureNegativeSpace(elements: CompositionElement[]): number {
  const boxes = elements.filter((e) => e.role !== 'sparkle').map(bbox);
  const N = 40;
  let covered = 0;
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
    const x = (gx + 0.5) / N, y = (gy + 0.5) / N;
    if (boxes.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1)) covered++;
  }
  return r3(1 - covered / (N * N));
}

// ------------------------------------------------------------ audit/repair

const relevance = (el: CompositionElement) => el.relevance ?? (el.role === 'hero' ? 1 : 0.5);
const byImportance = (a: CompositionElement, b: CompositionElement) =>
  relevance(b) - relevance(a) || (b.w ?? b.h * 0.6) * b.h - (a.w ?? a.h * 0.6) * a.h;

/**
 * Repair a candidate frame to fit the hierarchy budget. Returns the
 * elements that may be drawn (copies, with shrinks/quiets recorded in
 * `adjusted`) and everything dropped, with the reason and the fix.
 * Order of the kept list matches the input order.
 *
 * Rules, in the order they bite:
 *  1. wrong-setting props go (road/fence/tent outside their places);
 *  2. exactly one hero — extra heroes are dropped, not demoted;
 *  3. duplicate kinds collapse to the most relevant one;
 *  4. sparkles only when the budget allows, the sentence earns them
 *     (relevance >= 0.7), they are small, and clear of the hero box;
 *  5. supporting/detail/person counts fit the budget, most relevant win;
 *  6. giant details/supporting shrink to the scale ceiling, tiny people
 *     grow to the readability floor (or go, if they were filler);
 *  7. background/setting props are quieted in value and capped in size;
 *  8. detail marks and overlays fit their caps;
 *  9. whatever still crowds the frame below the negative-space floor
 *     is dropped, least relevant first.
 */
export function suppressClutter(
  elements: CompositionElement[], ctx: ClarityContext = {},
): { kept: CompositionElement[]; dropped: DroppedElement[]; budget: HierarchyBudget } {
  const budget = hierarchyBudgetFor(ctx);
  const dropped: DroppedElement[] = [];
  const drop = (element: CompositionElement, reason: DropReason, fix: string) =>
    dropped.push({ element, reason, fix });
  let pool = elements.map((e) => ({ ...e }));

  pool = pool.filter((el) => {
    if (el.role === 'hero' || isElementAllowedInSetting(el, ctx.setting)) return true;
    drop(el, 'wrong-setting',
      `'${el.kind}' does not belong in a ${ctx.setting} scene — remove it or change the setting`);
    return false;
  });

  const heroes = pool.filter((e) => e.role === 'hero').sort(byImportance);
  const hero = heroes[0];
  for (const extra of heroes.slice(1)) {
    drop(extra, 'extra-hero', 'one hero per frame — make this a supporting element at <=0.55× hero height or cut it');
  }
  pool = pool.filter((e) => e.role !== 'hero' || e === hero);
  const heroH = hero?.h ?? 0.58;
  const scale = scaleRelationships(heroH, ctx);
  const heroBox = hero ? bbox(hero) : null;

  const seenKinds = new Map<string, CompositionElement>();
  pool = pool.filter((el) => {
    if (el.role === 'hero' || el.role === 'person' || el.role === 'background') return true;
    const prev = seenKinds.get(el.kind);
    if (!prev) { seenKinds.set(el.kind, el); return true; }
    const loser = byImportance(el, prev) < 0 ? el : prev;
    if (loser === prev) seenKinds.set(el.kind, el);
    drop(loser, 'duplicate-kind', `two '${el.kind}' elements read as clutter — keep one`);
    return loser !== el;
  });

  // Sparkles: the classic random-noise failure. Earned or gone.
  const sparkles = pool.filter((e) => e.role === 'sparkle').sort(byImportance);
  const keptSparkles = new Set<CompositionElement>();
  for (const sp of sparkles) {
    const b = bbox(sp);
    const onHero = heroBox && b.x1 > heroBox.x0 && b.x0 < heroBox.x1 && b.y1 > heroBox.y0 && b.y0 < heroBox.y1;
    if (keptSparkles.size >= budget.maxSparkles || relevance(sp) < 0.7 || onHero) {
      drop(sp, 'random-sparkle', onHero
        ? 'sparkle sits on the hero and fights the focal point — remove it'
        : 'sparkles must be earned by the sentence (light/joy/wonder) — remove it');
    } else {
      if (sp.h > scale.sparkleMaxH) {
        sp.adjusted = [...(sp.adjusted ?? []), `sparkle shrunk to ${scale.sparkleMaxH}`];
        sp.h = scale.sparkleMaxH; sp.w = scale.sparkleMaxH;
      }
      keptSparkles.add(sp);
    }
  }
  pool = pool.filter((e) => e.role !== 'sparkle' || keptSparkles.has(e));

  // Subject budget: supporting + detail + people share one pool of
  // attention. People get their own cap inside it (crowds excepted).
  const subjects = pool.filter((e) => e.role === 'supporting' || e.role === 'detail' || e.role === 'person');
  const people = subjects.filter((e) => e.role === 'person').sort(byImportance);
  const nonPeople = subjects.filter((e) => e.role !== 'person').sort(byImportance);
  // Detail *objects* are supporting subjects, not marks: they share the
  // maxSupporting cap. (maxDetailMarks caps small marks on the hero,
  // which painters self-limit via detailDensityCap.)
  const keepSubjects = new Set<CompositionElement>([
    ...people.slice(0, budget.maxPeople),
    ...nonPeople.slice(0, budget.maxSupporting),
  ]);
  for (const el of subjects) {
    if (!keepSubjects.has(el)) {
      drop(el, 'over-budget',
        `hierarchy budget is 1 hero + ${budget.maxSupporting} supporting — cut '${el.kind}' or merge it into the background`);
    }
  }
  pool = pool.filter((e) => !subjects.includes(e) || keepSubjects.has(e));

  // Scale repair: shrink giants, grow tiny people, quiet the background.
  for (const el of pool) {
    if (el.role === 'hero' || el.role === 'sparkle' || el.role === 'framing') continue;
    const shrinkTo = (maxH: number, why: string) => {
      if (el.h <= maxH) return;
      const k = maxH / el.h;
      el.adjusted = [...(el.adjusted ?? []), `${why} ${r3(el.h)} -> ${r3(maxH)}`];
      el.h = r3(maxH); if (el.w) el.w = r3(el.w * k);
    };
    if (el.role === 'detail') shrinkTo(scale.detailMaxH, 'giant detail shrunk to 0.55x hero:');
    else if (el.role === 'supporting') shrinkTo(scale.supportingMaxH, 'supporting shrunk below hero:');
    else if (el.role === 'person') shrinkTo(scale.personMaxH, 'person shrunk below hero:');
    else shrinkTo(scale.backgroundMaxH, 'background element shrunk:');
    if ((el.role === 'background' || el.role === 'setting-prop') && el.fill && ctx.backgroundFill) {
      const quiet = quietBackgroundFill(el.fill, ctx.backgroundFill, budget.maxBackgroundSeparation);
      if (quiet !== el.fill) {
        el.adjusted = [...(el.adjusted ?? []), `background fill quieted ${el.fill} -> ${quiet}`];
        el.fill = quiet;
      }
    }
  }
  pool = pool.filter((el) => {
    if (el.role !== 'person' || el.h >= scale.personMinH) return true;
    if (relevance(el) < 0.5) {
      drop(el, 'too-small-to-read', `person at ${r3(el.h)} of frame height is a smudge — cut them or draw them at >= ${scale.personMinH}`);
      return false;
    }
    el.adjusted = [...(el.adjusted ?? []), `person grown to readability floor ${scale.personMinH}`];
    el.h = scale.personMinH;
    return true;
  });

  // Overlays (warning triangle, ring, arrow): one argument per frame.
  const overlays = pool.filter((e) => e.role === 'overlay').sort(byImportance);
  const keepOverlays = new Set(overlays.slice(0, budget.maxOverlays));
  for (const el of overlays) {
    if (!keepOverlays.has(el)) drop(el, 'detail-density', 'one overlay argument per frame — cut the rest');
  }
  pool = pool.filter((e) => e.role !== 'overlay' || keepOverlays.has(e));

  // Quiet background is still a budget: excess background/setting
  // elements go, least relevant first, however quiet each one is.
  const bgEls = pool.filter((e) => e.role === 'background' || e.role === 'setting-prop')
    .sort(byImportance);
  const keepBg = new Set(bgEls.slice(0, budget.maxBackgroundElements));
  for (const el of bgEls) {
    if (!keepBg.has(el)) drop(el, 'over-budget',
      `background budget is ${budget.maxBackgroundElements} elements — cut '${el.kind}'`);
  }
  pool = pool.filter((e) => (e.role !== 'background' && e.role !== 'setting-prop') || keepBg.has(e));

  // Negative space is a budget too: drop least-important non-heroes
  // (decorative first) until the frame breathes again.
  const droppable = () => pool
    .filter((e) => e.role !== 'hero' && e.role !== 'framing')
    .sort((a, b) => byImportance(b, a));
  while (measureNegativeSpace(pool) < budget.minNegativeRatio && droppable().length) {
    const victim = droppable()[0];
    drop(victim, 'negative-space',
      `frame is fuller than the ${budget.minNegativeRatio} negative-space floor — cut '${victim.kind}' first`);
    pool = pool.filter((e) => e !== victim);
  }

  return { kept: pool, dropped, budget };
}

/**
 * Score a candidate frame without repairing it: budget counts, scale
 * relationships, wrong-setting props, sparkles, focal margin and
 * negative space, each violation paired with its fix. `dropped` is
 * what suppressClutter() would remove — audit first, then repair.
 */
export function auditComposition(
  elements: CompositionElement[], ctx: ClarityContext = {},
): ClarityReport {
  const budget = hierarchyBudgetFor(ctx);
  const { dropped } = suppressClutter(elements, ctx);
  const counts = Object.fromEntries(
    (['hero', 'supporting', 'person', 'detail', 'background', 'setting-prop', 'sparkle', 'overlay', 'framing'] as ElementRole[])
      .map((r) => [r, elements.filter((e) => e.role === r).length]),
  ) as Record<ElementRole, number>;
  const violations: string[] = [];
  const fixes: string[] = [];
  let score = 100;
  const penalise = (points: number, violation: string, fix: string) => {
    score -= points; violations.push(violation); fixes.push(fix);
  };

  if (counts.hero === 0) penalise(35, 'no hero — nothing for the eye to land on', 'choose one hero subject');
  if (counts.hero > 1) penalise(18 * (counts.hero - 1), `${counts.hero} heroes compete`, 'keep one hero; demote or cut the rest');
  const subjectCount = counts.supporting + counts.detail;
  if (subjectCount > budget.maxSupporting) {
    penalise(8 * (subjectCount - budget.maxSupporting),
      `${subjectCount} supporting/detail elements over the budget`, 'keep the elements the sentence names, cut filler');
  }
  const hero = elements.find((e) => e.role === 'hero');
  const scale = scaleRelationships(hero?.h ?? 0.58, ctx);
  for (const el of elements) {
    if (el.role === 'detail' && el.h > scale.detailMaxH) {
      penalise(12, `detail '${el.kind}' at ${r3(el.h)} rivals the hero at ${r3(hero?.h ?? 0.58)}`,
        `shrink '${el.kind}' to <= ${scale.detailMaxH} (0.55x hero)`);
    }
    if (el.role === 'supporting' && el.h > scale.supportingMaxH) {
      penalise(12, `supporting '${el.kind}' at ${r3(el.h)} rivals the hero`,
        `shrink '${el.kind}' to <= ${scale.supportingMaxH}`);
    }
    if ((el.role === 'background' || el.role === 'setting-prop') && el.fill && ctx.backgroundFill
      && valueSeparation(el.fill, ctx.backgroundFill) > budget.maxBackgroundSeparation) {
      penalise(8, `background '${el.kind}' is too loud against the sky`,
        `quiet '${el.kind}' to within ${budget.maxBackgroundSeparation} value of the background`);
    }
    if (el.role === 'person' && el.h < scale.personMinH) {
      penalise(10, `person '${el.kind}' at ${r3(el.h)} is too small to read`,
        `draw people at >= ${scale.personMinH} of frame height or cut them`);
    }
    if (el.role === 'sparkle' && (budget.maxSparkles === 0 || relevance(el) < 0.7)) {
      penalise(7, `unearned sparkle '${el.kind}'`, 'remove sparkles unless the sentence is about light/joy');
    }
    if (el.role !== 'hero' && !isElementAllowedInSetting(el, ctx.setting)) {
      penalise(14, `'${el.kind}' does not belong in a ${ctx.setting} scene`,
        `remove '${el.kind}' or change the setting to one it belongs in`);
    }
  }
  const negativeRatio = measureNegativeSpace(elements);
  if (negativeRatio < budget.minNegativeRatio) {
    penalise(Math.round((budget.minNegativeRatio - negativeRatio) * 90),
      `negative space ${negativeRatio} is below the ${budget.minNegativeRatio} floor — frame is cluttered`,
      'cut background/detail elements until the frame breathes');
  }
  let focalMargin: number | null = null;
  if (hero?.fill && ctx.backgroundFill) {
    const fc = focalContrast(hero.fill, ctx.backgroundFill,
      elements.filter((e) => e.role !== 'hero' && e.role !== 'framing'));
    focalMargin = fc.margin;
    if (fc.margin < budget.minFocalMargin) {
      penalise(16, `focal margin ${fc.margin} — '${fc.strongest?.kind}' separates from the background almost as much as the hero`,
        'quiet the competitor toward the background value or push the hero further from it');
    }
  }
  score = clamp(Math.round(score), 0, 100);
  return {
    score,
    grade: score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D',
    pass: score >= 70 && counts.hero === 1,
    budget, counts, negativeRatio, focalMargin, violations, fixes, dropped,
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
  const shot = input.shot ?? 'medium';
  const sceneType = input.sceneType ?? sceneTypeForSetting(input.setting, shot);
  const budget = hierarchyBudgetFor({ sceneType, shot, emotion });
  // Framing must earn its place: none on a close-up (the face is the
  // frame) and none when the budget says the scene is already full.
  let framing = input.framing ?? framingForSetting(input.setting, emotion, variant);
  if (shot === 'close-up' && input.framing === undefined) framing = 'none';
  // One leading band is a guide; band + diagonal indoors (both render
  // as shadow) or on a close-up is just two dark wedges competing.
  const allLines = leadingLinesFor(hero, kind);
  const leadingLines = kind === 'shadow' || shot === 'close-up' ? allLines.slice(0, 1) : allLines;
  const values = hierarchyValues(input.palette);
  const negativeRatio = r3(clamp(1 - occupied, 0, 1));
  const planned: CompositionElement[] = input.elements ?? [
    { kind: 'hero', role: 'hero', cx: hero.cx, baseY: hero.baseY, h: hero.h, w: hero.w, fill: values.hero, relevance: 1 },
    ...secondary.map((p, i): CompositionElement => ({
      kind: `supporting-${i + 1}`, role: 'supporting', cx: p.cx, baseY: p.baseY,
      h: p.h, w: p.w, fill: values.secondary, relevance: 0.8,
    })),
    ...(framing !== 'none'
      ? [{ kind: `framing-${framing}`, role: 'framing' as const, cx: hero.cx <= 0.5 ? 0.92 : 0.08, baseY: 1, h: 0.5, w: 0.16, relevance: 0.4 }]
      : []),
  ];
  const clarity = auditComposition(planned, {
    setting: input.setting, sceneType, shot, emotion,
    backgroundFill: values.background, landscape: input.landscape,
  });
  const thumbnail = thumbnailReadability({
    heroFill: values.hero, backgroundFill: values.background,
    heroHeight: hero.h, heroWidth: hero.w, heroCx: hero.cx,
    secondaryFill: secondary.length ? values.secondary : undefined,
    secondaryHeight: secondary[0]?.h,
    supportingCount: clarity.counts.supporting,
    detailCount: clarity.counts.detail,
    sparkleCount: clarity.counts.sparkle,
    negativeRatio,
  });
  return {
    hero, secondary,
    horizonY: neg.horizonY,
    negativeSpace: neg,
    negativeRatio,
    leadingLines,
    framing,
    framingSide: hero.cx <= 0.5 ? 'right' : 'left',
    scaleContrast: scaleContrastOf(hero.h, secondary.map((p) => p.h)).ratio,
    values, thumbnail, budget, clarity,
    signature: `${hero.anchor}|${shot}|${emotion}|${kind}|${framing}|s${secondary.length}`,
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
