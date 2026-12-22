import type { VectorPath } from './vectorForge';
import type { D, HeroFn, Pt } from './sentenceDraw';

/**
 * Sentence heroes, set B: science, technology, health, education, transport.
 *
 * Every hero is drawn in local units where v runs 0 (base) to 1 (top) and
 * u is horizontal distance measured in the same physical unit as height,
 * so proportions survive both 16:9 and 9:16. Wide heroes (train, plane,
 * school...) shrink uniformly when the frame is vertical instead of
 * spilling off the edges. Flat cel-shaded planes only: a main plane, a
 * shade plane, a light plane and one or two accents per object.
 * Variant 0/1/2 changes real structure (boosters vs landing legs, desktop
 * vs laptop vs dual screen, side vs front train...), never just colour.
 */

type LP = [number, number];

interface Geo {
  poly(name: string, pts: LP[], fill: string): VectorPath;
  blob(name: string, pts: LP[], fill: string): VectorPath;
  ellipse(name: string, u: number, v: number, ru: number, rv: number, fill: string): VectorPath;
  circle(name: string, u: number, v: number, r: number, fill: string): VectorPath;
  /** u = left edge, v = bottom edge, all in local units. */
  rect(name: string, u: number, v: number, w: number, hgt: number, r: number, fill: string): VectorPath;
  line(name: string, pts: LP[], stroke: string, width: number): VectorPath;
  sparkle(name: string, u: number, v: number, r: number, fill: string): VectorPath;
}

function geo(d: D, cx: number, baseY: number, h: number, widthUnits: number): Geo {
  const wUnit = (h * d.H) / d.W; // x-fraction equal in size to height h
  const avail = Math.max(0.2, 2 * Math.min(cx, 1 - cx) - 0.04);
  const scale = Math.min(1, avail / (widthUnits * wUnit));
  const eh = h * scale; // effective height, fraction of frame height
  const ew = wUnit * scale; // x-fraction per local unit
  const X = (u: number) => cx + u * ew;
  const Y = (v: number) => baseY - v * eh;
  const pt = ([u, v]: LP): Pt => [X(u), Y(v)];
  const rad = (r: number) => (r * eh * d.H) / d.S; // local radius -> short-side fraction
  return {
    poly: (name, pts, fill) => d.poly(name, pts.map(pt), fill),
    blob: (name, pts, fill) => d.blob(name, pts.map(pt), fill),
    ellipse: (name, u, v, ru, rv, fill) => d.ellipse(name, X(u), Y(v), rad(ru), rad(rv), fill),
    circle: (name, u, v, r, fill) => d.ellipse(name, X(u), Y(v), rad(r), rad(r), fill),
    rect: (name, u, v, w, hgt, r, fill) =>
      d.rect(name, X(u), Y(v + hgt), w * ew, hgt * eh, r * ew, fill),
    line: (name, pts, stroke, width) => d.line(name, pts.map(pt), stroke, rad(width)),
    sparkle: (name, u, v, r, fill) => d.sparkle(name, X(u), Y(v), rad(r), fill),
  };
}

const v3 = (variant: number) => ((Math.round(variant) % 3) + 3) % 3;

/** Arc of an ellipse in local units, angles in radians. */
function arc(u: number, v: number, ru: number, rv: number, a0: number, a1: number, n = 14): LP[] {
  const pts: LP[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([u + Math.cos(a) * ru, v + Math.sin(a) * rv]);
  }
  return pts;
}

/** Toothed gear outline centred at (u, v). */
function gearPts(u: number, v: number, r: number, teeth = 8): LP[] {
  const pts: LP[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const step = (Math.PI * 2) / teeth;
    const seq: [number, number][] = [[0, 0.78], [0.18, 0.78], [0.3, 1], [0.55, 1], [0.68, 0.78]];
    for (const [f, rr] of seq) pts.push([u + Math.cos(a + step * f) * r * rr, v + Math.sin(a + step * f) * r * rr]);
  }
  return pts;
}

/** Plus / cross outline, half-size s, half-thickness t. */
function crossPts(u: number, v: number, s: number, t: number): LP[] {
  return [
    [u - t, v + s], [u + t, v + s], [u + t, v + t], [u + s, v + t], [u + s, v - t], [u + t, v - t],
    [u + t, v - s], [u - t, v - s], [u - t, v - t], [u - s, v - t], [u - s, v + t], [u - t, v + t],
  ];
}

/** Heart outline, half-width s, centred at (u, v). */
function heartPts(u: number, v: number, s: number): LP[] {
  const pts: LP[] = [];
  for (let i = 0; i < 32; i++) {
    const t = (i / 32) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([u + (x / 16) * s, v + ((y + 2.5) / 15) * s]);
  }
  return pts;
}

/** Two-tone capsule (medicine) at angle, total length len, radius r. */
function capsule(g: Geo, name: string, u: number, v: number, ang: number, len: number, r: number,
  c1: string, c2: string): VectorPath[] {
  const dir: LP = [Math.cos(ang), Math.sin(ang)];
  const perp: LP = [-dir[1], dir[0]];
  const a = Math.max(0, len / 2 - r);
  const half = (sign: number): LP[] => {
    const pts: LP[] = [[u + perp[0] * r, v + perp[1] * r]];
    for (let i = 0; i <= 8; i++) {
      const t = Math.PI / 2 - (i / 8) * Math.PI; // +perp -> dir -> -perp
      const cu = u + dir[0] * a * sign, cv = v + dir[1] * a * sign;
      pts.push([
        cu + (dir[0] * Math.cos(t) * sign + perp[0] * Math.sin(t)) * r,
        cv + (dir[1] * Math.cos(t) * sign + perp[1] * Math.sin(t)) * r,
      ]);
    }
    pts.push([u - perp[0] * r, v - perp[1] * r]);
    return pts;
  };
  return [g.poly(`${name} half A`, half(1), c1), g.poly(`${name} half B`, half(-1), c2)];
}

const INK = '#263238';
const PAPER = '#f7f3e8';

/* ---------------------------------- rocket --------------------------------- */

const rocket: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, v === 1 ? 1.0 : 0.92);
  const out: VectorPath[] = [];
  const flameTop = v === 2 ? 0.2 : 0.3;
  out.push(g.blob('Rocket flame outer', [[0, 0.01], [-0.14, flameTop * 0.55], [-0.08, flameTop], [0.08, flameTop], [0.14, flameTop * 0.55]], '#f07f2e'));
  out.push(g.blob('Rocket flame inner', [[0, 0.07], [-0.07, flameTop * 0.6], [-0.04, flameTop], [0.04, flameTop], [0.07, flameTop * 0.6]], '#ffd23f'));

  if (v === 0) {
    out.push(g.poly('Rocket fin left', [[-0.17, 0.3], [-0.4, 0.16], [-0.4, 0.44], [-0.17, 0.56]], '#d64541'));
    out.push(g.poly('Rocket fin right', [[0.17, 0.3], [0.4, 0.16], [0.4, 0.44], [0.17, 0.56]], '#b23531'));
    out.push(g.poly('Rocket fin left shade', [[-0.4, 0.16], [-0.31, 0.2], [-0.31, 0.46], [-0.4, 0.44]], '#b23531'));
  } else if (v === 1) {
    for (const s of [-1, 1]) {
      out.push(g.blob(`Rocket booster flame ${s}`, [[s * 0.33, 0.06], [s * 0.26, 0.2], [s * 0.4, 0.2]], '#f07f2e'));
      out.push(g.rect(`Rocket booster ${s}`, s * 0.33 - 0.085, 0.2, 0.17, 0.42, 0.05, s < 0 ? '#e8eef2' : '#c9d6de'));
      out.push(g.poly(`Rocket booster nose ${s}`, [[s * 0.33 - 0.085, 0.6], [s * 0.33, 0.76], [s * 0.33 + 0.085, 0.6]], '#d64541'));
      out.push(g.line(`Rocket booster strut ${s}`, [[s * 0.18, 0.48], [s * 0.27, 0.48]], INK, 0.03));
    }
  } else {
    for (const s of [-1, 1]) {
      out.push(g.line(`Rocket landing leg ${s}`, [[s * 0.16, 0.34], [s * 0.4, 0.04]], '#546e7a', 0.045));
      out.push(g.rect(`Rocket foot pad ${s}`, s * 0.4 - 0.09, 0.0, 0.18, 0.045, 0.02, INK));
    }
  }

  const bodyBase = v === 2 ? 0.2 : 0.3;
  out.push(g.blob('Rocket body', [
    [-0.19, bodyBase], [-0.205, 0.6], [-0.14, 0.83], [0, 1.0], [0.14, 0.83], [0.205, 0.6], [0.19, bodyBase],
  ], '#f2f5f7'));
  out.push(g.blob('Rocket body shade', [
    [0.06, bodyBase], [0.07, 0.8], [0.14, 0.83], [0.205, 0.6], [0.19, bodyBase],
  ], '#c9d6de'));
  out.push(g.blob('Rocket nose cone', [[-0.145, 0.815], [0, 1.0], [0.145, 0.815], [0.06, 0.765], [-0.06, 0.765]], '#d64541'));
  out.push(g.poly('Rocket band', [[-0.2, bodyBase + 0.05], [0.2, bodyBase + 0.05], [0.205, bodyBase + 0.13], [-0.205, bodyBase + 0.13]], '#1f8a8c'));
  out.push(g.poly('Rocket nozzle', [[-0.09, bodyBase + 0.02], [0.09, bodyBase + 0.02], [0.12, bodyBase - 0.05], [-0.12, bodyBase - 0.05]], INK));

  if (v === 2) {
    [0.72, 0.57, 0.42].forEach((wy, i) => {
      out.push(g.circle(`Rocket porthole rim ${i}`, 0, wy, 0.062, '#1f8a8c'));
      out.push(g.circle(`Rocket porthole glass ${i}`, 0, wy, 0.045, '#aee3f5'));
    });
    out.push(g.rect('Rocket cargo door', -0.15, 0.24, 0.1, 0.16, 0.02, '#dbe6ec'));
  } else {
    out.push(g.circle('Rocket window rim', 0, 0.64, 0.1, '#1f8a8c'));
    out.push(g.circle('Rocket window glass', 0, 0.64, 0.075, '#aee3f5'));
    out.push(g.circle('Rocket window shine', -0.03, 0.675, 0.026, '#ffffff'));
    out.push(g.circle('Rocket rivet left', -0.12, bodyBase + 0.09, 0.018, PAPER));
    out.push(g.circle('Rocket rivet right', 0.12, bodyBase + 0.09, 0.018, PAPER));
  }
  return out;
};

/* ---------------------------------- planet --------------------------------- */

const planet: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, v === 0 ? 1.62 : 1.3);
  const out: VectorPath[] = [];
  const cy = 0.5, r = 0.42;

  if (v === 0) {
    out.push(g.ellipse('Planet ring back', 0, cy - 0.03, 0.8, 0.17, '#c98f3d'));
    out.push(g.ellipse('Planet ring back inner', 0, cy - 0.03, 0.66, 0.125, '#e3b45e'));
  }
  if (v === 1) {
    out.push(g.line('Planet orbit path', arc(0, cy, 0.62, 0.5, -0.4, 2.4, 24), '#8fb8c9', 0.014));
  }

  const base = v === 0 ? '#e8b04b' : v === 1 ? '#3d9db5' : '#d9905a';
  const shade = v === 0 ? '#cf8f33' : v === 1 ? '#2b7d94' : '#bd7440';
  out.push(g.circle('Planet body', 0, cy, r, base));
  out.push(g.blob('Planet shade crescent', [
    ...arc(0, cy, r, r, -1.25, 1.25, 12),
    [0.16, cy + 0.3], [0.2, cy], [0.16, cy - 0.3],
  ], shade));

  if (v === 1) {
    // Continents, ice cap and craters on a living blue-green world.
    out.push(g.blob('Planet continent west', [[-0.3, 0.62], [-0.16, 0.74], [-0.05, 0.66], [-0.1, 0.52], [-0.24, 0.46], [-0.33, 0.54]], '#58a65c'));
    out.push(g.blob('Planet continent east', [[0.08, 0.4], [0.24, 0.46], [0.3, 0.34], [0.18, 0.24], [0.06, 0.3]], '#47894e'));
    out.push(g.blob('Planet ice cap', [[-0.2, 0.85], [-0.08, 0.92], [0.1, 0.9], [0.18, 0.82], [0.02, 0.78], [-0.14, 0.79]], '#ffffff'));
    out.push(g.circle('Planet moon', 0.52, 0.88, 0.11, '#d9dee2'));
    out.push(g.circle('Planet moon crater', 0.49, 0.9, 0.032, '#aeb8bf'));
    out.push(g.circle('Planet moon crater small', 0.56, 0.84, 0.022, '#aeb8bf'));
  } else {
    // Latitude bands that stay inside the disc, plus a storm spot.
    const band = (name: string, vy: number, thick: number, color: string) => {
      const dy = vy - cy;
      const half = Math.sqrt(Math.max(0.001, r * r - dy * dy)) * 0.985;
      const pts: LP[] = [];
      for (let i = 0; i <= 8; i++) pts.push([-half + (2 * half * i) / 8, vy + thick / 2 + Math.sin((i / 8) * Math.PI) * 0.012]);
      for (let i = 8; i >= 0; i--) pts.push([-half + (2 * half * i) / 8, vy - thick / 2 + Math.sin((i / 8) * Math.PI) * 0.012]);
      out.push(g.poly(name, pts, color));
    };
    if (v === 0) {
      band('Planet band north', 0.72, 0.09, '#f2d492');
      band('Planet band equator', 0.55, 0.1, '#d98e3a');
      band('Planet band south', 0.34, 0.08, '#f2d492');
      out.push(g.ellipse('Planet storm spot', -0.16, 0.42, 0.09, 0.05, '#c96f2e'));
    } else {
      band('Planet band polar', 0.82, 0.08, '#eec39a');
      band('Planet band north', 0.68, 0.1, '#b96a38');
      band('Planet band equator', 0.52, 0.11, '#f0d0a4');
      band('Planet band south', 0.35, 0.1, '#b96a38');
      band('Planet band deep south', 0.2, 0.07, '#eec39a');
      out.push(g.ellipse('Planet great spot', 0.15, 0.4, 0.13, 0.075, '#c1442e'));
      out.push(g.ellipse('Planet great spot core', 0.15, 0.4, 0.08, 0.045, '#d96a4a'));
      out.push(g.circle('Planet companion moon', -0.54, 0.82, 0.075, '#d9dee2'));
      out.push(g.circle('Planet companion crater', -0.56, 0.84, 0.02, '#aeb8bf'));
    }
  }

  if (v === 0) {
    // Front half of the ring, drawn over the disc.
    const outer = arc(0, cy - 0.03, 0.8, 0.17, Math.PI, Math.PI * 2, 18);
    const inner = arc(0, cy - 0.03, 0.6, 0.11, Math.PI * 2, Math.PI, 18);
    out.push(g.poly('Planet ring front', [...outer, ...inner], '#e3b45e'));
    const outer2 = arc(0, cy - 0.03, 0.7, 0.14, Math.PI * 1.08, Math.PI * 1.92, 16);
    const inner2 = arc(0, cy - 0.03, 0.63, 0.12, Math.PI * 1.92, Math.PI * 1.08, 16);
    out.push(g.poly('Planet ring front stripe', [...outer2, ...inner2], '#c98f3d'));
  }
  out.push(g.sparkle('Planet sparkle one', -0.58, 0.9, 0.045, '#ffd23f'));
  out.push(g.sparkle('Planet sparkle two', 0.62, 0.16, 0.035, '#ffffff'));
  return out;
};

