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
 * Proportions are illustration-readable rather than photographic: the
 * head is ~1/6 of height and hands, feet and facial features are drawn
 * large enough to read when the figure is small beside a hero object.
 * Shoulders are wider than hips, the knee sits at mid-leg, and no pose
 * is a stiff frontal T: standing is a contrapposto (shoulders and hips
 * counter-tilted, weight on one leg), walking strides with counter-
 * swinging arms, and the action poses (waiting, casting a net, saving)
 * lean and twist the whole skeleton. Child and elder ages adjust head
 * size, leg length and posture; gender adjusts shoulder/hip/waist
 * widths and jaw shape. Pose sets the skeleton, emotion sets head /
 * shoulder carriage plus brows, eyes and mouth (and, for standing, the
 * arms), outfit and hair are layered over the same skeleton. A numeric
 * `variant` deterministically re-poses/re-colours the figure so the
 * same person is never stamped out twice in one scene.
 */

export type PersonPose =
  | 'standing' | 'walking' | 'sitting' | 'reaching' | 'holding'
  | 'waiting' | 'casting-net' | 'saving';
export type PersonEmotion = 'neutral' | 'happy' | 'sad' | 'afraid' | 'hopeful';
export type PersonOutfit = 'shirt-pants' | 'dress' | 'sari' | 'kurta';
export type PersonHair = 'short' | 'long' | 'braid' | 'bun' | 'curly' | 'wavy' | 'bald';
export type PersonFootwear = 'shoes' | 'sandals' | 'barefoot';
export type PersonAge = 'adult' | 'child' | 'elder';
export type PersonBuild = 'slim' | 'regular' | 'broad';
export type PersonProp = 'none' | 'book' | 'basket' | 'bundle';
export type PersonGender = 'female' | 'male' | 'neutral';

export const PERSON_POSES: PersonPose[] = [
  'standing', 'walking', 'sitting', 'reaching', 'holding', 'waiting', 'casting-net', 'saving',
];
export const PERSON_EMOTIONS: PersonEmotion[] = ['neutral', 'happy', 'sad', 'afraid', 'hopeful'];
export const PERSON_OUTFITS: PersonOutfit[] = ['shirt-pants', 'dress', 'sari', 'kurta'];
export const PERSON_HAIRS: PersonHair[] = ['short', 'long', 'braid', 'bun', 'curly', 'wavy', 'bald'];
export const PERSON_GENDERS: PersonGender[] = ['female', 'male', 'neutral'];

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
  /** Shoulder/hip/waist widths and jaw shape. Default 'neutral'. */
  gender?: PersonGender;
  /** Flat beard along the jaw (adult/elder). Default false. */
  beard?: boolean;
  /**
   * Deterministic variety seed: re-poses a neutral standing figure
   * (relaxed / hand-on-hip / arms folded), flips the hair parting and,
   * when colours are not given explicitly, picks the clothing palette.
   */
  variant?: number;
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

