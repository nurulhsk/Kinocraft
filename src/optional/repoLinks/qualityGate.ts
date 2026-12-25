import type { Scene } from '../../types/studio';
import { layerRenderability } from '../../utils/layerRenderability';

/**
 * Quality gate (owner 2026-12-23, "আরো এগিয়ে নাও"): check every
 * editor scene before export and name the problem scene by scene,
 * instead of finding it in the rendered video. Ideas: OpenMontage
 * quality gates + oh-my-openagent verify-and-retry (ideas only).
 * Read-only — it reports, it never changes a scene, and PulseCut
 * scene building is never involved.
 */
export interface SceneQuality {
  scene: number;
  ok: boolean;
  issues: string[];
}

export function sceneQualityGate(scenes: Scene[]): SceneQuality[] {
  return scenes.map((scene, i) => {
    const issues: string[] = [];
    if (!scene.caption?.trim()) issues.push('caption is empty');
    if (!(scene.duration >= 1 && scene.duration <= 12))
      issues.push(`duration ${scene.duration}s is outside 1-12s`);
    const results = scene.elements.map(e => ({e, ...layerRenderability(e, scene.duration)}));
    if (!results.some(r => r.possible))
      issues.push('no potentially visible layer — scene would render empty');
    for (const r of results)
      for (const issue of r.issues)
        issues.push(`layer "${r.e.label}" ${issue}`);
    const td = scene.transitionDuration;
    // Hard cuts have no bridge duration. Zero is valid; a reason is
    // helpful editorial metadata, never a rendering requirement.
    if (td !== undefined && (!Number.isFinite(td)
      || (scene.transition !== 'cut' && (td < 0.2 || td > 1.5))))
      issues.push(`transition duration ${td}s is invalid`);
    return { scene: i + 1, ok: issues.length === 0, issues };
  });
}

export function qualityGateSummary(scenes: Scene[]): string {
  if (!scenes.length) return 'No scenes yet — build scenes first, then check.';
  const results = sceneQualityGate(scenes);
  const bad = results.filter(r => !r.ok);
  if (!bad.length) return `Quality gate PASS — all ${scenes.length} scenes ready.`;
  return [
    `Quality gate: ${bad.length} of ${scenes.length} scenes need attention.`,
    ...bad.flatMap(r => r.issues.map(issue => `Scene ${r.scene}: ${issue}`)),
  ].join('\n');
}

/**
 * Safe auto-fix for the issues the gate can repair without inventing
 * content: a layer starting after its scene ends is pulled back
 * inside, an out-of-range transition duration is clamped, and a
 * hard cut remains a hard cut. Empty captions and
 * empty scenes are NOT invented over — they stay reported for the
 * owner. Pure: new scene objects, originals untouched, undoable
 * through the editor's normal project update.
 */
export function fixQualityIssues(scenes: Scene[]): Scene[] {
  return scenes.map((scene, i) => {
    if (scene.manualAdded) return scene;
    // Her hand choices are not issues to fix: a duration or
    // transition she set herself, and a layer she timed by hand,
    // stay exactly as she left them (owner verdict 2026-12-24 —
    // regeneration/tools must not undo her manual edits). The
    // gate still reports them; the fix simply does not touch them.
    const handScene = new Set(scene.manualFields ?? []);
    const duration = handScene.has('duration')
      ? scene.duration
      : Math.min(12, Math.max(1, scene.duration || 1));
    const elements = scene.elements.map(e => {
      if (e.hidden || e.locked || e.animation === 'none' || e.manualAdded) return e;
      if (e.manualEdit && (!e.manualFields?.length || e.manualFields.includes('delay'))) return e;
      const w = e.clipWindow ?? {start: 0, end: duration};
      if (![w.start, w.end].every(Number.isFinite) || w.start < 0
          || w.end <= w.start || w.end > duration + .001) return e;
      const clipDuration = Math.min(duration, w.end) - w.start;
      if (Number.isFinite(e.delay) && e.delay >= 0 && e.delay < clipDuration) return e;
      return { ...e, delay: +Math.max(0, clipDuration - 0.8).toFixed(3) };
    });
    const td = scene.transitionDuration;
    const transitionDuration = td === undefined || handScene.has('transitionDuration') || scene.transitionSource === 'manual'
      ? td : scene.transition === 'cut' ? (Number.isFinite(td) ? td : 0)
        : Number.isFinite(td) ? Math.min(1.5, Math.max(0.2, td)) : 0.55;
    const hardCut = i > 0 && scene.transition === 'cut' && !scene.transitionReason
      && scene.transitionSource !== 'manual' && !handScene.has('transition');
    return {
      ...scene,
      duration,
      elements,
      transitionDuration,
      ...(hardCut
        ? { transitionSource: 'smart' as const,
            transitionReason: 'clean cut (owner: no dissolve/blur)' }
        : {}),
    };
  });
}
