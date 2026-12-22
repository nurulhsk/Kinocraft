import type { PulseSegmentBrain } from './pulseAdvancedDirector';
import type { PulseSegmentDecision } from './pulseSceneDirector';

/** Scene Template autonomous intelligence (2026-12-22 sequence).
 * Flat setting support, never a second subject, no text in art. */
export interface SceneTemplateSegmentPlan {
  segmentIndex: number;
  template: string;
  partBudget: number;
  layers: ('background' | 'midground' | 'foreground')[];
  accentBeatsSec: number[];
  density: number; // 0..1
  reasons: string[];
}
export interface SceneTemplatePlan { version: 1; segments: SceneTemplateSegmentPlan[]; qc: { checked: number; repairs: string[] } }
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const r2 = (v: number) => Math.round(v * 100) / 100;

export function decideSegmentTemplate(d: PulseSegmentDecision, brain: PulseSegmentBrain | undefined): SceneTemplateSegmentPlan {
  const energy = clamp(brain?.energy ?? 0.4, 0, 1);
  const density = r2(clamp(0.3 + energy * 0.5, 0.2, 0.85));
  return {
    segmentIndex: d.index,
    template: String(d.template),
    partBudget: Math.round(clamp(4 + density * 8, 3, 12)),
    layers: ['background', 'midground', 'foreground'],
    accentBeatsSec: d.timing.visualBeatsSec.slice(0, 3).map(r2),
    density,
    reasons: [`template ${String(d.template)} setting support, density ${density}`],
  };
}
export function planAutonomousSceneTemplate(decisions: readonly PulseSegmentDecision[], brainSegments: readonly PulseSegmentBrain[] = []): SceneTemplatePlan {
  const segments = decisions.map(d => decideSegmentTemplate(d, brainSegments[d.index]));
  const repairs: string[] = [];
  for (let i = 2; i < segments.length; i++) {
    if (segments[i].template === segments[i - 1].template && segments[i].template === segments[i - 2].template) {
      segments[i].density = r2(clamp(segments[i].density - 0.15, 0.2, 0.85));
      repairs.push(`segment ${i}: same template 3x, density varied`);
    }
  }
  return { version: 1, segments, qc: { checked: segments.length, repairs } };
}
