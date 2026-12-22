/**
 * Vector Forge colour studio (module 5 of 6): Illustrator-level colour,
 * gradient and grading controls.
 *
 * Deepens vectorIllustratorControls' swatchHarmony / makeGradient /
 * gradePalette into the full Illustrator toolset:
 *  - Colour Guide harmony rules with value + saturation variant rows
 *  - Global swatches (edit once, every referencing shape updates, tints)
 *  - Tint / shade / tone scales
 *  - Gradient tool: linear / radial / freeform-point specs, stop midpoint
 *    control, angle + length editing, gradient along / across a stroke
 *  - Recolour Artwork: map a palette onto a new harmony, value structure kept
 *  - Colour grading panel: temperature/tint, exposure/contrast,
 *    highlights/shadows, vibrance, split-toning — applied coherently
 *  - Live Paint bucket: fill enclosed pathfinder-style regions by point
 *
 * Flat 2D only: gradients are editable specs whose flat-safe rendering is a
 * single solid mid colour (gradientFlatColour). Nothing inbuilt is removed;
 * this module is additive and deterministic, with no external model.
 */

export type Pt = [number, number];
export type Hex = string;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v: number) => clamp(v, 0, 1);
const wrapHue = (h: number) => ((h % 360) + 360) % 360;

/* ---------------- Colour core ---------------- */

export interface Rgb { r: number; g: number; b: number } // 0..255
export interface Hsl { h: number; s: number; l: number } // h 0..360, s/l 0..1

export function normalizeHex(hex: string): Hex {
  const m = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Invalid colour "${hex}"; expected #rrggbb.`);
  const body = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  return '#' + body.toLowerCase();
}
export const isHex = (v: unknown): v is Hex =>
  typeof v === 'string' && /^#[\da-f]{6}$/i.test(v);

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(normalizeHex(hex).slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
export function rgbToHex({ r, g, b }: Rgb): Hex {
  return '#' + [r, g, b]
    .map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
}
export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2, d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === rn ? 60 * (((gn - bn) / d) % 6)
    : max === gn ? 60 * ((bn - rn) / d + 2)
    : 60 * ((rn - gn) / d + 4);
  return { h: wrapHue(h), s: clamp01(s), l };
}
export const hexToHsl = (hex: string): Hsl => rgbToHsl(hexToRgb(hex));

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hue = wrapHue(h), sat = clamp01(s), lig = clamp01(l);
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  const [r, g, b] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0]
    : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c]
    : hue < 300 ? [x, 0, c] : [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}
export const hslToHex = (hsl: Hsl): Hex => rgbToHex(hslToRgb(hsl));

/** Relative luminance (WCAG), 0 black .. 1 white. */
export function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
export const contrastRatio = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Mix two colours in RGB; t=0 gives a, t=1 gives b. */
export function mixColour(a: string, b: string, t: number): Hex {
  const ca = hexToRgb(a), cb = hexToRgb(b), k = clamp01(t);
  return rgbToHex({
    r: ca.r + (cb.r - ca.r) * k,
    g: ca.g + (cb.g - ca.g) * k,
    b: ca.b + (cb.b - ca.b) * k,
  });
}

/* ---------------- Tint / shade / tone scales ---------------- */

/** Tint = colour + white. amount 0..1 (Illustrator tint %). */
export const tintOf = (hex: string, amount: number): Hex =>
  mixColour(hex, '#ffffff', amount);
/** Shade = colour + black. */
export const shadeOf = (hex: string, amount: number): Hex =>
  mixColour(hex, '#000000', amount);
/** Tone = colour + mid grey (desaturates without the value jump of tint/shade). */
export const toneOf = (hex: string, amount: number): Hex =>
  mixColour(hex, '#808080', amount);

const scale = (base: string, steps: number, fn: (hex: string, t: number) => Hex): Hex[] => {
  const n = Math.max(2, Math.round(steps));
  return Array.from({ length: n }, (_, i) => fn(normalizeHex(base), i / (n - 1)));
};
/** Base -> white, `steps` entries, base first. */
export const tintScale = (base: string, steps = 6): Hex[] => scale(base, steps, tintOf);
/** Base -> black. */
export const shadeScale = (base: string, steps = 6): Hex[] => scale(base, steps, shadeOf);
/** Base -> mid grey. */
export const toneScale = (base: string, steps = 6): Hex[] => scale(base, steps, toneOf);

export interface TintShadeToneScales { tints: Hex[]; shades: Hex[]; tones: Hex[] }
export const tintShadeToneScales = (base: string, steps = 6): TintShadeToneScales => ({
  tints: tintScale(base, steps), shades: shadeScale(base, steps), tones: toneScale(base, steps),
});

/**
 * Value scale for one hue: darkest -> lightest at the base saturation,
 * the Colour Guide's vertical variant column. Base lightness is one row.
 */
export function valueScale(base: string, steps = 5): Hex[] {
  const { h, s } = hexToHsl(base);
  const n = Math.max(2, Math.round(steps));
  return Array.from({ length: n }, (_, i) =>
    hslToHex({ h, s, l: 0.12 + (0.88 - 0.12) * (i / (n - 1)) }));
}
/** Saturation scale: grey-ish -> fully saturated at the base lightness. */
export function saturationScale(base: string, steps = 5): Hex[] {
  const { h, l } = hexToHsl(base);
  const n = Math.max(2, Math.round(steps));
  return Array.from({ length: n }, (_, i) =>
    hslToHex({ h, s: 0.08 + 0.92 * (i / (n - 1)), l }));
}

/* ---------------- Colour Guide harmony rules ---------------- */

