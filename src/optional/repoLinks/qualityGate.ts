import type { Scene } from '../../types/studio';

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
    const visible = scene.elements.filter(e => !e.hidden);
    if (!visible.length) issues.push('no visible layer — scene would render empty');
    for (const e of visible) {
      if ((e.delay || 0) >= scene.duration)
        issues.push(`layer "${e.label}" starts at ${e.delay}s, after the scene ends`);
      if (e.clipWindow && e.clipWindow.end <= e.clipWindow.start)
        issues.push(`layer "${e.label}" has an empty clip window`);
    }
    const td = scene.transitionDuration;
    if (td !== undefined && (td < 0.2 || td > 1.5))
      issues.push(`transition duration ${td}s is outside 0.2-1.5s`);
    if (i > 0 && scene.transition === 'cut' && !scene.transitionReason)
      issues.push('hard cut with no reason — check it is intended');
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
