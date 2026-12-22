import type { VectorNode, VectorPath } from './vectorForge';
import { smoothNodes, taperedCurveNodes, type Pt, type ScenePalette } from './vectorShapeLanguage';
import { ellipseNodes } from './vectorIllustratorControls';
import { seededRandom } from './vectorTransformStudio';

/**
 * Vector Forge ground detail (2026-12-22 development).
 *
 * The detail a human illustrator places by intent in Adobe Illustrator,
 * not procedural scatter:
 * - Every plant/stone is a member of a designed FAMILY — three grass
 *   blade rhythms, one five-petal flower, three stone facet templates,
 *   one bush scallop rhythm echoing the cloud lobes (0.78 : 1 : 0.62) —
 *   repeated at different scales/depths, never re-invented per instance.
 * - Placement is composed, not scattered: cluster centres follow a
 *   golden-ratio low-discrepancy sequence pulled toward the subject, so
 *   detail is denser near the subject baseline and sparser far away,
 *   with deliberate golden-ish gaps between groups. Members inside a
 *   cluster sit on a phyllotaxis (golden-angle) spiral, the way plants
 *   actually group. The seed only rotates the phase of that design and
 *   adds a few px of hand jitter — same seed, same drawing, forever.
 * - One wind direction leans every blade, stem and framing leaf; one
 *   light direction offsets every highlight. Flat 2D only: solid fills,
 *   no gradients, no volumetric shading, no text.
 * - Path economy: flower stems/centres/petals of one cluster are single
 *   compound paths (as an illustrator would compound them), so a full
 *   ground-detail pass stays well inside the 128-path scene budget and
 *   every contour stays far under the 48-node budget.
 */

export interface GroundRegion { x: number; y: number; width: number; height: number }

export interface GroundDetailPalette {
  grass: string; grassDeep: string; grassLight: string;
  stem: string;
  petal: string; petalAlt: string; flowerCentre: string;
  stone: string; stoneFacet: string; stoneDeep: string;
  bush: string; bushDeep: string; bushLight: string;
  path: string; pathEdge: string;
  leaf: string; leafDeep: string; leafLight: string;
  /** Atmospheric tint far detail is mixed toward (the scene's horizon glow). */
  farTint: string;
}

export interface GroundDetailOptions {
  /** Deterministic phase/jitter seed. Default 7. */
  seed?: number;
  /** Wind lean, -1 (toward -x) .. 1 (toward +x). Default 0.35. Every
   *  blade, stem and framing leaf leans this way — one weather per scene. */
  wind?: number;
  /** Light side, -1 (from left) .. 1 (from right). Default -0.6.
   *  Highlights and facets offset toward it. */
  lightX?: number;
  /** Subject focal x in px; detail concentrates near it. Default region centre. */
  subjectX?: number;
  /** Subject ground line in px; detail concentrates near it. Default region bottom. */
  baselineY?: number;
  /** Count multiplier 0..2. Default 1. */
  density?: number;
}

export interface ClusterPlacement {
  x: number; y: number;
  /** Perspective scale from depth: far ~0.42, foreground ~1.2. */
  scale: number;
  /** 0 = far edge of region, 1 = near edge. */
  depth: number;
  /** Which designed cluster this member belongs to. */
  cluster: number;
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const fract = (v: number) => v - Math.floor(v);
const round2 = (v: number) => Math.round(v * 100) / 100;
const PHI = (1 + Math.sqrt(5)) / 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // 2.39996… rad

const isHex = (c: string) => /^#[\da-f]{6}$/i.test(c);
function mixColor(a: string, b: string, t: number): string {
  if (!isHex(a)) return isHex(b) ? b.toLowerCase() : '#888888';
  if (!isHex(b)) return a.toLowerCase();
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => clamp(Math.round(lerp(v, pb[i], clamp(t, 0, 1))), 0, 255)
    .toString(16).padStart(2, '0')).join('');
}

/**
 * Derive the ground-detail palette from a graded scene palette so detail
 * sits inside the scene's hue journey instead of fighting it: grass from
 * the ground tones, stone greyed toward the sky, the path warmed by the
 * celestial colour, flowers as the one deliberate accent. Any entry can
 * be overridden (e.g. pink petals) without losing the rest of the grade.
 */