export type HarmonyRule =
  | 'analogous' | 'monochromatic' | 'complementary' | 'split-complementary'
  | 'triadic' | 'tetradic' | 'square' | 'compound'
  | 'right-complement' | 'left-complement' | 'shades';

export const HARMONY_RULES: HarmonyRule[] = [
  'analogous', 'monochromatic', 'complementary', 'split-complementary',
  'triadic', 'tetradic', 'square', 'compound',
  'right-complement', 'left-complement', 'shades',
];

/** Hue offsets (deg from base) each rule places on the colour wheel. */
const RULE_OFFSETS: Record<HarmonyRule, number[]> = {
  analogous: [-40, -20, 0, 20, 40],
  monochromatic: [0],
  complementary: [0, 180],
  'split-complementary': [0, 150, 210],
  triadic: [0, 120, 240],
  tetradic: [0, 60, 180, 240],
  square: [0, 90, 180, 270],
  compound: [0, 30, 150, 180, 210],
  'right-complement': [0, 30, 180],
  'left-complement': [0, -30, 180],
  shades: [0],
};

export interface GuideColour {
  hex: Hex;
  hue: number;
  /** Offset from the base hue that produced this column. */
  hueOffset: number;
  isBase: boolean;
  /** Dark -> light variants of this hue (Colour Guide value rows). */
  valueVariants: Hex[];
  /** Muted -> vivid variants of this hue (Colour Guide saturation rows). */
  saturationVariants: Hex[];
}
export interface ColourGuide {
  base: Hex;
  rule: HarmonyRule;
  colours: GuideColour[];
  /** Flat palette: one colour per hue column, base first where present. */
  palette: Hex[];
}

export interface ColourGuideOptions {
  /** Variant rows per hue column (default 5). */
  variantSteps?: number;
  /** Analogous spread multiplier, 0.25..2 (default 1). */
  spread?: number;
}

/**
 * Illustrator Colour Guide: harmony hues around the base, each column
 * carrying its value and saturation variant rows. Monochromatic/shades
 * expand the single hue into a full value ramp as the palette itself.
 */
export function colourGuide(base: string, rule: HarmonyRule, opts: ColourGuideOptions = {}): ColourGuide {
  const baseHex = normalizeHex(base);
  const { h, s, l } = hexToHsl(baseHex);
  const steps = clamp(Math.round(opts.variantSteps ?? 5), 2, 11);
  const spread = clamp(opts.spread ?? 1, 0.25, 2);
  const offsets = RULE_OFFSETS[rule].map(o => (rule === 'analogous' ? o * spread : o));

  const colours: GuideColour[] = offsets.map(offset => {
    const hue = wrapHue(h + offset);
    const hex = offset === 0 ? baseHex : hslToHex({ h: hue, s, l });
    return {
      hex, hue, hueOffset: offset, isBase: offset === 0,
      valueVariants: valueScale(hex, steps),
      saturationVariants: saturationScale(hex, steps),
    };
  });

  let palette: Hex[];
  if (rule === 'monochromatic') {
    // Same hue, stepped value + easing saturation toward the light end.
    palette = [0.16, 0.32, l, 0.68, 0.84].map((lv, i) =>
      i === 2 ? baseHex : hslToHex({ h, s: clamp01(s * (lv > l ? 0.75 : 1.05)), l: lv }));
  } else if (rule === 'shades') {
    palette = [tintOf(baseHex, 0.6), tintOf(baseHex, 0.3), baseHex,
      shadeOf(baseHex, 0.3), shadeOf(baseHex, 0.6)];
  } else if (rule === 'complementary') {
    // Two hues alone make a thin palette: add value variants of each.
    const complement = colours.find(c => c.hueOffset === 180)!.hex;
    palette = [baseHex, complement, tintOf(baseHex, 0.35),
      shadeOf(complement, 0.25), tintOf(complement, 0.35)];
  } else {
    // Base first, then the remaining harmony hues in wheel order.
    palette = [...colours].sort((a, b) =>
      (a.isBase ? -1 : b.isBase ? 1 : a.hueOffset - b.hueOffset)).map(c => c.hex);
  }
  return { base: baseHex, rule, colours, palette };
}

/** Just the harmony palette for a rule (base included, first). */
export const harmonyPalette = (base: string, rule: HarmonyRule, opts?: ColourGuideOptions): Hex[] =>
  colourGuide(base, rule, opts).palette;

/**
 * Edit Colours wheel move: rotate a whole palette's hues together,
 * keeping every colour's saturation/value relationship (linked harmony).
 */
export function rotatePalette(palette: string[], deltaDeg: number): Hex[] {
  return palette.map(hex => {
    const { h, s, l } = hexToHsl(hex);
    return s < 0.02 ? normalizeHex(hex) : hslToHex({ h: h + deltaDeg, s, l });
  });
}

/* ---------------- Global swatches ---------------- */

export interface GlobalSwatch { id: string; name: string; hex: Hex }
export interface SwatchLibrary { swatches: GlobalSwatch[] }
/** A shape's reference to a global swatch; tint 0..1 = fraction of the colour. */
export interface SwatchRef { swatchId: string; tint?: number }

export const createSwatchLibrary = (swatches: GlobalSwatch[] = []): SwatchLibrary => ({
  swatches: swatches.map(s => ({ ...s, hex: normalizeHex(s.hex) })),
});

export function addGlobalSwatch(lib: SwatchLibrary, swatch: GlobalSwatch): SwatchLibrary {
  if (lib.swatches.some(s => s.id === swatch.id))
    throw new Error(`Global swatch "${swatch.id}" already exists.`);
  return { swatches: [...lib.swatches, { ...swatch, hex: normalizeHex(swatch.hex) }] };
}

