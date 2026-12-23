import type { VectorNode, VectorPath } from './vectorForge';
import {
  designedCloudNodes, smoothNodes, taperedCurveNodes, type Pt,
} from './vectorShapeLanguage';
import {
  ellipseNodes, pathfinder, roundedRectNodes, shapeBuilderMerge, simplifyPath,
} from './vectorIllustratorControls';

/**
 * Vector Forge nature families (2026-12-22 development).
 *
 * The shape language of vectorShapeLanguage.ts — designed families with
 * intent, matched parts, one radius rhythm, tangent-continuous curves —
 * extended beyond cloud/elephant to the subjects every scene needs:
 * tree, mountain, sun, moon, river and house. Each family is built the
 * way a human builds it in Illustrator:
 *
 * - Tree: trunk and branches are ONE tapered-curve construction (the
 *   matched-parts centreline), branches reaching into the canopy lobes
 *   they feed; the canopy is the cloud scallop family (0.78 : 1 : 0.62
 *   lobe rhythm) merged by Shape Builder into one silhouette, with a
 *   shade cluster and highlight cluster in the same scallop language
 *   and fruit in deliberate triangular clusters, never scattered dots.
 * - Mountain: a designed ridge (long left slope, notch, off-centre
 *   peak, secondary shoulder), a flat shade facet split by a spine
 *   curve from the peak, and a snow cap whose top edges ARE the ridge
 *   slopes and whose hem is a scalloped drip line. Foothill band and
 *   tiered pines share the scene curve language.
 * - Sun: disc plus a ray family in strict rhythm — twelve petal rays,
 *   long/short alternating at a fixed 1 : 0.68 length ratio, each ray
 *   one tapered leaf shape. Moon: a true crescent, Pathfinder subtract
 *   of an offset disc from the moon disc, craters seated on the limb.
 * - River: a winding band that narrows to the horizon and widens to
 *   the foreground (the perspective a human draws), an inner echo band,
 *   and ripple arcs whose width follows the local river width, echoing
 *   the banks instead of floating as generic squiggles.
 * - House: human proportions — roof overhang, door taller than wide at
 *   roughly 1 : 1.9, square windows with muntin crosses aligned on one
 *   sill line, chimney breaking the roof slope with a cap slab, smoke
 *   in the cloud family, a path widening from the doorstep, and bushes
 *   in the same scallop family as tree canopy and cloud.
 *
 * Flat 2D only: solid colour shapes, no gradients, no volumetric
 * shading, no 3D, no text. Every path stays inside the given box and
 * inside the 48-node editable budget. `flip` mirrors a family for
 * variety while keeping the same language, exactly as the cloud does.
 */

export interface NatureBox { x: number; y: number; w: number; h: number }

/**
 * One palette shape for every family; each builder documents which role
 * each slot plays (canopy/shade/highlight/fruit/trunk for the tree,
 * rock/facet/snow/pine/ridge for the mountain, and so on), so a scene
 * grade can drive all families from one swatch set.
 */
export interface NaturePalette {
  main: string; shade: string; light: string; accent: string; detail: string;
}

export const defaultNaturePalettes: Record<NatureFamilyName, NaturePalette> = {
  // main canopy, shade canopy cluster, light highlight, accent fruit, detail trunk
  tree: { main: '#5d8a4c', shade: '#476b3a', light: '#7da86a', accent: '#d95f4b', detail: '#6e4f35' },
  // main rock, shade facet, light snow, accent pines, detail ridge strokes
  mountain: { main: '#7d8aa0', shade: '#5d6b82', light: '#f4f7f7', accent: '#47603a', detail: '#4c5a6e' },
  // main disc, shade ray shadow tone, light inner disc, accent rays, detail highlight arc
  sun: { main: '#f2c14e', shade: '#e09a3e', light: '#ffd97a', accent: '#f0a83e', detail: '#fff3d0' },
  // main crescent, shade craters, light limb highlight, accent stars, detail crater rims
  moon: { main: '#f2ecd8', shade: '#d9d0b4', light: '#fbf7ea', accent: '#f2c14e', detail: '#c4b992' },
  // main water, shade deep channel, light ripples, accent bank stones, detail bank grass
  river: { main: '#6fa8c4', shade: '#4f86a8', light: '#cfe8f2', accent: '#9aa5a0', detail: '#5d8a4c' },
  // main wall, shade roof facet/bush shade, light windows/path, accent roof/door, detail trim/bushes
  house: { main: '#f3e5cf', shade: '#b8543e', light: '#f7d98a', accent: '#c95f43', detail: '#5d8a4c' },
};

export type NatureFamilyName = 'tree' | 'mountain' | 'sun' | 'moon' | 'river' | 'house';

export interface NatureOptions {
  /** Mirror the family inside its box (same language, other handedness). */
  flip?: boolean;
  /** Tree only: draw the clustered fruit (default true). */
  fruit?: boolean;
  /** Mountain only: draw the snow cap (default true). */
  snow?: boolean;
  /** Sun only: ray count, kept even so long/short rhythm alternates (default 12). */
  rays?: number;
}

/* ------------------------------------------------------------------ */
/* Small construction helpers                                          */
/* ------------------------------------------------------------------ */

