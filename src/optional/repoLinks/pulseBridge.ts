import type { Scene } from '../../types/studio';
import { applyCameraTransitionPlan } from './applyPlan';
import { qualityGateSummary } from './qualityGate';

/**
 * Engine bridge (owner 2026-12-23: "Integrate them with PulseCut
 * and with other engine. But do not change PulseCut previous
 * logic.").
 *
 * PulseCut, the script builder and the caption/song engine keep
 * building scenes exactly as before — none of their files import
 * this module. The editor passes their finished scenes through
 * here on the way into the timeline, and the repo tools only
 * fill the gaps those engines left:
 *
 * - camera motion only where the engine set none;
 * - an earned transition only where a later scene still has a
 *   reasonless hard cut (an engine-chosen transition, source or
 *   reason is never overwritten);
 * - layer cue stagger only where every visible unlocked layer
 *   still starts at 0 (engine-set timing is never overwritten);
 * - a layer starting at/after the scene end is pulled back, and
 *   an out-of-range transition duration is clamped.
 *
 * Captions, durations (voiceover sync), layer content and scene
 * order are never touched. Pure: originals are not mutated.
 */
export interface EngineBridgeResult {
  scenes: Scene[];
  /** Quality-gate summary of the bridged scenes, for the toast. */
  quality: string;
  /** How many scenes the repo tools actually filled a gap in. */
  enhanced: number;
}

export function enhanceGeneratedScenes(scenes: Scene[]): EngineBridgeResult {
  const planned = applyCameraTransitionPlan(scenes);
  let enhanced = 0;
  const bridged = scenes.map((scene, i) => {
    const plan = planned[i];
    const next: Scene = { ...scene, elements: scene.elements };
    let changed = false;

    if (!scene.cameraMotion && plan.cameraMotion) {
      next.cameraMotion = plan.cameraMotion;
      changed = true;
    }

    const engineChoseTransition = Boolean(scene.transitionSource || scene.transitionReason);
    if (i > 0 && !engineChoseTransition && scene.transition === 'cut') {
      next.transition = plan.transition;
      next.transitionDuration = plan.transitionDuration;
      next.transitionSource = 'smart';
      next.transitionReason = plan.transitionReason;
      changed = true;
    } else if (
      scene.transitionDuration !== undefined &&
      (scene.transitionDuration < 0.2 || scene.transitionDuration > 1.5)
    ) {
      next.transitionDuration = Math.min(1.5, Math.max(0.2, scene.transitionDuration));
      changed = true;
    }

    const movable = scene.elements.filter(e => !e.hidden && !e.locked);
    const untimed = movable.length > 1 && movable.every(e => !(e.delay > 0));
    next.elements = scene.elements.map(element => {
      const plannedDelay = plan.elements.find(e => e.id === element.id)?.delay;
      if (untimed && !element.hidden && !element.locked && plannedDelay !== undefined) {
        if (plannedDelay !== element.delay) changed = true;
        return { ...element, delay: plannedDelay };
      }
      if (!element.hidden && (element.delay || 0) >= scene.duration) {
        changed = true;
        return { ...element, delay: Math.max(0, +(scene.duration - 0.8).toFixed(3)) };
      }
      return element;
    });

    if (changed) enhanced += 1;
    return next;
  });
  return { scenes: bridged, quality: qualityGateSummary(bridged), enhanced };
}
