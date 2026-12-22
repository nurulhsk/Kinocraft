/**
 * Scene-template composition intelligence — pure, deterministic, offline.
 *
 * Flat illustration only: depth is expressed by layer order, scale of
 * parallax movement, and palette value/saturation steps — never by 3D
 * geometry. All coordinates are normalised to the frame (0..1 on both
 * axes, origin top-left, positions are part centres) so a template can be
 * rendered at any resolution or aspect without recomposing.
 *
 * Five cooperating pieces, each usable on its own:
 *  1. Layout — grid / rule-of-thirds placement with bounded relaxation
 *     that pushes overlapping parts apart (pinned and important parts
 *     move least; parts in well-separated depth bands may overlap, as
 *     layered flat artwork intends).
 *  2. Depth layering — back-to-front layer order plus a parallax factor
 *     per part (far parts drift least under camera movement).
 *  3. Palette harmony — analogous / complementary / split / triadic /
 *     monochromatic assignment from one base hue, with value steps so
 *     far parts sit paler and quieter than near parts.
 *  4. Density budget — how many parts (and how much declared complexity)
 *     a segment may carry, from its duration and energy, hard-capped by
 *     a low-end performance tier.
 *  5. Setting continuity — across consecutive segments, which parts
 *     persist, which crossfade, and which enter/exit.
 *
 * `composeTemplateScene` runs 4 -> 1 -> 2 -> 3 in one call.
 * No randomness, no clock, no I/O: same input, same output, always.
 */

// ---------------------------------------------------------------- types

export type TemplatePartRole =
  | 'background' | 'setting' | 'support' | 'prop' | 'hero' | 'accent' | 'foreground';

export interface TemplatePartInput {
  id: string;
  role?: TemplatePartRole;
  /** Size as a fraction of frame width / height, each in (0, 1]. */
  width: number;
  height: number;
  /** 0 = farthest background, 1 = nearest foreground. Defaults by role. */
  depth?: number;
  /** 0..1; important parts claim thirds slots first and move least. */
  importance?: number;
  /** Preferred centre (normalised). Honoured as the starting position. */
  anchor?: { x: number; y: number };
  /** Pinned parts never move during overlap relaxation. */
  pinned?: boolean;
  /** Declared render cost units for the density budget. Defaults by role. */
  complexity?: number;
  /** Parts sharing a setting key belong to the same place. */
  settingKey?: string;
}

export interface PlacedTemplatePart {
  id: string;
  role: TemplatePartRole;
  /** Centre, normalised to the frame. */
  x: number;
  y: number;
  left: number;
  top: number;
  width: number;
  height: number;
  depth: number;
  /** Back-to-front draw order; 0 is drawn first. */
  layer: number;
  /** Camera-drift multiplier: far layers move least. In [0.12, 1]. */
  parallaxFactor: number;
  importance: number;
  complexity: number;
  gridCell: { col: number; row: number };
  /** Distance from the centre to the nearest rule-of-thirds crossing. */
  thirdsDistance: number;
  settingKey?: string;
}

export interface TemplateLayoutOptions {
  /** Inset kept clear at frame edges (normalised). Default 0.02. */
  margin?: number;
  gridColumns?: number;
  gridRows?: number;
  /** Clear space demanded between same-band parts. Default 0.012. */
  minGap?: number;
  /** Relaxation passes; hard-bounded, see MAX_RELAXATION_ITERATIONS. */
  relaxationIterations?: number;
}

export interface TemplateLayoutResult {
  /** Sorted back-to-front by layer. */
  parts: PlacedTemplatePart[];
  /** Effective overlap area (frame-fraction^2) before / after relaxation. */
  overlapAreaBefore: number;
  overlapAreaAfter: number;
  iterationsUsed: number;
  converged: boolean;
}

export type HarmonyScheme =
  | 'analogous' | 'complementary' | 'split-complementary' | 'triadic' | 'monochromatic';

export type PaletteRole = 'ground' | 'support' | 'focal' | 'accent' | 'frame';

