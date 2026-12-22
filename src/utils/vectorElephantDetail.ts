import type { VectorNode, VectorPath } from './vectorForge';
import { smoothNodes, taperedCurveNodes, type Pt } from './vectorShapeLanguage';

/**
 * Human-illustrator elephant detail system.
 *
 * The previous elephant read as machine-joined: the ear spanned ~0.53 of
 * body height and swallowed the blanket edge, wrinkles sat wherever, and
 * pattern was stamped on a straight grid. This module encodes the choices
 * a person drawing in Illustrator actually makes, as deterministic rules:
 *
 * - PROPORTION FIRST. Ear height is locked to 0.42–0.50 of standing body
 *   height (default 0.46, an Indian-elephant ear), width 0.78 of its
 *   height, front edge tucked behind the eye line. It can never balloon.
 * - MATCHED PARTS. The inner ear is the SAME designed fan outline under
 *   one scale transform about the ear root, so its margin is thicker at
 *   the rear/bottom edge exactly as an inset offset path would be.
 * - DETAIL WHERE ANATOMY FOLDS. Wrinkles are nested arcs echoing the
 *   shoulder and hip curves, rings across leg joints that narrow with the
 *   leg taper, and trunk rings whose spacing DECREASES toward the tip
 *   (the trunk compresses there) while their stroke thins with its width.
 * - PATTERN FOLLOWS THE DRAPE. Blanket motifs are placed by depth
 *   fraction between the top (back) curve and the hem curve, so rows ride
 *   the sag of the back instead of floating on a rectangular grid; a
 *   motif is only emitted when it fits wholly inside the inset border —
 *   the same judgement as clipping pattern inside a shape in Illustrator.
 * - RHYTHM, NOT RANDOMNESS. Toenails shrink front-to-back, fringe tassels
 *   alternate long/short, tail strands follow a fixed length rhythm with
 *   the centre strand longest. No seeded scatter anywhere.
 *
 * Flat 2D only: solid fills and round-capped strokes, no gradients, no
 * text. Every builder returns plain VectorPath[] (≤48 nodes each, coords
 * inside the 1000×1000 frame) in back-to-front order within its group, so
 * the coordinator can splice groups into the elephant at the right depth:
 * tail tuft behind the body, blanket + wrinkles over the flank, ear over
 * the blanket edge, eye and trunk rings last.
 *
 * Coordinate contract: a "body box" is the standing silhouette box —
 * rump to forehead, top of back to sole of foot, excluding trunk and
 * tail. Canonical facing is RIGHT (head at +x); `facing: 'left'` mirrors
 * the finished group about the relevant box centre. Override points in
 * ElephantDetailOptions are given in canonical (facing-right) space.
 */

export interface ElephantBBox { x: number; y: number; width: number; height: number }
export type ElephantFacing = 'right' | 'left';

export interface ElephantDetailPalette {
  hide: string;        // main hide tone (ear outer, brow base)
  hidePanel: string;   // slightly deeper panel tone (ear outer in flat style)
  hideDeep: string;    // wrinkle / fold line colour
  innerEar: string;
  innerEarDeep: string;
  eyeWhite: string;
  eye: string;         // iris
  pupil: string;
  eyeLight: string;
  ivory: string;       // toenails
  blanket: string;
  blanketDark: string; // border, woven stripes
  blanketAccent: string; // motifs, fringe
  tailTuft: string;
  tailTuftDeep: string;
}

/** Matches the existing elephant builder's flat palette. */
export const defaultElephantDetailPalette: ElephantDetailPalette = {
  hide: '#7f8ab5', hidePanel: '#6d779e', hideDeep: '#454e6e',
  innerEar: '#c48f83', innerEarDeep: '#a96f66',
  eyeWhite: '#f7f2e6', eye: '#3a4666', pupil: '#1d2436', eyeLight: '#ffffff',
  ivory: '#f3ead8',
  blanket: '#20544e', blanketDark: '#143a36', blanketAccent: '#e3b45e',
  tailTuft: '#454e6e', tailTuftDeep: '#333d4f',
};

export const ELEPHANT_EAR_RATIO_MIN = 0.42;
export const ELEPHANT_EAR_RATIO_MAX = 0.5;
export const ELEPHANT_EAR_RATIO_DEFAULT = 0.46;

type PaletteArg = Partial<ElephantDetailPalette> | undefined;
const pal = (p: PaletteArg): ElephantDetailPalette => ({ ...defaultElephantDetailPalette, ...p });
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const validBox = (b: ElephantBBox) => b.width > 0 && b.height > 0
  && [b.x, b.y, b.width, b.height].every(Number.isFinite);

