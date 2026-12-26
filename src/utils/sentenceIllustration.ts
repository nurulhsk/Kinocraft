import type { CanvasElement, EntranceAnimation, LoopAnimation } from '../types/studio';
import { vectorDataUrl, type VectorGraphic, type VectorPath } from './vectorForge';
import { generalComposition, matchGeneral } from './sentenceGeneral';
import { analyzeIntention, type IntentionContext } from './sentenceIntention';
import { analyzeWorld, worldComposition } from './sentenceWorld';
import { analyzeStoryMotion, applyStoryMotion, cameraMotionFor, isStillSettingLabel } from './storyMotion';
import {
  analyzeTypographicScript, typographicElements,
  type TypographicSceneEnginePlan,
} from './typographicStyle';
import type { CameraMotion } from './cameraMotion';
export { analyzeIntention };
export { analyzeWorld, qcWorldJourney } from './sentenceWorld';
export { analyzeStoryMotion } from './storyMotion';

export { qcConsecutiveStructure, planGeneral } from './sentenceGeneral';

/**
 * Sentence illustration families (owner verdict 2026-12-22).
 *
 * PulseCut scenes are sentence-by-sentence; the illustration must MATCH
 * the sentence meaning and, in vertical, fill the whole 9:16 frame
 * edge-to-edge — never a small generic icon in the middle of an empty
 * background. Each family below is a layered flat Illustrator-style
 * composition (background / midground / hero / foreground, cel-shaded
 * planes, limited palette, no gradients, no 3D) authored in a tall
 * 562x1000 design space and placed into the centre slice of the square
 * Vector Forge canvas, so an object-cover full-bleed element shows
 * exactly the tall composition in 9:16 (and 4:5) with no letterbox.
 * Every layer is its own editable scene element with directed timing.
 */

export type SentenceIllustrationFamily =
  | 'word-corporate' | 'clean-word' | 'clean-energy' | 'clean-technology'
  | 'clean-transportation' | 'clean-future' | 'product-word'
  | 'advertisement-green' | 'mountains' | 'industrial' | 'guardian-nature'
  | 'question' | 'clean-where' | 'landscape' | 'city' | 'editorial';

const FAMILY_RULES: readonly { family: SentenceIllustrationFamily; rx: RegExp }[] = [
  { family: 'clean-where', rx: /\bclean\s+where\b|\bwhere\b[^.?!]*\bclean\b/i },
  { family: 'question', rx: /\bhave a question\b|\b(question|questions)\b[^.?!]*\?|\?\s*$|\b(ask|asked|wonder|wondering)\b/i },
  { family: 'guardian-nature', rx: /\b(guardian|guardians|protect\w*|defend\w*)\b[^.?!]*\b(nature|forest|earth|planet|environment)\b|\b(nature|forest|earth|planet|environment)\b[^.?!]*\b(guardian|protect\w*)\b/i },
  { family: 'advertisement-green', rx: /\b(advertisement|advertisements|advert|ad|ads|billboard|poster|campaign|marketing)\b|\bpaint\w*\b[^.?!]*\bgreen\b/i },
  { family: 'product-word', rx: /\b(product|products|package|packaging|brand|brands|bottle|label)\b/i },
  { family: 'mountains', rx: /\b(mountain|mountains|peak|peaks|himalaya\w*)\b/i },
  { family: 'clean-transportation', rx: /\b(transportation|transport|vehicle|vehicles|electric car|bus|train|tram|bicycle|bike|traffic|road|roads|journey|travel)\b/i },
  { family: 'clean-technology', rx: /\b(technology|technologies|tech|digital|chip|chips|circuit|software|computer|computers|ai|robot|device|devices|innovation)\b/i },
  { family: 'clean-energy', rx: /\b(energy|power|electricity|solar|wind turbine|renewable|battery|fuel)\b/i },
  { family: 'clean-future', rx: /\b(future|tomorrow|next generation|coming years)\b/i },
  { family: 'industrial', rx: /\b(industrial|industry|factory|factories|manufacturing|plant|plants|smokestack|refinery)\b/i },
  { family: 'word-corporate', rx: /\b(word|words|language|name|names)\b[^.?!]*\b(corporation|corporations|corporate|company|companies|business)\b|\b(corporation|corporations|corporate|company|companies)\b[^.?!]*\b(word|words|fond|love|name)\b/i },
  { family: 'clean-word', rx: /^\W*(clean|pure|fresh|green)\W*$/i },
  { family: 'landscape', rx: /\b(nature|forest|forests|tree|trees|river|ocean|sea|lake|village|farm|field|fields|garden|earth|planet|climate|environment)\b/i },
  { family: 'city', rx: /\b(city|cities|urban|skyline|building|buildings|town|street)\b/i },
  { family: 'word-corporate', rx: /\b(corporation|corporations|corporate|company|companies|business|beautiful word)\b/i },
  { family: 'clean-word', rx: /\b(clean|pure|fresh|sparkle|sparkles)\b/i },
];

/** Semantic family for one sentence caption; editorial fallback is seeded. */
export function sentenceIllustrationFamily(caption: string): SentenceIllustrationFamily {
  const text = caption.trim();
  for (const rule of FAMILY_RULES) if (rule.rx.test(text)) return rule.family;
  return 'editorial';
}

/* ---- drawing helpers ----
 * Two native design spaces inside the square 1000x1000 vector canvas:
 * tall 562x1000 at x-offset 219 (9:16 / 4:5 cover shows the centre
 * column) and wide 1000x562 at y-offset 219 (16:9 cover shows the
 * centre band). Compositions are authored per orientation — never
 * squashed — so the illustration fills either frame edge-to-edge.
 * Building is synchronous, so module layout state is safe. */
type Pt = [number, number];
let OX = 219, OY = 0, W = 562, H = 1000;
function setLayout(landscape: boolean) {
  if (landscape) { OX = 0; OY = 219; W = 1000; H = 562; }
  else { OX = 219; OY = 0; W = 562; H = 1000; }
}
const clamp1000 = (v: number) => Math.min(1000, Math.max(0, Math.round(v * 10) / 10));
const node = ([x, y]: Pt) => ({ x: clamp1000(OX + x), y: clamp1000(OY + y) });

function poly(name: string, pts: Pt[], fill: string, stroke = 'none', width = 0): VectorPath {
  return { name, nodes: pts.map(node), closed: true, fill, stroke, width };
}
/** Smooth closed blob through points (Catmull-Rom -> cubic handles). */
function blob(name: string, pts: Pt[], fill: string, stroke = 'none', width = 0): VectorPath {
  const n = pts.length;
  const nodes = pts.map((p, i) => {
    const prev = pts[(i - 1 + n) % n], next = pts[(i + 1) % n];
    const dx = (next[0] - prev[0]) / 6, dy = (next[1] - prev[1]) / 6;
    return {
      ...node(p),
      in: [Math.round((OX + p[0] - dx) * 10) / 10, Math.round((OY + p[1] - dy) * 10) / 10] as [number, number],
      out: [Math.round((OX + p[0] + dx) * 10) / 10, Math.round((OY + p[1] + dy) * 10) / 10] as [number, number],
    };
  });
  return { name, nodes, closed: true, fill, stroke, width };
}
function ellipse(name: string, cx: number, cy: number, rx: number, ry: number, fill: string, stroke = 'none', width = 0): VectorPath {
  const pts: Pt[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return blob(name, pts, fill, stroke, width);
}
function rect(name: string, x: number, y: number, w: number, h: number, r: number, fill: string, stroke = 'none', width = 0): VectorPath {
  const pts: Pt[] = [];
  const corners: [number, number, number][] = [
    [x + r, y + r, Math.PI], [x + w - r, y + r, -Math.PI / 2],
    [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2],
  ];
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= 3; i++) {
      const a = start + (i / 3) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return poly(name, pts, fill, stroke, width);
}
function line(name: string, pts: Pt[], stroke: string, width: number): VectorPath {
  return { name, nodes: pts.map(node), closed: false, fill: 'none', stroke, width };
}
function sparkle(name: string, cx: number, cy: number, r: number, fill: string): VectorPath {
  return poly(name, [
    [cx, cy - r], [cx + r * 0.22, cy - r * 0.22], [cx + r, cy], [cx + r * 0.22, cy + r * 0.22],
    [cx, cy + r], [cx - r * 0.22, cy + r * 0.22], [cx - r, cy], [cx - r * 0.22, cy - r * 0.22],
  ], fill);
}
function leaf(name: string, cx: number, cy: number, size: number, fill: string, flip = 1): VectorPath[] {
  const s = size, f = flip;
  return [
    blob(name, [
      [cx - s * 0.7 * f, cy + s * 0.7], [cx - s * 0.75 * f, cy - s * 0.25],
      [cx - s * 0.1 * f, cy - s * 0.85], [cx + s * 0.75 * f, cy - s * 0.75],
      [cx + s * 0.7 * f, cy + s * 0.2], [cx + s * 0.1 * f, cy + s * 0.75],
    ], fill),
    line(`${name} vein`, [[cx - s * 0.62 * f, cy + s * 0.62], [cx, cy], [cx + s * 0.62 * f, cy - s * 0.62]], '#ffffff', Math.max(3, s * 0.09)),
  ];
}
function cloud(name: string, cx: number, cy: number, s: number, fill: string): VectorPath {
  return blob(name, [
    [cx - 70 * s, cy + 16 * s], [cx - 78 * s, cy - 8 * s], [cx - 44 * s, cy - 26 * s],
    [cx - 18 * s, cy - 44 * s], [cx + 22 * s, cy - 42 * s], [cx + 48 * s, cy - 24 * s],
    [cx + 76 * s, cy - 6 * s], [cx + 68 * s, cy + 16 * s], [cx + 20 * s, cy + 24 * s], [cx - 30 * s, cy + 24 * s],
  ], fill);
}
function pine(name: string, cx: number, baseY: number, h: number, dark: string, light: string): VectorPath[] {
  const w = h * 0.34;
  return [
    rect(`${name} trunk`, cx - h * 0.035, baseY - h * 0.16, h * 0.07, h * 0.16, 3, '#6b4a35'),
    poly(`${name} tier low`, [[cx - w, baseY - h * 0.12], [cx, baseY - h * 0.62], [cx + w, baseY - h * 0.12]], dark),
    poly(`${name} tier mid`, [[cx - w * 0.78, baseY - h * 0.42], [cx, baseY - h * 0.86], [cx + w * 0.78, baseY - h * 0.42]], dark),
    poly(`${name} tier top`, [[cx - w * 0.52, baseY - h * 0.68], [cx, baseY - h], [cx + w * 0.52, baseY - h * 0.68]], light),
  ];
}
function roundTree(name: string, cx: number, baseY: number, h: number, dark: string, light: string): VectorPath[] {
  return [
    poly(`${name} trunk`, [[cx - h * 0.05, baseY], [cx - h * 0.02, baseY - h * 0.52], [cx + h * 0.03, baseY - h * 0.52], [cx + h * 0.07, baseY]], '#6b4a35'),
    ellipse(`${name} canopy shade`, cx + h * 0.06, baseY - h * 0.72, h * 0.34, h * 0.3, dark),
    ellipse(`${name} canopy`, cx - h * 0.05, baseY - h * 0.8, h * 0.32, h * 0.29, light),
    ellipse(`${name} canopy light`, cx - h * 0.16, baseY - h * 0.9, h * 0.17, h * 0.14, light),
  ];
}
function birds(name: string, cx: number, cy: number, s: number, color: string): VectorPath[] {
  return [0, 1, 2].map((i) => line(`${name} ${i + 1}`, [
    [cx + i * 52 * s - 16 * s, cy + (i % 2) * 22 * s],
    [cx + i * 52 * s, cy + (i % 2) * 22 * s - 10 * s],
    [cx + i * 52 * s + 16 * s, cy + (i % 2) * 22 * s],
  ], color, 4 * s));
}
function person(name: string, cx: number, baseY: number, h: number, skin: string, clothes: string, dark: string): VectorPath[] {
  const headR = h * 0.11;
  return [
    ellipse(`${name} head`, cx, baseY - h + headR, headR, headR * 1.08, skin),
    blob(`${name} hair`, [
      [cx - headR, baseY - h + headR * 0.9], [cx - headR * 0.9, baseY - h - headR * 0.1],
      [cx, baseY - h - headR * 0.35], [cx + headR * 0.9, baseY - h - headR * 0.1],
      [cx + headR, baseY - h + headR * 0.9], [cx + headR * 0.4, baseY - h + headR * 0.35],
      [cx - headR * 0.4, baseY - h + headR * 0.35],
    ], dark),
    blob(`${name} body`, [
      [cx - h * 0.16, baseY], [cx - h * 0.15, baseY - h * 0.52], [cx - h * 0.1, baseY - h * 0.74],
      [cx + h * 0.1, baseY - h * 0.74], [cx + h * 0.15, baseY - h * 0.52], [cx + h * 0.16, baseY],
    ], clothes),
    blob(`${name} body shade`, [
      [cx + h * 0.02, baseY], [cx + h * 0.03, baseY - h * 0.74], [cx + h * 0.1, baseY - h * 0.74],
      [cx + h * 0.15, baseY - h * 0.52], [cx + h * 0.16, baseY],
    ], dark),
  ];
}
function smoke(name: string, cx: number, cy: number, s: number, fill: string): VectorPath[] {
  return [
    ellipse(`${name} puff 1`, cx, cy, 34 * s, 24 * s, fill),
    ellipse(`${name} puff 2`, cx + 38 * s, cy - 30 * s, 44 * s, 30 * s, fill),
    ellipse(`${name} puff 3`, cx + 92 * s, cy - 52 * s, 56 * s, 36 * s, fill),
    ellipse(`${name} puff 4`, cx + 152 * s, cy - 62 * s, 66 * s, 40 * s, fill),
  ];
}
function factory(name: string, x: number, baseY: number, w: number, h: number, wall: string, roof: string, stack: string, window: string): VectorPath[] {
  const paths: VectorPath[] = [
    rect(`${name} chimney tall`, x + w * 0.08, baseY - h * 1.28, w * 0.13, h * 1.28, 4, stack),
    rect(`${name} chimney tall band`, x + w * 0.08, baseY - h * 1.28, w * 0.13, h * 0.1, 4, roof),
    rect(`${name} chimney short`, x + w * 0.3, baseY - h * 1.08, w * 0.11, h * 1.08, 4, stack),
    rect(`${name} chimney short band`, x + w * 0.3, baseY - h * 1.08, w * 0.11, h * 0.09, 4, roof),
    poly(`${name} hall`, [[x, baseY], [x, baseY - h * 0.62], [x + w * 0.55, baseY - h * 0.62], [x + w * 0.55, baseY]], wall),
    poly(`${name} saw roof`, [
      [x, baseY - h * 0.62], [x + w * 0.18, baseY - h * 0.88], [x + w * 0.18, baseY - h * 0.62],
      [x + w * 0.37, baseY - h * 0.88], [x + w * 0.37, baseY - h * 0.62], [x + w * 0.55, baseY - h * 0.88],
      [x + w * 0.55, baseY - h * 0.62],
    ], roof),
    poly(`${name} annex`, [[x + w * 0.55, baseY], [x + w * 0.55, baseY - h * 0.45], [x + w, baseY - h * 0.45], [x + w, baseY]], wall),
    poly(`${name} annex shade`, [[x + w * 0.8, baseY], [x + w * 0.8, baseY - h * 0.45], [x + w, baseY - h * 0.45], [x + w, baseY]], roof),
  ];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
    paths.push(rect(`${name} window ${r}-${c}`, x + w * (0.06 + c * 0.12), baseY - h * (0.5 - r * 0.22), w * 0.075, h * 0.13, 3, window));
  }
  for (let c = 0; c < 2; c++) {
    paths.push(rect(`${name} annex window ${c}`, x + w * (0.62 + c * 0.16), baseY - h * 0.34, w * 0.1, h * 0.16, 3, window));
  }
  paths.push(rect(`${name} door`, x + w * 0.44, baseY - h * 0.26, w * 0.09, h * 0.26, 4, roof));
  return paths;
}
function tower(name: string, x: number, baseY: number, w: number, h: number, wall: string, shade: string, window: string): VectorPath[] {
  const paths: VectorPath[] = [
    rect(`${name} body`, x, baseY - h, w, h, 6, wall),
    rect(`${name} shade`, x + w * 0.68, baseY - h, w * 0.32, h, 6, shade),
    rect(`${name} crown`, x - w * 0.05, baseY - h - 14, w * 1.1, 18, 5, shade),
  ];
  const rows = Math.max(3, Math.floor(h / 74));
  for (let r = 0; r < rows; r++) for (let c = 0; c < 3; c++) {
    paths.push(rect(`${name} window ${r}-${c}`, x + w * (0.14 + c * 0.28), baseY - h + 26 + r * ((h - 60) / rows), w * 0.16, 26, 3, window));
  }
  return paths;
}
function grass(name: string, y: number, color: string, seed: number): VectorPath[] {
  const paths: VectorPath[] = [];
  for (let i = 0; i < 14; i++) {
    const x = 14 + ((i * 83 + seed * 37) % Math.max(60, W - 32));
    const h = 20 + ((i * 29 + seed * 11) % 22);
    paths.push(poly(`${name} tuft ${i}`, [[x - 7, y], [x, y - h], [x + 3, y], [x + 8, y - h * 0.7], [x + 12, y]], color));
  }
  return paths;
}

