import type { VectorNode } from './vectorForge';
import type { VectorStrokeStyle } from './vectorStroke';

/**
 * Stroke / Corner / Width studio for Vector Forge (module 4 of 6).
 *
 * Illustrator-level stroke work as pure flat-2D geometry, deepening the
 * existing controls module (`widthProfileOutline` + uniform `roundCorners`
 * in vectorIllustratorControls) into a full panel model:
 *
 *  - Stroke panel: weight, cap (butt/round/square), join
 *    (miter/round/bevel + miter limit), dash pattern with offset, and
 *    align stroke (inside/centre/outside) expressed as outline offsets.
 *  - Variable Width tool: width points placed/moved/deleted along a path
 *    (arc-length parameter t, optional asymmetric side widths), plus the
 *    Illustrator width-profile presets (uniform, taper both/start/end,
 *    bulge).
 *  - Corner widget: per-corner radius with round / inverted / chamfer
 *    styles (live-corner semantics, clamped to the adjacent edges).
 *  - Arrowheads: designed flat shapes (triangle, stealth, diamond,
 *    circle, bar, chevron, teardrop) placed on path ends, scaled from
 *    stroke weight, with the shaft trimmed to meet the head.
 *  - Outline stroke: expand a stroked path (solid, dashed, or variable
 *    width; open or closed) into filled contour(s) with true cap/join
 *    geometry — miter spikes, bevel cuts, round-join arcs, dash caps.
 *
 * Conventions: points are [x, y] in canvas units. The "left" side of a
 * path is the left normal (-ty, tx) of its direction of travel. For a
 * closed path, inside/outside alignment is resolved from the winding so
 * "inside" is genuinely inside whichever way the path was drawn; for an
 * open path the left side is taken as the inside reference. Deterministic;
 * no external model; nothing inbuilt is removed or changed.
 */

export type Pt = [number, number];

/* ---------------- small vector helpers ---------------- */

const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const scale = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
const dot = (a: Pt, b: Pt): number => a[0] * b[0] + a[1] * b[1];
const cross = (a: Pt, b: Pt): number => a[0] * b[1] - a[1] * b[0];
const len = (a: Pt): number => Math.hypot(a[0], a[1]);
const unit = (a: Pt): Pt => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
/** Left normal of a direction of travel. */
const leftNormal = (t: Pt): Pt => [-t[1], t[0]];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const EPS = 1e-9;

function dedupe(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-7) out.push(p);
  }
  if (out.length > 1) {
    const a = out[0], b = out[out.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= 1e-7) out.pop();
  }
  return out;
}
const toNodes = (pts: Pt[]): VectorNode[] => dedupe(pts).map(([x, y]) => ({ x, y }));

/** Signed area of a polygon (positive = interior on the left of travel). */
export function signedArea(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/* ---------------- centreline sampling ---------------- */

/**
 * Sample a VectorNode path to a polyline. Straight segments (no handles)
 * stay single segments so sharp corners keep true join geometry; curved
 * segments are subdivided. Open paths include both endpoints.
 */
export function sampleCentreline(nodes: VectorNode[], closed = false, stepsPerCurve = 16): Pt[] {
  const n = nodes.length;
  if (n === 0) return [];
  if (n === 1) return [[nodes[0].x, nodes[0].y]];
  const pts: Pt[] = [];
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const a = nodes[i], b = nodes[(i + 1) % n];
    const p0: Pt = [a.x, a.y], p3: Pt = [b.x, b.y];
    if (!a.out && !b.in) { pts.push(p0); continue; }
    const p1: Pt = a.out ?? p0, p2: Pt = b.in ?? p3;
    for (let s = 0; s < stepsPerCurve; s++) {
      const t = s / stepsPerCurve, u = 1 - t;
      pts.push([
        u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
        u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1],
      ]);
    }
  }
  if (!closed) pts.push([nodes[n - 1].x, nodes[n - 1].y]);
  return dedupe(pts);
}

export function polylineLength(pts: Pt[], closed = false): number {
  let total = 0;
  const segCount = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < segCount; i++) total += len(sub(pts[(i + 1) % pts.length], pts[i]));
  return total;
}

export interface PathPose { point: Pt; tangent: Pt; normal: Pt; segment: number }

/** Point + direction at arc length `s` along a polyline (wraps if closed). */
export function pointAtLength(pts: Pt[], s: number, closed = false): PathPose {
  const total = polylineLength(pts, closed);
  let d = closed && total > 0 ? ((s % total) + total) % total : clamp(s, 0, total);
  const segCount = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const seg = len(sub(b, a));
    if (d <= seg || i === segCount - 1) {
      const t = seg > EPS ? clamp(d / seg, 0, 1) : 0;
      const tangent = unit(sub(b, a));
      return { point: add(a, scale(sub(b, a), t)), tangent, normal: leftNormal(tangent), segment: i };
    }
    d -= seg;
  }
  const tangent: Pt = [1, 0];
  return { point: pts[0] ?? [0, 0], tangent, normal: leftNormal(tangent), segment: 0 };
}

/** Sub-polyline between arc lengths s0..s1 (s1 may wrap past the end if closed). */
function subPolyline(pts: Pt[], s0: number, s1: number, closed: boolean): Pt[] {
  const total = polylineLength(pts, closed);
  const out: Pt[] = [pointAtLength(pts, s0, closed).point];
  // Walk vertices strictly inside (s0, s1).
  let acc = 0;
  const segCount = closed ? pts.length : pts.length - 1;
  const end = closed ? s1 : Math.min(s1, total);
  for (let i = 0; i < segCount; i++) {
    const segLen = len(sub(pts[(i + 1) % pts.length], pts[i]));
    const vertexS = acc + segLen;
    // Vertex positions modulo total; test each representative in (s0, end).
    for (const cand of [vertexS, vertexS + total]) {
      if (cand > s0 + 1e-7 && cand < end - 1e-7) out.push(pts[(i + 1) % pts.length]);
    }
    acc = vertexS;
  }
  out.push(pointAtLength(pts, s1, closed).point);
  return out;
}

