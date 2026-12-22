import {
  gradeColour, hexToHsl, hexToRgb, hslToHex, isHex, luminance, makeGradePanel,
  mixColour, normalizeHex,
  type GradePanel, type Hex,
} from './vectorColourStudio';
import { scenePalettes, type ScenePalette } from './vectorShapeLanguage';

/**
 * Vector Forge palette grading: richer graded scene palettes.
 *
 * The base scenePalettes (vectorShapeLanguage) grade a scene as one hue
 * journey with a value structure. This module extends that grade the way a
 * human illustrator builds it in Adobe Illustrator:
 *
 *  - Atmospheric value steps: the sky is FOUR graded steps (zenith -> upper
 *    -> lower -> horizon glow) and the land is a ridge-to-foreground stair
 *    (far ridge hazed toward the sky, each nearer step darker and richer),
 *    so depth comes from value + haze, never from 3D shading.
 *  - Subject colours are derived INSIDE the grade: a base colour is glazed
 *    with the scene light (warm sunset, cool night, desaturated monsoon),
 *    its shade mixes toward the scene shadow colour (not black), its tint
 *    toward the scene light (not white), and its value is pushed until it
 *    separates from the background it stands against.
 *  - Accent placement rules: one small-area, high-chroma focal colour.
 *    The more chroma/contrast it carries, the less area it may occupy.
 *  - A value-structure audit that checks the whole grade: sky/land value
 *    ordering, subject/background separation, accent discipline, and the
 *    warm/cool balance each light variant is supposed to hold.
 *
 * Flat 2D only: every entry is a solid swatch. Additive — nothing inbuilt
 * is changed; `toScenePalette` adapts an extended palette back to the
 * original ScenePalette shape for existing builders.
 */

export type GradeVariant = 'day' | 'sunset' | 'night' | 'monsoon' | 'festive' | 'minimal';
export const GRADE_VARIANTS: GradeVariant[] = [
  'day', 'sunset', 'night', 'monsoon', 'festive', 'minimal',
];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v: number) => clamp(v, 0, 1);

/* ---------------- Colour measures ---------------- */

/** Shortest distance between two hues, 0..180 degrees. */
export function hueDistance(a: string, b: string): number {
  const d = Math.abs(hexToHsl(a).h - hexToHsl(b).h) % 360;
  return Math.min(d, 360 - d);
}

/** Chroma as channel spread, 0 (grey) .. 1 (pure hue). Value-independent. */
export function chromaOf(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
}

/**
 * Warm/cool temperature of one colour, -1 (cool blue) .. +1 (warm red),
 * from the red-vs-blue balance weighted by how chromatic the colour is.
 * Near-neutral colours read near 0 whatever their hue.
 */
export function colourTemperature(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const spread = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  return clamp(((r - b) / 255) * (0.55 + 0.45 * Math.min(1, spread * 2.5)), -1, 1);
}

/** Value (relative luminance) of a swatch, 0 black .. 1 white. */
export const valueOf = (hex: string): number => luminance(hex);

/* ---------------- Extended scene palette ---------------- */

/** The light a variant is graded in: what glazes subjects and shadows. */
export interface SceneLight {
  /** Colour of the key light (sun / moon / overcast sky). */
  lightColour: Hex;
  /** Colour shadows fall toward (never plain black). */
  shadowColour: Hex;
  /** Atmospheric haze far shapes dissolve into. */
  hazeColour: Hex;
  /** -1 fully cool .. +1 fully warm, the variant's intended balance. */
  warmCoolBalance: number;
  /** Acceptable measured balance range for the audit. */
  expectedBalance: [number, number];
  label: 'warm' | 'cool' | 'balanced';
}

export interface ExtendedScenePalette {
  variant: GradeVariant;
  /** Four sky steps, zenith -> horizon. Value rises toward the horizon. */
  sky: [Hex, Hex, Hex, Hex];
  celestial: Hex;
  /** Soft halo ring around the sun/moon, one flat step. */
  celestialHalo: Hex;
  cloudLit: Hex;
  cloudMid: Hex;
  cloudFar: Hex;
  cloudShadow: Hex;
  /**
   * Land stair, far -> near: ridgeFar, ridgeMid, hillFar, hillNear,
   * ground, groundDeep, foreground. Value falls step by step.
   */
  land: [Hex, Hex, Hex, Hex, Hex, Hex, Hex];
  water: Hex;
  waterDeep: Hex;
  waterReflection: Hex;
  foliageLight: Hex;
  foliageDark: Hex;
  /** Warm neutral for paths, earth, thatch — inside the grade. */
  earth: Hex;
  trunk: Hex;
  /** Cast-shadow colour, harmonised to the scene light. */
  castShadow: Hex;
  /** Silhouette colour for birds / distant figures. */
  silhouette: Hex;
  mist: Hex;
  light: SceneLight;
}

/**
 * Hand-graded extended palettes. Anchors stay inside the existing
 * scenePalettes grade (same sky top/glow, same land family); the extra
 * steps carry the hue journey between them — sunset sweeps indigo ->
 * violet -> plum -> apricot while the land cools from mauve ridge to
 * deep olive foreground, night stays blue-cool with a pale moon key,
 * monsoon desaturates the sky and saturates wet land.
 */