export interface AssignedPartColour {
  id: string;
  paletteRole: PaletteRole;
  /** Degrees in [0, 360). */
  hue: number;
  /** HSL saturation / lightness in [0, 1]. */
  saturation: number;
  lightness: number;
  hex: string;
  /** Integer value band: 4 = farthest/palest, 0 = nearest/deepest. */
  valueStep: number;
  depth: number;
}

export type PerformanceTier = 'low' | 'standard' | 'high';

export interface DensityBudgetInput {
  durationSec: number;
  /** 0 = calm narration beat, 1 = peak action. */
  energy: number;
  performanceTier?: PerformanceTier;
  requestedParts?: number;
}

export interface DensityBudget {
  tier: PerformanceTier;
  maxParts: number;
  maxComplexity: number;
  maxAnimatedParts: number;
  recommendedParts: number;
  /** True when the caller asked for more parts than the budget allows. */
  overRequested: boolean;
  reasons: string[];
}

export interface ContinuitySegment {
  id: string;
  settingKey: string;
  parts: Array<{ id: string; role?: TemplatePartRole; settingKey?: string }>;
  /** Force a hard cut into this segment instead of persist/crossfade. */
  hardCutBefore?: boolean;
}

export interface SettingTransition {
  fromSegmentId: string;
  toSegmentId: string;
  kind: 'persist' | 'crossfade' | 'cut';
  /** Same part id on both sides: identity (and placement) carries over. */
  persistPartIds: string[];
  /** Setting/background parts leaving / arriving: fade, don't pop. */
  crossfadeOutPartIds: string[];
  crossfadeInPartIds: string[];
  /** Non-setting parts simply leaving / arriving. */
  exitPartIds: string[];
  enterPartIds: string[];
  crossfadeDurationSec: number;
  /** 1 = identical staging, 0 = nothing carries over. */
  continuityScore: number;
}

// ------------------------------------------------------------ constants

export const MAX_RELAXATION_ITERATIONS = 64;
/** Depth bands farther apart than this may overlap on purpose (layering). */
export const OVERLAP_DEPTH_TOLERANCE = 0.35;

export const ROLE_DEPTH: Record<TemplatePartRole, number> = {
  background: 0, setting: 0.25, support: 0.5, prop: 0.6,
  hero: 0.75, accent: 0.85, foreground: 1,
};

const ROLE_COMPLEXITY: Record<TemplatePartRole, number> = {
  background: 2, setting: 3, support: 3, prop: 2, hero: 5, accent: 1, foreground: 2,
};

/** Hard ceilings per tier — a low-end machine never exceeds these. */
export const TEMPLATE_PERFORMANCE_CAPS: Record<
  PerformanceTier, { maxParts: number; maxComplexity: number; maxAnimatedParts: number }
> = {
  low: { maxParts: 8, maxComplexity: 24, maxAnimatedParts: 4 },
  standard: { maxParts: 14, maxComplexity: 48, maxAnimatedParts: 8 },
  high: { maxParts: 22, maxComplexity: 80, maxAnimatedParts: 14 },
};

// -------------------------------------------------------------- helpers

const clamp = (v: number, lo: number, hi: number) =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
const round6 = (v: number) => Math.round(v * 1e6) / 1e6;
const byId = (a: { id: string }, b: { id: string }) =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

function validateParts(parts: readonly TemplatePartInput[]): void {
  const seen = new Set<string>();
  for (const p of parts) {
    if (!p.id) throw new Error('Template part needs an id.');
    if (seen.has(p.id)) throw new Error(`Duplicate template part id: ${p.id}`);
    seen.add(p.id);
    if (!(p.width > 0) || !(p.height > 0) || !Number.isFinite(p.width) || !Number.isFinite(p.height))
      throw new Error(`Template part ${p.id} needs a positive finite width and height.`);
  }
}

const roleOf = (p: TemplatePartInput): TemplatePartRole => p.role ?? 'support';
const depthOf = (p: TemplatePartInput) => clamp(p.depth ?? ROLE_DEPTH[roleOf(p)], 0, 1);
const importanceOf = (p: TemplatePartInput) =>
  clamp(p.importance ?? (roleOf(p) === 'hero' ? 1 : 0.5), 0, 1);