export const findSwatch = (lib: SwatchLibrary, id: string): GlobalSwatch | undefined =>
  lib.swatches.find(s => s.id === id);

/**
 * THE global-swatch edit: change the swatch once and every shape that
 * references it resolves to the new colour (tints re-derive from it).
 */
export function editGlobalSwatch(lib: SwatchLibrary, id: string, hex: string): SwatchLibrary {
  if (!findSwatch(lib, id)) throw new Error(`Unknown global swatch "${id}".`);
  return {
    swatches: lib.swatches.map(s => (s.id === id ? { ...s, hex: normalizeHex(hex) } : s)),
  };
}

export function renameGlobalSwatch(lib: SwatchLibrary, id: string, name: string): SwatchLibrary {
  if (!findSwatch(lib, id)) throw new Error(`Unknown global swatch "${id}".`);
  return { swatches: lib.swatches.map(s => (s.id === id ? { ...s, name } : s)) };
}

/** Resolve a reference to a concrete colour: tint 1 = full colour, 0 = white. */
export function resolveSwatch(lib: SwatchLibrary, ref: SwatchRef): Hex {
  const swatch = findSwatch(lib, ref.swatchId);
  if (!swatch) throw new Error(`Unknown global swatch "${ref.swatchId}".`);
  const tint = clamp01(ref.tint ?? 1);
  return tint >= 1 ? swatch.hex : mixColour('#ffffff', swatch.hex, tint);
}

export interface ColouredShape {
  id: string;
  fill?: Hex;
  stroke?: Hex;
  fillRef?: SwatchRef;
  strokeRef?: SwatchRef;
}

/** Concrete fill/stroke for every shape, global references resolved. */
export function resolveArtworkColours<T extends ColouredShape>(
  shapes: T[], lib: SwatchLibrary,
): (T & { fill: Hex; stroke: Hex })[] {
  return shapes.map(shape => ({
    ...shape,
    fill: shape.fillRef ? resolveSwatch(lib, shape.fillRef)
      : normalizeHex(shape.fill ?? '#000000'),
    stroke: shape.strokeRef ? resolveSwatch(lib, shape.strokeRef)
      : normalizeHex(shape.stroke ?? '#000000'),
  }));
}

export function swatchUsageCount(shapes: ColouredShape[], swatchId: string): number {
  return shapes.reduce((n, s) =>
    n + (s.fillRef?.swatchId === swatchId ? 1 : 0)
      + (s.strokeRef?.swatchId === swatchId ? 1 : 0), 0);
}

/**
 * Delete a global swatch. Referencing shapes keep their current colour as a
 * plain local fill/stroke (Illustrator's convert-to-local behaviour), so
 * artwork never loses colour when a swatch is removed.
 */
export function deleteGlobalSwatch<T extends ColouredShape>(
  lib: SwatchLibrary, shapes: T[], id: string,
): { library: SwatchLibrary; shapes: T[] } {
  if (!findSwatch(lib, id)) throw new Error(`Unknown global swatch "${id}".`);
  const detached = shapes.map(shape => {
    const next = { ...shape };
    if (next.fillRef?.swatchId === id) { next.fill = resolveSwatch(lib, next.fillRef); delete next.fillRef; }
    if (next.strokeRef?.swatchId === id) { next.stroke = resolveSwatch(lib, next.strokeRef); delete next.strokeRef; }
    return next;
  });
  return { library: { swatches: lib.swatches.filter(s => s.id !== id) }, shapes: detached };
}

/** Promote a harmony palette into named global swatches in one step. */
export function paletteToSwatches(
  palette: string[], namePrefix: string, idPrefix = namePrefix.toLowerCase().replace(/\s+/g, '-'),
): GlobalSwatch[] {
  return palette.map((hex, i) => ({
    id: `${idPrefix}-${i + 1}`, name: `${namePrefix} ${i + 1}`, hex: normalizeHex(hex),
  }));
}

/* ---------------- Gradient tool ---------------- */

export interface StudioGradientStop {
  /** Position along the gradient, 0..1. */
  offset: number;
  colour: Hex;
  opacity?: number;
  /**
   * Midpoint control: where the 50% blend toward the NEXT stop falls,
   * as a fraction of this segment (Illustrator's midpoint diamond).
   * 0.5 = even blend (default); lower = next colour arrives sooner.
   */
  midpoint?: number;
}
export interface LinearGradient {
  kind: 'linear';
  stops: StudioGradientStop[];
  angleDeg: number;
  /** Gradient length as a multiple of the shape's extent along the angle. */
  length: number;
  /** Centre of the gradient in normalized shape space (0..1). */
  centre: Pt;
}
export interface RadialGradient {
  kind: 'radial';
  stops: StudioGradientStop[];
  centre: Pt;
  /** Radii in normalized shape space; unequal radii = elliptical. */
  radiusX: number;
  radiusY: number;
  /** Focal point offset from centre, normalized; defaults to centre. */
  focal?: Pt;
}
export interface FreeformPoint { x: number; y: number; colour: Hex; spread?: number }
export interface FreeformGradient { kind: 'freeform'; points: FreeformPoint[] }
export type StudioGradient = LinearGradient | RadialGradient | FreeformGradient;

const cleanStops = (stops: StudioGradientStop[]): StudioGradientStop[] => {
  const clean = stops.map(s => ({
    offset: clamp01(s.offset),
    colour: normalizeHex(s.colour),
    ...(s.opacity !== undefined ? { opacity: clamp01(s.opacity) } : {}),
    ...(s.midpoint !== undefined ? { midpoint: clamp(s.midpoint, 0.05, 0.95) } : {}),
  })).sort((a, b) => a.offset - b.offset);
  if (clean.length < 2) throw new Error('Gradient needs at least two colour stops.');
  return clean;
};