export const extendedScenePalettes: Record<GradeVariant, ExtendedScenePalette> = {
  day: {
    variant: 'day',
    sky: ['#79b9e2', '#9ccfec', '#c4e4f0', '#eaf4df'],
    celestial: '#f2c14e', celestialHalo: '#fbe3a1',
    cloudLit: '#ffffff', cloudMid: '#f2f7fa', cloudFar: '#e3eef5', cloudShadow: '#c9dde9',
    land: ['#c2d9b2', '#b0cda0', '#a8c496', '#7da86a', '#6d9a5e', '#527a46', '#3f6236'],
    water: '#7fb8c9', waterDeep: '#5d97ad', waterReflection: '#cfe8ec',
    foliageLight: '#8fbc72', foliageDark: '#4e7a44',
    earth: '#cbb489', trunk: '#7a5a40',
    castShadow: '#4a6b52', silhouette: '#3d5a74', mist: '#eef6ee',
    light: {
      lightColour: '#fff3d6', shadowColour: '#5d7d8a', hazeColour: '#dcefe8',
      warmCoolBalance: -0.1, expectedBalance: [-0.32, -0.02], label: 'cool',
    },
  },
  sunset: {
    variant: 'sunset',
    sky: ['#3d4a85', '#655a96', '#9a648c', '#e8905a'],
    celestial: '#ffd9a0', celestialHalo: '#ffb877',
    cloudLit: '#f7dfc4', cloudMid: '#eec9ae', cloudFar: '#d9b8a6', cloudShadow: '#b98a84',
    land: ['#b3949c', '#977d88', '#86706a', '#5a683f', '#4e6339', '#3f5733', '#2f4529'],
    water: '#7d7fa8', waterDeep: '#565d8a', waterReflection: '#f2b183',
    foliageLight: '#7d8a54', foliageDark: '#42542f',
    earth: '#a97c56', trunk: '#5d4034',
    castShadow: '#4a4258', silhouette: '#2e3554', mist: '#e8b48f',
    light: {
      lightColour: '#ffb877', shadowColour: '#4a4a72', hazeColour: '#d9a184',
      warmCoolBalance: 0.12, expectedBalance: [0.02, 0.38], label: 'warm',
    },
  },
  night: {
    variant: 'night',
    sky: ['#0b1626', '#14263f', '#1f3657', '#2c4066'],
    celestial: '#f2ecd8', celestialHalo: '#cdd8ea',
    cloudLit: '#43597a', cloudMid: '#33465e', cloudFar: '#2a3c54', cloudShadow: '#1f2f45',
    land: ['#2a4038', '#223a2e', '#1c332a', '#17301f', '#132b1c', '#0e2115', '#0a1810'],
    water: '#1d3350', waterDeep: '#122238', waterReflection: '#8fb2d8',
    foliageLight: '#2c4a3a', foliageDark: '#13241b',
    earth: '#3a3f3a', trunk: '#241d18',
    castShadow: '#0a1420', silhouette: '#8fb2d8', mist: '#35506e',
    light: {
      lightColour: '#cdd8ea', shadowColour: '#101c33', hazeColour: '#2c4066',
      warmCoolBalance: -0.14, expectedBalance: [-0.38, -0.05], label: 'cool',
    },
  },
  monsoon: {
    variant: 'monsoon',
    sky: ['#637d8e', '#7e99a8', '#a3bcc6', '#c9d8dc'],
    celestial: '#d8e2e6', celestialHalo: '#e8eff2',
    cloudLit: '#c7d4dc', cloudMid: '#aebfc9', cloudFar: '#93a9b8', cloudShadow: '#7d95a6',
    land: ['#8aa892', '#75967c', '#6d8a72', '#4f7a55', '#446c49', '#33553a', '#274430'],
    water: '#6d8f9c', waterDeep: '#4f7282', waterReflection: '#b9ccd4',
    foliageLight: '#6da06e', foliageDark: '#2f5a3c',
    earth: '#6b5a48', trunk: '#4a3a2e',
    castShadow: '#2f4a3e', silhouette: '#33465e', mist: '#c3d2d8',
    light: {
      lightColour: '#d8e6ea', shadowColour: '#3d5a5e', hazeColour: '#b9ccd4',
      warmCoolBalance: -0.09, expectedBalance: [-0.32, -0.03], label: 'cool',
    },
  },
  festive: {
    variant: 'festive',
    sky: ['#6fc3ee', '#93d4f2', '#d5ecd8', '#fdf3d8'],
    celestial: '#f0bd45', celestialHalo: '#fbe09a',
    cloudLit: '#ffffff', cloudMid: '#f4f9fc', cloudFar: '#e8f2f8', cloudShadow: '#cfe3ee',
    land: ['#bcd9a8', '#a3cb8d', '#8fbc78', '#74a95e', '#639653', '#4c7a40', '#3a6132'],
    water: '#6fb6cf', waterDeep: '#4f93ad', waterReflection: '#d8f0f2',
    foliageLight: '#93c46a', foliageDark: '#4c7d3c',
    earth: '#d9b878', trunk: '#845c3c',
    castShadow: '#527a4e', silhouette: '#3d5a74', mist: '#f2f7e4',
    light: {
      lightColour: '#fff0c4', shadowColour: '#5d7d8a', hazeColour: '#e4f2dc',
      warmCoolBalance: -0.03, expectedBalance: [-0.2, 0.14], label: 'balanced',
    },
  },
  minimal: {
    variant: 'minimal',
    sky: ['#d8d2c2', '#e6e1d4', '#f0ebdf', '#f7f4ec'],
    celestial: '#d9c9a8', celestialHalo: '#efe4cc',
    cloudLit: '#fbf8f1', cloudMid: '#f3efe4', cloudFar: '#efe9dc', cloudShadow: '#ddd5c2',
    land: ['#d3cdb6', '#c2bda2', '#b0b294', '#9aa37e', '#87936d', '#6e7a57', '#576345'],
    water: '#b8c4bc', waterDeep: '#93a89c', waterReflection: '#e8ece2',
    foliageLight: '#a9b08e', foliageDark: '#6e7a57',
    earth: '#c9b896', trunk: '#8a7458',
    castShadow: '#8a8a76', silhouette: '#6a6a5e', mist: '#f0ebdf',
    light: {
      lightColour: '#f7efdc', shadowColour: '#9a9584', hazeColour: '#efe9dc',
      warmCoolBalance: 0.08, expectedBalance: [0, 0.32], label: 'warm',
    },
  },
};