const complexityOf = (p: TemplatePartInput) =>
  Math.max(0, Number.isFinite(p.complexity) ? (p.complexity as number) : ROLE_COMPLEXITY[roleOf(p)]);

/** Parallax drift for a depth: far layers barely move, near layers track
 *  the camera. Slightly convex so mid-ground stays calm. */
export function parallaxFactorForDepth(depth: number): number {
  const d = clamp(depth, 0, 1);
  return round6(0.12 + 0.88 * Math.pow(d, 1.35));
}

export function ruleOfThirdsPoints(): Array<{ x: number; y: number; label: string }> {
  const t = 1 / 3, u = 2 / 3;
  return [
    { x: t, y: u, label: 'lower-left' },
    { x: u, y: u, label: 'lower-right' },
    { x: t, y: t, label: 'upper-left' },
    { x: u, y: t, label: 'upper-right' },
  ];
}

// --------------------------------------------------------------- layout

interface WorkingPart {
  input: TemplatePartInput;
  role: TemplatePartRole;
  depth: number;
  importance: number;
  width: number;
  height: number;
  x: number;
  y: number;
  pinned: boolean;
}

const SCENERY_ROLES: ReadonlySet<TemplatePartRole> = new Set(['background', 'setting', 'foreground']);

/** Overlap that actually reads as a collision: scenery (background,
 *  setting, foreground framing) is what actors stand on and in front of,
 *  so it layers by design; actor parts in well-separated depth bands
 *  layer on purpose too. Only same-band actors collide. */
function pairOverlap(a: WorkingPart, b: WorkingPart, gap: number): { ox: number; oy: number } {
  if (SCENERY_ROLES.has(a.role) || SCENERY_ROLES.has(b.role)) return { ox: 0, oy: 0 };
  if (Math.abs(a.depth - b.depth) > OVERLAP_DEPTH_TOLERANCE) return { ox: 0, oy: 0 };
  const ox = (a.width + b.width) / 2 + gap - Math.abs(a.x - b.x);
  const oy = (a.height + b.height) / 2 + gap - Math.abs(a.y - b.y);
  return ox > 0 && oy > 0 ? { ox, oy } : { ox: 0, oy: 0 };
}

/** Total effective overlap area of placed parts (frame-fraction^2). */
export function totalOverlapArea(
  parts: ReadonlyArray<Pick<PlacedTemplatePart, 'x' | 'y' | 'width' | 'height' | 'depth' | 'role'>>,
): number {
  let total = 0;
  for (let i = 0; i < parts.length; i++)
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i], b = parts[j];
      if (SCENERY_ROLES.has(a.role) || SCENERY_ROLES.has(b.role)) continue;
      if (Math.abs(a.depth - b.depth) > OVERLAP_DEPTH_TOLERANCE) continue;
      const ox = (a.width + b.width) / 2 - Math.abs(a.x - b.x);
      const oy = (a.height + b.height) / 2 - Math.abs(a.y - b.y);
      if (ox > 0 && oy > 0) total += ox * oy;
    }
  return round6(total);
}

function placementSlots(cols: number, rows: number): Array<{ x: number; y: number }> {
  const slots = ruleOfThirdsPoints().map(({ x, y }) => ({ x, y }));
  slots.push({ x: 0.5, y: 0.5 });
  const cells: Array<{ x: number; y: number; d: number }> = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) / cols, y = (r + 0.5) / rows;
      const d = Math.min(...slots.map(s => Math.hypot(s.x - x, s.y - y)));
      cells.push({ x, y, d });
    }
  // Grid cells nearest a thirds crossing first; row-major tie-break keeps
  // the order deterministic and reading-friendly.
  cells.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
  for (const cell of cells)
    if (slots.every(s => Math.hypot(s.x - cell.x, s.y - cell.y) > 0.06))
      slots.push({ x: cell.x, y: cell.y });
  return slots;
}

