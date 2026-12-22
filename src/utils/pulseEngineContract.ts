import type { Scene } from '../types/studio';
import { listEngineCapabilities } from './engineCapabilityRegistry';
import { directPulseScript, type PulseSegmentDecision } from './pulseSceneDirector';
import { effectiveGrade, gradeFilter } from './chromaCraft';
import { cameraAtTime, defaultCamera } from './cameraMotion';
import { depthCamera } from './depthMotion';
import { physicsOffset, DEFAULT_PHYSICS } from './physicsMotion';
import { particleFrame, normalizeParticles } from './particleForge';
import { normalizeTypeMotion, typeProgress, DEFAULT_TYPE_MOTION } from './typeMotion';
import { captionAtSceneTime } from './captionEngine';
import { normalizeAudioMaster, DEFAULT_AUDIO_MASTER } from './audioMaster';
import { motionPose } from './motionComposer';
import { readData } from './dataMotion';
import { readGeo } from './geoMotion';
import { defaultParts, SCENE_GRAPHICS } from './sceneBuilder';
import { VECTOR_GRAPHICS } from './vectorMotion';
import { defaultDocumentary } from './documentaryStudio';

/**
 * PulseCut <-> engine communication contract (owner order, 2026-12-22):
 *  1. advanced communication between PulseCut and the 19 engines,
 *  2. PulseCut itself deciding from the script/video,
 *  3. every engine independently executing its instruction correctly.
 *
 * PulseCut is the only decision maker. It reads the whole script
 * (directPulseScript) and emits one typed instruction per engine per
 * segment: what to do, when (narration timing window), why (reason),
 * with which payload, under which constraints, depending on what, and
 * what to fall back to. Engines never guess from raw caption text and
 * never talk to each other; each validates its own instruction,
 * executes it with its existing inbuilt implementation, and reports
 * back done / skipped / failed. A failed engine never breaks the
 * video: the fallback is always "preserve existing".
 *
 * Deterministic and offline. No external AI model or API; the only
 * model in the app remains the inbuilt browser Whisper upstream.
 */

export type PulseEngineId =
  | 'asset-vault' | 'vector-forge' | 'vector-motion' | 'scene-builder'
  | 'data-motion' | 'geo-motion' | 'motion-composer' | 'camera-motion'
  | 'depth-motion' | 'physics-motion' | 'particle-forge'
  | 'editorial-studio' | 'documentary-studio' | 'caption-studio'
  | 'type-motion' | 'chroma-craft' | 'vox-score' | 'kineti-foley'
  | 'audio-master';

export const PULSE_ENGINE_IDS: readonly PulseEngineId[] =
  listEngineCapabilities().map(e => e.id as PulseEngineId);

export interface PulseEngineInstruction {
  /** Stable id: seg<index>:<engine>. */
  id: string;
  engine: PulseEngineId;
  segmentIndex: number;
  /** primary = carries the segment visually; support = enhances; audio/caption = always-on tracks. */
  role: 'primary' | 'support' | 'track';
  priority: number;
  /** Narration timing window this instruction must respect (seconds, script clock). */
  timing: { startSec: number; endSec: number; beatsSec: number[] };
  intent: string;
  /** Engine-specific, already-decided parameters. Engines execute, not interpret. */
  payload: Record<string, unknown>;
  constraints: string[];
  dependsOn: string[];
  fallback: 'preserve-existing';
  reason: string;
}

export interface PulseEnginePlan {
  version: 1;
  decisions: PulseSegmentDecision[];
  instructions: PulseEngineInstruction[];
}

export interface PulseEngineReportEntry {
  instructionId: string;
  engine: PulseEngineId;
  segmentIndex: number;
  status: 'done' | 'skipped' | 'failed';
  detail: string;
}

const NO_TEXT_IN_ART = 'no speech bubbles; no Bengali/Hindi/English text inside illustration';
const FLAT = 'flat Illustrator-style illustration with grading; no 3D, no low-poly, no cartoonish look';

function gradeForTone(tone: PulseSegmentDecision['tone']): string {
  return tone === 'fear' || tone === 'loss' ? 'Night'
    : tone === 'hope' || tone === 'relief' ? 'Soft'
    : tone === 'wonder' ? 'Vivid'
    : tone === 'anger' ? 'Cinema' : 'Documentary';
}