/** The extended graded palette for a variant (falls back to day). */
export function gradedPalette(variant: string): ExtendedScenePalette {
  return extendedScenePalettes[variant as GradeVariant] ?? extendedScenePalettes.day;
}

/** Every swatch in an extended palette, for hex-validity sweeps. */
export function paletteSwatches(p: ExtendedScenePalette): Hex[] {
  return [
    ...p.sky, p.celestial, p.celestialHalo,
    p.cloudLit, p.cloudMid, p.cloudFar, p.cloudShadow, ...p.land,
    p.water, p.waterDeep, p.waterReflection, p.foliageLight, p.foliageDark,
    p.earth, p.trunk, p.castShadow, p.silhouette, p.mist,
    p.light.lightColour, p.light.shadowColour, p.light.hazeColour,
  ];
}

/** Adapt back to the original ScenePalette shape for existing builders. */
export function toScenePalette(p: ExtendedScenePalette): ScenePalette {
  return {
    skyTop: p.sky[0], skyGlow: p.sky[3], celestial: p.celestial,
    cloud: p.cloudLit, cloudFar: p.cloudFar,
    hillFar: p.land[2], hillNear: p.land[3],
    ground: p.land[4], groundDeep: p.land[5],
    bird: p.silhouette,
  };
}

/* ---------------- Deriving an extended palette from a base palette ---------------- */

/** Darken (in HSL lightness) until value is at most `ceiling`. */
function ensureValueAtMost(hex: string, ceiling: number): Hex {
  let out = normalizeHex(hex);
  const hsl = hexToHsl(out);
  let l = hsl.l;
  while (luminance(out) > ceiling && l > 0.02) {
    l = Math.max(0.02, l - 0.02);
    out = hslToHex({ ...hsl, l });
  }
  return out;
}
/** Lighten until value is at least `floor`. */
function ensureValueAtLeast(hex: string, floor: number): Hex {
  let out = normalizeHex(hex);
  const hsl = hexToHsl(out);
  let l = hsl.l;
  while (luminance(out) < floor && l < 0.97) {
    l = Math.min(0.97, l + 0.02);
    out = hslToHex({ ...hsl, l });
  }
  return out;
}

/**
 * Extend any base ScenePalette into the richer graded form: sky steps are
 * graded mixes zenith -> glow, far land steps are hazed toward the glow,
 * the foreground deepens toward the shadow colour. Value ordering is
 * enforced step by step, so even a base palette whose near hill is lighter
 * than its far hill (raw sunset) comes out with a clean value stair.
 */