export function makeLinearGradient(
  stops: StudioGradientStop[], angleDeg = 90, length = 1, centre: Pt = [0.5, 0.5],
): LinearGradient {
  return {
    kind: 'linear', stops: cleanStops(stops),
    angleDeg: wrapHue(angleDeg), length: clamp(length, 0.05, 4),
    centre: [clamp01(centre[0]), clamp01(centre[1])],
  };
}
export function makeRadialGradient(
  stops: StudioGradientStop[], centre: Pt = [0.5, 0.5], radiusX = 0.5, radiusY = radiusX,
  focal?: Pt,
): RadialGradient {
  return {
    kind: 'radial', stops: cleanStops(stops),
    centre: [clamp01(centre[0]), clamp01(centre[1])],
    radiusX: clamp(radiusX, 0.02, 2), radiusY: clamp(radiusY, 0.02, 2),
    ...(focal ? { focal: [clamp01(focal[0]), clamp01(focal[1])] as Pt } : {}),
  };
}
export function makeFreeformGradient(points: FreeformPoint[]): FreeformGradient {
  if (points.length < 2) throw new Error('Freeform gradient needs at least two colour points.');
  return {
    kind: 'freeform',
    points: points.map(p => ({
      x: clamp01(p.x), y: clamp01(p.y), colour: normalizeHex(p.colour),
      spread: clamp(p.spread ?? 1, 0.1, 4),
    })),
  };
}

type StoppedGradient = LinearGradient | RadialGradient;
const withStops = <G extends StoppedGradient>(g: G, stops: StudioGradientStop[]): G =>
  ({ ...g, stops: cleanStops(stops) });

export function addGradientStop<G extends StoppedGradient>(g: G, stop: StudioGradientStop): G {
  return withStops(g, [...g.stops, stop]);
}
export function removeGradientStop<G extends StoppedGradient>(g: G, index: number): G {
  if (g.stops.length <= 2) throw new Error('Gradient must keep at least two colour stops.');
  if (index < 0 || index >= g.stops.length) throw new Error(`No gradient stop at index ${index}.`);
  return withStops(g, g.stops.filter((_, i) => i !== index));
}
export function moveGradientStop<G extends StoppedGradient>(g: G, index: number, offset: number): G {
  if (!g.stops[index]) throw new Error(`No gradient stop at index ${index}.`);
  return withStops(g, g.stops.map((s, i) => (i === index ? { ...s, offset } : s)));
}
export function setStopColour<G extends StoppedGradient>(g: G, index: number, colour: string): G {
  if (!g.stops[index]) throw new Error(`No gradient stop at index ${index}.`);
  return withStops(g, g.stops.map((s, i) => (i === index ? { ...s, colour: normalizeHex(colour) } : s)));
}
/** Midpoint diamond drag: 0.05..0.95 of the segment to the next stop. */
export function setStopMidpoint<G extends StoppedGradient>(g: G, index: number, midpoint: number): G {
  if (!g.stops[index]) throw new Error(`No gradient stop at index ${index}.`);
  return withStops(g, g.stops.map((s, i) => (i === index ? { ...s, midpoint } : s)));
}
/** Gradient annotator: drag the angle (linear) — radial rotates its ellipse. */
export function setGradientAngle(g: LinearGradient, angleDeg: number): LinearGradient {
  return { ...g, angleDeg: wrapHue(angleDeg) };
}
export const rotateGradient = (g: LinearGradient, deltaDeg: number): LinearGradient =>
  setGradientAngle(g, g.angleDeg + deltaDeg);
/** Gradient annotator: drag the end point to stretch/compress the blend. */
export function setGradientLength(g: LinearGradient, length: number): LinearGradient {
  return { ...g, length: clamp(length, 0.05, 4) };
}
export function reverseGradient<G extends StoppedGradient>(g: G): G {
  return withStops(g, g.stops.map(s => ({
    ...s, offset: 1 - s.offset,
    ...(s.midpoint !== undefined ? { midpoint: 1 - s.midpoint } : {}),
  })));
}

/** Sample the stop ramp at t (0..1), honouring each segment's midpoint. */
export function sampleStops(stops: StudioGradientStop[], t: number): Hex {
  const clean = cleanStops(stops);
  const k = clamp01(t);
  if (k <= clean[0].offset) return clean[0].colour;
  const last = clean[clean.length - 1];
  if (k >= last.offset) return last.colour;
  for (let i = 0; i < clean.length - 1; i++) {
    const a = clean[i], b = clean[i + 1];
    if (k < a.offset || k > b.offset) continue;
    if (b.offset === a.offset) return b.colour; // hard transition
    const u = (k - a.offset) / (b.offset - a.offset);
    const m = a.midpoint ?? 0.5;
    const eased = u < m ? 0.5 * (u / m) : 0.5 + 0.5 * ((u - m) / (1 - m));
    return mixColour(a.colour, b.colour, eased);
  }
  return last.colour;
}

/** Sample any gradient at ramp position t (freeform: along its point order). */
export function sampleGradient(g: StudioGradient, t: number): Hex {
  if (g.kind !== 'freeform') return sampleStops(g.stops, t);
  const stops = g.points.map((p, i) => ({
    offset: i / (g.points.length - 1), colour: p.colour,
  }));
  return sampleStops(stops, t);
}

