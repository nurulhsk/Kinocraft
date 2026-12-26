import { MAX_VECTOR_PATHS } from './vectorLimits';
import type { VectorGraphic } from './vectorForge';
import type { VectorSceneSlot, VectorSceneVariant, VectorStagingVariant } from './vectorPromptPlanner';

/**
 * Vector Forge own intelligence (2026-12-22 upgrade).
 *
 * PulseCut instructs *what* a scene must show; this layer decides *how* the
 * flat illustration is composed and then checks its own work before the
 * scene is allowed out: foreground/mid/background layering, palette harmony
 * with ChromaCraft grade awareness, detail budget inside the 128-path
 * editable limit, caption negative-space, consecutive-scene variety,
 * motif/character consistency hooks, and a self-QC pass (subject present,
 * named-part colours, path budget, flat style, no text / no speech bubbles)
 * that repairs what it safely can and honestly declines the rest.
 *
 * Deterministic and offline. No external AI/API. Nothing inbuilt is removed:
 * every existing family, geometry control and planner capability keeps
 * working underneath; manual staging/overrides always win.
 */

export type VectorForgeLayer = 'background' | 'midground' | 'foreground';
export type CaptionSafeArea = 'bottom' | 'top' | 'none';

export interface VectorForgeSubjectBrief {
  subject: string;
  count?: number;
  /** Accent the narration/PulseCut asked for, #rrggbb. */
  accent?: string;
  zone?: 'sky' | 'main' | 'water';
}

export interface VectorForgeBrief {
  caption: string;
  subjects: readonly VectorForgeSubjectBrief[];
  variant?: VectorSceneVariant;
  /** Manual/PulseCut-directed staging. When set it always wins. */
  staging?: VectorStagingVariant;
  sceneIndex?: number;
  /** Signature of the previous scene (from `signature` below). */
  previousSignature?: string;
  /** Subjects that must look consistent with earlier scenes (motif/character). */
  motifSubjects?: readonly string[];
  /** ChromaCraft look the scene will be graded with, e.g. 'cinema'. */
  gradeLook?: string;
  /** 0..1 position in the whole-video grade arc. */
  gradeArcPosition?: number;
  captionSafeArea?: CaptionSafeArea;
  /** Named-part colours the instruction demanded, e.g. {lens:'#c7a05b'}. */
  namedPartColors?: Readonly<Record<string, string>>;
}

export interface PaletteHarmony {
  scheme: 'analogous' | 'complementary' | 'triadic' | 'monochrome' | 'mixed';
  hues: number[];
  /** 0..1; 1 = perfectly harmonious. */
  score: number;
  gradeNote: string;
}

export interface VectorForgePlan {
  staging: VectorStagingVariant;
  stagingReason: string;
  layers: { subject: string; layer: VectorForgeLayer; depth: number }[];
  /** Per-subject path allowance; hero gets the most, total stays editable. */
  detailBudget: { subject: string; maxPaths: number }[];
  captionSpace: { safeArea: CaptionSafeArea; reservedPct: number };
  palette: PaletteHarmony;
  consistency: { subject: string; hook: string }[];
  variety: { signature: string; repeatsPrevious: boolean };
  confidence: number;
  /** Set when the brief is too ambiguous to draw honestly. */
  decline?: string;
}

export interface VectorForgeQc {
  ok: boolean;
  issues: string[];
  repairs: string[];
  totalPaths: number;
  maxGraphicPaths: number;
  palette: PaletteHarmony;
  captionIntrusionPct: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const hexOk = (v: unknown): v is string => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v);

export function hueOf(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < 0.04) return -1; // near-neutral: no hue vote
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round(((h * 60) + 360) % 360);
}