export function groundDetailPalette(
  scene: ScenePalette,
  overrides: Partial<GroundDetailPalette> = {},
): GroundDetailPalette {
  const stone = mixColor(scene.hillFar, scene.skyTop, 0.32);
  const path = mixColor(scene.skyGlow, scene.celestial, 0.42);
  const bush = mixColor(scene.ground, scene.groundDeep, 0.35);
  const derived: GroundDetailPalette = {
    grass: scene.ground,
    grassDeep: scene.groundDeep,
    grassLight: mixColor(scene.ground, scene.skyGlow, 0.24),
    stem: scene.groundDeep,
    petal: mixColor(scene.celestial, '#ffffff', 0.18),
    petalAlt: mixColor(scene.celestial, scene.skyTop, 0.38),
    flowerCentre: mixColor(scene.celestial, '#6e451c', 0.48),
    stone,
    stoneFacet: mixColor(stone, scene.skyGlow, 0.38),
    stoneDeep: mixColor(stone, scene.groundDeep, 0.42),
    bush,
    bushDeep: mixColor(scene.groundDeep, scene.skyTop, 0.16),
    bushLight: mixColor(bush, scene.skyGlow, 0.26),
    path,
    pathEdge: mixColor(path, scene.groundDeep, 0.30),
    leaf: mixColor(scene.groundDeep, scene.skyTop, 0.10),
    leafDeep: mixColor(scene.groundDeep, '#0e1a12', 0.20),
    leafLight: mixColor(scene.ground, scene.skyGlow, 0.34),
    farTint: scene.skyGlow,
  };
  for (const [k, v] of Object.entries(overrides)) {
    if (v !== undefined && isHex(v)) derived[k as keyof GroundDetailPalette] = v.toLowerCase();
  }
  return derived;
}

/** Anchors always land on the 1000x1000 canvas (validator range). */
function clampNodes(nodes: VectorNode[]): VectorNode[] {
  const pt = (p?: Pt): Pt | undefined => p
    ? [round2(clamp(p[0], -1000, 2000)), round2(clamp(p[1], -1000, 2000))] : undefined;
  return nodes.map(n => ({
    x: round2(clamp(n.x, 0, 1000)), y: round2(clamp(n.y, 0, 1000)),
    ...(n.in ? { in: pt(n.in) } : {}), ...(n.out ? { out: pt(n.out) } : {}),
  }));
}

function flatPath(name: string, nodes: VectorNode[], fill: string, opacity?: number): VectorPath {
  return {
    name, nodes: clampNodes(nodes), closed: true, fill, stroke: 'none', width: 0,
    ...(opacity !== undefined ? { appearance: { opacity } } : {}),
  };
}

/** One compound path for same-fill parts of one cluster (stems, centres…). */
function compoundPath(name: string, contours: VectorNode[][], fill: string, opacity?: number): VectorPath {
  const [first, ...rest] = contours;
  return {
    ...flatPath(name, first, fill, opacity),
    ...(rest.length ? { contours: rest.map(clampNodes), fillRule: 'nonzero' as const } : {}),
  };
}

/**
 * Outline through designed points with handles ALONG each segment, so
 * tips stay pointed and valleys stay concave — the pen-tool outline a
 * human draws, unlike chord-smoothed points which round every tip off.
 */
function designedOutline(points: Pt[], handleRatio = 0.22): VectorNode[] {
  const n = points.length;
  return points.map((p, i) => {
    const prev = points[(i - 1 + n) % n], next = points[(i + 1) % n];
    const toward = (q: Pt): Pt => {
      const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1;
      return [p[0] + dx / len * len * handleRatio, p[1] + dy / len * len * handleRatio];
    };
    return { x: p[0], y: p[1], in: toward(prev), out: toward(next) };
  });
}

interface ResolvedOptions {
  seed: number; wind: number; lightX: number;
  subjectX: number; baselineY: number; density: number;
}
function resolve(region: GroundRegion, options: GroundDetailOptions = {}): ResolvedOptions {
  return {
    seed: options.seed ?? 7,
    wind: clamp(options.wind ?? 0.35, -1, 1),
    lightX: clamp(options.lightX ?? -0.6, -1, 1),
    subjectX: clamp(options.subjectX ?? region.x + region.width / 2, 0, 1000),
    baselineY: options.baselineY ?? region.y + region.height,
    density: clamp(options.density ?? 1, 0, 2),
  };
}
const scaledCount = (base: number, region: GroundRegion, density: number, count?: number) =>
  Math.max(0, Math.round(count ?? base * clamp(region.width / 1000, 0.35, 1) * density));

/* ------------------------------------------------------------------ */
/* Designed placement: golden clusters, denser at the subject baseline */
/* ------------------------------------------------------------------ */

