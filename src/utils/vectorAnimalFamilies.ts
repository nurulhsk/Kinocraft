import type { VectorNode, VectorPath } from './vectorForge';
import { ellipseNodes, transformNodes, translateNodes } from './vectorIllustratorControls';
import { smoothNodes, taperedCurveNodes, type Pt } from './vectorShapeLanguage';

/**
 * Vector Forge designed animal families (2026-12-22 development).
 *
 * The elephant/cloud matched-parts method, scaled to other families.
 * Each animal is constructed the way a human illustrator builds it in
 * Adobe Illustrator — deliberate shapes with intent, in a documented
 * proportion system, parts echoing each other — never machine-joined
 * random shapes:
 *
 * - One curve language per animal. The bird's wing IS its body outline
 *   scaled down (transform echo, like the elephant's inner ear); the
 *   fish's belly and pectoral fin are echoes of its almond body, and
 *   its scale arcs repeat the body's curvature; the deer's belly is an
 *   echo of its flank; the butterfly's wing pattern is the wing shape
 *   itself, inset — pattern follows form, never pasted on.
 * - Limbs, necks, tails, crests, antlers and antennae are smooth
 *   tapered centreline curves (taperedCurveNodes) with a stated width
 *   rhythm, never rectangles or faceted tubes.
 * - Proportions are fixed ratios of the given box (see each builder),
 *   so the same family member reads correctly at any size or position.
 * - The butterfly is built once (right side) and mirrored exactly —
 *   one designed wing family, reflected, as an illustrator would do
 *   with Object > Transform > Reflect.
 *
 * Flat 2D only: solid colour shapes, no gradients, no volumetric
 * shading, no 3D, no text. Every path stays well inside the editable
 * budget (<= 48 nodes/path on the 1000x1000 canvas); anchors always
 * land inside the given box.
 */

export interface AnimalBox { x: number; y: number; w: number; h: number }

export interface AnimalPalette {
  /** Main hide / plumage / wing colour. */
  body: string;
  /** Deeper tone of the same family: far limbs, wing, tail, fins. */
  shade: string;
  /** Pale tone: belly, cheek, muzzle, spots. */
  light: string;
  /** One deliberate accent: crest, stripe, inner ear, wing pattern. */
  accent: string;
  /** Hard parts: beak, antlers, hooves, butterfly body. */
  detail: string;
  /** Eye ink. */
  ink: string;
}

export type AnimalFamilyKind = 'bird' | 'fish' | 'deer' | 'butterfly';

export const ANIMAL_FAMILY_PALETTES: Record<AnimalFamilyKind, AnimalPalette> = {
  bird: { body: '#3e7cb1', shade: '#2c5a82', light: '#dceef5', accent: '#e8a83c', detail: '#d97b36', ink: '#26303f' },
  fish: { body: '#e07a4a', shade: '#b34f28', light: '#fdeeda', accent: '#2e7d8f', detail: '#8a3c1e', ink: '#33241a' },
  deer: { body: '#b07a4a', shade: '#8a5a33', light: '#f2e2c8', accent: '#c48f83', detail: '#6e4a2a', ink: '#2e2118' },
  butterfly: { body: '#7a4a9e', shade: '#5b3578', light: '#f2d8e8', accent: '#e87a9e', detail: '#3a2c4a', ink: '#241a30' },
};

/**
 * The construction proportions each builder holds, as fractions of the
 * box — the illustrator's measurements, kept next to the code so a
 * future editor changes the design deliberately, not by drift.
 */