interface Layer {
  name: string;
  paths: VectorPath[];
  animation: EntranceAnimation;
  delay: number;
  loop?: LoopAnimation;
}
interface TextSpec {
  text: string; x: number; y: number; width: number; height: number;
  fontSize: number; color: string; delay: number;
}
interface Composition { layers: Layer[]; texts: TextSpec[]; background: string }

const L = (name: string, paths: VectorPath[], animation: EntranceAnimation, delay: number, loop?: LoopAnimation): Layer =>
  ({ name, paths, animation, delay, ...(loop ? { loop } : {}) });
const sky = (color: string) => poly('Background sky', [[-240, -240], [W + 240, -240], [W + 240, H + 240], [-240, H + 240]], color);
const groundBand = (name: string, y: number, color: string, curve = 46): VectorPath => {
  const pts: Pt[] = [];
  for (let i = 0; i <= 12; i++) {
    const x = -240 + (i / 12) * (W + 480);
    pts.push([x, y + Math.sin(i * 1.15) * curve * 0.4 + (i % 3) * 7]);
  }
  pts.push([W + 240, H], [-240, H]);
  return poly(name, pts, color);
};

/* ---------------- family compositions ---------------- */

function wordCorporate(): Composition {
  const bg = '#f3e9d2';
  return {
    background: bg,
    texts: [{ text: 'beautiful', x: 24, y: 30.5, width: 56, height: 9, fontSize: 64, color: '#7a4a21', delay: 0.35 }],
    layers: [
      L('Sky and towers', [
        sky(bg),
        ellipse('Sun disc', 478, 128, 58, 58, '#f2c14e'),
        ellipse('Sun halo', 478, 128, 84, 84, '#f7d98a'),
        ...tower('Left tower', -28, 880, 128, 560, '#8fa3b8', '#71869c', '#f7e3ac'),
        ...tower('Right tower', 462, 880, 128, 640, '#7d94ac', '#617a92', '#f7e3ac'),
        ...tower('Mid tower', 392, 880, 92, 430, '#a7b8c8', '#8ba0b4', '#fdf3d0'),
      ], 'fade', 0),
      L('Word plaque', [
        ellipse('Plaque glow', 281, 392, 238, 196, '#f9e7b8'),
        rect('Plaque frame', 66, 238, 430, 308, 26, '#8a5a2b'),
        rect('Plaque face', 88, 260, 386, 264, 18, '#fff8e7'),
        rect('Plaque inner line', 108, 280, 346, 224, 12, 'none', '#d9b36c', 5),
        sparkle('Sparkle one', 128, 300, 26, '#f2c14e'),
        sparkle('Sparkle two', 438, 322, 20, '#f2c14e'),
        sparkle('Sparkle three', 402, 472, 16, '#e8a13a'),
        ...leaf('Plaque leaf', 281, 448, 44, '#4d9161'),
      ], 'zoom-in', 0.12),
      L('Admirers and street', [
        groundBand('Street', 842, '#5d6b7a', 22),
        groundBand('Street shade', 916, '#47535f', 16),
        ...person('Executive one', 128, 952, 300, '#c68863', '#31435c', '#22304a'),
        ...person('Executive two', 281, 968, 330, '#8a5a3b', '#7a3b4f', '#5d2c3c'),
        ...person('Executive three', 432, 952, 300, '#e0aa7e', '#2f5d50', '#21463c'),
        ellipse('Heart one', 196, 640, 17, 15, '#d95f6e'),
        ellipse('Heart two', 368, 616, 14, 12, '#e8838f'),
        ...grass('Street plants', 986, '#3f7d55', 3),
      ], 'slide-up', 0.28),
    ],
  };
}

function cleanWord(): Composition {
  const bg = '#dff2e2';
  return {
    background: bg,
    texts: [{ text: 'CLEAN', x: 10, y: 27, width: 84, height: 15, fontSize: 134, color: '#1e6b45', delay: 0.3 }],
    layers: [
      L('Fresh sky', [
        sky(bg),
        ellipse('Sun disc', 92, 132, 62, 62, '#ffd968'),
        cloud('Cloud one', 400, 140, 1.05, '#ffffff'),
        cloud('Cloud two', 128, 268, 0.8, '#f4fbf2'),
        ...birds('Birds', 330, 238, 1, '#3f7d55'),
        sparkle('Sparkle one', 470, 300, 24, '#f2c14e'),
        sparkle('Sparkle two', 76, 420, 18, '#7fc98f'),
      ], 'fade', 0),
      L('Word leaves', [
        ...leaf('Leaf hero', 281, 592, 118, '#2e9e63'),
        ...leaf('Leaf left', 92, 560, 74, '#3f9e63', -1),
        ...leaf('Leaf right', 472, 548, 82, '#2e7d4f'),
        ...leaf('Leaf top', 452, 330, 46, '#66bb7a'),
        ellipse('Droplet one', 150, 660, 20, 30, '#7fc8e8'),
        ellipse('Droplet two', 420, 676, 16, 24, '#a5dcf2'),
        ellipse('Droplet shine', 143, 648, 6, 10, '#ffffff'),
      ], 'pop', 0.2, 'pulse'),
      L('Meadow', [
        groundBand('Meadow hill', 742, '#8fd0a0', 40),
        groundBand('Meadow front', 856, '#4d9e68', 30),
        ...roundTree('Tree left', 66, 900, 300, '#2e7d4f', '#43a866'),
        ...roundTree('Tree right', 500, 910, 340, '#256b42', '#37975c'),
        ...grass('Meadow grass', 982, '#2e7d4f', 5),
        ellipse('Flower one', 190, 920, 13, 13, '#f6c453'),
        ellipse('Flower two', 330, 948, 11, 11, '#ef8fb0'),
        ellipse('Flower three', 438, 916, 12, 12, '#ffffff'),
      ], 'slide-up', 0.34),
    ],
  };
}

function cleanEnergy(): Composition {
  const bg = '#cfeaf5';
  const turbine = (name: string, cx: number, baseY: number, h: number): VectorPath[] => {
    const hubY = baseY - h;
    const blade = (angle: number): Pt[] => {
      const tip: Pt = [cx + Math.cos(angle) * h * 0.42, hubY + Math.sin(angle) * h * 0.42];
      const side: Pt = [cx + Math.cos(angle + 1.25) * h * 0.07, hubY + Math.sin(angle + 1.25) * h * 0.07];
      return [[cx, hubY], side, tip];
    };
    return [
      poly(`${name} mast`, [[cx - 9, baseY], [cx - 4, hubY], [cx + 4, hubY], [cx + 9, baseY]], '#f4f7f9'),
      poly(`${name} blade one`, blade(-Math.PI / 2), '#ffffff'),
      poly(`${name} blade two`, blade(Math.PI / 6), '#eef4f7'),
      poly(`${name} blade three`, blade(Math.PI * 5 / 6), '#e2edf2'),
      ellipse(`${name} hub`, cx, hubY, 13, 13, '#3f7d9e'),
    ];
  };
  const panel = (name: string, x: number, y: number, w: number): VectorPath[] => {
    const paths = [
      poly(`${name} frame`, [[x, y], [x + w, y - w * 0.16], [x + w, y + w * 0.34], [x, y + w * 0.5]], '#2b5d7d'),
      poly(`${name} cells`, [[x + 8, y + 4], [x + w - 8, y - w * 0.16 + 6], [x + w - 8, y + w * 0.34 - 4], [x + 8, y + w * 0.5 - 6]], '#3f8fc2'),
      poly(`${name} leg`, [[x + w * 0.44, y + w * 0.42], [x + w * 0.56, y + w * 0.4], [x + w * 0.56, y + w * 0.72], [x + w * 0.44, y + w * 0.74]], '#5d6b7a'),
    ];
    for (let i = 1; i < 4; i++) {
      paths.push(line(`${name} grid ${i}`, [[x + (w / 4) * i, y + 2 - i * w * 0.04], [x + (w / 4) * i, y + w * 0.46 - i * w * 0.04]], '#cfeaf5', 4));
    }
    return paths;
  };
  return {
    background: bg, texts: [],
    layers: [
      L('Energy sky', [
        sky(bg),
        ellipse('Sun halo', 281, 196, 128, 128, '#ffe9a8'),
        ellipse('Sun disc', 281, 196, 92, 92, '#ffd968'),
        cloud('Cloud left', 104, 150, 0.85, '#ffffff'),
        cloud('Cloud right', 462, 258, 0.95, '#f2fafd'),
        ...birds('Birds', 120, 300, 0.9, '#3f7d9e'),
      ], 'fade', 0),
      L('Wind turbines', [
        groundBand('Far hill', 640, '#a8d8a8', 44),
        ...turbine('Turbine left', 118, 700, 330),
        ...turbine('Turbine right', 448, 690, 380),
        ...turbine('Turbine mid', 286, 716, 260),
      ], 'slide-up', 0.16),
      L('Solar field', [
        groundBand('Field', 790, '#66b873', 34),
        groundBand('Field front', 902, '#3f9455', 24),
        ...panel('Panel left', 36, 786, 190),
        ...panel('Panel right', 330, 774, 200),
        ...panel('Panel front', 168, 862, 230),
        sparkle('Panel glint', 452, 828, 18, '#ffffff'),
        ...grass('Field grass', 988, '#2e7d4f', 7),
      ], 'slide-up', 0.32),
    ],
  };
}

function cleanTechnology(): Composition {
  const bg = '#1d2b45';
  const circuit = (name: string, pts: Pt[], color: string): VectorPath[] => [
    line(name, pts, color, 7),
    ellipse(`${name} node`, pts[pts.length - 1][0], pts[pts.length - 1][1], 11, 11, color),
  ];
  return {
    background: bg, texts: [],
    layers: [
      L('Circuit sky', [
        sky(bg),
        ...circuit('Circuit one', [[-10, 120], [120, 120], [120, 220], [210, 220]], '#2e5d7d'),
        ...circuit('Circuit two', [[572, 90], [440, 90], [440, 190], [356, 190]], '#2e5d7d'),
        ...circuit('Circuit three', [[-10, 330], [86, 330], [86, 430]], '#27506e'),
        ...circuit('Circuit four', [[572, 360], [478, 360], [478, 470]], '#27506e'),
        ellipse('Star one', 96, 84, 6, 6, '#a5dcf2'),
        ellipse('Star two', 486, 150, 5, 5, '#a5dcf2'),
        ellipse('Star three', 70, 540, 5, 5, '#7fc8e8'),
        ellipse('Star four', 508, 560, 6, 6, '#7fc8e8'),
      ], 'fade', 0),
      L('Chip hero', [
        ellipse('Chip glow', 281, 452, 216, 216, '#27506e'),
        rect('Chip body', 121, 292, 320, 320, 34, '#2e7d9e'),
        rect('Chip shade', 330, 292, 111, 320, 34, '#256b87'),
        rect('Chip core', 196, 367, 170, 170, 24, '#dff2e2'),
        ...leaf('Chip leaf', 281, 452, 62, '#2e9e63'),
        ...[0, 1, 2, 3].flatMap((i) => [
          rect(`Pin top ${i}`, 166 + i * 66, 252, 26, 44, 6, '#f2c14e'),
          rect(`Pin bottom ${i}`, 166 + i * 66, 608, 26, 44, 6, '#f2c14e'),
          rect(`Pin left ${i}`, 81, 337 + i * 66, 44, 26, 6, '#f2c14e'),
          rect(`Pin right ${i}`, 437, 337 + i * 66, 44, 26, 6, '#f2c14e'),
        ]),
      ], 'zoom-in', 0.14),
      L('Tech ground', [
        groundBand('Tech ground', 796, '#16233a', 30),
        ...circuit('Circuit five', [[60, 1000], [60, 880], [180, 880], [180, 820]], '#2e9e8f'),
        ...circuit('Circuit six', [[502, 1000], [502, 866], [388, 866], [388, 806]], '#2e9e8f'),
        rect('Device left', 66, 716, 92, 150, 16, '#31435c'),
        rect('Device left screen', 78, 732, 68, 104, 10, '#a5dcf2'),
        ...leaf('Device leaf', 112, 784, 26, '#2e9e63'),
        rect('Device right', 404, 716, 92, 150, 16, '#31435c'),
        rect('Device right screen', 416, 732, 68, 104, 10, '#dff2e2'),
        sparkle('Device sparkle', 450, 784, 24, '#f2c14e'),
      ], 'slide-up', 0.3),
    ],
  };
}

function cleanTransportation(): Composition {
  const bg = '#d8f0e8';
  return {
    background: bg, texts: [],
    layers: [
      L('Transit sky', [
        sky(bg),
        ellipse('Sun disc', 474, 126, 56, 56, '#ffd968'),
        cloud('Cloud one', 130, 138, 0.95, '#ffffff'),
        cloud('Cloud two', 430, 252, 0.75, '#f2faf5'),
        groundBand('Far hill', 560, '#a8d8b8', 40),
        ...roundTree('Tree far left', 52, 640, 220, '#2e7d4f', '#43a866'),
        ...roundTree('Tree far right', 516, 650, 240, '#256b42', '#37975c'),
      ], 'fade', 0),
      L('Electric bus', [
        rect('Bus body', 56, 470, 450, 252, 44, '#2e9e8f'),
        rect('Bus shade', 392, 470, 114, 252, 44, '#258578'),
        rect('Bus roof pod', 176, 432, 210, 48, 22, '#dff2e2'),
        ...leaf('Bus leaf', 281, 456, 26, '#2e9e63'),
        rect('Bus windshield', 392, 506, 88, 96, 18, '#cfeaf5'),
        ...[0, 1, 2].map((i) => rect(`Bus window ${i}`, 84 + i * 96, 506, 78, 84, 14, '#cfeaf5')),
        rect('Bus stripe', 56, 626, 450, 26, 8, '#f2c14e'),
        ellipse('Bus wheel back', 150, 728, 52, 52, '#26313d'),
        ellipse('Bus wheel front', 414, 728, 52, 52, '#26313d'),
        ellipse('Bus hub back', 150, 728, 22, 22, '#d8e2ea'),
        ellipse('Bus hub front', 414, 728, 22, 22, '#d8e2ea'),
        ellipse('Bus light', 492, 640, 14, 14, '#ffe9a8'),
      ], 'slide-left', 0.16),
      L('Road and charging', [
        groundBand('Road', 776, '#47535f', 18),
        ...[0, 1, 2, 3].map((i) => rect(`Road dash ${i}`, 24 + i * 140, 872, 82, 16, 8, '#f7e3ac')),
        groundBand('Verge', 940, '#3f9455', 18),
        rect('Charger post', 462, 760, 40, 150, 12, '#31435c'),
        rect('Charger screen', 470, 776, 24, 40, 6, '#a5dcf2'),
        poly('Charger bolt', [[486, 826], [472, 862], [482, 862], [476, 890], [496, 852], [485, 852]], '#ffd968'),
        ...grass('Verge grass', 990, '#2e7d4f', 9),
        ...leaf('Road leaf', 84, 838, 30, '#66bb7a', -1),
      ], 'slide-up', 0.3),
    ],
  };
}