const hueDistance = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/** Palette harmony from the colours actually used, grade-aware. */
export function assessPaletteHarmony(colors: readonly string[], gradeLook?: string, gradeArcPosition?: number): PaletteHarmony {
  const hues = [...new Set(colors.filter(hexOk).map(hueOf).filter(h => h >= 0))].sort((a, b) => a - b);
  let scheme: PaletteHarmony['scheme'] = 'mixed';
  let score = 0.55;
  if (hues.length <= 1) { scheme = 'monochrome'; score = 0.95; }
  else {
    const spread = Math.max(...hues.map(h => Math.min(...hues.map(o => hueDistance(h, o) || 360))));
    const maxPair = Math.max(...hues.flatMap(h => hues.map(o => hueDistance(h, o))));
    const arc = hues[hues.length - 1] - hues[0];
    const wrapArc = 360 - Math.max(...hues.map((h, i) => (hues[(i + 1) % hues.length] - h + 360) % 360));
    if (Math.min(arc, wrapArc) <= 70) { scheme = 'analogous'; score = 0.92; }
    else if (maxPair >= 150 && hues.length <= 4) { scheme = 'complementary'; score = 0.88; }
    else if (hues.length >= 3 && spread >= 80) { scheme = 'triadic'; score = 0.8; }
    else score = 0.62;
  }
  const look = (gradeLook ?? '').toLowerCase();
  const arcPos = gradeArcPosition === undefined ? undefined : clamp01(gradeArcPosition);
  const gradeNote = look
    ? `palette chosen to survive ChromaCraft '${look}' grade${arcPos !== undefined ? ` at arc ${arcPos.toFixed(2)}` : ''}: keep hero accent saturated, background hues ${scheme === 'complementary' ? 'opposite the hero for separation' : 'near the hero for calm'}`
    : 'no grade look supplied: palette kept self-harmonious';
  return { scheme, hues, score: Number(score.toFixed(3)), gradeNote };
}

const SKY = new Set(['sun', 'rain cloud', 'airplane', 'satellite', 'rocket', 'balloon', 'drone', 'eagle', 'bee']);
const WATER = new Set(['boat', 'ocean wave', 'whale', 'fish', 'submarine', 'coral', 'fishing boat']);
const PEOPLE = new Set(['person', 'farmer', 'woman', 'child', 'elderly', 'doctor', 'teacher', 'fisherman', 'worker', 'scientist', 'crowd']);

export function layerForSubject(subject: string, index: number, total: number): { layer: VectorForgeLayer; depth: number } {
  if (SKY.has(subject)) return { layer: 'background', depth: 0.15 };
  if (WATER.has(subject)) return { layer: 'midground', depth: 0.55 };
  if (PEOPLE.has(subject) || index === 0) return { layer: 'foreground', depth: 1 };
  return total > 2 && index === total - 1
    ? { layer: 'midground', depth: 0.6 }
    : { layer: 'foreground', depth: 0.85 };
}

export function sceneSignature(subjects: readonly string[], staging: string, variant: string): string {
  return `${[...subjects].sort().join('+')}|${staging}|${variant}`;
}

const STAGING_ROTATION: VectorStagingVariant[] = ['balanced', 'thirds', 'text-space', 'scale-contrast'];

/**
 * Decide composition for one instructed scene. Manual staging wins; otherwise
 * variety rotation avoids repeating the previous scene's exact framing when
 * the same subjects return (motif recurrence keeps identity, not framing).
 */