const ROLE_ANCHOR: Partial<Record<TemplatePartRole, { x: number; y: number }>> = {
  background: { x: 0.5, y: 0.5 },
  setting: { x: 0.5, y: 0.72 },
  foreground: { x: 0.5, y: 0.94 },
};

/**
 * Place parts on the grid / rule-of-thirds, then relax overlaps away.
 * Relaxation is bounded three ways: at most MAX_RELAXATION_ITERATIONS
 * passes, fewer for large part counts (pairwise work stays capped), and
 * it stops as soon as effective overlap reaches zero.
 */
export function placeTemplateParts(
  parts: readonly TemplatePartInput[],
  options: TemplateLayoutOptions = {},
): TemplateLayoutResult {
  validateParts(parts);
  const margin = clamp(options.margin ?? 0.02, 0, 0.25);
  const cols = Math.max(1, Math.min(8, Math.round(options.gridColumns ?? 4)));
  const rows = Math.max(1, Math.min(8, Math.round(options.gridRows ?? 3)));
  const gap = clamp(options.minGap ?? 0.012, 0, 0.1);
  const slots = placementSlots(cols, rows);

  const work: WorkingPart[] = parts.map(input => ({
    input,
    role: roleOf(input),
    depth: depthOf(input),
    importance: importanceOf(input),
    width: clamp(input.width, 0.01, 1),
    height: clamp(input.height, 0.01, 1),
    x: 0.5, y: 0.5,
    pinned: input.pinned ?? false,
  }));

  // Claim slots in priority order: hero first, then importance, then id.
  const claimOrder = [...work].sort((a, b) =>
    Number(b.role === 'hero') - Number(a.role === 'hero') ||
    b.importance - a.importance || byId(a.input, b.input));
  let slotIndex = 0;
  for (const w of claimOrder) {
    const anchor = w.input.anchor ?? ROLE_ANCHOR[w.role];
    if (anchor) {
      w.x = clamp(anchor.x, 0, 1);
      w.y = clamp(anchor.y, 0, 1);
    } else {
      const slot = slots[slotIndex % slots.length];
      const ring = Math.floor(slotIndex / slots.length);
      // Overflow parts spiral half a cell out from their slot, golden-angle
      // stepped, so extra parts never start exactly on top of each other.
      const angle = ring * 2.399963;
      w.x = slot.x + (ring ? Math.cos(angle) * 0.09 * ring : 0);
      w.y = slot.y + (ring ? Math.sin(angle) * 0.09 * ring : 0);
      slotIndex++;
    }
  }

  const clampInside = (w: WorkingPart) => {
    const hx = Math.min(w.width / 2, 0.5), hy = Math.min(w.height / 2, 0.5);
    w.x = w.width >= 1 - 2 * margin ? 0.5 : clamp(w.x, margin + hx, 1 - margin - hx);
    w.y = w.height >= 1 - 2 * margin ? 0.5 : clamp(w.y, margin + hy, 1 - margin - hy);
  };
  work.forEach(clampInside);

  const overlapOf = () => {
    let total = 0;
    for (let i = 0; i < work.length; i++)
      for (let j = i + 1; j < work.length; j++) {
        const { ox, oy } = pairOverlap(work[i], work[j], 0);
        total += ox * oy;
      }
    return total;
  };
  const overlapAreaBefore = overlapOf();

  const requested = Math.round(options.relaxationIterations ?? 48);
  const workCap = work.length > 1
    ? Math.max(8, Math.floor(24000 / (work.length * work.length)))
    : MAX_RELAXATION_ITERATIONS;
  const maxIterations = clamp(Math.min(requested, MAX_RELAXATION_ITERATIONS, workCap), 0, MAX_RELAXATION_ITERATIONS);

  let iterationsUsed = 0;
  for (let iter = 0; iter < maxIterations; iter++) {
    if (overlapOf() <= 1e-9) break;
    iterationsUsed++;
    for (let i = 0; i < work.length; i++)
      for (let j = i + 1; j < work.length; j++) {
        const a = work[i], b = work[j];
        const { ox, oy } = pairOverlap(a, b, gap);
        if (!ox && !oy) continue;
        // Move shares: pinned parts never move; important parts move least.
        const wa = a.pinned ? 0 : 1.05 - a.importance;
        const wb = b.pinned ? 0 : 1.05 - b.importance;
        if (wa + wb === 0) continue;
        const shareA = wa / (wa + wb), shareB = wb / (wa + wb);
        const dx = b.x - a.x, dy = b.y - a.y;
        if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
          // Coincident centres: separate along a deterministic golden-angle
          // direction derived from the pair's positions in id order.
          const angle = (j - i) * 2.399963 + i * 0.7;
          const push = Math.min(ox, oy) / 2 + gap / 2;
          a.x -= Math.cos(angle) * push * 2 * shareA;
          a.y -= Math.sin(angle) * push * 2 * shareA;
          b.x += Math.cos(angle) * push * 2 * shareB;
          b.y += Math.sin(angle) * push * 2 * shareB;
        } else if (ox < oy) {
          const sign = dx >= 0 ? 1 : -1;
          a.x -= sign * ox * shareA;
          b.x += sign * ox * shareB;
        } else {
          const sign = dy >= 0 ? 1 : -1;
          a.y -= sign * oy * shareA;
          b.y += sign * oy * shareB;
        }
        clampInside(a);
        clampInside(b);
      }
  }

  const overlapAreaAfter = overlapOf();
  const thirds = ruleOfThirdsPoints();
  const layered = [...work].sort((a, b) =>
    a.depth - b.depth ||
    ROLE_DEPTH[a.role] - ROLE_DEPTH[b.role] ||
    a.importance - b.importance ||
    byId(a.input, b.input));

  return {
    parts: layered.map((w, layer) => ({
      id: w.input.id,
      role: w.role,
      x: round6(w.x),
      y: round6(w.y),
      left: round6(w.x - w.width / 2),
      top: round6(w.y - w.height / 2),
      width: round6(w.width),
      height: round6(w.height),
      depth: round6(w.depth),
      layer,
      parallaxFactor: parallaxFactorForDepth(w.depth),
      importance: round6(w.importance),
      complexity: complexityOf(w.input),
      gridCell: {
        col: clamp(Math.floor(w.x * cols), 0, cols - 1),
        row: clamp(Math.floor(w.y * rows), 0, rows - 1),
      },
      thirdsDistance: round6(Math.min(...thirds.map(t => Math.hypot(t.x - w.x, t.y - w.y)))),
      ...(w.input.settingKey ? { settingKey: w.input.settingKey } : {}),
    })),
    overlapAreaBefore: round6(overlapAreaBefore),
    overlapAreaAfter: round6(overlapAreaAfter),
    iterationsUsed,
    converged: overlapAreaAfter <= 1e-6,
  };
}

