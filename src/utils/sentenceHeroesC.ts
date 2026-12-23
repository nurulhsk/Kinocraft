import type { D, HeroFn } from './sentenceDraw';
import type { VectorPath } from './vectorForge';
import { drawPerson } from './drawingPeople';

/**
 * Sentence heroes, set C: nature, animals, places and everyday life.
 *
 * Every hero is drawn in a local isotropic unit space: u runs left/right,
 * v runs up from the base (0 at baseY, 1 at the top of the hero height h).
 * One unit is h*H physical pixels on both axes (width factor (h*H)/W, as in
 * person()), so proportions hold in 16:9 and 9:16. Flat cel-shaded planes,
 * limited palette, no gradients, no text. Variant 0/1/2 changes a real
 * structural detail of the subject, not just its colour.
 */

type UV = [number, number];

function kit(d: D, cx: number, baseY: number, h: number) {
  const w = (h * d.H) / d.W;
  const X = (u: number) => cx + u * w;
  const Y = (v: number) => baseY - v * h;
  const pts = (a: UV[]): UV[] => a.map(([u, v]) => [X(u), Y(v)]);
  const rad = (r: number) => (r * h * d.H) / d.S;
  return {
    w, X, Y,
    poly: (n: string, a: UV[], f: string) => d.poly(n, pts(a), f),
    blob: (n: string, a: UV[], f: string) => d.blob(n, pts(a), f),
    ell: (n: string, u: number, v: number, ru: number, rv: number, f: string, stroke = 'none', sw = 0) =>
      d.ellipse(n, X(u), Y(v), rad(ru), rad(rv), f, stroke, rad(sw)),
    circ: (n: string, u: number, v: number, r: number, f: string) =>
      d.ellipse(n, X(u), Y(v), rad(r), rad(r), f),
    /** Rounded rect given by left u, top v, width/height in units. */
    rect: (n: string, u: number, vTop: number, wu: number, hv: number, r: number, f: string) =>
      d.rect(n, X(u), Y(vTop), wu * w, hv * h, r * w, f),
    line: (n: string, a: UV[], c: string, wd: number) => d.line(n, pts(a), c, rad(wd)),
    spark: (n: string, u: number, v: number, r: number, f: string) => d.sparkle(n, X(u), Y(v), rad(r), f),
  };
}
type K = ReturnType<typeof kit>;

/** Star / spiky disc points around (cu, cv), alternating outer/inner radius. */
function star(cu: number, cv: number, rOut: number, rIn: number, spikes: number, rot = Math.PI / 2): UV[] {
  const a: UV[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? rOut : rIn;
    const t = rot + (i / (spikes * 2)) * Math.PI * 2;
    a.push([cu + Math.cos(t) * r, cv + Math.sin(t) * r]);
  }
  return a;
}

/* ------------------------------------------------------------------ wave */
const oceanWave: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  if (variant === 1) {
    // A second, smaller crest rising behind the main wave.
    p.push(k.blob('Back wave', [[-0.88, 0.1], [-0.9, 0.55], [-0.68, 0.9], [-0.3, 1.0], [0.02, 0.88], [-0.05, 0.6], [-0.3, 0.66], [-0.42, 0.4], [-0.3, 0.12]], '#7fc4d8'));
    p.push(k.blob('Back wave foam', [[-0.68, 0.9], [-0.3, 1.02], [0.04, 0.9], [-0.08, 0.78], [-0.38, 0.84], [-0.58, 0.76]], '#eaf7fa'));
  }
  p.push(k.blob('Wave body', [[-0.82, 0], [-0.85, 0.38], [-0.63, 0.74], [-0.26, 0.94], [0.22, 1.0], [0.62, 0.89], [0.83, 0.63], [0.72, 0.36], [0.83, 0.16], [0.82, 0]], '#146b8a'));
  p.push(k.blob('Wave shade plane', [[-0.82, 0], [-0.85, 0.38], [-0.63, 0.74], [-0.36, 0.89], [-0.3, 0.5], [-0.42, 0.16], [-0.36, 0]], '#0d4f6b'));
  p.push(k.blob('Wave inner curl', [[-0.02, 0.14], [0.04, 0.58], [0.34, 0.82], [0.68, 0.71], [0.73, 0.45], [0.5, 0.55], [0.3, 0.5], [0.24, 0.24]], '#2a9db8'));
  if (variant === 2) {
    // Hollow barrel tunnel through the curl.
    p.push(k.ell('Barrel tunnel', 0.22, 0.42, 0.27, 0.25, '#083d54'));
    p.push(k.ell('Barrel tunnel light', 0.3, 0.46, 0.16, 0.15, '#1b7d9c'));
  }
  p.push(k.blob('Foam crest', [[-0.63, 0.74], [-0.26, 0.97], [0.22, 1.03], [0.62, 0.91], [0.85, 0.64], [0.68, 0.59], [0.44, 0.78], [0.04, 0.83], [-0.36, 0.78], [-0.56, 0.61]], '#ffffff'));
  p.push(k.poly('Foam fingers', [[0.56, 0.79], [0.88, 0.73], [0.68, 0.62], [0.9, 0.52], [0.66, 0.47], [0.84, 0.33], [0.58, 0.35], [0.5, 0.6]], '#eaf7fa'));
  p.push(k.line('Wave stripe upper', [[-0.55, 0.52], [-0.2, 0.66], [0.2, 0.66]], '#7fc4d8', 0.035));
  p.push(k.line('Wave stripe lower', [[-0.6, 0.3], [-0.15, 0.42], [0.35, 0.38]], '#2a9db8', 0.035));
  p.push(k.blob('Base foam', [[-0.84, 0.03], [-0.5, 0.13], [-0.1, 0.04], [0.3, 0.14], [0.65, 0.05], [0.84, 0.11], [0.84, 0], [-0.84, 0]], '#dff2f7'));
  p.push(k.circ('Foam bubble left', -0.48, 0.2, 0.045, '#ffffff'));
  p.push(k.circ('Foam bubble right', 0.52, 0.22, 0.055, '#ffffff'));
  p.push(k.circ('Foam bubble crest', 0.12, 0.9, 0.04, '#ffffff'));
  const spray: UV[] = variant === 1 ? [[0.78, 0.92], [0.9, 0.8]] : [[0.72, 0.98], [0.88, 0.88], [0.94, 0.7]];
  spray.forEach(([u, v], i) => p.push(k.circ(`Spray drop ${i + 1}`, u, v, 0.035 - i * 0.006, '#bfe6f2')));
  return p;
};

/* ------------------------------------------------------------------ ship */
const shipBoat: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  if (variant === 0) {
    p.push(k.line('Rigging bow', [[0.02, 0.97], [0.66, 0.34]], '#5b4632', 0.014));
    p.push(k.line('Rigging stern', [[0.02, 0.97], [-0.62, 0.34]], '#5b4632', 0.014));
    p.push(k.poly('Main sail', [[0.07, 0.36], [0.07, 0.94], [0.6, 0.4]], '#f6ecd8'));
    p.push(k.poly('Main sail shade', [[0.07, 0.36], [0.07, 0.94], [0.3, 0.52]], '#e3d3b4'));
    p.push(k.poly('Fore sail', [[-0.03, 0.38], [-0.03, 0.86], [-0.52, 0.42]], '#e8836b'));
    p.push(k.poly('Fore sail shade', [[-0.03, 0.38], [-0.03, 0.86], [-0.26, 0.5]], '#d96a50'));
    p.push(k.rect('Mast', -0.015, 0.99, 0.045, 0.66, 0.01, '#6b4a35'));
    p.push(k.poly('Flag', [[0.03, 0.99], [0.26, 0.94], [0.03, 0.88]], '#c8433c'));
  } else if (variant === 1) {
    p.push(k.circ('Smoke puff large', -0.34, 0.92, 0.11, '#cfd6da'));
    p.push(k.circ('Smoke puff small', -0.52, 0.99, 0.075, '#e3e8eb'));
    p.push(k.rect('Funnel', -0.2, 0.86, 0.17, 0.34, 0.02, '#37414a'));
    p.push(k.rect('Funnel band', -0.2, 0.86, 0.17, 0.09, 0.02, '#c8433c'));
    p.push(k.rect('Cabin block', -0.48, 0.62, 0.78, 0.3, 0.03, '#f2ede2'));
    p.push(k.rect('Cabin roof', -0.52, 0.66, 0.86, 0.06, 0.02, '#8a5a3b'));
    [-0.36, -0.14, 0.08].forEach((u, i) => p.push(k.rect(`Cabin window ${i + 1}`, u, 0.56, 0.12, 0.12, 0.02, '#2a6b8a')));
    p.push(k.rect('Bridge mast', 0.42, 0.82, 0.035, 0.5, 0.01, '#6b4a35'));
    p.push(k.poly('Bridge flag', [[0.46, 0.82], [0.66, 0.77], [0.46, 0.72]], '#2a6b8a'));
  } else {
    // Fishing boat: wheelhouse, lantern pole, draped net and crates.
    p.push(k.rect('Wheelhouse', -0.42, 0.66, 0.44, 0.34, 0.03, '#f2ede2'));
    p.push(k.rect('Wheelhouse roof', -0.47, 0.7, 0.54, 0.06, 0.02, '#146b8a'));
    p.push(k.rect('Wheelhouse window', -0.32, 0.6, 0.24, 0.14, 0.02, '#2a6b8a'));
    p.push(k.rect('Lantern pole', 0.34, 0.88, 0.035, 0.56, 0.01, '#6b4a35'));
    p.push(k.circ('Lantern glow', 0.36, 0.82, 0.075, '#f4c95d'));
    p.push(k.circ('Lantern core', 0.36, 0.82, 0.04, '#f8e3a1'));
    p.push(k.blob('Fishing net', [[0.42, 0.6], [0.78, 0.52], [0.8, 0.3], [0.55, 0.24], [0.4, 0.38]], '#8fae94'));
    p.push(k.line('Net mesh a', [[0.44, 0.56], [0.78, 0.34]], '#5f7f66', 0.012));
    p.push(k.line('Net mesh b', [[0.78, 0.5], [0.46, 0.3]], '#5f7f66', 0.012));
    p.push(k.rect('Fish crate', 0.06, 0.44, 0.24, 0.13, 0.015, '#b07a45'));
    p.push(k.rect('Fish crate top', 0.06, 0.44, 0.24, 0.04, 0.015, '#8a5a3b'));
  }
  p.push(k.blob('Hull', [[-0.74, 0.34], [0.74, 0.34], [0.58, 0.08], [0.3, 0.02], [-0.42, 0.02], [-0.62, 0.1]], '#8a5a3b'));
  p.push(k.blob('Hull shade', [[0.1, 0.34], [0.74, 0.34], [0.58, 0.08], [0.3, 0.02], [0.08, 0.02]], '#71472c'));
  p.push(k.rect('Deck rim', -0.76, 0.38, 1.52, 0.07, 0.02, '#c8433c'));
  [-0.42, -0.12, 0.18].forEach((u, i) => {
    p.push(k.circ(`Porthole ${i + 1}`, u, 0.2, 0.045, '#f4c95d'));
  });
  p.push(k.blob('Water at hull', [[-0.88, 0.05], [-0.55, 0.13], [-0.2, 0.05], [0.18, 0.13], [0.52, 0.05], [0.88, 0.11], [0.88, 0], [-0.88, 0]], '#2a9db8'));
  p.push(k.circ('Wake foam', 0.68, 0.1, 0.04, '#dff2f7'));
  return p;
};

/* ------------------------------------------------------------------ fish */
const fish: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  if (variant === 2) {
    // Round puffer fish with spikes and spots.
    p.push(k.poly('Puffer spikes', star(-0.05, 0.52, 0.52, 0.42, 14), '#d9a441'));
    p.push(k.circ('Puffer body', -0.05, 0.52, 0.42, '#f0c35c'));
    p.push(k.ell('Puffer belly', -0.05, 0.34, 0.3, 0.2, '#f8e3a1'));
    p.push(k.blob('Puffer side fin', [[-0.42, 0.52], [-0.66, 0.66], [-0.62, 0.38], [-0.44, 0.4]], '#e8836b'));
    p.push(k.blob('Puffer tail fin', [[0.34, 0.52], [0.66, 0.72], [0.6, 0.52], [0.66, 0.32]], '#e8836b'));
    [[-0.28, 0.72], [0.08, 0.8], [-0.34, 0.42], [0.16, 0.62]].forEach(([u, v], i) =>
      p.push(k.circ(`Puffer spot ${i + 1}`, u, v, 0.035, '#c98a2d')));
    p.push(k.circ('Puffer eye white', -0.3, 0.62, 0.07, '#ffffff'));
    p.push(k.circ('Puffer eye', -0.31, 0.62, 0.038, '#263238'));
    p.push(k.ell('Puffer mouth', -0.46, 0.46, 0.05, 0.035, '#b0623a'));
  } else {
    const shark = variant === 1;
    const body = shark ? '#7d93a4' : '#e8836b';
    const shade = shark ? '#5d7484' : '#d96a50';
    const belly = shark ? '#e8eef1' : '#f6c177';
    p.push(k.blob('Tail fin', shark
      ? [[-0.62, 0.52], [-0.92, 0.86], [-0.84, 0.52], [-0.9, 0.2], [-0.62, 0.42]]
      : [[-0.6, 0.5], [-0.9, 0.78], [-0.8, 0.5], [-0.9, 0.22], [-0.6, 0.44]], shade));
    p.push(k.blob('Dorsal fin', shark
      ? [[-0.12, 0.78], [0.02, 1.0], [0.3, 0.76]]
      : [[-0.2, 0.76], [0.02, 0.94], [0.28, 0.74]], shade));
    p.push(k.blob('Fish body', [[-0.68, 0.5], [-0.42, 0.78], [0.16, 0.84], [0.6, 0.68], [0.82, 0.5], [0.6, 0.32], [0.16, 0.16], [-0.42, 0.22]], body));
    p.push(k.blob('Fish belly', [[-0.5, 0.34], [0.1, 0.22], [0.58, 0.32], [0.76, 0.46], [0.5, 0.42], [-0.1, 0.38], [-0.44, 0.44]], belly));
    if (shark) {
      p.push(k.poly('Shark teeth', [[0.52, 0.42], [0.58, 0.34], [0.63, 0.42], [0.68, 0.34], [0.73, 0.43], [0.78, 0.38], [0.8, 0.46], [0.55, 0.47]], '#ffffff'));
      p.push(k.line('Gill slit one', [[0.34, 0.68], [0.3, 0.5], [0.34, 0.34]], shade, 0.02));
      p.push(k.line('Gill slit two', [[0.22, 0.7], [0.18, 0.5], [0.22, 0.32]], shade, 0.02));
    } else {
      [-0.34, -0.08, 0.18].forEach((u, i) =>
        p.push(k.blob(`Body stripe ${i + 1}`, [[u, 0.8], [u + 0.1, 0.78], [u + 0.08, 0.5], [u + 0.1, 0.22], [u, 0.2], [u + 0.02, 0.5]], '#f6ecd8')));
    }
    p.push(k.blob('Pectoral fin', [[0.18, 0.42], [-0.08, 0.2], [0.14, 0.16], [0.32, 0.34]], shade));
    p.push(k.line('Gill curve', [[0.42, 0.72], [0.36, 0.5], [0.42, 0.3]], shade, 0.022));
    p.push(k.circ('Fish eye white', 0.58, 0.6, 0.06, '#ffffff'));
    p.push(k.circ('Fish eye', 0.6, 0.6, 0.032, '#263238'));
    p.push(k.ell('Fish mouth', 0.78, 0.47, 0.045, 0.028, shade));
  }
  [[0.72, 0.86, 0.05], [0.86, 0.98, 0.035], [0.58, 0.96, 0.028]].forEach(([u, v, r], i) =>
    p.push(k.ell(`Bubble ${i + 1}`, u, v, r, r, '#dff2f7', '#9fd3e4', 0.012)));
  return p;
};

/* -------------------------------------------------------------- elephant */
const elephant: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  const skin = '#8d9aa8', shade = '#71808f', deep = '#5d6c7a';
  // Far legs, then body, then near legs.
  p.push(k.rect('Far front leg', -0.3, 0.42, 0.15, 0.42, 0.03, shade));
  p.push(k.rect('Far back leg', 0.42, 0.42, 0.15, 0.42, 0.03, shade));
  p.push(k.blob('Elephant body', [[-0.48, 0.8], [-0.12, 0.97], [0.42, 0.95], [0.68, 0.79], [0.67, 0.46], [0.36, 0.33], [-0.26, 0.33], [-0.54, 0.5]], skin));
  p.push(k.blob('Body shade plane', [[0.2, 0.94], [0.42, 0.95], [0.68, 0.79], [0.67, 0.46], [0.36, 0.33], [0.18, 0.36]], shade));
  if (variant === 1) {
    // Decorated blanket and head cloth.
    p.push(k.blob('Back blanket', [[-0.18, 0.93], [0.34, 0.93], [0.44, 0.6], [0.36, 0.5], [-0.1, 0.5], [-0.2, 0.66]], '#c8433c'));
    p.push(k.blob('Blanket trim', [[-0.1, 0.56], [0.36, 0.56], [0.36, 0.5], [-0.1, 0.5]], '#f4c95d'));
    p.push(k.circ('Blanket motif', 0.13, 0.74, 0.07, '#f4c95d'));
    p.push(k.blob('Head cloth', [[-0.78, 0.86], [-0.52, 0.99], [-0.28, 0.9], [-0.34, 0.76], [-0.62, 0.74], [-0.78, 0.78]], '#2a6b8a'));
  }
  p.push(k.rect('Near front leg', -0.42, 0.4, 0.17, 0.4, 0.03, skin));
  p.push(k.rect('Near back leg', 0.3, 0.4, 0.17, 0.4, 0.03, skin));
  [-0.38, -0.28].forEach((u, i) => p.push(k.ell(`Toenail ${i + 1}`, u, 0.035, 0.032, 0.028, '#e8e2d4')));
  p.push(k.line('Tail', [[0.67, 0.72], [0.76, 0.44], [0.74, 0.26]], deep, 0.035));
  p.push(k.blob('Tail tuft', [[0.68, 0.3], [0.8, 0.3], [0.78, 0.12], [0.7, 0.14]], deep));
  p.push(k.ell('Elephant head', -0.54, 0.68, 0.29, 0.31, skin));
  p.push(k.blob('Big ear', [[-0.34, 0.92], [-0.08, 0.86], [-0.04, 0.56], [-0.2, 0.4], [-0.4, 0.52], [-0.44, 0.76]], shade));
  p.push(k.blob('Inner ear', [[-0.3, 0.84], [-0.14, 0.79], [-0.12, 0.58], [-0.24, 0.5], [-0.34, 0.62]], '#b8a6a0'));
  if (variant === 2) {
    // Trunk raised high, spraying water.
    p.push(k.blob('Raised trunk', [[-0.76, 0.66], [-0.95, 0.82], [-0.92, 1.0], [-0.76, 1.02], [-0.72, 0.84], [-0.58, 0.72]], skin));
    [[-0.86, 1.06], [-0.66, 1.1], [-0.5, 1.04], [-0.6, 0.94]].forEach(([u, v], i) =>
      p.push(k.circ(`Spray drop ${i + 1}`, u, v, 0.032, '#7fc4d8')));
  } else {
    p.push(k.blob('Trunk', [[-0.78, 0.64], [-0.9, 0.36], [-0.84, 0.1], [-0.66, 0.05], [-0.6, 0.3], [-0.58, 0.6]], skin));
    p.push(k.line('Trunk crease', [[-0.82, 0.34], [-0.68, 0.32]], shade, 0.018));
    p.push(k.line('Trunk crease low', [[-0.8, 0.18], [-0.66, 0.16]], shade, 0.018));
  }
  p.push(k.poly('Tusk', [[-0.68, 0.52], [-0.94, 0.4], [-0.66, 0.42]], '#f6ecd8'));
  p.push(k.circ('Elephant eye', -0.6, 0.72, 0.03, '#263238'));
  if (variant === 0) {
    p.push(k.poly('Grass tuft', [[-0.72, 0], [-0.66, 0.14], [-0.6, 0.02], [-0.54, 0.16], [-0.48, 0]], '#6fae5a'));
    p.push(k.poly('Grass tuft right', [[0.52, 0], [0.58, 0.12], [0.64, 0.02], [0.7, 0.14], [0.76, 0]], '#6fae5a'));
  }
  return p;
};

/* -------------------------------------------------------------- cow/goat */
/**
 * Cow and goat are different animals and must never swap: variant 0 is
 * the cow (broad body, udder, neck bell, hanging tail); variants 1/2
 * are the goat (slim body, thin legs, long drooping ears, big curved
 * horns, beard, short upturned tail, no udder, no bell).
 */