/* ---------------- stroke panel model ---------------- */

export type StrokeCap = 'butt' | 'round' | 'square';
export type StrokeJoin = 'miter' | 'round' | 'bevel';
export type StrokeAlign = 'inside' | 'centre' | 'outside';

export interface StrokePanel {
  /** Stroke weight in canvas units (0 = no stroke). */
  weight: number;
  cap: StrokeCap;
  join: StrokeJoin;
  /** Miter limit: joins sharper than this ratio fall back to bevel. */
  miterLimit: number;
  /** Dash pattern [dash, gap, dash, gap, ...]; empty = solid. */
  dash: number[];
  /** Dash phase offset along the path (Illustrator "dash offset"). */
  dashOffset: number;
  /** Align stroke to inside / centre / outside of the path. */
  align: StrokeAlign;
}

export const STROKE_CAPS: StrokeCap[] = ['butt', 'round', 'square'];
export const STROKE_JOINS: StrokeJoin[] = ['miter', 'round', 'bevel'];
export const STROKE_ALIGNS: StrokeAlign[] = ['inside', 'centre', 'outside'];

export function makeStrokePanel(partial: Partial<StrokePanel> = {}): StrokePanel {
  const panel: StrokePanel = {
    weight: 4, cap: 'butt', join: 'miter', miterLimit: 10,
    dash: [], dashOffset: 0, align: 'centre', ...partial,
  };
  if (!Number.isFinite(panel.weight) || panel.weight < 0 || panel.weight > 400)
    throw new RangeError(`Stroke weight must be 0–400, got ${panel.weight}.`);
  if (!STROKE_CAPS.includes(panel.cap)) throw new RangeError(`Invalid stroke cap: ${panel.cap}.`);
  if (!STROKE_JOINS.includes(panel.join)) throw new RangeError(`Invalid stroke join: ${panel.join}.`);
  if (!STROKE_ALIGNS.includes(panel.align)) throw new RangeError(`Invalid stroke align: ${panel.align}.`);
  if (!Number.isFinite(panel.miterLimit) || panel.miterLimit < 1)
    throw new RangeError(`Miter limit must be ≥ 1, got ${panel.miterLimit}.`);
  if (!Number.isFinite(panel.dashOffset)) throw new RangeError('Dash offset must be finite.');
  panel.dash = panel.dash.slice();
  if (panel.dash.some(d => !Number.isFinite(d) || d < 0))
    throw new RangeError('Dash lengths must be finite and ≥ 0.');
  if (panel.dash.length > 0 && !panel.dash.some(d => d > 0))
    throw new RangeError('At least one dash length must be positive.');
  return panel;
}

/** Immutable panel edit, revalidated (panel field change). */
export function setStrokePanel(panel: StrokePanel, patch: Partial<StrokePanel>): StrokePanel {
  return makeStrokePanel({ ...panel, ...patch });
}

/** Map the panel onto the renderer's native stroke style. */
export function strokePanelToVectorStyle(panel: StrokePanel): VectorStrokeStyle {
  const style: VectorStrokeStyle = { cap: panel.cap, join: panel.join, miterLimit: panel.miterLimit };
  if (panel.dash.length > 0) { style.dash = panel.dash.slice(); style.dashOffset = panel.dashOffset; }
  return style;
}

/**
 * Align stroke as outline offsets: how far the stroke band reaches to the
 * inside and to the outside of the path. Centre splits the weight;
 * inside/outside put the whole weight on one side of the path edge.
 */
export function alignOffsets(panel: StrokePanel): { inner: number; outer: number } {
  const w = panel.weight;
  switch (panel.align) {
    case 'inside': return { inner: w, outer: 0 };
    case 'outside': return { inner: 0, outer: w };
    case 'centre': return { inner: w / 2, outer: w / 2 };
  }
}

/**
 * Left/right band magnitudes for a given align. `interiorOnLeft` resolves
 * inside vs outside for closed paths of either winding (open paths pass
 * true: left is the inside reference).
 */
function bandMagnitudes(
  leftWidth: number, rightWidth: number, align: StrokeAlign, interiorOnLeft: boolean,
): { left: number; right: number } {
  if (align === 'centre') return { left: leftWidth, right: rightWidth };
  const total = leftWidth + rightWidth;
  const bandOnLeft = (align === 'inside') === interiorOnLeft;
  return bandOnLeft ? { left: total, right: 0 } : { left: 0, right: total };
}

/* ---------------- dash pattern ---------------- */

/** SVG/Illustrator rule: an odd-length pattern repeats to become even. */
export function normalizeDash(dash: number[]): number[] {
  if (dash.length === 0) return [];
  return dash.length % 2 === 1 ? [...dash, ...dash] : dash.slice();
}

export type DashPresetName = 'solid' | 'dashed' | 'dotted' | 'dash-dot' | 'long-dash' | 'fine-dash';
export const DASH_PRESET_NAMES: DashPresetName[] =
  ['solid', 'dashed', 'dotted', 'dash-dot', 'long-dash', 'fine-dash'];

/** Dash presets scaled to the stroke weight, as Illustrator's panel does. */
export function dashPreset(name: DashPresetName, weight: number): number[] {
  const w = Math.max(weight, 0.5);
  switch (name) {
    case 'solid': return [];
    case 'dashed': return [3 * w, 2 * w];
    case 'dotted': return [0.01, 2 * w]; // round cap turns this into dots
    case 'dash-dot': return [4 * w, 1.6 * w, 0.01, 1.6 * w];
    case 'long-dash': return [8 * w, 3 * w];
    case 'fine-dash': return [1.2 * w, 1.2 * w];
  }
}