const clampBox = (box: NatureBox): NatureBox => ({
  x: Math.max(0, Math.min(1000, box.x)),
  y: Math.max(0, Math.min(1000, box.y)),
  w: Math.max(1, Math.min(1000 - Math.max(0, box.x), box.w)),
  h: Math.max(1, Math.min(1000 - Math.max(0, box.y), box.h)),
});

/** Fraction-of-box point: the design grid every family is drawn on. */
const at = (b: NatureBox) => (fx: number, fy: number): Pt =>
  [b.x + fx * b.w, b.y + fy * b.h];

const path = (
  name: string, nodes: VectorNode[], fill: string,
): VectorPath => ({ name, nodes, closed: true, fill, stroke: 'none', width: 0 });

const strokePath = (
  name: string, nodes: VectorNode[], stroke: string, width: number,
): VectorPath => ({
  name, nodes, closed: false, fill: 'none', stroke,
  width: Math.max(1, Math.min(80, width)),
  strokeStyle: { cap: 'round', join: 'round' },
});

/** Merge designed ellipses into one silhouette, simplified to budget. */
function scallopSilhouette(ellipses: VectorNode[][], budget = 34): VectorNode[] {
  const merged = shapeBuilderMerge(ellipses);
  const outline = merged.sort((a, b) => b.length - a.length)[0] ?? ellipses[0]!;
  let tol = 2;
  let result = simplifyPath(outline, tol, true);
  while (result.length > budget && tol < 60) {
    tol *= 1.5;
    result = simplifyPath(outline, tol, true);
  }
  return result;
}

/** Mirror every anchor and handle inside the box (the cloud `flip`). */
function mirrorInBox(paths: VectorPath[], b: NatureBox): VectorPath[] {
  const mx = (x: number) => 2 * b.x + b.w - x;
  return paths.map(p => ({
    ...p,
    nodes: p.nodes.map(n => ({
      x: mx(n.x), y: n.y,
      ...(n.in ? { in: [mx(n.in[0]), n.in[1]] as Pt } : {}),
      ...(n.out ? { out: [mx(n.out[0]), n.out[1]] as Pt } : {}),
    })),
  }));
}

const finish = (paths: VectorPath[], b: NatureBox, flip?: boolean): VectorPath[] =>
  flip ? mirrorInBox(paths, b) : paths;

/** Four-point sparkle (the star a human draws beside a crescent). */
function sparkle(cx: number, cy: number, r: number): VectorNode[] {
  const waist = r * 0.22;
  return smoothNodes([
    [cx, cy - r], [cx + waist, cy - waist], [cx + r, cy], [cx + waist, cy + waist],
    [cx, cy + r], [cx - waist, cy + waist], [cx - r, cy], [cx - waist, cy - waist],
  ], true, 0.55);
}

/* ------------------------------------------------------------------ */
/* Tree                                                                */
/* ------------------------------------------------------------------ */

/**
 * Canopy lobe rhythm, shared with the cloud family: main lobe 1,
 * left lobe 0.78, right lobe 0.62, two lower lobes closing the
 * silhouette so the canopy scallops all the way round, unlike the
 * cloud's calm flat base. Exported so tests (and the coordinator)
 * can assert the family rhythm instead of eyeballing it.
 */
export const TREE_CANOPY_LOBES = [
  { cx: 0.52, cy: 0.28, rx: 0.28, ry: 0.25, rhythm: 1 },
  { cx: 0.25, cy: 0.40, rx: 0.218, ry: 0.195, rhythm: 0.78 },
  { cx: 0.78, cy: 0.36, rx: 0.174, ry: 0.155, rhythm: 0.62 },
  { cx: 0.35, cy: 0.52, rx: 0.17, ry: 0.14, rhythm: 0.61 },
  { cx: 0.63, cy: 0.52, rx: 0.16, ry: 0.13, rhythm: 0.57 },
] as const;

