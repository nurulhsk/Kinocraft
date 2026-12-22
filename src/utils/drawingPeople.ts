import type { D, HeroFn, Pt } from './sentenceDraw';
import type { VectorPath } from './vectorForge';

/**
 * Drawing people for Vector Forge sentence illustrations.
 *
 * Flat Illustrator-style figures only: solid cel planes, one shade step,
 * one highlight, fold strokes — no gradients, no 3D, no anime features,
 * no text. Authored in the same hero-local units as sentenceHeroesA:
 * u across, v up from the baseline, 1 unit = figure height h, u scaled
 * by (h * H / W) so proportions are identical in 16:9 and 9:16. Width
 * stays within about u = +/-0.46 and height within v = 0..1, so a figure
 * drops into any hero slot: drawPerson(d, cx, baseY, h, options).
 *
 * Proportions are adult-realistic (head ~1/7 of height, shoulders wider
 * than hips, knee at mid-leg); child and elder ages adjust head size,
 * leg length and posture. Pose sets the skeleton, emotion sets head /
 * shoulder carriage plus brows, eyes and mouth (and, for standing, the
 * arms), outfit and hair are layered over the same skeleton.
 */

export type PersonPose = 'standing' | 'walking' | 'sitting' | 'reaching' | 'holding';
export type PersonEmotion = 'neutral' | 'happy' | 'sad' | 'afraid' | 'hopeful';
export type PersonOutfit = 'shirt-pants' | 'dress' | 'sari' | 'kurta';
export type PersonHair = 'short' | 'long' | 'braid' | 'bun' | 'curly' | 'wavy' | 'bald';
export type PersonFootwear = 'shoes' | 'sandals' | 'barefoot';
export type PersonAge = 'adult' | 'child' | 'elder';
export type PersonBuild = 'slim' | 'regular' | 'broad';
export type PersonProp = 'none' | 'book' | 'basket' | 'bundle';

export const PERSON_POSES: PersonPose[] = ['standing', 'walking', 'sitting', 'reaching', 'holding'];
export const PERSON_EMOTIONS: PersonEmotion[] = ['neutral', 'happy', 'sad', 'afraid', 'hopeful'];
export const PERSON_OUTFITS: PersonOutfit[] = ['shirt-pants', 'dress', 'sari', 'kurta'];
export const PERSON_HAIRS: PersonHair[] = ['short', 'long', 'braid', 'bun', 'curly', 'wavy', 'bald'];

export interface SkinTone { base: string; shade: string; highlight: string; blush: string }
/** Six-step skin range, lightest to deepest, each with its flat shade step. */
export const SKIN_TONES: SkinTone[] = [
  { base: '#f2c9a4', shade: '#dfa97e', highlight: '#fbe0c4', blush: '#e89a7d' },
  { base: '#e8b48c', shade: '#cf9264', highlight: '#f6d2ae', blush: '#dd8a68' },
  { base: '#d99e6f', shade: '#bc7c4e', highlight: '#ecbf94', blush: '#c97a54' },
  { base: '#c98d64', shade: '#a86a42', highlight: '#e0a878', blush: '#b06a48' },
  { base: '#a86a42', shade: '#8a5230', highlight: '#c98d64', blush: '#8f5636' },
  { base: '#7d4c2c', shade: '#613a20', highlight: '#9c6a44', blush: '#6e4226' },
];

export const HAIR_COLORS = ['#2b211c', '#3d2b20', '#17130f', '#5a3d28', '#8a8d90', '#c9c9c9'];
/** Top / bottom / accent triples that read well as flat planes. */
export const CLOTHING_PALETTES: { top: string; bottom: string; accent: string }[] = [
  { top: '#2e7d8c', bottom: '#33506e', accent: '#f2b63c' },
  { top: '#b3402f', bottom: '#4a3b32', accent: '#f6ecd9' },
  { top: '#57a97e', bottom: '#33506e', accent: '#f2b63c' },
  { top: '#7d5ba6', bottom: '#3c3550', accent: '#e8b48c' },
  { top: '#e08a1e', bottom: '#5d4630', accent: '#2e7d5b' },
  { top: '#33565e', bottom: '#8a5a33', accent: '#e8ddc8' },
  { top: '#c95d7b', bottom: '#5b3a4a', accent: '#ffe3a1' },
  { top: '#4a6fa5', bottom: '#2f3e55', accent: '#f2b63c' },
];

export interface PersonOptions {
  pose?: PersonPose;
  emotion?: PersonEmotion;
  outfit?: PersonOutfit;
  hair?: PersonHair;
  footwear?: PersonFootwear;
  age?: PersonAge;
  build?: PersonBuild;
  /** Index into SKIN_TONES (0..5) or a '#rrggbb' base colour. Default 3. */
  skinTone?: number | string;
  hairColor?: string;
  topColor?: string;
  bottomColor?: string;
  accentColor?: string;
  shoeColor?: string;
  /** 1 faces / strides right, -1 mirrors the figure. Default 1. */
  facing?: 1 | -1;
  /** Prop cradled in the hands; only drawn for the holding pose. */
  prop?: PersonProp;
  /** Path-name prefix, so several figures keep unique names. Default 'Person'. */
  name?: string;
  /** Ground shadow ellipse. Default true. */
  shadow?: boolean;
  /** Low stool under a sitting figure. Default true. */
  seat?: boolean;
}

/* ------------------------------------------------------------------ */
/* Colour helpers: flat shade / highlight steps from one base colour   */
/* ------------------------------------------------------------------ */

const HEX = /^#[0-9a-f]{6}$/i;
function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}
/** Mix a colour toward black (amount < 0) or white (amount > 0). */
export function shadeColor(hex: string, amount: number): string {
  if (!HEX.test(hex)) return hex;
  const [r, g, b] = rgb(hex);
  const t = amount >= 0 ? 255 : 0;
  const k = Math.abs(amount);
  return toHex(r + (t - r) * k, g + (t - g) * k, b + (t - b) * k);
}
function skinOf(tone: number | string | undefined): SkinTone {
  if (typeof tone === 'string' && HEX.test(tone)) {
    return { base: tone, shade: shadeColor(tone, -0.22), highlight: shadeColor(tone, 0.22), blush: shadeColor(tone, -0.12) };
  }
  const i = typeof tone === 'number' && Number.isFinite(tone) ? Math.round(tone) : 3;
  return SKIN_TONES[Math.max(0, Math.min(SKIN_TONES.length - 1, i))];
}

/* ------------------------------------------------------------------ */
/* Local frame: same u/v convention as sentenceHeroesA                 */
/* ------------------------------------------------------------------ */

type UV = [number, number];

function frame(d: D, cx: number, baseY: number, h: number, flip: number) {
  const k = (h * d.H) / d.W;
  const X = (u: number) => cx + flip * u * k;
  const Y = (v: number) => baseY - v * h;
  const R = (r: number) => (r * h * d.H) / d.S;
  const P = (u: number, v: number): Pt => [X(u), Y(v)];
  const pts = (a: UV[]): Pt[] => a.map(([u, v]) => P(u, v));
  return {
    X, Y, R, P,
    poly: (n: string, a: UV[], fill: string) => d.poly(n, pts(a), fill),
    blob: (n: string, a: UV[], fill: string) => d.blob(n, pts(a), fill),
    ell: (n: string, u: number, v: number, ru: number, rv: number, fill: string, stroke = 'none', w = 0) =>
      d.ellipse(n, X(u), Y(v), R(ru), R(rv), fill, stroke, R(w)),
    circ: (n: string, u: number, v: number, r: number, fill: string, stroke = 'none', w = 0) =>
      d.ellipse(n, X(u), Y(v), R(r), R(r), fill, stroke, R(w)),
    rect: (n: string, u: number, v: number, w: number, hh: number, r: number, fill: string) =>
      d.rect(n, flip > 0 ? X(u) : X(u + w), Y(v), w * k, hh * h, r * k, fill),
    line: (n: string, a: UV[], stroke: string, w: number) => d.line(n, pts(a), stroke, R(w)),
  };
}
type F = ReturnType<typeof frame>;

