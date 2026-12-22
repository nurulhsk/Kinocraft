import type { D, Pt } from './sentenceDraw';
import type { VectorPath } from './vectorForge';

/**
 * Hero detail enrichment for Vector Forge sentence heroes.
 *
 * The heroes in sentenceHeroesA/B/C draw the main subject in hero-local
 * units: u across from the centre, v up from the baseline, 1 unit = the
 * hero height h (the same convention as their fr()/geo()/kit() helpers).
 * This module returns SECONDARY detail for a hero family in those same
 * units, so overlays land on the parts the hero actually drew:
 *
 *   - matched-part overlays: rivets on the rocket band / lock body,
 *     fluting on bank columns, seams on the briefcase, scale arcs on
 *     the fish, stitch lines on sleeves and cushions;
 *   - flat reflections: one pale diagonal plane on phone/computer
 *     screens, window glass, clock faces and portholes (no gradients,
 *     no 3D, no anime shading — base plane + shade + highlight only);
 *   - labels-free micro detail: dentils, gridlines, ticks, grip marks,
 *     coat strokes, foam and texture ticks (never text or letters);
 *   - small props at the hero's feet: planters, a bucket, a marker on
 *     the chart ledge, a flask by the microscope, stepping stones.
 *
 * Density is tiered so detail never becomes clutter: tier 1 is the
 * matched overlay core, tier 2 adds props/texture, tier 3 is sparkle
 * and micro marks. `density: 'light' | 'standard' | 'rich'` (default
 * standard) selects tiers 1 / 1-2 / 1-3. Standard stays within
 * 6-22 shapes and rich within 30 for every family (asserted in tests).
 *
 * Integration (sentenceGeneral-style composition):
 *
 *   const detail = heroDetailPaths(d, lay.cx, lay.baseY, lay.h, family,
 *     plan.style.palette, { variant: plan.variant });
 *   heroLayer.paths.push(...detail.under, ...HEROES[family](...),
 *                        ...detail.over);
 *
 * or consume the descriptors directly and map u/v with the same
 * X = cx + u * (h * d.H / d.W), Y = baseY - v * h transform the
 * heroes use. `depth: 'under'` shapes (stars, smoke, seaweed) belong
 * behind the hero; everything else draws over it.
 */

/* ------------------------------------------------------------------ */
/* Public types                                                        */
/* ------------------------------------------------------------------ */

/** Palette roles; a SettingPalette from sentenceSettings fits as-is. */
export interface HeroDetailPalette {
  sky?: string;
  far?: string;
  mid?: string;
  ground?: string;
  accent?: string;
  wall?: string;
  ink?: string;
  accentDark?: string;
  highlight?: string;
}

export type HeroDetailRole =
  | 'rivet' | 'seam' | 'reflection' | 'texture' | 'highlight'
  | 'prop' | 'sparkle' | 'ground';

export type HeroDetailDensity = 'light' | 'standard' | 'rich';

export interface HeroDetailOptions {
  /** Hero variant 0/1/2 the overlays must match (default 0). */
  variant?: number;
  density?: HeroDetailDensity;
}

interface ShapeBase {
  name: string;
  role: HeroDetailRole;
  /** 1 = matched overlay core, 2 = prop/texture, 3 = micro/sparkle. */
  tier: 1 | 2 | 3;
  /** 'under' draws behind the hero; default 'over'. */
  depth?: 'under' | 'over';
}

/**
 * One flat detail shape in hero-local units (u from centre, v up from
 * baseline, 1 unit = hero height). Rects use u = left edge, v = TOP
 * edge, matching the sentenceHeroesA/C rect convention.
 */
export type HeroDetailShape =
  | (ShapeBase & {
      kind: 'ellipse'; u: number; v: number; ru: number; rv: number;
      fill: string; stroke?: string; strokeWidth?: number;
    })
  | (ShapeBase & {
      kind: 'rect'; u: number; v: number; w: number; h: number; r: number;
      fill: string;
    })
  | (ShapeBase & { kind: 'poly' | 'blob'; points: [number, number][]; fill: string })
  | (ShapeBase & { kind: 'line'; points: [number, number][]; stroke: string; width: number })
  | (ShapeBase & { kind: 'sparkle'; u: number; v: number; r: number; fill: string });

/* ------------------------------------------------------------------ */
/* Palette resolution                                                  */
/* ------------------------------------------------------------------ */

interface Pal {
  sky: string; far: string; mid: string; ground: string;
  accent: string; accentDark: string; wall: string;
  ink: string; highlight: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const ok = (c: string | undefined, fallback: string) =>
  c && HEX.test(c) ? c.toLowerCase() : fallback;

/** Flat shade/tint of a hex colour: f < 1 darkens, f > 1 lightens. */
function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(
    f <= 1 ? v * f : v + (255 - v) * (f - 1))));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function resolvePalette(p?: HeroDetailPalette): Pal {
  const accent = ok(p?.accent, '#e8a13a');
  const mid = ok(p?.mid, '#5b6b82');
  return {
    sky: ok(p?.sky, '#eef1f6'),
    far: ok(p?.far, '#b9c4d6'),
    mid,
    ground: ok(p?.ground, '#2e3a4a'),
    accent,
    accentDark: ok(p?.accentDark, shade(accent, 0.72)),
    wall: ok(p?.wall, '#f7f8fa'),
    ink: ok(p?.ink, '#26313d'),
    highlight: ok(p?.highlight, shade(accent, 1.55)),
  };
}

/* ------------------------------------------------------------------ */
/* Shape builders (keep recipes terse and uniform)                     */
/* ------------------------------------------------------------------ */

type S = HeroDetailShape;
type Tier = 1 | 2 | 3;
type UV = [number, number];

const ell = (name: string, role: HeroDetailRole, tier: Tier, u: number, v: number,
  ru: number, rv: number, fill: string, extra?: Partial<ShapeBase> & { stroke?: string; strokeWidth?: number }): S =>
  ({ kind: 'ellipse', name, role, tier, u, v, ru, rv, fill, ...extra });
const dot = (name: string, tier: Tier, u: number, v: number, r: number, fill: string,
  role: HeroDetailRole = 'rivet'): S => ell(name, role, tier, u, v, r, r, fill);
/** u = left edge, v = top edge. */
const rect = (name: string, role: HeroDetailRole, tier: Tier, u: number, v: number,
  w: number, h: number, r: number, fill: string, extra?: Partial<ShapeBase>): S =>
  ({ kind: 'rect', name, role, tier, u, v, w, h, r, fill, ...extra });
const poly = (name: string, role: HeroDetailRole, tier: Tier, points: UV[], fill: string,
  extra?: Partial<ShapeBase>): S => ({ kind: 'poly', name, role, tier, points, fill, ...extra });
const blob = (name: string, role: HeroDetailRole, tier: Tier, points: UV[], fill: string,
  extra?: Partial<ShapeBase>): S => ({ kind: 'blob', name, role, tier, points, fill, ...extra });
const line = (name: string, role: HeroDetailRole, tier: Tier, points: UV[],
  stroke: string, width: number, extra?: Partial<ShapeBase>): S =>
  ({ kind: 'line', name, role, tier, points, stroke, width, ...extra });
const spark = (name: string, tier: Tier, u: number, v: number, r: number, fill: string): S =>
  ({ kind: 'sparkle', name, role: 'sparkle', tier, u, v, r, fill });

/** Ellipse arc points, angles in degrees, 90 = top. */
const arc = (cu: number, cv: number, ru: number, rv: number, a0: number, a1: number, n = 8): UV[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cu + Math.cos(a) * ru, cv + Math.sin(a) * rv] as UV;
  });

const rivets = (name: string, tier: Tier, pts: UV[], r: number, fill: string): S[] =>
  pts.map(([u, v], i) => dot(`${name} ${i + 1}`, tier, u, v, r, fill));

/** Flat diagonal reflection plane inside a glass rect (left, bottom, w, h). */
const glassReflection = (name: string, tier: Tier, u: number, vBot: number,
  w: number, h: number, fill = '#eaf6fb'): S =>
  poly(name, 'reflection', tier, [
    [u + w * 0.08, vBot + h * 0.06], [u + w * 0.42, vBot + h * 0.94],
    [u + w * 0.62, vBot + h * 0.94], [u + w * 0.28, vBot + h * 0.06],
  ], fill);

/* Small reusable props, authored around a baseline anchor (u, 0). */

const grassTuft = (name: string, tier: Tier, u: number, s: number, fill: string): S =>
  poly(name, 'prop', tier, [
    [u - 0.07 * s, 0], [u - 0.045 * s, 0.13 * s], [u - 0.015 * s, 0.02 * s],
    [u + 0.01 * s, 0.16 * s], [u + 0.04 * s, 0.02 * s], [u + 0.065 * s, 0.11 * s],
    [u + 0.08 * s, 0],
  ], fill);

const plantPot = (name: string, tier: Tier, u: number, s: number, pot: string, leaf: string): S[] => [
  blob(`${name} leaves`, 'prop', tier, [
    [u - 0.07 * s, 0.16 * s], [u - 0.09 * s, 0.3 * s], [u - 0.02 * s, 0.26 * s],
    [u, 0.38 * s], [u + 0.03 * s, 0.26 * s], [u + 0.09 * s, 0.3 * s], [u + 0.07 * s, 0.16 * s],
  ], leaf),
  poly(`${name} pot`, 'prop', tier, [
    [u - 0.075 * s, 0.17 * s], [u + 0.075 * s, 0.17 * s],
    [u + 0.055 * s, 0], [u - 0.055 * s, 0],
  ], pot),
  rect(`${name} pot rim`, 'prop', tier, u - 0.085 * s, 0.2 * s, 0.17 * s, 0.04 * s, 0.01, shade(pot, 0.8)),
];

const coinProp = (name: string, tier: Tier, u: number, v: number, r: number): S[] => [
  dot(name, tier, u, v, r, '#f2b63c', 'prop'),
  ell(`${name} ring`, 'prop', tier, u, v, r * 0.66, r * 0.66, 'none',
    { stroke: '#c98a1e', strokeWidth: 0.011 }),
];

const lampProp = (name: string, tier: Tier, u: number, s: number, post: string): S[] => [
  line(`${name} post`, 'prop', tier, [[u, 0], [u, 0.3 * s]], post, 0.022),
  dot(`${name} globe`, tier, u, 0.36 * s, 0.05 * s, '#ffe9a8', 'prop'),
  dot(`${name} globe shine`, 3, u - 0.018 * s, 0.375 * s, 0.016 * s, '#fff8e0', 'highlight'),
];

const starDots = (name: string, tier: Tier, pts: UV[], fill: string): S[] =>
  pts.map(([u, v], i) => dot(`${name} ${i + 1}`, tier, u, v, 0.014, fill, 'sparkle'));

/* Semantic colours that carry identity regardless of scene palette. */
const GOLD = '#f2b63c', GOLD_D = '#c98a1e', GOLD_L = '#ffe3a1';
const LEAF = '#57a047', LEAF_D = '#3f7d38';
const WOOD = '#8a5a3b', WOOD_D = '#6b4a35';
const STEEL = '#9fb2bf', STEEL_D = '#5d6c7a';
const GLASS = '#aee3f5', PAPER = '#fdfaf2';
const RED = '#c8433c';

type Recipe = (p: Pal, v: number) => S[];

/* ------------------------------------------------------------------ */
/* Recipes — set A (width within u = +/-0.46)                          */
/* ------------------------------------------------------------------ */

