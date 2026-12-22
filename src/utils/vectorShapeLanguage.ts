import type { VectorNode } from './vectorForge';
import { ellipseNodes, roundedRectNodes, shapeBuilderMerge, simplifyPath } from './vectorIllustratorControls';

/**
 * Vector Forge shape language (2026-12-22 development).
 *
 * One designed shape system instead of random shapes joined together:
 * - Clouds are ONE designed system: three lobes in a fixed radius rhythm
 *   (0.78 : 1 : 0.62) sitting on one shared baseline, tangent-continuous
 *   beziers, a calm flat base. Every cloud in a scene is the same family
 *   at a different scale — never a second mismatched puff behind it.
 * - Curved parts (trunk, legs, tail, hills) are smooth tapered bezier
 *   shapes built from a centreline, never faceted polygons or rectangles.
 * - Scene colour is graded as one palette per light variant: sky, cloud,
 *   hills and ground share one hue journey and a deliberate value
 *   structure (dark sky -> warm horizon -> mid hills -> deep ground),
 *   so subject colours sit inside the grade instead of fighting it.
 * Flat 2D only: solid colour shapes, no volumetric shading, no 3D.
 */

export type Pt = [number, number];

/** Catmull-Rom points -> tangent-continuous bezier nodes (closed or open). */
export function smoothNodes(points: Pt[], closed = true, tension = 1): VectorNode[] {
  const n = points.length;
  if (n < 3) return points.map(([x, y]) => ({ x, y }));
  const at = (i: number): Pt => closed
    ? points[((i % n) + n) % n]
    : points[Math.max(0, Math.min(n - 1, i))];
  return points.map(([x, y], i) => {
    const [px, py] = at(i - 1), [nx, ny] = at(i + 1);
    const k = tension / 6;
    return {
      x, y,
      in: [x - (nx - px) * k, y - (ny - py) * k] as Pt,
      out: [x + (nx - px) * k, y + (ny - py) * k] as Pt,
    };
  });
}

/**
 * Designed cloud outline. Three lobes in one radius rhythm on a shared
 * baseline; the top is sampled from the lobe circles' upper envelope so
 * lobes merge as one silhouette with matched curve language, and the base
 * is one calm shallow curve. `flip` mirrors the family for variety while
 * keeping the same language.
 */
export function designedCloudNodes(x: number, y: number, w: number, h: number, flip = false): VectorNode[] {
  // Shape Builder construction, as in Illustrator: three lobe ellipses in
  // one radius rhythm (0.78 : 1 : 0.62) on a shared baseline plus a
  // rounded-rect base, merged by Pathfinder union into ONE silhouette,
  // then simplified to minimal anchors. Not random shapes joined — the
  // union is the designed cloud.
  const lobes = [
    { cx: 0.25, r: 0.78 }, { cx: 0.52, r: 1 }, { cx: 0.77, r: 0.62 },
  ].map(l => ({ cx: flip ? 1 - l.cx : l.cx, r: l.r }));
  const baseY = y + h * 0.80;
  const shapes = lobes.map(l => ellipseNodes(
    x + l.cx * w, baseY - h * 0.40 * l.r, w * 0.17 * l.r + w * 0.032, h * 0.58 * l.r));
  shapes.push(roundedRectNodes(x + w * 0.10, y + h * 0.64, w * 0.80, h * 0.36, h * 0.18));
  const merged = shapeBuilderMerge(shapes);
  const outline = merged.sort((a, b) => b.length - a.length)[0] ?? shapes[0];
  // Minimal anchors, and always inside the editable path-point budget.
  let tol = Math.max(1.8, w * 0.006);
  let result = simplifyPath(outline, tol, true);
  while (result.length > 40 && tol < w * 0.05) { tol *= 1.5; result = simplifyPath(outline, tol, true); }
  return result;
}

/**
 * Smooth tapered shape along a centreline (trunk, leg, tail, neck):
 * widths per station, round caps, tangent-continuous outline. This is
 * the matched-parts construction — a leg/trunk is one designed curve,
 * never a rectangle or faceted tube polygon.
 */