const cowGoat: HeroFn = (d, cx, baseY, h, variant) => {
  const p: VectorPath[] = [];
  const goat = variant !== 0;
  // Variant 2: the goat stands up on a rock.
  const lift = variant === 2 ? 0.17 : 0;
  const k = kit(d, cx, baseY - lift * h, h * (1 - lift));
  if (variant === 2) {
    const g = kit(d, cx, baseY, h);
    p.push(g.blob('Rock', [[-0.72, 0], [-0.62, 0.14], [-0.25, 0.2], [0.3, 0.18], [0.68, 0.1], [0.74, 0]], '#9a938a'));
    p.push(g.blob('Rock shade', [[0.05, 0.19], [0.3, 0.18], [0.68, 0.1], [0.74, 0], [0.1, 0]], '#7d766c'));
    p.push(g.poly('Rock grass', [[-0.6, 0.02], [-0.55, 0.14], [-0.49, 0.03], [-0.44, 0.15], [-0.39, 0.02]], '#6fae5a'));
  }
  const coat = goat ? '#e8e0d0' : '#f2ede2';
  const shade = goat ? '#cbbfa8' : '#d8cfbc';
  const patch = goat ? '#a97c50' : '#5b4632';
  const legW = goat ? 0.06 : 0.1;
  const legTop = goat ? 0.38 : 0.36;
  p.push(k.rect('Far front leg', goat ? 0.36 : 0.34, legTop, legW, legTop, 0.02, shade));
  p.push(k.rect('Far back leg', goat ? -0.48 : -0.5, legTop, legW, legTop, 0.02, shade));
  if (goat) {
    // Slim, high-bellied body — clearly not the cow's broad barrel.
    p.push(k.blob('Goat slim body', [[-0.58, 0.72], [-0.28, 0.82], [0.3, 0.82], [0.52, 0.72], [0.5, 0.46], [0.24, 0.38], [-0.34, 0.38], [-0.58, 0.5]], coat));
    p.push(k.blob('Goat body patch', [[-0.4, 0.82], [-0.14, 0.85], [-0.06, 0.62], [-0.22, 0.52], [-0.42, 0.6]], patch));
    p.push(k.blob('Goat shoulder patch', [[0.2, 0.8], [0.4, 0.76], [0.38, 0.58], [0.18, 0.62]], patch));
  } else {
    p.push(k.blob('Animal body', [[-0.62, 0.72], [-0.3, 0.86], [0.34, 0.86], [0.58, 0.74], [0.56, 0.46], [0.3, 0.36], [-0.38, 0.36], [-0.62, 0.5]], coat));
    p.push(k.blob('Body patch large', [[-0.44, 0.82], [-0.12, 0.86], [-0.02, 0.62], [-0.2, 0.48], [-0.46, 0.56]], patch));
    p.push(k.blob('Body patch small', [[0.22, 0.8], [0.44, 0.76], [0.42, 0.56], [0.2, 0.6]], patch));
    p.push(k.ell('Udder', -0.34, 0.34, 0.13, 0.1, '#e8b4a6'));
    p.push(k.ell('Udder teat', -0.38, 0.25, 0.028, 0.045, '#d99a8a'));
    p.push(k.ell('Udder teat two', -0.27, 0.25, 0.028, 0.045, '#d99a8a'));
  }
  p.push(k.rect('Near front leg', goat ? 0.44 : 0.44, legTop - 0.02, legW, legTop - 0.02, 0.02, coat));
  p.push(k.rect('Near back leg', goat ? -0.4 : -0.42, legTop - 0.02, legW, legTop - 0.02, 0.02, coat));
  p.push(k.rect('Front hoof', 0.44, 0.045, legW, 0.045, 0.01, '#5b4632'));
  p.push(k.rect('Back hoof', goat ? -0.4 : -0.42, 0.045, legW, 0.045, 0.01, '#5b4632'));
  if (goat) {
    // Short tail held up — a cow's tail hangs with a tuft.
    p.push(k.blob('Goat upturned tail', [[-0.58, 0.78], [-0.74, 0.94], [-0.66, 0.98], [-0.5, 0.86]], shade));
  } else {
    p.push(k.line('Tail', [[-0.62, 0.74], [-0.72, 0.44], [-0.7, 0.28]], shade, 0.03));
    p.push(k.blob('Tail tuft', [[-0.76, 0.32], [-0.64, 0.32], [-0.66, 0.14], [-0.74, 0.16]], patch));
  }
  // Head, facing right. Goat neck/head are narrower and longer.
  p.push(k.blob('Neck', goat
    ? [[0.4, 0.84], [0.62, 0.88], [0.64, 0.58], [0.44, 0.5]]
    : [[0.42, 0.84], [0.66, 0.88], [0.7, 0.56], [0.48, 0.48]], coat));
  p.push(k.blob('Ear far', [[0.56, 0.9], [0.38, 0.98], [0.42, 0.84], [0.56, 0.8]], shade));
  if (goat) {
    p.push(k.line('Goat curved horn far', [[0.58, 0.94], [0.4, 1.05], [0.28, 0.96]], '#8a7355', 0.05));
    p.push(k.line('Goat curved horn near', [[0.67, 0.96], [0.5, 1.09], [0.36, 1.0]], '#a98a63', 0.055));
  } else {
    p.push(k.blob('Horn far', [[0.56, 0.92], [0.42, 1.02], [0.5, 0.86]], '#d8c9a8'));
    p.push(k.blob('Horn near', [[0.7, 0.94], [0.6, 1.06], [0.64, 0.88]], '#e8dcc0'));
  }
  p.push(k.blob('Head', goat
    ? [[0.54, 0.92], [0.76, 0.94], [0.9, 0.78], [0.88, 0.58], [0.68, 0.5], [0.54, 0.66]]
    : [[0.54, 0.92], [0.78, 0.94], [0.9, 0.8], [0.88, 0.6], [0.68, 0.52], [0.54, 0.66]], coat));
  if (goat) {
    // Long drooping ear, a goat signature.
    p.push(k.blob('Goat long ear', [[0.6, 0.88], [0.4, 0.84], [0.38, 0.62], [0.52, 0.6], [0.62, 0.74]], patch));
  } else {
    p.push(k.blob('Ear near', [[0.58, 0.86], [0.4, 0.8], [0.46, 0.68], [0.6, 0.72]], patch));
  }
  p.push(k.ell('Muzzle', 0.82, 0.62, goat ? 0.09 : 0.11, goat ? 0.085 : 0.1, goat ? '#d8c3ae' : '#e8b4a6'));
  p.push(k.circ('Nostril', 0.86, 0.64, 0.02, '#8a5a4a'));
  p.push(k.circ('Animal eye', 0.7, 0.8, 0.03, '#263238'));
  if (goat) {
    p.push(k.blob('Goat beard', [[0.73, 0.55], [0.87, 0.55], [0.83, 0.3], [0.77, 0.38], [0.74, 0.44]], shade));
    p.push(k.line('Goat beard stroke', [[0.8, 0.52], [0.81, 0.34]], '#a98a63', 0.016));
  } else {
    p.push(k.rect('Bell strap', 0.56, 0.62, 0.07, 0.16, 0.01, '#c8433c'));
    p.push(k.circ('Neck bell', 0.6, 0.42, 0.055, '#f4c95d'));
  }
  return p;
};

/** Goat-only hero: every variant is a goat, never the cow. */
const goat: HeroFn = (d, cx, baseY, h, variant) =>
  cowGoat(d, cx, baseY, h, variant === 2 ? 2 : 1);

/* ---------------------------------------------------------- water carrier */
/**
 * A person carrying water — clay pot on the head, bucket in hand, or
 * two pots on a shoulder pole — beside a river band. This is the hero
 * for carry/fetch-water sentences; a boat appears only when named.
 */
const waterCarrier: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  // River at her feet, quiet and low so the carrier stays the hero.
  p.push(k.blob('River water band', [[-0.95, 0.13], [-0.5, 0.18], [0.05, 0.13], [0.55, 0.18], [0.95, 0.12], [0.95, 0], [-0.95, 0]], '#57b8d4'));
  p.push(k.line('River ripple left', [[-0.78, 0.08], [-0.52, 0.11], [-0.3, 0.08]], '#dff2f7', 0.02));
  p.push(k.line('River ripple right', [[0.42, 0.07], [0.66, 0.1], [0.86, 0.07]], '#dff2f7', 0.02));
  const skin = '#a86a42', sari = '#b23a48', sariDark = '#8c2b38', blouse = '#2a6b8a';
  // Walking legs below the sari hem.
  p.push(k.line('Carrier leg back', [[-0.06, 0.24], [-0.2, 0.03]], skin, 0.075));
  p.push(k.line('Carrier leg front', [[0.08, 0.24], [0.24, 0.05]], skin, 0.075));
  p.push(k.ell('Carrier foot back', -0.23, 0.025, 0.07, 0.025, skin));
  p.push(k.ell('Carrier foot front', 0.28, 0.035, 0.07, 0.025, skin));
  // Sari skirt and torso: one large, distinct figure.
  p.push(k.blob('Carrier sari skirt', [[-0.2, 0.56], [0.18, 0.56], [0.26, 0.2], [0.1, 0.16], [-0.16, 0.18], [-0.27, 0.24]], sari));
  p.push(k.blob('Carrier sari shade', [[0.04, 0.56], [0.18, 0.56], [0.26, 0.2], [0.1, 0.16], [0.05, 0.34]], sariDark));
  p.push(k.line('Carrier sari hem', [[-0.24, 0.24], [0.0, 0.2], [0.24, 0.24]], '#f4c95d', 0.025));
  p.push(k.blob('Carrier torso', [[-0.17, 0.74], [0.15, 0.74], [0.18, 0.54], [-0.2, 0.54]], blouse));
  p.push(k.blob('Carrier sari drape', [[-0.17, 0.74], [0.02, 0.74], [0.16, 0.56], [0.02, 0.54], [-0.1, 0.64]], sari));
  // Head with hair bun.
  p.push(k.circ('Carrier head', 0, 0.83, 0.095, skin));
  p.push(k.blob('Carrier hair', [[-0.1, 0.86], [-0.09, 0.94], [0.02, 0.96], [0.1, 0.92], [0.09, 0.85], [0.03, 0.89], [-0.05, 0.89]], '#241a14'));
  p.push(k.circ('Carrier hair bun', -0.11, 0.92, 0.045, '#241a14'));
  p.push(k.circ('Carrier eye', 0.045, 0.84, 0.014, '#241a14'));
  const pot = (u: number, v: number, s: number, name: string) => {
    p.push(k.blob(`${name} clay water pot`, [[u - 0.11 * s, v], [u - 0.15 * s, v + 0.13 * s], [u - 0.08 * s, v + 0.24 * s], [u + 0.08 * s, v + 0.24 * s], [u + 0.15 * s, v + 0.13 * s], [u + 0.11 * s, v]], '#b06a3b'));
    p.push(k.blob(`${name} pot shade`, [[u + 0.03 * s, v + 0.24 * s], [u + 0.14 * s, v + 0.13 * s], [u + 0.1 * s, v], [u + 0.02 * s, v]], '#8a4f28'));
    p.push(k.rect(`${name} pot rim`, u - 0.09 * s, v + 0.29 * s, 0.18 * s, 0.06 * s, 0.02, '#8a4f28'));
    p.push(k.ell(`${name} pot water`, u, v + 0.29 * s, 0.075 * s, 0.02 * s, '#57b8d4'));
  };
  if (variant === 1) {
    // Bucket carried in one hand, other arm swinging.
    p.push(k.line('Carrier arm swinging', [[-0.15, 0.71], [-0.34, 0.5]], skin, 0.065));
    p.push(k.line('Carrier arm holding bucket', [[0.15, 0.71], [0.36, 0.52]], skin, 0.065));
    p.push(k.line('Water bucket handle', [[0.24, 0.44], [0.38, 0.56], [0.52, 0.44]], '#5d6c7a', 0.025));
    p.push(k.poly('Water bucket', [[0.22, 0.45], [0.54, 0.45], [0.49, 0.18], [0.27, 0.18]], '#2a6b8a'));
    p.push(k.poly('Water bucket shade', [[0.4, 0.45], [0.54, 0.45], [0.49, 0.18], [0.39, 0.18]], '#1f4f66'));
    p.push(k.ell('Bucket water surface', 0.38, 0.45, 0.15, 0.03, '#7fc4d8'));
    p.push(k.line('Bucket band', [[0.24, 0.34], [0.52, 0.34]], '#f4c95d', 0.025));
  } else if (variant === 2) {
    // Shoulder pole with a pot hanging at each end.
    p.push(k.line('Carrier arm to pole', [[0.14, 0.71], [0.3, 0.86]], skin, 0.065));
    p.push(k.line('Carrier arm swinging', [[-0.15, 0.71], [-0.32, 0.52]], skin, 0.065));
    p.push(k.line('Shoulder pole', [[-0.62, 0.82], [0.62, 0.9]], '#6b4a35', 0.035));
    p.push(k.line('Pole rope left', [[-0.56, 0.83], [-0.56, 0.66]], '#5d4632', 0.02));
    p.push(k.line('Pole rope right', [[0.56, 0.89], [0.56, 0.72]], '#5d4632', 0.02));
    pot(-0.56, 0.38, 0.95, 'Left hanging');
    pot(0.56, 0.44, 0.95, 'Right hanging');
  } else {
    // Clay pot balanced on the head, one hand steadying it.
    p.push(k.line('Carrier arm steadying pot', [[0.14, 0.71], [0.3, 0.88], [0.17, 1.0]], skin, 0.065));
    p.push(k.line('Carrier arm swinging', [[-0.15, 0.71], [-0.34, 0.5]], skin, 0.065));
    p.push(k.ell('Head cloth ring', 0, 0.94, 0.1, 0.03, '#f4c95d'));
    pot(0, 0.95, 1.05, 'Head');
  }
  return p;
};

/* ----------------------------------------------------------- market stall */
/**
 * A physical market stall: striped awning on posts, vendor behind the
 * counter, crates of vegetables/produce in front. This is the hero for
 * selling-at-the-market sentences — never a growth chart.
 */
const marketStall: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  // Vendor behind the counter, large enough to read as the seller.
  p.push(k.blob('Market vendor torso', [[-0.17, 0.62], [0.17, 0.62], [0.2, 0.4], [-0.2, 0.4]], '#2a6b8a'));
  p.push(k.blob('Market vendor drape', [[-0.17, 0.62], [0.0, 0.62], [0.14, 0.42], [0.0, 0.4], [-0.09, 0.52]], '#b23a48'));
  p.push(k.line('Market vendor arm', [[0.16, 0.58], [0.42, 0.44]], '#a86a42', 0.065));
  p.push(k.line('Market vendor arm left', [[-0.16, 0.58], [-0.4, 0.46]], '#a86a42', 0.065));
  p.push(k.circ('Market vendor head', 0, 0.71, 0.095, '#a86a42'));
  p.push(k.blob('Market vendor hair', [[-0.1, 0.74], [-0.09, 0.82], [0.02, 0.84], [0.1, 0.8], [0.09, 0.73], [0.03, 0.77], [-0.05, 0.77]], '#241a14'));
  p.push(k.circ('Market vendor hair bun', -0.11, 0.8, 0.045, '#241a14'));
  // Posts and striped awning.
  p.push(k.rect('Market stall post left', -0.82, 0.84, 0.06, 0.84, 0.015, '#6b4a35'));
  p.push(k.rect('Market stall post right', 0.76, 0.84, 0.06, 0.84, 0.015, '#6b4a35'));
  const awningCols = ['#c8433c', '#f6ecd8', '#c8433c', '#f6ecd8', '#c8433c'];
  awningCols.forEach((c, i) => {
    const u0 = -0.95 + i * 0.38;
    p.push(k.poly(`Market stall awning panel ${i + 1}`,
      [[u0, 0.84], [u0 + 0.19, 1.0], [u0 + 0.38, 0.84], [u0 + 0.38, 0.78], [u0, 0.78]], c));
  });
  p.push(k.line('Market stall awning edge', [[-0.95, 0.78], [0.95, 0.78]], '#8c2b38', 0.03));
  // Counter.
  p.push(k.rect('Market stall counter', -0.86, 0.42, 1.72, 0.1, 0.02, '#8a5a3b'));
  p.push(k.rect('Market stall counter front', -0.8, 0.32, 1.6, 0.32, 0.02, '#a97c50'));
  p.push(k.line('Market stall counter plank', [[-0.8, 0.16], [0.8, 0.16]], '#8a5a3b', 0.025));
  // Crates of produce on and in front of the counter.
  const crate = (u: number, v: number, w: number, name: string, fill: string, top: string) => {
    p.push(k.rect(`${name} vegetable crate`, u - w / 2, v, w, 0.16, 0.015, '#b07a45'));
    p.push(k.line(`${name} crate slat`, [[u - w / 2, v - 0.08], [u + w / 2, v - 0.08]], '#8a5a3b', 0.02));
    [-0.32, 0, 0.32].forEach((o, i) =>
      p.push(k.circ(`${name} produce ${i + 1}`, u + o * w, v + 0.045, w * 0.17, i === 1 ? top : fill)));
  };
  if (variant === 1) {
    crate(-0.55, 0.58, 0.52, 'Mango', '#f4a93c', '#e8836b');
    crate(0.0, 0.58, 0.52, 'Orange', '#e86a2e', '#f4c95d');
    crate(0.55, 0.58, 0.52, 'Banana', '#f4d35e', '#e8b84b');
  } else if (variant === 2) {
    crate(-0.55, 0.58, 0.52, 'Tomato', '#c8433c', '#e86a5a');
    crate(0.55, 0.58, 0.52, 'Leafy greens', '#57a047', '#6fae5a');
    // Grain sacks beside the counter.
    p.push(k.blob('Grain sack left', [[-0.28, 0.42], [-0.3, 0.58], [-0.12, 0.64], [0.04, 0.58], [0.02, 0.42]], '#d9b380'));
    p.push(k.ell('Grain sack opening', -0.13, 0.6, 0.13, 0.035, '#d9a441'));
    p.push(k.blob('Grain sack right', [[0.08, 0.42], [0.06, 0.56], [0.22, 0.62], [0.36, 0.56], [0.34, 0.42]], '#c8a26c'));
    p.push(k.ell('Grain sack opening right', 0.21, 0.58, 0.12, 0.03, '#d9a441'));
  } else {
    crate(-0.55, 0.58, 0.52, 'Tomato', '#c8433c', '#e86a5a');
    crate(0.0, 0.58, 0.52, 'Leafy greens', '#57a047', '#6fae5a');
    crate(0.55, 0.58, 0.52, 'Pumpkin', '#e86a2e', '#f4a93c');
    // Carrots with green tops in the middle crate.
    [-0.1, 0.0, 0.1].forEach((o, i) => {
      p.push(k.poly(`Carrot ${i + 1}`, [[o - 0.035, 0.66], [o + 0.035, 0.66], [o, 0.52]], '#e86a2e'));
      p.push(k.poly(`Carrot top ${i + 1}`, [[o - 0.04, 0.66], [o, 0.76], [o + 0.04, 0.66]], '#57a047'));
    });
  }
  // Front crates on the ground.
  crate(-0.5, 0.16, 0.56, 'Ground greens', '#57a047', '#6fae5a');
  crate(0.5, 0.16, 0.56, 'Ground tomato', '#c8433c', '#e86a5a');
  // Hanging balance scale at the side.
  p.push(k.line('Market scale beam', [[0.62, 0.76], [0.92, 0.76]], '#5d4632', 0.025));
  p.push(k.line('Market scale strings', [[0.77, 0.76], [0.68, 0.6]], '#5d4632', 0.015));
  p.push(k.line('Market scale strings right', [[0.77, 0.76], [0.86, 0.6]], '#5d4632', 0.015));
  p.push(k.blob('Market scale pan', [[0.64, 0.6], [0.9, 0.6], [0.84, 0.52], [0.7, 0.52]], '#c98a1e'));
  return p;
};

/* ------------------------------------------------------------------ bird */
const bird: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  if (variant === 2) {
    // Front-facing owl on a branch.
    p.push(k.blob('Branch', [[-0.8, 0.1], [-0.2, 0.16], [0.5, 0.14], [0.82, 0.2], [0.82, 0.1], [0.3, 0.04], [-0.5, 0.02], [-0.8, 0.04]], '#6b4a35'));
    p.push(k.poly('Ear tuft left', [[-0.34, 0.9], [-0.42, 1.04], [-0.18, 0.96]], '#8a5a3b'));
    p.push(k.poly('Ear tuft right', [[0.34, 0.9], [0.42, 1.04], [0.18, 0.96]], '#8a5a3b'));
    p.push(k.ell('Owl body', 0, 0.55, 0.4, 0.44, '#a97c50'));
    p.push(k.blob('Owl wing left', [[-0.38, 0.78], [-0.5, 0.44], [-0.34, 0.2], [-0.24, 0.5]], '#8a5a3b'));
    p.push(k.blob('Owl wing right', [[0.38, 0.78], [0.5, 0.44], [0.34, 0.2], [0.24, 0.5]], '#8a5a3b'));
    p.push(k.ell('Owl belly', 0, 0.4, 0.24, 0.26, '#e8d9bc'));
    p.push(k.circ('Face disc left', -0.16, 0.76, 0.15, '#f2e6cc'));
    p.push(k.circ('Face disc right', 0.16, 0.76, 0.15, '#f2e6cc'));
    p.push(k.circ('Owl eye left', -0.16, 0.76, 0.055, '#263238'));
    p.push(k.circ('Owl eye right', 0.16, 0.76, 0.055, '#263238'));
    p.push(k.poly('Owl beak', [[-0.06, 0.66], [0.06, 0.66], [0, 0.56]], '#e8a13a'));
    p.push(k.line('Owl foot left', [[-0.14, 0.16], [-0.14, 0.1]], '#e8a13a', 0.03));
    p.push(k.line('Owl foot right', [[0.14, 0.16], [0.14, 0.1]], '#e8a13a', 0.03));
    p.push(k.blob('Branch leaf', [[0.58, 0.2], [0.78, 0.3], [0.72, 0.12], [0.58, 0.12]], '#6fae5a'));
    return p;
  }
  if (variant === 1) {
    // Bird in flight, wings raised.
    p.push(k.blob('Far wing', [[-0.05, 0.62], [-0.5, 0.98], [-0.78, 0.94], [-0.44, 0.56], [-0.12, 0.48]], '#2a6b8a'));
    p.push(k.blob('Tail feathers', [[-0.42, 0.44], [-0.82, 0.52], [-0.78, 0.34], [-0.86, 0.22], [-0.44, 0.3]], '#2a6b8a'));
    p.push(k.blob('Flying body', [[-0.48, 0.42], [-0.1, 0.64], [0.4, 0.66], [0.66, 0.52], [0.44, 0.34], [-0.12, 0.28]], '#3a8fb7'));
    p.push(k.blob('Flying breast', [[0.08, 0.4], [0.44, 0.5], [0.62, 0.5], [0.44, 0.34], [0.12, 0.3]], '#f2e6cc'));
    p.push(k.blob('Near wing', [[-0.02, 0.6], [0.1, 1.0], [0.44, 1.02], [0.34, 0.62], [0.12, 0.5]], '#57a8c9'));
    p.push(k.line('Wing feather line', [[0.08, 0.66], [0.2, 0.92]], '#2a6b8a', 0.02));
    p.push(k.circ('Bird head', 0.56, 0.6, 0.16, '#3a8fb7'));
    p.push(k.poly('Bird beak', [[0.7, 0.64], [0.92, 0.56], [0.7, 0.5]], '#e8a13a'));
    p.push(k.circ('Bird eye', 0.6, 0.64, 0.03, '#263238'));
    p.push(k.line('Tucked legs', [[0.05, 0.3], [-0.12, 0.2]], '#e8a13a', 0.025));
    p.push(k.blob('Cloud below', [[-0.7, 0.12], [-0.5, 0.2], [-0.15, 0.18], [0.1, 0.22], [0.42, 0.16], [0.6, 0.08], [0.2, 0.03], [-0.4, 0.03]], '#e3eef4'));
    return p;
  }
  // Perched songbird on a leafy branch.
  p.push(k.blob('Branch', [[-0.85, 0.16], [-0.3, 0.24], [0.4, 0.26], [0.85, 0.34], [0.85, 0.24], [0.3, 0.16], [-0.5, 0.1], [-0.85, 0.08]], '#6b4a35'));
  p.push(k.blob('Leaf cluster left', [[-0.78, 0.3], [-0.6, 0.46], [-0.44, 0.3], [-0.58, 0.18]], '#6fae5a'));
  p.push(k.blob('Leaf cluster right', [[0.52, 0.36], [0.74, 0.5], [0.82, 0.3], [0.62, 0.24]], '#57a047'));
  p.push(k.blob('Long tail', [[-0.18, 0.44], [-0.62, 0.12], [-0.5, 0.04], [-0.06, 0.3]], '#2a6b8a'));
  p.push(k.blob('Perched body', [[-0.26, 0.42], [-0.22, 0.74], [0.12, 0.9], [0.42, 0.78], [0.4, 0.48], [0.08, 0.34]], '#e8836b'));
  p.push(k.blob('Perched breast', [[0.12, 0.44], [0.36, 0.62], [0.4, 0.48], [0.16, 0.36]], '#f6c177'));
  p.push(k.blob('Folded wing', [[-0.18, 0.72], [0.14, 0.82], [0.3, 0.6], [0.02, 0.44], [-0.2, 0.52]], '#c85a41'));
  p.push(k.line('Wing feather line', [[-0.08, 0.68], [0.16, 0.56]], '#a84a34', 0.02));
  p.push(k.circ('Songbird head', 0.34, 0.84, 0.17, '#e8836b'));
  p.push(k.poly('Crest feathers', [[0.24, 0.98], [0.16, 1.1], [0.34, 1.02], [0.34, 1.12], [0.44, 1.0]], '#c85a41'));
  p.push(k.poly('Songbird beak', [[0.49, 0.88], [0.72, 0.8], [0.49, 0.74]], '#e8a13a'));
  p.push(k.circ('Songbird eye', 0.4, 0.88, 0.03, '#263238'));
  p.push(k.line('Leg left', [[0.08, 0.36], [0.06, 0.24]], '#8a5a3b', 0.025));
  p.push(k.line('Leg right', [[0.22, 0.38], [0.24, 0.26]], '#8a5a3b', 0.025));
  return p;
};