export function designedTree(
  box: NatureBox, palette: NaturePalette = defaultNaturePalettes.tree,
  options: NatureOptions = {},
): VectorPath[] {
  const b = clampBox(box);
  const p = at(b);
  const unit = Math.min(b.w, b.h);
  const paths: VectorPath[] = [];

  // Root flare: one calm ellipse the trunk grows out of, grounding it.
  paths.push(path('Tree / root flare',
    ellipseNodes(...p(0.50, 0.965), b.w * 0.16, b.h * 0.028), palette.shade));

  // Branches first (behind canopy): tapered curves from the trunk's
  // upper third reaching INTO the three main lobes they feed — branch
  // intent, not sticks poking out of a green blob.
  const branch = (name: string, pts: Pt[], widths: number[]) =>
    paths.push(path(name, taperedCurveNodes(pts, widths), palette.detail));
  branch('Tree / branch left',
    [p(0.50, 0.62), p(0.40, 0.52), p(0.28, 0.42)],
    [unit * 0.045, unit * 0.032, unit * 0.016]);
  branch('Tree / branch right',
    [p(0.51, 0.58), p(0.63, 0.48), p(0.76, 0.38)],
    [unit * 0.042, unit * 0.030, unit * 0.015]);
  branch('Tree / branch crown',
    [p(0.505, 0.60), p(0.51, 0.44), p(0.52, 0.30)],
    [unit * 0.048, unit * 0.034, unit * 0.018]);

  // Trunk: one tapered curve, root-wide to crown-narrow, leaning a
  // breath so it reads grown, not extruded. Widths taper monotonically.
  paths.push(path('Tree / trunk', taperedCurveNodes(
    [p(0.50, 0.955), p(0.495, 0.80), p(0.505, 0.66), p(0.51, 0.52)],
    [unit * 0.11, unit * 0.085, unit * 0.062, unit * 0.042],
  ), palette.detail));

  // Bark line echoing the trunk's own curve, offset to one side.
  paths.push(strokePath('Tree / bark line', smoothNodes(
    [p(0.485, 0.92), p(0.48, 0.78), p(0.492, 0.65)], false, 0.8),
  palette.shade, unit * 0.012));

  // Canopy: the cloud scallop family merged into one silhouette.
  paths.push(path('Tree / canopy', scallopSilhouette(
    TREE_CANOPY_LOBES.map(l => ellipseNodes(...p(l.cx, l.cy), l.rx * b.w, l.ry * b.h)),
  ), palette.main));

  // Shade cluster low in the canopy, highlight cluster high-left:
  // same scallop language at smaller scale, seated inside the
  // silhouette so the canopy reads as one designed mass with a
  // light side and a shade side, flat — no gradient, no volume.
  paths.push(path('Tree / canopy shade', scallopSilhouette([
    ellipseNodes(...p(0.62, 0.50), b.w * 0.16, b.h * 0.11),
    ellipseNodes(...p(0.46, 0.545), b.w * 0.13, b.h * 0.09),
    ellipseNodes(...p(0.76, 0.46), b.w * 0.11, b.h * 0.09),
  ]), palette.shade));
  paths.push(path('Tree / canopy highlight', scallopSilhouette([
    ellipseNodes(...p(0.35, 0.205), b.w * 0.13, b.h * 0.09),
    ellipseNodes(...p(0.49, 0.145), b.w * 0.11, b.h * 0.08),
  ]), palette.light));

  // Fruit in triangular clusters of three (one high, two low — the
  // grouping a human repeats), clusters placed on lobe centres.
  if (options.fruit !== false) {
    const r = unit * 0.021;
    const clusters: Pt[] = [[0.30, 0.47], [0.58, 0.33], [0.72, 0.53]];
    clusters.forEach(([fx, fy], ci) => {
      const [cx, cy] = p(fx, fy);
      const offsets: Pt[] = [[0, -1.15], [-1.05, 0.75], [1.05, 0.75]];
      offsets.forEach(([ox, oy], i) => {
        paths.push(path(`Tree / fruit cluster ${ci + 1} fruit ${i + 1}`,
          ellipseNodes(cx + ox * r * 1.6, cy + oy * r * 1.6, r, r), palette.accent));
      });
    });
  }

  return finish(paths, b, options.flip);
}

/* ------------------------------------------------------------------ */
/* Mountain                                                            */
/* ------------------------------------------------------------------ */

/** Designed ridge stations, left base to right base (fractions). */
export const MOUNTAIN_RIDGE: readonly Pt[] = [
  [0.02, 0.88], [0.20, 0.60], [0.30, 0.64], [0.47, 0.24],
  [0.62, 0.52], [0.70, 0.46], [0.98, 0.88],
];

/** One tiered pine silhouette: three chevron tiers over a short trunk. */
function pineSilhouette(b: NatureBox, fx: number, baseY: number, s: number): VectorNode[] {
  const p = at(b);
  // s is a fraction of the box's short side, so pines keep their
  // proportions in wide or tall boxes instead of stretching.
  const unit = Math.min(b.w, b.h);
  const sx = s * unit / b.w, sy = s * unit / b.h;
  const tier = (halfW: number, y: number): Pt[] => [
    p(fx + halfW, y), p(fx + halfW * 0.38, y - sy * 0.10),
  ];
  const pts: Pt[] = [
    p(fx, baseY - sy),
    ...tier(sx * 0.34, baseY - sy * 0.62),
    ...tier(sx * 0.46, baseY - sy * 0.34),
    p(fx + sx * 0.58, baseY - sy * 0.08),
    p(fx + sx * 0.09, baseY - sy * 0.08),
    p(fx + sx * 0.09, baseY),
    p(fx - sx * 0.09, baseY),
    p(fx - sx * 0.09, baseY - sy * 0.08),
    p(fx - sx * 0.58, baseY - sy * 0.08),
    p(fx - sx * 0.46, baseY - sy * 0.34),
    p(fx - sx * 0.46 * 0.38, baseY - sy * 0.44),
    p(fx - sx * 0.34, baseY - sy * 0.62),
    p(fx - sx * 0.34 * 0.38, baseY - sy * 0.72),
  ];
  return pts.map(([x, y]) => ({ x, y }));
}