function cleanFuture(): Composition {
  const bg = '#fdeeda';
  return {
    background: bg, texts: [],
    layers: [
      L('Future sky', [
        sky(bg),
        ellipse('Sun halo', 281, 284, 158, 158, '#ffe3ae'),
        ellipse('Sun disc', 281, 284, 108, 108, '#ffb84d'),
        cloud('Cloud left', 96, 170, 0.85, '#ffffff'),
        cloud('Cloud right', 468, 210, 0.9, '#fff6e8'),
        ...birds('Birds', 180, 120, 0.9, '#b06a3b'),
      ], 'fade', 0),
      L('Green city', [
        ...tower('City left', 8, 860, 104, 430, '#7fb3a3', '#64917f', '#fdf3d0'),
        ...tower('City right', 450, 860, 104, 500, '#6ea892', '#55806c', '#fdf3d0'),
        ...tower('City mid left', 118, 860, 88, 320, '#9cc8b4', '#7ba892', '#ffffff'),
        ...tower('City mid right', 356, 860, 88, 360, '#8fbfab', '#6f9c86', '#ffffff'),
        ...roundTree('Rooftop tree left', 60, 452, 150, '#2e7d4f', '#43a866'),
        ...roundTree('Rooftop tree right', 502, 382, 170, '#256b42', '#37975c'),
      ], 'slide-up', 0.18),
      L('Future park', [
        groundBand('Park', 836, '#66b873', 32),
        groundBand('Park front', 930, '#3f9455', 22),
        poly('Park path', [[238, 1000], [268, 852], [300, 852], [336, 1000]], '#f3e2bb'),
        ...roundTree('Park tree left', 92, 962, 300, '#2e7d4f', '#43a866'),
        ...roundTree('Park tree right', 474, 962, 320, '#256b42', '#37975c'),
        ...person('Future person', 281, 978, 300, '#c68863', '#e8834f', '#c96a38'),
        ...grass('Park grass', 990, '#2e7d4f', 11),
      ], 'slide-up', 0.32),
    ],
  };
}

function productWord(): Composition {
  const bg = '#fdf0dc';
  return {
    background: bg,
    texts: [
      { text: 'CLEAN', x: 47, y: 33, width: 50, height: 10, fontSize: 76, color: '#1e6b45', delay: 0.38 },
      { text: 'clean', x: 15.5, y: 55, width: 26, height: 7, fontSize: 44, color: '#ffffff', delay: 0.3 },
    ],
    layers: [
      L('Studio backdrop', [
        sky(bg),
        ellipse('Backdrop disc', 281, 470, 252, 300, '#fbe3ba'),
        sparkle('Sparkle one', 84, 180, 22, '#f2c14e'),
        sparkle('Sparkle two', 486, 240, 18, '#e8a13a'),
        sparkle('Sparkle three', 452, 120, 14, '#f2c14e'),
      ], 'fade', 0),
      L('Product bottle', [
        rect('Bottle cap', 128, 252, 96, 64, 14, '#2e7d4f'),
        rect('Bottle neck', 142, 312, 68, 44, 10, '#7fc98f'),
        blob('Bottle body', [
          [96, 820], [92, 470], [118, 378], [168, 348], [196, 348], [240, 392],
          [256, 470], [252, 820], [200, 848], [140, 848],
        ], '#43a866'),
        blob('Bottle shade', [
          [206, 820], [208, 420], [240, 392], [256, 470], [252, 820], [200, 848],
        ], '#37975c'),
        rect('Bottle label', 104, 500, 140, 190, 18, '#1e6b45'),
        ...leaf('Label leaf', 174, 646, 34, '#a8e6b8'),
        ellipse('Bottle shine', 128, 452, 13, 66, '#c9f0d2'),
      ], 'slide-up', 0.14),
      L('Word tag and shelf', [
        poly('Tag string', [[252, 360], [330, 300], [338, 312], [262, 376]], '#b06a3b'),
        rect('Word tag', 262, 268, 268, 210, 30, '#ffffff', '#d9b36c', 6),
        ...leaf('Tag leaf', 396, 428, 36, '#2e9e63'),
        groundBand('Shelf', 842, '#b06a3b', 16),
        groundBand('Shelf front', 922, '#8a5228', 14),
        ...leaf('Shelf leaf left', 66, 916, 40, '#3f9e63', -1),
        ...leaf('Shelf leaf right', 500, 922, 44, '#2e7d4f'),
        ellipse('Shelf fruit', 452, 876, 30, 30, '#f2c14e'),
        ellipse('Shelf fruit two', 110, 884, 24, 24, '#e8834f'),
      ], 'pop', 0.3),
    ],
  };
}

function advertisementGreen(): Composition {
  const bg = '#e8f3e4';
  return {
    background: bg,
    texts: [{ text: 'CLEAN', x: 22, y: 25, width: 58, height: 10, fontSize: 84, color: '#ffffff', delay: 0.34 }],
    layers: [
      L('Ad backdrop', [
        sky(bg),
        ellipse('Backdrop disc', 281, 420, 258, 300, '#d2e8c8'),
        cloud('Cloud left', 92, 128, 0.8, '#ffffff'),
        cloud('Cloud right', 472, 168, 0.85, '#ffffff'),
      ], 'fade', 0),
      L('Billboard being painted', [
        rect('Billboard post left', 128, 640, 34, 260, 8, '#5d6b7a'),
        rect('Billboard post right', 400, 640, 34, 260, 8, '#5d6b7a'),
        rect('Billboard frame', 36, 196, 490, 452, 24, '#31435c'),
        rect('Billboard grey half', 58, 218, 446, 408, 16, '#9aa7b4'),
        blob('Green paint sweep', [
          [58, 218], [330, 218], [300, 330], [368, 430], [292, 540], [340, 626], [58, 626],
        ], '#2e9e63'),
        blob('Paint drip one', [[330, 560], [352, 560], [348, 648], [336, 648]], '#2e9e63'),
        blob('Paint drip two', [[262, 580], [280, 580], [278, 640], [266, 640]], '#43a866'),
        ...leaf('Billboard leaf', 196, 452, 66, '#dff2e2'),
        ellipse('Billboard sun', 440, 300, 40, 40, '#c8d2dc'),
        poly('Billboard factory silhouette', [
          [388, 626], [388, 520], [420, 520], [420, 470], [446, 470], [446, 520], [488, 520], [488, 626],
        ], '#71869c'),
      ], 'zoom-in', 0.14),
      L('Painter and ground', [
        groundBand('Ground', 884, '#7a9e6e', 24),
        groundBand('Ground front', 950, '#55784c', 16),
        rect('Paint bucket', 356, 820, 104, 104, 14, '#31435c'),
        ellipse('Paint bucket surface', 408, 824, 52, 16, '#2e9e63'),
        blob('Bucket drip', [[386, 838], [404, 838], [400, 896], [390, 896]], '#2e9e63'),
        ...person('Painter', 150, 972, 330, '#8a5a3b', '#2e7d9e', '#256b87'),
        line('Roller handle', [[196, 760], [292, 612]], '#8a5a2b', 13),
        rect('Roller', 262, 556, 96, 44, 20, '#2e9e63'),
        rect('Roller shade', 262, 580, 96, 20, 10, '#25854f'),
        ...grass('Ground grass', 990, '#3f7d55', 13),
      ], 'slide-up', 0.3),
    ],
  };
}

function mountains(): Composition {
  const bg = '#bfe0f2';
  const peak = (name: string, cx: number, topY: number, baseY: number, halfW: number, fill: string, shade: string): VectorPath[] => [
    poly(`${name} body`, [[cx - halfW, baseY], [cx, topY], [cx + halfW, baseY]], fill),
    poly(`${name} shade`, [[cx, topY], [cx + halfW, baseY], [cx + halfW * 0.18, baseY]], shade),
    poly(`${name} snowcap`, [
      [cx - halfW * 0.24, topY + (baseY - topY) * 0.24], [cx, topY],
      [cx + halfW * 0.24, topY + (baseY - topY) * 0.24],
      [cx + halfW * 0.1, topY + (baseY - topY) * 0.17],
      [cx, topY + (baseY - topY) * 0.28],
      [cx - halfW * 0.1, topY + (baseY - topY) * 0.16],
    ], '#ffffff'),
  ];
  return {
    background: bg, texts: [],
    layers: [
      L('Mountain sky', [
        sky(bg),
        ellipse('Sun disc', 96, 132, 58, 58, '#ffd968'),
        cloud('Cloud one', 392, 140, 1, '#ffffff'),
        cloud('Cloud two', 140, 262, 0.8, '#eef7fc'),
        ...birds('Birds', 300, 232, 1, '#3f6b8f'),
      ], 'fade', 0),
      L('Peaks', [
        ...peak('Far peak left', 70, 300, 760, 230, '#7fa8c8', '#6490b4'),
        ...peak('Far peak right', 500, 262, 760, 240, '#729cbc', '#5a84a6'),
        ...peak('Hero peak', 281, 176, 800, 300, '#4f7fa8', '#3d688c'),
      ], 'slide-up', 0.14),
      L('Pine valley', [
        groundBand('Valley', 748, '#4d9e68', 36),
        blob('River', [
          [248, 1000], [262, 900], [238, 822], [272, 760], [306, 760], [292, 836], [322, 918], [330, 1000],
        ], '#7fc8e8'),
        ...pine('Pine left one', 62, 900, 300, '#1e5c3a', '#2e7d4f'),
        ...pine('Pine left two', 150, 944, 240, '#256b42', '#37975c'),
        ...pine('Pine right one', 502, 906, 320, '#1e5c3a', '#2e7d4f'),
        ...pine('Pine right two', 414, 952, 230, '#256b42', '#37975c'),
        groundBand('Valley front', 946, '#2e7d4f', 18),
        ...grass('Valley grass', 990, '#1e5c3a', 15),
      ], 'slide-up', 0.3),
    ],
  };
}

function industrial(): Composition {
  const bg = '#d8dde2';
  return {
    background: bg, texts: [],
    layers: [
      L('Industrial sky', [
        sky(bg),
        ellipse('Pale sun', 472, 128, 54, 54, '#e8d9a8'),
        cloud('Grey cloud one', 140, 150, 1, '#b8c2cc'),
        cloud('Grey cloud two', 420, 268, 0.9, '#aab6c2'),
      ], 'fade', 0),
      L('Factory and smoke', [
        ...smoke('Smoke tall', 96, 236, 1.05, '#8d99a6'),
        ...smoke('Smoke short', 196, 306, 0.8, '#9fabba'),
        ...factory('Factory', 26, 856, 510, 470, '#8d99a6', '#5d6b7a', '#71869c', '#f7e3ac'),
      ], 'slide-up', 0.16),
      L('Industrial ground', [
        groundBand('Yard', 852, '#6e7a86', 20),
        groundBand('Yard front', 938, '#525e6a', 16),
        rect('Crate one', 52, 852, 86, 86, 8, '#a87c50'),
        rect('Crate two', 128, 878, 66, 66, 8, '#8a6540'),
        rect('Barrel one', 430, 846, 58, 96, 14, '#7a4a3a'),
        rect('Barrel two', 492, 862, 52, 82, 14, '#8f5747'),
        line('Yard crack one', [[210, 972], [268, 948], [318, 970]], '#3d4752', 6),
        line('Yard crack two', [[268, 948], [282, 922]], '#3d4752', 5),
      ], 'slide-up', 0.3),
    ],
  };
}

function guardianNature(): Composition {
  const bg = '#dff2e2';
  return {
    background: bg, texts: [],
    layers: [
      L('Guardian sky', [
        sky(bg),
        ellipse('Sun disc', 474, 126, 56, 56, '#ffd968'),
        cloud('Cloud one', 124, 140, 0.95, '#ffffff'),
        cloud('Cloud two', 438, 262, 0.8, '#f2faf2'),
        ...birds('Birds', 150, 268, 1, '#2e7d4f'),
      ], 'fade', 0),
      L('Guardian tree', [
        ellipse('Canopy shade', 300, 356, 226, 196, '#256b42'),
        ellipse('Canopy', 262, 322, 218, 188, '#2e9e63'),
        ellipse('Canopy light', 176, 252, 128, 102, '#43b873'),
        ellipse('Canopy light two', 384, 268, 104, 86, '#37975c'),
        poly('Trunk', [[246, 880], [262, 520], [300, 520], [322, 880]], '#6b4a35'),
        poly('Trunk shade', [[288, 880], [292, 520], [300, 520], [322, 880]], '#553a29'),
        line('Branch left', [[272, 560], [176, 452]], '#6b4a35', 26),
        line('Branch right', [[296, 548], [398, 446]], '#6b4a35', 24),
        ellipse('Fruit one', 168, 368, 17, 17, '#f2c14e'),
        ellipse('Fruit two', 352, 318, 15, 15, '#f2c14e'),
        ellipse('Fruit three', 268, 428, 14, 14, '#e8834f'),
        ellipse('Fruit four', 438, 404, 13, 13, '#f2c14e'),
        ...leaf('Canopy leaf', 120, 470, 40, '#66bb7a', -1),
      ], 'zoom-in', 0.14, 'pulse'),
      L('Sheltered ground', [
        groundBand('Meadow', 848, '#66b873', 30),
        groundBand('Meadow front', 936, '#3f9455', 20),
        ...factory('Sheltered factory', 330, 946, 216, 190, '#a8b8a0', '#7d9474', '#93a88c', '#fdf3d0'),
        ...person('Guardian figure', 132, 972, 330, '#c68863', '#2e7d4f', '#1e5c3a'),
        ellipse('Deer body', 258, 884, 54, 36, '#b07a4f'),
        ellipse('Deer head', 312, 832, 24, 29, '#c08a5c'),
        line('Deer antler', [[300, 832], [288, 800]], '#8a6540', 6),
        line('Deer antler two', [[312, 832], [324, 802]], '#8a6540', 6),
        rect('Deer leg one', 232, 916, 10, 44, 4, '#8a6540'),
        rect('Deer leg two', 282, 916, 10, 44, 4, '#8a6540'),
        ...grass('Meadow grass', 990, '#2e7d4f', 17),
        ellipse('Flower one', 96, 940, 12, 12, '#ef8fb0'),
        ellipse('Flower two', 330, 962, 11, 11, '#f6c453'),
      ], 'slide-up', 0.3),
    ],
  };
}

