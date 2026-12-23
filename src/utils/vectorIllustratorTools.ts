import type { VectorPath } from './vectorForge';

/**
 * Illustrator generation tools VectorForge was missing, as pure
 * editable-path operations (no locked raster, no scene help):
 * Blend (interpolate shape + colour between two paths), Offset Path
 * (grow/shrink a closed path along its normals), Envelope Warp
 * (bend a path), and Mesh Gradient (colour grid patches).
 * Coordinates are the graphic's 0-1000 space.
 */
const hex = (c: string) => {
  const m = /^#([\da-f]{6})$/i.exec(c);
  return m ? [0, 2, 4].map(i => parseInt(m[1]!.slice(i, i + 2), 16)) : [0, 0, 0];
};
export const mixColor = (a: string, b: string, t: number): string =>
  '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i]! - v) * t).toString(16).padStart(2, '0')).join('');

/** Resample a closed path's nodes to n points by arc length. */
function resample(path: VectorPath, n: number) {
  const pts = path.nodes.map(p => ({ x: p.x, y: p.y }));
  if (pts.length < 2) return Array.from({ length: n }, () => pts[0] ?? { x: 0, y: 0 });
  const seg: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    seg.push(d); total += d;
  }
  const out: { x: number; y: number }[] = [];
  for (let k = 0; k < n; k++) {
    let want = (k / n) * total, i = 0;
    while (i < seg.length - 1 && want > seg[i]!) { want -= seg[i]!; i++; }
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    const t = seg[i]! > 0 ? want / seg[i]! : 0;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

/** Blend tool: `steps` intermediate editable paths morphing shape
 * and fill colour from a to b (Illustrator Object > Blend). */
export function blendPaths(a: VectorPath, b: VectorPath, steps: number, name: string): VectorPath[] {
  const n = Math.max(8, Math.min(64, Math.max(a.nodes.length, b.nodes.length)));
  const pa = resample(a, n), pb = resample(b, n);
  const out: VectorPath[] = [];
  for (let s = 1; s <= steps; s++) {
    const t = s / (steps + 1);
    out.push({
      name: `${name} blend ${s}`, closed: true, stroke: 'none', width: 0,
      fill: mixColor(a.fill, b.fill, t),
      nodes: pa.map((p, i) => ({
        x: Math.round((p.x + (pb[i]!.x - p.x) * t) * 10) / 10,
        y: Math.round((p.y + (pb[i]!.y - p.y) * t) * 10) / 10,
      })),
    });
  }
  return out;
}

/** Offset Path: move each node along its averaged outward normal.
 * Positive grows, negative shrinks (Illustrator Object > Path >
 * Offset Path). Winding-aware via signed area. */
export function offsetPath(path: VectorPath, dist: number, name: string): VectorPath {
  const pts = path.nodes;
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    area += a.x * b.y - b.x * a.y;
  }
  const sign = area >= 0 ? 1 : -1;
  const nodes = pts.map((p, i) => {
    const prev = pts[(i - 1 + pts.length) % pts.length]!, next = pts[(i + 1) % pts.length]!;
    let nx = (next.y - prev.y) * sign, ny = -(next.x - prev.x) * sign;
    const len = Math.hypot(nx, ny) || 1;
    nx = (nx / len) * dist; ny = (ny / len) * dist;
    return {
      ...p,
      x: Math.min(1000, Math.max(0, Math.round((p.x + nx) * 10) / 10)),
      y: Math.min(1000, Math.max(0, Math.round((p.y + ny) * 10) / 10)),
      in: undefined, out: undefined,
    };
  });
  return { ...path, name, nodes, gradient: undefined, paintStack: undefined };
}

/** Envelope Warp (arc bend): bend a path around a horizontal axis;
 * amount -1..1 (Illustrator Object > Envelope Distort > Warp). */
export function warpPath(path: VectorPath, amount: number, name: string): VectorPath {
  const xs = path.nodes.map(p => p.x), ys = path.nodes.map(p => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const w = Math.max(1, Math.max(...xs) - Math.min(...xs));
  const bend = (p: { x: number; y: number }) => {
    const t = (p.x - cx) / w; // -0.5..0.5
    return {
      x: Math.min(1000, Math.max(0, Math.round(p.x * 10) / 10)),
      y: Math.min(1000, Math.max(0, Math.round((p.y + amount * w * 0.5 * (0.25 - t * t)) * 10) / 10)),
    };
  };
  return {
    ...path, name,
    nodes: path.nodes.map(p => ({ ...bend(p), in: p.in ? [bend({ x: p.in[0], y: p.in[1] }).x, bend({ x: p.in[0], y: p.in[1] }).y] as [number, number] : undefined, out: p.out ? [bend({ x: p.out[0], y: p.out[1] }).x, bend({ x: p.out[0], y: p.out[1] }).y] as [number, number] : undefined })),
  };
}

/** Mesh Gradient: a grid of colour patches (rows x cols colours)
 * as editable paths with soft overlap, for graded skies/water. */
export function meshGradient(
  name: string, box: { left: number; top: number; right: number; bottom: number },
  colors: string[][],
): VectorPath[] {
  const rows = colors.length, cols = colors[0]?.length ?? 0;
  const out: VectorPath[] = [];
  const cw = (box.right - box.left) / cols, ch = (box.bottom - box.top) / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = box.left + c * cw, y = box.top + r * ch, o = Math.max(cw, ch) * 0.18;
    out.push({
      name: `${name} mesh ${r + 1}-${c + 1}`, closed: true, stroke: 'none', width: 0,
      fill: colors[r]![c]!,
      nodes: [
        { x: x - o, y: y - o }, { x: x + cw + o, y: y - o },
        { x: x + cw + o, y: y + ch + o }, { x: x - o, y: y + ch + o },
      ].map(p => ({ x: Math.min(1000, Math.max(0, p.x)), y: Math.min(1000, Math.max(0, p.y)) })),
      appearance: { opacity: 0.55 },
    });
  }
  return out;
}

