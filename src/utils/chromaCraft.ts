/**
 * ChromaCraft colour grading.
 *
 * Manual mode (original): nine looks + six controls, rendered as a
 * Canvas/CSS filter. Unchanged behaviour for existing projects.
 *
 * Autonomous mode (owner direction 2026-12-22): KinoCraft is an
 * autonomous auto-editing system, so ChromaCraft itself must grade
 * like a professional cinema colourist — automatically, DaVinci-style
 * (lift/gamma/gain, curves, filmic rolloff, selective HSL, split
 * tone, white-balance/exposure correction), with manual controls
 * remaining as an override. The decision logic lives in
 * chromaAutonomous.ts; this file owns the grade shape and the pixel
 * transform so preview approximation (gradeFilter) and the exact
 * exporter path (drawGraded -> applyGradePixels) share one grade.
 * Autonomous grades are only created by a PulseCut instruction or an
 * explicit enable — old projects (grades disabled by default) never
 * change look silently.
 */
export interface ColorGrade {
  enabled: boolean; exposure: number; contrast: number; saturation: number;
  warmth: number; hue: number; fade: number;
  /** Absent = manual (every pre-autonomous saved project). */
  mode?: 'manual' | 'autonomous';
  // Advanced (autonomous) parameters, all optional and bounded.
  lift?: number;        // shadow lift, -0.15..0.15
  gamma?: number;       // midtone gamma, 0.7..1.4
  gain?: number;        // highlight gain, 0.7..1.3
  curve?: number;       // S-curve strength, 0..0.6
  rolloff?: number;     // filmic highlight/shadow rolloff, 0..1
  wbR?: number; wbG?: number; wbB?: number; // white-balance gains, 0.8..1.25
  blackPoint?: number;  // 0..0.2
  whitePoint?: number;  // 0.8..1
  splitShadow?: number;    // -1 cool .. 1 warm shadows
  splitHighlight?: number; // -1 cool .. 1 warm highlights
  selectiveSkin?: number;  // HSL saturation delta % for skin/orange band
  selectiveGreen?: number; // HSL saturation delta % for green band
  selectiveBlue?: number;  // HSL saturation delta % for blue band
}
export const NEUTRAL_GRADE: ColorGrade = { enabled: false, exposure: 0, contrast: 100, saturation: 100, warmth: 0, hue: 0, fade: 0 };
const clamp = (v: unknown, min: number, max: number, fallback: number) => typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const ADVANCED: [keyof ColorGrade, number, number][] = [
  ['lift', -0.15, 0.15], ['gamma', 0.7, 1.4], ['gain', 0.7, 1.3],
  ['curve', 0, 0.6], ['rolloff', 0, 1],
  ['wbR', 0.8, 1.25], ['wbG', 0.8, 1.25], ['wbB', 0.8, 1.25],
  ['blackPoint', 0, 0.2], ['whitePoint', 0.8, 1],
  ['splitShadow', -1, 1], ['splitHighlight', -1, 1],
  ['selectiveSkin', -50, 50], ['selectiveGreen', -50, 50], ['selectiveBlue', -50, 50],
];
export function normalizeGrade(g?: Partial<ColorGrade>): ColorGrade {
  const out: ColorGrade = {
    enabled: g?.enabled === true, exposure: clamp(g?.exposure, -1, 1, 0),
    contrast: clamp(g?.contrast, 50, 150, 100), saturation: clamp(g?.saturation, 0, 200, 100),
    warmth: clamp(g?.warmth, -100, 100, 0), hue: clamp(g?.hue, -180, 180, 0),
    fade: clamp(g?.fade, 0, 40, 0),
  };
  // Only carry advanced fields when present, so manual/saved grades
  // keep their exact original shape.
  if (g?.mode === 'autonomous' || g?.mode === 'manual') out.mode = g.mode;
  for (const [key, min, max] of ADVANCED) {
    const v = g?.[key];
    if (typeof v === 'number' && Number.isFinite(v)) {
      (out as unknown as Record<string, unknown>)[key] = Math.min(max, Math.max(min, v));
    }
  }
  return out;
}
export const COLOR_LOOKS: Record<string, ColorGrade> = Object.fromEntries(Object.entries({ Neutral: {}, Documentary: { contrast: 108, saturation: 82, warmth: -8 }, Cinema: { contrast: 118, saturation: 88, warmth: 20 }, Archive: { contrast: 90, saturation: 36, warmth: 38, fade: 15 }, Monochrome: { saturation: 0, contrast: 115 }, Cool: { warmth: -40, contrast: 108 }, Vivid: { saturation: 145, contrast: 110 }, Soft: { contrast: 85, saturation: 88, fade: 8 }, Night: { exposure: -.35, warmth: -30, saturation: 75 } }).map(([name, v]) => [name, normalizeGrade({ ...v, enabled: true })]));
/** CSS-filter approximation (stage preview). Export uses exact pixels. */
export function gradeFilter(g?: ColorGrade): string { const c = normalizeGrade(g); if (!c.enabled) return 'none'; return `brightness(${2 ** c.exposure}) contrast(${c.contrast / 100}) saturate(${c.saturation / 100}) sepia(${Math.max(0, c.warmth) / 250}) hue-rotate(${c.hue + Math.min(0, c.warmth) * .6}deg) contrast(${1 - c.fade / 100})`; }
export function effectiveGrade(project?: ColorGrade, scene?: ColorGrade) { return normalizeGrade(scene ?? project) }
function hex(h: number, s: number, l: number) { const a = s * Math.min(l, 1 - l); const f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0') }; return `#${f(0)}${f(8)}${f(4)}`; }
export function makePalette(hue: number, kind: 'analogous' | 'complementary' | 'triadic'): string[] { const h = clamp(hue, 0, 360, 180); const offsets = kind === 'triadic' ? [0, 120, 240] : kind === 'complementary' ? [0, 180, 180] : [0, 30, -30]; return [hex(h, .22, .12), hex(h, .12, .94), ...offsets.map((v, i) => hex((h + v + 360) % 360, i === 0 ? .55 : .45, i === 0 ? .55 : i === 2 ? .76 : .65))]; }

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => {
    t = ((t % 1) + 1) % 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
/** Smooth hue-band weight: 1 at centre, fading to 0 at ±width. */
function bandWeight(hue: number, centre: number, width: number): number {
  let d = Math.abs(hue - centre); if (d > 180) d = 360 - d;
  return clamp01(1 - d / width);
}
function filmic(x: number, rolloff: number): number {
  // Soft shoulder/toe: highlights and shadows roll off like film
  // instead of clipping hard. Monotonic, bounded to [0,1].
  const knee = 0.75;
  if (x > knee) {
    const t = (x - knee) / (1 - knee), k = 1 + rolloff * 2;
    return knee + (1 - knee) * (1 - Math.exp(-t * k)) / (1 - Math.exp(-k));
  }
  if (x < 1 - knee) {
    const t = x / (1 - knee), k = 1 + rolloff * 2;
    return (1 - knee) * Math.log(1 + t * (Math.exp(k) - 1)) / k;
  }
  return x;
}

/**
 * Exact autonomous grade transform over RGBA pixels (in place).
 * Pipeline, colourist order: black/white point -> white balance ->
 * exposure -> lift/gamma/gain -> contrast/fade -> S-curve -> filmic
 * rolloff -> saturation + selective HSL -> split tone.
 * Caption protection: near-white / near-black pixels (caption text
 * and pill) are graded at reduced strength so captions stay readable
 * even though they are composited into the graded frame today.
 * Every parameter is bounded in normalizeGrade, so no decision can
 * destroy a scene. Alpha is never touched.
 */
function applyGradePixelsExact(data: Uint8ClampedArray, grade?: ColorGrade): void {
  const c = normalizeGrade(grade);
  if (!c.enabled) return;
  const exposureGain = 2 ** c.exposure;
  const bp = c.blackPoint ?? 0, wp = c.whitePoint ?? 1;
  const stretch = wp > bp ? 1 / (wp - bp) : 1;
  const lift = c.lift ?? 0, gamma = c.gamma ?? 1, gain = c.gain ?? 1;
  const curve = c.curve ?? 0, rolloff = c.rolloff ?? 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const r0 = data[i] / 255, g0 = data[i + 1] / 255, b0 = data[i + 2] / 255;
    const luma0 = 0.2126 * r0 + 0.7152 * g0 + 0.0722 * b0;
    const strength = luma0 > 0.93 || luma0 < 0.05 ? 0.35 : 1;
    let rgb = [r0, g0, b0].map((x, ch) => {
      x = clamp01((x - bp) * stretch);
      x *= [c.wbR ?? 1, c.wbG ?? 1, c.wbB ?? 1][ch];
      x *= exposureGain;
      x += (c.warmth / 500) * (ch === 0 ? 1 : ch === 2 ? -1 : 0);
      x = clamp01(x + lift * (1 - x));
      x = gain * Math.pow(clamp01(x), 1 / gamma);
      x = (x - 0.5) * (c.contrast / 100) + 0.5;
      x = x * (1 - c.fade / 100) + c.fade / 200;
      if (curve) x += curve * 2 * x * (1 - x) * (x - 0.5);
      if (rolloff) x = filmic(clamp01(x), rolloff);
      return clamp01(x);
    });
    // Saturation + selective HSL (skin protected, greens/blues shaped).
    let [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    let satFactor = c.saturation / 100;
    satFactor *= 1 + bandWeight(h, 28, 34) * ((c.selectiveSkin ?? 0) / 100);
    satFactor *= 1 + bandWeight(h, 120, 62) * ((c.selectiveGreen ?? 0) / 100);
    satFactor *= 1 + bandWeight(h, 222, 58) * ((c.selectiveBlue ?? 0) / 100);
    s = clamp01(s * satFactor);
    rgb = hslToRgb(h + c.hue, s, l);
    // Split tone: shadows and highlights tinted independently.
    const luma = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    const shadowW = (1 - luma) ** 2, highW = luma ** 2;
    rgb[0] += ((c.splitShadow ?? 0) * shadowW + (c.splitHighlight ?? 0) * highW) * 0.035;
    rgb[2] -= ((c.splitShadow ?? 0) * shadowW + (c.splitHighlight ?? 0) * highW) * 0.035;
    const orig = [r0, g0, b0];
    for (let ch = 0; ch < 3; ch++) {
      data[i + ch] = Math.round(255 * clamp01(orig[ch] + (clamp01(rgb[ch]) - orig[ch]) * strength));
    }
  }
}

/**
 * 60fps path (owner 2026-12-23): the exact HSL pipeline over a full
 * 1280x720 frame is ~921k pixels of JS per frame — it alone breaks
 * 60fps on a Vega 8. For large frames, build a 32^3 LUT once per
 * grade signature from the exact pipeline and look pixels up.
 * Small buffers keep the exact transform.
 */
const gradeLuts = new Map<string, Uint8ClampedArray>();
export function applyGradePixels(data: Uint8ClampedArray, grade?: ColorGrade): void {
  const c = normalizeGrade(grade);
  if (!c.enabled) return;
  if (data.length < 200_000) { applyGradePixelsExact(data, grade); return; }
  const key = JSON.stringify(c);
  let lut = gradeLuts.get(key);
  if (!lut) {
    const grid = new Uint8ClampedArray(32 * 32 * 32 * 4);
    let o = 0;
    for (let r = 0; r < 32; r++) for (let g = 0; g < 32; g++) for (let b = 0; b < 32; b++) {
      grid[o++] = Math.round(r * 255 / 31); grid[o++] = Math.round(g * 255 / 31);
      grid[o++] = Math.round(b * 255 / 31); grid[o++] = 255;
    }
    applyGradePixelsExact(grid, grade);
    lut = grid;
    if (gradeLuts.size > 8) gradeLuts.clear();
    gradeLuts.set(key, lut);
  }
  for (let i = 0; i + 3 < data.length; i += 4) {
    const idx = (((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3)) * 4;
    data[i] = lut[idx]; data[i + 1] = lut[idx + 1]; data[i + 2] = lut[idx + 2];
  }
}

// Grade the composited scene, not its source assets. The scratch surface is reused.
const buffers = new WeakMap<CanvasRenderingContext2D, HTMLCanvasElement>();
export function drawGraded(ctx: CanvasRenderingContext2D, width: number, height: number, grade: ColorGrade | undefined, draw: (ctx: CanvasRenderingContext2D) => void) {
  if (!grade?.enabled) { draw(ctx); return; }
  let buffer = buffers.get(ctx);
  if (!buffer) { buffer = document.createElement('canvas'); buffers.set(ctx, buffer); }
  if (buffer.width !== width) buffer.width = width;
  if (buffer.height !== height) buffer.height = height;
  const target = buffer.getContext('2d');
  if (!target) throw new Error('Color grade canvas unavailable');
  target.clearRect(0, 0, width, height);
  draw(target);
  if (normalizeGrade(grade).mode === 'autonomous') {
    // Exact pixel pipeline: same helper for preview frames, cover
    // and both video exporters (all route through drawGraded).
    const frame = target.getImageData(0, 0, width, height);
    applyGradePixels(frame.data, grade);
    ctx.save();
    try { ctx.clearRect(0, 0, width, height); ctx.putImageData(frame, 0, 0); }
    finally { ctx.restore(); }
    return;
  }
  const filter = gradeFilter(grade);
  ctx.save();
  try { ctx.clearRect(0, 0, width, height); ctx.filter = filter; ctx.drawImage(buffer, 0, 0); }
  finally { ctx.restore(); }
}

/** Coordinated, reusable design tokens; independent of composited color grading. */
export interface VisualStyle { name: string; background: string; foreground: string; accent: string; secondary: string; headingFont: 'display' | 'sans' | 'mono' | 'serif'; bodyFont: 'display' | 'sans' | 'mono' | 'serif' }
export const VISUAL_STYLES: VisualStyle[] = [
  { name: 'Investigative', background: '#111820', foreground: '#F1F5F9', accent: '#F4B860', secondary: '#68C5BD', headingFont: 'display', bodyFont: 'sans' },
  { name: 'Natural world', background: '#17251F', foreground: '#F1F4E9', accent: '#B9D58B', secondary: '#E0BA83', headingFont: 'serif', bodyFont: 'sans' },
  { name: 'Scientific', background: '#101E30', foreground: '#EDF5FF', accent: '#65D9EB', secondary: '#A6B9FF', headingFont: 'sans', bodyFont: 'sans' },
  { name: 'Editorial paper', background: '#F4F0E7', foreground: '#202A35', accent: '#9C3425', secondary: '#245A70', headingFont: 'serif', bodyFont: 'sans' },
  { name: 'Monochrome', background: '#171717', foreground: '#FAFAFA', accent: '#D4D4D4', secondary: '#A3A3A3', headingFont: 'display', bodyFont: 'sans' },
  { name: 'Data journal', background: '#18202D', foreground: '#F2F5F8', accent: '#87DDBD', secondary: '#F0BE82', headingFont: 'mono', bodyFont: 'sans' }
];