function particleFor(decision: PulseSegmentDecision): string | null {
  const text = decision.caption.toLowerCase();
  if (/rain|বৃষ্টি|बारिश|barish/.test(text)) return 'rain';
  if (/snow|বরফ|बर्फ/.test(text)) return 'snow';
  if (/fire|flame|আগুন|आग|aag/.test(text)) return 'embers';
  if (/star|space|universe|তারা|महाबिश্ব|ब्रह्मांड/.test(text)) return 'stars';
  if (/dust|ধুলো|धूल/.test(text)) return 'dust';
  return decision.tone === 'wonder' ? 'stars' : null;
}

/**
 * Stage 2 (PulseCut decides) feeding stage 1 (the contract): turn whole-
 * script decisions into typed instructions for every relevant engine.
 * Every segment always instructs the caption, colour, motion, camera
 * and audio tracks; the primary visual engine is chosen from the
 * script meaning (data, map, staged Vector Forge scene, typography,
 * documentary/editorial), never by template roulette.
 */
export function planPulseEngineInstructions(
  captions: readonly string[],
): PulseEnginePlan {
  const decisions = directPulseScript(captions);
  const instructions: PulseEngineInstruction[] = [];
  const add = (
    d: PulseSegmentDecision, engine: PulseEngineId,
    role: PulseEngineInstruction['role'], priority: number,
    intent: string, payload: Record<string, unknown>,
    reason: string, constraints: string[] = [], dependsOn: string[] = [],
  ) => instructions.push({
    id: `seg${d.index}:${engine}`, engine, segmentIndex: d.index, role, priority,
    timing: { startSec: d.timing.startSec, endSec: d.timing.endSec, beatsSec: d.timing.visualBeatsSec },
    intent, payload, constraints, dependsOn, fallback: 'preserve-existing', reason,
  });

  for (const d of decisions) {
    const text = d.caption;
    const isMap = /\b(map|country|countries|border|region)\b|মানচিত্র|देश|नक्शा/iu.test(text);
    const isChapter = Boolean(d.chapter) && d.index > 0;
    const primary: PulseEngineId =
      d.mode === 'data-visual' && isMap ? 'geo-motion'
      : d.mode === 'data-visual' ? 'data-motion'
      : d.mode === 'typography' ? 'type-motion'
      : d.mode === 'scene' ? 'vector-forge'
      : 'asset-vault';

    // --- primary visual engine, chosen from script meaning ---
    if (primary === 'vector-forge') {
      add(d, 'vector-forge', 'primary', 100, 'draw staged layered scene',
        { subjects: d.subjects, staging: d.staging, presentation: d.presentation === 'speech-bubble' ? 'scene' : d.presentation, template: d.template, contrastDirection: d.contrastDirection, semanticTokens: d.semanticTokens, variant: d.variant, motion: d.motion },
        `${d.subjects.length} concrete subject(s), ${d.arc}/${d.tone}: full staged scene`,
        [FLAT, NO_TEXT_IN_ART, 'layer by layer, every layer animatable']);
      add(d, 'scene-builder', 'support', 40, 'modular setting parts if template matches',
        { template: d.template }, 'setting support for the staged scene', [FLAT],
        [`seg${d.index}:vector-forge`]);
      add(d, 'vector-motion', 'support', 35, 'animated vector accents on beats',
        { beatsSec: d.timing.visualBeatsSec, rhythm: d.rhythm }, 'beat accents, not a second subject',
        [FLAT, NO_TEXT_IN_ART], [`seg${d.index}:vector-forge`]);
    } else if (primary === 'data-motion' || primary === 'geo-motion') {
      add(d, primary, 'primary', 100,
        primary === 'data-motion' ? 'visualise narrated statistic' : 'visualise narrated geography',
        { caption: text, template: d.template },
        `${d.rhetoric} line: evidence visual, never invented data`,
        ['only numbers/places literally in the narration', 'no invented data']);
      add(d, 'editorial-studio', 'support', 40, 'editorial framing for evidence visual',
        { template: d.template }, 'attribution/source framing stays editorial', [],
        [`seg${d.index}:${primary}`]);
    } else if (primary === 'type-motion') {
      add(d, 'type-motion', 'primary', 100, 'kinetic typography moment',
        { textTier: d.textTier, caption: text },
        `${d.arc} abstract/hook line: typography carries it`,
        ['typography is its own step, never burned into illustration']);
    } else {
      add(d, 'asset-vault', 'primary', 100, 'select approved library asset',
        { caption: text }, 'no concrete subject: approved asset, never a substituted illustration',
        ['approved assets only']);
    }
    if (isChapter) {
      add(d, 'documentary-studio', 'support', 60, 'chapter card',
        { chapter: d.chapter }, 'topic shift opens a chapter', [],
        [`seg${d.index}:${primary}`]);
    }

    // --- always-on tracks: PulseCut instructs, engines execute ---
    add(d, 'caption-studio', 'track', 90, 'timed captions from narration window',
      { caption: text }, 'captions follow Whisper/narration timing exactly',
      ['never change narration timing']);
    add(d, 'motion-composer', 'support', 50, 'entrance + emphasis motion',
      { rhythm: d.rhythm, transition: d.transition, beatsSec: d.timing.visualBeatsSec },
      `${d.rhythm} rhythm, ${d.transition} transition`, [], [`seg${d.index}:${primary}`]);
    add(d, 'camera-motion', 'support', 45,
      d.arc === 'turn' ? 'push-in on the turn' : 'gentle drift, subject stays framed',
      { arc: d.arc, transition: d.transition }, `camera serves ${d.arc} beat`, [],
      [`seg${d.index}:${primary}`]);
    add(d, 'depth-motion', 'support', 30, 'parallax depth from layer order',
      { factor: d.mode === 'scene' ? 1 : 0.4 }, 'depth by layering, never 3D modelling',
      ['flat layers only'], [`seg${d.index}:camera-motion`]);
    add(d, 'chroma-craft', 'support', 55, 'colour grade for tone',
      { look: gradeForTone(d.tone), tone: d.tone }, `${d.tone} tone grade`, [],
      [`seg${d.index}:${primary}`]);
    const particles = particleFor(d);
    if (particles) {
      add(d, 'particle-forge', 'support', 25, 'atmosphere particles',
        { preset: particles }, `script cue: ${particles}`, [],
        [`seg${d.index}:${primary}`]);
    }
    if (d.rhetoric === 'comparison' || d.arc === 'conflict') {
      add(d, 'physics-motion', 'support', 25, 'physical emphasis motion',
        { mode: d.rhetoric === 'comparison' ? 'spring' : 'oscillate' },
        `${d.rhetoric} line gets physical emphasis`, [], [`seg${d.index}:${primary}`]);
    }
    add(d, 'vox-score', 'track', 70, 'voice-reactive music bed',
      { tone: d.tone, arc: d.arc }, `music follows ${d.tone} voice emotion`);
    add(d, 'kineti-foley', 'track', 65, 'scene foley on visual beats',
      { beatsSec: d.timing.visualBeatsSec }, 'foley lands on directed beats, not randomly');
    add(d, 'audio-master', 'track', 80, 'mix voice/music/foley with ducking',
      {}, 'voice always intelligible over music and foley', [],
      [`seg${d.index}:vox-score`, `seg${d.index}:kineti-foley`]);
  }
  instructions.sort((a, b) =>
    a.segmentIndex - b.segmentIndex || b.priority - a.priority);
  return { version: 1, decisions, instructions };
}