function question(): Composition {
  const bg = '#f3e9f7';
  return {
    background: bg,
    texts: [{ text: '?', x: 38, y: 12, width: 30, height: 26, fontSize: 230, color: '#7a4a9e', delay: 0.3 }],
    layers: [
      L('Question sky', [
        sky(bg),
        ellipse('Backdrop disc', 281, 330, 232, 232, '#e6d4f2'),
        sparkle('Sparkle one', 84, 170, 20, '#b48fd6'),
        sparkle('Sparkle two', 484, 220, 16, '#b48fd6'),
        sparkle('Sparkle three', 452, 470, 14, '#c9a8e0'),
        ellipse('Thought dot one', 196, 560, 16, 16, '#c9a8e0'),
        ellipse('Thought dot two', 232, 512, 22, 22, '#b48fd6'),
      ], 'fade', 0),
      L('Thinker', [
        groundBand('Ground', 862, '#8f7ab0', 26),
        groundBand('Ground front', 942, '#6f5a8f', 18),
        ...person('Thinker', 281, 966, 430, '#c68863', '#4a3a6e', '#382c54'),
        line('Thinker arm', [[330, 700], [386, 612]], '#c68863', 30),
        ellipse('Thinker hand', 390, 606, 24, 24, '#c68863'),
        ...roundTree('Tree left', 64, 930, 300, '#5d4a7d', '#7a639e'),
        ...roundTree('Tree right', 500, 930, 300, '#4a3a6e', '#68528c'),
        ...grass('Ground grass', 990, '#4a3a6e', 19),
      ], 'slide-up', 0.22),
    ],
  };
}

function cleanWhere(): Composition {
  const bg = '#e6ddcf';
  return {
    background: bg,
    texts: [{ text: 'CLEAN WHERE?', x: 8, y: 7, width: 88, height: 10, fontSize: 72, color: '#5d4632', delay: 0.36 }],
    layers: [
      L('Hazy sky', [
        sky(bg),
        ellipse('Hazy sun', 92, 210, 52, 52, '#e0c48f'),
        cloud('Haze cloud one', 380, 220, 1, '#c9bca6'),
        cloud('Haze cloud two', 150, 330, 0.85, '#d4c7ae'),
      ], 'fade', 0),
      L('Factory behind', [
        ...smoke('Smoke tall', 110, 420, 0.95, '#9a8f7d'),
        ...smoke('Smoke short', 212, 478, 0.72, '#aa9f8a'),
        ...factory('Factory', 36, 848, 490, 400, '#9a8f7d', '#6e6250', '#857a66', '#e8d9a8'),
      ], 'slide-up', 0.14),
      L('Cracked ground and search', [
        groundBand('Dry ground', 844, '#c2a878', 20),
        groundBand('Dry front', 936, '#a8895c', 16),
        line('Crack one', [[40, 952], [140, 922], [220, 950], [300, 924]], '#7a5f3a', 7),
        line('Crack two', [[140, 922], [164, 886]], '#7a5f3a', 6),
        line('Crack three', [[330, 968], [420, 938], [510, 964]], '#7a5f3a', 7),
        line('Crack four', [[420, 938], [438, 902]], '#7a5f3a', 6),
        ellipse('Magnifier glass', 404, 716, 96, 96, '#dff2f7'),
        ellipse('Magnifier rim', 404, 716, 96, 96, 'none', '#5d4632', 17),
        line('Magnifier handle', [[472, 786], [540, 876]], '#5d4632', 30),
        ...leaf('Wilted leaf', 404, 722, 44, '#8a9e5c'),
        ellipse('Glass shine', 366, 676, 26, 14, '#ffffff'),
        poly('Dry tuft one', [[84, 916], [96, 862], [104, 916], [118, 874], [126, 916]], '#9e8a54'),
        poly('Dry tuft two', [[238, 932], [250, 884], [258, 932], [270, 894], [278, 932]], '#9e8a54'),
      ], 'slide-up', 0.3),
    ],
  };
}

function landscape(seed: number): Composition {
  const palettes = [
    { bg: '#cfeaf5', hill: '#a8d8a8', front: '#4d9e68', tree: '#2e7d4f', treeLight: '#43a866' },
    { bg: '#fdeeda', hill: '#c8d8a0', front: '#7aa85c', tree: '#4a7d3a', treeLight: '#639c4c' },
    { bg: '#d8f0e8', hill: '#9fd0c0', front: '#3f9484', tree: '#256b5c', treeLight: '#37977f' },
  ];
  const p = palettes[seed % palettes.length];
  return {
    background: p.bg, texts: [],
    layers: [
      L('Landscape sky', [
        sky(p.bg),
        ellipse('Sun disc', seed % 2 ? 92 : 470, 138, 60, 60, '#ffd968'),
        cloud('Cloud one', 160, 170, 0.95, '#ffffff'),
        cloud('Cloud two', 430, 272, 0.8, '#f4fbf2'),
        ...birds('Birds', 230, 250, 1, p.tree),
      ], 'fade', 0),
      L('Hills and river', [
        groundBand('Far hill', 540, p.hill, 48),
        blob('River', [[252, 1000], [266, 884], [240, 770], [274, 668], [308, 668], [294, 782], [324, 902], [332, 1000]], '#7fc8e8'),
        ...roundTree('Tree left', 84, 760, 330, p.tree, p.treeLight),
        ...roundTree('Tree right', 482, 770, 360, p.tree, p.treeLight),
        ...pine('Pine mid', 386, 720, 240, p.tree, p.treeLight),
      ], 'slide-up', 0.16),
      L('Meadow front', [
        groundBand('Meadow', 836, p.front, 30),
        ...person('Figure', seed % 2 ? 150 : 412, 962, 260, '#c68863', '#e8834f', '#c96a38'),
        ...grass('Meadow grass', 990, p.tree, seed),
        ellipse('Flower one', 210, 932, 12, 12, '#f6c453'),
        ellipse('Flower two', 356, 956, 11, 11, '#ef8fb0'),
      ], 'slide-up', 0.3),
    ],
  };
}

function city(seed: number): Composition {
  const base = cleanFuture();
  if (seed % 2 === 0) return base;
  return {
    ...base,
    background: '#dfe9f5',
    layers: base.layers.map((layer, i) => i === 0
      ? L(layer.name, [sky('#dfe9f5'), ...layer.paths.slice(1)], layer.animation, layer.delay)
      : layer),
  };
}

function editorial(seed: number): Composition {
  // Seeded editorial landscape: palette + hero side vary per sentence so
  // consecutive unmatched sentences never repeat the same frame.
  const palettes = [
    { bg: '#f3e9d2', disc: '#f7d98a', hill: '#c8b88a', front: '#8a7a52', accent: '#b06a3b' },
    { bg: '#e2ecf7', disc: '#bcd6ee', hill: '#93b4d4', front: '#4f7fa8', accent: '#2e5d7d' },
    { bg: '#f7e2e8', disc: '#f2c4d2', hill: '#d89ab0', front: '#a85c78', accent: '#7d3a54' },
    { bg: '#e4f2e2', disc: '#bfe3b8', hill: '#93c48c', front: '#4d8a52', accent: '#2e6b3a' },
  ];
  const p = palettes[seed % palettes.length];
  const flip = seed % 2 === 1;
  return {
    background: p.bg, texts: [],
    layers: [
      L('Editorial sky', [
        sky(p.bg),
        ellipse('Disc', flip ? 120 : 442, 240, 110, 110, p.disc),
        cloud('Cloud one', flip ? 420 : 140, 160, 0.9, '#ffffff'),
        ...birds('Birds', flip ? 90 : 320, 300, 1, p.accent),
        sparkle('Sparkle', flip ? 470 : 92, 420, 20, p.accent),
      ], 'fade', 0),
      L('Editorial hills', [
        groundBand('Far hill', 580, p.hill, 52),
        ...roundTree('Tree hero', flip ? 448 : 114, 860, 420, p.front, p.hill),
        ...pine('Pine', flip ? 96 : 466, 840, 300, p.front, p.hill),
      ], 'slide-up', 0.16),
      L('Editorial front', [
        groundBand('Front', 850, p.front, 30),
        poly('Path', [[244, 1000], [270, 862], [300, 862], [330, 1000]], '#f7efdc'),
        ...person('Figure', 281, 968, 280, '#c68863', p.accent, p.front),
        ...grass('Front grass', 990, p.front, seed),
      ], 'slide-up', 0.3),
    ],
  };
}

const BUILDERS: Record<SentenceIllustrationFamily, (seed: number) => Composition> = {
  'word-corporate': () => wordCorporate(),
  'clean-word': () => cleanWord(),
  'clean-energy': () => cleanEnergy(),
  'clean-technology': () => cleanTechnology(),
  'clean-transportation': () => cleanTransportation(),
  'clean-future': () => cleanFuture(),
  'product-word': () => productWord(),
  'advertisement-green': () => advertisementGreen(),
  'mountains': () => mountains(),
  'industrial': () => industrial(),
  'guardian-nature': () => guardianNature(),
  'question': () => question(),
  'clean-where': () => cleanWhere(),
  'landscape': landscape,
  'city': city,
  'editorial': editorial,
};


/* ---- landscape (16:9) compositions: wide 1000x562 design space ---- */

function turbineL(name: string, cx: number, baseY: number, h: number): VectorPath[] {
  const hubY = baseY - h;
  const blade = (angle: number): Pt[] => [
    [cx, hubY],
    [cx + Math.cos(angle + 1.25) * h * 0.07, hubY + Math.sin(angle + 1.25) * h * 0.07],
    [cx + Math.cos(angle) * h * 0.44, hubY + Math.sin(angle) * h * 0.44],
  ];
  return [
    poly(`${name} mast`, [[cx - 8, baseY], [cx - 3, hubY], [cx + 3, hubY], [cx + 8, baseY]], '#f4f7f9'),
    poly(`${name} blade one`, blade(-Math.PI / 2), '#ffffff'),
    poly(`${name} blade two`, blade(Math.PI / 6), '#eef4f7'),
    poly(`${name} blade three`, blade(Math.PI * 5 / 6), '#e2edf2'),
    ellipse(`${name} hub`, cx, hubY, 11, 11, '#3f7d9e'),
  ];
}
function panelL(name: string, x: number, y: number, w: number): VectorPath[] {
  const paths = [
    poly(`${name} frame`, [[x, y], [x + w, y - w * 0.13], [x + w, y + w * 0.3], [x, y + w * 0.43]], '#2b5d7d'),
    poly(`${name} cells`, [[x + 8, y + 3], [x + w - 8, y - w * 0.13 + 5], [x + w - 8, y + w * 0.3 - 4], [x + 8, y + w * 0.43 - 5]], '#3f8fc2'),
    poly(`${name} leg`, [[x + w * 0.44, y + w * 0.36], [x + w * 0.56, y + w * 0.34], [x + w * 0.56, y + w * 0.6], [x + w * 0.44, y + w * 0.62]], '#5d6b7a'),
  ];
  for (let i = 1; i < 4; i++) {
    paths.push(line(`${name} grid ${i}`, [[x + (w / 4) * i, y], [x + (w / 4) * i, y + w * 0.4 - i * w * 0.03]], '#cfeaf5', 4));
  }
  return paths;
}
function peakL(name: string, cx: number, topY: number, baseY: number, halfW: number, fill: string, shade: string): VectorPath[] {
  return [
    poly(`${name} body`, [[cx - halfW, baseY], [cx, topY], [cx + halfW, baseY]], fill),
    poly(`${name} shade`, [[cx, topY], [cx + halfW, baseY], [cx + halfW * 0.18, baseY]], shade),
    poly(`${name} snowcap`, [
      [cx - halfW * 0.22, topY + (baseY - topY) * 0.22], [cx, topY],
      [cx + halfW * 0.22, topY + (baseY - topY) * 0.22],
      [cx + halfW * 0.09, topY + (baseY - topY) * 0.15],
      [cx, topY + (baseY - topY) * 0.26],
      [cx - halfW * 0.09, topY + (baseY - topY) * 0.14],
    ], '#ffffff'),
  ];
}

function wordCorporateL(): Composition {
  const bg = '#f3e9d2';
  return {
    background: bg,
    texts: [{ text: 'beautiful', x: 37.5, y: 24, width: 30, height: 13, fontSize: 72, color: '#7a4a21', delay: 0.35 }],
    layers: [
      L('Sky and towers', [
        sky(bg),
        ellipse('Sun halo', 884, 84, 76, 76, '#f7d98a'),
        ellipse('Sun disc', 884, 84, 54, 54, '#f2c14e'),
        ...tower('Left tower', 6, 520, 132, 440, '#8fa3b8', '#71869c', '#f7e3ac'),
        ...tower('Left mid tower', 146, 520, 96, 320, '#a7b8c8', '#8ba0b4', '#fdf3d0'),
        ...tower('Right tower', 862, 520, 132, 470, '#7d94ac', '#617a92', '#f7e3ac'),
        ...tower('Right mid tower', 758, 520, 96, 350, '#9db2c4', '#7f97ac', '#fdf3d0'),
      ], 'fade', 0),
      L('Word plaque', [
        ellipse('Plaque glow', 500, 226, 252, 176, '#f9e7b8'),
        rect('Plaque frame', 288, 66, 424, 292, 26, '#8a5a2b'),
        rect('Plaque face', 310, 88, 380, 248, 18, '#fff8e7'),
        rect('Plaque inner line', 330, 108, 340, 208, 12, 'none', '#d9b36c', 5),
        sparkle('Sparkle one', 356, 138, 24, '#f2c14e'),
        sparkle('Sparkle two', 650, 152, 19, '#f2c14e'),
        ...leaf('Plaque leaf', 500, 272, 42, '#4d9161'),
      ], 'zoom-in', 0.12),
      L('Admirers and street', [
        groundBand('Street', 478, '#5d6b7a', 20),
        groundBand('Street shade', 526, '#47535f', 14),
        ...person('Executive one', 330, 548, 190, '#c68863', '#31435c', '#22304a'),
        ...person('Executive two', 500, 556, 210, '#8a5a3b', '#7a3b4f', '#5d2c3c'),
        ...person('Executive three', 668, 548, 190, '#e0aa7e', '#2f5d50', '#21463c'),
        ellipse('Heart one', 414, 386, 15, 13, '#d95f6e'),
        ellipse('Heart two', 588, 372, 13, 11, '#e8838f'),
      ], 'slide-up', 0.28),
    ],
  };
}

function cleanWordL(): Composition {
  const bg = '#dff2e2';
  return {
    background: bg,
    texts: [{ text: 'CLEAN', x: 30, y: 20, width: 44, height: 24, fontSize: 150, color: '#1e6b45', delay: 0.3 }],
    layers: [
      L('Fresh sky', [
        sky(bg),
        ellipse('Sun disc', 104, 92, 56, 56, '#ffd968'),
        cloud('Cloud one', 806, 96, 1.05, '#ffffff'),
        cloud('Cloud two', 238, 84, 0.8, '#f4fbf2'),
        ...birds('Birds', 120, 210, 1, '#3f7d55'),
        sparkle('Sparkle one', 902, 210, 22, '#f2c14e'),
        sparkle('Sparkle two', 96, 250, 17, '#7fc98f'),
      ], 'fade', 0),
      L('Word leaves', [
        ...leaf('Leaf hero', 500, 386, 84, '#2e9e63'),
        ...leaf('Leaf left', 238, 330, 62, '#3f9e63', -1),
        ...leaf('Leaf right', 762, 322, 68, '#2e7d4f'),
        ellipse('Droplet one', 372, 420, 17, 26, '#7fc8e8'),
        ellipse('Droplet two', 632, 428, 14, 21, '#a5dcf2'),
        ellipse('Droplet shine', 366, 410, 5, 9, '#ffffff'),
      ], 'pop', 0.2, 'pulse'),
      L('Meadow', [
        groundBand('Meadow hill', 452, '#8fd0a0', 34),
        groundBand('Meadow front', 512, '#4d9e68', 24),
        ...roundTree('Tree left', 78, 540, 280, '#2e7d4f', '#43a866'),
        ...roundTree('Tree right', 928, 546, 310, '#256b42', '#37975c'),
        ...grass('Meadow grass', 556, '#2e7d4f', 5),
        ellipse('Flower one', 300, 522, 12, 12, '#f6c453'),
        ellipse('Flower two', 690, 536, 11, 11, '#ef8fb0'),
      ], 'slide-up', 0.34),
    ],
  };
}