/**
 * Visible dash intervals [s0, s1] in arc length along a path of `total`
 * length. `dashOffset` shifts the pattern phase exactly like SVG
 * stroke-dashoffset. Intervals clip at the path end (and at the seam
 * of a closed path), exactly like SVG dashing.
 */
export function dashIntervals(
  total: number, dash: number[], dashOffset = 0, closed = false,
): Array<[number, number]> {
  const pattern = normalizeDash(dash);
  if (pattern.length === 0 || total <= 0) return total > 0 ? [[0, total]] : [];
  const period = pattern.reduce((s, d) => s + d, 0);
  if (period <= EPS) return [[0, total]];
  // Pattern position at s = 0 is dashOffset (mod period).
  let phase = ((dashOffset % period) + period) % period;
  let idx = 0;
  while (phase > EPS && phase >= pattern[idx]) { phase -= pattern[idx]; idx = (idx + 1) % pattern.length; }
  const intervals: Array<[number, number]> = [];
  let s = 0;
  let remainingInRun = pattern[idx] - phase;
  let guard = 0;
  void closed; // pattern clips at the seam, exactly like SVG dashing
  while (s < total - EPS && guard++ < 100000) {
    if (idx % 2 === 0) intervals.push([s, Math.min(s + remainingInRun, total)]);
    s += remainingInRun;
    idx = (idx + 1) % pattern.length;
    remainingInRun = pattern[idx];
  }
  return intervals.filter(([a, b]) => a < total - EPS || (a === b && a <= total));
}

/** Visible dash sub-polylines of a centreline, honouring pattern + offset. */
export function dashSegments(
  centreline: Pt[], panel: StrokePanel, closed = false,
): Pt[][] {
  const total = polylineLength(centreline, closed);
  if (panel.dash.length === 0) return [centreline.slice()];
  return dashIntervals(total, panel.dash, panel.dashOffset, closed).map(([s0, s1]) =>
    s1 - s0 <= EPS
      ? [pointAtLength(centreline, s0, closed).point, pointAtLength(centreline, s0, closed).point]
      : subPolyline(centreline, s0, s1, closed));
}

/* ---------------- outline stroke (expand to filled shape) ---------------- */

interface Station { p: Pt; left: number; right: number }

/** Offset points for one side of a station chain, with true join geometry. */
function offsetSide(stations: Station[], side: 'left' | 'right', panel: StrokePanel, closed: boolean): Pt[] {
  const n = stations.length;
  const sign = side === 'left' ? 1 : -1;
  const segTangent = (i: number): Pt => {
    const a = stations[((i % n) + n) % n].p;
    const b = stations[(((i + 1) % n) + n) % n].p;
    return unit(sub(b, a));
  };
  const out: Pt[] = [];
  const count = closed ? n : n;
  for (let i = 0; i < count; i++) {
    const st = stations[i];
    const d = side === 'left' ? st.left : st.right;
    const hasPrev = closed || i > 0;
    const hasNext = closed || i < n - 1;
    if (!hasPrev || !hasNext) {
      const t = segTangent(hasNext ? i : i - 1);
      out.push(add(st.p, scale(leftNormal(t), sign * d)));
      continue;
    }
    const tPrev = segTangent(i - 1), tNext = segTangent(i);
    const nPrev = scale(leftNormal(tPrev), sign);
    const nNext = scale(leftNormal(tNext), sign);
    const a = add(st.p, scale(nPrev, d));
    const b = add(st.p, scale(nNext, d));
    const turn = cross(tPrev, tNext);
    const cosTurn = clamp(dot(tPrev, tNext), -1, 1);
    if (Math.abs(turn) < 0.02 || d <= EPS) {
      // Nearly straight (or zero-width side): single offset point. Use the
      // miter intersection so sampled curves stay smooth and exact.
      const denom = 1 + dot(nPrev, nNext);
      out.push(denom > EPS ? add(st.p, scale(add(nPrev, nNext), d / denom)) : a);
      continue;
    }
    // Turning toward the left (turn > 0) makes the right side the outer
    // side of the bend, and vice versa.
    const isOuter = (turn > 0) === (side === 'right');
    if (!isOuter) {
      // Inner side: offset lines intersect — trim to the intersection.
      const denom = 1 + dot(nPrev, nNext);
      out.push(denom > EPS ? add(st.p, scale(add(nPrev, nNext), d / denom)) : a);
      continue;
    }
    // Outer side: join style decides the geometry.
    const miterRatio = 1 / Math.max(Math.cos(Math.acos(cosTurn) / 2), EPS);
    if (panel.join === 'miter' && miterRatio <= panel.miterLimit) {
      const denom = 1 + dot(nPrev, nNext);
      out.push(add(st.p, scale(add(nPrev, nNext), d / denom)));
    } else if (panel.join === 'round') {
      const a0 = Math.atan2(nPrev[1], nPrev[0]);
      let sweep = Math.atan2(cross(nPrev, nNext), dot(nPrev, nNext));
      if (Math.abs(sweep) < EPS) sweep = 0;
      const steps = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 14)));
      for (let k = 0; k <= steps; k++) {
        const ang = a0 + sweep * (k / steps);
        out.push([st.p[0] + Math.cos(ang) * d, st.p[1] + Math.sin(ang) * d]);
      }
    } else {
      // Bevel (or miter over its limit): cut straight across.
      out.push(a, b);
    }
  }
  return out;
}