export const ANIMAL_FAMILY_PROPORTIONS: Record<AnimalFamilyKind, Record<string, number>> = {
  // Head diameter ~0.27 of box width against a 0.46-wide body teardrop;
  // beak 0.15 long; wing is the body at 0.60 scale; tail fan 0.30 long.
  bird: { headDiameter: 0.27, bodyWidth: 0.46, beakLength: 0.15, wingEchoScale: 0.6, tailLength: 0.3 },
  // Almond body 0.64 long, 0.55 deep; forked tail 0.20; belly echo 0.72;
  // pectoral fin is the body at 0.30 scale, rotated onto the flank.
  fish: { bodyLength: 0.64, bodyDepth: 0.55, tailLength: 0.2, bellyEchoScale: 0.52, finEchoScale: 0.26 },
  // Body 0.54 long on legs 0.36 tall; neck rises 0.35 at ~50 degrees;
  // head 0.21 long; antlers reach 0.17 above the poll.
  deer: { bodyLength: 0.54, legLength: 0.36, neckRise: 0.35, headLength: 0.21, antlerHeight: 0.17 },
  // Upper wing 0.45 wide, lower 0.36; pattern echo inset at 0.68 / 0.62;
  // body 0.48 long on the mirror axis.
  butterfly: { upperWingWidth: 0.45, lowerWingWidth: 0.36, upperEchoScale: 0.68, lowerEchoScale: 0.62, bodyLength: 0.48 },
};

const HEX = /^#[\da-f]{6}$/i;

/**
 * Unit-space construction context: builders design in 0..1 box
 * coordinates (the proportion system above) and this maps them into
 * the caller's box, rounding to clean editable coordinates.
 */
class Construction {
  readonly pal: AnimalPalette;
  private readonly s: number;
  constructor(private box: AnimalBox, kind: AnimalFamilyKind, palette?: Partial<AnimalPalette>) {
    if (![box.x, box.y, box.w, box.h].every(Number.isFinite) || box.w <= 0 || box.h <= 0) {
      throw new Error('Animal family box needs finite x/y and positive w/h.');
    }
    this.pal = { ...ANIMAL_FAMILY_PALETTES[kind], ...palette };
    for (const [role, colour] of Object.entries(this.pal)) {
      if (!HEX.test(colour)) throw new Error(`Animal palette ${role} must be #rrggbb.`);
    }
    this.s = Math.min(box.w, box.h);
  }
  p(u: number, v: number): Pt { return [this.box.x + u * this.box.w, this.box.y + v * this.box.h]; }
  private clean(nodes: VectorNode[]): VectorNode[] {
    const r = (n: number) => Math.round(n * 100) / 100;
    const rp = (pt?: Pt): Pt | undefined => pt ? [r(pt[0]), r(pt[1])] : undefined;
    return nodes.map(n => ({
      x: r(n.x), y: r(n.y),
      ...(n.in ? { in: rp(n.in) } : {}), ...(n.out ? { out: rp(n.out) } : {}),
    }));
  }
  /** Closed solid shape from designed unit-space anchor points. */
  shape(name: string, pts: Pt[], fill: string, tension = 0.9): VectorPath {
    return this.path(name, smoothNodes(pts.map(([u, v]) => this.p(u, v)), true, tension), fill);
  }
  path(name: string, nodes: VectorNode[], fill: string): VectorPath {
    return { name, nodes: this.clean(nodes), closed: true, fill, stroke: 'none', width: 0 };
  }
  /** Open curve (feather arc, gill, vein) stroked in a family tone. */
  line(name: string, pts: Pt[], colour: string, widthFrac = 0.014): VectorPath {
    return {
      name, nodes: this.clean(smoothNodes(pts.map(([u, v]) => this.p(u, v)), false, 0.9)),
      closed: false, fill: 'none', stroke: colour,
      width: Math.max(1.5, Math.round(this.s * widthFrac * 100) / 100),
    };
  }
  /** Tapered centreline part (leg, neck, tail, antler) with width rhythm. */
  tapered(name: string, pts: Pt[], widths: number[], fill: string): VectorPath {
    return this.path(name,
      taperedCurveNodes(pts.map(([u, v]) => this.p(u, v)), widths.map(w => w * this.s)), fill);
  }
  ellipse(name: string, u: number, v: number, ru: number, rv: number, fill: string): VectorPath {
    const [cx, cy] = this.p(u, v);
    return this.path(name, ellipseNodes(cx, cy, ru * this.box.w, rv * this.box.h), fill);
  }
  /** Matched-parts echo: the same outline, scaled about an anchor. */
  echo(nodes: VectorNode[], scale: number, anchorU: number, anchorV: number, du = 0, dv = 0, rotateDeg = 0): VectorNode[] {
    const scaled = transformNodes(nodes, {
      scaleX: scale, scaleY: scale, rotateDeg, anchor: this.p(anchorU, anchorV),
    });
    return translateNodes(scaled, du * this.box.w, dv * this.box.h);
  }
  /** Exact reflection about the box's vertical centre line. */
  mirror(nodes: VectorNode[]): VectorNode[] {
    const cx = this.box.x + this.box.w / 2;
    const mp = (pt?: Pt): Pt | undefined => pt ? [2 * cx - pt[0], pt[1]] : undefined;
    return nodes.map(n => ({
      x: 2 * cx - n.x, y: n.y,
      ...(n.in ? { in: mp(n.in) } : {}), ...(n.out ? { out: mp(n.out) } : {}),
    }));
  }
  mirrored(path: VectorPath, name: string): VectorPath {
    return { ...path, name, nodes: this.clean(this.mirror(path.nodes)) };
  }
}