function cleanEnergyL(): Composition {
  const bg = '#cfeaf5';
  return {
    background: bg, texts: [],
    layers: [
      L('Energy sky', [
        sky(bg),
        ellipse('Sun halo', 500, 128, 112, 112, '#ffe9a8'),
        ellipse('Sun disc', 500, 128, 80, 80, '#ffd968'),
        cloud('Cloud left', 150, 96, 0.9, '#ffffff'),
        cloud('Cloud right', 856, 140, 0.95, '#f2fafd'),
        ...birds('Birds', 250, 190, 0.9, '#3f7d9e'),
      ], 'fade', 0),
      L('Wind turbines', [
        groundBand('Far hill', 392, '#a8d8a8', 38),
        ...turbineL('Turbine left', 196, 452, 300),
        ...turbineL('Turbine right', 808, 452, 330),
        ...turbineL('Turbine mid', 500, 466, 240),
      ], 'slide-up', 0.16),
      L('Solar field', [
        groundBand('Field', 470, '#66b873', 28),
        groundBand('Field front', 528, '#3f9455', 20),
        ...panelL('Panel left', 52, 448, 240),
        ...panelL('Panel mid', 380, 462, 240),
        ...panelL('Panel right', 706, 448, 240),
        sparkle('Panel glint', 884, 466, 17, '#ffffff'),
        ...grass('Field grass', 558, '#2e7d4f', 7),
      ], 'slide-up', 0.32),
    ],
  };
}

function cleanTechnologyL(): Composition {
  const bg = '#1d2b45';
  const circuit = (name: string, pts: Pt[], color: string): VectorPath[] => [
    line(name, pts, color, 7),
    ellipse(`${name} node`, pts[pts.length - 1][0], pts[pts.length - 1][1], 11, 11, color),
  ];
  return {
    background: bg, texts: [],
    layers: [
      L('Circuit sky', [
        sky(bg),
        ...circuit('Circuit one', [[-10, 84], [180, 84], [180, 160], [300, 160]], '#2e5d7d'),
        ...circuit('Circuit two', [[1010, 70], [820, 70], [820, 150], [706, 150]], '#2e5d7d'),
        ...circuit('Circuit three', [[-10, 300], [130, 300], [130, 400]], '#27506e'),
        ...circuit('Circuit four', [[1010, 320], [872, 320], [872, 420]], '#27506e'),
        ellipse('Star one', 110, 60, 6, 6, '#a5dcf2'),
        ellipse('Star two', 906, 110, 5, 5, '#a5dcf2'),
        ellipse('Star three', 70, 470, 5, 5, '#7fc8e8'),
        ellipse('Star four', 940, 480, 6, 6, '#7fc8e8'),
      ], 'fade', 0),
      L('Chip hero', [
        ellipse('Chip glow', 500, 278, 196, 196, '#27506e'),
        rect('Chip body', 372, 150, 256, 256, 32, '#2e7d9e'),
        rect('Chip shade', 540, 150, 88, 256, 32, '#256b87'),
        rect('Chip core', 434, 212, 132, 132, 22, '#dff2e2'),
        ...leaf('Chip leaf', 500, 278, 50, '#2e9e63'),
        ...[0, 1, 2, 3].flatMap((i) => [
          rect(`Pin top ${i}`, 404 + i * 56, 114, 24, 40, 6, '#f2c14e'),
          rect(`Pin bottom ${i}`, 404 + i * 56, 402, 24, 40, 6, '#f2c14e'),
          rect(`Pin left ${i}`, 336, 182 + i * 56, 40, 24, 6, '#f2c14e'),
          rect(`Pin right ${i}`, 624, 182 + i * 56, 40, 24, 6, '#f2c14e'),
        ]),
      ], 'zoom-in', 0.14),
      L('Tech ground', [
        groundBand('Tech ground', 492, '#16233a', 24),
        ...circuit('Circuit five', [[120, 562], [120, 506], [300, 506]], '#2e9e8f'),
        ...circuit('Circuit six', [[880, 562], [880, 506], [706, 506]], '#2e9e8f'),
        rect('Device left', 168, 330, 96, 158, 16, '#31435c'),
        rect('Device left screen', 181, 347, 70, 110, 10, '#a5dcf2'),
        ...leaf('Device leaf', 216, 402, 27, '#2e9e63'),
        rect('Device right', 736, 330, 96, 158, 16, '#31435c'),
        rect('Device right screen', 749, 347, 70, 110, 10, '#dff2e2'),
        sparkle('Device sparkle', 784, 402, 24, '#f2c14e'),
      ], 'slide-up', 0.3),
    ],
  };
}

function cleanTransportationL(): Composition {
  const bg = '#d8f0e8';
  return {
    background: bg, texts: [],
    layers: [
      L('Transit sky', [
        sky(bg),
        ellipse('Sun disc', 896, 88, 52, 52, '#ffd968'),
        cloud('Cloud one', 168, 92, 0.95, '#ffffff'),
        cloud('Cloud two', 700, 150, 0.75, '#f2faf5'),
        groundBand('Far hill', 356, '#a8d8b8', 34),
        ...roundTree('Tree far left', 64, 430, 240, '#2e7d4f', '#43a866'),
        ...roundTree('Tree far right', 942, 436, 260, '#256b42', '#37975c'),
      ], 'fade', 0),
      L('Electric bus', [
        rect('Bus body', 176, 216, 648, 226, 44, '#2e9e8f'),
        rect('Bus shade', 700, 216, 124, 226, 44, '#258578'),
        rect('Bus roof pod', 386, 182, 228, 44, 22, '#dff2e2'),
        ...leaf('Bus leaf', 500, 204, 24, '#2e9e63'),
        rect('Bus windshield', 706, 248, 92, 92, 18, '#cfeaf5'),
        ...[0, 1, 2, 3].map((i) => rect(`Bus window ${i}`, 208 + i * 118, 248, 96, 84, 14, '#cfeaf5')),
        rect('Bus stripe', 176, 362, 648, 26, 8, '#f2c14e'),
        ellipse('Bus wheel back', 300, 452, 54, 54, '#26313d'),
        ellipse('Bus wheel front', 700, 452, 54, 54, '#26313d'),
        ellipse('Bus hub back', 300, 452, 23, 23, '#d8e2ea'),
        ellipse('Bus hub front', 700, 452, 23, 23, '#d8e2ea'),
        ellipse('Bus light', 812, 376, 14, 14, '#ffe9a8'),
      ], 'slide-left', 0.16),
      L('Road and charging', [
        groundBand('Road', 470, '#47535f', 16),
        ...[0, 1, 2, 3, 4].map((i) => rect(`Road dash ${i}`, 36 + i * 196, 512, 104, 15, 7, '#f7e3ac')),
        groundBand('Verge', 540, '#3f9455', 14),
        rect('Charger post', 880, 392, 42, 140, 12, '#31435c'),
        rect('Charger screen', 889, 408, 24, 38, 6, '#a5dcf2'),
        poly('Charger bolt', [[904, 456], [891, 488], [900, 488], [895, 514], [914, 480], [904, 480]], '#ffd968'),
        ...grass('Verge grass', 558, '#2e7d4f', 9),
        ...leaf('Road leaf', 104, 478, 28, '#66bb7a', -1),
      ], 'slide-up', 0.3),
    ],
  };
}

function cleanFutureL(): Composition {
  const bg = '#fdeeda';
  return {
    background: bg, texts: [],
    layers: [
      L('Future sky', [
        sky(bg),
        ellipse('Sun halo', 500, 196, 150, 150, '#ffe3ae'),
        ellipse('Sun disc', 500, 196, 104, 104, '#ffb84d'),
        cloud('Cloud left', 140, 104, 0.9, '#ffffff'),
        cloud('Cloud right', 862, 128, 0.9, '#fff6e8'),
        ...birds('Birds', 300, 84, 0.9, '#b06a3b'),
      ], 'fade', 0),
      L('Green city', [
        ...tower('City left', 16, 500, 118, 380, '#7fb3a3', '#64917f', '#fdf3d0'),
        ...tower('City left mid', 148, 500, 100, 290, '#9cc8b4', '#7ba892', '#ffffff'),
        ...tower('City right', 866, 500, 118, 420, '#6ea892', '#55806c', '#fdf3d0'),
        ...tower('City right mid', 752, 500, 100, 320, '#8fbfab', '#6f9c86', '#ffffff'),
        ...tower('City centre left', 300, 500, 92, 230, '#a8d0bc', '#88b198', '#ffffff'),
        ...tower('City centre right', 608, 500, 92, 250, '#a8d0bc', '#88b198', '#ffffff'),
        ...roundTree('Rooftop tree left', 74, 138, 150, '#2e7d4f', '#43a866'),
        ...roundTree('Rooftop tree right', 924, 98, 160, '#256b42', '#37975c'),
      ], 'slide-up', 0.18),
      L('Future park', [
        groundBand('Park', 486, '#66b873', 28),
        groundBand('Park front', 536, '#3f9455', 18),
        poly('Park path', [[452, 562], [482, 492], [520, 492], [556, 562]], '#f3e2bb'),
        ...roundTree('Park tree left', 196, 552, 250, '#2e7d4f', '#43a866'),
        ...roundTree('Park tree right', 806, 552, 270, '#256b42', '#37975c'),
        ...person('Future person', 500, 560, 235, '#c68863', '#e8834f', '#c96a38'),
        ...grass('Park grass', 558, '#2e7d4f', 11),
      ], 'slide-up', 0.32),
    ],
  };
}

function productWordL(): Composition {
  const bg = '#fdf0dc';
  return {
    background: bg,
    texts: [
      { text: 'CLEAN', x: 59, y: 30, width: 34, height: 16, fontSize: 92, color: '#1e6b45', delay: 0.38 },
      { text: 'clean', x: 27.5, y: 53, width: 15, height: 11, fontSize: 52, color: '#ffffff', delay: 0.3 },
    ],
    layers: [
      L('Studio backdrop', [
        sky(bg),
        ellipse('Backdrop disc', 500, 286, 330, 252, '#fbe3ba'),
        sparkle('Sparkle one', 120, 110, 22, '#f2c14e'),
        sparkle('Sparkle two', 890, 140, 18, '#e8a13a'),
        sparkle('Sparkle three', 820, 70, 14, '#f2c14e'),
      ], 'fade', 0),
      L('Product bottle', [
        rect('Bottle cap', 306, 92, 104, 58, 14, '#2e7d4f'),
        rect('Bottle neck', 322, 148, 72, 40, 10, '#7fc98f'),
        blob('Bottle body', [
          [262, 492], [258, 286], [288, 206], [340, 180], [378, 180], [424, 220],
          [440, 286], [436, 492], [380, 516], [312, 516],
        ], '#43a866'),
        blob('Bottle shade', [[384, 492], [386, 240], [424, 220], [440, 286], [436, 492], [380, 516]], '#37975c'),
        rect('Bottle label', 272, 296, 154, 158, 18, '#1e6b45'),
        ...leaf('Label leaf', 349, 420, 32, '#a8e6b8'),
        ellipse('Bottle shine', 292, 272, 12, 56, '#c9f0d2'),
      ], 'slide-up', 0.14),
      L('Word tag and shelf', [
        poly('Tag string', [[436, 210], [560, 150], [568, 164], [448, 228]], '#b06a3b'),
        rect('Word tag', 556, 128, 330, 226, 30, '#ffffff', '#d9b36c', 6),
        ...leaf('Tag leaf', 720, 302, 38, '#2e9e63'),
        groundBand('Shelf', 508, '#b06a3b', 14),
        groundBand('Shelf front', 542, '#8a5228', 12),
        ...leaf('Shelf leaf left', 110, 522, 42, '#3f9e63', -1),
        ...leaf('Shelf leaf right', 918, 526, 46, '#2e7d4f'),
        ellipse('Shelf fruit', 828, 492, 30, 30, '#f2c14e'),
        ellipse('Shelf fruit two', 196, 498, 24, 24, '#e8834f'),
      ], 'pop', 0.3),
    ],
  };
}

function advertisementGreenL(): Composition {
  const bg = '#e8f3e4';
  return {
    background: bg,
    texts: [{ text: 'CLEAN', x: 17, y: 20, width: 32, height: 16, fontSize: 96, color: '#ffffff', delay: 0.34 }],
    layers: [
      L('Ad backdrop', [
        sky(bg),
        ellipse('Backdrop disc', 500, 262, 360, 240, '#d2e8c8'),
        cloud('Cloud left', 110, 84, 0.85, '#ffffff'),
        cloud('Cloud right', 896, 104, 0.9, '#ffffff'),
      ], 'fade', 0),
      L('Billboard being painted', [
        rect('Billboard post left', 238, 420, 36, 128, 8, '#5d6b7a'),
        rect('Billboard post right', 726, 420, 36, 128, 8, '#5d6b7a'),
        rect('Billboard frame', 118, 58, 764, 374, 24, '#31435c'),
        rect('Billboard grey half', 142, 82, 716, 326, 16, '#9aa7b4'),
        blob('Green paint sweep', [
          [142, 82], [560, 82], [512, 190], [606, 290], [500, 408], [142, 408],
        ], '#2e9e63'),
        blob('Paint drip one', [[540, 360], [564, 360], [560, 448], [546, 448]], '#2e9e63'),
        blob('Paint drip two', [[452, 378], [472, 378], [470, 436], [458, 436]], '#43a866'),
        ...leaf('Billboard leaf', 330, 292, 62, '#bfe8c8'),
        ellipse('Billboard sun', 776, 160, 42, 42, '#c8d2dc'),
        poly('Billboard factory silhouette', [
          [676, 408], [676, 316], [712, 316], [712, 268], [744, 268], [744, 316], [830, 316], [830, 408],
        ], '#71869c'),
      ], 'zoom-in', 0.14),
      L('Painter and ground', [
        groundBand('Ground', 514, '#7a9e6e', 20),
        groundBand('Ground front', 546, '#55784c', 14),
        rect('Paint bucket', 806, 452, 104, 92, 14, '#31435c'),
        ellipse('Paint bucket surface', 858, 456, 52, 15, '#2e9e63'),
        blob('Bucket drip', [[836, 470], [854, 470], [850, 522], [840, 522]], '#2e9e63'),
        ...person('Painter', 196, 556, 280, '#8a5a3b', '#2e7d9e', '#256b87'),
        line('Roller handle', [[240, 420], [392, 300]], '#8a5a2b', 13),
        rect('Roller', 360, 248, 104, 46, 20, '#2e9e63'),
        rect('Roller shade', 360, 274, 104, 20, 10, '#25854f'),
        ...grass('Ground grass', 558, '#3f7d55', 13),
      ], 'slide-up', 0.3),
    ],
  };
}

function mountainsL(): Composition {
  const bg = '#bfe0f2';
  return {
    background: bg, texts: [],
    layers: [
      L('Mountain sky', [
        sky(bg),
        ellipse('Sun disc', 112, 92, 54, 54, '#ffd968'),
        cloud('Cloud one', 800, 92, 1, '#ffffff'),
        cloud('Cloud two', 300, 76, 0.8, '#eef7fc'),
        ...birds('Birds', 580, 130, 1, '#3f6b8f'),
      ], 'fade', 0),
      L('Peaks', [
        ...peakL('Far peak left', 150, 170, 500, 300, '#7fa8c8', '#6490b4'),
        ...peakL('Far peak right', 862, 146, 500, 310, '#729cbc', '#5a84a6'),
        ...peakL('Hero peak', 500, 84, 520, 360, '#4f7fa8', '#3d688c'),
      ], 'slide-up', 0.14),
      L('Pine valley', [
        groundBand('Valley', 472, '#4d9e68', 30),
        blob('River', [[468, 562], [482, 510], [462, 474], [492, 448], [524, 448], [512, 486], [536, 524], [540, 562]], '#7fc8e8'),
        ...pine('Pine left one', 96, 548, 280, '#1e5c3a', '#2e7d4f'),
        ...pine('Pine left two', 210, 562, 220, '#256b42', '#37975c'),
        ...pine('Pine right one', 908, 552, 300, '#1e5c3a', '#2e7d4f'),
        ...pine('Pine right two', 794, 564, 215, '#256b42', '#37975c'),
        groundBand('Valley front', 536, '#2e7d4f', 16),
        ...grass('Valley grass', 558, '#1e5c3a', 15),
      ], 'slide-up', 0.3),
    ],
  };
}

