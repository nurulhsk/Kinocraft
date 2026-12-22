import { normalizeGrade, type ColorGrade } from './chromaCraft';

/**
 * ChromaCraft autonomous colourist (owner direction 2026-12-22):
 * KinoCraft is an autonomous auto video-editing system, so every
 * engine works autonomously with its own intelligence. For colour
 * that means DaVinci-style grading decided by ChromaCraft itself —
 * automatic, not manual-only (manual remains an override).
 *
 * Decision inputs, all deterministic/offline (no external AI; the
 * only model in the app is the inbuilt browser Whisper upstream):
 *  - PulseCut instruction: script tone + narrative arc per segment
 *  - scene analysis: measured colour statistics of the scene
 *  - continuity: the previous segment's decided grade, so the look
 *    evolves as a grade journey across the video instead of jumping
 *    filter-to-filter at every cut (shot-to-shot continuity).
 *
 * Every correction is bounded (exposure, white balance, saturation,
 * contrast) so an autonomous decision can never destroy a scene,
 * skin tones are protected in the selective HSL stage, and caption
 * near-white/near-black pixels are graded at reduced strength in
 * applyGradePixels so captions stay readable.
 */

export type ChromaTone = 'fear' | 'loss' | 'anger' | 'wonder' | 'hope' | 'relief' | 'neutral';
export type ChromaArc = 'hook' | 'build' | 'conflict' | 'turn' | 'resolution' | string;

export interface SceneColorStats {
  meanLuma: number;      // 0..1
  blackPoint: number;    // measured darkest luma 0..1
  whitePoint: number;    // measured brightest luma 0..1
  meanR: number; meanG: number; meanB: number; // 0..1 channel means
  meanSaturation: number; // 0..1
  sampleCount: number;
}

export interface AutonomousGradeDecision {
  grade: ColorGrade;
  look: string;
  reasons: string[];
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Measure a frame (RGBA bytes). Pure; used for correction + scopes checks. */
export function analyzeFrame(data: Uint8ClampedArray | readonly number[]): SceneColorStats {
  let n = 0, sumL = 0, sumR = 0, sumG = 0, sumB = 0, sumS = 0;
  let black = 1, white = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const y = luma(r, g, b);
    sumL += y; sumR += r; sumG += g; sumB += b;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    sumS += max === 0 ? 0 : (max - min) / max;
    if (y < black) black = y;
    if (y > white) white = y;
    n++;
  }
  if (!n) return { meanLuma: 0.5, blackPoint: 0, whitePoint: 1, meanR: 0.5, meanG: 0.5, meanB: 0.5, meanSaturation: 0, sampleCount: 0 };
  return {
    meanLuma: sumL / n, blackPoint: black, whitePoint: white,
    meanR: sumR / n, meanG: sumG / n, meanB: sumB / n,
    meanSaturation: sumS / n, sampleCount: n,
  };
}