const INK = '#26313d';
const lerp = (a: UV, b: UV, t: number): UV => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Tapered limb / sleeve / trouser leg along joint points, flat blob. */
function limb(f: F, name: string, joints: UV[], w0: number, w1: number, fill: string): VectorPath {
  const left: UV[] = [], right: UV[] = [];
  joints.forEach((p, i) => {
    const prev = joints[Math.max(0, i - 1)], next = joints[Math.min(joints.length - 1, i + 1)];
    let dx = next[0] - prev[0], dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    const w = (w0 + (w1 - w0) * (joints.length === 1 ? 0 : i / (joints.length - 1))) / 2;
    left.push([p[0] - dy * w, p[1] + dx * w]);
    right.push([p[0] + dy * w, p[1] - dx * w]);
  });
  return f.blob(name, [...left, ...right.reverse()], fill);
}
/** Shade step along one side of a limb: a thinner offset copy. */
function limbShade(f: F, name: string, joints: UV[], w0: number, w1: number, fill: string): VectorPath {
  const shifted = joints.map(([u, v]): UV => [u + w0 * 0.22, v]);
  return limb(f, name, shifted, w0 * 0.55, w1 * 0.55, fill);
}
const arcPts = (cu: number, cv: number, ru: number, rv: number, a0: number, a1: number, n = 8): UV[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cu + Math.cos(a) * ru, cv + Math.sin(a) * rv] as UV;
  });

/* ------------------------------------------------------------------ */
/* Skeleton per pose (adult proportions; age/build scale it)           */
/* ------------------------------------------------------------------ */

interface Skeleton {
  head: UV; neck: UV; shoulderC: UV; hipC: UV;
  shoulderL: UV; shoulderR: UV; elbowL: UV; elbowR: UV; handL: UV; handR: UV;
  hipL: UV; hipR: UV; kneeL: UV; kneeR: UV; ankleL: UV; ankleR: UV;
  headTilt: number; // u-shift of the face toward the lean, -0.03..0.03
  toeL: number; toeR: number; // toe direction/length factor per foot
}

function skeleton(pose: PersonPose, emotion: PersonEmotion): Skeleton {
  const base: Skeleton = {
    head: [0, 0.925], neck: [0, 0.835], shoulderC: [0, 0.815], hipC: [0, 0.53],
    shoulderL: [-0.145, 0.815], shoulderR: [0.145, 0.815],
    elbowL: [-0.185, 0.66], elbowR: [0.185, 0.66], handL: [-0.17, 0.53], handR: [0.17, 0.53],
    hipL: [-0.065, 0.53], hipR: [0.065, 0.53],
    kneeL: [-0.07, 0.285], kneeR: [0.07, 0.285],
    ankleL: [-0.075, 0.055], ankleR: [0.075, 0.055],
    headTilt: 0, toeL: -0.55, toeR: 0.55,
  };
  if (pose === 'walking') {
    Object.assign(base, {
      head: [0.035, 0.92], neck: [0.025, 0.83], shoulderC: [0.02, 0.81], hipC: [0, 0.535],
      shoulderL: [-0.115, 0.805], shoulderR: [0.155, 0.815],
      elbowL: [-0.11, 0.66], handL: [-0.175, 0.55], // back arm swings back
      elbowR: [0.105, 0.65], handR: [0.165, 0.52], // front arm swings forward
      hipL: [-0.04, 0.535], kneeL: [-0.105, 0.27], ankleL: [-0.2, 0.095], // trailing leg, heel lifted
      hipR: [0.04, 0.535], kneeR: [0.13, 0.3], ankleR: [0.215, 0.06], // leading leg
      headTilt: 0.012, toeL: 0.8, toeR: 1,
    });
  } else if (pose === 'sitting') {
    Object.assign(base, {
      head: [0, 0.875], neck: [0, 0.785], shoulderC: [0, 0.765], hipC: [0, 0.46],
      shoulderL: [-0.145, 0.765], shoulderR: [0.145, 0.765],
      elbowL: [-0.175, 0.6], handL: [-0.125, 0.465], // hands resting on knees
      elbowR: [0.175, 0.6], handR: [0.125, 0.465],
      hipL: [-0.07, 0.46], kneeL: [-0.135, 0.44], ankleL: [-0.145, 0.055],
      hipR: [0.07, 0.46], kneeR: [0.135, 0.44], ankleR: [0.145, 0.055],
      toeL: -0.7, toeR: 0.7,
    });
  } else if (pose === 'reaching') {
    Object.assign(base, {
      head: [0.02, 0.94], neck: [0.012, 0.85], shoulderC: [0.015, 0.83], hipC: [0, 0.545],
      shoulderL: [-0.125, 0.82], shoulderR: [0.155, 0.84],
      elbowL: [-0.175, 0.68], handL: [-0.195, 0.555], // counter-balance arm
      elbowR: [0.26, 0.925], handR: [0.35, 0.99], // reaching up and out
      hipL: [-0.06, 0.545], kneeL: [-0.085, 0.3], ankleL: [-0.1, 0.055],
      hipR: [0.06, 0.545], kneeR: [0.09, 0.31], ankleR: [0.115, 0.075], // on tiptoe
      headTilt: 0.02, toeL: -0.4, toeR: 0.9,
    });
  } else if (pose === 'holding') {
    Object.assign(base, {
      elbowL: [-0.175, 0.63], handL: [-0.06, 0.575],
      elbowR: [0.175, 0.63], handR: [0.06, 0.575],
      headTilt: 0,
    });
  } else {
    // Standing: emotion carries the arms.
    if (emotion === 'happy') Object.assign(base, {
      elbowL: [-0.205, 0.7], handL: [-0.245, 0.815], elbowR: [0.205, 0.7], handR: [0.245, 0.815],
    });
    else if (emotion === 'sad') Object.assign(base, {
      elbowL: [-0.165, 0.64], handL: [-0.04, 0.5], elbowR: [0.165, 0.64], handR: [0.04, 0.5],
    });
    else if (emotion === 'afraid') Object.assign(base, {
      elbowL: [-0.195, 0.66], handL: [-0.105, 0.785], elbowR: [0.195, 0.66], handR: [0.105, 0.785],
    });
    else if (emotion === 'hopeful') Object.assign(base, {
      elbowL: [-0.195, 0.68], handL: [-0.235, 0.665], elbowR: [0.18, 0.6], handR: [0.045, 0.705],
    });
  }
  // Emotion carriage: head and shoulders rise, slump or brace.
  const carry: Record<PersonEmotion, { head: number; shoulder: number; tilt: number }> = {
    neutral: { head: 0, shoulder: 0, tilt: 0 },
    happy: { head: 0.006, shoulder: 0.004, tilt: 0.006 },
    sad: { head: -0.02, shoulder: -0.022, tilt: 0.01 },
    afraid: { head: -0.009, shoulder: 0.016, tilt: -0.008 },
    hopeful: { head: 0.009, shoulder: 0.006, tilt: 0.004 },
  };
  const c = carry[emotion];
  base.head = [base.head[0], base.head[1] + c.head];
  base.neck = [base.neck[0], base.neck[1] + c.head * 0.7];
  base.shoulderC = [base.shoulderC[0], base.shoulderC[1] + c.shoulder];
  base.shoulderL = [base.shoulderL[0], base.shoulderL[1] + c.shoulder];
  base.shoulderR = [base.shoulderR[0], base.shoulderR[1] + c.shoulder];
  base.headTilt += c.tilt;
  return base;
}

/* ------------------------------------------------------------------ */
/* Face: brows, eyes, nose, mouth carry the emotion                    */
/* ------------------------------------------------------------------ */