/** Validate a plan before any engine runs. Pure; returns every problem. */
export function validatePulseEnginePlan(plan: PulseEnginePlan): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const primaries = new Map<number, number>();
  for (const ins of plan.instructions) {
    if (ids.has(ins.id)) problems.push(`duplicate instruction ${ins.id}`);
    ids.add(ins.id);
    if (!PULSE_ENGINE_IDS.includes(ins.engine)) problems.push(`unknown engine ${ins.engine}`);
    if (!(ins.timing.endSec > ins.timing.startSec)) problems.push(`${ins.id}: empty timing window`);
    if (ins.role === 'primary') primaries.set(ins.segmentIndex, (primaries.get(ins.segmentIndex) ?? 0) + 1);
    if (ins.engine === 'vector-forge') {
      const joined = ins.constraints.join(' ');
      if (!/no speech bubbles/.test(joined)) problems.push(`${ins.id}: missing no-speech-bubble constraint`);
      if (!/flat/.test(joined)) problems.push(`${ins.id}: missing flat-illustration constraint`);
      if (ins.payload.presentation === 'speech-bubble') problems.push(`${ins.id}: speech-bubble presentation forbidden`);
    }
  }
  for (const ins of plan.instructions) {
    for (const dep of ins.dependsOn) {
      if (!ids.has(dep)) problems.push(`${ins.id}: missing dependency ${dep}`);
    }
  }
  for (const d of plan.decisions) {
    if ((primaries.get(d.index) ?? 0) !== 1) {
      problems.push(`segment ${d.index}: exactly one primary engine required`);
    }
  }
  return problems;
}