/* ------------------------------------------------------------------ */
/* Path construction helpers                                           */
/* ------------------------------------------------------------------ */

function cleanNodes(nodes: VectorNode[]): VectorNode[] {
  return nodes.slice(0, 48).map(n => ({
    x: r2(clamp(n.x, 0, 1000)), y: r2(clamp(n.y, 0, 1000)),
    ...(n.in ? { in: [r2(clamp(n.in[0], -1000, 2000)), r2(clamp(n.in[1], -1000, 2000))] as Pt } : {}),
    ...(n.out ? { out: [r2(clamp(n.out[0], -1000, 2000)), r2(clamp(n.out[1], -1000, 2000))] as Pt } : {}),
  }));
}

function filled(name: string, nodes: VectorNode[], fill: string): VectorPath {
  return { name, nodes: cleanNodes(nodes), closed: true, fill, stroke: 'none', width: 0 };
}

function stroked(name: string, pts: Pt[], stroke: string, width: number, closed = false): VectorPath {
  return {
    name, nodes: cleanNodes(smoothNodes(pts, closed, 0.9)), closed,
    fill: 'none', stroke, width: r2(clamp(width, 0.5, 80)),
    strokeStyle: { cap: 'round', join: 'round' },
  };
}

/** Disjoint same-fill shapes as compound paths (≤8 contours each), the way
 *  an illustrator keeps a motif row as one editable object. */
function compound(name: string, shapes: VectorNode[][], fill: string): VectorPath[] {
  const out: VectorPath[] = [];
  for (let i = 0; i < shapes.length; i += 8) {
    const chunk = shapes.slice(i, i + 8);
    out.push({
      name: shapes.length > 8 ? `${name} ${Math.floor(i / 8) + 1}` : name,
      nodes: cleanNodes(chunk[0]),
      ...(chunk.length > 1 ? { contours: chunk.slice(1).map(cleanNodes), fillRule: 'evenodd' as const } : {}),
      closed: true, fill, stroke: 'none', width: 0,
    });
  }
  return out;
}

function ellipseNodes(cx: number, cy: number, rx: number, ry: number): VectorNode[] {
  const k = 0.5523;
  return [
    { x: cx + rx, y: cy, in: [cx + rx, cy - ry * k], out: [cx + rx, cy + ry * k] },
    { x: cx, y: cy + ry, in: [cx + rx * k, cy + ry], out: [cx - rx * k, cy + ry] },
    { x: cx - rx, y: cy, in: [cx - rx, cy + ry * k], out: [cx - rx, cy - ry * k] },
    { x: cx, y: cy - ry, in: [cx - rx * k, cy - ry], out: [cx + rx * k, cy - ry] },
  ];
}

function mirrorPaths(paths: VectorPath[], cx: number): VectorPath[] {
  const mx = (x: number) => r2(2 * cx - x);
  const flip = (nodes: VectorNode[]) => nodes.map(n => ({
    x: mx(n.x), y: n.y,
    ...(n.in ? { in: [mx(n.in[0]), n.in[1]] as Pt } : {}),
    ...(n.out ? { out: [mx(n.out[0]), n.out[1]] as Pt } : {}),
  }));
  return paths.map(p => ({
    ...p, nodes: flip(p.nodes),
    ...(p.contours ? { contours: p.contours.map(flip) } : {}),
  }));
}

const maybeMirror = (paths: VectorPath[], facing: ElephantFacing | undefined, cx: number) =>
  facing === 'left' ? mirrorPaths(paths, cx) : paths;

/* ------------------------------------------------------------------ */
/* Ear — proportion-locked designed fan                                */
/* ------------------------------------------------------------------ */

/**
 * The ear box for a body box. Height is the ratio (clamped to
 * 0.42–0.50) of standing body height; width is 0.78 of ear height; the
 * front edge sits at 0.78 of body width (behind the eye) and the top
 * just below the back line, so the ear overlaps the shoulder, never the
 * whole flank.
 */
export function elephantEarBox(
  bodyBox: ElephantBBox,
  opts: { earRatio?: number; facing?: ElephantFacing } = {},
): ElephantBBox {
  const ratio = clamp(opts.earRatio ?? ELEPHANT_EAR_RATIO_DEFAULT,
    ELEPHANT_EAR_RATIO_MIN, ELEPHANT_EAR_RATIO_MAX);
  const height = ratio * bodyBox.height;
  const width = height * 0.78;
  const frontEdge = bodyBox.x + bodyBox.width * 0.78;
  const box = {
    x: frontEdge - width,
    y: bodyBox.y + bodyBox.height * 0.045,
    width, height,
  };
  if (opts.facing === 'left') {
    box.x = 2 * (bodyBox.x + bodyBox.width / 2) - box.x - box.width;
  }
  return box;
}