/* ------------------------------------------------------------- farm crop */
const farmCrop: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  // Ploughed soil rows the crop grows from.
  p.push(k.poly('Soil row back', [[-0.85, 0.16], [0.85, 0.16], [0.95, 0.02], [-0.95, 0.02]], '#8a5a3b'));
  p.push(k.poly('Soil row front', [[-0.95, 0.06], [0.95, 0.06], [1.0, 0], [-1.0, 0]], '#71472c'));
  p.push(k.line('Furrow line', [[-0.9, 0.11], [0.9, 0.11]], '#5d3a22', 0.018));
  const stalks = [-0.55, 0, 0.55];
  stalks.forEach((u, i) => {
    const top = variant === 2 ? 0.78 : 0.92;
    p.push(k.line(`Stalk ${i + 1}`, [[u, 0.08], [u + (i - 1) * 0.04, top]], '#4e7d3a', 0.035));
    p.push(k.blob(`Leaf left ${i + 1}`, [[u, 0.42], [u - 0.3, 0.56], [u - 0.34, 0.36], [u - 0.08, 0.3]], '#6fae5a'));
    p.push(k.blob(`Leaf right ${i + 1}`, [[u, 0.55], [u + 0.3, 0.7], [u + 0.34, 0.5], [u + 0.08, 0.44]], '#57a047'));
  });
  if (variant === 0) {
    // Wheat ears: paired grains up each stalk head.
    stalks.forEach((u, i) => {
      const tx = u + (i - 1) * 0.04;
      [0.8, 0.93].forEach((v, j) => {
        p.push(k.ell(`Wheat grain ${i + 1}-${j + 1} left`, tx - 0.055, v, 0.045, 0.075, '#e8b84b'));
        p.push(k.ell(`Wheat grain ${i + 1}-${j + 1} right`, tx + 0.055, v, 0.045, 0.075, '#d9a441'));
      });
    });
  } else if (variant === 1) {
    // Corn cobs in green husks, tassels on top.
    stalks.forEach((u, i) => {
      const tx = u + (i - 1) * 0.04;
      p.push(k.line(`Corn tassel ${i + 1}`, [[tx, 0.92], [tx - 0.08, 1.04]], '#d9c27a', 0.02));
      p.push(k.ell(`Corn cob ${i + 1}`, u + 0.13, 0.62, 0.07, 0.16, '#f4c95d'));
      p.push(k.blob(`Corn husk ${i + 1}`, [[u + 0.05, 0.52], [u + 0.2, 0.5], [u + 0.24, 0.34], [u + 0.1, 0.36]], '#6fae5a'));
      p.push(k.line(`Corn kernel rows ${i + 1}`, [[u + 0.13, 0.74], [u + 0.13, 0.52]], '#d9a441', 0.015));
    });
  } else {
    // Sunflower heads.
    stalks.forEach((u, i) => {
      const tx = u + (i - 1) * 0.04;
      p.push(k.poly(`Sunflower petals ${i + 1}`, star(tx, 0.86, 0.21, 0.14, 12), '#f4c95d'));
      p.push(k.circ(`Sunflower centre ${i + 1}`, tx, 0.86, 0.11, '#6b4a35'));
      p.push(k.circ(`Sunflower seeds ${i + 1}`, tx - 0.03, 0.89, 0.045, '#8a5a3b'));
    });
  }
  return p;
};

/* --------------------------------------------------------------- tractor */
const tractor: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  const red = '#c8433c', darkRed = '#a8342f';
  if (variant === 2) {
    // Trailer loaded with hay, hitched behind.
    p.push(k.blob('Hay load', [[-0.98, 0.52], [-0.8, 0.72], [-0.52, 0.7], [-0.44, 0.52]], '#e8b84b'));
    p.push(k.rect('Trailer bed', -0.98, 0.52, 0.56, 0.16, 0.02, '#8a5a3b'));
    p.push(k.rect('Trailer rail', -0.98, 0.56, 0.56, 0.05, 0.01, '#71472c'));
    p.push(k.circ('Trailer wheel', -0.72, 0.15, 0.15, '#37414a'));
    p.push(k.circ('Trailer hub', -0.72, 0.15, 0.06, '#cfd6da'));
    p.push(k.line('Tow bar', [[-0.44, 0.4], [-0.2, 0.34]], '#37414a', 0.03));
  }
  // Wheels first so the body overlaps their tops.
  p.push(k.circ('Rear wheel', -0.28, 0.3, 0.3, '#37414a'));
  p.push(k.ell('Rear tyre ring', -0.28, 0.3, 0.23, 0.23, 'none', '#232b32', 0.035));
  p.push(k.circ('Rear hub', -0.28, 0.3, 0.13, '#f4c95d'));
  p.push(k.circ('Rear axle', -0.28, 0.3, 0.05, '#37414a'));
  p.push(k.circ('Front wheel', 0.58, 0.18, 0.18, '#37414a'));
  p.push(k.circ('Front hub', 0.58, 0.18, 0.08, '#f4c95d'));
  // Chassis and bonnet.
  p.push(k.rect('Chassis', -0.42, 0.48, 1.1, 0.12, 0.03, darkRed));
  p.push(k.blob('Bonnet', [[0.02, 0.72], [0.62, 0.72], [0.76, 0.62], [0.76, 0.44], [0.02, 0.44]], red));
  p.push(k.rect('Grille', 0.68, 0.68, 0.09, 0.24, 0.02, '#37414a'));
  p.push(k.circ('Headlight', 0.62, 0.64, 0.045, '#f8e3a1'));
  p.push(k.blob('Rear fender', [[-0.62, 0.52], [-0.5, 0.72], [-0.08, 0.72], [0.02, 0.52], [-0.1, 0.6], [-0.46, 0.6]], red));
  p.push(k.rect('Exhaust pipe', 0.14, 0.98, 0.05, 0.3, 0.015, '#37414a'));
  p.push(k.circ('Exhaust smoke', 0.1, 1.04, 0.055, '#cfd6da'));
  if (variant === 0) {
    // Enclosed cab with glasshouse.
    p.push(k.rect('Cab frame', -0.52, 0.98, 0.52, 0.52, 0.04, red));
    p.push(k.rect('Cab glass', -0.46, 0.92, 0.4, 0.34, 0.03, '#bfe0ee'));
    p.push(k.line('Cab glass pillar', [[-0.26, 0.92], [-0.26, 0.58]], red, 0.03));
    p.push(k.rect('Cab roof', -0.56, 1.02, 0.6, 0.06, 0.02, darkRed));
    p.push(k.rect('Cab step', -0.08, 0.34, 0.18, 0.05, 0.01, '#37414a'));
  } else {
    // Open station: seat, steering wheel and driver.
    p.push(k.line('Steering column', [[0.02, 0.66], [-0.12, 0.8]], '#37414a', 0.03));
    p.push(k.ell('Steering wheel', -0.16, 0.82, 0.09, 0.09, 'none', '#37414a', 0.028));
    p.push(k.rect('Seat', -0.44, 0.62, 0.3, 0.07, 0.02, '#5b4632'));
    p.push(k.rect('Seat back', -0.46, 0.82, 0.07, 0.24, 0.02, '#5b4632'));
    if (variant === 1) {
      const w = (h * d.H) / d.W;
      p.push(...d.person('Driver', cx - 0.28 * w, baseY - h * 0.56, h * 0.46, '#c98a5e', '#2a6b8a', '#1f4f66'));
    }
  }
  return p;
};

/* ---------------------------------------------------------- village home */
const villageHome: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  p.push(k.poly('Yard path', [[-0.14, 0.14], [0.16, 0.14], [0.3, 0], [-0.3, 0]], '#d8c3a0'));
  p.push(k.rect('House walls', -0.56, 0.62, 1.12, 0.52, 0.02, '#f2e2c4'));
  p.push(k.rect('Wall shade plane', 0.3, 0.62, 0.26, 0.52, 0.02, '#e3cda6'));
  if (variant === 1) {
    // Tiled roof, porch on pillars, chimney smoke.
    p.push(k.circ('Chimney smoke', 0.48, 1.0, 0.06, '#e3e8eb'));
    p.push(k.rect('Chimney', 0.38, 0.98, 0.14, 0.24, 0.015, '#a85f4a'));
    p.push(k.poly('Tiled roof', [[-0.78, 0.62], [0, 1.0], [0.78, 0.62]], '#c85a41'));
    p.push(k.poly('Roof shade', [[0, 1.0], [0.78, 0.62], [0.3, 0.62]], '#a84a34'));
    p.push(k.line('Tile rows', [[-0.5, 0.76], [0.5, 0.76]], '#a84a34', 0.02));
    p.push(k.rect('Porch roof', -0.72, 0.56, 1.44, 0.06, 0.02, '#8a5a3b'));
    p.push(k.rect('Porch pillar left', -0.66, 0.5, 0.06, 0.4, 0.01, '#8a5a3b'));
    p.push(k.rect('Porch pillar right', 0.6, 0.5, 0.06, 0.4, 0.01, '#8a5a3b'));
  } else {
    // Thick thatched roof with straw strokes.
    p.push(k.blob('Thatched roof', [[-0.8, 0.58], [-0.52, 0.92], [-0.1, 1.0], [0.44, 0.96], [0.8, 0.58], [0.5, 0.66], [-0.5, 0.66]], '#c9a24b'));
    p.push(k.blob('Thatch shade', [[0.1, 0.99], [0.44, 0.96], [0.8, 0.58], [0.5, 0.66], [0.12, 0.68]], '#a9823a'));
    p.push(k.rect('Roof ridge', -0.34, 1.0, 0.68, 0.06, 0.025, '#8a6a2d'));
    if (variant === 0) [-0.5, -0.22, 0.08, 0.38].forEach((u, i) =>
      p.push(k.line(`Straw stroke ${i + 1}`, [[u, 0.9], [u - 0.1, 0.68]], '#a9823a', 0.018)));
  }
  // Arched door and two windows.
  p.push(k.blob('Door', [[-0.13, 0.1], [-0.13, 0.4], [0, 0.5], [0.13, 0.4], [0.13, 0.1]], '#8a5a3b'));
  p.push(k.line('Door planks', [[0, 0.46], [0, 0.12]], '#71472c', 0.018));
  p.push(k.circ('Door knob', 0.07, 0.28, 0.022, '#f4c95d'));
  [-0.44, 0.32].forEach((u, i) => {
    p.push(k.rect(`Window ${i + 1}`, u, 0.52, 0.2, 0.2, 0.02, '#7fb8cc'));
    p.push(k.line(`Window cross ${i + 1}`, [[u + 0.1, 0.52], [u + 0.1, 0.32]], '#8a5a3b', 0.02));
  });
  if (variant === 2) {
    // Haystack and a fence beside the hut.
    p.push(k.blob('Haystack', [[0.62, 0.1], [0.72, 0.52], [0.84, 0.62], [0.96, 0.5], [1.0, 0.1]], '#e8b84b'));
    p.push(k.line('Haystack bands', [[0.68, 0.34], [0.97, 0.34]], '#c9962e', 0.02));
    p.push(k.line('Fence rail', [[-1.0, 0.3], [-0.66, 0.3]], '#8a5a3b', 0.035));
    [-0.96, -0.82, -0.68].forEach((u, i) => p.push(k.rect(`Fence post ${i + 1}`, u, 0.38, 0.045, 0.38, 0.01, '#a97c50')));
  }
  p.push(k.ell('Bush left', -0.66, 0.14, 0.16, 0.12, '#6fae5a'));
  p.push(k.ell('Bush right', 0.66, 0.13, 0.15, 0.11, '#57a047'));
  p.push(k.circ('Flower dot', -0.62, 0.18, 0.028, '#e8836b'));
  p.push(k.circ('Flower dot two', 0.7, 0.16, 0.028, '#f4c95d'));
  return p;
};

/* ------------------------------------------------------------ city towers */
const cityTowers: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  p.push(k.rect('Street band', -0.95, 0.07, 1.9, 0.07, 0.01, '#5d6c7a'));
  const towers: { u: number; w: number; top: number; c: string; s: string }[] = [
    { u: -0.88, w: 0.5, top: 0.78, c: '#7d93a4', s: '#63798a' },
    { u: -0.3, w: 0.6, top: variant === 2 ? 0.82 : 1.0, c: '#a8b8c4', s: '#8799a8' },
    { u: 0.38, w: 0.5, top: 0.66, c: '#8fa3b3', s: '#71879a' },
  ];
  towers.forEach((t, i) => {
    p.push(k.rect(`Tower ${i + 1}`, t.u, t.top, t.w, t.top - 0.06, 0.015, t.c));
    p.push(k.rect(`Tower ${i + 1} shade`, t.u + t.w - 0.13, t.top, 0.13, t.top - 0.06, 0.015, t.s));
    p.push(k.rect(`Tower ${i + 1} parapet`, t.u - 0.02, t.top + 0.035, t.w + 0.04, 0.04, 0.01, t.s));
  });
  // Lit windows, a sparse grid so the count stays in range.
  const lit: UV[] = variant === 1
    ? [[-0.74, 0.64], [-0.52, 0.46], [-0.14, 0.84], [0.08, 0.62], [-0.14, 0.4], [0.52, 0.5]]
    : [[-0.74, 0.64], [-0.52, 0.64], [-0.74, 0.42], [-0.14, 0.86], [0.08, 0.86], [-0.14, 0.62], [0.08, 0.4], [0.52, 0.5], [0.68, 0.32]];
  lit.forEach(([u, v], i) => p.push(k.rect(`Lit window ${i + 1}`, u, v, 0.1, 0.12, 0.012, '#f4c95d')));
  p.push(k.blob('Entrance arch', [[-0.11, 0.06], [-0.11, 0.24], [0, 0.3], [0.11, 0.24], [0.11, 0.06]], '#37414a'));
  if (variant === 0) {
    p.push(k.line('Antenna', [[0, 1.03], [0, 1.16]], '#37414a', 0.02));
    p.push(k.circ('Antenna light', 0, 1.17, 0.028, '#c8433c'));
    p.push(k.rect('Roof water tank', -0.78, 0.94, 0.2, 0.13, 0.03, '#a85f4a'));
  } else if (variant === 1) {
    // Tower crane lifting a beam over the middle tower.
    p.push(k.line('Crane mast', [[0.62, 0.06], [0.62, 1.12]], '#e8a13a', 0.04));
    p.push(k.line('Crane jib', [[0.28, 1.12], [0.98, 1.12]], '#e8a13a', 0.035));
    p.push(k.line('Crane tie', [[0.62, 1.2], [0.3, 1.12]], '#c9822e', 0.018));
    p.push(k.line('Crane cable', [[0.34, 1.12], [0.34, 0.9]], '#37414a', 0.014));
    p.push(k.rect('Lifted beam', 0.18, 0.9, 0.34, 0.07, 0.01, '#8a5a3b'));
    p.push(k.rect('Crane counterweight', 0.9, 1.1, 0.12, 0.16, 0.01, '#5d6c7a'));
  } else {
    // Domed centre tower with a sky-bridge to its neighbour.
    p.push(k.blob('Tower dome', [[-0.34, 0.85], [-0.2, 1.02], [0, 1.08], [0.2, 1.02], [0.34, 0.85]], '#2a6b8a'));
    p.push(k.line('Dome spire', [[0, 1.08], [0, 1.18]], '#f4c95d', 0.025));
    p.push(k.rect('Sky bridge', 0.28, 0.62, 0.14, 0.12, 0.02, '#bfe0ee'));
    p.push(k.rect('Sky bridge frame', 0.28, 0.65, 0.14, 0.035, 0.01, '#63798a'));
  }
  return p;
};

/* --------------------------------------------------------------- car road */
const carRoad: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  p.push(k.poly('Road', [[-1.0, 0.15], [1.0, 0.15], [1.05, 0], [-1.05, 0]], '#4a5560'));
  [-0.72, -0.24, 0.24, 0.72].forEach((u, i) => p.push(k.rect(`Road dash ${i + 1}`, u, 0.085, 0.26, 0.035, 0.01, '#f2ede2')));
  const wheel = (u: number, v: number, r: number, n: string) => {
    p.push(k.circ(`${n} tyre`, u, v, r, '#263238'));
    p.push(k.circ(`${n} hub`, u, v, r * 0.48, '#cfd6da'));
  };
  if (variant === 1) {
    // Bus: tall boxy body, row of windows, folding door.
    p.push(k.rect('Bus body', -0.85, 0.92, 1.7, 0.66, 0.09, '#e8a13a'));
    p.push(k.rect('Bus stripe', -0.85, 0.44, 1.7, 0.1, 0.02, '#c9822e'));
    [-0.72, -0.38, -0.04, 0.3].forEach((u, i) => p.push(k.rect(`Bus window ${i + 1}`, u, 0.84, 0.26, 0.24, 0.03, '#bfe0ee')));
    p.push(k.rect('Bus door', 0.6, 0.84, 0.2, 0.52, 0.02, '#d98f2e'));
    p.push(k.line('Bus door split', [[0.7, 0.84], [0.7, 0.34]], '#a86a1e', 0.018));
    p.push(k.circ('Bus headlight', 0.8, 0.38, 0.04, '#f8e3a1'));
    wheel(-0.52, 0.24, 0.15, 'Bus rear wheel');
    wheel(0.52, 0.24, 0.15, 'Bus front wheel');
    p.push(k.rect('Bus stop pole', 0.95, 0.78, 0.035, 0.63, 0.01, '#5d6c7a'));
    p.push(k.circ('Bus stop sign', 0.97, 0.84, 0.09, '#2a6b8a'));
    p.push(k.circ('Bus stop sign core', 0.97, 0.84, 0.045, '#ffffff'));
  } else if (variant === 2) {
    // Truck: cargo box and cab.
    p.push(k.rect('Cargo box', -0.92, 0.94, 1.05, 0.62, 0.03, '#e8e2d4'));
    p.push(k.line('Cargo box ribs', [[-0.6, 0.94], [-0.6, 0.34]], '#c9bfa8', 0.025));
    p.push(k.line('Cargo box ribs two', [[-0.28, 0.94], [-0.28, 0.34]], '#c9bfa8', 0.025));
    p.push(k.blob('Truck cab', [[0.18, 0.32], [0.18, 0.78], [0.5, 0.78], [0.78, 0.56], [0.86, 0.44], [0.86, 0.32]], '#2a6b8a'));
    p.push(k.poly('Cab window', [[0.28, 0.7], [0.48, 0.7], [0.68, 0.55], [0.28, 0.55]], '#bfe0ee'));
    p.push(k.rect('Truck bumper', 0.8, 0.38, 0.1, 0.09, 0.02, '#37414a'));
    p.push(k.circ('Truck headlight', 0.8, 0.47, 0.04, '#f8e3a1'));
    wheel(-0.62, 0.22, 0.15, 'Truck rear wheel');
    wheel(-0.28, 0.22, 0.15, 'Truck mid wheel');
    wheel(0.58, 0.22, 0.15, 'Truck front wheel');
  } else {
    // Sedan with a roadside tree.
    p.push(k.rect('Tree trunk', -0.92, 0.52, 0.07, 0.37, 0.02, '#6b4a35'));
    p.push(k.circ('Tree canopy', -0.88, 0.72, 0.24, '#57a047'));
    p.push(k.circ('Tree canopy light', -0.98, 0.82, 0.15, '#6fae5a'));
    p.push(k.blob('Car body', [[-0.72, 0.3], [-0.74, 0.48], [-0.5, 0.56], [0.42, 0.56], [0.74, 0.46], [0.78, 0.32], [0.6, 0.26], [-0.55, 0.26]], '#c8433c'));
    p.push(k.blob('Car cabin', [[-0.42, 0.54], [-0.24, 0.8], [0.18, 0.82], [0.44, 0.56]], '#a8342f'));
    p.push(k.poly('Car window rear', [[-0.34, 0.58], [-0.2, 0.76], [-0.02, 0.76], [-0.02, 0.58]], '#bfe0ee'));
    p.push(k.poly('Car window front', [[0.04, 0.58], [0.04, 0.76], [0.18, 0.76], [0.36, 0.58]], '#bfe0ee'));
    p.push(k.line('Car door outline', [[-0.06, 0.54], [-0.06, 0.3], [0.34, 0.3]], '#8f2b28', 0.018));
    p.push(k.rect('Car door handle', 0.2, 0.5, 0.1, 0.03, 0.01, '#8f2b28'));
    p.push(k.ell('Car headlight', 0.72, 0.44, 0.06, 0.04, '#f8e3a1'));
    p.push(k.rect('Car mirror', 0.4, 0.62, 0.09, 0.06, 0.02, '#8f2b28'));
    wheel(-0.44, 0.24, 0.14, 'Car rear wheel');
    wheel(0.48, 0.24, 0.14, 'Car front wheel');
  }
  return p;
};