/**
 * Songbird in profile, facing right, standing.
 * Construction: one teardrop body mass; the head circle (diameter
 * 0.27w) sits on the chest so head and body read as one silhouette;
 * the wing is the body outline echoed at 0.60 scale and settled onto
 * the flank, its feather arcs repeating the wing's lower curve; the
 * tail is a fan of three tapered feathers from one root under the
 * rump; crest feathers repeat the tail's taper language on the head.
 */
export function buildBird(box: AnimalBox, palette?: Partial<AnimalPalette>): VectorPath[] {
  const c = new Construction(box, 'bird', palette);
  const { body, shade, light, accent, detail, ink } = c.pal;
  const paths: VectorPath[] = [];
  // Tail fan: three tapered feathers, one root, tips staggered.
  const tailTips: Pt[] = [[0.08, 0.8], [0.15, 0.87], [0.25, 0.89]];
  tailTips.forEach(([tu, tv], i) => paths.push(c.tapered(
    `Bird / tail feather ${i + 1}`,
    [[0.36, 0.56], [(0.36 + tu) / 2, (0.56 + tv) / 2 + 0.02], [tu, tv]],
    [0.085, 0.065, 0.04], i === 1 ? shade : body)));
  // Legs: slim tapered columns, feet as two toe strokes each.
  [[0.5, shade], [0.6, detail]].forEach(([u, colour], i) => {
    paths.push(c.tapered(`Bird / ${i === 0 ? 'far' : 'near'} leg`,
      [[u as number, 0.7], [(u as number) - 0.01, 0.83], [u as number, 0.92]],
      [0.03, 0.022, 0.018], colour as string));
    [-0.045, 0.05].forEach((du, j) => paths.push(c.line(
      `Bird / ${i === 0 ? 'far' : 'near'} toe ${j + 1}`,
      [[u as number, 0.92], [(u as number) + du * 0.6, 0.945], [(u as number) + du, 0.95]],
      colour as string, 0.012)));
  });
  // Body teardrop: arched back, full breast, tucked belly.
  const bodyPath = c.shape('Bird / body', [
    [0.3, 0.52], [0.38, 0.36], [0.56, 0.27], [0.72, 0.34],
    [0.76, 0.52], [0.66, 0.7], [0.48, 0.76], [0.34, 0.68],
  ], body);
  paths.push(bodyPath);
  // Belly: body echoed at 0.68, dropped toward the breast.
  paths.push(c.path('Bird / belly', c.echo(bodyPath.nodes, 0.68, 0.56, 0.66), light));
  // Wing: body echoed at 0.60 — same curve language, settled on flank.
  const wing = c.path('Bird / wing', c.echo(bodyPath.nodes, 0.6, 0.52, 0.48, -0.04, -0.01), shade);
  paths.push(wing);
  // Feather arcs follow the wing's lower curve, staggered like coverts.
  [0, 1, 2].forEach(i => {
    const v = 0.47 + i * 0.055, u = 0.41 - i * 0.012;
    paths.push(c.line(`Bird / wing feather arc ${i + 1}`,
      [[u, v], [u + 0.1, v + 0.07], [u + 0.21, v + 0.045]], light, 0.011));
  });
  // Crest: two tapered feathers echoing the tail taper, behind head.
  paths.push(c.tapered('Bird / crest feather 1', [[0.67, 0.19], [0.6, 0.11], [0.53, 0.06]], [0.045, 0.032, 0.018], accent));
  paths.push(c.tapered('Bird / crest feather 2', [[0.72, 0.17], [0.68, 0.1], [0.63, 0.05]], [0.04, 0.028, 0.016], accent));
  // Head on the chest, pale cheek, two-part beak, eye with light.
  paths.push(c.ellipse('Bird / head', 0.72, 0.3, 0.135, 0.155, body));
  paths.push(c.ellipse('Bird / cheek', 0.74, 0.365, 0.085, 0.09, light));
  paths.push(c.shape('Bird / upper beak',
    [[0.82, 0.25], [0.9, 0.28], [0.97, 0.325], [0.89, 0.35], [0.82, 0.36]], detail, 0.45));
  paths.push(c.shape('Bird / lower beak',
    [[0.82, 0.365], [0.915, 0.365], [0.82, 0.41]], accent, 0.45));
  paths.push(c.ellipse('Bird / eye', 0.75, 0.28, 0.022, 0.026, ink));
  paths.push(c.ellipse('Bird / eye light', 0.758, 0.27, 0.008, 0.01, '#ffffff'));
  return paths;
}