export function planVectorForgeScene(brief: VectorForgeBrief): VectorForgePlan {
  const subjects = brief.subjects.filter(s => s.subject.trim());
  const variant = brief.variant ?? 'day';
  const caption = brief.caption.trim();
  const ambiguous = subjects.length === 0
    || /\b(something|anything|whatever|somehow)\b/i.test(caption);
  const motif = new Set(brief.motifSubjects ?? []);
  const sameSubjectsAsPrev = brief.previousSignature
    ? brief.previousSignature.split('|')[0] === [...subjects.map(s => s.subject)].sort().join('+')
    : false;

  let staging: VectorStagingVariant;
  let stagingReason: string;
  if (brief.staging) {
    staging = brief.staging;
    stagingReason = 'manual/PulseCut-directed staging kept exactly';
  } else if (subjects.length >= 2 && /\b(than|compared|versus|vs|bigger|smaller|giant|tiny)\b|চেয়ে|तुलना/i.test(caption)) {
    staging = 'scale-contrast';
    stagingReason = 'comparison language in narration: scale carries the meaning';
  } else if (sameSubjectsAsPrev && brief.previousSignature) {
    const prevStaging = brief.previousSignature.split('|')[1] as VectorStagingVariant;
    staging = STAGING_ROTATION.find(s => s !== prevStaging && (s !== 'scale-contrast' || subjects.length >= 2)) ?? 'thirds';
    stagingReason = `same subjects as previous scene: reframed ${prevStaging} -> ${staging} so consecutive scenes never repeat`;
  } else if ((brief.sceneIndex ?? 0) > 0 && subjects.length >= 2) {
    staging = STAGING_ROTATION[(brief.sceneIndex ?? 0) % 3]; // balanced/thirds/text-space cycle
    stagingReason = 'variety rotation across the video, hero stays readable';
  } else {
    staging = 'balanced';
    stagingReason = 'single clear hero composition';
  }

  const layers = subjects.map((s, i) => ({ subject: s.subject, ...layerForSubject(s.subject, i, subjects.length) }));
  // Detail budget: hero (foreground, first) richest; every graphic respects the shared editable-path budget.
  const weights = subjects.map((s, i) => (i === 0 ? 1.6 : PEOPLE.has(s.subject) ? 1.2 : 1) * (s.count ?? 1));
  const totalWeight = weights.reduce((n, w) => n + w, 0) || 1;
  const detailBudget = subjects.map((s, i) => ({
    subject: s.subject,
    maxPaths: Math.min(MAX_VECTOR_PATHS, Math.max(24, Math.round((MAX_VECTOR_PATHS * weights[i]) / Math.max(1, totalWeight * 0.72)))),
  }));

  const safeArea = brief.captionSafeArea ?? 'bottom';
  const palette = assessPaletteHarmony(
    subjects.map(s => s.accent).filter(hexOk), brief.gradeLook, brief.gradeArcPosition);
  const signature = sceneSignature(subjects.map(s => s.subject), staging, variant);
  return {
    staging,
    stagingReason,
    layers,
    detailBudget,
    captionSpace: { safeArea, reservedPct: safeArea === 'none' ? 0 : 18 },
    palette,
    consistency: subjects
      .filter(s => motif.has(s.subject) || PEOPLE.has(s.subject))
      .map(s => ({
        subject: s.subject,
        hook: motif.has(s.subject)
          ? 'motif recurrence: same subject identity/palette as earlier scene, new framing'
          : 'character consistency: same proportions/palette family across scenes',
      })),
    variety: { signature, repeatsPrevious: signature === brief.previousSignature },
    confidence: ambiguous ? 0.25 : subjects.length ? 0.9 : 0.1,
    ...(ambiguous
      ? { decline: subjects.length === 0
          ? 'no concrete subject instructed: declining rather than inventing a scene'
          : 'ambiguous instruction: declining rather than guessing the subject' }
      : {}),
  };
}

/**
 * Repair slots so subjects stay out of the caption band (bottom/top 18%),
 * preserving aspect and frame bounds. Returns repaired slots + what changed.
 * Scale-contrast heroes intentionally crop; they are only nudged, not shrunk
 * below readability.
 */
export function repairSlotsForCaption(
  slots: readonly VectorSceneSlot[],
  safeArea: CaptionSafeArea = 'bottom',
): { slots: VectorSceneSlot[]; repairs: string[] } {
  if (safeArea === 'none') return { slots: slots.map(s => ({ ...s })), repairs: [] };
  const repairs: string[] = [];
  const band = 18;
  const out = slots.map((slot, i) => {
    let { x, y, width, height } = slot;
    if (safeArea === 'bottom' && y + height > 100 - band) {
      const overflow = y + height - (100 - band);
      const shrink = Math.min(overflow, height * 0.22);
      if (shrink > 0.5) {
        const ratio = (height - shrink) / height;
        width = Number((width * ratio).toFixed(2));
        height = Number((height - shrink).toFixed(2));
        y = Number((100 - band - height).toFixed(2));
        x = Number(Math.max(0, Math.min(100 - width, x + (slot.width - width) / 2)).toFixed(2));
        repairs.push(`subject ${i + 1} lifted/shrunk out of the bottom caption band`);
      }
    }
    if (safeArea === 'top' && y < band) {
      y = band;
      if (y + height > 100) height = 100 - y;
      repairs.push(`subject ${i + 1} pushed below the top caption band`);
    }
    return { x, y, width, height };
  });
  return { slots: out, repairs };
}