/**
 * Sample at a point in normalized shape space (0..1 x 0..1).
 * Linear projects onto the angle/length axis; radial uses elliptical
 * distance from the focal point; freeform blends points by inverse
 * distance weighted by each point's spread.
 */
export function sampleGradientAtPoint(g: StudioGradient, x: number, y: number): Hex {
  if (g.kind === 'linear') {
    const rad = g.angleDeg * Math.PI / 180;
    const dx = x - g.centre[0], dy = y - g.centre[1];
    const along = dx * Math.cos(rad) + dy * Math.sin(rad);
    return sampleStops(g.stops, 0.5 + along / g.length);
  }
  if (g.kind === 'radial') {
    const [fx, fy] = g.focal ?? g.centre;
    const d = Math.hypot((x - fx) / g.radiusX, (y - fy) / g.radiusY);
    return sampleStops(g.stops, d);
  }
  let r = 0, gg = 0, b = 0, wSum = 0;
  for (const p of g.points) {
    const d = Math.hypot(x - p.x, y - p.y);
    if (d < 1e-9) return p.colour;
    const w = (p.spread ?? 1) / (d * d);
    const c = hexToRgb(p.colour);
    r += c.r * w; gg += c.g * w; b += c.b * w; wSum += w;
  }
  return rgbToHex({ r: r / wSum, g: gg / wSum, b: b / wSum });
}

/**
 * Flat-safe rendering colour: the single solid a flat illustration uses
 * while the gradient spec stays fully editable.
 */
export function gradientFlatColour(g: StudioGradient): Hex {
  if (g.kind === 'freeform') return sampleGradientAtPoint(g, 0.5, 0.5);
  return sampleStops(g.stops, 0.5);
}

/** Editable SVG stop spec (offset % + colour + opacity) for export. */
export function gradientSvgStops(g: StoppedGradient): { offset: string; colour: Hex; opacity: number }[] {
  return g.stops.map(s => ({
    offset: `${Math.round(s.offset * 1000) / 10}%`,
    colour: s.colour, opacity: s.opacity ?? 1,
  }));
}

export interface StrokeGradientSegment { from: Pt; to: Pt; colour: Hex; t: number }
/**
 * Gradient ALONG a stroke: the centreline is resampled by arc length into
 * coloured segments, so the blend travels the path (Illustrator's
 * "apply gradient along stroke").
 */
export function gradientAlongStroke(
  g: StudioGradient, centreline: Pt[], segments = 24,
): StrokeGradientSegment[] {
  if (centreline.length < 2) throw new Error('Stroke centreline needs at least two points.');
  const n = clamp(Math.round(segments), 1, 512);
  const lengths: number[] = [];
  let total = 0;
  for (let i = 0; i < centreline.length - 1; i++) {
    const len = Math.hypot(centreline[i + 1][0] - centreline[i][0],
      centreline[i + 1][1] - centreline[i][1]);
    lengths.push(len); total += len;
  }
  if (total === 0) throw new Error('Stroke centreline has zero length.');
  const pointAt = (distance: number): Pt => {
    let remaining = distance;
    for (let i = 0; i < lengths.length; i++) {
      if (remaining <= lengths[i] || i === lengths.length - 1) {
        const k = lengths[i] === 0 ? 0 : clamp01(remaining / lengths[i]);
        return [
          centreline[i][0] + (centreline[i + 1][0] - centreline[i][0]) * k,
          centreline[i][1] + (centreline[i + 1][1] - centreline[i][1]) * k,
        ];
      }
      remaining -= lengths[i];
    }
    return centreline[centreline.length - 1];
  };
  return Array.from({ length: n }, (_, i) => {
    const t0 = i / n, t1 = (i + 1) / n;
    return {
      from: pointAt(t0 * total), to: pointAt(t1 * total),
      colour: sampleGradient(g, (t0 + t1) / 2), t: (t0 + t1) / 2,
    };
  });
}

export interface StrokeGradientBand { offset: number; colour: Hex }
/** Gradient ACROSS a stroke: bands from one edge (-width/2) to the other. */
export function gradientAcrossStroke(
  g: StudioGradient, width: number, bands = 9,
): StrokeGradientBand[] {
  const n = clamp(Math.round(bands), 2, 128);
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return { offset: -width / 2 + width * t, colour: sampleGradient(g, t) };
  });
}

/* ---------------- Recolour Artwork ---------------- */

export interface RecolourEntry { from: Hex; to: Hex }
export interface RecolourResult {
  /** One entry per distinct source colour, in first-seen order. */
  mapping: RecolourEntry[];
  /** Recoloured palette, same order/length as the input. */
  palette: Hex[];
}
export interface RecolourOptions {
  /**
   * Keep each colour's lightness (value structure: lights stay light,
   * darks stay dark) while taking hue/saturation from the target harmony.
   * Default true — this is what stops a recolour flattening the artwork.
   */
  preserveValue?: boolean;
  /** Near-grey source colours stay neutral grey at their own value. Default true. */
  keepNeutrals?: boolean;
  /** Saturation below this counts as neutral (default 0.08). */
  neutralThreshold?: number;
}

/**
 * Recolour Artwork: map every source colour onto the target palette.
 * Assignment is by value rank — the darkest source takes the darkest
 * target's hue family, lightest takes lightest — so the artwork's light/
 * dark structure survives the palette swap. With preserveValue the exact
 * lightness of each source is also kept.
 */