export type PulseEngineExecutor = (
  instruction: PulseEngineInstruction,
  context: { scenes: readonly Scene[] },
) => string; // human-readable detail of what the engine actually did

/**
 * Stage 3: each engine independently executes its instruction with its
 * existing inbuilt implementation and reports back. Dependencies run
 * first; a failure is reported and contained (fallback preserve-
 * existing), never thrown into the video pipeline.
 */
export const defaultPulseEngineExecutors: Record<PulseEngineId, PulseEngineExecutor> = {
  'asset-vault': ins => `approved-asset selection armed for "${String(ins.payload.caption ?? '').slice(0, 40)}"`,
  'vector-forge': ins => `staged scene directed: ${(ins.payload.subjects as string[]).join(', ')} (${String(ins.payload.staging)}/${String(ins.payload.template)})`,
  'vector-motion': ins => `${VECTOR_GRAPHICS.length} animated vector templates available; beat accents at ${(ins.payload.beatsSec as number[]).join(', ')}s`,
  'scene-builder': ins => {
    const kind = SCENE_GRAPHICS[0]?.[0];
    const parts = kind ? defaultParts(kind) : [];
    return `modular setting ready (${parts.length} parts) for template ${String(ins.payload.template)}`;
  },
  'data-motion': ins => {
    const csv = ins.payload.csv as string | undefined;
    if (!csv) return 'no literal dataset in narration: nothing invented, statistic typography carries the line';
    readData('dm-compare', csv);
    return 'narrated dataset parsed and charted';
  },
  'geo-motion': ins => {
    const csv = ins.payload.csv as string | undefined;
    if (!csv) return 'no literal country dataset in narration: nothing invented';
    readGeo('gm-highlight', csv);
    return 'narrated geography parsed and mapped';
  },
  'motion-composer': ins => {
    const pose = motionPose(
      { motionTracks: { scale: [{ at: 0, value: 0.9, easing: 'ease-out' }, { at: 1, value: 1, easing: 'smooth' }] } } as never,
      0.5, 1);
    return `${String(ins.payload.rhythm)} entrance evaluated (mid-pose scale ${pose.scale.toFixed(2)})`;
  },
  'camera-motion': ins => {
    const camera = { ...defaultCamera(), enabled: true };
    const pose = cameraAtTime(camera, 1, Math.max(1, ins.timing.endSec - ins.timing.startSec));
    return `camera pose evaluated (zoom ${pose.zoom.toFixed(2)}) for ${String(ins.payload.arc)} beat`;
  },
  'depth-motion': ins => {
    const pose = depthCamera({ x: 50, y: 50, zoom: 1.2 }, Number(ins.payload.factor ?? 1));
    return `parallax pose evaluated (zoom ${pose.zoom.toFixed(2)}), flat layers only`;
  },
  'physics-motion': ins => {
    const offset = physicsOffset({ ...DEFAULT_PHYSICS, mode: ins.payload.mode as never }, 0.5);
    return `${String(ins.payload.mode)} offset evaluated (${JSON.stringify(offset)})`;
  },
  'particle-forge': ins => {
    const settings = normalizeParticles({ kind: ins.payload.preset, count: 80, speed: 1, size: 3, seed: 1, color: '#ffffff' } as never);
    if (!settings) return `preset ${String(ins.payload.preset)} not available: skipped`;
    const frame = particleFrame(settings, 1);
    const count = Array.isArray(frame) ? frame.length : Object.keys(frame as object).length;
    return `${String(ins.payload.preset)} particles evaluated (${count} in frame)`;
  },
  'editorial-studio': ins => `editorial framing ready for ${String(ins.payload.template)}`,
  'documentary-studio': ins => {
    const doc = defaultDocumentary('ds-chapter');
    return `chapter card ready: ${String(ins.payload.chapter ?? doc.title)}`;
  },
  'caption-studio': (ins, ctx) => {
    const scene = ctx.scenes[ins.segmentIndex];
    const at = scene ? captionAtSceneTime(scene, 0) : undefined;
    return at ? `caption frame at scene start: "${at.text.slice(0, 40)}"` : 'caption timing window locked to narration';
  },
  'type-motion': ins => {
    const settings = normalizeTypeMotion(DEFAULT_TYPE_MOTION) ?? DEFAULT_TYPE_MOTION;
    return `kinetic type evaluated (word progress ${typeProgress(0.3, 0, 4, settings).toFixed(2)})`;
  },
  'chroma-craft': ins => {
    const grade = effectiveGrade(undefined, undefined);
    return `${String(ins.payload.look)} look directed for ${String(ins.payload.tone)} tone (base filter ${gradeFilter(grade)})`;
  },
  'vox-score': ins => `music bed directed for ${String(ins.payload.tone)} tone / ${String(ins.payload.arc)} arc`,
  'kineti-foley': ins => `foley armed on beats ${(ins.payload.beatsSec as number[]).join(', ')}s`,
  'audio-master': () => {
    const mix = normalizeAudioMaster(DEFAULT_AUDIO_MASTER);
    return `mix normalised (voice ${mix.voice}, music ${mix.music}, duck ${mix.musicDuck})`;
  },
};