const FORBIDDEN_NAME = /speech bubble|bubble text|caption text|subtitle|3d|low[- ]?poly|pseudo[- ]?3d|isometric|photoreal/i;
const TEXT_NAME = /\b(text|letters?|wordmark|headline)\b/i;

function graphicColors(graphic: VectorGraphic): string[] {
  const colors: string[] = [];
  for (const path of graphic.paths) {
    if (hexOk(path.fill)) colors.push(path.fill.toLowerCase());
    if (hexOk(path.stroke)) colors.push(path.stroke.toLowerCase());
    if (path.gradient && 'stops' in path.gradient) for (const s of path.gradient.stops) if (hexOk(s.color)) colors.push(s.color.toLowerCase());
    else if (path.gradient) { const g = path.gradient as { from?: string; to?: string }; if (hexOk(g.from)) colors.push(g.from.toLowerCase()); if (hexOk(g.to)) colors.push(g.to.toLowerCase()); }
    for (const layer of path.paintStack ?? []) {
      if (layer.kind === 'fill' && hexOk(layer.color)) colors.push(layer.color.toLowerCase());
      if (layer.kind === 'stroke' && hexOk(layer.stroke)) colors.push(layer.stroke.toLowerCase());
    }
  }
  return colors;
}

const colorDistance = (a: string, b: string) =>
  [1, 3, 5].reduce((n, i) => n + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0);

/**
 * Self-QC of a planned/produced scene against its instruction. Pure check:
 * reports issues; slot repair is applied separately by the producer.
 */
export function assessVectorForgeScene(input: {
  expectedSubjects: readonly string[];
  producedSubjects: readonly string[];
  background?: VectorGraphic;
  subjects: readonly { subject: string; graphic: VectorGraphic; slot: VectorSceneSlot }[];
  namedPartColors?: Readonly<Record<string, string>>;
  gradeLook?: string;
  gradeArcPosition?: number;
  captionSafeArea?: CaptionSafeArea;
}): VectorForgeQc {
  const issues: string[] = [];
  const graphics = [...(input.background ? [input.background] : []), ...input.subjects.map(s => s.graphic)];
  const totalPaths = graphics.reduce((n, g) => n + g.paths.length, 0);
  const maxGraphicPaths = graphics.length ? Math.max(...graphics.map(g => g.paths.length)) : 0;
  if (maxGraphicPaths > MAX_VECTOR_PATHS) issues.push(`a graphic exceeds the ${MAX_VECTOR_PATHS}-path editable budget (${maxGraphicPaths})`);

  for (const expected of input.expectedSubjects) {
    if (!input.producedSubjects.includes(expected)) issues.push(`instructed subject missing from scene: ${expected}`);
  }
  for (const graphic of graphics) {
    for (const path of graphic.paths) {
      if (FORBIDDEN_NAME.test(path.name)) issues.push(`forbidden element in illustration: ${path.name}`);
      else if (TEXT_NAME.test(path.name) && !/texture/i.test(path.name)) issues.push(`text element inside illustration: ${path.name}`);
    }
  }
  // Named-part colour fidelity: the demanded colour (or a close grade-shifted
  // neighbour) must actually be present on a part whose name matches.
  for (const [part, color] of Object.entries(input.namedPartColors ?? {})) {
    if (!hexOk(color)) continue;
    const partPaths = graphics.flatMap(g => g.paths).filter(p => p.name.toLowerCase().includes(part.toLowerCase()));
    const present = partPaths.some(p => graphicColors({ title: '', paths: [p] }).some(c => colorDistance(c, color) <= 90));
    if (partPaths.length && !present) issues.push(`named-part colour not honoured: ${part} should be ${color}`);
    if (!partPaths.length) issues.push(`named part not found in illustration: ${part}`);
  }
  // Multi-object balance + caption intrusion.
  let captionIntrusionPct = 0;
  const safeArea = input.captionSafeArea ?? 'bottom';
  for (const s of input.subjects) {
    if (s.slot.width < 8 || s.slot.height < 8) issues.push(`${s.subject} slot too small to read`);
    if (safeArea === 'bottom') captionIntrusionPct = Math.max(captionIntrusionPct, Math.max(0, s.slot.y + s.slot.height - 82));
    if (safeArea === 'top') captionIntrusionPct = Math.max(captionIntrusionPct, Math.max(0, 18 - s.slot.y));
  }
  if (captionIntrusionPct > 6) issues.push(`subjects intrude ${captionIntrusionPct.toFixed(0)}% into the caption band`);
  for (let i = 0; i < input.subjects.length; i++) for (let j = i + 1; j < input.subjects.length; j++) {
    const a = input.subjects[i].slot, b = input.subjects[j].slot;
    const ox = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
    const oy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
    if ((ox * oy) / Math.min(a.width * a.height, b.width * b.height) > 0.62) {
      issues.push(`${input.subjects[i].subject} and ${input.subjects[j].subject} overlap too much`);
    }
  }
  const palette = assessPaletteHarmony(graphics.flatMap(graphicColors), input.gradeLook, input.gradeArcPosition);
  if (palette.score < 0.6) issues.push(`palette harmony weak (${palette.scheme}, ${palette.score})`);
  return {
    ok: issues.length === 0,
    issues,
    repairs: [],
    totalPaths,
    maxGraphicPaths,
    palette,
    captionIntrusionPct: Number(captionIntrusionPct.toFixed(2)),
  };
}