const RECIPES: Record<string, Recipe> = {
  'money-coins': (p, v) => [
    // Rivet dots seated on the great coin's rim (centre -0.02,0.66 r0.30).
    ...rivets('Great coin rim rivet', 1,
      arc(-0.02, 0.66, 0.245, 0.245, 200, 340, 4), 0.013, GOLD_D),
    line('Great coin inner seam', 'seam', 1, arc(-0.02, 0.66, 0.17, 0.17, 215, 325, 6), GOLD_D, 0.01),
    // Edge ticks on the front-left coin stack.
    ...[0.055, 0.137, 0.219].map((y, i) =>
      line(`Left stack edge tick ${i + 1}`, 'texture', 2,
        [[-0.4, y], [-0.36, y]], GOLD_D, 0.012)),
    ...coinProp('Loose coin right', 2, 0.42, 0.05, 0.05),
    ...coinProp('Loose coin left', 2, -0.43, 0.04, 0.038),
    ...(v === 1 ? [
      line('Money bag stitch seam', 'seam', 1, arc(0.25, 0.2, 0.11, 0.13, 200, 340, 6), '#4c6447', 0.012),
      rect('Money bag patch', 'texture', 2, 0.13, 0.16, 0.07, 0.06, 0.01, '#93ad8a'),
    ] : v === 2 ? [
      ...coinProp('Tumbling coin small', 2, 0.2, 0.2, 0.045),
    ] : [
      // Banknote tucked behind the right stack, medallion only, no print.
      poly('Banknote prop', 'prop', 2,
        [[0.16, 0.1], [0.2, 0.3], [0.42, 0.34], [0.44, 0.14]], '#7fae7a'),
      dot('Banknote medallion', 2, 0.31, 0.22, 0.045, PAPER, 'prop'),
    ]),
    spark('Coin glint', 3, 0.16, 0.88, 0.04, p.highlight),
    spark('Coin glint small', 3, -0.38, 0.44, 0.03, GOLD_L),
  ],

  bank: (p, v) => [
    // Fluting seated on the four columns at x = -0.34,-0.14,0.14,0.34.
    ...[-0.34, -0.14, 0.14, 0.34].map((x, i) =>
      line(`Column fluting ${i + 1}`, 'seam', 1, [[x, 0.64], [x, 0.24]], '#d8c9a8', 0.011)),
    // Dentil row under the entablature (top 0.80, height 0.08).
    ...Array.from({ length: 9 }, (_, i) =>
      rect(`Entablature dentil ${i + 1}`, 'texture', 3, -0.38 + i * 0.09, 0.755, 0.04, 0.03, 0.004, '#c9b995')),
    line('Pediment seam left', 'seam', 2, [[-0.3, 0.825], [-0.02, 0.925]], '#d8c9a8', 0.01),
    line('Pediment seam right', 'seam', 2, [[0.3, 0.825], [0.02, 0.925]], '#d8c9a8', 0.01),
    glassReflection('Window reflection left', 1, -0.275, 0.32, 0.07, 0.26),
    glassReflection('Window reflection right', 1, 0.205, 0.32, 0.07, 0.26),
    ...(v === 2
      ? [spark('Hall lamp glint', 2, 0, 0.44, 0.045, GOLD_L)]
      : rivets('Door stud', 2, [[-0.045, 0.46], [0.045, 0.46], [-0.045, 0.18], [0.045, 0.18]], 0.011, GOLD)),
    ...lampProp('Step lamp left', 2, -0.44, 0.85, p.ink),
    ...lampProp('Step lamp right', 2, 0.44, 0.85, p.ink),
    line('Step edge highlight', 'highlight', 3, [[-0.44, 0.058], [0.44, 0.058]], '#e8ddc8', 0.01),
  ],

  'chart-growth': (p, v) => chartDetail(p, v, '#2e7d5b', true),
  'chart-fall': (p, v) => chartDetail(p, v, RED, false),

  crown: (p, v) => {
    const lift = v === 2 ? 0.1 : 0;
    return [
      ...rivets('Band rivet', 1,
        [-0.34, -0.17, 0.17, 0.34].map((x) => [x, 0.27 + lift] as UV), 0.014, GOLD_D),
      line('Band seam', 'seam', 1, [[-0.38, 0.335 + lift], [0.38, 0.335 + lift]], GOLD_D, 0.01),
      line('Velvet seam left', 'seam', 2, arc(-0.16, 0.42 + lift, 0.13, 0.2, 40, 140, 6), '#7e2233', 0.011),
      line('Velvet seam right', 'seam', 2, arc(0.16, 0.42 + lift, 0.13, 0.2, 40, 140, 6), '#7e2233', 0.011),
      ...(v === 0 ? [
        line('Cushion stitch', 'seam', 2, arc(0, 0.02, 0.36, 0.13, 25, 155, 8), '#d9a441', 0.011),
        ...rivets('Cushion button', 3, [[-0.2, 0.1], [0, 0.12], [0.2, 0.1]], 0.016, '#5d1d2a'),
      ] : []),
      spark('Crown glint', 3, 0.3, 0.82 + lift, 0.045, p.highlight),
      spark('Crown glint small', 3, -0.34, 0.62 + lift, 0.032, GOLD_L),
    ];
  },

  parliament: (p) => [
    line('Dome rib centre', 'seam', 1, arc(0, 0.7, 0.06, 0.26, 15, 165, 8), '#5b8a8d', 0.011),
    line('Dome rib right', 'seam', 2, arc(0, 0.7, 0.17, 0.25, 20, 160, 8), '#315557', 0.011),
    ...[-0.3, -0.18, 0.18, 0.3].map((x, i) =>
      line(`Window mullion ${i + 1}`, 'seam', 1, [[x, 0.45], [x, 0.24]], '#e3d5b8', 0.01)),
    ...Array.from({ length: 7 }, (_, i) =>
      rect(`Cornice dentil ${i + 1}`, 'texture', 2, -0.36 + i * 0.12, 0.575, 0.05, 0.028, 0.004, '#a99a7d')),
    ...lampProp('Forecourt lamp left', 2, -0.44, 0.8, p.ink),
    ...lampProp('Forecourt lamp right', 2, 0.44, 0.8, p.ink),
    ...rivets('Door stud', 3, [[-0.04, 0.36], [0.04, 0.36]], 0.01, GOLD),
  ],

  'justice-scales': (p, v) => {
    const tilt = v === 1 ? 0.09 : 0;
    const panL = 0.82 - tilt - 0.24, panR = 0.82 + tilt - 0.24;
    return [
      line('Pillar fluting', 'seam', 1, [[-0.012, 0.76], [-0.012, 0.22]], '#a8843f', 0.01),
      ...rivets('Plinth rivet', 2, [[-0.22, 0.045], [0.22, 0.045]], 0.013, '#6d5626'),
      line('Left pan rim highlight', 'highlight', 1, arc(-0.3, panL, 0.14, 0.024, 20, 160, 6), GOLD_L, 0.012),
      line('Right pan rim highlight', 'highlight', 1, arc(0.3, panR, 0.14, 0.024, 20, 160, 6), GOLD_L, 0.012),
      dot('Finial shine', 2, -0.015, 0.945, 0.014, GOLD_L, 'highlight'),
      ...coinProp('Spilled coin left', 2, -0.4, 0.04, 0.04),
      ...coinProp('Spilled coin right', 2, 0.41, 0.035, 0.034),
      spark('Pivot glint', 3, 0.06, 0.88, 0.032, p.highlight),
    ];
  },

  'soldier-shield': (p) => [
    line('Shield rim seam', 'seam', 1, arc(0, 0.38, 0.2, 0.24, 200, 340, 8), '#8a6d3b', 0.012),
    dot('Shield boss shine', 1, -0.015, 0.395, 0.015, GOLD_L, 'highlight'),
    line('Helmet crest seam', 'seam', 1, arc(0, 0.86, 0.13, 0.1, 30, 150, 6), shade(RED, 0.75), 0.012),
    line('Helmet brim highlight', 'highlight', 2, [[-0.19, 0.838], [0.19, 0.838]], STEEL, 0.01),
    grassTuft('Field grass left', 2, -0.4, 1, LEAF_D),
    grassTuft('Field grass right', 2, 0.4, 0.85, LEAF),
    dot('Eye shine left', 3, -0.06, 0.782, 0.006, '#ffffff', 'highlight'),
    dot('Eye shine right', 3, 0.07, 0.782, 0.006, '#ffffff', 'highlight'),
  ],

  'monument-history': (p, v) => [
    ...rivets('Plaque rivet', 1, [[-0.1, 0.225], [0.1, 0.225], [-0.1, 0.165], [0.1, 0.165]], 0.011, GOLD_L),
    line('Plinth seam', 'seam', 1, [[-0.22, 0.12], [0.22, 0.12]], '#bcae8e', 0.011),
    ...(v === 1 ? [
      line('Fallen drum seam', 'seam', 2, [[0.24, 0.16], [0.24, 0.05]], '#bcae8e', 0.011),
      line('Fallen drum seam two', 'seam', 2, [[0.32, 0.16], [0.32, 0.05]], '#bcae8e', 0.011),
    ] : [
      line('Capital seam', 'seam', 2, [[-0.14, 0.755], [0.14, 0.755]], '#a99a7d', 0.011),
    ]),
    blob('Ivy sprig', 'prop', 2, [
      [-0.42, 0], [-0.44, 0.14], [-0.36, 0.2], [-0.34, 0.08], [-0.3, 0],
    ], LEAF_D),
    ...rivets('Ivy leaf', 3, [[-0.39, 0.12], [-0.35, 0.05]], 0.02, LEAF),
    ...lampProp('Memorial lamp', 2, 0.43, 0.8, p.ink),
    grassTuft('Stone grass', 3, -0.28, 0.8, LEAF),
  ],

  'clock-time': (p, v) => {
    const cy = v === 1 ? 0.68 : 0.56, cr = v === 1 ? 0.27 : 0.33, fx = v === 2 ? -0.12 : 0;
    return [
      line('Face glass reflection', 'reflection', 1,
        arc(fx, cy, cr * 0.72, cr * 0.72, 105, 155, 5), '#cfe0e2', 0.026),
      ...rivets('Rim screw', 1,
        arc(fx, cy, cr * 0.93, cr * 0.93, 0, 270, 3), 0.012, STEEL),
      dot('Centre pin shine', 2, fx - 0.01, cy + 0.012, 0.01, '#e88a7a', 'highlight'),
      ...(v === 0 ? [
        line('Case wood seam', 'seam', 2, [[-0.24, 0.96], [-0.24, 0.06]], '#59391d', 0.011),
        glassReflection('Case glass reflection', 2, -0.2, 0.06, 0.4, 0.36),
      ] : v === 1 ? [
        line('Bell highlight left', 'highlight', 2, arc(-0.3, 0.86, 0.07, 0.08, 60, 140, 5), '#e88a7a', 0.014),
        line('Bell highlight right', 'highlight', 2, arc(0.3, 0.86, 0.07, 0.08, 40, 120, 5), '#e88a7a', 0.014),
      ] : [
        ...rivets('Hourglass sand grain', 3, [[0.29, 0.1], [0.35, 0.08], [0.32, 0.13]], 0.01, '#c9822e'),
      ]),
      spark('Clock glint', 3, fx + cr * 0.8, cy + cr * 0.75, 0.032, p.highlight),
    ];
  },

  'key-lock': (p, v) => [
    ...rivets('Lock corner rivet', 1,
      [[-0.24, 0.52], [0.24, 0.52]], 0.02, '#8a6d3b'),
    line('Lock body seam', 'seam', 1,
      [[-0.27, 0.5], [0.27, 0.5], [0.27, 0.1], [-0.27, 0.1], [-0.27, 0.5]], '#bc862c', 0.011),
    line('Keyhole highlight', 'highlight', 2, arc(0, 0.38, 0.045, 0.045, 100, 160, 4), STEEL, 0.012),
    ...(v === 1 ? [
      line('Door plank seam', 'seam', 2, [[0, 0.96], [0, 0.66]], '#654c31', 0.012),
      ...rivets('Door nail', 2, [[-0.36, 0.9], [0.36, 0.9], [-0.36, 0.1], [0.36, 0.1]], 0.013, p.ink),
    ] : []),
    rect('Lock base plate', 'texture', 2, -0.31, 0.1, 0.62, 0.06, 0.03, '#bc862c'),
    line('Shackle segment tick', 'texture', 2, arc(0, 0.58, 0.21, 0.21, 55, 125, 4), '#7d8b99', 0.014),
    spark('Lock glint', 3, -0.3, 0.66, 0.038, p.highlight),
    spark('Lock glint small', 3, 0.34, 0.3, 0.028, GOLD_L),
  ],

  handshake: (p) => [
    line('Sleeve stitch left', 'seam', 1, [[-0.42, 0.9], [-0.26, 0.52]], '#5b7d99', 0.011),
    line('Sleeve stitch right', 'seam', 1, [[0.42, 0.9], [0.26, 0.52]], '#a84a5e', 0.011),
    ...rivets('Cuff button', 1, [[-0.17, 0.56], [0.17, 0.56]], 0.014, GOLD_D),
    line('Clasp crease', 'texture', 2, [[-0.1, 0.34], [0.02, 0.3], [0.12, 0.34]], '#8a5a3a', 0.01),
    poly('Agreement paper prop', 'prop', 2,
      [[-0.3, 0.02], [0.28, 0.06], [0.32, 0.0], [-0.26, 0.0]], PAPER),
    dot('Agreement seal prop', 2, 0.18, 0.035, 0.032, RED, 'prop'),
    spark('Handshake glint', 3, 0, 0.8, 0.04, p.highlight),
  ],

  crowd: (p) => [
    ...rivets('Crowd hair shine', 1, [[-0.28, 0.56], [0, 0.6], [0.28, 0.56]], 0.018, '#6b5138'),
    ...[-0.3, 0, 0.3].map((x, i) =>
      line(`Crowd collar seam ${i + 1}`, 'seam', 2, arc(x, 0.3, 0.09, 0.06, 200, 340, 5), shade(p.mid, 0.8), 0.011)),
    poly('Crowd banner prop', 'prop', 2,
      [[-0.44, 0.98], [-0.44, 0.86], [-0.2, 0.9], [-0.2, 1.0]], p.accent),
    line('Crowd banner pole', 'prop', 2, [[-0.44, 0.7], [-0.44, 0.99]], WOOD_D, 0.018),
    spark('Crowd glint left', 3, -0.4, 0.68, 0.032, p.highlight),
    spark('Crowd glint right', 3, 0.4, 0.68, 0.032, p.highlight),
  ],

  'worker-tools': (p) => [
    line('Hard hat seam', 'seam', 1, arc(0, 0.85, 0.15, 0.13, 25, 155, 7), '#c9822e', 0.012),
    line('Vest stitch', 'seam', 1, [[-0.22, 0.3], [0.22, 0.3]], shade(p.accent, 0.75), 0.011),
    ...rivets('Toolbox rivet', 1, [[-0.3, 0.05], [0.2, 0.05]], 0.014, STEEL),
    line('Toolbox seam', 'seam', 2, [[-0.32, 0.115], [0.22, 0.115]], '#7e2a24', 0.011),
    // Wrench prop leaning at the toolbox.
    line('Wrench prop shaft', 'prop', 2, [[0.34, 0.02], [0.42, 0.22]], STEEL_D, 0.032),
    ell('Wrench prop jaw', 'prop', 2, 0.43, 0.25, 0.045, 0.045, 'none',
      { stroke: STEEL_D, strokeWidth: 0.026 }),
    ...rivets('Ground bolt', 3, [[-0.42, 0.03], [0.3, 0.025]], 0.016, STEEL),
  ],

  'briefcase-office': (p, v) => {
    const top = v === 1 ? 0.52 : 0.66;
    return [
      line('Case stitch seam', 'seam', 1, [
        [-0.37, top - 0.05], [0.37, top - 0.05], [0.37, 0.09], [-0.37, 0.09], [-0.37, top - 0.05],
      ], GOLD_L, 0.01),
      ...rivets('Handle rivet', 1, [[-0.165, top + 0.02], [0.165, top + 0.02]], 0.014, '#8a6d3b'),
      line('Buckle highlight', 'highlight', 2, [[-0.06, 0.405], [0.06, 0.405]], GOLD_L, 0.012),
      ...(v === 1 ? [glassReflection('Laptop screen reflection', 2, -0.12, 0.45, 0.24, 0.13)] : []),
      // Pen and paper props at the base.
      poly('Paper prop', 'prop', 2, [[0.28, 0.02], [0.46, 0.1], [0.46, 0.0], [0.3, 0.0]], PAPER),
      line('Pen prop', 'prop', 2, [[-0.44, 0.03], [-0.3, 0.1]], p.accentDark, 0.024),
      dot('Pen prop tip', 2, -0.29, 0.105, 0.014, p.ink, 'prop'),
    ];
  },

  'map-globe': (p, v) => [
    line('Globe latitude seam', 'seam', 1, arc(0, 0.58, 0.33, 0.1, 200, 340, 8), '#cfe6f2', 0.01),
    line('Globe latitude seam north', 'seam', 2, arc(0, 0.72, 0.28, 0.08, 200, 340, 8), '#cfe6f2', 0.01),
    line('Globe shine', 'reflection', 1, arc(0, 0.58, 0.3, 0.3, 105, 150, 5), '#dff2f7', 0.024),
    ...rivets('Stand base rivet', 1, [[-0.15, 0.028], [0.15, 0.028]], 0.012, GOLD_D),
    ...(v === 2 ? starDots('Orbit star', 3, [[-0.42, 0.92], [0.4, 0.7]], p.highlight) : []),
    spark('Globe glint', 3, -0.3, 0.9, 0.036, p.highlight),
    // Compass prop at the stand foot (needle only, no letters).
    dot('Compass prop', 2, 0.36, 0.07, 0.06, PAPER, 'prop'),
    ell('Compass prop rim', 'prop', 2, 0.36, 0.07, 0.06, 0.06, 'none',
      { stroke: GOLD_D, strokeWidth: 0.014 }),
    poly('Compass needle', 'prop', 2, [[0.36, 0.115], [0.375, 0.07], [0.36, 0.025], [0.345, 0.07]], RED),
  ],

  bridge: (p, v) => {
    const deckY = v === 2 ? 0.62 : 0.47;
    return [
      ...Array.from({ length: 7 }, (_, i) =>
        dot(`Deck rivet ${i + 1}`, 1, -0.39 + i * 0.13, deckY - 0.035, 0.011, STEEL)),
      line('Deck edge highlight', 'highlight', 1, [[-0.45, deckY - 0.005], [0.45, deckY - 0.005]], STEEL, 0.01),
      ...(v === 1 ? [
        ...rivets('Tower rivet', 2, [[-0.3, 0.86], [0.3, 0.86], [-0.3, 0.6], [0.3, 0.6]], 0.012, GOLD_L),
      ] : [
        line('Arch seam', 'seam', 2, arc(0, 0.16, 0.34, 0.3, 25, 155, 9), '#b7a888', 0.012),
      ]),
      // Lamp props on the deck ends and water ticks below.
      ...lampProp('Deck lamp left', 2, -0.42, 0.7, p.ink).map((s) =>
        s.kind === 'line' ? { ...s, points: s.points.map(([u, y]) => [u, y + deckY] as UV) }
          : s.kind === 'ellipse' ? { ...s, v: s.v + deckY } : s),
      ...[-0.3, -0.05, 0.22].map((x, i) =>
        line(`Water tick ${i + 1}`, 'texture', 2, [[x, 0.08], [x + 0.14, 0.08]], '#7fc4d8', 0.014)),
      line('Water tick low', 'texture', 3, [[-0.18, 0.03], [0.02, 0.03]], '#a8d8e8', 0.012),
    ];
  },

  lighthouse: (p) => [
    line('Tower band seam', 'seam', 1, arc(0, 0.52, 0.13, 0.035, 200, 340, 6), shade(RED, 0.8), 0.011),
    line('Tower band seam low', 'seam', 2, arc(0, 0.3, 0.15, 0.04, 200, 340, 6), shade(RED, 0.8), 0.011),
    glassReflection('Lamp room reflection', 1, -0.07, 0.78, 0.14, 0.14),
    ...rivets('Gallery rivet', 1, [[-0.12, 0.76], [0, 0.75], [0.12, 0.76]], 0.011, STEEL_D),
    blob('Shore rock prop', 'prop', 2,
      [[-0.46, 0], [-0.42, 0.1], [-0.3, 0.13], [-0.24, 0]], '#9a938a'),
    ...[-0.34, 0.3].map((x, i) =>
      line(`Wave tick ${i + 1}`, 'texture', 2, [[x, 0.05], [x + 0.13, 0.05]], '#7fc4d8', 0.014)),
    spark('Lamp glint', 3, 0.16, 0.92, 0.04, p.highlight),
  ],
};