/* -------------------------------- telescope -------------------------------- */

const telescope: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, 1.3);
  const out: VectorPath[] = [];
  const tube = '#2a7f8f', tubeShade = '#1d5f6d', brass = '#e0a93e';

  if (v === 1) {
    // Dobsonian: steep tube in a rocker box on a ground board.
    out.push(g.rect('Telescope ground board', -0.42, 0.0, 0.84, 0.06, 0.02, '#6b4a35'));
    out.push(g.poly('Telescope rocker box', [[-0.34, 0.06], [0.34, 0.06], [0.3, 0.42], [-0.3, 0.42]], '#8a5a3b'));
    out.push(g.poly('Telescope rocker shade', [[0.08, 0.06], [0.34, 0.06], [0.3, 0.42], [0.08, 0.42]], '#6f452b'));
    out.push(g.circle('Telescope side bearing', 0, 0.42, 0.13, brass));
    out.push(g.circle('Telescope bearing hub', 0, 0.42, 0.05, INK));
    out.push(g.poly('Telescope tube', [[-0.13, 0.34], [0.13, 0.34], [0.3, 0.94], [0.05, 1.0]], tube));
    out.push(g.poly('Telescope tube shade', [[0.02, 0.34], [0.13, 0.34], [0.3, 0.94], [0.19, 0.97]], tubeShade));
    out.push(g.poly('Telescope objective rim', [[0.02, 0.94], [0.31, 0.88], [0.33, 0.93], [0.05, 0.99]], INK));
    out.push(g.poly('Telescope focuser', [[-0.16, 0.3], [-0.05, 0.27], [-0.02, 0.36], [-0.13, 0.39]], INK));
    out.push(g.circle('Telescope eyepiece', -0.15, 0.3, 0.04, brass));
    out.push(g.poly('Telescope finder', [[0.1, 0.78], [0.16, 0.76], [0.26, 0.98], [0.2, 1.0]], brass));
  } else {
    // Angled refractor on tripod (v0) or equatorial pier with counterweight (v2).
    if (v === 0) {
      out.push(g.line('Telescope leg left', [[-0.02, 0.52], [-0.44, 0.03]], '#546e7a', 0.045));
      out.push(g.line('Telescope leg right', [[0.02, 0.52], [0.44, 0.03]], '#43565f', 0.045));
      out.push(g.line('Telescope leg centre', [[0, 0.52], [0.02, 0.03]], '#607d8b', 0.04));
      out.push(g.rect('Telescope foot left', -0.52, 0.0, 0.16, 0.04, 0.015, INK));
      out.push(g.rect('Telescope foot right', 0.36, 0.0, 0.16, 0.04, 0.015, INK));
      out.push(g.line('Telescope spreader', [[-0.28, 0.24], [0.3, 0.24]], brass, 0.02));
    } else {
      out.push(g.poly('Telescope pier', [[-0.09, 0.06], [0.09, 0.06], [0.06, 0.5], [-0.06, 0.5]], '#546e7a'));
      out.push(g.rect('Telescope pier base', -0.3, 0.0, 0.6, 0.07, 0.02, INK));
      out.push(g.line('Telescope counterweight shaft', [[0, 0.56], [-0.34, 0.24]], INK, 0.028));
      out.push(g.circle('Telescope counterweight one', -0.27, 0.31, 0.075, '#37474f'));
      out.push(g.circle('Telescope counterweight two', -0.34, 0.24, 0.06, '#263238'));
    }
    out.push(g.circle('Telescope mount head', 0, 0.55, 0.085, brass));
    out.push(g.circle('Telescope mount hub', 0, 0.55, 0.04, INK));
    // Main tube: axis from (-0.3, 0.6) to (0.44, 0.94).
    out.push(g.poly('Telescope tube', [[-0.335, 0.545], [-0.265, 0.655], [0.475, 0.995], [0.405, 0.885]], tube));
    out.push(g.poly('Telescope tube shade', [[-0.335, 0.545], [-0.3, 0.6], [0.44, 0.94], [0.405, 0.885]], tubeShade));
    out.push(g.poly('Telescope tube ring one', [[-0.06, 0.695], [0.01, 0.805], [0.07, 0.775], [0.0, 0.665]], brass));
    out.push(g.poly('Telescope tube ring two', [[0.24, 0.835], [0.31, 0.945], [0.37, 0.915], [0.3, 0.805]], brass));
    out.push(g.poly('Telescope objective rim', [[0.4, 0.875], [0.48, 1.005], [0.55, 0.97], [0.47, 0.84]], INK));
    out.push(g.poly('Telescope objective lens', [[0.47, 0.885], [0.515, 0.975], [0.545, 0.955], [0.5, 0.865]], '#aee3f5'));
    out.push(g.poly('Telescope finder scope', [[-0.16, 0.76], [-0.12, 0.82], [0.2, 0.985], [0.16, 0.925]], brass));
    if (v === 2) {
      out.push(g.rect('Telescope camera body', -0.52, 0.5, 0.18, 0.15, 0.02, INK));
      out.push(g.circle('Telescope camera dial', -0.43, 0.575, 0.035, '#d64541'));
      out.push(g.poly('Telescope camera adapter', [[-0.36, 0.56], [-0.3, 0.6], [-0.34, 0.65], [-0.4, 0.61]], '#546e7a'));
    } else {
      out.push(g.poly('Telescope eyepiece', [[-0.42, 0.5], [-0.36, 0.6], [-0.3, 0.57], [-0.36, 0.47]], INK));
      out.push(g.circle('Telescope eyepiece cup', -0.42, 0.5, 0.04, brass));
    }
  }
  out.push(g.sparkle('Telescope star one', 0.58, 0.92, 0.04, '#ffd23f'));
  out.push(g.sparkle('Telescope star two', -0.56, 0.86, 0.03, '#ffffff'));
  return out;
};

/* -------------------------------- microscope ------------------------------- */

const microscope: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, v === 2 ? 1.15 : 0.95);
  const out: VectorPath[] = [];
  const body = '#37474f', accent = '#1f8a8c';

  out.push(g.rect('Microscope base', -0.4, 0.0, 0.8, 0.09, 0.03, body));
  out.push(g.rect('Microscope base plate', -0.34, 0.09, 0.68, 0.035, 0.015, '#546e7a'));
  // Curved arm rising on the right.
  out.push(g.blob('Microscope arm', [
    [0.16, 0.1], [0.34, 0.1], [0.36, 0.45], [0.3, 0.78], [0.16, 0.86], [0.1, 0.72], [0.16, 0.45],
  ], body));
  out.push(g.circle('Microscope focus knob', 0.3, 0.34, 0.065, accent));
  out.push(g.circle('Microscope focus hub', 0.3, 0.34, 0.028, INK));
  // Stage, slide and specimen.
  out.push(g.rect('Microscope stage', -0.38, 0.4, 0.62, 0.05, 0.015, INK));
  out.push(g.rect('Microscope slide', -0.3, 0.45, 0.42, 0.028, 0.008, '#cfeef7'));
  out.push(g.circle('Microscope specimen', -0.08, 0.464, 0.032, '#d64541'));
  out.push(g.poly('Microscope condenser', [[-0.16, 0.4], [0.0, 0.4], [-0.03, 0.3], [-0.13, 0.3]], '#546e7a'));
  out.push(g.circle('Microscope mirror', -0.08, 0.2, 0.075, '#ffe9a8'));
  out.push(g.line('Microscope mirror ring', arc(-0.08, 0.2, 0.075, 0.075, 0, Math.PI * 2, 20), '#e0a93e', 0.016));

  // Inclined tube from eyepiece (top left) to objective above the slide.
  out.push(g.poly('Microscope tube', [[-0.24, 0.9], [-0.1, 0.97], [0.04, 0.6], [-0.1, 0.53]], '#eceff1'));
  out.push(g.poly('Microscope tube shade', [[-0.05, 0.945], [-0.1, 0.97], [0.04, 0.6], [0.0, 0.58]], '#b0bec5'));
  out.push(g.ellipse('Microscope nosepiece', -0.03, 0.56, 0.11, 0.05, body));
  out.push(g.poly('Microscope objective', [[-0.13, 0.56], [-0.03, 0.56], [-0.05, 0.47], [-0.11, 0.47]], accent));
  out.push(g.poly('Microscope objective spare', [[0.02, 0.57], [0.09, 0.55], [0.1, 0.48], [0.04, 0.49]], '#546e7a'));

  if (v === 1) {
    // Binocular head: two eyepiece tubes branching from the top.
    out.push(g.poly('Microscope binocular left', [[-0.2, 0.88], [-0.34, 0.95], [-0.26, 0.99], [-0.13, 0.94]], body));
    out.push(g.poly('Microscope binocular right', [[-0.14, 0.9], [-0.1, 0.99], [-0.01, 0.97], [-0.05, 0.88]], body));
    out.push(g.circle('Microscope eyepiece left', -0.3, 0.97, 0.042, INK));
    out.push(g.circle('Microscope eyepiece right', -0.055, 0.98, 0.042, INK));
  } else {
    out.push(g.poly('Microscope eyepiece tube', [[-0.27, 0.88], [-0.2, 1.0], [-0.08, 0.98], [-0.15, 0.86]], body));
    out.push(g.ellipse('Microscope eyepiece cup', -0.14, 0.99, 0.055, 0.035, INK));
  }

  if (v === 2) {
    // Magnified cell bubble linked to the specimen, petri dish on the base.
    out.push(g.line('Microscope magnification link', [[-0.02, 0.48], [0.3, 0.72]], '#d64541', 0.014));
    out.push(g.circle('Microscope cell bubble', 0.42, 0.84, 0.17, '#fde8e8'));
    out.push(g.blob('Microscope cell body', [[0.34, 0.78], [0.36, 0.9], [0.48, 0.93], [0.53, 0.82], [0.45, 0.74]], '#f2a7a7'));
    out.push(g.circle('Microscope cell nucleus', 0.43, 0.84, 0.055, '#b23531'));
    out.push(g.line('Microscope bubble ring', arc(0.42, 0.84, 0.17, 0.17, 0, Math.PI * 2, 24), '#d64541', 0.016));
    out.push(g.ellipse('Microscope petri dish', -0.3, 0.16, 0.13, 0.045, '#cfeef7'));
    out.push(g.ellipse('Microscope petri culture', -0.3, 0.165, 0.09, 0.03, '#f2a7a7'));
  }
  return out;
};

/* ------------------------------------ dna ---------------------------------- */

