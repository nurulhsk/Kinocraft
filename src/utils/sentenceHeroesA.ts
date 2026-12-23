import type { D, HeroFn, Pt } from './sentenceDraw';
import type { VectorPath } from './vectorForge';

/**
 * Sentence heroes, set A: money / power / society subjects.
 *
 * Every hero is authored in hero-local units: u across, v up from the
 * baseline, 1 unit = the hero height h. u is scaled by (h * H / W) —
 * the same factor D.person uses — so proportions are identical in
 * 16:9 and 9:16. Total width stays within u = +/-0.46 (0.92h), which
 * fits a 9:16 frame at h = 0.55 with margin, and height within v = 0..1.
 * Flat cel-shaded planes only: a base colour, one shade plane, one
 * highlight. Variant 0/1/2 changes structure (open/closed, added
 * element, different pose), never just colour. No text or letters.
 */

type UV = [number, number];

function fr(d: D, cx: number, baseY: number, h: number) {
  const k = (h * d.H) / d.W; // x-fraction per hero unit
  const X = (u: number) => cx + u * k;
  const Y = (v: number) => baseY - v * h;
  const R = (r: number) => (r * h * d.H) / d.S; // short-side fraction per hero unit
  const P = (u: number, v: number): Pt => [X(u), Y(v)];
  const pts = (a: UV[]): Pt[] => a.map(([u, v]) => P(u, v));
  return {
    d, X, Y, R, P,
    poly: (n: string, a: UV[], fill: string) => d.poly(n, pts(a), fill),
    blob: (n: string, a: UV[], fill: string) => d.blob(n, pts(a), fill),
    ell: (n: string, u: number, v: number, ru: number, rv: number, fill: string, stroke = 'none', w = 0) =>
      d.ellipse(n, X(u), Y(v), R(ru), R(rv), fill, stroke, R(w)),
    circ: (n: string, u: number, v: number, r: number, fill: string, stroke = 'none', w = 0) =>
      d.ellipse(n, X(u), Y(v), R(r), R(r), fill, stroke, R(w)),
    /** u = left edge, v = top edge, w/hh in hero units, r corner radius in hero units. */
    rect: (n: string, u: number, v: number, w: number, hh: number, r: number, fill: string) =>
      d.rect(n, X(u), Y(v), w * k, hh * h, r * k, fill),
    line: (n: string, a: UV[], stroke: string, w: number) => d.line(n, pts(a), stroke, R(w)),
    spark: (n: string, u: number, v: number, r: number, fill: string) =>
      d.sparkle(n, X(u), Y(v), R(r), fill),
  };
}
type F = ReturnType<typeof fr>;

const vv = (variant: number) => ((variant % 3) + 3) % 3;
const shadow = (f: F, w = 0.42) => f.ell('Ground shadow', 0, 0.012, w, 0.032, '#c3cfd8');
/** Arc points in hero units, angles in degrees, 90 = top. */
const arc = (cu: number, cv: number, r: number, a0: number, a1: number, n = 10, ry = r): UV[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cu + Math.cos(a) * r, cv + Math.sin(a) * ry] as UV;
  });
const diamond = (u: number, v: number, ru: number, rv: number): UV[] =>
  [[u, v + rv], [u + ru, v], [u, v - rv], [u - ru, v]];

const INK = '#26313d';
const CREAM = '#f6ecd9';
const STONE = '#e8ddc8';