/**
 * Fish in profile, facing right.
 * Construction: one almond body (0.64 long, 0.55 deep) narrowing to a
 * caudal peduncle; the forked tail fan grows from that peduncle with
 * rays radiating to its points; dorsal and anal fins are arcs of the
 * body's own top/bottom curves, tucked under the body at their base;
 * the belly is the body echoed at 0.52 and dropped to a crescent;
 * the pectoral fin is the body echoed at 0.26 and rotated onto the flank; scale arcs repeat the
 * body curvature in two staggered rows either side of the midline
 * stripe, which itself follows the body's centre curve.
 */
export function buildFish(box: AnimalBox, palette?: Partial<AnimalPalette>): VectorPath[] {
  const c = new Construction(box, 'fish', palette);
  const { body, shade, light, accent, detail, ink } = c.pal;
  const paths: VectorPath[] = [];
  // Forked tail fan with a centre notch, rays to each point.
  paths.push(c.shape('Fish / tail', [
    [0.3, 0.42], [0.15, 0.25], [0.1, 0.4], [0.165, 0.5],
    [0.1, 0.62], [0.15, 0.77], [0.3, 0.59],
  ], shade, 0.7));
  [[0.14, 0.3], [0.15, 0.5], [0.14, 0.71]].forEach(([tu, tv], i) => paths.push(c.line(
    `Fish / tail ray ${i + 1}`, [[0.29, 0.5], [(0.29 + tu) / 2, (0.5 + tv) / 2], [tu, tv]], light, 0.011)));
  // Dorsal / anal fins: body-curve arcs, bases tucked under the body.
  paths.push(c.shape('Fish / dorsal fin',
    [[0.42, 0.31], [0.52, 0.17], [0.67, 0.19], [0.72, 0.32], [0.56, 0.36]], shade, 0.8));
  paths.push(c.shape('Fish / anal fin',
    [[0.44, 0.71], [0.54, 0.83], [0.66, 0.8], [0.68, 0.68], [0.55, 0.66]], shade, 0.8));
  // Almond body.
  const bodyPath = c.shape('Fish / body', [
    [0.27, 0.43], [0.4, 0.3], [0.6, 0.235], [0.79, 0.32], [0.905, 0.47],
    [0.895, 0.57], [0.75, 0.71], [0.55, 0.785], [0.38, 0.7], [0.27, 0.58],
  ], body);
  paths.push(bodyPath);
  paths.push(c.path('Fish / belly', c.echo(bodyPath.nodes, 0.52, 0.58, 0.7), light));
  // Midline stripe follows the body centre curve.
  paths.push(c.tapered('Fish / side stripe',
    [[0.34, 0.5], [0.55, 0.465], [0.76, 0.5]], [0.05, 0.065, 0.04], accent));
  // Scale arcs: two staggered rows echoing the body curvature.
  let scale = 0;
  [0.38, 0.63].forEach((v, row) => [0.43, 0.53, 0.63].forEach(u0 => {
    const u = u0 + row * 0.03;
    paths.push(c.line(`Fish / scale arc ${++scale}`,
      [[u, v - 0.045], [u - 0.028, v - 0.027], [u - 0.038, v], [u - 0.028, v + 0.027], [u, v + 0.045]], shade, 0.011));
  }));
  // Gill curve separating head from flank.
  paths.push(c.line('Fish / gill curve', [[0.74, 0.34], [0.68, 0.5], [0.74, 0.66]], shade, 0.016));
  // Pectoral fin: body echoed at 0.30, rotated onto the flank.
  paths.push(c.path('Fish / pectoral fin',
    c.echo(bodyPath.nodes, 0.26, 0.6, 0.6, -0.08, 0.1, 45), shade));
  paths.push(c.line('Fish / pectoral fin ray', [[0.56, 0.62], [0.5, 0.7], [0.46, 0.76]], light, 0.011));
  paths.push(c.ellipse('Fish / eye', 0.8, 0.44, 0.025, 0.03, ink));
  paths.push(c.ellipse('Fish / eye light', 0.809, 0.429, 0.009, 0.011, '#ffffff'));
  paths.push(c.line('Fish / mouth', [[0.85, 0.545], [0.882, 0.57], [0.85, 0.6]], detail, 0.013));
  return paths;
}