/** Shared chart-board detail; growth and fall differ in accent + prop. */
function chartDetail(p: Pal, v: number, accent: string, growth: boolean): S[] {
  const out: S[] = [
    ...rivets('Board corner screw', 1,
      [[-0.4, 0.92], [0.4, 0.92], [-0.4, 0.18], [0.4, 0.18]], 0.014, STEEL_D),
    ...[0.44, 0.6, 0.76].map((y, i) =>
      line(`Panel gridline ${i + 1}`, 'texture', 2, [[-0.34, y], [0.3, y]], '#d8e2de', 0.009)),
    ...[0.4, 0.56, 0.72].map((y, i) =>
      line(`Axis tick ${i + 1}`, 'texture', 2, [[-0.36, y], [-0.32, y]], p.ink, 0.011)),
    // Marker + eraser resting on the board ledge (board bottom 0.14).
    rect('Marker prop', 'prop', 2, -0.3, 0.165, 0.16, 0.035, 0.014, accent),
    rect('Marker prop cap', 'prop', 2, -0.3, 0.165, 0.045, 0.035, 0.012, p.ink),
    rect('Eraser prop', 'prop', 2, 0.16, 0.16, 0.11, 0.03, 0.01, '#e8b4c4'),
  ];
  if (growth && v !== 1) {
    // Pale caps seated on the four bar tops.
    const tops = [0.42, 0.54, 0.68, 0.84], xs = [-0.28, -0.11, 0.06, 0.19];
    tops.forEach((t, i) =>
      out.push(rect(`Bar top highlight ${i + 1}`, 'highlight', 1, xs[i], t, 0.11, 0.028, 0.01, '#bfe0cf')));
  }
  if (!growth) {
    out.push(
      line('Board crack seam', 'texture', 2,
        [[0.34, 0.9], [0.3, 0.78], [0.35, 0.68]], '#c9b995', 0.01),
      poly('Fallen bar prop', 'prop', 2,
        [[-0.42, 0.05], [-0.2, 0.02], [-0.18, 0.0], [-0.4, 0.0]], shade(accent, 1.25)),
    );
  }
  out.push(spark('Chart glint', 3, 0.38, 0.98, 0.032, p.highlight));
  return out;
}

/* ------------------------------------------------------------------ */
/* Recipes — set B (geo() heroes; u may reach +/-0.85 on wide heroes)  */
/* ------------------------------------------------------------------ */

