import type { Scene } from '../../types/studio';
import type { CameraMotion } from '../../utils/cameraMotion';
import { cameraPresetFor } from './repoCapabilities';
import { cueTransitionPlan } from './cuePlan';

/**
 * Apply step (owner 2026-12-23, "আরো এগিয়ে নাও"): the repo-tool
 * camera + transition plan stops being only a downloaded file and
 * is applied to the editor's own scenes — camera motion per scene
 * and the transition into each scene. Pure: returns new scene
 * objects, elements/captions/durations are untouched, and PulseCut
 * scene building is never involved. The editor applies the result
 * through its normal project update, so undo still works.
 */
function cameraFor(caption: string): CameraMotion {
  const preset = cameraPresetFor(caption);
  const base = { easing: 'smooth' as const, start: 0, end: 85 };
  switch (preset.id) {
    case 'slow-push':
      return { ...base, enabled: true, from: { x: 50, y: 50, zoom: 1 }, to: { x: 50, y: 50, zoom: 1.18 } };
    case 'pull-back':
      return { ...base, enabled: true, from: { x: 50, y: 50, zoom: 1.18 }, to: { x: 50, y: 50, zoom: 1 } };
    case 'descent-slide':
      return { ...base, enabled: true, from: { x: 50, y: 42, zoom: 1.08 }, to: { x: 50, y: 58, zoom: 1.08 } };
    case 'lateral-drift':
      return { ...base, enabled: true, from: { x: 42, y: 50, zoom: 1.08 }, to: { x: 58, y: 50, zoom: 1.08 } };
    default: // locked-hold: statement/number lands, camera stays
      return { ...base, enabled: false, from: { x: 50, y: 50, zoom: 1 }, to: { x: 50, y: 50, zoom: 1 } };
  }
}

export function applyCameraTransitionPlan(scenes: Scene[]): Scene[] {
  const plan = cueTransitionPlan(scenes);
  return scenes.map((scene, i) => {
    const transitionIn = plan[i]?.transitionIn;
    return {
      ...scene,
      cameraMotion: cameraFor(scene.caption),
      ...(transitionIn
        ? {
            transition: transitionIn.transition,
            transitionDuration: transitionIn.duration,
            transitionSource: 'smart' as const,
            transitionReason: `repo-tools: ${transitionIn.id} — ${transitionIn.reason}`,
          }
        : {}),
    };
  });
}