/**
 * Deer in profile, facing right, standing alert.
 * Construction: a 0.54-long flank on four tapered legs (far pair one
 * tone deeper, hocks and knees bent with intent, hooves aligned on
 * one baseline); the neck is one tapered curve rising 0.35 from the
 * shoulder into a 0.21-long head; the ear is a leaf shape whose inner
 * ear is its own echo; antlers are tapered beams with tapered tines,
 * branching upward from the poll; flank spots follow the back curve;
 * the belly is the flank echoed at 0.50, dropped to a crescent.
 */
export function buildDeer(box: AnimalBox, palette?: Partial<AnimalPalette>): VectorPath[] {
  const c = new Construction(box, 'deer', palette);
  const { body, shade, light, accent, detail, ink } = c.pal;
  const paths: VectorPath[] = [];
  // Far legs first, one tone deeper; back hock bends backward.
  paths.push(c.tapered('Deer / far back leg', [[0.3, 0.56], [0.27, 0.75], [0.29, 0.93]], [0.055, 0.038, 0.03], shade));
  paths.push(c.tapered('Deer / far front leg', [[0.68, 0.56], [0.7, 0.75], [0.69, 0.93]], [0.055, 0.038, 0.03], shade));
  // Near legs, thighs tucked under the flank; front knee bends forward.
  paths.push(c.tapered('Deer / near back leg', [[0.38, 0.54], [0.34, 0.76], [0.37, 0.93]], [0.065, 0.042, 0.032], body));
  paths.push(c.tapered('Deer / near front leg', [[0.6, 0.54], [0.62, 0.76], [0.6, 0.93]], [0.065, 0.042, 0.032], body));
  // Short tail hanging from the rump.
  paths.push(c.tapered('Deer / tail', [[0.21, 0.42], [0.15, 0.54], [0.16, 0.65]], [0.06, 0.045, 0.028], shade));
  // Flank: level back, deep chest, tucked belly.
  const bodyPath = c.shape('Deer / body', [
    [0.2, 0.46], [0.3, 0.36], [0.52, 0.33], [0.68, 0.38], [0.73, 0.5],
    [0.66, 0.62], [0.44, 0.65], [0.26, 0.6], [0.19, 0.53],
  ], body);
  paths.push(bodyPath);
  paths.push(c.path('Deer / belly', c.echo(bodyPath.nodes, 0.5, 0.46, 0.62), light));
  // Spots follow the back curve in two staggered rows.
  [[0.34, 0.44], [0.46, 0.41], [0.57, 0.43], [0.4, 0.52], [0.52, 0.51]].forEach(([u, v], i) =>
    paths.push(c.ellipse(`Deer / flank spot ${i + 1}`, u, v, 0.028, 0.02, light)));
  // Hooves aligned on one baseline.
  [0.29, 0.69, 0.37, 0.6].forEach((u, i) =>
    paths.push(c.ellipse(`Deer / hoof ${i + 1}`, u, 0.945, 0.035, 0.02, detail)));
  // Neck: one tapered curve from shoulder to poll.
  paths.push(c.tapered('Deer / neck', [[0.65, 0.54], [0.73, 0.38], [0.8, 0.27]], [0.16, 0.125, 0.1], body));
  // Antlers behind the head: two tapered beams, tapered tines.
  paths.push(c.tapered('Deer / far antler beam', [[0.75, 0.18], [0.7, 0.1], [0.71, 0.04]], [0.032, 0.024, 0.015], shade));
  paths.push(c.tapered('Deer / far antler tine', [[0.71, 0.1], [0.66, 0.065], [0.63, 0.045]], [0.02, 0.015, 0.01], shade));
  paths.push(c.tapered('Deer / near antler beam', [[0.79, 0.17], [0.76, 0.09], [0.79, 0.03]], [0.035, 0.026, 0.016], detail));
  paths.push(c.tapered('Deer / near antler tine 1', [[0.77, 0.11], [0.72, 0.07], [0.69, 0.045]], [0.021, 0.016, 0.01], detail));
  paths.push(c.tapered('Deer / near antler tine 2', [[0.775, 0.07], [0.82, 0.045], [0.855, 0.035]], [0.019, 0.014, 0.01], detail));
  // Ear leaf with its own echo as the inner ear.
  const ear = c.shape('Deer / ear', [[0.76, 0.2], [0.645, 0.13], [0.62, 0.2], [0.7, 0.27]], body, 0.8);
  paths.push(ear);
  paths.push(c.path('Deer / inner ear', c.echo(ear.nodes, 0.6, 0.7, 0.2), accent));
  // Head: poll to nose in one tapered wedge, pale muzzle.
  paths.push(c.shape('Deer / head', [
    [0.74, 0.2], [0.83, 0.16], [0.92, 0.22], [0.95, 0.3],
    [0.9, 0.37], [0.81, 0.38], [0.75, 0.31],
  ], body, 0.8));
  paths.push(c.ellipse('Deer / muzzle', 0.905, 0.315, 0.045, 0.038, light));
  paths.push(c.ellipse('Deer / eye', 0.835, 0.25, 0.016, 0.02, ink));
  paths.push(c.ellipse('Deer / eye light', 0.841, 0.242, 0.006, 0.007, '#ffffff'));
  paths.push(c.ellipse('Deer / nostril', 0.928, 0.3, 0.011, 0.009, detail));
  paths.push(c.line('Deer / mouth', [[0.885, 0.355], [0.915, 0.36], [0.94, 0.345]], detail, 0.01));
  return paths;
}