function industrialL(): Composition {
  const bg = '#d8dde2';
  return {
    background: bg, texts: [],
    layers: [
      L('Industrial sky', [
        sky(bg),
        ellipse('Pale sun', 896, 86, 50, 50, '#e8d9a8'),
        cloud('Grey cloud one', 220, 92, 1, '#b8c2cc'),
        cloud('Grey cloud two', 700, 150, 0.9, '#aab6c2'),
      ], 'fade', 0),
      L('Factory and smoke', [
        ...smoke('Smoke tall', 238, 128, 1.05, '#8d99a6'),
        ...smoke('Smoke short', 368, 176, 0.8, '#9fabba'),
        ...factory('Factory', 140, 516, 720, 340, '#8d99a6', '#5d6b7a', '#71869c', '#f7e3ac'),
      ], 'slide-up', 0.16),
      L('Industrial ground', [
        groundBand('Yard', 508, '#6e7a86', 18),
        groundBand('Yard front', 542, '#525e6a', 14),
        rect('Crate one', 64, 474, 82, 82, 8, '#a87c50'),
        rect('Crate two', 138, 496, 62, 62, 8, '#8a6540'),
        rect('Barrel one', 884, 462, 56, 94, 14, '#7a4a3a'),
        rect('Barrel two', 944, 478, 50, 80, 14, '#8f5747'),
        line('Yard crack one', [[380, 548], [470, 528], [556, 548]], '#3d4752', 6),
        line('Yard crack two', [[470, 528], [488, 504]], '#3d4752', 5),
      ], 'slide-up', 0.3),
    ],
  };
}

function guardianNatureL(): Composition {
  const bg = '#dff2e2';
  return {
    background: bg, texts: [],
    layers: [
      L('Guardian sky', [
        sky(bg),
        ellipse('Sun disc', 904, 88, 52, 52, '#ffd968'),
        cloud('Cloud one', 150, 92, 0.95, '#ffffff'),
        cloud('Cloud two', 700, 140, 0.8, '#f2faf2'),
        ...birds('Birds', 300, 160, 1, '#2e7d4f'),
      ], 'fade', 0),
      L('Guardian tree', [
        ellipse('Canopy shade', 436, 208, 252, 168, '#256b42'),
        ellipse('Canopy', 398, 180, 244, 160, '#2e9e63'),
        ellipse('Canopy light', 286, 122, 140, 92, '#43b873'),
        ellipse('Canopy light two', 528, 138, 116, 80, '#37975c'),
        poly('Trunk', [[384, 530], [400, 300], [436, 300], [456, 530]], '#6b4a35'),
        poly('Trunk shade', [[428, 530], [430, 300], [436, 300], [456, 530]], '#553a29'),
        line('Branch left', [[408, 330], [290, 240]], '#6b4a35', 26),
        line('Branch right', [[432, 322], [552, 236]], '#6b4a35', 24),
        ellipse('Fruit one', 272, 212, 16, 16, '#f2c14e'),
        ellipse('Fruit two', 478, 172, 15, 15, '#f2c14e'),
        ellipse('Fruit three', 392, 258, 14, 14, '#e8834f'),
        ellipse('Fruit four', 586, 230, 13, 13, '#f2c14e'),
        ...leaf('Canopy leaf', 196, 300, 40, '#66bb7a', -1),
      ], 'zoom-in', 0.14, 'pulse'),
      L('Sheltered ground', [
        groundBand('Meadow', 494, '#66b873', 26),
        groundBand('Meadow front', 538, '#3f9455', 18),
        ...factory('Sheltered factory', 664, 540, 280, 210, '#a8b8a0', '#7d9474', '#93a88c', '#fdf3d0'),
        ...person('Guardian figure', 210, 556, 260, '#c68863', '#2e7d4f', '#1e5c3a'),
        ellipse('Deer body', 520, 500, 52, 34, '#b07a4f'),
        ellipse('Deer head', 574, 452, 23, 28, '#c08a5c'),
        line('Deer antler', [[566, 428], [552, 398]], '#8a6540', 6),
        line('Deer antler two', [[580, 428], [594, 400]], '#8a6540', 6),
        rect('Deer leg one', 490, 526, 10, 36, 4, '#8a6540'),
        rect('Deer leg two', 540, 526, 10, 36, 4, '#8a6540'),
        ...grass('Meadow grass', 558, '#2e7d4f', 17),
        ellipse('Flower one', 120, 530, 12, 12, '#ef8fb0'),
        ellipse('Flower two', 620, 544, 11, 11, '#f6c453'),
      ], 'slide-up', 0.3),
    ],
  };
}

function questionL(): Composition {
  const bg = '#f3e9f7';
  return {
    background: bg,
    texts: [{ text: '?', x: 44.5, y: 2, width: 14, height: 40, fontSize: 230, color: '#7a4a9e', delay: 0.3 }],
    layers: [
      L('Question sky', [
        sky(bg),
        ellipse('Backdrop disc', 500, 232, 228, 228, '#e6d4f2'),
        sparkle('Sparkle one', 150, 110, 20, '#b48fd6'),
        sparkle('Sparkle two', 856, 140, 17, '#b48fd6'),
        sparkle('Sparkle three', 790, 320, 15, '#c9a8e0'),
        ellipse('Thought dot one', 408, 356, 15, 15, '#c9a8e0'),
        ellipse('Thought dot two', 444, 316, 21, 21, '#b48fd6'),
      ], 'fade', 0),
      L('Thinker', [
        groundBand('Ground', 494, '#8f7ab0', 24),
        groundBand('Ground front', 540, '#6f5a8f', 16),
        ...person('Thinker', 500, 556, 300, '#c68863', '#4a3a6e', '#382c54'),
        line('Thinker arm', [[544, 428], [606, 352]], '#c68863', 28),
        ellipse('Thinker hand', 610, 346, 23, 23, '#c68863'),
        ...roundTree('Tree left', 110, 548, 300, '#5d4a7d', '#7a639e'),
        ...roundTree('Tree right', 894, 548, 300, '#4a3a6e', '#68528c'),
        ...grass('Ground grass', 558, '#4a3a6e', 19),
      ], 'slide-up', 0.22),
    ],
  };
}

function cleanWhereL(): Composition {
  const bg = '#e6ddcf';
  return {
    background: bg,
    texts: [{ text: 'CLEAN WHERE?', x: 17, y: 4, width: 70, height: 16, fontSize: 80, color: '#5d4632', delay: 0.36 }],
    layers: [
      L('Hazy sky', [
        sky(bg),
        ellipse('Hazy sun', 104, 128, 50, 50, '#e0c48f'),
        cloud('Haze cloud one', 760, 120, 1, '#c9bca6'),
        cloud('Haze cloud two', 300, 190, 0.85, '#d4c7ae'),
      ], 'fade', 0),
      L('Factory behind', [
        ...smoke('Smoke tall', 196, 252, 0.95, '#9a8f7d'),
        ...smoke('Smoke short', 316, 296, 0.72, '#aa9f8a'),
        ...factory('Factory', 96, 512, 640, 300, '#9a8f7d', '#6e6250', '#857a66', '#e8d9a8'),
      ], 'slide-up', 0.14),
      L('Cracked ground and search', [
        groundBand('Dry ground', 500, '#c2a878', 18),
        groundBand('Dry front', 540, '#a8895c', 14),
        line('Crack one', [[60, 540], [190, 516], [300, 540], [410, 518]], '#7a5f3a', 7),
        line('Crack two', [[190, 516], [214, 486]], '#7a5f3a', 6),
        line('Crack three', [[470, 550], [580, 526], [680, 548]], '#7a5f3a', 7),
        ellipse('Magnifier glass', 820, 386, 104, 104, '#dff2f7'),
        ellipse('Magnifier rim', 820, 386, 104, 104, 'none', '#5d4632', 18),
        line('Magnifier handle', [[894, 462], [972, 548]], '#5d4632', 32),
        ...leaf('Wilted leaf', 820, 392, 48, '#8a9e5c'),
        ellipse('Glass shine', 778, 344, 28, 15, '#ffffff'),
        poly('Dry tuft one', [[120, 524], [132, 476], [140, 524], [154, 486], [162, 524]], '#9e8a54'),
        poly('Dry tuft two', [[330, 536], [342, 492], [350, 536], [362, 500], [370, 536]], '#9e8a54'),
      ], 'slide-up', 0.3),
    ],
  };
}

function landscapeL(seed: number): Composition {
  const palettes = [
    { bg: '#cfeaf5', hill: '#a8d8a8', front: '#4d9e68', tree: '#2e7d4f', treeLight: '#43a866' },
    { bg: '#fdeeda', hill: '#c8d8a0', front: '#7aa85c', tree: '#4a7d3a', treeLight: '#639c4c' },
    { bg: '#d8f0e8', hill: '#9fd0c0', front: '#3f9484', tree: '#256b5c', treeLight: '#37977f' },
  ];
  const p = palettes[seed % palettes.length];
  return {
    background: p.bg, texts: [],
    layers: [
      L('Landscape sky', [
        sky(p.bg),
        ellipse('Sun disc', seed % 2 ? 120 : 880, 96, 56, 56, '#ffd968'),
        cloud('Cloud one', 300, 104, 0.95, '#ffffff'),
        cloud('Cloud two', 720, 150, 0.8, '#f4fbf2'),
        ...birds('Birds', 470, 140, 1, p.tree),
      ], 'fade', 0),
      L('Hills and river', [
        groundBand('Far hill', 372, p.hill, 42),
        blob('River', [[466, 562], [482, 494], [458, 430], [490, 386], [524, 386], [512, 444], [538, 512], [542, 562]], '#7fc8e8'),
        ...roundTree('Tree left', 130, 500, 320, p.tree, p.treeLight),
        ...roundTree('Tree right', 876, 506, 340, p.tree, p.treeLight),
        ...pine('Pine mid', 700, 478, 240, p.tree, p.treeLight),
        ...pine('Pine left mid', 300, 486, 220, p.tree, p.treeLight),
      ], 'slide-up', 0.16),
      L('Meadow front', [
        groundBand('Meadow', 498, p.front, 26),
        ...person('Figure', seed % 2 ? 330 : 670, 556, 230, '#c68863', '#e8834f', '#c96a38'),
        ...grass('Meadow grass', 558, p.tree, seed),
        ellipse('Flower one', 440, 530, 12, 12, '#f6c453'),
        ellipse('Flower two', 580, 544, 11, 11, '#ef8fb0'),
      ], 'slide-up', 0.3),
    ],
  };
}

function editorialL(seed: number): Composition {
  const palettes = [
    { bg: '#f3e9d2', disc: '#f7d98a', hill: '#c8b88a', front: '#8a7a52', accent: '#b06a3b' },
    { bg: '#e2ecf7', disc: '#bcd6ee', hill: '#93b4d4', front: '#4f7fa8', accent: '#2e5d7d' },
    { bg: '#f7e2e8', disc: '#f2c4d2', hill: '#d89ab0', front: '#a85c78', accent: '#7d3a54' },
    { bg: '#e4f2e2', disc: '#bfe3b8', hill: '#93c48c', front: '#4d8a52', accent: '#2e6b3a' },
  ];
  const p = palettes[seed % palettes.length];
  const flip = seed % 2 === 1;
  return {
    background: p.bg, texts: [],
    layers: [
      L('Editorial sky', [
        sky(p.bg),
        ellipse('Disc', flip ? 170 : 830, 170, 104, 104, p.disc),
        cloud('Cloud one', flip ? 760 : 240, 104, 0.9, '#ffffff'),
        ...birds('Birds', flip ? 220 : 620, 180, 1, p.accent),
        sparkle('Sparkle', flip ? 880 : 120, 300, 20, p.accent),
      ], 'fade', 0),
      L('Editorial hills', [
        groundBand('Far hill', 396, p.hill, 46),
        ...roundTree('Tree hero', flip ? 820 : 180, 540, 380, p.front, p.hill),
        ...pine('Pine', flip ? 140 : 862, 530, 300, p.front, p.hill),
      ], 'slide-up', 0.16),
      L('Editorial front', [
        groundBand('Front', 500, p.front, 26),
        poly('Path', [[456, 562], [484, 506], [518, 506], [550, 562]], '#f7efdc'),
        ...person('Figure', 500, 556, 250, '#c68863', p.accent, p.front),
        ...grass('Front grass', 558, p.front, seed),
      ], 'slide-up', 0.3),
    ],
  };
}

const BUILDERS_LANDSCAPE: Record<SentenceIllustrationFamily, (seed: number) => Composition> = {
  'word-corporate': () => wordCorporateL(),
  'clean-word': () => cleanWordL(),
  'clean-energy': () => cleanEnergyL(),
  'clean-technology': () => cleanTechnologyL(),
  'clean-transportation': () => cleanTransportationL(),
  'clean-future': () => cleanFutureL(),
  'product-word': () => productWordL(),
  'advertisement-green': () => advertisementGreenL(),
  'mountains': () => mountainsL(),
  'industrial': () => industrialL(),
  'guardian-nature': () => guardianNatureL(),
  'question': () => questionL(),
  'clean-where': () => cleanWhereL(),
  'landscape': landscapeL,
  'city': (seed) => (seed % 2 === 0 ? cleanFutureL() : editorialL(seed)),
  'editorial': editorialL,
};

function hashCaption(caption: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < caption.length; i++) {
    h ^= caption.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h % 997;
}

/**
 * Re-box an object plane into its own transparent box (owner
 * architecture verdict 2026-12-24: background and object are
 * different things; an object baked into a full-frame plane can
 * only move the whole frame). The background plane stays
 * full-frame and still. An object plane whose paths lie wholly
 * inside the visible design window gets the box its paths
 * actually occupy, with nodes remapped into the square canvas so
 * cover rendering inside the own box reproduces the composed
 * geometry exactly (same construction as typographicStyle).
 * Planes reaching past the window (ground bands authored wider
 * than the crop) are clipped to the window: the visible region
 * remaps exactly, off-window nodes clamp to the box edge — the
 * same silhouette the frame edge already cut. Rejecting them
 * left whole object planes (turbines, solar field, foreground)
 * in a 100x100 full-frame box, where any motion moved the
 * environment with the object (owner verdict live 9638a16).
 * fullBleed stays true: it selects cover rendering, which the
 * remap math depends on.
 */