export function extendScenePalette(
  base: ScenePalette, variant: GradeVariant = 'day',
): ExtendedScenePalette {
  const ref = extendedScenePalettes[variant];
  const sky: [Hex, Hex, Hex, Hex] = [
    normalizeHex(base.skyTop),
    mixColour(base.skyTop, base.skyGlow, 0.38),
    mixColour(base.skyTop, base.skyGlow, 0.72),
    normalizeHex(base.skyGlow),
  ];
  // Enforce rising sky value even if glow is not lighter than the top.
  for (let i = 1; i < 4; i++)
    sky[i] = ensureValueAtLeast(sky[i], luminance(sky[i - 1]) + 0.012);

  const haze = mixColour(base.skyGlow, '#b8b0a8', 0.45);
  const rawLand: Hex[] = [
    mixColour(base.hillFar, haze, 0.45),
    mixColour(base.hillFar, haze, 0.22),
    normalizeHex(base.hillFar),
    normalizeHex(base.hillNear),
    normalizeHex(base.ground),
    normalizeHex(base.groundDeep),
    mixColour(base.groundDeep, ref.light.shadowColour, 0.4),
  ];
  const land = rawLand as ExtendedScenePalette['land'];
  land[0] = ensureValueAtMost(land[0], luminance(sky[3]) - 0.01);
  for (let i = 1; i < land.length; i++)
    land[i] = ensureValueAtMost(land[i], luminance(land[i - 1]) - 0.008);

  return {
    variant,
    sky,
    celestial: normalizeHex(base.celestial),
    celestialHalo: mixColour(base.celestial, base.skyGlow, 0.45),
    cloudLit: normalizeHex(base.cloud),
    cloudMid: mixColour(base.cloud, base.cloudFar, 0.5),
    cloudFar: normalizeHex(base.cloudFar),
    cloudShadow: mixColour(base.cloudFar, base.skyTop, 0.28),
    land,
    water: mixColour(base.skyTop, base.hillNear, 0.35),
    waterDeep: mixColour(base.skyTop, base.groundDeep, 0.45),
    waterReflection: mixColour(base.skyGlow, base.celestial, 0.25),
    foliageLight: mixColour(base.hillNear, base.celestial, 0.18),
    foliageDark: mixColour(base.groundDeep, ref.light.shadowColour, 0.3),
    earth: mixColour(ref.earth, base.skyGlow, 0.15),
    trunk: ref.trunk,
    castShadow: mixColour(base.groundDeep, ref.light.shadowColour, 0.45),
    silhouette: normalizeHex(base.bird),
    mist: mixColour(base.skyGlow, base.cloud, 0.4),
    light: ref.light,
  };
}

/** Extend the inbuilt base palette for a variant. */
export const extendBasePalette = (variant: GradeVariant): ExtendedScenePalette =>
  extendScenePalette(scenePalettes[variant] ?? scenePalettes.day, variant);

/* ---------------- Warm / cool balance ---------------- */

/** Typical composition area per slot, for the measured balance. */
const AREA_WEIGHTS = (p: ExtendedScenePalette): [Hex, number][] => [
  [p.sky[0], 0.1], [p.sky[1], 0.09], [p.sky[2], 0.09], [p.sky[3], 0.1],
  [p.cloudLit, 0.05], [p.cloudShadow, 0.03], [p.celestial, 0.02],
  [p.land[0], 0.05], [p.land[1], 0.05], [p.land[2], 0.06], [p.land[3], 0.07],
  [p.land[4], 0.07], [p.land[5], 0.05], [p.land[6], 0.04],
  [p.water, 0.04], [p.foliageDark, 0.03],
];

export interface WarmCoolBalance {
  /** Area-weighted measured balance, -1 cool .. +1 warm. */
  balance: number;
  /** Warmest and coolest slot temperatures — the split-tone spread. */
  warmest: number;
  coolest: number;
  label: 'warm' | 'cool' | 'balanced';
  expected: [number, number];
  withinExpected: boolean;
}

/** Measure a palette's warm/cool balance as composed, not as listed. */
export function warmCoolBalance(p: ExtendedScenePalette): WarmCoolBalance {
  const slots = AREA_WEIGHTS(p);
  const total = slots.reduce((s, [, w]) => s + w, 0);
  const temps = slots.map(([hex]) => colourTemperature(hex));
  const balance = slots.reduce(
    (s, [, w], i) => s + colourTemperature(slots[i][0]) * w, 0) / total;
  const [lo, hi] = p.light.expectedBalance;
  return {
    balance,
    warmest: Math.max(...temps),
    coolest: Math.min(...temps),
    label: balance > 0.05 ? 'warm' : balance < -0.05 ? 'cool' : 'balanced',
    expected: p.light.expectedBalance,
    withinExpected: balance >= lo && balance <= hi,
  };
}

/* ---------------- Subject palette inside the grade ---------------- */

/**
 * Per-variant grading panels (vectorColourStudio) that glaze a subject
 * colour with the scene light: sunset warms and split-tones violet
 * shadows against apricot highlights, night cools and deepens, monsoon
 * desaturates, day stays near-neutral with a breath of warmth.
 */
export const SCENE_GRADE_PANELS: Record<GradeVariant, GradePanel> = {
  day: makeGradePanel({
    temperature: 6, vibrance: 8,
    splitTone: { shadowColour: '#5d7d8a', highlightColour: '#fff3d6', shadowStrength: 10, highlightStrength: 10, balance: 0 },
  }),
  sunset: makeGradePanel({
    temperature: 34, tint: 8, contrast: 6, vibrance: 14,
    splitTone: { shadowColour: '#4a4a72', highlightColour: '#ffb877', shadowStrength: 26, highlightStrength: 30, balance: 8 },
  }),
  night: makeGradePanel({
    temperature: -38, exposure: -0.35, contrast: 8, vibrance: -6, saturation: -12,
    splitTone: { shadowColour: '#101c33', highlightColour: '#cdd8ea', shadowStrength: 30, highlightStrength: 18, balance: -10 },
  }),
  monsoon: makeGradePanel({
    temperature: -18, tint: -6, contrast: 4, vibrance: -4, saturation: -20,
    splitTone: { shadowColour: '#3d5a5e', highlightColour: '#d8e6ea', shadowStrength: 18, highlightStrength: 12, balance: -4 },
  }),
  festive: makeGradePanel({
    temperature: 12, vibrance: 20, saturation: 6,
    splitTone: { shadowColour: '#5d7d8a', highlightColour: '#fff0c4', shadowStrength: 8, highlightStrength: 12, balance: 4 },
  }),
  minimal: makeGradePanel({
    temperature: 10, contrast: -10, shadows: 14, vibrance: -14, saturation: -24,
    splitTone: { shadowColour: '#9a9584', highlightColour: '#f7efdc', shadowStrength: 12, highlightStrength: 14, balance: 6 },
  }),
};