/** Cap points bridging left→right at a path end (excluding the endpoints). */
function capPoints(end: Station, tangent: Pt, panel: StrokePanel, atStart: boolean): Pt[] {
  const dir = atStart ? scale(tangent, -1) : tangent; // outward direction
  const half = (end.left + end.right) / 2;
  if (half <= EPS || panel.cap === 'butt') return [];
  const nrm = leftNormal(tangent);
  const leftPt = add(end.p, scale(nrm, end.left));
  const rightPt = add(end.p, scale(nrm, -end.right));
  if (panel.cap === 'square') {
    const ext = scale(dir, half);
    return atStart
      ? [add(rightPt, ext), add(leftPt, ext)]
      : [add(leftPt, ext), add(rightPt, ext)];
  }
  // Round cap: semicircle about the band midpoint, radius = half width.
  const mid = scale(add(leftPt, rightPt), 0.5);
  const from = atStart ? rightPt : leftPt;
  const u = scale(sub(from, mid), 1 / half);
  const pts: Pt[] = [];
  const steps = 14;
  for (let k = 1; k < steps; k++) {
    const a = Math.PI * k / steps;
    pts.push(add(mid, scale(add(scale(u, Math.cos(a)), scale(dir, Math.sin(a))), half)));
  }
  return pts;
}

/** Build filled contour(s) from a station chain. */
function outlineStations(stations: Station[], panel: StrokePanel, closed: boolean): VectorNode[][] {
  if (stations.length < 2) return [];
  const leftPts = offsetSide(stations, 'left', panel, closed);
  const rightPts = offsetSide(stations, 'right', panel, closed);
  if (closed) {
    // A stroked closed path is a ring: outer contour + inner contour,
    // ordered largest first (compound-path / even-odd fill).
    const contours = [toNodes(leftPts), toNodes(rightPts)]
      .filter(c => c.length >= 3)
      .sort((a, b) =>
        Math.abs(signedArea(b.map(n => [n.x, n.y] as Pt))) -
        Math.abs(signedArea(a.map(n => [n.x, n.y] as Pt))));
    return contours;
  }
  const startTangent = unit(sub(stations[1].p, stations[0].p));
  const endTangent = unit(sub(stations[stations.length - 1].p, stations[stations.length - 2].p));
  const outline: Pt[] = [
    ...leftPts,
    ...capPoints(stations[stations.length - 1], endTangent, panel, false),
    ...rightPts.slice().reverse(),
    ...capPoints(stations[0], startTangent, panel, true),
  ];
  const nodes = toNodes(outline);
  return nodes.length >= 3 ? [nodes] : [];
}

export interface OutlineOptions {
  closed?: boolean;
  /** Expand dashes into separate filled dashes (default true). */
  expandDash?: boolean;
  stepsPerCurve?: number;
}

/**
 * Outline Stroke (Illustrator Object ▸ Path ▸ Outline Stroke): expand a
 * stroked path into filled contour(s). Open path → one contour (or one
 * per dash). Closed path → outer + inner ring contours. Align, cap, join,
 * miter limit and dash all shape the result.
 */
export function outlineStroke(
  nodes: VectorNode[], panel: StrokePanel, opts: OutlineOptions = {},
): VectorNode[][] {
  const closed = opts.closed ?? false;
  const centreline = sampleCentreline(nodes, closed, opts.stepsPerCurve ?? 16);
  return outlineCentreline(centreline, panel, closed, opts.expandDash ?? true);
}

/** Outline a raw centreline polyline (see {@link outlineStroke}). */
export function outlineCentreline(
  centreline: Pt[], panel: StrokePanel, closed = false, expandDash = true,
): VectorNode[][] {
  if (centreline.length < 2 || panel.weight <= 0) return [];
  const interiorOnLeft = !closed || signedArea(centreline) >= 0;
  const band = bandMagnitudes(panel.weight / 2, panel.weight / 2, panel.align, interiorOnLeft);
  const stationsOf = (pts: Pt[]): Station[] =>
    pts.map(p => ({ p, left: band.left, right: band.right }));

  if (expandDash && panel.dash.length > 0) {
    const contours: VectorNode[][] = [];
    for (const dash of dashSegments(centreline, panel, closed)) {
      const dashLen = polylineLength(dash);
      if (dashLen <= EPS) {
        // Zero-length dash: a dot whose shape is the cap.
        const c = dash[0];
        const r = panel.weight / 2;
        if (panel.cap === 'round') {
          const pts: Pt[] = [];
          for (let k = 0; k < 20; k++) {
            const a = 2 * Math.PI * k / 20;
            pts.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
          }
          contours.push(toNodes(pts));
        } else if (panel.cap === 'square') {
          contours.push(toNodes([
            [c[0] - r, c[1] - r], [c[0] + r, c[1] - r],
            [c[0] + r, c[1] + r], [c[0] - r, c[1] + r],
          ]));
        } // butt cap: invisible, exactly like Illustrator
        continue;
      }
      contours.push(...outlineStations(stationsOf(dash), panel, false));
    }
    return contours;
  }
  return outlineStations(stationsOf(centreline), panel, closed);
}

/** Alias matching Illustrator's command name. */
export const expandStroke = outlineStroke;

/* ---------------- variable width tool ---------------- */

export interface WidthPoint {
  /** Position along the path, 0 (start) to 1 (end), by arc length. */
  t: number;
  /** Total stroke width at this point. */
  width: number;
  /** Optional asymmetric side widths (Width tool drag on one side). */
  leftWidth?: number;
  rightWidth?: number;
}

export interface WidthProfile { points: WidthPoint[] }

function cleanWidthPoint(p: WidthPoint): WidthPoint {
  if (!Number.isFinite(p.t) || !Number.isFinite(p.width) || p.width < 0)
    throw new RangeError(`Invalid width point t=${p.t} width=${p.width}.`);
  const out: WidthPoint = { t: clamp(p.t, 0, 1), width: p.width };
  if (p.leftWidth !== undefined) out.leftWidth = Math.max(0, p.leftWidth);
  if (p.rightWidth !== undefined) out.rightWidth = Math.max(0, p.rightWidth);
  return out;
}