function face(f: F, name: string, s: Skeleton, emotion: PersonEmotion, skin: SkinTone, headRu: number, headRv: number): VectorPath[] {
  const [hu, hv] = s.head;
  const t = s.headTilt;
  const eyeY = hv + headRv * 0.08;
  const eyeDx = headRu * 0.42;
  const gaze: Record<PersonEmotion, UV> = {
    neutral: [0, 0], happy: [0, 0.002], sad: [0, -0.006], afraid: [0.004, 0.004], hopeful: [0.003, 0.007],
  };
  const o: VectorPath[] = [];
  // Ears, cheek blush, jaw shade step.
  o.push(
    f.ell(`${name} ear left`, hu - headRu * 0.98, hv - headRv * 0.05, headRu * 0.2, headRv * 0.26, skin.shade),
    f.ell(`${name} ear right`, hu + headRu * 0.98, hv - headRv * 0.05, headRu * 0.2, headRv * 0.26, skin.shade),
    f.ell(`${name} cheek left`, hu + t - eyeDx * 1.25, hv - headRv * 0.34, headRu * 0.3, headRv * 0.17, skin.blush),
    f.ell(`${name} cheek right`, hu + t + eyeDx * 1.25, hv - headRv * 0.34, headRu * 0.3, headRv * 0.17, skin.blush),
  );
  for (const side of [-1, 1] as const) {
    const ex = hu + t + side * eyeDx;
    const label = side < 0 ? 'left' : 'right';
    if (emotion === 'afraid') {
      o.push(
        f.ell(`${name} eye white ${label}`, ex, eyeY, headRu * 0.21, headRv * 0.2, '#fdfaf2'),
        f.circ(`${name} eye ${label}`, ex + gaze[emotion][0], eyeY + gaze[emotion][1], headRu * 0.1, INK),
      );
    } else if (emotion === 'happy') {
      // Smiling closed-eye arcs.
      o.push(f.line(`${name} eye ${label}`, arcPts(ex, eyeY - headRv * 0.06, headRu * 0.2, headRv * 0.16, 15, 165), INK, 0.011));
    } else {
      o.push(
        f.ell(`${name} eye ${label}`, ex, eyeY, headRu * 0.15, headRv * 0.17, INK),
        f.circ(`${name} eye shine ${label}`, ex + headRu * 0.05, eyeY + headRv * 0.07, headRu * 0.05, '#ffffff'),
      );
      if (emotion === 'sad') {
        o.push(f.line(`${name} eyelid ${label}`,
          [[ex - headRu * 0.18, eyeY + headRv * 0.14], [ex + headRu * 0.18, eyeY + headRv * 0.1]], skin.shade, 0.01));
      }
    }
    // Brows: inner ends rise for sad/afraid, relax for happy/hopeful.
    const browY = eyeY + headRv * 0.34;
    const inner: Record<PersonEmotion, number> = { neutral: 0, happy: 0.05, sad: 0.34, afraid: 0.4, hopeful: 0.16 };
    const outer: Record<PersonEmotion, number> = { neutral: 0.04, happy: 0.16, sad: -0.08, afraid: 0.1, hopeful: 0.2 };
    o.push(f.line(`${name} brow ${label}`, [
      [ex - side * headRu * 0.24, browY + headRv * inner[emotion]],
      [ex, browY + headRv * Math.max(inner[emotion], outer[emotion]) * 0.8],
      [ex + side * headRu * 0.26, browY + headRv * outer[emotion]],
    ], INK, 0.013));
  }
  // Nose: one soft flat stroke.
  o.push(f.line(`${name} nose`, [
    [hu + t + headRu * 0.06, hv - headRv * 0.02],
    [hu + t - headRu * 0.05, hv - headRv * 0.3],
    [hu + t + headRu * 0.12, hv - headRv * 0.34],
  ], skin.shade, 0.011));
  // Mouth.
  const my = hv - headRv * 0.52;
  const mw = headRu * 0.34;
  if (emotion === 'happy') {
    o.push(
      f.blob(`${name} mouth`, arcPts(hu + t, my + headRv * 0.1, mw, headRv * 0.3, 195, 345), '#8a4636'),
      f.blob(`${name} mouth teeth`, arcPts(hu + t, my + headRv * 0.1, mw * 0.82, headRv * 0.17, 205, 335), '#fdfaf2'),
    );
  } else if (emotion === 'sad') {
    o.push(f.line(`${name} mouth`, arcPts(hu + t, my - headRv * 0.22, mw * 0.85, headRv * 0.26, 25, 155), '#7a4034', 0.013));
  } else if (emotion === 'afraid') {
    o.push(f.ell(`${name} mouth`, hu + t, my - headRv * 0.05, mw * 0.42, headRv * 0.2, '#7a4034'));
  } else if (emotion === 'hopeful') {
    o.push(f.line(`${name} mouth`, arcPts(hu + t, my + headRv * 0.06, mw * 0.9, headRv * 0.24, 205, 335), '#8a4636', 0.013));
  } else {
    o.push(f.line(`${name} mouth`, arcPts(hu + t, my + headRv * 0.04, mw * 0.8, headRv * 0.16, 210, 330), '#8a4636', 0.012));
  }
  return o;
}

/* ------------------------------------------------------------------ */
/* Hair variants                                                       */
/* ------------------------------------------------------------------ */

function hairBack(f: F, name: string, s: Skeleton, hair: PersonHair, color: string, headRu: number, headRv: number): VectorPath[] {
  const [hu, hv] = s.head;
  const shade = shadeColor(color, -0.25);
  if (hair === 'long' || hair === 'wavy') {
    const hem = hair === 'long' ? s.hipC[1] + 0.02 : s.shoulderC[1] - 0.1;
    const w = headRu * 1.45;
    return [
      f.blob(`${name} hair back`, [
        [hu - w, hem], [hu - w * 1.05, hv - headRv * 0.2], [hu - headRu, hv + headRv * 0.75],
        [hu, hv + headRv * 1.12], [hu + headRu, hv + headRv * 0.75],
        [hu + w * 1.05, hv - headRv * 0.2], [hu + w, hem],
        [hu + w * 0.45, hem + 0.035], [hu, hem - 0.01], [hu - w * 0.45, hem + 0.035],
      ], color),
      f.blob(`${name} hair back shade`, [
        [hu + w * 0.35, hem], [hu + w * 0.55, hv], [hu + w * 1.05, hv - headRv * 0.2], [hu + w, hem],
      ], shade),
    ];
  }
  if (hair === 'braid') {
    // Back panel plus the braid itself drawn over the front shoulder later.
    return [f.blob(`${name} hair back`, [
      [hu - headRu * 1.15, s.shoulderC[1] - 0.04], [hu - headRu * 1.2, hv],
      [hu, hv + headRv * 1.1], [hu + headRu * 1.2, hv],
      [hu + headRu * 1.15, s.shoulderC[1] - 0.04], [hu, s.shoulderC[1] + 0.02],
    ], color)];
  }
  return [];
}