const dna: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, v === 2 ? 1.15 : 0.95);
  const out: VectorPath[] = [];
  const teal = '#1f8a8c', orange = '#f07f2e', pink = '#e15a7a', blue = '#3d7bd9';
  const rungColors: [string, string][] = [[teal, orange], [pink, blue], [orange, teal], [blue, pink]];

  const strandPoint = (t: number, phase: number): LP => [0.27 * Math.sin(t * Math.PI * 3.2 + phase), 0.05 + t * 0.9];

  if (v === 2) {
    // Replication fork: one helix below, strands peeling apart above.
    const lower = (phase: number): LP[] => {
      const pts: LP[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = (i / 16) * 0.52;
        pts.push([0.26 * Math.sin(t * Math.PI * 3.4 + phase), 0.04 + t * 0.92]);
      }
      return pts;
    };
    out.push(g.line('DNA fork strand A', [...lower(0), [-0.3, 0.72], [-0.44, 0.94]], teal, 0.05));
    out.push(g.line('DNA fork strand B', [...lower(Math.PI), [0.3, 0.72], [0.44, 0.94]], orange, 0.05));
    out.push(g.line('DNA new strand A', [[-0.1, 0.55], [-0.24, 0.74], [-0.34, 0.94]], pink, 0.04));
    out.push(g.line('DNA new strand B', [[0.1, 0.55], [0.24, 0.74], [0.34, 0.94]], blue, 0.04));
    for (let i = 0; i < 5; i++) {
      const t = 0.06 + i * 0.1;
      const a = strandPoint(t * 0.95, 0), b = strandPoint(t * 0.95, Math.PI);
      const y = 0.04 + t * 0.92;
      const [c1, c2] = rungColors[i % 4];
      out.push(g.line(`DNA fork rung ${i}a`, [[a[0], y], [0, y]], c1, 0.035));
      out.push(g.line(`DNA fork rung ${i}b`, [[0, y], [b[0], y]], c2, 0.035));
    }
    out.push(g.circle('DNA fork tip A', -0.44, 0.95, 0.04, teal));
    out.push(g.circle('DNA fork tip B', 0.44, 0.95, 0.04, orange));
    out.push(g.sparkle('DNA fork sparkle', 0, 0.86, 0.05, '#ffd23f'));
    return out;
  }

  // Rungs first so the backbones sit on top of their ends.
  const rungCount = 8;
  for (let i = 0; i < rungCount; i++) {
    const t = 0.07 + (i / (rungCount - 1)) * 0.86;
    const a = strandPoint(t, 0), b = strandPoint(t, Math.PI);
    const [c1, c2] = rungColors[i % 4];
    const highlighted = v === 1 && i === 4;
    const wdt = highlighted ? 0.055 : 0.036;
    out.push(g.line(`DNA rung ${i}a`, [a, [0, a[1]]], highlighted ? '#d64541' : c1, wdt));
    out.push(g.line(`DNA rung ${i}b`, [[0, a[1]], b], highlighted ? '#ffd23f' : c2, wdt));
  }
  const backbone = (phase: number): LP[] => {
    const pts: LP[] = [];
    for (let i = 0; i <= 36; i++) pts.push(strandPoint(i / 36, phase));
    return pts;
  };
  out.push(g.line('DNA backbone A', backbone(0), teal, 0.052));
  out.push(g.line('DNA backbone B', backbone(Math.PI), orange, 0.052));
  out.push(g.circle('DNA end A top', ...strandPoint(1, 0), 0.042, teal));
  out.push(g.circle('DNA end B top', ...strandPoint(1, Math.PI), 0.042, orange));
  out.push(g.circle('DNA end A base', ...strandPoint(0, 0), 0.042, teal));
  out.push(g.circle('DNA end B base', ...strandPoint(0, Math.PI), 0.042, orange));

  if (v === 1) {
    // Magnifier over the highlighted (mutated) base pair.
    const t = 0.07 + (4 / 7) * 0.86;
    const [, my] = strandPoint(t, 0);
    out.push(g.line('DNA magnifier handle', [[0.2, my - 0.14], [0.42, my - 0.36]], '#6b4a35', 0.055));
    out.push(g.line('DNA magnifier ring', arc(0, my, 0.3, 0.17, 0, Math.PI * 2, 28), INK, 0.03));
    out.push(g.sparkle('DNA mutation sparkle', 0.34, my + 0.2, 0.045, '#ffd23f'));
  }
  return out;
};

/* --------------------------------- robot-ai -------------------------------- */

const robotAi: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, 1.15);
  const out: VectorPath[] = [];
  const shell = '#e8eef2', shade = '#b9c9d4', accent = '#1f8a8c', dark = '#263238';

  if (v === 2) {
    // Gear held overhead.
    out.push(g.poly('Robot gear', gearPts(0.34, 0.88, 0.12, 8), '#e0a93e'));
    out.push(g.circle('Robot gear hub', 0.34, 0.88, 0.045, '#f7f3e8'));
  }
  if (v === 1) {
    out.push(g.line('Robot dish mast', [[0, 0.92], [0, 0.97]], dark, 0.03));
    out.push(g.blob('Robot dish', [[-0.16, 0.98], [0.16, 0.98], [0.08, 0.91], [-0.08, 0.91]], accent));
  } else {
    out.push(g.line('Robot antenna', [[0, 0.92], [0, 0.96]], dark, 0.028));
    out.push(g.circle('Robot antenna ball', 0, 0.955, 0.042, '#d64541'));
  }

  // Arms behind the body.
  if (v === 2) {
    out.push(g.line('Robot arm raised', [[0.24, 0.58], [0.42, 0.74], [0.36, 0.84]], shade, 0.09));
    out.push(g.line('Robot arm waving', [[-0.24, 0.58], [-0.44, 0.68], [-0.48, 0.82]], shade, 0.09));
    out.push(g.circle('Robot hand raised', 0.35, 0.85, 0.055, accent));
    out.push(g.circle('Robot hand waving', -0.48, 0.84, 0.055, accent));
  } else {
    out.push(g.line('Robot arm left', [[-0.24, 0.58], [-0.44, 0.46], [-0.42, 0.32]], shade, 0.09));
    out.push(g.line('Robot arm right', [[0.24, 0.58], [0.44, 0.46], [0.42, 0.32]], shade, 0.09));
    out.push(g.poly('Robot claw left', [[-0.48, 0.34], [-0.36, 0.34], [-0.38, 0.24], [-0.42, 0.3], [-0.46, 0.24]], accent));
    out.push(g.poly('Robot claw right', [[0.36, 0.34], [0.48, 0.34], [0.46, 0.24], [0.42, 0.3], [0.38, 0.24]], accent));
  }

  // Head with face screen.
  out.push(g.circle('Robot ear left', -0.32, 0.8, 0.06, accent));
  out.push(g.circle('Robot ear right', 0.32, 0.8, 0.06, accent));
  out.push(g.rect('Robot head', -0.3, 0.68, 0.6, 0.26, 0.09, shell));
  out.push(g.rect('Robot head shade', 0.12, 0.68, 0.18, 0.26, 0.09, shade));
  out.push(g.rect('Robot face screen', -0.22, 0.72, 0.44, 0.18, 0.06, dark));
  out.push(g.circle('Robot eye left', -0.11, 0.825, 0.038, '#7fe3f0'));
  out.push(g.circle('Robot eye right', 0.11, 0.825, 0.038, '#7fe3f0'));
  out.push(g.line('Robot smile', arc(0, 0.79, 0.07, 0.045, Math.PI * 1.15, Math.PI * 1.85, 10), '#7fe3f0', 0.02));
  out.push(g.rect('Robot neck', -0.07, 0.63, 0.14, 0.06, 0.015, shade));

  // Body and chest display.
  const bodyBase = v === 0 ? 0.24 : v === 1 ? 0.3 : 0.26;
  out.push(g.blob('Robot body', [
    [-0.26, bodyBase], [-0.28, 0.52], [-0.2, 0.64], [0.2, 0.64], [0.28, 0.52], [0.26, bodyBase],
  ], shell));
  out.push(g.blob('Robot body shade', [[0.08, bodyBase], [0.1, 0.64], [0.2, 0.64], [0.28, 0.52], [0.26, bodyBase]], shade));
  out.push(g.rect('Robot chest panel', -0.16, bodyBase + 0.1, 0.32, 0.2, 0.04, dark));
  if (v === 1) {
    [0.07, 0.14, 0.1].forEach((bh, i) => {
      out.push(g.rect(`Robot chest bar ${i}`, -0.11 + i * 0.085, bodyBase + 0.13, 0.045, bh, 0.008, i % 2 ? '#ffd23f' : '#7fe3f0'));
    });
  } else {
    out.push(g.poly('Robot chest heart', heartPts(0, bodyBase + 0.2, 0.085), '#e15a7a'));
    if (v === 0) out.push(g.circle('Robot chest light', 0, bodyBase + 0.05, 0.028, '#ffd23f'));
  }

  if (v === 0) {
    out.push(g.poly('Robot wheeled base', [[-0.3, 0.24], [0.3, 0.24], [0.36, 0.1], [-0.36, 0.1]], accent));
    out.push(g.circle('Robot wheel left', -0.2, 0.09, 0.09, dark));
    out.push(g.circle('Robot wheel right', 0.2, 0.09, 0.09, dark));
    out.push(g.circle('Robot hub left', -0.2, 0.09, 0.04, '#e0a93e'));
    out.push(g.circle('Robot hub right', 0.2, 0.09, 0.04, '#e0a93e'));
  } else if (v === 1) {
    out.push(g.rect('Robot leg left', -0.17, 0.08, 0.11, 0.22, 0.03, shade));
    out.push(g.rect('Robot leg right', 0.06, 0.08, 0.11, 0.22, 0.03, shade));
    out.push(g.rect('Robot foot left', -0.22, 0.0, 0.2, 0.08, 0.03, accent));
    out.push(g.rect('Robot foot right', 0.02, 0.0, 0.2, 0.08, 0.03, accent));
  } else {
    out.push(g.poly('Robot hover skirt', [[-0.26, 0.26], [0.26, 0.26], [0.36, 0.12], [-0.36, 0.12]], accent));
    out.push(g.ellipse('Robot hover glow', 0, 0.07, 0.3, 0.05, '#7fe3f0'));
    out.push(g.ellipse('Robot hover glow core', 0, 0.07, 0.18, 0.03, '#ffffff'));
    out.push(g.line('Robot hover ring', arc(0, 0.03, 0.4, 0.035, Math.PI, Math.PI * 2, 16), '#7fe3f0', 0.018));
  }
  return out;
};

/* -------------------------------- smartphone ------------------------------- */

const smartphone: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, v === 2 ? 1.2 : 0.72);
  const out: VectorPath[] = [];
  const frame = '#263238';

  if (v === 2) {
    // Open foldable: photo on the left leaf, chart on the right, stylus beside.
    out.push(g.rect('Phone fold left body', -0.56, 0.06, 0.54, 0.88, 0.05, frame));
    out.push(g.rect('Phone fold right body', -0.02, 0.06, 0.54, 0.88, 0.05, frame));
    out.push(g.rect('Phone fold left screen', -0.51, 0.11, 0.44, 0.78, 0.03, '#bfe3f2'));
    out.push(g.circle('Phone photo sun', -0.4, 0.74, 0.06, '#ffd23f'));
    out.push(g.poly('Phone photo mountains', [[-0.51, 0.11], [-0.51, 0.42], [-0.36, 0.62], [-0.24, 0.44], [-0.14, 0.56], [-0.07, 0.11]], '#3d7d5a'));
    out.push(g.poly('Phone photo snowcap', [[-0.4, 0.545], [-0.36, 0.62], [-0.315, 0.53], [-0.355, 0.5]], '#ffffff'));
    out.push(g.rect('Phone fold right screen', 0.03, 0.11, 0.44, 0.78, 0.03, PAPER));
    [0.18, 0.3, 0.24, 0.42].forEach((bh, i) => {
      out.push(g.rect(`Phone chart bar ${i}`, 0.09 + i * 0.1, 0.2, 0.065, bh, 0.01, ['#1f8a8c', '#f07f2e', '#3d7bd9', '#e15a7a'][i]));
    });
    out.push(g.line('Phone chart axis', [[0.07, 0.2], [0.44, 0.2]], INK, 0.014));
    out.push(g.line('Phone hinge', [[0, 0.08], [0, 0.92]], '#546e7a', 0.02));
    out.push(g.poly('Phone stylus', [[0.56, 0.06], [0.6, 0.05], [0.66, 0.62], [0.62, 0.64]], '#e0a93e'));
    out.push(g.poly('Phone stylus tip', [[0.56, 0.06], [0.6, 0.05], [0.575, 0.0]], INK));
    return out;
  }

  out.push(g.rect('Phone side button', 0.27, 0.62, 0.025, 0.14, 0.008, '#546e7a'));
  out.push(g.rect('Phone body', -0.27, 0.02, 0.54, 0.96, 0.07, frame));
  out.push(g.rect('Phone screen', -0.225, 0.07, 0.45, 0.86, 0.045, v === 0 ? '#dff2f7' : '#f2ead9'));
  out.push(g.rect('Phone notch', -0.07, 0.895, 0.14, 0.035, 0.017, frame));
  out.push(g.line('Phone home indicator', [[-0.07, 0.105], [0.07, 0.105]], '#90a4ae', 0.016));

  if (v === 0) {
    const colors = ['#e15a7a', '#f07f2e', '#ffd23f', '#58a65c', '#1f8a8c', '#3d7bd9', '#7a5fb5', '#d64541', '#2a9d8f'];
    colors.forEach((c, i) => {
      const col = i % 3, row = Math.floor(i / 3);
      out.push(g.rect(`Phone app ${i}`, -0.18 + col * 0.135, 0.62 - row * 0.15, 0.105, 0.105, 0.028, c));
    });
    out.push(g.circle('Phone app glyph sun', -0.127, 0.672, 0.028, '#ffffff'));
    out.push(g.poly('Phone app glyph play', [[-0.02, 0.645], [0.035, 0.672], [-0.02, 0.7]], '#ffffff'));
    out.push(g.rect('Phone dock', -0.19, 0.14, 0.38, 0.11, 0.03, '#b9d9e4'));
    out.push(g.circle('Phone dock dot one', -0.1, 0.195, 0.032, '#58a65c'));
    out.push(g.circle('Phone dock dot two', 0.02, 0.195, 0.032, '#3d7bd9'));
    out.push(g.circle('Phone dock dot three', 0.14, 0.195, 0.032, '#e15a7a'));
  } else {
    // Chat thread: header, bubbles with tails, input row.
    out.push(g.rect('Phone chat header', -0.225, 0.8, 0.45, 0.13, 0.04, '#1f8a8c'));
    out.push(g.circle('Phone chat avatar', -0.14, 0.865, 0.04, '#ffd23f'));
    out.push(g.rect('Phone chat name bar', -0.07, 0.85, 0.18, 0.032, 0.014, '#ffffff'));
    const bubble = (name: string, u: number, vBase: number, w: number, color: string, tailSide: number) => {
      out.push(g.rect(name, u, vBase, w, 0.11, 0.035, color));
      const tx = tailSide < 0 ? u + 0.02 : u + w - 0.02;
      out.push(g.poly(`${name} tail`, [[tx, vBase + 0.02], [tx + tailSide * 0.045, vBase - 0.035], [tx + tailSide * -0.03, vBase + 0.01]], color));
    };
    bubble('Phone bubble one', -0.19, 0.64, 0.27, '#ffffff', -1);
    bubble('Phone bubble two', -0.06, 0.48, 0.25, '#a8d8b9', 1);
    bubble('Phone bubble three', -0.19, 0.32, 0.2, '#ffffff', -1);
    out.push(g.rect('Phone bubble line one', -0.15, 0.695, 0.18, 0.026, 0.012, '#b0bec5'));
    out.push(g.rect('Phone bubble line two', -0.02, 0.535, 0.16, 0.026, 0.012, '#6fae82'));
    out.push(g.rect('Phone input bar', -0.19, 0.15, 0.3, 0.075, 0.035, '#ffffff'));
    out.push(g.circle('Phone send button', 0.155, 0.187, 0.042, '#1f8a8c'));
    out.push(g.poly('Phone send arrow', [[0.135, 0.165], [0.18, 0.187], [0.135, 0.21]], '#ffffff'));
  }
  return out;
};