/* ------------------------------------------------------------- food plate */
const foodPlate: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  p.push(k.ell('Plate shadow', 0, 0.1, 0.86, 0.2, '#d8cfbc'));
  p.push(k.ell('Plate', 0, 0.16, 0.88, 0.24, '#f2ede2'));
  p.push(k.ell('Plate inner', 0, 0.18, 0.7, 0.18, '#e3d9c6'));
  if (variant === 1) {
    // Domed cloche with steam curls.
    p.push(k.blob('Cloche dome', [[-0.62, 0.2], [-0.56, 0.52], [-0.24, 0.74], [0.24, 0.74], [0.56, 0.52], [0.62, 0.2]], '#b8c4cc'));
    p.push(k.blob('Cloche shade', [[0.08, 0.73], [0.24, 0.74], [0.56, 0.52], [0.62, 0.2], [0.3, 0.2], [0.18, 0.5]], '#93a5b1'));
    p.push(k.blob('Cloche highlight', [[-0.44, 0.34], [-0.36, 0.58], [-0.2, 0.66], [-0.26, 0.4]], '#e8eef1'));
    p.push(k.rect('Cloche handle stem', -0.03, 0.82, 0.06, 0.1, 0.02, '#5d6c7a'));
    p.push(k.circ('Cloche handle', 0, 0.86, 0.07, '#37414a'));
    p.push(k.line('Steam curl left', [[-0.24, 0.86], [-0.32, 0.96], [-0.22, 1.05]], '#b8c4cc', 0.03));
    p.push(k.line('Steam curl right', [[0.24, 0.86], [0.16, 0.96], [0.26, 1.05]], '#b8c4cc', 0.03));
    p.push(k.ell('Cloche rim', 0, 0.2, 0.66, 0.07, '#93a5b1'));
  } else if (variant === 2) {
    // Thali: small bowls around rice and flatbread.
    p.push(k.blob('Rice mound', [[-0.34, 0.2], [-0.28, 0.42], [0.02, 0.52], [0.3, 0.42], [0.34, 0.2]], '#ffffff'));
    p.push(k.circ('Flatbread', 0.44, 0.34, 0.2, '#d9a441'));
    p.push(k.circ('Flatbread spot', 0.4, 0.38, 0.05, '#c9962e'));
    const bowls: [number, number, string][] = [[-0.52, 0.42, '#c85a41'], [-0.08, 0.58, '#e8a13a'], [0.42, 0.6, '#6fae5a']];
    bowls.forEach(([u, v, c], i) => {
      p.push(k.ell(`Thali bowl ${i + 1}`, u, v, 0.17, 0.09, '#8a5a3b'));
      p.push(k.ell(`Thali dish ${i + 1}`, u, v + 0.035, 0.14, 0.065, c));
    });
    p.push(k.circ('Thali garnish', -0.08, 0.62, 0.03, '#57a047'));
    p.push(k.line('Spoon handle', [[0.62, 0.18], [0.88, 0.42]], '#93a5b1', 0.035));
    p.push(k.ell('Spoon head', 0.92, 0.48, 0.07, 0.1, '#b8c4cc'));
  } else {
    // Open plate: rice, curry, vegetables and a fried egg.
    p.push(k.blob('Rice mound', [[-0.56, 0.2], [-0.5, 0.48], [-0.16, 0.62], [0.16, 0.5], [0.14, 0.2]], '#ffffff'));
    p.push(k.blob('Rice shade', [[-0.1, 0.6], [0.16, 0.5], [0.14, 0.2], [-0.08, 0.2]], '#ece4d2'));
    p.push(k.blob('Curry pool', [[0.12, 0.22], [0.2, 0.44], [0.52, 0.46], [0.66, 0.3], [0.5, 0.2]], '#d96a2e'));
    p.push(k.ell('Fried egg white', 0.38, 0.52, 0.17, 0.11, '#ffffff'));
    p.push(k.circ('Egg yolk', 0.38, 0.54, 0.06, '#f4a93c'));
    [[-0.38, 0.56, '#6fae5a'], [-0.2, 0.66, '#c8433c'], [0.02, 0.58, '#57a047'], [0.56, 0.36, '#6fae5a']].forEach(([u, v, c], i) =>
      p.push(k.circ(`Vegetable piece ${i + 1}`, u as number, v as number, 0.045, c as string)));
    p.push(k.line('Steam curl', [[-0.2, 0.74], [-0.28, 0.86], [-0.18, 0.96]], '#cfd6da', 0.03));
    p.push(k.line('Fork handle', [[-0.88, 0.16], [-0.66, 0.44]], '#93a5b1', 0.035));
    p.push(k.line('Fork tines', [[-0.66, 0.44], [-0.6, 0.58]], '#93a5b1', 0.05));
  }
  return p;
};

/* ------------------------------------------------------------- water drop */
const waterDrop: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  const drop = (kk: K, cu: number, base: number, s: number, name: string) => {
    kk && p.push(kk.blob(name, [
      [cu, base + s], [cu + 0.3 * s, base + 0.68 * s], [cu + 0.48 * s, base + 0.38 * s],
      [cu + 0.4 * s, base + 0.13 * s], [cu, base], [cu - 0.4 * s, base + 0.13 * s],
      [cu - 0.48 * s, base + 0.38 * s], [cu - 0.3 * s, base + 0.68 * s],
    ], '#2a9db8'));
  };
  if (variant === 1) {
    // Tap dripping into a basin.
    p.push(k.rect('Tap riser pipe', -0.62, 1.0, 0.14, 0.78, 0.03, '#93a5b1'));
    p.push(k.rect('Tap arm', -0.62, 1.0, 0.72, 0.14, 0.03, '#b8c4cc'));
    p.push(k.rect('Tap spout', -0.02, 0.92, 0.16, 0.2, 0.03, '#93a5b1'));
    p.push(k.rect('Tap handle stem', -0.6, 1.08, 0.1, 0.1, 0.02, '#5d6c7a'));
    p.push(k.rect('Tap handle bar', -0.78, 1.12, 0.46, 0.07, 0.03, '#c8433c'));
    drop(k, 0.06, 0.42, 0.34, 'Falling drop');
    p.push(k.ell('Drop highlight', -0.02, 0.56, 0.035, 0.07, '#dff2f7'));
    p.push(k.blob('Basin', [[-0.66, 0.3], [0.78, 0.3], [0.62, 0.06], [-0.5, 0.06]], '#7d93a4'));
    p.push(k.ell('Basin water', 0.06, 0.3, 0.66, 0.09, '#7fc4d8'));
    p.push(k.ell('Basin ripple', 0.06, 0.3, 0.3, 0.045, 'none', '#dff2f7', 0.018));
    p.push(k.rect('Basin foot', -0.2, 0.06, 0.52, 0.06, 0.02, '#5d6c7a'));
    return p;
  }
  if (variant === 2) {
    // Drop splashing into a puddle with a crown splash.
    drop(k, 0, 0.34, 0.62, 'Splashing drop');
    p.push(k.ell('Drop highlight', -0.13, 0.6, 0.05, 0.1, '#dff2f7'));
    p.push(k.poly('Crown splash', [[-0.55, 0.14], [-0.48, 0.38], [-0.3, 0.2], [-0.16, 0.44], [0, 0.24], [0.16, 0.44], [0.3, 0.2], [0.48, 0.38], [0.55, 0.14]], '#57b8d4'));
    p.push(k.ell('Puddle', 0, 0.1, 0.82, 0.13, '#2a9db8'));
    p.push(k.ell('Puddle ripple', 0, 0.1, 0.52, 0.075, 'none', '#bfe6f2', 0.02));
    p.push(k.ell('Puddle ripple outer', 0, 0.1, 0.72, 0.105, 'none', '#7fc4d8', 0.018));
    [[-0.62, 0.52], [0.62, 0.52], [-0.44, 0.68], [0.46, 0.7]].forEach(([u, v], i) =>
      p.push(k.circ(`Splash droplet ${i + 1}`, u, v, 0.04, '#57b8d4')));
    return p;
  }
  // One big drop with a wave inside, over ripples.
  drop(k, 0, 0.14, 0.86, 'Water drop');
  p.push(k.blob('Drop shade plane', [[0.08, 0.92], [0.26, 0.68], [0.42, 0.42], [0.34, 0.22], [0.06, 0.16]], '#1b7d9c'));
  p.push(k.blob('Wave inside drop', [[-0.36, 0.3], [-0.14, 0.44], [0.12, 0.34], [0.36, 0.44], [0.38, 0.26], [0.1, 0.18], [-0.24, 0.18]], '#7fc4d8'));
  p.push(k.ell('Drop highlight', -0.18, 0.62, 0.06, 0.13, '#dff2f7'));
  p.push(k.circ('Drop bubble', 0.16, 0.56, 0.04, '#bfe6f2'));
  p.push(k.circ('Drop bubble small', -0.04, 0.72, 0.028, '#bfe6f2'));
  p.push(k.ell('Ripple inner', 0, 0.08, 0.5, 0.08, 'none', '#57b8d4', 0.022));
  p.push(k.ell('Ripple outer', 0, 0.08, 0.76, 0.115, 'none', '#9fd3e4', 0.02));
  p.push(k.circ('Side droplet left', -0.62, 0.42, 0.045, '#57b8d4'));
  p.push(k.circ('Side droplet right', 0.64, 0.56, 0.038, '#57b8d4'));
  p.push(k.spark('Drop sparkle', 0.52, 0.88, 0.07, '#f4c95d'));
  return p;
};

/* ------------------------------------------------------------- fire flame */
const fireFlame: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  const flame = (s: number, base: number, c: string, name: string, lean = 0) =>
    k.blob(name, [
      [lean, base + s], [0.22 * s + lean, base + 0.72 * s], [0.42 * s, base + 0.46 * s],
      [0.38 * s, base + 0.16 * s], [0, base], [-0.38 * s, base + 0.16 * s],
      [-0.44 * s, base + 0.44 * s], [-0.24 * s + lean, base + 0.7 * s],
    ], c);
  if (variant === 1) {
    // Candle in a holder.
    p.push(k.circ('Candle glow', 0, 0.72, 0.34, '#f8e3a1'));
    p.push(k.rect('Candle body', -0.17, 0.52, 0.34, 0.42, 0.03, '#f2e6cc'));
    p.push(k.rect('Candle shade', 0.05, 0.52, 0.12, 0.42, 0.03, '#e3d3b4'));
    p.push(k.blob('Wax drips', [[-0.17, 0.52], [0.17, 0.52], [0.17, 0.44], [0.08, 0.38], [0.02, 0.46], [-0.08, 0.36], [-0.14, 0.46], [-0.17, 0.44]], '#ffffff'));
    p.push(k.line('Candle wick', [[0, 0.52], [0, 0.58]], '#37414a', 0.02));
    p.push(flame(0.42, 0.56, '#e86a2e', 'Candle flame outer', 0.03));
    p.push(flame(0.28, 0.57, '#f4a93c', 'Candle flame inner', 0.02));
    p.push(flame(0.15, 0.58, '#f8e3a1', 'Candle flame core'));
    p.push(k.ell('Candle holder dish', 0, 0.1, 0.42, 0.09, '#8a5a3b'));
    p.push(k.rect('Candle holder stem', -0.07, 0.1, 0.14, 0.08, 0.02, '#71472c'));
    p.push(k.spark('Candle sparkle', 0.42, 0.88, 0.06, '#f4c95d'));
    p.push(k.spark('Candle sparkle two', -0.44, 0.76, 0.045, '#f4c95d'));
    return p;
  }
  const tall = variant === 2;
  p.push(k.line('Smoke curl left', [[-0.18, tall ? 0.98 : 0.88], [-0.3, 1.02], [-0.2, 1.12]], '#b8c4cc', 0.035));
  p.push(k.line('Smoke curl right', [[0.2, tall ? 0.94 : 0.84], [0.1, 1.0], [0.22, 1.1]], '#cfd6da', 0.03));
  p.push(flame(tall ? 0.88 : 0.78, 0.16, '#d94f2e', 'Flame outer', 0.04));
  p.push(flame(tall ? 0.64 : 0.56, 0.17, '#e86a2e', 'Flame middle', -0.03));
  p.push(flame(tall ? 0.42 : 0.36, 0.18, '#f4a93c', 'Flame inner', 0.02));
  p.push(flame(0.22, 0.18, '#f8e3a1', 'Flame core'));
  if (tall) {
    // Bonfire: teepee logs inside a ring of stones.
    p.push(k.poly('Teepee log left', [[-0.5, 0.04], [-0.06, 0.44], [0.02, 0.4], [-0.34, 0.02]], '#6b4a35'));
    p.push(k.poly('Teepee log right', [[0.5, 0.04], [0.06, 0.44], [-0.02, 0.4], [0.34, 0.02]], '#8a5a3b'));
    [-0.66, -0.4, -0.13, 0.14, 0.42, 0.68].forEach((u, i) =>
      p.push(k.ell(`Fire stone ${i + 1}`, u, 0.06, 0.13, 0.075, i % 2 ? '#9a938a' : '#7d766c')));
  } else {
    // Campfire: crossed logs with cut ends.
    p.push(k.poly('Log left', [[-0.66, 0.16], [0.3, 0.3], [0.36, 0.18], [-0.56, 0.03]], '#6b4a35'));
    p.push(k.poly('Log right', [[0.66, 0.16], [-0.3, 0.3], [-0.36, 0.18], [0.56, 0.03]], '#8a5a3b'));
    p.push(k.circ('Log end left', -0.62, 0.1, 0.07, '#d8c3a0'));
    p.push(k.circ('Log end right', 0.62, 0.1, 0.07, '#d8c3a0'));
    p.push(k.circ('Log end ring', -0.62, 0.1, 0.035, '#b89a6e'));
  }
  [[-0.5, 0.62], [0.52, 0.72], [-0.36, 0.86], [0.4, 0.5]].forEach(([u, v], i) =>
    p.push(k.spark(`Ember ${i + 1}`, u, v, 0.04, '#f4a93c')));
  p.push(k.ell('Ash bed', 0, 0.03, 0.62, 0.05, '#5d5148'));
  return p;
};

/* ------------------------------------------------------------- storm rain */
const stormRain: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  const cloud = (base: number, dark: string, light: string) => {
    p.push(k.blob('Storm cloud', [[-0.8, base], [-0.84, base + 0.2], [-0.58, base + 0.36], [-0.24, base + 0.3], [0.02, base + 0.44], [0.4, base + 0.4], [0.68, base + 0.28], [0.84, base + 0.12], [0.78, base]], dark));
    p.push(k.blob('Storm cloud light', [[-0.58, base + 0.36], [-0.24, base + 0.3], [0.02, base + 0.44], [0.4, base + 0.4], [0.3, base + 0.26], [-0.2, base + 0.2], [-0.5, base + 0.24]], light));
  };
  const rain = (n: number, top: number, bottom: number) => {
    for (let i = 0; i < n; i++) {
      const u = -0.72 + (i * 1.44) / Math.max(1, n - 1);
      const drop = (i % 3) * 0.05;
      p.push(k.line(`Rain streak ${i + 1}`, [[u, top - drop], [u - 0.09, bottom - drop]], '#57b8d4', 0.028));
    }
  };
  if (variant === 2) {
    // Tornado funnel under the storm cloud.
    cloud(0.68, '#5d6c7a', '#7d93a4');
    p.push(k.blob('Tornado funnel', [[-0.52, 0.7], [0.52, 0.7], [0.3, 0.46], [0.14, 0.24], [0.2, 0.08], [-0.04, 0.06], [-0.1, 0.26], [-0.3, 0.48]], '#93a5b1'));
    p.push(k.line('Funnel swirl upper', [[-0.4, 0.58], [0.38, 0.54]], '#71879a', 0.035));
    p.push(k.line('Funnel swirl lower', [[-0.2, 0.36], [0.2, 0.33]], '#71879a', 0.03));
    p.push(k.ell('Dust cloud', 0.05, 0.07, 0.55, 0.09, '#c9bfa8'));
    p.push(k.ell('Dust cloud puff', -0.4, 0.1, 0.24, 0.08, '#d8cdb4'));
    [[-0.66, 0.4], [0.7, 0.48], [-0.56, 0.2], [0.62, 0.24]].forEach(([u, v], i) =>
      p.push(k.circ(`Debris speck ${i + 1}`, u, v, 0.03, '#8a7355')));
    rain(4, 0.62, 0.44);
    return p;
  }
  cloud(0.6, '#5d6c7a', '#7d93a4');
  if (variant === 1) {
    // Figure sheltering under an umbrella.
    rain(6, 0.56, 0.4);
    p.push(k.blob('Umbrella canopy', [[-0.62, 0.42], [-0.44, 0.64], [0, 0.72], [0.44, 0.64], [0.62, 0.42], [0.42, 0.48], [0.2, 0.42], [0, 0.48], [-0.2, 0.42], [-0.42, 0.48]], '#c8433c'));
    p.push(k.blob('Umbrella shade', [[0.06, 0.71], [0.44, 0.64], [0.62, 0.42], [0.42, 0.48], [0.2, 0.42], [0.08, 0.5]], '#a8342f'));
    p.push(k.line('Umbrella shaft', [[0, 0.72], [0, 0.24], [0.1, 0.18]], '#37414a', 0.03));
    p.push(k.circ('Sheltering head', -0.02, 0.36, 0.09, '#c98a5e'));
    p.push(k.blob('Raincoat', [[-0.16, 0.04], [-0.13, 0.28], [0.1, 0.28], [0.15, 0.04]], '#f4c95d'));
    p.push(k.ell('Puddle', 0, 0.04, 0.62, 0.06, '#7fc4d8'));
    p.push(k.ell('Puddle ripple', 0.3, 0.04, 0.2, 0.03, 'none', '#dff2f7', 0.015));
    return p;
  }
  // Cloud, slanted rain, lightning bolt and a puddle.
  rain(7, 0.54, 0.3);
  p.push(k.poly('Lightning bolt', [[0.2, 0.6], [0.02, 0.36], [0.12, 0.36], [0.0, 0.16], [0.28, 0.42], [0.16, 0.42], [0.3, 0.6]], '#f4c95d'));
  p.push(k.poly('Lightning shade', [[0.2, 0.6], [0.12, 0.36], [0.16, 0.42], [0.3, 0.6]], '#e8a13a'));
  p.push(k.ell('Storm puddle', -0.3, 0.05, 0.52, 0.07, '#7fc4d8'));
  p.push(k.ell('Puddle ripple', -0.3, 0.05, 0.3, 0.04, 'none', '#dff2f7', 0.016));
  p.push(k.line('Wind gust', [[-0.9, 0.78], [-0.62, 0.84], [-0.44, 0.78]], '#b8c4cc', 0.03));
  return p;
};

/* --------------------------------------------------------------- sun heat */
const sunHeat: HeroFn = (d, cx, baseY, h, variant) => {
  const p: VectorPath[] = [];
  const w0 = (h * d.H) / d.W;
  const sun = (k: K, cu: number, cv: number, r: number) => {
    p.push(k.poly('Sun rays', star(cu, cv, r * 1.55, r * 1.12, 12), '#f4a93c'));
    p.push(k.circ('Sun disc', cu, cv, r, '#f8c94b'));
    p.push(k.circ('Sun core', cu - r * 0.16, cv + r * 0.16, r * 0.62, '#fbd97a'));
  };
  if (variant === 1) {
    // Fierce sun over cracked dry ground with a cactus.
    const k = kit(d, cx - 0.3 * w0, baseY, h);
    sun(k, 0, 0.72, 0.27);
    p.push(k.poly('Dry ground', [[-0.55, 0.18], [1.35, 0.18], [1.4, 0], [-0.6, 0]], '#e3cda6'));
    p.push(k.line('Ground crack one', [[-0.3, 0.14], [-0.05, 0.08], [0.18, 0.12]], '#b89a6e', 0.02));
    p.push(k.line('Ground crack two', [[0.45, 0.15], [0.68, 0.07], [0.92, 0.11]], '#b89a6e', 0.02));
    p.push(k.line('Heat shimmer', [[-0.42, 0.34], [-0.3, 0.44], [-0.42, 0.54]], '#f4a93c', 0.028));
    p.push(k.line('Heat shimmer two', [[0.34, 0.32], [0.46, 0.42], [0.34, 0.52]], '#f4a93c', 0.028));
    const g = kit(d, cx + 0.52 * w0, baseY, h);
    p.push(g.blob('Cactus trunk', [[-0.11, 0.16], [-0.11, 0.62], [0, 0.7], [0.11, 0.62], [0.11, 0.16]], '#57a047'));
    p.push(g.blob('Cactus arm left', [[-0.11, 0.44], [-0.3, 0.44], [-0.3, 0.62], [-0.2, 0.62], [-0.2, 0.54], [-0.11, 0.54]], '#4e8f3e'));
    p.push(g.blob('Cactus arm right', [[0.11, 0.36], [0.3, 0.36], [0.3, 0.52], [0.2, 0.52], [0.2, 0.46], [0.11, 0.46]], '#6fae5a'));
    p.push(g.circ('Cactus flower', 0, 0.72, 0.05, '#e8836b'));
    return p;
  }
  if (variant === 2) {
    // Sun beside a thermometer with the mercury high.
    const k = kit(d, cx - 0.38 * w0, baseY, h);
    sun(k, 0, 0.66, 0.3);
    p.push(k.line('Heat shimmer', [[-0.3, 0.16], [-0.18, 0.26], [-0.3, 0.36]], '#f4a93c', 0.028));
    const t = kit(d, cx + 0.48 * w0, baseY, h);
    p.push(t.rect('Thermometer tube', -0.09, 0.96, 0.18, 0.72, 0.08, '#e8eef1'));
    p.push(t.rect('Mercury column', -0.04, 0.88, 0.08, 0.56, 0.035, '#d94f2e'));
    p.push(t.circ('Thermometer bulb', 0, 0.18, 0.16, '#d94f2e'));
    p.push(t.circ('Bulb highlight', -0.05, 0.23, 0.05, '#f08a6b'));
    [0.82, 0.66, 0.5].forEach((v, i) => p.push(t.line(`Thermometer tick ${i + 1}`, [[0.12, v], [0.26, v]], '#5d6c7a', 0.025)));
    return p;
  }
  const k = kit(d, cx, baseY, h);
  sun(k, 0, 0.62, 0.34);
  p.push(k.line('Heat shimmer left', [[-0.5, 0.06], [-0.38, 0.18], [-0.5, 0.3]], '#f4a93c', 0.032));
  p.push(k.line('Heat shimmer centre', [[0, 0.02], [0.12, 0.14], [0, 0.26]], '#f4a93c', 0.032));
  p.push(k.line('Heat shimmer right', [[0.5, 0.06], [0.62, 0.18], [0.5, 0.3]], '#f4a93c', 0.032));
  p.push(k.spark('Sun sparkle', 0.68, 0.92, 0.06, '#f4c95d'));
  p.push(k.spark('Sun sparkle two', -0.7, 0.84, 0.045, '#f4c95d'));
  return p;
};

/* ------------------------------------------------------------ family home */
const familyHome: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  const w = (h * d.H) / d.W;
  p.push(k.poly('Garden path', [[-0.12, 0.16], [0.14, 0.16], [0.3, 0], [-0.3, 0]], '#d8c3a0'));
  p.push(k.rect('Family house walls', -0.62, 0.66, 1.24, 0.52, 0.02, '#f6ecd8'));
  p.push(k.rect('House shade plane', 0.36, 0.66, 0.26, 0.52, 0.02, '#e8d9bc'));
  p.push(k.poly('Family house roof', [[-0.82, 0.66], [0, 1.02], [0.82, 0.66]], '#c85a41'));
  p.push(k.poly('Roof shade plane', [[0, 1.02], [0.82, 0.66], [0.36, 0.66]], '#a84a34'));
  p.push(k.rect('House chimney', 0.42, 0.98, 0.13, 0.2, 0.015, '#a85f4a'));
  p.push(k.blob('House door', [[-0.11, 0.14], [-0.11, 0.42], [0.01, 0.52], [0.13, 0.42], [0.13, 0.14]], '#8a5a3b'));
  p.push(k.rect('House window', -0.5, 0.56, 0.22, 0.2, 0.02, '#7fb8cc'));
  p.push(k.line('Window cross', [[-0.39, 0.56], [-0.39, 0.36]], '#8a5a3b', 0.02));
  p.push(k.ell('Garden bush', 0.72, 0.14, 0.17, 0.12, '#6fae5a'));
  if (variant === 1) {
    // Grandparent with a cane, a child, and the family dog.
    p.push(...d.person('Grandparent', cx - 0.42 * w, baseY, h * 0.52, '#c98a5e', '#7d6a9e', '#5d4f7a'));
    p.push(k.line('Walking cane', [[-0.24, 0.3], [-0.18, 0.02]], '#6b4a35', 0.028));
    p.push(...d.person('Child', cx + 0.02 * w, baseY, h * 0.36, '#d99a6b', '#e8a13a', '#c9822e'));
    p.push(k.blob('Dog body', [[0.3, 0.16], [0.34, 0.3], [0.62, 0.3], [0.68, 0.18], [0.6, 0.12], [0.36, 0.12]], '#c98a5e'));
    p.push(k.circ('Dog head', 0.7, 0.3, 0.1, '#c98a5e'));
    p.push(k.blob('Dog ear', [[0.64, 0.38], [0.74, 0.38], [0.72, 0.24], [0.64, 0.28]], '#8a5a3b'));
    p.push(k.line('Dog tail', [[0.32, 0.26], [0.2, 0.38]], '#c98a5e', 0.04));
    p.push(k.rect('Dog leg front', 0.58, 0.14, 0.05, 0.14, 0.015, '#b07a45'));
    p.push(k.rect('Dog leg back', 0.36, 0.14, 0.05, 0.14, 0.015, '#b07a45'));
  } else {
    // Two parents and a child in front of the house.
    p.push(...d.person('Parent one', cx - 0.44 * w, baseY, h * 0.56, '#c98a5e', '#2a6b8a', '#1f4f66'));
    p.push(...d.person('Parent two', cx + 0.44 * w, baseY, h * 0.54, '#d99a6b', '#c85a7a', '#a84a64'));
    p.push(...d.person('Child', cx, baseY, h * 0.38, '#d99a6b', '#f4c95d', '#d9a441'));
    if (variant === 2) {
      // Porch awning and hanging lantern over the family.
      p.push(k.rect('Porch awning', -0.7, 0.62, 1.4, 0.06, 0.02, '#57a047'));
      p.push(k.line('Lantern cord', [[0.58, 0.62], [0.58, 0.52]], '#5d6c7a', 0.016));
      p.push(k.circ('Porch lantern', 0.58, 0.47, 0.055, '#f4c95d'));
    }
  }
  if (variant === 0) {
    p.push(k.circ('Garden flower', -0.72, 0.1, 0.035, '#e8836b'));
    p.push(k.circ('Garden flower two', 0.82, 0.2, 0.03, '#f4c95d'));
  }
  return p;
};