export function designedMountain(
  box: NatureBox, palette: NaturePalette = defaultNaturePalettes.mountain,
  options: NatureOptions = {},
): VectorPath[] {
  const b = clampBox(box);
  const p = at(b);
  const unit = Math.min(b.w, b.h);
  const paths: VectorPath[] = [];
  const peak = MOUNTAIN_RIDGE[3]!;

  // Main mass: the designed ridge over a shared base line. Ridge
  // anchors are corners (a peak must stay a peak); only the two long
  // slopes bow a breath outward via handles, as a pen would draw them.
  const ridgeNodes: VectorNode[] = MOUNTAIN_RIDGE.map(([fx, fy], i) => {
    const [x, y] = p(fx, fy);
    if (i === 1) return { x, y, out: p(0.255, 0.615) };
    if (i === 4) return { x, y, out: p(0.665, 0.475) };
    return { x, y };
  });
  paths.push(path('Mountain / main ridge', [
    ...ridgeNodes, { x: p(0.98, 0.96)[0], y: p(0.98, 0.96)[1] },
    { x: p(0.02, 0.96)[0], y: p(0.02, 0.96)[1] },
  ], palette.main));

  // Shade facet: the right face, split from the lit face by a spine
  // curve falling from the peak — one flat tone, designed, not a
  // gradient pretending to be volume.
  paths.push(path('Mountain / shade facet', [
    { x: p(...peak)[0], y: p(...peak)[1], out: p(0.545, 0.38) },
    { x: p(0.62, 0.52)[0], y: p(0.62, 0.52)[1], out: p(0.665, 0.475) },
    { x: p(0.70, 0.46)[0], y: p(0.70, 0.46)[1] },
    { x: p(0.98, 0.88)[0], y: p(0.98, 0.88)[1] },
    { x: p(0.98, 0.96)[0], y: p(0.98, 0.96)[1] },
    { x: p(0.58, 0.96)[0], y: p(0.58, 0.96)[1], out: p(0.545, 0.72) },
    { x: p(0.525, 0.52)[0], y: p(0.525, 0.52)[1], out: p(0.50, 0.42) },
  ], palette.shade));

  // Snow cap: top edges lie ON the ridge slopes (points interpolated
  // along peak->notch and peak->shoulder), hem is a scalloped drip
  // line of three arcs — the cap follows the mountain, it is not a
  // white triangle pasted on.
  if (options.snow !== false) {
    const onSlope = (to: Pt, t: number): Pt =>
      [peak[0] + (to[0] - peak[0]) * t, peak[1] + (to[1] - peak[1]) * t];
    const left = onSlope(MOUNTAIN_RIDGE[2]!, 0.44);   // ≈ (0.395, 0.30)
    const right = onSlope(MOUNTAIN_RIDGE[4]!, 0.65);  // ≈ (0.568, 0.30)
    const hem: Pt[] = [
      [right[0], right[1] + 0.015],
      [0.52, 0.365], [0.475, 0.315], [0.43, 0.375],
      [left[0], left[1] + 0.015],
    ];
    const capNodes: VectorNode[] = [
      { x: p(...left)[0], y: p(...left)[1] },
      { x: p(...peak)[0], y: p(...peak)[1] },
      { x: p(...right)[0], y: p(...right)[1] },
      ...hem.map(([fx, fy]): VectorNode => {
        const [x, y] = p(fx, fy);
        const k = b.w * 0.022;
        return { x, y, in: [x + k, y], out: [x - k, y] };
      }),
    ];
    paths.push(path('Mountain / snow cap', capNodes, palette.light));
  }

  // Ridge detail: two short strokes echoing the slope directions,
  // seated on the lit face like drawn rock seams.
  paths.push(strokePath('Mountain / rock seam upper', smoothNodes(
    [p(0.38, 0.40), p(0.335, 0.52), p(0.30, 0.63)], false, 0.7),
  palette.detail, unit * 0.011));
  paths.push(strokePath('Mountain / rock seam lower', smoothNodes(
    [p(0.30, 0.70), p(0.25, 0.79), p(0.21, 0.87)], false, 0.7),
  palette.detail, unit * 0.011));

  // Foothill band: one long matched curve across the base (the scene
  // horizon language), then two tiered pines standing on it.
  paths.push(path('Mountain / foothill', smoothNodes([
    p(0.0, 0.905), p(0.25, 0.85), p(0.55, 0.895), p(0.80, 0.855), p(1.0, 0.905),
    p(1.0, 1.0), p(0.0, 1.0),
  ], true, 0.4), palette.accent));
  paths.push(path('Mountain / pine left',
    pineSilhouette(b, 0.155, 0.905, 0.17), palette.accent));
  paths.push(path('Mountain / pine right',
    pineSilhouette(b, 0.845, 0.895, 0.13), palette.accent));

  return finish(paths, b, options.flip);
}

/* ------------------------------------------------------------------ */
/* Sun and moon                                                        */
/* ------------------------------------------------------------------ */

/** Ray length rhythm: long rays 1, short rays 0.68, strictly alternating. */
export const SUN_RAY_RHYTHM = { long: 1, short: 0.68 } as const;