function parseHex(color: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

/**
 * Scene analysis from the scene's own palette (background + element
 * colours) — the deterministic stand-in for a rendered-frame scope
 * read at planning time. Weighted: background dominates the frame.
 */
export function statsFromPalette(background: string, colors: readonly string[]): SceneColorStats {
  const bytes: number[] = [];
  const push = (c: string, weight: number) => {
    const rgb = parseHex(c);
    if (!rgb) return;
    for (let i = 0; i < weight; i++) bytes.push(rgb[0] * 255, rgb[1] * 255, rgb[2] * 255, 255);
  };
  push(background, 12);
  for (const c of colors) push(c, 2);
  return analyzeFrame(bytes);
}

interface ToneLook {
  look: string;
  grade: Partial<ColorGrade>;
}
/** The colourist's intent per script tone — a starting look, then corrected. */
const TONE_LOOKS: Record<ChromaTone, ToneLook> = {
  fear: { look: 'Night', grade: { exposure: -0.28, contrast: 116, saturation: 72, warmth: -34, lift: 0.02, gamma: 0.94, gain: 0.96, curve: 0.34, rolloff: 0.8, splitShadow: -0.7, splitHighlight: -0.25, selectiveSkin: -6, selectiveGreen: -18, selectiveBlue: 10 } },
  loss: { look: 'Night', grade: { exposure: -0.22, contrast: 108, saturation: 66, warmth: -26, lift: 0.045, gamma: 0.96, gain: 0.95, curve: 0.26, rolloff: 0.85, fade: 6, splitShadow: -0.55, splitHighlight: -0.1, selectiveSkin: -4, selectiveGreen: -22, selectiveBlue: 6 } },
  anger: { look: 'Cinema', grade: { exposure: -0.06, contrast: 124, saturation: 90, warmth: 22, lift: -0.02, gamma: 1.02, gain: 1.03, curve: 0.42, rolloff: 0.7, splitShadow: -0.35, splitHighlight: 0.45, selectiveSkin: 4, selectiveGreen: -12, selectiveBlue: -6 } },
  wonder: { look: 'Vivid', grade: { exposure: 0.08, contrast: 112, saturation: 132, warmth: 6, lift: 0.01, gamma: 1.04, gain: 1.05, curve: 0.3, rolloff: 0.75, splitShadow: -0.3, splitHighlight: 0.3, selectiveSkin: 2, selectiveGreen: 14, selectiveBlue: 18 } },
  hope: { look: 'Soft', grade: { exposure: 0.12, contrast: 96, saturation: 104, warmth: 24, lift: 0.035, gamma: 1.06, gain: 1.04, curve: 0.2, rolloff: 0.85, fade: 4, splitShadow: 0.15, splitHighlight: 0.55, selectiveSkin: 6, selectiveGreen: 16, selectiveBlue: -4 } },
  relief: { look: 'Soft', grade: { exposure: 0.1, contrast: 94, saturation: 98, warmth: 20, lift: 0.04, gamma: 1.05, gain: 1.03, curve: 0.18, rolloff: 0.9, fade: 5, splitShadow: 0.1, splitHighlight: 0.5, selectiveSkin: 6, selectiveGreen: 12, selectiveBlue: -2 } },
  neutral: { look: 'Documentary', grade: { exposure: 0, contrast: 110, saturation: 88, warmth: -4, lift: 0.015, gamma: 1.0, gain: 1.01, curve: 0.28, rolloff: 0.75, splitShadow: -0.25, splitHighlight: 0.2, selectiveSkin: 3, selectiveGreen: 4, selectiveBlue: 6 } },
};

const BLEND_KEYS = [
  'exposure', 'contrast', 'saturation', 'warmth', 'fade', 'lift', 'gamma',
  'gain', 'curve', 'rolloff', 'wbR', 'wbG', 'wbB', 'blackPoint', 'whitePoint',
  'splitShadow', 'splitHighlight', 'selectiveSkin', 'selectiveGreen', 'selectiveBlue',
] as const;

/**
 * Decide one segment's autonomous grade.
 * previous = last segment's decided grade (continuity); topicShift
 * loosens continuity so a new chapter may establish a new look.
 */
export function decideAutonomousGrade(input: {
  tone: ChromaTone;
  arc?: ChromaArc;
  stats?: SceneColorStats;
  previous?: ColorGrade;
  topicShift?: boolean;
}): AutonomousGradeDecision {
  const reasons: string[] = [];
  const tone = TONE_LOOKS[input.tone] ?? TONE_LOOKS.neutral;
  const grade: Partial<ColorGrade> = { ...tone.grade };
  reasons.push(`${input.tone} tone -> ${tone.look} intent`);

  // Grade journey: the look evolves with the arc, never one filter.
  if (input.arc === 'hook') { grade.contrast = (grade.contrast ?? 100) + 4; grade.curve = (grade.curve ?? 0) + 0.05; reasons.push('hook: slightly stronger curve to open'); }
  if (input.arc === 'conflict') { grade.saturation = (grade.saturation ?? 100) - 6; grade.warmth = (grade.warmth ?? 0) - 6; reasons.push('conflict: cooler, less saturated'); }
  if (input.arc === 'turn') { grade.exposure = (grade.exposure ?? 0) + 0.05; reasons.push('turn: light begins to return'); }
  if (input.arc === 'resolution') { grade.exposure = (grade.exposure ?? 0) + 0.07; grade.warmth = (grade.warmth ?? 0) + 8; grade.saturation = (grade.saturation ?? 100) + 6; reasons.push('resolution: warmer, brighter release'); }

  const stats = input.stats;
  if (stats && stats.sampleCount > 0) {
    // Exposure correction toward a cinema midtone, hard-bounded.
    const target = input.tone === 'fear' || input.tone === 'loss' ? 0.4 : input.tone === 'hope' || input.tone === 'relief' ? 0.58 : 0.52;
    const correction = clamp(Math.log2(Math.max(0.05, target) / Math.max(0.05, stats.meanLuma)) * 0.4, -0.45, 0.45);
    grade.exposure = clamp((grade.exposure ?? 0) + correction, -0.65, 0.65);
    reasons.push(`exposure correction ${correction >= 0 ? '+' : ''}${correction.toFixed(2)} stops toward ${target} luma (measured ${stats.meanLuma.toFixed(2)})`);
    // Grey-world white balance, gently (55% of full correction).
    const grey = (stats.meanR + stats.meanG + stats.meanB) / 3;
    if (grey > 0.03) {
      const wb = (mean: number) => clamp(1 + (clamp(grey / Math.max(0.03, mean), 0.8, 1.25) - 1) * 0.35, 0.92, 1.09);
      grade.wbR = wb(stats.meanR); grade.wbG = wb(stats.meanG); grade.wbB = wb(stats.meanB);
      reasons.push(`white balance R${grade.wbR.toFixed(2)} G${grade.wbG.toFixed(2)} B${grade.wbB.toFixed(2)}`);
    }
    // Black/white point: only stretch when the scene is genuinely flat.
    if (stats.blackPoint > 0.06) { grade.blackPoint = clamp(stats.blackPoint * 0.7, 0, 0.14); reasons.push(`black point set ${grade.blackPoint.toFixed(2)} (was washed)`); }
    if (stats.whitePoint < 0.9 && stats.whitePoint > 0.4) { grade.whitePoint = clamp(1 - (1 - stats.whitePoint) * 0.6, 0.86, 1); reasons.push(`white point set ${grade.whitePoint.toFixed(2)} (was dull)`); }
    // Saturation guard: already-vivid scenes are not pushed further.
    if (stats.meanSaturation > 0.55 && (grade.saturation ?? 100) > 100) {
      grade.saturation = 100 + ((grade.saturation ?? 100) - 100) * 0.4;
      reasons.push('scene already saturated: saturation push restrained');
    }
  }

  // Safety bounds: an autonomous decision never destroys a scene.
  grade.exposure = clamp(grade.exposure ?? 0, -0.65, 0.65);
  grade.contrast = clamp(grade.contrast ?? 100, 82, 132);
  grade.saturation = clamp(grade.saturation ?? 100, 52, 150);
  grade.warmth = clamp(grade.warmth ?? 0, -55, 55);

  let decided = normalizeGrade({ ...grade, enabled: true, mode: 'autonomous', hue: 0 });

  // Shot-to-shot continuity: blend toward the previous segment so
  // cuts feel matched; a topic shift establishes faster.
  if (input.previous?.mode === 'autonomous' && input.previous.enabled) {
    const keep = input.topicShift ? 0.25 : 0.45;
    const blended: Partial<ColorGrade> = { ...decided };
    for (const key of BLEND_KEYS) {
      const prev = input.previous[key];
      const next = decided[key];
      if (typeof prev === 'number' && typeof next === 'number') {
        (blended as unknown as Record<string, unknown>)[key] = prev * keep + next * (1 - keep);
      }
    }
    decided = normalizeGrade({ ...blended, enabled: true, mode: 'autonomous' });
    reasons.push(`continuity: blended ${Math.round(keep * 100)}% toward previous segment grade`);
  }

  return { grade: decided, look: tone.look, reasons };
}

/** Decide a whole video's grade journey, segment by segment. */
export function decideAutonomousSequence(
  segments: readonly { tone: ChromaTone; arc?: ChromaArc; stats?: SceneColorStats; topicShift?: boolean }[],
): AutonomousGradeDecision[] {
  const out: AutonomousGradeDecision[] = [];
  let previous: ColorGrade | undefined;
  for (const segment of segments) {
    const decision = decideAutonomousGrade({ ...segment, previous });
    out.push(decision);
    previous = decision.grade;
  }
  return out;
}