/* ------------------------------------------------------------- child play */
const childPlay: HeroFn = (d, cx, baseY, h, variant) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  const skin = '#c98a5e', hair = '#2e2620', shirt = '#e86a2e', pants = '#2a6b8a';
  /** Child figure; arm/leg endpoints and head centre vary with the game. */
  const child = (hx: number, hy: number, armL: UV, armR: UV, legL: UV, legR: UV, hipY: number) => {
    p.push(k.line('Child leg left', [[hx - 0.04, hipY], legL], pants, 0.11));
    p.push(k.line('Child leg right', [[hx + 0.04, hipY], legR], pants, 0.11));
    p.push(k.ell('Child shoe left', legL[0] + 0.03, legL[1], 0.07, 0.04, '#c8433c'));
    p.push(k.ell('Child shoe right', legR[0] + 0.03, legR[1], 0.07, 0.04, '#c8433c'));
    p.push(k.blob('Child torso', [[hx - 0.15, hipY - 0.02], [hx - 0.13, hy - 0.16], [hx + 0.13, hy - 0.16], [hx + 0.15, hipY - 0.02]], shirt));
    p.push(k.line('Child arm left', [[hx - 0.11, hy - 0.2], armL], skin, 0.085));
    p.push(k.line('Child arm right', [[hx + 0.11, hy - 0.2], armR], skin, 0.085));
    p.push(k.circ('Child hand left', armL[0], armL[1], 0.045, skin));
    p.push(k.circ('Child hand right', armR[0], armR[1], 0.045, skin));
    p.push(k.circ('Child head', hx, hy, 0.15, skin));
    p.push(k.blob('Child hair', [[hx - 0.15, hy + 0.04], [hx - 0.12, hy + 0.16], [hx + 0.04, hy + 0.2], [hx + 0.15, hy + 0.08], [hx + 0.1, hy + 0.02], [hx - 0.02, hy + 0.08], [hx - 0.1, hy + 0.02]], hair));
    p.push(k.circ('Child eye', hx + 0.06, hy, 0.02, '#263238'));
    p.push(k.line('Child smile', [[hx + 0.02, hy - 0.07], [hx + 0.08, hy - 0.09]], '#8a4a2e', 0.018));
  };
  if (variant === 1) {
    // Flying a kite.
    p.push(k.blob('Play cloud', [[-0.9, 0.78], [-0.72, 0.9], [-0.42, 0.9], [-0.3, 0.8], [-0.5, 0.72], [-0.8, 0.72]], '#e3eef4'));
    p.push(k.poly('Kite', [[0.52, 1.04], [0.78, 0.8], [0.52, 0.56], [0.26, 0.8]], '#c8433c'));
    p.push(k.poly('Kite panel', [[0.52, 1.04], [0.78, 0.8], [0.52, 0.8]], '#f4c95d'));
    p.push(k.line('Kite spar', [[0.26, 0.8], [0.78, 0.8]], '#8f2b28', 0.016));
    p.push(k.line('Kite tail', [[0.52, 0.56], [0.42, 0.4], [0.54, 0.26]], '#5d6c7a', 0.016));
    [[0.47, 0.47], [0.47, 0.33]].forEach(([u, v], i) =>
      p.push(k.poly(`Kite bow ${i + 1}`, [[u - 0.06, v + 0.04], [u + 0.06, v + 0.04], [u, v - 0.04]], '#57a8c9')));
    child(-0.3, 0.66, [-0.58, 0.44], [0.02, 0.72], [-0.48, 0.04], [-0.14, 0.04], 0.34);
    p.push(k.line('Kite string', [[0.02, 0.72], [0.4, 0.76]], '#5d6c7a', 0.014));
    p.push(k.poly('Grass tuft', [[-0.72, 0], [-0.66, 0.12], [-0.6, 0.02], [-0.54, 0.13], [-0.48, 0]], '#6fae5a'));
  } else if (variant === 2) {
    // On a swing.
    p.push(k.line('Swing frame left', [[-0.72, 0], [-0.44, 0.98]], '#8a5a3b', 0.05));
    p.push(k.line('Swing frame right', [[0.72, 0], [0.44, 0.98]], '#8a5a3b', 0.05));
    p.push(k.line('Swing top bar', [[-0.56, 0.98], [0.56, 0.98]], '#71472c', 0.055));
    p.push(k.line('Swing rope left', [[-0.24, 0.98], [-0.2, 0.42]], '#5d6c7a', 0.022));
    p.push(k.line('Swing rope right', [[0.24, 0.98], [0.2, 0.42]], '#5d6c7a', 0.022));
    child(0, 0.72, [-0.2, 0.56], [0.2, 0.56], [0.24, 0.18], [0.34, 0.24], 0.44);
    p.push(k.rect('Swing seat', -0.26, 0.42, 0.52, 0.055, 0.02, '#c8433c'));
    p.push(k.ell('Ground shadow', 0, 0.03, 0.6, 0.05, '#d8cfbc'));
    p.push(k.poly('Grass tuft', [[0.52, 0], [0.58, 0.12], [0.64, 0.02], [0.7, 0.13], [0.76, 0]], '#6fae5a'));
  } else {
    // Kicking a ball.
    p.push(k.line('Ball motion arc', [[0.34, 0.34], [0.56, 0.44], [0.76, 0.42]], '#b8c4cc', 0.025));
    child(-0.28, 0.78, [-0.62, 0.58], [0.02, 0.66], [-0.4, 0.04], [0.08, 0.22], 0.46);
    p.push(k.circ('Play ball', 0.34, 0.17, 0.17, '#ffffff'));
    p.push(k.poly('Ball patch', star(0.34, 0.17, 0.085, 0.045, 5), '#37414a'));
    p.push(k.blob('Ball patch side', [[0.44, 0.3], [0.5, 0.22], [0.42, 0.16], [0.38, 0.26]], '#c8433c'));
    p.push(k.poly('Grass tuft', [[-0.78, 0], [-0.72, 0.13], [-0.66, 0.02], [-0.6, 0.14], [-0.54, 0]], '#6fae5a'));
    p.push(k.poly('Grass tuft right', [[0.62, 0], [0.68, 0.12], [0.74, 0.02], [0.8, 0.13], [0.86, 0]], '#57a047'));
    p.push(k.spark('Play sparkle', 0.66, 0.72, 0.055, '#f4c95d'));
  }
  return p;
};

/* ---------------- proposition catalogue gaps (owner 2026-12-23) ----------
 * Subjects a proposition names must exist as recognisable heroes, or the
 * relation falls back to a duplicate/abstract shape: caterpillar and
 * butterfly (becomes), river flood (causes), box (contains), Earth and
 * Mars / ocean floor (above / compare). Registered in SUBJECT_HEROES_C. */

const caterpillar: HeroFn = (d, cx, baseY, h) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  // Leaf the caterpillar crawls on, stem and vein.
  p.push(k.blob('Caterpillar leaf', [[-0.92, 0.1], [-0.6, 0.34], [-0.1, 0.4], [0.5, 0.34], [0.92, 0.14], [0.55, 0.02], [-0.2, 0.0], [-0.75, 0.02]], '#57a047'));
  p.push(k.blob('Caterpillar leaf shade', [[-0.92, 0.1], [-0.2, 0.18], [0.55, 0.02], [-0.2, 0.0], [-0.75, 0.02]], '#478a3a'));
  p.push(k.line('Caterpillar leaf vein', [[-0.85, 0.1], [0.85, 0.16]], '#2f6b2a', 0.025));
  p.push(k.line('Caterpillar leaf stem', [[-0.85, 0.1], [-1.0, 0.0]], '#2f6b2a', 0.04));
  // Arched segmented body, tail low left, head raised right.
  const segs: [number, number, number][] = [
    [-0.68, 0.34, 0.15], [-0.44, 0.46, 0.18], [-0.18, 0.56, 0.2],
    [0.1, 0.6, 0.21], [0.38, 0.58, 0.2], [0.62, 0.52, 0.18],
  ];
  segs.forEach(([u, v, r], i) => {
    p.push(k.circ(`Caterpillar segment ${i + 1}`, u, v, r, i % 2 ? '#7bc950' : '#8fd45e'));
    p.push(k.ell(`Caterpillar segment shade ${i + 1}`, u + r * 0.35, v - r * 0.45, r * 0.62, r * 0.5, '#5da83e'));
    p.push(k.circ(`Caterpillar spot ${i + 1}`, u - r * 0.25, v + r * 0.4, r * 0.2, '#f4c95d'));
    p.push(k.line(`Caterpillar leg ${i + 1}`, [[u - 0.04, v - r * 0.85], [u - 0.1, 0.16]], '#2f6b2a', 0.035));
  });
  // Head with eye, smile and antennae.
  p.push(k.circ('Caterpillar head', 0.82, 0.56, 0.19, '#a5e075'));
  p.push(k.circ('Caterpillar eye', 0.88, 0.62, 0.035, '#263238'));
  p.push(k.circ('Caterpillar eye shine', 0.895, 0.635, 0.013, '#ffffff'));
  p.push(k.circ('Caterpillar cheek', 0.9, 0.5, 0.045, '#f2a65a'));
  p.push(k.line('Caterpillar smile', [[0.86, 0.47], [0.94, 0.5]], '#2f6b2a', 0.02));
  p.push(k.line('Caterpillar antenna left', [[0.76, 0.72], [0.66, 0.9]], '#2f6b2a', 0.025));
  p.push(k.line('Caterpillar antenna right', [[0.86, 0.74], [0.88, 0.93]], '#2f6b2a', 0.025));
  p.push(k.circ('Caterpillar antenna tip left', 0.66, 0.91, 0.04, '#f4c95d'));
  p.push(k.circ('Caterpillar antenna tip right', 0.88, 0.94, 0.04, '#f4c95d'));
  return p;
};

const butterfly: HeroFn = (d, cx, baseY, h) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  // Flower below, so the butterfly reads in a garden, not as a shape.
  p.push(k.line('Butterfly flower stem', [[0, 0.02], [0.02, 0.24]], '#478a3a', 0.04));
  p.push(k.blob('Butterfly flower leaf', [[0.02, 0.12], [0.3, 0.2], [0.34, 0.08], [0.08, 0.04]], '#57a047'));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    p.push(k.circ(`Butterfly flower petal ${i + 1}`, Math.cos(a) * 0.13, 0.3 + Math.sin(a) * 0.09, 0.085, '#e883b0'));
  }
  p.push(k.circ('Butterfly flower centre', 0, 0.3, 0.07, '#f4c95d'));
  // Four wings: large upper, smaller lower, spots and edge bands.
  const wing = (side: 1 | -1) => {
    const s = side;
    p.push(k.blob(`Butterfly upper wing ${s < 0 ? 'left' : 'right'}`,
      [[0.04 * s, 0.72], [0.3 * s, 0.98], [0.68 * s, 1.02], [0.92 * s, 0.86], [0.88 * s, 0.62], [0.5 * s, 0.56], [0.12 * s, 0.6]],
      s < 0 ? '#7a5fb5' : '#8a6fc5'));
    p.push(k.blob(`Butterfly lower wing ${s < 0 ? 'left' : 'right'}`,
      [[0.05 * s, 0.58], [0.45 * s, 0.56], [0.78 * s, 0.44], [0.72 * s, 0.26], [0.38 * s, 0.24], [0.1 * s, 0.36]],
      s < 0 ? '#e15a7a' : '#eb6f8d'));
    p.push(k.circ(`Butterfly wing spot large ${s < 0 ? 'left' : 'right'}`, 0.58 * s, 0.8, 0.11, '#f4c95d'));
    p.push(k.circ(`Butterfly wing spot small ${s < 0 ? 'left' : 'right'}`, 0.34 * s, 0.68, 0.06, '#ffffff'));
    p.push(k.circ(`Butterfly lower spot ${s < 0 ? 'left' : 'right'}`, 0.48 * s, 0.4, 0.07, '#ffd9e4'));
  };
  wing(-1); wing(1);
  // Body, head, antennae.
  p.push(k.ell('Butterfly body', 0, 0.58, 0.09, 0.3, '#37414a'));
  p.push(k.ell('Butterfly body stripe', 0, 0.5, 0.095, 0.05, '#f4c95d'));
  p.push(k.circ('Butterfly head', 0, 0.92, 0.1, '#263238'));
  p.push(k.circ('Butterfly eye left', -0.04, 0.94, 0.022, '#ffffff'));
  p.push(k.circ('Butterfly eye right', 0.04, 0.94, 0.022, '#ffffff'));
  p.push(k.line('Butterfly antenna left', [[-0.04, 1.0], [-0.3, 1.14]], '#263238', 0.022));
  p.push(k.line('Butterfly antenna right', [[0.04, 1.0], [0.3, 1.14]], '#263238', 0.022));
  p.push(k.circ('Butterfly antenna tip left', -0.31, 1.15, 0.035, '#e15a7a'));
  p.push(k.circ('Butterfly antenna tip right', 0.31, 1.15, 0.035, '#e15a7a'));
  return p;
};

const riverFlood: HeroFn = (d, cx, baseY, h) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  // Village huts first; flood water is drawn over their lower walls.
  const hut = (u: number, s: number, wall: string, roof: string, name: string) => {
    p.push(k.rect(`${name} walls`, u - 0.24 * s, 0.78 * s + 0.06, 0.48 * s, 0.58 * s, 0.02, wall));
    p.push(k.poly(`${name} thatch roof`,
      [[u - 0.34 * s, 0.74 * s + 0.06], [u, 1.08 * s + 0.06], [u + 0.34 * s, 0.74 * s + 0.06]], roof));
    p.push(k.poly(`${name} roof shade`,
      [[u, 1.08 * s + 0.06], [u + 0.34 * s, 0.74 * s + 0.06], [u + 0.1 * s, 0.74 * s + 0.06]], '#8a5a2b'));
    p.push(k.rect(`${name} door`, u - 0.07 * s, 0.56 * s + 0.06, 0.15 * s, 0.38 * s, 0.015, '#6b4220'));
    p.push(k.rect(`${name} window`, u + 0.11 * s, 0.64 * s + 0.06, 0.11 * s, 0.12 * s, 0.015, '#ffe9a8'));
  };
  hut(-0.4, 0.95, '#f2e3c2', '#b07a45', 'Flood village hut left');
  hut(0.3, 1.08, '#e8d9bc', '#a06a38', 'Flood village hut right');
  p.push(k.rect('Flood tree trunk', 0.68, 0.68, 0.06, 0.52, 0.02, '#6b4220'));
  p.push(k.circ('Flood tree canopy', 0.71, 0.84, 0.17, '#478a3a'));
  p.push(k.circ('Flood tree canopy light', 0.62, 0.93, 0.11, '#57a047'));
  // River in flood: wide water band across the whole village, wavy top
  // edge, current lines and ripples around the hut walls.
  p.push(k.poly('River flood water', [[-0.82, 0.4], [-0.45, 0.46], [-0.1, 0.41], [0.25, 0.47], [0.55, 0.42], [0.82, 0.45], [0.82, 0.0], [-0.82, 0.0]], '#2a7db5'));
  p.push(k.poly('River flood water light', [[-0.82, 0.4], [-0.45, 0.46], [-0.1, 0.41], [0.25, 0.47], [0.55, 0.42], [0.82, 0.45], [0.82, 0.32], [0.3, 0.3], [-0.35, 0.31], [-0.82, 0.29]], '#57a8d4'));
  p.push(k.line('River flood current one', [[-0.68, 0.22], [-0.35, 0.25], [0.0, 0.22]], '#8fc8e0', 0.016));
  p.push(k.line('River flood current two', [[0.12, 0.13], [0.42, 0.16], [0.7, 0.13]], '#8fc8e0', 0.016));
  p.push(k.poly('River flood water deep band', [[-0.82, 0.16], [0.82, 0.18], [0.82, 0.0], [-0.82, 0.0]], '#1f6396'));
  p.push(k.ell('Flood ripple hut left', -0.4, 0.42, 0.26, 0.035, 'none', '#dff2f7', 0.018));
  p.push(k.ell('Flood ripple hut right', 0.3, 0.44, 0.3, 0.04, 'none', '#dff2f7', 0.018));
  p.push(k.ell('Flood ripple tree', 0.71, 0.4, 0.12, 0.025, 'none', '#dff2f7', 0.015));
  return p;
};

const boxHero: HeroFn = (d, cx, baseY, h) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  // Open cardboard box in three-quarter view: dark opening, two open
  // flaps, front and side faces, tape stripe and edge seams. Contents
  // are drawn by the proposition hero over the opening.
  p.push(k.poly('Box back flap', [[-0.62, 0.78], [-0.86, 1.02], [-0.3, 1.06], [-0.08, 0.84]], '#c99a5e'));
  p.push(k.poly('Box right flap', [[0.34, 0.86], [0.78, 1.04], [0.92, 0.82], [0.56, 0.7]], '#b98a4e'));
  p.push(k.poly('Box opening', [[-0.62, 0.78], [-0.08, 0.9], [0.56, 0.78], [0.34, 0.62], [-0.36, 0.58]], '#5d4020'));
  p.push(k.poly('Box inner wall', [[-0.36, 0.58], [0.34, 0.62], [0.3, 0.5], [-0.3, 0.47]], '#7a5527'));
  p.push(k.poly('Box front face', [[-0.72, 0.62], [0.28, 0.56], [0.28, 0.02], [-0.72, 0.02]], '#d9ab6a'));
  p.push(k.poly('Box side face', [[0.28, 0.56], [0.72, 0.68], [0.72, 0.14], [0.28, 0.02]], '#bd8f4f'));
  p.push(k.poly('Box front flap', [[-0.72, 0.62], [0.28, 0.56], [0.18, 0.4], [-0.8, 0.44]], '#e5bc7d'));
  p.push(k.poly('Box tape stripe', [[-0.3, 0.59], [-0.14, 0.58], [-0.14, 0.02], [-0.3, 0.02]], '#f2e3c2'));
  p.push(k.line('Box front seam', [[-0.72, 0.3], [0.28, 0.26]], '#a87c40', 0.02));
  p.push(k.line('Box side seam', [[0.28, 0.3], [0.72, 0.4]], '#96703a', 0.02));
  p.push(k.poly('Box label', [[-0.62, 0.22], [-0.4, 0.21], [-0.4, 0.08], [-0.62, 0.08]], '#f6ecd8'));
  return p;
};

const planetDisc = (
  k: K, name: string, body: string, shade: string, land: string, landShade: string,
  grid: boolean,
): VectorPath[] => {
  const p: VectorPath[] = [];
  p.push(k.circ(`${name} body`, 0, 0.52, 0.46, body));
  p.push(k.blob(`${name} shade crescent`,
    [[0.18, 0.94], [0.42, 0.72], [0.46, 0.45], [0.34, 0.18], [0.12, 0.08], [0.22, 0.4], [0.2, 0.7]], shade));
  p.push(k.blob(`${name} continent west`,
    [[-0.38, 0.66], [-0.2, 0.82], [-0.02, 0.74], [-0.08, 0.54], [-0.26, 0.44], [-0.4, 0.54]], land));
  p.push(k.blob(`${name} continent east`,
    [[0.08, 0.42], [0.28, 0.48], [0.34, 0.32], [0.18, 0.2], [0.04, 0.28]], landShade));
  p.push(k.blob(`${name} continent south`,
    [[-0.3, 0.3], [-0.12, 0.36], [-0.08, 0.2], [-0.24, 0.14]], landShade));
  p.push(k.blob(`${name} ice cap`,
    [[-0.24, 0.9], [-0.06, 0.98], [0.14, 0.94], [0.2, 0.86], [0.0, 0.82], [-0.18, 0.83]], '#ffffff'));
  if (grid) {
    // Map grid: this planet is the mapped side of a comparison.
    p.push(k.ell(`${name} map grid equator`, 0, 0.52, 0.46, 0.13, 'none', '#ffffff', 0.016));
    p.push(k.ell(`${name} map grid meridian`, 0, 0.52, 0.16, 0.46, 'none', '#ffffff', 0.016));
    p.push(k.ell(`${name} map grid meridian wide`, 0, 0.52, 0.34, 0.46, 'none', '#ffffff', 0.012));
  }
  return p;
};

const earthHero: HeroFn = (d, cx, baseY, h) => {
  const k = kit(d, cx, baseY, h);
  const p = planetDisc(k, 'Earth', '#2a7db5', '#1d5f8a', '#57a047', '#478a3a', false);
  p.push(k.blob('Earth cloud swirl one', [[-0.34, 0.58], [-0.1, 0.64], [0.12, 0.58], [-0.08, 0.5], [-0.3, 0.5]], '#ffffff'));
  p.push(k.blob('Earth cloud swirl two', [[0.02, 0.3], [0.26, 0.34], [0.3, 0.26], [0.08, 0.22]], '#eaf6fb'));
  p.push(k.ell('Earth atmosphere ring', 0, 0.52, 0.52, 0.52, 'none', '#7fc4d8', 0.02));
  return p;
};

const marsHero: HeroFn = (d, cx, baseY, h) => {
  const k = kit(d, cx, baseY, h);
  const p = planetDisc(k, 'Mars', '#d96a3d', '#8a3d28', '#c25530', '#a84a28', false);
  p.push(k.circ('Mars crater rim', -0.18, 0.62, 0.09, '#a84a28'));
  p.push(k.circ('Mars crater', -0.18, 0.62, 0.06, '#8f3d20'));
  p.push(k.circ('Mars crater small', 0.2, 0.38, 0.055, '#a84a28'));
  p.push(k.circ('Mars crater floor small', 0.2, 0.38, 0.034, '#7d341e'));
  return p;
};

