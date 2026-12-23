import type { Scene } from '../types/studio';
import { listEngineCapabilities, resolveEngineId } from './engineCapabilityRegistry';
import { directPulseScript, type PulseSegmentDecision } from './pulseSceneDirector';
import { decideAutonomousGrade, statsFromPalette, type ChromaTone } from './chromaAutonomous';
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
import { analyzePulseScript, type PulseBrainPlan } from './pulseAdvancedDirector';
import { planAutonomousAudioMix, type AudioSegmentMix } from './audioEngineIntelligence';
import { planAutonomousMotion, type MotionSegmentPlan } from './motionForgeIntelligence';
import { planAutonomousCamera, type CameraSegmentPlan } from './cameraIntelligence';
import { planAutonomousCaptions, type CaptionSegmentPlan } from './captionIntelligence';
import { planAutonomousType, type TypeSegmentPlan } from './typeIntelligence';
import { planAutonomousEvidence, type EvidenceSegmentPlan } from './evidenceIntelligence';
import { planAutonomousDocumentary, type DocumentarySegmentPlan } from './documentaryIntelligence';
import { planAutonomousSceneTemplate, type SceneTemplateSegmentPlan } from './sceneTemplateIntelligence';
import { planAutonomousAssets, type AssetSegmentPlan } from './assetVaultIntelligence';
import { analyzeTypographicScript, typographicEnginePlan } from './typographicStyle';
import type { LocalSceneDirection } from './localDirector';
import { VECTOR_FORGE_ENABLED } from './vectorForgeSwitch';

/**
 * PulseCut <-> engine communication contract (owner order, 2026-12-22):
 *  1. advanced communication between PulseCut and the engines
 *     (19, merged to 15 in stage 1 and to 11 in stage 2 below),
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

/**
 * Engine merge stage 1 (owner-approved 2026-12-22): 19 -> 15 engines
 * under PulseCut. Editorial Studio is a sub-module of Documentary
 * Studio, DepthMotion a parallax sub-module of CameraMotion,
 * VectorMotion+SceneBuilder one scene-template engine, and
 * DataMotion+GeoMotion one evidence engine. Stage 2 (same day, owner
 * approved continuing to 11): Motion Composer+PhysicsMotion+
 * ParticleForge become MotionForge, and VoxScore+KinetiFoley+
 * AudioMaster one audio engine (master sub-task always runs last).
 * Merge changes only the
 * PulseCut-facing identity: every old id survives as a sub-module id
 * and alias (see engineCapabilityRegistry), no code is deleted, and
 * each sub-module still executes and reports independently.
 */
export type PulseEngineId =
  | 'asset-vault' | 'vector-forge' | 'scene-template' | 'evidence'
  | 'motion-forge' | 'camera-motion'
  | 'documentary-studio' | 'caption-studio'
  | 'type-motion' | 'chroma-craft' | 'audio-engine';

export const PULSE_ENGINE_IDS: readonly PulseEngineId[] =
  listEngineCapabilities().map(e => e.id as PulseEngineId);

/** Sub-module ids each merged engine may be instructed to run. */
export const PULSE_ENGINE_SUB_MODULES: Readonly<Record<PulseEngineId, readonly string[]>> =
  Object.fromEntries(listEngineCapabilities().map(e =>
    [e.id, e.subModules.map(m => m.id)])) as unknown as Record<PulseEngineId, readonly string[]>;

/** Resolve a pre-merge engine id (alias) to its merged engine + sub-module. */
export function resolvePulseEngineId(id: string):
  { engine: PulseEngineId; subModule: string } | undefined {
  const resolved = resolveEngineId(id);
  return resolved ? { engine: resolved.engine as PulseEngineId, subModule: resolved.subModule } : undefined;
}

export interface PulseEngineSubTask {
  /** Sub-module id; for unmerged engines this equals the engine id. */
  id: string;
  intent: string;
  payload: Record<string, unknown>;
  constraints: string[];
}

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
  /** Named sub-modules this instruction runs, in order. Never empty. */
  subTasks: PulseEngineSubTask[];
  dependsOn: string[];
  fallback: 'preserve-existing';
  reason: string;
}

export interface PulseEnginePlan {
  version: 1;
  decisions: PulseSegmentDecision[];
  instructions: PulseEngineInstruction[];
  /** Most-advanced whole-script brain: energy/emotion journey, motifs,
   * confidence, retention beats and QC repairs (2026-12-22). */
  brain: PulseBrainPlan;
}