function hairFront(f: F, name: string, s: Skeleton, hair: PersonHair, color: string, headRu: number, headRv: number): VectorPath[] {
  const [hu, hv] = s.head;
  const t = s.headTilt;
  const shade = shadeColor(color, -0.25);
  const light = shadeColor(color, 0.28);
  const o: VectorPath[] = [];
  if (hair === 'bald') {
    o.push(f.line(`${name} head shine`, arcPts(hu + t - headRu * 0.1, hv + headRv * 0.15, headRu * 0.62, headRv * 0.66, 55, 140), '#ffffff', 0.014));
    return o;
  }
  if (hair === 'curly') {
    const puffs: UV[] = [
      [-0.85, 0.35], [-0.55, 0.75], [0, 0.92], [0.55, 0.75], [0.85, 0.35], [-0.95, -0.05], [0.95, -0.05], [-0.3, 0.55], [0.3, 0.55],
    ];
    puffs.forEach(([du, dv], i) => {
      o.push(f.circ(`${name} hair curl ${i + 1}`, hu + du * headRu, hv + dv * headRv, headRu * 0.42, i % 3 === 2 ? shade : color));
    });
    o.push(f.line(`${name} hair highlight`, arcPts(hu + t, hv + headRv * 0.3, headRu * 0.7, headRv * 0.62, 70, 130), light, 0.013));
    return o;
  }
  // Cap with a shaped hairline: side part for short, centre part otherwise.
  const part = hair === 'short' ? 0.35 : 0;
  o.push(f.blob(`${name} hair`, [
    [hu - headRu * 1.04, hv + headRv * 0.02], [hu - headRu * 1.02, hv + headRv * 0.62],
    [hu - headRu * 0.45, hv + headRv * 1.06], [hu + headRu * 0.45, hv + headRv * 1.06],
    [hu + headRu * 1.02, hv + headRv * 0.62], [hu + headRu * 1.04, hv + headRv * 0.02],
    [hu + headRu * 0.72, hv + headRv * 0.34], [hu + headRu * part, hv + headRv * 0.52],
    [hu - headRu * 0.72, hv + headRv * 0.36],
  ], color));
  o.push(
    f.blob(`${name} hair shade`, [
      [hu + headRu * 0.4, hv + headRv * 0.5], [hu + headRu * 0.55, hv + headRv * 1.0],
      [hu + headRu * 1.02, hv + headRv * 0.62], [hu + headRu * 1.04, hv + headRv * 0.02],
      [hu + headRu * 0.72, hv + headRv * 0.34],
    ], shade),
    f.line(`${name} hair highlight`, arcPts(hu + t - headRu * 0.15, hv + headRv * 0.35, headRu * 0.68, headRv * 0.6, 65, 135), light, 0.013),
    f.line(`${name} hair strand`, arcPts(hu + t + headRu * 0.25, hv + headRv * 0.3, headRu * 0.6, headRv * 0.58, 45, 105), shade, 0.01),
  );
  if (hair === 'bun') {
    o.push(
      f.circ(`${name} hair bun`, hu + headRu * 0.55, hv + headRv * 1.12, headRu * 0.46, color),
      f.circ(`${name} hair bun shade`, hu + headRu * 0.68, hv + headRv * 1.05, headRu * 0.3, shade),
      f.line(`${name} hair bun wrap`, arcPts(hu + headRu * 0.55, hv + headRv * 1.12, headRu * 0.4, headRu * 0.4, 200, 320), light, 0.012),
    );
  }
  if (hair === 'long' || hair === 'wavy') {
    // Front strands framing the face down to the chest.
    const drop = hair === 'long' ? 0.24 : 0.15;
    for (const side of [-1, 1] as const) {
      const label = side < 0 ? 'left' : 'right';
      o.push(f.blob(`${name} hair strand ${label}`, [
        [hu + side * headRu * 0.78, hv + headRv * 0.45],
        [hu + side * headRu * 1.12, hv - headRv * 0.3],
        [hu + side * headRu * 1.05, hv - drop],
        [hu + side * headRu * 0.62, hv - drop - 0.03],
        [hu + side * headRu * 0.7, hv - headRv * 0.2],
      ], side > 0 ? shade : color));
    }
  }
  if (hair === 'braid') {
    // Segmented braid over the right shoulder, tied at the end.
    const top: UV = [hu + headRu * 0.95, hv - headRv * 0.25];
    for (let i = 0; i < 6; i++) {
      const v = top[1] - i * 0.052;
      const u = top[0] + Math.sin(i * 1.4) * 0.012 - i * 0.004;
      const r = 0.034 - i * 0.0035;
      o.push(f.ell(`${name} braid segment ${i + 1}`, u, v, r, r * 1.25, i % 2 ? shade : color));
    }
    const endV = top[1] - 6 * 0.052;
    o.push(
      f.rect(`${name} braid tie`, top[0] - 0.028, endV + 0.018, 0.056, 0.026, 0.008, '#b3402f'),
      f.blob(`${name} braid tail`, [
        [top[0] - 0.02, endV], [top[0] + 0.02, endV], [top[0] + 0.006, endV - 0.055], [top[0] - 0.008, endV - 0.055],
      ], color),
    );
  }
  return o;
}

/* ------------------------------------------------------------------ */
/* Feet                                                                */
/* ------------------------------------------------------------------ */

function foot(f: F, name: string, ankle: UV, toeDir: number, footwear: PersonFootwear, skin: SkinTone, shoe: string): VectorPath[] {
  const toe = ankle[0] + toeDir * 0.085;
  const heel = ankle[0] - toeDir * 0.028;
  const soleY = Math.max(0.004, ankle[1] - 0.052);
  if (footwear === 'barefoot') {
    return [
      f.blob(name, [
        [heel, soleY + 0.03], [ankle[0], ankle[1] + 0.01], [toe - toeDir * 0.02, soleY + 0.032],
        [toe, soleY + 0.012], [toe - toeDir * 0.015, soleY], [heel, soleY],
      ], skin.base),
      f.line(`${name} toes`, [[toe - toeDir * 0.028, soleY + 0.026], [toe - toeDir * 0.024, soleY + 0.004]], skin.shade, 0.008),
    ];
  }
  if (footwear === 'sandals') {
    return [
      f.blob(`${name} sole`, [
        [heel - toeDir * 0.008, soleY + 0.016], [toe + toeDir * 0.012, soleY + 0.016],
        [toe + toeDir * 0.012, soleY], [heel - toeDir * 0.008, soleY],
      ], '#8a5a33'),
      f.blob(name, [
        [heel, soleY + 0.045], [ankle[0], ankle[1] + 0.008], [toe - toeDir * 0.03, soleY + 0.038],
        [toe - toeDir * 0.01, soleY + 0.016], [heel + toeDir * 0.02, soleY + 0.016],
      ], skin.base),
      f.line(`${name} strap`, [
        [ankle[0] - toeDir * 0.01, ankle[1] - 0.005], [toe - toeDir * 0.035, soleY + 0.02],
      ], shadeColor(shoe, -0.1), 0.016),
      f.line(`${name} strap cross`, [
        [heel + toeDir * 0.015, soleY + 0.04], [toe - toeDir * 0.045, soleY + 0.018],
      ], shoe, 0.014),
    ];
  }
  return [
    f.blob(name, [
      [heel, soleY + 0.055], [ankle[0] + toeDir * 0.01, ankle[1] + 0.012],
      [toe - toeDir * 0.035, soleY + 0.042], [toe, soleY + 0.02],
      [toe, soleY + 0.008], [heel, soleY + 0.008],
    ], shoe),
    f.blob(`${name} shade`, [
      [ankle[0] + toeDir * 0.02, soleY + 0.05], [toe - toeDir * 0.035, soleY + 0.042],
      [toe, soleY + 0.02], [toe, soleY + 0.008], [ankle[0] + toeDir * 0.02, soleY + 0.008],
    ], shadeColor(shoe, -0.25)),
    f.rect(`${name} sole`, Math.min(heel, toe), soleY + 0.012, Math.abs(toe - heel) + 0.012, 0.014, 0.005, '#f6ecd9'),
    f.line(`${name} lace`, [
      [ankle[0] + toeDir * 0.015, soleY + 0.048], [toe - toeDir * 0.045, soleY + 0.04],
    ], '#f6ecd9', 0.01),
  ];
}

/* ------------------------------------------------------------------ */
/* Held prop                                                           */
/* ------------------------------------------------------------------ */

