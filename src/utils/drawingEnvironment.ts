import type { D, Pt } from './sentenceDraw';
import type { SettingPalette } from './sentenceSettings';
import type { VectorPath } from './vectorForge';

/**
 * Layered flat-Illustrator environments for Vector Forge sentence scenes.
 *
 * Same shape-descriptor format as sentenceDraw / sentenceSettings: every
 * element is a plain `VectorPath[]` built with the fractional `D` kit
 * (x = fraction of frame width, y = fraction of frame height, ellipse
 * radii / stroke widths = fractions of the short side), coloured only
 * from the supplied `SettingPalette` (tints/shades are mixes of palette
 * colours, so mood follows the script). Flat planes only — no gradients,
 * no shadows/glows as effects, no 3D, no anime, no text ever.
 *
 * Elements are composable: call the designed* / *Texture / *Waves /
 * streetProp painters directly, or take a whole preset from
 * `composeEnvironment`. Either way, wrap paths with `envLayer` (or read
 * the preset's layers) to get foreground / midground / background depth
 * tags with parallax factors, so a hero can sit between midground and
 * foreground and a camera move can shift each plane by its factor.
 */

export type EnvDepth = 'background' | 'midground' | 'foreground';

/** Camera-move factor per plane: background drifts least, foreground most. */
export const PARALLAX_BY_DEPTH: Record<EnvDepth, number> = {
  background: 0.15,
  midground: 0.45,
  foreground: 1,
};

const DEPTH_ORDER: Record<EnvDepth, number> = { background: 0, midground: 1, foreground: 2 };

export interface EnvLayer {
  name: string;
  depth: EnvDepth;
  /** 0..1 camera-move factor, from PARALLAX_BY_DEPTH. */
  parallax: number;
  paths: VectorPath[];
}

export interface EnvironmentLayers {
  bg: string;
  /** Ordered back → front; paint in this order. */
  layers: EnvLayer[];
  background: EnvLayer;
  midground: EnvLayer;
  foreground: EnvLayer;
}

/** Tag a path list as one parallax plane. */
export function envLayer(name: string, depth: EnvDepth, paths: VectorPath[]): EnvLayer {
  return { name, depth, parallax: PARALLAX_BY_DEPTH[depth], paths };
}

/**
 * Normalise any composable layers into an environment: stable-sorted
 * back → front, with same-depth layers merged into the convenience
 * background / midground / foreground planes (empty plane if absent).
 */
export function composeLayers(bg: string, layers: EnvLayer[]): EnvironmentLayers {
  const sorted = [...layers].sort((a, b) => DEPTH_ORDER[a.depth] - DEPTH_ORDER[b.depth]);
  const plane = (depth: EnvDepth): EnvLayer => {
    const mine = sorted.filter((l) => l.depth === depth);
    return envLayer(mine.map((l) => l.name).join(' + ') || depth, depth,
      mine.flatMap((l) => l.paths));
  };
  return {
    bg, layers: sorted,
    background: plane('background'), midground: plane('midground'), foreground: plane('foreground'),
  };
}

/** All paths back → front, ready to drop into a sentenceDraw Layer. */
export function flattenEnvironment(env: EnvironmentLayers): VectorPath[] {
  return env.layers.flatMap((l) => l.paths);
}

/**
 * Horizontal shift (frame-width fraction) for a plane under a camera move
 * of `cameraX` frame widths: foreground tracks the camera, background
 * barely moves. Apply by translating node x by offset * frame width.
 */
export function parallaxOffset(depth: EnvDepth, cameraX: number): number {
  return -PARALLAX_BY_DEPTH[depth] * cameraX;
}

/* ---------------- palette-derived colour helpers ---------------- */