const oceanFloor: HeroFn = (d, cx, baseY, h) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  // The unseen side: dark water over a sediment plain with rock
  // outcrops and one pale fish — no survey border, no diagram.
  p.push(k.blob('Ocean floor water', [[-0.72, 0.86], [-0.4, 1.0], [0.1, 0.96], [0.55, 1.0], [0.72, 0.8], [0.66, 0.3], [0.72, 0.0], [-0.72, 0.0], [-0.66, 0.4]], '#0d3247'));
  p.push(k.blob('Ocean floor seabed', [[-0.72, 0.3], [-0.42, 0.42], [-0.12, 0.26], [0.16, 0.2], [0.44, 0.36], [0.72, 0.4], [0.72, 0.0], [-0.72, 0.0]], '#8a7a5c'));
  p.push(k.blob('Ocean floor trench shade', [[-0.12, 0.26], [0.16, 0.2], [0.44, 0.36], [0.34, 0.04], [-0.02, 0.02]], '#6e6046'));
  p.push(k.poly('Ocean floor rock left', [[-0.62, 0.34], [-0.48, 0.58], [-0.34, 0.44], [-0.38, 0.28]], '#4c5a66'));
  p.push(k.poly('Ocean floor rock left facet', [[-0.48, 0.58], [-0.34, 0.44], [-0.38, 0.28], [-0.46, 0.34]], '#3a4652'));
  p.push(k.poly('Ocean floor rock right', [[0.42, 0.34], [0.56, 0.54], [0.7, 0.36], [0.6, 0.22]], '#443c2e'));
  p.push(k.poly('Ocean floor rock right facet', [[0.56, 0.54], [0.7, 0.36], [0.6, 0.22], [0.52, 0.3]], '#352e22'));
  for (let i = 0; i < 4; i++) {
    const u = -0.5 + i * 0.32;
    p.push(k.line(`Ocean floor sediment ripple ${i}`, [[u, 0.16 + (i % 2) * 0.05], [u + 0.1, 0.19 + (i % 2) * 0.05], [u + 0.2, 0.16 + (i % 2) * 0.05]], '#a8946e', 0.014));
  }
  p.push(k.poly('Ocean floor fish tail', [[-0.28, 0.68], [-0.5, 0.82], [-0.46, 0.68], [-0.5, 0.54]], '#8a7a5c'));
  p.push(k.blob('Ocean floor fish body', [[-0.3, 0.68], [-0.04, 0.8], [0.24, 0.74], [0.36, 0.64], [0.1, 0.54], [-0.2, 0.56]], '#b8a27a'));
  p.push(k.poly('Ocean floor fish dorsal fin', [[-0.05, 0.78], [0.05, 0.88], [0.14, 0.76]], '#96835e'));
  p.push(k.line('Ocean floor fish gill', [[0.18, 0.76], [0.14, 0.66], [0.18, 0.57]], '#8a7a5c', 0.014));
  p.push(k.circ('Ocean floor fish eye', 0.26, 0.68, 0.028, '#1c1810'));
  return p;
};


const camelHero: HeroFn = (d, cx, baseY, h) => {
  const k = kit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  const one = (u: number, s: number, name: string, load: string) => {
    p.push(k.line(`${name} leg back far`, [[u - 0.34 * s, 0.34 * s], [u - 0.38 * s, 0.02]], '#a86f36', 0.055 * s));
    p.push(k.line(`${name} leg front far`, [[u + 0.3 * s, 0.34 * s], [u + 0.36 * s, 0.02]], '#a86f36', 0.055 * s));
    p.push(k.blob(`${name} body`, [[u - 0.46 * s, 0.42 * s], [u - 0.3 * s, 0.62 * s], [u - 0.08 * s, 0.68 * s],
      [u + 0.14 * s, 0.6 * s], [u + 0.34 * s, 0.66 * s], [u + 0.46 * s, 0.48 * s], [u + 0.34 * s, 0.32 * s],
      [u - 0.28 * s, 0.3 * s]], '#c98d4d'));
    p.push(k.blob(`${name} hump`, [[u - 0.16 * s, 0.64 * s], [u - 0.02 * s, 0.86 * s], [u + 0.16 * s, 0.64 * s]], '#b57a3d'));
    p.push(k.blob(`${name} neck`, [[u + 0.36 * s, 0.5 * s], [u + 0.56 * s, 0.86 * s], [u + 0.68 * s, 0.86 * s],
      [u + 0.52 * s, 0.42 * s]], '#c98d4d'));
    p.push(k.blob(`${name} head`, [[u + 0.56 * s, 0.82 * s], [u + 0.68 * s, 0.94 * s], [u + 0.86 * s, 0.9 * s],
      [u + 0.84 * s, 0.8 * s], [u + 0.66 * s, 0.78 * s]], '#b57a3d'));
    p.push(k.circ(`${name} eye`, u + 0.7 * s, 0.88 * s, 0.025 * s, '#2e241a'));
    p.push(k.line(`${name} leg back`, [[u - 0.26 * s, 0.34 * s], [u - 0.2 * s, 0.02]], '#b57a3d', 0.06 * s));
    p.push(k.line(`${name} leg front`, [[u + 0.36 * s, 0.36 * s], [u + 0.3 * s, 0.02]], '#b57a3d', 0.06 * s));
    p.push(k.rect(`${name} load`, u - 0.14 * s, 0.86 * s, 0.3 * s, 0.2 * s, 0.02, load));
    p.push(k.line(`${name} load strap`, [[u - 0.14 * s, 0.72 * s], [u + 0.16 * s, 0.72 * s]], '#6b4a35', 0.02 * s));
    p.push(k.line(`${name} tail`, [[u - 0.46 * s, 0.48 * s], [u - 0.54 * s, 0.24 * s]], '#a86f36', 0.03 * s));
  };
  one(-0.34, 0.82, 'Caravan camel behind', '#7a3b4f');
  one(0.24, 1, 'Caravan camel', '#2a6b8a');
  return p;
};


/** Scuba diver, horizontal swimming pose: tank, mask, fins, torch
 *  beam. Added 2026-12-23 — Qwen planned a diver and the catalogue
 *  had none, so a wave was drawn instead (plan discarded). */
const diver: HeroFn = (d, cx, baseY, h) => {
  const k = kit(d, cx, baseY, h);
  const suit = '#e86a17', suitShade = '#c2540f', skin = '#b97a56';
  const p: VectorPath[] = [];
  // Torch beam first (behind hand, over water)
  p.push(k.blob('Torch beam', [[0.62, 0.42], [1.05, 0.18], [1.02, 0.62], [0.64, 0.5]], '#ffe9a8'));
  // Legs trailing left with fins (part leg = oscillation)
  p.push(k.blob('Diver leg upper', [[-0.18, 0.52], [-0.62, 0.66], [-0.7, 0.56], [-0.24, 0.42]], suitShade));
  p.push(k.blob('Diver leg lower', [[-0.2, 0.44], [-0.6, 0.4], [-0.66, 0.3], [-0.26, 0.34]], suit));
  p.push(k.blob('Diver fin upper', [[-0.66, 0.62], [-0.98, 0.82], [-0.9, 0.52], [-0.68, 0.5]], '#173a4d'));
  p.push(k.blob('Diver fin lower', [[-0.62, 0.36], [-0.96, 0.3], [-0.88, 0.12], [-0.64, 0.24]], '#173a4d'));
  // Torso
  p.push(k.blob('Diver body', [[-0.3, 0.58], [0.05, 0.68], [0.38, 0.62], [0.44, 0.46], [0.1, 0.36], [-0.26, 0.4]], suit));
  p.push(k.blob('Diver body shade', [[-0.26, 0.42], [0.1, 0.38], [0.42, 0.46], [0.3, 0.38], [-0.1, 0.32]], suitShade));
  // Air tank on back
  p.push(k.blob('Diver air tank', [[-0.16, 0.68], [0.22, 0.74], [0.3, 0.66], [-0.08, 0.6]], '#c8d4da'));
  p.push(k.blob('Diver tank valve', [[0.26, 0.72], [0.36, 0.7], [0.34, 0.63], [0.27, 0.65]], '#7d93a4'));
  // Arm reaching forward holding torch (part arm)
  p.push(k.blob('Diver arm', [[0.3, 0.5], [0.58, 0.44], [0.62, 0.36], [0.34, 0.4]], suitShade));
  p.push(k.circ('Diver hand', 0.62, 0.42, 0.045, skin));
  p.push(k.blob('Diver torch', [[0.62, 0.46], [0.74, 0.44], [0.74, 0.36], [0.62, 0.37]], '#263238'));
  // Head with mask + regulator (part head)
  p.push(k.circ('Diver head', 0.52, 0.58, 0.13, skin));
  p.push(k.blob('Diver hair', [[0.4, 0.66], [0.5, 0.72], [0.6, 0.68], [0.52, 0.62], [0.42, 0.6]], '#263238'));
  p.push(k.ell('Diver mask', 0.58, 0.58, 0.085, 0.06, '#9fd3e4', '#173a4d', 0.018));
  p.push(k.circ('Diver eye', 0.6, 0.59, 0.02, '#263238'));
  p.push(k.blob('Diver regulator', [[0.58, 0.47], [0.68, 0.46], [0.67, 0.4], [0.58, 0.41]], '#263238'));
  p.push(k.line('Diver hose', [[0.6, 0.44], [0.48, 0.52], [0.36, 0.64]], '#263238', 0.02));
  [[0.66, 0.78, 0.035], [0.56, 0.9, 0.026], [0.72, 0.94, 0.02]].forEach(([u, v, r], i) =>
    p.push(k.ell(`Diver bubble ${i + 1}`, u, v, r, r, '#dff2f7', '#9fd3e4', 0.01)));
  return p;
};

export const HEROES_C: Record<string, HeroFn> = {
  'ocean-wave': oceanWave,
  'ship-boat': shipBoat,
  fish,
  diver,
  elephant,
  'cow-goat': cowGoat,
  bird,
  'farm-crop': farmCrop,
  tractor,
  'village-home': villageHome,
  'city-towers': cityTowers,
  'car-road': carRoad,
  'food-plate': foodPlate,
  'water-drop': waterDrop,
  'fire-flame': fireFlame,
  'storm-rain': stormRain,
  'sun-heat': sunHeat,
  'family-home': familyHome,
  'child-play': childPlay,
};

/**
 * Subject-specific heroes registered by sentenceGeneral (not in
 * HEROES_C, whose catalogue is mirrored by the hero-detail recipes):
 * goat-only, water carrier and market stall.
 */
/** Native side-view seated dog: independent body/head/ear/paws/tail,
 * not a generic animal glyph. The caption supplies the dog; no extra species. */
const seatedDog:HeroFn=(d,cx,baseY,h)=>{
 const k=kit(d,cx,baseY,h),p:VectorPath[]=[];
 p.push(k.ell('Dog ground shadow',0,.06,.65,.055,'#665b50'));
 p.push(k.blob('Dog hindquarters',[[-.52,.08],[-.64,.3],[-.45,.53],[-.13,.57],[.07,.31],[-.06,.08]],'#8e5a37'));
 p.push(k.blob('Dog chest',[[-.15,.14],[-.2,.55],[.03,.73],[.3,.62],[.31,.2],[.18,.1]],'#bd8958'));
 p.push(k.blob('Dog chest light',[[.02,.12],[-.02,.49],[.16,.61],[.25,.51],[.2,.13]],'#dec09a'));
 p.push(k.blob('Dog front leg',[[.12,.12],[.08,.39],[.22,.43],[.29,.12]],'#a77146'));
 p.push(k.ell('Dog front paw',.21,.09,.13,.055,'#754931'));
 p.push(k.ell('Dog folded hind paw',-.3,.085,.17,.07,'#754931'));
 p.push(k.blob('Dog head',[[.02,.61],[-.01,.84],[.17,.98],[.37,.91],[.5,.75],[.4,.56],[.18,.54]],'#c58d5c'));
 p.push(k.blob('Dog muzzle',[[.34,.64],[.47,.74],[.64,.68],[.67,.57],[.52,.54],[.37,.57]],'#d9b58c'));
 p.push(k.blob('Dog hanging ear',[[-.04,.89],[.13,.94],[.17,.72],[.03,.6],[-.08,.74]],'#704126'));
 p.push(k.circ('Dog eye',.34,.79,.035,'#242125'));
 p.push(k.circ('Dog eye glint',.35,.8,.01,'#fff6e8'));
 p.push(k.ell('Dog nose',.65,.63,.055,.045,'#302622'));
 p.push(k.line('Dog mouth',[[.43,.57],[.55,.565],[.63,.59]],'#684132',.018));
 p.push(k.blob('Dog curved tail',[[-.44,.2],[-.67,.2],[-.77,.34],[-.7,.46],[-.63,.39],[-.57,.29],[-.43,.31]],'#8e5a37'));
 return p;
};
const darkSky:HeroFn=(d,cx,baseY,h)=>{
 const k=kit(d,cx,baseY,h);
 return [k.blob('Dark approaching cloud',[[-.7,.57],[-.75,.76],[-.5,.87],[-.34,.81],[-.12,1],[.15,.97],[.24,.83],[.52,.88],[.68,.75],[.72,.58],[.37,.5],[-.32,.51]],'#354052'),
  k.blob('Cloud shaded underside',[[-.7,.57],[-.42,.64],[-.12,.6],[.2,.67],[.48,.61],[.72,.58],[.37,.5],[-.32,.51]],'#242a3a'),
  k.blob('Distant dark cloud',[[-.55,.29],[-.45,.41],[-.23,.37],[-.03,.46],[.18,.34],[.23,.23],[-.18,.2]],'#50596c')];
};
const sundial:HeroFn=(d,cx,baseY,h)=>{
 const k=kit(d,cx,baseY,h),p:VectorPath[]=[];
 p.push(k.ell('Sundial base',0,.19,.64,.18,'#685a49'));
 p.push(k.ell('Sundial dial face',0,.26,.6,.18,'#d2b998'));
 p.push(k.ell('Sundial inner ring',0,.28,.52,.14,'#ebd5b3','#927950',.012));
 for(let i=0;i<12;i++){const q=i*Math.PI/6;p.push(k.line('Sundial hour mark '+i,[[Math.cos(q)*.48,.28+Math.sin(q)*.12],[Math.cos(q)*.42,.28+Math.sin(q)*.095]],'#806947',.016));}
 p.push(k.poly('Sundial cast shadow',[[-.03,.28],[.5,.17],[.2,.28]],'#978669'));
 p.push(k.poly('Sundial gnomon',[[-.04,.28],[-.02,.76],[.24,.28]],'#8a7354'));
 p.push(k.line('Sundial gnomon edge',[[-.02,.76],[.24,.28]],'#f6e6c6',.022));
 return p;
};
/** Earth-Sun orbital schematic; schematic scale, exactly the two named
 * bodies. No added planets, moon, satellite or fictional motion. */
const earthSunOrbit:HeroFn=(d,cx,baseY,h)=>{
 const k=kit(d,cx,baseY,h),p:VectorPath[]=[];
 p.push(k.ell('Earth orbit path',0,.58,.82,.37,'none','#91a8bc',.018));
 p.push(k.circ('Sun outer glow',0,.58,.24,'#d68c28'));
 p.push(k.circ('Sun core',0,.58,.2,'#f4c45b'));
 p.push(k.ell('Sun light face',-.045,.64,.11,.07,'#ffdc88'));
 p.push(k.circ('Earth globe',.7,.39,.105,'#3a82c7'));
 p.push(k.blob('Earth continent one',[[.63,.42],[.67,.47],[.74,.45],[.72,.4],[.65,.38]],'#79b68b'));
 p.push(k.blob('Earth continent two',[[.71,.36],[.78,.39],[.76,.34],[.72,.31]],'#79b68b'));
 p.push(k.ell('Earth reflected light',.675,.43,.025,.04,'#aad5ec'));
 return p;
};

/* ---------------- village scenes (owner 2026-12-23) ----------------
 * Whole village moments as one layered hero: far plane (hills, hut,
 * tree line), mid plane (the named place: paddy plots, pond, well,
 * canal), foreground plane (bund, bank, cracked earth) and people at
 * true scene scale — an adult is about half the scene height, never a
 * giant over the field. Muted folk palette, flat cel planes with one
 * shade step, no text. Limb/head path names carry their owner
 * ("Farmer arm left") so part layers pivot at the shoulder/hip joint.
 * Portrait compresses the horizontal design and stacks taller so the
 * scene still fills a 9:16 frame instead of shrinking to a stamp. */

type SceneKit = ReturnType<typeof sceneKit>;
function sceneKit(d: D, cx: number, baseY: number, h: number) {
  const portrait = !d.landscape;
  // Fill the composition cap box instead of floating small in it:
  // taller scene, horizontally compressed design (people keep true
  // proportions via person()).
  const hh = portrait ? Math.min(0.8, h * 1.9) : Math.min(0.8, h * 1.22);
  const ux = portrait ? 0.36 : 0.84;
  const k = kit(d, cx, baseY, hh);
  const P = (a: UV[]): UV[] => a.map(([u, v]) => [u * ux, v]);
  return {
    d, cx, baseY, hh, ux, portrait,
    poly: (n: string, a: UV[], f: string) => k.poly(n, P(a), f),
    blob: (n: string, a: UV[], f: string) => k.blob(n, P(a), f),
    line: (n: string, a: UV[], c: string, w: number) => k.line(n, P(a), c, w),
    ell: (n: string, u: number, v: number, ru: number, rv: number, f: string, stroke = 'none', sw = 0) =>
      k.ell(n, u * ux, v, ru * ux, rv, f, stroke, sw),
    circ: (n: string, u: number, v: number, r: number, f: string) =>
      k.ell(n, u * ux, v, r, r, f),
    rect: (n: string, u: number, vTop: number, wu: number, hv: number, r: number, f: string) =>
      k.rect(n, u * ux, vTop, wu * ux, hv, r * ux, f),
    /** Person standing at design (u, vBase); scale = fraction of scene height. */
    // Scene-detail figure: drawPerson's full detail is ~82 paths,
    // which chunks a village hero past the layer path budget and
    // splits the scene. Keep silhouette, limbs, outfit planes, head
    // and hair mass (~30 paths); micro detail is invisible at scene
    // scale anyway.
    person: (u: number, vBase: number, scale: number, opts: Parameters<typeof drawPerson>[4]) =>
      drawPerson(d, cx + u * ux * ((hh * d.H) / d.W), baseY - vBase * hh, hh * scale, opts)
        .filter((pth) => !/ground shadow|crease|knee fold|cuff|fold|fingers|thumb|button|placket|side slit|highlight|shine|strand|sideburn|cheek|brow|nose|eye|mouth|lip|ear|facet|pleat|lace|sole|waist band|collar|drape|hand|finger|sleeve|hem|shade/.test(pth.name)
          && !/\b(leg|arm|foot|head|hair)\b[^ ]*( left| right)? shade/.test(pth.name)),
  };
}


/**
 * One unified stylized figure (owner 2026-12-23: human body unified,
 * not separate floating parts; dress/hands bad; simple, not real).
 * Every part overlaps the next — neck into torso, shoulders into
 * sleeves, hips into legs/dress — and part names avoid arm/leg/head
 * so downstream part-splitting cannot tear the body into floating
 * pieces: the whole figure moves as one body. No face detail, no
 * fingers: clean colour blocks a person can read at thumbnail size.
 */
interface FigureOpts {
  skin: string; top: string; bottom: string;
  hair?: 'short' | 'braid' | 'grey'; dress?: boolean;
  lean?: number; hipY?: number; shoulderY?: number; headY?: number;
  armL?: [number, number]; armR?: [number, number]; spread?: number;
}
function unifiedFigure(
  k: SceneKit, u: number, vBase: number, s: number, name: string, o: FigureOpts,
): VectorPath[] {
  const X = (du: number) => u + du * s, Y = (dv: number) => vBase + dv * s;
  const lean = o.lean ?? 0, hipY = o.hipY ?? 0.48;
  const shY = o.shoulderY ?? 0.78, headY = o.headY ?? 0.9;
  const spread = o.spread ?? 0.13;
  const p: VectorPath[] = [];
  const limbShape = (label: string, pts: [number, number][], w: number, fill: string) => {
    const left: [number, number][] = [], right: [number, number][] = [];
    pts.forEach(([du, dv], i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const taper = i === pts.length - 1 ? 0.55 : i === 0 ? 1.12 : 0.88;
      left.push([X(du - (dy / len) * w * taper), Y(dv + (dx / len) * w * taper)]);
      right.push([X(du + (dy / len) * w * taper), Y(dv - (dx / len) * w * taper)]);
    });
    return k.blob(label, [...left, ...right.reverse()], fill);
  };
  if (o.dress) {
    // One-piece dress/sari silhouette: shoulders to hem, single shape.
    p.push(k.blob(`${name} body`, [
      [X(lean - 0.115), Y(shY)], [X(lean - 0.05), Y(shY + 0.035)], [X(lean + 0.05), Y(shY + 0.035)],
      [X(lean + 0.115), Y(shY)], [X(0.085), Y(0.58)], [X(0.155), Y(0.03)], [X(-0.155), Y(0.03)], [X(-0.085), Y(0.58)],
    ], o.bottom));
    p.push(k.blob(`${name} upper`, [
      [X(lean - 0.115), Y(shY + 0.015)], [X(lean + 0.115), Y(shY + 0.015)],
      [X(0.085), Y(0.56)], [X(-0.085), Y(0.56)],
    ], o.top));
  } else {
    // Legs start inside the torso; torso overlaps their tops.
    p.push(limbShape(`${name} lower left`,
      [[-0.05, hipY + 0.06], [-spread * 0.8, hipY * 0.55], [-spread, 0.03]], 0.04, o.bottom));
    p.push(limbShape(`${name} lower right`,
      [[0.05, hipY + 0.06], [spread * 0.85, hipY * 0.55], [spread * 1.1, 0.03]], 0.04, o.bottom));
    p.push(k.blob(`${name} body`, [
      [X(lean - 0.135), Y(shY - 0.02)], [X(lean - 0.06), Y(shY + 0.035)], [X(lean + 0.06), Y(shY + 0.035)],
      [X(lean + 0.135), Y(shY - 0.02)], [X(0.105), Y(hipY + 0.08)], [X(0.115), Y(hipY - 0.05)], [X(-0.115), Y(hipY - 0.05)], [X(-0.105), Y(hipY + 0.08)],
    ], o.top));
  }
  // Feet: heel-to-toe wedge points, not floating ellipses.
  const foot=(side:string,u:number)=>p.push(k.blob(`${name} base ${side}`,[
    [X(u-0.028),Y(0.04)],[X(u+0.012),Y(0.04)],[X(u+0.065),Y(0.014)],[X(u+0.068),Y(0.0)],[X(u-0.032),Y(0.0)]],o.skin));
  foot('left',-spread); foot('right',spread*1.05);
  // Arms: sleeve from inside the shoulder, forearm continuing to a
  // simple rounded end — one connected line each side, no hands.
  const arm = (side: 'left' | 'right', end: [number, number]) => {
    const sx = lean + (side === 'left' ? -0.11 : 0.11);
    const ex = (sx + end[0]) / 2 + (side === 'left' ? -0.03 : 0.03);
    const ey = (shY + end[1]) / 2;
    p.push(limbShape(`${name} limb ${side}`,
      [[sx, shY - 0.02], [ex, ey], [end[0], end[1]]], 0.03, o.skin));
    p.push(limbShape(`${name} sleeve ${side}`,
      [[sx, shY - 0.01], [ex, ey + 0.03]], 0.042, o.top));
    // Rounded mitt end anchored on the arm line (no stuck-on hand).
    p.push(k.ell(`${name} limb end ${side}`, X(end[0]), Y(end[1]), 0.027*s, 0.038*s, o.skin));
  };
  arm('left', o.armL ?? [-0.2, hipY - 0.02]);
  arm('right', o.armR ?? [0.2, hipY - 0.02]);
  // Neck bridges torso and head; hair overlaps the head.
  p.push(k.blob(`${name} neck`, [
    [X(lean - 0.04), Y(shY - 0.02)], [X(lean + 0.04), Y(shY - 0.02)],
    [X(lean + 0.035), Y(headY - 0.02)], [X(lean - 0.035), Y(headY - 0.02)],
  ], o.skin));
  // Oval face with jaw taper points, not a plain circle.
  p.push(k.blob(`${name} face`, [
    [X(lean-0.064),Y(headY+0.025)],[X(lean-0.05),Y(headY+0.082)],[X(lean),Y(headY+0.095)],[X(lean+0.05),Y(headY+0.082)],
    [X(lean+0.064),Y(headY+0.025)],[X(lean+0.042),Y(headY-0.05)],[X(lean),Y(headY-0.078)],[X(lean-0.042),Y(headY-0.05)]], o.skin));
  const hair = o.hair === 'grey' ? '#c9c9c9' : '#4a3828';
  p.push(k.blob(`${name} cap`, [
    [X(lean - 0.072), Y(headY + 0.005)], [X(lean - 0.055), Y(headY + 0.085)], [X(lean), Y(headY + 0.1)],
    [X(lean + 0.055), Y(headY + 0.085)], [X(lean + 0.072), Y(headY + 0.005)],
    [X(lean + 0.028), Y(headY + 0.04)], [X(lean - 0.028), Y(headY + 0.04)],
  ], hair));
  if (o.hair === 'braid') {
    p.push(limbShape(`${name} plait`,
      [[lean + 0.07, headY + 0.02], [lean + 0.11, shY - 0.08], [lean + 0.09, 0.56]], 0.028, hair));
  }
  return p;
}