export type SubjectRole = 'hero' | 'supporting' | 'prop';
export type AccentHarmony = 'complementary' | 'split-complementary' | 'analogous' | 'triadic';

const ACCENT_OFFSETS: Record<AccentHarmony, number> = {
  complementary: 180, 'split-complementary': 150, analogous: 40, triadic: 120,
};

export interface SubjectPalette {
  /** Base colour glazed with the scene light, value-separated. */
  base: Hex;
  /** Shade toward the scene shadow colour (coloured shadow, not black). */
  shade: Hex;
  deepShade: Hex;
  /** Tint toward the scene light colour (not white). */
  tint: Hex;
  highlight: Hex;
  /** Darkest harmonised outline colour. */
  outline: Hex;
  /** Small-area high-chroma focal accent, harmony hue from the base. */
  accent: Hex;
  accentShade: Hex;
  accentTint: Hex;
  harmony: AccentHarmony;
  /** Hue distance base -> accent, degrees (the harmony interval). */
  accentHueDistance: number;
  /** Background the subject was separated from (mid land). */
  backgroundRef: Hex;
  /** |value(base) - value(background)| actually achieved. */
  valueSeparation: number;
  /** Separation the derivation aimed for. */
  separationTarget: number;
}

export interface SubjectOptions {
  role?: SubjectRole;
  harmony?: AccentHarmony;
  /** Override the value-separation target (default by role). */
  separationTarget?: number;
}

const SEPARATION_BY_ROLE: Record<SubjectRole, number> = {
  hero: 0.14, supporting: 0.1, prop: 0.07,
};

/** Push a colour's value away from a background value until separated. */
function separateValue(hex: string, backgroundValue: number, target: number): Hex {
  let out = normalizeHex(hex);
  if (Math.abs(luminance(out) - backgroundValue) >= target) return out;
  // Move in whichever direction the colour already leans (ties go darker,
  // the usual figure-against-land read); flip if that direction runs out.
  const hsl = hexToHsl(out);
  const directions = luminance(out) > backgroundValue ? [1, -1] : [-1, 1];
  for (const dir of directions) {
    let l = hsl.l;
    for (let i = 0; i < 40; i++) {
      l = clamp(l + dir * 0.025, 0.06, 0.92);
      out = hslToHex({ ...hsl, l });
      if (Math.abs(luminance(out) - backgroundValue) >= target) return out;
      if (l <= 0.06 || l >= 0.92) break;
    }
  }
  return out;
}

/**
 * Derive a subject palette inside the scene grade. The base colour keeps
 * its identity but takes the scene light; shade/tint/highlight/outline
 * are one value family around it; the accent sits at a harmony interval
 * with boosted chroma, ready for small-area focal placement.
 */
export function deriveSubjectPalette(
  scene: ExtendedScenePalette | GradeVariant | string,
  baseColour: string,
  opts: SubjectOptions = {},
): SubjectPalette {
  const p = typeof scene === 'string' ? gradedPalette(scene) : scene;
  const role = opts.role ?? 'hero';
  const harmony = opts.harmony ?? 'complementary';
  const target = opts.separationTarget ?? SEPARATION_BY_ROLE[role];

  const backgroundRef = mixColour(p.land[3], p.land[4], 0.5);
  const bgValue = luminance(backgroundRef);

  // 1. Glaze with the scene light, then 2. separate by value.
  const glazed = gradeColour(normalizeHex(baseColour), SCENE_GRADE_PANELS[p.variant]);
  const base = separateValue(glazed, bgValue, target);

  // 3. One value family: shade -> scene shadow, tint -> scene light.
  //    Ordering is enforced, because the light/shadow colours themselves
  //    can cross a very pale or very dark base (a cream subject at sunset
  //    is lighter than the apricot light that glazes it).
  const baseValue = luminance(base);
  const shade = ensureValueAtMost(
    mixColour(base, p.light.shadowColour, 0.34), baseValue - 0.03);
  const deepShade = ensureValueAtMost(
    mixColour(base, p.light.shadowColour, 0.62), luminance(shade) - 0.03);
  const tint = ensureValueAtLeast(
    mixColour(base, p.light.lightColour, 0.34), baseValue + 0.03);
  const highlight = ensureValueAtLeast(
    mixColour(base, p.light.lightColour, 0.62), luminance(tint) + 0.03);
  const outline = ensureValueAtMost(
    mixColour(deepShade, p.light.shadowColour, 0.5), luminance(deepShade) - 0.02);

  // 4. Accent at the harmony interval, chroma boosted, value separated
  //    from the same background so the focal note reads at small area.
  const baseHsl = hexToHsl(base);
  const accentHue = baseHsl.h + ACCENT_OFFSETS[harmony];
  let accent = hslToHex({
    h: accentHue,
    s: clamp(Math.max(baseHsl.s + 0.18, 0.62), 0, 0.92),
    l: clamp(baseHsl.l, 0.34, 0.66),
  });
  accent = gradeColour(accent, SCENE_GRADE_PANELS[p.variant]);
  // Re-pin the hue after glazing so the harmony interval stays exact, and
  // restore focal chroma: the accent is the one note that keeps its
  // saturation through the grade (that is what makes small area work).
  for (let i = 0; i < 2; i++) {
    const glazedAccent = hexToHsl(accent);
    accent = hslToHex({
      h: accentHue, s: Math.max(glazedAccent.s, 0.8), l: glazedAccent.l,
    });
    accent = separateValue(accent, bgValue, Math.max(target, 0.1));
  }

  return {
    base, shade, deepShade, tint, highlight, outline,
    accent,
    accentShade: ensureValueAtMost(
      mixColour(accent, p.light.shadowColour, 0.36), luminance(accent) - 0.03),
    accentTint: ensureValueAtLeast(
      mixColour(accent, p.light.lightColour, 0.36), luminance(accent) + 0.03),
    harmony,
    accentHueDistance: hueDistance(base, accent),
    backgroundRef,
    valueSeparation: Math.abs(luminance(base) - bgValue),
    separationTarget: target,
  };
}

