import type { BackgroundMusicConfig, CanvasElement, Scene, VideoProject } from '../types/studio';

/**
 * Owner verdict 2026-12-24: a choice she explicitly applied must
 * survive Build Scenes regeneration. Bulk tools she opts into
 * (visual style, selected layout fixes, KinoDirector/Smart Bridge
 * direction) change only a few fields of a layer/scene, so only
 * those fields are marked manual — the rest of the layer still
 * refreshes with the new direction instead of freezing whole.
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
    ...(wholeLayer ? {} : {
      manualOrigin: element.manualOrigin ?? `${element.type}|${element.label}`,
      manualFields: [...new Set([...(element.manualFields ?? []), ...keys])],
    }),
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
  return {
    ...project,
    scenes: patch.scenes,
    ...(patch.voiceover !== undefined ? { voiceover: patch.voiceover } : {}),
    ...(patch.backgroundMusic
      ? { backgroundMusic: patch.backgroundMusic, audioTrackId: patch.audioTrackId ?? project.audioTrackId }
      : {}),
  };
}
