import type { VectorNode, VectorPath } from './vectorForge';
import type { ScenePalette } from './vectorShapeLanguage';

/**
 * Vector Forge scene depth (2026-12-22 development).
 *
 * A designed layered background, drawn the way a human illustrator draws
 * one in Adobe Illustrator — not broad flat bands stacked by a machine:
 *
 * - Sky is three atmospheric VALUE STEPS, but no step is a stripe. The
 *   deep sky fills the frame, the mid-air step enters as one large shape
 *   whose top edge is a long asymmetric sweep (it falls, saddles, then
 *   climbs toward the light), and the lightest step is a soft arch of
 *   horizon glow rising behind the ridge, offset toward the subject.
 *   The visible mid step is the crescent between sweep and arch.
 * - The distant ridge is a designed silhouette: authored shoulders and
 *   peaks at irregular stations, paled toward the sky colour (aerial
 *   perspective), with an intentional dip at the focal point so the
 *   subject's head reads against glow, not against a busy ridge line.
 * - The mid hill carries a tree-line of scalloped crowns in a varied
 *   rhythm (wide/narrow, tall/short, never a repeating stamp). Crowns
 *   shrink into a clearing at the focal dip, the way an illustrator
 *   quiets detail behind the subject.
 * - The near ground is one deliberate contour: a high foreground
 *   shoulder on one side, a shallow bowl exactly where the subject
 *   sits, and a lower rise on the other side. Asymmetry is composed,
 *   not randomised. A low foreground ground-shadow sweep frames the
 *   bottom corners without ever crossing the subject's feet.
 *
 * Every contour is a handful of placed anchors with tangent-continuous
 * handles, inside the 48-node path budget, on the 1000x1000 canvas.
 * Deterministic: `variant`/`seed` only choose between hand-authored
 * rhythm tables (and an optional mirror); nothing is jittered.
 * Flat 2D only: solid fills, no gradients, no text.
 */

/** The palette fields scene depth needs; a ScenePalette satisfies this. */
export type SceneDepthPalette = Pick<
  ScenePalette, 'skyTop' | 'skyGlow' | 'hillFar' | 'hillNear' | 'ground' | 'groundDeep'>;

export interface SceneDepthOptions {
  /** Where the subject sits, x in canvas units. Default 560 (just right
   *  of centre, so the heavier land mass can frame from the left). */
  focalX?: number;
  /** Ridge baseline y. Default 620. Clamped to 520..660 so the ground
   *  bowl always stays above the foreground sweep. */
  horizonY?: number;
  /** Hand-authored rhythm table, 0..2. Default 0. */
  variant?: number;
  /** Mirror the authored asymmetry (the focal dip stays at focalX). */
  flip?: boolean;
  /** Deterministic selector: seed picks variant (seed mod 3) and mirror,
   *  unless variant/flip are given explicitly. */
  seed?: number;
  /** Include the low foreground ground-shadow sweep. Default true. */
  includeForeground?: boolean;
}

export const SCENE_DEPTH_LAYER_NAMES = [
  'sky', 'sky-mid-air', 'sky-horizon-glow',
  'distant-ridge', 'mid-hill-treeline', 'near-ground', 'foreground-ground',
] as const;

/* ---------------- colour: flat value steps ---------------- */

const HEX = /^#[\da-f]{6}$/i;
const rgb = (hex: string): [number, number, number] => {
  if (!HEX.test(hex)) throw new Error(`Scene depth needs #rrggbb colours, got "${hex}".`);
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
};

/** Mix two flat colours; t=0 is a, t=1 is b. */
export function mixSceneColour(a: string, b: string, t: number): string {
  const ca = rgb(a), cb = rgb(b), k = Math.max(0, Math.min(1, t));
  return '#' + ca.map((v, i) =>
    Math.round(v + (cb[i] - v) * k).toString(16).padStart(2, '0')).join('');
}

