import type { BackgroundMusicConfig, CanvasElement, Scene, VideoProject } from '../types/studio';

/**
 * Owner verdict 2026-12-24: a choice she explicitly applied must
 * survive Build Scenes regeneration. Bulk tools she opts into
 * (visual style, selected layout fixes, KinoDirector/Smart Bridge
 * direction) and single-field hand actions (lock/hide, layer
 * order, Foley score/clear, stagger timing, Inspector sound/
 * timing/motion settings, Motion Composer keyframes and the
 * Type/Physics/Depth/Particle/Data/Geo motion panels) change only a few
 * fields of a layer/scene, so only those fields are marked
 * manual — the rest of the layer still refreshes with the new
 * direction instead of freezing whole.
 * A layer she already edited by hand whole (manualEdit without
 * manualFields, or manualAdded) is never downgraded to field-level.
 * Patch fields are marked even when the value already matches:
 * applying the style/direction is the choice, and regeneration
 * would otherwise overwrite it. Re-applying the same choice is
 * identity, so repeated direction reports no change.
 */
export function markManualFields(element: CanvasElement, patch: Partial<CanvasElement>): CanvasElement {
  const keys = Object.keys(patch) as (keyof CanvasElement)[];
  if (!keys.length) return element;
  const wholeLayer = element.manualAdded || (element.manualEdit && !element.manualFields?.length);
  const alreadyMarked = wholeLayer || keys.every(key => element.manualFields?.includes(key));
  const unchanged = keys.every(key => JSON.stringify(patch[key]) === JSON.stringify(element[key]));
  if (unchanged && alreadyMarked) return element;
  return {
    ...element,
    ...patch,
    manualEdit: true,
    // Her own applied choice on an agent-worked layer makes it
    // fully hers: the agent may no longer revise it.
    agentEdited: undefined,
    ...(wholeLayer ? {} : {
      manualOrigin: element.manualOrigin ?? `${element.type}|${element.label}`,
      manualFields: [...new Set([...(element.manualFields ?? []), ...keys])],
    }),
  };
}

/**
 * Her hand on a layer. A content patch (move, resize, text, style…)
 * is a whole-layer choice: regeneration carries that layer over
 * whole. But lock/hide, sound, timing and motion settings are not
 * content — locking a generated object against accidental drags,
 * hiding it for now, assigning/clearing its sound in the Inspector,
 * trimming its clip window on the layer timeline, changing its
 * entrance/delay/loop/exit, adding Motion Composer keyframes,
 * setting Type/Physics/Depth/Particle/Data/Geo motion, a layer
 * link, or graphic-motion speed, or tweaking opacity/rotation/
 * colour/font in the Inspector used to freeze the whole stale
 * layer, so the regenerated art/position/words never landed
 * underneath (the Foley score/clear and stagger handlers were
 * already field-level; the Inspector/timeline paths through here
 * were not). Those fields
 * are field-level choices: they survive regeneration, the rest of
 * the layer refreshes. A patch mixing one of them with content is
 * still whole-layer, and a layer she already edited whole is never
 * downgraded (markManualFields keeps it whole).
 */