export function designedSun(
  box: NatureBox, palette: NaturePalette = defaultNaturePalettes.sun,
  options: NatureOptions = {},
): VectorPath[] {
  const b = clampBox(box);
  const unit = Math.min(b.w, b.h);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const discR = unit * 0.365;
  const rayInner = unit * 0.405;
  const rayLong = unit * 0.485;
  const count = Math.max(6, Math.round((options.rays ?? 12) / 2) * 2);
  const paths: VectorPath[] = [];

  // Ray family first (behind disc): each ray one tapered petal —
  // wide base, rounded tip — lengths alternating long/short so the
  // sun has rhythm, not a gear's uniform teeth.
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    const long = i % 2 === 0;
    const tipR = rayInner + (rayLong - rayInner) * (long ? SUN_RAY_RHYTHM.long : SUN_RAY_RHYTHM.short);
    const halfW = unit * (long ? 0.052 : 0.044);
    const dir: Pt = [Math.cos(angle), Math.sin(angle)];
    const perp: Pt = [-dir[1], dir[0]];
    const baseC: Pt = [cx + dir[0] * rayInner, cy + dir[1] * rayInner];
    paths.push(path(`Sun / ray ${i + 1} ${long ? 'long' : 'short'}`, smoothNodes([
      [baseC[0] + perp[0] * halfW, baseC[1] + perp[1] * halfW],
      [cx + dir[0] * tipR, cy + dir[1] * tipR],
      [baseC[0] - perp[0] * halfW, baseC[1] - perp[1] * halfW],
    ], true, 0.72), long ? palette.accent : palette.shade));
  }

  // Disc, inner disc, and one highlight arc following the disc's own
  // curve — concentric intent, flat tones.
  paths.push(path('Sun / disc', ellipseNodes(cx, cy, discR, discR), palette.main));
  paths.push(path('Sun / inner disc',
    ellipseNodes(cx, cy, discR * 0.78, discR * 0.78), palette.light));
  const arcR = discR * 0.58;
  const arcPts: Pt[] = [200, 245, 290].map(deg => {
    const a = (deg * Math.PI) / 180;
    return [cx + Math.cos(a) * arcR, cy + Math.sin(a) * arcR];
  });
  paths.push(strokePath('Sun / highlight arc',
    smoothNodes(arcPts, false, 0.9), palette.detail, unit * 0.016));

  return paths;
}

export function designedMoon(
  box: NatureBox, palette: NaturePalette = defaultNaturePalettes.moon,
  options: NatureOptions = {},
): VectorPath[] {
  const b = clampBox(box);
  const unit = Math.min(b.w, b.h);
  const cx = b.x + b.w * 0.44, cy = b.y + b.h * 0.50;
  const r = unit * 0.40;
  const paths: VectorPath[] = [];

  // True crescent: Pathfinder subtract — an offset cutter disc removed
  // from the moon disc, exactly the Illustrator construction. The
  // cutter sits up-right so the crescent opens that way with tapered
  // horns; simplify keeps it inside the editable budget.
  const outer = ellipseNodes(cx, cy, r, r);
  const cutter = ellipseNodes(cx + r * 0.45, cy - r * 0.18, r * 0.88, r * 0.88);
  const subtracted = pathfinder('subtract', outer, cutter);
  const crescent = subtracted.sort((a, c) => c.length - a.length)[0] ?? outer;
  let tol = Math.max(1.5, unit * 0.004);
  let crescentNodes = simplifyPath(crescent, tol, true);
  while (crescentNodes.length > 36 && tol < unit * 0.06) {
    tol *= 1.5;
    crescentNodes = simplifyPath(crescent, tol, true);
  }
  paths.push(path('Moon / crescent', crescentNodes, palette.main));

  // Craters seated on the limb where the crescent is thickest,
  // sizes in descending rhythm down the curve.
  const craters: Array<[number, number, number]> = [
    [-0.62, -0.38, 0.085], [-0.74, 0.05, 0.11], [-0.55, 0.48, 0.07],
  ];
  craters.forEach(([fx, fy, fr], i) => {
    paths.push(path(`Moon / crater ${i + 1}`,
      ellipseNodes(cx + fx * r, cy + fy * r, fr * r, fr * r), palette.shade));
  });

  // Limb highlight arc echoing the outer curve.
  const arcR = r * 0.86;
  const arcPts: Pt[] = [140, 180, 220].map(deg => {
    const a = (deg * Math.PI) / 180;
    return [cx + Math.cos(a) * arcR, cy + Math.sin(a) * arcR];
  });
  paths.push(strokePath('Moon / limb highlight',
    smoothNodes(arcPts, false, 0.9), palette.light, unit * 0.014));

  // Two sparkle stars in the open side of the crescent, big/small pair.
  paths.push(path('Moon / star large',
    sparkle(b.x + b.w * 0.80, b.y + b.h * 0.24, unit * 0.075), palette.accent));
  paths.push(path('Moon / star small',
    sparkle(b.x + b.w * 0.68, b.y + b.h * 0.62, unit * 0.048), palette.accent));

  return finish(paths, b, options.flip);
}

/* ------------------------------------------------------------------ */
/* River                                                               */
/* ------------------------------------------------------------------ */

/**
 * River stations top (horizon) to bottom (foreground): centreline
 * swings in one S, half-width grows monotonically — the perspective
 * widening a human draws. Exported for rhythm/proportion tests.
 */