/* ---------------- Accent placement rules ---------------- */

/** The 60-30-10 discipline, with the focal accent kept far under 10%. */
export const ACCENT_AREA_RULES = {
  dominant: 0.6,
  supporting: 0.3,
  accentMax: 0.1,
  /** Focal accent window: below min it vanishes, above max it shouts. */
  focalMin: 0.015,
  focalMax: 0.06,
} as const;

export interface AccentGuidance {
  accent: Hex;
  background: Hex;
  chroma: number;
  /** Value separation from the background it will sit on. */
  valueSeparation: number;
  /** Largest fraction of frame area this accent may occupy. */
  maxAreaFraction: number;
  /** Recommended focal area for this chroma/contrast. */
  recommendedAreaFraction: number;
  minAreaFraction: number;
  /** Where the accent earns its keep. */
  placementZones: string[];
  avoidZones: string[];
  rule: string;
}

/**
 * How much area an accent may take: the higher its chroma and value
 * contrast against its background, the smaller it must stay. A muted
 * accent may spread toward the full 10%; a vivid focal note is held to
 * a few percent of the frame.
 */
export function accentPlacementGuidance(
  accent: string, background: string,
): AccentGuidance {
  const a = normalizeHex(accent), bg = normalizeHex(background);
  const chroma = chromaOf(a);
  const separation = Math.abs(luminance(a) - luminance(bg));
  const maxAreaFraction = clamp(
    ACCENT_AREA_RULES.accentMax - chroma * 0.085 - separation * 0.05,
    ACCENT_AREA_RULES.focalMin, ACCENT_AREA_RULES.accentMax);
  return {
    accent: a, background: bg, chroma, valueSeparation: separation,
    maxAreaFraction,
    recommendedAreaFraction: clamp(
      maxAreaFraction * 0.55, ACCENT_AREA_RULES.focalMin, ACCENT_AREA_RULES.focalMax),
    minAreaFraction: ACCENT_AREA_RULES.focalMin,
    placementZones: [
      'on the subject (garment detail, held object, marking)',
      'at a rule-of-thirds intersection',
      'foreground edge, leading the eye to the subject',
    ],
    avoidZones: [
      'large background fields (sky, far ridge)',
      'repeated evenly across the frame (it stops being a focal note)',
      'clipped by the frame edge',
    ],
    rule: '60% dominant grade, 30% supporting colour, accent under 10% — '
      + 'a high-chroma focal accent lives at 1.5-6% of frame area.',
  };
}

export interface AccentPlacementInput {
  accent: string;
  background: string;
  /** Fraction of frame area the accent occupies, 0..1. */
  areaFraction: number;
  /** Centre of the accent mass, normalized frame coords 0..1. */
  position?: { x: number; y: number };
}
export interface AccentPlacementResult {
  ok: boolean;
  issues: string[];
  guidance: AccentGuidance;
}

const THIRDS = [1 / 3, 2 / 3].flatMap(x => [1 / 3, 2 / 3].map(y => ({ x, y })));

/** Check a planned accent placement against the small-area focal rules. */
export function validateAccentPlacement(
  input: AccentPlacementInput,
): AccentPlacementResult {
  const guidance = accentPlacementGuidance(input.accent, input.background);
  const issues: string[] = [];
  if (input.areaFraction > guidance.maxAreaFraction)
    issues.push(
      `accent area ${(input.areaFraction * 100).toFixed(1)}% exceeds `
      + `${(guidance.maxAreaFraction * 100).toFixed(1)}% for its chroma — shrink it or mute it`);
  if (input.areaFraction < 0.008)
    issues.push('accent area under 0.8% will not read as a focal note');
  if (guidance.chroma < 0.18)
    issues.push('accent chroma too low to carry a focal point — raise saturation');
  if (guidance.valueSeparation < 0.06)
    issues.push('accent value too close to its background — separate by value, not hue alone');
  if (input.position) {
    const { x, y } = input.position;
    if (x < 0.06 || x > 0.94 || y < 0.06 || y > 0.94)
      issues.push('accent centre too close to the frame edge — it will clip');
    const nearestThird = Math.min(
      ...THIRDS.map(t => Math.hypot(t.x - x, t.y - y)));
    if (nearestThird > 0.3)
      issues.push('accent sits away from every thirds intersection — weak focal placement');
  }
  return { ok: issues.length === 0, issues, guidance };
}