/** Back-to-front layer order + parallax for parts, without layout. */
export function layerTemplateParts(
  parts: readonly TemplatePartInput[],
): Array<{ id: string; role: TemplatePartRole; depth: number; layer: number; parallaxFactor: number }> {
  validateParts(parts);
  return parts
    .map(p => ({ id: p.id, role: roleOf(p), depth: depthOf(p), importance: importanceOf(p) }))
    .sort((a, b) =>
      a.depth - b.depth || ROLE_DEPTH[a.role] - ROLE_DEPTH[b.role] ||
      a.importance - b.importance || byId(a, b))
    .map((p, layer) => ({
      id: p.id, role: p.role, depth: round6(p.depth), layer,
      parallaxFactor: parallaxFactorForDepth(p.depth),
    }));
}

// -------------------------------------------------------------- palette

export function hslToHex(hue: number, saturation: number, lightness: number): string {
  const h = (((hue % 360) + 360) % 360) / 360;
  const s = clamp(saturation, 0, 1), l = clamp(lightness, 0, 1);
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const v = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * v).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

const PALETTE_ROLE: Record<TemplatePartRole, PaletteRole> = {
  background: 'ground', setting: 'ground', support: 'support', prop: 'support',
  hero: 'focal', accent: 'accent', foreground: 'frame',
};