/**
 * Clustered placements for `count` detail items inside `region`.
 *
 * Composition, not scatter:
 * - Cluster centres follow a golden-ratio sequence across the region,
 *   warped so they concentrate toward `subjectX`, and a plastic-constant
 *   sequence down it, warped so they concentrate toward `baselineY`.
 *   Between clusters are deliberate breathing gaps; inside a cluster,
 *   members sit on a golden-angle spiral (phyllotaxis), so gaps vary
 *   the way grouped plants vary — never a uniform grid, never even
 *   random scatter.
 * - Clusters nearer the subject get more members.
 * - Depth drives perspective scale; results are sorted far-to-near for
 *   painter's order. The seed rotates the sequence phase and adds at
 *   most ±3px of hand jitter; the design itself never changes.
 */
export function clusteredPlacements(
  region: GroundRegion,
  count: number,
  options: GroundDetailOptions = {},
): ClusterPlacement[] {
  if (count <= 0 || region.width <= 0 || region.height <= 0) return [];
  const o = resolve(region, options);
  const rng = seededRandom(o.seed);
  const phase = rng();
  const focusFrac = clamp((o.subjectX - region.x) / region.width, 0.06, 0.94);
  const baselineT = clamp((o.baselineY - region.y) / region.height, 0.15, 1);

  const clusterCount = count <= 4 ? count : clamp(Math.round(Math.sqrt(count) * 1.2), 1, count);
  // Warp a 0..1 sequence value toward the focus: derivative is smallest
  // at the focus, so centres pile up near the subject and thin out far
  // away, while still reaching both edges of the region.
  const concentrate = (u: number, focus: number, exponent: number) => {
    const d = u - focus;
    const reach = d < 0 ? focus - 0.03 : 0.97 - focus;
    const span = d < 0 ? focus : 1 - focus;
    return focus + Math.sign(d) * Math.pow(Math.abs(d) / span, exponent) * reach;
  };
  const centres = Array.from({ length: clusterCount }, (_, c) => {
    const fx = concentrate(fract(phase + c / PHI), focusFrac, 1.35);
    // Vertical: signed power curve around the baseline — dense at the
    // subject's feet, sparse toward horizon and foreground edge alike.
    const s = fract(phase * 1.618 + c * 0.7548776662) * 2 - 1;
    const t = s < 0
      ? baselineT - Math.pow(-s, 1.5) * baselineT * 0.94
      : baselineT + Math.pow(s, 1.5) * (1 - baselineT);
    return { fx, t: clamp(t, 0.04, 1) };
  });

  // Nearer clusters carry more members (largest-remainder allocation).
  const weights = centres.map(c =>
    1 / (0.30 + Math.abs(c.fx - focusFrac) * 1.7 + Math.abs(c.t - baselineT) * 0.55));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const sizes = weights.map(w => Math.floor(count * w / weightSum));
  let left = count - sizes.reduce((a, b) => a + b, 0);
  const byRemainder = weights
    .map((w, i) => ({ i, r: count * w / weightSum - sizes[i] }))
    .sort((a, b) => b.r - a.r);
  for (let k = 0; left > 0; k++, left--) sizes[byRemainder[k % clusterCount].i]++;

  const spacing = clamp(region.width * 0.022, 12, 30);
  const placements: ClusterPlacement[] = [];
  centres.forEach((centre, cluster) => {
    for (let k = 0; k < sizes[cluster]; k++) {
      // Phyllotaxis: member k on the golden-angle spiral, elliptical so
      // the group spreads along the ground, not up into the air.
      const r = spacing * Math.sqrt(k);
      const x = region.x + centre.fx * region.width
        + Math.cos(k * GOLDEN_ANGLE + phase * Math.PI) * r * 1.45
        + (rng() - 0.5) * 6;
      const y = region.y + centre.t * region.height
        + Math.sin(k * GOLDEN_ANGLE + phase * Math.PI) * r * 0.34
        + (rng() - 0.5) * 4;
      const cx = clamp(x, region.x + 6, region.x + region.width - 6);
      const cy = clamp(y, region.y + 4, region.y + region.height);
      const depth = clamp((cy - region.y) / region.height, 0, 1);
      placements.push({
        x: round2(cx), y: round2(cy), depth: round2(depth),
        scale: round2(0.42 + 0.78 * Math.pow(depth, 1.2)), cluster,
      });
    }
  });
  return placements.sort((a, b) => a.y - b.y || a.x - b.x);
}

/* ------------------------------------------------------------------ */
/* Grass tuft family: three blade rhythms, one wind                    */
/* ------------------------------------------------------------------ */

/**
 * Blade height rhythms (fractions of tuft height, left to right).
 * Odd blade counts, tallest blade off-centre in rhythms 2–3 — the
 * asymmetry a human draws on purpose. Every tuft in a scene is one of
 * these three, scaled by depth; the family never changes shape.
 */