export interface PulseEngineReportEntry {
  instructionId: string;
  engine: PulseEngineId;
  /** One readiness/preflight result per sub-task. Not a rendered or applied layer. */
  subModule: string;
  segmentIndex: number;
  status: 'done' | 'skipped' | 'failed';
  detail: string;
  phase: 'preflight';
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
  durations?: readonly number[],
  /** Effective Qwen direction when the model actually ran: engine
   * selection comes from Qwen planning, rules fill gaps. */
  localDirection?: readonly (LocalSceneDirection | null)[] | null,
): PulseEnginePlan {
  const decisions = directPulseScript(captions, durations);
  const brain = analyzePulseScript(decisions);
  // Audio Engine decides its own mix autonomously from PulseCut's
  // tone/arc/energy instruction (owner: autonomous professional
  // level, manual override wins downstream).
  const audioPlan = planAutonomousAudioMix(decisions, brain.segments);
  const motionPlan = planAutonomousMotion(decisions, brain.segments, decisions.map(d => particleFor(d)));
  const cameraPlan = planAutonomousCamera(decisions, brain.segments);
  const captionPlan = planAutonomousCaptions(decisions, brain.segments);
  const typePlan = planAutonomousType(decisions, brain.segments);
  const evidencePlan = planAutonomousEvidence(decisions, brain.segments);
  const documentaryPlan = planAutonomousDocumentary(decisions, brain.segments);
  const sceneTemplatePlan = planAutonomousSceneTemplate(decisions, brain.segments);
  const assetPlan = planAutonomousAssets(decisions, brain.segments);
  // Style follows the script (owner 2026-12-22): a tech/news/product/
  // launch/comparison/pricing/benchmark script is directed as vertical
  // typographic motion graphics by ALL engines together, selected by
  // script need — Type Motion headlines, Evidence figures, Scene
  // Template cards/layouts, Caption Studio karaoke pill, MotionForge
  // builds, Camera Motion locked, ChromaCraft colour, Audio Engine
  // sync, Documentary Studio badges; Vector Forge only icons/shapes/
  // pattern. This is the typographic-director sub-module under
  // type-motion/scene-template, not a 12th engine: the contract keeps
  // the same 11 engines and one primary per segment, and every
  // instruction for such a script carries style:'typographic' plus
  // the per-scene engine assignments so the direction is explicit.
  const typoAnalysis = captions.length >= 3 ? analyzeTypographicScript(captions) : null;
  const typoPlans = typoAnalysis?.enabled ? typographicEnginePlan(captions) : null;
  const instructions: PulseEngineInstruction[] = [];
  const add = (
    d: PulseSegmentDecision, engine: PulseEngineId,
    role: PulseEngineInstruction['role'], priority: number,
    intent: string, payload: Record<string, unknown>,
    reason: string, constraints: string[] = [], dependsOn: string[] = [],
    subTasks?: PulseEngineSubTask[],
  ) => instructions.push({
    id: `seg${d.index}:${engine}`, engine, segmentIndex: d.index, role, priority,
    timing: { startSec: d.timing.startSec, endSec: d.timing.endSec, beatsSec: d.timing.visualBeatsSec },
    intent,
    payload: {
      ...payload, brain: brain.segments[d.index],
      ...(localDirection?.[d.index]?.engines ? { qwen: {
        meaning: localDirection[d.index]!.meaning, subject: localDirection[d.index]!.subject,
        action: localDirection[d.index]!.action, secondary: localDirection[d.index]!.secondary,
        relation: localDirection[d.index]!.relation, setting: localDirection[d.index]!.setting,
        emotion: localDirection[d.index]!.emotion, intention: localDirection[d.index]!.intention,
        plan: localDirection[d.index]!.plan, engines: localDirection[d.index]!.engines,
      } } : {}),
      ...(typoPlans ? {
        style: 'typographic',
        typographic: {
          director: 'typographic-director (type-motion/scene-template sub-module)',
          template: typoPlans[d.index]?.template,
          accent: typoAnalysis?.accent, subject: typoAnalysis?.subject,
          camera: 'locked', captionTemplate: 'karaoke-pill',
          engines: typoPlans[d.index]?.engines ?? [],
        },
      } : {}),
    },
    constraints: [
      ...constraints,
      ...(typoPlans
        ? ['typographic style: PulseCut directs all engines together for this scene; camera locked, karaoke caption pill clear at bottom, Vector Forge icons/shapes only']
        : []),
      ...(brain.segments[d.index]?.clarifyNeeded
        ? ['ambiguous line: do not invent subjects/data; preserve existing or approved asset only']
        : []),
    ],
    dependsOn, fallback: 'preserve-existing', reason,
    subTasks: subTasks ?? [{ id: engine, intent, payload, constraints }],
  });

  for (const d of decisions) {
    const text = d.caption;
    const isMap = /\b(map|country|countries|border|region)\b|মানচিত্র|देश|नक्शा/iu.test(text);
    const isChapter = Boolean(d.chapter) && d.index > 0;
    const evidenceSubModule = isMap ? 'geo-motion' : 'data-motion';
    const qwen = localDirection?.[d.index]?.engines ? localDirection[d.index]! : null;
    const qe = qwen?.engines;
    const literalFigure = Boolean(qe?.evidence?.figure && text.includes(qe.evidence.figure));
    const rulePrimary: PulseEngineId =
      d.mode === 'data-visual' ? 'evidence'
      : d.mode === 'typography' ? 'type-motion'
      : d.mode === 'scene' ? (VECTOR_FORGE_ENABLED ? 'vector-forge' : 'scene-template')
      : 'asset-vault';
    const primary: PulseEngineId = qe
      ? literalFigure ? 'evidence'
        : qe.renderer?.kind === 'd3-data' && /\d/.test(text) ? 'evidence'
        : qe.renderer?.kind === 'typographic' || qe.template?.layout === 'typographic'
          || (qe.vector === null && qe.type) ? 'type-motion'
        : qe.vector ? (VECTOR_FORGE_ENABLED ? 'vector-forge' : 'scene-template')
        : qe.asset ? 'asset-vault'
        : rulePrimary
      : rulePrimary;

    // --- primary visual engine, chosen from script meaning ---
    if (primary === 'vector-forge') {
      add(d, 'vector-forge', 'primary', 100, 'draw staged layered scene',
        { subjects: qwen ? [qwen.subject, ...(qwen.secondary ? [qwen.secondary] : [])] : d.subjects, staging: d.staging, presentation: d.presentation === 'speech-bubble' ? 'scene' : d.presentation, template: d.template, contrastDirection: d.contrastDirection, semanticTokens: d.semanticTokens, variant: d.variant, motion: d.motion },
        qwen ? `Qwen planned: ${qwen.subject} ${qwen.action}${qwen.secondary ? ` ${qwen.relation} ${qwen.secondary}` : ''} in ${qwen.setting}` : `${d.subjects.length} concrete subject(s), ${d.arc}/${d.tone}: full staged scene`,
        [FLAT, NO_TEXT_IN_ART, 'layer by layer, every layer animatable']);
      const sceneTemplate = sceneTemplatePlan.segments[d.index];
      add(d, 'scene-template', 'support', 40, 'template setting parts + beat accents',
        { template: d.template, beatsSec: d.timing.visualBeatsSec, rhythm: d.rhythm, sceneTemplate, autonomous: true },
        'setting support and beat accents for the staged scene, not a second subject',
        [FLAT, NO_TEXT_IN_ART,
         'autonomous template composition decided from subjects, tone and energy',
         'setting support only, never a second subject; parts avoid caption band'],
        [`seg${d.index}:${primary}`], [
          { id: 'scene-builder', intent: 'modular setting parts if template matches',
            payload: { template: d.template, sceneTemplate }, constraints: [FLAT] },
          { id: 'vector-motion', intent: 'animated vector accents on beats',
            payload: { beatsSec: d.timing.visualBeatsSec, rhythm: d.rhythm, sceneTemplate },
            constraints: [FLAT, NO_TEXT_IN_ART] },
        ]);
    } else if (primary === 'evidence') {
      const literal = ['only numbers/places literally in the narration', 'no invented data',
        'autonomous evidence decided from literal narration values only',
        'honest axis: zero baseline for bars, truncation labelled'];
      const evidence = evidencePlan.segments[d.index];
      add(d, 'evidence', 'primary', 100,
        evidenceSubModule === 'data-motion' ? 'visualise narrated statistic' : 'visualise narrated geography',
        { caption: text, template: d.template, subModule: evidenceSubModule, evidencePlan: evidence, autonomous: true },
        `${d.rhetoric} line: evidence visual, never invented data`, literal, [], [
          { id: evidenceSubModule,
            intent: evidenceSubModule === 'data-motion' ? 'visualise narrated statistic' : 'visualise narrated geography',
            payload: { caption: text, template: d.template, evidencePlan: evidence }, constraints: literal },
        ]);
    } else if (primary === 'type-motion') {
      const type = typePlan.segments[d.index];
      add(d, 'type-motion', 'primary', 100, 'kinetic typography moment',
        { textTier: d.textTier, caption: text, typePlan: type, autonomous: true },
        `${d.arc} abstract/hook line: typography carries it`,
        ['typography is its own step, never burned into illustration',
         'autonomous kinetic type decided from arc, energy and numbers',
         'emphasis scale capped; manual type settings always win']);
    } else if (primary === 'scene-template') {
      // VectorForge OFF (owner 2026-12-23): scene-template setting +
      // kinetic type carry concrete scenes; Three.js/D3/evidence/
      // asset-vault join in scene application where they match.
      const sceneTemplate = sceneTemplatePlan.segments[d.index];
      add(d, 'scene-template', 'primary', 100, 'template setting, VectorForge off',
        { template: d.template, beatsSec: d.timing.visualBeatsSec, rhythm: d.rhythm, sceneTemplate, autonomous: true },
        'VectorForge off by owner: template setting carries scene',
        ['autonomous template composition decided from subjects, tone and energy',
         'setting support only, never a second subject; parts avoid caption band'],
        [], [
          { id: 'scene-builder', intent: 'modular setting parts if template matches',
            payload: { template: d.template, sceneTemplate }, constraints: [FLAT] },
          { id: 'vector-motion', intent: 'animated accents on beats',
            payload: { beatsSec: d.timing.visualBeatsSec, rhythm: d.rhythm, sceneTemplate },
            constraints: [FLAT, NO_TEXT_IN_ART] },
        ]);
      const type = typePlan.segments[d.index];
      add(d, 'type-motion', 'support', 70, 'kinetic typography moment',
        { textTier: d.textTier, caption: text, typePlan: type, autonomous: true },
        'VectorForge off: designed type carries meaning with template setting',
        ['typography is its own step, never burned into illustration',
         'autonomous kinetic type decided from arc, energy and numbers',
         'emphasis scale capped; manual type settings always win'],
        [`seg${d.index}:${primary}`]);
    } else {
      const asset = assetPlan.segments[d.index];
      add(d, 'asset-vault', 'primary', 100, 'select approved library asset',
        { caption: text, assetPlan: asset, autonomous: true }, 'no concrete subject: approved asset, never a substituted illustration',
        ['approved assets only',
         'autonomous asset selection from narration subjects with variety window',
         'no approved match: preserve existing, never substitute unapproved']);
    }
    // Evidence geography (audit 2026-12-23): a map/place line whose
    // primary is a staged scene never instructed Evidence at all, so
    // GeoMotion could never visibly contribute. When the evidence plan
    // found literal places and no figures, instruct Evidence as support
    // so the narrated geography is actually shown (literal places only).
    if (primary !== 'evidence' && evidencePlan.segments[d.index]?.kind === 'geo-highlight') {
      const evidence = evidencePlan.segments[d.index];
      add(d, 'evidence', 'support', 65, 'visualise narrated geography',
        { caption: text, template: d.template, subModule: 'geo-motion', evidencePlan: evidence, autonomous: true },
        'literal places in narration: geography visual, never invented data',
        ['only numbers/places literally in the narration', 'no invented data',
         'autonomous evidence decided from literal narration values only'],
        [`seg${d.index}:${primary}`], [
          { id: 'geo-motion', intent: 'visualise narrated geography',
            payload: { caption: text, template: d.template, evidencePlan: evidence },
            constraints: ['only numbers/places literally in the narration', 'no invented data'] },
        ]);
    }
    // Documentary Studio carries Editorial Studio as its sub-module:
    // editorial framing for evidence visuals, chapter card on topic
    // shift — one instruction, per-sub-module execution and report.
    const documentary = documentaryPlan.segments[d.index];
    const documentarySubTasks: PulseEngineSubTask[] = [];
    if (primary === 'evidence' || documentary.treatment === 'editorial-frame') documentarySubTasks.push({
      id: 'editorial-studio', intent: 'editorial framing for evidence visual',
      payload: { template: d.template, documentary }, constraints: [] });
    if (isChapter || documentary.treatment === 'quote-card' || documentary.treatment === 'lower-third' || documentary.treatment === 'document-reveal') documentarySubTasks.push({
      id: 'documentary-studio', intent: documentary.treatment,
      payload: { chapter: d.chapter, documentary }, constraints: [] });
    if (documentarySubTasks.length) {
      add(d, 'documentary-studio', 'support', isChapter ? 60 : 40,
        documentarySubTasks.map(t => t.intent).join(' + '),
        { template: d.template, chapter: d.chapter, documentary, autonomous: true },
        primary === 'evidence' && isChapter
          ? 'attribution/source framing stays editorial; topic shift opens a chapter'
          : primary === 'evidence' ? 'attribution/source framing stays editorial'
          : 'topic shift opens a chapter',
        ['autonomous documentary treatment from literal narration cues only',
         'never invent facts, names, dates or sources',
         'manual documentary settings always win'], [`seg${d.index}:${primary}`], documentarySubTasks);
    }

    // --- always-on tracks: PulseCut instructs, engines execute ---
    const caption = captionPlan.segments[d.index];
    add(d, 'caption-studio', 'track', 90, 'timed captions from narration window',
      { caption: text, captionPlan: caption, autonomous: true }, 'captions follow Whisper/narration timing exactly',
      ['never change narration timing',
       'autonomous captions decided from pacing, language and emphasis inside the fixed window',
       'reading-speed QC by chunking, never by retiming',
       'manual caption style always wins']);
    // MotionForge: keyframes always; physics/particles sub-tasks only
    // when the script cues them, exactly as the separate engines were.
    const motion = motionPlan.segments[d.index];
    const motionSubTasks: PulseEngineSubTask[] = [{
      id: 'motion-composer', intent: 'entrance + emphasis motion',
      payload: { rhythm: d.rhythm, transition: d.transition, beatsSec: d.timing.visualBeatsSec, motion },
      constraints: [] }];
    const particles = particleFor(d);
    if (particles) motionSubTasks.push({
      id: 'particle-forge', intent: 'atmosphere particles',
      payload: { preset: particles, motion }, constraints: [] });
    if (d.rhetoric === 'comparison' || d.arc === 'conflict') motionSubTasks.push({
      id: 'physics-motion', intent: 'physical emphasis motion',
      payload: { mode: motion.physics === 'none' ? 'spring' : motion.physics, motion }, constraints: [] });
    add(d, 'motion-forge', 'support', 50, 'entrance + emphasis motion',
      { rhythm: d.rhythm, transition: d.transition, beatsSec: d.timing.visualBeatsSec, motion, autonomous: true },
      `${d.rhythm} rhythm, ${d.transition} transition`,
      ['autonomous motion decided by MotionForge from rhythm, arc and energy',
       'motion-comfort caps: bounded overshoot and physics amplitude',
       'manual motion tracks always win'], [`seg${d.index}:${primary}`],
      motionSubTasks);
    const ruleCamera = cameraPlan.segments[d.index];
    const qwenMove = qe?.camera?.move ?? qwen?.camera;
    const camera: CameraSegmentPlan = qwen && qwenMove ? {
      ...ruleCamera,
      move: qwenMove === 'locked' ? 'static-hold' : qwenMove === 'zoom-in' ? 'push-in'
        : qwenMove === 'zoom-out' ? 'pull-back' : qwenMove === 'slide-side' ? 'pan-follow' : 'tilt-reveal',
      fromZoom: qwenMove === 'locked' ? 1 : qwenMove === 'zoom-out' ? 1.13 : 1.02,
      toZoom: qwenMove === 'locked' ? 1 : qwenMove === 'zoom-out' ? 1.03 : 1.13,
      targetY: qwenMove === 'slide-down' ? 55 : qwenMove === 'slide-up' ? 45 : ruleCamera.targetY,
      targetX: qwenMove === 'slide-side' ? 55 : ruleCamera.targetX,
      reasons: [`Qwen camera: ${qwenMove}${qe?.camera?.reason ? ` (${qe.camera.reason})` : ''}`, ...ruleCamera.reasons],
    } : ruleCamera;
    add(d, 'camera-motion', 'support', 45,
      `${camera.shotScale} ${camera.move}, subject stays framed`,
      { arc: d.arc, transition: d.transition, parallaxFactor: camera.parallaxFactor, camera, autonomous: true },
      `camera serves ${d.arc} beat; depth by layering, never 3D modelling`,
      ['flat layers only',
       'autonomous camera decided from arc, energy and subject count',
       'subject framed above caption band; zoom travel capped',
       'manual camera always wins'], [`seg${d.index}:${primary}`], [
        { id: 'camera-motion',
          intent: `${camera.shotScale} ${camera.move}`,
          payload: { arc: d.arc, transition: d.transition, camera }, constraints: [] },
        { id: 'depth-motion', intent: 'parallax depth from layer order',
          payload: { factor: camera.parallaxFactor, camera }, constraints: ['flat layers only'] },
      ]);
    // ChromaCraft grades autonomously (owner: autonomous system,
    // DaVinci-style professional grading, manual = override only).
    // PulseCut instructs tone/arc; ChromaCraft itself decides the
    // grade from scene analysis with shot-to-shot continuity.
    add(d, 'chroma-craft', 'support', 55, 'autonomous colour grade',
      { look: gradeForTone(d.tone), tone: d.tone, arc: d.arc, autonomous: true, mode: 'autonomous' },
      `${d.tone} tone, ${d.arc} arc: ChromaCraft decides the grade autonomously`,
      ['autonomous grade decided by ChromaCraft from tone, arc and scene analysis',
       'shot-to-shot colour continuity across segments',
       'manual grade override always wins',
       'captions stay readable'],
      [`seg${d.index}:${primary}`]);
    // Audio engine: one instruction, sub-tasks in pipeline order —
    // music and foley first, master mix last, as before. The engine
    // decides the mix autonomously (ducking, loudness, EQ pocket,
    // compression, ambience, transition) from tone/arc/energy;
    // voice intelligibility is the hard constraint.
    const mix = audioPlan.segments[d.index];
    add(d, 'audio-engine', 'track', 80, 'music + foley + master mix',
      { tone: d.tone, arc: d.arc, beatsSec: d.timing.visualBeatsSec, mix, master: audioPlan.master, autonomous: true },
      `music follows ${d.tone} voice emotion; foley lands on directed beats; voice always intelligible`,
      ['autonomous mix decided by Audio Engine from tone, arc, energy and speech density',
       'voice intelligibility first: ducking and EQ pocket protect narration',
       'manual AudioMaster override always wins',
       'directed silence is respected'], [], [
        { id: 'vox-score', intent: 'voice-reactive music bed',
          payload: { tone: d.tone, arc: d.arc, mix }, constraints: [] },
        { id: 'kineti-foley', intent: 'scene foley on visual beats',
          payload: { beatsSec: d.timing.visualBeatsSec, mix }, constraints: [] },
        { id: 'audio-master', intent: 'mix voice/music/foley with ducking',
          payload: { mix, master: audioPlan.master }, constraints: [] },
      ]);
  }
  instructions.sort((a, b) =>
    a.segmentIndex - b.segmentIndex || b.priority - a.priority);
  return { version: 1, decisions, instructions, brain };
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
    if (!ins.subTasks?.length) problems.push(`${ins.id}: no sub-tasks`);
    const seenSub = new Set<string>();
    for (const sub of ins.subTasks ?? []) {
      if (seenSub.has(sub.id)) problems.push(`${ins.id}: duplicate sub-module ${sub.id}`);
      seenSub.add(sub.id);
      if (!(PULSE_ENGINE_SUB_MODULES[ins.engine] ?? []).includes(sub.id)) {
        problems.push(`${ins.id}: ${sub.id} is not a sub-module of ${ins.engine}`);
      }
      // Evidence guardrail stays on its sub-module, validator separate:
      // data and geo each must carry the literal-data constraints.
      if (ins.engine === 'evidence' && !/no invented data/.test(sub.constraints.join(' '))) {
        problems.push(`${ins.id}: evidence sub-module ${sub.id} missing no-invented-data constraint`);
      }
    }
    if (ins.engine === 'audio-engine') {
      const order = (ins.subTasks ?? []).map(t => t.id);
      const master = order.indexOf('audio-master');
      if (master >= 0 && master !== order.length - 1) {
        problems.push(`${ins.id}: audio-master sub-module must run after music and foley`);
      }
      if (!/autonomous mix/.test(ins.constraints.join(' '))) {
        problems.push(`${ins.id}: audio-engine must carry the autonomous-mix constraint`);
      }
      const mix = ins.payload.mix as AudioSegmentMix | undefined;
      if (!mix || !Number.isFinite(mix.duckDepthDb) || !Number.isFinite(mix.loudnessTargetLufs)) {
        problems.push(`${ins.id}: audio-engine missing decided mix (ducking/loudness)`);
      }
    }
    if (!(ins.timing.endSec > ins.timing.startSec)) problems.push(`${ins.id}: empty timing window`);
    if (ins.role === 'primary') primaries.set(ins.segmentIndex, (primaries.get(ins.segmentIndex) ?? 0) + 1);
    if (ins.engine === 'motion-forge') {
      if (!/autonomous motion/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: motion-forge must carry the autonomous-motion constraint`);
      const m = ins.payload.motion as MotionSegmentPlan | undefined;
      if (!m || !Number.isFinite(m.entranceMs)) problems.push(`${ins.id}: motion-forge missing decided motion plan`);
    }
    if (ins.engine === 'camera-motion') {
      if (!/autonomous camera/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: camera-motion must carry the autonomous-camera constraint`);
      const c = ins.payload.camera as CameraSegmentPlan | undefined;
      if (!c || !Number.isFinite(c.toZoom)) problems.push(`${ins.id}: camera-motion missing decided camera plan`);
    }
    if (ins.engine === 'caption-studio') {
      if (!/never change narration timing/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: caption-studio must never change narration timing`);
      const c = ins.payload.captionPlan as CaptionSegmentPlan | undefined;
      if (!c || !Number.isFinite(c.charsPerSecond)) problems.push(`${ins.id}: caption-studio missing decided caption plan`);
    }
    if (ins.engine === 'type-motion') {
      if (!/never burned into illustration/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: type-motion must stay out of illustration`);
      const t = ins.payload.typePlan as TypeSegmentPlan | undefined;
      if (!t || !Number.isFinite(t.durationMs)) problems.push(`${ins.id}: type-motion missing decided type plan`);
    }
    if (ins.engine === 'evidence') {
      const e = ins.payload.evidencePlan as EvidenceSegmentPlan | undefined;
      if (!e) problems.push(`${ins.id}: evidence missing decided evidence plan`);
    }
    if (ins.engine === 'documentary-studio') {
      if (!/never invent facts/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: documentary-studio must never invent facts`);
      const doc = ins.payload.documentary as DocumentarySegmentPlan | undefined;
      if (!doc) problems.push(`${ins.id}: documentary-studio missing decided documentary plan`);
    }
    if (ins.engine === 'scene-template') {
      if (!/autonomous template/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: scene-template must carry the autonomous-template constraint`);
      const st = ins.payload.sceneTemplate as SceneTemplateSegmentPlan | undefined;
      if (!st || !Number.isFinite(st.partBudget)) problems.push(`${ins.id}: scene-template missing decided template plan`);
    }
    if (ins.engine === 'asset-vault') {
      if (!/approved assets only/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: asset-vault must use approved assets only`);
      const a = ins.payload.assetPlan as AssetSegmentPlan | undefined;
      if (!a || a.requireApproved !== true) problems.push(`${ins.id}: asset-vault missing approved-only asset plan`);
    }
    if (ins.engine === 'chroma-craft' && !/autonomous/.test(ins.constraints.join(' '))) {
      problems.push(`${ins.id}: chroma-craft must carry the autonomous-grading constraint`);
    }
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
  if (plan.brain && plan.brain.segments.length !== plan.decisions.length) {
    problems.push('brain segment count does not match decisions');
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
  /** Sub-module being executed; merged engines dispatch on subTask.id. */
  subTask: PulseEngineSubTask,
) => string; // Human-readable readiness result; application is separate.

/**
 * Engine readiness/preflight: validate and prepare per instruction. The
 * result is not a rendered layer or applied mix. Failed and dependency-
 * blocked instructions must not reach the scene-mutation phase.
 */
export const defaultPulseEngineExecutors: Record<PulseEngineId, PulseEngineExecutor> = {
  'asset-vault': ins => `approved-asset selection armed for "${String(ins.payload.caption ?? '').slice(0, 40)}"`,
  'vector-forge': ins => `staged scene directed: ${(ins.payload.subjects as string[]).join(', ')} (${String(ins.payload.staging)}/${String(ins.payload.template)})`,
  'scene-template': (ins, _ctx, sub) => {
    if (sub.id === 'vector-motion') {
      return `${VECTOR_GRAPHICS.length} animated vector templates available; beat accents at ${(sub.payload.beatsSec as number[]).join(', ')}s`;
    }
    const kind = SCENE_GRAPHICS[0]?.[0];
    const parts = kind ? defaultParts(kind) : [];
    const st = (sub.payload.sceneTemplate ?? ins.payload.sceneTemplate) as SceneTemplateSegmentPlan | undefined;
    return st ? `autonomous modular setting ready (${parts.length} parts, budget ${st.partBudget}, density ${st.density}) for template ${String(sub.payload.template)}` : `modular setting ready (${parts.length} parts) for template ${String(sub.payload.template)}`;
  },
  // Evidence: data and geo keep separate validators/parsers per
  // sub-module; neither ever invents numbers or places.
  'evidence': (ins, _ctx, sub) => {
    const csv = (sub.payload.csv ?? ins.payload.csv) as string | undefined;
    if (sub.id === 'geo-motion') {
      if (!csv) return 'no literal country dataset in narration: nothing invented';
      readGeo('gm-highlight', csv);
      return 'narrated geography parsed and mapped';
    }
    if (!csv) return 'no literal dataset in narration: nothing invented, statistic typography carries the line';
    readData('dm-compare', csv);
    return 'narrated dataset parsed and charted';
  },
  'motion-forge': (ins, _ctx, sub) => {
    const motion = (sub.payload.motion ?? ins.payload.motion) as MotionSegmentPlan | undefined;
    if (sub.id === 'physics-motion') {
      const offset = physicsOffset({ ...DEFAULT_PHYSICS, mode: sub.payload.mode as never }, 0.5);
      return `${String(sub.payload.mode)} offset evaluated (${JSON.stringify(offset)})`;
    }
    if (sub.id === 'particle-forge') {
      const settings = normalizeParticles({ kind: sub.payload.preset, count: 80, speed: 1, size: 3, seed: 1, color: '#ffffff' } as never);
      if (!settings) throw Error(`particle preset ${String(sub.payload.preset)} not available`);
      const frame = particleFrame(settings, 1);
      const count = Array.isArray(frame) ? frame.length : Object.keys(frame as object).length;
      return `${String(sub.payload.preset)} particles evaluated (${count} in frame)`;
    }
    const pose = motionPose(
      { motionTracks: { scale: [{ at: 0, value: 0.9, easing: 'ease-out' }, { at: 1, value: 1, easing: 'smooth' }] } } as never,
      0.5, 1);
    return motion ? `autonomous ${motion.entrance} entrance ${motion.entranceMs}ms, ${motion.emphasis} emphasis on beats ${motion.emphasisAtSec.join(', ') || 'none'}, stagger ${motion.staggerMs}ms ${motion.staggerDirection}, overshoot ${motion.overshoot} (mid-pose scale ${pose.scale.toFixed(2)})` : `${String(sub.payload.rhythm)} entrance evaluated (mid-pose scale ${pose.scale.toFixed(2)})`;
  },
  'camera-motion': (ins, _ctx, sub) => {
    if (sub.id === 'depth-motion') {
      const pose = depthCamera({ x: 50, y: 50, zoom: 1.2 }, Number(sub.payload.factor ?? 1));
      return `parallax pose evaluated (zoom ${pose.zoom.toFixed(2)}), flat layers only`;
    }
    const camera = { ...defaultCamera(), enabled: true };
    const pose = cameraAtTime(camera, 1, Math.max(1, ins.timing.endSec - ins.timing.startSec));
    const cam = (sub.payload.camera ?? ins.payload.camera) as CameraSegmentPlan | undefined;
    return cam ? `autonomous ${cam.shotScale} ${cam.move} zoom ${cam.fromZoom}->${cam.toZoom} target ${cam.targetX},${cam.targetY} (pose zoom ${pose.zoom.toFixed(2)})` : `camera pose evaluated (zoom ${pose.zoom.toFixed(2)}) for ${String(sub.payload.arc)} beat`;
  },
  'documentary-studio': (ins, _ctx, sub) => {
    if (sub.id === 'editorial-studio') {
      return `editorial framing ready for ${String(sub.payload.template)}`;
    }
const doc = defaultDocumentary('ds-chapter');
    const plan = (sub.payload.documentary ?? ins.payload.documentary) as DocumentarySegmentPlan | undefined;
    return plan ? `autonomous ${plan.treatment} ready (reveal ${plan.revealPacingSec}s): ${String(sub.payload.chapter ?? plan.chapterTitle ?? doc.title)}` : `chapter card ready: ${String(sub.payload.chapter ?? doc.title)}`;
  },
  'caption-studio': (ins, ctx) => {
    const scene = ctx.scenes[ins.segmentIndex];
    const at = scene ? captionAtSceneTime(scene, 0) : undefined;
const cap = ins.payload.captionPlan as CaptionSegmentPlan | undefined;
    const head = cap ? `autonomous ${cap.style} captions, ${cap.chunks} chunk(s), ${cap.charsPerSecond} cps, emphasis ${cap.emphasisWords.join('/') || 'none'}; ` : '';
    return head + (at ? `caption frame at scene start: "${at.text.slice(0, 40)}"` : 'caption timing window locked to narration');
  },
  'type-motion': ins => {
    const settings = normalizeTypeMotion(DEFAULT_TYPE_MOTION) ?? DEFAULT_TYPE_MOTION;
    const t = ins.payload.typePlan as TypeSegmentPlan | undefined;
    return t ? `autonomous ${t.effect} kinetic type (${t.split} split, ${t.durationMs}ms, stagger ${t.staggerMs}ms, emphasis x${t.emphasisScale})` : `kinetic type evaluated (word progress ${typeProgress(0.3, 0, 4, settings).toFixed(2)})`;
  },
  'chroma-craft': (ins, ctx) => {
    const scene = ctx.scenes[ins.segmentIndex];
    if (scene?.colorGrade) return 'manual grade override preserved; autonomous grade not applied';
    const stats = scene
      ? statsFromPalette(scene.backgroundColor, scene.elements.filter(e => !e.hidden).map(e => e.color))
      : undefined;
    const decision = decideAutonomousGrade({
      tone: String(ins.payload.tone ?? 'neutral') as ChromaTone,
      arc: String(ins.payload.arc ?? 'build'),
      stats,
    });
    const g = decision.grade;
    return `autonomous ${decision.look} grade decided (exposure ${g.exposure.toFixed(2)}, contrast ${Math.round(g.contrast)}, saturation ${Math.round(g.saturation)}, curve ${g.curve?.toFixed(2)}, rolloff ${g.rolloff?.toFixed(2)}); ${decision.reasons[1] ?? decision.reasons[0]}`;
  },
  'audio-engine': (ins, _ctx, sub) => {
    const mix = (sub.payload.mix ?? ins.payload.mix) as AudioSegmentMix | undefined;
    if (sub.id === 'vox-score') {
      if (!mix) return `music bed directed for ${String(sub.payload.tone)} tone / ${String(sub.payload.arc)} arc`;
      return mix.silence
        ? 'directed silence: music bed stands down'
        : `music bed ${mix.musicLevel} for ${String(sub.payload.tone)}/${String(sub.payload.arc)}, duck ${mix.duckDepthDb}dB (attack ${mix.duckAttackMs}ms, release ${mix.duckReleaseMs}ms, lookahead ${mix.duckLookaheadMs}ms), EQ pocket ${mix.eqPocket.gainDb}dB @ ${mix.eqPocket.freqHz}Hz`;
    }
    if (sub.id === 'kineti-foley') {
      if (!mix) return `foley armed on beats ${(sub.payload.beatsSec as number[]).join(', ')}s`;
      return `foley budget ${mix.foleyBudget} at level ${mix.foleyLevel} on beats ${(sub.payload.beatsSec as number[]).join(', ')}s, ambience ${mix.ambienceDb}dB, transition ${mix.transition}`;
    }
    const master = normalizeAudioMaster(
      (sub.payload.master as never) ?? DEFAULT_AUDIO_MASTER);
    if (!mix) return `mix normalised (voice ${master.voice}, music ${master.music}, duck ${master.musicDuck})`;
    return `autonomous master (voice ${master.voice}, music ${master.music}, foley ${master.foley}, duck ${master.musicDuck}) loudness ${mix.loudnessTargetLufs} LUFS, ceiling ${mix.truePeakCeilingDbtp} dBTP, voice comp ${mix.voiceChain.compRatio}:1 @ ${mix.voiceChain.compThresholdDb}dB`;
  },
};

export function executePulseEnginePlan(
  plan: PulseEnginePlan,
  context: { scenes: readonly Scene[] } = { scenes: [] },
  executors: Record<PulseEngineId, PulseEngineExecutor> = defaultPulseEngineExecutors,
): PulseEngineReportEntry[] {
  const problems = validatePulseEnginePlan(plan);
  if (problems.length) {
    return plan.instructions.flatMap(ins => (ins.subTasks?.length ? ins.subTasks : [{ id: ins.engine }]).map(sub => ({
      instructionId: ins.id, engine: ins.engine, subModule: sub.id, segmentIndex: ins.segmentIndex,
      status: 'failed' as const, phase: 'preflight' as const, detail: `plan invalid: ${problems[0]}`,
    })));
  }
  const report: PulseEngineReportEntry[] = [];
  const status = new Map<string, PulseEngineReportEntry['status']>();
  const pending = [...plan.instructions];
  while (pending.length) {
    const index = pending.findIndex(ins => ins.dependsOn.every(dep => status.has(dep)));
    if (index < 0) { // dependency cycle: report, never hang
      for (const ins of pending) for (const sub of ins.subTasks) report.push({
        instructionId: ins.id, engine: ins.engine, subModule: sub.id, segmentIndex: ins.segmentIndex,
        status: 'failed', phase: 'preflight', detail: 'dependency cycle; preserved existing',
      });
      break;
    }
    const [ins] = pending.splice(index, 1);
    const blockedBy = ins.dependsOn.find(dep => status.get(dep) !== 'done');
    if (blockedBy) {
      status.set(ins.id, 'skipped');
      for (const sub of ins.subTasks) report.push({
        instructionId: ins.id, engine: ins.engine, subModule: sub.id, segmentIndex: ins.segmentIndex,
        status: 'skipped', phase: 'preflight', detail: `dependency ${blockedBy} did not complete; preserved existing`,
      });
      continue;
    }
    // Sub-modules execute in order and report independently; one
    // failing sub-module never stops its siblings or the pipeline.
    let instructionFailed = false;
    for (const sub of ins.subTasks) {
      try {
        const detail = executors[ins.engine](ins, context, sub);
        report.push({
          instructionId: ins.id, engine: ins.engine, subModule: sub.id, segmentIndex: ins.segmentIndex,
          status: 'done', phase: 'preflight', detail,
        });
      } catch (error) {
        instructionFailed = true;
        report.push({
          instructionId: ins.id, engine: ins.engine, subModule: sub.id, segmentIndex: ins.segmentIndex,
          status: 'failed', phase: 'preflight',
          detail: `${error instanceof Error ? error.message : String(error)}; preserved existing`,
        });
      }
    }
    status.set(ins.id, instructionFailed ? 'failed' : 'done');
  }
  return report;
}

/** Fail closed before any scene mutation, including later guarantee /
 * finishing passes which otherwise could recreate a blocked instruction.
 * A missing or duplicate report entry also cannot authorize application. */
export function readyPulseInstructions(plan: PulseEnginePlan, report: readonly PulseEngineReportEntry[]): PulseEngineInstruction[] {
  const problems = validatePulseEnginePlan(plan);
  if (problems.length) throw Error(`PulseCut plan invalid: ${problems[0]}`);
  const ready: PulseEngineInstruction[] = [];
  const pending = [...plan.instructions];
  const done = new Set<string>();
  while (pending.length) {
    const i = pending.findIndex(ins => ins.dependsOn.every(dep => done.has(dep)));
    if (i < 0) throw Error('PulseCut engine dependency cycle; existing timeline unchanged.');
    const [ins] = pending.splice(i, 1);
    for (const sub of ins.subTasks) {
      const entries = report.filter(r => r.instructionId === ins.id && r.subModule === sub.id
        && r.engine === ins.engine && r.segmentIndex === ins.segmentIndex);
      if (entries.length !== 1 || entries[0].status !== 'done') {
        throw Error(`PulseCut ${ins.engine}/${sub.id} could not prepare: ${entries[0]?.detail ?? 'missing or duplicate engine report'}. Existing timeline unchanged.`);
      }
    }
    ready.push(ins);
    done.add(ins.id);
  }
  return ready;
}