Object.assign(RECIPES, {
  rocket: (p, v) => {
    const base = v === 2 ? 0.2 : 0.3;
    const out: S[] = [
      // Rivets seated on the teal band (base+0.05 .. base+0.13).
      ...rivets('Band rivet', 1,
        [-0.15, -0.075, 0, 0.075, 0.15].map((x) => [x, base + 0.09] as UV), 0.013, PAPER),
      line('Hull seam upper', 'seam', 1, arc(0, 0.72, 0.185, 0.045, 200, 340, 7), '#b9c9d4', 0.011),
      line('Hull seam lower', 'seam', 2, arc(0, 0.5, 0.2, 0.05, 200, 340, 7), '#b9c9d4', 0.011),
      line('Nose cone seam', 'seam', 2, arc(0, 0.8, 0.14, 0.035, 200, 340, 6), shade(RED, 0.78), 0.011),
    ];
    if (v === 2) {
      [0.72, 0.57, 0.42].forEach((y, i) =>
        out.push(dot(`Porthole shine ${i + 1}`, 1, -0.018, y + 0.018, 0.013, '#ffffff', 'highlight')));
      out.push(...rivets('Cargo door rivet', 2,
        [[-0.13, 0.37], [-0.07, 0.37], [-0.13, 0.27], [-0.07, 0.27]], 0.01, STEEL_D));
    } else {
      // Flat reflection plane clipped by eye to the window glass (r 0.075).
      out.push(poly('Window reflection', 'reflection', 1,
        [[-0.055, 0.6], [-0.01, 0.7], [0.02, 0.7], [-0.025, 0.6]], '#eaf6fb'));
      out.push(...rivets('Window rim rivet', 2,
        arc(0, 0.64, 0.088, 0.088, 30, 330, 5).filter((_, i) => i % 2 === 0), 0.009, '#146b6d'));
    }
    if (v === 0) {
      out.push(
        line('Fin edge highlight left', 'highlight', 2, [[-0.38, 0.42], [-0.38, 0.2]], '#e88a7a', 0.013),
        line('Fin edge highlight right', 'highlight', 2, [[0.38, 0.42], [0.38, 0.2]], '#e88a7a', 0.013),
      );
    }
    if (v === 1) {
      out.push(
        line('Booster seam left', 'seam', 2, [[-0.41, 0.42], [-0.25, 0.42]], STEEL, 0.011),
        line('Booster seam right', 'seam', 2, [[0.25, 0.42], [0.41, 0.42]], STEEL, 0.011),
      );
    }
    // Exhaust smoke puffs + stars sit behind the hero.
    out.push(
      ell('Smoke puff left', 'prop', 2, -0.3, 0.05, 0.13, 0.055, '#dfe7ec', { depth: 'under' }),
      ell('Smoke puff right', 'prop', 2, 0.3, 0.05, 0.13, 0.055, '#dfe7ec', { depth: 'under' }),
      ...starDots('Rocket star', 3, [[-0.42, 0.9], [0.4, 0.78], [-0.36, 0.62]], p.highlight)
        .map((s) => ({ ...s, depth: 'under' as const })),
    );
    return out;
  },

  planet: (p, v) => [
    line('Planet limb reflection', 'reflection', 1, arc(0, 0.5, 0.37, 0.37, 105, 155, 6), '#ffffff', 0.026),
    ...rivets('Surface crater', 1,
      [[-0.2, 0.68], [0.24, 0.62], [-0.08, 0.3]], 0.028, shade(p.mid, 1.3)),
    ...(v === 0 ? [
      line('Ring seam front', 'seam', 1, arc(0, 0.47, 0.72, 0.145, 205, 335, 9), GOLD_D, 0.012),
      ...rivets('Ring rock', 3, [[-0.68, 0.4], [0.62, 0.38], [0.74, 0.46]], 0.02, '#e3b45e'),
    ] : []),
    line('Planet band seam', 'seam', 2, arc(0, 0.5, 0.4, 0.12, 205, 335, 8), shade(p.mid, 0.85), 0.011),
    dot('Moon shine', 2, v === 2 ? -0.56 : 0.49, v === 2 ? 0.86 : 0.92, 0.018, '#ffffff', 'highlight'),
    ...starDots('Planet star', 3, [[-0.66, 0.94], [0.7, 0.66], [-0.72, 0.3]], p.highlight)
      .map((s) => ({ ...s, depth: 'under' as const })),
    spark('Planet glint', 3, 0.48, 0.98, 0.036, p.highlight),
  ],

  telescope: (p) => [
    line('Tube ring seam', 'seam', 1, [[-0.02, 0.78], [0.14, 0.66]], '#e0a93e', 0.016),
    line('Tube highlight', 'highlight', 1, [[0.02, 0.86], [0.3, 0.98]], '#7fc4d4', 0.018),
    ...rivets('Mount rivet', 1, [[-0.06, 0.48], [0.06, 0.48]], 0.012, GOLD_D),
    line('Finder scope seam', 'seam', 2, [[-0.08, 0.7], [0.06, 0.8]], '#e0a93e', 0.013),
    line('Ground board seam', 'seam', 2, [[-0.4, 0.03], [0.4, 0.03]], WOOD_D, 0.01),
    // Star chart prop on the ground board (paper + dots, no print).
    poly('Star chart prop', 'prop', 2, [[0.3, 0.02], [0.52, 0.1], [0.54, 0.0], [0.32, 0.0]], PAPER),
    ...rivets('Star chart dot', 3, [[0.38, 0.045], [0.46, 0.06], [0.42, 0.025]], 0.009, p.accentDark),
    ...starDots('Telescope star', 3, [[-0.52, 0.92], [0.56, 0.84]], p.highlight)
      .map((s) => ({ ...s, depth: 'under' as const })),
  ],

  microscope: (p, v) => {
    const out: S[] = [
      // Grip ticks around the focus knob at (0.30, 0.34) r 0.065.
      ...rivets('Focus knob grip', 1, arc(0.3, 0.34, 0.052, 0.052, 0, 315, 7), 0.009, '#146b6d'),
      line('Tube ring seam', 'seam', 1, [[-0.19, 0.82], [-0.05, 0.88]], STEEL_D, 0.014),
      line('Tube highlight', 'highlight', 2, [[-0.2, 0.88], [-0.08, 0.58]], '#ffffff', 0.016),
      rect('Stage clip', 'texture', 1, -0.34, 0.478, 0.16, 0.022, 0.008, STEEL),
      ...rivets('Slide specimen dot', 2, [[-0.14, 0.464], [-0.02, 0.464]], 0.012, '#e88a7a'),
      ...rivets('Base screw', 2, [[-0.34, 0.045], [0.34, 0.045]], 0.013, STEEL),
      line('Arm highlight', 'highlight', 2, arc(0.26, 0.5, 0.07, 0.3, 60, 120, 6), STEEL, 0.013),
    ];
    if (v !== 2) {
      // Erlenmeyer flask prop standing on the base, left of the mirror.
      out.push(
        poly('Flask prop', 'prop', 2,
          [[-0.4, 0.13], [-0.36, 0.24], [-0.36, 0.3], [-0.3, 0.3], [-0.3, 0.24], [-0.26, 0.13]], '#cfeef7'),
        poly('Flask prop liquid', 'prop', 2,
          [[-0.385, 0.13], [-0.355, 0.2], [-0.305, 0.2], [-0.275, 0.13]], '#7fc4d8'),
        dot('Flask prop bubble', 3, -0.33, 0.16, 0.011, '#ffffff', 'highlight'),
      );
    } else {
      out.push(...rivets('Cell bubble dot', 3, [[0.36, 0.92], [0.5, 0.78]], 0.016, '#e88a7a'));
    }
    out.push(spark('Lens glint', 3, -0.16, 0.98, 0.03, p.highlight));
    return out;
  },

  dna: (p) => [
    ...rivets('Rung node', 1,
      [[-0.2, 0.78], [0.2, 0.62], [-0.2, 0.46], [0.2, 0.3]], 0.02, p.highlight),
    line('Strand highlight', 'highlight', 1, arc(0, 0.55, 0.27, 0.42, 100, 150, 6), '#bfe8e8', 0.016),
    // Petri dish prop at the foot of the helix.
    ell('Petri dish prop', 'prop', 2, -0.42, 0.05, 0.13, 0.04, '#cfeef7'),
    ell('Petri culture prop', 'prop', 2, -0.42, 0.055, 0.09, 0.026, '#f2a7a7'),
    ...rivets('Culture dot', 3, [[-0.46, 0.06], [-0.38, 0.05]], 0.012, '#c96a84'),
    spark('DNA glint', 3, 0.4, 0.92, 0.034, p.highlight),
  ],

  'robot-ai': (p, v) => [
    ...rivets('Head panel rivet', 1,
      [[-0.26, 0.9], [0.26, 0.9], [-0.26, 0.72], [0.26, 0.72]], 0.012, STEEL_D),
    glassReflection('Face screen reflection', 1, -0.22, 0.72, 0.44, 0.18, '#3d5a66'),
    line('Chest panel seam', 'seam', 2, [[-0.14, 0.42], [0.14, 0.42]], STEEL_D, 0.01),
    ...rivets('Ear dial tick', 2, [[-0.32, 0.84], [0.32, 0.84]], 0.011, PAPER),
    ...(v === 0 ? [
      line('Wheel tread left', 'texture', 2, arc(-0.2, 0.09, 0.07, 0.07, 200, 340, 6), STEEL_D, 0.014),
      line('Wheel tread right', 'texture', 2, arc(0.2, 0.09, 0.07, 0.07, 200, 340, 6), STEEL_D, 0.014),
    ] : []),
    // Charging cable prop curling from the foot.
    line('Charging cable prop', 'prop', 2,
      [[0.24, 0.04], [0.42, 0.02], [0.5, 0.08], [0.44, 0.14]], p.ink, 0.02),
    dot('Cable plug prop', 2, 0.44, 0.15, 0.022, p.accent, 'prop'),
    spark('Antenna glint', 3, 0.08, 0.98, 0.03, p.highlight),
  ],

  smartphone: (p, v) => {
    if (v === 2) {
      return [
        ...rivets('Hinge rivet', 1, [[0, 0.82], [0, 0.62], [0, 0.42], [0, 0.22]], 0.013, STEEL),
        glassReflection('Fold screen reflection', 1, -0.51, 0.11, 0.44, 0.78),
        line('Fold case seam', 'seam', 2, [[0.5, 0.88], [0.5, 0.12]], STEEL_D, 0.011),
        dot('Stylus shine', 2, 0.615, 0.5, 0.012, GOLD_L, 'highlight'),
        spark('Phone glint', 3, -0.56, 0.98, 0.034, p.highlight),
      ];
    }
    return [
      // Flat reflection plane inside the screen (-0.225..0.225, 0.07..0.93).
      glassReflection('Screen reflection', 1, -0.225, 0.07, 0.45, 0.86),
      rect('Speaker slit', 'texture', 1, -0.05, 0.955, 0.1, 0.016, 0.008, STEEL_D),
      dot('Camera lens', 1, 0.16, 0.947, 0.016, '#37474f', 'texture'),
      dot('Camera lens shine', 2, 0.155, 0.952, 0.006, GLASS, 'highlight'),
      line('Case seam', 'seam', 2, [[-0.255, 0.9], [-0.255, 0.12]], STEEL_D, 0.01),
      dot('Notification badge', 2, 0.2, 0.84, 0.032, RED, 'prop'),
      dot('Notification badge shine', 3, 0.19, 0.85, 0.01, '#f2a7a7', 'highlight'),
      // Charging cable + earbud props at the foot.
      line('Charging cable prop', 'prop', 2,
        [[0, 0.02], [0.04, -0.01], [0.24, 0.0], [0.34, 0.05]], p.ink, 0.018),
      dot('Earbud prop left', 2, -0.38, 0.05, 0.035, PAPER, 'prop'),
      dot('Earbud prop right', 2, -0.3, 0.035, 0.03, '#dfe7ec', 'prop'),
      spark('Phone glint', 3, 0.32, 0.94, 0.032, p.highlight),
    ];
  },

  computer: (p, v) => {
    const frame = v === 1
      ? { u: -0.58, bot: 0.3, w: 1.16, h: 0.66 }
      : { u: -0.64, bot: 0.36, w: 1.28, h: 0.6 };
    return [
      glassReflection('Monitor reflection', 1, frame.u + 0.06, frame.bot + 0.06,
        frame.w - 0.12, frame.h - 0.12),
      ...rivets('Bezel screw', 1,
        [[frame.u + 0.04, frame.bot + frame.h - 0.04],
         [frame.u + frame.w - 0.04, frame.bot + frame.h - 0.04]], 0.011, STEEL_D),
      line('Keyboard seam', 'seam', 2, [[-0.4, 0.12], [0.4, 0.12]], STEEL, 0.01),
      // Mug prop beside the keyboard, steam curls label-free.
      rect('Mug prop', 'prop', 2, 0.52, 0.16, 0.13, 0.16, 0.02, p.accent),
      ell('Mug prop handle', 'prop', 2, 0.675, 0.09, 0.035, 0.045, 'none',
        { stroke: p.accentDark, strokeWidth: 0.02 }),
      line('Mug steam', 'texture', 3, [[0.56, 0.2], [0.54, 0.27], [0.57, 0.33]], STEEL, 0.012),
      line('Mug steam two', 'texture', 3, [[0.62, 0.2], [0.6, 0.27], [0.63, 0.33]], STEEL, 0.012),
    ];
  },

  'lightbulb-idea': (p) => [
    line('Bulb glass reflection', 'reflection', 1, arc(0, 0.58, 0.3, 0.34, 100, 150, 6), '#ffffff', 0.03),
    ...[0.16, 0.22, 0.28].map((y, i) =>
      line(`Screw thread ${i + 1}`, 'seam', 1, [[-0.13, y], [0.13, y]], STEEL_D, 0.012)),
    spark('Bulb glint', 2, 0.34, 0.9, 0.045, p.highlight),
    spark('Bulb glint small', 3, -0.38, 0.78, 0.032, GOLD_L),
    // Sprout prop in a pot at the foot.
    ...plantPot('Idea sprout', 2, -0.42, 0.8, '#b06a3b', LEAF),
  ],

  'book-education': (p) => [
    line('Page edge seam', 'seam', 1, [[-0.42, 0.3], [0.42, 0.3]], '#e3d9c6', 0.012),
    ...rivets('Spine rivet', 1, [[0, 0.24], [0, 0.16]], 0.013, GOLD_D),
    // Bookmark ribbon + pencil props (no print anywhere).
    poly('Bookmark ribbon prop', 'prop', 2,
      [[0.3, 0.42], [0.38, 0.42], [0.38, 0.12], [0.34, 0.18], [0.3, 0.12]], RED),
    line('Pencil prop', 'prop', 2, [[-0.56, 0.03], [-0.38, 0.12]], p.accent, 0.03),
    poly('Pencil prop tip', 'prop', 2, [[-0.38, 0.12], [-0.33, 0.15], [-0.4, 0.08]], PAPER),
    spark('Book glint', 3, 0.5, 0.92, 0.034, p.highlight),
  ],

  school: (p) => [
    line('Roof seam', 'seam', 1, [[-0.78, 0.56], [0.78, 0.56]], '#96422f', 0.012),
    ...[-0.6, -0.3, 0.3, 0.6].map((x, i) =>
      line(`Window mullion ${i + 1}`, 'seam', 1, [[x, 0.44], [x, 0.3]], PAPER, 0.01)),
    glassReflection('Window reflection', 2, -0.66, 0.3, 0.13, 0.16),
    // Flag + bicycle-free yard props: bench and ball.
    line('Flag pole prop', 'prop', 2, [[0.86, 0], [0.86, 0.52]], STEEL_D, 0.018),
    poly('Flag prop', 'prop', 2, [[0.86, 0.52], [1.02, 0.47], [0.86, 0.42]], p.accent),
    rect('Bench prop seat', 'prop', 2, -0.92, 0.14, 0.3, 0.035, 0.01, WOOD),
    line('Bench prop leg left', 'prop', 2, [[-0.88, 0.1], [-0.88, 0]], WOOD_D, 0.02),
    line('Bench prop leg right', 'prop', 2, [[-0.68, 0.1], [-0.68, 0]], WOOD_D, 0.02),
    dot('Yard ball prop', 3, 0.62, 0.05, 0.05, RED, 'prop'),
    line('Yard ball seam', 'seam', 3, arc(0.62, 0.05, 0.05, 0.05, 60, 300, 6), PAPER, 0.01),
  ],

  'hospital-heart': (p, v) => v === 1 ? [
    line('Heart highlight', 'highlight', 1, arc(0, 0.62, 0.24, 0.26, 100, 155, 6), '#f2a7a7', 0.028),
    ...rivets('Chestpiece rivet', 1, [[0.41, 0.4], [0.41, 0.28]], 0.011, STEEL_D),
    rect('Clipboard prop', 'prop', 2, -0.62, 0.34, 0.24, 0.34, 0.02, '#b07a45'),
    rect('Clipboard paper prop', 'prop', 2, -0.59, 0.31, 0.18, 0.27, 0.01, PAPER),
    rect('Clipboard clip prop', 'prop', 2, -0.54, 0.36, 0.08, 0.04, 0.01, STEEL),
    spark('Heart glint', 3, 0.4, 0.92, 0.034, p.highlight),
  ] : [
    ...[-0.5, -0.18, 0.18, 0.5].map((x, i) =>
      line(`Window mullion ${i + 1}`, 'seam', 1, [[x, 0.66], [x, 0.52]], PAPER, 0.01)),
    glassReflection('Door reflection', 1, -0.17, 0.06, 0.34, 0.28),
    line('Roof band seam', 'seam', 2, [[-0.76, 0.86], [0.76, 0.86]], '#1d5f6d', 0.011),
    ...plantPot('Entrance plant left', 2, -0.5, 0.9, '#b06a3b', LEAF),
    ...plantPot('Entrance plant right', 2, 0.5, 0.9, '#b06a3b', LEAF_D),
    ...(v === 2 ? [
      line('Ambulance wheel tread back', 'texture', 2, arc(-0.4, 0.11, 0.075, 0.075, 200, 340, 6), STEEL_D, 0.014),
      line('Ambulance wheel tread front', 'texture', 2, arc(0.36, 0.11, 0.075, 0.075, 200, 340, 6), STEEL_D, 0.014),
      spark('Beacon glint', 3, 0.38, 0.6, 0.034, '#f2a7a7'),
    ] : []),
  ],

  medicine: (p, v) => v === 2 ? [
    line('Blister foil seam', 'seam', 1, [[-0.5, 0.5], [0.24, 0.5]], STEEL, 0.011),
    ...rivets('Blister pill shine', 2, [[-0.36, 0.79], [-0.02, 0.56], [0.32, 0.33]], 0.02, '#ffffff'),
    dot('Loose tablet score', 1, 0.44, 0.42, 0.012, GOLD_D, 'texture'),
    line('Loose tablet score line', 'texture', 1, [[0.37, 0.42], [0.51, 0.42]], GOLD_D, 0.01),
  ] : v === 1 ? [
    line('Vial glass reflection', 'reflection', 1, [[-0.46, 0.58], [-0.46, 0.14]], '#ffffff', 0.024),
    ...rivets('Vial bubble', 2, [[-0.36, 0.3], [-0.22, 0.2], [-0.3, 0.12]], 0.014, '#dff2f7'),
    ...[0.76, 0.8].map((y, i) =>
      line(`Cap grip ${i + 1}`, 'texture', 1, [[-0.44, y], [-0.16, y]], '#37474f', 0.01)),
    dot('Syringe hub prop', 2, 0.42, 0.2, 0.03, RED, 'prop'),
  ] : [
    line('Bottle glass reflection', 'reflection', 1, [[-0.26, 0.72], [-0.26, 0.2]], '#f7c98a', 0.028),
    ...[0.86, 0.9, 0.94].map((y, i) =>
      line(`Cap grip ${i + 1}`, 'texture', 1, [[-0.26, y], [0.26, y]], STEEL, 0.01)),
    // Label stays blank: one accent band, no print.
    rect('Label accent band', 'texture', 2, -0.26, 0.66, 0.52, 0.045, 0.01, p.accent),
    line('Tablet score line', 'texture', 2, [[0.01, 0.08], [0.15, 0.08]], STEEL, 0.011),
    dot('Capsule prop', 2, -0.46, 0.06, 0.045, RED, 'prop'),
    ell('Capsule prop half', 'prop', 2, -0.435, 0.06, 0.022, 0.045, PAPER),
  ],

  'brain-mind': (p) => [
    line('Brain highlight', 'highlight', 1, arc(-0.05, 0.62, 0.34, 0.3, 100, 155, 6), '#fbd3dd', 0.028),
    ...rivets('Thought spark dot', 1, [[-0.5, 0.86], [-0.58, 0.72]], 0.02, p.highlight),
    spark('Brain glint', 3, 0.52, 0.98, 0.036, p.highlight),
    // Open book prop under the brain.
    poly('Book prop left', 'prop', 2, [[-0.34, 0.1], [0, 0.14], [0, 0.0], [-0.34, 0.0]], PAPER),
    poly('Book prop right', 'prop', 2, [[0, 0.14], [0.34, 0.1], [0.34, 0.0], [0, 0.0]], '#f2ead9'),
    line('Book prop spine', 'seam', 2, [[0, 0.14], [0, 0.0]], '#c9b995', 0.012),
  ],

  satellite: (p, v) => [
    ...rivets('Bus rivet', 1, [[-0.12, 0.88], [0.12, 0.88], [-0.12, 0.46], [0.12, 0.46]], 0.012, GOLD_D),
    line('Panel cell seam left', 'seam', 1, [[-0.62, 0.72], [-0.62, 0.44]], '#7fa8d8', 0.01),
    line('Panel cell seam right', 'seam', 1, [[0.62, 0.72], [0.62, 0.44]], '#7fa8d8', 0.01),
    line('Panel reflection left', 'reflection', 2, [[-0.8, 0.7], [-0.44, 0.46]], '#7fa8d8', 0.02),
    line('Panel reflection right', 'reflection', 2, [[0.44, 0.7], [0.8, 0.46]], '#7fa8d8', 0.02),
    ...(v === 1 ? [dot('Aperture glint', 2, -0.47, 0.68, 0.014, '#ffffff', 'highlight')] : []),
    ...starDots('Satellite star', 3, [[-0.86, 0.94], [0.84, 0.9], [0.7, 0.24]], p.highlight)
      .map((s) => ({ ...s, depth: 'under' as const })),
    spark('Beacon glint', 3, 0.2, 1.0, 0.032, '#f2a7a7'),
  ],

  train: (p) => [
    ...rivets('Body rivet row', 1,
      [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6].map((x) => [x, 0.3] as UV), 0.012, STEEL),
    line('Body seam', 'seam', 1, [[-0.72, 0.38], [0.72, 0.38]], shade(p.mid, 0.8), 0.011),
    glassReflection('Window reflection', 2, -0.5, 0.52, 0.2, 0.22),
    ...[-0.45, 0, 0.45].map((x, i) =>
      line(`Wheel tread ${i + 1}`, 'texture', 2, arc(x, 0.13, 0.09, 0.09, 200, 340, 6), STEEL_D, 0.014)),
    // Platform lamp + luggage props.
    ...lampProp('Platform lamp', 2, 0.88, 1.1, p.ink),
    rect('Luggage prop', 'prop', 2, -0.94, 0.2, 0.2, 0.2, 0.02, p.accentDark),
    line('Luggage prop strap', 'seam', 2, [[-0.84, 0.2], [-0.84, 0.0]], p.ink, 0.014),
  ],

  airplane: (p) => [
    ...rivets('Fuselage rivet row', 1,
      [-0.5, -0.26, -0.02, 0.22, 0.46].map((x) => [x, 0.44] as UV), 0.011, STEEL),
    line('Wing seam', 'seam', 1, [[-0.1, 0.42], [0.34, 0.24]], shade(p.mid, 0.85), 0.012),
    line('Tail seam', 'seam', 2, [[-0.62, 0.66], [-0.5, 0.52]], shade(RED, 0.8), 0.011),
    glassReflection('Cockpit reflection', 2, 0.52, 0.56, 0.16, 0.12),
    ...[-0.7, -0.45, -0.2].map((x, i) =>
      line(`Cloud tick ${i + 1}`, 'texture', 2, [[x, 0.14], [x + 0.16, 0.14]], '#dff2f7', 0.016, { depth: 'under' })),
    spark('Wing glint', 3, 0.42, 0.3, 0.032, p.highlight),
  ],

  'camera-media': (p) => [
    ...rivets('Body screw', 1, [[-0.52, 0.72], [0.52, 0.72], [-0.52, 0.24], [0.52, 0.24]], 0.013, STEEL),
    line('Lens ring seam', 'seam', 1, arc(0, 0.48, 0.24, 0.24, 200, 340, 8), STEEL_D, 0.013),
    poly('Lens reflection', 'reflection', 1,
      [[-0.13, 0.4], [-0.04, 0.6], [0.01, 0.6], [-0.08, 0.4]], '#bfe8f2'),
    ...rivets('Grip dot', 2, [[0.42, 0.6], [0.42, 0.5], [0.42, 0.4]], 0.012, '#37474f'),
    dot('Shutter shine', 2, 0.38, 0.82, 0.014, '#ffffff', 'highlight'),
    // Film strip prop at the foot (frames only, no print).
    rect('Film strip prop', 'prop', 2, -0.62, 0.12, 0.5, 0.12, 0.01, p.ink),
    ...[0, 1, 2].map((i) =>
      rect(`Film frame prop ${i + 1}`, 'prop', 2, -0.58 + i * 0.16, 0.1, 0.11, 0.08, 0.008, '#bfe3f2')),
    spark('Flash glint', 3, -0.44, 0.88, 0.04, p.highlight),
  ],
} satisfies Record<string, Recipe>);