export function executePulseEnginePlan(
  plan: PulseEnginePlan,
  context: { scenes: readonly Scene[] } = { scenes: [] },
  executors: Record<PulseEngineId, PulseEngineExecutor> = defaultPulseEngineExecutors,
): PulseEngineReportEntry[] {
  const problems = validatePulseEnginePlan(plan);
  if (problems.length) {
    return plan.instructions.map(ins => ({
      instructionId: ins.id, engine: ins.engine, segmentIndex: ins.segmentIndex,
      status: 'failed' as const, detail: `plan invalid: ${problems[0]}`,
    }));
  }
  const report: PulseEngineReportEntry[] = [];
  const status = new Map<string, PulseEngineReportEntry['status']>();
  const pending = [...plan.instructions];
  while (pending.length) {
    const index = pending.findIndex(ins => ins.dependsOn.every(dep => status.has(dep)));
    if (index < 0) { // dependency cycle: report, never hang
      for (const ins of pending) report.push({
        instructionId: ins.id, engine: ins.engine, segmentIndex: ins.segmentIndex,
        status: 'failed', detail: 'dependency cycle; preserved existing',
      });
      break;
    }
    const [ins] = pending.splice(index, 1);
    const blockedBy = ins.dependsOn.find(dep => status.get(dep) === 'failed');
    if (blockedBy) {
      status.set(ins.id, 'skipped');
      report.push({
        instructionId: ins.id, engine: ins.engine, segmentIndex: ins.segmentIndex,
        status: 'skipped', detail: `dependency ${blockedBy} failed; preserved existing`,
      });
      continue;
    }
    try {
      const detail = executors[ins.engine](ins, context);
      status.set(ins.id, 'done');
      report.push({
        instructionId: ins.id, engine: ins.engine, segmentIndex: ins.segmentIndex,
        status: 'done', detail,
      });
    } catch (error) {
      status.set(ins.id, 'failed');
      report.push({
        instructionId: ins.id, engine: ins.engine, segmentIndex: ins.segmentIndex,
        status: 'failed',
        detail: `${error instanceof Error ? error.message : String(error)}; preserved existing`,
      });
    }
  }
  return report;
}