export function recolourArtwork(
  source: string[], target: string[], opts: RecolourOptions = {},
): RecolourResult {
  if (target.length === 0) throw new Error('Recolour needs a target palette.');
  const preserveValue = opts.preserveValue ?? true;
  const keepNeutrals = opts.keepNeutrals ?? true;
  const neutralAt = opts.neutralThreshold ?? 0.08;

  const distinct = [...new Set(source.map(normalizeHex))];
  const targetsByValue = target.map(normalizeHex)
    .sort((a, b) => hexToHsl(a).l - hexToHsl(b).l);
  const chromatic = targetsByValue.filter(hex => hexToHsl(hex).s >= neutralAt);
  const ramp = chromatic.length ? chromatic : targetsByValue;

  const ranked = [...distinct].sort((a, b) => hexToHsl(a).l - hexToHsl(b).l);
  const mapped = new Map<Hex, Hex>();
  ranked.forEach((from, i) => {
    const src = hexToHsl(from);
    if (keepNeutrals && src.s < neutralAt) {
      mapped.set(from, hslToHex({ h: 0, s: 0, l: src.l }));
      return;
    }
    // Proportional rank into the target ramp (value-ordered assignment).
    const k = ranked.length === 1 ? 0.5 : i / (ranked.length - 1);
    const targetHex = ramp[Math.round(k * (ramp.length - 1))];
    const tgt = hexToHsl(targetHex);
    mapped.set(from, preserveValue
      ? hslToHex({ h: tgt.h, s: tgt.s, l: src.l })
      : targetHex);
  });

  return {
    mapping: distinct.map(from => ({ from, to: mapped.get(from)! })),
    palette: source.map(hex => mapped.get(normalizeHex(hex))!),
  };
}

/** Recolour straight onto a Colour Guide harmony of a new base colour. */
export function recolourToHarmony(
  source: string[], base: string, rule: HarmonyRule, opts: RecolourOptions = {},
): RecolourResult {
  const guide = colourGuide(base, rule);
  // Widen the target ramp with each hue's value variants so many-colour
  // artwork maps smoothly instead of collapsing onto few hues.
  const ramp = guide.colours.flatMap(c => [c.hex, ...c.valueVariants]);
  return recolourArtwork(source, ramp, opts);
}

/** Apply a recolour mapping to shapes' local fills/strokes. */
export function recolourShapes<T extends ColouredShape>(
  shapes: T[], mapping: RecolourEntry[],
): T[] {
  const map = new Map(mapping.map(e => [normalizeHex(e.from), e.to]));
  const swap = (hex?: Hex) => (hex && map.has(normalizeHex(hex)) ? map.get(normalizeHex(hex)) : hex);
  return shapes.map(s => ({ ...s, fill: swap(s.fill), stroke: swap(s.stroke) }));
}

/* ---------------- Colour grading panel ---------------- */

/**
 * DaVinci-style grading panel for flat palettes. Every control is
 * -100..100 (exposure in stops, -3..3) and 0 is neutral; the whole panel
 * applies coherently to a palette so relationships between colours hold.
 */
export interface GradePanel {
  /** Cool (-100) .. warm (+100) white balance. */
  temperature: number;
  /** Green (-100) .. magenta (+100) white balance. */
  tint: number;
  /** Exposure in stops, -3..3. */
  exposure: number;
  contrast: number;
  /** Bright-end lift/compression, weighted to highlights only. */
  highlights: number;
  /** Dark-end lift/compression, weighted to shadows only. */
  shadows: number;
  /** Saturation boost that protects already-vivid colours. */
  vibrance: number;
  saturation: number;
  splitTone: {
    shadowColour: Hex;
    highlightColour: Hex;
    shadowStrength: number; // 0..100
    highlightStrength: number; // 0..100
    /** -100 favours shadow tint, +100 favours highlight tint. */
    balance: number;
  };
}

export const NEUTRAL_GRADE: GradePanel = {
  temperature: 0, tint: 0, exposure: 0, contrast: 0,
  highlights: 0, shadows: 0, vibrance: 0, saturation: 0,
  splitTone: {
    shadowColour: '#1c2f4a', highlightColour: '#f2c879',
    shadowStrength: 0, highlightStrength: 0, balance: 0,
  },
};

export const makeGradePanel = (partial: Partial<GradePanel> = {}): GradePanel => ({
  ...NEUTRAL_GRADE, ...partial,
  splitTone: { ...NEUTRAL_GRADE.splitTone, ...(partial.splitTone ?? {}) },
});

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