/** Align: align path bounds to a shared edge/
 * centre (smart-guide alignment), as editable path transforms. */
export function alignPaths(paths: VectorPath[], edge: 'left'|'centre-x'|'right'|'top'|'centre-y'|'bottom'): VectorPath[] {
  const bounds = paths.map(p => ({
    l: Math.min(...p.nodes.map(n => n.x)), r: Math.max(...p.nodes.map(n => n.x)),
    t: Math.min(...p.nodes.map(n => n.y)), b: Math.max(...p.nodes.map(n => n.y)),
  }));
  const target = edge === 'left' ? Math.min(...bounds.map(b => b.l))
    : edge === 'right' ? Math.max(...bounds.map(b => b.r))
    : edge === 'top' ? Math.min(...bounds.map(b => b.t))
    : edge === 'bottom' ? Math.max(...bounds.map(b => b.b))
    : edge === 'centre-x' ? (Math.min(...bounds.map(b => b.l)) + Math.max(...bounds.map(b => b.r))) / 2
    : (Math.min(...bounds.map(b => b.t)) + Math.max(...bounds.map(b => b.b))) / 2;
  return paths.map((p, i) => {
    const b = bounds[i]!;
    const dx = edge === 'left' ? target - b.l : edge === 'right' ? target - b.r
      : edge === 'centre-x' ? target - (b.l + b.r) / 2 : 0;
    const dy = edge === 'top' ? target - b.t : edge === 'bottom' ? target - b.b
      : edge === 'centre-y' ? target - (b.t + b.b) / 2 : 0;
    return { ...p, nodes: p.nodes.map(n => ({ ...n, x: n.x + dx, y: n.y + dy })) };
  });
}

/** Distribute path centres evenly between first and last. */
export function distributePaths(paths: VectorPath[], axis: 'x'|'y'): VectorPath[] {
  if (paths.length < 3) return paths;
  const centre = (p: VectorPath) => {
    const v = p.nodes.map(n => axis === 'x' ? n.x : n.y);
    return (Math.min(...v) + Math.max(...v)) / 2;
  };
  const order = paths.map((p, i) => ({ p, i, c: centre(p) })).sort((a, b) => a.c - b.c);
  const first = order[0]!.c, last = order[order.length - 1]!.c;
  const out = [...paths];
  order.forEach(({ p, i, c }, k) => {
    const want = first + ((last - first) * k) / (order.length - 1);
    const d = want - c;
    out[i] = { ...p, nodes: p.nodes.map(n => axis === 'x' ? { ...n, x: n.x + d } : { ...n, y: n.y + d }) };
  });
  return out;
}

/** Global swatch (Illustrator): recolour every path
 * using `from` to `to` in one edit — palette stays coherent. */
export function applySwatch(paths: VectorPath[], from: string, to: string): VectorPath[] {
  const norm = (c: string) => c.toLowerCase();
  return paths.map(p => norm(p.fill) === norm(from) ? { ...p, fill: to, gradient: undefined } : p);
}

/** Non-destructive history states for vector edits: push/undo/redo
 * snapshots, bounded so Vega 8 memory stays sane. */
export class VectorHistory<T> {
  private states: T[] = [];
  private index = -1;
  constructor(private limit = 50) {}
  push(state: T): void {
    this.states = this.states.slice(0, this.index + 1);
    this.states.push(state);
    if (this.states.length > this.limit) this.states.shift();
    this.index = this.states.length - 1;
  }
  undo(): T | undefined { if (this.index > 0) this.index--; return this.states[this.index]; }
  redo(): T | undefined { if (this.index < this.states.length - 1) this.index++; return this.states[this.index]; }
  get current(): T | undefined { return this.states[this.index]; }
  get canUndo(): boolean { return this.index > 0; }
  get canRedo(): boolean { return this.index < this.states.length - 1; }
}

/** Live Corners: round every sharp corner of a closed path with
 * editable bezier handles (Illustrator Live Corners widget). Radius
 * is clamped to half the shorter adjacent edge. */
