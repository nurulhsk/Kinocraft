import type { Scene } from '../../types/studio';
import type { CameraMotion } from '../../utils/cameraMotion';
import { cameraPresetFor } from './repoCapabilities';
import { cueTransitionPlan, sceneCues } from './cuePlan';

/**
 * Apply step (owner 2026-12-23, "আরো এগিয়ে নাও"): the repo-tool
 * camera + transition plan stops being only a downloaded file and
 * is applied to the editor's own scenes — camera motion per scene
 * and the transition into each scene, plus layer cue timing:
 * visible unlocked layers enter staggered on the scene cues
 * (headline, subject, detail, then even steps), respecting each
 * layer's clip window. Pure: returns new scene objects,
 * captions/durations/layer content are untouched, and PulseCut
 * scene building is never involved. The editor applies the result
 * through its normal project update, so undo still works.
 */
function cameraFor(caption: string): CameraMotion {
  const preset = cameraPresetFor(caption);
  const base = { easing: 'smooth' as const, start: 0, end: 85 };
  switch (preset.id) {
    case 'slow-push':
      return { ...base, enabled: true, from: { x: 50, y: 50, zoom: 1 }, to: { x: 50, y: 50, zoom: 1.06 } };
    case 'pull-back':
      return { ...base, enabled: true, from: { x: 50, y: 50, zoom: 1.06 }, to: { x: 50, y: 50, zoom: 1 } };
    case 'descent-slide':
      return { ...base, enabled: true, from: { x: 50, y: 47, zoom: 1.03 }, to: { x: 50, y: 53, zoom: 1.03 } };
    case 'lateral-drift': // no sideways moving filler; gentle push only
      return { ...base, enabled: true, from: { x: 50, y: 50, zoom: 1 }, to: { x: 50, y: 50, zoom: 1.04 } };
    default: // locked-hold: statement/number lands, camera stays
      return { ...base, enabled: false, from: { x: 50, y: 50, zoom: 1 }, to: { x: 50, y: 50, zoom: 1 } };
  }
}

function layerCueDelays(scene: Scene): Map<string, number> {
  const cues = sceneCues(scene);
  const cueAt = (name: string) => cues.find(c => c.name === name)?.atSec ?? 0;
  const anchors = [cueAt('headline'), cueAt('subject'), cueAt('detail')];
  const candidates = scene.elements
    .filter(e => !e.hidden && !e.locked)
    .sort((a, b) => (a.delay || 0) - (b.delay || 0) || a.zIndex - b.zIndex);
  const delays = new Map<string, number>();
  candidates.forEach((element, i) => {
    const anchor = i < anchors.length ? anchors[i] : anchors[anchors.length - 1] + 0.35 * (i - anchors.length + 1);
    const windowStart = element.clipWindow?.start ?? 0;
    const windowEnd = element.clipWindow?.end ?? scene.duration;
    const latest = Math.max(windowStart, Math.min(scene.duration - 0.8, windowEnd - 0.3));
    delays.set(element.id, +Math.min(Math.max(anchor, windowStart), latest).toFixed(3));
  });
  return delays;
}

export function applyCameraTransitionPlan(scenes: Scene[]): Scene[] {
  const plan = cueTransitionPlan(scenes);
  return scenes.map((scene, i) => {
    const transitionIn = plan[i]?.transitionIn;
    const delays = layerCueDelays(scene);
    return {
      ...scene,
      elements: scene.elements.map(e => delays.has(e.id) ? { ...e, delay: delays.get(e.id)! } : e),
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