/**
 * Butterfly, front view, wings open.
 * Construction: one designed wing family — a broad upper wing (0.45
 * wide) over a rounder lower wing (0.36) — drawn for the right side
 * and reflected exactly about the body axis. Pattern follows form:
 * each wing carries its own outline echoed inward (0.68 / 0.62) as
 * the colour field, veins radiate from the body along the wing, and
 * spots sit inside the echo, all mirrored with the wing. The body is
 * one tapered spindle on the axis with segment arcs; antennae are
 * tapered curves ending in club tips.
 */
export function buildButterfly(box: AnimalBox, palette?: Partial<AnimalPalette>): VectorPath[] {
  const c = new Construction(box, 'butterfly', palette);
  const { body, shade, light, accent, detail, ink } = c.pal;
  const paths: VectorPath[] = [];
  // Right wing family, then its exact reflection.
  const upper = c.shape('Butterfly / right upper wing', [
    [0.52, 0.38], [0.62, 0.18], [0.82, 0.08], [0.95, 0.16],
    [0.93, 0.34], [0.78, 0.46], [0.58, 0.47],
  ], body);
  const lower = c.shape('Butterfly / right lower wing', [
    [0.54, 0.5], [0.72, 0.46], [0.88, 0.54], [0.86, 0.72],
    [0.7, 0.84], [0.56, 0.72], [0.52, 0.6],
  ], shade);
  paths.push(c.mirrored(upper, 'Butterfly / left upper wing'), upper);
  paths.push(c.mirrored(lower, 'Butterfly / left lower wing'), lower);
  // Pattern echoes: each wing's own outline, inset as colour field.
  const upperField = c.path('Butterfly / right upper wing field', c.echo(upper.nodes, 0.68, 0.74, 0.3), accent);
  const lowerField = c.path('Butterfly / right lower wing field', c.echo(lower.nodes, 0.62, 0.7, 0.64), accent);
  paths.push(c.mirrored(upperField, 'Butterfly / left upper wing field'), upperField);
  paths.push(c.mirrored(lowerField, 'Butterfly / left lower wing field'), lowerField);
  // Veins radiate from the body along each wing.
  const upperVein = c.line('Butterfly / right upper vein', [[0.54, 0.42], [0.68, 0.28], [0.84, 0.18]], shade, 0.012);
  const lowerVein = c.line('Butterfly / right lower vein', [[0.54, 0.54], [0.66, 0.6], [0.78, 0.71]], body, 0.012);
  paths.push(c.mirrored(upperVein, 'Butterfly / left upper vein'), upperVein);
  paths.push(c.mirrored(lowerVein, 'Butterfly / left lower vein'), lowerVein);
  // Spots inside the pattern fields, mirrored with their wing.
  const spots: [string, number, number, number, number][] = [
    ['upper spot 1', 0.82, 0.22, 0.045, 0.04],
    ['upper spot 2', 0.7, 0.345, 0.03, 0.027],
    ['lower spot', 0.74, 0.66, 0.038, 0.034],
  ];
  spots.forEach(([label, u, v, ru, rv]) => {
    const spot = c.ellipse(`Butterfly / right ${label}`, u, v, ru, rv, light);
    paths.push(c.mirrored(spot, `Butterfly / left ${label}`), spot);
  });
  // Antennae: tapered curves with club tips, mirrored as a pair.
  const antenna = c.tapered('Butterfly / right antenna',
    [[0.51, 0.21], [0.58, 0.1], [0.66, 0.06]], [0.018, 0.014, 0.01], detail);
  const tip = c.ellipse('Butterfly / right antenna tip', 0.67, 0.055, 0.025, 0.025, accent);
  paths.push(c.mirrored(antenna, 'Butterfly / left antenna'), antenna);
  paths.push(c.mirrored(tip, 'Butterfly / left antenna tip'), tip);
  // Body spindle on the mirror axis, segment arcs, head and eyes.
  paths.push(c.tapered('Butterfly / body', [[0.5, 0.3], [0.5, 0.52], [0.5, 0.78]], [0.075, 0.09, 0.045], detail));
  [0.48, 0.58, 0.68].forEach((v, i) => paths.push(c.line(
    `Butterfly / body segment ${i + 1}`, [[0.468, v], [0.5, v + 0.018], [0.532, v]], light, 0.011)));
  paths.push(c.ellipse('Butterfly / head', 0.5, 0.26, 0.055, 0.06, detail));
  paths.push(c.ellipse('Butterfly / left eye', 0.478, 0.25, 0.013, 0.016, ink));
  paths.push(c.ellipse('Butterfly / right eye', 0.522, 0.25, 0.013, 0.016, ink));
  return paths;
}

export const ANIMAL_FAMILY_BUILDERS: Record<
  AnimalFamilyKind, (box: AnimalBox, palette?: Partial<AnimalPalette>) => VectorPath[]
> = {
  bird: buildBird,
  fish: buildFish,
  deer: buildDeer,
  butterfly: buildButterfly,
};

/** Build any designed animal family into a box with an optional palette. */
export function buildAnimalFamily(
  kind: AnimalFamilyKind, box: AnimalBox, palette?: Partial<AnimalPalette>,
): VectorPath[] {
  return ANIMAL_FAMILY_BUILDERS[kind](box, palette);
}
