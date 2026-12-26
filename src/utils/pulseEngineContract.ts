import type { Scene } from '../types/studio';
import {PULSE_OWNERS,PULSE_OPERATIONS,PULSE_OPERATION_IDS,isPulseOperation,ownerOf,operationOwnsModule,resolvePulseOperation,type PulseOwner,type PulseOperation,type PulseOperationAccess} from './pulseOperationOwnership';
import {planUnifiedPulseCut} from './pulseUnifiedPlanning';
import { type PulseSegmentDecision,type PulseSourceClock } from './pulseSceneDirector';
import { type PulseBrainPlan } from './pulseAdvancedDirector';
import { type AudioSegmentMix } from './audioEngineIntelligence';
import { type MotionSegmentPlan } from './motionForgeIntelligence';
import { type CameraSegmentPlan } from './cameraIntelligence';
import { type CaptionSegmentPlan } from './captionIntelligence';
import { type TypeSegmentPlan } from './typeIntelligence';
import { parseNarratedComparison } from './narratedComparison';
import { type EvidenceSegmentPlan } from './evidenceIntelligence';
import { type DocumentarySegmentPlan } from './documentaryIntelligence';
import { type SceneTemplateSegmentPlan } from './sceneTemplateIntelligence';
import { type AssetSegmentPlan } from './assetVaultIntelligence';
import {literalAtmosphereCue,literalPhysicsCue} from './offlineMotionEngine';

/** Unified PulseCut contract. Engine identity is the canonical owner;
 * operations are internal scene responsibilities, not independent engines.
 * Existing native modules retain narrow deterministic code boundaries. */
export type PulseEngineId=PulseOwner;
export const PULSE_ENGINE_IDS:readonly PulseOwner[]=PULSE_OWNERS;
export {PULSE_OPERATION_IDS};
export function resolvePulseEngineId(id:string):PulseOperationAccess|undefined{return resolvePulseOperation(id);}
export interface PulseEngineSubTask {
  /** Sub-module id; for unmerged engines this equals the engine id. */
  id: string;
  intent: string;
  payload: Record<string, unknown>;
  constraints: string[];
}

export interface PulseEngineInstruction {
  /** Stable operation id: seg<index>:<operation>. */
  id: string;
  engine: PulseEngineId;
  operation: PulseOperation;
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
  version: 2;
  decisions: PulseSegmentDecision[];
  instructions: PulseEngineInstruction[];
  /** Most-advanced whole-script brain: energy/emotion journey, motifs,
   * confidence, retention beats and QC repairs (2026-12-22). */
  brain: PulseBrainPlan;
}

export interface PulseEngineReportEntry {
  instructionId: string;
  engine: PulseEngineId;
  operation: PulseOperation;
  /** Sub-module that executed; one report entry per sub-task. */
  subModule: string;
  segmentIndex: number;
  status: 'done' | 'skipped' | 'failed';
  detail: string;
  /** Smoke/preflight status is separate from actual scene assembly. */
  planningStatus?: 'done'|'skipped'|'failed';
  stage?: 'planning'|'scene-assembly';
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
  return literalAtmosphereCue(decision.caption)??null;
}

/**
 * Stage 2 (PulseCut decides) feeding stage 1 (the contract): turn whole-
 * script decisions into typed PulseCut operations and producer requests.
 * Every segment always instructs the caption, colour, motion, camera
 * and audio tracks; the primary visual operation is chosen from the
 * script meaning (data, map, staged Vector Forge scene, typography,
 * documentary/editorial), never by template roulette.
 */