/**
 * Flatten a graphic to unmistakably flat 2D: solid colour only.
 * Gradients become their mid colour, paint stacks become their first solid
 * fill, shadows/glows/inner-shadows and highlight/glint/reflection/shadow
 * shading paths are removed. Geometry, names and layer identity stay.
 * This is the anti-3D guarantee: no volumetric shading, no model look.
 */
export function flattenVectorGraphic(graphic: VectorGraphic): VectorGraphic {
  const shading = /highlight|glint|reflection|shine|glow|shadow|halo|haze/i;
  const paths = graphic.paths
    .filter(path => !shading.test(path.name))
    .map(path => {
      const copy = structuredClone(path) as typeof path & Record<string, unknown>;
      let fill = copy.fill;
      if ((!fill || fill === 'none') && copy.gradient && 'stops' in copy.gradient) {
        fill = copy.gradient.stops[Math.floor(copy.gradient.stops.length / 2)]?.color ?? '#888888';
      } else if (copy.gradient && 'stops' in copy.gradient && copy.gradient.stops.length) {
        fill = copy.gradient.stops[Math.floor(copy.gradient.stops.length / 2)].color;
      } else if (copy.gradient) {
        const g = copy.gradient as { from?: string; to?: string };
        fill = g.from ?? fill;
      }
      const stackFill = (copy.paintStack ?? []).find(l => l.kind === 'fill');
      if ((!fill || fill === 'none') && stackFill && stackFill.kind === 'fill') fill = stackFill.color;
      copy.fill = fill && fill !== 'none' ? fill : '#888888';
      delete copy.gradient;
      delete copy.paintStack;
      delete copy.shadow;
      delete copy.glow;
      delete copy.innerShadow;
      // Flat tint opacity is Illustrator-style layering, not volumetric
      // shading: keep it (fence rails, light beams, distant layers).
      return copy;
    });
  const { groups: _g, clips: _c, ...rest } = graphic;
  return { ...rest, paths };
}

/** True when a graphic carries no volumetric/3D shading at all. */
export function isFlatVectorGraphic(graphic: VectorGraphic): boolean {
  return graphic.paths.every(path =>
    !path.gradient && !path.shadow && !path.glow && !path.innerShadow
    && !(path.paintStack ?? []).some(l => l.kind === 'gradient'));
}