/** Bamboo-and-thatch hut: stilts, woven wall bands, layered thatch. */
function bambooHut(k: SceneKit, u: number, v: number, s: number, name: string, wall = '#d9c49a', roof = '#b8934f'): VectorPath[] {
  const p: VectorPath[] = [];
  const X = (du: number) => u + du * s, Y = (dv: number) => v + dv * s;
  [-0.28, 0.3].forEach((du, i) =>
    p.push(k.rect(`${name} stilt ${i + 1}`, X(du), Y(0.14), 0.045 * s, 0.16 * s, 0.01, '#8a6a42')));
  p.push(k.poly(`${name} floor`, [[X(-0.42), Y(0.14)], [X(0.44), Y(0.14)], [X(0.4), Y(0.2)], [X(-0.38), Y(0.2)]], '#a97c50'));
  p.push(k.rect(`${name} walls`, X(-0.36), Y(0.66), 0.72 * s, 0.48 * s, 0.015, wall));
  p.push(k.poly(`${name} gable`, [[X(-0.36), Y(0.66)], [X(0), Y(0.92)], [X(0.36), Y(0.66)]], wall));
  [0.42].forEach((dv, i) =>
    p.push(k.line(`${name} woven band ${i + 1}`, [[X(-0.36), Y(dv)], [X(0.36), Y(dv)]], '#b89a6e', 0.016 * s)));
  [-0.24, 0.24].forEach((du, i) =>
    p.push(k.line(`${name} bamboo post ${i + 1}`, [[X(du), Y(0.62)], [X(du), Y(0.18)]], '#9a7a4e', 0.022 * s)));
  // Pitched thatch: two straight slopes meeting at a ridge point —
  // a rounded blob roof reads as a mushroom cap (owner verdict).
  p.push(k.poly(`${name} thatch roof left`, [[X(-0.54), Y(0.62)], [X(0), Y(0.98)], [X(0), Y(0.88)], [X(-0.42), Y(0.62)]], roof));
  p.push(k.poly(`${name} thatch roof right`, [[X(0), Y(0.98)], [X(0.54), Y(0.62)], [X(0.42), Y(0.62)], [X(0), Y(0.88)]], '#c2a05e'));
  p.push(k.line(`${name} thatch eave`, [[X(-0.54), Y(0.62)], [X(0.54), Y(0.62)]], '#84652f', 0.03 * s));
  p.push(k.line(`${name} thatch ridge`, [[X(-0.03), Y(0.98)], [X(0.03), Y(0.98)]], '#84652f', 0.035 * s));
  p.push(k.blob(`${name} door`, [[X(-0.1), Y(0.2)], [X(-0.1), Y(0.46)], [X(0.01), Y(0.54)], [X(0.12), Y(0.46)], [X(0.12), Y(0.2)]], '#6e4f2e'));
  p.push(k.rect(`${name} window`, X(0.2), Y(0.52), 0.14 * s, 0.16 * s, 0.01, '#d9a441'));
  p.push(k.line(`${name} window cross`, [[X(0.27), Y(0.52)], [X(0.27), Y(0.36)]], '#8a6a42', 0.014 * s));
  return p;
}

/** Distant hut silhouette (5 paths) for far planes. */
function miniHut(k: SceneKit, u: number, v: number, s: number, name: string): VectorPath[] {
  const X = (du: number) => u + du * s, Y = (dv: number) => v + dv * s;
  return [
    k.rect(`${name} walls`, X(-0.34), Y(0.58), 0.68 * s, 0.42 * s, 0.015, '#d9c49a'),
    k.poly(`${name} gable`, [[X(-0.34), Y(0.58)], [X(0), Y(0.86)], [X(0.34), Y(0.58)]], '#d9c49a'),
    k.poly(`${name} thatch roof left`, [[X(-0.52), Y(0.56)], [X(0), Y(0.95)], [X(0), Y(0.86)], [X(-0.4), Y(0.56)]], '#b8934f'),
    k.poly(`${name} thatch roof right`, [[X(0), Y(0.95)], [X(0.52), Y(0.56)], [X(0.4), Y(0.56)], [X(0), Y(0.86)]], '#9a7a3e'),
    k.blob(`${name} door`, [[X(-0.09), Y(0.16)], [X(-0.09), Y(0.42)], [X(0.01), Y(0.5)], [X(0.11), Y(0.42)], [X(0.11), Y(0.16)]], '#6e4f2e'),
    k.rect(`${name} window`, X(0.18), Y(0.48), 0.13 * s, 0.15 * s, 0.01, '#d9a441'),
  ];
}

/** Layered muted tree: forked trunk, three canopy planes. */
function villageTree(k: SceneKit, u: number, v: number, s: number, name: string, dark = '#6d9a52', light = '#86b364'): VectorPath[] {
  // One simple stylized tree: tapered trunk, two overlapping canopy
  // blobs. No fork lines, no facet planes (owner: complicated trees).
  return [
    k.poly(`${name} stem`, [[u - 0.035 * s, v], [u - 0.015 * s, v + 0.36 * s], [u + 0.03 * s, v + 0.36 * s], [u + 0.05 * s, v]], '#8a6a48'),
    k.blob(`${name} canopy shade`, [[u - 0.3 * s, v + 0.52 * s], [u - 0.16 * s, v + 0.8 * s], [u + 0.16 * s, v + 0.84 * s], [u + 0.32 * s, v + 0.58 * s], [u + 0.14 * s, v + 0.42 * s], [u - 0.16 * s, v + 0.42 * s]], dark),
    k.blob(`${name} canopy`, [[u - 0.24 * s, v + 0.6 * s], [u - 0.08 * s, v + 0.86 * s], [u + 0.18 * s, v + 0.8 * s], [u + 0.24 * s, v + 0.58 * s], [u - 0.02 * s, v + 0.5 * s]], light),
  ];
}

/** One rice seedling tuft: five blades as a single zigzag plane. */
function riceTuft(k: SceneKit, u: number, v: number, s: number, name: string, color: string): VectorPath {
  const b = (du: number, dv: number): UV => [u + du * s, v + dv * s];
  return k.poly(name, [
    b(-0.09, 0), b(-0.13, 0.3), b(-0.05, 0.06), b(-0.045, 0.38), b(0, 0.08),
    b(0.03, 0.44), b(0.05, 0.08), b(0.11, 0.34), b(0.09, 0),
  ], color);
}

/** Origami paper boat: folded hull, centre peak, side flaps, fold lines. */
function paperBoat(k: SceneKit, u: number, v: number, s: number, name: string): VectorPath[] {
  const X = (du: number) => u + du * s, Y = (dv: number) => v + dv * s;
  return [
    k.poly(`${name} hull`, [[X(-0.34), Y(0.16)], [X(0.34), Y(0.16)], [X(0.2), Y(0)], [X(-0.2), Y(0)]], '#f6f1e4'),
    k.poly(`${name} hull shade`, [[X(0.02), Y(0.16)], [X(0.34), Y(0.16)], [X(0.2), Y(0)], [X(0.02), Y(0)]], '#ddd2ba'),
    k.poly(`${name} left flap`, [[X(-0.34), Y(0.16)], [X(-0.12), Y(0.16)], [X(-0.2), Y(0.3)]], '#efe6d2'),
    k.poly(`${name} right flap`, [[X(0.34), Y(0.16)], [X(0.12), Y(0.16)], [X(0.2), Y(0.3)]], '#e3d8c2'),
    k.poly(`${name} centre peak`, [[X(-0.13), Y(0.16)], [X(0), Y(0.44)], [X(0.13), Y(0.16)]], '#fbf7ec'),
    k.poly(`${name} peak shade`, [[X(0), Y(0.44)], [X(0.13), Y(0.16)], [X(0.01), Y(0.16)]], '#e8dec9'),
    k.line(`${name} fold line`, [[X(-0.2), Y(0.02)], [X(0.2), Y(0.02)]], '#c9b995', 0.014 * s),
  ];
}

/* ------------------------------------------------------ paddy field */
const paddyField: HeroFn = (d, cx, baseY, h, variant) => {
  const k = sceneKit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  // No plot panels: background field + bund lines carry the place;
  // hero adds tufts, path and farmer (panels read as stacked trays).
  const rows: [number, number, number][] = [
    [0.515, 0.17, 7], [0.415, 0.21, 6], [0.295, 0.27, 5], [0.165, 0.35, 5],
  ];
  rows.forEach(([v, s, n], r) => {
    for (let i = 0; i < n; i++) {
      const u = -0.78 + (i * 1.56) / Math.max(1, n - 1) + (r % 2) * 0.05;
      if (u > -0.62 && u < -0.18 && r >= 2) continue;
      p.push(riceTuft(k, u, v, s, `Paddy rice row ${r + 1} tuft ${i + 1}`, r % 2 ? '#5d7f43' : '#6d8f4a'));
    }
  });
  p.push(k.poly('Paddy bund path', [[-0.72, 0], [-0.34, 0], [-0.3, 0.34], [-0.42, 0.58], [-0.54, 0.58], [-0.52, 0.32]], '#c9ae7e'));
  p.push(k.line('Paddy path edge', [[-0.52, 0.32], [-0.54, 0.58]], '#a98a5f', 0.016));
  p.push(...unifiedFigure(k, -0.42, 0.07, 0.52, 'Farmer', {
    skin: '#a06a42', top: '#7d9a6a', bottom: '#e8dcc0', spread: 0.16,
    armL: [-0.22, 0.44], armR: [0.2, 0.5],
  }));
  const hatV = 0.07 + 0.52 * 0.96;
  p.push(k.ell('Farmer straw hat brim', -0.4, hatV, 0.11, 0.028, '#d9bc7a'));
  p.push(k.blob('Farmer straw hat crown', [[-0.47, hatV], [-0.45, hatV + 0.055], [-0.35, hatV + 0.055], [-0.33, hatV]], '#c9a95e'));
  p.push(k.blob('Paddy front bund', [[-0.98, 0.05], [-0.4, 0.09], [0.3, 0.07], [0.98, 0.05], [0.98, 0], [-0.98, 0]], '#a98a5f'));
  p.push(riceTuft(k, 0.86, 0.02, 0.5, 'Paddy foreground rice right', '#4e6d38'));
  p.push(riceTuft(k, 0.62, 0.01, 0.4, 'Paddy foreground rice mid', '#5d7f43'));
  p.push(riceTuft(k, -0.9, 0.01, 0.44, 'Paddy foreground rice left', '#4e6d38'));
  return p;
};

/* ------------------------------------------------------- paper boats */
const paperBoats: HeroFn = (d, cx, baseY, h, variant) => {
  const k = sceneKit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  p.push(...bambooHut(k, -0.56, 0.3, 0.58, 'Paper boat bamboo hut'));
  p.push(k.blob('Paper boat far bank', [[-0.98, 0.42], [-0.4, 0.47], [0.3, 0.45], [0.98, 0.43], [0.98, 0.34], [-0.98, 0.34]], '#93ad63'));
  p.push(k.blob('Paper boat pond water', [[-0.98,0.3],[-0.6,0.42],[-0.1,0.38],[0.45,0.43],[0.98,0.34],[0.9,0.16],[0.4,0.08],[-0.2,0.12],[-0.8,0.1]], '#8fb3b5'));
  p.push(k.blob('Paper boat pond light', [[-0.7,0.32],[-0.2,0.38],[0.35,0.36],[0.55,0.28],[0.1,0.2],[-0.5,0.22]], '#a8c4c0'));
  ([[-0.3, 0.22, 0.3], [0.34, 0.17, 0.36], [0.62, 0.3, 0.24]] as [number, number, number][]).forEach(([u, v, r], i) =>
    p.push(k.ell(`Paper boat ripple ellipse ${i + 1}`, u, v, r, r * 0.24, 'none', '#dcebe6', 0.012)));
  p.push(...paperBoat(k, -0.3, 0.21, 0.62, 'Boat one'));
  p.push(...paperBoat(k, 0.36, 0.14, 0.8, 'Boat two'));
  p.push(...paperBoat(k, 0.64, 0.28, 0.44, 'Boat three'));
  if (variant === 2) p.push(...paperBoat(k, -0.66, 0.32, 0.36, 'Boat four'));
  const child = (u: number, s: number, name: string, shirt: string, reach: boolean) => {
    p.push(...unifiedFigure(k, u, 0.04, s, name, {
      skin: '#a06a42', top: shirt, bottom: shirt, dress: true,
      hipY: 0.3, shoulderY: 0.58, headY: 0.72, spread: 0.14,
      armL: [-0.22, 0.16], armR: reach ? [0.4, 0.24] : [0.2, 0.16],
    }));
  };
  child(-0.64, 0.44, 'Child one', '#c47a4a', true);
  child(0.0, 0.38, 'Child two', '#7d8f6a', false);
  p.push(k.blob('Paper boat near bank', [[-0.98, 0.04], [-0.3, 0.08], [0.4, 0.06], [0.98, 0.04], [0.98, 0], [-0.98, 0]], '#7cab57'));
  p.push(riceTuft(k, -0.9, 0.01, 0.36, 'Paper boat bank grass left', '#5d7f43'));
  p.push(riceTuft(k, 0.9, 0.01, 0.4, 'Paper boat bank grass right', '#5d7f43'));
  return p;
};

/* --------------------------------------------------- mother cooking */
const motherCooking: HeroFn = (d, cx, baseY, h, variant) => {
  const k = sceneKit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  // Straight house wall + pitched eave (an arched blob read as a cave).
  p.push(k.poly('Cooking courtyard wall', [[-0.82, 0.02], [-0.82, 0.8], [0.86, 0.8], [0.86, 0.02]], '#f3e2c2'));
  p.push(k.poly('Cooking wall shade', [[0.45, 0.8], [0.86, 0.8], [0.86, 0.02], [0.45, 0.02]], '#ecd7ae'));
  p.push(k.poly('Cooking thatch eave', [[-0.9, 0.8], [-0.2, 0.98], [0.94, 0.8], [0.86, 0.76], [-0.82, 0.76]], '#c2a05e'));
  p.push(k.rect('Cooking window', 0.58, 0.82, 0.24, 0.3, 0.015, '#8a6a42'));
  p.push(k.rect('Cooking window light', 0.615, 0.785, 0.17, 0.24, 0.01, '#f0dcb2'));
  p.push(k.line('Cooking window bars', [[0.7, 0.785], [0.7, 0.545]], '#8a6a42', 0.016));
  p.push(k.line('Cooking swept arc', [[-0.8, 0.12], [-0.3, 0.06], [0.3, 0.1]], '#b89a6e', 0.014));
  p.push(k.line('Cooking swept arc two', [[-0.5, 0.2], [0.1, 0.15], [0.7, 0.19]], '#b89a6e', 0.013));
  p.push(k.blob('Cooking clay stove', [[-0.32, 0.04], [-0.34, 0.2], [-0.2, 0.29], [0.04, 0.29], [0.13, 0.2], [0.11, 0.04]], '#a97a52'));
  p.push(k.blob('Cooking stove shade', [[0.0, 0.29], [0.13, 0.2], [0.11, 0.04], [-0.02, 0.04]], '#8f6440'));
  p.push(k.blob('Cooking stove mouth', [[-0.19, 0.05], [-0.19, 0.15], [-0.1, 0.2], [-0.01, 0.15], [-0.01, 0.05]], '#4a3524'));
  p.push(k.blob('Cooking flame outer', [[-0.16, 0.06], [-0.13, 0.15], [-0.09, 0.21], [-0.05, 0.14], [-0.03, 0.06]], '#d98a4a'));
  p.push(k.blob('Cooking flame inner', [[-0.13, 0.06], [-0.11, 0.14], [-0.09, 0.19], [-0.07, 0.13], [-0.06, 0.06]], '#eec27a'));
  p.push(k.line('Cooking firewood log', [[-0.3, 0.03], [-0.08, 0.08]], '#6e5136', 0.035));
  p.push(k.line('Cooking firewood log two', [[0.1, 0.03], [-0.04, 0.07]], '#7d5c3e', 0.032));
  p.push(k.blob('Cooking rice pot', [[-0.28, 0.29], [-0.3, 0.4], [-0.19, 0.46], [0.02, 0.46], [0.1, 0.4], [0.08, 0.29]], '#6e5a4a'));
  p.push(k.ell('Cooking pot rim', -0.09, 0.455, 0.15, 0.03, '#85705c'));
  p.push(k.ell('Cooking rice surface', -0.09, 0.46, 0.115, 0.023, '#f6f1e4'));
  p.push(k.blob('Cooking pot lid', [[0.0, 0.48], [0.09, 0.53], [0.18, 0.5], [0.11, 0.45]], '#85705c'));
  p.push(k.line('Cooking steam curl', [[-0.15, 0.51], [-0.19, 0.62], [-0.13, 0.73]], '#e8e2d2', 0.026));
  p.push(...unifiedFigure(k, 0.3, 0.03, 0.62, 'Mother', {
    skin: '#a06a42', top: '#2e7d74', bottom: '#25665e', dress: true, hair: 'braid',
    armL: [-0.2, 0.42], armR: [-0.3, 0.62],
  }));
  p.push(k.line('Mother stirring spoon', [[0.12, 0.42], [0.02, 0.45], [-0.05, 0.47]], '#8a6a42', 0.024));
  const g = (du: number, dv: number): UV => [-0.64 + du * 0.88, dv * 0.88];
  p.push(k.blob('Grandmother seated sari', [g(-0.2, 0.03), g(-0.16, 0.3), g(-0.02, 0.42), g(0.14, 0.34), g(0.2, 0.03)], '#7d7a8f'));
  p.push(k.blob('Grandmother sari shade', [g(0.04, 0.4), g(0.14, 0.34), g(0.2, 0.03), g(0.06, 0.03)], '#66637a'));
  p.push(k.line('Grandmother limb left', [g(-0.08, 0.4), g(-0.18, 0.24), g(-0.12, 0.1)], '#9a6a48', 0.062));
  p.push(k.line('Grandmother limb right', [g(0.08, 0.42), g(0.24, 0.5), g(0.34, 0.62)], '#9a6a48', 0.062));
  p.push(k.blob('Grandmother neck', [[-0.68, 0.36], [-0.6, 0.36], [-0.61, 0.46], [-0.67, 0.46]], '#9a6a48'));
  p.push(k.circ('Grandmother face', -0.64, 0.46, 0.075, '#9a6a48'));
  p.push(k.blob('Grandmother hair bun', [g(-0.09, 0.56), g(-0.05, 0.63), g(0.06, 0.62), g(0.09, 0.54), g(0.0, 0.57)], '#c9c9c9'));
  p.push(k.circ('Grandmother bun knot', -0.73, 0.53, 0.036, '#b5b5b5'));
  p.push(k.blob('Cooking rice basket', [[0.62, 0.04], [0.6, 0.16], [0.86, 0.16], [0.84, 0.04]], '#b8934f'));
  p.push(k.ell('Cooking basket rice', 0.73, 0.165, 0.12, 0.03, '#f6f1e4'));
  p.push(k.line('Cooking basket weave', [[0.62, 0.1], [0.84, 0.1]], '#9a7a3e', 0.014));
  p.push(k.blob('Cooking clay water pot', [[-0.42, 0.03], [-0.44, 0.14], [-0.36, 0.22], [-0.28, 0.14], [-0.3, 0.03]], '#a85f4a'));
  p.push(k.ell('Cooking water pot opening', -0.36, 0.215, 0.045, 0.014, '#7d4634'));
  if (variant === 1) p.push(k.circ('Cooking courtyard hen', 0.88, 0.09, 0.05, '#e8e2d2'));
  return p;
};

