import {ownerOf,type PulseOperation,type PulseOperationDispatch} from './pulseOperationOwnership';
import {isFixedPulseScenicPart} from './pulseVisualObjectIdentity';
import {planPulseSourceContract,discoverPulseSourceCandidates,composePulseSourceCandidates,applyPulseSourceGraphLayout,pulseSourceSpatialRelation} from './pulseSourceContract';
import {requestsOpenVectorComposition,planOpenVectorComposition} from './vectorOpenComposition';
import {literalGeneralSettingMatch} from './sentenceGeneral';
import {applyPulseSourceShotFraming} from './pulseSourceShotFraming';
import type { AspectRatio, CanvasElement, EntranceAnimation, MotionEasing, Scene, DetectedBeat, LibraryAsset } from '../types/studio';
import {
  validatePulseOperationSchedule, planPulseOperations,
  type PulseEngineInstruction, type PulseEnginePlan, type PulseEngineReportEntry, type NativePrimaryRoute,
} from './pulseEngineContract';
import { decideAutonomousSequence, statsFromPalette } from './chromaAutonomous';
import { normalizeParticles, type ParticleSettings } from './particleForge';
import { normalizeTypeMotion, type TypeMotionSettings } from './typeMotion';
import {
  directPulseVectorGraphic, directPulseVectorScene, detectSceneSubjectsForDirector,
  pulseVectorForgeElements, pulseVectorSceneElements, sourceBoundVectorSlot,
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
import { ruleVisualHint, type RuleSceneDirection } from './scriptUnderstanding';
type LocalSceneDirection=RuleSceneDirection;
import { understandScript } from './scriptUnderstanding';
import { reviewOfflineEngineDraft, type OfflineEngineReviewReport, type OfflineDraftContext } from './offlineEngineReview';
import { planEnvironmentalScene } from './vectorEnvironmentalScene';
import {compilePhysicsBeat,createAtmosphereLayer,fitNativeTypeBeat} from './offlineMotionEngine';
import { editorialContext, offlineLayerHasVisibleGeometry, offlineLayerRoute, offlineLayerEvidenceMatches, isDirectedKineticHeadline, offlineEnvironmentRoles } from './offlineIntelligence';
import {analyzeOceanDepthJourney,directOceanDepthScene,oceanBeatApplies} from './oceanDepthDirector';
import {composeSourceBoundContext,planSourceBoundContext} from './sourceBoundContextComposition';
import {approvedStructuredRoutes} from './pulseApprovedRoute';
import {hasVisiblePulsePhoto,isRealPulsePhoto} from './pulseVisualRetention';

/**
 * PulseCut scene application. A single operation schedule is validated,
 * then the actual internal operations and distinct vector producer write
 * editable cloned scenes. The final stage reports surviving actual scene
 * output, not a synthetic renderer smoke call.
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
  offlineReviews?: OfflineEngineReviewReport[];
  colorDecisions:ReturnType<typeof decideAutonomousSequence>;
  dispatchTrace:PulseOperationDispatch[];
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
  // Background never moves (owner 2026-12-24 19:21 IST): an engine
  // camera instruction must not add a whole-frame move that drags
  // the background. Separate object/effect layers carry movement.
  // A camera the user set by hand stays exactly as she left it.
  void scene; void ins; void applied; void tag;
}

/* ---------------- motion-forge (+ particles) ---------------- */

const ENTRANCE_MAP: Record<string, EntranceAnimation> = {
  rise: 'slide-up', 'slide-up': 'slide-up', 'slide-down': 'slide-down',
  'slide-left': 'slide-left', 'slide-right': 'slide-right',
  // Owner 2026-12-24: no auto blur — draw-on/blur-in requests land as
  // a clean fade; blur-in stays a manual choice only.
  'scale-pop': 'pop', pop: 'pop', fade: 'fade', 'draw-on': 'fade',
  'drop-settle': 'bounce-in', 'bounce-in': 'bounce-in', 'zoom-in': 'zoom-in',
  'rotate-in': 'rotate-in', typewriter: 'typewriter', 'blur-in': 'fade', none: 'none',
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
  // Typography carries this segment and the scene has no text layer yet:
  // create the headline from the literal caption (never invented copy).
  const headline: CanvasElement = {
    id: uniqueId(scene, `${scene.id}-pulse-type-heading`),
    type: 'heading', label: 'PulseCut kinetic headline',
    x: 7, y: 24, width: 86, height: 36,
    text: scene.caption, color: '#F4F6F8', fontSize: 42, opacity: 1,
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
  if (scene.captionHighlightedWords?.length) return; // manual highlights win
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

// An actual, useful native output is the authority here, not a plan label.
function hasNativeVisualAlternative(scene:Scene,allowHeadline=true):boolean {
 if(hasVisiblePulsePhoto(scene))return true;
 return scene.elements.some(e=>{
  const w=e.clipWindow??{start:0,end:scene.duration};
  if(e.hidden||e.opacity<=.01||e.width<=0||e.height<=0||e.x+e.width<=0||e.y+e.height<=0||e.x>=100||e.y>=100||w.end<=w.start||w.start+e.delay>=Math.min(w.end,scene.duration))return false;
  const route=offlineLayerRoute(e);
  if(['comparison','data','map','mechanism'].includes(route??'')&&offlineLayerEvidenceMatches(e,scene))return true;
  if(offlineEnvironmentRoles(scene.caption).length>=2)return false;
  if(e.documentary&&/^ds-(quote|chapter|excerpt|timeline|document)$/.test(e.graphicKind??'')&&
     e.label.startsWith('AssetVault · ')&&e.id.startsWith(scene.id+'-directed-'))return true;
  if(allowHeadline&&isDirectedKineticHeadline(e,scene))return true;
  return false;
 });
}
function hasGroundedNativeIllustration(scene:Scene):boolean {
 const expected=detectSceneSubjectsForDirector(scene.caption,true);
 if(!expected.length||editorialContext(scene.caption).explicitNegation)return false;
 const visible=scene.elements.filter(e=>{
   const w=e.clipWindow??{start:0,end:scene.duration};
   return !e.hidden&&e.opacity>.01&&e.width>0&&e.height>0&&e.x+e.width>0&&e.y+e.height>0&&e.x<100&&e.y<100&&w.end>w.start&&w.start+e.delay<Math.min(w.end,scene.duration);
 });
 return expected.every(subject=>visible.some(e=>{
   const object=e.semanticVisualObject;
   return object?.role==='primary'&&object.subject===subject&&!!e.vectorGraphic?.paths.length&&!!object.sourceText&&scene.caption.includes(object.sourceText);
 }));
}
function applyVectorForge(
  scene: Scene, ins: PulseEngineInstruction, caption: string,
  decision: PulseEnginePlan['decisions'][number] | undefined,
  applied: string[], tag: string,
  aspectRatio?: AspectRatio,
  allCaptions?: readonly string[],
  manualCamera?: Scene['cameraMotion'],
  storyCameraScenes?: Set<number>,
  localDirection?: LocalSceneDirection,
  directionSource: 'rule-director' = 'rule-director',
  useOfflineReview = false,
): void {
  // A visible imported/selected photo is the actual scene material; never
  // hide it under a generic generated illustration (offline or legacy).
  if(hasVisiblePulsePhoto(scene))return;
  const subjects = stringList(ins.payload.subjects);
  // No detected subject (generic narration, unsupported named subject,
  // empty Whisper segment) must not leave the audio scene as a lone
  // generic AssetVault icon on the same background — that is exactly
  // the "still same" audio flow. Fall through to a designed setting
  // scene below so every built scene gets a new illustration.
  const prefix = `${scene.id}-pulse-vf-${ins.segmentIndex}`;
  if (scene.elements.some(e => e.id.startsWith(prefix))) return; // already applied
  // Explicit scene-environment requests use independent editable vector
  // objects. No full-bleed poster or opaque combined illustration. Keep
  // all other narrative foreground layers (e.g. a farmer) intact.
  if (useOfflineReview) {
    // Do not replace substantive literal chart/map/mechanism content with an
    // illustrative poster merely because it is an eligible second engine.
    if(hasNativeVisualAlternative(scene))return;
    try {
      const environment = planEnvironmentalScene(caption);
      if (environment && environment.issues.length === 0) {
        // Use the real VectorForge producer: its environmental result also
        // retains any separately generated named narrative foreground (e.g.
        // the farmer, not just the village terrain).
        const native=directPulseVectorScene({caption,durationSec:scene.duration,accentColor:accentOf(scene),sceneIndex:ins.segmentIndex,flatStyle:true,template:'scene',presentation:'scene',captionSafeArea:'bottom',sourceDirected:true});
        if(!native?.environment)throw Error('Native environment production unavailable');
        const parts=pulseVectorSceneElements(native,{x:0,y:0,width:100,height:100},prefix,0,aspectRatio??'16:9');
        const taken = new Set(scene.elements.map(e => e.id));
        if (parts.some(e => taken.has(e.id))) return;
        // Scene owns background. Preserve manual backgrounds and don't
        // introduce an opaque sky plate over an imported photo background.
        const manualBackground=scene.backgroundType==='image'||!!scene.backgroundImage||scene.manualFields?.some(k=>k.startsWith('background'));
        const independent=manualBackground?parts.filter(e=>e.label!=='Vector Forge / Background / Sky'):parts;
        // Position beneath existing actual layers without modifying any of
        // their transforms/Z order, even locked/manual ones.
        // Hide only known generic procedural placeholders; retain approved
        // visual media, narrative foreground and all authored/locked layers.
        scene.elements.forEach(e=>{if(!e.locked&&!e.manualEdit&&!e.manualAdded&&!e.manualFields?.length&&!e.agentEdited&&e.type==='pattern-visual'&&/^AssetVault · /.test(e.label))e.hidden=true;});
        const front=scene.elements.length?Math.min(...scene.elements.map(e=>e.zIndex)):100;
        const highest=Math.max(...independent.map(e=>e.zIndex),0);
        scene.elements.push(...independent.map(e=>({...e,zIndex:Math.floor(front)-highest-1+e.zIndex})));
        applied.push(`${tag}: vector-forge created ${independent.length} independent environment object layers`);
        return;
      }
    } catch { /* Existing source remains safe; final quality gate rejects missing roles. */ }
    // The generic sentence composition is an editorial fallback, not the
    // first choice when a concrete named object has verified native art.
    // The old order hid exact animals/vehicles behind unrelated hero
    // circles, workshop tools, and hospital scenery in multilingual text.
    const concrete=detectSceneSubjectsForDirector(caption,true);
    const settingOnly=new Set(['rain cloud','house','sun','tree','city skyline','farm','river','mountain','ocean wave']);
    const positive=!editorialContext(caption).explicitNegation&&!/\b(?:like|as if|metaphor|figuratively)\b|যেন|মতো|की तरह|जैसे/iu.test(caption);
    if(positive&&concrete.some(subject=>!settingOnly.has(subject))){
      try{
        const shot=localDirection?.shot?.shot;
        const staging=concrete.length>=2&&(shot==='two-shot-contrast'||shot==='over-shoulder')?'thirds' as const:concrete.length>=2&&shot==='top-down-scale'?'scale-contrast' as const:undefined;
        const request={caption,durationSec:scene.duration,accentColor:accentOf(scene),sceneIndex:ins.segmentIndex,flatStyle:true,template:'scene' as const,presentation:'scene' as const,captionSafeArea:'bottom' as const,sourceDirected:true,...(staging?{staging}: {})};
        const native=directPulseVectorScene(request);
        let parts:CanvasElement[]=[];let covered:string[]=[];
        if(native?.quality.ok&&native.qc.ok&&concrete.every(subject=>native.subjects.some(s=>s.subject===subject))){
          parts=pulseVectorSceneElements(native,{x:0,y:0,width:100,height:100},prefix,0,aspectRatio??'16:9');covered=native.subjects.map(s=>s.subject);
        }else if(concrete.length===1){
          const graphic=directPulseVectorGraphic(request);
          if(graphic?.subject===concrete[0]){
            // An actual editorial shot chooses the safe object framing
            // without moving the stage or generating arbitrary scenery.
            const slot=shot==='detail-insert'||shot==='close-up-emotion'?{x:7,y:8,width:86,height:72}:{x:10,y:12,width:80,height:66};
            parts=pulseVectorForgeElements(graphic,sourceBoundVectorSlot(graphic.graphic,slot,aspectRatio??'16:9',false,shot==='detail-insert'||shot==='close-up-emotion'?.96:.85),prefix,1);covered=[graphic.subject];
          }
        }
        const foreground=parts.filter(e=>!/^Vector Forge \/ Background/i.test(e.label));
        if(foreground.some(offlineLayerHasVisibleGeometry)&&covered.length){
          const explicitSetting=literalGeneralSettingMatch(caption);
          // Reuse existing editable setting painter if the source names a
          // supported physical place. Do not commit the unused fallback
          // hero/person or a second stock illustration.
          const authoredBackground=scene.backgroundType==='image'||!!scene.backgroundImage||scene.manualFields?.some(k=>k.startsWith('background'));
          if(explicitSetting&&!native?.environment&&!authoredBackground){
            const settingDraft=sentenceIllustrationElements(caption,ins.segmentIndex,prefix+'-setting',0,aspectRatio??'16:9',
              {captions:[caption],index:0,sourceDirected:true,sourceShot:localDirection?.shot});
            const settingParts=settingDraft.elements.filter(e=>e.type==='image'&&/\/ Setting (?:background|midground)(?: \/|$)/.test(e.label)).map(e=>({...e,
              label:e.label.replace(/^Sentence illustration \/ [^/]+ \/ /,'PulseCut setting · '),
              animation:'none' as const,delay:0,loopAnimation:'none' as const,motionTracks:undefined,
              semanticVisualAnchor:{sourceText:explicitSetting.sourceText,role:'context' as const}}));
            if(settingParts.length){
              const foregroundParts=parts.filter(e=>!/^Vector Forge \/ Background/i.test(e.label));
              const highest=Math.max(0,...settingParts.map(e=>e.zIndex));
              parts=[...settingParts,...foregroundParts.map(e=>({...e,zIndex:e.zIndex+highest+1}))];
              scene.backgroundType='solid';scene.backgroundColor=settingDraft.background;
              applied.push('scene '+(ins.segmentIndex+1)+': source-named '+explicitSetting.setting+' built with existing editable setting painter');
            }
          }

          const taken=new Set(scene.elements.map(e=>e.id));if(parts.some(e=>taken.has(e.id)))return;
          const manualBackground=scene.backgroundType==='image'||!!scene.backgroundImage||scene.manualFields?.some(k=>k.startsWith('background'));
          if(manualBackground)parts=parts.filter(e=>!/^Vector Forge \/ Background/i.test(e.label));
          // Hide automatic placeholders only. Existing authored/imported
          // artwork, manual transforms, and native factual evidence win.
          const authored=(e:CanvasElement)=>e.locked||e.manualEdit||e.manualAdded||e.manualFields?.length||e.agentEdited;
          scene.elements.forEach(e=>{
            if(!authored(e)&&(/^(?:AssetVault · |Sentence illustration \/ |Illustration stage|Color accent|Character ·|Subject ·|Topic illustration|Decorative pattern|Accent rule)/.test(e.label)
                ||e.label==='PulseCut documentary card'&&!/\b(?:source|report|quote|said|document|archive|recorded)\b|সূত্র|প্রতিবেদন|দলিল|स्रोत|रिपोर्ट|दस्तावेज/u.test(caption)||e.label==='PulseCut kinetic headline')&&!['data','comparison','map','mechanism'].includes(offlineLayerRoute(e)??''))e.hidden=true;
          });
          const front=scene.elements.length?Math.min(...scene.elements.map(e=>e.zIndex)):100,highest=Math.max(...parts.map(e=>e.zIndex),0);
          scene.elements.push(...parts.map(e=>({...e,zIndex:Math.floor(front)-highest-1+e.zIndex})));
          applied.push(`${tag}: source-bound VectorForge ${covered.join(', ')} — ${parts.length} native independent layers`);return;
        }
      }catch{/* Unsupported concrete geometry: existing fallback remains, never claim exact match. */}
    }
    // A whole-scene producer may legitimately reject its generic staging
    // (e.g. two small tabletop objects), though each named role has a
    // drawable native asset. Recover only a complete affirmed literal
    // spatial graph after that producer has failed. Never swap a complete
    // existing native scene, evidence, imported photo, or authored layer.
    if(positive&&concrete.length>=2&&!hasNativeVisualAlternative(scene,false)){
      const contract=planPulseSourceContract(caption),relation=pulseSourceSpatialRelation(contract);
      if(relation&&contract.claims.length>=2&&contract.claims.every(c=>!!c.subject&&c.count===1)){
        const candidates=discoverPulseSourceCandidates(contract,scene.duration);
        if(candidates.length===contract.claims.length){
          const recovered=composePulseSourceCandidates(scene,contract,candidates,aspectRatio??'16:9',ins.segmentIndex);
          if(recovered!==scene){scene.elements=recovered.elements;applied.push(tag+': complete source spatial roles recovered after generic native scene staging declined');return;}
        }
      }
    }
  }

  // Full-frame (owner verdict 2026-12-22): the illustration must MATCH
  // the sentence and fill the whole frame edge-to-edge — 16:9 landscape
  // and vertical alike, never a small centred panel on empty background
  // with stray side elements. A semantic sentence family replaces the
  // generic icon/setting treatment; generic layers are hidden, never
  // deleted, so they stay editable.
  if (aspectRatio
    && !scene.elements.some(e => e.fullBleed && !e.hidden)
    && scene.backgroundType !== 'image' && !scene.backgroundImage) {
    const { family, elements, background, cameraMotion: storyCamera, enginePlan } = sentenceIllustrationElements(
      caption, ins.segmentIndex, prefix, 1, aspectRatio,
      { captions: allCaptions, index: ins.segmentIndex, visualHint: localDirection ? ruleVisualHint(localDirection) : undefined,
        ...(useOfflineReview?{sourceDirected:true,sourceShot:localDirection?.shot}:{} ) },
    );
    const taken = new Set(scene.elements.map(e => e.id));
    for (const el of elements) {
      if (taken.has(el.id)) el.id = uniqueId(scene, el.id);
      taken.add(el.id);
    }
    for (const el of scene.elements) {
      el.zIndex += 200;
      if (el.locked) continue;
      const generic = el.label.startsWith('AssetVault · ')
        || /^(Illustration stage|Color accent|Character ·|Subject ·|Topic illustration|Decorative pattern|Accent rule)/.test(el.label)
        || el.label === 'PulseCut kinetic headline'
        || (el.vectorGraphic && !el.fullBleed)
        || ((el.type === 'heading' || el.type === 'body')
          && (el.text ?? '').trim().length > 0
          && caption.trim().startsWith((el.text ?? '').replace(/…$/, '').trim().slice(0, 24)));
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
    scene.cameraMotion = manualCamera ?? (family.startsWith('typographic-') ? undefined : storyCamera);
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
        elements = pulseVectorForgeElements(graphic, { x: 20, y: 12, width: 60, height: 60 }, prefix, 1);
        drawn = [graphic.subject];
      }
    }
  } catch {
    elements = []; // producer declined: designed setting fallback below
  }
  if (!elements.length) {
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
  const csv = [ins.payload.csv, ...ins.subTasks.map(t => t.payload.csv)]
    .find((v): v is string => typeof v === 'string' && v.trim().length > 0);
  const evidence = ins.payload.evidencePlan as EvidenceSegmentPlan | undefined;
  if (scene.elements.some(e => e.dataMotion || e.geoMotion)) return false;
  // A narrated comparison is routed against approved catalog identity before
  // this stage. The contract carries the same data as proof, not a second
  // authority to bypass unavailable or ambiguous chart approval.
  if (evidence?.comparison || ins.payload.requiresApprovedComparisonRoute) return false;
  const duration = r3(clamp(scene.duration * 0.7, 0.5, Math.max(0.5, scene.duration)));
  const base: CanvasElement = {
    id: uniqueId(scene, `${scene.id}-pulse-evidence-${ins.segmentIndex}`),
    type: 'animated-graphic', label: 'PulseCut evidence visual',
    x: 6, y: 14, width: 88, height: 58,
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
  if (scene.elements.some(e => e.documentary)) return;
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
    x: 6, y: 12, width: 88, height: 52,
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
  } else if (treatment === 'document-reveal' && caption.trim()) {
    scene.elements.push({
      ...base, graphicKind: 'ds-document',
      documentary: {
        ...defaultDocumentary('ds-document'), ...blank, title: '', body: caption.trim(),
        highlightLine: plan?.highlightLine ?? -1,
      },
    });
    applied.push(`${tag}: documentary document-reveal card created from literal narration`);
  }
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
  if (!palette.length && !gradient) return; // no palette carried: leave background alone
  if (scene.backgroundType === 'image' || scene.backgroundImage || scene.backgroundGradient) return;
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

/** Contract executor validates a plan, not the rendered output. Reconcile
 * the offline assembly report against actual surviving editable layers;
 * downstream final cue timing may add motion, so report only this seam. */
function actualOfflineEngineReport(preflight:readonly PulseEngineReportEntry[],scenes:readonly Scene[],applied:readonly string[]):PulseEngineReportEntry[]{
 return preflight.map(entry=>{
  const s=scenes[entry.segmentIndex];if(!s)return {...entry,status:'skipped',detail:'No scene output',planningStatus:entry.status,stage:'scene-assembly'};
  const visible=s.elements.filter(e=>!e.hidden&&e.opacity>.01&&e.width>0&&e.height>0&&e.x+e.width>0&&e.x<100&&e.y+e.height>0&&e.y<100);
  const notes=applied.filter(x=>x.startsWith('scene '+(entry.segmentIndex+1)+' ')||x.startsWith('scene '+(entry.segmentIndex+1)+':'));
  let n=0,detail='No independently applied output at this stage';
  const count=(predicate:(e:CanvasElement)=>boolean)=>visible.filter(predicate).length;
  switch(entry.operation){
   case 'asset-selection': n=count(e=>e.label.startsWith('AssetVault · ')||isRealPulsePhoto(e));detail=n+' visible approved asset/source media layer(s)';break;
   case 'vector-illustration': n=count(e=>!!(e.vectorGraphic||e.vectorForge)&&(/^(?:Vector Forge \/|Sentence illustration \/)/.test(e.label)||e.label.startsWith('PulseCut context ·')&&e.id.includes('-source-object-')));detail=n+' visible native illustration layer(s), semantic completeness not inferred';break;
   case 'scene-composition':
    n=entry.subModule==='vector-motion'?count(e=>!!e.graphicKind?.startsWith('vm-')):count(e=>!!e.graphicKind?.startsWith('sb-')||!!e.sceneParts?.length||/^(?:PulseCut context ·|PulseCut ocean ·)/.test(e.label));
    detail=n+' visible native '+entry.subModule+' layer(s)';break;
   case 'evidence':
    n=count(e=>(entry.subModule==='geo-motion'?!!e.geoMotion:!!e.dataMotion)&&offlineLayerEvidenceMatches(e,s));detail=n+' literal source-matched evidence layer(s)';break;
   case 'layer-motion':
    if(entry.subModule==='physics-motion'){
      n=notes.some(x=>x.includes('PhysicsMotion'))?count(e=>!!e.physicsMotion||(e.motionTracks?.y?.length??0)>20):0;detail=n+' surviving native physics layer(s); final source clock may resolve other eligible actions';
    }else if(entry.subModule==='particle-forge'){n=count(e=>!!e.particleForge);detail=n+' visible native atmospheric layer(s)';}
    else {n=count(e=>Object.values(e.motionTracks??{}).some(k=>!!k?.length)||e.animation!=='none');detail=n+' editable entrance/motion layer(s) at assembly';}break;
   case 'camera-framing': n=Number(!!s.cameraMotion?.enabled&&!!s.cameraMotion.manual);detail=n?'Authored camera preserved':'Automatic camera intentionally held; fixed background policy';break;
   case 'documentary': n=count(e=>!!e.documentary);detail=n+' visible source documentary layer(s)';break;
   case 'captions': n=Number(!!s.captionWindow||!!s.captionRows?.length);detail=n?'Actual source caption window retained':'No source caption window';break;
   case 'kinetic-type': n=count(e=>!!e.typeMotion);detail=n+' visible native type-motion layer(s); static literal text may be held';break;
   case 'color-grade': n=Number(!!s.colorGrade&&notes.some(x=>x.includes('chroma-craft autonomous')));detail=n?'Actual autonomous color grade attached':'No new automatic grade; existing choices retained';break;
   case 'music-source':case 'foley-source': detail='Source producer runs only at the existing authorized playback/audio direction boundary';break;
   case 'audio-mix': n=Number(!!s.pulseAudioMix);detail=n?'Validated scene mix metadata attached (not a sound source)':'No automatic mix attached at assembly; source audio policy applied later';break;
  }
  return {...entry,planningStatus:entry.status,stage:'scene-assembly',status:entry.status==='failed'?'failed':entry.status==='skipped'?'skipped':n?'done':'skipped',detail};
 });
}
/* ---------------- entry point ---------------- */

export function applyPulseOperations(
  scenes: Scene[],
  captions?: readonly string[],
  aspectRatio?: AspectRatio,
  localDirection?: readonly LocalSceneDirection[] | null,
  offlineReview?: OfflineDraftContext,
  actualBeats:readonly DetectedBeat[]=[],
  actualAssetCatalog:readonly LibraryAsset[]=[],
): PulseSceneApplyResult {
  const allCaptions = captions ?? scenes.map(s => s.caption);
  const oceanJourney=offlineReview?analyzeOceanDepthJourney(allCaptions):undefined;
  // Context and generic illustration are alternative PulseCut decisions,
  // not two successive jobs for the same scene. Defer the one instruction
  // until the final context route is decided, then execute only one.
  const oceanRoutes=allCaptions.map((caption,i)=>oceanJourney&&oceanBeatApplies(caption,oceanJourney[i])?oceanJourney[i]:undefined);
  const contextRoutes=offlineReview?allCaptions.map((caption,i)=>oceanRoutes[i]?null:planSourceBoundContext(caption)):[];
  const deferredVector=new Map<number,PulseEngineInstruction>();
  // No-model intelligence is the DEFAULT director (owner 2026-12-22):
  // thesis + emotion arc + discourse/entity tracking direct every
  // scene; the optional local model, when enabled, overrides it.
  const effectiveDirection = understandScript(allCaptions).directions;
  const directionSource = 'rule-director' as const;
  // The real scene timeline is the only timing authority. Do not derive
  // a second narration duration/beat sequence from text here.
  let clock=0;
  const sourceClock=scenes.map(scene=>{const start=clock;clock+=scene.duration;return {durationSec:scene.duration,visualBeatsSec:actualBeats.filter(b=>Number.isFinite(b.timeSec)&&b.timeSec>=start&&b.timeSec<clock).map(b=>Number((b.timeSec-start).toFixed(6))).filter(b=>b>=0&&b<scene.duration)};});
  // Before primary selection, discover actual source-role geometry via
  // available native producers. Only request additional candidates when
  // the existing strict whole-caption adapter cannot cover the source.
  // Existing native structural composer already accepts explicit
  // descriptions of named parts and their geometric relationships. It
  // must be available to actual narration, not only manual prompts.
  const structuralSources=offlineReview?allCaptions.map((caption,i)=>{
    if(contextRoutes[i]||oceanRoutes[i]||!requestsOpenVectorComposition(caption))return undefined;
    const source=planOpenVectorComposition(caption);
    if(!source.ok||source.semanticFidelity.status!=='structure-only')return undefined;
    const production=directPulseVectorGraphic({caption,durationSec:scenes[i].duration,sourceDirected:true});
    return production?{source,production}:undefined;
  }):[];
  const sourceContracts=offlineReview?allCaptions.map(planPulseSourceContract):[];
  const sourceCandidates=offlineReview?sourceContracts.map((contract,i)=>{
    if(contextRoutes[i]||oceanRoutes[i]||structuralSources[i])return [];
    const existing=detectSceneSubjectsForDirector(contract.caption,true);
    if(!contract.claims.some(c=>!c.subject||!existing.includes(c.subject)))return [];
    const candidates=discoverPulseSourceCandidates(contract,scenes[i].duration);
    // Preserve the existing multi-object environmental producer whenever
    // no newly discovered actual object needs recovery. A parser's
    // unresolved phrase is not reason to throw out a complete landscape.
    const env=planEnvironmentalScene(contract.caption);
    if(env&&!env.issues.length&&candidates.every(c=>existing.includes(c.production.subject)))return [];
    return candidates;
  }):[];
  const nativePrimary=offlineReview?scenes.map((scene,i):NativePrimaryRoute|undefined=>{
    const approved=approvedStructuredRoutes(scene,allCaptions[i],actualAssetCatalog);
    const e=scene.elements.find(e=>approved.has(e.id)&&!e.hidden&&e.opacity>.01);
    if(!e)return contextRoutes[i]||structuralSources[i]||sourceCandidates[i]?.length?{operation:'vector-illustration',sourceBound:true}:undefined;
    if(e.dataMotion||e.geoMotion)return {operation:'evidence',subModule:e.geoMotion?'geo-motion':'data-motion',graphicKind:e.graphicKind!};
    if(e.documentary)return {operation:'documentary',graphicKind:e.graphicKind!};
    if(e.graphicKind?.startsWith('vm-')||e.graphicKind?.startsWith('sb-'))return {operation:'scene-composition',subModule:e.graphicKind.startsWith('vm-')?'vector-motion':'scene-builder',graphicKind:e.graphicKind};
  }):undefined;
  const plan = planPulseOperations(allCaptions,sourceClock,nativePrimary,!!offlineReview);
  const report=validatePulseOperationSchedule(plan,{scenes});
  const applied: string[] = [];
  const dispatchTrace:PulseOperationDispatch[]=[];
  const entered=(operation:PulseOperation,segmentIndex:number,phase:PulseOperationDispatch['phase'])=>dispatchTrace.push({engine:ownerOf(operation),operation,segmentIndex,phase});
  const offlineReviews: OfflineEngineReviewReport[] = [];
  const out: Scene[] = structuredClone(scenes);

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
  // Only a camera she set by hand (manual marker) is preserved.
  // An unmarked enabled camera is a leftover of an older automatic
  // build — background never moves, so it is not carried forward.
  const manualCameras = out.map(scene => scene.cameraMotion?.enabled && scene.cameraMotion.manual ? structuredClone(scene.cameraMotion) : undefined);
  const storyCameraScenes = new Set<number>();

  // Invalid plans never become actual native calls. Each validated
  // operation enters the single assembly dispatcher only once.
  if(report.length&&report.every(r=>r.status==='failed'))return {scenes:out,plan,report,applied,dispatchTrace,colorDecisions:chromaDecisions,...(offlineReview?{offlineReviews}:{})};
  const blocked=new Set(report.filter(r=>r.status!=='done').map(r=>r.instructionId));
  const ready=new Set(report.filter(r=>r.status==='done'&&!blocked.has(r.instructionId)).map(r=>r.instructionId));
  for (const ins of plan.instructions) {
    if(!ready.has(ins.id))continue;
    const scene = out[ins.segmentIndex];
    if (!scene) continue;
    const tag = `scene ${ins.segmentIndex + 1} (${scene.id})`;
    const caption = captions?.[ins.segmentIndex] ?? scene.caption;
    if(ins.operation==='vector-illustration'&&contextRoutes[ins.segmentIndex]){deferredVector.set(ins.segmentIndex,ins);continue;}
    const prior=offlineReview?structuredClone(scene):undefined;
    if(!['asset-selection','music-source','foley-source'].includes(ins.operation)&&!(ins.operation==='vector-illustration'&&oceanRoutes[ins.segmentIndex]))entered(ins.operation,ins.segmentIndex,'assembly');
    switch (ins.operation) {
      case 'camera-framing':
        applyCamera(scene, ins, applied, tag);
        break;
      case 'layer-motion':
        if(offlineReview){
          const physics=compilePhysicsBeat(scene,allCaptions[ins.segmentIndex-1]);
          if(physics){scene.elements=scene.elements.map(e=>e.id===physics.element.id?physics.element:e);applied.push(`${tag}: PhysicsMotion ${physics.mode} compiled ${physics.keyCount} editable 60fps keys; physics pace ${physics.pace} (rule; model pace advisory), action intent ${physics.actionAccepted?'qualified':'explicit evidence'}`);}
          const atmosphere=createAtmosphereLayer(scene);if(atmosphere){scene.elements.push(atmosphere);applied.push(`${tag}: ParticleForge affirmed atmosphere on separate editable layer ${atmosphere.label}`);}
        }else applyMotion(scene, ins, preExisting[ins.segmentIndex], applied, tag);
        break;
      case 'kinetic-type':
        if(offlineReview){
          const type=ins.payload.typePlan as TypeSegmentPlan|undefined;
          if(type){const actual=scene.elements.map(e=>fitNativeTypeBeat(e,scene,type,allCaptions[ins.segmentIndex-1])??e);const n=actual.filter((e,i)=>e!==scene.elements[i]).length;scene.elements=actual;if(n)applied.push(`${tag}: TypeMotion fit ${n} literal editable text layer(s) to visible clip and reading hold`);
            else if(ins.role==='primary'&&!scene.manualAdded&&!scene.manualFields?.includes('elements')&&!scene.elements.some(e=>TEXT_TYPES.has(e.type)&&e.text?.trim())&&scene.caption.trim()){
              const headline:CanvasElement={id:uniqueId(scene,`${scene.id}-pulse-type-heading`),type:'heading',label:'PulseCut kinetic headline',x:7,y:24,width:86,height:36,text:scene.caption,color:'#F4F6F8',fontSize:scene.caption.length<=36?84:scene.caption.length<=80?62:44,opacity:1,animation:'none',delay:0,zIndex:maxZ(scene)+1};
              const fit=fitNativeTypeBeat(headline,scene,type,allCaptions[ins.segmentIndex-1]);scene.elements.push(fit??headline);if(fit)scene.elements.forEach(e=>{if(e.id!==headline.id&&!e.locked&&!e.manualEdit&&!e.manualAdded&&!e.manualFields?.length&&!e.agentEdited&&e.label.startsWith('AssetVault · ')&&!isRealPulsePhoto(e)&& !['comparison','data','map','mechanism','documentary'].includes(offlineLayerRoute(e)??''))e.hidden=true;});applied.push(`${tag}: TypeMotion literal headline ${fit?'fitted to reading hold':'held static'}`);
            }}
        }else applyType(scene, ins, preExisting[ins.segmentIndex], applied, tag);
        break;
      case 'captions':
        applyCaption(scene, ins, applied, tag);
        break;
      case 'vector-illustration':
        if(oceanRoutes[ins.segmentIndex])break;
        const structural=offlineReview?structuralSources[ins.segmentIndex]:undefined;
        if(structural&&!hasNativeVisualAlternative(scene,false)&&!hasVisiblePulsePhoto(scene)&&!scene.manualAdded&&!scene.manualFields?.length&&!scene.elements.some(e=>!e.hidden&&(e.manualAdded||e.manualEdit||e.locked||e.agentEdited||e.manualFields?.length))){
          const prefix=scene.id+'-source-structure-'+ins.segmentIndex;
          const parts=pulseVectorForgeElements(structural.production,sourceBoundVectorSlot(structural.production.graphic,{x:8,y:8,width:84,height:74},aspectRatio??'16:9'),prefix,1);
          if(parts.length===structural.production.manifest.length&&parts.every(offlineLayerHasVisibleGeometry)){
            const authoredPart=(e:CanvasElement)=>e.locked||e.manualEdit||e.manualAdded||e.agentEdited||e.manualFields?.length;
            scene.elements=scene.elements.map(e=>!authoredPart(e)&&(/^(?:AssetVault · |Sentence illustration \/ |Illustration stage|Decorative pattern|Accent rule)/u.test(e.label)||e.label==='PulseCut kinetic headline')?{...e,hidden:true}:e);
            scene.elements.push(...parts);
            applied.push(tag+': actual explicitly described native structural parts; semantic fidelity structure-only, not object recognition');
            break;
          }
        }
        if(offlineReview&&sourceCandidates[ins.segmentIndex]?.length&&!hasNativeVisualAlternative(scene,false)&&!hasVisiblePulsePhoto(scene)){
          const candidate=composePulseSourceCandidates(scene,sourceContracts[ins.segmentIndex],sourceCandidates[ins.segmentIndex],aspectRatio??'16:9',ins.segmentIndex);
          if(candidate!==scene){scene.elements=candidate.elements;applied.push(tag+': source-qualified native role recovery applied independent editable objects');break;}
        }
        applyVectorForge(scene, ins, caption, plan.decisions[ins.segmentIndex], applied, tag, aspectRatio, captions ?? scenes.map(s2 => s2.caption), manualCameras[ins.segmentIndex], storyCameraScenes, effectiveDirection?.[ins.segmentIndex], directionSource, Boolean(offlineReview));
        break;
      case 'evidence':
        evidenceElement(scene, ins, applied, tag);
        break;
      case 'documentary':
        // A change in topic is not a source document. The old default
        // document-reveal painted full-frame text over literal subjects.
        if(offlineReview&&(ins.payload.documentary as DocumentarySegmentPlan|undefined)?.treatment==='document-reveal'&&!/\b(?:document|report|archive|record|source|article|study|letter|manuscript|according to)\b|নথি|প্রতিবেদন|দলিল|সূত্র|গবেষণা|दस्तावेज|रिपोर्ट|अभिलेख|स्रोत|अध्ययन/iu.test(caption))break;
        documentaryElement(scene, ins, applied, tag);
        break;
      case 'scene-composition':
        applySceneTemplate(scene, ins, applied, tag);
        break;
      case 'color-grade': {
        const decision = chromaDecisions[ins.segmentIndex];
        if (!scene.colorGrade && decision) {
          scene.colorGrade = structuredClone(decision.grade);
          applied.push(`${tag}: chroma-craft autonomous ${decision.look} grade applied`);
        }
        break;
      }
      case 'audio-mix': {
        // The decided mix must LAND on the scene: preview/export
        // read scene.pulseAudioMix (audioMaster/pulseAudioRuntime),
        // and for rounds the plan existed only in the report —
        // VoxScore/KinetiFoley levels were never actually directed
        // by it. Manual AudioMaster still wins at playback.
        const mix = ins.payload.mix as Scene['pulseAudioMix'];
        if (mix) {
          scene.pulseAudioMix = structuredClone(mix);
          applied.push(`${tag}: audio-engine mix attached (music ${mix.musicLevel}, foley ${mix.foleyLevel}, duck ${mix.duckDepthDb}dB)`);
        }
        break;
      }
      default:
        // asset-vault: no scene-layer mutation is theirs to make
        // here; approved-asset selection lives elsewhere.
        break;
    }
    // Review the real engine output at its use boundary. This same learned
    // route model is available to each operation; unsupported learned axes
    // do not override safe engine-specific native decisions.
    if(prior&&offlineReview&&ins.operation!=='music-source'&&ins.operation!=='foley-source'){
      const review=reviewOfflineEngineDraft(ins.operation,prior,scene,{...offlineReview,previous:allCaptions[ins.segmentIndex-1],next:allCaptions[ins.segmentIndex+1]});
      out[ins.segmentIndex]=review.scene;
      offlineReviews.push(review.report);
      applied.push(...review.report.corrections.map(c=>`${tag}: ${ins.operation} review — ${c}`));
    }
  }

  // Last resort only: an actual native visual from Evidence, SceneTemplate,
  // Documentary, TypeMotion or approved imported media wins. Illustrate
  // only where the scene genuinely still lacks meaningful visual output.
  out.forEach((scene, segmentIndex) => {
    if(hasVisiblePulsePhoto(scene))return;
    // A verified native evidence/mechanism/document route can interrupt a
    // depth journey. Never replace it with a generic water illustration.
    if(offlineReview&&nativePrimary?.[segmentIndex]&&nativePrimary[segmentIndex]?.operation!=='vector-illustration'&&hasNativeVisualAlternative(scene)){
      applied.push(`scene ${segmentIndex+1}: source-qualified native primary already fulfills this beat; fallback skipped`);return;
    }
    const oceanBeat=oceanRoutes[segmentIndex];
    if(oceanBeat){entered('scene-composition',segmentIndex,'context');out[segmentIndex]=directOceanDepthScene(scene,oceanBeat,aspectRatio??'16:9',segmentIndex);applied.push(`scene ${segmentIndex+1}: source-bound ocean depth ${oceanBeat.kind}; actual caption unchanged`);return;}
    if(offlineReview&&hasNativeVisualAlternative(scene)){
      applied.push(`scene ${segmentIndex+1}: native non-VectorForge visual already fulfills this beat; fallback skipped`);return;
    }
    if(offlineReview&&contextRoutes[segmentIndex]){
      entered('scene-composition',segmentIndex,'context');
      const contextual=composeSourceBoundContext(scene,aspectRatio??'16:9',segmentIndex);
      if(contextual){
        const review=reviewOfflineEngineDraft('vector-illustration',scene,contextual,{...offlineReview,previous:allCaptions[segmentIndex-1],next:allCaptions[segmentIndex+1]});
        out[segmentIndex]=review.scene;offlineReviews.push(review.report);
        applied.push(`scene ${segmentIndex+1}: source-bound contextual composition; independent source objects and environmental layers`);
        applied.push(...review.report.corrections.map(c=>`scene ${segmentIndex+1}: vector-forge review — ${c}`));
        return;
      }
      const deferred=deferredVector.get(segmentIndex);
      if(deferred){
        const prior=structuredClone(scene);
        entered('vector-illustration',segmentIndex,'fallback');
        applyVectorForge(scene,deferred,captions?.[segmentIndex]??scene.caption,plan.decisions[segmentIndex],applied,`scene ${segmentIndex+1} (${scene.id})`,aspectRatio,allCaptions,manualCameras[segmentIndex],storyCameraScenes,effectiveDirection?.[segmentIndex],directionSource,true);
        const review=reviewOfflineEngineDraft('vector-illustration',prior,scene,{...offlineReview,previous:allCaptions[segmentIndex-1],next:allCaptions[segmentIndex+1]});
        out[segmentIndex]=review.scene;offlineReviews.push(review.report);return;
      }
    }
    // An independent native object set is not fullBleed by design. If
    // every recognized source subject already has an actual visible primary
    // and its components, do not call VectorForge again just because the
    // background is separate. This is coverage, not an engine quota.
    if(offlineReview&&scene.elements.some(e=>!e.hidden&&(e.semanticVisualObject?.role==='primary'&&e.id.startsWith(scene.id+'-source-contract-')||e.id.startsWith(scene.id+'-source-structure-')&&offlineLayerHasVisibleGeometry(e)))){applied.push('scene '+(segmentIndex+1)+': actual source-role candidate already applied; no duplicate generic illustration');return;}
    if(offlineReview&&hasGroundedNativeIllustration(scene)){
      applied.push(`scene ${segmentIndex+1}: source-qualified independent illustration already fulfills this beat; fallback skipped`);return;
    }
    const hasIllustration = aspectRatio
      ? scene.elements.some(e => !e.hidden && e.fullBleed)
      : scene.elements.some(e =>
        !e.hidden && (e.vectorForge || e.vectorGraphic || e.label.startsWith('Vector Forge /')));
    if (hasIllustration) return;
    const prior=offlineReview?structuredClone(scene):undefined;
    entered('vector-illustration',segmentIndex,'fallback');
    applyVectorForge(scene, {
      id: `seg${segmentIndex}:vector-forge-guarantee`,
      engine: 'vector-forge', operation:'vector-illustration', segmentIndex, role: 'support', priority: 30,
      timing: { startSec: 0, endSec: scene.duration, beatsSec: [] },
      intent: 'designed setting illustration for every built scene',
      payload: { subjects: [] }, constraints: [], dependsOn: [],
      fallback: 'preserve-existing', reason: 'no vector-forge instruction in plan',
      subTasks: [],
    } as PulseEngineInstruction,
    captions?.[segmentIndex] ?? scene.caption,
    plan.decisions[segmentIndex], applied,
    `scene ${segmentIndex + 1} (${scene.id})`, aspectRatio,
    captions ?? scenes.map(s2 => s2.caption), manualCameras[segmentIndex], storyCameraScenes, effectiveDirection?.[segmentIndex], directionSource, Boolean(offlineReview));
    if(prior&&offlineReview){const review=reviewOfflineEngineDraft('vector-illustration',prior,scene,{...offlineReview,previous:allCaptions[segmentIndex-1],next:allCaptions[segmentIndex+1]});out[segmentIndex]=review.scene;offlineReviews.push(review.report);}
  });

  if(offlineReview)out.forEach((scene,i)=>{
    // The hot-air balloon producer includes a little separate aerial
    // patchwork/river illustration. Once detached from the moving object,
    // it would hover in the sky independently of the existing land.
    // It is not a source object unless the narration actually names
    // that location. Hide only this unowned generated collateral;
    // an authored or explicitly named Field remains untouched.
    if(!scene.manualAdded&&!scene.manualFields?.includes('elements')&&
        !/\b(?:fields?|farmlands?|farms?|crops?|meadows?|pastures?|plots?)\b|মাঠ|খেত|চাষের জমি|खेत|मैदान/iu.test(scene.caption)&&
        scene.elements.some(e=>!e.hidden&&e.semanticVisualObject?.role==='primary'&&e.semanticVisualObject.subject==='balloon')){
      const cleared=scene.elements.map(e=>!e.hidden&&!e.semanticVisualObject&&!e.locked&&!e.manualEdit&&!e.manualAdded&&!e.manualFields?.length&&!e.agentEdited&&
        (e.id.startsWith(scene.id+'-pulse-vf-')||e.id.startsWith(scene.id+'-source-contract-'))&&
        e.label==='Vector Forge / Field'&&e.vectorGraphic&&isFixedPulseScenicPart('balloon',{name:'Field',role:'detail'},e.vectorGraphic.paths.map(p=>p.name))
        ?{...e,hidden:true}:e);
      if(cleared.some((e,j)=>e!==scene.elements[j])){scene={...scene,elements:cleared};out[i]=scene;applied.push('scene '+(i+1)+': unrequested detached aerial field collateral hidden; fixed existing stage retained');}
    }
    const laid=applyPulseSourceGraphLayout(scene,sourceContracts[i]);
    if(laid!==scene){out[i]=laid;applied.push('scene '+(i+1)+': source graph corrected an actual contradicted spatial relationship without redrawing native parts');}
    const framed=applyPulseSourceShotFraming(out[i],effectiveDirection[i]?.shot);
    if(framed!==out[i]){out[i]=framed;applied.push(`scene ${i+1}: literal detail insert reframed native object group; no background camera`);}
  });
  // Background never moves (owner 2026-12-24 19:21 IST): no
  // automatic whole-frame camera on any scene — the old ~1/3
  // budget still dragged the background on kept scenes. Every
  // non-manual enabled camera (cast here or left by an older
  // build) is removed; separate object/effect layers carry all
  // movement. A camera she set by hand (manual marker) stays.
  out.forEach((scene, i) => {
    if (scene.cameraMotion?.enabled && !manualCameras[i] && (!offlineReview||(!scene.manualAdded&&!scene.manualFields?.includes('cameraMotion')))) {
      scene.cameraMotion = undefined;
      applied.push(`scene ${i + 1} (${scene.id}): automatic camera removed — background never moves; object/effect layers carry movement`);
    }
  });

  return { scenes: out, plan, report:actualOfflineEngineReport(report,out,applied), applied,dispatchTrace,colorDecisions:chromaDecisions, ...(offlineReview?{offlineReviews}: {}) };
}

/** Compatibility export; one actual PulseCut assembly dispatcher. */
export const applyPulseEngineDecisions=applyPulseOperations;