export function liveCorners(path: VectorPath, radius: number, name: string): VectorPath {
  const pts = path.nodes;
  if (pts.length < 3 || radius <= 0) return { ...path, name };
  const nodes: VectorPath['nodes'] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[(i - 1 + pts.length) % pts.length]!, cur = pts[i]!, next = pts[(i + 1) % pts.length]!;
    const d1 = Math.hypot(cur.x - prev.x, cur.y - prev.y), d2 = Math.hypot(next.x - cur.x, next.y - cur.y);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    if (r < 0.5) { nodes.push({ ...cur }); continue; }
    const a = { x: cur.x + ((prev.x - cur.x) / (d1 || 1)) * r, y: cur.y + ((prev.y - cur.y) / (d1 || 1)) * r };
    const b = { x: cur.x + ((next.x - cur.x) / (d2 || 1)) * r, y: cur.y + ((next.y - cur.y) / (d2 || 1)) * r };
    const k = 0.5523 * r;
    const ua = { x: (cur.x - a.x) / r, y: (cur.y - a.y) / r }, ub = { x: (b.x - cur.x) / r, y: (b.y - cur.y) / r };
    nodes.push({ x: a.x, y: a.y, out: [a.x + ua.x * k, a.y + ua.y * k] });
    nodes.push({ x: b.x, y: b.y, in: [b.x - ub.x * k, b.y - ub.y * k] });
  }
  return { ...path, name, nodes, cornerRadius: radius };
}

/** Scatter Brush: stamp a motif path along a spine with deterministic
 * size/rotation/colour variation (Illustrator Scatter Brush / Symbol
 * Sprayer). Every stamp stays an editable path. */
export function scatterBrush(
  motif: VectorPath, spine: { x: number; y: number }[], count: number,
  opts: { name: string; scale?: [number, number]; rotate?: number; colors?: string[]; seed?: number },
): VectorPath[] {
  const rnd = (i: number) => { const x = Math.sin(((opts.seed ?? 1) * 91.7) + i * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const xs = motif.nodes.map(n => n.x), ys = motif.nodes.map(n => n.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const [s0, s1] = opts.scale ?? [0.7, 1.3];
  const out: VectorPath[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const seg = Math.min(spine.length - 2, Math.floor(t * (spine.length - 1)));
    const lt = t * (spine.length - 1) - seg;
    const a = spine[seg]!, b = spine[seg + 1] ?? a;
    const px = a.x + (b.x - a.x) * lt, py = a.y + (b.y - a.y) * lt;
    const sc = s0 + rnd(i) * (s1 - s0);
    const ang = ((rnd(i + 40) - 0.5) * 2 * (opts.rotate ?? 18) * Math.PI) / 180;
    const cos = Math.cos(ang), sin = Math.sin(ang);
    const xf = (x: number, y: number) => {
      const dx = (x - cx) * sc, dy = (y - cy) * sc;
      return { x: Math.min(1000, Math.max(0, px + dx * cos - dy * sin)), y: Math.min(1000, Math.max(0, py + dx * sin + dy * cos)) };
    };
    out.push({
      ...motif, name: `${opts.name} ${i + 1}`,
      fill: opts.colors?.length ? opts.colors[i % opts.colors.length]! : motif.fill,
      gradient: undefined,
      nodes: motif.nodes.map(n => {
        const q = xf(n.x, n.y);
        const hi = n.in ? xf(n.in[0], n.in[1]) : undefined, ho = n.out ? xf(n.out[0], n.out[1]) : undefined;
        return { x: q.x, y: q.y, ...(hi ? { in: [hi.x, hi.y] as [number, number] } : {}), ...(ho ? { out: [ho.x, ho.y] as [number, number] } : {}) };
      }),
    });
  }
  return out;
}

/** Shape Builder divide: split a closed path's bounds into vertical
 * facet bands with alternating tints — rocky bank / cliff facets from
 * one silhouette, each band editable (Illustrator Shape Builder). */
export function shapeBuilderFacets(path: VectorPath, bands: number, name: string): VectorPath[] {
  const xs = path.nodes.map(n => n.x), ys = path.nodes.map(n => n.y);
  const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
  const out: VectorPath[] = [];
  for (let i = 0; i < bands; i++) {
    const x0 = l + ((r - l) * i) / bands, x1 = l + ((r - l) * (i + 1)) / bands;
    const jag = (i % 2 ? 1 : -1) * (b - t) * 0.06;
    out.push({
      name: `${name} facet ${i + 1}`, closed: true, stroke: 'none', width: 0,
      fill: mixColor(path.fill, i % 2 ? '#ffffff' : '#000000', 0.10),
      appearance: { opacity: 0.35 },
      nodes: [
        { x: x0, y: t + jag }, { x: x1, y: t - jag },
        { x: x1 - (r - l) * 0.03, y: b }, { x: x0 + (r - l) * 0.03, y: b },
      ],
    });
  }
  return out;
}