/* --------------------------------- computer -------------------------------- */

const computer: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, v === 2 ? 1.7 : 1.45);
  const out: VectorPath[] = [];
  const frame = '#263238';

  const screenContent = (prefix: string, u: number, vBase: number, w: number, hgt: number) => {
    out.push(g.rect(`${prefix} sidebar`, u, vBase, w * 0.24, hgt, 0.01, '#37474f'));
    [0.16, 0.26, 0.21, 0.34].forEach((bh, i) => {
      out.push(g.rect(`${prefix} bar ${i}`, u + w * (0.36 + i * 0.16), vBase + hgt * 0.14,
        w * 0.11, bh * hgt * 1.6, 0.008, ['#1f8a8c', '#f07f2e', '#3d7bd9', '#e15a7a'][i]));
    });
    out.push(g.line(`${prefix} trend`, [
      [u + w * 0.36, vBase + hgt * 0.72], [u + w * 0.55, vBase + hgt * 0.62],
      [u + w * 0.72, vBase + hgt * 0.8], [u + w * 0.92, vBase + hgt * 0.9],
    ], '#ffd23f', 0.016));
  };
  const keyboard = (prefix: string, halfW: number, vBase: number, thick: number) => {
    out.push(g.poly(`${prefix} keyboard`, [
      [-halfW, vBase], [halfW, vBase], [halfW * 0.88, vBase + thick], [-halfW * 0.88, vBase + thick],
    ], '#eceff1'));
    out.push(g.poly(`${prefix} keyboard shade`, [
      [0, vBase], [halfW, vBase], [halfW * 0.88, vBase + thick], [0, vBase + thick],
    ], '#cfd8dc'));
    for (let r = 0; r < 2; r++) {
      out.push(g.line(`${prefix} key row ${r}`, [
        [-halfW * 0.78, vBase + thick * (0.35 + r * 0.38)],
        [halfW * 0.78, vBase + thick * (0.35 + r * 0.38)],
      ], '#90a4ae', 0.014));
    }
    out.push(g.rect(`${prefix} spacebar`, -halfW * 0.3, vBase + thick * 0.08, halfW * 0.6, thick * 0.16, 0.01, '#90a4ae'));
  };

  if (v === 1) {
    // Laptop: screen, hinge deck with keys and trackpad.
    out.push(g.rect('Laptop screen frame', -0.58, 0.3, 1.16, 0.66, 0.04, frame));
    out.push(g.rect('Laptop screen', -0.52, 0.36, 1.04, 0.54, 0.02, '#dff2f7'));
    screenContent('Laptop', -0.52, 0.36, 1.04, 0.54);
    out.push(g.circle('Laptop webcam', 0, 0.925, 0.018, '#546e7a'));
    out.push(g.poly('Laptop deck', [[-0.68, 0.04], [0.68, 0.04], [0.58, 0.3], [-0.58, 0.3]], '#b0bec5'));
    out.push(g.poly('Laptop deck shade', [[0, 0.04], [0.68, 0.04], [0.58, 0.3], [0, 0.3]], '#90a4ae'));
    for (let r = 0; r < 2; r++) {
      out.push(g.line(`Laptop key row ${r}`, [[-0.48, 0.24 - r * 0.055], [0.48, 0.24 - r * 0.055]], '#eceff1', 0.02));
    }
    out.push(g.rect('Laptop trackpad', -0.14, 0.07, 0.28, 0.08, 0.015, '#eceff1'));
    return out;
  }

  if (v === 2) {
    // Dual monitors angled toward the viewer, shared keyboard.
    out.push(g.poly('Computer left monitor', [[-0.82, 0.34], [-0.08, 0.4], [-0.08, 0.94], [-0.82, 0.88]], frame));
    out.push(g.poly('Computer left screen', [[-0.77, 0.4], [-0.13, 0.455], [-0.13, 0.885], [-0.77, 0.83]], '#dff2f7'));
    out.push(g.poly('Computer right monitor', [[0.08, 0.4], [0.82, 0.34], [0.82, 0.88], [0.08, 0.94]], frame));
    out.push(g.poly('Computer right screen', [[0.13, 0.455], [0.77, 0.4], [0.77, 0.83], [0.13, 0.885]], '#f2ead9'));
    out.push(g.poly('Computer left chart', [[-0.68, 0.48], [-0.5, 0.66], [-0.36, 0.56], [-0.2, 0.78], [-0.2, 0.48]], '#1f8a8c'));
    out.push(g.circle('Computer right pie', 0.45, 0.64, 0.14, '#f07f2e'));
    out.push(g.poly('Computer right pie slice', [[0.45, 0.64], [0.45, 0.78], ...arc(0.45, 0.64, 0.14, 0.14, Math.PI / 2, -0.5, 6)], '#3d7bd9'));
    out.push(g.poly('Computer left stand', [[-0.5, 0.36], [-0.4, 0.36], [-0.38, 0.2], [-0.52, 0.2]], '#546e7a'));
    out.push(g.poly('Computer right stand', [[0.4, 0.36], [0.5, 0.36], [0.52, 0.2], [0.38, 0.2]], '#546e7a'));
    keyboard('Computer dual', 0.52, 0.02, 0.15);
    return out;
  }

  // Desktop monitor, stand, keyboard and mouse.
  out.push(g.rect('Computer monitor frame', -0.64, 0.36, 1.28, 0.6, 0.04, frame));
  out.push(g.rect('Computer screen', -0.58, 0.42, 1.16, 0.48, 0.02, '#dff2f7'));
  screenContent('Computer', -0.58, 0.42, 1.16, 0.48);
  out.push(g.circle('Computer power light', 0.52, 0.39, 0.016, '#7fe3f0'));
  out.push(g.poly('Computer stand neck', [[-0.07, 0.36], [0.07, 0.36], [0.1, 0.2], [-0.1, 0.2]], '#546e7a'));
  out.push(g.rect('Computer stand foot', -0.26, 0.16, 0.52, 0.045, 0.02, frame));
  keyboard('Computer', 0.5, 0.01, 0.13);
  out.push(g.ellipse('Computer mouse', 0.66, 0.07, 0.07, 0.055, '#eceff1'));
  out.push(g.line('Computer mouse split', [[0.66, 0.07], [0.66, 0.12]], '#90a4ae', 0.012));
  return out;
};

/* ------------------------------ lightbulb-idea ----------------------------- */

const lightbulbIdea: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h * 0.86, 1.05);
  const out: VectorPath[] = [];

  // Rays first, behind the glass.
  const rayAngles = v === 1 ? [0.5, 1.1, 1.57, 2.05, 2.65] : [0.35, 0.85, 1.35, 1.8, 2.3, 2.8];
  rayAngles.forEach((a, i) => {
    const r1 = 0.44, r2 = i % 2 ? 0.52 : 0.57;
    out.push(g.line(`Bulb ray ${i}`, [
      [Math.cos(a) * r1, 0.62 + Math.sin(a) * r1],
      [Math.cos(a) * r2, 0.62 + Math.sin(a) * r2],
    ], '#e0a93e', 0.035));
  });

  out.push(g.blob('Bulb glass', [
    [-0.16, 0.3], [-0.34, 0.44], [-0.36, 0.68], [-0.2, 0.9], [0.05, 0.97], [0.28, 0.86],
    [0.36, 0.64], [0.3, 0.42], [0.16, 0.3],
  ], '#ffe9a8'));
  out.push(g.blob('Bulb glass shade', [
    [0.12, 0.3], [0.14, 0.92], [0.28, 0.86], [0.36, 0.64], [0.3, 0.42], [0.16, 0.3],
  ], '#f7d774'));
  out.push(g.line('Bulb highlight', arc(-0.05, 0.66, 0.24, 0.24, 2.2, 3.4, 10), '#ffffff', 0.03));

  if (v === 0) {
    out.push(g.line('Bulb filament stem', [[-0.05, 0.3], [-0.05, 0.48], [0.05, 0.48], [0.05, 0.3]], '#8a6d3b', 0.018));
    out.push(g.line('Bulb filament coil', [[-0.14, 0.52], [-0.07, 0.62], [0, 0.52], [0.07, 0.62], [0.14, 0.52]], '#f07f2e', 0.028));
    out.push(g.circle('Bulb glow core', 0, 0.57, 0.05, '#fff3c4'));
  } else if (v === 1) {
    out.push(g.poly('Bulb gear large', gearPts(-0.08, 0.62, 0.16, 8), '#1f8a8c'));
    out.push(g.circle('Bulb gear large hub', -0.08, 0.62, 0.06, '#ffe9a8'));
    out.push(g.poly('Bulb gear small', gearPts(0.16, 0.44, 0.1, 7), '#e15a7a'));
    out.push(g.circle('Bulb gear small hub', 0.16, 0.44, 0.038, '#ffe9a8'));
  } else {
    // Sprout growing inside the bulb.
    out.push(g.blob('Bulb soil', [[-0.2, 0.32], [-0.14, 0.42], [0.14, 0.42], [0.2, 0.32]], '#6b4a35'));
    out.push(g.line('Bulb sprout stem', [[0, 0.4], [0.01, 0.62]], '#3d7d5a', 0.03));
    out.push(g.blob('Bulb leaf left', [[0, 0.6], [-0.2, 0.66], [-0.24, 0.78], [-0.06, 0.76], [0.01, 0.68]], '#58a65c'));
    out.push(g.blob('Bulb leaf right', [[0.01, 0.66], [0.2, 0.74], [0.23, 0.86], [0.06, 0.82], [0.01, 0.74]], '#47894e'));
    out.push(g.circle('Bulb sprout bud', 0.01, 0.72, 0.035, '#ffd23f'));
  }

  // Screw base.
  out.push(g.rect('Bulb screw top', -0.14, 0.2, 0.28, 0.11, 0.02, '#90a4ae'));
  out.push(g.line('Bulb screw thread one', [[-0.14, 0.265], [0.14, 0.24]], '#607d8b', 0.022));
  out.push(g.line('Bulb screw thread two', [[-0.14, 0.225], [0.14, 0.2]], '#607d8b', 0.022));
  out.push(g.poly('Bulb contact tip', [[-0.07, 0.2], [0.07, 0.2], [0.04, 0.12], [-0.04, 0.12]], '#546e7a'));
  return out;
};

/* ------------------------------ book-education ----------------------------- */