export function makeWidthProfile(points: WidthPoint[]): WidthProfile {
  if (points.length === 0) throw new RangeError('A width profile needs at least one width point.');
  const sorted = points.map(cleanWidthPoint).sort((a, b) => a.t - b.t);
  const deduped: WidthPoint[] = [];
  for (const p of sorted) {
    if (deduped.length && Math.abs(deduped[deduped.length - 1].t - p.t) < 1e-4)
      deduped[deduped.length - 1] = p;
    else deduped.push(p);
  }
  return { points: deduped };
}

const sideWidths = (p: WidthPoint): { left: number; right: number } => ({
  left: p.leftWidth ?? p.width / 2,
  right: p.rightWidth ?? p.width / 2,
});

/**
 * Width at arc-length fraction t. Between width points the width eases
 * (smoothstep), so profiles read as designed tapers/bulges rather than
 * kinks; outside the end points the end width holds.
 */
export function widthAt(
  profile: WidthProfile, t: number,
): { width: number; left: number; right: number } {
  const pts = profile.points;
  const tt = clamp(t, 0, 1);
  if (tt <= pts[0].t) { const s = sideWidths(pts[0]); return { width: s.left + s.right, ...s }; }
  const last = pts[pts.length - 1];
  if (tt >= last.t) { const s = sideWidths(last); return { width: s.left + s.right, ...s }; }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (tt >= a.t && tt <= b.t) {
      const u = (tt - a.t) / Math.max(b.t - a.t, EPS);
      const e = u * u * (3 - 2 * u); // smoothstep
      const sa = sideWidths(a), sb = sideWidths(b);
      const left = sa.left + (sb.left - sa.left) * e;
      const right = sa.right + (sb.right - sa.right) * e;
      return { width: left + right, left, right };
    }
  }
  const s = sideWidths(last);
  return { width: s.left + s.right, ...s };
}

/** Width tool click: add a width point (replaces one at the same t). */
export function addWidthPoint(profile: WidthProfile, point: WidthPoint): WidthProfile {
  return makeWidthProfile([...profile.points, point]);
}

/** Width tool drag: move a width point along the path and/or resize it. */
export function moveWidthPoint(
  profile: WidthProfile, index: number, patch: Partial<WidthPoint>,
): WidthProfile {
  if (index < 0 || index >= profile.points.length)
    throw new RangeError(`No width point at index ${index}.`);
  const points = profile.points.map((p, i) => i === index ? { ...p, ...patch } : p);
  return makeWidthProfile(points);
}

/** Delete a width point (a profile always keeps at least one). */
export function deleteWidthPoint(profile: WidthProfile, index: number): WidthProfile {
  if (profile.points.length <= 1) throw new RangeError('Cannot delete the last width point.');
  if (index < 0 || index >= profile.points.length)
    throw new RangeError(`No width point at index ${index}.`);
  return makeWidthProfile(profile.points.filter((_, i) => i !== index));
}

/** Handle positions the Width tool shows for a point on a centreline. */
export function widthPointHandles(
  centreline: Pt[], profile: WidthProfile, index: number, closed = false,
): { centre: Pt; left: Pt; right: Pt; tangent: Pt } {
  const point = profile.points[index];
  if (!point) throw new RangeError(`No width point at index ${index}.`);
  const total = polylineLength(centreline, closed);
  const pose = pointAtLength(centreline, point.t * total, closed);
  const s = sideWidths(point);
  return {
    centre: pose.point,
    left: add(pose.point, scale(pose.normal, s.left)),
    right: add(pose.point, scale(pose.normal, -s.right)),
    tangent: pose.tangent,
  };
}

export type WidthPresetName = 'uniform' | 'taper-both' | 'taper-start' | 'taper-end' | 'bulge';
export const WIDTH_PRESET_NAMES: WidthPresetName[] =
  ['uniform', 'taper-both', 'taper-start', 'taper-end', 'bulge'];

/** Illustrator width-profile presets, scaled to the panel weight. */
export function widthPreset(name: WidthPresetName, weight: number): WidthProfile {
  const w = Math.max(weight, 0);
  const pts = (rows: Array<[number, number]>): WidthProfile =>
    makeWidthProfile(rows.map(([t, f]) => ({ t, width: f * w })));
  switch (name) {
    case 'uniform': return pts([[0, 1], [1, 1]]);
    case 'taper-both': return pts([[0, 0], [0.25, 0.85], [0.5, 1], [0.75, 0.85], [1, 0]]);
    case 'taper-start': return pts([[0, 0], [0.3, 0.9], [1, 1]]);
    case 'taper-end': return pts([[0, 1], [0.7, 0.9], [1, 0]]);
    case 'bulge': return pts([[0, 0.35], [0.5, 1.7], [1, 0.35]]);
  }
}

/**
 * Outline a variable-width stroke: resample the centreline by arc length
 * (keeping original vertices so corners survive), size each station from
 * the profile, and expand with the panel's cap/join/align. Pointed taper
 * ends (width 0) come to a point naturally.
 */