/* ---------------- Value-structure audit ---------------- */

export interface AuditCheck {
  id: string;
  label: string;
  pass: boolean;
  severity: 'critical' | 'advisory';
  /** Measured quantity behind the verdict, where one exists. */
  measured?: number;
  detail: string;
}

export interface ValueAudit {
  variant: GradeVariant;
  /** All critical checks pass. */
  pass: boolean;
  /** Fraction of checks passed, critical weighted double. */
  score: number;
  checks: AuditCheck[];
  issues: string[];
  warmCool: WarmCoolBalance;
  /** Lightest and darkest values in the grade. */
  valueRange: { lightest: Hex; darkest: Hex; span: number };
}

const strictlyRising = (hexes: Hex[]) =>
  hexes.every((h, i) => i === 0 || luminance(h) > luminance(hexes[i - 1]));
const strictlyFalling = (hexes: Hex[]) =>
  hexes.every((h, i) => i === 0 || luminance(h) < luminance(hexes[i - 1]));

/**
 * Audit a graded palette (and optionally a derived subject in it):
 * sky value rises to the horizon, land value falls ridge -> foreground,
 * the horizon steps down into the far ridge, clouds order lit -> shadow,
 * the subject separates from its background by value, the accent is the
 * highest-chroma note and small-area disciplined, and the warm/cool
 * balance sits where the variant intends it.
 */