function reboxObjectPlane(
  paths: VectorPath[], landscape: boolean,
): { x: number; y: number; width: number; height: number; paths: VectorPath[] } | null {
  const win = landscape
    ? { x: 0, y: 219, w: 1000, h: 562 }
    : { x: 219, y: 0, w: 562, h: 1000 };
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const path of paths) {
    const pad = (path.width ?? 0) / 2;
    for (const contour of [path.nodes, ...(path.contours ?? [])]) {
      for (const n of contour) {
        for (const pt of [[n.x, n.y], n.in, n.out]) {
          if (!pt) continue;
          minX = Math.min(minX, pt[0] - pad); maxX = Math.max(maxX, pt[0] + pad);
          minY = Math.min(minY, pt[1] - pad); maxY = Math.max(maxY, pt[1] + pad);
        }
      }
    }
  }
  if (!Number.isFinite(minX)) return null;
  // Clip to the visible window (see header): a plane authored
  // wider than the crop still owns the box its visible part
  // occupies instead of the whole frame.
  minX = Math.max(minX, win.x); maxX = Math.min(maxX, win.x + win.w);
  minY = Math.max(minY, win.y); maxY = Math.min(maxY, win.y + win.h);
  if (maxX <= minX || maxY <= minY) return null;
  // A thin object (a vice handle, a wire, a horizon line) is
  // under 1% on one axis: expand its box symmetrically to 1%
  // instead of rejecting it into a 100x100 full-frame layer
  // that blocks clicks across the whole stage. The remap below
  // keeps the composed geometry exact inside the expanded box.
  const expandAxis = (lo: number, hi: number, winLo: number, winSize: number, min: number) => {
    if (hi - lo >= min) return [lo, hi] as const;
    const mid = (lo + hi) / 2;
    const start = Math.max(winLo, Math.min(mid - min / 2, winLo + winSize - min));
    return [start, start + min] as const;
  };
  [minX, maxX] = expandAxis(minX, maxX, win.x, win.w, win.w * 0.01);
  [minY, maxY] = expandAxis(minY, maxY, win.y, win.h, win.h * 0.01);
  const ar = win.w / win.h;
  const frameScale = Math.max(ar, 1);
  // A small object with a thick stroke (deer antler, tree
  // branch, magnifier handle) remaps past the vector width cap
  // (80) inside its tight box, and rejecting the re-box left
  // it a 100x100 full-frame layer: click-blocking everywhere,
  // entrance zoom/slide moving the whole frame plane, no own
  // motion — the baked-in-object verdict in miniature. Expand
  // the box symmetrically until the remapped stroke fits the
  // cap instead; the remap keeps the composed geometry exact
  // inside the larger transparent box.
  const maxStroke = Math.max(0, ...paths.map((p) => p.width ?? 0));
  if (maxStroke > 0) {
    // Target 78, not 80: landing exactly on the cap fails the
    // downstream check on float error (80.000...1) and the
    // object falls back to a full-frame layer again.
    const needPx = (maxStroke * frameScale * 1000) / 78;
    const curPx = Math.max(
      ((maxX - minX) / win.w) * 100 * ar * 10,
      ((maxY - minY) / win.h) * 100 * 10,
    );
    if (curPx < needPx) {
      const f = needPx / curPx;
      [minX, maxX] = expandAxis(minX, maxX, win.x, win.w, Math.min(win.w, (maxX - minX) * f));
      [minY, maxY] = expandAxis(minY, maxY, win.y, win.h, Math.min(win.h, (maxY - minY) * f));
    }
  }
  const boxW = ((maxX - minX) / win.w) * 100;
  const boxH = ((maxY - minY) / win.h) * 100;
  const boxPxW = boxW * ar * 10;
  const boxPxH = boxH * 10;
  const coverScale = Math.max(boxPxW, boxPxH) / 1000;
  // Still past the cap only when the window itself is exhausted.
  if (paths.some((p) => ((p.width ?? 0) * frameScale) / coverScale > 80)) return null;
  const visW = boxPxW / coverScale;
  const visH = boxPxH / coverScale;
  const remapX = (v: number) => Math.max(0, Math.min(1000,
    (((v - minX) / win.w) * 100 / boxW) * visW + (1000 - visW) / 2));
  const remapY = (v: number) => Math.max(0, Math.min(1000,
    (((v - minY) / win.h) * 100 / boxH) * visH + (1000 - visH) / 2));
  const remapNode = (n: VectorPath['nodes'][number]) => ({
    ...n, x: remapX(n.x), y: remapY(n.y),
    ...(n.in ? { in: [remapX(n.in[0]), remapY(n.in[1])] as [number, number] } : {}),
    ...(n.out ? { out: [remapX(n.out[0]), remapY(n.out[1])] as [number, number] } : {}),
  });
  return {
    x: Math.round(((minX - win.x) / win.w) * 10000) / 100,
    y: Math.round(((minY - win.y) / win.h) * 10000) / 100,
    width: Math.round(boxW * 100) / 100,
    height: Math.round(boxH * 100) / 100,
    paths: paths.map((path) => ({
      ...path,
      width: path.width ? (path.width * frameScale) / coverScale : path.width,
      nodes: path.nodes.map(remapNode),
      ...(path.contours ? { contours: path.contours.map((c) => c.map(remapNode)) } : {}),
    })),
  };
}

/**
 * Split a composed plane into its named objects (owner
 * architecture verdict 2026-12-24: background and object are
 * different things, and many objects belong in many layers).
 * The background plane arrived with setting objects baked into
 * it — sky plus three towers plus sun in ONE 72-path layer —
 * so a tower could not be selected, moved, deleted or given
 * motion without moving the sky; object planes likewise
 * grouped street + three executives, hill + three turbines.
 * Path names carry the object identity ("Left tower window",
 * "Executive one head", "Turbine left blade"), so grouping by
 * that identity separates the objects while paint order (and
 * therefore the composed picture) is preserved exactly. The
 * background keeps only true background paths (sky/backdrop/
 * wall/floor); everything else becomes its own object layer
 * above it. A single hero subject stays whole — splitting the
 * boat into hull/sail/mast would break the one object the line
 * is about — as do relation/intention overlays and paper grain.
 */
const PART_WORDS = new Set([
  'body', 'shade', 'crown', 'window', 'windows', 'head', 'hair', 'vein',
  'tier', 'canopy', 'trunk', 'disc', 'halo', 'glow', 'frame', 'face',
  'inner', 'roof', 'wheel', 'hub', 'stripe', 'windshield', 'leaf',
  'post', 'screen', 'bolt', 'cap', 'neck', 'label', 'shine', 'glass',
  'rim', 'handle', 'arm', 'hand', 'leg', 'foot', 'string', 'surface',
  'core', 'grey', 'half', 'sun', 'dash', 'grass', 'puff', 'node', 'light',
  'factory',
  // A person is ONE object (owner architecture verdict): body,
  // clothing and carried-prop paths of one figure must travel
  // together. Split per part, each part layer drifted in
  // alternating directions and the figure tore apart on screen,
  // with tiny parts (brow/nose/mouth) left as full-frame layers.
  'trouser', 'sleeve', 'belt', 'fold', 'ear', 'cheek', 'eye', 'brow',
  'nose', 'mouth', 'shirt', 'ground', 'shadow', 'beard', 'braid',
  'dress', 'eyelid', 'fingers', 'forehead', 'kurta', 'lace', 'lash',
  'sari', 'sideburn', 'sole', 'strap', 'tear', 'toes', 'basket',
  'book', 'bundle', 'casting', 'savings', 'seat', 'shoe', 'hat',
  'scarf', 'skirt', 'coat', 'collar', 'cuff', 'crease', 'chin',
  'shoulder', 'knee', 'ankle', 'wrist', 'elbow', 'chest', 'waist',
  'hip', 'thigh', 'heel', 'toe', 'finger', 'glove', 'jaw', 'branch',
  'root', 'hull', 'sail', 'mast', 'keel', 'rudder', 'oar',
]);
const NUMBER_WORDS = new Set(['one', 'two', 'three', 'four', 'five', 'six']);
// A surface word is background only when the surface itself is
// the thing named: "Classroom wall behind board", "Office
// window wall", "Field sky over far hills", "Home floor band".
// When a concrete object noun follows it, the object is the
// thing and the surface only says where it hangs/stands:
// "Classroom wall clock", "Office wall chart", "Home floor
// lamp", "Workshop floor cable". The old any-surface-word match
// baked the clock/chart faces into the still background while
// their hands/marks drifted as separate layers — one object
// torn in two, face unselectable, hands moving alone.
const SURFACE_WORDS = new Set(['wall', 'floor', 'sky', 'backdrop']);
const SURFACE_CONTINUATION = new Set([
  'over', 'behind', 'with', 'under', 'between',
  'band', 'far', 'shade', 'sheen', 'tile', 'left', 'right',
]);
function isBackgroundPathName(name: string): boolean {
  const words = name.toLowerCase().split(/\s+/).filter(Boolean);
  if (words[0] === 'background') return true;
  const i = words.findIndex((w) => SURFACE_WORDS.has(w));
  if (i < 0) return false;
  const next = words[i + 1];
  return next === undefined || SURFACE_CONTINUATION.has(next);
}
function objectKey(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return name;
  // "Birds 1" / "Sparkle one" are one repeated detail, not
  // separate objects per instance.
  if (words.length === 2 && (NUMBER_WORDS.has(words[1].toLowerCase()) || /^\d+$/.test(words[1]))) {
    return words[0];
  }
  // Surface-mounted object: "Classroom wall clock" is the
  // clock, joining "Classroom clock hands" in one layer;
  // "Home floor lamp stem/shade" is the lamp, not the floor;
  // "Workshop floor cable" and "Workshop floor sawdust" are
  // two objects, not one "Workshop floor" layer.
  if (words.length >= 3
    && SURFACE_WORDS.has(words[1].toLowerCase())
    && !SURFACE_CONTINUATION.has(words[2].toLowerCase())) {
    return `${words[0]} ${words[2]}`;
  }
  return `${words[0]} ${words[1]}`;
}
interface SubPlane {
  name: string; paths: VectorPath[]; animation: EntranceAnimation;
  delay: number; loop?: LoopAnimation; isBackground: boolean;
  /** Shared drift direction for parts of one compositional
   * device split into separate layers (see splitOverlayPlane). */
  driftSign?: number;
}
/**
 * Intention/relation overlays are several different things, not
 * one object (owner architecture verdict 2026-12-24: many
 * objects in many layers, each separately selectable/movable).
 * Kept whole, "Intention reveal" was a second 100x100
 * full-frame layer over the hero — rays and both curtains
 * baked together, click-blocking everywhere, its pop entrance
 * scaling the whole frame plane; "Intention warning" bound
 * the warning sign to the frame-wide danger bar, and a
 * "Relation cause" plane bound the other side's whole hero
 * (storm, bridge, chart) to the cause arrow, so neither could
 * be selected, moved, deleted or given motion alone. Split by
 * the named effect object: parts of one sign/badge/arrow stay
 * together, distinct things (rays vs each curtain, sign vs
 * danger frame, other side vs connector) own their layer and
 * box. Paint order is preserved, so the picture is unchanged.
 */
function intentionObjectKey(name: string): string {
  if (/^Reveal ray\b/.test(name)) return 'Reveal rays';
  if (/^Reveal curtain (left|right)\b/.test(name)) return name.split(/\s+/).slice(0, 3).join(' ');
  if (/^Warning (triangle|bar|dot)\b/.test(name)) return 'Warning sign';
  if (/^Danger frame\b/.test(name)) return 'Danger frame';
  if (/^Negation\b/.test(name)) return 'Negation badge';
  if (/^Inquiry dot\b/.test(name)) return 'Inquiry dots';
  if (/^Metaphor ring\b/.test(name)) return 'Metaphor ring';
  if (/^Conclusion (sun|step)\b/.test(name)) return name.split(/\s+/).slice(0, 2).join(' ');
  return objectKey(name);
}
/**
 * Thin intention overlays (negation badge, metaphor ring,
 * conclusion sun/step: under 3 paths) are merged into the
 * previous plane by the composer, so they reach the generic
 * grouping below inside "Foreground and people" — where
 * objectKey split the negation ring and slash into two layers
 * drifting in opposite directions, tearing the badge apart.
 * Known effect parts keep their effect-object identity in any
 * plane they land in.
 */