/** Relative luminance (0..1) — the "value" in a value step. */
export function sceneColourLuminance(hex: string): number {
  const [r, g, b] = rgb(hex).map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The sky's three flat value steps, deepest first: sky top, mid air
 * (45% toward the glow), horizon glow. In every graded scene palette
 * the glow is the lighter colour, so value rises toward the horizon.
 */
export function skyValueSteps(palette: SceneDepthPalette): [string, string, string] {
  return [palette.skyTop.toLowerCase(),
    mixSceneColour(palette.skyTop, palette.skyGlow, 0.45),
    palette.skyGlow.toLowerCase()];
}

/* ---------------- authored rhythm tables ----------------
 * Stations are [u, rise] pairs: u across the canvas, rise = how far the
 * contour climbs above its layer baseline. Spacing and heights are
 * deliberately irregular — long shoulder, short saddle, tall peak —
 * the rhythm a person places anchors in, never an even sine. */

type Stations = readonly (readonly [number, number])[];

const RIDGE_PROFILES: Stations[] = [
  [[0, 86], [0.11, 128], [0.24, 104], [0.36, 142], [0.47, 96], [0.58, 118], [0.70, 82], [0.82, 108], [0.92, 74], [1, 92]],
  [[0, 150], [0.14, 168], [0.27, 122], [0.39, 138], [0.52, 92], [0.64, 104], [0.76, 70], [0.88, 88], [1, 64]],
  [[0, 70], [0.12, 96], [0.25, 158], [0.37, 104], [0.50, 84], [0.63, 126], [0.75, 150], [0.87, 98], [1, 78]],
];
const MID_HILL_PROFILES: Stations[] = [
  [[0, 118], [0.16, 96], [0.32, 74], [0.48, 44], [0.62, 52], [0.78, 84], [1, 102]],
  [[0, 132], [0.18, 104], [0.34, 66], [0.50, 42], [0.66, 58], [0.84, 78], [1, 88]],
  [[0, 96], [0.15, 78], [0.30, 58], [0.46, 40], [0.60, 66], [0.76, 104], [0.90, 92], [1, 110]],
];
const GROUND_PROFILES: Stations[] = [
  [[0, 134], [0.13, 108], [0.27, 76], [0.40, 48], [0.52, 34], [0.66, 44], [0.80, 78], [0.91, 92], [1, 84]],
  [[0, 148], [0.15, 112], [0.30, 70], [0.44, 42], [0.58, 36], [0.72, 62], [0.86, 84], [1, 76]],
  [[0, 104], [0.14, 84], [0.28, 56], [0.42, 36], [0.55, 40], [0.68, 74], [0.82, 112], [0.93, 96], [1, 108]],
];
/** Mid-air sweep: [u, drop below horizonY of the shape's top edge].
 *  Falls, saddles, then climbs toward the light side — a diagonal
 *  gesture across the sky, never a horizontal band edge. */
const SKY_SWEEPS: Stations[] = [
  [[0, 338], [0.18, 306], [0.36, 356], [0.55, 332], [0.74, 404], [0.88, 396], [1, 462]],
  [[0, 330], [0.16, 366], [0.33, 338], [0.52, 384], [0.69, 362], [0.85, 428], [1, 456]],
  [[0, 318], [0.20, 360], [0.38, 332], [0.56, 380], [0.72, 352], [0.87, 410], [1, 452]],
];
/** Foreground shadow depth above the bottom edge, per station. */
const FOREGROUND_PROFILES: Stations[] = [
  [[0, 118], [0.18, 74], [0.38, 52], [0.56, 44], [0.74, 58], [0.89, 84], [1, 104]],
  [[0, 96], [0.20, 66], [0.40, 48], [0.58, 42], [0.76, 64], [0.90, 92], [1, 112]],
  [[0, 126], [0.16, 82], [0.36, 56], [0.54, 46], [0.72, 52], [0.88, 78], [1, 98]],
];
/** Tree-line crown rhythm: paired widths/heights, wide-short alternating
 *  with narrow-tall so the line breathes instead of stamping. */
const CROWN_WIDTHS = [86, 58, 104, 66, 78, 52, 96, 62, 88, 56, 102, 70];
const CROWN_HEIGHTS = [30, 20, 36, 22, 27, 17, 33, 21, 29, 19, 34, 24];

/* ---------------- resolved composition ---------------- */

interface Resolved {
  focalX: number; horizonY: number; variant: number; flip: boolean;
  includeForeground: boolean;
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
function resolve(options: SceneDepthOptions = {}): Resolved {
  const seed = options.seed === undefined ? undefined : Math.abs(Math.floor(options.seed));
  return {
    focalX: clamp(options.focalX ?? 560, 240, 760),
    horizonY: clamp(options.horizonY ?? 620, 520, 660),
    variant: ((options.variant ?? (seed === undefined ? 0 : seed % 3)) % 3 + 3) % 3,
    flip: options.flip ?? (seed !== undefined && Math.floor(seed / 3) % 2 === 1),
    includeForeground: options.includeForeground ?? true,
  };
}

/** Smoothstep interpolation through authored stations. */
function profileAt(stations: Stations, u: number): number {
  if (u <= stations[0][0]) return stations[0][1];
  for (let i = 1; i < stations.length; i++) {
    if (u <= stations[i][0]) {
      const [u0, v0] = stations[i - 1], [u1, v1] = stations[i];
      const t = (u - u0) / (u1 - u0), s = t * t * (3 - 2 * t);
      return v0 + (v1 - v0) * s;
    }
  }
  return stations[stations.length - 1][1];
}
const authored = (stations: Stations, o: Resolved, u: number) =>
  profileAt(stations, o.flip ? 1 - u : u);
/** The intentional focal dip: a soft lowering centred on the subject. */
const dip = (x: number, o: Resolved, depth: number, width: number) =>
  depth * Math.exp(-(((x - o.focalX) / width) ** 2));

/* Contour heights (y) per layer, shared by builders and the focal point. */
const ridgeY = (o: Resolved, x: number) =>
  o.horizonY + 18 - authored(RIDGE_PROFILES[o.variant], o, x / 1000) + dip(x, o, 55, 150);
const midHillBaseY = (o: Resolved, x: number) =>
  o.horizonY + 128 - authored(MID_HILL_PROFILES[o.variant], o, x / 1000) + dip(x, o, 34, 175);
const groundY = (o: Resolved, x: number) =>
  o.horizonY + 238 - authored(GROUND_PROFILES[o.variant], o, x / 1000) + dip(x, o, 34, 210);

/** Where the subject sits: the bottom of the near-ground bowl. Place the
 *  subject's feet/contact point here and the layers frame it. */
export function sceneDepthFocalPoint(options: SceneDepthOptions = {}): { x: number; y: number } {
  const o = resolve(options);
  return { x: o.focalX, y: Math.round(groundY(o, o.focalX) * 100) / 100 };
}

/* ---------------- node construction ---------------- */

type Pt = [number, number];
const r2 = (v: number) => Math.round(clamp(v, 0, 1000) * 100) / 100;
const pt = (p: Pt): Pt => [r2(p[0]), r2(p[1])];

/**
 * A landform/sky silhouette: the authored top contour (tangent-continuous
 * handles from neighbouring anchors, Catmull-Rom style) closed along the
 * canvas sides and bottom with corner anchors, so the only straight
 * edges are the frame itself — no interior stripe edges.
 */
function silhouetteNodes(top: Pt[], tension = 0.9): VectorNode[] {
  const nodes: VectorNode[] = top.map(([x, y], i) => {
    const prev = top[Math.max(0, i - 1)], next = top[Math.min(top.length - 1, i + 1)];
    const k = tension / 6;
    return {
      x: r2(x), y: r2(y),
      in: i === 0 ? pt([x, y + 90]) : pt([x - (next[0] - prev[0]) * k, y - (next[1] - prev[1]) * k]),
      out: i === top.length - 1 ? pt([x, y + 90])
        : pt([x + (next[0] - prev[0]) * k, y + (next[1] - prev[1]) * k]),
    };
  });
  nodes.push(
    { x: 1000, y: 1000, in: [1000, 920], out: [920, 1000] },
    { x: 0, y: 1000, in: [80, 1000], out: [0, 920] },
  );
  return nodes;
}

/** Top-contour anchors at the authored stations, plus one exactly at the
 *  focal x so the dip is a placed anchor, not an accident of sampling. */
function contourPoints(o: Resolved, stations: Stations, yAt: (x: number) => number): Pt[] {
  const focalU = o.focalX / 1000;
  // The focal anchor always replaces any station too close to it, so the
  // dip is placed exactly and anchors never crowd.
  const us = stations.map(([u]) => o.flip ? 1 - u : u)
    .filter(u => Math.abs(u - focalU) >= 0.035);
  us.push(focalU);
  return us.sort((a, b) => a - b).map(u => [u * 1000, yAt(u * 1000)] as Pt);
}

const makePath = (name: string, nodes: VectorNode[], fill: string): VectorPath => {
  rgb(fill); // every builder rejects a non-#rrggbb palette colour
  return { name, nodes, closed: true, fill: fill.toLowerCase(), stroke: 'none', width: 0 };
};

/* ---------------- sky: value steps as designed shapes ---------------- */

export function skyDepthPaths(palette: SceneDepthPalette, options: SceneDepthOptions = {}): VectorPath[] {
  const o = resolve(options);
  const [deep, mid, glow] = skyValueSteps(palette);

  // Deep sky: the whole frame; every later layer is drawn inside it.
  const sky = makePath('sky', [
    { x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 },
  ], deep);

  // Mid air: one large shape under a long asymmetric sweep. Its lower
  // body runs behind the land, so the visible step is the sweep itself.
  const sweep = SKY_SWEEPS[o.variant];
  const sweepPts = sweep.map(([u]) => {
    const x = (o.flip ? 1 - u : u) * 1000;
    return [x, clamp(o.horizonY - authored(sweep, o, x / 1000), 36, 940)] as Pt;
  }).sort((a, b) => a[0] - b[0]);
  const midAir = makePath('sky-mid-air', silhouetteNodes(sweepPts, 0.85), mid);

  // Horizon glow: a soft asymmetric arch of light behind the ridge,
  // crest offset a little past the subject toward the light side,
  // flanks tapering down behind the land. A mound, never a band.
  const cx = o.focalX + (o.flip ? -46 : 46);
  const s = Math.min(1, (cx - 8) / 478, (992 - cx) / 478);
  const arch: Pt[] = [
    [cx - 452 * s, 1000], [cx - 438 * s, o.horizonY + 40],
    [cx - 330 * s, o.horizonY - 150], [cx - 168 * s, o.horizonY - 228],
    [cx + 24 * s, o.horizonY - 258], [cx + 196 * s, o.horizonY - 216],
    [cx + 356 * s, o.horizonY - 118], [cx + 462 * s, o.horizonY + 70],
    [cx + 478 * s, 1000],
  ];
  const glowNodes: VectorNode[] = arch.map(([x, y], i) => {
    const prev = arch[Math.max(0, i - 1)], next = arch[Math.min(arch.length - 1, i + 1)];
    const k = 0.9 / 6;
    return {
      x: r2(x), y: r2(y),
      in: i === 0 ? pt([x + 90, 1000]) : pt([x - (next[0] - prev[0]) * k, y - (next[1] - prev[1]) * k]),
      out: i === arch.length - 1 ? pt([x - 90, 1000])
        : pt([x + (next[0] - prev[0]) * k, y + (next[1] - prev[1]) * k]),
    };
  });
  const horizonGlow = makePath('sky-horizon-glow', glowNodes, glow);

  return [sky, midAir, horizonGlow];
}

/* ---------------- land layers ---------------- */

export function distantRidgePath(palette: SceneDepthPalette, options: SceneDepthOptions = {}): VectorPath {
  const o = resolve(options);
  // Aerial perspective: the far ridge is paled toward the sky glow, so it
  // sits back in the air instead of competing with the subject.
  const fill = mixSceneColour(palette.hillFar, palette.skyGlow, 0.26);
  const pts = contourPoints(o, RIDGE_PROFILES[o.variant], x => ridgeY(o, x));
  return makePath('distant-ridge', silhouetteNodes(pts, 0.8), fill);
}

export function midHillPath(palette: SceneDepthPalette, options: SceneDepthOptions = {}): VectorPath {
  const o = resolve(options);
  // Crown rhythm rotated per variant and mirrored on flip; widths are
  // scaled once so the authored rhythm spans the frame exactly.
  const rot = o.variant * 3;
  const widths = CROWN_WIDTHS.map((_, i) => CROWN_WIDTHS[(i + rot) % CROWN_WIDTHS.length]);
  const heights = CROWN_HEIGHTS.map((_, i) => CROWN_HEIGHTS[(i + rot) % CROWN_HEIGHTS.length]);
  if (o.flip) { widths.reverse(); heights.reverse(); }
  const scale = 1000 / widths.reduce((a, b) => a + b, 0);

  // Alternating valley / crown-peak anchors. Peak handles are horizontal
  // (a crown's calm top), valley handles reach up toward the crowns, so
  // each scallop is one deliberate arc. Crowns quieten into the focal
  // clearing: height eases to a third near the subject.
  const nodes: VectorNode[] = [];
  let x = 0;
  const valley = (vx: number): VectorNode => ({
    x: r2(vx), y: r2(midHillBaseY(o, vx) + 6),
    in: pt([vx - 26, midHillBaseY(o, vx) - 12]),
    out: pt([vx + 26, midHillBaseY(o, vx) - 12]),
  });
  nodes.push({ ...valley(0), in: [0, r2(midHillBaseY(o, 0) + 96)] });
  widths.forEach((w, i) => {
    const cw = w * scale, centre = x + cw / 2;
    const clearing = 0.34 + 0.66 * clamp(Math.abs(centre - o.focalX) / 200, 0, 1);
    const peakY = midHillBaseY(o, centre) - heights[i] * clearing;
    const reach = Math.min(30, cw * 0.32);
    nodes.push({
      x: r2(centre), y: r2(peakY),
      in: pt([centre - reach, peakY]), out: pt([centre + reach, peakY]),
    });
    x += cw;
    nodes.push(x >= 999.5
      ? { ...valley(1000), out: [1000, r2(midHillBaseY(o, 1000) + 96)] }
      : valley(x));
  });
  nodes.push(
    { x: 1000, y: 1000, in: [1000, 920], out: [920, 1000] },
    { x: 0, y: 1000, in: [80, 1000], out: [0, 920] },
  );
  return makePath('mid-hill-treeline', nodes, palette.hillNear);
}

export function nearGroundPath(palette: SceneDepthPalette, options: SceneDepthOptions = {}): VectorPath {
  const o = resolve(options);
  const pts = contourPoints(o, GROUND_PROFILES[o.variant], x => groundY(o, x));
  return makePath('near-ground', silhouetteNodes(pts, 0.9), palette.ground);
}

export function foregroundGroundPath(palette: SceneDepthPalette, options: SceneDepthOptions = {}): VectorPath {
  const o = resolve(options);
  const profile = FOREGROUND_PROFILES[o.variant];
  const pts = profile.map(([u]) => {
    const x = (o.flip ? 1 - u : u) * 1000;
    return [x, 1000 - authored(profile, o, x / 1000)] as Pt;
  }).sort((a, b) => a[0] - b[0]);
  return makePath('foreground-ground', silhouetteNodes(pts, 0.9), palette.groundDeep);
}

/**
 * The full designed background, back to front: sky value steps, distant
 * ridge, scalloped mid hill, near ground, foreground shadow. Draw the
 * subject (feet at sceneDepthFocalPoint) after these paths.
 */
export function sceneDepthPaths(palette: SceneDepthPalette, options: SceneDepthOptions = {}): VectorPath[] {
  const o = resolve(options);
  return [
    ...skyDepthPaths(palette, options),
    distantRidgePath(palette, options),
    midHillPath(palette, options),
    nearGroundPath(palette, options),
    ...(o.includeForeground ? [foregroundGroundPath(palette, options)] : []),
  ];
}