function skeleton(pose: PersonPose, emotion: PersonEmotion, variant = 0): Skeleton {
  // Contrapposto default: shoulders tilt one way, hips the other, weight
  // on the straight left leg, right knee soft with the foot turned out.
  const base: Skeleton = {
    head: [0.012, 0.915], neck: [0.006, 0.822], shoulderC: [0, 0.802], hipC: [-0.008, 0.528],
    shoulderL: [-0.158, 0.812], shoulderR: [0.158, 0.792],
    elbowL: [-0.198, 0.655], elbowR: [0.192, 0.645], handL: [-0.178, 0.52], handR: [0.165, 0.512],
    hipL: [-0.072, 0.536], hipR: [0.058, 0.52],
    kneeL: [-0.078, 0.29], kneeR: [0.085, 0.282],
    ankleL: [-0.082, 0.055], ankleR: [0.118, 0.055],
    headTilt: 0.008, toeL: -0.45, toeR: 0.85,
  };
  if (pose === 'walking') {
    Object.assign(base, {
      head: [0.038, 0.912], neck: [0.028, 0.822], shoulderC: [0.022, 0.802], hipC: [0, 0.535],
      shoulderL: [-0.122, 0.795], shoulderR: [0.168, 0.81],
      elbowL: [-0.12, 0.665], handL: [-0.205, 0.575], // back arm swings back
      elbowR: [0.115, 0.645], handR: [0.195, 0.545], // front arm swings forward
      hipL: [-0.04, 0.535], kneeL: [-0.105, 0.27], ankleL: [-0.2, 0.095], // trailing leg, heel lifted
      hipR: [0.04, 0.535], kneeR: [0.13, 0.3], ankleR: [0.215, 0.06], // leading leg
      headTilt: 0.012, toeL: 0.8, toeR: 1,
    });
  } else if (pose === 'sitting') {
    Object.assign(base, {
      head: [0.008, 0.868], neck: [0.004, 0.778], shoulderC: [0, 0.758], hipC: [0, 0.46],
      shoulderL: [-0.158, 0.766], shoulderR: [0.158, 0.75],
      elbowL: [-0.175, 0.6], handL: [-0.125, 0.465], // hands resting on knees
      elbowR: [0.175, 0.6], handR: [0.125, 0.465],
      hipL: [-0.07, 0.46], kneeL: [-0.135, 0.44], ankleL: [-0.145, 0.055],
      hipR: [0.07, 0.46], kneeR: [0.135, 0.44], ankleR: [0.145, 0.055],
      toeL: -0.7, toeR: 0.7,
    });
  } else if (pose === 'reaching') {
    Object.assign(base, {
      head: [0.022, 0.928], neck: [0.014, 0.84], shoulderC: [0.016, 0.822], hipC: [0, 0.545],
      shoulderL: [-0.135, 0.812], shoulderR: [0.168, 0.834],
      elbowL: [-0.175, 0.68], handL: [-0.195, 0.555], // counter-balance arm
      elbowR: [0.27, 0.915], handR: [0.355, 0.985], // reaching up and out
      hipL: [-0.06, 0.545], kneeL: [-0.085, 0.3], ankleL: [-0.1, 0.055],
      hipR: [0.06, 0.545], kneeR: [0.09, 0.31], ankleR: [0.115, 0.075], // on tiptoe
      headTilt: 0.02, toeL: -0.4, toeR: 0.9,
    });
  } else if (pose === 'holding') {
    Object.assign(base, {
      head: [0.004, 0.912], headTilt: 0.004,
      elbowL: [-0.19, 0.625], handL: [-0.062, 0.578],
      elbowR: [0.19, 0.625], handR: [0.062, 0.578],
    });
  } else if (pose === 'waiting') {
    // Scanning the distance: one hand shades the eyes, the other arm
    // folds across the waist gripping the elbow, toe tapping crossed.
    Object.assign(base, {
      head: [0.02, 0.918], neck: [0.012, 0.825], shoulderC: [0.004, 0.805], hipC: [-0.01, 0.528],
      shoulderL: [-0.154, 0.798], shoulderR: [0.162, 0.812],
      elbowL: [-0.205, 0.64], handL: [0.045, 0.605], // folded across waist
      elbowR: [0.25, 0.705], handR: [0.1, 0.928], // shading the eyes
      hipL: [-0.074, 0.534], kneeL: [-0.08, 0.29], ankleL: [-0.084, 0.055],
      hipR: [0.056, 0.522], kneeR: [0.005, 0.285], ankleR: [-0.145, 0.062], // crossed, toe down
      headTilt: 0.02, toeL: -0.4, toeR: -0.9,
    });
  } else if (pose === 'casting-net') {
    // Mid-throw twist: both arms swept wide and up, shoulders rotated
    // against the hips, front leg braced bent, back leg driving.
    Object.assign(base, {
      head: [0.045, 0.905], neck: [0.035, 0.815], shoulderC: [0.028, 0.795], hipC: [0, 0.522],
      shoulderL: [-0.125, 0.822], shoulderR: [0.182, 0.768],
      elbowL: [-0.275, 0.875], handL: [-0.375, 0.965],
      elbowR: [0.295, 0.845], handR: [0.395, 0.925],
      hipL: [-0.062, 0.53], kneeL: [-0.165, 0.295], ankleL: [-0.245, 0.055],
      hipR: [0.062, 0.515], kneeR: [0.175, 0.315], ankleR: [0.245, 0.055],
      headTilt: 0.022, toeL: -0.9, toeR: 1,
    });
  } else if (pose === 'saving') {
    // Leaning over the savings jar on its box, coin pinched above the
    // mouth, free hand braced on the bent knee.
    Object.assign(base, {
      head: [0.085, 0.862], neck: [0.072, 0.772], shoulderC: [0.062, 0.75], hipC: [-0.012, 0.52],
      shoulderL: [-0.09, 0.762], shoulderR: [0.215, 0.738],
      elbowL: [-0.165, 0.6], handL: [-0.085, 0.44], // braced toward knee
      elbowR: [0.265, 0.615], handR: [0.272, 0.505], // dropping the coin
      hipL: [-0.08, 0.528], kneeL: [-0.115, 0.285], ankleL: [-0.13, 0.055],
      hipR: [0.052, 0.512], kneeR: [0.135, 0.3], ankleR: [0.155, 0.055],
      headTilt: 0.026, toeL: -0.6, toeR: 0.8,
    });
  } else {
    // Standing: emotion carries the arms.
    if (emotion === 'happy') Object.assign(base, {
      elbowL: [-0.22, 0.705], handL: [-0.265, 0.83], elbowR: [0.22, 0.695], handR: [0.262, 0.845],
    });
    else if (emotion === 'sad') Object.assign(base, {
      elbowL: [-0.175, 0.635], handL: [-0.042, 0.498], elbowR: [0.175, 0.635], handR: [0.042, 0.498],
    });
    else if (emotion === 'afraid') Object.assign(base, {
      elbowL: [-0.21, 0.655], handL: [-0.112, 0.79], elbowR: [0.21, 0.655], handR: [0.112, 0.79],
    });
    else if (emotion === 'hopeful') Object.assign(base, {
      elbowL: [-0.21, 0.675], handL: [-0.252, 0.66], elbowR: [0.192, 0.6], handR: [0.048, 0.71],
    });
    else if (variant % 3 === 1) Object.assign(base, {
      // Hand on hip, elbow cocked out.
      elbowR: [0.245, 0.63], handR: [0.105, 0.545],
    });
    else if (variant % 3 === 2) Object.assign(base, {
      // Arms folded across the chest.
      elbowL: [-0.205, 0.615], handL: [0.025, 0.685],
      elbowR: [0.205, 0.6], handR: [-0.025, 0.65],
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

function face(f: F, name: string, s: Skeleton, emotion: PersonEmotion, skin: SkinTone, headRu: number, headRv: number, gender: PersonGender = 'neutral'): VectorPath[] {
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
        f.ell(`${name} eye white ${label}`, ex, eyeY, headRu * 0.24, headRv * 0.23, '#fdfaf2'),
        f.circ(`${name} eye ${label}`, ex + gaze[emotion][0], eyeY + gaze[emotion][1], headRu * 0.115, INK),
      );
    } else if (emotion === 'happy') {
      // Smiling closed-eye arcs.
      o.push(f.line(`${name} eye ${label}`, arcPts(ex, eyeY - headRv * 0.06, headRu * 0.23, headRv * 0.18, 15, 165), INK, 0.014));
    } else {
      o.push(
        f.ell(`${name} eye ${label}`, ex, eyeY, headRu * 0.17, headRv * 0.2, INK),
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
    ], INK, gender === 'male' ? 0.019 : 0.015));
    if (gender === 'female' && emotion !== 'happy') {
      // Two short lash strokes at the outer corner.
      o.push(f.line(`${name} lash ${label}`, [
        [ex + side * headRu * 0.16, eyeY + headRv * 0.12], [ex + side * headRu * 0.3, eyeY + headRv * 0.22],
      ], INK, 0.01));
    }
  }
  // Nose: one soft flat stroke.
  o.push(f.line(`${name} nose`, [
    [hu + t + headRu * 0.06, hv - headRv * 0.02],
    [hu + t - headRu * 0.05, hv - headRv * 0.3],
    [hu + t + headRu * 0.12, hv - headRv * 0.34],
  ], skin.shade, 0.011));
  // Mouth.
  const my = hv - headRv * 0.52;
  const mw = headRu * (gender === 'female' ? 0.4 : 0.36);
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
    o.push(f.line(`${name} mouth`, arcPts(hu + t, my + headRv * 0.04, mw * 0.8, headRv * 0.16, 210, 330), '#8a4636', 0.013));
  }
  // Emotion extras that read at small scale.
  if (emotion === 'sad') {
    o.push(f.blob(`${name} tear`, [
      [hu + t - eyeDx, eyeY - headRv * 0.24], [hu + t - eyeDx + headRu * 0.11, eyeY - headRv * 0.44],
      [hu + t - eyeDx, eyeY - headRv * 0.56], [hu + t - eyeDx - headRu * 0.11, eyeY - headRv * 0.44],
    ], '#7db8d9'));
  } else if (emotion === 'happy') {
    for (const side of [-1, 1] as const) {
      o.push(f.line(`${name} cheek raise ${side < 0 ? 'left' : 'right'}`,
        arcPts(hu + t + side * eyeDx * 1.15, hv - headRv * 0.3, headRu * 0.22, headRv * 0.14, 200, 340), skin.shade, 0.011));
    }
  } else if (emotion === 'afraid') {
    o.push(
      f.line(`${name} forehead crease`, arcPts(hu + t, hv + headRv * 0.34, headRu * 0.42, headRv * 0.16, 35, 145), skin.shade, 0.01),
      f.line(`${name} forehead crease lower`, arcPts(hu + t, hv + headRv * 0.24, headRu * 0.36, headRv * 0.14, 40, 140), skin.shade, 0.009),
    );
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
    const wave = hair === 'wavy' ? 0.028 : 0.014;
    const hemPts: UV[] = [];
    for (let i = 0; i <= 6; i++) {
      hemPts.push([hu + w - (2 * w * i) / 6, hem + (i % 2 ? wave : -wave * 0.4)]);
    }
    const strands: VectorPath[] = [];
    for (let i = 0; i < 4; i++) {
      const u = hu - w * 0.72 + i * w * 0.48;
      strands.push(f.line(`${name} hair back strand ${i + 1}`, [
        [u, hv + headRv * 0.55], [u + (i % 2 ? wave : -wave), (hv + hem) / 2], [u, hem + 0.03],
      ], i % 2 ? shade : shadeColor(color, 0.3), 0.011));
    }
    return [
      f.blob(`${name} hair back`, [
        [hu - w, hem], [hu - w * 1.08, hv - headRv * 0.2], [hu - headRu, hv + headRv * 0.78],
        [hu, hv + headRv * 1.14], [hu + headRu, hv + headRv * 0.78],
        [hu + w * 1.08, hv - headRv * 0.2], [hu + w, hem],
        ...hemPts.slice(1, -1),
      ], color),
      f.blob(`${name} hair back shade`, [
        [hu + w * 0.35, hem], [hu + w * 0.55, hv], [hu + w * 1.08, hv - headRv * 0.2], [hu + w, hem],
      ], shade),
      ...strands,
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

function hairFront(f: F, name: string, s: Skeleton, hair: PersonHair, color: string, headRu: number, headRv: number, variant = 0): VectorPath[] {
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
  const part = hair === 'short' ? (variant % 2 ? -0.35 : 0.35) : 0;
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
  // Strand fan from the parting so the cap never reads as a dark slab.
  for (let i = 0; i < 5; i++) {
    const a = -0.75 + i * 0.375;
    o.push(f.line(`${name} hair strand line ${i + 1}`, [
      [hu + headRu * part, hv + headRv * 0.56],
      [hu + headRu * (part + a * 0.55), hv + headRv * (0.88 - Math.abs(a) * 0.18)],
      [hu + headRu * a * 1.28, hv + headRv * (0.42 - Math.abs(a) * 0.34)],
    ], i % 2 ? shade : light, 0.01));
  }
  if (hair === 'short') {
    for (const side of [-1, 1] as const) {
      o.push(f.blob(`${name} sideburn ${side < 0 ? 'left' : 'right'}`, [
        [hu + side * headRu * 0.98, hv + headRv * 0.3], [hu + side * headRu * 1.04, hv - headRv * 0.18],
        [hu + side * headRu * 0.82, hv - headRv * 0.3], [hu + side * headRu * 0.8, hv + headRv * 0.22],
      ], side > 0 ? shade : color));
    }
  }
  if (hair === 'bun') {
    o.push(
      f.circ(`${name} hair bun`, hu + headRu * 0.55, hv + headRv * 1.12, headRu * 0.46, color),
      f.circ(`${name} hair bun shade`, hu + headRu * 0.68, hv + headRv * 1.05, headRu * 0.3, shade),
      f.line(`${name} hair bun wrap`, arcPts(hu + headRu * 0.55, hv + headRv * 1.12, headRu * 0.4, headRu * 0.4, 200, 320), light, 0.012),
      f.line(`${name} hair bun strand`, [[hu + headRu * 0.3, hv + headRv * 1.3], [hu + headRu * 0.62, hv + headRv * 1.42], [hu + headRu * 0.85, hv + headRv * 1.22]], shade, 0.01),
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
      o.push(f.line(`${name} hair front strand line ${label}`, [
        [hu + side * headRu * 0.92, hv + headRv * 0.3],
        [hu + side * headRu * 1.0, hv - drop * 0.45],
        [hu + side * headRu * 0.85, hv - drop - 0.01],
      ], side > 0 ? color : light, 0.01));
    }
  }
  if (hair === 'braid') {
    // Segmented braid over the right shoulder, tied at the end.
    const top: UV = [hu + headRu * 0.95, hv - headRv * 0.25];
    for (let i = 0; i < 6; i++) {
      const v = top[1] - i * 0.052;
      const u = top[0] + Math.sin(i * 1.4) * 0.012 - i * 0.004;
      const r = 0.04 - i * 0.004;
      o.push(f.ell(`${name} braid segment ${i + 1}`, u, v, r, r * 1.3, i % 2 ? shade : color));
      o.push(f.line(`${name} braid cross ${i + 1}`, [
        [u - r * 0.75, v + r * (i % 2 ? -0.7 : 0.7)], [u + r * 0.75, v + r * (i % 2 ? 0.7 : -0.7)],
      ], i % 2 ? color : shade, 0.011));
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
/* Hand: oriented palm, three finger strokes and a thumb               */
/* ------------------------------------------------------------------ */

function drawHand(f: F, name: string, side: 'left' | 'right', elbow: UV, wrist: UV, skin: SkinTone): VectorPath[] {
  let dx = wrist[0] - elbow[0], dy = wrist[1] - elbow[1];
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  const px = -dy, py = dx; // perpendicular
  const palm: UV = [wrist[0] + dx * 0.028, wrist[1] + dy * 0.028];
  const tip: UV = [wrist[0] + dx * 0.072, wrist[1] + dy * 0.072];
  const wHalf = 0.03;
  const o: VectorPath[] = [
    f.blob(`${name} hand ${side}`, [
      [wrist[0] - px * wHalf * 0.8, wrist[1] - py * wHalf * 0.8],
      [palm[0] - px * wHalf, palm[1] - py * wHalf],
      [tip[0] - px * wHalf * 0.72, tip[1] - py * wHalf * 0.72],
      [tip[0] + dx * 0.012, tip[1] + dy * 0.012],
      [tip[0] + px * wHalf * 0.72, tip[1] + py * wHalf * 0.72],
      [palm[0] + px * wHalf, palm[1] + py * wHalf],
      [wrist[0] + px * wHalf * 0.8, wrist[1] + py * wHalf * 0.8],
    ], skin.base),
  ];
  // Three finger separations fanning from the fingertip edge.
  for (let i = 0; i < 3; i++) {
    const off = (i - 1) * wHalf * 0.48;
    o.push(f.line(`${name} hand fingers ${side} ${i + 1}`, [
      [tip[0] + px * off - dx * 0.03, tip[1] + py * off - dy * 0.03],
      [tip[0] + px * off * 1.1 + dx * 0.004, tip[1] + py * off * 1.1 + dy * 0.004],
    ], skin.shade, 0.0085));
  }
  const thumbSide = side === 'left' ? 1 : -1;
  o.push(f.line(`${name} hand thumb ${side}`, [
    [palm[0] + px * wHalf * thumbSide, palm[1] + py * wHalf * thumbSide],
    [palm[0] + px * wHalf * 1.55 * thumbSide + dx * 0.026, palm[1] + py * wHalf * 1.55 * thumbSide + dy * 0.026],
  ], skin.shade, 0.012));
  return o;
}

/* ------------------------------------------------------------------ */
/* Action props: cast net fan, savings jar                             */
/* ------------------------------------------------------------------ */

/** Net billowing between the two thrown hands: radial + ring mesh, weighted rim. */
function castNet(f: F, name: string, handL: UV, handR: UV): VectorPath[] {
  const o: VectorPath[] = [];
  const rim: UV[] = [];
  const N = 9;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const u = handL[0] + (handR[0] - handL[0]) * t;
    // Rim is the far edge of the thrown disc: it bellies down and out
    // below the hands, weighted edge lowest at the centre.
    const v = handL[1] + (handR[1] - handL[1]) * t - Math.sin(t * Math.PI) * 0.34 - 0.02;
    rim.push([Math.max(-0.46, Math.min(0.46, u * 1.12)), Math.max(0.3, v)]);
  }
  const hub: UV = [(handL[0] + handR[0]) / 2, Math.max(handL[1], handR[1]) - 0.04];
  for (let i = 0; i <= N; i++) {
    o.push(f.line(`${name} casting net radial ${i + 1}`, [hub, lerp(hub, rim[i], 0.55), rim[i]], '#8a97a3', 0.0075));
  }
  for (let ring = 1; ring <= 3; ring++) {
    const pts = rim.map((p) => lerp(hub, p, ring / 3.4));
    o.push(f.line(`${name} casting net ring ${ring}`, pts, '#a7b4bd', 0.0065));
  }
  o.push(f.line(`${name} casting net rim`, rim, '#6d7c87', 0.011));
  rim.forEach(([u, v], i) => {
    o.push(f.circ(`${name} casting net weight ${i + 1}`, u, v - 0.012, 0.011, '#4a5a66'));
  });
  return o;
}

/** Coin dropping into a savings jar on a low box, under the saving hand. */
function savingsJar(f: F, name: string, handR: UV, accent: string): VectorPath[] {
  const cx = handR[0];
  return [
    f.rect(`${name} savings box`, cx - 0.085, 0.3, 0.17, 0.3, 0.01, '#8a5a33'),
    f.rect(`${name} savings box shade`, cx + 0.02, 0.3, 0.065, 0.3, 0.01, '#6d4525'),
    f.line(`${name} savings box plank`, [[cx - 0.085, 0.15], [cx + 0.085, 0.15]], '#6d4525', 0.01),
    f.blob(`${name} savings jar`, [
      [cx - 0.052, 0.3], [cx - 0.062, 0.38], [cx - 0.038, 0.445], [cx + 0.038, 0.445],
      [cx + 0.062, 0.38], [cx + 0.052, 0.3],
    ], '#bfe0ea'),
    f.blob(`${name} savings jar shade`, [
      [cx + 0.012, 0.3], [cx + 0.02, 0.445], [cx + 0.038, 0.445], [cx + 0.062, 0.38], [cx + 0.052, 0.3],
    ], '#93c2d4'),
    f.rect(`${name} savings jar lid`, cx - 0.045, 0.468, 0.09, 0.026, 0.008, shadeColor(accent, -0.15)),
    f.line(`${name} savings jar slot`, [[cx - 0.024, 0.462], [cx + 0.024, 0.462]], '#26313d', 0.01),
    f.circ(`${name} savings coin 1`, cx - 0.028, 0.335, 0.02, '#f2b63c'),
    f.circ(`${name} savings coin 2`, cx + 0.012, 0.33, 0.022, '#e09a1e'),
    f.circ(`${name} savings coin 3`, cx - 0.006, 0.362, 0.019, '#f6c95c'),
    // The coin leaving the fingers, with two motion ticks.
    f.circ(`${name} savings coin falling`, cx, handR[1] - 0.045, 0.021, '#f2b63c'),
    f.line(`${name} savings coin shine`, [[cx - 0.01, handR[1] - 0.035], [cx + 0.008, handR[1] - 0.052]], '#fdf3d0', 0.008),
    f.line(`${name} savings motion tick left`, [[cx - 0.045, handR[1] - 0.02], [cx - 0.045, handR[1] - 0.055]], '#8a97a3', 0.008),
    f.line(`${name} savings motion tick right`, [[cx + 0.045, handR[1] - 0.02], [cx + 0.045, handR[1] - 0.055]], '#8a97a3', 0.008),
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
  const variant = Math.abs(Math.round(options.variant ?? 0)) || 0;
  const gender = options.gender ?? 'neutral';
  const palette = CLOTHING_PALETTES[variant % CLOTHING_PALETTES.length];
  const hairColor = options.hairColor ?? (age === 'elder' ? '#c9c9c9' : HAIR_COLORS[0]);
  const top = options.topColor ?? palette.top;
  const bottom = options.bottomColor ?? palette.bottom;
  const accent = options.accentColor ?? palette.accent;
  const shoe = options.shoeColor ?? '#4a3b32';
  const f = frame(d, cx, baseY, h, options.facing === -1 ? -1 : 1);
  const s = skeleton(pose, emotion, variant);

  // Age / build scaling of the adult skeleton.
  const bw = build === 'slim' ? 0.88 : build === 'broad' ? 1.18 : 1;
  const headRu = age === 'child' ? 0.088 : 0.07 * (build === 'broad' ? 1.05 : 1);
  const headRv = age === 'child' ? 0.102 : 0.082;
  if (age === 'child') {
    s.head = [s.head[0], Math.min(0.895, s.head[1] - 0.02)];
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
  const shoulderW = (gender === 'male' ? 0.172 : gender === 'female' ? 0.15 : 0.16) * bw;
  const waistW = (gender === 'female' ? 0.088 : gender === 'male' ? 0.108 : 0.098) * bw;
  const hipW = (gender === 'female' ? 0.128 : gender === 'male' ? 0.104 : 0.114) * bw;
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
  const legW = outfit === 'shirt-pants' || outfit === 'kurta' ? 0.108 * bw : 0.078;

  // Back leg, then front leg (left is the far side when striding).
  const leg = (side: 'left' | 'right', hip: UV, knee: UV, ankle: UV, toeDir: number) => {
    const joints = [hip, knee, ankle];
    o.push(limb(f, `${name} leg ${side}`, joints, legW, legW * 0.62, legColor));
    o.push(limbShade(f, `${name} leg ${side} shade`, joints, legW, legW * 0.62,
      outfit === 'shirt-pants' || outfit === 'kurta' ? bottomShade : skin.shade));
    if (outfit === 'shirt-pants' || outfit === 'kurta') {
      // Crease line and cuff.
      o.push(f.line(`${name} trouser crease ${side}`, [lerp(hip, knee, 0.25), lerp(knee, ankle, 0.7)], bottomShade, 0.011));
      o.push(f.line(`${name} trouser knee fold ${side}`, [
        [knee[0] - legW * 0.42, knee[1] + 0.012], [knee[0], knee[1] - 0.008], [knee[0] + legW * 0.42, knee[1] + 0.012],
      ], bottomShade, 0.01));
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
    o.push(limb(f, `${name} arm ${side}`, [shoulder, elbow, hand], 0.076 * bw, 0.056, skin.base));
    o.push(limbShade(f, `${name} arm ${side} shade`, [elbow, hand], 0.066, 0.056, skin.shade));
    o.push(limb(f, `${name} sleeve ${side}`, [shoulder, lerp(shoulder, elbow, 0.3), sleeveEnd],
      0.088 * bw, 0.078 * bw, outfit === 'sari' ? accent : top));
    o.push(limb(f, `${name} sleeve cuff ${side}`, [lerp(shoulder, elbow, 0.52), sleeveEnd],
      0.082 * bw, 0.08 * bw, outfit === 'sari' ? shadeColor(accent, -0.2) : topShade));
    const foldAt = lerp(shoulder, elbow, 0.38);
    o.push(f.line(`${name} sleeve fold ${side}`, [
      [foldAt[0] - 0.032, foldAt[1] + 0.02], [foldAt[0], foldAt[1] - 0.012], [foldAt[0] + 0.032, foldAt[1] + 0.02],
    ], outfit === 'sari' ? shadeColor(accent, -0.25) : topShade, 0.01));
    o.push(...drawHand(f, name, side, elbow, hand, skin));
  };
  arm('left', s.shoulderL, s.elbowL, s.handL);

  /* Torso + outfit -------------------------------------------------- */
  const sc = s.shoulderC, hc = s.hipC;
  const waistV = hc[1] + (sc[1] - hc[1]) * 0.42;
  const tiltL = s.shoulderL[1] - sc[1], tiltR = s.shoulderR[1] - sc[1];
  const torsoPts = (hemV: number, hemW: number): UV[] => [
    [sc[0] - shoulderW, sc[1] - 0.015 + tiltL], [sc[0] - shoulderW * 0.55, sc[1] + 0.028 + tiltL * 0.5],
    [sc[0] + shoulderW * 0.55, sc[1] + 0.028 + tiltR * 0.5], [sc[0] + shoulderW, sc[1] - 0.015 + tiltR],
    [hc[0] + waistW, waistV], [hc[0] + hemW, hemV], [hc[0] - hemW, hemV], [hc[0] - waistW, waistV],
  ];
  const torsoShade = (hemV: number, hemW: number): UV[] => [
    [sc[0] + shoulderW * 0.3, sc[1] + 0.02], [sc[0] + shoulderW, sc[1] - 0.015],
    [hc[0] + waistW, waistV], [hc[0] + hemW, hemV], [hc[0] + hemW * 0.25, hemV],
    [hc[0] + waistW * 0.3, waistV],
  ];
  const folds = (hemV: number, color: string, n = 4) => {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
      const u = hc[0] + t * waistW * 0.78;
      o.push(f.line(`${name} fold ${i + 1}`, [
        [u, waistV + 0.035], [u + t * 0.016, (waistV + hemV) / 2 + 0.02],
        [u + t * 0.026, hemV + 0.03],
      ], color, 0.0105));
    }
    // One diagonal stress fold from waist to opposite hem.
    o.push(f.line(`${name} fold diagonal`, [
      [hc[0] - waistW * 0.7, waistV + 0.02], [hc[0], (waistV + hemV) / 2], [hc[0] + waistW * 0.75, hemV + 0.035],
    ], color, 0.009));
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
    folds(hemV, topShade, 5);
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

  if (pose === 'casting-net') o.push(...castNet(f, name, s.handL, s.handR));
  if (pose === 'saving') o.push(...savingsJar(f, name, s.handR, accent));

  /* Neck, head, face, hair ------------------------------------------ */
  o.push(
    f.blob(`${name} neck`, [
      [s.neck[0] - 0.03, sc[1] - 0.01], [s.neck[0] - 0.028, s.head[1] - headRv * 0.55],
      [s.neck[0] + 0.028, s.head[1] - headRv * 0.55], [s.neck[0] + 0.03, sc[1] - 0.01],
    ], skin.shade),
  );
  // Head: oval with a soft jaw, one shade step on the right.
  const [hu, hv] = s.head;
  const jaw = gender === 'female' ? 0.3 : gender === 'male' ? 0.52 : 0.4;
  const cheek = gender === 'female' ? 0.76 : gender === 'male' ? 0.88 : 0.82;
  o.push(f.blob(`${name} head`, [
    [hu - headRu * cheek, hv - headRv * 0.72], [hu - headRu, hv - headRv * 0.1],
    [hu - headRu * 0.88, hv + headRv * 0.62], [hu - headRu * 0.4, hv + headRv],
    [hu + headRu * 0.4, hv + headRv], [hu + headRu * 0.88, hv + headRv * 0.62],
    [hu + headRu, hv - headRv * 0.1], [hu + headRu * cheek, hv - headRv * 0.72],
    [hu + headRu * jaw, hv - headRv], [hu - headRu * jaw, hv - headRv],
  ], skin.base));
  o.push(f.blob(`${name} head shade`, [
    [hu + headRu * 0.35, hv - headRv * 0.92], [hu + headRu * 0.6, hv + headRv * 0.85],
    [hu + headRu * 0.88, hv + headRv * 0.62], [hu + headRu, hv - headRv * 0.1],
    [hu + headRu * 0.82, hv - headRv * 0.72], [hu + headRu * 0.38, hv - headRv],
  ], skin.shade));
  o.push(f.ell(`${name} head highlight`, hu - headRu * 0.42, hv + headRv * 0.38, headRu * 0.34, headRv * 0.4, skin.highlight));
  o.push(...face(f, name, s, emotion, skin, headRu, headRv, gender));
  if (options.beard && age !== 'child') {
    o.push(f.blob(`${name} beard`, [
      [hu - headRu * 0.86, hv - headRv * 0.18], [hu - headRu * 0.78, hv - headRv * 0.78],
      [hu - headRu * 0.35, hv - headRv * 1.14], [hu + headRu * 0.35, hv - headRv * 1.14],
      [hu + headRu * 0.78, hv - headRv * 0.78], [hu + headRu * 0.86, hv - headRv * 0.18],
      [hu + headRu * 0.55, hv - headRv * 0.52], [hu, hv - headRv * 0.62],
      [hu - headRu * 0.55, hv - headRv * 0.52],
    ], hairColor));
    o.push(f.line(`${name} beard strand`, [
      [hu - headRu * 0.3, hv - headRv * 0.66], [hu - headRu * 0.22, hv - headRv * 1.02],
    ], shadeColor(hairColor, 0.3), 0.01));
  }
  o.push(...hairFront(f, name, s, hair, hairColor, headRu, headRv, variant));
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
    return drawPerson(d, cx, baseY, h, { variant: options.pose ? 0 : variant, ...options, pose });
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
  const genders: PersonGender[] = ['male', 'female', 'female', 'male', 'female', 'male', 'male', 'female'];
  const builds: PersonBuild[] = ['regular', 'slim', 'regular', 'broad', 'slim', 'broad', 'regular', 'slim'];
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
      gender: options.gender ?? genders[i % genders.length],
      build: options.build ?? builds[i % builds.length],
      variant: options.variant ?? i,
      beard: options.beard ?? (i === 3),
      age: child ? 'child' : options.age ?? (n >= 4 && i === 2 ? 'elder' : 'adult'),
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
  if (has(text, ['afraid', 'fear', 'fearful', 'feared', 'frightened', 'scared', 'terrified', 'panic', 'dread', 'trembl\\w*'])) return 'afraid';
  if (has(text, ['sad', 'sorrow', 'grief', 'cried', 'crying', 'tears', 'lonely', 'lost', 'poor', 'hunger', 'hungry', 'suffer\\w*', 'pain'])) return 'sad';
  if (has(text, ['hope', 'hoped', 'hopeful', 'dream', 'dreamed', 'wish', 'wished', 'tomorrow', 'dawn', 'light', 'believ\\w*'])) return 'hopeful';
  if (has(text, ['happy', 'joy', 'joyful', 'delight\\w*', 'laugh\\w*', 'smile[ds]?', 'celebrat\\w*', 'festival', 'won', 'success', 'free'])) return 'happy';
  return 'neutral';
}

export function personPoseFromText(text: string): PersonPose {
  if (has(text, ['net', 'fisherman', 'fishing', 'cast', 'casting', 'threw'])) return 'casting-net';
  if (has(text, ['saving', 'saved', 'save', 'coin\\w*', 'jar', 'piggy', 'deposit\\w*'])) return 'saving';
  if (has(text, ['sat', 'sit\\w*', 'seated', 'bench', 'chair'])) return 'sitting';
  if (has(text, ['wait\\w*', 'watch\\w* for', 'looking for', 'stood waiting'])) return 'waiting';
  if (has(text, ['walk\\w*', 'ran', 'run\\w*', 'journey', 'travel\\w*', 'went', 'came', 'return\\w*', 'march\\w*', 'road', 'path'])) return 'walking';
  if (has(text, ['rest\\w*'])) return 'waiting';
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
  const male = has(t, ['man', 'men', 'father', 'grandfather', 'brother', 'husband', 'he', 'his', 'boy', 'son', 'farmer', 'worker', 'king', 'prince', 'fisherman']);
  const adultRole = has(t, ['woman', 'women', 'mother', 'father', 'man', 'men', 'wife', 'husband', 'grandmother', 'grandfather', 'farmer', 'worker', 'fisherman', 'widow', 'aunt']);
  const child = !adultRole && has(t, ['child', 'children', 'girl', 'boy', 'daughter', 'son', 'little', 'young']);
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
  const pose = personPoseFromText(t);
  return {
    pose,
    emotion: personEmotionFromText(t),
    outfit: pose === 'casting-net' && !female ? 'kurta' : outfit,
    hair,
    gender: female ? 'female' : male ? 'male' : 'neutral',
    beard: elder && male && hash % 2 === 0,
    variant: hash,
    footwear: pose === 'casting-net' ? 'barefoot' : village ? 'sandals' : 'shoes',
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