function effectPartKey(name: string): string | null {
  return /^(Reveal ray|Reveal curtain|Warning (triangle|bar|dot)|Danger frame|Negation|Inquiry dot|Metaphor ring|Conclusion (sun|step))\b/.test(name)
    ? intentionObjectKey(name) : null;
}
function relationConnectorKey(name: string): string | null {
  if (/^Contrast divider\b/.test(name)) return 'Contrast divider';
  if (/^Contrast badge\b/.test(name)) return 'Contrast badge';
  if (/^Cause arrow\b/.test(name)) return 'Cause arrow';
  if (/^Inquiry dot\b/.test(name)) return 'Inquiry dots';
  return null;
}
function splitOverlayPlane(layer: Layer): SubPlane[] | null {
  const isIntention = /^Intention\b/.test(layer.name);
  const isRelation = /^Relation\b/.test(layer.name);
  if (!isIntention && !isRelation) return null;
  const groups: { key: string; paths: VectorPath[] }[] = [];
  const byKey = new Map<string, VectorPath[]>();
  for (const p of layer.paths) {
    // The relation plane's non-connector paths are the other
    // side's hero, authored as named parts of one object
    // (storm cloud/rain/lightning, bridge towers/cables/deck):
    // it stays whole, separate only from the connector.
    const key = isIntention
      ? intentionObjectKey(p.name)
      : relationConnectorKey(p.name) ?? 'Other side';
    if (!byKey.has(key)) { byKey.set(key, []); groups.push({ key, paths: byKey.get(key)! }); }
    byKey.get(key)!.push(p);
  }
  if (groups.length < 2) return null;
  // One drift direction for the whole device: the split things
  // are separate layers for editing, but they are one composed
  // device on screen — badge must stay on its divider, arrow
  // attached to the other side, curtains framing the rays.
  // Alternating drift per layer tore those alignments apart.
  let hash = 0;
  for (const ch of layer.name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const driftSign = hash % 2 === 0 ? 1 : -1;
  return groups.map((group, g) => ({
    name: `${layer.name} / ${group.key}`,
    paths: group.paths,
    animation: layer.animation,
    delay: layer.delay + Math.min(g * 0.05, 0.2),
    // No shared loop across the split things: lockstep pulse
    // on rays/curtains/sign is the same-animation verdict.
    // Drift tracks below keep each one alive on its own.
    isBackground: false,
    driftSign,
  }));
}
function splitGroupedPlane(layer: Layer, isBackgroundLayer: boolean): SubPlane[] {
  if (!isBackgroundLayer) {
    const overlay = splitOverlayPlane(layer);
    if (overlay) return overlay;
  }
  const keepWhole = /^(Hero\b|Relation\b|Intention\b|Paper grain|Foreground frame|Chip hero)/.test(layer.name);
  if (keepWhole && !isBackgroundLayer) {
    return [{ ...layer, isBackground: false }];
  }
  const isBackgroundPath = (p: VectorPath) => isBackgroundPathName(p.name);
  const backgroundPaths = isBackgroundLayer ? layer.paths.filter(isBackgroundPath) : [];
  const objectPaths = isBackgroundLayer && backgroundPaths.length
    ? layer.paths.filter((p) => !isBackgroundPath(p))
    : isBackgroundLayer ? layer.paths.slice(1) : layer.paths;
  const bgPaths = isBackgroundLayer
    ? (backgroundPaths.length ? backgroundPaths : layer.paths.slice(0, 1))
    : [];
  // One object authored as named parts ("Bus body/window/wheel",
  // "Plaque frame/face/glow", one person's leg/trouser/head/eye)
  // merges back to the object; distinct named things ("Turbine
  // left/right", "Executive one/two") stay separate layers. The
  // owner may carry a number ("Witness two leg", "Executive one
  // head"): owner + number is the object, the next word its part.
  // Without this, "Witness two" grouped whole while "Witness"
  // tore into ~18 part layers drifting in alternating directions.
  const ownerOf = (name: string): string => {
    const words = name.split(/\s+/).filter(Boolean);
    return words.length >= 3
      && (NUMBER_WORDS.has(words[1].toLowerCase()) || /^\d+$/.test(words[1]))
      ? `${words[0]} ${words[1]}` : words[0];
  };
  const byOwner = new Map<string, VectorPath[]>();
  for (const p of objectPaths) {
    const owner = ownerOf(p.name);
    byOwner.set(owner, [...(byOwner.get(owner) ?? []), p]);
  }
  const mergedOwner = new Set<string>();
  for (const [owner, paths] of byOwner) {
    const keys = new Set(paths.map((p) => objectKey(p.name)));
    if (keys.size < 2) continue;
    const ownerWords = owner.split(/\s+/).length;
    const allParts = paths.every((p) => {
      const words = p.name.split(/\s+/).filter(Boolean);
      const part = words[ownerWords];
      return part === undefined || PART_WORDS.has(part.toLowerCase());
    });
    if (allParts) mergedOwner.add(owner);
  }
  const groups: { key: string; paths: VectorPath[] }[] = [];
  const byKey = new Map<string, VectorPath[]>();
  for (const p of objectPaths) {
    const owner = ownerOf(p.name);
    const key = mergedOwner.has(owner) ? owner : effectPartKey(p.name) ?? objectKey(p.name);
    if (!byKey.has(key)) { byKey.set(key, []); groups.push({ key, paths: byKey.get(key)! }); }
    byKey.get(key)!.push(p);
  }
  const planes: SubPlane[] = [];
  if (isBackgroundLayer) {
    planes.push({
      name: layer.name, paths: bgPaths, animation: 'fade', delay: 0,
      isBackground: true,
    });
  }
  groups.forEach((group, g) => {
    planes.push({
      name: groups.length > 1 || isBackgroundLayer ? `${layer.name} / ${group.key}` : layer.name,
      paths: group.paths,
      animation: isBackgroundLayer ? 'fade' : layer.animation,
      delay: isBackgroundLayer ? 0 : layer.delay + Math.min(g * 0.05, 0.2),
      // A split group does not inherit the plane loop: every
      // leaf pulsing in lockstep is the same-animation verdict.
      // Drift tracks below keep each object alive on its own.
      ...(groups.length === 1 && layer.loop ? { loop: layer.loop } : {}),
      isBackground: false,
    });
  });
  return planes;
}

/**
 * Sentence illustration as editable scene layers: the background
 * plane is full-frame and still; object planes above it carry
 * their own transparent box where their paths allow it.
 */
export function sentenceIllustrationElements(
  caption: string,
  sceneIndex: number,
  idPrefix: string,
  baseZIndex: number,
  aspectRatio: '9:16' | '16:9' | '1:1' | '4:5' = '9:16',
  ctx: IntentionContext = {},
): { family: string; elements: CanvasElement[]; background: string; signature: string; intention: string; cameraMotion?: CameraMotion; world?: string; enginePlan?: TypographicSceneEnginePlan } {
  const specific = sentenceIllustrationFamily(caption);
  const landscape = aspectRatio === '16:9';
  // Generality (owner verdict 2026-12-22): the seeded landscape/city/
  // editorial fallbacks repeated one image in different colours for any
  // non-"clean" audio. Those captions now go through the general
  // meaning-matched engine: designed hero per sentence, structural
  // layout/variant rotation, QC signature (palette excluded).
  const intention = analyzeIntention(caption, { captions: ctx.captions, index: ctx.index ?? sceneIndex });
  const general = matchGeneral(intention.focusText);
  // Intention beats the specific-family veto: contrast/negation/warning/
  // cause/reveal/metaphor/conclusion sentences argue something the
  // hand-authored clean scenes cannot express. Clean asserted plainly
  // (clean-where, clean list) keeps its regression scenes.
  const cleanAsserted = /\bclean\s+(energy|technology|transportation|future|where|word)\b|^\W*clean\W*$/i.test(caption)
    && !/\b(but|while|smoke|not|never|called it)\b/i.test(caption);
  const useGeneral =
    (ctx.sourceDirected&&!cleanAsserted) || specific === 'landscape' || specific === 'city' || specific === 'editorial'
    || (intention.intention !== 'statement' && !cleanAsserted
      && specific !== 'clean-where'
      && !(specific === 'question' && /have a question/i.test(caption)))
    || (general.score >= 4 && !cleanAsserted
      && ['word-corporate', 'clean-word', 'industrial', 'clean-transportation',
        'clean-technology', 'clean-energy', 'clean-future', 'mountains'].includes(specific));
  let family: string = specific;
  let signature = `${specific}|specific`;
  let composition: Composition;
  let primarySource: CanvasElement['semanticVisualAnchor'];
  // Whole-script world first (owner 2026-12-22): a sea-depth script is
  // ONE continuous underwater world progressing surface->abyss, not a
  // literal picture of each word. When the whole script is a journey
  // through a world, every scene is a logical moment in that world;
  // deep/dark/pressure/silence modify the world. Detection is strict
  // so money/climate/clean scripts are never hijacked.
  const captions = ctx.captions?.length ? [...ctx.captions] : [caption];
  // Style follows the script (owner 2026-12-22): tech/news/product/
  // launch/comparison/pricing/benchmark scripts are vertical
  // typographic motion graphics (bold headlines, pattern backgrounds,
  // pill badges, icon/list builds, split comparison, counting bar
  // chart, pricing cards, gauge, ≠ scene, karaoke captions), not
  // illustrations. Detection is whole-script and strict, so
  // illustration/world scripts below are untouched. Typographic
  // elements carry their own pop/slide/stagger motion: the generic
  // story-motion/parallax pass must NOT be applied (parallax scale
  // would break the type layout) and the camera stays locked —
  // motion comes from the elements, never a whole-frame move.
  if (captions.length >= 3) {
    const typo = analyzeTypographicScript(captions);
    if (typo.enabled) {
      const t = typographicElements(
        caption, sceneIndex, idPrefix, baseZIndex, aspectRatio,
        { captions, index: ctx.index ?? sceneIndex },
      );
      return {
        family: t.family.startsWith('typographic-') ? t.family : `typographic-${t.family}`,
        elements: t.elements,
        background: t.background,
        signature: t.signature,
        intention: intention.intention,
        cameraMotion: undefined,
        world: undefined,
        // PulseCut directs all engines together in this style; surface
        // which engine did what so the apply report can state it.
        enginePlan: t.enginePlan,
      };
    }
  }
  const world = captions.length >= 3 ? analyzeWorld(captions) : null;
  if (world?.world && !ctx.sourceDirected) {
    const w = worldComposition(caption, ctx.index ?? sceneIndex, landscape, captions);
    family = w.family;
    signature = w.signature;
    composition = w.composition;
  } else if (useGeneral) {
    const g = generalComposition(caption, sceneIndex, landscape, ctx);
    family = g.family;
    signature = g.signature;
    composition = g.composition;
    primarySource = g.sourceAnchor;
  } else {
    setLayout(landscape);
    composition = (landscape ? BUILDERS_LANDSCAPE : BUILDERS)[specific](
      hashCaption(caption) + sceneIndex,
    );
    setLayout(false);
  }
  // Proper continuous animation, not static slides: entrance stagger
  // per layer, then living drift on the object planes only.
  // Background is a separate still plane (owner verdict 2026-12-24):
  // the first composition layer is the background and it NEVER moves —
  // no parallax travel, no zoom. Movement lives on the object planes
  // above it (gentle x/y drift, no zoom-shrink scale track); an effect
  // plane such as paper grain may drift over the still background.
  const layerCount = Math.max(1, composition.layers.length - 1);
  // Each composed plane splits into its named objects (see
  // splitGroupedPlane): background keeps only sky/backdrop,
  // towers/executives/turbines each own a layer and box.
  // Legacy painter chunks a large multi-object plane to keep transport
  // paths bounded. Rejoin only consecutive chunks of that same plane before
  // semantic object splitting, otherwise a person may be cut into body parts.
  const semanticLayers: typeof composition.layers = [];
  for (const layer of composition.layers) {
    const match = layer.name.match(/^(.*) (\d+)$/);
    const previous = semanticLayers.at(-1);
    if (match && Number(match[2])>1 && previous?.name === match[1]) {
      previous.paths = [...previous.paths, ...layer.paths];
    } else {
      const isFirstChunk = match && match[2]==='1' && composition.layers.some(next=>next.name===match[1]+' 2');
      semanticLayers.push({...layer,name:isFirstChunk?match[1]:layer.name});
    }
  }
  const subPlanes = semanticLayers.flatMap((layer, i) =>
    splitGroupedPlane(layer, i === 0).map((plane, g) => ({ plane, layerIndex: i, groupIndex: g })));
  const elements: CanvasElement[] = subPlanes.map(({ plane: layer, layerIndex: i, groupIndex }, order) => {
    const depth = i / layerCount;
    const isBackgroundPlane = layer.isBackground;
    const ownBox = isBackgroundPlane ? null : reboxObjectPlane(layer.paths, landscape);
    // x/y tracks are absolute stage % (motionComposer): the drift
    // offsets ride on the plane's own box position, or a re-boxed
    // object would teleport to the frame corner.
    const bx = ownBox ? ownBox.x : 0;
    const by = ownBox ? ownBox.y : 0;
    // A plane that still spans the frame on an axis is
    // environment on that axis, not an object: travelling it
    // moves the setting and reveals the frame edge (owner:
    // background never moves; movement lives on separate
    // object layers). It drifts only on the axis where it owns
    // a smaller box; a frame-spanning plane gets no travel.
    const spansX = !ownBox || ownBox.width >= 99;
    const spansY = !ownBox || ownBox.height >= 99;
    // A frame-spanning band that is neither the hero subject nor an
    // effect overlay is setting, not an object: the river/lawn/road/
    // ground/street band the scene stands on. It arrived with the
    // plane's slide-up/pop entrance and a drift on the axis it does
    // not span, so the ground itself slid in and kept travelling
    // vertically all scene — background motion, which the owner
    // forbids outright (effect over the background may move; the
    // background/setting never does). Setting bands fade in still
    // and stay at exact composition position; the hero (even when
    // its art spans the frame) and effect overlays keep their life.
    const isHeroPlane = /(^|\/ )Hero\b/.test(layer.name) || /^Chip hero\b/.test(layer.name);
    const isEffectPlane = /^(Intention|Relation|Paper grain|Foreground frame)\b/.test(layer.name);
    // Split setting subparts are still setting (see
    // isStillSettingLabel): the shelf/columns/bunting pieces of
    // the background plane and the counter/bench/cabinet
    // fixtures of the midground each drifted on their own
    // sign, tearing the room apart — background motion in
    // pieces. They fade in still at exact composition
    // position; sun/cloud/birds, midground people/vehicles/
    // water, the hero and effect overlays keep their life.
    const environmentBand = !isBackgroundPlane && !isHeroPlane && !isEffectPlane
      && (isStillSettingLabel(layer.name, ownBox?.width ?? 100)
        || (!!ownBox && (ownBox.width >= 99 || ownBox.height >= 99)));
    // Visible living drift (owner live 9638a16: "no animation
    // at all"). The old amplitude formula crossed zero at
    // depth 0.5 — exactly where hero planes sit — so the
    // primary object drifted ~0.16% (~2px) over the whole
    // scene: motion in code, frozen on screen. Amplitude now
    // grows with depth (foreground lives more), never crosses
    // zero, and direction alternates per plane so layers do
    // not travel in lockstep. Total travel ~1.2-1.9% x
    // (15-24px at 1280) and ~0.8-1.2% y over the scene —
    // clearly alive, still a drift, not a slide.
    const driftSign = layer.driftSign ?? (order % 2 === 0 ? 1 : -1);
    const driftX = driftSign * (0.6 + depth * 0.35);
    const driftY = -driftSign * (0.4 + depth * 0.2);
    // Split relation/reveal devices have separately editable parts but form one graphic.
    // A per-part depth drift would tear that graphic apart. Keep the device coherent.
    const motionTracks = isBackgroundPlane || environmentBand || layer.driftSign !== undefined || (spansX && spansY) ? undefined : {
      ...(spansX ? {} : { x: [
        { at: 0, value: bx + driftX, easing: 'smooth' as const },
        { at: 1, value: bx - driftX, easing: 'smooth' as const },
      ] }),
      ...(spansY ? {} : { y: [
        { at: 0, value: by + driftY, easing: 'smooth' as const },
        { at: 1, value: by - driftY, easing: 'smooth' as const },
      ] }),
    };
    const graphic: VectorGraphic = {
      // Vector metadata caps names at 100 chars; split-object
      // labels (family / plane / object) can exceed it.
      title: `Sentence illustration / ${family} / ${layer.name}`.slice(0, 100),
      paths: ownBox ? ownBox.paths : layer.paths,
    };
    return {
      id: groupIndex === 0 ? `${idPrefix}-sentence-${i}` : `${idPrefix}-sentence-${i}-${groupIndex}`,
      type: 'image',
      label: `Sentence illustration / ${family} / ${layer.name}`,
      x: ownBox ? ownBox.x : 0, y: ownBox ? ownBox.y : 0,
      width: ownBox ? ownBox.width : 100, height: ownBox ? ownBox.height : 100,
      color: composition.background,
      fontSize: 30, opacity: 1,
      animation: environmentBand ? 'fade' : layer.animation, easing: 'ease-out',
      animDuration: 0.55, delay: layer.delay,
      ...(layer.loop && !isBackgroundPlane && !environmentBand ? { loopAnimation: layer.loop, loopSpeed: 0.7 } : {}),
      ...(motionTracks ? { motionTracks } : {}),
      zIndex: baseZIndex + order,
      vectorGraphic: graphic,
      imageUrl: vectorDataUrl(graphic),
      ...(isHeroPlane && primarySource ? { semanticVisualAnchor: primarySource } : {}),
      diagram: true,
      fullBleed: true,
    } satisfies CanvasElement;
  });
  composition.texts.forEach((spec, i) => {
    elements.push({
      id: `${idPrefix}-sentence-text-${i}`,
      type: 'heading',
      label: `Sentence illustration / ${family} / word`,
      x: spec.x, y: spec.y, width: spec.width, height: spec.height,
      text: spec.text, color: spec.color, fontSize: spec.fontSize, opacity: 1,
      animation: 'pop', easing: 'spring', animDuration: 0.5, delay: spec.delay,
      motionTracks: { scale: [
        { at: 0, value: 1, easing: 'smooth' as const },
        { at: 0.55, value: 1.045, easing: 'smooth' as const },
        { at: 1, value: 1.02, easing: 'smooth' as const },
      ] },
      zIndex: baseZIndex + 100 + i,
    });
  });
  // Meaning-driven motion (owner 2026-12-22: animation was very bad):
  // whole story understood first, then per-scene direction — descent
  // sinks slowly with particles drifting up and light fading, warning
  // shakes, reveal pushes in slowly, question holds. No generic
  // pulse/bounce on everything.
  const story = analyzeStoryMotion(captions);
  const direction = story.scenes[Math.min(ctx.index ?? sceneIndex, story.scenes.length - 1)];
  const directed = direction ? applyStoryMotion(elements, direction) : elements;
  // Every layer owns a distinct identity in the Layers panel
  // (owner architecture verdict: many objects in many layers,
  // each separately selectable/editable). The product-word
  // scene carries two designed words — the big "CLEAN" and
  // the bottle's own "clean" — and both arrived labelled
  // "... / word", so the panel showed two identical rows and
  // a hand edit/delete could not say which word it meant.
  // The first layer keeps its exact label (manual-edit
  // matching is exact-label first, so her existing edits keep
  // landing); only a duplicate gains its own identity, named
  // by its text where it has one.
  const seenLabels = new Set<string>();
  const identified = directed.map((el) => {
    if (!seenLabels.has(el.label)) { seenLabels.add(el.label); return el; }
    const text = (el.text || '').trim();
    let n = 2;
    let label = text ? `${el.label} "${text}"` : `${el.label} (${n})`;
    while (seenLabels.has(label)) { n += 1; label = `${el.label} (${n})`; }
    seenLabels.add(label);
    return {
      ...el, label,
      ...(el.vectorGraphic
        ? { vectorGraphic: { ...el.vectorGraphic, title: label.slice(0, 100) } }
        : {}),
    };
  });
  return {
    family, elements: identified, background: composition.background, signature,
    intention: intention.intention,
    cameraMotion: direction ? cameraMotionFor(direction) : undefined,
    world: world?.world ?? undefined,
  };
}