/* -------------------------------------------------------- dry well */
const villageWell: HeroFn = (d, cx, baseY, h, variant) => {
  const k = sceneKit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  const cracks: UV[][] = [
    [[-0.9, 0.14], [-0.66, 0.1], [-0.52, 0.16], [-0.34, 0.11]],
    [[0.3, 0.08], [0.52, 0.13], [0.7, 0.07], [0.9, 0.12]],
    [[-0.7, 0.34], [-0.48, 0.3], [-0.3, 0.36]],
    [[0.44, 0.32], [0.64, 0.28], [0.84, 0.34]],
  ];
  cracks.forEach((pts, i) => p.push(k.line(`Well earth crack ${i + 1}`, pts, '#a98a5f', 0.014)));
  p.push(k.blob('Well brick ring', [[-0.34, 0.16], [-0.36, 0.4], [-0.2, 0.48], [0.2, 0.48], [0.36, 0.4], [0.34, 0.16]], '#b07a52'));
  p.push(k.blob('Well ring shade', [[0.08, 0.48], [0.2, 0.48], [0.36, 0.4], [0.34, 0.16], [0.1, 0.16]], '#96643f'));
  [0.27, 0.37].forEach((v, i) =>
    p.push(k.line(`Well brick course ${i + 1}`, [[-0.35, v], [0.35, v]], '#96643f', 0.013)));
  p.push(k.ell('Well mouth rim', 0, 0.475, 0.34, 0.075, '#c48f5e'));
  p.push(k.ell('Well dry shaft', 0, 0.475, 0.27, 0.056, '#3a2c20'));
  p.push(k.ell('Well shaft dust', 0, 0.465, 0.16, 0.032, '#6e5136'));
  p.push(k.rect('Well post left', -0.4, 0.92, 0.055, 0.56, 0.012, '#7d5c3e'));
  p.push(k.rect('Well post right', 0.345, 0.92, 0.055, 0.56, 0.012, '#6e5136'));
  p.push(k.line('Well crossbar', [[-0.44, 0.9], [0.44, 0.9]], '#8a6a42', 0.045));
  p.push(k.line('Well rope', [[0, 0.9], [0, 0.62]], '#a98a5f', 0.014));
  p.push(k.poly('Well empty bucket', [[-0.09, 0.62], [0.09, 0.62], [0.07, 0.5], [-0.07, 0.5]], '#7d8a8f'));
  p.push(k.poly('Well bucket shade', [[0.01, 0.62], [0.09, 0.62], [0.07, 0.5], [0.01, 0.5]], '#66737a'));
  p.push(k.line('Well bucket handle', [[-0.09, 0.62], [0, 0.7], [0.09, 0.62]], '#5d6a70', 0.012));
  p.push(...unifiedFigure(k, -0.58, 0.05, 0.54, 'Woman', {
    skin: '#96603c', top: '#5e7a8a', bottom: '#4c6575', dress: true, hair: 'braid',
    armL: [-0.17, 0.4], armR: [0.15, 0.38],
  }));
  p.push(k.blob('Woman dry clay pot', [[-0.44, 0.05], [-0.46, 0.16], [-0.38, 0.23], [-0.3, 0.16], [-0.32, 0.05]], '#a85f4a'));
  p.push(k.ell('Woman pot opening', -0.38, 0.225, 0.042, 0.013, '#7d4634'));
  p.push(...unifiedFigure(k, 0.6, 0.06, 0.5, 'Elder', {
    skin: '#a06a42', top: '#b3a284', bottom: '#8a7a5e', hair: 'grey', lean: -0.04,
    armL: [-0.2, 0.46], armR: [0.18, 0.52],
  }));
  p.push(k.poly('Elder empty bucket', [[0.76, 0.2], [0.9, 0.2], [0.88, 0.1], [0.78, 0.1]], '#8a9296'));
  if (variant === 2) p.push(k.line('Well heat wisp', [[-0.2, 0.56], [-0.14, 0.64], [-0.2, 0.72]], '#d9bc7a', 0.016));
  return p;
};

/* ----------------------------------------------------------- canal */
const canalField: HeroFn = (d, cx, baseY, h, variant) => {
  const k = sceneKit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  ([[-0.8, 0.42], [-0.56, 0.46], [-0.72, 0.26], [-0.48, 0.18], [0.52, 0.44], [0.78, 0.4], [0.6, 0.24], [0.86, 0.16]] as [number, number][]).forEach(([u, v], i) =>
    p.push(riceTuft(k, u, v, 0.22 + (0.5 - v) * 0.3, `Canal rice tuft ${i + 1}`, i % 2 ? '#5d7f43' : '#6d8f4a')));
  p.push(k.poly('Canal dug bank left', [[-0.2,0.56],[-0.08,0.56],[-0.14,0.36],[-0.2,0.16],[-0.26,0],[-0.44,0],[-0.36,0.2],[-0.28,0.4]], '#a98a5f'));
  p.push(k.poly('Canal dug bank right', [[0.14,0.56],[0.24,0.56],[0.32,0.36],[0.4,0.16],[0.48,0],[0.3,0],[0.24,0.18],[0.18,0.38]], '#9a7a4e'));
  p.push(k.poly('Canal water ribbon', [[-0.08,0.56],[0.14,0.56],[0.18,0.38],[0.24,0.18],[0.3,0],[-0.26,0],[-0.2,0.16],[-0.14,0.36]], '#7fa8a8'));
  p.push(k.poly('Canal water light', [[-0.02,0.54],[0.06,0.54],[0.09,0.34],[0.13,0.12],[0.08,0.04],[-0.08,0.04],[-0.07,0.2],[-0.05,0.38]], '#9dbfba'));
  p.push(k.line('Canal flow line left', [[-0.06, 0.5], [-0.14, 0.12]], '#dcebe6', 0.013));
  p.push(k.line('Canal flow line right', [[0.08, 0.48], [0.16, 0.1]], '#cfe0da', 0.012));
  ([[-0.3, 0.3], [0.36, 0.36], [-0.36, 0.12], [0.42, 0.14]] as [number, number][]).forEach(([u, v], i) =>
    p.push(k.ell(`Canal bank stone ${i + 1}`, u, v, 0.045, 0.028, '#9a8a72')));
  p.push(k.blob('Canal dug earth pile', [[-0.62, 0.02], [-0.52, 0.14], [-0.38, 0.15], [-0.3, 0.02]], '#8a6f47'));
  p.push(k.blob('Canal earth pile shade', [[-0.46, 0.15], [-0.38, 0.15], [-0.3, 0.02], [-0.42, 0.02]], '#77603c'));
  const digger = (u: number, s: number, name: string, shirt: string, flip: 1 | -1) => {
    const X = (du: number) => u + du * s * flip, Y = (dv: number) => dv * s;
    p.push(...unifiedFigure(k, u, 0.02, s, name, {
      skin: '#9a6a48', top: shirt, bottom: '#7a6248', lean: 0.2 * flip,
      hipY: 0.44, shoulderY: 0.72, headY: 0.84, spread: 0.18,
      armL: [0.36 * flip, 0.3], armR: [0.46 * flip, 0.38],
    }));
    p.push(k.line(`${name} spade handle`, [[X(0.3), Y(0.52)], [X(0.52), Y(0.08)]], '#8a6a42', 0.035 * s));
    p.push(k.poly(`${name} spade blade`, [[X(0.46), Y(0.14)], [X(0.6), Y(0.12)], [X(0.56), Y(0.0)], [X(0.46), Y(0.0)]], '#8a9aa0'));
    p.push(k.ell(`${name} straw hat brim`, X(0.2), Y(0.92), 0.15 * s, 0.03 * s, '#d9bc7a'));
  };
  digger(-0.56, 0.62, 'Digger one', '#7d9a6a', 1);
  digger(0.6, 0.58, 'Digger two', '#4e7a8a', -1);
  if (variant === 1) p.push(riceTuft(k, 0.9, 0.02, 0.42, 'Canal foreground rice', '#4e6d38'));
  return p;
};

/* ----------------------------------------------------- village pond */
const villagePond: HeroFn = (d, cx, baseY, h, variant) => {
  const k = sceneKit(d, cx, baseY, h);
  const p: VectorPath[] = [];
  p.push(k.blob('Pond monsoon cloud', [[-0.9, 0.78], [-0.82, 0.94], [-0.44, 1.0], [-0.08, 0.92], [0.3, 1.0], [0.66, 0.94], [0.9, 0.8], [0.6, 0.72], [-0.4, 0.72]], '#93a7b4'));
  p.push(k.blob('Pond cloud shade', [[-0.9, 0.78], [-0.4, 0.72], [0.6, 0.72], [0.9, 0.8], [0.66, 0.94], [0.3, 1.0], [0.34, 0.82], [-0.2, 0.8]], '#7f95a4'));
  for (let i = 0; i < 9; i++) {
    const u = -0.78 + i * 0.19;
    p.push(k.line(`Pond rain streak ${i + 1}`, [[u, 0.7 - (i % 3) * 0.04], [u - 0.05, 0.5 - (i % 3) * 0.04]], '#8fb3c4', 0.016));
  }
  p.push(...bambooHut(k, -0.62, 0.34, 0.56, 'Pond bamboo hut'));
  p.push(k.blob('Pond far bank', [[-0.98, 0.4], [-0.4, 0.46], [0.3, 0.44], [0.98, 0.42], [0.98, 0.32], [-0.98, 0.32]], '#6d8f4a'));
  p.push(k.blob('Pond water', [[-0.98,0.26],[-0.55,0.38],[0.05,0.34],[0.6,0.38],[0.98,0.28],[0.88,0.1],[0.35,0.03],[-0.3,0.07],[-0.85,0.05]], '#7fa3a8'));
  p.push(k.blob('Pond water light', [[-0.72,0.26],[-0.15,0.32],[0.42,0.3],[0.6,0.2],[0.05,0.13],[-0.55,0.15]], '#93b5b2'));
  ([[-0.5, 0.14, 0.2], [-0.08, 0.1, 0.26], [0.38, 0.18, 0.22], [0.68, 0.1, 0.16]] as [number, number, number][]).forEach(([u, v, r], i) =>
    p.push(k.ell(`Pond rain ellipse ${i + 1}`, u, v, r, r * 0.26, 'none', '#dcebe6', 0.012)));
  ([[-0.34, 0.2], [0.22, 0.12], [0.56, 0.22]] as [number, number][]).forEach(([u, v], i) => {
    p.push(k.ell(`Pond lotus pad ${i + 1}`, u, v, 0.09, 0.035, '#5d7f43'));
    p.push(k.line(`Pond lotus notch ${i + 1}`, [[u, v], [u + 0.08, v + 0.02]], '#7fa3a8', 0.012));
  });
  if (variant !== 1) {
    p.push(k.blob('Pond duck body', [[0.44, 0.26], [0.52, 0.32], [0.62, 0.31], [0.64, 0.26]], '#e8e2d2'));
    p.push(k.circ('Pond duck head', 0.63, 0.33, 0.035, '#e8e2d2'));
    p.push(k.poly('Pond duck beak', [[0.66, 0.33], [0.71, 0.315], [0.66, 0.3]], '#d9a441'));
  }
  p.push(k.blob('Pond near bank', [[-0.98, 0.04], [-0.3, 0.08], [0.4, 0.06], [0.98, 0.04], [0.98, 0], [-0.98, 0]], '#7cab57'));
  p.push(riceTuft(k, -0.88, 0.01, 0.38, 'Pond bank grass left', '#4e6d38'));
  p.push(riceTuft(k, 0.9, 0.01, 0.42, 'Pond bank grass right', '#4e6d38'));
  return p;
};

/** Riverside mountain village at sunset — vintage travel-poster
 * landscape (owner prompt test 2026-12-23): huge cream sun upper-left,
 * turquoise clouds, teal mountain planes, suspension bridge
 * middle-left, slate cottages with crimson roofs and golden windows
 * among pines on the right bank, turquoise river with reflections,
 * indigo foreground rocks and coral grasses. Flat planes, no outlines. */
const riversideVillage: HeroFn = (d) => {
  const p: VectorPath[] = [];
  const A = (pts: [number, number][]) => pts.map(([x, y]) => ({ p: [x, y] as [number, number], handle: 0.035 }));
  // Peach sunset sky; turquoise cloud mass takes the right sky.
  p.push(d.poly('Poster sky', [[-0.05,-0.05],[1.05,-0.05],[1.05,1.05],[-0.05,1.05]], '#f49a63'));
  p.push(d.pen('Poster turquoise cloud mass', A([
    [0.50,-0.08],[0.72,-0.08],[1.08,-0.08],[1.08,0.46],[0.92,0.40],[0.84,0.46],
    [0.76,0.36],[0.68,0.42],[0.62,0.30],[0.54,0.34],[0.50,0.20],[0.44,0.10],[0.46,0.0],
  ]), '#79b8bc'));
  // Ivory rim crescents along the cloud mass lit edge.
  const rimArc = (name: string, cx: number, cy: number, r: number, a0: number, a1: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 8; i++) { const a = a0 + (a1 - a0) * (i / 8);
      pts.push([cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r]); }
    p.push(d.taper(name, pts, pts.map((_, i) => 0.012 * Math.sin(Math.PI * i / 8) + 0.0015), '#fdf3e0'));
  };
  rimArc('Poster cloud rim top', 0.52, 0.10, 0.13, Math.PI * 0.75, Math.PI * 1.65);
  rimArc('Poster cloud rim mid', 0.60, 0.30, 0.10, Math.PI * 0.8, Math.PI * 1.7);
  rimArc('Poster cloud rim right', 0.88, 0.12, 0.09, Math.PI * 0.9, Math.PI * 1.8);
  // Huge pale cream sun upper-left (single disc, no double glow).
  p.push(d.ellipse('Poster huge cream sun', 0.245, 0.295, 0.215, 0.215, '#fbeecb'));
  // Cumulus band on the horizon + one centre cloud, ivory edges.
  p.push(...d.cumulus('Poster cloud centre', 0.50, 0.42, 1.15, '#6fb3b8', '#fdf3e0', '#5b9fa8'));
  p.push(...d.cumulus('Poster cloud horizon left', 0.16, 0.55, 1.25, '#7fb8bc', '#fdf3e0', '#679fa8'));
  p.push(...d.cumulus('Poster cloud horizon mid', 0.38, 0.52, 1.05, '#74aeb6', '#fdf3e0', '#5d96a2'));
  // Rounded mountain silhouettes (pen curves, not triangles).
  p.push(d.pen('Poster far mountains', A([
    [-0.05,0.66],[0.06,0.56],[0.18,0.60],[0.30,0.50],[0.44,0.58],[0.56,0.46],
    [0.68,0.54],[0.80,0.44],[0.94,0.52],[1.05,0.48],[1.05,0.72],[-0.05,0.72],
  ]), '#5f97a3'));
  p.push(d.pen('Poster near mountain right', A([
    [0.40,0.68],[0.52,0.52],[0.64,0.44],[0.78,0.50],[0.92,0.42],[1.05,0.50],[1.05,0.70],[0.40,0.70],
  ]), '#477e8f'));
  // River: calm turquoise occupying lower third, curving right.
  p.push(d.pen('Poster river', A([
    [-0.05,0.70],[0.20,0.665],[0.42,0.675],[0.58,0.72],[0.72,0.80],[0.86,0.92],
    [1.05,1.0],[1.05,1.05],[-0.05,1.05],
  ]), '#4d9aa8'));
  p.push(d.pen('Poster river light', A([
    [-0.05,0.76],[0.24,0.72],[0.44,0.74],[0.56,0.82],[0.62,0.95],[0.60,1.05],[-0.05,1.05],
  ]), '#79b8bc'));
  // Sun reflection: pale organic disc segment + broken streaks.
  p.push(d.ellipse('Poster sun reflection disc', 0.235, 0.94, 0.17, 0.17, '#b9d2c4'));
  p.push(...d.reflection('Poster sun reflection', 0.30, 0.80, 0.09, '#fbeecb', 6, 3));
  p.push(...d.reflection('Poster sky reflection', 0.58, 0.84, 0.10, '#a8d4d4', 5, 7));
  // Right rocky bank slope (cottages sit on its plateau).
  p.push(d.pen('Poster right bank slope', A([
    [0.34,0.72],[0.48,0.64],[0.60,0.575],[0.76,0.545],[0.94,0.56],[1.05,0.60],
    [1.08,0.90],[0.90,0.90],[0.70,0.82],[0.54,0.765],[0.42,0.74],
  ]), '#2c3a55'));
  p.push(d.poly('Poster bank underfill', [[0.46,0.70],[1.08,0.62],[1.08,1.05],[0.72,0.92],[0.52,0.80]], '#22304a'));
  p.push(d.poly('Poster bank rock facet', [[0.52,0.66],[0.66,0.585],[0.84,0.575],[0.94,0.63],[0.86,0.68],[0.72,0.66],[0.60,0.71],[0.52,0.70]], '#46536e'));
  p.push(d.poly('Poster bank rock facet two', [[0.62,0.73],[0.78,0.69],[0.94,0.72],[1.02,0.80],[0.90,0.86],[0.72,0.84],[0.62,0.79]], '#37445e'));
  p.push(d.poly('Poster bank teal scrub', [[0.56,0.76],[0.62,0.72],[0.68,0.75],[0.74,0.71],[0.80,0.75],[0.87,0.72],[0.94,0.76],[1.0,0.74],[1.04,0.82],[0.94,0.88],[0.76,0.86],[0.60,0.82]], '#2e6e6a'));
  p.push(d.poly('Poster bank scrub dark', [[0.66,0.80],[0.74,0.77],[0.82,0.80],[0.90,0.78],[0.98,0.83],[0.92,0.90],[0.74,0.89],[0.66,0.85]], '#24555a'));
  // Left foreground rock.
  p.push(d.pen('Poster left foreground rock', A([
    [-0.05,0.84],[0.08,0.78],[0.20,0.80],[0.30,0.88],[0.28,0.98],[0.10,1.02],[-0.05,1.0],
  ]), '#232c48'));
  // Suspension bridge middle-left: slender deck, one tall pillar, cables.
  const deckY = 0.615;
  const cable = (name: string, lift: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 16; i++) { const x = -0.02 + (i / 16) * 0.60;
      const t = Math.min(1, Math.max(0, (x + 0.02) / 0.60));
      pts.push([x, deckY - 0.015 - lift * Math.sin(Math.PI * t) - (x > 0.435 ? (x - 0.435) * 0.55 : 0)]); }
    p.push(d.line(name, pts, '#1b2a44', 0.0028));
    return pts;
  };
  const mainCable = cable('Bridge main cable', 0.065);
  cable('Bridge upper cable', 0.135);
  for (let i = 1; i < 16; i += 1) { const [x, y] = mainCable[i];
    if (x > 0.02 && x < 0.56) p.push(d.line('Bridge hanger ' + i, [[x, y], [x, deckY]], '#1b2a44', 0.0018)); }
  p.push(d.taper('Bridge deck', [[-0.02, deckY + 0.008], [0.26, deckY + 0.016], [0.58, deckY + 0.004]],
    [0.016, 0.02, 0.014], '#1b2a44'));
  p.push(d.line('Bridge deck rail', [[-0.02, deckY - 0.012], [0.58, deckY - 0.012]], '#1b2a44', 0.0022));
  for (let i = 0; i <= 28; i++) { const x = i * 0.02;
    p.push(d.line('Bridge rail post ' + i, [[x, deckY - 0.012], [x, deckY]], '#1b2a44', 0.0014)); }
  p.push(d.rect('Bridge pillar', 0.430, 0.295, 0.010, 0.40, 0.002, '#16243c'));
  p.push(d.taper('Bridge pillar reflection', [[0.435, 0.70], [0.433, 0.86], [0.436, 1.0]],
    [0.006, 0.004, 0.002], '#2c4a63'));
  // Towering pines BEHIND cottages + left bank (detailed silhouettes).
  const backPines: [number, number, number][] = [
    [0.605,0.60,0.34],[0.685,0.585,0.46],[0.765,0.575,0.52],[0.845,0.585,0.44],[0.915,0.60,0.38],
  ];
  backPines.forEach(([x, y, h], i) => p.push(...d.pine('Poster back pine ' + (i + 1), x, y, h, '#17334a', '#26536b')));
  p.push(...d.pine('Poster left pine tall', 0.028, 0.90, 0.62, '#142c42', '#214b63'));
  p.push(...d.pine('Poster left pine small', 0.105, 0.86, 0.46, '#17334a', '#26536b'));
  // Cottages on the plateau: slate walls, crimson roof planes, lit windows.
  const cottage = (name: string, x: number, y: number, s: number, tall = false) => {
    const w = 0.115 * s, h = (tall ? 0.115 : 0.082) * s;
    p.push(d.poly(name + ' side wall', [[x + w, y - h], [x + w + 0.028 * s, y - h - 0.016 * s],
      [x + w + 0.028 * s, y - 0.016 * s], [x + w, y]], '#2c3a55'));
    p.push(d.rect(name + ' walls', x, y - h, w, h, 0.002, '#46536e'));
    p.push(d.poly(name + ' crimson roof', [[x - 0.012 * s, y - h], [x + w * 0.42, y - h - 0.078 * s],
      [x + w + 0.038 * s, y - h - 0.02 * s], [x + w + 0.02 * s, y - h]], '#b3273a'));
    p.push(d.poly(name + ' roof shade plane', [[x + w * 0.42, y - h - 0.078 * s],
      [x + w + 0.038 * s, y - h - 0.02 * s], [x + w + 0.02 * s, y - h], [x + w * 0.42, y - h]], '#8e1f30'));
    p.push(d.rect(name + ' flue', x + w * 0.72, y - h - 0.088 * s, 0.014 * s, 0.034 * s, 0.001, '#5a6678'));
    const win = (label: string, wx: number, wy: number, ww: number, wh: number, c: string) => {
      p.push(d.rect(name + ' ' + label, wx, wy, ww, wh, 0.001, c));
      p.push(d.line(name + ' ' + label + ' mullion', [[wx + ww / 2, wy], [wx + ww / 2, wy + wh]], '#2c3a55', 0.0022));
    };
    win('golden window left', x + w * 0.14, y - h * 0.72, w * 0.24, h * 0.42, '#ffd23e');
    win('amber window right', x + w * 0.58, y - h * 0.72, w * 0.24, h * 0.42, '#ff9e2c');
    if (tall) win('golden window upper', x + w * 0.36, y - h * 0.94, w * 0.24, h * 0.3, '#ffd23e');
    p.push(d.rect(name + ' door', x + w * 0.40, y - h * 0.34, w * 0.18, h * 0.34, 0.001, '#232c48'));
  };
  cottage('Cottage one', 0.615, 0.575, 1.0);
  cottage('Cottage two', 0.745, 0.565, 1.05, true);
  cottage('Cottage three', 0.855, 0.58, 0.8);
  // Coral shrub tufts along the bank slope.
  const tufts: [number, number, number][] = [[0.50,0.72,0.07],[0.60,0.70,0.09],[0.71,0.72,0.10],
    [0.82,0.74,0.09],[0.92,0.78,0.08],[0.16,0.86,0.10],[0.26,0.90,0.08]];
  tufts.forEach(([x, y, h], i) => p.push(...d.reedClump('Bank coral tuft ' + (i + 1), x, y, h, '#c94a5a', '#9e2f45', i + 3, 14)));
  // Foreground framing: cropped pine right edge + big coral reeds.
  p.push(...d.pine('Poster foreground pine right', 1.035, 1.02, 1.05, '#12283e', '#1e465e'));
  p.push(...d.reedClump('Foreground coral reeds left', 0.045, 1.04, 0.36, '#e4574e', '#b83a44', 11, 24));
  p.push(...d.reedClump('Foreground coral reeds right', 0.93, 1.04, 0.40, '#e4574e', '#b83a44', 23, 26));
  p.push(...d.reedClump('Foreground coral reeds centre', 0.72, 1.05, 0.20, '#d94f52', '#a83a48', 31, 16));
  return p;
};


export const SUBJECT_HEROES_C: Record<string, HeroFn> = {
  'earth-sun-orbit':earthSunOrbit,
  'seated-dog':seatedDog,
  'dark-sky':darkSky,
  sundial,
  goat,
  'water-carrier': waterCarrier,
  'market-stall': marketStall,
  caterpillar,
  butterfly,
  'river-flood': riverFlood,
  box: boxHero,
  earth: earthHero,
  mars: marsHero,
  'ocean-floor': oceanFloor,
  camel: camelHero,
  'paddy-field': paddyField,
  'paper-boats': paperBoats,
  'mother-cooking': motherCooking,
  'village-well': villageWell,
  'canal-field': canalField,
  'village-pond': villagePond,
  'riverside-village': riversideVillage,
};
