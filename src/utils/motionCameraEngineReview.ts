import type { CanvasElement, EntranceAnimation, MotionEasing, Scene } from '../types/studio';
import { cameraAtTime, type CameraMotion } from './cameraMotion';
import type { EngineReviewRequest, EngineReviewReply } from './engineLocalReviewProtocol';

export type MotionCameraReviewEngine = 'motion-forge' | 'camera-motion';

/** Ownership is supplied by the execution coordinator, not by the model or
 * inferred from a name/prefix. An existing authored layer/camera is never
 * granted ownership simply because it happens to be visible. */
export interface MotionCameraReviewOwnership {
  motionLayerIds: readonly string[];
  generatedCamera: boolean;
  generatedDepthLayerIds?: readonly string[];
}
export interface MotionCameraReviewResult {
  scene: Scene;
  applied: boolean;
  reason: string;
}

const ANIMATIONS: readonly EntranceAnimation[] = [
  'none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right',
  'pop', 'zoom-in', 'rotate-in', 'bounce-in', 'typewriter', 'blur-in',
];
const EASINGS: readonly MotionEasing[] = [
  'ease-out', 'ease-in', 'ease-in-out', 'elastic', 'bounce', 'spring', 'linear',
];
const CAMERA_EASINGS: readonly CameraMotion['easing'][] = ['linear', 'smooth', 'ease-in', 'ease-out'];
const MAX_REVIEW_LAYERS = 8;
const MIN_ENTRANCE = 0.18; // the native preview/export entrance evaluator's floor
const MAX_ENTRANCE = 2.5;
const EPSILON = 1e-8;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function only(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key));
}
function finite(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}
function member<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}
function span(scene: Scene, el: CanvasElement): number | undefined {
  if (!finite(scene.duration, MIN_ENTRANCE, Number.MAX_SAFE_INTEGER)) return;
  const window = el.clipWindow;
  if (!window) return scene.duration;
  if (!finite(window.start, 0, scene.duration) || !finite(window.end, 0, scene.duration)
    || window.end - window.start < MIN_ENTRANCE) return;
  return window.end - window.start;
}
function motionLayers(scene: Scene, ownership: MotionCameraReviewOwnership): CanvasElement[] {
  const owned = new Set(ownership.motionLayerIds);
  return scene.elements.filter(el => owned.has(el.id) && !el.hidden && !el.locked
    && finite(el.opacity, EPSILON, 1) && span(scene, el) !== undefined
    // An independent entrance adjustment must not conflict with authored
    // motion tracks, linked transforms, kinetic type or physics motion.
    && !Object.values(el.motionTracks ?? {}).some(keys => (keys?.length ?? 0) > 0)
    && !el.layerLink && !el.physicsMotion && !el.typeMotion)
    .slice(0, MAX_REVIEW_LAYERS);
}
function textIdentity(value: string): string {
  // Local fingerprint for stale review detection; no media or URL is included.
  let h=2166136261;
  for(let i=0;i<value.length;i++)h=Math.imul(h^value.charCodeAt(i),16777619);
  return `${value.length}:${h>>>0}`;
}
function motionContext(scene: Scene, layers: readonly CanvasElement[]) {
  return {
    caption: scene.caption.slice(0, 600), captionIdentity:textIdentity(scene.caption), durationSec: scene.duration,
    captionWindow: scene.captionWindow ?? null,
    layers: layers.map(el => ({
      layerId: el.id, label: el.label.slice(0, 100), textIdentity:textIdentity(el.text??''), type: el.type,
      clipWindow: el.clipWindow ?? null, spanSec: span(scene, el),
      x: el.x, y: el.y, width: el.width, height: el.height,
      animation: el.animation, easing: el.easing ?? 'ease-out',
      animDuration: el.animDuration ?? 0.55, delay: el.delay,
      opacity: el.opacity, loopAnimation: el.loopAnimation ?? 'none',
      exitAnimation: el.exitAnimation ?? 'none',
    })),
  };
}
function cameraIsValid(camera: CameraMotion | undefined): camera is CameraMotion {
  if (!camera?.enabled || !member(camera.easing, CAMERA_EASINGS) ||
      !finite(camera.start, 0, 99) || !finite(camera.end, 1, 100) ||
      camera.end <= camera.start || !camera.from || !camera.to) return false;
  return [camera.from, camera.to].every(p =>
    finite(p.x, 0, 100) && finite(p.y, 0, 100) && finite(p.zoom, 1, 4));
}
/** Same directional classification as the upstream automatic camera budget. */
function direction(camera: CameraMotion): string {
  const dx = camera.to.x - camera.from.x, dy = camera.to.y - camera.from.y;
  const dz = camera.to.zoom - camera.from.zoom;
  return Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) >= 4 ? (dy > 0 ? 'slide-down' : 'slide-up')
    : Math.abs(dx) >= 4 ? (dx > 0 ? 'slide-right' : 'slide-left')
    : dz >= 0 ? 'zoom-in' : 'zoom-out';
}
function magnitude(camera: CameraMotion): number {
  return Math.abs(camera.to.zoom - camera.from.zoom)
    + (Math.abs(camera.to.x - camera.from.x) + Math.abs(camera.to.y - camera.from.y)) / 100;
}
function depthLayers(scene: Scene, ownership: MotionCameraReviewOwnership): CanvasElement[] {
  const owned = new Set(ownership.generatedDepthLayerIds ?? []);
  return scene.elements.filter(el => owned.has(el.id) && !el.locked && !el.hidden
    && el.depthMotion && finite(el.depthMotion.factor, 0, 2));
}
function cameraContext(scene: Scene, camera: CameraMotion, depth: readonly CanvasElement[]) {
  return {
    caption: scene.caption.slice(0, 600), captionIdentity:textIdentity(scene.caption), durationSec: scene.duration,
    captionWindow: scene.captionWindow ?? null,
    camera: structuredClone(camera), move: direction(camera),
    sampledPose: [0, 0.5, 1].map(t => cameraAtTime(camera, scene.duration * t, scene.duration)),
    generatedDepth: depth.map(el => ({layerId: el.id, label: el.label.slice(0, 100), factor: el.depthMotion!.factor})),
  };
}