const bookEducation: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, 1.4);
  const out: VectorPath[] = [];

  if (v === 1) {
    // Stack of three books with an apple and a pencil.
    const book = (name: string, u: number, vBase: number, w: number, color: string, shade: string) => {
      out.push(g.rect(`${name} cover`, u, vBase, w, 0.17, 0.03, color));
      out.push(g.rect(`${name} pages`, u + 0.05, vBase + 0.035, w - 0.1, 0.1, 0.015, PAPER));
      out.push(g.rect(`${name} spine band`, u, vBase, 0.09, 0.17, 0.03, shade));
    };
    book('Book stack bottom', -0.58, 0.02, 1.16, '#2a7f8f', '#1d5f6d');
    book('Book stack middle', -0.5, 0.2, 1.02, '#d64541', '#b23531');
    book('Book stack top', -0.42, 0.38, 0.88, '#e0a93e', '#c98f3d');
    out.push(g.blob('Book apple', [[-0.05, 0.56], [-0.16, 0.62], [-0.15, 0.78], [-0.05, 0.82], [0.05, 0.82], [0.15, 0.78], [0.16, 0.62], [0.05, 0.56]], '#d64541'));
    out.push(g.blob('Book apple shade', [[0.03, 0.56], [0.05, 0.82], [0.15, 0.78], [0.16, 0.62], [0.05, 0.56]], '#b23531'));
    out.push(g.line('Book apple stem', [[0, 0.8], [0.03, 0.9]], '#6b4a35', 0.025));
    out.push(g.blob('Book apple leaf', [[0.03, 0.88], [0.16, 0.94], [0.2, 0.86], [0.08, 0.82]], '#58a65c'));
    out.push(g.circle('Book apple shine', -0.07, 0.72, 0.028, '#f2a7a7'));
    out.push(g.poly('Book pencil body', [[0.34, 0.1], [0.42, 0.06], [0.66, 0.52], [0.58, 0.56]], '#ffd23f'));
    out.push(g.poly('Book pencil tip', [[0.58, 0.56], [0.66, 0.52], [0.68, 0.64]], '#f2d8b0'));
    out.push(g.poly('Book pencil lead', [[0.645, 0.565], [0.68, 0.64], [0.625, 0.545]], INK));
    return out;
  }

  // Open book shared by v0 (graduation cap) and v2 (pop-up tree).
  out.push(g.blob('Book cover', [
    [-0.66, 0.08], [-0.66, 0.52], [-0.34, 0.62], [0, 0.54], [0.34, 0.62], [0.66, 0.52], [0.66, 0.08], [0, 0.0],
  ], v === 0 ? '#2a7f8f' : '#7a5fb5'));
  out.push(g.blob('Book page left', [
    [-0.58, 0.14], [-0.58, 0.5], [-0.3, 0.58], [0, 0.5], [0, 0.08],
  ], PAPER));
  out.push(g.blob('Book page right', [
    [0.58, 0.14], [0.58, 0.5], [0.3, 0.58], [0, 0.5], [0, 0.08],
  ], '#efe6d0'));
  out.push(g.line('Book spine crease', [[0, 0.08], [0, 0.5]], '#cbbfa3', 0.018));
  for (let i = 0; i < 3; i++) {
    const y = 0.42 - i * 0.1;
    out.push(g.line(`Book text left ${i}`, [[-0.48, y], [-0.12, y + 0.035]], '#b0a58c', 0.02));
    out.push(g.line(`Book text right ${i}`, [[0.12, y + 0.035], [0.48, y]], '#b0a58c', 0.02));
  }
  out.push(g.poly('Book bookmark', [[0.3, 0.56], [0.4, 0.54], [0.4, 0.24], [0.35, 0.3], [0.3, 0.24]], '#d64541'));

  if (v === 0) {
    out.push(g.poly('Book graduation cap board', [[-0.42, 0.82], [0, 0.97], [0.42, 0.82], [0, 0.68]], INK));
    out.push(g.blob('Book graduation cap crown', [[-0.2, 0.78], [-0.18, 0.66], [0, 0.6], [0.18, 0.66], [0.2, 0.78], [0, 0.7]], '#37474f'));
    out.push(g.line('Book tassel cord', [[0.42, 0.82], [0.46, 0.64]], '#ffd23f', 0.025));
    out.push(g.circle('Book tassel bobble', 0.46, 0.6, 0.045, '#ffd23f'));
    out.push(g.circle('Book cap button', 0, 0.825, 0.03, '#ffd23f'));
  } else {
    // Pop-up tree and sun rising from the pages.
    out.push(g.poly('Book pop-up trunk', [[-0.05, 0.42], [0.05, 0.42], [0.03, 0.66], [-0.03, 0.66]], '#6b4a35'));
    out.push(g.circle('Book pop-up canopy shade', 0.07, 0.78, 0.19, '#47894e'));
    out.push(g.circle('Book pop-up canopy', -0.05, 0.82, 0.18, '#58a65c'));
    out.push(g.circle('Book pop-up fruit one', -0.12, 0.8, 0.032, '#d64541'));
    out.push(g.circle('Book pop-up fruit two', 0.06, 0.88, 0.032, '#d64541'));
    out.push(g.circle('Book pop-up sun', 0.44, 0.86, 0.09, '#ffd23f'));
    out.push(g.sparkle('Book pop-up sparkle', -0.48, 0.84, 0.04, '#ffd23f'));
  }
  return out;
};

/* ---------------------------------- school --------------------------------- */

const school: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, 1.65);
  const out: VectorPath[] = [];
  const wall = '#f2d8b0', wallShade = '#e0bc85', roof = '#b5523c', roofShade = '#96422f', glass = '#aee3f5';

  const windows = (prefix: string, cols: number[], rows: number[]) => {
    cols.forEach((u, ci) => rows.forEach((vy, ri) => {
      out.push(g.rect(`${prefix} window ${ci}-${ri}`, u, vy, 0.13, 0.16, 0.02, glass));
      out.push(g.line(`${prefix} window bar ${ci}-${ri}`, [[u + 0.065, vy], [u + 0.065, vy + 0.16]], '#ffffff', 0.014));
    }));
  };
  const door = (u: number, w: number, hgt: number) => {
    out.push(g.blob('School door', [[u, 0.06], [u, 0.06 + hgt * 0.75], [u + w / 2, 0.06 + hgt], [u + w, 0.06 + hgt * 0.75], [u + w, 0.06]], '#6b4a35'));
    out.push(g.circle('School door knob', u + w - 0.035, 0.06 + hgt * 0.45, 0.018, '#ffd23f'));
  };
  const bushes = () => {
    out.push(g.ellipse('School bush left', -0.68, 0.09, 0.16, 0.09, '#58a65c'));
    out.push(g.ellipse('School bush right', 0.68, 0.09, 0.16, 0.09, '#47894e'));
  };

  if (v === 1) {
    // Offset bell tower with a lower classroom wing.
    out.push(g.rect('School wing', -0.12, 0.06, 0.9, 0.48, 0.02, wall));
    out.push(g.poly('School wing roof', [[-0.2, 0.54], [0.86, 0.54], [0.66, 0.72], [0.02, 0.72]], roof));
    out.push(g.rect('School bell tower', -0.78, 0.06, 0.42, 0.72, 0.02, wallShade));
    out.push(g.poly('School tower roof', [[-0.86, 0.78], [-0.57, 1.0], [-0.28, 0.78]], roofShade));
    out.push(g.blob('School bell arch', [[-0.7, 0.52], [-0.7, 0.68], [-0.57, 0.76], [-0.44, 0.68], [-0.44, 0.52]], '#8a5a3b'));
    out.push(g.blob('School bell', [[-0.64, 0.54], [-0.62, 0.66], [-0.57, 0.7], [-0.52, 0.66], [-0.5, 0.54]], '#e0a93e'));
    out.push(g.circle('School bell clapper', -0.57, 0.52, 0.025, INK));
    windows('School wing', [0.02, 0.3, 0.56], [0.32]);
    door(0.28, 0.18, 0.3);
    bushes();
    return out;
  }

  if (v === 2) {
    // Columned portico with pediment and side wings.
    out.push(g.rect('School left wing', -0.8, 0.06, 0.5, 0.44, 0.02, wallShade));
    out.push(g.rect('School right wing', 0.3, 0.06, 0.5, 0.44, 0.02, wallShade));
    out.push(g.rect('School centre block', -0.34, 0.06, 0.68, 0.58, 0.02, wall));
    out.push(g.poly('School pediment', [[-0.46, 0.64], [0, 0.88], [0.46, 0.64]], roof));
    out.push(g.poly('School pediment inner', [[-0.32, 0.66], [0, 0.81], [0.32, 0.66]], wall));
    out.push(g.circle('School pediment roundel', 0, 0.7, 0.045, '#e0a93e'));
    out.push(g.rect('School entablature', -0.44, 0.58, 0.88, 0.07, 0.01, '#ffffff'));
    [-0.36, -0.13, 0.06, 0.29].forEach((u, i) => {
      out.push(g.rect(`School column ${i}`, u, 0.1, 0.07, 0.48, 0.02, '#ffffff'));
    });
    out.push(g.rect('School steps', -0.42, 0.02, 0.84, 0.08, 0.01, '#cbbfa3'));
    windows('School wings', [-0.68, 0.42], [0.28]);
    door(-0.09, 0.18, 0.34);
    bushes();
    return out;
  }

  // Central clock tower, flag on top, symmetric wings.
  out.push(g.rect('School main block', -0.8, 0.06, 1.6, 0.46, 0.02, wall));
  out.push(g.poly('School main roof', [[-0.88, 0.52], [0.88, 0.52], [0.62, 0.68], [-0.62, 0.68]], roof));
  out.push(g.poly('School roof shade', [[0.2, 0.52], [0.88, 0.52], [0.62, 0.68], [0.2, 0.68]], roofShade));
  out.push(g.rect('School clock tower', -0.2, 0.06, 0.4, 0.76, 0.02, '#f7e6c4'));
  out.push(g.poly('School tower roof', [[-0.28, 0.82], [0, 0.97], [0.28, 0.82]], roofShade));
  out.push(g.line('School flag pole', [[0, 0.95], [0, 1.0]], INK, 0.018));
  out.push(g.poly('School flag', [[0, 1.0], [0.19, 0.97], [0, 0.93]], '#1f8a8c'));
  out.push(g.circle('School clock face', 0, 0.68, 0.11, '#ffffff'));
  out.push(g.line('School clock ring', arc(0, 0.68, 0.11, 0.11, 0, Math.PI * 2, 24), INK, 0.016));
  out.push(g.line('School clock hands', [[0, 0.68], [0, 0.755], [0, 0.68], [0.055, 0.65]], INK, 0.018));
  windows('School', [-0.66, -0.42, 0.3, 0.56], [0.3]);
  door(-0.1, 0.2, 0.34);
  bushes();
  return out;
};

/* ------------------------------ hospital-heart ----------------------------- */

const hospitalHeart: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, v === 1 ? 1.25 : 1.6);
  const out: VectorPath[] = [];
  const red = '#d64541';

  if (v === 1) {
    // Big heart with ECG trace and a stethoscope draped over it.
    out.push(g.blob('Heart body', heartPts(0, 0.52, 0.44), red));
    out.push(g.blob('Heart shade', [[0.1, 0.14], [0.42, 0.5], [0.4, 0.78], [0.16, 0.86], [0.08, 0.6]], '#b23531'));
    out.push(g.line('Heart ECG trace', [
      [-0.34, 0.52], [-0.18, 0.52], [-0.11, 0.64], [-0.02, 0.38], [0.06, 0.58], [0.12, 0.52], [0.34, 0.52],
    ], '#ffffff', 0.032));
    out.push(g.line('Heart stethoscope tube', arc(0.02, 0.8, 0.34, 0.18, Math.PI * 0.95, Math.PI * 0.05, 20), INK, 0.04));
    out.push(g.circle('Heart earpiece left', -0.33, 0.82, 0.04, '#546e7a'));
    out.push(g.circle('Heart earpiece right', 0.37, 0.82, 0.04, '#546e7a'));
    out.push(g.line('Heart stethoscope drop', [[0.34, 0.62], [0.4, 0.4]], INK, 0.035));
    out.push(g.circle('Heart chestpiece', 0.41, 0.34, 0.075, '#90a4ae'));
    out.push(g.circle('Heart chestpiece face', 0.41, 0.34, 0.048, '#eceff1'));
    out.push(g.sparkle('Heart sparkle', -0.52, 0.9, 0.04, '#ffd23f'));
    return out;
  }

  const buildingTop = v === 2 ? 0.78 : 0.84;
  out.push(g.rect('Hospital block', -0.72, 0.06, 1.44, buildingTop - 0.06, 0.03, '#f4f7f8'));
  out.push(g.rect('Hospital block shade', 0.36, 0.06, 0.36, buildingTop - 0.06, 0.03, '#d7e3e8'));
  out.push(g.rect('Hospital roof band', -0.78, buildingTop, 1.56, 0.07, 0.02, '#2a7f8f'));
  out.push(g.rect('Hospital sign panel', -0.2, buildingTop + 0.07, 0.4, 0.17, 0.03, '#ffffff'));
  out.push(g.poly('Hospital cross sign', crossPts(0, buildingTop + 0.155, 0.065, 0.024), red));
  // Window grid, skipping the centre column where the heart emblem sits.
  [-0.58, -0.34, 0.22, 0.46].forEach((u, ci) => {
    [0.58, 0.34].forEach((vy, ri) => {
      if (v === 2 && ri === 1) return;
      out.push(g.rect(`Hospital window ${ci}-${ri}`, u, vy * (buildingTop / 0.84), 0.15, 0.15, 0.02, '#aee3f5'));
    });
  });
  out.push(g.blob('Hospital heart emblem', heartPts(0, 0.56, 0.13), red));
  out.push(g.poly('Hospital entrance canopy', [[-0.26, 0.34], [0.26, 0.34], [0.2, 0.42], [-0.2, 0.42]], '#2a7f8f'));
  out.push(g.rect('Hospital doors', -0.17, 0.06, 0.34, 0.28, 0.02, '#7fc4d8'));
  out.push(g.line('Hospital door split', [[0, 0.06], [0, 0.34]], '#ffffff', 0.016));
  if (v === 0) {
    out.push(g.ellipse('Hospital bush left', -0.66, 0.08, 0.14, 0.08, '#58a65c'));
    out.push(g.ellipse('Hospital bush right', 0.66, 0.08, 0.14, 0.08, '#47894e'));
  }

  if (v === 2) {
    // Ambulance parked in front.
    out.push(g.rect('Ambulance body', -0.62, 0.14, 0.78, 0.34, 0.04, '#ffffff'));
    out.push(g.poly('Ambulance cab', [[0.16, 0.14], [0.16, 0.48], [0.34, 0.48], [0.56, 0.3], [0.58, 0.14]], '#f4f7f8'));
    out.push(g.poly('Ambulance windshield', [[0.24, 0.34], [0.24, 0.44], [0.34, 0.44], [0.48, 0.32]], '#aee3f5'));
    out.push(g.rect('Ambulance stripe', -0.62, 0.2, 1.2, 0.07, 0.01, red));
    out.push(g.poly('Ambulance cross', crossPts(-0.3, 0.38, 0.07, 0.026), red));
    out.push(g.rect('Ambulance side window', -0.08, 0.36, 0.16, 0.1, 0.015, '#aee3f5'));
    out.push(g.circle('Ambulance beacon', 0.28, 0.52, 0.035, red));
    out.push(g.circle('Ambulance wheel back', -0.4, 0.11, 0.1, INK));
    out.push(g.circle('Ambulance wheel front', 0.36, 0.11, 0.1, INK));
    out.push(g.circle('Ambulance hub back', -0.4, 0.11, 0.045, '#cfd8dc'));
    out.push(g.circle('Ambulance hub front', 0.36, 0.11, 0.045, '#cfd8dc'));
  }
  return out;
};