/** Designed fan outline in unit space: attachment at top-front, broad
 *  convex rear edge, soft scalloped bottom coming to a low rear point,
 *  concave front edge where it meets the cheek. One shape, drawn once —
 *  the inner ear reuses it under a transform. */
const EAR_UNIT: Pt[] = [
  [0.84, 0.03], [0.56, 0.00], [0.28, 0.07], [0.09, 0.24],
  [0.01, 0.46], [0.07, 0.68], [0.20, 0.86], [0.36, 1.00],
  [0.52, 0.90], [0.70, 0.72], [0.82, 0.48], [0.88, 0.24],
];
/** Ear root: folds radiate from here; inner-ear transform anchors here. */
const EAR_ROOT: Pt = [0.78, 0.30];

export function elephantEarPaths(
  bodyBox: ElephantBBox,
  palette?: PaletteArg,
  opts: { earRatio?: number; facing?: ElephantFacing } = {},
): VectorPath[] {
  if (!validBox(bodyBox)) return [];
  const p = pal(palette);
  const box = elephantEarBox(bodyBox, { earRatio: opts.earRatio });
  const place = (pts: Pt[], sx = 1, sy = 1): Pt[] => pts.map(([ux, uy]) => [
    box.x + (EAR_ROOT[0] + (ux - EAR_ROOT[0]) * sx) * box.width,
    box.y + (EAR_ROOT[1] + (uy - EAR_ROOT[1]) * sy) * box.height,
  ]);
  const foldWidth = clamp(box.height * 0.016, 2, 7);
  const root = place([EAR_ROOT])[0];
  // Fold creases radiate from the root toward the rear/bottom edge,
  // shortening as they sweep down — skin folding over its attachment.
  const foldEnds: Pt[] = [[0.16, 0.36], [0.20, 0.60], [0.36, 0.84]];
  const paths: VectorPath[] = [
    filled('Elephant detail / ear', smoothNodes(place(EAR_UNIT), true, 0.85), p.hidePanel),
    // Inner ear: identical fan, scaled 0.66 × 0.72 about the root, so the
    // visible rim is thickest along the rear and bottom edges.
    filled('Elephant detail / inner ear', smoothNodes(place(EAR_UNIT, 0.66, 0.72), true, 0.85), p.innerEar),
    ...foldEnds.map((end, i) => {
      const [ex, ey] = place([end], 0.66, 0.72)[0];
      const mid: Pt = [(root[0] + ex) / 2, (root[1] + ey) / 2 - box.height * 0.03];
      return stroked(`Elephant detail / ear fold ${i + 1}`,
        [[root[0] - box.width * 0.06, root[1] + i * box.height * 0.05], mid, [ex, ey]],
        p.innerEarDeep, foldWidth * (1 - i * 0.15));
    }),
  ];
  return maybeMirror(paths, opts.facing, bodyBox.x + bodyBox.width / 2);
}

/* ------------------------------------------------------------------ */
/* Wrinkles — where anatomy folds                                      */
/* ------------------------------------------------------------------ */

/**
 * Flank wrinkles for a body box: nested arcs echoing the shoulder curve
 * (three, shortening inward), hip fold arcs, a neck fold behind the jaw,
 * a belly crease, and short creases where the legs leave the body.
 * Nothing is placed on open flank where skin does not fold.
 */
export function elephantBodyWrinklePaths(
  bodyBox: ElephantBBox,
  palette?: PaletteArg,
  opts: { facing?: ElephantFacing } = {},
): VectorPath[] {
  if (!validBox(bodyBox)) return [];
  const p = pal(palette);
  const { x, y, width: w, height: h } = bodyBox;
  const lw = clamp(h * 0.011, 2.5, 9);
  const arc = (name: string, fx: number, fy0: number, fy1: number, bow: number, width: number) =>
    stroked(name, [
      [x + fx * w, y + fy0 * h],
      [x + (fx + bow) * w, y + ((fy0 + fy1) / 2) * h],
      [x + fx * w, y + fy1 * h],
    ], p.hideDeep, width);
  const paths: VectorPath[] = [
    // Shoulder: three nested echoes of the shoulder curve, bowing rearward.
    arc('Elephant detail / shoulder fold 1', 0.705, 0.34, 0.68, -0.035, lw),
    arc('Elephant detail / shoulder fold 2', 0.735, 0.38, 0.64, -0.030, lw * 0.85),
    arc('Elephant detail / shoulder fold 3', 0.762, 0.42, 0.60, -0.025, lw * 0.7),
    // Hip: two arcs wrapping the thigh, bowing rearward around it.
    arc('Elephant detail / hip fold 1', 0.165, 0.36, 0.66, -0.032, lw),
    arc('Elephant detail / hip fold 2', 0.195, 0.40, 0.62, -0.027, lw * 0.85),
    // Neck fold behind the jaw, in front of the ear's front edge.
    arc('Elephant detail / neck fold', 0.805, 0.30, 0.52, -0.020, lw * 0.85),
    // Belly crease: one calm horizontal sag between the legs.
    stroked('Elephant detail / belly crease', [
      [x + 0.34 * w, y + 0.695 * h],
      [x + 0.46 * w, y + 0.72 * h],
      [x + 0.58 * w, y + 0.695 * h],
    ], p.hideDeep, lw * 0.8),
    // Short diagonal creases where each leg leaves the body mass.
    stroked('Elephant detail / front leg crease', [
      [x + 0.60 * w, y + 0.60 * h], [x + 0.645 * w, y + 0.66 * h], [x + 0.685 * w, y + 0.715 * h],
    ], p.hideDeep, lw * 0.8),
    stroked('Elephant detail / back leg crease', [
      [x + 0.075 * w, y + 0.60 * h], [x + 0.12 * w, y + 0.66 * h], [x + 0.16 * w, y + 0.715 * h],
    ], p.hideDeep, lw * 0.8),
  ];
  return maybeMirror(paths, opts.facing, x + w / 2);
}