export const RIVER_STATIONS: readonly { cx: number; cy: number; halfW: number }[] = [
  { cx: 0.56, cy: 0.02, halfW: 0.035 },
  { cx: 0.47, cy: 0.24, halfW: 0.065 },
  { cx: 0.55, cy: 0.47, halfW: 0.105 },
  { cx: 0.44, cy: 0.72, halfW: 0.155 },
  { cx: 0.50, cy: 0.98, halfW: 0.215 },
];

export function designedRiver(
  box: NatureBox, palette: NaturePalette = defaultNaturePalettes.river,
  options: NatureOptions = {},
): VectorPath[] {
  const b = clampBox(box);
  const p = at(b);
  const unit = Math.min(b.w, b.h);
  const paths: VectorPath[] = [];

  // Winding band: left bank down, right bank back up, one smooth
  // closed curve — banks are matched echoes of the same centreline.
  const leftBank = RIVER_STATIONS.map(s => p(s.cx - s.halfW, s.cy));
  const rightBank = [...RIVER_STATIONS].reverse().map(s => p(s.cx + s.halfW, s.cy));
  paths.push(path('River / water band',
    smoothNodes([...leftBank, ...rightBank], true, 0.75), palette.main));

  // Deep channel: the same band at 55% width, offset a breath toward
  // the inside of the bend — flat depth cue, same curve language.
  const deepLeft = RIVER_STATIONS.map(s => p(s.cx - s.halfW * 0.55 + 0.012, s.cy));
  const deepRight = [...RIVER_STATIONS].reverse()
    .map(s => p(s.cx + s.halfW * 0.55 + 0.012, s.cy));
  paths.push(path('River / deep channel',
    smoothNodes([...deepLeft, ...deepRight], true, 0.75), palette.shade));

  // Ripple arcs echoing the banks: each arc spans a fixed share of
  // the LOCAL river width at its station and bows downstream, so
  // ripples grow with the river instead of repeating one squiggle.
  const rippleStations = [0.16, 0.36, 0.57, 0.78, 0.92];
  rippleStations.forEach((fy, i) => {
    // Interpolate centre/half-width between the designed stations.
    let cx = RIVER_STATIONS[0]!.cx, halfW = RIVER_STATIONS[0]!.halfW;
    for (let s = 0; s < RIVER_STATIONS.length - 1; s++) {
      const a = RIVER_STATIONS[s]!, c = RIVER_STATIONS[s + 1]!;
      if (fy >= a.cy && fy <= c.cy) {
        const t = (fy - a.cy) / (c.cy - a.cy);
        cx = a.cx + (c.cx - a.cx) * t;
        halfW = a.halfW + (c.halfW - a.halfW) * t;
      }
    }
    const span = halfW * (i % 2 === 0 ? 0.62 : 0.46);
    const shift = (i % 2 === 0 ? -0.18 : 0.2) * halfW;
    paths.push(strokePath(`River / ripple ${i + 1}`, smoothNodes([
      p(cx + shift - span, fy),
      p(cx + shift, fy + 0.022 + halfW * 0.10),
      p(cx + shift + span, fy),
    ], false, 0.85), palette.light, unit * (0.010 + halfW * 0.035)));
  });

  // Bank stones in clustered pairs where the bank curves, and grass
  // tufts (three tapered blades from one root) on the outer banks.
  const stones: Array<[number, number, number]> = [
    [0.345, 0.30, 0.030], [0.30, 0.335, 0.021],
    [0.70, 0.55, 0.036], [0.745, 0.59, 0.024],
    [0.225, 0.80, 0.042], [0.175, 0.845, 0.028],
  ];
  stones.forEach(([fx, fy, fr], i) => {
    paths.push(path(`River / bank stone ${i + 1}`,
      ellipseNodes(...p(fx, fy), fr * b.w, fr * b.h * 0.72), palette.accent));
  });
  const tuft = (name: string, fx: number, fy: number, s: number) => {
    [-1, 0, 1].forEach((k, i) => {
      paths.push(path(`${name} blade ${i + 1}`, taperedCurveNodes(
        [p(fx, fy), p(fx + k * 0.016 * s, fy - 0.045 * s), p(fx + k * 0.030 * s, fy - 0.085 * s)],
        [unit * 0.014 * s, unit * 0.010 * s, unit * 0.004 * s],
      ), palette.detail));
    });
  };
  tuft('River / grass tuft left', 0.315, 0.46, 1);
  tuft('River / grass tuft right', 0.725, 0.72, 1.25);

  return finish(paths, b, options.flip);
}

/* ------------------------------------------------------------------ */
/* House                                                               */
/* ------------------------------------------------------------------ */

/**
 * Human house proportions (fractions of box), exported for tests:
 * wall 0.56 wide, roof overhangs the wall by 0.09 a side, door
 * 0.115 x 0.225 (≈1 : 1.96), windows square (size is a fraction
 * of the box's short side) and sill-aligned.
 */
export const HOUSE_PROPORTIONS = {
  wall: { x0: 0.22, x1: 0.78, y0: 0.46, y1: 0.845 },
  roof: { eaveX0: 0.13, eaveX1: 0.87, eaveY: 0.465, peakX: 0.50, peakY: 0.235 },
  door: { x0: 0.4425, x1: 0.5575, y0: 0.62, y1: 0.845 },
  window: { size: 0.135, y0: 0.545, leftCx: 0.3325, rightCx: 0.6675 },
  chimney: { x0: 0.575, x1: 0.64, topY: 0.14 },
} as const;