/** Hue offset (degrees from base) per scheme and palette role. Support
 *  parts alternate through the listed offsets in depth/id order so a
 *  crowd of props does not collapse to one flat colour. */
const HARMONY_OFFSETS: Record<HarmonyScheme, Record<PaletteRole, number[]>> = {
  analogous: { ground: [-30, -15], support: [30, 15, -15, 45], focal: [0], accent: [45, -45], frame: [-45] },
  complementary: { ground: [0, -15], support: [15, -15, 0], focal: [180], accent: [180, 165], frame: [0] },
  'split-complementary': { ground: [0, -20], support: [30, -30, 0], focal: [150], accent: [210], frame: [-20] },
  triadic: { ground: [0, -15], support: [0, 15, -15], focal: [120], accent: [240], frame: [0] },
  monochromatic: { ground: [0], support: [0], focal: [0], accent: [0], frame: [0] },
};

export interface PaletteHarmonyOptions {
  /** Degrees; wrapped into [0, 360). */
  baseHue: number;
  scheme?: HarmonyScheme;
  /** Base HSL saturation in [0, 1]. Default 0.62. */
  baseSaturation?: number;
}

/**
 * Assign a harmonious flat colour to every part from one base hue.
 * The focal (hero) part takes the scheme's contrasting hue so it reads
 * first; ground/setting stay near the base. Depth drives value steps:
 * far parts are paler and less saturated (atmospheric recession in flat
 * colour), near parts deeper and richer — lightness falls and saturation
 * rises monotonically with depth.
 */
export function assignPaletteHarmony(
  parts: ReadonlyArray<Pick<TemplatePartInput, 'id' | 'role' | 'depth'>>,
  options: PaletteHarmonyOptions,
): AssignedPartColour[] {
  if (!Number.isFinite(options.baseHue)) throw new Error('Palette needs a finite base hue.');
  const scheme = options.scheme ?? 'analogous';
  const baseHue = ((options.baseHue % 360) + 360) % 360;
  const baseSaturation = clamp(options.baseSaturation ?? 0.62, 0.05, 1);
  const offsets = HARMONY_OFFSETS[scheme];
  const counters: Record<PaletteRole, number> = { ground: 0, support: 0, focal: 0, accent: 0, frame: 0 };

  const ordered = [...parts].sort((a, b) =>
    depthOf(a as TemplatePartInput) - depthOf(b as TemplatePartInput) || byId(a, b));
  const assigned = new Map<string, AssignedPartColour>();
  for (const part of ordered) {
    const role = part.role ?? 'support';
    const paletteRole = PALETTE_ROLE[role];
    const depth = depthOf(part as TemplatePartInput);
    const choices = offsets[paletteRole];
    const offset = choices[counters[paletteRole]++ % choices.length];
    const hue = round6(((baseHue + offset) % 360 + 360) % 360);
    const focalBoost = paletteRole === 'focal' ? 0.12 : 0;
    const saturation = round6(clamp(baseSaturation * (0.4 + 0.6 * depth) + focalBoost, 0.05, 0.95));
    const lightness = round6(clamp(0.82 - 0.4 * depth - (paletteRole === 'focal' ? 0.04 : 0), 0.18, 0.88));
    assigned.set(part.id, {
      id: part.id,
      paletteRole,
      hue,
      saturation,
      lightness,
      hex: hslToHex(hue, saturation, lightness),
      valueStep: Math.round((1 - depth) * 4),
      depth: round6(depth),
    });
  }
  // Return in the caller's order; assignment order was depth-driven.
  return parts.map(p => assigned.get(p.id) as AssignedPartColour);
}

// -------------------------------------------------------------- density

/**
 * How much a segment may carry. Longer and higher-energy segments can
 * hold (and animate) more parts; the performance tier is a hard ceiling
 * that duration/energy can never push past, so low-end machines get a
 * guaranteed bound. Monotonic in both duration and energy.
 */