function heldProp(f: F, name: string, prop: PersonProp, accent: string): VectorPath[] {
  if (prop === 'book') {
    return [
      f.blob(`${name} book cover`, [[-0.105, 0.545], [-0.11, 0.685], [0, 0.66], [0.11, 0.685], [0.105, 0.545], [0, 0.52]], shadeColor(accent, -0.15)),
      f.blob(`${name} book pages`, [[-0.092, 0.555], [-0.095, 0.672], [0, 0.648], [0.095, 0.672], [0.092, 0.555], [0, 0.532]], '#fdfaf2'),
      f.line(`${name} book spine`, [[0, 0.648], [0, 0.535]], shadeColor(accent, -0.3), 0.012),
      f.line(`${name} book lines left`, [[-0.075, 0.63], [-0.02, 0.618], [-0.075, 0.595], [-0.02, 0.583]], '#b7a888', 0.009),
      f.line(`${name} book lines right`, [[0.02, 0.618], [0.075, 0.63], [0.02, 0.583], [0.075, 0.595]], '#b7a888', 0.009),
    ];
  }
  if (prop === 'basket') {
    return [
      f.line(`${name} basket handle`, arcPts(0, 0.615, 0.095, 0.085, 15, 165), '#8a5a33', 0.016),
      f.circ(`${name} basket fruit left`, -0.045, 0.635, 0.032, '#e08a1e'),
      f.circ(`${name} basket fruit right`, 0.04, 0.64, 0.03, '#b3402f'),
      f.circ(`${name} basket fruit top`, 0, 0.66, 0.03, '#57a97e'),
      f.blob(`${name} basket`, [[-0.115, 0.625], [0.115, 0.625], [0.09, 0.5], [-0.09, 0.5]], '#c98d4e'),
      f.blob(`${name} basket shade`, [[0.03, 0.625], [0.115, 0.625], [0.09, 0.5], [0.025, 0.5]], '#a86f36'),
      f.rect(`${name} basket rim`, -0.12, 0.64, 0.24, 0.028, 0.008, '#8a5a33'),
      f.line(`${name} basket weave`, [[-0.105, 0.585], [0.105, 0.585], [-0.098, 0.545], [0.098, 0.545]], '#8a5a33', 0.01),
    ];
  }
  if (prop === 'bundle') {
    return [
      f.blob(`${name} bundle`, [
        [-0.1, 0.55], [-0.115, 0.64], [-0.05, 0.695], [0.05, 0.695], [0.115, 0.64], [0.1, 0.55], [0, 0.515],
      ], accent),
      f.blob(`${name} bundle shade`, [[0.03, 0.69], [0.115, 0.64], [0.1, 0.55], [0.02, 0.52]], shadeColor(accent, -0.25)),
      f.blob(`${name} bundle knot`, [[-0.035, 0.69], [0, 0.745], [0.04, 0.69], [0, 0.665]], shadeColor(accent, 0.15)),
      f.line(`${name} bundle fold`, [[-0.07, 0.66], [-0.045, 0.56]], shadeColor(accent, -0.3), 0.011),
      f.line(`${name} bundle fold right`, [[0.065, 0.66], [0.05, 0.565]], shadeColor(accent, -0.3), 0.011),
    ];
  }
  return [];
}

/* ------------------------------------------------------------------ */
/* Main figure                                                         */
/* ------------------------------------------------------------------ */