/**
 * Leg-joint wrinkles for one leg box (top of visible leg to sole):
 * rings at knee, cannon and ankle that narrow as the leg tapers, each
 * bowing slightly downward like skin settling over the joint.
 */
export function elephantLegWrinklePaths(legBox: ElephantBBox, palette?: PaletteArg): VectorPath[] {
  if (!validBox(legBox)) return [];
  const p = pal(palette);
  const { x, y, width: w, height: h } = legBox;
  const cx = x + w / 2;
  const joints: Array<[number, number, string]> = [
    [0.46, 0.46, 'knee'], [0.64, 0.43, 'cannon'], [0.80, 0.40, 'ankle'], [0.90, 0.34, 'fetlock'],
  ];
  return joints.map(([fy, half, label], i) => stroked(
    `Elephant detail / leg ${label} wrinkle`,
    [
      [cx - half * w, y + fy * h],
      [cx, y + fy * h + h * 0.035],
      [cx + half * w, y + fy * h],
    ],
    p.hideDeep, clamp(w * 0.055, 2, 8) * (1 - i * 0.12),
  ));
}

/**
 * Trunk-ring stations as fractions of trunk arc length. Gaps decrease
 * monotonically toward the tip: rings crowd where the trunk narrows and
 * curls, and spread where it is thick — never evenly stamped.
 */
export function trunkRingStations(count = 7): number[] {
  const n = clamp(Math.round(count), 2, 16);
  return Array.from({ length: n }, (_, i) => {
    const u = i / (n - 1);
    return 0.12 + 0.80 * (1 - Math.pow(1 - u, 1.35));
  });
}

/**
 * Rings across a trunk centreline. Each ring is perpendicular to the
 * local tangent, inset from the trunk edges, bowed toward the tip, and
 * stroked thinner as the trunk tapers. `widths` align with centreline
 * points (the last width repeats if the array is short).
 */
export function elephantTrunkRingPaths(
  centreline: Pt[],
  widths: number[],
  palette?: PaletteArg,
  opts: { count?: number } = {},
): VectorPath[] {
  if (centreline.length < 2 || widths.length === 0) return [];
  const p = pal(palette);
  const segLen: number[] = [];
  let total = 0;
  for (let i = 1; i < centreline.length; i++) {
    const len = Math.hypot(centreline[i][0] - centreline[i - 1][0],
      centreline[i][1] - centreline[i - 1][1]);
    segLen.push(len); total += len;
  }
  if (total <= 0) return [];
  const widthAt = (i: number) => widths[Math.min(i, widths.length - 1)];
  const sample = (t: number) => {
    let dist = t * total, i = 0;
    while (i < segLen.length - 1 && dist > segLen[i]) { dist -= segLen[i]; i++; }
    const f = segLen[i] > 0 ? dist / segLen[i] : 0;
    const [ax, ay] = centreline[i], [bx, by] = centreline[i + 1];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    return {
      c: [ax + dx * f, ay + dy * f] as Pt,
      tangent: [dx / len, dy / len] as Pt,
      width: widthAt(i) + (widthAt(i + 1) - widthAt(i)) * f,
    };
  };
  return trunkRingStations(opts.count ?? 7).map((t, i) => {
    const { c, tangent, width } = sample(t);
    const normal: Pt = [-tangent[1], tangent[0]];
    const half = width * 0.46; // inset 8% from each trunk edge
    const bow = width * 0.16;  // convex toward the tip
    return stroked(`Elephant detail / trunk ring ${i + 1}`, [
      [c[0] - normal[0] * half, c[1] - normal[1] * half],
      [c[0] + tangent[0] * bow, c[1] + tangent[1] * bow],
      [c[0] + normal[0] * half, c[1] + normal[1] * half],
    ], p.hideDeep, clamp(width * 0.09, 2, 8));
  });
}