export function densityBudgetForSegment(input: DensityBudgetInput): DensityBudget {
  if (!(input.durationSec > 0) || !Number.isFinite(input.durationSec))
    throw new Error('Density budget needs a positive segment duration.');
  const tier = input.performanceTier ?? 'standard';
  const caps = TEMPLATE_PERFORMANCE_CAPS[tier];
  const energy = clamp(input.energy, 0, 1);
  const readable = 3 + Math.min(input.durationSec, 12) * 0.55 + energy * 3.5;
  const maxParts = Math.min(caps.maxParts, Math.max(3, Math.round(readable)));
  const maxComplexity = Math.min(
    caps.maxComplexity, Math.round(maxParts * (2.2 + energy * 1.3)));
  const maxAnimatedParts = Math.min(
    caps.maxAnimatedParts, Math.ceil(maxParts * (0.35 + 0.45 * energy)));
  const requested = input.requestedParts;
  const reasons = [
    `${input.durationSec}s at energy ${round6(energy)} reads clearly with up to ${maxParts} parts`,
  ];
  if (maxParts >= caps.maxParts) reasons.push(`${tier} performance cap binds at ${caps.maxParts} parts`);
  if (maxComplexity >= caps.maxComplexity)
    reasons.push(`${tier} complexity cap binds at ${caps.maxComplexity} units`);
  return {
    tier,
    maxParts,
    maxComplexity,
    maxAnimatedParts,
    recommendedParts: requested === undefined ? maxParts : Math.min(Math.max(0, Math.round(requested)), maxParts),
    overRequested: requested !== undefined && requested > maxParts,
    reasons,
  };
}

const KEEP_PRIORITY: Record<TemplatePartRole, number> = {
  hero: 100, background: 90, setting: 80, foreground: 60, support: 50, prop: 40, accent: 30,
};

/**
 * Trim a part list to a density budget. Highest-value parts (hero,
 * background, setting, then importance) are kept first; a part that does
 * not fit the remaining complexity is skipped in favour of smaller parts
 * behind it, so both caps always hold. Dropped ids are reported, never
 * silently lost — the caller can simplify an over-costly hero and retry.
 */
export function applyDensityBudget(
  parts: readonly TemplatePartInput[],
  budget: DensityBudget,
): { kept: TemplatePartInput[]; droppedIds: string[]; totalComplexity: number; withinBudget: boolean } {
  validateParts(parts);
  const ranked = [...parts].sort((a, b) =>
    (KEEP_PRIORITY[roleOf(b)] + importanceOf(b) * 20) -
    (KEEP_PRIORITY[roleOf(a)] + importanceOf(a) * 20) || byId(a, b));
  const keptIds = new Set<string>();
  let totalComplexity = 0;
  for (const part of ranked) {
    if (keptIds.size >= budget.maxParts) break;
    const cost = complexityOf(part);
    if (totalComplexity + cost > budget.maxComplexity) continue;
    keptIds.add(part.id);
    totalComplexity += cost;
  }
  return {
    kept: parts.filter(p => keptIds.has(p.id)),
    droppedIds: ranked.filter(p => !keptIds.has(p.id)).map(p => p.id),
    totalComplexity: round6(totalComplexity),
    withinBudget: keptIds.size <= budget.maxParts && totalComplexity <= budget.maxComplexity,
  };
}

// ----------------------------------------------------------- continuity

/**
 * Plan transitions between consecutive segments. Same setting: shared
 * parts persist in place, changed setting pieces crossfade briefly, and
 * the place reads as continuous. New setting: setting pieces crossfade
 * over a longer beat while any shared part (the hero, a carried prop)
 * keeps its identity. A flagged hard cut persists identity only.
 */