/* --------------------------------- medicine -------------------------------- */

const medicine: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, 1.15);
  const out: VectorPath[] = [];
  const red = '#d64541';

  if (v === 1) {
    // Blister pack with one cavity popped, loose capsule beside it.
    out.push(g.rect('Medicine blister pack', -0.52, 0.12, 0.78, 0.76, 0.09, '#cfd8dc'));
    out.push(g.rect('Medicine blister shade', 0.08, 0.12, 0.18, 0.76, 0.09, '#b0bec5'));
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 2; col++) {
        const u = -0.33 + col * 0.34, vy = 0.28 + row * 0.23;
        if (row === 2 && col === 1) {
          out.push(g.circle('Medicine blister empty', u, vy, 0.1, '#90a4ae'));
          out.push(g.line('Medicine blister tear', [[u - 0.06, vy + 0.05], [u + 0.02, vy - 0.02], [u + 0.07, vy + 0.04]], '#eceff1', 0.018));
        } else {
          out.push(g.circle(`Medicine blister pill ${row}-${col}`, u, vy, 0.1, '#ffffff'));
          out.push(g.circle(`Medicine blister shine ${row}-${col}`, u - 0.035, vy + 0.04, 0.03, '#e3f2f7'));
        }
      }
    }
    out.push(...capsule(g, 'Medicine loose capsule', 0.42, 0.18, 0.7, 0.34, 0.085, red, '#ffffff'));
    out.push(g.circle('Medicine loose tablet', 0.44, 0.42, 0.09, '#ffd23f'));
    out.push(g.line('Medicine tablet score', [[0.37, 0.42], [0.51, 0.42]], '#c98f3d', 0.016));
    return out;
  }

  if (v === 2) {
    // Vaccine vial and syringe.
    out.push(g.rect('Medicine vial body', -0.52, 0.06, 0.44, 0.56, 0.06, '#cfeef7'));
    out.push(g.rect('Medicine vial liquid', -0.52, 0.06, 0.44, 0.36, 0.06, '#7fc4d8'));
    out.push(g.rect('Medicine vial label', -0.46, 0.2, 0.32, 0.24, 0.02, '#ffffff'));
    out.push(g.poly('Medicine vial cross', crossPts(-0.3, 0.32, 0.07, 0.026), red));
    out.push(g.rect('Medicine vial neck', -0.42, 0.62, 0.24, 0.1, 0.02, '#a8d4e4'));
    out.push(g.rect('Medicine vial cap', -0.46, 0.72, 0.32, 0.12, 0.025, '#546e7a'));
    out.push(g.line('Medicine vial cap ridge', [[-0.46, 0.78], [-0.14, 0.78]], '#37474f', 0.02));
    // Syringe leaning diagonally, needle down-left toward the vial.
    out.push(g.poly('Medicine syringe barrel', [[0.08, 0.34], [0.2, 0.26], [0.52, 0.72], [0.4, 0.8]], '#eceff1'));
    out.push(g.poly('Medicine syringe liquid', [[0.13, 0.36], [0.21, 0.31], [0.4, 0.58], [0.32, 0.63]], '#f2a7a7'));
    out.push(g.poly('Medicine syringe flange', [[0.36, 0.84], [0.56, 0.68], [0.6, 0.74], [0.4, 0.9]], '#90a4ae'));
    out.push(g.line('Medicine syringe plunger', [[0.48, 0.78], [0.58, 0.9]], '#546e7a', 0.04));
    out.push(g.poly('Medicine syringe thumb rest', [[0.48, 0.94], [0.68, 0.82], [0.72, 0.88], [0.52, 1.0]], '#37474f'));
    out.push(g.line('Medicine syringe needle', [[0.12, 0.32], [-0.02, 0.12]], '#90a4ae', 0.016));
    [0.45, 0.55, 0.65].forEach((t, i) => {
      const u = 0.08 + (0.52 - 0.08) * t, vy = 0.34 + (0.72 - 0.34) * t;
      out.push(g.line(`Medicine syringe tick ${i}`, [[u, vy], [u + 0.05, vy - 0.035]], INK, 0.012));
    });
    out.push(g.blob('Medicine droplet', [[0.02, 0.02], [-0.03, 0.08], [0.02, 0.14], [0.07, 0.08]], '#7fc4d8'));
    return out;
  }

  // Pill bottle with capsules and tablets spilling in front.
  out.push(g.rect('Medicine bottle body', -0.34, 0.14, 0.68, 0.62, 0.09, '#e8912d'));
  out.push(g.rect('Medicine bottle shade', 0.12, 0.14, 0.22, 0.62, 0.09, '#cf7a1f'));
  out.push(g.rect('Medicine bottle shoulder', -0.26, 0.74, 0.52, 0.08, 0.03, '#cf7a1f'));
  out.push(g.rect('Medicine bottle cap', -0.28, 0.82, 0.56, 0.15, 0.035, '#f4f7f8'));
  [-0.18, -0.06, 0.06, 0.18].forEach((u, i) => {
    out.push(g.line(`Medicine cap ridge ${i}`, [[u, 0.84], [u, 0.95]], '#cfd8dc', 0.02));
  });
  out.push(g.rect('Medicine label', -0.26, 0.3, 0.52, 0.36, 0.03, '#ffffff'));
  out.push(g.poly('Medicine label cross', crossPts(0, 0.52, 0.09, 0.034), red));
  out.push(g.rect('Medicine label line one', -0.16, 0.36, 0.32, 0.032, 0.014, '#b0bec5'));
  out.push(g.rect('Medicine label line two', -0.11, 0.305, 0.22, 0.032, 0.014, '#cfd8dc'));
  out.push(...capsule(g, 'Medicine capsule one', -0.42, 0.17, 0.5, 0.36, 0.09, red, '#ffffff'));
  out.push(...capsule(g, 'Medicine capsule two', 0.4, 0.15, -0.35, 0.36, 0.09, '#1f8a8c', '#ffd23f'));
  out.push(g.circle('Medicine tablet', 0.08, 0.08, 0.085, '#ffffff'));
  out.push(g.line('Medicine tablet score', [[0.015, 0.08], [0.145, 0.08]], '#b0bec5', 0.016));
  return out;
};

/* -------------------------------- brain-mind ------------------------------- */

const brainMind: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, 1.3);
  const out: VectorPath[] = [];
  const pink = '#f2a7b8', pinkShade = '#e58aa0', pinkDark = '#c96a84';

  const outline: LP[] = [
    [-0.42, 0.3], [-0.54, 0.42], [-0.5, 0.62], [-0.36, 0.72], [-0.3, 0.88], [-0.1, 0.94],
    [0.08, 0.9], [0.24, 0.94], [0.42, 0.84], [0.52, 0.66], [0.48, 0.46], [0.36, 0.32],
    [0.14, 0.26], [-0.12, 0.26], [-0.3, 0.24],
  ];
  out.push(g.blob('Brain body', outline, pink));
  out.push(g.blob('Brain shade', [
    [0.14, 0.26], [0.18, 0.9], [0.42, 0.84], [0.52, 0.66], [0.48, 0.46], [0.36, 0.32],
  ], pinkShade));
  // Brain stem and cerebellum.
  out.push(g.poly('Brain stem', [[0.08, 0.28], [0.2, 0.28], [0.18, 0.06], [0.06, 0.06]], pinkShade));
  out.push(g.blob('Brain cerebellum', [[-0.34, 0.16], [-0.36, 0.3], [-0.14, 0.34], [-0.04, 0.24], [-0.12, 0.13]], pinkDark));
  out.push(g.line('Brain cerebellum stripes', [[-0.32, 0.22], [-0.08, 0.24]], pink, 0.016));

  const gyri: LP[][] = [
    arc(-0.28, 0.68, 0.13, 0.1, 0.4, 4.4, 12),
    arc(-0.05, 0.78, 0.12, 0.09, 2.6, 6.4, 12),
    arc(-0.24, 0.44, 0.12, 0.09, 1.2, 5.2, 12),
    arc(0.02, 0.5, 0.11, 0.09, 3.4, 7.0, 12),
  ];
  if (v === 2) {
    // Left hemisphere organic, right hemisphere circuit.
    gyri.forEach((pts, i) => out.push(g.line(`Brain gyrus ${i}`, pts, pinkDark, 0.026)));
    out.push(g.line('Brain hemisphere split', [[0.1, 0.28], [0.1, 0.88]], pinkDark, 0.022));
    const traces: LP[][] = [
      [[0.1, 0.72], [0.3, 0.72], [0.3, 0.56]],
      [[0.1, 0.5], [0.22, 0.5], [0.22, 0.38], [0.38, 0.38]],
      [[0.3, 0.84], [0.42, 0.84], [0.42, 0.68]],
    ];
    traces.forEach((pts, i) => out.push(g.line(`Brain circuit trace ${i}`, pts, '#2a7f8f', 0.024)));
    [[0.3, 0.56], [0.38, 0.38], [0.42, 0.68], [0.3, 0.84]].forEach(([u, vy], i) => {
      out.push(g.circle(`Brain circuit node ${i}`, u, vy, 0.032, '#ffd23f'));
    });
    out.push(g.poly('Brain chip', [[0.16, 0.58], [0.26, 0.58], [0.26, 0.68], [0.16, 0.68]], INK));
  } else {
    gyri.forEach((pts, i) => out.push(g.line(`Brain gyrus ${i}`, pts, pinkDark, 0.026)));
    out.push(g.line('Brain gyrus right one', arc(0.3, 0.66, 0.11, 0.09, 0.8, 4.8, 12), pinkDark, 0.026));
    out.push(g.line('Brain gyrus right two', arc(0.28, 0.42, 0.1, 0.08, 2.2, 6.0, 12), pinkDark, 0.026));
  }

  if (v === 0) {
    out.push(g.sparkle('Brain sparkle one', -0.56, 0.92, 0.045, '#ffd23f'));
    out.push(g.sparkle('Brain sparkle two', 0.58, 0.88, 0.035, '#7fe3f0'));
  } else if (v === 1) {
    // Thought bubbles rising to a small glowing bulb.
    out.push(g.circle('Brain thought bubble small', 0.42, 0.8, 0.04, '#ffffff'));
    out.push(g.circle('Brain thought bubble mid', 0.52, 0.87, 0.055, '#ffffff'));
    out.push(g.blob('Brain idea bulb', [[0.56, 0.9], [0.51, 0.95], [0.55, 1.0], [0.63, 1.0], [0.66, 0.94], [0.62, 0.9]], '#ffd23f'));
    out.push(g.rect('Brain idea bulb base', 0.55, 0.86, 0.08, 0.045, 0.012, '#90a4ae'));
  }
  return out;
};

/* -------------------------------- satellite -------------------------------- */