export function taperedCurveNodes(centreline: Pt[], widths: number[]): VectorNode[] {
  const n = centreline.length;
  const left: Pt[] = [], right: Pt[] = [];
  centreline.forEach(([x, y], i) => {
    const [nx, ny] = centreline[Math.min(i + 1, n - 1)];
    const [qx, qy] = centreline[Math.max(i - 1, 0)];
    const dx = nx - qx, dy = ny - qy, len = Math.hypot(dx, dy) || 1;
    const hw = (widths[Math.min(i, widths.length - 1)] ?? widths[widths.length - 1]) / 2;
    left.push([x - dy / len * hw, y + dx / len * hw]);
    right.unshift([x + dy / len * hw, y - dx / len * hw]);
  });
  // Round caps: extend one point beyond each end along its direction.
  const cap = (from: Pt, to: Pt, hw: number): Pt => {
    const dx = from[0] - to[0], dy = from[1] - to[1], len = Math.hypot(dx, dy) || 1;
    return [from[0] + dx / len * hw * 0.72, from[1] + dy / len * hw * 0.72];
  };
  const startCap = cap(centreline[0], centreline[1], widths[0] / 2);
  const endCap = cap(centreline[n - 1], centreline[n - 2], (widths[widths.length - 1]) / 2);
  return smoothNodes([startCap, ...left, endCap, ...right], true, 0.85);
}

/** Rolling hill / horizon band: one long matched curve, no hard stripes. */
export function horizonNodes(yBase: number, amp: number, phase = 0): VectorNode[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= 8; i++) {
    const fx = i / 8;
    const window = Math.pow(Math.sin(fx * Math.PI), 0.65);
    pts.push([fx * 1000, yBase + Math.sin(fx * Math.PI * 1.6 + phase) * amp * window - fx * amp * 0.2]);
  }
  pts.push([1000, yBase], [1000, 1000], [0, 1000], [0, yBase]);
  return smoothNodes(pts, true, 0.45);
}

export interface ScenePalette {
  skyTop: string; skyGlow: string; celestial: string;
  cloud: string; cloudFar: string;
  hillFar: string; hillNear: string; ground: string; groundDeep: string;
  bird: string;
}

/**
 * Graded scene palettes: one hue journey + value structure per variant.
 * Sunset is analogous warm (indigo sky -> apricot horizon glow -> mauve
 * far hill -> olive near ground) with cream clouds lit by the same sun;
 * subject palettes are chosen inside this grade by their builders.
 */
export const scenePalettes: Record<string, ScenePalette> = {
  day: {
    skyTop: '#8fc7e8', skyGlow: '#e8f3e4', celestial: '#f2c14e',
    cloud: '#ffffff', cloudFar: '#e3eef5',
    hillFar: '#a8c496', hillNear: '#7da86a', ground: '#6d9a5e', groundDeep: '#527a46',
    bird: '#3d5a74',
  },
  sunset: {
    skyTop: '#46538c', skyGlow: '#e8905a', celestial: '#ffd9a0',
    cloud: '#f7dfc4', cloudFar: '#d9b8a6',
    hillFar: '#8a6f7d', hillNear: '#6f7d52', ground: '#5f7a4a', groundDeep: '#47603a',
    bird: '#2e3554',
  },
  night: {
    skyTop: '#101c33', skyGlow: '#2c4066', celestial: '#f2ecd8',
    cloud: '#33465e', cloudFar: '#2a3c54',
    hillFar: '#243d33', hillNear: '#1c332a', ground: '#1c332a', groundDeep: '#12241c',
    bird: '#8fb2d8',
  },
  monsoon: {
    skyTop: '#6d8798', skyGlow: '#c3d2d8', celestial: '#d8e2e6',
    cloud: '#aebfc9', cloudFar: '#93a9b8',
    hillFar: '#6d8a72', hillNear: '#5d8560', ground: '#557a56', groundDeep: '#3e6244',
    bird: '#33465e',
  },
  festive: {
    skyTop: '#8fd0ee', skyGlow: '#fdf3d8', celestial: '#f0bd45',
    cloud: '#ffffff', cloudFar: '#e8f2f8',
    hillFar: '#a8c496', hillNear: '#7da86a', ground: '#6d9a5e', groundDeep: '#527a46',
    bird: '#3d5a74',
  },
  minimal: {
    skyTop: '#e6e1d4', skyGlow: '#f7f4ec', celestial: '#d9c9a8',
    cloud: '#fbf8f1', cloudFar: '#efe9dc',
    hillFar: '#c9c4ae', hillNear: '#a9b08e', ground: '#97a37e', groundDeep: '#7a8663',
    bird: '#6a6a5e',
  },
};