/* ------------------------------------------------------------------ */
/* Eye — lid, crease and brow with intent                              */
/* ------------------------------------------------------------------ */

/**
 * Eye group centred at `center`, `size` = almond width. The almond has
 * pointed corners (not an ellipse), the iris looks toward the facing
 * direction, a thick upper lid line carries into a crease, the brow is a
 * tapered filled ridge above it, and three lashes fan from the front
 * corner. Flat shapes only.
 */
export function elephantEyePaths(
  center: Pt,
  size: number,
  palette?: PaletteArg,
  opts: { facing?: ElephantFacing } = {},
): VectorPath[] {
  if (!(size > 0) || !center.every(Number.isFinite)) return [];
  const p = pal(palette);
  const [cx, cy] = center;
  const w = size, h = size * 0.62;
  const almond: VectorNode[] = [
    { x: cx - w / 2, y: cy, in: [cx - w * 0.28, cy + h * 0.40], out: [cx - w * 0.28, cy - h * 0.52] },
    { x: cx - w * 0.04, y: cy - h / 2, in: [cx - w * 0.30, cy - h * 0.54], out: [cx + w * 0.24, cy - h * 0.52] },
    { x: cx + w / 2, y: cy - h * 0.08, in: [cx + w * 0.30, cy - h * 0.42], out: [cx + w * 0.28, cy + h * 0.22] },
    { x: cx + w * 0.02, y: cy + h * 0.44, in: [cx + w * 0.28, cy + h * 0.40], out: [cx - w * 0.26, cy + h * 0.42] },
  ];
  const irisCx = cx + w * 0.10, irisCy = cy - h * 0.04;
  const lidW = clamp(size * 0.11, 2, 9);
  const paths: VectorPath[] = [
    // Brow ridge: tapered filled shape, thickest over the eye's centre.
    filled('Elephant detail / brow', taperedCurveNodes(
      [[cx - w * 0.72, cy - h * 1.02], [cx - w * 0.05, cy - h * 1.22], [cx + w * 0.62, cy - h * 1.04]],
      [size * 0.05, size * 0.14, size * 0.04]), p.hideDeep),
    // Lid crease: a shorter, finer echo above the lid line.
    stroked('Elephant detail / eyelid crease', [
      [cx - w * 0.42, cy - h * 0.72], [cx, cy - h * 0.88], [cx + w * 0.44, cy - h * 0.70],
    ], p.hideDeep, lidW * 0.55),
    filled('Elephant detail / eye', almond, p.eyeWhite),
    filled('Elephant detail / iris', ellipseNodes(irisCx, irisCy, h * 0.36, h * 0.38), p.eye),
    filled('Elephant detail / pupil', ellipseNodes(irisCx, irisCy, h * 0.19, h * 0.21), p.pupil),
    filled('Elephant detail / eye light',
      ellipseNodes(irisCx + h * 0.13, irisCy - h * 0.15, h * 0.09, h * 0.09), p.eyeLight),
    // Upper lid: the decisive line, following the almond's top edge.
    stroked('Elephant detail / eyelid', [
      [cx - w / 2, cy], [cx - w * 0.04, cy - h * 0.58], [cx + w / 2, cy - h * 0.10],
    ], p.hideDeep, lidW),
    stroked('Elephant detail / lower lid', [
      [cx - w * 0.36, cy + h * 0.34], [cx + w * 0.02, cy + h * 0.52], [cx + w * 0.38, cy + h * 0.26],
    ], p.hideDeep, lidW * 0.5),
    // Three lashes fanning from the front-upper corner.
    ...[-52, -28, -4].map((deg, i) => {
      const a = (deg * Math.PI) / 180;
      const len = size * [0.26, 0.33, 0.28][i];
      const bx = cx + w * 0.40, by = cy - h * 0.34 + i * h * 0.10;
      return stroked(`Elephant detail / eyelash ${i + 1}`,
        [[bx, by], [bx + Math.cos(a) * len, by + Math.sin(a) * len]],
        p.pupil, lidW * 0.55);
    }),
  ];
  return maybeMirror(paths, opts.facing, cx);
}

/* ------------------------------------------------------------------ */
/* Toenails — matched to foot width                                    */
/* ------------------------------------------------------------------ */

