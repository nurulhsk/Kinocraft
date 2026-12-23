import {canonicalTerms} from './pulseAssetNames';
import {VECTOR_FORGE_ENABLED} from './vectorForgeSwitch';
import {hasMeaningfulPulseVisual,hasDesignedPulseTypography,type PulseVisualRequirement} from './pulseVisualIntent';
import {typographicElements,analyzeTypographicScript,typographicTemplateFor,isJourneyScript} from './typographicStyle';
import type {VectorReviewOwner} from './vectorLocalFeedback';
import {approvedStructuredRoutes} from './pulseApprovedRoute';
import type { AspectRatio, CanvasElement, EntranceAnimation, LibraryAsset, MotionEasing, Scene } from '../types/studio';
import {
  executePulseEnginePlan, planPulseEngineInstructions, readyPulseInstructions,
  type PulseEngineExecutor, type PulseEngineId, type PulseEngineInstruction, type PulseEnginePlan, type PulseEngineReportEntry,
} from './pulseEngineContract';
import { decideAutonomousSequence, statsFromPalette } from './chromaAutonomous';
import { normalizeParticles, type ParticleSettings } from './particleForge';
import { normalizeTypeMotion, type TypeMotionSettings } from './typeMotion';
import {
  directPulseVectorGraphic, directPulseVectorScene,
  pulseVectorForgeElements, pulseVectorSceneElements, pulseVectorSceneDeclineReason,
} from './pulseVectorForgeProducer';
import { defaultData, readData, type DataKind } from './dataMotion';
import { defaultGeo, readGeo, type GeoKind } from './geoMotion';
import { defaultDocumentary } from './documentaryStudio';
import type { CameraSegmentPlan } from './cameraIntelligence';
import type { MotionSegmentPlan } from './motionForgeIntelligence';
import type { TypeSegmentPlan } from './typeIntelligence';
import type { CaptionSegmentPlan } from './captionIntelligence';
import type { EvidenceSegmentPlan } from './evidenceIntelligence';
import type { DocumentarySegmentPlan } from './documentaryIntelligence';
import type { SceneTemplateSegmentPlan } from './sceneTemplateIntelligence';
import { sentenceIllustrationElements } from './sentenceIllustration';
import { primaryVisualType } from './sentenceStyle';
import { hasVisiblePulsePhoto, isRealPulsePhoto } from './pulseVisualRetention';
import { localCameraMotion, localVisualHint, mergeLocalWithRule, type LocalSceneDirection } from './localDirector';
import { understandScript } from './scriptUnderstanding';
import { applyNeedBasedEngines, type EngineSelectionLog } from './pulseEngineSelection';
import { chooseRenderer, literalDataRows } from './rendererSelection';
import { buildVaultGraphic } from './vaultGraphicsBuilder';
import { applyGradeTransitionEffects } from './pulseGradeTransitionEffects';

/**
 * PulseCut scene application: the missing half of the engine contract.
 *
 * planPulseEngineInstructions decides and executePulseEnginePlan reports,
 * but neither ever touched a scene, so PulseCut "created nothing new"
 * when building scenes from a script. This module closes the loop:
 * plan from the captions, execute the report, then ACTUALLY apply each
 * engine decision to cloned scenes — camera move, entrance motion and
 * particles, kinetic type, caption emphasis, ChromaCraft grade, a newly
 * generated flat Vector Forge layer stack, and literal evidence /
 * documentary elements.
 *
 * Guarantees: input scenes are never mutated (deep clone first); scene
 * id, duration, caption and captionWindow are preserved; manual
 * overrides win (enabled camera, existing grade, existing typeMotion /
 * particleForge / caption highlights, locked or hidden layers, manual
 * motion tracks); numbers and places are never invented — evidence and
 * documentary elements are built only from literal payload data;
 * output is deterministic for identical input (no Date/random ids).
 */