function mix(a: string, b: string, t: number): string {
  const pa = /^#([0-9a-f]{6})$/i.exec(a), pb = /^#([0-9a-f]{6})$/i.exec(b);
  if (!pa || !pb) return a;
  const na = parseInt(pa[1], 16), nb = parseInt(pb[1], 16);
  const ch = (s: number) => Math.round(((na >> s) & 255) + (((nb >> s) & 255) - ((na >> s) & 255)) * t);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`;
}
const tint = (c: string, t: number) => mix(c, '#ffffff', t);
const shade = (c: string, t: number) => mix(c, '#000000', t);

/**
 * Aerial perspective, flat-style: background colours are mixed toward the
 * sky (paler, lower contrast), foreground colours deepened slightly.
 * This is what makes the three planes read as depth without any blur.
 */
export function depthPalette(p: SettingPalette, depth?: EnvDepth): SettingPalette {
  if (!depth || depth === 'midground') return p;
  if (depth === 'background') {
    return {
      sky: p.sky,
      far: mix(p.far, p.sky, 0.4), mid: mix(p.mid, p.sky, 0.38),
      ground: mix(p.ground, p.sky, 0.3), accent: mix(p.accent, p.sky, 0.35),
      wall: mix(p.wall, p.sky, 0.3),
    };
  }
  return {
    sky: p.sky,
    far: shade(p.far, 0.08), mid: shade(p.mid, 0.1),
    ground: shade(p.ground, 0.12), accent: shade(p.accent, 0.05),
    wall: shade(p.wall, 0.06),
  };
}

/** Deterministic hash in [0,1) from seed + index (same seed → same scene). */
function h01(seed: number, i: number): number {
  const x = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
const jit = (seed: number, i: number, amt: number) => (h01(seed, i) * 2 - 1) * amt;

/** y-fraction length → x-fraction length (keeps shapes unsquashed). */
const X = (d: D, v: number) => (v * d.H) / d.W;
/** y-fraction length → short-side fraction, for ellipse radii. */
const R = (d: D, v: number) => (v * d.H) / d.S;

export interface EnvElementOptions {
  name?: string;
  seed?: number;
  /** Plane the element will sit on; drives aerial-perspective tinting. */
  depth?: EnvDepth;
}

/* ------------------------------- trees ------------------------------- */

export type TreeSpecies =
  | 'round' | 'pine' | 'palm' | 'willow' | 'banyan' | 'acacia' | 'birch' | 'blossom';
export const TREE_SPECIES: TreeSpecies[] = [
  'round', 'pine', 'palm', 'willow', 'banyan', 'acacia', 'birch', 'blossom',
];

export interface TreeOptions extends EnvElementOptions {
  cx: number;
  baseY: number;
  /** Height as a fraction of frame height. */
  height: number;
}

/**
 * One designed tree of a named species — each species has its own
 * silhouette (tiered pine, drooping willow strands, flat acacia umbrella,
 * banyan aerial roots, palm fronds, pale birch trunk, blossom canopy),
 * a tapered trunk with branches, two-tone flat canopy and a ground
 * shadow plane. Centre x / base y / height are frame fractions.
 */
export function designedTree(
  d: D, species: TreeSpecies, palette: SettingPalette, opts: TreeOptions,
): VectorPath[] {
  const p = depthPalette(palette, opts.depth);
  const name = opts.name ?? `${species} tree`;
  const seed = opts.seed ?? 1;
  const { cx, baseY, height: h } = opts;
  const u = X(d, h); // full height expressed in x-fractions
  const trunk = shade(p.ground, 0.35);
  const dark = shade(p.mid, 0.22), mid = p.mid, light = tint(p.mid, 0.28);
  const shadow = d.ellipse(`${name} ground shadow`, cx + u * 0.05, baseY - h * 0.012,
    R(d, h * 0.17), R(d, h * 0.028), shade(p.ground, 0.18));
  const lobe = (n: string, x: number, y: number, r: number, fill: string, squash = 0.86) =>
    d.ellipse(n, x, y, R(d, r * 1.18), R(d, r * squash), fill);
  const taperedTrunk = (topY: number, wBase: number, wTop: number, fill = trunk) =>
    d.poly(`${name} trunk`, [
      [cx - u * wBase, baseY], [cx - u * wTop, topY],
      [cx + u * wTop, topY], [cx + u * wBase, baseY],
    ], fill);
  const branches = (fromY: number, reach: number, topY: number): VectorPath[] =>
    [-1, 0, 1].map((s, i) => d.line(`${name} branch ${i + 1}`,
      [[cx, fromY], [cx + s * u * reach * 0.55, (fromY + topY) / 2],
       [cx + s * u * reach, topY + Math.abs(s) * h * 0.05]],
      trunk, 0.011));

  switch (species) {
    case 'pine': {
      const tier = (n: string, yBase: number, yTop: number, halfW: number, fill: string) => {
        // Notched tier edge: zigzag hem reads as layered needles, flat.
        const pts: Pt[] = [[cx, yTop]];
        const steps = 4;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          pts.push([cx + u * halfW * t, yTop + (yBase - yTop) * t - (i % 2 ? h * 0.022 : 0)]);
        }
        for (let i = steps; i >= 0; i--) {
          const t = i / steps;
          pts.push([cx - u * halfW * t, yTop + (yBase - yTop) * t - (i % 2 ? h * 0.022 : 0)]);
        }
        return d.poly(n, pts, fill);
      };
      return [
        shadow,
        d.rect(`${name} trunk`, cx - u * 0.035, baseY - h * 0.18, u * 0.07, h * 0.18, 0.003, trunk),
        tier(`${name} tier low`, baseY - h * 0.14, baseY - h * 0.58, 0.3, dark),
        tier(`${name} tier mid`, baseY - h * 0.42, baseY - h * 0.8, 0.235, mid),
        tier(`${name} tier top`, baseY - h * 0.66, baseY - h, 0.16, light),
        d.line(`${name} trunk highlight`, [[cx - u * 0.015, baseY - h * 0.02], [cx - u * 0.015, baseY - h * 0.16]],
          tint(trunk, 0.35), 0.007),
      ];
    }
    case 'palm': {
      const topX = cx + u * 0.14, topY = baseY - h * 0.92;
      const fronds: VectorPath[] = [];
      const angles = [-2.75, -2.25, -1.75, -1.25, -0.75, -0.3];
      angles.forEach((a, i) => {
        const len = h * (0.4 + h01(seed, i) * 0.07);
        const tipX = topX + Math.cos(a) * X(d, len);
        const tipY = topY + Math.sin(a) * len * 0.55 + h * 0.16;
        const midX = topX + Math.cos(a) * X(d, len * 0.55);
        const midY = topY + Math.sin(a) * len * 0.5 - h * 0.05;
        fronds.push(d.poly(`${name} frond ${i + 1}`, [
          [topX, topY], [midX, midY - h * 0.02], [tipX, tipY],
          [midX, midY + h * 0.035],
        ], i % 2 ? mid : dark));
      });
      return [
        shadow,
        d.blob(`${name} curved trunk`, [
          [cx - u * 0.045, baseY], [cx - u * 0.01, baseY - h * 0.45],
          [topX - u * 0.03, topY + h * 0.04], [topX + u * 0.035, topY + h * 0.02],
          [cx + u * 0.07, baseY - h * 0.45], [cx + u * 0.055, baseY],
        ], trunk),
        ...[0.22, 0.42, 0.62].map((t, i) => d.line(`${name} trunk ring ${i + 1}`,
          [[cx + u * (0.01 + t * 0.09) - u * 0.04, baseY - h * t],
           [cx + u * (0.01 + t * 0.09) + u * 0.045, baseY - h * t - h * 0.015]],
          shade(trunk, 0.3), 0.007)),
        ...fronds,
        d.ellipse(`${name} coconut left`, topX - u * 0.045, topY + h * 0.045, R(d, h * 0.038), R(d, h * 0.038), shade(p.accent, 0.2)),
        d.ellipse(`${name} coconut right`, topX + u * 0.04, topY + h * 0.055, R(d, h * 0.034), R(d, h * 0.034), p.accent),
      ];
    }
    case 'willow': {
      const domeY = baseY - h * 0.78;
      const strands: VectorPath[] = [];
      for (let i = 0; i < 9; i++) {
        const t = i / 8, sx = cx + (t - 0.5) * u * 0.62;
        const len = h * (0.42 - Math.abs(t - 0.5) * 0.35 + h01(seed, i) * 0.05);
        strands.push(d.line(`${name} hanging strand ${i + 1}`,
          [[sx, domeY + h * 0.04], [sx + jit(seed, i + 20, u * 0.02), domeY + len * 0.55],
           [sx + jit(seed, i + 40, u * 0.03), domeY + len]],
          i % 2 ? mid : light, 0.009));
      }
      return [
        shadow, taperedTrunk(baseY - h * 0.55, 0.07, 0.035),
        ...branches(baseY - h * 0.5, 0.2, domeY),
        lobe(`${name} canopy shade`, cx + u * 0.05, domeY + h * 0.03, h * 0.3, dark, 0.72),
        lobe(`${name} canopy`, cx - u * 0.03, domeY - h * 0.03, h * 0.3, mid, 0.74),
        lobe(`${name} canopy light`, cx - u * 0.13, domeY - h * 0.1, h * 0.17, light, 0.7),
        ...strands,
      ];
    }
    case 'banyan': {
      const roots: VectorPath[] = [-0.34, -0.22, 0.24, 0.36].map((o, i) =>
        d.line(`${name} aerial root ${i + 1}`,
          [[cx + u * o, baseY - h * 0.62], [cx + u * o * 1.04, baseY - h * 0.3],
           [cx + u * o * 1.08, baseY]], shade(trunk, 0.15), 0.01));
      return [
        shadow, taperedTrunk(baseY - h * 0.6, 0.13, 0.07),
        d.poly(`${name} trunk shade plane`, [
          [cx + u * 0.02, baseY], [cx + u * 0.03, baseY - h * 0.6],
          [cx + u * 0.07, baseY - h * 0.6], [cx + u * 0.13, baseY],
        ], shade(trunk, 0.25)),
        ...branches(baseY - h * 0.55, 0.34, baseY - h * 0.72),
        ...roots,
        lobe(`${name} canopy shade`, cx + u * 0.07, baseY - h * 0.74, h * 0.34, dark, 0.55),
        lobe(`${name} canopy`, cx - u * 0.04, baseY - h * 0.8, h * 0.35, mid, 0.56),
        lobe(`${name} canopy light`, cx - u * 0.18, baseY - h * 0.87, h * 0.19, light, 0.52),
        lobe(`${name} canopy right`, cx + u * 0.24, baseY - h * 0.82, h * 0.17, tint(p.mid, 0.14), 0.54),
      ];
    }
    case 'acacia': {
      return [
        shadow, taperedTrunk(baseY - h * 0.52, 0.055, 0.028),
        ...[-1, -0.45, 0.45, 1].map((s, i) => d.line(`${name} fork branch ${i + 1}`,
          [[cx, baseY - h * 0.5], [cx + s * u * 0.2, baseY - h * 0.66],
           [cx + s * u * 0.36, baseY - h * 0.76]], trunk, 0.01)),
        lobe(`${name} umbrella shade`, cx + u * 0.04, baseY - h * 0.78, h * 0.4, dark, 0.3),
        lobe(`${name} umbrella canopy`, cx - u * 0.02, baseY - h * 0.84, h * 0.4, mid, 0.3),
        lobe(`${name} umbrella light`, cx - u * 0.16, baseY - h * 0.88, h * 0.22, light, 0.28),
      ];
    }
    case 'birch': {
      const pale = tint(p.wall, 0.45);
      const clusters: VectorPath[] = [];
      const spots: [number, number, number][] = [
        [-0.2, 0.78, 0.13], [0.16, 0.84, 0.14], [-0.05, 0.94, 0.15],
        [0.24, 0.68, 0.1], [-0.26, 0.64, 0.1],
      ];
      spots.forEach(([o, t, r], i) => {
        clusters.push(d.line(`${name} twig ${i + 1}`,
          [[cx, baseY - h * 0.55], [cx + u * o, baseY - h * t]], shade(p.ground, 0.3), 0.007));
        clusters.push(lobe(`${name} leaf cluster ${i + 1}`, cx + u * o, baseY - h * t,
          h * r, i % 2 ? light : mid, 0.9));
      });
      return [
        shadow,
        d.poly(`${name} pale trunk`, [
          [cx - u * 0.032, baseY], [cx - u * 0.016, baseY - h * 0.72],
          [cx + u * 0.016, baseY - h * 0.72], [cx + u * 0.032, baseY],
        ], pale),
        ...[0.14, 0.3, 0.46, 0.6].map((t, i) => d.line(`${name} bark dash ${i + 1}`,
          [[cx - u * 0.02 + jit(seed, i, u * 0.008), baseY - h * t],
           [cx + u * 0.018 + jit(seed, i + 9, u * 0.008), baseY - h * t - h * 0.012]],
          shade(p.ground, 0.45), 0.008)),
        ...clusters,
      ];
    }
    case 'blossom': {
      const bloom = tint(p.accent, 0.42), bloomDark = tint(p.accent, 0.12);
      const petals: VectorPath[] = [];
      for (let i = 0; i < 6; i++) {
        petals.push(d.ellipse(`${name} falling petal ${i + 1}`,
          cx + jit(seed, i + 30, u * 0.3), baseY - h * (0.18 + h01(seed, i + 50) * 0.34),
          R(d, h * 0.02), R(d, h * 0.013), bloom));
      }
      return [
        shadow, taperedTrunk(baseY - h * 0.54, 0.065, 0.032, shade(p.ground, 0.45)),
        ...branches(baseY - h * 0.48, 0.24, baseY - h * 0.72),
        lobe(`${name} blossom shade`, cx + u * 0.06, baseY - h * 0.72, h * 0.3, bloomDark),
        lobe(`${name} blossom canopy`, cx - u * 0.04, baseY - h * 0.8, h * 0.3, bloom),
        lobe(`${name} blossom light`, cx - u * 0.15, baseY - h * 0.89, h * 0.17, tint(p.accent, 0.62)),
        lobe(`${name} blossom right`, cx + u * 0.2, baseY - h * 0.84, h * 0.16, tint(p.accent, 0.3)),
        ...petals,
      ];
    }
    default: { // round
      const fruit: VectorPath[] = [];
      for (let i = 0; i < 6; i++) {
        fruit.push(d.ellipse(`${name} fruit ${i + 1}`,
          cx + jit(seed, i + 60, u * 0.24), baseY - h * (0.66 + h01(seed, i + 70) * 0.26),
          R(d, h * 0.024), R(d, h * 0.024), p.accent));
      }
      return [
        shadow, taperedTrunk(baseY - h * 0.56, 0.075, 0.038),
        d.poly(`${name} trunk shade plane`, [
          [cx + u * 0.012, baseY], [cx + u * 0.014, baseY - h * 0.56],
          [cx + u * 0.038, baseY - h * 0.56], [cx + u * 0.075, baseY],
        ], shade(trunk, 0.28)),
        ...branches(baseY - h * 0.5, 0.22, baseY - h * 0.74),
        lobe(`${name} canopy shade`, cx + u * 0.07, baseY - h * 0.72, h * 0.32, dark),
        lobe(`${name} canopy`, cx - u * 0.04, baseY - h * 0.8, h * 0.32, mid),
        lobe(`${name} canopy light`, cx - u * 0.16, baseY - h * 0.9, h * 0.18, light),
        lobe(`${name} canopy right`, cx + u * 0.22, baseY - h * 0.86, h * 0.16, tint(p.mid, 0.15)),
        ...fruit,
      ];
    }
  }
}

/* ----------------------------- buildings ----------------------------- */

export type BuildingKind = 'house' | 'hut' | 'apartment' | 'tower' | 'shop';
export const BUILDING_KINDS: BuildingKind[] = ['house', 'hut', 'apartment', 'tower', 'shop'];

export interface BuildingOptions extends EnvElementOptions {
  /** Left edge, frame-width fraction. */
  x: number;
  baseY: number;
  /** Width, frame-width fraction. */
  width: number;
  /** Total height incl. roof, frame-height fraction. */
  height: number;
  /** Window rows; defaults per kind (tower 5, apartment 3, else 1). */
  floors?: number;
  /** Fraction of windows lit warm (accent tint); default 0.35. */
  litRatio?: number;
}

/**
 * One designed building: wall plane with flat side-shade strip, plinth,
 * kind-specific roof (gable + chimney + tile lines / layered thatch /
 * parapet + roof box / mast + beacon / striped shop awning), a real
 * window grid (frame, glass, mullion, some lit), panelled door with
 * knob and step, drainpipe, balconies / AC boxes where the kind has
 * them. No signage text — the shop fascia stays a blank colour board.
 */
export function designedBuilding(
  d: D, kind: BuildingKind, palette: SettingPalette, opts: BuildingOptions,
): VectorPath[] {
  const p = depthPalette(palette, opts.depth);
  const name = opts.name ?? `${kind} building`;
  const seed = opts.seed ?? 1;
  const { x, baseY, width: w, height: h } = opts;
  const roofH = h * (kind === 'house' ? 0.3 : kind === 'hut' ? 0.34 : kind === 'shop' ? 0.1 : 0.07);
  const wallTop = baseY - h + roofH;
  const wallH = baseY - wallTop;
  const wall = kind === 'hut' ? tint(p.wall, 0.05) : p.wall;
  const out: VectorPath[] = [
    d.ellipse(`${name} ground shadow`, x + w / 2, baseY - 0.008,
      R(d, h * 0.3), R(d, 0.016), shade(p.ground, 0.18)),
    d.rect(`${name} wall`, x, wallTop, w, wallH, 0.004, wall),
    d.rect(`${name} wall shade plane`, x + w * 0.8, wallTop, w * 0.2, wallH, 0, shade(wall, 0.14)),
    d.rect(`${name} plinth`, x - w * 0.02, baseY - wallH * 0.07, w * 1.04, wallH * 0.07, 0.003,
      shade(p.ground, 0.2)),
    d.line(`${name} drainpipe`, [[x + w * 0.93, wallTop + wallH * 0.04], [x + w * 0.93, baseY - wallH * 0.06]],
      shade(p.mid, 0.35), 0.008),
  ];

  /* roof per kind */
  if (kind === 'house') {
    out.push(
      d.rect(`${name} chimney`, x + w * 0.68, baseY - h - h * 0.02, w * 0.11, roofH * 0.75, 0.003,
        shade(p.mid, 0.25)),
      d.poly(`${name} gable roof`, [
        [x - w * 0.07, wallTop + wallH * 0.02], [x + w * 0.5, baseY - h],
        [x + w * 1.07, wallTop + wallH * 0.02],
      ], shade(p.accent, 0.12)),
      d.poly(`${name} roof shade plane`, [
        [x + w * 0.5, baseY - h], [x + w * 1.07, wallTop + wallH * 0.02],
        [x + w * 0.5, wallTop + wallH * 0.02],
      ], shade(p.accent, 0.3)),
      d.line(`${name} roof ridge`, [[x + w * 0.5, baseY - h], [x + w * 0.5, wallTop]],
        shade(p.accent, 0.4), 0.007),
      ...[0.3, 0.55, 0.8].map((t, i) => d.line(`${name} roof tile line ${i + 1}`,
        [[x + w * (0.5 - 0.55 * t), baseY - h + roofH * t],
         [x + w * (0.5 + 0.55 * t), baseY - h + roofH * t]],
        shade(p.accent, 0.32), 0.006)),
      d.ellipse(`${name} round attic window`, x + w * 0.5, wallTop - roofH * 0.32,
        R(d, h * 0.045), R(d, h * 0.045), tint(p.sky, 0.4)),
    );
  } else if (kind === 'hut') {
    for (let i = 0; i < 3; i++) {
      const t = i / 3, y0 = baseY - h + roofH * t, spread = 0.62 - t * 0.1;
      out.push(d.poly(`${name} thatch layer ${i + 1}`, [
        [x + w * (0.5 - spread), y0 + roofH * 0.42], [x + w * 0.5, y0],
        [x + w * (0.5 + spread), y0 + roofH * 0.42],
        [x + w * (0.5 + spread * 0.82), y0 + roofH * 0.5],
        [x + w * (0.5 - spread * 0.82), y0 + roofH * 0.5],
      ], i % 2 ? tint(p.accent, 0.32) : tint(p.accent, 0.12)));
    }
    out.push(d.line(`${name} thatch ridge`, [[x + w * 0.38, baseY - h + roofH * 0.04],
      [x + w * 0.62, baseY - h + roofH * 0.04]], shade(p.accent, 0.25), 0.01));
  } else if (kind === 'shop') {
    out.push(
      d.rect(`${name} parapet`, x - w * 0.02, wallTop - roofH, w * 1.04, roofH, 0.003, shade(p.mid, 0.2)),
      d.rect(`${name} blank fascia board`, x + w * 0.08, wallTop + wallH * 0.03, w * 0.84, wallH * 0.13,
        0.004, p.accent),
      d.poly(`${name} awning`, [
        [x - w * 0.04, wallTop + wallH * 0.34], [x + w * 1.04, wallTop + wallH * 0.34],
        [x + w * 0.96, wallTop + wallH * 0.2], [x + w * 0.04, wallTop + wallH * 0.2],
      ], tint(p.accent, 0.15)),
      ...[0, 1, 2, 3].map((i) => d.poly(`${name} awning stripe ${i + 1}`, [
        [x + w * (0.06 + i * 0.24), wallTop + wallH * 0.34],
        [x + w * (0.17 + i * 0.24), wallTop + wallH * 0.34],
        [x + w * (0.15 + i * 0.235), wallTop + wallH * 0.2],
        [x + w * (0.05 + i * 0.235), wallTop + wallH * 0.2],
      ], tint(p.wall, 0.4))),
    );
  } else { // apartment / tower
    out.push(
      d.rect(`${name} parapet`, x - w * 0.02, wallTop - roofH, w * 1.04, roofH, 0.003, shade(p.mid, 0.22)),
      d.rect(`${name} roof box`, x + w * 0.12, wallTop - roofH * 2.1, w * 0.3, roofH * 1.15, 0.003,
        tint(p.mid, 0.2)),
      d.line(`${name} cornice line`, [[x, wallTop + wallH * 0.05], [x + w, wallTop + wallH * 0.05]],
        shade(wall, 0.25), 0.007),
    );
    if (kind === 'tower') {
      out.push(
        d.line(`${name} antenna mast`, [[x + w * 0.72, wallTop - roofH], [x + w * 0.72, baseY - h - h * 0.09]],
          shade(p.ground, 0.45), 0.008),
        d.ellipse(`${name} beacon light`, x + w * 0.72, baseY - h - h * 0.1,
          R(d, h * 0.018), R(d, h * 0.018), p.accent),
      );
    }
  }

  /* window grid (upper wall; door owns the bottom centre) */
  const floors = opts.floors ?? (kind === 'tower' ? 5 : kind === 'apartment' ? 3 : 1);
  const cols = kind === 'tower' ? 2 : kind === 'apartment' ? 3 : kind === 'shop' ? 1 : 2;
  const litRatio = opts.litRatio ?? 0.35;
  const winAreaTop = wallTop + wallH * (kind === 'shop' ? 0.38 : 0.1);
  const winAreaH = wallH * (kind === 'shop' ? 0.34 : 0.58);
  const cellW = (w * 0.84) / cols, cellH = winAreaH / floors;
  let wi = 0;
  for (let row = 0; row < floors; row++) {
    for (let col = 0; col < cols; col++) {
      wi++;
      const wx = x + w * 0.08 + col * cellW + cellW * 0.18;
      const ww = cellW * 0.64;
      const wy = winAreaTop + row * cellH + cellH * 0.16;
      const wh = cellH * 0.68;
      const lit = h01(seed, wi * 3) < litRatio;
      out.push(
        d.rect(`${name} window frame ${wi}`, wx - ww * 0.07, wy - wh * 0.05, ww * 1.14, wh * 1.1,
          0.003, shade(p.mid, 0.3)),
        d.rect(`${name} window ${wi}`, wx, wy, ww, wh, 0.002,
          lit ? tint(p.accent, 0.45) : tint(p.sky, 0.35)),
        d.line(`${name} window mullion ${wi}`, [[wx + ww / 2, wy], [wx + ww / 2, wy + wh]],
          shade(p.mid, 0.3), 0.005),
        d.line(`${name} window sill ${wi}`, [[wx - ww * 0.1, wy + wh * 1.08], [wx + ww * 1.1, wy + wh * 1.08]],
          shade(wall, 0.3), 0.006),
      );
      if (kind === 'apartment' && row === floors - 1) {
        out.push(
          d.rect(`${name} balcony slab ${col + 1}`, wx - ww * 0.18, wy + wh * 1.12, ww * 1.36, wh * 0.1,
            0.002, shade(p.mid, 0.15)),
          d.line(`${name} balcony rail ${col + 1}`,
            [[wx - ww * 0.18, wy + wh * 0.82], [wx + ww * 1.18, wy + wh * 0.82]],
            shade(p.ground, 0.35), 0.006),
        );
      }
      if ((kind === 'apartment' || kind === 'tower') && h01(seed, wi * 7) < 0.4) {
        out.push(d.rect(`${name} wall unit ${wi}`, wx + ww * 0.15, wy + wh * 1.16, ww * 0.55, wh * 0.3,
          0.002, tint(p.mid, 0.35)));
      }
    }
  }

  /* door */
  const doorW = w * (kind === 'shop' ? 0.2 : 0.22);
  const doorH = wallH * (kind === 'hut' ? 0.52 : 0.34);
  const doorX = kind === 'shop' ? x + w * 0.72 : x + w / 2 - doorW / 2;
  out.push(
    d.rect(`${name} door frame`, doorX - doorW * 0.08, baseY - doorH, doorW * 1.16, doorH, 0.004,
      shade(p.mid, 0.35)),
    d.rect(`${name} door`, doorX, baseY - doorH * 0.96, doorW, doorH * 0.96, 0.003, shade(p.mid, 0.12)),
    d.rect(`${name} door panel`, doorX + doorW * 0.18, baseY - doorH * 0.82, doorW * 0.64, doorH * 0.34,
      0.003, tint(p.mid, 0.22)),
    d.ellipse(`${name} door knob`, doorX + doorW * 0.82, baseY - doorH * 0.42,
      R(d, h * 0.014), R(d, h * 0.014), p.accent),
    d.rect(`${name} door step`, doorX - doorW * 0.25, baseY - wallH * 0.025, doorW * 1.5, wallH * 0.025,
      0.002, tint(p.ground, 0.3)),
  );
  return out;
}

/* ----------------------------- mountains ----------------------------- */

export interface MountainOptions extends EnvElementOptions {
  baseY: number;
  /** Tallest peak height, frame-height fraction. */
  height: number;
  peaks?: number;
  /** Snow caps on the tall peaks; default true. */
  snow?: boolean;
}

/**
 * A designed mountain range: jagged ridge silhouette across the full
 * frame, flat facet shade plane on each peak's lee slope, jagged snow
 * caps on tall peaks, ridge highlight lines and a rolling foothill band
 * in front. Deterministic per seed.
 */
export function mountainRange(
  d: D, palette: SettingPalette, opts: MountainOptions,
): VectorPath[] {
  const p = depthPalette(palette, opts.depth ?? 'background');
  const name = opts.name ?? 'mountain range';
  const seed = opts.seed ?? 1;
  const { baseY, height: h } = opts;
  const peaks = Math.max(2, opts.peaks ?? 5);
  const factors = [0.78, 1, 0.66, 0.92, 0.72, 0.98, 0.62, 0.86];
  const apexes: Pt[] = [];
  const ridge: Pt[] = [[-0.06, baseY]];
  for (let i = 0; i < peaks; i++) {
    const ax = -0.02 + ((i + 0.5) / peaks) * 1.04 + jit(seed, i, 0.02);
    const f = factors[i % factors.length] * (0.92 + h01(seed, i + 10) * 0.16);
    const ay = baseY - h * Math.min(1.05, f);
    apexes.push([ax, ay]);
    ridge.push([ax, ay]);
    if (i < peaks - 1) {
      ridge.push([ax + 0.52 / peaks, baseY - h * (0.34 + h01(seed, i + 20) * 0.14)]);
    }
  }
  ridge.push([1.06, baseY]);
  const out: VectorPath[] = [
    d.poly(`${name} ridge silhouette`, ridge, p.far),
  ];
  apexes.forEach(([ax, ay], i) => {
    const footX = ax + 0.5 / peaks;
    out.push(d.poly(`${name} facet shade ${i + 1}`, [
      [ax, ay], [footX, baseY - h * 0.36], [ax + 0.12 / peaks, baseY],
    ], shade(p.far, 0.18)));
    out.push(d.line(`${name} ridge highlight ${i + 1}`,
      [[ax - 0.34 / peaks, baseY - h * 0.42], [ax, ay]], tint(p.far, 0.4), 0.007));
    if ((opts.snow ?? true) && baseY - ay > h * 0.8) {
      const capW = 0.16 / peaks, capY = ay + h * 0.16;
      out.push(d.poly(`${name} snow cap ${i + 1}`, [
        [ax, ay], [ax + capW, capY], [ax + capW * 0.45, capY - h * 0.045],
        [ax + capW * 0.1, capY + h * 0.02], [ax - capW * 0.35, capY - h * 0.04],
        [ax - capW, capY],
      ], tint(p.wall, 0.65)));
    }
  });
  out.push(d.ground(`${name} foothill band`, baseY - h * 0.1, mix(p.far, p.mid, 0.45), 0.018, seed + 4));
  return out;
}

/* ------------------------------- clouds ------------------------------ */

export type CloudKind = 'puff' | 'streak' | 'tower' | 'flat' | 'wisp';
export const CLOUD_KINDS: CloudKind[] = ['puff', 'streak', 'tower', 'flat', 'wisp'];

export interface CloudOptions extends EnvElementOptions {
  cx: number;
  cy: number;
  /** Cloud height scale, frame-height fraction (width follows kind). */
  scale: number;
}

/**
 * One designed cloud from the family: puff (lobed, flat base), streak
 * (long thin bands), tower (stacked cumulus), flat (wide slab) or wisp
 * (thin curved strands). Every kind carries a flat underside shade plane
 * so the family reads as one designed set, not random blobs.
 */
export function designedCloud(
  d: D, kind: CloudKind, palette: SettingPalette, opts: CloudOptions,
): VectorPath[] {
  const p = depthPalette(palette, opts.depth ?? 'background');
  const name = opts.name ?? `${kind} cloud`;
  const { cx, cy, scale: s } = opts;
  const u = X(d, s);
  const body = tint(p.sky, 0.68), under = mix(p.sky, p.far, 0.35);
  const lobe = (n: string, x: number, y: number, rx: number, ry: number, fill: string) =>
    d.ellipse(n, x, y, R(d, rx), R(d, ry), fill);
  switch (kind) {
    case 'streak':
      return [
        lobe(`${name} band low`, cx, cy + s * 0.16, s * 0.95, s * 0.13, under),
        lobe(`${name} band main`, cx - u * 0.08, cy, s * 1.05, s * 0.17, body),
        lobe(`${name} band top`, cx + u * 0.22, cy - s * 0.2, s * 0.62, s * 0.12, tint(p.sky, 0.8)),
      ];
    case 'tower':
      return [
        lobe(`${name} underside`, cx, cy + s * 0.34, s * 0.62, s * 0.2, under),
        lobe(`${name} base lobe`, cx - u * 0.3, cy + s * 0.18, s * 0.42, s * 0.3, body),
        lobe(`${name} mid lobe`, cx + u * 0.08, cy - s * 0.08, s * 0.46, s * 0.36, body),
        lobe(`${name} top lobe`, cx - u * 0.05, cy - s * 0.42, s * 0.34, s * 0.3, tint(p.sky, 0.8)),
        lobe(`${name} side lobe`, cx + u * 0.42, cy + s * 0.22, s * 0.3, s * 0.22, body),
      ];
    case 'flat':
      return [
        lobe(`${name} underside`, cx, cy + s * 0.14, s * 1.15, s * 0.16, under),
        lobe(`${name} slab`, cx, cy, s * 1.2, s * 0.2, body),
        lobe(`${name} slab light`, cx - u * 0.3, cy - s * 0.13, s * 0.55, s * 0.12, tint(p.sky, 0.82)),
      ];
    case 'wisp':
      return [0, 1, 2].map((i) => {
        const y = cy + (i - 1) * s * 0.22, len = u * (1.5 - i * 0.28);
        return d.line(`${name} strand ${i + 1}`, [
          [cx - len / 2, y + s * 0.05], [cx - len * 0.15, y - s * 0.07],
          [cx + len * 0.2, y + s * 0.03], [cx + len / 2, y - s * 0.05],
        ], i === 1 ? under : body, 0.011 - i * 0.002);
      });
    default: // puff
      return [
        lobe(`${name} underside`, cx + u * 0.05, cy + s * 0.22, s * 0.78, s * 0.24, under),
        lobe(`${name} lobe left`, cx - u * 0.48, cy + s * 0.08, s * 0.42, s * 0.32, body),
        lobe(`${name} lobe centre`, cx - u * 0.05, cy - s * 0.14, s * 0.52, s * 0.42, body),
        lobe(`${name} lobe right`, cx + u * 0.48, cy + s * 0.06, s * 0.4, s * 0.3, body),
        lobe(`${name} lobe light`, cx - u * 0.22, cy - s * 0.3, s * 0.3, s * 0.24, tint(p.sky, 0.85)),
        d.rect(`${name} flat base`, cx - u * 0.72, cy + s * 0.2, u * 1.44, s * 0.14, 0.01, body),
      ];
  }
}

export interface CloudBankOptions extends EnvElementOptions {
  cy?: number;
  count?: number;
  scale?: number;
}

/** A family row of clouds across the sky — kinds and sizes cycle by seed. */
export function cloudBank(
  d: D, palette: SettingPalette, opts: CloudBankOptions = {},
): VectorPath[] {
  const seed = opts.seed ?? 1;
  const count = opts.count ?? 4;
  const base = opts.scale ?? 0.09;
  const out: VectorPath[] = [];
  for (let i = 0; i < count; i++) {
    const kind = CLOUD_KINDS[(i + Math.abs(Math.round(seed))) % CLOUD_KINDS.length];
    out.push(...designedCloud(d, kind, palette, {
      name: `${opts.name ?? 'cloud bank'} ${kind} ${i + 1}`,
      cx: 0.08 + (i / Math.max(1, count - 1)) * 0.84 + jit(seed, i, 0.03),
      cy: (opts.cy ?? 0.13) + jit(seed, i + 10, 0.035),
      scale: base * (0.75 + h01(seed, i + 20) * 0.6),
      seed: seed + i, depth: opts.depth,
    }));
  }
  return out;
}

/* --------------------------- ground texture -------------------------- */

export type GroundKind = 'grass' | 'dirt' | 'paved' | 'sand' | 'snow' | 'field-rows';
export const GROUND_KINDS: GroundKind[] = ['grass', 'dirt', 'paved', 'sand', 'snow', 'field-rows'];

export interface GroundOptions extends EnvElementOptions {
  /** Horizon y where the ground band starts. */
  y: number;
  /** Pattern density multiplier; default 1. */
  density?: number;
}

/**
 * Ground band with a flat pattern texture (no noise, no gradient):
 * grass tufts, dirt speck + cracks, paved slab seams, sand ripples,
 * snow drifts + sparkles, or converging field rows with crop dots.
 * Pattern marks grow toward the viewer, reinforcing the plane's depth.
 */
export function groundTexture(
  d: D, kind: GroundKind, palette: SettingPalette, opts: GroundOptions,
): VectorPath[] {
  const p = depthPalette(palette, opts.depth ?? 'foreground');
  const name = opts.name ?? `${kind} ground`;
  const seed = opts.seed ?? 1;
  const { y } = opts;
  const density = opts.density ?? 1;
  const base = kind === 'grass' ? mix(p.ground, p.mid, 0.45)
    : kind === 'sand' ? tint(p.ground, 0.42)
    : kind === 'snow' ? tint(p.wall, 0.5)
    : kind === 'paved' ? tint(p.ground, 0.18)
    : p.ground;
  const out: VectorPath[] = [d.ground(`${name} band`, y, base, 0.014, seed)];
  const rows = [0.1, 0.3, 0.55, 0.82]; // fraction of band depth, near rows bigger
  const rowY = (t: number) => y + (1.0 - y) * t;

  if (kind === 'paved') {
    rows.forEach((t, i) => {
      out.push(d.line(`${name} slab seam row ${i + 1}`, [[-0.02, rowY(t)], [1.02, rowY(t)]],
        shade(base, 0.28), 0.006 + t * 0.005));
      const seams = Math.round((4 + i * 2) * density);
      for (let sIdx = 0; sIdx < seams; sIdx++) {
        const sx = ((sIdx + (i % 2) * 0.5) / seams) * 1.04 - 0.02;
        out.push(d.line(`${name} slab seam ${i + 1}-${sIdx + 1}`,
          [[sx, rowY(t)], [sx - 0.012, rowY(Math.min(1, t + 0.24))]], shade(base, 0.24), 0.006));
      }
    });
    out.push(d.ellipse(`${name} worn patch`, 0.3 + h01(seed, 3) * 0.4, rowY(0.62),
      R(d, 0.09), R(d, 0.025), tint(base, 0.16)));
    return out;
  }
  if (kind === 'field-rows') {
    const vpX = 0.42 + jit(seed, 1, 0.08); // vanishing point x
    for (let i = 0; i < 7; i++) {
      const bx = -0.25 + i * 0.25;
      out.push(d.poly(`${name} crop row ${i + 1}`, [
        [vpX + (bx - vpX) * 0.06, y + 0.015], [vpX + (bx + 0.09 - vpX) * 0.06, y + 0.015],
        [bx + 0.09, 1.02], [bx, 1.02],
      ], i % 2 ? tint(p.mid, 0.2) : shade(p.mid, 0.1)));
      for (let k = 0; k < 3; k++) {
        const t = 0.25 + k * 0.3;
        out.push(d.ellipse(`${name} crop dot ${i + 1}-${k + 1}`,
          vpX + (bx + 0.045 - vpX) * t, y + (1 - y) * t,
          R(d, 0.008 + t * 0.016), R(d, 0.006 + t * 0.012), tint(p.accent, 0.25)));
      }
    }
    return out;
  }

  rows.forEach((t, ri) => {
    const count = Math.round((5 + ri * 3) * density);
    for (let i = 0; i < count; i++) {
      const mx = 0.02 + h01(seed, ri * 40 + i) * 0.96;
      const my = rowY(t) + jit(seed, ri * 40 + i + 15, 0.012);
      const s = 0.012 + t * 0.03; // mark size grows toward viewer
      const tag = `${ri + 1}-${i + 1}`;
      if (kind === 'grass') {
        const wHalf = X(d, s) * 0.55;
        out.push(d.poly(`${name} tuft ${tag}`, [
          [mx - wHalf, my], [mx - wHalf * 0.55, my - s * 1.15], [mx - wHalf * 0.18, my],
          [mx + wHalf * 0.1, my - s * 1.4], [mx + wHalf * 0.42, my],
          [mx + wHalf * 0.75, my - s], [mx + wHalf, my],
        ], ri % 2 ? shade(p.mid, 0.18) : tint(p.mid, 0.18)));
        if (h01(seed, ri * 40 + i + 25) < 0.3) {
          out.push(d.ellipse(`${name} flower ${tag}`, mx + wHalf, my - s * 0.5,
            R(d, s * 0.32), R(d, s * 0.32), p.accent));
        }
      } else if (kind === 'dirt') {
        out.push(d.ellipse(`${name} speck ${tag}`, mx, my, R(d, s * 0.7), R(d, s * 0.3),
          ri % 2 ? shade(base, 0.22) : tint(base, 0.2)));
        if (i % 3 === 0) {
          out.push(d.line(`${name} crack ${tag}`,
            [[mx, my], [mx + X(d, s * 1.6), my + s * 0.3], [mx + X(d, s * 2.4), my + s * 0.12]],
            shade(base, 0.38), 0.005));
        }
      } else if (kind === 'sand') {
        const wHalf = X(d, s * 2.2);
        out.push(d.line(`${name} ripple ${tag}`,
          [[mx - wHalf, my], [mx - wHalf * 0.3, my - s * 0.42],
           [mx + wHalf * 0.4, my - s * 0.42], [mx + wHalf, my]],
          shade(base, 0.2), 0.006));
      } else { // snow
        out.push(d.ellipse(`${name} drift ${tag}`, mx, my, R(d, s * 1.7), R(d, s * 0.42),
          tint(p.wall, 0.68)));
        if (i % 2 === 0) out.push(d.sparkle(`${name} sparkle ${tag}`, mx + X(d, s), my - s * 0.4,
          s * 0.45, tint(p.sky, 0.55)));
      }
    }
  });
  return out;
}

/* ----------------------------- water waves --------------------------- */

export type WaterKind = 'river' | 'lake' | 'sea' | 'pond';
export const WATER_KINDS: WaterKind[] = ['river', 'lake', 'sea', 'pond'];

export interface WaterOptions extends EnvElementOptions {
  /** Shore / horizon y where the water band starts. */
  y: number;
  /** Band bottom y; default 1.02 (to frame bottom). */
  bottomY?: number;
}

/**
 * Water band with designed flat waves: crest lines in offset rows that
 * grow toward the viewer, foam scallops on the shore edge, sparse
 * accent reflection dashes. Sea gets big crests + foam, river diagonal
 * flow lines, pond concentric rings + lily pads.
 */
export function waterWaves(
  d: D, kind: WaterKind, palette: SettingPalette, opts: WaterOptions,
): VectorPath[] {
  const p = depthPalette(palette, opts.depth ?? 'midground');
  const name = opts.name ?? `${kind} water`;
  const seed = opts.seed ?? 1;
  const { y } = opts;
  const bottom = opts.bottomY ?? 1.02;
  const base = mix(p.sky, p.far, kind === 'pond' ? 0.3 : 0.42);
  const crest = tint(p.wall, 0.6);
  const topPts: Pt[] = [];
  for (let i = 0; i <= 12; i++) {
    topPts.push([-0.06 + (i / 12) * 1.12, y + Math.sin(i * 1.3 + seed) * 0.008]);
  }
  const out: VectorPath[] = [
    d.poly(`${name} band`, [...topPts, [1.06, bottom], [-0.06, bottom]], base),
    d.poly(`${name} deep shade plane`, [
      [-0.06, y + (bottom - y) * 0.55], [1.06, y + (bottom - y) * 0.42],
      [1.06, bottom], [-0.06, bottom],
    ], shade(base, 0.14)),
  ];
  // Foam scallops along the shore edge.
  const foamCount = kind === 'sea' ? 11 : 8;
  for (let i = 0; i < foamCount; i++) {
    const fx = 0.02 + (i / (foamCount - 1)) * 0.96 + jit(seed, i, 0.015);
    out.push(d.ellipse(`${name} foam scallop ${i + 1}`, fx, y + 0.012 + (i % 2) * 0.012,
      R(d, kind === 'sea' ? 0.035 : 0.026), R(d, 0.009), crest));
  }
  if (kind === 'pond') {
    [0.3, 0.52, 0.76].forEach((t, i) => {
      out.push(d.ellipse(`${name} ripple ring ${i + 1}`, 0.5 + jit(seed, i, 0.06),
        y + (bottom - y) * 0.52, R(d, 0.3 * t + 0.06), R(d, 0.075 * t + 0.016),
        'none', crest, 0.006));
    });
    [[0.24, 0.4], [0.72, 0.62], [0.58, 0.3]].forEach(([lx, lt], i) => {
      out.push(d.ellipse(`${name} lily pad ${i + 1}`, lx, y + (bottom - y) * lt,
        R(d, 0.038), R(d, 0.016), p.mid));
    });
    out.push(d.ellipse(`${name} lily flower`, 0.72, y + (bottom - y) * 0.6,
      R(d, 0.016), R(d, 0.016), tint(p.accent, 0.35)));
    return out;
  }
  const rows = kind === 'sea' ? 4 : 3;
  for (let r = 0; r < rows; r++) {
    const t = 0.22 + r * (0.68 / rows);
    const ry = y + (bottom - y) * t;
    const segW = (kind === 'sea' ? 0.2 : 0.15) * (0.7 + t * 0.6);
    const amp = (kind === 'sea' ? 0.02 : 0.012) * (0.6 + t);
    const segs = Math.max(3, Math.round(1 / (segW * 1.5)));
    for (let sIdx = 0; sIdx < segs; sIdx++) {
      const sx = 0.02 + sIdx * segW * 1.5 + (r % 2) * segW * 0.7 + jit(seed, r * 20 + sIdx, 0.012);
      if (sx > 0.98) continue;
      const pts: Pt[] = [];
      for (let k = 0; k <= 4; k++) {
        pts.push([sx + (k / 4) * segW, ry - Math.sin((k / 4) * Math.PI) * amp
          + (kind === 'river' ? (k / 4) * 0.02 : 0)]);
      }
      out.push(d.line(`${name} wave crest ${r + 1}-${sIdx + 1}`, pts, crest, 0.006 + t * 0.005));
    }
    // Sparse warm reflection dashes between crest rows.
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const sx = 0.12 + h01(seed, r * 30 + sIdx + 5) * 0.76;
      out.push(d.line(`${name} reflection dash ${r + 1}-${sIdx + 1}`,
        [[sx, ry + 0.028], [sx + 0.05 + t * 0.04, ry + 0.028]],
        tint(p.accent, 0.5), 0.007));
    }
  }
  return out;
}

/* ----------------------------- street props -------------------------- */

export type StreetPropKind =
  | 'lamp' | 'bench' | 'bin' | 'hydrant' | 'signpost' | 'bus-stop' | 'fence' | 'planter';
export const STREET_PROP_KINDS: StreetPropKind[] = [
  'lamp', 'bench', 'bin', 'hydrant', 'signpost', 'bus-stop', 'fence', 'planter',
];

export interface StreetPropOptions extends EnvElementOptions {
  cx: number;
  baseY: number;
  /** Height as a fraction of frame height (fence/bench span wider). */
  height: number;
  /** Lamp / bus-stop glow tint on; default true. */
  lit?: boolean;
}

/** One designed street prop, flat planes with shade side and details. */
export function streetProp(
  d: D, kind: StreetPropKind, palette: SettingPalette, opts: StreetPropOptions,
): VectorPath[] {
  const p = depthPalette(palette, opts.depth ?? 'foreground');
  const name = opts.name ?? `${kind} prop`;
  const { cx, baseY, height: h } = opts;
  const u = X(d, h);
  const metal = shade(p.ground, 0.42);
  const shadow = d.ellipse(`${name} ground shadow`, cx + u * 0.06, baseY - h * 0.015,
    R(d, h * 0.22), R(d, h * 0.035), shade(p.ground, 0.2));
  switch (kind) {
    case 'lamp':
      return [
        shadow,
        d.rect(`${name} base`, cx - u * 0.07, baseY - h * 0.09, u * 0.14, h * 0.09, 0.004, metal),
        d.line(`${name} post`, [[cx, baseY - h * 0.08], [cx, baseY - h * 0.88]], metal, 0.013),
        d.line(`${name} arm`, [[cx, baseY - h * 0.88], [cx + u * 0.16, baseY - h * 0.96],
          [cx + u * 0.3, baseY - h * 0.96]], metal, 0.011),
        ...((opts.lit ?? true)
          ? [d.ellipse(`${name} glow disc`, cx + u * 0.3, baseY - h * 0.9,
              R(d, h * 0.13), R(d, h * 0.13), tint(p.accent, 0.62))]
          : []),
        d.poly(`${name} lamp shade cap`, [
          [cx + u * 0.18, baseY - h * 0.93], [cx + u * 0.42, baseY - h * 0.93],
          [cx + u * 0.36, baseY - h], [cx + u * 0.24, baseY - h],
        ], shade(p.mid, 0.3)),
        d.ellipse(`${name} bulb`, cx + u * 0.3, baseY - h * 0.9,
          R(d, h * 0.05), R(d, h * 0.05), tint(p.accent, 0.55)),
      ];
    case 'bench': {
      const wHalf = u * 0.85;
      return [
        shadow,
        d.rect(`${name} back slat top`, cx - wHalf, baseY - h * 0.92, wHalf * 2, h * 0.13, 0.004, p.mid),
        d.rect(`${name} back slat low`, cx - wHalf, baseY - h * 0.7, wHalf * 2, h * 0.13, 0.004,
          shade(p.mid, 0.12)),
        d.rect(`${name} seat slat`, cx - wHalf * 1.04, baseY - h * 0.46, wHalf * 2.08, h * 0.12, 0.004,
          tint(p.mid, 0.15)),
        d.line(`${name} leg left`, [[cx - wHalf * 0.82, baseY - h * 0.4], [cx - wHalf * 0.82, baseY]],
          metal, 0.013),
        d.line(`${name} leg right`, [[cx + wHalf * 0.82, baseY - h * 0.4], [cx + wHalf * 0.82, baseY]],
          metal, 0.013),
        d.line(`${name} back post left`, [[cx - wHalf * 0.82, baseY - h * 0.46], [cx - wHalf * 0.82, baseY - h]],
          metal, 0.011),
        d.line(`${name} back post right`, [[cx + wHalf * 0.82, baseY - h * 0.46], [cx + wHalf * 0.82, baseY - h]],
          metal, 0.011),
      ];
    }
    case 'bin':
      return [
        shadow,
        d.poly(`${name} body`, [
          [cx - u * 0.24, baseY - h * 0.82], [cx + u * 0.24, baseY - h * 0.82],
          [cx + u * 0.19, baseY], [cx - u * 0.19, baseY],
        ], shade(p.mid, 0.18)),
        d.poly(`${name} body shade plane`, [
          [cx + u * 0.06, baseY - h * 0.82], [cx + u * 0.24, baseY - h * 0.82],
          [cx + u * 0.19, baseY], [cx + u * 0.05, baseY],
        ], shade(p.mid, 0.34)),
        d.rect(`${name} rim`, cx - u * 0.27, baseY - h * 0.92, u * 0.54, h * 0.11, 0.004, shade(p.mid, 0.4)),
        d.rect(`${name} slot`, cx - u * 0.14, baseY - h * 0.72, u * 0.28, h * 0.07, 0.003,
          shade(p.ground, 0.5)),
        ...[-0.12, 0, 0.12].map((o, i) => d.line(`${name} rib ${i + 1}`,
          [[cx + u * o, baseY - h * 0.6], [cx + u * o * 0.85, baseY - h * 0.08]],
          shade(p.mid, 0.38), 0.006)),
      ];
    case 'hydrant':
      return [
        shadow,
        d.rect(`${name} base flange`, cx - u * 0.2, baseY - h * 0.1, u * 0.4, h * 0.1, 0.004,
          shade(p.accent, 0.35)),
        d.rect(`${name} body`, cx - u * 0.15, baseY - h * 0.72, u * 0.3, h * 0.64, 0.01, p.accent),
        d.rect(`${name} body shade plane`, cx + u * 0.04, baseY - h * 0.72, u * 0.11, h * 0.64, 0,
          shade(p.accent, 0.22)),
        d.ellipse(`${name} dome cap`, cx, baseY - h * 0.74, R(d, h * 0.16), R(d, h * 0.13),
          tint(p.accent, 0.18)),
        d.ellipse(`${name} side cap left`, cx - u * 0.19, baseY - h * 0.52,
          R(d, h * 0.075), R(d, h * 0.075), shade(p.accent, 0.3)),
        d.ellipse(`${name} side cap right`, cx + u * 0.19, baseY - h * 0.52,
          R(d, h * 0.075), R(d, h * 0.075), shade(p.accent, 0.3)),
        d.rect(`${name} top nut`, cx - u * 0.05, baseY - h * 0.92, u * 0.1, h * 0.08, 0.003,
          shade(p.ground, 0.4)),
      ];
    case 'signpost':
      return [
        shadow,
        d.line(`${name} post`, [[cx, baseY], [cx, baseY - h * 0.94]], metal, 0.014),
        d.poly(`${name} blank board right`, [
          [cx, baseY - h * 0.9], [cx + u * 0.52, baseY - h * 0.9],
          [cx + u * 0.62, baseY - h * 0.82], [cx + u * 0.52, baseY - h * 0.74],
          [cx, baseY - h * 0.74],
        ], p.accent),
        d.poly(`${name} blank board left`, [
          [cx, baseY - h * 0.68], [cx - u * 0.46, baseY - h * 0.68],
          [cx - u * 0.56, baseY - h * 0.6], [cx - u * 0.46, baseY - h * 0.52],
          [cx, baseY - h * 0.52],
        ], tint(p.mid, 0.2)),
        d.line(`${name} board stripe right`, [[cx + u * 0.08, baseY - h * 0.82],
          [cx + u * 0.44, baseY - h * 0.82]], tint(p.wall, 0.5), 0.008),
        d.ellipse(`${name} finial ball`, cx, baseY - h * 0.97, R(d, h * 0.045), R(d, h * 0.045),
          tint(p.accent, 0.3)),
        d.rect(`${name} base`, cx - u * 0.09, baseY - h * 0.07, u * 0.18, h * 0.07, 0.003, metal),
      ];
    case 'bus-stop': {
      const wHalf = u * 0.95;
      return [
        shadow,
        d.line(`${name} post left`, [[cx - wHalf * 0.88, baseY], [cx - wHalf * 0.88, baseY - h * 0.86]],
          metal, 0.013),
        d.line(`${name} post right`, [[cx + wHalf * 0.88, baseY], [cx + wHalf * 0.88, baseY - h * 0.86]],
          metal, 0.013),
        d.poly(`${name} roof`, [
          [cx - wHalf * 1.08, baseY - h * 0.86], [cx + wHalf * 1.08, baseY - h * 0.86],
          [cx + wHalf * 0.92, baseY - h], [cx - wHalf * 0.92, baseY - h],
        ], shade(p.mid, 0.28)),
        d.rect(`${name} back panel`, cx - wHalf * 0.84, baseY - h * 0.82, wHalf * 1.68, h * 0.52,
          0.004, tint(p.sky, 0.45)),
        d.rect(`${name} blank panel stripe`, cx - wHalf * 0.7, baseY - h * 0.74, wHalf * 1.4, h * 0.09,
          0.003, p.accent),
        d.rect(`${name} bench slat`, cx - wHalf * 0.78, baseY - h * 0.34, wHalf * 1.56, h * 0.09,
          0.004, p.mid),
        d.line(`${name} bench support`, [[cx - wHalf * 0.6, baseY - h * 0.3], [cx - wHalf * 0.6, baseY],
          [cx + wHalf * 0.6, baseY], [cx + wHalf * 0.6, baseY - h * 0.3]], metal, 0.011),
        ...((opts.lit ?? true)
          ? [d.ellipse(`${name} roof light`, cx, baseY - h * 0.88, R(d, h * 0.05), R(d, h * 0.05),
              tint(p.accent, 0.55))]
          : []),
      ];
    }
    case 'fence': {
      const out: VectorPath[] = [shadow];
      const span = u * 1.7, pickets = 6;
      out.push(
        d.line(`${name} rail top`, [[cx - span / 2, baseY - h * 0.72], [cx + span / 2, baseY - h * 0.72]],
          shade(p.mid, 0.3), 0.011),
        d.line(`${name} rail low`, [[cx - span / 2, baseY - h * 0.34], [cx + span / 2, baseY - h * 0.34]],
          shade(p.mid, 0.3), 0.011),
      );
      for (let i = 0; i < pickets; i++) {
        const px = cx - span / 2 + (i / (pickets - 1)) * span;
        const pw = u * 0.075;
        out.push(d.poly(`${name} picket ${i + 1}`, [
          [px - pw, baseY], [px - pw, baseY - h * 0.86], [px, baseY - h],
          [px + pw, baseY - h * 0.86], [px + pw, baseY],
        ], i % 2 ? tint(p.wall, 0.25) : tint(p.wall, 0.42)));
      }
      return out;
    }
    default: { // planter
      const seed = opts.seed ?? 1;
      const flowers: VectorPath[] = [];
      for (let i = 0; i < 5; i++) {
        flowers.push(d.ellipse(`${name} flower ${i + 1}`,
          cx + jit(seed, i + 5, u * 0.26), baseY - h * (0.72 + h01(seed, i + 12) * 0.2),
          R(d, h * 0.045), R(d, h * 0.045), i % 2 ? tint(p.accent, 0.4) : p.accent));
      }
      return [
        shadow,
        d.poly(`${name} pot`, [
          [cx - u * 0.3, baseY - h * 0.42], [cx + u * 0.3, baseY - h * 0.42],
          [cx + u * 0.23, baseY], [cx - u * 0.23, baseY],
        ], shade(p.accent, 0.18)),
        d.rect(`${name} pot rim`, cx - u * 0.34, baseY - h * 0.5, u * 0.68, h * 0.1, 0.004,
          shade(p.accent, 0.32)),
        d.ellipse(`${name} foliage shade`, cx + u * 0.08, baseY - h * 0.66,
          R(d, h * 0.3), R(d, h * 0.22), shade(p.mid, 0.2)),
        d.ellipse(`${name} foliage`, cx - u * 0.06, baseY - h * 0.74,
          R(d, h * 0.3), R(d, h * 0.24), p.mid),
        d.ellipse(`${name} foliage light`, cx - u * 0.16, baseY - h * 0.84,
          R(d, h * 0.17), R(d, h * 0.13), tint(p.mid, 0.3)),
        ...flowers,
      ];
    }
  }
}

/* --------------------------- environment presets --------------------- */

export type EnvironmentKind =
  | 'village' | 'city-street' | 'forest' | 'mountain-lake' | 'coast' | 'field';
export const ENVIRONMENT_KINDS: EnvironmentKind[] = [
  'village', 'city-street', 'forest', 'mountain-lake', 'coast', 'field',
];

function sunDisc(d: D, p: SettingPalette, cx: number, cy: number, r: number): VectorPath[] {
  return [
    d.ellipse('Sun halo disc', cx, cy, R(d, r * 1.7), R(d, r * 1.7), tint(p.accent, 0.72)),
    d.ellipse('Sun disc', cx, cy, R(d, r), R(d, r), tint(p.accent, 0.38)),
  ];
}

function framingBushes(d: D, p: SettingPalette, seed: number): VectorPath[] {
  const fp = depthPalette(p, 'foreground');
  const out: VectorPath[] = [];
  ([0.02, 0.98] as const).forEach((cx, side) => {
    out.push(
      d.ellipse(`Foreground bush ${side + 1} shade`, cx, 1.0, R(d, 0.17), R(d, 0.11), shade(fp.mid, 0.25)),
      d.ellipse(`Foreground bush ${side + 1}`, cx + (side ? -0.03 : 0.03), 0.97,
        R(d, 0.14), R(d, 0.1), fp.mid),
      d.ellipse(`Foreground bush ${side + 1} light`, cx + (side ? -0.06 : 0.06), 0.94,
        R(d, 0.08), R(d, 0.06), tint(fp.mid, 0.3)),
    );
    for (let i = 0; i < 3; i++) {
      out.push(d.ellipse(`Foreground bush ${side + 1} flower ${i + 1}`,
        cx + jit(seed, side * 10 + i, 0.05), 0.95 + jit(seed, side * 10 + i + 4, 0.025),
        R(d, 0.014), R(d, 0.014), fp.accent));
    }
  });
  return out;
}

/**
 * A whole layered environment preset: background sky / clouds / distant
 * forms (parallax 0.15), midground buildings / trees / water (0.45),
 * foreground ground texture / props / framing (1.0). The centre stays
 * comparatively open so a hero can stand between midground and
 * foreground. Deterministic per seed; palette drives the mood.
 */
export function composeEnvironment(
  d: D, kind: EnvironmentKind, palette: SettingPalette, seed = 1,
): EnvironmentLayers {
  const p = palette;
  const bgSky = [d.sky(p.sky)];
  let back: VectorPath[] = [];
  let mid: VectorPath[] = [];
  let front: VectorPath[] = [];

  switch (kind) {
    case 'village':
      back = [
        ...bgSky, ...sunDisc(d, p, 0.85, 0.14, 0.05),
        ...cloudBank(d, p, { seed, cy: 0.12, count: 4 }),
        ...mountainRange(d, p, { name: 'Village far mountains', baseY: 0.56, height: 0.3, seed, peaks: 5 }),
        ...designedTree(d, 'round', p, { name: 'Village far tree', cx: 0.5, baseY: 0.6, height: 0.2, seed, depth: 'background' }),
      ];
      mid = [
        ...designedBuilding(d, 'house', p, { name: 'Village house left', x: 0.03, baseY: 0.8, width: 0.24, height: 0.34, seed }),
        ...designedBuilding(d, 'hut', p, { name: 'Village hut right', x: 0.74, baseY: 0.8, width: 0.22, height: 0.3, seed: seed + 2 }),
        ...designedTree(d, 'banyan', p, { name: 'Village banyan', cx: 0.36, baseY: 0.82, height: 0.44, seed }),
        ...designedTree(d, 'blossom', p, { name: 'Village blossom tree', cx: 0.64, baseY: 0.82, height: 0.36, seed: seed + 3 }),
      ];
      front = [
        ...groundTexture(d, 'dirt', p, { name: 'Village dirt ground', y: 0.8, seed }),
        ...streetProp(d, 'fence', p, { name: 'Village fence', cx: 0.16, baseY: 0.97, height: 0.13, seed }),
        ...streetProp(d, 'planter', p, { name: 'Village planter', cx: 0.86, baseY: 0.98, height: 0.16, seed }),
        ...framingBushes(d, p, seed),
      ];
      break;
    case 'city-street':
      back = [
        ...bgSky, ...sunDisc(d, p, 0.12, 0.13, 0.045),
        ...cloudBank(d, p, { seed, cy: 0.1, count: 3, scale: 0.07 }),
        ...designedBuilding(d, 'tower', p, { name: 'City far tower left', x: 0.3, baseY: 0.72, width: 0.13, height: 0.52, seed, depth: 'background' }),
        ...designedBuilding(d, 'tower', p, { name: 'City far tower right', x: 0.58, baseY: 0.72, width: 0.11, height: 0.44, seed: seed + 2, depth: 'background' }),
        ...designedBuilding(d, 'apartment', p, { name: 'City far block', x: 0.44, baseY: 0.72, width: 0.16, height: 0.34, seed: seed + 4, depth: 'background' }),
      ];
      mid = [
        ...designedBuilding(d, 'apartment', p, { name: 'City apartment left', x: 0.0, baseY: 0.82, width: 0.27, height: 0.46, seed }),
        ...designedBuilding(d, 'shop', p, { name: 'City shop right', x: 0.72, baseY: 0.82, width: 0.28, height: 0.36, seed: seed + 1 }),
        ...designedTree(d, 'round', p, { name: 'City street tree', cx: 0.36, baseY: 0.84, height: 0.34, seed }),
        ...streetProp(d, 'lamp', p, { name: 'City mid lamp', cx: 0.64, baseY: 0.84, height: 0.38, seed, depth: 'midground' }),
      ];
      front = [
        ...groundTexture(d, 'paved', p, { name: 'City paved ground', y: 0.82, seed }),
        ...streetProp(d, 'bench', p, { name: 'City bench', cx: 0.18, baseY: 0.98, height: 0.15, seed }),
        ...streetProp(d, 'hydrant', p, { name: 'City hydrant', cx: 0.52, baseY: 0.99, height: 0.13, seed }),
        ...streetProp(d, 'bin', p, { name: 'City bin', cx: 0.84, baseY: 0.98, height: 0.16, seed }),
        ...streetProp(d, 'bus-stop', p, { name: 'City bus stop', cx: 0.68, baseY: 0.97, height: 0.3, seed }),
      ];
      break;
    case 'forest':
      back = [
        ...bgSky, ...sunDisc(d, p, 0.5, 0.12, 0.05),
        ...cloudBank(d, p, { seed, cy: 0.11, count: 3 }),
        ...mountainRange(d, p, { name: 'Forest far ridge', baseY: 0.54, height: 0.26, seed, peaks: 4 }),
        ...[0.12, 0.3, 0.68, 0.88].map((cx, i) => designedTree(d, 'pine', p, {
          name: `Forest far pine ${i + 1}`, cx, baseY: 0.66, height: 0.3 + (i % 2) * 0.05,
          seed: seed + i, depth: 'background',
        })).flat(),
      ];
      mid = [
        ...designedTree(d, 'pine', p, { name: 'Forest pine left', cx: 0.1, baseY: 0.86, height: 0.58, seed }),
        ...designedTree(d, 'willow', p, { name: 'Forest willow', cx: 0.34, baseY: 0.86, height: 0.46, seed: seed + 1 }),
        ...designedTree(d, 'birch', p, { name: 'Forest birch', cx: 0.66, baseY: 0.86, height: 0.5, seed: seed + 2 }),
        ...designedTree(d, 'round', p, { name: 'Forest round tree', cx: 0.9, baseY: 0.86, height: 0.48, seed: seed + 3 }),
      ];
      front = [
        ...groundTexture(d, 'grass', p, { name: 'Forest grass ground', y: 0.84, seed }),
        ...designedTree(d, 'pine', p, { name: 'Forest framing pine', cx: 0.01, baseY: 1.02, height: 0.72, seed: seed + 5, depth: 'foreground' }),
        ...framingBushes(d, p, seed),
      ];
      break;
    case 'mountain-lake':
      back = [
        ...bgSky, ...sunDisc(d, p, 0.16, 0.13, 0.05),
        ...cloudBank(d, p, { seed, cy: 0.11, count: 4 }),
        ...mountainRange(d, p, { name: 'Lake snow mountains', baseY: 0.58, height: 0.42, seed, peaks: 5, snow: true }),
      ];
      mid = [
        ...waterWaves(d, 'lake', p, { name: 'Mountain lake', y: 0.58, bottomY: 0.88, seed }),
        ...designedTree(d, 'pine', p, { name: 'Lake pine left', cx: 0.08, baseY: 0.72, height: 0.4, seed }),
        ...designedTree(d, 'pine', p, { name: 'Lake pine right', cx: 0.93, baseY: 0.74, height: 0.36, seed: seed + 2 }),
        ...designedBuilding(d, 'hut', p, { name: 'Lake shore hut', x: 0.78, baseY: 0.72, width: 0.16, height: 0.22, seed }),
      ];
      front = [
        ...groundTexture(d, 'grass', p, { name: 'Lake shore grass', y: 0.88, seed }),
        ...streetProp(d, 'fence', p, { name: 'Lake shore fence', cx: 0.2, baseY: 0.99, height: 0.12, seed }),
        ...streetProp(d, 'planter', p, { name: 'Lake planter', cx: 0.84, baseY: 0.99, height: 0.15, seed }),
        ...framingBushes(d, p, seed),
      ];
      break;
    case 'coast':
      back = [
        ...bgSky, ...sunDisc(d, p, 0.78, 0.15, 0.06),
        ...cloudBank(d, p, { seed, cy: 0.12, count: 4 }),
        ...waterWaves(d, 'sea', p, { name: 'Coast sea', y: 0.46, bottomY: 0.78, seed, depth: 'background' }),
      ];
      mid = [
        ...designedTree(d, 'palm', p, { name: 'Coast palm left', cx: 0.12, baseY: 0.86, height: 0.52, seed }),
        ...designedTree(d, 'palm', p, { name: 'Coast palm right', cx: 0.88, baseY: 0.86, height: 0.46, seed: seed + 2 }),
        ...designedBuilding(d, 'hut', p, { name: 'Coast beach hut', x: 0.66, baseY: 0.84, width: 0.18, height: 0.26, seed }),
        ...waterWaves(d, 'sea', p, { name: 'Coast shore waves', y: 0.76, bottomY: 0.86, seed: seed + 3 }),
      ];
      front = [
        ...groundTexture(d, 'sand', p, { name: 'Coast sand', y: 0.86, seed }),
        ...streetProp(d, 'signpost', p, { name: 'Coast signpost', cx: 0.3, baseY: 0.99, height: 0.24, seed }),
        ...streetProp(d, 'planter', p, { name: 'Coast planter', cx: 0.58, baseY: 0.99, height: 0.14, seed }),
        ...framingBushes(d, p, seed),
      ];
      break;
    default: // field
      back = [
        ...bgSky, ...sunDisc(d, p, 0.14, 0.14, 0.055),
        ...cloudBank(d, p, { seed, cy: 0.12, count: 4 }),
        ...mountainRange(d, p, { name: 'Field far hills', baseY: 0.52, height: 0.2, seed, peaks: 4, snow: false }),
        ...designedTree(d, 'acacia', p, { name: 'Field far acacia', cx: 0.82, baseY: 0.58, height: 0.24, seed, depth: 'background' }),
      ];
      mid = [
        ...designedBuilding(d, 'house', p, { name: 'Field farmhouse', x: 0.04, baseY: 0.76, width: 0.22, height: 0.3, seed }),
        ...designedTree(d, 'banyan', p, { name: 'Field banyan', cx: 0.88, baseY: 0.78, height: 0.42, seed }),
        ...designedTree(d, 'round', p, { name: 'Field round tree', cx: 0.62, baseY: 0.76, height: 0.3, seed: seed + 2 }),
      ];
      front = [
        ...groundTexture(d, 'field-rows', p, { name: 'Field crop ground', y: 0.76, seed }),
        ...streetProp(d, 'fence', p, { name: 'Field fence', cx: 0.14, baseY: 0.98, height: 0.13, seed }),
        ...framingBushes(d, p, seed),
      ];
      break;
  }

  return composeLayers(p.sky, [
    envLayer(`${kind} background`, 'background', back),
    envLayer(`${kind} midground`, 'midground', mid),
    envLayer(`${kind} foreground`, 'foreground', front),
  ]);
}