export function designedHouse(
  box: NatureBox, palette: NaturePalette = defaultNaturePalettes.house,
  options: NatureOptions = {},
): VectorPath[] {
  const b = clampBox(box);
  const p = at(b);
  const unit = Math.min(b.w, b.h);
  const H = HOUSE_PROPORTIONS;
  const paths: VectorPath[] = [];
  const rect = (name: string, fx: number, fy: number, fw: number, fh: number,
    fill: string, r = 0.008) =>
    paths.push(path(name, roundedRectNodes(
      b.x + fx * b.w, b.y + fy * b.h, fw * b.w, fh * b.h,
      Math.min(r * unit, fw * b.w / 2, fh * b.h / 2)), fill));

  // No invented smoke: only prompt-asked atmosphere is drawn.
  // Chimney breaking the right roof slope, with a cap slab wider
  // than the shaft — drawn before the roof so the slope tucks it in,
  // cap redrawn after the roof below.
  rect('House / chimney', H.chimney.x0, H.chimney.topY,
    H.chimney.x1 - H.chimney.x0, 0.27, palette.shade, 0.006);

  // Wall, then a plinth band along its foot so the house sits down.
  rect('House / wall', H.wall.x0, H.wall.y0,
    H.wall.x1 - H.wall.x0, H.wall.y1 - H.wall.y0, palette.main, 0.01);
  // 3/4 perspective: darker side wall + roof side plane so the
  // house reads as a volume, not a flat front card.
  paths.push(path('House / side wall', [
    { x: p(H.wall.x1, H.wall.y0)[0], y: p(H.wall.x1, H.wall.y0)[1] },
    { x: p(H.wall.x1 + 0.14, H.wall.y0 + 0.05)[0], y: p(H.wall.x1 + 0.14, H.wall.y0 + 0.05)[1] },
    { x: p(H.wall.x1 + 0.14, H.wall.y1)[0], y: p(H.wall.x1 + 0.14, H.wall.y1)[1] },
    { x: p(H.wall.x1, H.wall.y1)[0], y: p(H.wall.x1, H.wall.y1)[1] },
  ], palette.shade));
  rect('House / plinth', H.wall.x0 - 0.012, H.wall.y1 - 0.035,
    (H.wall.x1 - H.wall.x0) + 0.024, 0.035, palette.shade, 0.008);

  // Roof: one designed pitch with overhang; right slope in the shade
  // tone split at the ridge, eave line given a soft thickness band.
  const roofNodes = (x0: number, x1: number): VectorNode[] => [
    { x: p(x0, H.roof.eaveY)[0], y: p(x0, H.roof.eaveY)[1] },
    { x: p(H.roof.peakX - 0.11, H.roof.peakY)[0], y: p(H.roof.peakX - 0.11, H.roof.peakY)[1] },
    { x: p(H.roof.peakX + 0.11, H.roof.peakY)[0], y: p(H.roof.peakX + 0.11, H.roof.peakY)[1] },
    { x: p(x1, H.roof.eaveY)[0], y: p(x1, H.roof.eaveY)[1] },
    { x: p(x1, H.roof.eaveY + 0.028)[0], y: p(x1, H.roof.eaveY + 0.028)[1] },
    { x: p(x0, H.roof.eaveY + 0.028)[0], y: p(x0, H.roof.eaveY + 0.028)[1] },
  ];
  paths.push(path('House / roof', roofNodes(H.roof.eaveX0, H.roof.eaveX1), palette.accent));
  paths.push(path('House / roof shade slope', [
    { x: p(H.roof.peakX + 0.11, H.roof.peakY)[0], y: p(H.roof.peakX + 0.11, H.roof.peakY)[1] },
    { x: p(H.roof.eaveX1, H.roof.eaveY)[0], y: p(H.roof.eaveX1, H.roof.eaveY)[1] },
    { x: p(H.roof.eaveX1, H.roof.eaveY + 0.028)[0], y: p(H.roof.eaveX1, H.roof.eaveY + 0.028)[1] },
    { x: p(H.roof.peakX + 0.02, H.roof.eaveY + 0.028)[0], y: p(H.roof.peakX + 0.02, H.roof.eaveY + 0.028)[1] },
  ], palette.shade));

  // Tile arcs: two rows echoing each slope's angle, seated on the
  // roof — detail that follows the form instead of a pattern fill.
  const tileRow = (name: string, side: -1 | 1, t: number) => {
    const y = H.roof.peakY + (H.roof.eaveY - H.roof.peakY) * t;
    const xEdge = H.roof.peakX + side * (H.roof.eaveX1 - H.roof.peakX) * t;
    paths.push(strokePath(name, smoothNodes([
      p(H.roof.peakX + side * 0.03, y + 0.012),
      p((H.roof.peakX + xEdge) / 2, y + 0.030),
      p(xEdge - side * 0.035, y + 0.012),
    ], false, 0.8), palette.shade, unit * 0.010));
  };
  // Clean poster roof: no tile scribble rows; the shade slope
  // alone carries the pitch.
  void tileRow;

  // Chimney cap slab over the roof line.
  rect('House / chimney cap', H.chimney.x0 - 0.014, H.chimney.topY - 0.018,
    (H.chimney.x1 - H.chimney.x0) + 0.028, 0.026, palette.accent, 0.008);

  // Door: arched top (the cottage door a human draws), frame echo,
  // knob dot, doorstep. Proportions from HOUSE_PROPORTIONS.
  const doorW = H.door.x1 - H.door.x0, doorH = H.door.y1 - H.door.y0;
  rect('House / door frame', H.door.x0 - 0.016, H.door.y0 - 0.016,
    doorW + 0.032, doorH + 0.016, palette.shade, 0.03);
  paths.push(path('House / door', smoothNodes([
    p(H.door.x0, H.door.y1), p(H.door.x0, H.door.y0 + doorW * 0.42),
    p(0.50, H.door.y0), p(H.door.x1, H.door.y0 + doorW * 0.42),
    p(H.door.x1, H.door.y1),
  ], true, 0.55), palette.accent));
  paths.push(path('House / door knob',
    ellipseNodes(...p(H.door.x1 - 0.022, 0.745), unit * 0.011, unit * 0.011),
    palette.light));
  rect('House / doorstep', H.door.x0 - 0.035, H.door.y1,
    doorW + 0.07, 0.022, palette.shade, 0.008);

  // Windows: square, sill-aligned pair with muntin crosses and sills.
  const win = (name: string, cxF: number) => {
    // Square in pixels: size is a fraction of the box's short side,
    // so windows never stretch into rectangles in a wide/tall box.
    const sPx = H.window.size * unit;
    const sw = sPx / b.w, sh = sPx / b.h;
    const fx = cxF - sw / 2, fy = H.window.y0;
    const padX = 0.014 * unit / b.w, padY = 0.014 * unit / b.h;
    rect(`${name} frame`, fx - padX, fy - padY, sw + padX * 2, sh + padY * 2, palette.shade, 0.012);
    rect(`${name} glass`, fx, fy, sw, sh, palette.light, 0.008);
    paths.push(strokePath(`${name} muntin vertical`,
      [{ x: p(cxF, fy)[0], y: p(cxF, fy)[1] },
       { x: p(cxF, fy + sh)[0], y: p(cxF, fy + sh)[1] }],
      palette.shade, unit * 0.009));
    paths.push(strokePath(`${name} muntin horizontal`,
      [{ x: p(fx, fy + sh / 2)[0], y: p(fx, fy + sh / 2)[1] },
       { x: p(fx + sw, fy + sh / 2)[0], y: p(fx + sw, fy + sh / 2)[1] }],
      palette.shade, unit * 0.009));
    rect(`${name} sill`, fx - padX * 1.6, fy + sh + padY,
      sw + padX * 3.2, 0.02 * unit / b.h, palette.shade, 0.007);
  };
  win('House / window left', H.window.leftCx);
  win('House / window right', H.window.rightCx);

  // Path widening from the doorstep to the foreground, curved sides,
  // with stepping stones shrinking toward the door (perspective).
  paths.push(path('House / garden path', smoothNodes([
    p(0.452, 0.862), p(0.425, 0.93), p(0.375, 0.995),
    p(0.625, 0.995), p(0.575, 0.93), p(0.548, 0.862),
  ], true, 0.6), palette.light));
  const stones: Array<[number, number, number]> = [
    [0.50, 0.895, 0.030], [0.495, 0.938, 0.040], [0.505, 0.974, 0.048],
  ];
  stones.forEach(([fx, fy, fr], i) => {
    paths.push(path(`House / stepping stone ${i + 1}`,
      ellipseNodes(...p(fx, fy), fr * b.w, fr * b.h * 0.42), palette.shade));
  });

  // Bushes at the wall foot in the scallop family (cloud/tree
  // language at garden scale), flanking the path, never blocking it.
  const bush = (name: string, cx: number, flipLobes: boolean) => {
    const lobes = [
      { dx: 0, cy: 0.795, rx: 0.085, ry: 0.055 },
      { dx: -0.075, cy: 0.82, rx: 0.062, ry: 0.045 },
      { dx: 0.075, cy: 0.82, rx: 0.052, ry: 0.04 },
    ].map(l => ({ ...l, dx: flipLobes ? -l.dx : l.dx }));
    paths.push(path(name, scallopSilhouette(
      lobes.map(l => ellipseNodes(...p(cx + l.dx, l.cy), l.rx * b.w, l.ry * b.h)),
    ), palette.detail));
  };
  bush('House / bush left', 0.265, false);
  bush('House / bush right', 0.735, true);

  return finish(paths, b, options.flip);
}

/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */

/** All nature families by name, for scene builders to place by subject. */
export const natureFamilies: Record<
  NatureFamilyName,
  (box: NatureBox, palette?: NaturePalette, options?: NatureOptions) => VectorPath[]
> = {
  tree: designedTree,
  mountain: designedMountain,
  sun: designedSun,
  moon: designedMoon,
  river: designedRiver,
  house: designedHouse,
};