export function drawPerson(d: D, cx: number, baseY: number, h: number, options: PersonOptions = {}): VectorPath[] {
  const pose = options.pose ?? 'standing';
  const emotion = options.emotion ?? 'neutral';
  const outfit = options.outfit ?? 'shirt-pants';
  const hair = options.hair ?? (outfit === 'sari' || outfit === 'dress' ? 'braid' : 'short');
  const footwear = options.footwear ?? (outfit === 'sari' ? 'sandals' : 'shoes');
  const age = options.age ?? 'adult';
  const build = options.build ?? 'regular';
  const name = options.name ?? 'Person';
  const skin = skinOf(options.skinTone);
  const hairColor = options.hairColor ?? (age === 'elder' ? '#c9c9c9' : HAIR_COLORS[0]);
  const top = options.topColor ?? CLOTHING_PALETTES[0].top;
  const bottom = options.bottomColor ?? CLOTHING_PALETTES[0].bottom;
  const accent = options.accentColor ?? CLOTHING_PALETTES[0].accent;
  const shoe = options.shoeColor ?? '#4a3b32';
  const f = frame(d, cx, baseY, h, options.facing === -1 ? -1 : 1);
  const s = skeleton(pose, emotion);

  // Age / build scaling of the adult skeleton.
  const bw = build === 'slim' ? 0.88 : build === 'broad' ? 1.18 : 1;
  const headRu = age === 'child' ? 0.08 : 0.062 * (build === 'broad' ? 1.05 : 1);
  const headRv = age === 'child' ? 0.095 : 0.075;
  if (age === 'child') {
    s.head = [s.head[0], Math.min(0.905, s.head[1] - 0.02)];
    s.neck = [s.neck[0], s.neck[1] - 0.035];
    s.shoulderC = [s.shoulderC[0], s.shoulderC[1] - 0.04];
    s.shoulderL = [s.shoulderL[0] * 0.92, s.shoulderL[1] - 0.04];
    s.shoulderR = [s.shoulderR[0] * 0.92, s.shoulderR[1] - 0.04];
  }
  if (age === 'elder' && pose !== 'sitting') {
    // Gentle stoop: head and shoulders pitch forward and down.
    s.head = [s.head[0] + 0.028, s.head[1] - 0.028];
    s.neck = [s.neck[0] + 0.02, s.neck[1] - 0.02];
    s.shoulderC = [s.shoulderC[0] + 0.014, s.shoulderC[1] - 0.014];
    s.shoulderL = [s.shoulderL[0] + 0.014, s.shoulderL[1] - 0.014];
    s.shoulderR = [s.shoulderR[0] + 0.014, s.shoulderR[1] - 0.014];
    s.headTilt += 0.01;
  }

  // Build widens shoulders, arms and hips together, not just the torso.
  const spread = Math.pow(bw, 0.7);
  for (const key of ['shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'handL', 'handR', 'hipL', 'hipR'] as const) {
    s[key] = [s[key][0] * spread, s[key][1]];
  }
  const shoulderW = 0.145 * bw;
  const waistW = 0.098 * bw;
  const hipW = 0.11 * bw;
  const topShade = shadeColor(top, -0.24);
  const topLight = shadeColor(top, 0.2);
  const bottomShade = shadeColor(bottom, -0.24);
  const o: VectorPath[] = [];

  if (options.shadow !== false) {
    o.push(f.ell(`${name} ground shadow`, 0, 0.012, pose === 'sitting' ? 0.3 : 0.26, 0.03, '#c3cfd8'));
  }
  if (pose === 'sitting' && options.seat !== false) {
    o.push(
      f.rect(`${name} seat top`, -0.21, 0.455, 0.42, 0.045, 0.01, '#8a5a33'),
      f.rect(`${name} seat top shade`, 0.1, 0.455, 0.11, 0.045, 0.01, '#6d4525'),
      f.rect(`${name} seat leg left`, -0.185, 0.41, 0.04, 0.41, 0.008, '#6d4525'),
      f.rect(`${name} seat leg right`, 0.145, 0.41, 0.04, 0.41, 0.008, '#5d3a1f'),
      f.rect(`${name} seat brace`, -0.185, 0.16, 0.37, 0.032, 0.008, '#7d5130'),
    );
  }

  const skirtOutfit = outfit === 'dress' || outfit === 'sari';
  const legColor = outfit === 'shirt-pants' || outfit === 'kurta' ? bottom : skin.base;
  const legW = outfit === 'shirt-pants' || outfit === 'kurta' ? 0.098 * bw : 0.07;

  // Back leg, then front leg (left is the far side when striding).
  const leg = (side: 'left' | 'right', hip: UV, knee: UV, ankle: UV, toeDir: number) => {
    const joints = [hip, knee, ankle];
    o.push(limb(f, `${name} leg ${side}`, joints, legW, legW * 0.62, legColor));
    o.push(limbShade(f, `${name} leg ${side} shade`, joints, legW, legW * 0.62,
      outfit === 'shirt-pants' || outfit === 'kurta' ? bottomShade : skin.shade));
    if (outfit === 'shirt-pants' || outfit === 'kurta') {
      // Crease line and cuff.
      o.push(f.line(`${name} trouser crease ${side}`, [lerp(hip, knee, 0.25), lerp(knee, ankle, 0.7)], bottomShade, 0.01));
      const cuffA = lerp(knee, ankle, 0.82);
      o.push(limb(f, `${name} trouser cuff ${side}`, [cuffA, ankle], legW * 0.72, legW * 0.68, shadeColor(bottom, 0.12)));
    }
    o.push(...foot(f, `${name} foot ${side}`, ankle, toeDir, footwear, skin, shoe));
  };
  leg('left', s.hipL, s.kneeL, s.ankleL, s.toeL);
  leg('right', s.hipR, s.kneeR, s.ankleR, s.toeR);

  // Back hair panel sits behind the torso.
  o.push(...hairBack(f, name, s, hair, hairColor, headRu, headRv));

  // Back arm (left) behind torso, front arm (right) after it.
  const arm = (side: 'left' | 'right', shoulder: UV, elbow: UV, hand: UV) => {
    const sleeveEnd = lerp(shoulder, elbow, outfit === 'sari' ? 0.42 : 0.62);
    o.push(limb(f, `${name} arm ${side}`, [shoulder, elbow, hand], 0.068 * bw, 0.05, skin.base));
    o.push(limbShade(f, `${name} arm ${side} shade`, [elbow, hand], 0.058, 0.05, skin.shade));
    o.push(limb(f, `${name} sleeve ${side}`, [shoulder, lerp(shoulder, elbow, 0.3), sleeveEnd],
      0.088 * bw, 0.078 * bw, outfit === 'sari' ? accent : top));
    o.push(limb(f, `${name} sleeve cuff ${side}`, [lerp(shoulder, elbow, 0.52), sleeveEnd],
      0.082 * bw, 0.08 * bw, outfit === 'sari' ? shadeColor(accent, -0.2) : topShade));
    // Hand: palm blob plus a thumb notch line.
    o.push(f.ell(`${name} hand ${side}`, hand[0], hand[1], 0.032, 0.04, skin.base));
    o.push(f.line(`${name} hand thumb ${side}`,
      [[hand[0] - 0.018, hand[1] + 0.015], [hand[0] - 0.03, hand[1] - 0.012]], skin.shade, 0.009));
  };
  arm('left', s.shoulderL, s.elbowL, s.handL);

  /* Torso + outfit -------------------------------------------------- */
  const sc = s.shoulderC, hc = s.hipC;
  const waistV = hc[1] + (sc[1] - hc[1]) * 0.42;
  const torsoPts = (hemV: number, hemW: number): UV[] => [
    [sc[0] - shoulderW, sc[1] - 0.015], [sc[0] - shoulderW * 0.55, sc[1] + 0.028],
    [sc[0] + shoulderW * 0.55, sc[1] + 0.028], [sc[0] + shoulderW, sc[1] - 0.015],
    [hc[0] + waistW, waistV], [hc[0] + hemW, hemV], [hc[0] - hemW, hemV], [hc[0] - waistW, waistV],
  ];
  const torsoShade = (hemV: number, hemW: number): UV[] => [
    [sc[0] + shoulderW * 0.3, sc[1] + 0.02], [sc[0] + shoulderW, sc[1] - 0.015],
    [hc[0] + waistW, waistV], [hc[0] + hemW, hemV], [hc[0] + hemW * 0.25, hemV],
    [hc[0] + waistW * 0.3, waistV],
  ];
  const folds = (hemV: number, color: string, n = 3) => {
    for (let i = 0; i < n; i++) {
      const u = hc[0] + (i - (n - 1) / 2) * waistW * 0.55;
      o.push(f.line(`${name} fold ${i + 1}`,
        [[u, waistV + 0.03], [u + (i - 1) * 0.012, (waistV + hemV) / 2], [u + (i - 1) * 0.02, hemV + 0.025]], color, 0.01));
    }
  };

  if (outfit === 'shirt-pants') {
    const hemV = hc[1] - 0.035;
    o.push(f.blob(`${name} shirt`, torsoPts(hemV, hipW * 1.02), top));
    o.push(f.blob(`${name} shirt shade`, torsoShade(hemV, hipW * 1.02), topShade));
    o.push(f.blob(`${name} shirt highlight`, [
      [sc[0] - shoulderW * 0.8, sc[1]], [sc[0] - shoulderW * 0.35, sc[1] + 0.02],
      [hc[0] - waistW * 0.45, waistV], [hc[0] - hipW * 0.7, hemV], [hc[0] - hipW, hemV],
      [hc[0] - waistW, waistV],
    ], topLight));
    // Collar, placket, buttons, chest pocket, hem band.
    o.push(
      f.poly(`${name} shirt collar left`, [[sc[0] - 0.055, sc[1] + 0.03], [sc[0], sc[1] - 0.045], [sc[0] - 0.075, sc[1] - 0.02]], topShade),
      f.poly(`${name} shirt collar right`, [[sc[0] + 0.055, sc[1] + 0.03], [sc[0], sc[1] - 0.045], [sc[0] + 0.075, sc[1] - 0.02]], shadeColor(top, -0.34)),
      f.line(`${name} shirt placket`, [[sc[0], sc[1] - 0.04], [hc[0], hemV + 0.02]], topShade, 0.012),
    );
    for (let i = 0; i < 3; i++) {
      const v = sc[1] - 0.09 - i * 0.075;
      if (v > hemV + 0.03) o.push(f.circ(`${name} shirt button ${i + 1}`, sc[0] + (hc[0] - sc[0]) * 0.3, v, 0.011, accent));
    }
    o.push(
      f.rect(`${name} shirt pocket`, sc[0] - shoulderW * 0.78, sc[1] - 0.075, 0.062, 0.07, 0.008, topShade),
      f.rect(`${name} shirt pocket flap`, sc[0] - shoulderW * 0.78, sc[1] - 0.075, 0.062, 0.02, 0.006, topLight),
      f.rect(`${name} belt`, hc[0] - hipW * 1.02, hemV + 0.012, hipW * 2.04, 0.034, 0.006, '#4a3b32'),
      f.rect(`${name} belt buckle`, hc[0] - 0.02, hemV + 0.008, 0.04, 0.026, 0.005, accent),
    );
    folds(hemV, topShade);
  } else if (outfit === 'kurta') {
    const hemV = pose === 'sitting' ? 0.3 : 0.345;
    o.push(f.blob(`${name} kurta`, torsoPts(hemV, hipW * 1.25), top));
    o.push(f.blob(`${name} kurta shade`, torsoShade(hemV, hipW * 1.25), topShade));
    o.push(f.blob(`${name} kurta highlight`, [
      [sc[0] - shoulderW * 0.8, sc[1]], [sc[0] - shoulderW * 0.35, sc[1] + 0.02],
      [hc[0] - waistW * 0.4, waistV], [hc[0] - hipW * 0.85, hemV], [hc[0] - hipW * 1.22, hemV],
      [hc[0] - waistW, waistV],
    ], topLight));
    o.push(
      f.rect(`${name} kurta collar`, sc[0] - 0.042, sc[1] + 0.038, 0.084, 0.04, 0.01, topShade),
      f.line(`${name} kurta placket`, [[sc[0], sc[1] + 0.005], [sc[0] + (hc[0] - sc[0]) * 0.5, waistV + 0.06]], topShade, 0.012),
      f.line(`${name} kurta hem border`, [[hc[0] - hipW * 1.22, hemV + 0.028], [hc[0] + hipW * 1.22, hemV + 0.028]], accent, 0.016),
      f.line(`${name} kurta side slit`, [[hc[0] + hipW * 1.18, hemV], [hc[0] + hipW * 1.05, hemV + 0.09]], topShade, 0.011),
    );
    for (let i = 0; i < 3; i++) {
      o.push(f.circ(`${name} kurta button ${i + 1}`, sc[0], sc[1] - 0.035 - i * 0.05, 0.01, accent));
    }
    folds(hemV, topShade, 4);
  } else if (outfit === 'dress') {
    const hemV = pose === 'sitting' ? 0.26 : 0.315;
    const hemW = hipW * 1.95;
    // Skirt first, bodice over it, sash at the waist.
    o.push(f.blob(`${name} dress skirt`, [
      [hc[0] - waistW, waistV + 0.02], [hc[0] + waistW, waistV + 0.02],
      [hc[0] + hemW, hemV + 0.045], [hc[0] + hemW * 0.55, hemV], [hc[0], hemV + 0.03],
      [hc[0] - hemW * 0.55, hemV], [hc[0] - hemW, hemV + 0.045],
    ], bottom));
    o.push(f.blob(`${name} dress skirt shade`, [
      [hc[0] + waistW * 0.3, waistV + 0.02], [hc[0] + waistW, waistV + 0.02],
      [hc[0] + hemW, hemV + 0.045], [hc[0] + hemW * 0.55, hemV], [hc[0] + hemW * 0.2, hemV + 0.02],
    ], bottomShade));
    o.push(f.blob(`${name} dress bodice`, torsoPts(waistV - 0.01, waistW * 1.05), top));
    o.push(f.blob(`${name} dress bodice shade`, torsoShade(waistV - 0.01, waistW * 1.05), topShade));
    o.push(
      f.blob(`${name} dress neckline`, [
        [sc[0] - 0.06, sc[1] + 0.028], [sc[0] + 0.06, sc[1] + 0.028],
        [sc[0] + 0.035, sc[1] - 0.035], [sc[0] - 0.035, sc[1] - 0.035],
      ], skin.base),
      f.rect(`${name} dress sash`, hc[0] - waistW * 1.08, waistV + 0.028, waistW * 2.16, 0.042, 0.01, accent),
      f.blob(`${name} dress sash knot`, [
        [hc[0] + waistW * 0.75, waistV + 0.01], [hc[0] + waistW * 1.25, waistV - 0.045],
        [hc[0] + waistW * 0.95, waistV - 0.085], [hc[0] + waistW * 0.6, waistV - 0.03],
      ], shadeColor(accent, -0.18)),
      f.line(`${name} dress hem border`, [
        [hc[0] - hemW * 0.92, hemV + 0.055], [hc[0], hemV + 0.045], [hc[0] + hemW * 0.92, hemV + 0.055],
      ], accent, 0.014),
    );
    for (let i = 0; i < 5; i++) {
      const t = (i - 2) / 2;
      o.push(f.line(`${name} dress fold ${i + 1}`, [
        [hc[0] + t * waistW * 0.8, waistV - 0.01],
        [hc[0] + t * hemW * 0.72, (waistV + hemV) / 2],
        [hc[0] + t * hemW * 0.88, hemV + 0.04],
      ], bottomShade, 0.01));
    }
  } else {
    // Sari: blouse, wrapped skirt to the ankles, diagonal drape with border.
    const hemV = pose === 'sitting' ? 0.16 : 0.1;
    const hemW = hipW * 1.45;
    // Drape tail falling behind the left shoulder.
    o.push(f.blob(`${name} sari drape tail`, [
      [sc[0] - shoulderW * 0.9, sc[1] + 0.01], [sc[0] - shoulderW * 1.35, waistV],
      [hc[0] - hemW * 1.05, hemV + 0.16], [hc[0] - hemW * 0.55, hemV + 0.2],
      [sc[0] - shoulderW * 0.45, waistV + 0.05],
    ], shadeColor(bottom, -0.12)));
    o.push(f.blob(`${name} sari skirt`, [
      [hc[0] - waistW, waistV + 0.03], [hc[0] + waistW, waistV + 0.03],
      [hc[0] + hemW, hemV + 0.03], [hc[0] + hemW * 0.5, hemV], [hc[0] - hemW * 0.5, hemV],
      [hc[0] - hemW, hemV + 0.03],
    ], bottom));
    o.push(f.blob(`${name} sari skirt shade`, [
      [hc[0] + waistW * 0.35, waistV + 0.03], [hc[0] + waistW, waistV + 0.03],
      [hc[0] + hemW, hemV + 0.03], [hc[0] + hemW * 0.5, hemV], [hc[0] + hemW * 0.18, hemV],
    ], bottomShade));
    o.push(f.blob(`${name} sari blouse`, torsoPts(waistV + 0.015, waistW * 1.02), accent));
    // Diagonal drape from left shoulder to right hip, with border stripe.
    o.push(f.blob(`${name} sari drape`, [
      [sc[0] - shoulderW * 0.95, sc[1] + 0.015], [sc[0] - shoulderW * 0.25, sc[1] + 0.03],
      [hc[0] + waistW * 1.05, waistV - 0.02], [hc[0] + waistW * 0.55, waistV - 0.075],
      [sc[0] - shoulderW * 0.75, sc[1] - 0.09],
    ], bottom));
    o.push(f.line(`${name} sari drape border`, [
      [sc[0] - shoulderW * 0.8, sc[1] - 0.065], [hc[0] + waistW * 0.72, waistV - 0.062],
    ], accent, 0.02));
    o.push(f.line(`${name} sari drape fold`, [
      [sc[0] - shoulderW * 0.55, sc[1] - 0.01], [hc[0] + waistW * 0.35, waistV - 0.03],
    ], bottomShade, 0.01));
    // Front pleats and hem border.
    for (let i = 0; i < 4; i++) {
      const u = hc[0] - waistW * 0.45 + i * waistW * 0.3;
      o.push(f.line(`${name} sari pleat ${i + 1}`, [
        [u, waistV], [u + (i - 1.5) * 0.014, (waistV + hemV) / 2], [u + (i - 1.5) * 0.022, hemV + 0.045],
      ], bottomShade, 0.01));
    }
    o.push(
      f.rect(`${name} sari waist band`, hc[0] - waistW * 1.05, waistV + 0.045, waistW * 2.1, 0.03, 0.008, accent),
      f.line(`${name} sari hem border`, [
        [hc[0] - hemW * 0.95, hemV + 0.042], [hc[0], hemV + 0.03], [hc[0] + hemW * 0.95, hemV + 0.042],
      ], accent, 0.018),
    );
  }

  // Front arm over the torso; held prop between the hands.
  arm('right', s.shoulderR, s.elbowR, s.handR);
  if (pose === 'holding' && options.prop && options.prop !== 'none') {
    o.push(...heldProp(f, name, options.prop, accent));
    // Fingers curling over the prop edge.
    o.push(
      f.ell(`${name} fingers left`, s.handL[0] + 0.012, s.handL[1] + 0.01, 0.026, 0.034, skin.base),
      f.ell(`${name} fingers right`, s.handR[0] - 0.012, s.handR[1] + 0.01, 0.026, 0.034, skin.base),
    );
  }

  /* Neck, head, face, hair ------------------------------------------ */
  o.push(
    f.blob(`${name} neck`, [
      [s.neck[0] - 0.03, sc[1] - 0.01], [s.neck[0] - 0.028, s.head[1] - headRv * 0.55],
      [s.neck[0] + 0.028, s.head[1] - headRv * 0.55], [s.neck[0] + 0.03, sc[1] - 0.01],
    ], skin.shade),
  );
  // Head: oval with a soft jaw, one shade step on the right.
  const [hu, hv] = s.head;
  o.push(f.blob(`${name} head`, [
    [hu - headRu * 0.82, hv - headRv * 0.72], [hu - headRu, hv - headRv * 0.1],
    [hu - headRu * 0.88, hv + headRv * 0.62], [hu - headRu * 0.4, hv + headRv],
    [hu + headRu * 0.4, hv + headRv], [hu + headRu * 0.88, hv + headRv * 0.62],
    [hu + headRu, hv - headRv * 0.1], [hu + headRu * 0.82, hv - headRv * 0.72],
    [hu + headRu * 0.38, hv - headRv], [hu - headRu * 0.38, hv - headRv],
  ], skin.base));
  o.push(f.blob(`${name} head shade`, [
    [hu + headRu * 0.35, hv - headRv * 0.92], [hu + headRu * 0.6, hv + headRv * 0.85],
    [hu + headRu * 0.88, hv + headRv * 0.62], [hu + headRu, hv - headRv * 0.1],
    [hu + headRu * 0.82, hv - headRv * 0.72], [hu + headRu * 0.38, hv - headRv],
  ], skin.shade));
  o.push(f.ell(`${name} head highlight`, hu - headRu * 0.42, hv + headRv * 0.38, headRu * 0.34, headRv * 0.4, skin.highlight));
  o.push(...face(f, name, s, emotion, skin, headRu, headRv));
  o.push(...hairFront(f, name, s, hair, hairColor, headRu, headRv));
  if (age === 'elder') {
    // Soft forehead line, flat stroke.
    o.push(f.line(`${name} forehead line`,
      arcPts(hu + s.headTilt, hv + headRv * 0.42, headRu * 0.5, headRv * 0.2, 30, 150), skin.shade, 0.008));
  }
  void skirtOutfit;
  return o;
}

/** HeroFn adapter: variant 0/1/2 picks standing / walking / reaching when no pose is fixed. */
export function personHero(options: PersonOptions = {}): HeroFn {
  return (d, cx, baseY, h, variant) => {
    const poses: PersonPose[] = ['standing', 'walking', 'reaching'];
    const pose = options.pose ?? poses[((variant % 3) + 3) % 3];
    return drawPerson(d, cx, baseY, h, { ...options, pose });
  };
}

/**
 * A small group (family / crowd) with deterministic variety in skin tone,
 * hair, outfit and palette. Figures stand side by side centred on cx;
 * total width is about count * 0.34 hero units.
 */
export function drawPersonGroup(
  d: D, cx: number, baseY: number, h: number, count: number,
  options: PersonOptions & { emotions?: PersonEmotion[] } = {},
): VectorPath[] {
  const n = Math.max(1, Math.min(8, Math.round(count) || 1));
  const hairs: PersonHair[] = ['short', 'braid', 'bun', 'curly', 'long', 'wavy', 'short', 'braid'];
  const outfits: PersonOutfit[] = ['shirt-pants', 'sari', 'dress', 'kurta', 'sari', 'shirt-pants', 'kurta', 'dress'];
  const out: VectorPath[] = [];
  const spacing = 0.36 * h * (d.H / d.W);
  for (let i = 0; i < n; i++) {
    const palette = CLOTHING_PALETTES[i % CLOTHING_PALETTES.length];
    const child = n > 2 && i === n - 1;
    out.push(...drawPerson(d, cx + (i - (n - 1) / 2) * spacing, baseY, h * (child ? 0.68 : 0.94 + (i % 3) * 0.03), {
      pose: options.pose ?? (i % 3 === 1 ? 'holding' : 'standing'),
      emotion: options.emotions?.[i] ?? options.emotion ?? (i % 2 ? 'happy' : 'hopeful'),
      outfit: options.outfit ?? outfits[i % outfits.length],
      hair: options.hair ?? hairs[i % hairs.length],
      footwear: options.footwear,
      age: child ? 'child' : options.age,
      skinTone: options.skinTone ?? (i * 2 + 1) % SKIN_TONES.length,
      hairColor: options.hairColor ?? HAIR_COLORS[i % 4],
      topColor: options.topColor ?? palette.top,
      bottomColor: options.bottomColor ?? palette.bottom,
      accentColor: options.accentColor ?? palette.accent,
      prop: options.prop ?? (i % 3 === 1 ? 'basket' : 'none'),
      name: `${options.name ?? 'Person'} ${i + 1}`,
      shadow: i === 0 ? options.shadow : false,
    }));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Script following: read pose / emotion / outfit from a sentence      */
/* ------------------------------------------------------------------ */

const has = (text: string, words: string[]) =>
  words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(text));

export function personEmotionFromText(text: string): PersonEmotion {
  if (has(text, ['afraid', 'fear', 'feared', 'frightened', 'scared', 'terrified', 'panic', 'dread', 'trembl\\w*'])) return 'afraid';
  if (has(text, ['sad', 'sorrow', 'grief', 'cried', 'crying', 'tears', 'lonely', 'lost', 'poor', 'hunger', 'hungry', 'suffer\\w*', 'pain'])) return 'sad';
  if (has(text, ['hope', 'hoped', 'hopeful', 'dream', 'dreamed', 'wish', 'wished', 'tomorrow', 'dawn', 'light', 'believ\\w*'])) return 'hopeful';
  if (has(text, ['happy', 'joy', 'laugh\\w*', 'smile[ds]?', 'celebrat\\w*', 'festival', 'won', 'success', 'free'])) return 'happy';
  return 'neutral';
}

export function personPoseFromText(text: string): PersonPose {
  if (has(text, ['walk\\w*', 'ran', 'run\\w*', 'journey', 'travel\\w*', 'went', 'came', 'return\\w*', 'march\\w*', 'road', 'path'])) return 'walking';
  if (has(text, ['sat', 'sit\\w*', 'seated', 'rest\\w*', 'wait\\w*', 'bench', 'chair'])) return 'sitting';
  if (has(text, ['reach\\w*', 'stretch\\w*', 'raised', 'lift\\w*', 'grab\\w*', 'climb\\w*'])) return 'reaching';
  if (has(text, ['held', 'hold\\w*', 'carr\\w*', 'basket', 'book', 'bundle', 'gather\\w*', 'picked'])) return 'holding';
  return 'standing';
}

/**
 * Full figure options read from one script sentence: who it mentions,
 * what they do and how they feel. Deterministic — the same sentence
 * always draws the same person. Explicit overrides win.
 */
export function personFromText(text: string, overrides: PersonOptions = {}): PersonOptions {
  const t = text || '';
  let hash = 0;
  for (let i = 0; i < t.length; i++) hash = (hash * 31 + t.charCodeAt(i)) >>> 0;
  const palette = CLOTHING_PALETTES[hash % CLOTHING_PALETTES.length];
  const female = has(t, ['woman', 'women', 'mother', 'grandmother', 'sister', 'wife', 'she', 'her', 'girl', 'daughter', 'widow', 'aunt']);
  const male = has(t, ['man', 'men', 'father', 'grandfather', 'brother', 'husband', 'he', 'his', 'boy', 'son', 'farmer', 'worker', 'king', 'prince']);
  const child = has(t, ['child', 'children', 'girl', 'boy', 'daughter', 'son', 'little', 'young']);
  const elder = has(t, ['old', 'elder', 'grandmother', 'grandfather', 'aged', 'wrinkl\\w*']);
  const village = has(t, ['village', 'field', 'river', 'harvest', 'crop', 'rice', 'earth', 'soil', 'hut', 'goat', 'cow']);
  const outfit: PersonOutfit = female
    ? (child && !village ? 'dress' : 'sari')
    : village ? 'kurta' : 'shirt-pants';
  const hair: PersonHair = elder && female ? 'bun'
    : female ? (hash % 2 ? 'braid' : 'long')
    : elder ? 'short' : (['short', 'curly', 'wavy'] as PersonHair[])[hash % 3];
  const prop: PersonProp = has(t, ['book', 'read\\w*', 'letter', 'school', 'stud\\w*']) ? 'book'
    : has(t, ['basket', 'harvest', 'gather\\w*', 'fruit', 'market']) ? 'basket'
    : has(t, ['bundle', 'cloth', 'carried', 'carry\\w*']) ? 'bundle' : 'none';
  return {
    pose: personPoseFromText(t),
    emotion: personEmotionFromText(t),
    outfit,
    hair,
    footwear: village ? 'sandals' : 'shoes',
    age: elder ? 'elder' : child ? 'child' : 'adult',
    skinTone: hash % SKIN_TONES.length,
    hairColor: elder ? '#c9c9c9' : HAIR_COLORS[hash % 4],
    topColor: palette.top,
    bottomColor: palette.bottom,
    accentColor: palette.accent,
    prop,
    ...overrides,
  };
}
