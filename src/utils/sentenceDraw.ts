import type { EntranceAnimation, LoopAnimation } from '../types/studio';
import type { VectorPath } from './vectorForge';
import { anchorsToNodes, makeAnchor, smoothPath, widthProfileOutline } from './vectorIllustratorControls';
import { drawPerson } from './drawingPeople';

/**
 * Shared fractional drawing kit for sentence illustrations.
 *
 * Coordinates are fractions: x of frame width, y of frame height, radii
 * and stroke widths as fractions of the short side. One composition
 * therefore fills 16:9 and 9:16 edge-to-edge without being redrawn or
 * squashed — the hero keeps its proportions, the setting stretches.
 * Flat Illustrator-style planes only: no gradients, no 3D.
 */

export interface Layer {
  name: string;
  paths: VectorPath[];
  animation: EntranceAnimation;
  delay: number;
  loop?: LoopAnimation;
}
export interface TextSpec {
  text: string; x: number; y: number; width: number; height: number;
  fontSize: number; color: string; delay: number;
}
export interface Composition { layers: Layer[]; texts: TextSpec[]; background: string }

export const L = (
  name: string, paths: VectorPath[], animation: EntranceAnimation, delay: number, loop?: LoopAnimation,
): Layer => ({ name, paths, animation, delay, ...(loop ? { loop } : {}) });

export type Pt = [number, number];
/** Illustrator-style generation anchor: smooth points get symmetric
 * handles, corner points get none, explicit in/out handles override. */
export interface Anchor { p: Pt; corner?: boolean; handle?: number; hin?: Pt; hout?: Pt }