const satellite: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, 1.75);
  const out: VectorPath[] = [];
  const panel = '#2b4c8c', panelLight = '#3d68b5', gold = '#e0a93e', silver = '#cfd8dc';

  const solarPanel = (name: string, s: number, inner: number, outer: number, vy: number, hgt: number) => {
    out.push(g.poly(name, [
      [s * inner, vy], [s * outer, vy + 0.05], [s * outer, vy + hgt + 0.05], [s * inner, vy + hgt],
    ], panel));
    for (let i = 1; i <= 2; i++) {
      const u = inner + ((outer - inner) * i) / 3;
      out.push(g.line(`${name} cell line ${i}`, [[s * u, vy + 0.05 * (i / 3)], [s * u, vy + hgt + 0.05 * (i / 3)]], panelLight, 0.016));
    }
    out.push(g.line(`${name} mid line`, [[s * inner, vy + hgt / 2], [s * outer, vy + hgt / 2 + 0.05]], panelLight, 0.016));
  };

  if (v === 1) {
    // Dish-dominant communications satellite.
    solarPanel('Satellite panel right', 1, 0.3, 0.84, 0.52, 0.3);
    out.push(g.line('Satellite panel boom', [[0.1, 0.66], [0.32, 0.68]], silver, 0.035));
    out.push(g.rect('Satellite bus', -0.08, 0.42, 0.36, 0.48, 0.04, gold));
    out.push(g.rect('Satellite bus shade', 0.14, 0.42, 0.14, 0.48, 0.04, '#c98f3d'));
    out.push(g.ellipse('Satellite dish', -0.42, 0.58, 0.34, 0.42, '#eceff1'));
    out.push(g.ellipse('Satellite dish inner', -0.44, 0.58, 0.26, 0.34, '#b9c9d4'));
    out.push(g.line('Satellite feed arm top', [[-0.42, 0.58], [-0.62, 0.82]], INK, 0.022));
    out.push(g.line('Satellite feed arm bottom', [[-0.42, 0.58], [-0.62, 0.34]], INK, 0.022));
    out.push(g.circle('Satellite feed receiver', -0.42, 0.58, 0.05, '#d64541'));
    out.push(g.line('Satellite signal arc one', arc(-0.68, 0.58, 0.14, 0.2, 2.4, 3.9, 10), '#7fe3f0', 0.022));
    out.push(g.line('Satellite signal arc two', arc(-0.68, 0.58, 0.24, 0.32, 2.5, 3.8, 10), '#7fe3f0', 0.022));
    out.push(g.line('Satellite mast', [[0.1, 0.9], [0.1, 0.96]], silver, 0.028));
    out.push(g.circle('Satellite beacon', 0.1, 0.96, 0.035, '#d64541'));
    out.push(g.poly('Satellite thruster', [[0.02, 0.42], [0.18, 0.42], [0.22, 0.3], [-0.02, 0.3]], '#546e7a'));
    return out;
  }

  if (v === 2) {
    // Telescope satellite: horizontal cylinder, aperture, small companion.
    solarPanel('Satellite panel left', -1, 0.42, 0.86, 0.42, 0.26);
    solarPanel('Satellite panel right', 1, 0.42, 0.86, 0.42, 0.26);
    out.push(g.line('Satellite boom left', [[-0.3, 0.56], [-0.44, 0.56]], silver, 0.035));
    out.push(g.line('Satellite boom right', [[0.3, 0.56], [0.44, 0.56]], silver, 0.035));
    out.push(g.rect('Satellite tube body', -0.42, 0.38, 0.84, 0.38, 0.06, silver));
    out.push(g.rect('Satellite tube shade', -0.42, 0.38, 0.84, 0.13, 0.06, '#aeb8bf'));
    out.push(g.rect('Satellite tube band', 0.08, 0.38, 0.12, 0.38, 0.02, gold));
    out.push(g.ellipse('Satellite aperture rim', -0.42, 0.57, 0.09, 0.19, '#546e7a'));
    out.push(g.ellipse('Satellite aperture glass', -0.44, 0.57, 0.06, 0.145, INK));
    out.push(g.ellipse('Satellite aperture shine', -0.46, 0.64, 0.02, 0.05, '#7fe3f0'));
    out.push(g.rect('Satellite instrument box', -0.1, 0.76, 0.3, 0.12, 0.02, gold));
    out.push(g.circle('Satellite star tracker', 0.05, 0.82, 0.035, INK));
    out.push(g.rect('Satellite cubesat body', 0.58, 0.84, 0.16, 0.16, 0.02, gold));
    out.push(g.rect('Satellite cubesat panel', 0.42, 0.88, 0.16, 0.08, 0.01, panel));
    out.push(g.sparkle('Satellite star', -0.66, 0.9, 0.04, '#ffd23f'));
    return out;
  }

  // Classic bus with two solar wings and a downward dish.
  solarPanel('Satellite panel left', -1, 0.34, 0.86, 0.5, 0.34);
  solarPanel('Satellite panel right', 1, 0.34, 0.86, 0.5, 0.34);
  out.push(g.line('Satellite boom left', [[-0.16, 0.67], [-0.36, 0.68]], silver, 0.04));
  out.push(g.line('Satellite boom right', [[0.16, 0.67], [0.36, 0.68]], silver, 0.04));
  out.push(g.rect('Satellite bus', -0.18, 0.38, 0.36, 0.56, 0.04, gold));
  out.push(g.rect('Satellite bus shade', 0.04, 0.38, 0.14, 0.56, 0.04, '#c98f3d'));
  out.push(g.rect('Satellite bus panel', -0.12, 0.66, 0.24, 0.2, 0.02, '#f2d492'));
  out.push(g.circle('Satellite bus port', 0, 0.56, 0.05, INK));
  out.push(g.line('Satellite mast', [[0, 0.94], [0, 0.97]], silver, 0.028));
  out.push(g.circle('Satellite beacon', 0, 0.965, 0.035, '#d64541'));
  out.push(g.blob('Satellite dish', [[-0.2, 0.38], [0.2, 0.38], [0.12, 0.24], [-0.12, 0.24]], '#eceff1'));
  out.push(g.line('Satellite dish feed', [[0, 0.3], [0, 0.16]], INK, 0.024));
  out.push(g.circle('Satellite dish receiver', 0, 0.14, 0.04, '#d64541'));
  out.push(g.line('Satellite signal arc', arc(0, 0.14, 0.16, 0.1, Math.PI * 1.15, Math.PI * 1.85, 12), '#7fe3f0', 0.022));
  return out;
};

/* ---------------------------------- train ---------------------------------- */

const train: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, v === 1 ? 1.15 : 1.85);
  const out: VectorPath[] = [];
  const body = '#2a7f8f', shade = '#1d5f6d', stripe = '#ffd23f', glass = '#aee3f5';

  const wheel = (name: string, u: number, vy: number, r: number, hub = true) => {
    out.push(g.circle(name, u, vy, r, INK));
    if (hub) out.push(g.circle(`${name} hub`, u, vy, r * 0.45, '#90a4ae'));
  };
  const trackSide = (sleepers = 6) => {
    out.push(g.line('Train rail', [[-0.9, 0.045], [0.9, 0.045]], '#546e7a', 0.028));
    for (let i = 0; i < sleepers; i++) {
      const u = sleepers === 1 ? 0 : -0.82 + (i * 1.64) / (sleepers - 1);
      out.push(g.rect(`Train sleeper ${i}`, u, 0.0, 0.16, 0.035, 0.01, '#6b4a35'));
    }
  };

  if (v === 1) {
    // Front view coming down converging tracks.
    out.push(g.poly('Train track bed', [[-0.55, 0.0], [0.55, 0.0], [0.34, 0.3], [-0.34, 0.3]], '#d9c9a8'));
    out.push(g.line('Train rail left', [[-0.42, 0.0], [-0.2, 0.3]], '#546e7a', 0.03));
    out.push(g.line('Train rail right', [[0.42, 0.0], [0.2, 0.3]], '#546e7a', 0.03));
    [0.05, 0.14, 0.22].forEach((vy, i) => {
      const half = 0.46 - vy * 0.7;
      out.push(g.line(`Train sleeper ${i}`, [[-half, vy], [half, vy]], '#6b4a35', 0.035));
    });
    out.push(g.blob('Train front body', [
      [-0.38, 0.28], [-0.4, 0.62], [-0.3, 0.86], [0, 0.92], [0.3, 0.86], [0.4, 0.62], [0.38, 0.28],
    ], body));
    out.push(g.blob('Train front shade', [[0.12, 0.28], [0.14, 0.9], [0.3, 0.86], [0.4, 0.62], [0.38, 0.28]], shade));
    out.push(g.poly('Train windshield left', [[-0.3, 0.66], [-0.28, 0.82], [-0.04, 0.85], [-0.04, 0.66]], glass));
    out.push(g.poly('Train windshield right', [[0.04, 0.66], [0.04, 0.85], [0.28, 0.82], [0.3, 0.66]], glass));
    out.push(g.poly('Train nose stripe', [[-0.38, 0.44], [0, 0.56], [0.38, 0.44], [0.38, 0.36], [0, 0.48], [-0.38, 0.36]], stripe));
    out.push(g.circle('Train headlight left', -0.24, 0.34, 0.045, '#fff3c4'));
    out.push(g.circle('Train headlight right', 0.24, 0.34, 0.045, '#fff3c4'));
    out.push(g.line('Train pantograph', [[-0.16, 0.92], [0, 0.99], [0.16, 0.92], [-0.2, 1.0], [0.2, 1.0]], INK, 0.022));
    return out;
  }

  trackSide(v === 2 ? 3 : 6);
  if (v === 2) {
    // Locomotive hauling a passenger carriage.
    out.push(g.rect('Train carriage body', 0.08, 0.26, 0.8, 0.42, 0.05, '#e15a7a'));
    out.push(g.rect('Train carriage shade', 0.66, 0.26, 0.22, 0.42, 0.05, '#c24363'));
    out.push(g.rect('Train carriage roof', 0.04, 0.68, 0.88, 0.07, 0.03, '#eceff1'));
    [0.18, 0.4, 0.62].forEach((u, i) => out.push(g.rect(`Train carriage window ${i}`, u, 0.46, 0.15, 0.15, 0.025, glass)));
    out.push(g.line('Train coupling', [[-0.06, 0.3], [0.08, 0.3]], INK, 0.03));
    wheel('Train carriage wheel back', 0.24, 0.15, 0.1, false);
    wheel('Train carriage wheel front', 0.72, 0.15, 0.1, false);
  }

  // Locomotive (full length in v0, shortened when hauling in v2).
  const x0 = -0.88, x1 = v === 2 ? -0.06 : 0.88;
  const cabX = x1 - 0.34;
  out.push(g.poly('Train loco body', [
    [x0, 0.26], [x0, 0.5], [x0 + 0.22, 0.64], [cabX, 0.64], [cabX, 0.82], [x1, 0.82], [x1, 0.26],
  ], body));
  out.push(g.poly('Train loco shade', [[cabX + 0.14, 0.26], [cabX + 0.14, 0.82], [x1, 0.82], [x1, 0.26]], shade));
  out.push(g.rect('Train loco stripe', x0, 0.34, x1 - x0, 0.07, 0.01, stripe));
  out.push(g.rect('Train cab window', cabX + 0.06, 0.64, 0.2, 0.13, 0.025, glass));
  if (v === 0) out.push(g.rect('Train loco window', x0 + 0.3, 0.5, 0.16, 0.11, 0.02, glass));
  out.push(g.circle('Train headlight', x0 + 0.07, 0.44, 0.04, '#fff3c4'));
  out.push(g.line('Train pantograph', [
    [cabX + 0.05, 0.82], [cabX + 0.17, 0.94], [cabX + 0.29, 0.82],
  ], INK, 0.022));
  if (v === 0) out.push(g.line('Train pantograph bar', [[cabX + 0.02, 0.96], [cabX + 0.32, 0.96]], INK, 0.024));
  out.push(g.rect('Train skirt', x0 + 0.04, 0.18, x1 - x0 - 0.08, 0.09, 0.02, INK));
  wheel('Train wheel back', x1 - 0.18, 0.15, 0.105, v === 0);
  wheel('Train wheel mid', (x0 + x1) / 2, 0.15, 0.105, v === 0);
  wheel('Train wheel front', x0 + 0.2, 0.15, 0.105, v === 0);
  out.push(g.line('Train wheel rod', [[x0 + 0.2, 0.15], [x1 - 0.18, 0.15]], '#90a4ae', 0.022));
  return out;
};

/* --------------------------------- airplane -------------------------------- */