export interface NativePrimaryRoute {
 operation:'evidence'|'scene-composition'|'documentary'|'vector-illustration';
 sourceBound?:true;
 subModule?:'geo-motion'|'data-motion'|'vector-motion'|'scene-builder';
 graphicKind?:string;
}
export function planPulseOperations(
  captions: readonly string[],sourceClock?:readonly PulseSourceClock[],
  nativePrimary?:readonly (NativePrimaryRoute|undefined)[],
  sourceDirected=false,
): PulseEnginePlan {
  const {decisions,brain,audioPlan,motionPlan,cameraPlan,captionPlan,typePlan,evidencePlan,documentaryPlan,sceneTemplatePlan,assetPlan,typoAnalysis,typoPlans}=planUnifiedPulseCut(captions,sourceClock,sourceDirected);
  const instructions: PulseEngineInstruction[] = [];
  const add = (
    d: PulseSegmentDecision, operation: PulseOperation,
    role: PulseEngineInstruction['role'], priority: number,
    intent: string, payload: Record<string, unknown>,
    reason: string, constraints: string[] = [], dependsOn: string[] = [],
    subTasks?: PulseEngineSubTask[],
  ) => instructions.push({
    id: `seg${d.index}:${operation}`, engine:ownerOf(operation), operation, segmentIndex: d.index, role, priority,
    timing: { startSec: d.timing.startSec, endSec: d.timing.endSec, beatsSec: d.timing.visualBeatsSec },
    intent,
    payload: {
      ...payload, brain: brain.segments[d.index],
      ...(typoPlans ? {
        style: 'typographic',
        typographic: {
          director: 'typographic-director (PulseCut kinetic type/scene composition)',
          template: typoPlans[d.index]?.template,
          accent: typoAnalysis?.accent, subject: typoAnalysis?.subject,
          camera: 'locked', captionTemplate: 'karaoke-pill',
          engines: typoPlans[d.index]?.engines ?? [],
          operations:typoPlans[d.index]?.operations??[],
        },
      } : {}),
    },
    constraints: [
      ...constraints,
      ...(typoPlans
        ? ['typographic style: PulseCut owns all internal operations for this scene; camera locked, karaoke caption pill clear at bottom, Vector Forge icons/shapes only']
        : []),
      ...(brain.segments[d.index]?.clarifyNeeded
        ? ['ambiguous line: do not invent subjects/data; preserve existing or approved asset only']
        : []),
    ],
    dependsOn, fallback: 'preserve-existing', reason,
    subTasks: subTasks ?? [{ id: PULSE_OPERATIONS[operation].modules[0], intent, payload, constraints }],
  });

  for (const d of decisions) {
    const text = d.caption;
    const isMap = /\b(map|country|countries|border|region)\b|মানচিত্র|देश|नक्शा/iu.test(text);
    const isChapter = Boolean(d.chapter) && d.index > 0;
    const evidence = evidencePlan.segments[d.index];
    const comparison = evidence?.comparison;
    const native=nativePrimary?.[d.index];
    const evidenceSubModule = native?.operation==='evidence' ? (native.subModule==='geo-motion'?'geo-motion':'data-motion') : isMap&&!comparison?'geo-motion':'data-motion';
    const primary: PulseOperation =
      native?.operation ?? (comparison || d.mode === 'data-visual' ? 'evidence'
      : d.mode === 'typography' ? 'kinetic-type'
      : d.mode === 'scene' ? 'vector-illustration'
      : 'asset-selection');

    // --- primary visual operation, chosen from script meaning ---
    if (primary === 'vector-illustration') {
      add(d, 'vector-illustration', 'primary', 100, 'draw staged layered scene',
        { subjects: d.subjects, staging: d.staging, presentation: d.presentation === 'speech-bubble' ? 'scene' : d.presentation, template: d.template, contrastDirection: d.contrastDirection, semanticTokens: d.semanticTokens, variant: d.variant, motion: d.motion },
        native?.sourceBound?'source-qualified native context composition':`${d.subjects.length} concrete subject(s), ${d.arc}/${d.tone}: full staged scene`,
        [FLAT, NO_TEXT_IN_ART, 'layer by layer, every layer animatable']);
      const sceneTemplate = sceneTemplatePlan.segments[d.index];
      add(d, 'scene-composition', 'support', 40, 'template setting parts + beat accents',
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
    } else if (primary === 'scene-composition') {
      const sceneTemplate=sceneTemplatePlan.segments[d.index];
      const subModule=native?.subModule==='scene-builder'?'scene-builder':'vector-motion';
      add(d,'scene-composition','primary',100,'render the selected native mechanism or modular setting',
        {template:d.template,sceneTemplate,nativeGraphicKind:native?.graphicKind,autonomous:true},
        'source-matched native module already selected from the approved catalog',
        [FLAT,'autonomous template composition from literal process cues','do not replace the native renderer'],[],
        [{id:subModule,intent:'render the selected native template',payload:{sceneTemplate,nativeGraphicKind:native?.graphicKind,beatsSec:d.timing.visualBeatsSec},constraints:[FLAT]}]);
    } else if (primary === 'documentary') {
      const documentary=documentaryPlan.segments[d.index];
      add(d,'documentary','primary',100,'render source-attributed documentary material',
        {template:d.template,chapter:d.chapter,documentary,nativeGraphicKind:native?.graphicKind,autonomous:true},
        'literal documentary material selected from the approved catalog',
        ['autonomous documentary treatment from literal narration cues only','never invent facts, names, dates or sources'],
        [],[{id:'documentary-studio',intent:'render the selected documentary material',payload:{documentary,nativeGraphicKind:native?.graphicKind},constraints:[]}]);
    } else if (primary === 'evidence') {
      const literal = ['only numbers/places literally in the narration', 'no invented data',
        'autonomous evidence decided from literal narration values only',
        'honest axis: zero baseline for bars, truncation labelled'];
      const comparisonPayload = comparison ? {csv:comparison.csv, unit:comparison.unit, requiresApprovedComparisonRoute:true} : {};
      add(d, 'evidence', 'primary', 100,
        evidenceSubModule === 'data-motion' ? 'visualise narrated statistic' : 'visualise narrated geography',
        { caption: text, template: d.template, subModule: evidenceSubModule, evidencePlan: evidence, autonomous: true, ...comparisonPayload },
        `${d.rhetoric} line: evidence visual, never invented data`, literal, [], [
          { id: evidenceSubModule,
            intent: evidenceSubModule === 'data-motion' ? 'visualise narrated statistic' : 'visualise narrated geography',
            payload: { caption: text, template: d.template, evidencePlan: evidence, ...comparisonPayload }, constraints: literal },
        ]);
    } else if (primary === 'kinetic-type') {
      const type = typePlan.segments[d.index];
      add(d, 'kinetic-type', 'primary', 100, 'kinetic typography moment',
        { textTier: d.textTier, caption: text, typePlan: type, autonomous: true },
        `${d.arc} abstract/hook line: typography carries it`,
        ['typography is its own step, never burned into illustration',
         'autonomous kinetic type decided from arc, energy and numbers',
         'emphasis scale capped; manual type settings always win']);
    } else {
      const asset = assetPlan.segments[d.index];
      add(d, 'asset-selection', 'primary', 100, 'select approved library asset',
        { caption: text, assetPlan: asset, autonomous: true }, 'no concrete subject: approved asset, never a substituted illustration',
        ['approved assets only',
         'autonomous asset selection from narration subjects with variety window',
         'no approved match: preserve existing, never substitute unapproved']);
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
    if (documentarySubTasks.length&&primary!=='documentary') {
      add(d, 'documentary', 'support', isChapter ? 60 : 40,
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

    // --- always-on tracks: PulseCut owns internal decisions ---
    const caption = captionPlan.segments[d.index];
    add(d, 'captions', 'track', 90, 'timed captions from narration window',
      { caption: text, captionPlan: caption, autonomous: true }, 'captions follow Whisper/narration timing exactly',
      ['never change narration timing',
       'autonomous captions decided from pacing, language and emphasis inside the fixed window',
       'reading-speed QC by chunking, never by retiming',
       'manual caption style always wins']);
    // Layer motion: keyframes always; physics/particles sub-tasks only
    // when the script cues them; existing native helpers remain reusable.
    const motion = motionPlan.segments[d.index];
    const motionSubTasks: PulseEngineSubTask[] = [{
      id: 'motion-composer', intent: 'entrance + emphasis motion',
      payload: { rhythm: d.rhythm, transition: d.transition, beatsSec: d.timing.visualBeatsSec, motion },
      constraints: [] }];
    const particles = particleFor(d);
    if (particles) motionSubTasks.push({
      id: 'particle-forge', intent: 'atmosphere particles',
      payload: { preset: particles, motion }, constraints: [] });
    const justifiedPhysics=literalPhysicsCue(d.caption);
    if (justifiedPhysics) motionSubTasks.push({
      id: 'physics-motion', intent: 'physical emphasis motion',
      payload: { mode: justifiedPhysics, motion }, constraints: [] });
    add(d, 'layer-motion', 'support', 50, 'entrance + emphasis motion',
      { rhythm: d.rhythm, transition: d.transition, beatsSec: d.timing.visualBeatsSec, motion, autonomous: true },
      `${d.rhythm} rhythm, ${d.transition} transition`,
      ['autonomous motion decided by PulseCut from rhythm, arc and energy',
       'motion-comfort caps: bounded overshoot and physics amplitude',
       'manual motion tracks always win'], [`seg${d.index}:${primary}`],
      motionSubTasks);
    const camera = cameraPlan.segments[d.index];
    add(d, 'camera-framing', 'support', 45,
      `${camera.shotScale} ${camera.move}, subject stays framed`,
      { arc: d.arc, transition: d.transition, parallaxFactor: camera.parallaxFactor, camera, autonomous: true },
      `camera serves ${d.arc} beat; depth by layering, never 3D modelling`,
      ['flat layers only',
       'autonomous camera decided by PulseCut from arc, energy and subject count',
       'subject framed above caption band; zoom travel capped',
       'manual camera always wins'], [`seg${d.index}:${primary}`], [
        { id: 'camera-motion',
          intent: `${camera.shotScale} ${camera.move}`,
          payload: { arc: d.arc, transition: d.transition, camera }, constraints: [] },
        { id: 'depth-motion', intent: 'parallax depth from layer order',
          payload: { factor: camera.parallaxFactor, camera }, constraints: ['flat layers only'] },
      ]);
    // PulseCut owns the existing autonomous color-grade strategy,
    // retaining shot-to-shot continuity and manual overrides.
    add(d, 'color-grade', 'support', 55, 'autonomous colour grade',
      { look: gradeForTone(d.tone), tone: d.tone, arc: d.arc, autonomous: true, mode: 'autonomous' },
      `${d.tone} tone, ${d.arc} arc: PulseCut decides the grade autonomously`,
      ['autonomous grade decided by PulseCut from tone, arc and scene analysis',
       'shot-to-shot colour continuity across segments',
       'manual grade override always wins',
       'captions stay readable'],
      [`seg${d.index}:${primary}`]);
    // PulseCut decides mix and opt-in metadata. Only the independent
    // score/Foley source capabilities own their source operations; no
    // sound is created by this plan or by scene assembly.
    const mix=audioPlan.segments[d.index];
    const audioPayload={tone:d.tone,arc:d.arc,beatsSec:d.timing.visualBeatsSec,mix,master:audioPlan.master,autonomous:true};
    add(d,'music-source','track',82,'planned voice-reactive music bed',audioPayload,
      'score source may run only under the existing user music policy',
      ['directed silence is respected','manual selection and music opt-in win'],[],
      [{id:'vox-score',intent:'voice-reactive music bed',payload:{tone:d.tone,arc:d.arc,mix},constraints:[]}]);
    add(d,'foley-source','track',81,'planned scene foley on directed beats',audioPayload,
      'Foley source may run only under the existing user sound policy',
      ['directed silence is respected','manual settings and Foley opt-in win'],[],
      [{id:'kineti-foley',intent:'scene foley on visual beats',payload:{beatsSec:d.timing.visualBeatsSec,mix},constraints:[]}]);
    add(d,'audio-mix','track',80,'PulseCut master mix of narration, music and Foley',audioPayload,
      'PulseCut owns mix direction; score/Foley source operations precede master',
      ['autonomous mix decided by PulseCut from tone, arc, energy and speech density',
       'voice intelligibility first: ducking and EQ pocket protect narration',
       'manual AudioMaster override always wins','directed silence is respected'],
      [`seg${d.index}:music-source`,`seg${d.index}:foley-source`],
      [{id:'audio-master',intent:'mix voice/music/foley with ducking',payload:{mix,master:audioPlan.master},constraints:[]}]);
  }
  instructions.sort((a, b) =>
    a.segmentIndex - b.segmentIndex || b.priority - a.priority);
  return { version: 2, decisions, instructions, brain };
}

export type LegacyPulseEnginePlan=Omit<PulseEnginePlan,'version'|'instructions'>&{version:1;instructions:(Omit<PulseEngineInstruction,'engine'|'operation'>&{engine:string})[]};
/** Previous stored/transport plans are translated at the boundary. Their
 * IDs are not replayed as independent executable engines. */
export function translateLegacyPulseEnginePlan(plan:LegacyPulseEnginePlan):PulseEnginePlan|undefined{
 const resolved=plan.instructions.map(ins=>resolvePulseOperation(ins.engine));
 if(resolved.some(x=>!x))return;
 const ids=new Map(plan.instructions.map((ins,i)=>[ins.id,`seg${ins.segmentIndex}:${resolved[i]!.operation}`]));
 if(ids.size!==plan.instructions.length)return;
 const instructions:PulseEngineInstruction[]=[];
 for(const [i,old] of plan.instructions.entries()){
  const route=resolved[i]!,dependsOn=old.dependsOn.map(d=>ids.get(d)??d),id=ids.get(old.id)!;
  if(old.engine==='audio-engine'){
   const [score,foley,master]=old.subTasks;
   if(old.subTasks.length!==3||score?.id!=='vox-score'||foley?.id!=='kineti-foley'||master?.id!=='audio-master')return;
   const scoreId=`seg${old.segmentIndex}:music-source`,foleyId=`seg${old.segmentIndex}:foley-source`;
   instructions.push({...old,id:scoreId,engine:'vox-score',operation:'music-source',priority:old.priority+2,subTasks:[score],dependsOn},
    {...old,id:foleyId,engine:'kineti-foley',operation:'foley-source',priority:old.priority+1,subTasks:[foley],dependsOn},
    {...old,id,engine:'pulsecut',operation:'audio-mix',subTasks:[master],dependsOn:[...dependsOn,scoreId,foleyId]});
  }else instructions.push({...old,id,engine:route.engine,operation:route.operation,dependsOn});
 }
 instructions.sort((a,b)=>a.segmentIndex-b.segmentIndex||b.priority-a.priority);
 return {version:2,decisions:plan.decisions,instructions,brain:plan.brain};
}
/** Validate a plan before any engine runs. Pure; returns every problem. */
export function validatePulseEnginePlan(input: PulseEnginePlan|LegacyPulseEnginePlan): string[] {
  const plan=input.version===1?translateLegacyPulseEnginePlan(input):input;
  if(!plan||plan.version!==2)return ['unsupported legacy owner/operation plan'];
  const problems: string[] = [];
  const ids = new Set<string>();
  const primaries = new Map<number, number>();
  const operations=new Set<string>();
  for (const ins of plan.instructions) {
    if (ids.has(ins.id)) problems.push(`duplicate instruction ${ins.id}`);
    ids.add(ins.id);
    const opKey=ins.segmentIndex+":"+ins.operation;
    if(operations.has(opKey))problems.push(`duplicate operation ${opKey}`);
    operations.add(opKey);
    if (!isPulseOperation(ins.operation)||!PULSE_ENGINE_IDS.includes(ins.engine)||ownerOf(ins.operation)!==ins.engine) problems.push(`unknown or mismatched owner/operation ${ins.engine}/${ins.operation}`);
    if (!ins.subTasks?.length) problems.push(`${ins.id}: no sub-tasks`);
    const seenSub = new Set<string>();
    for (const sub of ins.subTasks ?? []) {
      if (seenSub.has(sub.id)) problems.push(`${ins.id}: duplicate sub-module ${sub.id}`);
      seenSub.add(sub.id);
      if (!isPulseOperation(ins.operation)||!operationOwnsModule(ins.operation,sub.id)) {
        problems.push(`${ins.id}: ${sub.id} is not a capability of ${ins.operation}`);
      }
      // Evidence guardrail stays on its sub-module, validator separate:
      // data and geo each must carry the literal-data constraints.
      if (ins.operation === 'evidence' && !/no invented data/.test(sub.constraints.join(' '))) {
        problems.push(`${ins.id}: evidence sub-module ${sub.id} missing no-invented-data constraint`);
      }
    }
    if (ins.operation === 'audio-mix') {
      const order = (ins.subTasks ?? []).map(t => t.id);
      const master = order.indexOf('audio-master');
      if (master !== order.length - 1 || master < 0 || !['music-source','foley-source'].every(op=>ins.dependsOn.includes(`seg${ins.segmentIndex}:${op}`))) {
        problems.push(`${ins.id}: audio-master sub-module must run after music and foley`);
      }
      if (!/autonomous mix/.test(ins.constraints.join(' '))) {
        problems.push(`${ins.id}: audio-mix must carry the autonomous-mix constraint`);
      }
      const mix = ins.payload.mix as AudioSegmentMix | undefined;
      if (!mix || !Number.isFinite(mix.duckDepthDb) || !Number.isFinite(mix.loudnessTargetLufs)) {
        problems.push(`${ins.id}: audio-mix missing decided mix (ducking/loudness)`);
      }
    }
    if (!(ins.timing.endSec > ins.timing.startSec)) problems.push(`${ins.id}: empty timing window`);
    const actual=plan.decisions[ins.segmentIndex]?.timing;
    if(actual?.basis==='scene-clock'&&(ins.timing.startSec!==actual.startSec||ins.timing.endSec!==actual.endSec||JSON.stringify(ins.timing.beatsSec)!==JSON.stringify(actual.visualBeatsSec)))problems.push(`${ins.id}: instruction diverges from source scene clock`);
    if (ins.role === 'primary') primaries.set(ins.segmentIndex, (primaries.get(ins.segmentIndex) ?? 0) + 1);
    if (ins.operation === 'layer-motion') {
      if (!/autonomous motion/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: motion-forge must carry the autonomous-motion constraint`);
      const m = ins.payload.motion as MotionSegmentPlan | undefined;
      if (!m || !Number.isFinite(m.entranceMs)) problems.push(`${ins.id}: motion-forge missing decided motion plan`);
    }
    if (ins.operation === 'camera-framing') {
      if (!/autonomous camera/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: camera-motion must carry the autonomous-camera constraint`);
      const c = ins.payload.camera as CameraSegmentPlan | undefined;
      if (!c || !Number.isFinite(c.toZoom)) problems.push(`${ins.id}: camera-motion missing decided camera plan`);
    }
    if (ins.operation === 'captions') {
      if (!/never change narration timing/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: caption-studio must never change narration timing`);
      const c = ins.payload.captionPlan as CaptionSegmentPlan | undefined;
      if (!c || !Number.isFinite(c.charsPerSecond)) problems.push(`${ins.id}: caption-studio missing decided caption plan`);
    }
    if (ins.operation === 'kinetic-type') {
      if (!/never burned into illustration/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: type-motion must stay out of illustration`);
      const t = ins.payload.typePlan as TypeSegmentPlan | undefined;
      if (!t || !Number.isFinite(t.durationMs)) problems.push(`${ins.id}: type-motion missing decided type plan`);
    }
    if (ins.operation === 'evidence') {
      const e = ins.payload.evidencePlan as EvidenceSegmentPlan | undefined;
      if (!e) problems.push(`${ins.id}: evidence missing decided evidence plan`);
      const comparison = parseNarratedComparison(plan.decisions[ins.segmentIndex]?.caption ?? '');
      if (comparison || e?.comparison || ins.payload.requiresApprovedComparisonRoute) {
        const dataTask=ins.subTasks.find(sub=>sub.id==='data-motion');
        if (!comparison || !e?.comparison || ins.payload.csv!==comparison.csv || ins.payload.unit!==comparison.unit ||
          e.kind!=='compare' || JSON.stringify(e.comparison)!==JSON.stringify(comparison) ||
          dataTask?.payload.csv!==comparison.csv || dataTask?.payload.unit!==comparison.unit ||
          ins.payload.requiresApprovedComparisonRoute!==true)
          problems.push(`${ins.id}: comparison data disagrees with the literal narration`);
      }
    }
    if (ins.operation === 'documentary') {
      if (!/never invent facts/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: documentary-studio must never invent facts`);
      const doc = ins.payload.documentary as DocumentarySegmentPlan | undefined;
      if (!doc) problems.push(`${ins.id}: documentary-studio missing decided documentary plan`);
    }
    if (ins.operation === 'scene-composition') {
      if (!/autonomous template/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: scene-template must carry the autonomous-template constraint`);
      const st = ins.payload.sceneTemplate as SceneTemplateSegmentPlan | undefined;
      if (!st || !Number.isFinite(st.partBudget)) problems.push(`${ins.id}: scene-template missing decided template plan`);
    }
    if (ins.operation === 'asset-selection') {
      if (!/approved assets only/.test(ins.constraints.join(' '))) problems.push(`${ins.id}: asset-vault must use approved assets only`);
      const a = ins.payload.assetPlan as AssetSegmentPlan | undefined;
      if (!a || a.requireApproved !== true) problems.push(`${ins.id}: asset-vault missing approved-only asset plan`);
    }
    if (ins.operation === 'color-grade' && !/autonomous/.test(ins.constraints.join(' '))) {
      problems.push(`${ins.id}: chroma-craft must carry the autonomous-grading constraint`);
    }
    if (ins.operation === 'vector-illustration') {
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
      problems.push(`segment ${d.index}: exactly one primary operation required`);
    }
  }
  return problems;
}

/** Optional validation hook for tests or specialized read-boundary checks.
 * No dummy renderer, camera, physics, particle or grade is executed here.
 * Real scene mutations occur exactly once inside PulseCut scene assembly. */
export type PulseOperationValidator=(
  instruction:PulseEngineInstruction,context:{scenes:readonly Scene[]},subTask:PulseEngineSubTask
)=>string;
export function validatePulseOperationSchedule(
  input: PulseEnginePlan|LegacyPulseEnginePlan,
  context: { scenes: readonly Scene[] } = { scenes: [] },
  validators: Partial<Record<PulseOperation,PulseOperationValidator>>={},
): PulseEngineReportEntry[] {
  const plan=input.version===1?translateLegacyPulseEnginePlan(input):input;
  if(!plan)return []; // invalid legacy plan must not dispatch; validation provides reason
  const problems = validatePulseEnginePlan(plan);
  if (problems.length) {
    return plan.instructions.flatMap(ins => (ins.subTasks?.length ? ins.subTasks : [{ id: ins.engine }]).map(sub => ({
      instructionId: ins.id, engine: ins.engine, operation:ins.operation, subModule: sub.id, segmentIndex: ins.segmentIndex,stage:'planning',
      status: 'failed' as const, detail: `plan invalid: ${problems[0]}`,
    })));
  }
  const report: PulseEngineReportEntry[] = [];
  const status = new Map<string, PulseEngineReportEntry['status']>();
  const pending = [...plan.instructions];
  while (pending.length) {
    const index = pending.findIndex(ins => ins.dependsOn.every(dep => status.has(dep)));
    if (index < 0) { // dependency cycle: report, never hang
      for (const ins of pending) for (const sub of ins.subTasks) report.push({
        instructionId: ins.id, engine: ins.engine, operation:ins.operation, subModule: sub.id, segmentIndex: ins.segmentIndex,stage:'planning',
        status: 'failed', detail: 'dependency cycle; preserved existing',
      });
      break;
    }
    const [ins] = pending.splice(index, 1);
    const blockedBy = ins.dependsOn.find(dep => status.get(dep) === 'failed');
    if (blockedBy) {
      status.set(ins.id, 'skipped');
      for (const sub of ins.subTasks) report.push({
        instructionId: ins.id, engine: ins.engine, operation:ins.operation, subModule: sub.id, segmentIndex: ins.segmentIndex,stage:'planning',
        status: 'skipped', detail: `dependency ${blockedBy} failed; preserved existing`,
      });
      continue;
    }
    // Sub-modules execute in order and report independently; one
    // failing sub-module never stops its siblings or the pipeline.
    let instructionFailed = false;
    for (const sub of ins.subTasks) {
      try {
        const detail=validators[ins.operation]?.(ins,context,sub)??`Validated ${ins.operation}/${sub.id} plan: ${sub.intent}; actual output not yet applied`;
        report.push({
          instructionId: ins.id, engine: ins.engine, operation:ins.operation, subModule: sub.id, segmentIndex: ins.segmentIndex,stage:'planning',
          status: 'done', detail,
        });
      } catch (error) {
        instructionFailed = true;
        report.push({
          instructionId: ins.id, engine: ins.engine, operation:ins.operation, subModule: sub.id, segmentIndex: ins.segmentIndex,stage:'planning',
          status: 'failed',
          detail: `${error instanceof Error ? error.message : String(error)}; preserved existing`,
        });
      }
    }
    status.set(ins.id, instructionFailed ? 'failed' : 'done');
  }
  return report;
}

/** Legacy method name for existing callers; only validates scheduling. */
export const executePulseEnginePlan=validatePulseOperationSchedule;

/** Compatibility export; actual ownership is the unified operation planner. */
export const planPulseEngineInstructions=planPulseOperations;