/** Grade one colour through the full panel. Neutral panel = identity. */
export function gradeColour(hex: string, panel: GradePanel): Hex {
  const p = makeGradePanel(panel);
  let { r, g, b } = hexToRgb(hex);
  const to01 = () => [r / 255, g / 255, b / 255] as const;
  const from01 = (rn: number, gn: number, bn: number) => {
    r = clamp01(rn) * 255; g = clamp01(gn) * 255; b = clamp01(bn) * 255;
  };

  // White balance: temperature pushes red vs blue, tint pushes green vs magenta.
  const temp = clamp(p.temperature, -100, 100) / 100;
  const tint = clamp(p.tint, -100, 100) / 100;
  r *= 1 + 0.22 * temp; b *= 1 - 0.22 * temp;
  g *= 1 - 0.16 * tint; r *= 1 + 0.07 * tint; b *= 1 + 0.07 * tint;

  // Exposure (stops) then contrast about middle grey.
  const gain = Math.pow(2, clamp(p.exposure, -3, 3));
  r *= gain; g *= gain; b *= gain;
  const contrastK = 1 + clamp(p.contrast, -100, 100) / 100;
  {
    const [rn, gn, bn] = to01();
    from01(0.5 + (rn - 0.5) * contrastK, 0.5 + (gn - 0.5) * contrastK,
      0.5 + (bn - 0.5) * contrastK);
  }

  // Highlights / shadows: luminance-weighted, each end moves independently.
  {
    const [rn, gn, bn] = to01();
    const lum = 0.2126 * rn + 0.7152 * gn + 0.0722 * bn;
    const shadowW = 1 - smoothstep(0, 0.55, lum);
    const highW = smoothstep(0.45, 1, lum);
    const lift = (clamp(p.shadows, -100, 100) / 100) * 0.35 * shadowW
      + (clamp(p.highlights, -100, 100) / 100) * 0.35 * highW;
    const move = (c: number) => (lift >= 0 ? c + lift * (1 - c) : c + lift * c);
    from01(move(rn), move(gn), move(bn));
  }

  // Vibrance + saturation in HSL: vibrance boosts muted colours most.
  let out = rgbToHex({ r, g, b });
  const hsl = hexToHsl(out);
  const vib = clamp(p.vibrance, -100, 100) / 100;
  const sat = clamp(p.saturation, -100, 100) / 100;
  const newS = clamp01(hsl.s * (1 + sat) + vib * (1 - hsl.s) * hsl.s * 1.6
    + (vib > 0 && hsl.s > 0.01 ? vib * 0.08 * (1 - hsl.s) : 0));
  out = hslToHex({ ...hsl, s: newS });

  // Split-toning: shadow colour into the darks, highlight colour into lights.
  const st = p.splitTone;
  if (st.shadowStrength > 0 || st.highlightStrength > 0) {
    const lum = luminance(out);
    const balance = clamp(st.balance, -100, 100) / 100;
    const shadowW = (1 - smoothstep(0.05, 0.6 + balance * 0.25, lum))
      * clamp(st.shadowStrength, 0, 100) / 100 * 0.55;
    const highW = smoothstep(0.4 + balance * 0.25, 0.95, lum)
      * clamp(st.highlightStrength, 0, 100) / 100 * 0.55;
    if (shadowW > 0) out = mixColour(out, st.shadowColour, shadowW);
    if (highW > 0) out = mixColour(out, st.highlightColour, highW);
  }
  return out;
}

/** Grade a whole palette coherently (same panel, every colour). */
export const gradePaletteStudio = (palette: string[], panel: GradePanel): Hex[] =>
  palette.map(hex => gradeColour(hex, panel));

/** Grade gradient stops through the panel (spec stays editable). */
export function gradeGradient<G extends StoppedGradient>(g: G, panel: GradePanel): G {
  return withStops(g, g.stops.map(s => ({ ...s, colour: gradeColour(s.colour, panel) })));
}

/** Grade a global swatch library — every referencing shape follows. */
export function gradeSwatchLibrary(lib: SwatchLibrary, panel: GradePanel): SwatchLibrary {
  return { swatches: lib.swatches.map(s => ({ ...s, hex: gradeColour(s.hex, panel) })) };
}

export type GradePresetName =
  | 'warm-paper' | 'cool-daylight' | 'faded-print' | 'vivid-poster' | 'soft-pastel';

export const GRADE_PRESETS: Record<GradePresetName, GradePanel> = {
  'warm-paper': makeGradePanel({
    temperature: 38, tint: 6, exposure: 0.15, contrast: -8, shadows: 18,
    vibrance: 12, saturation: -4,
    splitTone: { shadowColour: '#4a3421', highlightColour: '#f6dfae', shadowStrength: 22, highlightStrength: 30, balance: 10 },
  }),
  'cool-daylight': makeGradePanel({
    temperature: -34, tint: -6, exposure: 0.1, contrast: 10, highlights: 8,
    vibrance: 8,
    splitTone: { shadowColour: '#1d3350', highlightColour: '#dcebf5', shadowStrength: 20, highlightStrength: 16, balance: -8 },
  }),
  'faded-print': makeGradePanel({
    temperature: 14, exposure: 0.25, contrast: -32, shadows: 42, highlights: -18,
    vibrance: -10, saturation: -28,
    splitTone: { shadowColour: '#3d3a4d', highlightColour: '#f3e2c2', shadowStrength: 18, highlightStrength: 24, balance: 0 },
  }),
  'vivid-poster': makeGradePanel({
    temperature: 8, contrast: 26, shadows: -14, highlights: 10,
    vibrance: 48, saturation: 18,
  }),
  'soft-pastel': makeGradePanel({
    temperature: 10, exposure: 0.35, contrast: -22, shadows: 30, highlights: 6,
    vibrance: -18, saturation: -22,
    splitTone: { shadowColour: '#5b5470', highlightColour: '#fbe8dd', shadowStrength: 14, highlightStrength: 20, balance: 14 },
  }),
};

export const applyGradePreset = (palette: string[], preset: GradePresetName): Hex[] =>
  gradePaletteStudio(palette, GRADE_PRESETS[preset]);

/**
 * Conservative auto-grade suggestion from a palette's value spread:
 * lifts a murky palette, tames a blown one, leaves a balanced one near
 * neutral. Suggestion only — the panel stays editable.
 */
export function autoGradePalette(palette: string[]): GradePanel {
  if (palette.length === 0) return makeGradePanel();
  const lums = palette.map(luminance).sort((a, b) => a - b);
  const median = lums[Math.floor(lums.length / 2)];
  const spread = lums[lums.length - 1] - lums[0];
  return makeGradePanel({
    exposure: clamp((0.32 - median) * 1.6, -0.8, 0.8),
    contrast: clamp((0.72 - spread) * 55, -25, 35),
    shadows: median < 0.14 ? 26 : 0,
    highlights: lums[lums.length - 1] > 0.92 ? -20 : 0,
    vibrance: 10,
  });
}

/* ---------------- Live Paint bucket ---------------- */