export interface PulseSceneApplyResult {
  scenes: Scene[];
  plan: PulseEnginePlan;
  report: PulseEngineReportEntry[];
  /** Human-readable per-scene changes actually applied. */
  applied: string[];
  /** Per-scene need-based engine selection (selected vs not-needed, with reasons). */
  engineSelection: EngineSelectionLog[];
  vectorReviewOwners:VectorReviewOwner[];
  vectorReviewDirections:readonly LocalSceneDirection[];
  visualRequirements:PulseVisualRequirement[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const HEX = /^#[0-9a-f]{6}$/i;
const hexOr = (v: unknown, fallback: string): string =>
  typeof v === 'string' && HEX.test(v) ? v : fallback;
const stringList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];

/** Caption band lives at the bottom; new visual layers stay above it. */
const CAPTION_SAFE_BOX = { x: 4, y: 8, width: 92, height: 68 } as const;

function uniqueId(scene: Scene, base: string): string {
  const taken = new Set(scene.elements.map(e => e.id));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
const maxZ = (scene: Scene): number =>
  scene.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
const accentOf = (scene: Scene): string => {
  const el = scene.elements.find(e => !e.hidden && HEX.test(e.color ?? ''));
  return el ? el.color : '#B6DCA0';
};

/* ---------------- camera-motion ---------------- */

function applyCamera(scene: Scene, ins: PulseEngineInstruction, applied: string[], tag: string): void {
  if (scene.cameraMotion?.enabled) return; // manual camera wins
  // Typographic motion graphics: camera locked, type moves — the
  // camera-motion instruction must not add a whole-frame move on top
  // of the typographic layout (it runs after the primary engine).
  // Diagram scenes (zoom-map/node-link) earn a camera move — the
  // diagram camera is the state change; plain type scenes stay locked.
  const isDiagram = scene.elements.some(e => (e as { diagram?: boolean }).diagram);
  if (ins.payload.style === 'typographic' && !isDiagram) return;
  const cam = ins.payload.camera as CameraSegmentPlan | undefined;
  if (!cam || !Number.isFinite(cam.fromZoom) || !Number.isFinite(cam.toZoom)) return;
  // Restraint: default drift/hold is not an earned whole-frame move.
  if (cam.move === 'gentle-drift' || cam.move === 'static-hold' || cam.move === 'match-move') return;
  const targetX = clamp(num(cam.targetX, 50), 0, 100);
  const targetY = clamp(num(cam.targetY, 44), 0, 100);
  scene.cameraMotion = {
    enabled: true,
    from: { x: 50, y: 50, zoom: clamp(cam.fromZoom, 1, 4) },
    to: { x: targetX, y: targetY, zoom: clamp(cam.toZoom, 1, 4) },
    easing: 'smooth',
    start: 0,
    end: 100,
  };
  applied.push(`${tag}: camera-motion ${cam.shotScale} ${cam.move} zoom ${cam.fromZoom}->${cam.toZoom} target ${targetX},${targetY} (smooth)`);
}

/* ---------------- motion-forge (+ particles) ---------------- */

const ENTRANCE_MAP: Record<string, EntranceAnimation> = {
  rise: 'slide-up', 'slide-up': 'slide-up', 'slide-down': 'slide-down',
  'slide-left': 'slide-left', 'slide-right': 'slide-right',
  'scale-pop': 'pop', pop: 'pop', fade: 'fade', 'draw-on': 'blur-in',
  'drop-settle': 'bounce-in', 'bounce-in': 'bounce-in', 'zoom-in': 'zoom-in',
  'rotate-in': 'rotate-in', typewriter: 'typewriter', 'blur-in': 'blur-in', none: 'none',
};

function easingFor(motion: MotionSegmentPlan): MotionEasing {
  if (motion.physics === 'bounce' || motion.entrance === 'drop-settle') return 'bounce';
  if (motion.physics === 'spring' || motion.entrance === 'scale-pop') return 'spring';
  if (motion.overshoot >= 0.1) return 'elastic';
  return 'ease-out';
}

function applyMotion(
  scene: Scene, ins: PulseEngineInstruction, preExisting: ReadonlySet<string>,
  applied: string[], tag: string,
): void {
  const motion = ins.payload.motion as MotionSegmentPlan | undefined;
  if (!motion) return;
  const animation = ENTRANCE_MAP[motion.entrance] ?? 'fade';
  const easing = easingFor(motion);
  const animDuration = r3(clamp(num(motion.entranceMs, 550) / 1000, 0.2, 2.5));
  const staggerSec = clamp(num(motion.staggerMs, 0), 0, 500) / 1000;

  // Only layers that existed before this pass: newly generated vector /
  // evidence layers already carry their own directed staggered timing.
  const eligible = scene.elements
    .map((el, index) => ({ el, index }))
    .filter(({ el }) => preExisting.has(el.id) && !el.locked && !el.hidden
      && !Object.values(el.motionTracks ?? {}).some(keys => (keys?.length ?? 0) > 0))
    .sort((a, b) => a.el.zIndex - b.el.zIndex || a.index - b.index);
  const rankOf = (position: number): number => {
    if (motion.staggerDirection === 'reverse') return eligible.length - 1 - position;
    if (motion.staggerDirection === 'center-out') {
      return Math.abs(position - (eligible.length - 1) / 2);
    }
    return position;
  };
  let changed = 0;
  eligible.forEach(({ el }, position) => {
    const maxDelay = Math.max(0, scene.duration - animDuration);
    const delay = r3(clamp(rankOf(position) * staggerSec, 0, maxDelay));
    if (el.animation !== animation || el.easing !== easing
      || el.animDuration !== animDuration || el.delay !== delay) changed++;
    el.animation = animation;
    el.easing = easing;
    el.animDuration = animDuration;
    el.delay = delay;
  });
  if (changed) {
    applied.push(`${tag}: motion-forge ${motion.entrance} -> ${animation}/${easing} ${animDuration}s, stagger ${motion.staggerMs}ms ${motion.staggerDirection} on ${changed} layer(s)`);
  }

  // PhysicsMotion sub-task (audit 2026-12-23): the contract instructs
  // physics on comparison/conflict lines, but nothing ever set
  // physicsMotion, so the sub-engine never visibly contributed.
  // Subtle spring/bounce on the largest visible unlocked layer;
  // manual physics always wins.
  const physicsTask = ins.subTasks.find(t => t.id === 'physics-motion');
  if (physicsTask && !scene.elements.some(e => e.physicsMotion)) {
    const mode = physicsTask.payload.mode === 'bounce' ? 'bounce' : 'spring';
    const visibleLayers = scene.elements.filter(e => !e.locked && !e.hidden);
    const hero = visibleLayers.find(e => /hero/i.test(e.label) && !/background/i.test(e.label))
      ?? visibleLayers.filter(e => !e.fullBleed)
        .sort((a, b) => b.width * b.height - a.width * a.height || a.zIndex - b.zIndex)[0];
    if (hero) {
      hero.physicsMotion = { mode, amplitude: 4, speed: 1, damping: 0.45, restitution: 0.55, angle: 20 };
      applied.push(`${tag}: physics-motion ${mode} (amplitude 4) on layer "${hero.label}"`);
    }
  }

  // Particles: sub-task preset wins, then the motion plan's own choice.
  const particleTask = ins.subTasks.find(t => t.id === 'particle-forge');
  const preset = (particleTask?.payload.preset ?? motion.particles) as string | null | undefined;
  if (!preset || scene.elements.some(e => e.particleForge)) return; // manual particles win
  const settings = normalizeParticles({
    kind: preset,
    count: Math.round(40 + clamp(num(motion.particleIntensity, 0.5), 0, 1) * 80),
    speed: 1, size: 3, seed: ins.segmentIndex + 1, color: '#ffffff',
  } as ParticleSettings);
  if (!settings) return;
  // Hero/full element: largest visible unlocked layer carries the atmosphere.
  const hero = scene.elements
    .filter(e => !e.locked && !e.hidden)
    .sort((a, b) => b.width * b.height - a.width * a.height || a.zIndex - b.zIndex)[0];
  if (hero) {
    hero.particleForge = settings;
    applied.push(`${tag}: particle-forge ${settings.kind} (${settings.count}) on hero layer "${hero.label}"`);
  } else {
    const host: CanvasElement = {
      id: uniqueId(scene, `${scene.id}-pulse-particles`),
      type: 'shape', label: 'PulseCut particle atmosphere',
      x: 0, y: 0, width: 100, height: CAPTION_SAFE_BOX.y + CAPTION_SAFE_BOX.height,
      color: '#ffffff', fontSize: 30, opacity: 1,
      animation: 'fade', easing: 'ease-out', animDuration: 0.5, delay: 0,
      shapeKind: 'rect', particleForge: settings, zIndex: maxZ(scene) + 1,
    };
    scene.elements.push(host);
    applied.push(`${tag}: particle-forge ${settings.kind} (${settings.count}) on new full-frame host layer`);
  }
}

/* ---------------- type-motion ---------------- */

const TEXT_TYPES = new Set(['heading', 'body', 'callout', 'metric', 'stat-pair', 'step-badge']);

function applyType(
  scene: Scene, ins: PulseEngineInstruction, preExisting: ReadonlySet<string>,
  applied: string[], tag: string,
): void {
  const type = ins.payload.typePlan as TypeSegmentPlan | undefined;
  if (!type) return;
  const targets = scene.elements.filter(el => preExisting.has(el.id) && !el.locked && !el.hidden
    && TEXT_TYPES.has(el.type) && (el.text ?? '').trim().length > 0);
  const settingsFor = (el: CanvasElement): TypeMotionSettings | undefined => {
    // A counter on non-numeric text would never visibly animate.
    const effect = type.effect === 'counter' && !/\d/.test(el.text ?? '') ? 'scale' : type.effect;
    return normalizeTypeMotion({
      effect, split: type.split,
      duration: clamp(num(type.durationMs, 650) / 1000, 0.1, 5),
      stagger: clamp(num(type.staggerMs, 65) / 1000, 0, 0.5),
      distance: 35, reverse: false,
      accent: hexOr(el.color, '#FF784B'), startValue: 0,
    });
  };
  let changed = 0;
  for (const el of targets) {
    if (el.typeMotion) continue; // manual type settings win
    const settings = settingsFor(el);
    if (!settings) continue;
    el.typeMotion = settings;
    changed++;
  }
  if (changed) {
    applied.push(`${tag}: type-motion ${type.effect} (${type.split} split, ${type.durationMs}ms, stagger ${type.staggerMs}ms) on ${changed} text layer(s)`);
    return;
  }
  if (targets.length) return; // text exists but already carries manual typeMotion
  // A full illustration already carries this segment: the caption has
  // its own stream, so no raw-caption headline floats over artwork.
  const abstractQuestion = /\?\s*$/.test(scene.caption.trim()) && /\b(meaning|happiness|freedom|truth|beauty|love|hope|fear|why|what is|what does)\b/i.test(scene.caption);
  if (!abstractQuestion && scene.elements.some(el => !el.hidden && el.fullBleed)) return;
  // Typography carries this segment and the scene has no text layer yet:
  // create the headline from the literal caption (never invented copy).
  const headline: CanvasElement = {
    id: uniqueId(scene, `${scene.id}-pulse-type-heading`),
    type: 'heading', label: 'PulseCut kinetic headline',
    x: 7, y: 24, width: 86, height: 36,
    // Readable on the actual background (render-watch 2026-12-23:
    // near-white headline on a pale background was invisible).
    text: scene.caption,
    color: HEX.test(scene.backgroundColor)
      && [1, 3, 5].reduce((sum, i) => sum + parseInt(scene.backgroundColor.slice(i, i + 2), 16), 0) > 430
      ? '#14202B' : '#F4F6F8',
    fontSize: 42, opacity: 1,
    animation: 'fade', easing: 'ease-out', animDuration: 0.5, delay: 0,
    zIndex: maxZ(scene) + 1,
  };
  const settings = settingsFor(headline);
  if (settings) headline.typeMotion = settings;
  scene.elements.push(headline);
  applied.push(`${tag}: type-motion ${type.effect} on new kinetic headline layer`);
}

/* ---------------- caption-studio ---------------- */

const normalizeWord = (w: string): string =>
  w.toLowerCase().replace(/^[^\p{L}\p{N}%]+|[^\p{L}\p{N}%]+$/gu, '');

function applyCaption(scene: Scene, ins: PulseEngineInstruction, applied: string[], tag: string): void {
  if (scene.captionHighlightedWords!==undefined) return; // manual highlights win
  const captionPlan = ins.payload.captionPlan as CaptionSegmentPlan | undefined;
  const emphasis = stringList(captionPlan?.emphasisWords);
  if (!emphasis.length) return;
  const words = scene.caption.trim().split(/\s+/).filter(Boolean);
  const normalized = words.map(normalizeWord);
  const hits = new Set<number>();
  for (const phrase of emphasis) {
    const tokens = phrase.trim().split(/\s+/).map(normalizeWord).filter(Boolean);
    if (!tokens.length) continue;
    for (let i = 0; i + tokens.length <= normalized.length; i++) {
      if (tokens.every((t, j) => normalized[i + j] === t)) {
        tokens.forEach((_, j) => hits.add(i + j));
      }
    }
  }
  if (!hits.size) return;
  scene.captionHighlightedWords = [...hits].sort((a, b) => a - b);
  applied.push(`${tag}: caption-studio highlighted word(s) ${scene.captionHighlightedWords.map(i => `"${words[i]}"`).join(', ')}`);
}

/* ---------------- vector-forge ---------------- */

function applyVectorForge(
  scene: Scene, ins: PulseEngineInstruction, caption: string,
  decision: PulseEnginePlan['decisions'][number] | undefined,
  applied: string[], tag: string,
  aspectRatio?: AspectRatio,
  allCaptions?: readonly string[],
  manualCamera?: Scene['cameraMotion'],
  storyCameraScenes?: Set<number>,
  localDirection?: LocalSceneDirection,
  allDirections?: readonly LocalSceneDirection[],
  directionSource: 'local-director' | 'rule-director' = 'local-director',
  forceNarrative=false,
): void {
  const subjects = stringList(ins.payload.subjects);
  // No detected subject (generic narration, unsupported named subject,
  // empty Whisper segment) must not leave the audio scene as a lone
  // generic AssetVault icon on the same background — that is exactly
  // the "still same" audio flow. Fall through to a designed setting
  // scene below so every built scene gets a new illustration.
  const prefix = `${scene.id}-pulse-vf-${ins.segmentIndex}`;
  if (scene.elements.some(e => e.id.startsWith(prefix))) return; // already applied
  // An approved matched photo/input raster is already the meaningful visual.
  // Do not hide it behind or replace it with a procedural illustration.
  if (hasVisiblePulsePhoto(scene)) return;
  // Full-frame (owner verdict 2026-12-22): the illustration must MATCH
  // the sentence and fill the whole frame edge-to-edge — 16:9 landscape
  // and vertical alike, never a small centred panel on empty background
  // with stray side elements. A semantic sentence family replaces the
  // generic icon/setting treatment; generic layers are hidden, never
  // deleted, so they stay editable.
  // Model-authoritative redraw (owner 2026-12-23: "PulseCut how
  // understand whole script? Integrate AI model properly"): the UI
  // compile step runs BEFORE the model and already gives every scene
  // a full-bleed rule illustration, so the old guard below meant the
  // model's whole-script direction never re-drew anything — AI on,
  // video unchanged. When the local model directed this scene, its
  // subject/draw is authoritative: hide the generated compile-time
  // illustration (never a user's own visual) and draw from the model
  // direction. Rule direction keeps the compiled illustration.
  const generatedFullBleedEl = (e: CanvasElement): boolean => Boolean(e.fullBleed)
    && (e.label.startsWith('Sentence illustration /')
      || e.label.startsWith('Vector Forge /')
      || e.id.includes('-pulse-vf-'));
  const modelRedraw = directionSource === 'local-director' && Boolean(localDirection)
    && scene.elements.some(e => !e.hidden && generatedFullBleedEl(e))
    && !scene.elements.some(e => !e.hidden && e.fullBleed && !generatedFullBleedEl(e)
      && !e.label.startsWith('Effects /'));
  if (aspectRatio
    && (!scene.elements.some(e => e.fullBleed && !e.hidden) || modelRedraw)
    && scene.backgroundType !== 'image' && !scene.backgroundImage) {
    if (modelRedraw) {
      for (const e of scene.elements) {
        if (!e.hidden && !e.locked && generatedFullBleedEl(e)) e.hidden = true;
      }
      applied.push(`${tag}: model direction authoritative — compile-time illustration replaced by model subject "${localDirection?.subject}"`);
    }
    const { family, elements, background, cameraMotion: storyCamera, enginePlan } = sentenceIllustrationElements(
      caption, ins.segmentIndex, prefix, 1, aspectRatio,
      { captions: allCaptions, index: ins.segmentIndex, visualHint: localDirection ? localVisualHint(localDirection) : undefined, direction: localDirection, directions: allDirections,forceIllustration:forceNarrative },
    );
    const taken = new Set(scene.elements.map(e => e.id));
    for (const el of elements) {
      if (taken.has(el.id)) el.id = uniqueId(scene, el.id);
      taken.add(el.id);
    }
    for (const el of scene.elements) {
      el.zIndex += 200;
      if (el.locked) continue;
      // Earned engine layers are never generic (audit 2026-12-23):
      // hiding them made Documentary/Evidence silently give nothing.
      const generic = !isRealPulsePhoto(el) && !el.documentary && !el.dataMotion && !el.geoMotion
        && (el.label.startsWith('AssetVault · ')
        || /^(Illustration stage|Color accent|Character ·|Subject ·|Topic illustration|Decorative pattern|Accent rule)/.test(el.label)
        || el.label === 'PulseCut kinetic headline'
        || (el.vectorGraphic && !el.fullBleed)
        || ((el.type === 'heading' || el.type === 'body')
          && (el.text ?? '').trim().length > 0
          && caption.trim().startsWith((el.text ?? '').replace(/…$/, '').trim().slice(0, 24))));
      if (generic) el.hidden = true;
    }
    // Camera restraint (owner 2026-12-22): whole-frame zoom/slide only
    // where the story direction earned it within budget. Locked scenes
    // get NO camera — never an alternating fallback move. A manual
    // camera authored by the user always wins.
    // local model direction, when the user enabled it, chooses the camera;
    // the ~1/3 budget pass below still restrains it. Manual wins.
    // Typographic motion graphics: camera stays locked (type moves,
    // camera does not) — a local-director move must not override the
    // restraint; only a manual user camera wins.
    scene.cameraMotion = manualCamera
      ?? (family.startsWith('typographic-')
        ? undefined
        : localDirection ? localCameraMotion(localDirection.camera) : storyCamera);
    // Typographic transitions are decided once, at the end, by
    // applyGradeTransitionEffects (soft dissolve only between two
    // typographic scenes). No index-parity wipe/slide here — alternating
    // by scene number read as random cuts (owner 2026-12-23).
    if (storyCamera && storyCameraScenes) storyCameraScenes.add(ins.segmentIndex);
    if (localDirection) applied.push(`${tag}: ${directionSource} ${localDirection.intention}/${localDirection.emotion} "${localDirection.subject}" in ${localDirection.setting}, camera ${localDirection.camera}`);
    scene.backgroundType = 'solid';
    scene.backgroundColor = background;
    scene.backgroundGradient = undefined;
    scene.elements.push(...elements);
    applied.push(`${tag}: sentence illustration "${family}" full-bleed ${aspectRatio} (${elements.length} layers) matching "${caption.slice(0, 48)}"${enginePlan ? ` — engines: ${enginePlan.engines.map(e => `${e.engine} (${e.role})`).join('; ')}` : ''}`);
    return;
  }
  const vectorLayers = scene.elements.filter(e => e.vectorForge || e.vectorGraphic);
  const alreadyDrawn = vectorLayers.some(e => {
    const haystack = `${e.id} ${e.label}`.toLowerCase();
    return subjects.some(s => haystack.includes(s.toLowerCase()));
  });
  // A scene that already carries a staged illustration keeps it; adding a
  // second full scene on top would double-draw the subject.
  if (alreadyDrawn || vectorLayers.length >= 3) return;

  const semanticTokens: Record<string, string> = {};
  if (isRecord(ins.payload.semanticTokens)) {
    for (const [k, v] of Object.entries(ins.payload.semanticTokens)) {
      if (typeof v === 'string' && HEX.test(v)) semanticTokens[k] = v;
    }
  }
  const accent = hexOr(semanticTokens[subjects[0]], accentOf(scene));
  const request = {
    caption,
    durationSec: scene.duration,
    accentColor: accent,
    sceneIndex: ins.segmentIndex,
    topicShift: decision?.topicShift,
    callbackSceneIndex: decision?.callbackSceneIndex,
    semanticTokens,
    flatStyle: true,
    captionSafeArea: 'bottom' as const,
    ...(typeof ins.payload.staging === 'string'
      ? { staging: ins.payload.staging as Parameters<typeof directPulseVectorScene>[0]['staging'] } : {}),
    ...(typeof ins.payload.presentation === 'string'
      ? { presentation: ins.payload.presentation as Parameters<typeof directPulseVectorScene>[0]['presentation'] } : {}),
    ...(typeof ins.payload.template === 'string'
      ? { template: ins.payload.template as Parameters<typeof directPulseVectorScene>[0]['template'] } : {}),
    ...(typeof ins.payload.contrastDirection === 'string'
      ? { contrastDirection: ins.payload.contrastDirection as Parameters<typeof directPulseVectorScene>[0]['contrastDirection'] } : {}),
  };
  let elements: CanvasElement[] = [];
  let drawn: string[] = [];
  try {
    const production = directPulseVectorScene(request);
    if (production) {
      elements = pulseVectorSceneElements(production, { ...CAPTION_SAFE_BOX }, prefix, 1);
      drawn = production.subjects.map(s => s.subject);
    } else {
      const graphic = directPulseVectorGraphic(request);
      if (graphic) {
        elements = pulseVectorForgeElements(graphic, { x: 24, y: 14, width: 52, height: 52 }, prefix, 1);
        drawn = [graphic.subject];
      }
    }
  } catch {
    elements = []; // producer declined: designed setting fallback below
  }
  if (!elements.length) {
    const decline = pulseVectorSceneDeclineReason(caption);
    if (decline) {
      // Explicit unsupported/over-budget named subjects are a review request,
      // not permission to silently replace them with an unrelated setting.
      scene.elements.push({
        id: uniqueId(scene, prefix + '-review'), type: 'body',
        label: 'Review needed · ' + decline, x: 8, y: 70, width: 84, height: 12,
        color: '#ffffff', fontSize: 22, opacity: 1, animation: 'none', delay: 0,
        text: 'Illustration needs review', zIndex: maxZ(scene) + 1,
      });
      applied.push(`${tag}: vector-forge declined — ${decline}; preserved existing visual layers`);
      return;
    }
    // Designed setting fallback, rotated by segment so consecutive
    // audio scenes are visibly different. The setting is editorial
    // background only — no narration fact is invented, and any named
    // subject the planner cannot draw stays present via its existing
    // AssetVault layer on top.
    const SETTINGS = [
      'a village at sunrise with green fields',
      'a forest beside a river',
      'a city in the evening',
      'a farm field under blue sky',
      'the sea coast at sunset',
      'a house and tree in the village at dawn',
    ];
    try {
      const production = directPulseVectorScene({
        ...request,
        caption: SETTINGS[Math.abs(ins.segmentIndex) % SETTINGS.length],
      });
      if (production) {
        elements = pulseVectorSceneElements(production, { ...CAPTION_SAFE_BOX }, prefix, 1);
        drawn = production.subjects.map(s => s.subject);
      }
    } catch { /* keep existing scene untouched */ }
  }
  if (!elements.length) return;
  // New flat illustration sits behind existing text: shift existing layers
  // up together (relative order/manual layering preserved), vector stack
  // takes the low z range. Ids are made unique against the scene.
  const taken = new Set(scene.elements.map(e => e.id));
  for (const el of elements) {
    if (taken.has(el.id)) el.id = uniqueId(scene, el.id);
    taken.add(el.id);
    el.y = clamp(el.y, 0, 100 - Math.min(el.height, 100));
  }
  if (scene.elements.length) {
    for (const el of scene.elements) el.zIndex += 200;
    // The new illustration replaces the generic explainer placeholder
    // (stage/character/subject icon) visually; those layers are hidden,
    // not deleted, so they remain editable in the layer list.
    for (const el of scene.elements) {
      if (/^(Illustration stage|Color accent|Character ·|Subject ·)/.test(el.label)) el.hidden = true;
      // Generic abstract pattern fallback from layer direction: the new
      // designed illustration replaces it visually (hidden, not deleted).
      if (el.type === 'pattern-visual' && el.label.startsWith('AssetVault · ')) el.hidden = true;
    }
  }
  scene.elements.push(...elements);
  applied.push(`${tag}: vector-forge created ${elements.length} flat layer(s) for ${drawn.join(', ') || subjects.join(', ')} (caption-safe)`);
}

/* ---------------- evidence + documentary ---------------- */

function evidenceElement(
  scene: Scene, ins: PulseEngineInstruction, applied: string[], tag: string,
): boolean {
  const evidence = ins.payload.evidencePlan as EvidenceSegmentPlan | undefined;
  // Literal geography (audit 2026-12-23): the contract never carried a
  // csv, so the geo/data branch below was dead and GeoMotion never
  // showed. Build the csv from the plan's literal places only.
  const geoCsv = evidence?.kind === 'geo-highlight' && evidence.literalPlaces.length
    ? `country\n${evidence.literalPlaces.map(p => p.replace(/\b\w/g, c => c.toUpperCase())).join('\n')}`
    : undefined;
  const csv = [ins.payload.csv, ...ins.subTasks.map(t => t.payload.csv), geoCsv]
    .find((v): v is string => typeof v === 'string' && v.trim().length > 0);
  if (scene.elements.some(e => !e.hidden && (e.dataMotion || e.geoMotion))) return false;
  const duration = r3(clamp(scene.duration * 0.7, 0.5, Math.max(0.5, scene.duration)));
  const base: CanvasElement = {
    id: uniqueId(scene, `${scene.id}-pulse-evidence-${ins.segmentIndex}`),
    type: 'animated-graphic', label: 'PulseCut evidence visual',
    x: 12, y: 16, width: 76, height: 50,
    color: accentOf(scene), secondaryColor: '#f3b866',
    fontSize: 30, opacity: 1, animation: 'fade', easing: 'ease-out',
    animDuration: 0.5, delay: 0, graphicSpeed: 1, graphicIntensity: 1,
    zIndex: maxZ(scene) + 1,
  };
  if (csv) {
    // Literal dataset only, validated by the engine's own parser; an
    // invalid csv is skipped, never repaired with invented values.
    const header = csv.trim().split(/\r?\n/)[0]?.toLowerCase().replace(/\s+/g, '') ?? '';
    const isGeo = ins.payload.subModule === 'geo-motion'
      || ins.subTasks.some(t => t.id === 'geo-motion');
    try {
      if (isGeo) {
        const kind: GeoKind = header === 'country,value' ? 'gm-choropleth'
          : header === 'country' ? 'gm-highlight'
          : header.startsWith('label,fromlon') && header.endsWith(',value') ? 'gm-flow'
          : header.startsWith('label,fromlon') ? 'gm-route' : 'gm-markers';
        readGeo(kind, csv);
        // The map is the main visual: hide the generated illustration
        // beneath it (never a user's own visual), like the renderer pass.
        for (const e of scene.elements) {
          if (!e.hidden && !e.locked && e.fullBleed
            && (e.label.startsWith('Sentence illustration /') || e.label.startsWith('Vector Forge /'))) e.hidden = true;
        }
        scene.elements.push({
          ...base, graphicKind: kind,
          geoMotion: {
            ...defaultGeo(kind), title: 'Narrated geography', csv, duration,
            labels: true, simultaneous: true,
            unit: typeof ins.payload.unit === 'string' ? ins.payload.unit : '',
          },
        });
        applied.push(`${tag}: evidence geo-motion ${kind} element created from literal csv`);
        return true;
      }
      const kind: DataKind = header === 'label,value' ? 'dm-compare'
        : header === 'source,target,value' ? 'dm-flow' : 'dm-line';
      readData(kind, csv);
      scene.elements.push({
        ...base, graphicKind: kind,
        dataMotion: {
          ...defaultData(kind), title: 'Narrated data', csv, duration, labels: true,
          unit: typeof ins.payload.unit === 'string' ? ins.payload.unit : '',
        },
      });
      applied.push(`${tag}: evidence data-motion ${kind} element created from literal csv`);
      return true;
    } catch {
      return false;
    }
  }
  // No literal dataset: a single narrated figure may still be shown
  // verbatim as a metric — the number is copied, never computed.
  if (evidence?.kind === 'stat-callout' && evidence.literalNumbers.length === 1) {
    const figure = evidence.literalNumbers[0];
    // A chapter number or a year is a documentary cue, not evidence
    // (audit 2026-12-23: "Chapter 2" produced a metric card "2" and
    // spent the one-overlay budget before Documentary could use it).
    if (/^(1[0-9]{3}|20[0-2][0-9])$/.test(figure.trim())
      || new RegExp(`chapter\\s+${figure.trim()}\\b`, 'i').test(scene.caption)) return false;
    // Already shown as a figure treatment (metric card or a heading that
    // is exactly the figure); merely appearing inside narration text
    // does not count — the metric card is the new visual.
    const shown = scene.elements.some(e =>
      (e.accentValue ?? '').includes(figure) || (e.text ?? '').trim() === figure);
    if (shown) return false;
    scene.elements.push({
      ...base, type: 'metric', label: 'PulseCut narrated figure',
      x: 52, y: 16, width: 41, height: 34,
      text: 'Narrated figure', accentValue: figure, fontSize: 44,
    });
    applied.push(`${tag}: evidence metric element created for literal figure "${figure}"`);
    return true;
  }
  return false;
}

function documentaryElement(
  scene: Scene, ins: PulseEngineInstruction, applied: string[], tag: string,
): void {
  // Visible only (audit 2026-12-23): a hidden AssetVault chapter
  // opener counted as "documentary present", so no card was created
  // and the hidden layer never showed — Documentary gave nothing.
  if (scene.elements.some(e => !e.hidden && e.documentary)) return;
  const plan = ins.payload.documentary as DocumentarySegmentPlan | undefined;
  const chapter = typeof ins.payload.chapter === 'string' && ins.payload.chapter.trim()
    ? ins.payload.chapter.trim()
    : plan?.chapterTitle?.trim() || '';
  const treatment = plan?.treatment
    ?? (chapter ? 'chapter-card' : 'none');
  const caption = scene.caption;
  const duration = r3(clamp(num(plan?.revealPacingSec, scene.duration * 0.6), 0.5, Math.max(0.5, scene.duration)));
  const base: CanvasElement = {
    id: uniqueId(scene, `${scene.id}-pulse-documentary-${ins.segmentIndex}`),
    type: 'animated-graphic', label: 'PulseCut documentary card',
    // Over a full-bleed illustration the card is a strap, not a
    // frame-covering panel (render-watch 2026-12-23); alone it may
    // carry the scene at full size.
    ...(scene.elements.some(e => !e.hidden && e.fullBleed)
      ? { x: 4, y: 60, width: 58, height: 16 }
      : { x: 12, y: 14, width: 76, height: 48 }),
    color: accentOf(scene), secondaryColor: '#f3b866',
    fontSize: 30, opacity: 1, animation: 'fade', easing: 'ease-out',
    animDuration: 0.5, delay: 0, graphicSpeed: 1, graphicIntensity: 1,
    zIndex: maxZ(scene) + 1,
  };
  // Every text field is either literal narration or empty: the engine's
  // placeholder copy ("Add source", sample entries) must never ship.
  const blank = { body: '', source: '', date: '', entries: '', duration };
  if (treatment === 'chapter-card' && chapter && caption.toLowerCase().includes(chapter.toLowerCase())) {
    const number = chapter.match(/\d+/)?.[0] ?? '';
    scene.elements.push({
      ...base, graphicKind: 'ds-chapter',
      documentary: {
        ...defaultDocumentary('ds-chapter'), ...blank,
        title: chapter, date: number,
        highlightLine: plan?.highlightLine ?? -1,
      },
    });
    applied.push(`${tag}: documentary chapter card created for literal chapter "${chapter}"`);
  } else if (treatment === 'quote-card') {
    const quote = caption.match(/[“"]([^“”"]{3,180})[”"]/)?.[1]?.trim();
    if (!quote) return;
    scene.elements.push({
      ...base, graphicKind: 'ds-quote',
      documentary: { ...defaultDocumentary('ds-quote'), ...blank, title: '', body: quote },
    });
    applied.push(`${tag}: documentary quote card created from literal quotation`);
  }
  // document-reveal on a mere topic shift put a narration card over
  // ordinary scenes (audit 2026-12-23: depth scene). Documentary
  // gives a card only for a literal chapter or quotation.
  // editorial-frame / lower-third carry no literal name or fact to show:
  // framing stays with the existing layers, nothing is invented.
}

/* ---------------- scene-template background ---------------- */

function applySceneTemplate(scene: Scene, ins: PulseEngineInstruction, applied: string[], tag: string): void {
  const templatePlan = ins.payload.sceneTemplate as SceneTemplateSegmentPlan | undefined;
  const rawPalette = (ins.payload as Record<string, unknown>).palette
    ?? (templatePlan as unknown as Record<string, unknown> | undefined)?.palette
    ?? (ins.payload as Record<string, unknown>).colors;
  const palette = stringList(rawPalette).filter(c => HEX.test(c));
  const gradient = typeof ins.payload.backgroundGradient === 'string'
    && /^linear-gradient\(/i.test(ins.payload.backgroundGradient)
    ? ins.payload.backgroundGradient : undefined;
  if (scene.backgroundType === 'image' || scene.backgroundImage || scene.backgroundGradient) return;
  if (!palette.length && !gradient) {
    // Dead-branch fix (audit 2026-12-23): the contract never carries a
    // palette, so this engine's instruction always did nothing. Derive
    // a two-stop setting gradient from the scene's own background +
    // accent, but only where it will actually be seen — a full-bleed
    // illustration covers the background, so there it stays silent
    // (typographic template layers are its visible work there).
    if (scene.elements.some(e => !e.hidden && e.fullBleed)) return;
    if (!HEX.test(scene.backgroundColor)) return;
    scene.backgroundType = 'gradient';
    scene.backgroundGradient = `linear-gradient(135deg, ${scene.backgroundColor} 0%, ${accentOf(scene)} 140%)`;
    applied.push(`${tag}: scene-template setting gradient applied (${scene.backgroundGradient})`);
    return;
  }
  if (gradient || palette.length >= 2) {
    scene.backgroundType = 'gradient';
    scene.backgroundGradient = gradient
      ?? `linear-gradient(135deg, ${palette[0]} 0%, ${palette[1]} 100%)`;
    applied.push(`${tag}: scene-template background gradient applied (${scene.backgroundGradient})`);
  } else {
    scene.backgroundType = 'solid';
    scene.backgroundColor = palette[0];
    applied.push(`${tag}: scene-template background colour applied (${palette[0]})`);
  }
}

/* ---------------- finishing safety ----------------
 * applyGradeTransitionEffects is the single authority for grade /
 * transition / effects (subtle, meaning-earned, cut+neutral by
 * default, continuity-smoothed). This pass no longer re-decides any
 * of that — the old rebalance added a dissolve to every join and
 * re-earned effects on weaker cues, which read as random cuts and
 * grade jumps (owner 2026-12-23). It only enforces readability
 * safety on autonomous grades: an exposure floor keyed to the scene
 * background luminance so no scene crushes to black, a hue-preserving
 * lift for a near-black generated background, and hard subtle caps.
 * Manual grades/transitions and user effect layers are never touched.
 * Captions are untouched.
 */

const hexRgb = (hex: string): [number, number, number] | null => {
  if (!HEX.test(hex)) return null;
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
};
/** Relative luminance (WCAG), 0 = black, 1 = white. */
function luminance(hex: string): number | null {
  const rgb = hexRgb(hex);
  if (!rgb) return null;
  const lin = rgb.map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function rebalanceFinishing(
  scenes: Scene[],
  _captions: readonly string[],
  _direction: readonly LocalSceneDirection[] | undefined,
  preExisting: readonly ReadonlySet<string>[],
  applied: string[],
): void {
  scenes.forEach((scene, i) => {
    const tag = `scene ${i + 1} (${scene.id})`;
    const grade = scene.colorGrade;
    if (grade?.enabled && grade.mode === 'autonomous') {
      const lum = scene.backgroundType === 'solid' ? luminance(scene.backgroundColor) : null;
      // Never grade down hard; on a dark background never grade down
      // at all, and lift enough that the background stays readable
      // (target effective luminance ~0.012, exposure capped +0.6).
      let floor = -0.12;
      if (lum !== null && lum < 0.02) floor = 0;
      if (lum !== null && lum > 0 && lum < 0.012) {
        floor = Math.max(floor, Math.min(0.6, Math.log2(0.012 / lum)));
      }
      const exposure = r3(clamp(Math.max(grade.exposure, floor), -0.12, 0.65));
      const contrast = clamp(grade.contrast, 96, 110);
      const warmth = clamp(grade.warmth, -18, 18);
      const saturation = clamp(grade.saturation, 86, 114);
      const hue = clamp(grade.hue, -5, 5);
      if (exposure !== grade.exposure || contrast !== grade.contrast
        || warmth !== grade.warmth || saturation !== grade.saturation || hue !== grade.hue) {
        scene.colorGrade = { ...grade, exposure, contrast, warmth, saturation, hue };
        applied.push(`${tag}: grade safety exp ${grade.exposure.toFixed(2)}->${exposure.toFixed(2)} (exposure floor, bg luminance ${lum?.toFixed(3) ?? 'n/a'}), contrast ${Math.round(contrast)}, warmth ${Math.round(warmth)}`);
      }
      // A generated background that is itself near-black stays crushed
      // no matter the grade: lift it preserving hue (deep blue stays
      // deep blue, just readable). Manual-grade scenes never reach here.
      const rgb = scene.backgroundType === 'solid' ? hexRgb(scene.backgroundColor) : null;
      if (rgb && Math.max(...rgb) < 0x38 && Math.max(...rgb) > 0) {
        const factor = Math.min(3, 0x38 / Math.max(...rgb));
        const lifted = `#${rgb.map(v => Math.round(clamp(v * factor, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
        applied.push(`${tag}: near-black background ${scene.backgroundColor} lifted to ${lifted} (hue preserved)`);
        scene.backgroundColor = lifted;
      }
    }
    // Generated effects stay soft; whether they exist at all was
    // already decided on strong cues by the finishing pass.
    scene.elements.forEach(e => {
      if (e.label.startsWith('Effects /') && !preExisting[i]?.has(e.id)) {
        e.opacity = Math.min(e.opacity, 0.55);
      }
    });
  });
}

/* ---------------- entry point ---------------- */

export function applyPulseEngineDecisions(
  scenes: Scene[],
  captions?: readonly string[],
  aspectRatio?: AspectRatio,
  localDirection?: readonly (LocalSceneDirection | null)[] | null,
  options: { generatedInput?: boolean; executors?: Record<PulseEngineId, PulseEngineExecutor>; approvedAssets?:readonly LibraryAsset[]; originalScenes?:readonly Scene[] } = {},
): PulseSceneApplyResult {
  const allCaptions = captions ?? scenes.map(s => s.caption);
  // No-model intelligence is the DEFAULT director (owner 2026-12-22):
  // thesis + emotion arc + discourse/entity tracking direct every
  // scene; the optional local model, when enabled, overrides it.
  const ruleDirection = understandScript(allCaptions).directions;
  // Model authoritative + world continuity merged, never replaced.
  const hasLocal = Boolean(localDirection?.some(Boolean));
  const effectiveDirection = hasLocal
    ? mergeLocalWithRule(localDirection!, ruleDirection, allCaptions)
    : ruleDirection;
  const directionSource = hasLocal ? 'local-director' as const : 'rule-director' as const;
  const plan = planPulseEngineInstructions(allCaptions, scenes.map(s => s.duration),
    hasLocal ? effectiveDirection : undefined);
  const report = executePulseEnginePlan(plan, { scenes }, options.executors);
  // Readiness failures and blocked dependencies must never reach *any*
  // scene application or the guarantee/finishing passes below.
  const ready = readyPulseInstructions(plan, report);
  const applied: string[] = [];
  const out: Scene[] = structuredClone(scenes);
  const approvedPhotoIds=out.map((scene,i)=>new Set(options.generatedInput&&options.approvedAssets&&options.originalScenes?.[i]?.id===scene.id
    ? scene.elements.filter(e=>!e.hidden&&!e.locked&&e.id.startsWith(scene.id+'-directed-')&&isRealPulsePhoto(e)
       &&!options.originalScenes![i].elements.some(p=>p.id===e.id)
       &&options.approvedAssets!.some(a=>e.label===`AssetVault · ${a.name}`&&isRealPulsePhoto(a.elementTemplate)&&e.imageUrl===a.elementTemplate.imageUrl))
       .map(e=>e.id):[]));
  const approvedRoutes=out.map((scene,i)=>options.generatedInput&&options.approvedAssets&&options.originalScenes?.[i]?.id===scene.id
    ? new Set([...approvedStructuredRoutes(scene,allCaptions[i]??scene.caption,options.approvedAssets)]
      .filter(id=>!options.originalScenes![i].elements.some(e=>e.id===id))):new Set<string>());


  // ChromaCraft autonomous grade journey, decided from the pre-apply
  // palette exactly as pulseExecution did; a scene that already carries
  // a grade (manual look or explicit disabled override) is untouched.
  const chromaDecisions = decideAutonomousSequence(plan.decisions.map((d, i) => ({
    tone: d.tone, arc: d.arc, topicShift: d.topicShift,
    stats: out[i]
      ? statsFromPalette(out[i].backgroundColor, out[i].elements.filter(e => !e.hidden).map(e => e.color))
      : undefined,
  })));

  const preExisting = out.map(scene => new Set(scene.elements.map(e => e.id)));
  // The normal PulseCut input is generated by directPulseLayers, not
  // authored by the user. Its provisional camera cannot masquerade as
  // a manual override and escape the final cross-video motion budget.
  const manualCameras = out.map(scene => !options.generatedInput && scene.cameraMotion?.enabled ? structuredClone(scene.cameraMotion) : undefined);
  if (options.generatedInput) for (const scene of out) scene.cameraMotion = undefined;
  const storyCameraScenes = new Set<number>();
  const vectorReviewOwners:VectorReviewOwner[]=[];
  const drawAndRecord=(...args:Parameters<typeof applyVectorForge>)=>{
    const [scene,instruction]=args;
    const before=new Set(scene.elements.map(e=>e.id));
    applyVectorForge(...args);
    if(options.generatedInput&&localDirection)for(const e of scene.elements){
      if(!before.has(e.id)&&e.vectorGraphic)vectorReviewOwners.push({sceneIndex:instruction.segmentIndex,layerId:e.id});
    }
  };

  // The selected renderer is a proposal, not proof of a rendered visual.
  // Literal data with a valid existing renderer must not be suppressed by an
  // incorrect model vector/null choice.
  const rendererFor=(i:number)=>{
    const caption=allCaptions[i]??out[i].caption,rule=chooseRenderer(caption);
    if(rule.kind==='d3-data'&&(literalDataRows(caption).length>=2||/depth gauge/.test(rule.reason)))return rule;
    return chooseRenderer(caption,effectiveDirection?.[i]);
  };
  const explicitTitle=(i:number):string|undefined=>{
    const caption=(allCaptions[i]??out[i].caption).trim();
    const named=caption.match(/^(?:title|heading|শিরোনাম|शीर्षक)\s*[:：]\s*(.{1,120})$/iu)?.[1];
    if(named)return named.trim();
    const eng=effectiveDirection?.[i]?.engines;
    // A bare title may be an intentional model-directed title, not a
    // sentence copied from the separate SRT track.
    if(eng?.renderer?.kind==='typographic'&&eng.template?.layout==='typographic'&&(eng.type?.headline?.trim()===caption||eng.asset?.icon?.trim())&&
       /^[\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+){0,2}$/u.test(caption))return caption;
  };
  // Keep the existing actual tech/launch typography engine available.
  // Ordinary narration, or an invalid Qwen request, is not a title card.
  const techStyle=analyzeTypographicScript(allCaptions).enabled;
  const explicitDesignedTech=(i:number)=>{
    const caption=allCaptions[i]??out[i].caption;
    if(!techStyle)return false;
    const template=typographicTemplateFor(caption,i,allCaptions);
    return ['chart-bars','split-comparison','pricing-cards','gauge','not-equal'].includes(template)&&
      (literalDataRows(caption).length>0||/\b(?:versus|vs\.?|not equal|compared)\b/i.test(caption));
  };
  const visualRequirements:PulseVisualRequirement[]=out.map(s=>({sceneId:s.id,kind:'visual',aspectRatio}));
  // Renderer (D3/Three) joins as inset panel; it must not suppress
  // the caption-matched illustration (owner 2026-12-23).
  const generatedNonVector=(i:number)=>approvedRoutes[i].size>0||
    Boolean(options.generatedInput&&(explicitTitle(i)||explicitDesignedTech(i)||
      ((rendererFor(i).kind==='d3-data'||rendererFor(i).kind==='three3d')&&!/depth gauge/.test(rendererFor(i).reason))||
      (plan.decisions[i]?.mode==='data-visual'&&!/depth gauge/.test(rendererFor(i).reason))));
  // Intentional title design is actual native typography + authored visual
  // treatment. A raw full-caption heading is deliberately not a fallback.
  const designedTitle=(scene:Scene,i:number,title:string,structuredTech=false):boolean=>{
    if(hasVisiblePulsePhoto(scene)||scene.elements.some(e=>!e.hidden&&e.locked))return false;
    const original=options.originalScenes?.[i];
    const generated=(e:CanvasElement)=>!e.locked&&(
      (!original?.elements.some(p=>p.id===e.id)&&e.id.startsWith(scene.id+'-directed-'))||
      (scene.id.startsWith('offline-')&&e.id.startsWith(scene.id+'-')&&e.fullBleed&&
       (e.label.startsWith('Sentence illustration /')||e.label.startsWith('Vector Forge /'))) ||
      (!original?.elements.some(p=>p.id===e.id)&&e.id.startsWith(scene.id+'-pulse-vf-')));
    if(original?.elements.some(e=>!e.hidden&&e.opacity>0&&!generated(e)))return false;
    const captionTerms=new Set(canonicalTerms(scene.caption));
    const retainedIcon=scene.elements.find(e=>!e.hidden&&generated(e)&&e.type==='vector-icon'&&!!e.lucideIconName&&
      options.approvedAssets?.some(a=>{
        const terms=canonicalTerms(a.name);
        return e.label===`AssetVault · ${a.name}`&&a.elementTemplate.type==='vector-icon'&&
          a.elementTemplate.lucideIconName===e.lucideIconName&&terms.length>0&&terms.every(t=>captionTerms.has(t));
      }));
    const design=typographicElements(title,i,scene.id+'-pulse-designed-title',maxZ(scene)+1,aspectRatio??'16:9',{captions:allCaptions.length?allCaptions:[title],index:i,duration:scene.duration} /* whole-script context always: continuous world, palette, gauge (owner 2026-12-23) */);
    if(structuredTech&&!['chart-bars','split-comparison','pricing-cards','gauge','not-equal'].includes(design.template))return false;
    // Do not add an arbitrary built-in icon to an intentional title.
    const elements=design.elements.filter(e=>e.type!=='vector-icon');
    const staged={...scene,backgroundColor:design.background,elements:[...elements]};
    if(!hasDesignedPulseTypography(staged,aspectRatio))return false;
    for(const e of scene.elements)if(!e.hidden&&generated(e)&&e!==retainedIcon)e.hidden=true;
    if(retainedIcon){
      retainedIcon.x=70;retainedIcon.y=15;retainedIcon.width=22;retainedIcon.height=22;
      retainedIcon.zIndex=maxZ(staged)+maxZ(scene)+1;
    }
    for(const e of scene.elements)if(!e.hidden&&e.label==='PulseCut kinetic headline'&&
       !original?.elements.some(p=>p.id===e.id))e.hidden=true;
    scene.backgroundColor=design.background;scene.backgroundType='solid';scene.backgroundGradient=undefined;
    scene.elements.push(...elements);scene.cameraMotion=undefined;
    visualRequirements[i]={sceneId:scene.id,kind:'designed-typography',aspectRatio};
    applied.push(`scene ${i+1} (${scene.id}): actual designed title treatment, separate caption stream preserved`);
    return true;
  };
  // A model's null/invalid renderer is not permission to leave a scene blank.
  // Fallback uses the deterministic script direction, not the rejected model's
  // unrelated subject proposal.
  const drawDirection=(i:number)=>{
    const d=effectiveDirection?.[i];
    return localDirection&&d?.engines?.vector?.draw?.trim()&&rendererFor(i).kind==='vector'
      ? {direction:d,directions:effectiveDirection,source:'local-director' as const}
      : {direction:ruleDirection[i],directions:ruleDirection,source:'rule-director' as const};
  };

  for (const ins of ready) {
    const scene = out[ins.segmentIndex];
    if (!scene) continue;
    const tag = `scene ${ins.segmentIndex + 1} (${scene.id})`;
    const caption = captions?.[ins.segmentIndex] ?? scene.caption;
    switch (ins.engine) {
      case 'camera-motion':
        applyCamera(scene, ins, applied, tag);
        break;
      case 'motion-forge':
        applyMotion(scene, ins, preExisting[ins.segmentIndex], applied, tag);
        break;
      case 'type-motion':
        applyType(scene, ins, preExisting[ins.segmentIndex], applied, tag);
        break;
      case 'caption-studio':
        applyCaption(scene, ins, applied, tag);
        break;
      case 'vector-forge':
        if(!VECTOR_FORGE_ENABLED){applied.push(`${tag}: vector-forge OFF by owner; other engines carry scene`);break;}
        if(generatedNonVector(ins.segmentIndex))break; // validated primary decision, not unconditional VectorForge
        if(options.generatedInput){
          const d=drawDirection(ins.segmentIndex);
          drawAndRecord(scene,ins,caption,plan.decisions[ins.segmentIndex],applied,tag,aspectRatio,allCaptions,manualCameras[ins.segmentIndex],storyCameraScenes,d.direction,d.directions,d.source,true);
        }else drawAndRecord(scene, ins, caption, plan.decisions[ins.segmentIndex], applied, tag, aspectRatio, captions ?? scenes.map(s2 => s2.caption), manualCameras[ins.segmentIndex], storyCameraScenes, effectiveDirection?.[ins.segmentIndex], effectiveDirection, directionSource);
        break;
      case 'evidence':
        evidenceElement(scene, ins, applied, tag);
        break;
      case 'documentary-studio':
        documentaryElement(scene, ins, applied, tag);
        break;
      case 'scene-template':
        applySceneTemplate(scene, ins, applied, tag);
        break;
      case 'chroma-craft': {
        const decision = chromaDecisions[ins.segmentIndex];
        if (!scene.colorGrade && decision) {
          scene.colorGrade = structuredClone(decision.grade);
          applied.push(`${tag}: chroma-craft autonomous ${decision.look} grade applied`);
        }
        break;
      }
      default:
        // asset-vault / audio-engine: no scene-layer mutation is theirs to
        // make here (approved-asset selection and the mix live elsewhere);
        // their decisions are in plan/report for those pipelines.
        break;
    }
  }

  // Guarantee pass: when the plan's primary is asset-vault / evidence /
  // type-motion there is no vector-forge instruction at all, so an
  // audio-built scene stayed a lone generic icon on the same
  // background ("still same"). Every built scene gets a designed
  // Vector Forge illustration unless it already carries one.
  out.forEach((scene, segmentIndex) => {
    if(scene.elements.some(e=>!e.hidden&&approvedRoutes[segmentIndex].has(e.id))){
      applied.push(`scene ${segmentIndex + 1} (${scene.id}): verified approved structured route carries scene; no forced illustration`);
      return;
    }
    const hasIllustration = aspectRatio
      ? scene.elements.some(e => !e.hidden && e.fullBleed)
      : scene.elements.some(e =>
        !e.hidden && (e.vectorForge || e.vectorGraphic || e.label.startsWith('Vector Forge /')));
    // VectorForge is not mandatory (owner 2026-12-23): when the model
    // tuned decision says vector null and typographic/type/evidence
    // treatment carries the scene, PulseCut does not force drawing.
    const eng = effectiveDirection?.[segmentIndex]?.engines;
    // Renderer selection: Three.js 3D / D3 data where they improve the
    // scene, chosen by PulseCut + Qwen (rules strict fallback). This
    // must run BEFORE the illustration guarantee returns: through the
    // real UI path compileOfflineScenes already gives every scene a
    // full-bleed illustration, so checking the renderer only when no
    // illustration existed meant a 3D/data scene never actually got
    // its renderer (measured 2026-12-23: D3 attached only where the
    // compile step happened to leave no full-bleed layer, Three.js
    // never attached). The generated illustration it replaces is
    // hidden, not deleted; a user's own full-bleed visual or a
    // background image always wins and the renderer is skipped.
    const renderer = isJourneyScript(allCaptions) ? {kind:'typographic' as const, reason:'continuous world carries journey; D3 gauge inside'} : options.generatedInput?rendererFor(segmentIndex):chooseRenderer(captions?.[segmentIndex] ?? scene.caption, effectiveDirection?.[segmentIndex]);
    if ((renderer.kind === 'three3d' || renderer.kind === 'd3-data')
      && !scene.elements.some(e => !e.hidden && /^(Three\.js 3D|D3 data) \//.test(e.label))
      && !(renderer.kind === 'd3-data' && scene.elements.some(e => !e.hidden && e.dataMotion))
      && !hasVisiblePulsePhoto(scene) && scene.backgroundType !== 'image' && !scene.backgroundImage) {
      const generatedFullBleed = (e: CanvasElement): boolean => Boolean(e.fullBleed)
        && (e.label.startsWith('Sentence illustration /')
          || e.label.startsWith('Vector Forge /')
          || e.id.includes('-pulse-vf-'));
      const userVisual = scene.elements.some(e => !e.hidden && e.fullBleed
        && !generatedFullBleed(e) && !e.label.startsWith('Effects /'));
      if (!userVisual) {
        try {
          const captionForRows = captions?.[segmentIndex] ?? scene.caption;
          const depthMatch = captionForRows.match(/\b([\d,]+)\s*(meters|metres)\b/i);
          const rows = literalDataRows(captionForRows).length
            ? literalDataRows(captionForRows)
            : depthMatch
              ? [{ label: 'surface', value: 0, displayValue: '0 m' },
                 { label: 'depth', value: Number(depthMatch[1].replace(/,/g, '')),
                   displayValue: `${depthMatch[1]} m` }]
              : [];
          // Subject-aware Three.js geometry / literal D3 data, in the
          // scene's own palette — never a generic cube or forced
          // dark template whatever the script says.
          const captionText = captions?.[segmentIndex] ?? scene.caption;
          const sceneBg = renderer.kind === 'three3d'
            && /\b(mars|moon|planet|orbit|satellite|earth|asteroid|comet)\b/i.test(captionText)
            ? '#0b1026'
            : typeof scene.backgroundColor === 'string' && scene.backgroundColor.startsWith('#')
              ? scene.backgroundColor : '#101820';
          // Readable on the scene's own background (audit 2026-12-23:
          // default near-white ink on a pale background was invisible).
          const bgLum = luminance(sceneBg) ?? 0;
          const ink = bgLum > 0.35 ? '#14202b' : '#e8f0f8';
          const accent = /\bmars\b/i.test(captions?.[segmentIndex] ?? scene.caption)
            ? '#c65a33' : bgLum > 0.35 ? '#176b6b' : '#48c7b1';
          const svg = renderer.kind === 'three3d'
            ? buildVaultGraphic('cube', '', [], {
              background: sceneBg, ink, accent, aspectRatio,
              subject: `${effectiveDirection?.[segmentIndex]?.subject ?? ''} ${captions?.[segmentIndex] ?? scene.caption}`,
            })
            : rows.length >= 1
              ? buildVaultGraphic('bar', depthMatch ? `${depthMatch[1]} m` : '', rows,
                { background: sceneBg, ink, accent, aspectRatio })
              : null;
          if (svg) {
            // Renderer joins the scene, it does not replace the
            // caption-matched illustration (owner 2026-12-23: Mars
            // comparison vanished under a lone 3D sphere). With a
            // generated illustration present it sits as an inset
            // panel; alone it takes the frame.
            const hasIllustration = scene.elements.some(e => !e.hidden && generatedFullBleed(e));
            const inset = false; // full-frame or none: never an inset box over illustration (Alisha 2026-12-23)
            if (hasIllustration) return; // illustration already carries scene; renderer would only cover it
            scene.elements.push({
              id: uniqueId(scene, `${scene.id}-pulse-renderer-${segmentIndex}`),
              type: 'image', label: renderer.kind === 'three3d' ? 'Three.js 3D / depth scene' : 'D3 data / narrated figures',
              x: inset ? 64 : 0, y: inset ? 6 : 0,
              width: inset ? 33 : 100, height: inset ? 62 : 100,
              color: '#ffffff', fontSize: 30,
              opacity: 1, animation: 'zoom-in', easing: 'ease-out', animDuration: 0.9, delay: 0,
              // Living renderer layer in preview, not a static card:
              // slow push + drift, individual phase by scene index.
              loopAnimation: 'float', loopSpeed: 0.45 + (segmentIndex % 3) * 0.12,
              motionTracks: {
                scale: [{ at: 0, value: 1.01, easing: 'smooth' as const },
                  { at: 1, value: 1.05, easing: 'smooth' as const }],
                // x track is absolute position %, not an offset.
                x: [{ at: 0, value: (inset ? 64 : 0) + (segmentIndex % 2 ? 0.4 : -0.4), easing: 'smooth' as const },
                  { at: 1, value: (inset ? 64 : 0) + (segmentIndex % 2 ? -0.4 : 0.4), easing: 'smooth' as const }],
              },
              imageUrl: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
              diagram: true,
              fullBleed: !inset, zIndex: maxZ(scene) + 1,
            });
            applied.push(`scene ${segmentIndex + 1} (${scene.id}): renderer ${renderer.kind} (${renderer.source}: ${renderer.reason})`);
            if (hasIllustration || !/depth gauge/.test(renderer.reason)) return;
            // Depth gauge only: fall through so the caption-matched
            // illustration is drawn under the renderer inset.
          }
        } catch { /* fall through to vector illustration */ }
      }
    }
    if(options.generatedInput){
      const title=explicitTitle(segmentIndex);
      if(title&&designedTitle(scene,segmentIndex,title))return;
      if(hasMeaningfulPulseVisual(scene,aspectRatio)&&scene.elements.some(e=>!e.hidden&&e.fullBleed&&!/^(Three\.js 3D|D3 data) \//.test(e.label)))return;
      // Diagram/typographic primary (owner 2026-12-23): designed type
      // + diagram motif IS the visual for data/abstract sentences.
      // The guarantee must not force a narrative illustration over it
      // (that stamped money-coins on every business scene).
      const primary=primaryVisualType(allCaptions,allCaptions[segmentIndex]??scene.caption);
      if((primary.type==='diagram'||primary.type==='typographic')
        &&hasDesignedPulseTypography(scene,aspectRatio)
        &&scene.elements.some(e=>!e.hidden&&/^Type Motion \/ headline\b/.test(e.label))){
        visualRequirements[segmentIndex]={sceneId:scene.id,kind:'designed-typography',aspectRatio};
        applied.push(`scene ${segmentIndex+1} (${scene.id}): ${primary.type} primary carries scene (${primary.reason}); no forced illustration`);
        return;
      }
      if(explicitDesignedTech(segmentIndex)&&designedTitle(scene,segmentIndex,scene.caption,true))return;
      if(!VECTOR_FORGE_ENABLED){
        // Owner: VectorForge OFF. Designed typography (type-motion +
        // scene-template) carries the scene; matched AssetVault /
        // Three.js / D3 / evidence layers already present stay.
        if(designedTitle(scene,segmentIndex,allCaptions[segmentIndex]??scene.caption))return;
        applied.push(`scene ${segmentIndex+1} (${scene.id}): vector-forge OFF; template/type/asset layers carry scene`);
        return;
      }
      const prefix=scene.id+`-pulse-vf-${segmentIndex}`,original=options.originalScenes?.[segmentIndex];
      const failedDraft=scene.elements.some(e=>e.id.startsWith(prefix)&&!original?.elements.some(p=>p.id===e.id));
      if(failedDraft)scene.elements=scene.elements.filter(e=>!e.id.startsWith(prefix)||original?.elements.some(p=>p.id===e.id));
      const d=failedDraft?{direction:ruleDirection[segmentIndex],directions:ruleDirection,source:'rule-director' as const}:drawDirection(segmentIndex);
      applied.push(`scene ${segmentIndex+1} (${scene.id}): no completed alternative visual; generating actual narrative artwork instead of caption fallback`);
      drawAndRecord(scene,{id:`seg${segmentIndex}:narrative-visual-fallback`,engine:'vector-forge',segmentIndex,role:'support',priority:30,
        timing:{startSec:0,endSec:scene.duration,beatsSec:[]},intent:'meaningful narrative illustration',payload:{subjects:plan.decisions[segmentIndex]?.subjects??[]},
        constraints:[],dependsOn:[],fallback:'preserve-existing',reason:'no actual alternative visual',subTasks:[]} as PulseEngineInstruction,
        allCaptions[segmentIndex]??scene.caption,plan.decisions[segmentIndex],applied,`scene ${segmentIndex+1} (${scene.id})`,aspectRatio,
        allCaptions,manualCameras[segmentIndex],storyCameraScenes,d.direction,d.directions,d.source,true);
      return;
    }
    // Model-authoritative: even with a compiled illustration present,
    // the model's whole-script subject must drive the scene (redraw
    // inside applyVectorForge hides the generated layer). Only skip
    // when the model itself said vector is not needed.
    if (hasIllustration && directionSource !== 'local-director') return;
    if (hasIllustration && eng && eng.vector === null) return;
    // Need-based primary wins (audit 2026-12-23): when PulseCut chose
    // typography or an approved asset as primary, the guarantee used
    // to draw an illustration over it and hide the kinetic headline /
    // AssetVault layers — TypeMotion and AssetVault gave nothing
    // visible. Their directed layers carry these scenes instead.
    const primaryMode = plan.decisions[segmentIndex]?.mode;
    if (!hasIllustration && primaryMode === 'typography'
      && scene.elements.some(e => !e.hidden && e.typeMotion)) {
      applied.push(`scene ${segmentIndex + 1} (${scene.id}): type-motion primary carries scene; no forced illustration`);
      return;
    }
    if (!hasIllustration && primaryMode === 'none'
      && scene.elements.filter(e => !e.hidden && e.label.startsWith('AssetVault · ')).length >= 2) {
      applied.push(`scene ${segmentIndex + 1} (${scene.id}): asset-vault primary carries scene; no forced illustration`);
      return;
    }
    if (eng && eng.vector === null
      && (eng.template?.layout === 'typographic' || eng.type || eng.evidence)) {
      applied.push(`scene ${segmentIndex + 1} (${scene.id}): vector-forge not selected by PulseCut/model; ${eng.template?.layout ?? 'type/evidence'} treatment carries scene`);
      return;
    }
    if(!VECTOR_FORGE_ENABLED){applied.push(`scene ${segmentIndex + 1} (${scene.id}): vector-forge OFF by owner; no forced illustration`);return;}
    drawAndRecord(scene, {
      id: `seg${segmentIndex}:vector-forge-guarantee`,
      engine: 'vector-forge', segmentIndex, role: 'support', priority: 30,
      timing: { startSec: 0, endSec: scene.duration, beatsSec: [] },
      intent: 'designed setting illustration for every built scene',
      payload: { subjects: [] }, constraints: [], dependsOn: [],
      fallback: 'preserve-existing', reason: 'no vector-forge instruction in plan',
      subTasks: [],
    } as PulseEngineInstruction,
    captions?.[segmentIndex] ?? scene.caption,
    plan.decisions[segmentIndex], applied,
    `scene ${segmentIndex + 1} (${scene.id})`, aspectRatio,
    captions ?? scenes.map(s2 => s2.caption), manualCameras[segmentIndex], storyCameraScenes, effectiveDirection?.[segmentIndex], effectiveDirection, directionSource);
  });

  // Camera budget across the whole video (owner 2026-12-22): at most
  // ~1/3 of scenes move whole-frame, never the same move consecutively.
  // Manual cameras are the user's choice and are never removed.
  {
    const n = out.length;
    const budget = n <= 2 ? 1 : Math.max(1, Math.floor(n / 3));
    const signature = (i: number): string => {
      const c = out[i].cameraMotion!;
      const dx = c.to.x - c.from.x, dy = c.to.y - c.from.y, dz = c.to.zoom - c.from.zoom;
      return Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) >= 4 ? (dy > 0 ? 'slide-down' : 'slide-up')
        : Math.abs(dx) >= 4 ? (dx > 0 ? 'slide-right' : 'slide-left')
        : dz >= 0 ? 'zoom-in' : 'zoom-out';
    };
    const magnitude = (i: number): number => {
      const c = out[i].cameraMotion!;
      return Math.abs(c.to.zoom - c.from.zoom) + (Math.abs(c.to.x - c.from.x) + Math.abs(c.to.y - c.from.y)) / 100;
    };
    const candidates = out.map((_, i) => i)
      .filter((i) => out[i].cameraMotion?.enabled && !manualCameras[i] && magnitude(i) > 0.01)
      .sort((a, b) => Number(storyCameraScenes.has(b)) - Number(storyCameraScenes.has(a))
        || magnitude(b) - magnitude(a) || a - b);
    const kept = new Set<number>();
    for (const i of candidates) {
      if (kept.size >= budget) break;
      if ([i - 1, i + 1].some((j) => kept.has(j) && signature(j) === signature(i))) continue;
      kept.add(i);
    }
    candidates.forEach((i) => {
      if (kept.has(i)) return;
      out[i].cameraMotion = undefined;
      applied.push(`scene ${i + 1} (${out[i].id}): camera locked by ~1/3 budget/repeat rule; layer motion only`);
    });
  }

  // DepthMotion parallax (audit 2026-12-23): every camera instruction
  // carried a depth sub-task with a parallax factor, but nothing ever
  // set depthMotion, so the sub-engine never visibly contributed.
  // On scenes whose earned camera survived the budget, spread visible
  // generated layers across depth planes by stacking order (back
  // slower, front faster). Manual depth/camera always wins; locked
  // camera scenes get no depth (parallax needs the move).
  out.forEach((scene, i) => {
    if (!scene.cameraMotion?.enabled || manualCameras[i]) return;
    const layers = scene.elements
      .filter(e => !e.hidden && !e.locked && !e.depthMotion)
      .sort((a, b) => a.zIndex - b.zIndex);
    if (layers.length < 2) return;
    layers.forEach((e, j) => {
      const t = layers.length === 1 ? 0.5 : j / (layers.length - 1);
      e.depthMotion = { factor: Math.round((0.72 + t * 0.56) * 100) / 100 };
    });
    applied.push(`scene ${i + 1} (${scene.id}): depth-motion parallax 0.72->1.28 across ${layers.length} layer(s)`);
  });

  // Documentary strap sizing (render-watch 2026-12-23): a chapter
  // opener/card over a full-bleed illustration must not cover the
  // frame; shrink it to a lower-third strap. Alone, it keeps size.
  out.forEach(scene => {
    if (!scene.elements.some(e => !e.hidden && e.fullBleed)) return;
    for (const e of scene.elements) {
      if (!e.hidden && !e.locked && e.documentary && e.height > 24) {
        e.x = 4; e.y = 60; e.width = Math.min(e.width, 58); e.height = 16;
      }
    }
  });

  // A verified geographic or blood-flow mechanism panel is the focal image,
  // not a small floating widget. Preserve its actual map projection,
  // data and author ownership; only make its portrait frame readable.
  if(options.generatedInput&&aspectRatio==='9:16')out.forEach((scene,i)=>{
    for(const e of scene.elements)if(!e.hidden&&!e.locked&&(e.geoMotion||e.graphicKind==='vm-blood-circulation')&&approvedRoutes[i]?.has(e.id)){
      e.x=4;e.width=92;e.y=12;e.height=66;
    }
  });

  // Narration captions already have their own timeline. Generated raw
  // transcript headlines must not float above real narrative artwork.
  // Preserve all user-authored text and explicitly designed titles.
  if(options.generatedInput)out.forEach((scene,i)=>{
    if(visualRequirements[i]?.kind!=='visual')return;
    if(plan.decisions[i]?.mode==='typography')return; // typography-primary: kinetic headline is the design
    const original=options.originalScenes?.[i];
    for(const e of scene.elements)if(!e.hidden&&!e.locked&&
      e.label==='PulseCut kinetic headline'&&e.text===scene.caption&&
      !original?.elements.some(p=>p.id===e.id)) e.hidden=true;
  });

  // Need-based engine selection (owner correction 2026-12-23): all
  // engines stay available, PulseCut uses one only if the scene
  // needs it; if not needed it gives nothing. Runs last so it can
  // judge the layers earlier instructions created, add at most one
  // earned overlay, and clean up forced overlays from the old pass.
  const engineSelection = applyNeedBasedEngines(
    out, allCaptions, effectiveDirection, preExisting, applied, approvedRoutes, approvedPhotoIds,
  );

  // Finishing (owner 2026-12-23): subtle grade / transition / effects
  // only where the scene's meaning earns them, neutral + clean cut by
  // default, continuity-smoothed — preview and export alike.
  applyGradeTransitionEffects(out, allCaptions, effectiveDirection, applied);
  // Readability safety only (exposure floor, near-black lift, caps);
  // never re-decides transitions or effects.
  rebalanceFinishing(out, allCaptions, effectiveDirection, preExisting, applied);

  // Log honesty (audit 2026-12-23): the finishing pass is the final
  // grade authority and may keep a scene neutral; the selection log
  // must not claim ChromaCraft contributed where the final grade is
  // exactly neutral.
  engineSelection.forEach((log, i) => {
    const g = out[i]?.colorGrade;
    const neutral = !g || (g.saturation === 100 && g.warmth === 0 && g.hue === 0
      && g.exposure === 0 && g.contrast === 100);
    const at = log.selected.findIndex(s => s.engine === 'chroma-craft');
    if (neutral && at >= 0) {
      log.selected.splice(at, 1);
      log.notNeeded.push({ engine: 'chroma-craft', reason: 'finishing kept grade neutral (nothing earned)' });
      log.engines = log.selected.map(s => `${s.engine} (${s.reason})`);
      log.grade = 'grade neutral (finishing)';
    }
  });

  return { scenes: out, plan, report, applied, engineSelection,vectorReviewOwners,vectorReviewDirections:effectiveDirection,visualRequirements };
}