/**
 * Toenails for one foot box. Three half-dome nails span ~0.78 of the
 * foot width with even gaps, sit on the foot's baseline, and shrink
 * front-to-back (1.08 : 1 : 0.92) as real toenails do. Nail height is
 * 0.55 of nail width, so they scale with the foot, never float.
 */
export function elephantToenailPaths(
  footBox: ElephantBBox,
  palette?: PaletteArg,
  opts: { count?: number; facing?: ElephantFacing } = {},
): VectorPath[] {
  if (!validBox(footBox)) return [];
  const p = pal(palette);
  const count = clamp(Math.round(opts.count ?? 3), 2, 5);
  const { x, y, width: w, height: h } = footBox;
  const baseY = y + h;
  const span = w * 0.78;
  const gap = span * 0.09;
  const unit = (span - gap * (count - 1)) / count;
  // Front nail (right, canonical facing) largest, shrinking rearward.
  const rhythm = Array.from({ length: count }, (_, i) =>
    1.08 - (0.16 * (count - 1 - i)) / Math.max(1, count - 1));
  let cursor = x + (w - span) / 2;
  const paths = rhythm.map((scale, i) => {
    const nw = unit * scale;
    const nh = Math.min(nw * 0.55, h * 0.8);
    const nx = cursor + (unit - nw) / 2;
    cursor += unit + gap;
    // Half-dome: flat baseline, rounded crown leaning slightly forward.
    const pts: Pt[] = [
      [nx, baseY], [nx + nw * 0.06, baseY - nh * 0.72], [nx + nw * 0.34, baseY - nh],
      [nx + nw * 0.72, baseY - nh * 0.94], [nx + nw, baseY - nh * 0.45], [nx + nw, baseY],
    ];
    return filled(`Elephant detail / toenail ${i + 1}`, smoothNodes(pts, true, 0.7), p.ivory);
  });
  return maybeMirror(paths, opts.facing, x + w / 2);
}

/* ------------------------------------------------------------------ */
/* Blanket — pattern that follows the back curve                       */
/* ------------------------------------------------------------------ */

/**
 * Y of a blanket row at horizontal fraction `fx` and depth fraction
 * `depth` (0 = top/back edge, 1 = hem). The top edge dips with the sag
 * of the back; the hem echoes it at 0.6 strength, as gravity straightens
 * the drape. Pattern placed through this function rides the curve.
 */
export function elephantBlanketRowY(
  blanketBox: ElephantBBox, fx: number, depth: number, sag = 0.06,
): number {
  const dip = Math.sin(clamp(fx, 0, 1) * Math.PI) * sag * blanketBox.height;
  const top = blanketBox.y + dip;
  const hem = blanketBox.y + blanketBox.height + dip * 0.6;
  return top + (hem - top) * clamp(depth, 0, 1);
}

/**
 * Saddle blanket for a box whose top edge lies on the back. Base shape
 * with a sagging top and echoing hem, offset-style border + inner line,
 * woven stripes following the curve, two diamond motif rows (second row
 * offset by half a step, one motif fewer — classic textile layout) with
 * centre dots, and a long/short fringe along the hem. Motifs are only
 * emitted wholly inside the inset border.
 */
