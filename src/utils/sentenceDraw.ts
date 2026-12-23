import type { EntranceAnimation, LoopAnimation } from '../types/studio';
import type { VectorPath } from './vectorForge';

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
  blob(name: string, pts: Pt[], fill: string, stroke = 'none', width = 0): VectorPath {
    const n = pts.length;
    const nodes = pts.map((p, i) => {
      const prev = pts[(i - 1 + n) % n], next = pts[(i + 1) % n];
      const dx = (next[0] - prev[0]) / 6, dy = (next[1] - prev[1]) / 6;
      return {
        ...this.node(p),
        in: [this.px(p[0] - dx), this.py(p[1] - dy)] as [number, number],
        out: [this.px(p[0] + dx), this.py(p[1] + dy)] as [number, number],
      };
    });
    return { name, nodes, closed: true, fill, stroke, width: width * this.S };
  }
  /** Pen path from anchors — generation uses real bezier points, not
   * stacked primitives. Smooth anchor handles follow neighbour direction
   * scaled by `handle` (default 1/6 of neighbour span, Illustrator-like). */
  pen(name: string, anchors: Anchor[], fill: string, stroke = 'none', width = 0, closed = true): VectorPath {
    const n = anchors.length;
    const nodes = anchors.map((a, i) => {
      const base = this.node(a.p);
      if (a.corner && !a.hin && !a.hout) return base;
      const prev = anchors[closed ? (i - 1 + n) % n : Math.max(0, i - 1)].p;
      const next = anchors[closed ? (i + 1) % n : Math.min(n - 1, i + 1)].p;
      const k = a.handle ?? 1 / 6;
      const dx = (next[0] - prev[0]) * k, dy = (next[1] - prev[1]) * k;
      return {
        ...base,
        in: a.hin ? [this.px(a.hin[0]), this.py(a.hin[1])] as [number, number]
          : [this.px(a.p[0] - dx), this.py(a.p[1] - dy)] as [number, number],
        out: a.hout ? [this.px(a.hout[0]), this.py(a.hout[1])] as [number, number]
          : [this.px(a.p[0] + dx), this.py(a.p[1] + dy)] as [number, number],
      };
    });
    return { name, nodes, closed, fill, stroke, width: width * this.S };
  }
  /** Variable-width stroke outline along a spine (limbs, stems, ribbons):
   * width tapers per spine point — Illustrator width-tool equivalent. */
  taper(name: string, spine: Pt[], widths: number[], fill: string): VectorPath {
    const left: Pt[] = [], right: Pt[] = [];
    spine.forEach((p, i) => {
      const a = spine[Math.max(0, i - 1)], b = spine[Math.min(spine.length - 1, i + 1)];
      const dx = (b[0] - a[0]) * this.W, dy = (b[1] - a[1]) * this.H;
      const len = Math.hypot(dx, dy) || 1;
      const w = (widths[i] ?? widths[widths.length - 1]) * this.S;
      left.push([p[0] - ((dy / len) * w) / this.W, p[1] + ((dx / len) * w) / this.H]);
      right.push([p[0] + ((dy / len) * w) / this.W, p[1] - ((dx / len) * w) / this.H]);
    });
    return this.pen(name, [...left, ...right.reverse()].map((p) => ({ p })), fill);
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
    const u = (v: number) => (v * s * this.S) / this.W;
    const v = (t: number) => (t * s * this.S) / this.H;
    return this.blob(name, [
      [cx - u(0.13), cy + v(0.03)], [cx - u(0.145), cy - v(0.015)], [cx - u(0.08), cy - v(0.05)],
      [cx - u(0.03), cy - v(0.082)], [cx + u(0.04), cy - v(0.078)], [cx + u(0.09), cy - v(0.045)],
      [cx + u(0.14), cy - v(0.01)], [cx + u(0.125), cy + v(0.03)], [cx + u(0.04), cy + v(0.045)],
      [cx - u(0.055), cy + v(0.045)],
    ], fill);
  }
  birds(name: string, cx: number, cy: number, s: number, color: string): VectorPath[] {
    return [0, 1, 2].map((i) => {
      const bx = cx + ((i * 0.09 - 0.03) * s * this.S) / this.W;
      const by = cy + (((i % 2) * 0.04) * s * this.S) / this.H;
      const w = (0.03 * s * this.S) / this.W, h = (0.018 * s * this.S) / this.H;
      return this.line(`${name} ${i + 1}`, [[bx - w, by], [bx, by - h], [bx + w, by]], color, 0.007 * s);
    });
  }
  pine(name: string, cx: number, baseY: number, h: number, dark: string, light: string): VectorPath[] {
    const w = (h * 0.36 * this.H) / this.W;
    const tier = (label: string, topY: number, botY: number, half: number, fill: string) => {
      const pts: Pt[] = [[cx, topY]];
      const steps = 5;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        pts.push([cx + half * t, topY + (botY - topY) * t]);
        if (i < steps) pts.push([cx + half * (t - 0.09), topY + (botY - topY) * (t + 0.1)]);
      }
      pts.push([cx + half * 0.55, botY - h * 0.015], [cx, botY - h * 0.045], [cx - half * 0.55, botY - h * 0.015]);
      for (let i = steps; i >= 1; i--) {
        const t = i / steps;
        pts.push([cx - half * t, topY + (botY - topY) * t]);
        if (i > 1) pts.push([cx - half * (t - 0.09), topY + (botY - topY) * (t - 0.02)]);
      }
      return this.poly(label, pts, fill);
    };
    return [
      this.poly(`${name} trunk`, [[cx - w * 0.09, baseY], [cx - w * 0.045, baseY - h * 0.2], [cx + w * 0.045, baseY - h * 0.2], [cx + w * 0.11, baseY]], '#5d4030'),
      tier(`${name} tier low`, baseY - h * 0.58, baseY - h * 0.1, w, dark),
      tier(`${name} tier mid shade`, baseY - h * 0.8, baseY - h * 0.36, w * 0.8, dark),
      tier(`${name} tier top`, baseY - h, baseY - h * 0.6, w * 0.56, light),
      this.poly(`${name} tier light facet`, [[cx, baseY - h], [cx + w * 0.56, baseY - h * 0.6], [cx + w * 0.18, baseY - h * 0.62], [cx, baseY - h * 0.78]], light),
    ];
  }
  roundTree(name: string, cx: number, baseY: number, h: number, dark: string, light: string): VectorPath[] {
    const w = (h * this.H) / this.W;
    return [
      this.poly(`${name} trunk`, [[cx - w * 0.05, baseY], [cx - w * 0.02, baseY - h * 0.52], [cx + w * 0.03, baseY - h * 0.52], [cx + w * 0.07, baseY]], '#7a5638'),
      this.ellipse(`${name} canopy`, cx, baseY - h * 0.78, h * 0.34 * (this.H / this.S), h * 0.3 * (this.H / this.S), light),
      this.ellipse(`${name} canopy shade`, cx + w * 0.14, baseY - h * 0.68, h * 0.2 * (this.H / this.S), h * 0.17 * (this.H / this.S), dark),
    ];
  }
  /** Standing person; h as fraction of frame height. */
  person(name: string, cx: number, baseY: number, h: number, skin: string, clothes: string, dark: string): VectorPath[] {
    const w = (h * this.H) / this.W;
    const headR = h * 0.105 * (this.H / this.S);
    const limb = (label: string, pts: Pt[], fill: string) => this.blob(label, pts, fill);
    return [
      limb(`${name} leg left`, [[cx - w * 0.13, baseY - h * 0.02], [cx - w * 0.15, baseY - h * 0.34], [cx - w * 0.03, baseY - h * 0.36], [cx - w * 0.01, baseY - h * 0.02]], dark),
      limb(`${name} leg right`, [[cx + w * 0.02, baseY - h * 0.02], [cx + w * 0.05, baseY - h * 0.36], [cx + w * 0.16, baseY - h * 0.34], [cx + w * 0.15, baseY - h * 0.02]], dark),
      limb(`${name} arm left`, [[cx - w * 0.2, baseY - h * 0.42], [cx - w * 0.24, baseY - h * 0.68], [cx - w * 0.12, baseY - h * 0.72], [cx - w * 0.08, baseY - h * 0.46]], clothes),
      limb(`${name} arm right`, [[cx + w * 0.09, baseY - h * 0.46], [cx + w * 0.13, baseY - h * 0.72], [cx + w * 0.25, baseY - h * 0.68], [cx + w * 0.21, baseY - h * 0.42]], clothes),
      this.blob(`${name} body`, [
        [cx - w * 0.16, baseY - h * 0.3], [cx - w * 0.15, baseY - h * 0.58], [cx - w * 0.1, baseY - h * 0.76],
        [cx + w * 0.1, baseY - h * 0.76], [cx + w * 0.15, baseY - h * 0.58], [cx + w * 0.16, baseY - h * 0.3],
      ], clothes),
      this.ellipse(`${name} head`, cx, baseY - h + h * 0.11, headR, headR * 1.08, skin),
      this.blob(`${name} hair`, [
        [cx - w * 0.11, baseY - h + h * 0.1], [cx - w * 0.1, baseY - h - h * 0.01],
        [cx, baseY - h - h * 0.04], [cx + w * 0.1, baseY - h - h * 0.01],
        [cx + w * 0.11, baseY - h + h * 0.1], [cx + w * 0.045, baseY - h + h * 0.04],
        [cx - w * 0.045, baseY - h + h * 0.04],
      ], dark),
    ];
  }
  grass(name: string, y: number, color: string, seed: number): VectorPath[] {
    const out: VectorPath[] = [];
    for (let i = 0; i < 10; i++) {
      const x = ((i * 37 + seed * 13) % 100) / 100;
      const h = 0.02 + ((i * 7 + seed) % 5) * 0.008;
      const lean = (((i * 11 + seed) % 5) - 2) * 0.004;
      out.push(this.poly(`${name} blade ${i}`, [[x - 0.006, y], [x + lean, y - h], [x + 0.006, y]], color));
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