/* ------------------------------------------------------------------ */
/* money-coins: a great coin behind stacked coins                      */
/* ------------------------------------------------------------------ */
const moneyCoins: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [shadow(f)];
  // Great standing coin, back centre.
  o.push(
    f.circ('Great coin rim', -0.02, 0.66, 0.3, '#c98a1e'),
    f.circ('Great coin face', -0.02, 0.66, 0.27, '#f2b63c'),
    f.circ('Great coin ring', -0.02, 0.66, 0.205, 'none', '#c98a1e', 0.016),
    f.spark('Great coin star', -0.02, 0.66, 0.115, '#ffe3a1'),
    f.circ('Great coin centre', -0.02, 0.66, 0.035, '#c98a1e'),
    f.line('Great coin shine', arc(-0.02, 0.66, 0.235, 105, 160, 6), '#ffe9b8', 0.02),
  );
  // Stack of flat coins, front left.
  const stack = (sx: number, n: number, name: string) => {
    for (let i = 0; i < n; i++) {
      const y = 0.02 + i * 0.082;
      o.push(
        f.rect(`${name} coin ${i + 1} side`, sx - 0.185, y + 0.075, 0.37, 0.075, 0.01, i % 2 ? '#d99a26' : '#c98a1e'),
        f.ell(`${name} coin ${i + 1} top`, sx, y + 0.075, 0.185, 0.045, '#f7c65c'),
        f.ell(`${name} coin ${i + 1} ring`, sx, y + 0.075, 0.125, 0.028, 'none', '#d99a26', 0.01),
      );
    }
  };
  stack(-0.24, 3, 'Left stack');
  if (v === 0) {
    stack(0.25, 2, 'Right stack');
    o.push(f.circ('Loose coin', 0.42, 0.06, 0.07, '#f2b63c'), f.circ('Loose coin ring', 0.42, 0.06, 0.045, 'none', '#c98a1e', 0.01));
  } else if (v === 1) {
    // Money bag, front right, instead of the second stack.
    o.push(
      f.blob('Money bag', [[0.1, 0.02], [0.08, 0.2], [0.16, 0.34], [0.2, 0.44], [0.3, 0.44], [0.34, 0.34], [0.42, 0.2], [0.4, 0.02]], '#7d9b76'),
      f.blob('Money bag shade', [[0.3, 0.02], [0.31, 0.3], [0.34, 0.34], [0.42, 0.2], [0.4, 0.02]], '#5f7d58'),
      f.rect('Money bag tie', 0.185, 0.47, 0.13, 0.055, 0.02, '#8a5a33'),
      f.blob('Money bag knot', [[0.2, 0.47], [0.18, 0.56], [0.25, 0.52], [0.32, 0.56], [0.3, 0.47]], '#6d8a64'),
      f.circ('Money bag coin emblem', 0.25, 0.19, 0.075, '#f2b63c'),
      f.circ('Money bag emblem ring', 0.25, 0.19, 0.05, 'none', '#c98a1e', 0.012),
    );
  } else {
    // Coins tumbling down on the right, with motion strokes.
    const fall: UV[] = [[0.34, 0.78], [0.26, 0.58], [0.36, 0.38]];
    fall.forEach(([u, y], i) => {
      o.push(
        f.line(`Falling coin trail ${i + 1}`, [[u - 0.05, y + 0.13], [u - 0.02, y + 0.07]], '#d9c48f', 0.014),
        f.circ(`Falling coin ${i + 1}`, u, y, 0.075, '#f2b63c'),
        f.circ(`Falling coin ${i + 1} ring`, u, y, 0.048, 'none', '#c98a1e', 0.011),
      );
    });
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* bank: columned facade with pediment                                 */
/* ------------------------------------------------------------------ */
const bank: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [
    shadow(f, 0.46),
    f.rect('Bank step low', -0.46, 0.06, 0.92, 0.06, 0.008, '#b7a888'),
    f.rect('Bank step high', -0.41, 0.12, 0.82, 0.06, 0.008, '#c9b995'),
    f.rect('Bank wall', -0.37, 0.72, 0.74, 0.6, 0.01, STONE),
    f.rect('Bank wall shade', 0.19, 0.72, 0.18, 0.6, 0.01, '#d8c9a8'),
    f.rect('Bank window left', -0.275, 0.58, 0.07, 0.26, 0.03, '#33565e'),
    f.rect('Bank window right', 0.205, 0.58, 0.07, 0.26, 0.03, '#33565e'),
  ];
  if (v === 2) {
    // Doors thrown open onto a lit hall.
    o.push(
      f.rect('Bank hall glow', -0.075, 0.54, 0.15, 0.42, 0.05, '#ffd98a'),
      f.poly('Bank door left open', [[-0.075, 0.54], [-0.17, 0.48], [-0.17, 0.12], [-0.075, 0.12]], '#5d4630'),
      f.poly('Bank door right open', [[0.075, 0.54], [0.17, 0.48], [0.17, 0.12], [0.075, 0.12]], '#4c3826'),
      f.circ('Bank hall lamp', 0, 0.44, 0.035, '#fff3cf'),
    );
  } else {
    o.push(
      f.rect('Bank door', -0.07, 0.52, 0.14, 0.4, 0.06, '#5d4630'),
      f.line('Bank door split', [[0, 0.5], [0, 0.13]], '#3e2d1e', 0.012),
      f.circ('Bank door knob left', -0.025, 0.3, 0.014, '#f2b63c'),
      f.circ('Bank door knob right', 0.025, 0.3, 0.014, '#f2b63c'),
    );
  }
  // Four columns, each one I-profile path (capital + shaft + foot).
  [-0.34, -0.14, 0.14, 0.34].forEach((x, i) => {
    const w = 0.045, cap = 0.065;
    o.push(f.poly(`Bank column ${i + 1}`, [
      [x - cap, 0.72], [x + cap, 0.72], [x + cap, 0.685], [x + w, 0.665], [x + w, 0.2],
      [x + cap, 0.175], [x + cap, 0.12], [x - cap, 0.12], [x - cap, 0.175], [x - w, 0.2],
      [x - w, 0.665], [x - cap, 0.685],
    ], '#f3ead2'));
  });
  o.push(
    f.rect('Bank entablature', -0.43, 0.8, 0.86, 0.08, 0.01, '#d8c9a8'),
    f.poly('Bank pediment', [[-0.45, 0.8], [0.45, 0.8], [0, 0.98]], STONE),
    f.poly('Bank pediment inner', [[-0.33, 0.815], [0.33, 0.815], [0, 0.935]], '#f3ead2'),
    f.circ('Bank pediment coin', 0, 0.855, 0.052, '#f2b63c'),
    f.circ('Bank pediment coin ring', 0, 0.855, 0.033, 'none', '#c98a1e', 0.01),
  );
  if (v === 1) {
    o.push(
      f.line('Bank flag pole', [[0, 0.96], [0, 1.0]], INK, 0.012),
      f.poly('Bank flag', [[0, 1.0], [0.22, 0.97], [0, 0.935]], '#b3402f'),
    );
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* chart-growth / chart-fall: presentation board                       */
/* ------------------------------------------------------------------ */
function chartBoard(f: F, accent: string): VectorPath[] {
  return [
    shadow(f, 0.44),
    f.line('Chart stand leg left', [[-0.2, 0.16], [-0.3, 0.0]], '#6b4a35', 0.035),
    f.line('Chart stand leg right', [[0.2, 0.16], [0.3, 0.0]], '#6b4a35', 0.035),
    f.rect('Chart board', -0.44, 0.96, 0.88, 0.82, 0.03, '#fdfaf2'),
    f.rect('Chart board shade', 0.34, 0.96, 0.1, 0.82, 0.03, '#e7dfca'),
    f.rect('Chart panel', -0.38, 0.9, 0.72, 0.66, 0.02, '#eef3f2'),
    f.line('Chart axes', [[-0.34, 0.86], [-0.34, 0.28], [0.3, 0.28]], INK, 0.014),
    f.circ('Chart board pin', 0, 0.925, 0.022, accent),
  ];
}
const chartGrowth: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o = chartBoard(f, '#2e7d5b');
  const tops = [0.42, 0.54, 0.68, 0.84];
  const xs = [-0.28, -0.11, 0.06, 0.19];
  if (v === 1) {
    // Line graph with filled area and plotted points instead of bars.
    const linePts: UV[] = xs.map((x, i) => [x + 0.045, tops[i]]);
    o.push(
      f.poly('Growth area', [...linePts, [0.235, 0.28], [-0.235, 0.28]], '#bfe0cf'),
      f.line('Growth line', linePts, '#2e7d5b', 0.03),
    );
    linePts.forEach(([u, y], i) => o.push(f.circ(`Growth point ${i + 1}`, u, y, 0.032, '#fdfaf2', '#2e7d5b', 0.016)));
    [0.44, 0.6, 0.76].forEach((y, i) =>
      o.push(f.line(`Growth grid ${i + 1}`, [[-0.34, y], [0.3, y]], '#cfe0da', 0.01)));
  } else {
    xs.forEach((x, i) => {
      o.push(
        f.rect(`Growth bar ${i + 1}`, x, tops[i], 0.11, tops[i] - 0.28, 0.012, i === 3 ? '#2e7d5b' : '#57a97e'),
        f.rect(`Growth bar ${i + 1} shade`, x + 0.075, tops[i], 0.035, tops[i] - 0.28, 0.01, i === 3 ? '#22634a' : '#438a66'),
      );
    });
    o.push(
      f.line('Growth arrow', [[-0.3, 0.38], [-0.12, 0.52], [0.05, 0.66], [0.26, 0.87]], '#e08a1e', 0.034),
      f.poly('Growth arrow head', [[0.26, 0.9], [0.15, 0.885], [0.245, 0.79]], '#e08a1e'),
    );
    if (v === 2) {
      o.push(
        f.line('Growth flag pole', [[0.245, 0.84], [0.245, 0.99]], INK, 0.012),
        f.poly('Growth flag', [[0.245, 0.99], [0.38, 0.955], [0.245, 0.92]], '#b3402f'),
        f.circ('Growth coin', -0.3, 0.8, 0.055, '#f2b63c'),
        f.circ('Growth coin ring', -0.3, 0.8, 0.035, 'none', '#c98a1e', 0.01),
      );
    }
  }
  return o;
};
const chartFall: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o = chartBoard(f, '#b3402f');
  const tops = [0.84, 0.68, 0.54, 0.42];
  const xs = [-0.28, -0.11, 0.06, 0.19];
  if (v === 1) {
    const linePts: UV[] = xs.map((x, i) => [x + 0.045, tops[i]]);
    o.push(
      f.poly('Fall area', [...linePts, [0.235, 0.28], [-0.235, 0.28]], '#f2cfc4'),
      f.line('Fall line', linePts, '#b3402f', 0.03),
    );
    linePts.forEach(([u, y], i) => o.push(f.circ(`Fall point ${i + 1}`, u, y, 0.032, '#fdfaf2', '#b3402f', 0.016)));
    [0.44, 0.6, 0.76].forEach((y, i) =>
      o.push(f.line(`Fall grid ${i + 1}`, [[-0.34, y], [0.3, y]], '#e8d5cd', 0.01)));
  } else {
    xs.forEach((x, i) => {
      if (v === 2 && i === 3) {
        // Last bar toppled over.
        o.push(f.poly('Fall toppled bar', [[0.13, 0.28], [0.34, 0.4], [0.38, 0.32], [0.17, 0.2]], '#b3402f'));
        return;
      }
      o.push(
        f.rect(`Fall bar ${i + 1}`, x, tops[i], 0.11, tops[i] - 0.28, 0.012, i === 0 ? '#8f3122' : '#c8553d'),
        f.rect(`Fall bar ${i + 1} shade`, x + 0.075, tops[i], 0.035, tops[i] - 0.28, 0.01, '#a03d2a'),
      );
    });
    o.push(
      f.line('Fall arrow', [[-0.3, 0.88], [-0.12, 0.72], [0.05, 0.58], [0.24, 0.36]], '#26313d', 0.034),
      f.poly('Fall arrow head', [[0.25, 0.33], [0.14, 0.36], [0.245, 0.46]], '#26313d'),
      f.line('Fall board crack', [[0.3, 0.9], [0.24, 0.78], [0.3, 0.7], [0.25, 0.6]], '#b9ac8f', 0.01),
    );
    if (v === 2) {
      o.push(
        f.poly('Fall warning sign', [[-0.42, 0.84], [-0.24, 0.84], [-0.33, 1.0]], '#f2b63c'),
        f.line('Fall warning stem', [[-0.33, 0.95], [-0.33, 0.9]], INK, 0.018),
        f.circ('Fall warning dot', -0.33, 0.87, 0.013, INK),
        f.ell('Fall spilled coin', 0.3, 0.06, 0.13, 0.032, '#f7c65c'),
        f.ell('Fall spilled coin small', 0.08, 0.03, 0.09, 0.024, '#e8a93a'),
      );
    }
  }
  if (v === 0) {
    // Storm cloud gathering over the board.
    o.push(
      f.blob('Fall storm cloud', [[-0.42, 0.94], [-0.44, 1.0], [-0.3, 1.02], [-0.16, 0.99], [-0.18, 0.93], [-0.32, 0.915]], '#7e8b99'),
      f.line('Fall rain left', [[-0.36, 0.9], [-0.39, 0.82]], '#5b7d99', 0.014),
      f.line('Fall rain right', [[-0.24, 0.9], [-0.27, 0.82]], '#5b7d99', 0.014),
    );
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* crown                                                               */
/* ------------------------------------------------------------------ */
const crown: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [];
  if (v === 2) {
    // Crown resting on a tasselled cushion.
    o.push(
      shadow(f, 0.44),
      f.blob('Crown cushion', [[-0.44, 0.04], [-0.46, 0.16], [-0.3, 0.22], [0.3, 0.22], [0.46, 0.16], [0.44, 0.04], [0.2, 0.0], [-0.2, 0.0]], '#7e2a3a'),
      f.line('Cushion trim', [[-0.42, 0.15], [0, 0.2], [0.42, 0.15]], '#d9a441', 0.016),
      f.circ('Cushion tassel left', -0.42, 0.05, 0.035, '#d9a441'),
      f.circ('Cushion tassel right', 0.42, 0.05, 0.035, '#d9a441'),
    );
  } else {
    o.push(shadow(f, 0.4));
  }
  const lift = v === 2 ? 0.1 : 0;
  // Velvet cap behind the points.
  o.push(
    f.blob('Crown velvet', [[-0.35, 0.3 + lift], [-0.37, 0.58 + lift], [-0.18, 0.74 + lift], [0, 0.78 + lift], [0.18, 0.74 + lift], [0.37, 0.58 + lift], [0.35, 0.3 + lift]], '#9c2b3f'),
    f.blob('Crown velvet shade', [[0.08, 0.3 + lift], [0.1, 0.72 + lift], [0.18, 0.74 + lift], [0.37, 0.58 + lift], [0.35, 0.3 + lift]], '#7e2233'),
  );
  const spikes = v === 1
    ? [{ x: -0.34, top: 0.66 }, { x: -0.17, top: 0.8 }, { x: 0, top: 0.88 }, { x: 0.17, top: 0.8 }, { x: 0.34, top: 0.66 }]
    : [{ x: -0.29, top: 0.74 }, { x: 0, top: 0.9 }, { x: 0.29, top: 0.74 }];
  const halfW = v === 1 ? 0.085 : 0.13;
  spikes.forEach((s, i) => {
    const top = s.top + lift - (v === 2 ? 0.09 : 0);
    o.push(f.poly(`Crown point ${i + 1}`, [[s.x - halfW, 0.34 + lift], [s.x, top], [s.x + halfW, 0.34 + lift]], '#f2b63c'));
    if (v !== 1) o.push(f.poly(`Crown point ${i + 1} shade`, [[s.x, 0.34 + lift], [s.x, top], [s.x + halfW, 0.34 + lift]], '#d99a26'));
    o.push(f.circ(`Crown orb ${i + 1}`, s.x, top + 0.035, 0.042, '#f7c65c'));
  });
  if (v === 1) {
    // Cross crowning the centre orb.
    o.push(
      f.rect('Crown cross upright', -0.018, 1.0, 0.036, 0.09, 0.008, '#d99a26'),
      f.rect('Crown cross bar', -0.05, 0.975, 0.1, 0.032, 0.008, '#d99a26'),
    );
  }
  o.push(
    f.rect('Crown band', -0.4, 0.36 + lift, 0.8, 0.2, 0.04, '#f2b63c'),
    f.rect('Crown band shade', -0.4, 0.22 + lift, 0.8, 0.06, 0.03, '#d99a26'),
    f.rect('Crown rim', -0.42, 0.16 + lift, 0.84, 0.07, 0.03, '#c98a1e'),
  );
  const gems: [number, string][] = v === 1
    ? [[-0.3, '#2e7d8c'], [-0.15, '#b3402f'], [0, '#7e2a8c'], [0.15, '#b3402f'], [0.3, '#2e7d8c']]
    : [[-0.24, '#2e7d8c'], [0, '#b3402f'], [0.24, '#2e7d8c']];
  gems.forEach(([x, col], i) =>
    o.push(f.poly(`Crown jewel ${i + 1}`, diamond(x, 0.27 + lift, 0.045, 0.062), col)));
  return o;
};

/* ------------------------------------------------------------------ */
/* parliament: domed assembly house                                    */
/* ------------------------------------------------------------------ */
const parliament: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [
    shadow(f, 0.46),
    f.rect('Parliament step low', -0.46, 0.055, 0.92, 0.055, 0.008, '#a99a7d'),
    f.rect('Parliament step high', -0.42, 0.11, 0.84, 0.055, 0.008, '#bcae8e'),
    f.rect('Parliament block', -0.42, 0.54, 0.84, 0.43, 0.01, '#e3d5b8'),
    f.rect('Parliament block shade', 0.24, 0.54, 0.18, 0.43, 0.01, '#cdbb96'),
    f.rect('Parliament cornice', -0.45, 0.6, 0.9, 0.06, 0.01, '#bcae8e'),
  ];
  if (v === 2) {
    // Flanking towers with conical caps.
    [-0.36, 0.36].forEach((x, i) => {
      o.push(
        f.rect(`Parliament tower ${i + 1}`, x - 0.085, 0.76, 0.17, 0.65, 0.01, i ? '#d5c39e' : '#e3d5b8'),
        f.poly(`Parliament tower cap ${i + 1}`, [[x - 0.1, 0.76], [x + 0.1, 0.76], [x, 0.94]], '#3f6b6e'),
        f.rect(`Parliament tower window ${i + 1}`, x - 0.03, 0.68, 0.06, 0.14, 0.03, '#33565e'),
      );
    });
  } else {
    [-0.32, -0.19, 0.19, 0.32].forEach((x, i) =>
      o.push(f.rect(`Parliament window ${i + 1}`, x - 0.04, 0.46, 0.08, 0.24, 0.035, '#33565e')));
  }
  o.push(
    f.rect('Parliament door', -0.065, 0.42, 0.13, 0.31, 0.055, '#5d4630'),
    f.line('Parliament door split', [[0, 0.4], [0, 0.12]], '#3e2d1e', 0.011),
    f.rect('Parliament drum', -0.17, 0.72, 0.34, 0.12, 0.01, '#d5c39e'),
    f.blob('Parliament dome', [[-0.21, 0.7], [-0.2, 0.86], [-0.1, 0.95], [0, 0.97], [0.1, 0.95], [0.2, 0.86], [0.21, 0.7]], '#3f6b6e'),
    f.blob('Parliament dome shade', [[0.04, 0.7], [0.05, 0.95], [0.1, 0.95], [0.2, 0.86], [0.21, 0.7]], '#315557'),
    f.line('Parliament dome rib left', arc(0, 0.7, 0.13, 15, 165, 8, 0.26), '#5b8a8d', 0.012),
    f.line('Parliament finial stem', [[0, 0.96], [0, 1.0]], INK, 0.012),
  );
  if (v === 0) {
    // Clock face set into the drum.
    o.push(
      f.circ('Parliament clock', 0, 0.66, 0.055, CREAM, INK, 0.012),
      f.line('Parliament clock hand hour', [[0, 0.66], [0.028, 0.685]], INK, 0.012),
      f.line('Parliament clock hand minute', [[0, 0.66], [-0.01, 0.7]], INK, 0.012),
      f.circ('Parliament finial orb', 0, 0.995, 0.02, '#d9a441'),
    );
  } else if (v === 1) {
    o.push(
      f.poly('Parliament flag', [[0, 1.0], [0.19, 0.972], [0, 0.94]], '#b3402f'),
      f.poly('Parliament flag stripe', [[0, 0.972], [0.19, 0.972], [0, 0.955]], '#f6ecd9'),
    );
  } else {
    o.push(f.circ('Parliament finial orb', 0, 0.995, 0.02, '#d9a441'));
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* justice-scales                                                      */
/* ------------------------------------------------------------------ */
const justiceScales: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const tilt = v === 1 ? 0.09 : 0; // left pan sinks under its load
  const beamY = 0.82, leftY = beamY - tilt, rightY = beamY + tilt;
  const panY = (side: number) => (side < 0 ? leftY : rightY) - 0.24;
  const o: VectorPath[] = [
    shadow(f, 0.4),
    f.rect('Scales plinth', -0.27, 0.09, 0.54, 0.09, 0.015, '#8a6d3b'),
    f.rect('Scales plinth top', -0.19, 0.17, 0.38, 0.08, 0.015, '#a8843f'),
    f.rect('Scales pillar', -0.038, 0.8, 0.076, 0.63, 0.01, '#c9a24b'),
    f.rect('Scales pillar shade', 0.012, 0.8, 0.026, 0.63, 0.01, '#a8843f'),
    f.rect('Scales capital', -0.09, 0.86, 0.18, 0.06, 0.015, '#a8843f'),
    f.circ('Scales finial', 0, 0.93, 0.045, '#c9a24b'),
    f.spark('Scales finial star', 0, 0.93, 0.028, '#ffe3a1'),
    f.line('Scales beam', [[-0.3, leftY], [0.3, rightY]], '#8a6d3b', 0.032),
    f.circ('Scales pivot', 0, beamY, 0.04, '#6d5626'),
  ];
  [-1, 1].forEach((side) => {
    const x = side * 0.3, y = panY(side), name = side < 0 ? 'left' : 'right';
    o.push(
      f.line(`Scales ${name} hanger outer`, [[x, side < 0 ? leftY : rightY], [x - side * 0.15, y + 0.01]], '#6d5626', 0.012),
      f.line(`Scales ${name} hanger inner`, [[x, side < 0 ? leftY : rightY], [x + side * 0.15, y + 0.01]], '#6d5626', 0.012),
      f.blob(`Scales ${name} pan`, [[x - 0.16, y], [x + 0.16, y], [x + 0.1, y - 0.085], [x, y - 0.11], [x - 0.1, y - 0.085]], '#c9a24b'),
      f.ell(`Scales ${name} pan rim`, x, y, 0.16, 0.028, '#e3bc5e'),
    );
  });
  if (v === 0) {
    // Balanced: a coin stack in each pan.
    [-0.3, 0.3].forEach((x, i) =>
      o.push(f.ell(`Scales pan coins ${i + 1}`, x, panY(i ? 1 : -1) + 0.025, 0.09, 0.032, '#f2b63c')));
  } else if (v === 1) {
    // Heavy weights drag the left pan down; right pan empty.
    [0.13, 0.1, 0.07].forEach((w, i) =>
      o.push(f.rect(`Scales weight ${i + 1}`, -0.3 - w / 2, panY(-1) + 0.05 + i * 0.055, w, 0.055, 0.01, i % 2 ? '#5b6672' : '#454f5a')));
  } else {
    // Law book and gavel at the foot of the pillar.
    o.push(
      f.poly('Scales book cover', [[-0.44, 0.16], [-0.18, 0.2], [-0.18, 0.05], [-0.44, 0.02]], '#7e2a3a'),
      f.poly('Scales book pages', [[-0.42, 0.145], [-0.2, 0.18], [-0.2, 0.065], [-0.42, 0.035]], CREAM),
      f.line('Scales gavel handle', [[0.2, 0.03], [0.36, 0.16]], '#8a5a33', 0.032),
      f.poly('Scales gavel head', [[0.3, 0.2], [0.42, 0.13], [0.38, 0.05], [0.26, 0.12]], '#6d4525'),
    );
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* soldier-shield                                                      */
/* ------------------------------------------------------------------ */
const soldierShield: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [shadow(f, 0.4)];
  if (v === 2) {
    // Spear with banner planted beside him.
    o.push(
      f.line('Soldier spear shaft', [[0.4, 0.0], [0.4, 0.92]], '#6b4a35', 0.028),
      f.poly('Soldier spear head', [[0.355, 0.9], [0.445, 0.9], [0.4, 1.0]], '#9fb2bf'),
      f.poly('Soldier banner', [[0.4, 0.88], [0.24, 0.82], [0.4, 0.72]], '#b3402f'),
    );
  }
  o.push(
    f.blob('Soldier shoulders', [[-0.34, 0.34], [-0.32, 0.56], [-0.14, 0.66], [0.14, 0.66], [0.32, 0.56], [0.34, 0.34]], '#4a5d4e'),
    f.rect('Soldier neck', -0.055, 0.72, 0.11, 0.12, 0.02, '#c98d64'),
    f.circ('Soldier face', 0, 0.79, 0.155, '#e0a878'),
    f.blob('Soldier helmet', [[-0.19, 0.82], [-0.185, 0.95], [-0.09, 1.01], [0.09, 1.01], [0.185, 0.95], [0.19, 0.82], [0.08, 0.86], [-0.08, 0.86]], '#7d8b99'),
    f.blob('Soldier helmet shade', [[0.05, 0.86], [0.06, 1.0], [0.09, 1.01], [0.185, 0.95], [0.19, 0.82], [0.08, 0.86]], '#64727f'),
    f.rect('Soldier helmet brim', -0.21, 0.845, 0.42, 0.045, 0.02, '#5b6875'),
    f.rect('Soldier nose guard', -0.02, 0.82, 0.04, 0.11, 0.01, '#7d8b99'),
    f.circ('Soldier eye left', -0.065, 0.775, 0.016, INK),
    f.circ('Soldier eye right', 0.065, 0.775, 0.016, INK),
    f.line('Soldier mouth', [[-0.04, 0.695], [0.04, 0.695]], '#8a5a3a', 0.014),
  );
  if (v === 1) {
    // Plume crest over the helmet.
    o.push(
      f.blob('Soldier plume crest', [[-0.17, 0.93], [-0.1, 1.01], [0.08, 1.01], [0.17, 0.93], [0.07, 0.955], [-0.07, 0.955]], '#b3402f'),
      f.blob('Soldier plume shade', [[0.02, 0.955], [0.08, 1.01], [0.17, 0.93], [0.07, 0.955]], '#97352a'),
    );
  }
  // The great shield, front and centre.
  const shieldPts = (s: number, top: number): UV[] => [
    [-0.3 * s, top], [0.3 * s, top], [0.3 * s, top - 0.26 * s], [0.2 * s, top - 0.44 * s],
    [0, top - 0.56 * s], [-0.2 * s, top - 0.44 * s], [-0.3 * s, top - 0.26 * s],
  ];
  o.push(
    f.poly('Shield outer', shieldPts(1, 0.58), '#8a6d3b'),
    f.poly('Shield field', shieldPts(0.88, 0.555), '#b3402f'),
    f.poly('Shield field shade', [[0.03, 0.555], [0.264, 0.555], [0.264, 0.33], [0.176, 0.17], [0.03, 0.08]], '#97352a'),
    f.spark('Shield star', 0, 0.38, 0.13, '#f2d492'),
    f.circ('Shield boss', 0, 0.38, 0.045, '#8a6d3b'),
  );
  if (v === 0) {
    o.push(
      f.circ('Shield rivet low', 0, 0.13, 0.02, '#e3bc5e'),
      f.circ('Shield rivet left', -0.22, 0.51, 0.02, '#e3bc5e'),
      f.circ('Shield rivet right', 0.22, 0.51, 0.02, '#e3bc5e'),
    );
  } else {
    o.push(
      f.circ('Shield rivet left', -0.22, 0.51, 0.02, '#e3bc5e'),
      f.circ('Shield rivet right', 0.22, 0.51, 0.02, '#e3bc5e'),
      f.circ('Shield rivet low', 0, 0.13, 0.02, '#e3bc5e'),
    );
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* monument-history: memorial column                                   */
/* ------------------------------------------------------------------ */
const monumentHistory: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [
    shadow(f, 0.44),
    f.rect('Monument step low', -0.44, 0.05, 0.88, 0.05, 0.008, '#a99a7d'),
    f.rect('Monument step high', -0.36, 0.1, 0.72, 0.05, 0.008, '#bcae8e'),
    f.rect('Monument plinth', -0.24, 0.3, 0.48, 0.2, 0.01, '#d5c39e'),
    f.rect('Monument plaque', -0.13, 0.25, 0.26, 0.11, 0.01, '#8a6d3b'),
    f.spark('Monument plaque star', 0, 0.195, 0.035, '#f2d492'),
  ];
  if (v === 2) {
    // Ruined column: jagged break, a fallen drum, a bird on top.
    o.push(
      f.poly('Monument broken shaft', [[-0.13, 0.3], [-0.11, 0.66], [-0.04, 0.6], [0.02, 0.7], [0.08, 0.62], [0.11, 0.68], [0.13, 0.3]], '#e3d5b8'),
      f.poly('Monument broken shade', [[0.03, 0.3], [0.04, 0.64], [0.08, 0.62], [0.11, 0.68], [0.13, 0.3]], '#cdbb96'),
      f.line('Monument crack', [[-0.05, 0.58], [0.0, 0.48], [-0.04, 0.38]], '#a99a7d', 0.012),
      f.rect('Monument fallen drum', 0.18, 0.17, 0.22, 0.13, 0.02, '#d5c39e'),
      f.ell('Monument fallen drum end', 0.4, 0.105, 0.035, 0.065, '#bcae8e'),
      f.ell('Monument bird body', 0.0, 0.73, 0.07, 0.045, '#5b7d99'),
      f.circ('Monument bird head', 0.065, 0.775, 0.032, '#5b7d99'),
      f.poly('Monument bird tail', [[-0.06, 0.72], [-0.14, 0.78], [-0.05, 0.68]], '#46637c'),
      f.blob('Monument ivy', [[-0.14, 0.3], [-0.16, 0.44], [-0.08, 0.5], [-0.04, 0.4], [-0.06, 0.3]], '#5f7d58'),
    );
    return o;
  }
  o.push(
    f.poly('Monument shaft', [[-0.13, 0.3], [-0.1, 0.72], [0.1, 0.72], [0.13, 0.3]], '#e3d5b8'),
    f.poly('Monument shaft shade', [[0.03, 0.3], [0.035, 0.72], [0.1, 0.72], [0.13, 0.3]], '#cdbb96'),
    f.line('Monument fluting left', [[-0.06, 0.34], [-0.045, 0.68]], '#cdbb96', 0.012),
    f.line('Monument fluting right', [[0.06, 0.34], [0.045, 0.68]], '#cdbb96', 0.012),
    f.rect('Monument capital', -0.16, 0.78, 0.32, 0.06, 0.01, '#bcae8e'),
    // Winged figure crowning the column.
    f.poly('Monument statue wing left', [[-0.03, 0.85], [-0.27, 1.0], [-0.24, 0.88], [-0.28, 0.82], [-0.13, 0.79]], '#7d8b99'),
    f.poly('Monument statue wing right', [[0.03, 0.85], [0.27, 1.0], [0.24, 0.88], [0.28, 0.82], [0.13, 0.79]], '#64727f'),
    f.poly('Monument statue robe', [[-0.09, 0.78], [-0.055, 0.9], [0.055, 0.9], [0.09, 0.78]], '#93a5b3'),
    f.circ('Monument statue head', 0, 0.94, 0.05, '#93a5b3'),
  );
  if (v === 0) {
    // Torch held high, flame lit.
    o.push(
      f.line('Monument torch arm', [[0.04, 0.88], [0.14, 0.95]], '#93a5b3', 0.03),
      f.line('Monument torch stem', [[0.14, 0.93], [0.14, 0.96]], '#6d4525', 0.022),
      f.blob('Monument flame', [[0.1, 0.95], [0.12, 0.995], [0.16, 1.0], [0.18, 0.965], [0.15, 0.94]], '#e08a1e'),
      f.blob('Monument flame core', [[0.125, 0.955], [0.14, 0.985], [0.16, 0.965], [0.145, 0.95]], '#ffd970'),
    );
  } else {
    // Laurel wreath held out in both hands.
    o.push(
      f.line('Monument wreath arm left', [[-0.04, 0.88], [-0.12, 0.84]], '#93a5b3', 0.03),
      f.line('Monument wreath arm right', [[0.04, 0.88], [0.12, 0.84]], '#93a5b3', 0.03),
      f.circ('Monument wreath', 0, 0.83, 0.085, 'none', '#5f7d58', 0.035),
      f.poly('Monument wreath ribbon', [[-0.03, 0.76], [0.03, 0.76], [0, 0.7]], '#b3402f'),
    );
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* clock-time                                                          */
/* ------------------------------------------------------------------ */
const clockTime: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [shadow(f, 0.4)];
  const cy = v === 1 ? 0.68 : 0.56;
  const cr = v === 1 ? 0.27 : 0.33;
  if (v === 1) {
    // Pendulum wall clock in a wooden case.
    o.push(
      f.rect('Clock case', -0.3, 1.0, 0.6, 0.98, 0.05, '#6d4525'),
      f.rect('Clock case shade', 0.16, 1.0, 0.14, 0.98, 0.05, '#59391d'),
      f.rect('Clock case glass', -0.2, 0.42, 0.4, 0.36, 0.03, '#cfe0e2'),
      f.line('Clock pendulum rod', [[0, 0.42], [0.07, 0.14]], '#8a6d3b', 0.016),
      f.circ('Clock pendulum bob', 0.075, 0.12, 0.055, '#c9a24b'),
    );
  } else if (v === 0) {
    // Alarm clock bells and handle.
    o.push(
      f.line('Clock handle', arc(0, 0.82, 0.16, 20, 160, 8, 0.13), '#5b6875', 0.024),
      f.blob('Clock bell left', [[-0.38, 0.8], [-0.4, 0.92], [-0.28, 0.97], [-0.18, 0.88], [-0.24, 0.79]], '#c8553d'),
      f.blob('Clock bell right', [[0.38, 0.8], [0.4, 0.92], [0.28, 0.97], [0.18, 0.88], [0.24, 0.79]], '#b3402f'),
      f.line('Clock bell stem left', [[-0.2, 0.8], [-0.26, 0.72]], '#5b6875', 0.024),
      f.line('Clock bell stem right', [[0.2, 0.8], [0.26, 0.72]], '#5b6875', 0.024),
      f.line('Clock leg left', [[-0.18, 0.28], [-0.26, 0.04]], '#5b6875', 0.032),
      f.line('Clock leg right', [[0.18, 0.28], [0.26, 0.04]], '#5b6875', 0.032),
    );
  } else {
    o.push(
      f.line('Clock leg left', [[-0.3, 0.3], [-0.36, 0.04]], '#5b6875', 0.032),
      f.line('Clock leg right', [[-0.02, 0.26], [0.02, 0.04]], '#5b6875', 0.032),
    );
  }
  const fx = v === 2 ? -0.12 : 0;
  o.push(
    f.circ('Clock rim', fx, cy, cr, '#33565e'),
    f.circ('Clock face', fx, cy, cr * 0.86, CREAM),
    f.line('Clock rim shine', arc(fx, cy, cr * 0.93, 100, 155, 6), '#5b8a8d', 0.02),
  );
  [90, 0, 270, 180].forEach((a, i) => {
    const rad = (a * Math.PI) / 180;
    o.push(f.circ(`Clock tick ${i + 1}`, fx + Math.cos(rad) * cr * 0.7, cy + Math.sin(rad) * cr * 0.7, 0.02, INK));
  });
  const hands: [UV, UV] = v === 0
    ? [[fx, cy + cr * 0.55], [fx + cr * 0.5, cy - cr * 0.28]]
    : v === 1
      ? [[fx + cr * 0.42, cy + cr * 0.4], [fx - cr * 0.55, cy + cr * 0.18]]
      : [[fx - cr * 0.3, cy + cr * 0.5], [fx + cr * 0.58, cy + cr * 0.1]];
  o.push(
    f.line('Clock hour hand', [[fx, cy], hands[0]], INK, 0.032),
    f.line('Clock minute hand', [[fx, cy], hands[1]], '#b3402f', 0.024),
    f.circ('Clock centre pin', fx, cy, 0.032, '#b3402f'),
  );
  if (v === 2) {
    // Hourglass standing beside the clock, sand running.
    const hx = 0.32;
    o.push(
      f.rect('Hourglass top', hx - 0.11, 0.62, 0.22, 0.045, 0.015, '#6d4525'),
      f.rect('Hourglass base', hx - 0.11, 0.045, 0.22, 0.045, 0.015, '#6d4525'),
      f.poly('Hourglass glass top', [[hx - 0.09, 0.575], [hx + 0.09, 0.575], [hx + 0.02, 0.34], [hx - 0.02, 0.34]], '#cfe0e2'),
      f.poly('Hourglass glass bottom', [[hx - 0.02, 0.3], [hx + 0.02, 0.3], [hx + 0.09, 0.045], [hx - 0.09, 0.045]], '#cfe0e2'),
      f.poly('Hourglass sand top', [[hx - 0.06, 0.52], [hx + 0.06, 0.52], [hx, 0.36]], '#e8a93a'),
      f.poly('Hourglass sand pile', [[hx - 0.07, 0.045], [hx + 0.07, 0.045], [hx, 0.16]], '#e8a93a'),
      f.line('Hourglass sand stream', [[hx, 0.34], [hx, 0.16]], '#e8a93a', 0.012),
    );
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* key-lock: padlock and key                                           */
/* ------------------------------------------------------------------ */
const keyLock: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [shadow(f, 0.38)];
  if (v === 2) {
    // Door plate behind the lock.
    o.push(
      f.rect('Lock door plate', -0.42, 0.98, 0.84, 0.96, 0.04, '#7a5c3e'),
      f.rect('Lock door plate shade', 0.26, 0.98, 0.16, 0.96, 0.04, '#654c31'),
      f.line('Lock door plank left', [[-0.21, 0.96], [-0.21, 0.04]], '#654c31', 0.014),
      f.line('Lock door plank right', [[0.21, 0.96], [0.21, 0.04]], '#654c31', 0.014),
    );
  }
  // Shackle: closed arc, or swung open in variant 1.
  if (v === 1) {
    o.push(
      f.line('Lock shackle open', arc(0.1, 0.62, 0.21, -10, 150, 12), '#9fb2bf', 0.075),
      f.line('Lock shackle shine', arc(0.1, 0.62, 0.235, 60, 140, 6), '#d7e4ec', 0.02),
      f.spark('Lock open sparkle', -0.34, 0.82, 0.055, '#ffd970'),
      f.spark('Lock open sparkle small', 0.38, 0.95, 0.04, '#ffd970'),
    );
  } else {
    o.push(
      f.line('Lock shackle', arc(0, 0.58, 0.21, 0, 180, 12), '#9fb2bf', 0.075),
      f.line('Lock shackle shine', arc(0, 0.58, 0.235, 95, 160, 6), '#d7e4ec', 0.02),
    );
  }
  o.push(
    f.rect('Lock body', -0.31, 0.6, 0.62, 0.56, 0.09, '#d9a441'),
    f.rect('Lock body shade', 0.13, 0.6, 0.18, 0.56, 0.09, '#bc862c'),
    f.rect('Lock top plate', -0.31, 0.6, 0.62, 0.09, 0.04, '#bc862c'),
    f.line('Lock body shine', [[-0.23, 0.48], [-0.23, 0.16]], '#ffe3a1', 0.024),
    f.circ('Lock rivet left', -0.22, 0.13, 0.022, '#8a6d3b'),
    f.circ('Lock rivet right', 0.22, 0.13, 0.022, '#8a6d3b'),
    f.circ('Lock keyhole round', 0, 0.38, 0.062, '#3e2d1e'),
    f.poly('Lock keyhole slot', [[-0.032, 0.36], [0.032, 0.36], [0.05, 0.2], [-0.05, 0.2]], '#3e2d1e'),
  );
  if (v === 2) {
    // Key inserted in the keyhole, bow out to the right.
    o.push(
      f.line('Key shaft inserted', [[0.02, 0.34], [0.3, 0.2]], '#c9a24b', 0.045),
      f.circ('Key bow inserted', 0.35, 0.16, 0.08, 'none', '#c9a24b', 0.04),
      f.line('Key tooth inserted', [[0.16, 0.26], [0.2, 0.17]], '#c9a24b', 0.035),
    );
  } else {
    // Key lying across the foot of the lock.
    o.push(
      f.circ('Key bow', -0.35, 0.1, 0.08, 'none', '#c9a24b', 0.04),
      f.line('Key shaft', [[-0.28, 0.1], [0.3, 0.1]], '#c9a24b', 0.045),
      f.rect('Key tooth tall', 0.2, 0.1, 0.045, 0.1, 0.01, '#c9a24b'),
      f.rect('Key tooth short', 0.28, 0.1, 0.045, 0.07, 0.01, '#c9a24b'),
    );
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* handshake                                                           */
/* ------------------------------------------------------------------ */
const handshake: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [shadow(f, 0.4)];
  if (v === 0) {
    // Signed agreement sheet beneath the clasp.
    o.push(
      f.poly('Handshake agreement', [[-0.3, 0.2], [0.3, 0.26], [0.34, 0.02], [-0.26, 0.0]], '#fdfaf2'),
      f.line('Handshake agreement line top', [[-0.2, 0.16], [0.18, 0.2]], '#b9c4cc', 0.014),
      f.line('Handshake agreement line low', [[-0.2, 0.1], [0.1, 0.13]], '#b9c4cc', 0.014),
      f.circ('Handshake agreement seal', 0.2, 0.07, 0.04, '#b3402f'),
    );
  }
  if (v === 2) {
    // Third hand rising from below to join the clasp.
    o.push(
      f.poly('Handshake third sleeve', [[-0.13, 0.0], [-0.08, 0.3], [0.1, 0.3], [0.15, 0.0]], '#3f6b6e'),
      f.poly('Handshake third cuff', [[-0.09, 0.34], [0.11, 0.34], [0.1, 0.27], [-0.08, 0.27]], CREAM),
      f.blob('Handshake third hand', [[-0.07, 0.33], [-0.06, 0.42], [0.03, 0.45], [0.09, 0.4], [0.08, 0.33]], '#a86a42'),
    );
  }
  // Sleeves sweeping in from the top corners.
  o.push(
    f.poly('Handshake sleeve left', [[-0.46, 0.98], [-0.2, 0.82], [-0.06, 0.6], [-0.24, 0.46], [-0.46, 0.58]], '#33506e'),
    f.poly('Handshake sleeve left shade', [[-0.46, 0.98], [-0.34, 0.9], [-0.3, 0.52], [-0.46, 0.58]], '#28405a'),
    f.poly('Handshake sleeve right', [[0.46, 0.98], [0.2, 0.82], [0.06, 0.6], [0.24, 0.46], [0.46, 0.58]], '#7e2a3a'),
    f.poly('Handshake sleeve right shade', [[0.46, 0.98], [0.34, 0.9], [0.3, 0.52], [0.46, 0.58]], '#66212f'),
    f.poly('Handshake cuff left', [[-0.13, 0.68], [-0.02, 0.57], [-0.13, 0.45], [-0.24, 0.54]], CREAM),
    f.poly('Handshake cuff right', [[0.13, 0.68], [0.02, 0.57], [0.13, 0.45], [0.24, 0.54]], CREAM),
    // Forearms meeting at the centre.
    f.blob('Handshake forearm left', [[-0.17, 0.64], [-0.01, 0.58], [0.08, 0.44], [-0.03, 0.33], [-0.17, 0.45]], '#e0a878'),
    f.blob('Handshake forearm right', [[0.17, 0.64], [0.01, 0.58], [-0.08, 0.44], [0.03, 0.33], [0.17, 0.45]], '#a86a42'),
    // Clasped hands: one mass, thumbs over the top, fingers curled under.
    f.blob('Handshake clasp', [[-0.18, 0.52], [-0.1, 0.63], [0.1, 0.63], [0.19, 0.52], [0.16, 0.35], [0.03, 0.27], [-0.13, 0.3], [-0.19, 0.41]], '#c98d64'),
    f.blob('Handshake thumb left', [[-0.16, 0.54], [-0.06, 0.64], [0.04, 0.6], [-0.04, 0.5], [-0.13, 0.48]], '#e0a878'),
    f.blob('Handshake thumb right', [[0.16, 0.54], [0.06, 0.64], [-0.04, 0.6], [0.04, 0.5], [0.13, 0.48]], '#a86a42'),
  );
  // Curled fingers wrapping the underside.
  [-0.11, -0.037, 0.037, 0.11].forEach((x, i) =>
    o.push(f.blob(`Handshake finger ${i + 1}`, [[x - 0.034, 0.42], [x - 0.032, 0.3], [x + 0.012, 0.25], [x + 0.036, 0.32], [x + 0.034, 0.42]], i % 2 ? '#a86a42' : '#e0a878')));
  o.push(
    f.line('Handshake finger crease left', [[-0.073, 0.4], [-0.073, 0.3]], '#8a5a3a', 0.01),
    f.line('Handshake finger crease right', [[0.073, 0.4], [0.073, 0.3]], '#7a4c2c', 0.01),
  );
  if (v === 1) {
    // Wristwatch on the left wrist, sparkles over the deal.
    o.push(
      f.poly('Handshake watch strap', [[-0.19, 0.64], [-0.1, 0.68], [-0.05, 0.58], [-0.14, 0.54]], '#5d4630'),
      f.circ('Handshake watch face', -0.12, 0.61, 0.045, CREAM, '#8a6d3b', 0.018),
      f.spark('Handshake sparkle', 0, 0.78, 0.055, '#ffd970'),
      f.spark('Handshake sparkle small', 0.3, 0.68, 0.04, '#ffd970'),
    );
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* crowd                                                               */
/* ------------------------------------------------------------------ */
const crowd: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [shadow(f, 0.46)];
  const skins = ['#e0a878', '#a86a42', '#c98d64', '#8a5a3a', '#e8b48c'];
  const hairs = ['#2e2620', '#4a3524', '#1e1a16', '#5d4630', '#2e2620'];
  // Back row: five heads over a shared shoulder band.
  o.push(f.blob('Crowd back shoulders', [[-0.46, 0.5], [-0.44, 0.66], [-0.2, 0.7], [0.2, 0.7], [0.44, 0.66], [0.46, 0.5]], '#5b7d99'));
  [-0.36, -0.18, 0, 0.18, 0.36].forEach((x, i) => {
    const y = 0.78 + (i % 2) * 0.05;
    o.push(
      f.circ(`Crowd back head ${i + 1}`, x, y, 0.085, skins[i]),
      f.blob(`Crowd back hair ${i + 1}`, [[x - 0.085, y + 0.01], [x - 0.07, y + 0.085], [x, y + 0.1], [x + 0.07, y + 0.085], [x + 0.085, y + 0.01], [x + 0.04, y + 0.045], [x - 0.04, y + 0.045]], hairs[i]),
    );
  });
  // Front row: three busts.
  const clothes = ['#b3402f', '#2e7d5b', '#33506e'];
  [-0.29, 0, 0.29].forEach((x, i) => {
    o.push(
      f.blob(`Crowd front body ${i + 1}`, [[x - 0.15, 0.0], [x - 0.14, 0.24], [x - 0.08, 0.34], [x + 0.08, 0.34], [x + 0.14, 0.24], [x + 0.15, 0.0]], clothes[i]),
      f.circ(`Crowd front head ${i + 1}`, x, 0.46, 0.105, skins[(i + 2) % 5]),
    );
    if (v === 2 && i !== 1) {
      // Flat caps on the outer two.
      o.push(
        f.blob(`Crowd cap ${i + 1}`, [[x - 0.11, 0.52], [x - 0.09, 0.6], [x + 0.09, 0.6], [x + 0.11, 0.52]], '#454f5a'),
      );
    } else {
      o.push(f.blob(`Crowd front hair ${i + 1}`, [[x - 0.105, 0.475], [x - 0.09, 0.575], [x, 0.59], [x + 0.09, 0.575], [x + 0.105, 0.475], [x + 0.05, 0.52], [x - 0.05, 0.52]], hairs[(i + 1) % 5]));
    }
  });
  if (v === 1) {
    // Two flags waved over the crowd.
    o.push(
      f.line('Crowd flag pole left', [[-0.4, 0.55], [-0.42, 1.0]], '#6b4a35', 0.018),
      f.poly('Crowd flag left', [[-0.42, 1.0], [-0.2, 0.96], [-0.42, 0.9]], '#e08a1e'),
      f.line('Crowd flag pole right', [[0.4, 0.55], [0.42, 1.0]], '#6b4a35', 0.018),
      f.poly('Crowd flag right', [[0.42, 1.0], [0.2, 0.96], [0.42, 0.9]], '#2e7d8c'),
    );
  } else if (v === 2) {
    // Arms raised in cheer.
    o.push(
      f.line('Crowd raised arm left', [[-0.4, 0.26], [-0.43, 0.5]], '#b3402f', 0.055),
      f.circ('Crowd raised hand left', -0.42, 0.53, 0.04, skins[2]),
      f.line('Crowd raised arm right', [[0.4, 0.26], [0.43, 0.5]], '#33506e', 0.055),
      f.circ('Crowd raised hand right', 0.42, 0.53, 0.04, skins[4]),
    );
  } else {
    o.push(
      f.spark('Crowd sparkle left', -0.42, 0.96, 0.04, '#ffd970'),
      f.spark('Crowd sparkle right', 0.42, 0.96, 0.04, '#ffd970'),
    );
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* worker-tools                                                        */
/* ------------------------------------------------------------------ */
const workerTools: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [
    shadow(f, 0.42),
    // Torso in hi-vis vest over a shirt.
    f.blob('Worker torso', [[-0.26, 0.18], [-0.25, 0.5], [-0.13, 0.62], [0.13, 0.62], [0.25, 0.5], [0.26, 0.18]], '#33506e'),
    f.poly('Worker vest left', [[-0.24, 0.2], [-0.23, 0.5], [-0.12, 0.6], [-0.03, 0.56], [-0.03, 0.2]], '#e08a1e'),
    f.poly('Worker vest right', [[0.24, 0.2], [0.23, 0.5], [0.12, 0.6], [0.03, 0.56], [0.03, 0.2]], '#cf7a14'),
    f.rect('Worker vest stripe', -0.24, 0.34, 0.48, 0.055, 0.01, '#f2d492'),
    f.poly('Worker collar', [[-0.07, 0.62], [0.07, 0.62], [0, 0.52]], CREAM),
    f.circ('Worker face', 0, 0.77, 0.145, '#e0a878'),
    f.circ('Worker eye left', -0.055, 0.765, 0.015, INK),
    f.circ('Worker eye right', 0.055, 0.765, 0.015, INK),
    f.line('Worker smile', arc(0, 0.735, 0.05, 210, 330, 6, 0.035), '#8a5a3a', 0.014),
    // Hard hat.
    f.blob('Worker hard hat', [[-0.165, 0.83], [-0.15, 0.95], [-0.06, 1.0], [0.06, 1.0], [0.15, 0.95], [0.165, 0.83]], '#f2b63c'),
    f.rect('Worker hard hat ridge', -0.035, 1.01, 0.07, 0.09, 0.02, '#d99a26'),
    f.rect('Worker hard hat brim', -0.2, 0.845, 0.4, 0.04, 0.018, '#d99a26'),
    // Left arm down to the toolbox.
    f.line('Worker arm left sleeve', [[-0.22, 0.52], [-0.34, 0.34]], '#33506e', 0.09),
    f.line('Worker arm left', [[-0.34, 0.34], [-0.3, 0.2]], '#e0a878', 0.065),
  ];
  // Right arm raised, holding the variant's tool.
  o.push(
    f.line('Worker arm right sleeve', [[0.22, 0.52], [0.36, 0.62]], '#33506e', 0.09),
    f.line('Worker arm right', [[0.36, 0.62], [0.34, 0.78]], '#e0a878', 0.065),
    f.circ('Worker hand right', 0.34, 0.79, 0.042, '#e0a878'),
  );
  if (v === 0) {
    // Open-ended wrench held high.
    o.push(
      f.line('Worker wrench handle', [[0.34, 0.76], [0.38, 0.9]], '#9fb2bf', 0.05),
      f.line('Worker wrench jaw', arc(0.385, 0.94, 0.052, 75, 395, 14), '#9fb2bf', 0.045),
    );
  } else if (v === 1) {
    // Claw hammer.
    o.push(
      f.line('Worker hammer handle', [[0.34, 0.75], [0.38, 0.95]], '#8a5a33', 0.042),
      f.poly('Worker hammer head', [[0.3, 1.0], [0.46, 1.0], [0.46, 0.92], [0.3, 0.92]], '#5b6875'),
      f.poly('Worker hammer claw', [[0.3, 1.0], [0.22, 0.98], [0.24, 0.9], [0.3, 0.92]], '#454f5a'),
    );
  } else {
    // Cordless drill.
    o.push(
      f.rect('Worker drill body', 0.2, 0.95, 0.18, 0.11, 0.03, '#2e7d8c'),
      f.poly('Worker drill chuck', [[0.38, 0.93], [0.43, 0.9], [0.38, 0.87]], '#454f5a'),
      f.line('Worker drill bit', [[0.43, 0.9], [0.46, 0.9]], '#9fb2bf', 0.014),
      f.poly('Worker drill grip', [[0.28, 0.85], [0.36, 0.85], [0.34, 0.72], [0.27, 0.72]], '#22616d'),
    );
  }
  // Toolbox at his feet, tools poking out in variant 2.
  o.push(
    f.line('Worker toolbox handle', arc(-0.05, 0.17, 0.14, 15, 165, 8, 0.09), '#5b6875', 0.028),
    f.rect('Worker toolbox', -0.34, 0.17, 0.58, 0.17, 0.025, '#b3402f'),
    f.rect('Worker toolbox lid', -0.34, 0.17, 0.58, 0.055, 0.025, '#97352a'),
  );
  if (v !== 2) o.push(f.rect('Worker toolbox latch', -0.1, 0.135, 0.1, 0.07, 0.012, '#e3bc5e'));
  return o;
};

/* ------------------------------------------------------------------ */
/* briefcase-office                                                    */
/* ------------------------------------------------------------------ */
const briefcaseOffice: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [shadow(f, 0.44)];
  if (v === 2) {
    // Office skyline rising behind the case.
    const towers: [number, number, number][] = [[-0.44, 0.2, 0.78], [-0.2, 0.24, 0.95], [0.08, 0.2, 0.84], [0.3, 0.16, 0.68]];
    towers.forEach(([x, w, top], i) =>
      o.push(f.rect(`Briefcase skyline ${i + 1}`, x, top, w, top, 0.01, i % 2 ? '#7e93a8' : '#93a9bc')));
    [[-0.36, 0.66], [-0.1, 0.8], [0.16, 0.7], [-0.1, 0.62]].forEach(([x, y], i) =>
      o.push(f.rect(`Briefcase skyline window ${i + 1}`, x, y, 0.055, 0.07, 0.008, '#ffe3a1')));
  }
  if (v === 1) {
    // Case open: lid back, papers and a laptop inside.
    o.push(
      f.poly('Briefcase open lid', [[-0.4, 0.52], [-0.34, 0.94], [0.34, 0.94], [0.4, 0.52]], '#7a4c2c'),
      f.poly('Briefcase open lid inner', [[-0.33, 0.56], [-0.28, 0.88], [0.28, 0.88], [0.33, 0.56]], '#a86a42'),
      f.poly('Briefcase paper left', [[-0.3, 0.5], [-0.26, 0.8], [-0.05, 0.78], [-0.08, 0.5]], '#fdfaf2'),
      f.poly('Briefcase paper right', [[0.02, 0.5], [0.08, 0.76], [0.28, 0.72], [0.24, 0.5]], '#f1e8d2'),
      f.line('Briefcase paper lines', [[-0.22, 0.68], [-0.11, 0.67]], '#b9c4cc', 0.014),
      f.rect('Briefcase laptop', -0.16, 0.62, 0.32, 0.2, 0.015, '#454f5a'),
      f.rect('Briefcase laptop screen', -0.12, 0.58, 0.24, 0.13, 0.01, '#7fc4d4'),
    );
  }
  const bodyTop = v === 1 ? 0.52 : 0.66;
  o.push(
    f.rect('Briefcase body', -0.42, bodyTop, 0.84, bodyTop - 0.04, 0.05, '#8a5a33'),
    f.rect('Briefcase body shade', 0.24, bodyTop, 0.18, bodyTop - 0.04, 0.05, '#71482a'),
    f.rect('Briefcase base band', -0.42, 0.12, 0.84, 0.08, 0.03, '#71482a'),
  );
  if (v !== 1) {
    o.push(
      f.poly('Briefcase flap', [[-0.42, 0.66], [0.42, 0.66], [0.42, 0.44], [0.2, 0.36], [-0.2, 0.36], [-0.42, 0.44]], '#9c6a3d'),
      f.line('Briefcase stitching', [[-0.36, 0.6], [-0.36, 0.47], [-0.18, 0.41], [0.18, 0.41], [0.36, 0.47], [0.36, 0.6]], '#e8cba0', 0.012),
      f.line('Briefcase handle', arc(0, 0.66, 0.17, 10, 170, 10, 0.15), '#5d3d22', 0.05),
      f.rect('Briefcase handle mount left', -0.2, 0.7, 0.07, 0.08, 0.012, '#c9a24b'),
      f.rect('Briefcase handle mount right', 0.13, 0.7, 0.07, 0.08, 0.012, '#c9a24b'),
    );
  }
  o.push(
    f.rect('Briefcase centre strap', -0.055, bodyTop, 0.11, bodyTop - 0.04, 0.01, '#71482a'),
    f.rect('Briefcase buckle', -0.075, 0.42, 0.15, 0.11, 0.02, '#e3bc5e'),
    f.rect('Briefcase buckle hole', -0.04, 0.395, 0.08, 0.06, 0.012, '#8a5a33'),
    f.rect('Briefcase latch left', -0.34, 0.5, 0.09, 0.07, 0.012, '#c9a24b'),
    f.rect('Briefcase latch right', 0.25, 0.5, 0.09, 0.07, 0.012, '#c9a24b'),
    f.poly('Briefcase corner left', [[-0.42, 0.16], [-0.3, 0.16], [-0.42, 0.04]], '#5d3d22'),
    f.poly('Briefcase corner right', [[0.42, 0.16], [0.3, 0.16], [0.42, 0.04]], '#5d3d22'),
  );
  if (v === 0) {
    // Necktie draped over the case: office, unmistakably.
    o.push(
      f.poly('Briefcase tie knot', [[0.23, 0.7], [0.33, 0.7], [0.305, 0.6], [0.255, 0.6]], '#33506e'),
      f.poly('Briefcase tie blade', [[0.255, 0.6], [0.305, 0.6], [0.33, 0.3], [0.28, 0.22], [0.23, 0.3]], '#3f6285'),
      f.line('Briefcase tie stripe', [[0.248, 0.48], [0.318, 0.42]], '#e8a93a', 0.02),
    );
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* map-globe                                                           */
/* ------------------------------------------------------------------ */
const mapGlobe: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [shadow(f, 0.38)];
  const gy = 0.58, gr = 0.35;
  o.push(
    f.line('Globe axis', [[-0.3, gy - 0.42], [0.3, gy + 0.42]], '#8a6d3b', 0.022),
    f.line('Globe stand arc', arc(0, gy, 0.41, 195, 345, 12), '#8a6d3b', 0.035),
    f.rect('Globe stand stem', -0.035, 0.14, 0.07, 0.1, 0.01, '#6d5626'),
    f.rect('Globe stand base', -0.2, 0.055, 0.4, 0.055, 0.02, '#8a6d3b'),
    f.circ('Globe ocean', 0, gy, gr, '#4a90b8'),
    f.blob('Globe ocean shade', [[0.12, gy - 0.32], [0.3, gy - 0.18], [0.34, gy + 0.08], [0.22, gy + 0.27], [0.1, gy + 0.3], [0.16, gy]], '#3a7a9e'),
  );
  // Continents, kept inside the disc.
  const lands: UV[][] = [
    [[-0.28, 0.78], [-0.16, 0.86], [-0.05, 0.8], [-0.1, 0.68], [-0.2, 0.66], [-0.28, 0.7]],
    [[-0.16, 0.6], [-0.06, 0.62], [-0.05, 0.46], [-0.12, 0.34], [-0.18, 0.44]],
    [[0.02, 0.84], [0.16, 0.86], [0.22, 0.76], [0.12, 0.7], [0.03, 0.74]],
    [[0.06, 0.66], [0.18, 0.64], [0.2, 0.5], [0.12, 0.4], [0.05, 0.5]],
    [[0.2, 0.44], [0.29, 0.42], [0.27, 0.34], [0.19, 0.36]],
  ];
  lands.forEach((pts, i) => o.push(f.blob(`Globe continent ${i + 1}`, pts, i % 2 ? '#7d9b76' : '#8fae7e')));
  o.push(
    f.line('Globe equator', arc(0, gy, gr, 180, 360, 12, 0.09), '#cfe6f2', 0.011),
    f.ell('Globe meridian', 0, gy, 0.17, gr, 'none', '#cfe6f2', 0.011),
    f.line('Globe shine', arc(0, gy, 0.29, 105, 155, 6), '#bfe0f2', 0.024),
  );
  if (v === 1) {
    // Location pin dropped on the map.
    o.push(
      f.ell('Globe pin pulse', -0.12, 0.74, 0.11, 0.04, 'none', '#e08a1e', 0.016),
      f.blob('Globe pin', [[-0.12, 0.74], [-0.19, 0.86], [-0.17, 0.97], [-0.07, 0.97], [-0.05, 0.86]], '#b3402f'),
      f.circ('Globe pin hole', -0.12, 0.9, 0.038, CREAM),
    );
  } else if (v === 2) {
    // Orbit ring with a small satellite.
    const ring: UV[] = Array.from({ length: 25 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      const ex = Math.cos(a) * 0.47, ey = Math.sin(a) * 0.15;
      const tilt = -0.32;
      return [ex * Math.cos(tilt) - ey * Math.sin(tilt), gy + ex * Math.sin(tilt) + ey * Math.cos(tilt)] as UV;
    });
    o.push(
      f.line('Globe orbit ring', ring, '#e08a1e', 0.016),
      f.rect('Globe satellite body', 0.26, 0.86, 0.09, 0.07, 0.012, '#9fb2bf'),
      f.poly('Globe satellite panel left', [[0.26, 0.85], [0.16, 0.89], [0.16, 0.8], [0.26, 0.79]], '#33506e'),
      f.poly('Globe satellite panel right', [[0.35, 0.85], [0.45, 0.89], [0.45, 0.8], [0.35, 0.79]], '#33506e'),
    );
  } else {
    o.push(
      f.spark('Globe sparkle', -0.4, 0.9, 0.045, '#ffd970'),
      f.spark('Globe sparkle small', 0.42, 0.78, 0.035, '#ffd970'),
    );
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* bridge                                                              */
/* ------------------------------------------------------------------ */
const bridge: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [];
  // River below.
  [0.16, 0.09, 0.02].forEach((y, i) => {
    const pts: UV[] = Array.from({ length: 9 }, (_, j) =>
      [-0.46 + j * 0.115, y + Math.sin(j * 1.6 + i) * 0.014] as UV);
    o.push(f.line(`Bridge wave ${i + 1}`, pts, i % 2 ? '#7fb6cc' : '#5b9db8', 0.022));
  });
  if (v === 2) {
    // Stone arch bridge instead of a suspension span.
    o.push(
      f.line('Bridge arch', arc(0, 0.18, 0.4, 15, 165, 14, 0.34), '#bcae8e', 0.11),
      f.line('Bridge arch inner', arc(0, 0.18, 0.33, 20, 160, 12, 0.27), '#a99a7d', 0.03),
    );
    [-0.28, -0.14, 0, 0.14, 0.28].forEach((x, i) => {
      const archTop = 0.18 + 0.34 * Math.sqrt(Math.max(0, 1 - (x / 0.4) ** 2));
      o.push(f.rect(`Bridge spandrel ${i + 1}`, x - 0.025, 0.56, 0.05, 0.56 - archTop + 0.04, 0.008, '#cdbb96'));
    });
    o.push(
      f.rect('Bridge abutment left', -0.46, 0.42, 0.12, 0.42, 0.01, '#a99a7d'),
      f.rect('Bridge abutment right', 0.34, 0.42, 0.12, 0.42, 0.01, '#a99a7d'),
    );
  } else {
    // Twin towers and suspension cables.
    [-0.3, 0.3].forEach((x, i) => {
      o.push(
        f.rect(`Bridge tower ${i + 1}`, x - 0.055, 0.94, 0.11, 0.78, 0.012, i ? '#a03d2a' : '#b3402f'),
        f.rect(`Bridge tower cap ${i + 1}`, x - 0.075, 0.98, 0.15, 0.045, 0.012, '#7e2a1e'),
        f.rect(`Bridge tower crossbeam ${i + 1}`, x - 0.055, 0.72, 0.11, 0.045, 0.008, '#7e2a1e'),
      );
    });
    const cable: UV[] = [[-0.46, 0.5], [-0.38, 0.78], [-0.3, 0.94], [-0.15, 0.7], [0, 0.63], [0.15, 0.7], [0.3, 0.94], [0.38, 0.78], [0.46, 0.5]];
    o.push(f.line('Bridge main cable', cable, INK, 0.02));
    [-0.15, 0, 0.15].forEach((x, i) => {
      const top = x === 0 ? 0.63 : 0.7;
      o.push(f.line(`Bridge suspender ${i + 1}`, [[x, top], [x, 0.47]], INK, 0.011));
    });
  }
  const deckY = v === 2 ? 0.62 : 0.47;
  o.push(
    f.rect('Bridge deck', -0.46, deckY, 0.92, 0.07, 0.012, '#454f5a'),
    f.line('Bridge railing', [[-0.46, deckY + 0.055], [0.46, deckY + 0.055]], '#9fb2bf', 0.014),
    f.rect('Bridge road dash left', -0.3, deckY - 0.028, 0.12, 0.018, 0.006, '#f2d492'),
    f.rect('Bridge road dash right', 0.18, deckY - 0.028, 0.12, 0.018, 0.006, '#f2d492'),
  );
  if (v === 0) {
    // Sailboat passing underneath.
    o.push(
      f.poly('Bridge boat hull', [[-0.14, 0.14], [0.14, 0.14], [0.09, 0.05], [-0.09, 0.05]], '#7a4c2c'),
      f.line('Bridge boat mast', [[0, 0.14], [0, 0.38]], '#5d3d22', 0.018),
      f.poly('Bridge boat sail', [[0.015, 0.37], [0.015, 0.16], [0.13, 0.16]], CREAM),
      f.poly('Bridge boat jib', [[-0.015, 0.34], [-0.015, 0.16], [-0.1, 0.16]], '#e8a93a'),
    );
  } else if (v === 1) {
    // Car crossing the deck.
    o.push(
      f.blob('Bridge car body', [[-0.2, deckY + 0.02], [-0.19, deckY + 0.1], [-0.08, deckY + 0.13], [0.12, deckY + 0.13], [0.2, deckY + 0.08], [0.2, deckY + 0.02]], '#2e7d8c'),
      f.blob('Bridge car cabin', [[-0.11, deckY + 0.12], [-0.05, deckY + 0.21], [0.07, deckY + 0.21], [0.12, deckY + 0.12]], '#bfe0ec'),
      f.circ('Bridge car wheel left', -0.11, deckY + 0.02, 0.04, INK),
      f.circ('Bridge car wheel right', 0.12, deckY + 0.02, 0.04, INK),
    );
  } else {
    // Lanterns along the arch bridge parapet.
    [-0.32, 0, 0.32].forEach((x, i) => {
      o.push(
        f.line(`Bridge lantern post ${i + 1}`, [[x, deckY], [x, deckY + 0.13]], INK, 0.016),
        f.circ(`Bridge lantern ${i + 1}`, x, deckY + 0.17, 0.038, '#ffd98a'),
      );
    });
  }
  return o;
};

/* ------------------------------------------------------------------ */
/* lighthouse                                                          */
/* ------------------------------------------------------------------ */
const lighthouse: HeroFn = (d, cx, baseY, h, variant) => {
  const f = fr(d, cx, baseY, h);
  const v = vv(variant);
  const o: VectorPath[] = [];
  if (v === 0) {
    // Light beams sweeping out either side.
    o.push(
      f.poly('Lighthouse beam left', [[-0.06, 0.86], [-0.46, 0.98], [-0.46, 0.74]], '#ffe9a8'),
      f.poly('Lighthouse beam right', [[0.06, 0.86], [0.46, 0.98], [0.46, 0.74]], '#ffe9a8'),
    );
  }
  // Rocks and sea.
  o.push(
    f.blob('Lighthouse rock left', [[-0.46, 0.0], [-0.44, 0.12], [-0.28, 0.17], [-0.14, 0.1], [-0.16, 0.0]], '#7e8b99'),
    f.blob('Lighthouse rock right', [[0.46, 0.0], [0.44, 0.1], [0.3, 0.15], [0.16, 0.08], [0.18, 0.0]], '#64727f'),
    f.line('Lighthouse wave left', [[-0.46, 0.045], [-0.36, 0.065], [-0.26, 0.045], [-0.16, 0.065]], '#7fb6cc', 0.02),
    f.line('Lighthouse wave right', [[0.16, 0.04], [0.26, 0.06], [0.36, 0.04], [0.46, 0.06]], '#7fb6cc', 0.02),
  );
  // Tapered striped tower: four stacked bands.
  const bands: [number, number, string][] = [
    [0.08, 0.26, '#b3402f'], [0.26, 0.44, '#f6ecd9'], [0.44, 0.6, '#b3402f'], [0.6, 0.74, '#f6ecd9'],
  ];
  const halfAt = (y: number) => 0.17 - (y - 0.08) * 0.09;
  bands.forEach(([y0, y1, col], i) => {
    o.push(
      f.poly(`Lighthouse band ${i + 1}`, [[-halfAt(y0), y0], [halfAt(y0), y0], [halfAt(y1), y1], [-halfAt(y1), y1]], col),
      f.poly(`Lighthouse band ${i + 1} shade`, [[halfAt(y0) * 0.35, y0], [halfAt(y0), y0], [halfAt(y1), y1], [halfAt(y1) * 0.35, y1]], i % 2 ? '#e0d2b2' : '#97352a'),
    );
  });
  o.push(
    f.rect('Lighthouse door', -0.045, 0.24, 0.09, 0.16, 0.04, '#33565e'),
    f.circ('Lighthouse window', 0, 0.52, 0.035, '#33565e'),
    f.rect('Lighthouse gallery', -0.16, 0.78, 0.32, 0.045, 0.012, '#454f5a'),
    f.line('Lighthouse railing', [[-0.15, 0.8], [-0.15, 0.85], [0.15, 0.85], [0.15, 0.8]], '#454f5a', 0.014),
    f.rect('Lighthouse lamp room', -0.09, 0.92, 0.18, 0.14, 0.015, v === 0 ? '#ffd98a' : '#bfe0ec'),
    f.circ('Lighthouse lamp', 0, 0.85, 0.045, v === 0 ? '#fff3cf' : '#7fb6cc'),
    f.poly('Lighthouse roof', [[-0.13, 0.92], [0.13, 0.92], [0, 0.99]], '#b3402f'),
    f.circ('Lighthouse finial', 0, 0.99, 0.02, '#454f5a'),
  );
  if (v === 1) {
    // Fishing boat riding the swell beside the rocks.
    o.push(
      f.poly('Lighthouse boat hull', [[0.2, 0.16], [0.46, 0.16], [0.41, 0.07], [0.25, 0.07]], '#33506e'),
      f.line('Lighthouse boat mast', [[0.33, 0.16], [0.33, 0.36]], '#5d3d22', 0.016),
      f.poly('Lighthouse boat sail', [[0.345, 0.35], [0.345, 0.18], [0.44, 0.18]], CREAM),
      f.circ('Lighthouse boat lamp', 0.33, 0.38, 0.025, '#ffd98a'),
    );
  } else if (v === 2) {
    // Daytime: flag on the gallery, gulls overhead.
    o.push(
      f.line('Lighthouse flag pole', [[0.14, 0.78], [0.14, 0.94]], INK, 0.012),
      f.poly('Lighthouse flag', [[0.14, 0.94], [0.3, 0.915], [0.14, 0.885]], '#2e7d8c'),
      ...d.birds('Lighthouse gulls', f.X(-0.3), f.Y(0.94), 0.9, '#5b7d99'),
    );
  }
  return o;
};

export const HEROES_A: Record<string, HeroFn> = {
  'money-coins': moneyCoins,
  bank,
  'chart-growth': chartGrowth,
  'chart-fall': chartFall,
  crown,
  parliament,
  'justice-scales': justiceScales,
  'soldier-shield': soldierShield,
  'monument-history': monumentHistory,
  'clock-time': clockTime,
  'key-lock': keyLock,
  handshake,
  crowd,
  'worker-tools': workerTools,
  'briefcase-office': briefcaseOffice,
  'map-globe': mapGlobe,
  bridge,
  lighthouse,
};
