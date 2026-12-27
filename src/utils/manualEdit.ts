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
  // Not identity when the layer is agent-worked: applying the same
  // value herself is still her choice, and it must stop being
  // agent-revisable (the return below clears agentEdited).
  if (unchanged && alreadyMarked && !element.agentEdited) return element;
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
  'fontSize', 'fontFamily', 'fontWeight', 'textCase', 'textAlign', 'letterSpacing', 'lineHeight', 'badgeStyle', 'zIndex',
  // Flip is the same style-tweak class: mirroring a generated
  // object to face the other way must not freeze its stale
  // art/position whole.
  'flipX', 'flipY',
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

/**
 * A copy she makes by hand belongs to the scene she made it in.
 * Duplicating a rescued layer parked on a neighbour (its own line
 * vanished, manualRescuedFrom stamped) used to copy the stamp too,
 * so when the lost line returned BOTH the original and her copy
 * travelled home — the carrier scene lost the copy she had just
 * made there and the returning scene got the sticker twice
 * (probe). The copy is hers in this scene: stamp cleared. The
 * same for duplicating the carrier scene whole — the duplicate
 * is her scene, its layers stay in it. (Duplicating the whole
 * project is different: the stamp still names a lost line inside
 * the copied project, so it rides along there.)
 */
export function duplicateHandLayer(element: CanvasElement, patch: Partial<CanvasElement>): CanvasElement {
  return {
    ...element,
    ...patch,
    manualEdit: true,
    manualAdded: true,
    agentEdited: undefined,
    manualRescuedFrom: undefined,
  };
}

/**
 * Same verdict through the vault door: she saves a rescued layer
 * (parked on a neighbour, manualRescuedFrom stamped) to the asset
 * vault and later adds it to a scene she chose. The template
 * carried the stamp (and agent/manual provenance), so the placed
 * copy went home to the lost line when it returned and left the
 * scene she put it in (probe). A library layer placed by hand
 * belongs where she placed it: provenance cleared, hers whole.
 * Clearing here too covers vault assets saved before the template
 * itself stopped carrying provenance (assetVault.layerToAsset).
 */
export function placeLibraryLayer(
  template: Omit<CanvasElement, 'id' | 'x' | 'y' | 'zIndex'>,
  patch: Partial<CanvasElement>,
): CanvasElement {
  return {
    ...template,
    ...patch,
    manualEdit: true,
    manualAdded: true,
    manualRescuedFrom: undefined,
    manualOrigin: undefined,
    manualFields: undefined,
    agentEdited: undefined,
  } as CanvasElement;
}

/**
 * Copy/paste a layer into another scene (Ctrl+C / Ctrl+V).
 * Duplicate only ever copied inside the same scene, so reusing
 * one object/typography layer in a later scene meant rebuilding
 * it or saving it to the vault first. A pasted copy is hers in
 * the scene she pasted it into — provenance cleared like a
 * vault placement, so a rescued layer's stamp cannot send the
 * paste home when its lost line returns — and it lands usable:
 * unlocked and visible even if the copied layer was locked or
 * hidden, on top (caller sets zIndex/position). Two things a
 * plain spread would break across scenes: a layerLink parent
 * that does not exist in the target scene (dead link; kept only
 * when the parent is really there, e.g. pasting back into the
 * same scene), and scene-relative timing from a longer scene —
 * a delay or clip window past the target scene's cut would make
 * the paste never appear, so timing is pulled inside the target
 * duration, preserving the clip window's length where it fits.
 */
export function pasteHandLayer(
  clipboard: CanvasElement,
  targetElements: readonly CanvasElement[],
  targetDuration: number,
  patch: Partial<CanvasElement>,
): CanvasElement {
  const duration = Number.isFinite(targetDuration) && targetDuration > 0 ? targetDuration : undefined;
  let clipWindow = clipboard.clipWindow;
  if (clipWindow && duration !== undefined) {
    const length = Math.max(0, clipWindow.end - clipWindow.start);
    if (length >= duration) clipWindow = { start: 0, end: duration };
    else {
      const start = Math.min(Math.max(0, clipWindow.start), duration - length);
      clipWindow = { start, end: start + length };
    }
  }
  const parentThere = clipboard.layerLink
    && clipboard.layerLink.parentId !== patch.id
    && targetElements.some(el => el.id === clipboard.layerLink!.parentId);
  return {
    ...clipboard,
    ...patch,
    manualEdit: true,
    manualAdded: true,
    manualRescuedFrom: undefined,
    manualOrigin: undefined,
    manualFields: undefined,
    agentEdited: undefined,
    locked: undefined,
    hidden: undefined,
    layerLink: parentThere ? clipboard.layerLink : undefined,
    delay: duration !== undefined
      ? Math.min(Math.max(0, clipboard.delay || 0), Math.max(0, duration - 0.1))
      : clipboard.delay,
    clipWindow,
  };
}

export function duplicateSceneLayers(elements: readonly CanvasElement[]): CanvasElement[] {
  return elements.map(element => element.manualRescuedFrom
    ? { ...element, manualRescuedFrom: undefined }
    : element);
}

/** Scene-level twin: mark the fields a bulk tool chose for her. */
export function markManualSceneFields(scene: Scene, patch: Partial<Scene>): Scene {
  const keys = Object.keys(patch) as (keyof Scene)[];
  if (!keys.length) return scene;
  const alreadyMarked = keys.every(key => scene.manualFields?.includes(key));
  const unchanged = keys.every(key => JSON.stringify(patch[key]) === JSON.stringify(scene[key]));
  // A field the agent set on her earlier command stays
  // agent-revisable only until she applies her own choice over it
  // (visual-style background, smart/director bridge): leaving the
  // agentFields marker let a later agent command revise HER
  // applied background/transition/duration as if it were still
  // the agent's own work. Her hand scene patch in App already
  // cleared the marker; this shared door did not. Applying the
  // same value is still her choice, so it clears too.
  const agentFields = scene.agentFields?.filter(field => !keys.includes(field as keyof Scene));
  if (unchanged && alreadyMarked && agentFields?.length === scene.agentFields?.length) return scene;
  return {
    ...scene,
    ...patch,
    manualFields: [...new Set([...(scene.manualFields ?? []), ...keys])],
    ...(scene.agentFields ? { agentFields: agentFields?.length ? agentFields : undefined } : {}),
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
      ? { backgroundMusic: patch.backgroundMusic, audioTrackId: patch.audioTrackId !== undefined ? patch.audioTrackId : project.audioTrackId }
      : {}),
  };
}