/** Called only *after* the selected engine has produced real editable state.
 * Returned context contains no media URLs, binary content, or executable
 * instructions. A model may propose a small typed correction or keep. */
export function prepareMotionCameraReview(
  scene: Scene, engine: MotionCameraReviewEngine, requestId: string, ownership: MotionCameraReviewOwnership,
): EngineReviewRequest | null {
  if (!scene.id || !requestId || !finite(scene.duration, EPSILON, Number.MAX_SAFE_INTEGER)
    || new Set(scene.elements.map(el=>el.id)).size!==scene.elements.length) return null;
  if (engine === 'motion-forge') {
    const layers = motionLayers(scene, ownership);
    if (!layers.length) return null;
    return {
      engine, requestId, sceneId: scene.id, context: motionContext(scene, layers),
      allowedActions: {
        keep: {action: 'keep'},
        adjust: {action: 'adjust', actions: [{
          layerId: 'one eligible layerId',
          animation: 'optional supported entrance',
          easing: 'optional supported easing',
          animDuration: 'optional seconds, 0.18 to min(2.5, clip span)',
          delay: 'optional clip-relative seconds; delay + duration must fit clip span',
        }]},
        animations: ANIMATIONS, easings: EASINGS,
        eligibleLayerIds: layers.map(el => el.id), maximumActions: layers.length,
        rule: 'No new layers, timing windows, geometry, source assets, keyframes, or manual motion changes. Typewriter is valid only for text.',
      },
    };
  }
  const camera = scene.cameraMotion;
  // Never spend new whole-video budget. Only a camera the native engine
  // already selected and retained can be corrected.
  if (!ownership.generatedCamera || !cameraIsValid(camera) || magnitude(camera) <= 0.01) return null;
  const depth = depthLayers(scene, ownership);
  return {
    engine, requestId, sceneId: scene.id, context: cameraContext(scene, camera, depth),
    allowedActions: {
      keep: {action: 'keep'}, disable: {action: 'disable'},
      adjust: {action: 'adjust', strength: 'optional 0.25 to 1, never increase existing motion',
        easing: 'optional camera easing', depthStrength: 'optional 0 to 1, reduces owned parallax towards normal depth'},
      easings: CAMERA_EASINGS,
      rule: 'Do not enable a camera, change move direction, widen its time window, increase movement, or touch manually authored depth.',
    },
  };
}

function rejected(scene: Scene, reason: string): MotionCameraReviewResult {
  return {scene, applied: false, reason};
}

/** Atomically apply a validated model reply. A changed request snapshot,
 * unknown action/field, non-finite number, ineligible layer or failed
 * constraint preserves the original Scene object and all its contents. */