/**
 * One enclosed face from a Pathfinder Divide / Shape Builder pass.
 * `holes` are inner contours that belong to neighbouring faces.
 */
export interface LivePaintRegion {
  id: string;
  polygon: Pt[];
  holes?: Pt[][];
  fill: Hex | null;
}

export const polygonArea = (polygon: Pt[]): number => {
  let a = 0;
  for (let i = 0; i < polygon.length; i++) {
    const [x1, y1] = polygon[i], [x2, y2] = polygon[(i + 1) % polygon.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
};

/** Ray-casting point-in-polygon (boundary counts as inside). */
export function pointInPolygon(point: Pt, polygon: Pt[]): boolean {
  if (polygon.length < 3) return false;
  const [px, py] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    const onEdge = Math.abs((px - xi) * (yj - yi) - (py - yi) * (xj - xi)) < 1e-9
      && px >= Math.min(xi, xj) - 1e-9 && px <= Math.max(xi, xj) + 1e-9
      && py >= Math.min(yi, yj) - 1e-9 && py <= Math.max(yi, yj) + 1e-9;
    if (onEdge) return true;
    if ((yi > py) !== (yj > py)
      && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const regionContains = (region: LivePaintRegion, point: Pt): boolean =>
  pointInPolygon(point, region.polygon)
  && !(region.holes ?? []).some(hole => pointInPolygon(point, hole));

/**
 * The face under a click: smallest containing region wins, so nested
 * faces (an eye inside a head) paint independently of their parent.
 */
export function findLivePaintRegion(
  regions: LivePaintRegion[], point: Pt,
): LivePaintRegion | null {
  const hits = regions.filter(r => regionContains(r, point));
  if (hits.length === 0) return null;
  return hits.sort((a, b) =>
    Math.abs(polygonArea(a.polygon)) - Math.abs(polygonArea(b.polygon)))[0];
}

export interface LivePaintResult {
  regions: LivePaintRegion[];
  /** Region that was filled, or null when the click missed every face. */
  filledRegionId: string | null;
  previousFill: Hex | null;
}

/** Live Paint bucket click: fill the enclosed region under the point. */
export function livePaintBucket(
  regions: LivePaintRegion[], point: Pt, colour: string,
): LivePaintResult {
  const hit = findLivePaintRegion(regions, point);
  if (!hit) return { regions, filledRegionId: null, previousFill: null };
  const fill = normalizeHex(colour);
  return {
    regions: regions.map(r => (r.id === hit.id ? { ...r, fill } : r)),
    filledRegionId: hit.id,
    previousFill: hit.fill,
  };
}

/** Paint every unfilled region (or every region matching a predicate). */
export function livePaintAll(
  regions: LivePaintRegion[], colour: string,
  predicate: (region: LivePaintRegion) => boolean = r => r.fill === null,
): LivePaintRegion[] {
  const fill = normalizeHex(colour);
  return regions.map(r => (predicate(r) ? { ...r, fill } : r));
}

/**
 * Build paintable regions from closed paths (Pathfinder-style faces).
 * Paths whose ends nearly meet are closed when within `gapTolerance`
 * (Live Paint gap options); open paths beyond tolerance are skipped and
 * reported. A path wholly inside another becomes its hole + own region.
 */
export function buildLivePaintRegions(
  paths: { id: string; points: Pt[] }[], gapTolerance = 0,
): { regions: LivePaintRegion[]; skipped: string[] } {
  const regions: LivePaintRegion[] = [];
  const skipped: string[] = [];
  for (const path of paths) {
    const pts = path.points.filter((p, i) =>
      i === 0 || p[0] !== path.points[i - 1][0] || p[1] !== path.points[i - 1][1]);
    if (pts.length < 3) { skipped.push(path.id); continue; }
    const gap = Math.hypot(pts[0][0] - pts[pts.length - 1][0],
      pts[0][1] - pts[pts.length - 1][1]);
    const closed = gap < 1e-9;
    if (!closed && gap > gapTolerance) { skipped.push(path.id); continue; }
    const polygon = closed ? pts.slice(0, -1) : pts;
    if (polygon.length < 3 || Math.abs(polygonArea(polygon)) < 1e-9) {
      skipped.push(path.id); continue;
    }
    regions.push({ id: path.id, polygon, fill: null });
  }
  // Nesting: a region inside another (without touching) is its hole, so
  // clicking the inner face never also selects the outer one.
  for (const outer of regions) {
    const holes = regions
      .filter(inner => inner !== outer
        && Math.abs(polygonArea(inner.polygon)) < Math.abs(polygonArea(outer.polygon))
        && inner.polygon.every(p => pointInPolygon(p, outer.polygon)))
      .map(inner => inner.polygon);
    if (holes.length) outer.holes = holes;
  }
  return { regions, skipped };
}

/** Regions sharing an edge segment (adjacent faces), for merge/recolour. */
export function adjacentRegions(regions: LivePaintRegion[], id: string): string[] {
  const target = regions.find(r => r.id === id);
  if (!target) return [];
  const key = (p: Pt) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
  const targetPts = new Set(target.polygon.map(key));
  return regions
    .filter(r => r.id !== id
      && r.polygon.filter(p => targetPts.has(key(p))).length >= 2)
    .map(r => r.id);
}

/** Summary for the panel: painted vs unpainted face counts. */
export const livePaintSummary = (regions: LivePaintRegion[]) => ({
  total: regions.length,
  painted: regions.filter(r => r.fill !== null).length,
  unpainted: regions.filter(r => r.fill === null).length,
  colours: [...new Set(regions.map(r => r.fill).filter((f): f is Hex => f !== null))],
});