const FIELD_LEVEL_HAND_FIELDS = new Set<keyof CanvasElement>([
  'locked', 'hidden', 'soundFx', 'clipWindow', 'delay',
  'animation', 'easing', 'animDuration',
  'loopAnimation', 'loopSpeed', 'exitAnimation', 'exitDuration',
  // Motion-engine settings are the same class: how the layer moves,
  // not what it is. Keyframing a generated object or giving it
  // physics/depth/particles must not freeze its stale art whole.
  'motionTracks', 'typeMotion', 'physicsMotion', 'depthMotion',
  'particleForge', 'layerLink', 'dataMotion', 'geoMotion',
  'graphicSpeed', 'graphicFlowSpeed', 'graphicMechanismSpeed',
  'graphicIntensity',
  // Animated-graphic settings panels are the same class again:
  // SceneBuilder parts, Documentary data and the graphic accent
  // colour sit beside DataMotion/GeoMotion in the Inspector, but
  // editing one froze the whole stale graphic — and the motion
  // settings' own Reset patch mixes secondaryColor in, so even
  // resetting graphic speed froze the layer whole.
  'sceneParts', 'documentary', 'secondaryColor',
  // Inspector style tweaks are the same class again: lowering a
  // generated object's opacity, rotating it, recolouring it, or
  // resizing/re-fonting a headline changes how the layer looks,
  // not what it is — but each froze the whole stale layer, so
  // the regenerated art/words/position never landed underneath
  // her tweak. zIndex joins them: bring-forward/send-back was
  // already field-level through its own handler, a direct
  // zIndex patch must not behave differently. Identity/content
  // (text, geometry, icon, accent value, art) stays whole-layer.
  'opacity', 'rotation', 'color', 'bgColor',
  'fontSize', 'fontFamily', 'badgeStyle', 'zIndex',
]);

export function applyHandElementPatch(element: CanvasElement, patch: Partial<CanvasElement>): CanvasElement {
  const keys = Object.keys(patch) as (keyof CanvasElement)[];
  if (keys.length && keys.every(key => FIELD_LEVEL_HAND_FIELDS.has(key)))
    return markManualFields(element, patch);
  return {
    ...element,
    ...patch,
    manualEdit: true,
    agentEdited: undefined,
    manualFields: undefined,
    manualOrigin: element.manualOrigin ?? (element.manualAdded ? undefined : `${element.type}|${element.label}`),
  };
}

/** Scene-level twin: mark the fields a bulk tool chose for her. */
export function markManualSceneFields(scene: Scene, patch: Partial<Scene>): Scene {
  const keys = Object.keys(patch) as (keyof Scene)[];
  if (!keys.length) return scene;
  const alreadyMarked = keys.every(key => scene.manualFields?.includes(key));
  const unchanged = keys.every(key => JSON.stringify(patch[key]) === JSON.stringify(scene[key]));
  if (unchanged && alreadyMarked) return scene;
  return {
    ...scene,
    ...patch,
    manualFields: [...new Set([...(scene.manualFields ?? []), ...keys])],
  };
}

/**
 * Project-level twin of the same verdict: Build Scenes replaces the
 * generated timeline (and the voiceover/music direction that came
 * with it), but it must not reset choices she made by hand at
 * project level — captions switched off came back on, a muted
 * project unmuted itself, on every regeneration. Fresh projects
 * already default to captions on / unmuted, so preserving her
 * toggles changes nothing on a first build; it only stops later
 * builds from undoing her. Caption style, volume, colour grade and
 * audio-master settings ride along untouched for the same reason.
 */
export interface GeneratedProjectPatch {
  scenes: Scene[];
  voiceover?: VideoProject['voiceover'];
  backgroundMusic?: BackgroundMusicConfig;
  audioTrackId?: string | null;
}

export function applyGeneratedProjectCommit(project: VideoProject, patch: GeneratedProjectPatch): VideoProject {
  // Her hand-chosen BGM (manualChoice) outranks any auto music
  // direction riding in a generated patch. directPulseMusic already
  // declines to direct over her choice, but other build paths can
  // still hand this commit an auto bed — the guard belongs here, at
  // the one door every generated commit walks through, so her
  // track/tuning/off survives regardless of which path built it.
  // A patch that is itself her explicit choice still lands.
  const keepHerMusic = Boolean(project.backgroundMusic?.manualChoice)
    && !patch.backgroundMusic?.manualChoice;
  return {
    ...project,
    scenes: patch.scenes,
    ...(patch.voiceover !== undefined ? { voiceover: patch.voiceover } : {}),
    ...(patch.backgroundMusic && !keepHerMusic
      ? { backgroundMusic: patch.backgroundMusic, audioTrackId: patch.audioTrackId ?? project.audioTrackId }
      : {}),
  };
}