export function applyMotionCameraReview(
  scene: Scene, request: EngineReviewRequest, reply: EngineReviewReply,
  ownership: MotionCameraReviewOwnership,
): MotionCameraReviewResult {
  if ((request.engine !== 'motion-forge' && request.engine !== 'camera-motion')
    || request.sceneId !== scene.id || reply.sceneId !== request.sceneId
    || reply.engine !== request.engine || reply.requestId !== request.requestId)
    return rejected(scene, 'Review identity mismatch.');
  const current = prepareMotionCameraReview(scene, request.engine, request.requestId, ownership);
  if (!current || JSON.stringify(current.context) !== JSON.stringify(request.context)
    || JSON.stringify(current.allowedActions) !== JSON.stringify(request.allowedActions))
    return rejected(scene, 'Review is stale or no longer owns editable output.');
  const correction = reply.correction;
  if (!record(correction)) return rejected(scene, 'Invalid model correction.');
  if (correction.action === 'keep' && only(correction, ['action']))
    return rejected(scene, 'Model kept the native engine result.');

  if (request.engine === 'motion-forge') {
    if (correction.action !== 'adjust' || !only(correction, ['action', 'actions'])
      || !Array.isArray(correction.actions) || !correction.actions.length
      || correction.actions.length > MAX_REVIEW_LAYERS)
      return rejected(scene, 'Invalid motion correction shape.');
    const eligible = new Map(motionLayers(scene, ownership).map(el => [el.id, el]));
    const changes = new Map<string, Pick<CanvasElement, 'animation' | 'easing' | 'animDuration' | 'delay'>>();
    for (const action of correction.actions) {
      if (!record(action) || !only(action, ['layerId','animation','easing','animDuration','delay'])
        || typeof action.layerId !== 'string' || changes.has(action.layerId)
        || Object.keys(action).length < 2) return rejected(scene, 'Invalid or duplicate motion action.');
      const layer = eligible.get(action.layerId);
      if (!layer) return rejected(scene, 'Motion layer is not owned or editable.');
      const length = span(scene, layer)!;
      const animation = action.animation ?? layer.animation;
      const easing = action.easing ?? layer.easing ?? 'ease-out';
      const duration = action.animDuration ?? layer.animDuration ?? 0.55;
      const delay = action.delay ?? layer.delay;
      if (('animation' in action && !member(action.animation, ANIMATIONS))
        || ('easing' in action && !member(action.easing, EASINGS))
        || ('animDuration' in action && !finite(action.animDuration, MIN_ENTRANCE, Math.min(MAX_ENTRANCE, length)))
        || ('delay' in action && !finite(action.delay, 0, length))
        || !member(animation, ANIMATIONS) || !member(easing, EASINGS)
        || !finite(duration, MIN_ENTRANCE, Math.min(MAX_ENTRANCE, length)) || !finite(delay, 0, length)
        || delay + duration > length + EPSILON
        || (animation === 'typewriter' && !['heading','body','callout','step-badge'].includes(layer.type)))
        return rejected(scene, 'Motion action is outside the supported timing or type constraints.');
      changes.set(layer.id, {animation, easing, animDuration: duration, delay});
    }
    const changed = [...changes].filter(([id, change]) => {
      const el = eligible.get(id)!;
      return el.animation !== change.animation || (el.easing ?? 'ease-out') !== change.easing
        || (el.animDuration ?? 0.55) !== change.animDuration || el.delay !== change.delay;
    });
    if (!changed.length) return rejected(scene, 'No motion change was needed.');
    const accepted = new Map(changed);
    return {
      scene: {...scene, elements: scene.elements.map(el => accepted.has(el.id) ? {...el, ...accepted.get(el.id)!} : el)},
      applied: true, reason: `Updated ${accepted.size} owned native entrance motion layer(s).`,
    };
  }

  const camera = scene.cameraMotion!;
  const depth = new Set(depthLayers(scene, ownership).map(el => el.id));
  if (correction.action === 'disable' && only(correction, ['action'])) {
    return {
      scene: {...scene, cameraMotion: undefined,
        elements: scene.elements.map(el => depth.has(el.id) ? {...el, depthMotion: undefined} : el)},
      applied: true, reason: 'Locked the selected generated camera; removed only its owned parallax.',
    };
  }
  if (correction.action !== 'adjust' || !only(correction, ['action','strength','easing','depthStrength'])
    || Object.keys(correction).length < 2
    || ('strength' in correction && !finite(correction.strength, 0.25, 1))
    || ('easing' in correction && !member(correction.easing, CAMERA_EASINGS))
    || ('depthStrength' in correction && !finite(correction.depthStrength, 0, 1)))
    return rejected(scene, 'Invalid camera correction shape or bounds.');
  const strength = (correction.strength ?? 1) as number;
  const easing = (correction.easing ?? camera.easing) as CameraMotion['easing'];
  const depthStrength = (correction.depthStrength ?? 1) as number;
  const next: CameraMotion = {
    ...camera, from: {...camera.from}, to: {
      x: camera.from.x + (camera.to.x - camera.from.x) * strength,
      y: camera.from.y + (camera.to.y - camera.from.y) * strength,
      zoom: camera.from.zoom + (camera.to.zoom - camera.from.zoom) * strength,
    }, easing,
  };
  if (!cameraIsValid(next) || direction(next) !== direction(camera)
    || magnitude(next) > magnitude(camera) + EPSILON)
    return rejected(scene, 'Camera correction would change the reserved move or increase the budget.');
  const changedCamera = strength !== 1 || easing !== camera.easing;
  const changedDepth = depthStrength !== 1 && [...depth].some(id => scene.elements.find(el=>el.id===id)?.depthMotion?.factor !== 1);
  if (!changedCamera && !changedDepth) return rejected(scene, 'No camera change was needed.');
  return {
    scene: {...scene, cameraMotion: changedCamera ? next : camera,
      elements: changedDepth ? scene.elements.map(el => depth.has(el.id)
        ? {...el,depthMotion:{factor:1+(el.depthMotion!.factor-1)*depthStrength}} : el) : scene.elements},
    applied: true, reason: 'Refined the owned native camera/parallax without spending additional camera budget.',
  };
}