export function outlineVariableWidthStroke(
  nodes: VectorNode[], profile: WidthProfile, panel: StrokePanel,
  opts: OutlineOptions & { stations?: number } = {},
): VectorNode[][] {
  const closed = opts.closed ?? false;
  const centreline = sampleCentreline(nodes, closed, opts.stepsPerCurve ?? 16);
  if (centreline.length < 2) return [];
  const total = polylineLength(centreline, closed);
  if (total <= EPS) return [];
  const stationCount = Math.max(8, opts.stations ?? 64);
  // Arc-length positions: uniform stations + original vertices.
  const positions = new Set<number>();
  for (let i = 0; i <= stationCount; i++) positions.add(total * i / stationCount);
  let acc = 0;
  for (let i = 0; i < centreline.length - 1; i++) {
    acc += len(sub(centreline[i + 1], centreline[i]));
    if (acc < total) positions.add(acc);
  }
  const sorted = [...positions].sort((a, b) => a - b)
    .filter((s, i, arr) => i === 0 || s - arr[i - 1] > 1e-6);
  const interiorOnLeft = !closed || signedArea(centreline) >= 0;
  const stations: Station[] = sorted.map(s => {
    const pose = pointAtLength(centreline, s, closed);
    const w = widthAt(profile, total > 0 ? s / total : 0);
    const band = bandMagnitudes(w.left, w.right, panel.align, interiorOnLeft);
    return { p: pose.point, left: band.left, right: band.right };
  });
  if (closed && stations.length > 1) stations.pop(); // seam station duplicates start
  return outlineStations(stations, panel, closed);
}

/** The Width tool as an editable object bound to a profile. */
export class VariableWidthTool {
  profile: WidthProfile;
  constructor(profile: WidthProfile) { this.profile = profile; }
  static fromPreset(name: WidthPresetName, weight: number): VariableWidthTool {
    return new VariableWidthTool(widthPreset(name, weight));
  }
  addPoint(t: number, width: number): this {
    this.profile = addWidthPoint(this.profile, { t, width }); return this;
  }
  movePoint(index: number, patch: Partial<WidthPoint>): this {
    this.profile = moveWidthPoint(this.profile, index, patch); return this;
  }
  deletePoint(index: number): this {
    this.profile = deleteWidthPoint(this.profile, index); return this;
  }
  widthAt(t: number): { width: number; left: number; right: number } {
    return widthAt(this.profile, t);
  }
  outline(nodes: VectorNode[], panel: StrokePanel, opts?: OutlineOptions): VectorNode[][] {
    return outlineVariableWidthStroke(nodes, this.profile, panel, opts);
  }
}

/* ---------------- corner widget ---------------- */

export type CornerStyle = 'round' | 'inverted' | 'chamfer' | 'none';
export const CORNER_STYLES: CornerStyle[] = ['round', 'inverted', 'chamfer', 'none'];

export interface CornerSpec { radius: number; style: CornerStyle }

export const makeCornerSpec = (radius: number, style: CornerStyle = 'round'): CornerSpec => {
  if (!Number.isFinite(radius) || radius < 0) throw new RangeError(`Corner radius must be ≥ 0, got ${radius}.`);
  if (!CORNER_STYLES.includes(style)) throw new RangeError(`Invalid corner style: ${style}.`);
  return { radius, style };
};

/** Cycle round → inverted → chamfer (widget Alt-click behaviour). */
export function cycleCornerStyle(spec: CornerSpec): CornerSpec {
  const order: CornerStyle[] = ['round', 'inverted', 'chamfer'];
  const i = order.indexOf(spec.style);
  return { ...spec, style: order[(i + 1) % order.length] };
}

interface CornerGeometry {
  vertex: Pt; prevDir: Pt; nextDir: Pt;
  edgePrev: number; edgeNext: number; theta: number; // interior angle
}

function cornerGeometry(nodes: VectorNode[], i: number, closed: boolean): CornerGeometry | null {
  const n = nodes.length;
  if (!closed && (i === 0 || i === n - 1)) return null;
  const cur = nodes[i];
  const prev = nodes[((i - 1) % n + n) % n];
  const next = nodes[(i + 1) % n];
  const vertex: Pt = [cur.x, cur.y];
  const toPrev = sub([prev.x, prev.y], vertex);
  const toNext = sub([next.x, next.y], vertex);
  const edgePrev = len(toPrev), edgeNext = len(toNext);
  if (edgePrev <= EPS || edgeNext <= EPS) return null;
  const prevDir = scale(toPrev, 1 / edgePrev);
  const nextDir = scale(toNext, 1 / edgeNext);
  const theta = Math.acos(clamp(dot(prevDir, nextDir), -1, 1));
  return { vertex, prevDir, nextDir, edgePrev, edgeNext, theta };
}

/**
 * Largest live-corner radius a corner can take before it would consume
 * more than half of an adjacent edge (Illustrator clamps the same way).
 * For round corners the radius is the fillet radius; for chamfer/inverted
 * it is the trim distance along each edge.
 */
export function cornerMaxRadius(nodes: VectorNode[], index: number, style: CornerStyle, closed = true): number {
  const g = cornerGeometry(nodes, index, closed);
  if (!g || style === 'none') return 0;
  const maxTrim = Math.min(g.edgePrev, g.edgeNext) / 2;
  return style === 'round' ? maxTrim * Math.tan(g.theta / 2) : maxTrim;
}

export interface CornerWidgetHandle {
  index: number;
  /** Where the widget dot sits (inside the corner, along the bisector). */
  point: Pt;
  radius: number;
  maxRadius: number;
  style: CornerStyle;
}

/** Widget handles for every corner, for rendering/dragging in an editor. */
export function cornerWidgetHandles(
  nodes: VectorNode[], specs: CornerSpec[], closed = true,
): CornerWidgetHandle[] {
  const handles: CornerWidgetHandle[] = [];
  nodes.forEach((node, i) => {
    const spec = specs[i] ?? { radius: 0, style: 'round' as CornerStyle };
    const g = cornerGeometry(nodes, i, closed);
    if (!g) return;
    const bisector = unit(add(g.prevDir, g.nextDir));
    const maxRadius = cornerMaxRadius(nodes, i, spec.style, closed);
    const radius = Math.min(spec.radius, maxRadius);
    const inset = spec.style === 'round' && Math.sin(g.theta / 2) > EPS
      ? radius / Math.sin(g.theta / 2)
      : radius;
    handles.push({
      index: i,
      point: add(g.vertex, scale(bisector, inset)),
      radius, maxRadius, style: spec.style,
    });
    void node;
  });
  return handles;
}