export function auditValueStructure(
  scene: ExtendedScenePalette,
  subject?: SubjectPalette,
): ValueAudit {
  const checks: AuditCheck[] = [];
  const add = (c: AuditCheck) => checks.push(c);
  const swatches = paletteSwatches(scene);

  add({
    id: 'hex-validity', label: 'Every swatch is a valid hex colour',
    pass: swatches.every(isHex), severity: 'critical',
    measured: swatches.length,
    detail: `${swatches.length} swatches checked`,
  });
  add({
    id: 'sky-value-order', label: 'Sky value rises zenith -> horizon (4 steps)',
    pass: strictlyRising([...scene.sky]), severity: 'critical',
    measured: luminance(scene.sky[3]) - luminance(scene.sky[0]),
    detail: scene.sky.map(h => luminance(h).toFixed(3)).join(' -> '),
  });
  // Hue steps weighted by chroma: a pale cream horizon can sit 100deg of
  // hue from the blue above it yet read as a gentle warming, because at
  // low chroma hue barely registers. Saturated steps must stay gradual.
  const skyHueSteps = [0, 1, 2].map(i => {
    const raw = hueDistance(scene.sky[i], scene.sky[i + 1]);
    const weight = clamp(Math.min(chromaOf(scene.sky[i]), chromaOf(scene.sky[i + 1])) * 3, 0, 1);
    return raw * weight;
  });
  add({
    id: 'sky-hue-journey', label: 'Sky hue journey is gradual (no hue jump)',
    pass: Math.max(...skyHueSteps) <= 48, severity: 'advisory',
    measured: Math.max(...skyHueSteps),
    detail: `largest chroma-weighted adjacent hue step ${Math.max(...skyHueSteps).toFixed(0)}deg`,
  });
  add({
    id: 'land-value-order', label: 'Land value falls ridge -> foreground (7 steps)',
    pass: strictlyFalling([...scene.land]), severity: 'critical',
    measured: luminance(scene.land[0]) - luminance(scene.land[6]),
    detail: scene.land.map(h => luminance(h).toFixed(3)).join(' -> '),
  });
  add({
    id: 'horizon-step', label: 'Horizon steps down into the far ridge',
    pass: luminance(scene.land[0]) < luminance(scene.sky[3]),
    severity: 'critical',
    measured: luminance(scene.sky[3]) - luminance(scene.land[0]),
    detail: `horizon ${luminance(scene.sky[3]).toFixed(3)} vs ridge ${luminance(scene.land[0]).toFixed(3)}`,
  });
  add({
    id: 'cloud-value-order', label: 'Clouds order lit -> mid -> far -> shadow',
    pass: strictlyFalling(
      [scene.cloudLit, scene.cloudMid, scene.cloudFar, scene.cloudShadow]),
    severity: 'advisory',
    detail: 'lit cloud is the lightest sky note, shadow the darkest',
  });
  add({
    id: 'atmospheric-chroma', label: 'Far ridge is hazier (lower chroma) than near ground',
    pass: chromaOf(scene.land[0]) < chromaOf(scene.land[4]),
    severity: 'advisory',
    measured: chromaOf(scene.land[4]) - chromaOf(scene.land[0]),
    detail: `ridge chroma ${chromaOf(scene.land[0]).toFixed(2)} vs ground ${chromaOf(scene.land[4]).toFixed(2)}`,
  });

  const warmCool = warmCoolBalance(scene);
  add({
    id: 'warm-cool-balance', label: `Warm/cool balance holds for ${scene.variant}`,
    pass: warmCool.withinExpected, severity: 'critical',
    measured: warmCool.balance,
    detail: `measured ${warmCool.balance.toFixed(2)} (${warmCool.label}), `
      + `expected ${warmCool.expected[0]}..${warmCool.expected[1]}, `
      + `split spread ${warmCool.coolest.toFixed(2)}..${warmCool.warmest.toFixed(2)}`,
  });

  const sorted = [...swatches].sort((a, b) => luminance(a) - luminance(b));
  const darkest = sorted[0], lightest = sorted[sorted.length - 1];
  add({
    id: 'value-range', label: 'Grade spans a usable value range',
    pass: luminance(lightest) - luminance(darkest) >= 0.35,
    severity: 'advisory',
    measured: luminance(lightest) - luminance(darkest),
    detail: `${darkest} (${luminance(darkest).toFixed(2)}) .. ${lightest} (${luminance(lightest).toFixed(2)})`,
  });

  if (subject) {
    add({
      id: 'subject-separation', label: 'Subject separates from background by value',
      pass: subject.valueSeparation >= subject.separationTarget - 1e-6,
      severity: 'critical',
      measured: subject.valueSeparation,
      detail: `base ${subject.base} vs background ${subject.backgroundRef}: `
        + `value gap ${subject.valueSeparation.toFixed(3)} (target ${subject.separationTarget})`,
    });
    const skyGap = Math.abs(luminance(subject.base) - luminance(scene.sky[2]));
    add({
      id: 'subject-sky-separation', label: 'Subject head separates from the sky behind it',
      pass: skyGap >= 0.06
        || Math.abs(luminance(subject.outline) - luminance(scene.sky[2])) >= 0.1,
      severity: 'advisory',
      measured: skyGap,
      detail: `base vs lower sky value gap ${skyGap.toFixed(3)} (outline carries it if small)`,
    });
    add({
      id: 'subject-value-family', label: 'Subject family orders highlight -> tint -> base -> shade -> deep -> outline',
      pass: strictlyFalling([
        subject.highlight, subject.tint, subject.base,
        subject.shade, subject.deepShade, subject.outline,
      ]),
      severity: 'critical',
      detail: 'one value family around the glazed base',
    });
    const guidance = accentPlacementGuidance(subject.accent, subject.backgroundRef);
    add({
      id: 'accent-chroma', label: 'Accent is the high-chroma focal note',
      pass: chromaOf(subject.accent) >= 0.38
        && chromaOf(subject.accent) >= chromaOf(subject.base) * 0.75,
      severity: 'critical',
      measured: chromaOf(subject.accent),
      detail: `accent chroma ${chromaOf(subject.accent).toFixed(2)} vs base ${chromaOf(subject.base).toFixed(2)}`,
    });
    add({
      id: 'accent-area', label: 'Accent area guidance keeps it a small focal note',
      pass: guidance.maxAreaFraction <= ACCENT_AREA_RULES.accentMax
        && guidance.recommendedAreaFraction <= ACCENT_AREA_RULES.focalMax,
      severity: 'critical',
      measured: guidance.recommendedAreaFraction,
      detail: `recommended ${(guidance.recommendedAreaFraction * 100).toFixed(1)}% of frame, `
        + `max ${(guidance.maxAreaFraction * 100).toFixed(1)}%`,
    });
    const expectedDistance = ACCENT_OFFSETS[subject.harmony];
    const expectedGap = Math.min(expectedDistance, 360 - expectedDistance);
    add({
      id: 'accent-harmony', label: `Accent sits at the ${subject.harmony} interval`,
      pass: Math.abs(subject.accentHueDistance - expectedGap) <= 6,
      severity: 'advisory',
      measured: subject.accentHueDistance,
      detail: `hue distance ${subject.accentHueDistance.toFixed(0)}deg, expected ${expectedGap}deg`,
    });
  }

  const weight = (c: AuditCheck) => (c.severity === 'critical' ? 2 : 1);
  const score = checks.reduce((s, c) => s + (c.pass ? weight(c) : 0), 0)
    / checks.reduce((s, c) => s + weight(c), 0);
  return {
    variant: scene.variant,
    pass: checks.filter(c => c.severity === 'critical').every(c => c.pass),
    score,
    checks,
    issues: checks.filter(c => !c.pass).map(c => `${c.label}: ${c.detail}`),
    warmCool,
    valueRange: { lightest, darkest, span: luminance(lightest) - luminance(darkest) },
  };
}

/** Convenience: audit a variant, deriving a subject from a base colour. */
export function auditGradedPalette(
  variant: GradeVariant | string, subjectBase?: string,
): ValueAudit {
  const scene = gradedPalette(variant);
  return auditValueStructure(
    scene, subjectBase ? deriveSubjectPalette(scene, subjectBase) : undefined);
}