/* ------------------------------------------------------------------ */
/* Recipes — set C (wide heroes; u may reach +/-0.98)                  */
/* ------------------------------------------------------------------ */

Object.assign(RECIPES, {
  'ocean-wave': (p) => [
    line('Crest foam seam', 'texture', 1, arc(0.05, 0.62, 0.5, 0.34, 40, 150, 9), '#dff2f7', 0.022),
    ...rivets('Foam dot', 1, [[-0.6, 0.34], [-0.3, 0.2], [0.62, 0.3], [0.3, 0.14]], 0.026, '#ffffff'),
    ...[-0.7, -0.2, 0.36].map((x, i) =>
      line(`Water tick ${i + 1}`, 'texture', 2, [[x, 0.07], [x + 0.2, 0.07]], '#7fc4d8', 0.015)),
    // Shell prop on the shore line.
    blob('Shell prop', 'prop', 2,
      [[0.72, 0.0], [0.74, 0.09], [0.84, 0.12], [0.9, 0.05], [0.88, 0.0]], '#f2c4b0'),
    line('Shell prop seam', 'seam', 3, [[0.81, 0.11], [0.81, 0.01]], '#d99a7a', 0.01),
    spark('Wave glint', 3, -0.52, 0.9, 0.036, p.highlight),
  ],

  'ship-boat': (p, v) => [
    ...rivets('Hull rivet row', 1,
      [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6].map((x) => [x, 0.3] as UV), 0.012, '#8f2b28'),
    line('Hull seam', 'seam', 1, [[-0.72, 0.24], [0.72, 0.24]], shade(RED, 0.75), 0.011),
    ...(v === 0 ? [glassReflection('Cabin window reflection', 2, -0.36, 0.44, 0.12, 0.12)] : []),
    ...[-0.8, -0.5, 0.5].map((x, i) =>
      line(`Wake tick ${i + 1}`, 'texture', 2, [[x, 0.06], [x + 0.18, 0.06]], '#dff2f7', 0.014)),
    // Life ring prop hung on the rail (segments only, no print).
    ell('Life ring prop', 'prop', 2, 0.62, 0.52, 0.085, 0.085, PAPER),
    ell('Life ring prop hole', 'prop', 2, 0.62, 0.52, 0.042, 0.042, p.sky),
    ...rivets('Life ring segment', 2, [[0.62, 0.6], [0.62, 0.44], [0.545, 0.52], [0.695, 0.52]], 0.02, RED),
    spark('Lantern glint', 3, 0.52, 0.92, 0.032, p.highlight),
  ],

  fish: (p, v) => {
    if (v === 2) {
      return [
        line('Puffer belly seam', 'seam', 1, arc(-0.05, 0.42, 0.3, 0.2, 200, 340, 7), '#d9a441', 0.012),
        dot('Puffer cheek', 1, -0.34, 0.52, 0.035, '#f2a7a7', 'texture'),
        dot('Puffer eye shine', 1, -0.325, 0.64, 0.013, '#ffffff', 'highlight'),
        ...seaweedProps(),
        ...rivets('Bubble dot', 2, [[0.5, 0.8], [0.62, 0.92]], 0.02, '#dff2f7'),
      ];
    }
    const shadeC = v === 1 ? '#5d7484' : '#d96a50';
    return [
      // Scale arcs seated on the body flank.
      ...[[-0.3, 0.62], [-0.05, 0.66], [0.2, 0.62], [-0.18, 0.44], [0.08, 0.44]].map(([x, y], i) =>
        line(`Scale arc ${i + 1}`, 'texture', 1, arc(x, y, 0.07, 0.07, 200, 340, 5), shadeC, 0.011)),
      line('Tail fin ray', 'texture', 2, [[-0.62, 0.5], [-0.84, 0.66]], shadeC, 0.012),
      line('Tail fin ray low', 'texture', 2, [[-0.62, 0.46], [-0.84, 0.32]], shadeC, 0.012),
      line('Dorsal fin ray', 'texture', 2, [[0.02, 0.78], [0.04, 0.9]], shadeC, 0.012),
      dot('Eye shine', 1, 0.615, 0.615, 0.011, '#ffffff', 'highlight'),
      ...seaweedProps(),
      // Small fry silhouette prop, lower left, behind the hero.
      blob('Fry prop', 'prop', 2,
        [[-0.88, 0.16], [-0.72, 0.22], [-0.58, 0.16], [-0.72, 0.1]], shade(p.mid, 1.2),
        { depth: 'under' }),
      poly('Fry prop tail', 'prop', 2,
        [[-0.86, 0.16], [-0.96, 0.22], [-0.96, 0.1]], shade(p.mid, 1.2), { depth: 'under' }),
    ];
  },

  elephant: (p, v) => [
    line('Ear seam', 'seam', 1, arc(-0.22, 0.66, 0.13, 0.18, 200, 340, 6), '#5d6c7a', 0.012),
    ...[[-0.1, 0.78], [0.14, 0.72], [0.34, 0.8]].map(([x, y], i) =>
      line(`Skin crease ${i + 1}`, 'texture', 1, arc(x, y, 0.09, 0.06, 210, 330, 5), '#71808f', 0.011)),
    dot('Eye shine', 1, -0.59, 0.73, 0.01, '#ffffff', 'highlight'),
    ...(v === 1 ? [...rivets('Blanket tassel', 2,
      [-0.06, 0.08, 0.22, 0.34].map((x) => [x, 0.48] as UV), 0.016, GOLD)] : []),
    grassTuft('Savanna grass left', 2, -0.86, 1.1, LEAF_D),
    grassTuft('Savanna grass right', 2, 0.86, 1, LEAF),
    ...rivets('Ground pebble', 3, [[-0.6, 0.025], [0.62, 0.02]], 0.024, '#b8ab96'),
  ],

  'cow-goat': (p, v) => {
    const goat = v !== 0;
    const out: S[] = [
      // Coat strokes seated on the body (body spans u -0.62..0.58, v 0.36..0.86).
      ...[[-0.5, 0.66], [-0.24, 0.74], [0.02, 0.64], [0.3, 0.7]].map(([x, y], i) =>
        line(`Coat stroke ${i + 1}`, 'texture', 1, [[x, y], [x + 0.07, y - 0.03]],
          goat ? '#cbbfa8' : '#d8cfbc', 0.014)),
      line('Ear inner seam', 'seam', 2, arc(0.5, 0.78, 0.07, 0.06, 200, 340, 5),
        goat ? '#a97c50' : '#5b4632', 0.011),
      dot('Eye shine', 1, 0.71, 0.81, 0.01, '#ffffff', 'highlight'),
      line('Hoof shine front', 'highlight', 2, [[0.46, 0.035], [0.52, 0.035]], '#8a7355', 0.01),
      line('Hoof shine back', 'highlight', 2, [[-0.4, 0.035], [-0.34, 0.035]], '#8a7355', 0.01),
      grassTuft('Pasture grass left', 2, -0.84, 1.1, LEAF),
      grassTuft('Pasture grass right', 2, -0.66, 0.85, LEAF_D),
      dot('Pasture flower', 3, -0.8, 0.13, 0.026, '#e8836b', 'prop'),
      dot('Pasture flower centre', 3, -0.8, 0.13, 0.011, GOLD, 'prop'),
    ];
    if (goat) {
      out.push(
        line('Beard stroke', 'texture', 2, [[0.8, 0.5], [0.81, 0.38]], '#a98a63', 0.012),
        line('Horn ridge', 'texture', 2, arc(0.56, 0.98, 0.12, 0.07, 40, 140, 5), '#8a7355', 0.011),
      );
    } else {
      out.push(
        dot('Bell shine', 1, 0.585, 0.435, 0.014, GOLD_L, 'highlight'),
        line('Bell seam', 'seam', 2, arc(0.6, 0.42, 0.05, 0.05, 200, 340, 5), GOLD_D, 0.01),
      );
    }
    // Feed bucket prop at the head side, clear of the muzzle (0.82,0.62).
    const bx = v === 2 ? 0.9 : 0.84;
    out.push(
      poly('Feed bucket prop', 'prop', 2,
        [[bx - 0.09, 0.16], [bx + 0.09, 0.16], [bx + 0.07, 0], [bx - 0.07, 0]], p.accentDark),
      line('Feed bucket handle', 'prop', 2, arc(bx, 0.16, 0.085, 0.07, 15, 165, 7), STEEL_D, 0.014),
      ell('Feed bucket fodder', 'prop', 2, bx, 0.165, 0.08, 0.028, '#a8c686'),
    );
    return out;
  },

  bird: (p, v) => {
    const eye: UV = v === 2 ? [-0.16, 0.76] : v === 1 ? [0.6, 0.64] : [0.4, 0.88];
    return [
      ...[[-0.2, 0.52], [0.02, 0.46], [0.22, 0.54]].map(([x, y], i) =>
        line(`Feather arc ${i + 1}`, 'texture', 1, arc(x, y, 0.09, 0.07, 200, 340, 5),
          shade(p.mid, 0.85), 0.011)),
      dot('Eye shine', 1, eye[0] + 0.012, eye[1] + 0.012, 0.01, '#ffffff', 'highlight'),
      // Branch + leaves prop under the bird, nest at the side.
      line('Branch prop', 'prop', 2, [[-0.9, 0.12], [0.9, 0.16]], WOOD_D, 0.045, { depth: 'under' }),
      blob('Branch leaves prop', 'prop', 2,
        [[-0.92, 0.14], [-0.88, 0.3], [-0.72, 0.34], [-0.68, 0.18]], LEAF, { depth: 'under' }),
      blob('Nest prop', 'prop', 2,
        [[0.62, 0.18], [0.66, 0.3], [0.86, 0.3], [0.9, 0.18], [0.76, 0.13]], '#a97c50'),
      ell('Nest egg prop', 'prop', 2, 0.76, 0.29, 0.045, 0.035, '#bfe3f2'),
      spark('Bird glint', 3, -0.62, 0.92, 0.034, p.highlight),
    ];
  },

  'farm-crop': (p) => [
    ...[-0.55, 0, 0.55].map((x, i) =>
      line(`Stalk seam ${i + 1}`, 'seam', 1, [[x + 0.03, 0.5], [x + 0.03, 0.12]], LEAF_D, 0.011)),
    ...[-0.8, -0.28, 0.28, 0.8].map((x, i) =>
      line(`Furrow tick ${i + 1}`, 'ground', 2, [[x, 0.045], [x + 0.16, 0.045]], shade(p.ground, 1.35), 0.016)),
    // Watering can prop at the field edge.
    poly('Watering can prop', 'prop', 2,
      [[0.72, 0.2], [0.9, 0.2], [0.9, 0.02], [0.72, 0.02]], '#2a7f8f'),
    line('Watering can spout', 'prop', 2, [[0.72, 0.14], [0.58, 0.24]], '#1d5f6d', 0.032),
    line('Watering can handle', 'prop', 2, arc(0.81, 0.2, 0.07, 0.06, 15, 165, 6), '#1d5f6d', 0.016),
    ...rivets('Water drop prop', 3, [[0.54, 0.18], [0.5, 0.1]], 0.014, '#7fc4d8'),
    grassTuft('Field grass', 3, -0.88, 0.9, LEAF),
  ],

  tractor: (p, v) => [
    ...rivets('Rear wheel bolt', 1, arc(-0.28, 0.3, 0.085, 0.085, 0, 300, 5), 0.016, STEEL_D),
    ...rivets('Front wheel bolt', 2, arc(0.58, 0.18, 0.05, 0.05, 0, 300, 5), 0.013, STEEL_D),
    line('Rear tyre tread', 'texture', 1, arc(-0.28, 0.3, 0.27, 0.27, 190, 350, 8), '#232b32', 0.02),
    line('Front tyre tread', 'texture', 2, arc(0.58, 0.18, 0.155, 0.155, 190, 350, 7), '#232b32', 0.016),
    ...(v !== 2 ? [glassReflection('Cab glass reflection', 1, -0.46, 0.58, 0.4, 0.34)] : []),
    line('Bonnet seam', 'seam', 2, [[0.24, 0.66], [0.64, 0.66]], shade(RED, 0.75), 0.012),
    dot('Headlight shine', 2, 0.61, 0.655, 0.013, '#ffffff', 'highlight'),
    ...[-0.7, -0.2, 0.34].map((x, i) =>
      line(`Ground furrow ${i + 1}`, 'ground', 2, [[x, 0.03], [x + 0.2, 0.03]], shade(p.ground, 1.3), 0.014)),
    grassTuft('Field grass', 3, 0.9, 0.9, LEAF),
  ],

  'village-home': (p, v) => houseDetail(p, v, false),
  'family-home': (p, v) => houseDetail(p, v, true),

  'city-towers': (p) => [
    ...[-0.63, -0.05, 0.58].map((x, i) =>
      line(`Tower seam ${i + 1}`, 'seam', 1, [[x, 0.6], [x, 0.16]], '#63798a', 0.011)),
    glassReflection('Tower window reflection', 2, -0.2, 0.74, 0.1, 0.12),
    ...lampProp('Street lamp left', 2, -0.94, 1.15, p.ink),
    ...lampProp('Street lamp right', 2, 0.94, 1.15, p.ink),
    ...[-0.7, -0.24, 0.24, 0.7].map((x, i) =>
      line(`Street dash ${i + 1}`, 'ground', 2, [[x, 0.035], [x + 0.18, 0.035]], PAPER, 0.016)),
    ...rivets('Roof rivet', 3, [[-0.8, 0.8], [0.8, 0.68]], 0.013, STEEL),
  ],

  'car-road': (p, v) => [
    ...(v === 0 ? [
      line('Car door seam', 'seam', 1, [[0.08, 0.56], [0.08, 0.3], [0.36, 0.3]], shade(RED, 0.7), 0.012),
      glassReflection('Car window reflection', 1, -0.1, 0.58, 0.24, 0.18),
      line('Car handle highlight', 'highlight', 1, [[0.21, 0.515], [0.29, 0.515]], '#f2a7a7', 0.01),
      ...rivets('Wheel bolt rear', 2, arc(-0.52, 0.18, 0.06, 0.06, 0, 300, 5), 0.013, STEEL_D),
      ...rivets('Wheel bolt front', 2, arc(0.52, 0.18, 0.06, 0.06, 0, 300, 5), 0.013, STEEL_D),
    ] : v === 1 ? [
      ...rivets('Bus rivet row', 1, [-0.7, -0.35, 0, 0.35, 0.7].map((x) => [x, 0.34] as UV), 0.012, '#a86a1c'),
      glassReflection('Bus window reflection', 2, -0.72, 0.6, 0.26, 0.24),
    ] : [
      line('Cargo box seam', 'seam', 1, [[-0.9, 0.64], [0.1, 0.64]], '#c9b995', 0.012),
      ...rivets('Cargo rivet', 1, [[-0.84, 0.88], [0.04, 0.88], [-0.84, 0.4], [0.04, 0.4]], 0.013, STEEL_D),
    ]),
    dot('Headlight shine', 1, 0.71, 0.46, 0.013, '#ffffff', 'highlight'),
    // Traffic cone prop on the road.
    poly('Traffic cone prop', 'prop', 2, [[-0.94, 0.22], [-0.86, 0.22], [-0.82, 0.0], [-0.98, 0.0]], '#f07f2e'),
    rect('Traffic cone band', 'prop', 2, -0.945, 0.13, 0.09, 0.04, 0.008, PAPER),
  ],

  'food-plate': (p, v) => [
    line('Plate rim seam', 'seam', 1, arc(0, 0.17, 0.78, 0.2, 205, 335, 9), '#d8cfbc', 0.013),
    ...(v === 1 ? [
      line('Cloche reflection', 'reflection', 1, arc(-0.08, 0.42, 0.4, 0.34, 100, 150, 6), '#eaf2f5', 0.028),
      dot('Cloche handle shine', 2, -0.02, 0.88, 0.016, STEEL, 'highlight'),
    ] : [
      ...rivets('Garnish dot', 1, [[-0.3, 0.3], [0.12, 0.36], [0.52, 0.28]], 0.02, LEAF),
    ]),
    // Steam curls + cutlery props, label-free.
    line('Steam curl left', 'texture', 1, [[-0.24, 0.62], [-0.28, 0.74], [-0.22, 0.86]], STEEL, 0.016),
    line('Steam curl right', 'texture', 2, [[0.2, 0.62], [0.16, 0.74], [0.22, 0.86]], STEEL, 0.016),
    line('Fork prop', 'prop', 2, [[-0.92, 0.02], [-0.88, 0.3]], STEEL_D, 0.024),
    ...[-0.915, -0.885, -0.855].map((x, i) =>
      line(`Fork tine ${i + 1}`, 'prop', 2, [[x, 0.3], [x + 0.01, 0.4]], STEEL_D, 0.012)),
    spark('Plate glint', 3, 0.78, 0.5, 0.032, p.highlight),
  ],

  'water-drop': (p, v) => [
    line('Drop rim reflection', 'reflection', 1, arc(0, 0.52, 0.3, 0.4, 100, 150, 6), '#dff2f7', 0.026),
    ...rivets('Drop bubble', 1, [[0.14, 0.4], [-0.08, 0.3]], 0.022, '#bfe6f2'),
    ...(v === 2 ? [
      ...rivets('Tap rivet', 2, [[-0.58, 0.96], [0.02, 0.88]], 0.013, STEEL_D),
      line('Tap pipe seam', 'seam', 2, [[-0.55, 0.9], [-0.55, 0.3]], STEEL_D, 0.011),
    ] : []),
    ell('Ripple seam', 'texture', 2, 0, 0.08, 0.62, 0.09, 'none',
      { stroke: '#bfe6f2', strokeWidth: 0.013 }),
    dot('Side droplet prop', 2, -0.72, 0.3, 0.04, '#7fc4d8', 'prop'),
    // Leaf prop floating on the ripple.
    blob('Leaf prop', 'prop', 2,
      [[0.52, 0.06], [0.62, 0.16], [0.76, 0.14], [0.7, 0.04], [0.58, 0.02]], LEAF),
    line('Leaf prop vein', 'seam', 3, [[0.54, 0.05], [0.72, 0.12]], LEAF_D, 0.01),
    spark('Drop glint', 3, -0.42, 0.92, 0.034, p.highlight),
  ],

  'fire-flame': (p, v) => [
    line('Flame core seam', 'texture', 1, arc(0, 0.42, 0.16, 0.3, 60, 120, 6), '#ffd23f', 0.016),
    ...rivets('Ember dot', 1, [[-0.4, 0.16], [0.36, 0.2], [-0.18, 0.1]], 0.02, '#f07f2e'),
    ...(v === 1 ? [
      line('Candle wax drip', 'texture', 2, [[-0.1, 0.52], [-0.1, 0.38]], '#e3d3b4', 0.026),
      line('Candle wax drip two', 'texture', 3, [[0.08, 0.52], [0.08, 0.42]], '#e3d3b4', 0.02),
    ] : [
      line('Log seam left', 'seam', 2, [[-0.56, 0.14], [-0.2, 0.08]], WOOD_D, 0.012),
      line('Log seam right', 'seam', 2, [[0.56, 0.14], [0.2, 0.08]], WOOD_D, 0.012),
    ]),
    // Kettle prop beside the fire / candle.
    blob('Kettle prop', 'prop', 2,
      [[0.66, 0.02], [0.64, 0.16], [0.74, 0.24], [0.88, 0.22], [0.92, 0.1], [0.9, 0.02]], STEEL_D),
    line('Kettle prop handle', 'prop', 2, arc(0.78, 0.22, 0.09, 0.08, 15, 165, 6), p.ink, 0.016),
    spark('Flame glint', 3, 0.34, 0.88, 0.034, p.highlight),
  ],

  'storm-rain': (p) => [
    line('Cloud belly seam', 'seam', 1, arc(0, 0.72, 0.55, 0.16, 205, 335, 8), shade(p.mid, 0.8), 0.014),
    ...[-0.62, -0.3, 0.05, 0.4, 0.68].map((x, i) =>
      line(`Rain streak ${i + 1}`, 'texture', 1, [[x, 0.42], [x - 0.05, 0.28]], '#7fc4d8', 0.015)),
    ell('Puddle ripple prop', 'prop', 2, -0.5, 0.05, 0.2, 0.04, 'none',
      { stroke: '#7fc4d8', strokeWidth: 0.014 }),
    ell('Puddle ripple prop two', 'prop', 2, 0.48, 0.04, 0.24, 0.045, 'none',
      { stroke: '#a8d8e8', strokeWidth: 0.014 }),
    // Umbrella prop leaning at the edge.
    blob('Umbrella prop', 'prop', 2,
      [[0.68, 0.34], [0.74, 0.48], [0.88, 0.52], [0.98, 0.4], [0.96, 0.32], [0.82, 0.36]], RED),
    line('Umbrella prop shaft', 'prop', 2, [[0.83, 0.38], [0.8, 0.02]], WOOD_D, 0.018),
  ],

  'sun-heat': (p) => [
    line('Sun rim reflection', 'reflection', 1, arc(0, 0.56, 0.34, 0.34, 100, 155, 6), '#fff3c4', 0.03),
    ...rivets('Sun spot', 1, [[-0.16, 0.66], [0.2, 0.46]], 0.032, '#f0a13c'),
    ...[-0.72, 0.72].map((x, i) =>
      line(`Heat shimmer ${i + 1}`, 'texture', 2,
        [[x, 0.1], [x + 0.04, 0.2], [x, 0.3], [x + 0.04, 0.4]], '#f0bd8e', 0.015)),
    grassTuft('Dry grass left', 2, -0.88, 1, '#c9a24b'),
    grassTuft('Dry grass right', 2, 0.88, 0.9, '#d9b45e'),
    spark('Sun glint', 3, 0.5, 0.98, 0.04, p.highlight),
  ],

  'child-play': (p, v) => {
    // Child centre per variant: ball (-0.28,0.78), kite (-0.3,0.66), swing (0,0.72).
    const [hx, hy, hip] = v === 1 ? [-0.3, 0.66, 0.34] : v === 2 ? [0, 0.72, 0.44] : [-0.28, 0.78, 0.46];
    return [
      line('Shirt seam', 'seam', 1, arc(hx, hip + 0.1, 0.12, 0.07, 205, 335, 6), '#c2521f', 0.011),
      ...rivets('Shirt button', 1, [[hx, hy - 0.24], [hx, hy - 0.32]], 0.013, PAPER),
      dot('Eye shine', 2, hx + 0.068, hy + 0.008, 0.008, '#ffffff', 'highlight'),
      ...(v === 0 ? [
        line('Ball seam', 'seam', 2, arc(0.34, 0.17, 0.15, 0.15, 200, 340, 7), STEEL, 0.012),
      ] : v === 2 ? [
        ...rivets('Swing rope knot', 2, [[-0.2, 0.46], [0.2, 0.46]], 0.018, WOOD_D),
        grassTuft('Play grass', 3, -0.88, 0.9, LEAF),
      ] : [
        ...rivets('Kite tail bow shine', 3, [[0.47, 0.47], [0.47, 0.33]], 0.012, PAPER),
      ]),
      grassTuft('Play grass left', 2, -0.92, 0.9, LEAF),
      grassTuft('Play grass right', 2, 0.92, 0.85, LEAF_D),
      spark('Play glint', 3, -0.84, 0.62, 0.032, p.highlight),
    ];
  },
} satisfies Record<string, Recipe>);