export const GRASS_BLADE_RHYTHMS: readonly (readonly number[])[] = [
  [0.58, 0.86, 1, 0.74, 0.52],
  [0.48, 0.72, 0.94, 0.82, 1, 0.66, 0.50],
  [0.42, 0.60, 0.80, 0.68, 0.96, 0.78, 0.88, 0.58, 0.44],
];

/**
 * One grass tuft silhouette: pointed blade tips, concave valleys, a
 * grounded base. Every tip leans with `wind` (outer blades also fan a
 * little, but the wind always wins, so the whole tuft reads as one
 * weather). `rhythm` selects the family member (0, 1 or 2).
 */
export function grassTuftNodes(
  cx: number, baseY: number, height: number, rhythm = 0, wind = 0.35,
): VectorNode[] {
  const ratios = GRASS_BLADE_RHYTHMS[((rhythm % 3) + 3) % 3];
  const n = ratios.length;
  const w = height * 0.66;
  const lean = clamp(wind, -1, 1) * height * 0.34;
  const bladeX = (i: number) => cx + (i / (n - 1) - 0.5) * w * 0.86;
  const points: Pt[] = [[cx - w * 0.38, baseY]];
  ratios.forEach((ratio, i) => {
    const fan = (i / (n - 1) - 0.5) * w * 0.08;
    points.push([bladeX(i) + fan + lean * ratio, baseY - height * ratio]);
    if (i < n - 1) {
      // Valleys cut deeper between taller blades — blades, not a comb.
      const valley = 0.20 + 0.20 * Math.min(ratio, ratios[i + 1]);
      points.push([(bladeX(i) + bladeX(i + 1)) / 2 + lean * 0.18, baseY - height * valley]);
    }
  });
  points.push([cx + w * 0.38, baseY], [cx + lean * 0.12, baseY + height * 0.045]);
  return clampNodes(designedOutline(points, 0.20));
}

export function grassTufts(
  palette: GroundDetailPalette,
  region: GroundRegion,
  options: GroundDetailOptions & { count?: number } = {},
): VectorPath[] {
  const o = resolve(region, options);
  const count = scaledCount(13, region, o.density, options.count);
  return clusteredPlacements(region, count, options).map((p, i) => {
    // Tone by depth: far tufts breathe toward the horizon tint, near
    // tufts alternate the two ground greens in a fixed rhythm.
    const base = i % 3 === 1 ? palette.grassDeep : palette.grass;
    const fill = p.depth < 0.4 ? mixColor(base, palette.farTint, 0.28 * (1 - p.depth / 0.4)) : base;
    return flatPath(
      `Ground detail / grass tuft ${i + 1}`,
      grassTuftNodes(clamp(p.x, 44, 956), p.y, 74 * p.scale, i + o.seed, o.wind),
      fill,
    );
  });
}

/* ------------------------------------------------------------------ */
/* Flower clusters: one petal family, grouped heads                    */
/* ------------------------------------------------------------------ */

/** Petals per head — one family for the whole scene. */
export const FLOWER_PETALS = 5;

/**
 * One flower head: five rounded petals with pinched valleys, drawn as a
 * single silhouette (valley → shoulder → tip → shoulder per petal), the
 * way a human constructs a flat flower in Illustrator.
 */