export function planSettingContinuity(
  segments: readonly ContinuitySegment[],
  options: { crossfadeSec?: number; settingChangeCrossfadeSec?: number } = {},
): SettingTransition[] {
  const briefFade = clamp(options.crossfadeSec ?? 0.35, 0, 2);
  const changeFade = clamp(options.settingChangeCrossfadeSec ?? 0.8, 0, 2);
  const transitions: SettingTransition[] = [];
  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1], next = segments[i];
    const prevById = new Map(prev.parts.map(p => [p.id, p]));
    const nextIds = new Set(next.parts.map(p => p.id));
    const persistPartIds = next.parts.filter(p => prevById.has(p.id)).map(p => p.id);
    const leaving = prev.parts.filter(p => !nextIds.has(p.id));
    const arriving = next.parts.filter(p => !prevById.has(p.id));
    const isSettingPiece = (p: ContinuitySegment['parts'][number], segmentKey: string) =>
      SCENERY_ROLES.has(p.role ?? 'support') || (p.settingKey !== undefined && p.settingKey === segmentKey);
    const crossfadeOutPartIds = leaving.filter(p => isSettingPiece(p, prev.settingKey)).map(p => p.id);
    const crossfadeInPartIds = arriving.filter(p => isSettingPiece(p, next.settingKey)).map(p => p.id);
    const sameSetting = prev.settingKey === next.settingKey;
    const changed = leaving.length + arriving.length > 0;
    const kind: SettingTransition['kind'] =
      next.hardCutBefore ? 'cut' : sameSetting ? 'persist' : 'crossfade';
    transitions.push({
      fromSegmentId: prev.id,
      toSegmentId: next.id,
      kind,
      persistPartIds,
      crossfadeOutPartIds,
      crossfadeInPartIds,
      exitPartIds: leaving.filter(p => !crossfadeOutPartIds.includes(p.id)).map(p => p.id),
      enterPartIds: arriving.filter(p => !crossfadeInPartIds.includes(p.id)).map(p => p.id),
      crossfadeDurationSec: kind === 'cut' ? 0 : kind === 'crossfade' ? changeFade : changed ? briefFade : 0,
      continuityScore: round6(
        persistPartIds.length / Math.max(1, prev.parts.length, next.parts.length)),
    });
  }
  return transitions;
}

// -------------------------------------------------------------- compose

export interface ComposeTemplateSceneInput {
  parts: readonly TemplatePartInput[];
  durationSec: number;
  energy: number;
  performanceTier?: PerformanceTier;
  baseHue?: number;
  scheme?: HarmonyScheme;
  baseSaturation?: number;
  layout?: TemplateLayoutOptions;
}

export interface ComposedTemplatePart extends PlacedTemplatePart {
  colour: AssignedPartColour;
}

export interface ComposedTemplateScene {
  /** Back-to-front, each with placement, parallax and harmonious colour. */
  parts: ComposedTemplatePart[];
  budget: DensityBudget;
  droppedIds: string[];
  overlapAreaBefore: number;
  overlapAreaAfter: number;
  iterationsUsed: number;
  converged: boolean;
}

/** One-call composition: density budget trims the cast, layout places it
 *  on the grid/thirds without collisions, depth orders the layers, and
 *  the palette harmony colours it — all within the tier's hard caps. */
export function composeTemplateScene(input: ComposeTemplateSceneInput): ComposedTemplateScene {
  const budget = densityBudgetForSegment({
    durationSec: input.durationSec,
    energy: input.energy,
    performanceTier: input.performanceTier,
    requestedParts: input.parts.length,
  });
  const { kept, droppedIds } = applyDensityBudget(input.parts, budget);
  const layout = placeTemplateParts(kept, input.layout);
  const colours = new Map(
    assignPaletteHarmony(kept, {
      baseHue: input.baseHue ?? 210,
      scheme: input.scheme,
      baseSaturation: input.baseSaturation,
    }).map(c => [c.id, c]));
  return {
    parts: layout.parts.map(p => ({ ...p, colour: colours.get(p.id) as AssignedPartColour })),
    budget,
    droppedIds,
    overlapAreaBefore: layout.overlapAreaBefore,
    overlapAreaAfter: layout.overlapAreaAfter,
    iterationsUsed: layout.iterationsUsed,
    converged: layout.converged,
  };
}