function seaweedProps(): S[] {
  const weed = (name: string, u: number, hgt: number, fill: string): S =>
    blob(name, 'prop', 2, [
      [u - 0.045, 0], [u - 0.07, hgt * 0.4], [u - 0.02, hgt * 0.7], [u + 0.01, hgt],
      [u + 0.05, hgt * 0.6], [u + 0.045, hgt * 0.3], [u + 0.05, 0],
    ], fill, { depth: 'under' });
  return [
    weed('Seaweed prop left', -0.84, 0.34, LEAF_D),
    weed('Seaweed prop right', 0.86, 0.28, LEAF),
    ...rivets('Sand pebble', 3, [[-0.6, 0.03], [0.62, 0.025]], 0.024, '#d8c3a0'),
  ];
}

/** House detail shared by village-home / family-home (walls to u +/-0.62). */
function houseDetail(p: Pal, v: number, family: boolean): S[] {
  const wallHalf = family ? 0.62 : 0.56;
  const out: S[] = [
    line('Roof seam left', 'seam', 1,
      [[-wallHalf - 0.08, family ? 0.7 : 0.66], [-0.04, family ? 0.98 : 0.94]],
      family ? '#a84a34' : '#a9823a', 0.013),
    line('Roof seam right', 'seam', 2,
      [[wallHalf + 0.08, family ? 0.7 : 0.66], [0.04, family ? 0.98 : 0.94]],
      family ? '#a84a34' : '#a9823a', 0.013),
    glassReflection('Window reflection', 1, family ? -0.5 : -0.44, 0.32, 0.2, 0.2),
    ...rivets('Door hinge', 1, [[-0.1, 0.42], [-0.1, 0.2]], 0.012, STEEL_D),
    // Stepping stones on the yard path + flower pots flanking the door.
    ...[[0, 0.09, 0.13], [-0.03, 0.035, 0.16]].map(([x, y, r], i) =>
      ell(`Stepping stone ${i + 1}`, 'ground', 2, x, y, r, 0.028, '#c9b995')),
    ...plantPot('Door plant left', 2, -0.3, 0.85, '#b06a3b', LEAF),
    ...plantPot('Door plant right', 2, 0.3, 0.85, '#b06a3b', LEAF_D),
    // Hanging lantern beside the door.
    line('Lantern cord', 'prop', 2, [[0.24, 0.58], [0.24, 0.5]], STEEL_D, 0.012),
    dot('Lantern prop', 2, 0.24, 0.45, 0.042, '#f4c95d', 'prop'),
    dot('Lantern prop shine', 3, 0.228, 0.462, 0.013, '#fff3cf', 'highlight'),
  ];
  if (family) {
    out.push(
      rect('Mailbox prop', 'prop', 2, 0.82, 0.34, 0.18, 0.13, 0.04, p.accentDark),
      line('Mailbox prop post', 'prop', 2, [[0.91, 0.21], [0.91, 0]], WOOD_D, 0.026),
      rect('Mailbox flag prop', 'prop', 3, 0.97, 0.4, 0.035, 0.09, 0.01, RED),
    );
  } else if (v !== 2) {
    out.push(
      line('Fence rail prop', 'prop', 2, [[-0.98, 0.26], [-0.7, 0.26]], WOOD, 0.03),
      ...[-0.95, -0.82, -0.7].map((x, i) =>
        rect(`Fence post prop ${i + 1}`, 'prop', 2, x, 0.34, 0.045, 0.34, 0.01, '#a97c50')),
    );
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Registry, aliases, public API                                       */
/* ------------------------------------------------------------------ */

/** Every hero family with a curated detail recipe (sets A + B + C). */
export const HERO_DETAIL_FAMILIES: readonly string[] = Object.keys(RECIPES).sort();

/** Friendly names callers may use instead of the exact hero id. */
export const HERO_DETAIL_ALIASES: Readonly<Record<string, string>> = {
  house: 'village-home', home: 'family-home', hut: 'village-home',
  phone: 'smartphone', mobile: 'smartphone',
  chart: 'chart-growth', graph: 'chart-growth',
  money: 'money-coins', coins: 'money-coins',
  cow: 'cow-goat', goat: 'cow-goat',
  car: 'car-road', city: 'city-towers', farm: 'farm-crop',
  wave: 'ocean-wave', sea: 'ocean-wave', ship: 'ship-boat', boat: 'ship-boat',
  sun: 'sun-heat', rain: 'storm-rain', storm: 'storm-rain',
  fire: 'fire-flame', water: 'water-drop', food: 'food-plate',
  book: 'book-education', bulb: 'lightbulb-idea', idea: 'lightbulb-idea',
  robot: 'robot-ai', camera: 'camera-media', heart: 'hospital-heart',
  brain: 'brain-mind', clock: 'clock-time', lock: 'key-lock', key: 'key-lock',
  globe: 'map-globe', map: 'map-globe', briefcase: 'briefcase-office',
  scales: 'justice-scales', justice: 'justice-scales',
  soldier: 'soldier-shield', shield: 'soldier-shield',
  monument: 'monument-history', worker: 'worker-tools',
  child: 'child-play', plane: 'airplane',
};

/** Resolve a family id or alias to a recipe id, or null when unknown. */
export function resolveHeroDetailFamily(family: string): string | null {
  const key = family.trim().toLowerCase();
  if (RECIPES[key]) return key;
  return HERO_DETAIL_ALIASES[key] ?? null;
}

const TIER_CAP: Record<HeroDetailDensity, number> = { light: 1, standard: 2, rich: 3 };

/**
 * Extra detail shapes for a hero family, in hero-local units.
 * Unknown families return [] — the caller keeps the hero alone rather
 * than inventing clutter. Deterministic: same inputs, same shapes.
 */
export function enrichHero(
  family: string,
  palette?: HeroDetailPalette,
  options?: HeroDetailOptions,
): HeroDetailShape[] {
  const id = resolveHeroDetailFamily(family);
  if (!id) return [];
  const variant = ((Math.round(options?.variant ?? 0) % 3) + 3) % 3;
  const cap = TIER_CAP[options?.density ?? 'standard'] ?? 2;
  return RECIPES[id](resolvePalette(palette), variant)
    .filter((s) => s.tier <= cap);
}

/* ------------------------------------------------------------------ */
/* Descriptor -> VectorPath conversion                                 */
/* ------------------------------------------------------------------ */

/**
 * Set-B heroes shrink uniformly via geo(d, cx, baseY, h, widthUnits)
 * when the frame is narrow; replicating that scale here keeps
 * overlays seated on the hero in 9:16 as well as 16:9. Sets A and C
 * never shrink (widthUnits 0). Values read from sentenceHeroesB.ts.
 */
const GEO_WIDTH: Record<string, (v: number) => number> = {
  rocket: (v) => (v === 1 ? 1.0 : 0.92),
  planet: (v) => (v === 0 ? 1.62 : 1.3),
  telescope: () => 1.3,
  microscope: (v) => (v === 2 ? 1.15 : 0.95),
  dna: (v) => (v === 2 ? 1.15 : 0.95),
  'robot-ai': () => 1.15,
  smartphone: (v) => (v === 2 ? 1.2 : 0.72),
  computer: (v) => (v === 2 ? 1.7 : 1.45),
  'lightbulb-idea': () => 1.05,
  'book-education': () => 1.4,
  school: () => 1.65,
  'hospital-heart': (v) => (v === 1 ? 1.25 : 1.6),
  medicine: () => 1.15,
  'brain-mind': () => 1.3,
  satellite: () => 1.75,
  train: (v) => (v === 1 ? 1.15 : 1.85),
  airplane: (v) => (v === 1 ? 1.6 : 1.85),
  'camera-media': () => 1.4,
};
/** lightbulb-idea is authored at h * 0.86. */
const GEO_HEIGHT: Record<string, number> = { 'lightbulb-idea': 0.86 };

/**
 * Convert enrichHero descriptors to VectorPaths for the hero box
 * (cx, baseY, h), split into shapes that belong behind the hero
 * (`under`) and over it (`over`).
 */
export function heroDetailPaths(
  d: D, cx: number, baseY: number, h: number,
  family: string, palette?: HeroDetailPalette, options?: HeroDetailOptions,
): { under: VectorPath[]; over: VectorPath[] } {
  const id = resolveHeroDetailFamily(family);
  const shapes = enrichHero(family, palette, options);
  const variant = ((Math.round(options?.variant ?? 0) % 3) + 3) % 3;
  const hh = h * (id ? GEO_HEIGHT[id] ?? 1 : 1);
  const widthUnits = id ? GEO_WIDTH[id]?.(variant) ?? 0 : 0;
  const wUnit = (hh * d.H) / d.W;
  const avail = Math.max(0.2, 2 * Math.min(cx, 1 - cx) - 0.04);
  const scale = widthUnits > 0 ? Math.min(1, avail / (widthUnits * wUnit)) : 1;
  const eh = hh * scale, ew = wUnit * scale;
  const X = (u: number) => cx + u * ew;
  const Y = (v: number) => baseY - v * eh;
  const R = (r: number) => (r * eh * d.H) / d.S;
  const pts = (a: UV[]): Pt[] => a.map(([u, v]) => [X(u), Y(v)]);

  const under: VectorPath[] = [], over: VectorPath[] = [];
  for (const s of shapes) {
    let path: VectorPath;
    switch (s.kind) {
      case 'ellipse':
        path = d.ellipse(s.name, X(s.u), Y(s.v), R(s.ru), R(s.rv), s.fill,
          s.stroke ?? 'none', R(s.strokeWidth ?? 0));
        break;
      case 'rect':
        path = d.rect(s.name, X(s.u), Y(s.v), s.w * ew, s.h * eh, s.r * ew, s.fill);
        break;
      case 'poly':
        path = d.poly(s.name, pts(s.points), s.fill);
        break;
      case 'blob':
        path = d.blob(s.name, pts(s.points), s.fill);
        break;
      case 'line':
        path = d.line(s.name, pts(s.points), s.stroke, R(s.width));
        break;
      case 'sparkle':
        path = d.sparkle(s.name, X(s.u), Y(s.v), R(s.r), s.fill);
        break;
    }
    (s.depth === 'under' ? under : over).push(path);
  }
  return { under, over };
}