export function elephantBlanketPaths(
  blanketBox: ElephantBBox,
  palette?: PaletteArg,
  opts: { sag?: number; cols?: number; facing?: ElephantFacing } = {},
): VectorPath[] {
  if (!validBox(blanketBox)) return [];
  const p = pal(palette);
  const { x, y, width: w, height: h } = blanketBox;
  const sag = opts.sag ?? 0.06;
  const rowY = (fx: number, depth: number) => elephantBlanketRowY(blanketBox, fx, depth, sag);
  const rowPts = (fx0: number, fx1: number, depth: number, steps = 4): Pt[] =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const fx = fx0 + ((fx1 - fx0) * i) / steps;
      return [x + fx * w, rowY(fx, depth)] as Pt;
    });

  // Base: sagging top, slightly flared sides, hem echoing the top curve.
  const basePts: Pt[] = [
    ...rowPts(0, 1, 0),
    [x + w * 1.012, rowY(1, 0.52)],
    ...rowPts(1, 0, 1),
    [x - w * 0.012, rowY(0, 0.52)],
  ];
  // Inset outlines (offset-path logic): border band line + fine inner line.
  const inset = (ix: number, d0: number, d1: number): Pt[] => [
    ...rowPts(ix, 1 - ix, d0),
    [x + (1 - ix) * w, rowY(1 - ix, (d0 + d1) / 2)],
    ...rowPts(1 - ix, ix, d1),
    [x + ix * w, rowY(ix, (d0 + d1) / 2)],
  ];

  const cols = clamp(Math.round(opts.cols ?? w / (h * 0.62)), 3, 6);
  const halfH = Math.min(h * 0.11, (w / cols) * 0.30);
  const halfW = halfH * 0.78;
  const diamonds: VectorNode[][] = [];
  const dots: VectorNode[][] = [];
  [0.40, 0.64].forEach((depth, row) => {
    const rowCols = row === 0 ? cols : cols - 1;
    for (let i = 0; i < rowCols; i++) {
      const fx = (i + 0.5 + row * 0.5) / cols;
      const cx = x + fx * w, cy = rowY(fx, depth);
      // Clip logic: emit only if the motif fits wholly inside the border.
      if (fx - halfW / w < 0.07 || fx + halfW / w > 0.93) continue;
      if (depth - halfH / h < 0.14 || depth + halfH / h > 0.86) continue;
      diamonds.push([
        { x: cx, y: cy - halfH }, { x: cx + halfW, y: cy },
        { x: cx, y: cy + halfH }, { x: cx - halfW, y: cy },
      ]);
      dots.push(ellipseNodes(cx, cy, halfW * 0.28, halfW * 0.28));
    }
  });

  // Fringe: one zigzag path of tassels hanging from the hem curve,
  // alternating long/short in a fixed rhythm.
  const tassels = clamp(Math.round(w / 26), 5, 11);
  const fringePts: Pt[] = [];
  for (let i = 0; i < tassels; i++) {
    const fx = (i + 0.5) / tassels;
    const cx = x + fx * w;
    const topY = rowY(fx, 1);
    const halfTop = (w / tassels) * 0.26;
    const len = h * 0.13 * (i % 2 === 0 ? 1 : 0.76);
    fringePts.push([cx - halfTop, topY], [cx, topY + len], [cx + halfTop, topY]);
    if (i < tassels - 1) {
      const vfx = (i + 1) / tassels;
      fringePts.push([x + vfx * w, rowY(vfx, 1) + h * 0.02]);
    }
  }

  const paths: VectorPath[] = [
    filled('Elephant detail / blanket', smoothNodes(basePts, true, 0.65), p.blanket),
    stroked('Elephant detail / blanket woven stripe 1', rowPts(0.06, 0.94, 0.27),
      p.blanketDark, clamp(h * 0.035, 2.5, 9)),
    stroked('Elephant detail / blanket woven stripe 2', rowPts(0.06, 0.94, 0.77),
      p.blanketDark, clamp(h * 0.035, 2.5, 9)),
    ...compound('Elephant detail / blanket diamond motifs', diamonds, p.blanketAccent),
    ...compound('Elephant detail / blanket motif centres', dots, p.blanketDark),
    stroked('Elephant detail / blanket border', inset(0.055, 0.09, 0.91),
      p.blanketAccent, clamp(w * 0.018, 2.5, 8), true),
    stroked('Elephant detail / blanket inner line', inset(0.10, 0.16, 0.84),
      p.blanketDark, clamp(w * 0.009, 1.5, 5), true),
    filled('Elephant detail / blanket fringe',
      fringePts.map(([px, py]) => ({ x: px, y: py })), p.blanketAccent),
  ];
  return maybeMirror(paths, opts.facing, x + w / 2);
}

/* ------------------------------------------------------------------ */
/* Tail tuft                                                           */
/* ------------------------------------------------------------------ */

/** Fixed strand-length rhythm, centre longest — designed, not scattered. */
export const ELEPHANT_TAIL_STRAND_RHYTHM = [0.72, 0.92, 1, 0.88, 0.68] as const;

/**
 * Tail tuft at the tail tip: five tapered strands fanning from one root,
 * swaying rearward, alternating deep/light tones with the centre strand
 * darkest and longest, plus a root cap where it meets the tail.
 */
export function elephantTailTuftPaths(
  tip: Pt,
  size: number,
  palette?: PaletteArg,
  opts: { facing?: ElephantFacing } = {},
): VectorPath[] {
  if (!(size > 0) || !tip.every(Number.isFinite)) return [];
  const p = pal(palette);
  const angles = [-34, -17, 0, 17, 34];
  const strands = angles.map((deg, i) => {
    const a = (deg * Math.PI) / 180;
    const len = size * ELEPHANT_TAIL_STRAND_RHYTHM[i];
    const dir: Pt = [Math.sin(a), Math.cos(a)];
    // Gentle rearward sway (canonical facing: rear is -x), strongest mid-strand.
    const sway = -size * 0.10;
    const mid: Pt = [tip[0] + dir[0] * len * 0.55 + sway * 0.6, tip[1] + dir[1] * len * 0.55];
    const end: Pt = [tip[0] + dir[0] * len + sway, tip[1] + dir[1] * len];
    return filled(`Elephant detail / tail tuft strand ${i + 1}`,
      taperedCurveNodes([tip, mid, end], [size * 0.15, size * 0.12, size * 0.03]),
      i === 2 ? p.tailTuftDeep : i % 2 === 0 ? p.tailTuft : p.tailTuftDeep);
  });
  const paths: VectorPath[] = [
    // Side strands first, centre strand on top.
    strands[0], strands[4], strands[1], strands[3], strands[2],
    filled('Elephant detail / tail tuft root',
      ellipseNodes(tip[0], tip[1], size * 0.13, size * 0.09), p.tailTuftDeep),
  ];
  return maybeMirror(paths, opts.facing, tip[0]);
}