/** Immutable per-corner spec edit (dragging one widget). */
export function setCornerSpec(specs: CornerSpec[], index: number, spec: CornerSpec): CornerSpec[] {
  const out = specs.slice();
  while (out.length <= index) out.push({ radius: 0, style: 'round' });
  out[index] = makeCornerSpec(spec.radius, spec.style);
  return out;
}

/**
 * Apply the corner widget: each corner gets its own radius + style.
 * `specs` is per-anchor (missing = sharp), a single spec for all corners,
 * or a map from anchor index. Straight-edge shapes; generated arcs carry
 * bezier handles, chamfers are straight cuts, inverted corners scoop
 * concavely (arc centred on the original vertex).
 */
export function applyCornerWidget(
  nodes: VectorNode[],
  specs: CornerSpec | CornerSpec[] | Record<number, CornerSpec>,
  closed = true,
): VectorNode[] {
  const specAt = (i: number): CornerSpec => {
    if (Array.isArray(specs)) return specs[i] ?? { radius: 0, style: 'none' };
    if ('radius' in specs) return specs as CornerSpec;
    return (specs as Record<number, CornerSpec>)[i] ?? { radius: 0, style: 'none' };
  };
  const out: VectorNode[] = [];
  nodes.forEach((node, i) => {
    const spec = specAt(i);
    const g = cornerGeometry(nodes, i, closed);
    if (!g || spec.style === 'none' || spec.radius <= 0 || g.theta > Math.PI - 0.01) {
      out.push({ x: node.x, y: node.y, ...(node.in ? { in: node.in } : {}), ...(node.out ? { out: node.out } : {}) });
      return;
    }
    const maxTrim = Math.min(g.edgePrev, g.edgeNext) / 2;
    const trim = spec.style === 'round'
      ? Math.min(spec.radius / Math.max(Math.tan(g.theta / 2), EPS), maxTrim)
      : Math.min(spec.radius, maxTrim);
    if (trim <= EPS) { out.push({ x: node.x, y: node.y }); return; }
    const p1 = add(g.vertex, scale(g.prevDir, trim));
    const p2 = add(g.vertex, scale(g.nextDir, trim));
    if (spec.style === 'chamfer') {
      out.push({ x: p1[0], y: p1[1] }, { x: p2[0], y: p2[1] });
      return;
    }
    if (spec.style === 'round') {
      // Fillet arc: controls pulled toward the vertex along each edge.
      const phi = Math.PI - g.theta; // turn angle
      const k = 4 / 3 * Math.tan(phi / 4);
      const c1 = add(p1, scale(sub(g.vertex, p1), k));
      const c2 = add(p2, scale(sub(g.vertex, p2), k));
      out.push({ x: p1[0], y: p1[1], out: c1 }, { x: p2[0], y: p2[1], in: c2 });
      return;
    }
    // Inverted: concave arc centred on the vertex itself.
    const k = 4 / 3 * Math.tan(g.theta / 4);
    const sweep = Math.sign(cross(g.prevDir, g.nextDir)) || 1;
    const rot90 = (v: Pt): Pt => [-v[1], v[0]];
    const tangent1 = scale(rot90(g.prevDir), sweep);
    const tangent2 = scale(rot90(g.nextDir), sweep);
    const c1 = add(p1, scale(tangent1, k * trim));
    const c2 = sub(p2, scale(tangent2, k * trim));
    out.push({ x: p1[0], y: p1[1], out: c1 }, { x: p2[0], y: p2[1], in: c2 });
  });
  return out;
}

/** Rectangle with independent live corners [top-left, top-right, bottom-right, bottom-left]. */
export function rectWithCorners(
  x: number, y: number, w: number, h: number, corners: [CornerSpec, CornerSpec, CornerSpec, CornerSpec],
): VectorNode[] {
  const rect: VectorNode[] = [
    { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h },
  ];
  return applyCornerWidget(rect, corners, true);
}

/* ---------------- arrowheads ---------------- */

export type ArrowheadStyle =
  | 'triangle' | 'stealth' | 'diamond' | 'circle' | 'bar' | 'chevron' | 'teardrop';
export const ARROWHEAD_STYLES: ArrowheadStyle[] =
  ['triangle', 'stealth', 'diamond', 'circle', 'bar', 'chevron', 'teardrop'];

export interface ArrowheadSpec {
  style: ArrowheadStyle;
  /** Length along the path from tip to back. */
  length: number;
  /** Width across the head. */
  width: number;
  /** Stealth/chevron back-notch depth as a fraction of length (0–0.9). */
  concavity?: number;
}

/** Default head size scaled from stroke weight (Illustrator scales heads). */
export function defaultArrowhead(style: ArrowheadStyle, weight: number): ArrowheadSpec {
  const w = Math.max(weight, 1);
  return { style, length: Math.max(12, 3.5 * w), width: Math.max(9, 2.4 * w), concavity: 0.35 };
}

function validateArrowhead(spec: ArrowheadSpec): ArrowheadSpec {
  if (!ARROWHEAD_STYLES.includes(spec.style))
    throw new RangeError(`Invalid arrowhead style: ${spec.style}.`);
  if (!Number.isFinite(spec.length) || spec.length <= 0)
    throw new RangeError(`Arrowhead length must be > 0, got ${spec.length}.`);
  if (!Number.isFinite(spec.width) || spec.width <= 0)
    throw new RangeError(`Arrowhead width must be > 0, got ${spec.width}.`);
  return { ...spec, concavity: clamp(spec.concavity ?? 0.35, 0, 0.9) };
}