const airplane: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, v === 1 ? 1.6 : 1.85);
  const out: VectorPath[] = [];
  const body = '#f2f5f7', shade = '#c9d6de', accent = '#2a7fd9', glass = '#aee3f5';

  if (v === 1) {
    // Top view: swept wings, tailplane, twin engines.
    out.push(g.poly('Plane wing left', [[-0.06, 0.52], [-0.78, 0.24], [-0.78, 0.36], [-0.06, 0.66]], accent));
    out.push(g.poly('Plane wing right', [[0.06, 0.52], [0.78, 0.24], [0.78, 0.36], [0.06, 0.66]], '#1f66b3'));
    out.push(g.poly('Plane tailplane left', [[-0.04, 0.1], [-0.34, 0.0], [-0.34, 0.09], [-0.04, 0.18]], accent));
    out.push(g.poly('Plane tailplane right', [[0.04, 0.1], [0.34, 0.0], [0.34, 0.09], [0.04, 0.18]], '#1f66b3'));
    out.push(g.blob('Plane fuselage top', [
      [-0.1, 0.06], [-0.12, 0.5], [-0.09, 0.86], [0, 1.0], [0.09, 0.86], [0.12, 0.5], [0.1, 0.06],
    ], body));
    out.push(g.blob('Plane fuselage shade', [[0.03, 0.06], [0.04, 0.92], [0.09, 0.86], [0.12, 0.5], [0.1, 0.06]], shade));
    out.push(g.poly('Plane cockpit', [[-0.06, 0.84], [0, 0.93], [0.06, 0.84], [0.04, 0.78], [-0.04, 0.78]], INK));
    out.push(g.ellipse('Plane engine left', -0.34, 0.42, 0.055, 0.11, '#546e7a'));
    out.push(g.ellipse('Plane engine right', 0.34, 0.42, 0.055, 0.11, '#546e7a'));
    out.push(g.rect('Plane tail fin stripe', -0.035, 0.06, 0.07, 0.16, 0.02, '#d64541'));
    [0.34, 0.48, 0.62].forEach((vy, i) => {
      out.push(g.circle(`Plane top window left ${i}`, -0.055, vy, 0.02, glass));
      out.push(g.circle(`Plane top window right ${i}`, 0.055, vy, 0.02, glass));
    });
    return out;
  }

  if (v === 2) {
    // Propeller seaplane on floats, high wing.
    out.push(g.ellipse('Plane propeller blade top', 0.82, 0.74, 0.035, 0.24, '#37474f'));
    out.push(g.ellipse('Plane propeller blade bottom', 0.82, 0.3, 0.035, 0.2, '#37474f'));
    out.push(g.blob('Plane seaplane body', [
      [-0.8, 0.52], [-0.84, 0.66], [-0.5, 0.66], [-0.1, 0.74], [0.5, 0.72], [0.78, 0.62],
      [0.8, 0.5], [0.5, 0.42], [-0.3, 0.44], [-0.72, 0.46],
    ], '#f7c948'));
    out.push(g.blob('Plane seaplane shade', [[0.2, 0.43], [0.24, 0.73], [0.5, 0.72], [0.78, 0.62], [0.8, 0.5], [0.5, 0.42]], '#e0a93e'));
    out.push(g.poly('Plane tail fin', [[-0.84, 0.6], [-0.88, 0.92], [-0.68, 0.92], [-0.56, 0.64]], '#d64541'));
    out.push(g.poly('Plane high wing', [[-0.3, 0.78], [0.34, 0.82], [0.44, 0.72], [-0.18, 0.68]], '#d64541'));
    out.push(g.rect('Plane cabin window one', 0.08, 0.58, 0.14, 0.11, 0.03, glass));
    out.push(g.rect('Plane cabin window two', -0.14, 0.58, 0.14, 0.11, 0.03, glass));
    out.push(g.circle('Plane propeller hub', 0.82, 0.56, 0.055, INK));
    for (const s of [-1, 1]) {
      out.push(g.line(`Plane float strut ${s}`, [[s * 0.3, 0.44], [s * 0.36, 0.16]], '#546e7a', 0.03));
      out.push(g.blob(`Plane float ${s}`, [
        [s * 0.36 - 0.34, 0.08], [s * 0.36 - 0.3, 0.16], [s * 0.36 + 0.3, 0.16],
        [s * 0.36 + 0.38, 0.1], [s * 0.36 + 0.28, 0.04], [s * 0.36 - 0.26, 0.04],
      ], s < 0 ? '#eceff1' : shade));
    }
    out.push(g.line('Plane water line', [[-0.85, 0.02], [0.85, 0.02]], '#7fc4d8', 0.03));
    return out;
  }

  // Side-view jet.
  out.push(g.poly('Plane tail fin', [[-0.78, 0.58], [-0.86, 0.94], [-0.64, 0.94], [-0.48, 0.62]], accent));
  out.push(g.poly('Plane tailplane', [[-0.82, 0.5], [-0.58, 0.42], [-0.5, 0.5], [-0.72, 0.58]], '#1f66b3'));
  out.push(g.blob('Plane fuselage', [
    [-0.84, 0.52], [-0.8, 0.66], [-0.4, 0.72], [0.4, 0.72], [0.76, 0.66], [0.9, 0.56],
    [0.78, 0.46], [0.3, 0.4], [-0.5, 0.42], [-0.8, 0.46],
  ], body));
  out.push(g.blob('Plane fuselage shade', [
    [-0.5, 0.42], [0.3, 0.4], [0.78, 0.46], [0.9, 0.56], [0.8, 0.5], [0.2, 0.48], [-0.5, 0.5],
  ], shade));
  out.push(g.poly('Plane wing', [[-0.08, 0.46], [0.22, 0.46], [0.02, 0.08], [-0.24, 0.08]], accent));
  out.push(g.poly('Plane winglet', [[-0.24, 0.08], [0.02, 0.08], [-0.02, 0.18], [-0.2, 0.18]], '#1f66b3'));
  out.push(g.blob('Plane engine', [[0.08, 0.3], [0.1, 0.4], [0.34, 0.4], [0.38, 0.32], [0.3, 0.26], [0.14, 0.26]], '#546e7a'));
  out.push(g.ellipse('Plane engine intake', 0.36, 0.33, 0.035, 0.055, INK));
  out.push(g.poly('Plane cockpit', [[0.58, 0.64], [0.74, 0.62], [0.8, 0.56], [0.6, 0.56]], INK));
  out.push(g.rect('Plane stripe', -0.72, 0.5, 1.3, 0.045, 0.01, accent));
  [-0.5, -0.32, -0.14, 0.28, 0.44].forEach((u, i) => {
    out.push(g.circle(`Plane window ${i}`, u, 0.615, 0.032, glass));
  });
  out.push(g.rect('Plane door', 0.52, 0.47, 0.09, 0.18, 0.03, shade));
  out.push(g.sparkle('Plane sky sparkle', -0.6, 0.92, 0.035, '#ffd23f'));
  return out;
};

/* ------------------------------- camera-media ------------------------------ */

const cameraMedia: HeroFn = (d, cx, baseY, h, variant) => {
  const v = v3(variant);
  const g = geo(d, cx, baseY, h, 1.4);
  const out: VectorPath[] = [];
  const body = '#37474f', dark = '#263238';

  if (v === 1) {
    // Video camera on a tripod, lens to the left.
    out.push(g.line('Camera tripod leg left', [[0.05, 0.34], [-0.34, 0.02]], dark, 0.045));
    out.push(g.line('Camera tripod leg right', [[0.12, 0.34], [0.52, 0.02]], dark, 0.045));
    out.push(g.line('Camera tripod leg centre', [[0.08, 0.34], [0.1, 0.02]], '#546e7a', 0.04));
    out.push(g.rect('Camera tripod head', -0.06, 0.34, 0.3, 0.09, 0.02, dark));
    out.push(g.rect('Camera video body', -0.24, 0.43, 0.72, 0.34, 0.05, body));
    out.push(g.rect('Camera video shade', 0.28, 0.43, 0.2, 0.34, 0.05, dark));
    out.push(g.poly('Camera lens hood', [[-0.24, 0.48], [-0.52, 0.42], [-0.52, 0.78], [-0.24, 0.72]], dark));
    out.push(g.ellipse('Camera lens glass', -0.5, 0.6, 0.045, 0.13, '#2a7fd9'));
    out.push(g.ellipse('Camera lens shine', -0.515, 0.66, 0.018, 0.05, '#aee3f5'));
    out.push(g.rect('Camera top handle', -0.12, 0.82, 0.44, 0.07, 0.03, dark));
    out.push(g.line('Camera microphone', [[-0.3, 0.86], [0.02, 0.86]], '#546e7a', 0.05));
    out.push(g.circle('Camera mic tip', -0.33, 0.86, 0.045, INK));
    out.push(g.rect('Camera viewfinder', 0.48, 0.6, 0.16, 0.12, 0.03, dark));
    out.push(g.circle('Camera record light', 0.36, 0.68, 0.035, '#d64541'));
    out.push(g.rect('Camera side screen', -0.14, 0.52, 0.3, 0.16, 0.02, '#aee3f5'));
    out.push(g.poly('Camera screen play', [[-0.04, 0.56], [0.06, 0.6], [-0.04, 0.64]], '#ffffff'));
    return out;
  }

  if (v === 2) {
    // Instant camera with a print emerging from the top.
    out.push(g.rect('Camera print', -0.24, 0.72, 0.48, 0.3, 0.015, '#ffffff'));
    out.push(g.rect('Camera print photo', -0.19, 0.8, 0.38, 0.18, 0.01, '#bfe3f2'));
    out.push(g.circle('Camera print sun', -0.1, 0.92, 0.04, '#ffd23f'));
    out.push(g.poly('Camera print hills', [[-0.19, 0.8], [-0.05, 0.9], [0.05, 0.84], [0.19, 0.92], [0.19, 0.8]], '#58a65c'));
    out.push(g.rect('Camera instant body', -0.52, 0.04, 1.04, 0.72, 0.1, '#f2a7b8'));
    out.push(g.rect('Camera instant shade', 0.26, 0.04, 0.26, 0.72, 0.1, '#e58aa0'));
    ['#d64541', '#f07f2e', '#ffd23f'].forEach((c, i) => {
      out.push(g.rect(`Camera rainbow stripe ${i}`, -0.52, 0.14 + i * 0.055, 0.3, 0.055, 0.01, c));
    });
    out.push(g.circle('Camera instant lens rim', 0.12, 0.44, 0.19, '#ffffff'));
    out.push(g.circle('Camera instant lens', 0.12, 0.44, 0.145, dark));
    out.push(g.circle('Camera instant lens glass', 0.12, 0.44, 0.09, '#2a7fd9'));
    out.push(g.circle('Camera instant lens shine', 0.07, 0.5, 0.03, '#aee3f5'));
    out.push(g.rect('Camera instant viewfinder', -0.42, 0.58, 0.16, 0.11, 0.03, dark));
    out.push(g.rect('Camera instant flash', 0.32, 0.6, 0.14, 0.1, 0.03, '#fff3c4'));
    out.push(g.circle('Camera shutter button', -0.38, 0.42, 0.05, '#d64541'));
    out.push(g.rect('Camera print slot', -0.3, 0.7, 0.6, 0.045, 0.02, dark));
    return out;
  }

  // DSLR front view with concentric lens.
  out.push(g.line('Camera strap left', arc(-0.52, 0.62, 0.14, 0.3, Math.PI * 0.5, Math.PI * 1.45, 12), '#6b4a35', 0.03));
  out.push(g.line('Camera strap right', arc(0.52, 0.62, 0.14, 0.3, -Math.PI * 0.45, Math.PI * 0.5, 12), '#6b4a35', 0.03));
  out.push(g.poly('Camera prism hump', [[-0.2, 0.78], [-0.12, 0.94], [0.12, 0.94], [0.2, 0.78]], body));
  out.push(g.rect('Camera hot shoe', -0.08, 0.94, 0.16, 0.045, 0.01, dark));
  out.push(g.rect('Camera body', -0.58, 0.1, 1.16, 0.7, 0.09, body));
  out.push(g.blob('Camera grip', [[0.38, 0.1], [0.58, 0.12], [0.6, 0.5], [0.52, 0.8], [0.38, 0.8]], dark));
  out.push(g.rect('Camera top plate', -0.58, 0.72, 1.16, 0.09, 0.04, dark));
  out.push(g.circle('Camera mode dial', -0.44, 0.85, 0.07, '#546e7a'));
  out.push(g.circle('Camera shutter dial', 0.44, 0.85, 0.06, '#546e7a'));
  out.push(g.circle('Camera shutter button', 0.44, 0.85, 0.028, '#d64541'));
  out.push(g.rect('Camera flash window', -0.5, 0.6, 0.16, 0.09, 0.02, '#fff3c4'));
  out.push(g.circle('Camera af lamp', 0.34, 0.64, 0.03, '#d64541'));
  out.push(g.circle('Camera lens barrel', 0, 0.44, 0.27, dark));
  out.push(g.circle('Camera lens ring', 0, 0.44, 0.215, '#546e7a'));
  out.push(g.circle('Camera lens glass outer', 0, 0.44, 0.165, '#1d3a5f'));
  out.push(g.circle('Camera lens glass', 0, 0.44, 0.11, '#2a7fd9'));
  out.push(g.circle('Camera lens pupil', 0, 0.44, 0.055, INK));
  out.push(g.circle('Camera lens shine', -0.06, 0.52, 0.035, '#aee3f5'));
  out.push(g.rect('Camera body stripe', -0.58, 0.16, 0.2, 0.05, 0.01, '#d64541'));
  return out;
};

export const HEROES_B: Record<string, HeroFn> = {
  rocket,
  planet,
  telescope,
  microscope,
  dna,
  'robot-ai': robotAi,
  smartphone,
  computer,
  'lightbulb-idea': lightbulbIdea,
  'book-education': bookEducation,
  school,
  'hospital-heart': hospitalHeart,
  medicine,
  'brain-mind': brainMind,
  satellite,
  train,
  airplane,
  'camera-media': cameraMedia,
};