/* ------------------------------------------------------------------ */
/* Layout + assembled detail set                                       */
/* ------------------------------------------------------------------ */

export interface ElephantDetailLayout {
  earBox: ElephantBBox;
  eyeCenter: Pt;
  eyeSize: number;
  blanketBox: ElephantBBox;
  frontLegBox: ElephantBBox;
  backLegBox: ElephantBBox;
  frontFootBox: ElephantBBox;
  backFootBox: ElephantBBox;
  tailTip: Pt;
  tailTuftSize: number;
}

/**
 * Canonical (facing-right) anchor layout derived from a body box, so the
 * coordinator can place each group — or override individual anchors —
 * without re-deriving proportions. Fractions are tuned against the
 * existing elephant builder's geometry.
 */
export function elephantDetailLayout(
  bodyBox: ElephantBBox,
  opts: { earRatio?: number } = {},
): ElephantDetailLayout {
  const { x, y, width: w, height: h } = bodyBox;
  const leg = (fx: number): ElephantBBox => ({
    x: x + fx * w, y: y + 0.54 * h, width: 0.145 * w, height: 0.42 * h,
  });
  const foot = (fx: number): ElephantBBox => ({
    x: x + fx * w, y: y + 0.925 * h, width: 0.19 * w, height: 0.075 * h,
  });
  return {
    earBox: elephantEarBox(bodyBox, opts),
    eyeCenter: [x + 0.845 * w, y + 0.265 * h],
    eyeSize: 0.06 * h,
    blanketBox: { x: x + 0.205 * w, y: y + 0.095 * h, width: 0.335 * w, height: 0.325 * h },
    frontLegBox: leg(0.565),
    backLegBox: leg(0.035),
    frontFootBox: foot(0.495),
    backFootBox: foot(0.012),
    tailTip: [x + 0.005 * w, y + 0.70 * h],
    tailTuftSize: 0.20 * h,
  };
}

export interface ElephantDetailOptions {
  facing?: ElephantFacing;
  earRatio?: number;
  /** Canonical-space overrides for exact placement on a known body. */
  eyeCenter?: Pt;
  blanketBox?: ElephantBBox;
  tailTip?: Pt;
  /** When supplied, trunk rings are included (drawn last, on top). */
  trunk?: { centreline: Pt[]; widths: number[]; count?: number };
}

/**
 * The full detail set for a body box, back-to-front: tail tuft, blanket,
 * flank + leg wrinkles, toenails, ear, eye, trunk rings. Splice behind /
 * over the body shapes as noted in the module header.
 */
export function elephantDetailPaths(
  bodyBox: ElephantBBox,
  palette?: PaletteArg,
  opts: ElephantDetailOptions = {},
): VectorPath[] {
  if (!validBox(bodyBox)) return [];
  const layout = elephantDetailLayout(bodyBox, opts);
  const paths: VectorPath[] = [
    ...elephantTailTuftPaths(opts.tailTip ?? layout.tailTip, layout.tailTuftSize, palette),
    ...elephantBlanketPaths(opts.blanketBox ?? layout.blanketBox, palette),
    ...elephantBodyWrinklePaths(bodyBox, palette),
    ...elephantLegWrinklePaths(layout.backLegBox, palette),
    ...elephantLegWrinklePaths(layout.frontLegBox, palette),
    ...elephantToenailPaths(layout.backFootBox, palette),
    ...elephantToenailPaths(layout.frontFootBox, palette),
    ...elephantEarPaths(bodyBox, palette, { earRatio: opts.earRatio }),
    ...elephantEyePaths(opts.eyeCenter ?? layout.eyeCenter, layout.eyeSize, palette),
    ...(opts.trunk
      ? elephantTrunkRingPaths(opts.trunk.centreline, opts.trunk.widths, palette,
        { count: opts.trunk.count })
      : []),
  ];
  return maybeMirror(paths, opts.facing, bodyBox.x + bodyBox.width / 2);
}