export function flowerHeadNodes(
  cx: number, cy: number, radius: number, rotation = -Math.PI / 2, petals = FLOWER_PETALS,
): VectorNode[] {
  const points: Pt[] = [];
  const step = Math.PI * 2 / petals;
  for (let k = 0; k < petals; k++) {
    const a = rotation + k * step;
    const at = (angle: number, r: number): Pt =>
      [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
    points.push(
      at(a - step / 2, radius * 0.58),
      at(a - step * 0.30, radius * 0.88),
      at(a, radius),
      at(a + step * 0.30, radius * 0.88),
    );
  }
  return clampNodes(smoothNodes(points, true, 0.85));
}

export function flowerClusters(
  palette: GroundDetailPalette,
  region: GroundRegion,
  options: GroundDetailOptions & { count?: number; headsPerCluster?: number } = {},
): VectorPath[] {
  const o = resolve(region, options);
  const count = scaledCount(3, region, o.density, options.count);
  const paths: VectorPath[] = [];
  clusteredPlacements(region, count, options).forEach((p, ci) => {
    const heads = clamp(Math.round(options.headsPerCluster ?? (ci % 2 === 0 ? 4 : 3)), 1, 6);
    const s = p.scale;
    // Foliage mound first: flowers grow out of something, never float.
    paths.push(flatPath(
      `Ground detail / flower cluster ${ci + 1} foliage`,
      bushNodes(clamp(p.x, 76, 924) - 48 * s, p.y - 27 * s, 96 * s, 31 * s, ci % 2 === 1),
      mixColor(palette.bushDeep, palette.farTint, p.depth < 0.4 ? 0.22 : 0),
    ));
    const stems: VectorNode[][] = [];
    const petalsMain: VectorNode[][] = [];
    const petalsAlt: VectorNode[][] = [];
    const centres: VectorNode[][] = [];
    for (let k = 0; k < heads; k++) {
      // Heads group on the golden spiral around one tall main head;
      // sizes step down by ~1/√φ so the group has a clear hierarchy.
      const r = 36 * s * Math.sqrt(k);
      const hx = clamp(p.x, 76, 924) + Math.cos(k * GOLDEN_ANGLE - Math.PI / 2) * r * 1.25 + o.wind * 7 * s * k;
      const hy = p.y - (58 - k * 6) * s + Math.sin(k * GOLDEN_ANGLE - Math.PI / 2) * r * 0.30;
      const headR = 26 * s / Math.pow(1.272, k);
      stems.push(taperedCurveNodes(
        [[p.x + (k - (heads - 1) / 2) * 7 * s, p.y - 6 * s],
         [(p.x + hx) / 2 + o.wind * 9 * s, (p.y + hy) / 2],
         [hx, hy + headR * 0.35]],
        [6 * s, 4.4 * s, 3 * s],
      ));
      const head = flowerHeadNodes(hx, hy, headR, -Math.PI / 2 + k * 0.36 + o.wind * 0.12);
      (k % 2 === 0 ? petalsMain : petalsAlt).push(head);
      centres.push(ellipseNodes(hx, hy, headR * 0.30, headR * 0.30));
    }
    paths.push(compoundPath(`Ground detail / flower cluster ${ci + 1} stems`, stems, palette.stem));
    if (petalsAlt.length) {
      paths.push(compoundPath(`Ground detail / flower cluster ${ci + 1} petals alt`, petalsAlt, palette.petalAlt));
    }
    paths.push(compoundPath(`Ground detail / flower cluster ${ci + 1} petals`, petalsMain, palette.petal));
    paths.push(compoundPath(`Ground detail / flower cluster ${ci + 1} centres`, centres, palette.flowerCentre));
  });
  return paths;
}

/* ------------------------------------------------------------------ */
/* Stones: designed flat facets, grouped main + companion              */
/* ------------------------------------------------------------------ */

/** Peak position (fraction of width) per stone template. */
export const STONE_PEAKS: readonly number[] = [0.38, 0.55, 0.46];

/**
 * One stone group: a faceted body (straight pen segments — flat facets,
 * no curve handles), one lighter facet plane turned toward the light,
 * a companion pebble at a golden-ratio offset, and a flat contact
 * shadow grounding the group. Stones come in groups of two, the way a
 * human places them; a lone evenly-spaced rock reads as scatter.
 */
export function groundStonePaths(
  cx: number, baseY: number, width: number,
  palette: GroundDetailPalette, variant = 0, lightX = -0.6,
): VectorPath[] {
  const h = width * 0.52;
  const peak = STONE_PEAKS[((variant % 3) + 3) % 3];
  const at = (fx: number, fy: number): Pt => [cx + (fx - 0.5) * width, baseY + fy * h];
  const body: Pt[] = [
    at(0, 0), at(0.04, -0.42), at(0.18, -0.78), at(peak, -1),
    at(0.78, -0.82), at(0.96, -0.45), at(1, 0),
  ];
  // Facet plane: shares the lit top edge, cuts across the body.
  const lit = lightX < 0
    ? [at(0.18, -0.78), at(peak, -1), at(0.60, -0.52), at(0.32, -0.36)]
    : [at(peak, -1), at(0.78, -0.82), at(0.68, -0.38), at(0.42, -0.54)];
  const side = variant % 2 === 0 ? 1 : -1;
  const pebbleW = width * 0.34;
  const pebbleCx = cx + side * width * 0.62;
  const pebble: Pt[] = [
    [pebbleCx - pebbleW / 2, baseY], [pebbleCx - pebbleW * 0.30, baseY - pebbleW * 0.34],
    [pebbleCx + pebbleW * 0.08, baseY - pebbleW * 0.44],
    [pebbleCx + pebbleW * 0.42, baseY - pebbleW * 0.22], [pebbleCx + pebbleW / 2, baseY],
  ];
  const straight = (pts: Pt[]): VectorNode[] => clampNodes(pts.map(([x, y]) => ({ x, y })));
  return [
    flatPath('Ground detail / stone shadow',
      ellipseNodes(cx + side * width * 0.16, baseY + h * 0.05, width * 0.72, h * 0.16),
      palette.stoneDeep, 0.28),
    flatPath('Ground detail / stone', straight(body), palette.stone),
    flatPath('Ground detail / stone facet', straight(lit), palette.stoneFacet),
    flatPath('Ground detail / companion pebble', straight(pebble),
      mixColor(palette.stone, palette.stoneDeep, 0.45)),
  ];
}

export function groundStones(
  palette: GroundDetailPalette,
  region: GroundRegion,
  options: GroundDetailOptions & { count?: number } = {},
): VectorPath[] {
  const o = resolve(region, options);
  const count = scaledCount(3, region, o.density, options.count);
  const paths: VectorPath[] = [];
  clusteredPlacements(region, count, { ...options, seed: o.seed + 101 }).forEach((p, i) => {
    const group = groundStonePaths(clamp(p.x, 84, 916), p.y, 92 * p.scale, palette, i + o.seed, o.lightX);
    group.forEach(path => paths.push({ ...path, name: `${path.name} ${i + 1}` }));
  });
  return paths;
}

/* ------------------------------------------------------------------ */
/* Bushes: scallop family matching the cloud curve language            */
/* ------------------------------------------------------------------ */

/**
 * Bush scallop rhythm — the cloud lobe rhythm (0.78 : 1 : 0.62)
 * extended to five lobes, so bushes and clouds are visibly one curve
 * language at two places in the scene.
 */
export const BUSH_SCALLOP_RHYTHM: readonly number[] = [0.62, 0.86, 1, 0.78, 0.55];

/**
 * One bush silhouette: five scallop lobes in the family rhythm on a
 * calm flat base, sampled from the lobes' upper envelope so they merge
 * as one shape (same construction as the designed cloud). `flip`
 * mirrors the family for variety without inventing a new shape.
 */
/** Top envelope of the bush scallop lobes, sampled left to right. */
function bushTopProfile(x: number, y: number, w: number, h: number, flip: boolean): Pt[] {
  const centres = [0.12, 0.31, 0.50, 0.69, 0.88];
  const lobes = centres.map((fx, i) => {
    const rhythm = BUSH_SCALLOP_RHYTHM[flip ? centres.length - 1 - i : i];
    const rx = Math.min(h * 0.52, w * 0.145) * rhythm;
    const ry = rx * 1.25; // lobes a touch taller than wide, as in the cloud family
    return { cx: x + fx * w, cy: y + h - ry * 0.78, rx, ry };
  });
  const samples = 21;
  return Array.from({ length: samples }, (_, i) => {
    const sx = x + (i / (samples - 1)) * w;
    let top = y + h * 0.88; // shoulder where no lobe reaches
    for (const lobe of lobes) {
      const dx = sx - lobe.cx;
      if (Math.abs(dx) < lobe.rx) {
        top = Math.min(top, lobe.cy - lobe.ry * Math.sqrt(1 - (dx / lobe.rx) ** 2));
      }
    }
    return [sx, top] as Pt;
  });
}

export function bushNodes(x: number, y: number, w: number, h: number, flip = false): VectorNode[] {
  const points: Pt[] = [
    [x, y + h],
    ...bushTopProfile(x, y, w, h, flip),
    [x + w, y + h], [x + w / 2, y + h + h * 0.07],
  ];
  return clampNodes(smoothNodes(points, true, 0.55));
}

/**
 * Lit crescent following the bush's own scallop profile — a highlight
 * band with no straight base edge, offset toward the light. (A smaller
 * bush shape pasted inside would show its flat bottom as a ruler line.)
 */
function bushLightNodes(x: number, y: number, w: number, h: number, flip: boolean): VectorNode[] {
  const top = bushTopProfile(x, y, w, h, flip);
  const band = h * 0.20;
  // Band tapers toward both ends so the highlight is a crescent, not a ribbon.
  const lower = top.map(([px, py], i) =>
    [px, py + band * (0.2 + 0.8 * Math.sin(Math.PI * i / (top.length - 1)))] as Pt).reverse();
  return clampNodes(smoothNodes([...top, ...lower], true, 0.55));
}

export function bushes(
  palette: GroundDetailPalette,
  region: GroundRegion,
  options: GroundDetailOptions & { count?: number } = {},
): VectorPath[] {
  const o = resolve(region, options);
  const count = scaledCount(3, region, o.density, options.count);
  const paths: VectorPath[] = [];
  // Bushes anchor the mid-ground: place them in the far half of the
  // region so foreground detail overlaps them, never the reverse.
  const bushRegion: GroundRegion = { ...region, height: region.height * 0.62 };
  clusteredPlacements(bushRegion, count, { ...options, seed: o.seed + 202 }).forEach((p, i) => {
    const w = 250 * (0.55 + p.depth * 0.65);
    const h = w * 0.42;
    const x = clamp(p.x - w / 2, 0, 1000 - w);
    const y = p.y - h;
    const far = p.depth < 0.4 ? 0.20 * (1 - p.depth / 0.4) : 0;
    paths.push(flatPath(`Ground detail / bush ${i + 1} shadow`,
      ellipseNodes(x + w / 2, y + h + h * 0.04, w * 0.52, h * 0.13), palette.bushDeep, 0.25));
    paths.push(flatPath(`Ground detail / bush ${i + 1}`,
      bushNodes(x, y, w, h, i % 2 === 1), mixColor(palette.bush, palette.farTint, far)));
    // Inner scallop of the same family, offset toward the light.
    paths.push(flatPath(`Ground detail / bush ${i + 1} light`,
      bushLightNodes(x + w * (0.13 + o.lightX * 0.05), y + h * 0.07, w * 0.74, h * 0.88, i % 2 === 1),
      palette.bushLight, 0.42));
    // Three berries in a deliberate triangle — detail placed, not sprinkled.
    const berries = [[0.34, 0.52], [0.58, 0.38], [0.70, 0.62]].map(([fx, fy]) =>
      ellipseNodes(x + fx * w, y + fy * h, Math.max(3.5, w * 0.022), Math.max(3.5, w * 0.022)));
    paths.push(compoundPath(`Ground detail / bush ${i + 1} berries`, berries, palette.petal));
  });
  return paths;
}

/* ------------------------------------------------------------------ */
/* Winding path: one S-curve, perspective width                        */
/* ------------------------------------------------------------------ */

/**
 * A winding ground path leading from the foreground to the subject:
 * one S-curve centreline (bend left, bend right, settle), width
 * narrowing with depth, an edge underlay, and three flat stepping
 * stones placed along the bends. It arrives at the subject baseline
 * instead of crossing the scene at random.
 */
export function windingGroundPath(
  palette: GroundDetailPalette,
  region: GroundRegion,
  options: GroundDetailOptions = {},
): VectorPath[] {
  const o = resolve(region, options);
  const rng = seededRandom(o.seed + 303);
  const mirror = rng() < 0.5 ? -1 : 1;
  const top = region.y;
  const bottom = region.y + region.height;
  // Stations foreground → horizon: [depthT, centreOffsetFrac, widthFrac]
  const stations: [number, number, number][] = [
    [0, 0.05, 0.19], [0.28, -0.10, 0.135], [0.52, 0.06, 0.088],
    [0.76, -0.025, 0.052], [1, 0.01, 0.030],
  ];
  const centreline: Pt[] = stations.map(([t, off]) => [
    clamp(o.subjectX + mirror * off * region.width, region.x + 20, region.x + region.width - 20),
    // Far end settles onto the ground instead of poking past the horizon.
    lerp(bottom, top, t) + (t === 1 ? region.height * 0.07 : 0),
  ]);
  const widths = stations.map(([, , wf]) => wf * region.width);
  const edgeLine: Pt[] = centreline.map(([x, y]) => [x, y + 6]);
  const stepping = [0.18, 0.45, 0.70].map(t => {
    // Interpolate the centreline so stones sit ON the path's bends.
    const seg = Math.min(stations.length - 2, Math.floor(t * (stations.length - 1)));
    const local = t * (stations.length - 1) - seg;
    const cx = lerp(centreline[seg][0], centreline[seg + 1][0], local);
    const cy = lerp(centreline[seg][1], centreline[seg + 1][1], local);
    const rx = lerp(widths[seg], widths[seg + 1], local) * 0.20;
    return ellipseNodes(cx, cy, rx, rx * 0.36);
  });
  return [
    flatPath('Ground detail / path edge',
      taperedCurveNodes(edgeLine, widths.map(w => w * 1.16)), palette.pathEdge),
    flatPath('Ground detail / winding path',
      taperedCurveNodes(centreline, widths), palette.path),
    compoundPath('Ground detail / stepping stones', stepping, palette.stoneFacet, 0.7),
  ];
}

/* ------------------------------------------------------------------ */
/* Foreground framing leaves at the corners                            */
/* ------------------------------------------------------------------ */

export type FramingCorner = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';

/**
 * One pointed leaf from base to tip: two swelling sides meeting at a
 * sharp tip, bent gently sideways. The same leaf family frames every
 * corner; only scale, angle and mirror change.
 */
export function framingLeafNodes(base: Pt, tip: Pt, width: number, bend = 0): VectorNode[] {
  const dx = tip[0] - base[0], dy = tip[1] - base[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const at = (t: number, side: number, swell: number): Pt => [
    base[0] + dx * t + nx * (side * width * swell + bend * Math.sin(t * Math.PI)),
    base[1] + dy * t + ny * (side * width * swell + bend * Math.sin(t * Math.PI)),
  ];
  return clampNodes(designedOutline([
    base, at(0.22, 1, 0.42), at(0.52, 1, 0.46), at(0.80, 1, 0.26), tip,
    at(0.80, -1, 0.26), at(0.52, -1, 0.46), at(0.22, -1, 0.42),
  ], 0.42));
}

/**
 * Large foreground leaves entering from the frame corners — the
 * framing device a human illustrator uses to push the subject back
 * into depth. Three leaves per corner in a fan, lengths stepping down
 * by ~1/√φ, bases staggered along the two edges so they grow from the
 * corner rather than sharing one mechanical pivot. Bottom corners by
 * default; top corners give a canopy frame.
 */
export function foregroundFramingLeaves(
  palette: GroundDetailPalette,
  region: GroundRegion,
  options: GroundDetailOptions & { corners?: FramingCorner[] } = {},
): VectorPath[] {
  const o = resolve(region, options);
  const corners = options.corners ?? ['bottom-left', 'bottom-right'];
  const length = clamp(region.width * 0.24, 150, 270) * (0.7 + o.density * 0.3);
  const paths: VectorPath[] = [];
  for (const corner of corners) {
    const sx = corner.endsWith('left') ? 1 : -1;   // inward x direction
    const sy = corner.startsWith('bottom') ? -1 : 1; // inward y direction
    const cornerX = sx > 0 ? 0 : 1000;
    const cornerY = sy < 0 ? 1000 : 0;
    // Fan directions (inward, from shallow to steep) and edge-staggered bases.
    const fan: [number, number][] = [[0.92, 0.39], [0.71, 0.71], [0.39, 0.92]];
    const bases: Pt[] = [
      [cornerX, cornerY - sy * length * 0.20],
      [cornerX, cornerY],
      [cornerX + sx * length * 0.22, cornerY],
    ];
    const veins: VectorNode[][] = [];
    // Smallest/steepest first, largest darkest leaf in front.
    [2, 1, 0].forEach(k => {
      const leafLen = length / Math.pow(1.272, k);
      const base = bases[k];
      const tip: Pt = [
        base[0] + sx * fan[k][0] * leafLen + o.wind * leafLen * 0.05,
        base[1] + sy * fan[k][1] * leafLen,
      ];
      const fill = k === 0 ? palette.leafDeep : k === 1 ? palette.leaf : mixColor(palette.leaf, palette.leafLight, 0.35);
      paths.push(flatPath(
        `Ground detail / framing leaf ${corner} ${k + 1}`,
        framingLeafNodes(base, tip, leafLen * 0.38, o.wind * leafLen * 0.05),
        fill,
      ));
      const mid: Pt = [(base[0] + tip[0]) / 2 + o.wind * leafLen * 0.04, (base[1] + tip[1]) / 2];
      veins.push(taperedCurveNodes([base, mid, [base[0] + (tip[0] - base[0]) * 0.92, base[1] + (tip[1] - base[1]) * 0.92]], [3.6, 2.2, 1]));
    });
    paths.push(compoundPath(
      `Ground detail / framing leaf veins ${corner}`, veins, palette.leafLight, 0.30));
  }
  return paths;
}

/* ------------------------------------------------------------------ */
/* Full pass, back to front                                            */
/* ------------------------------------------------------------------ */

export interface GroundDetailCompositionOptions extends GroundDetailOptions {
  path?: boolean; bushes?: boolean; stones?: boolean;
  flowers?: boolean; grass?: boolean; framingLeaves?: boolean;
}

/**
 * The complete designed ground-detail pass for a region, in painter's
 * order: path, bushes, stones, flower clusters, grass, framing leaves.
 * Turn parts off per scene kind (no path in a meadow close-up, no
 * framing leaves in a wide establishing shot) or call the individual
 * builders for full control.
 */
export function groundDetail(
  palette: GroundDetailPalette,
  region: GroundRegion,
  options: GroundDetailCompositionOptions = {},
): VectorPath[] {
  return [
    ...(options.path === false ? [] : windingGroundPath(palette, region, options)),
    ...(options.bushes === false ? [] : bushes(palette, region, options)),
    ...(options.stones === false ? [] : groundStones(palette, region, options)),
    ...(options.flowers === false ? [] : flowerClusters(palette, region, options)),
    ...(options.grass === false ? [] : grassTufts(palette, region, options)),
    ...(options.framingLeaves === false ? [] : foregroundFramingLeaves(palette, region, options)),
  ];
}