/** Local head geometry: tip at origin, body extending along -x. */
function arrowheadLocal(spec: ArrowheadSpec): VectorNode[] {
  const { style, length: L, width: W } = spec;
  const hw = W / 2;
  const c = spec.concavity ?? 0.35;
  const poly = (pts: Pt[]): VectorNode[] => pts.map(([x, y]) => ({ x, y }));
  switch (style) {
    case 'triangle':
      return poly([[0, 0], [-L, hw], [-L, -hw]]);
    case 'stealth':
      return poly([[0, 0], [-L, hw], [-L * (1 - c), 0], [-L, -hw]]);
    case 'diamond':
      return poly([[0, 0], [-L / 2, hw], [-L, 0], [-L / 2, -hw]]);
    case 'bar': {
      const t = Math.max(L * 0.28, 2);
      return poly([[0, hw], [0, -hw], [-t, -hw], [-t, hw]]);
    }
    case 'chevron': {
      const t = L * (0.25 + 0.5 * c);
      return poly([[0, 0], [-L, hw], [-L + t, hw], [-t, 0], [-L + t, -hw], [-L, -hw]]);
    }
    case 'circle': {
      // Ellipse (rx = L/2, ry = W/2) as four bezier arcs, tip at origin.
      const rx = L / 2, ry = hw, cx = -rx, k = 0.5522847498;
      return [
        { x: 0, y: 0, out: [0, k * ry], in: [0, -k * ry] },
        { x: cx, y: ry, in: [cx + k * rx, ry], out: [cx - k * rx, ry] },
        { x: -L, y: 0, in: [-L, k * ry], out: [-L, -k * ry] },
        { x: cx, y: -ry, in: [cx - k * rx, -ry], out: [cx + k * rx, -ry] },
      ];
    }
    case 'teardrop':
      return [
        { x: 0, y: 0, out: [-0.5 * L, -hw], in: [-0.5 * L, hw] },
        { x: -L, y: 0, in: [-0.92 * L, -0.72 * hw], out: [-0.92 * L, 0.72 * hw] },
      ];
  }
}

/** Place a designed flat arrowhead with its tip at `tip`, pointing `angleDeg`. */
export function arrowheadAt(tip: Pt, angleDeg: number, spec: ArrowheadSpec): VectorNode[] {
  const s = validateArrowhead(spec);
  const a = angleDeg * Math.PI / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  const map = (p: Pt): Pt => [tip[0] + p[0] * cos - p[1] * sin, tip[1] + p[0] * sin + p[1] * cos];
  return arrowheadLocal(s).map(n => ({
    ...(() => { const [x, y] = map([n.x, n.y]); return { x, y }; })(),
    ...(n.in ? { in: map(n.in) } : {}),
    ...(n.out ? { out: map(n.out) } : {}),
  }));
}

/** Trim arc length from both ends of a polyline (shaft meeting the heads). */
export function trimPolyline(pts: Pt[], trimStart: number, trimEnd: number): Pt[] {
  const total = polylineLength(pts);
  const s0 = clamp(trimStart, 0, total);
  const s1 = clamp(total - trimEnd, s0, total);
  if (s1 - s0 <= EPS) return [pointAtLength(pts, s0).point];
  return subPolyline(pts, s0, s1, false);
}

export interface PlacedArrowheads {
  start?: VectorNode[];
  end?: VectorNode[];
  /** Centreline shortened so the shaft meets the heads instead of poking through. */
  trimmedCentreline: Pt[];
}

/**
 * Arrowheads on path ends (Illustrator stroke panel start/end markers).
 * Tips sit exactly on the endpoints, oriented along the end tangents;
 * the returned centreline is trimmed by 85% of each head length.
 */
export function placeArrowheads(
  nodes: VectorNode[],
  opts: { start?: ArrowheadSpec; end?: ArrowheadSpec },
): PlacedArrowheads {
  const centreline = sampleCentreline(nodes, false);
  if (centreline.length < 2) return { trimmedCentreline: centreline };
  const total = polylineLength(centreline);
  const startPose = pointAtLength(centreline, 0);
  const endPose = pointAtLength(centreline, total);
  const result: PlacedArrowheads = { trimmedCentreline: centreline };
  let trimStart = 0, trimEnd = 0;
  if (opts.start) {
    const spec = validateArrowhead(opts.start);
    const angle = Math.atan2(-startPose.tangent[1], -startPose.tangent[0]) * 180 / Math.PI;
    result.start = arrowheadAt(startPose.point, angle, spec);
    trimStart = spec.length * 0.85;
  }
  if (opts.end) {
    const spec = validateArrowhead(opts.end);
    const angle = Math.atan2(endPose.tangent[1], endPose.tangent[0]) * 180 / Math.PI;
    result.end = arrowheadAt(endPose.point, angle, spec);
    trimEnd = spec.length * 0.85;
  }
  result.trimmedCentreline = trimPolyline(centreline, trimStart, trimEnd);
  return result;
}

/* ---------------- bounds ---------------- */

export interface StrokeBounds { minX: number; minY: number; maxX: number; maxY: number }

/** Bounds of the expanded stroke (caps, joins, dashes, align included). */
export function strokeBounds(
  nodes: VectorNode[], panel: StrokePanel, opts: OutlineOptions = {},
): StrokeBounds {
  const contours = outlineStroke(nodes, panel, opts);
  const pts: Pt[] = contours.flatMap(c => sampleCentreline(c, true, 12));
  if (pts.length === 0) {
    const c = sampleCentreline(nodes, opts.closed ?? false);
    pts.push(...c);
  }
  return {
    minX: Math.min(...pts.map(p => p[0])), minY: Math.min(...pts.map(p => p[1])),
    maxX: Math.max(...pts.map(p => p[0])), maxY: Math.max(...pts.map(p => p[1])),
  };
}