export class D {
  readonly W: number; readonly H: number; readonly OX: number; readonly OY: number;
  readonly S: number; // short side
  readonly landscape: boolean;
  static absolute(): D { const d = new D(true); (d as any).W = 1000; (d as any).H = 1000; (d as any).OX = 0; (d as any).OY = 0; (d as any).S = 1000; return d; }
  constructor(landscape: boolean) {
    this.landscape = landscape;
    if (landscape) { this.OX = 0; this.OY = 219; this.W = 1000; this.H = 562; }
    else { this.OX = 219; this.OY = 0; this.W = 562; this.H = 1000; }
    this.S = Math.min(this.W, this.H);
  }
  private px(x: number) { return Math.round((this.OX + x * this.W) * 10) / 10; }
  private py(y: number) { return Math.round((this.OY + y * this.H) * 10) / 10; }
  private node([x, y]: Pt) {
    return {
      x: Math.min(1000, Math.max(0, this.px(x))),
      y: Math.min(1000, Math.max(0, this.py(y))),
    };
  }
  poly(name: string, pts: Pt[], fill: string, stroke = 'none', width = 0): VectorPath {
    return { name, nodes: pts.map((p) => this.node(p)), closed: true, fill, stroke, width: width * this.S };
  }
  blob(name: string, pts: Pt[], fill: string, stroke = 'none', width = 0, amount = 1): VectorPath {
    const nodes = smoothPath(pts.map((q) => this.node(q)), true, amount);
    return { name, nodes, closed: true, fill, stroke, width: width * this.S };
  }
  /** Pen path from anchors — generation uses real bezier points, not
   * stacked primitives. Smooth anchor handles follow neighbour direction
   * scaled by `handle` (default 1/6 of neighbour span, Illustrator-like). */
  pen(name: string, anchors: Anchor[], fill: string, stroke = 'none', width = 0, closed = true): VectorPath {
    const n = anchors.length;
    const studio = anchors.map((a, i) => {
      const prev = anchors[closed ? (i - 1 + n) % n : Math.max(0, i - 1)].p;
      const next = anchors[closed ? (i + 1) % n : Math.min(n - 1, i + 1)].p;
      const k = a.handle ?? 1 / 6;
      const dx = (next[0] - prev[0]) * k, dy = (next[1] - prev[1]) * k;
      const c = this.node(a.p);
      if (a.corner && !a.hin && !a.hout) return makeAnchor(c.x, c.y, 'corner');
      const hin: Pt = a.hin ? [this.px(a.hin[0]), this.py(a.hin[1])] : [this.px(a.p[0] - dx), this.py(a.p[1] - dy)];
      const hout: Pt = a.hout ? [this.px(a.hout[0]), this.py(a.hout[1])] : [this.px(a.p[0] + dx), this.py(a.p[1] + dy)];
      return makeAnchor(c.x, c.y, 'smooth', hin, hout);
    });
    return { name, nodes: anchorsToNodes(studio), closed, fill, stroke, width: width * this.S };
  }
  /** Variable-width stroke outline along a spine (limbs, stems, ribbons):
   * width tapers per spine point — Illustrator width-tool equivalent. */
  taper(name: string, spine: Pt[], widths: number[], fill: string): VectorPath {
    const centreline = spine.map((q) => { const c = this.node(q); return [c.x, c.y] as Pt; });
    // Outline expansion can push nodes past the frame edge (e.g. a grass
    // blade rooted at x=0 leaning left); vector validation requires
    // 0..1000, so clamp the outline like node() clamps centres.
    const clamp = (v: number) => Math.min(1000, Math.max(0, v));
    const nodes = widthProfileOutline(centreline, widths.map((w) => w * this.S))
      .map((n) => ({ ...n, x: clamp(n.x), y: clamp(n.y) }));
    return { name, nodes, closed: true, fill, stroke: 'none', width: 0 };
  }
  /** cx,cy fractions; rx,ry fractions of short side (rx==ry is a circle). */
  ellipse(name: string, cx: number, cy: number, rx: number, ry: number, fill: string, stroke = 'none', width = 0): VectorPath {
    const pts: Pt[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      pts.push([cx + (Math.cos(a) * rx * this.S) / this.W, cy + (Math.sin(a) * ry * this.S) / this.H]);
    }
    return this.blob(name, pts, fill, stroke, width);
  }
  rect(name: string, x: number, y: number, w: number, h: number, r: number, fill: string, stroke = 'none', width = 0): VectorPath {
    const rr = Math.min(r, w / 2, h / 2);
    const pts: Pt[] = [];
    const corners: [number, number, number][] = [
      [x + rr, y + rr * (this.W / this.H) * (this.H / this.W), Math.PI],
      [x + w - rr, y + rr, -Math.PI / 2],
      [x + w - rr, y + h - rr, 0],
      [x + rr, y + h - rr, Math.PI / 2],
    ];
    // Corner radius in x-fraction; y radius scaled so corners look round.
    const ry = rr * (this.W / this.H);
    const cs: [number, number, number][] = [
      [x + rr, y + ry, Math.PI], [x + w - rr, y + ry, -Math.PI / 2],
      [x + w - rr, y + h - ry, 0], [x + rr, y + h - ry, Math.PI / 2],
    ];
    void corners;
    for (const [cx, cy, start] of cs) {
      for (let i = 0; i <= 3; i++) {
        const a = start + (i / 3) * (Math.PI / 2);
        pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * ry]);
      }
    }
    return this.poly(name, pts, fill, stroke, width);
  }
  line(name: string, pts: Pt[], stroke: string, width: number): VectorPath {
    return { name, nodes: pts.map((p) => this.node(p)), closed: false, fill: 'none', stroke, width: width * this.S };
  }
  sky(color: string): VectorPath {
    return this.poly('Background sky', [[-0.3, -0.3], [1.3, -0.3], [1.3, 1.3], [-0.3, 1.3]], color);
  }
  /** Rolling ground band from horizon y to bottom. */
  ground(name: string, y: number, color: string, curve = 0.03, seed = 0): VectorPath {
    const pts: Pt[] = [];
    for (let i = 0; i <= 12; i++) {
      pts.push([-0.3 + (i / 12) * 1.6, y + Math.sin(i * 1.15 + seed) * curve + (i % 3) * 0.006]);
    }
    pts.push([1.3, 1.3], [-0.3, 1.3]);
    return this.poly(name, pts, color);
  }
  sparkle(name: string, cx: number, cy: number, r: number, fill: string): VectorPath {
    const rx = (r * this.S) / this.W, ry = (r * this.S) / this.H;
    return this.poly(name, [
      [cx, cy - ry], [cx + rx * 0.22, cy - ry * 0.22], [cx + rx, cy], [cx + rx * 0.22, cy + ry * 0.22],
      [cx, cy + ry], [cx - rx * 0.22, cy + ry * 0.22], [cx - rx, cy], [cx - rx * 0.22, cy - ry * 0.22],
    ], fill);
  }
  cloud(name: string, cx: number, cy: number, s: number, fill: string): VectorPath {
    return this.cumulus(name, cx, cy, s, fill, fill)[1];
  }
  /** Cumulus with scalloped pen anchors and an ivory rim crescent on the
   * lit edge — flat poster cloud, not a generic blob. Returns
   * [rim, body, inner shade, rim crescents...]. */
  cumulus(name: string, cx: number, cy: number, s: number, fill: string, rim: string, shade?: string): VectorPath[] {
    const u = (v: number) => (v * s * this.S) / this.W;
    const v = (t: number) => (t * s * this.S) / this.H;
    // Scalloped top (alternating lobe peaks / notches), flatter base.
    const outline: Pt[] = [
      [-0.17, 0.022], [-0.182, -0.012], [-0.158, -0.04], [-0.122, -0.046],
      [-0.1, -0.082], [-0.062, -0.105], [-0.02, -0.098], [0.016, -0.115],
      [0.058, -0.108], [0.102, -0.082], [0.142, -0.046], [0.176, -0.01],
      [0.164, 0.026], [0.128, 0.046], [0.092, 0.034], [0.052, 0.05], [0.012, 0.038], [-0.034, 0.052], [-0.076, 0.04], [-0.114, 0.048], [-0.146, 0.036],
    ];
    // Taller lobes, flatter base: a rising cumulus mass, not a
    // horizontal pancake. Top points stretch, base points stay.
    const body = (dx: number, dy: number, k: number): Pt[] =>
      outline.map(([x, y]) => [cx + u(x * k * 0.98) + dx, cy + v(y * k * (y < 0 ? 1.5 : 0.8)) + dy]);
    // One integrated mass: rim is a hairline offset on the lit side
    // only; no stacked tower blob, no shade oval/disc inside.
    const out: VectorPath[] = [
      this.blob(`${name} ivory rim`, body(-u(0.0025), -v(0.0045), 1.008), rim, 'none', 0, 1.45),
      this.blob(name, body(0, 0, 1), fill, 'none', 0, 1.45),
    ];
    // Underside shade: scalloped strip sharing the base curve, so the
    // mass has a designed light/shade turn without inner ovals.
    if (shade && shade !== fill) {
      const base: Pt[] = outline.filter(([, y]) => y > 0.02)
        .map(([x, y]) => [cx + u(x * 0.98), cy + v(y * 0.8)] as Pt)
        .sort((a, b) => a[0] - b[0]);
      const inner: Pt[] = base.slice().reverse()
        .map(([x, y], i) => [x, y - v(0.01 + (i % 2) * 0.005)] as Pt);
      out.push({ ...this.blob(`${name} underside shade`, [...base, ...inner], shade, 'none', 0, 1.2), appearance: { opacity: 0.32 } });
    }
    return out;
  }
  /** Layered mountain ridge: rounded overlapping peaks and saddles on
   * pen curves with a darker facet down one slope — a poster range,
   * not a sharp triangle. peaks: [x, topY] pairs across the frame. */
  ridge(name: string, peaks: Pt[], baseY: number, fill: string, shade: string): VectorPath[] {
    const pts: Pt[] = [[-0.05, baseY]];
    peaks.forEach(([x, y], i) => {
      const prev = peaks[i - 1];
      if (prev) pts.push([(prev[0] + x) / 2, Math.max(prev[1], y) + 0.028]); // saddle
      pts.push([x - 0.085, y + 0.06], [x - 0.032, y + 0.012], [x, y], [x + 0.038, y + 0.014], [x + 0.09, y + 0.065]);
    });
    pts.push([1.05, baseY - 0.06], [1.05, baseY + 0.05], [-0.05, baseY + 0.05]);
    const out = [this.blob(name, pts, fill, 'none', 0, 0.9)];
    // Facet shade down the right slope of EVERY peak — overlapping
    // ranges get designed light/shade planes, not one pale blob.
    peaks.forEach((peak, i) => {
      out.push({ ...this.blob(`${name} facet ${i + 1}`, [
        [peak[0] + 0.006, peak[1] + 0.008], [peak[0] + 0.05, peak[1] + 0.018],
        [peak[0] + 0.1, peak[1] + 0.07], [peak[0] + 0.105, peak[1] + (baseY - peak[1]) * 0.34],
        [peak[0] + 0.06, peak[1] + (baseY - peak[1]) * 0.32], [peak[0] + 0.032, peak[1] + (baseY - peak[1]) * 0.16],
      ], shade, 'none', 0, 0.8), appearance: { opacity: 0.34 } });
    });
    return out;
  }
  birds(name: string, cx: number, cy: number, s: number, color: string): VectorPath[] {
    return [0, 1, 2].map((i) => {
      const bx = cx + ((i * 0.09 - 0.03) * s * this.S) / this.W;
      const by = cy + (((i % 2) * 0.04) * s * this.S) / this.H;
      const w = (0.03 * s * this.S) / this.W, h = (0.018 * s * this.S) / this.H;
      return this.line(`${name} ${i + 1}`, [[bx - w, by], [bx, by - h], [bx + w, by]], color, 0.007 * s);
    });
  }
  /** Detailed pine silhouette: many drooping jagged branch tiers with
   * asymmetric deterministic variation + lit facet sweeps. One
   * silhouette path (editable points), not stacked triangles. */
  pine(name: string, cx: number, baseY: number, h: number, dark: string, light: string): VectorPath[] {
    const w = (h * 0.215 * this.H) / this.W;
    const seed = Math.abs(Math.sin(cx * 127.1 + baseY * 311.7)) * 100;
    const rnd = (i: number) => { const x = Math.sin(seed + i * 12.9898) * 43758.5453; return x - Math.floor(x); };
    const tiers = 16;
    const right: Pt[] = [[cx, baseY - h]];
    for (let i = 1; i <= tiers; i++) {
      const t = i / tiers;
      const y = baseY - h + h * 0.92 * t;
      const half = w * (0.16 + 0.84 * Math.pow(t, 0.8)) * (0.9 + rnd(i) * 0.2);
      // branch tip droops, then notch back toward trunk
      right.push([cx + half, y + h * 0.038]);
      right.push([cx + half * 0.82, y + h * 0.012]);
      right.push([cx + half * (0.86 + rnd(i + 40) * 0.07), y + h * 0.04]);
      if (i < tiers) right.push([cx + half * 0.74, y + h * 0.058]);
    }
    const left: Pt[] = [];
    for (let i = tiers; i >= 1; i--) {
      const t = i / tiers;
      const y = baseY - h + h * 0.92 * t;
      const half = w * (0.16 + 0.84 * Math.pow(t, 0.8)) * (0.9 + rnd(i + 80) * 0.2);
      left.push([cx - half * (0.86 + rnd(i + 120) * 0.07), y + h * 0.04]);
      left.push([cx - half * 0.82, y + h * 0.012]);
      left.push([cx - half, y + h * 0.038]);
      if (i > 1) left.push([cx - half * 0.74, y - h * 0.018]);
    }
    const silhouette: Pt[] = [...right, [cx + w * 0.3, baseY - h * 0.02], [cx, baseY - h * 0.055], [cx - w * 0.3, baseY - h * 0.02], ...left];
    const lit: Pt[] = silhouette.map(([x,y])=>[cx+(x-cx)*0.2+w*0.12, baseY-(baseY-y)*0.92]);
    const out: VectorPath[] = [
      this.taper(`${name} stem`, [[cx, baseY], [cx + w * 0.02, baseY - h * 0.16]], [0.026 * h, 0.014 * h], '#3a2c28'),
      // Smoothed drooping tiers: a designed evergreen silhouette,
      // not a sawtooth Christmas-tree stamp.
      this.blob(`${name} silhouette`, silhouette, dark, 'none', 0, 0.85),
      { ...this.blob(`${name} lit side`, lit, light, 'none', 0, 0.6), appearance: { opacity: 0.09 } },
    ];
    // Layered branch sweeps: overlapping drooping branch masses in a
    // lighter tone inside the silhouette — a pine is layered branches,
    // not one flat dark cone. Each sweep is its own editable path.
    for (let i = 0; i < 7; i++) {
      const t = 0.18 + i * 0.115;
      const y = baseY - h * (1 - t * 0.92);
      const half = w * (0.2 + 0.72 * Math.pow(t, 0.8));
      const side = i % 2 ? 1 : -1;
      out.push({ ...this.blob(`${name} branch sweep ${i + 1}`, [
        [cx - half * 0.15, y - h * 0.045],
        [cx + side * half * 0.55, y - h * 0.02],
        [cx + side * half * 0.98, y + h * 0.035],
        [cx + side * half * 0.6, y + h * 0.055],
        [cx - half * 0.05, y + h * 0.04],
      ], light, 'none', 0, 0.7), appearance: { opacity: 0.09 } });
    }
    return out;
  }
  /** Foreground reed/grass clump: many tapered blades fanning from one
   * base with seed tips — silhouette framing, not single strokes. */
  reedClump(name: string, cx: number, baseY: number, h: number, color: string, dark: string, seed = 1, blades = 22): VectorPath[] {
    const out: VectorPath[] = [];
    const rnd = (i: number) => { const x = Math.sin(seed * 91.7 + i * 12.9898) * 43758.5453; return x - Math.floor(x); };
    const spread = (h * 0.32 * this.H) / this.W;

    for (let i = 0; i < blades; i++) {
      const t = blades === 1 ? 0.5 : i / (blades - 1);
      const lean = (t - 0.5) * 2;
      const bh = h * (0.62 + rnd(i) * 0.38) * (1 - Math.abs(lean) * 0.3);
      const bx = cx + lean * spread * 0.35;
      const tipX = bx + lean * spread * (0.32 + rnd(i + 50) * 0.34);
      const midX = bx + lean * spread * 0.22;
      const sway = (rnd(i + 90) - 0.5) * spread * 0.22;
      out.push(this.taper(`${name} blade ${i + 1}`,
        [[bx, baseY], [midX + sway * 0.3, baseY - bh * 0.38],
         [midX + sway, baseY - bh * 0.72], [tipX + sway, baseY - bh]],
        [0.021 * h + 0.0016, 0.014 * h + 0.0012, 0.006 * h + 0.0006, 0.001], i % 3 === 0 ? dark : color));
      // Scatter-brush style secondary blade: shorter, offset, varied.
      if (i % 3 === 0) out.push(this.taper(`${name} scatter blade ${i + 1}`,
        [[bx + spread * 0.06, baseY], [midX + sway * 0.6 + spread * 0.05, baseY - bh * 0.34],
         [tipX + sway * 0.8, baseY - bh * (0.55 + rnd(i + 130) * 0.25)]],
        [0.016 * h + 0.0012, 0.009 * h + 0.0008, 0.0009], i % 2 ? color : dark));
      // No seed-tip spikes: grass reads as grass, not flames.
    }
    return out;
  }
  /** Organic water reflection: stacked tapered horizontal streaks that
   * widen and break up downward, like a poster's sun/pillar reflection. */
  reflection(name: string, cx: number, y: number, w: number, color: string, rows = 7, seed = 1): VectorPath[] {
    const out: VectorPath[] = [];
    const rnd = (i: number) => { const x = Math.sin(seed * 57.3 + i * 12.9898) * 43758.5453; return x - Math.floor(x); };
    for (let i = 0; i < rows; i++) {
      const t = i / Math.max(1, rows - 1);
      const ry = y + t * 0.13;
      const rw = w * (0.2 + t * 0.44) * (0.55 + rnd(i) * 0.45);
      const off = (rnd(i + 30) - 0.5) * w * 0.55;
      const segs = 2 + (i % 2);
      for (let j = 0; j < segs; j++) {
        const a = cx + off - rw + (2 * rw * j) / segs + rw * 0.06;
        const b = cx + off - rw + (2 * rw * (j + 1)) / segs - rw * (0.1 + rnd(i * 7 + j) * 0.14);
        if (b > a) out.push({ ...this.taper(`${name} streak ${i + 1}.${j + 1}`,
          [[a, ry], [(a + b) / 2, ry], [b, ry]],
          [0.0004, 0.0042 - t * 0.0014, 0.0004], color), appearance: { opacity: 0.72 } });
      }
    }
    return out;
  }
  roundTree(name: string, cx: number, baseY: number, h: number, dark: string, light: string): VectorPath[] {
    const w = (h * this.H) / this.W;
    return [
      this.taper(`${name} stem`, [[cx, baseY], [cx + w * 0.01, baseY - h * 0.3], [cx, baseY - h * 0.55]], [0.09 * h, 0.055 * h, 0.03 * h], '#7a5638'),
      this.ellipse(`${name} canopy`, cx, baseY - h * 0.78, h * 0.34 * (this.H / this.S), h * 0.3 * (this.H / this.S), light),
      this.ellipse(`${name} canopy shade`, cx + w * 0.14, baseY - h * 0.68, h * 0.2 * (this.H / this.S), h * 0.17 * (this.H / this.S), dark),
    ];
  }
  /** Standing person — single ownership: drawingPeople.drawPerson. */
  person(name: string, cx: number, baseY: number, h: number, skin: string, clothes: string, dark: string): VectorPath[] {
    return drawPerson(this, cx, baseY, h, { name, skinTone: skin, topColor: clothes, bottomColor: dark, hairColor: dark, shadow: false });
  }
  grass(name: string, y: number, color: string, seed: number): VectorPath[] {
    const out: VectorPath[] = [];
    for (let i = 0; i < 10; i++) {
      const x = ((i * 37 + seed * 13) % 100) / 100;
      const h = 0.02 + ((i * 7 + seed) % 5) * 0.008;
      const lean = (((i * 11 + seed) % 5) - 2) * 0.004;
      out.push(this.taper(`${name} blade ${i}`, [[x, y], [x + lean * 0.5, y - h * 0.55], [x + lean, y - h]], [0.011, 0.007, 0.0015], color));
    }
    return out;
  }
  leaf(name: string, cx: number, cy: number, size: number, fill: string, flip = 1): VectorPath[] {
    const u = (v: number) => (v * size * this.S) / this.W;
    const v = (t: number) => (t * size * this.S) / this.H;
    return [
      this.blob(name, [
        [cx - u(0.7) * flip, cy + v(0.7)], [cx - u(0.75) * flip, cy - v(0.25)],
        [cx - u(0.1) * flip, cy - v(0.85)], [cx + u(0.75) * flip, cy - v(0.75)],
        [cx + u(0.7) * flip, cy + v(0.2)], [cx + u(0.1) * flip, cy + v(0.75)],
      ], fill),
      this.line(`${name} vein`, [[cx - u(0.62) * flip, cy + v(0.62)], [cx, cy], [cx + u(0.62) * flip, cy - v(0.62)]], '#ffffff', Math.max(0.005, size * 0.09)),
    ];
  }
}

/** Hero object painter: draws centred at (cx, baseY), height h (fraction of frame height). */
export type HeroFn = (d: D, cx: number, baseY: number, h: number, variant: number) => VectorPath[];
