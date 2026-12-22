import type { PulseSegmentBrain } from './pulseAdvancedDirector';
import type { PulseSegmentDecision } from './pulseSceneDirector';

/** Asset Vault autonomous intelligence (2026-12-22 sequence).
 * Approved assets only; never substitute an unapproved asset. */
export interface AssetSegmentPlan {
  segmentIndex: number;
  queryTerms: string[];
  requireApproved: true;
  fallback: 'preserve-existing' | 'typography';
  varietyWindow: number;
  reasons: string[];
}
export interface AssetPlan { version: 1; segments: AssetSegmentPlan[]; qc: { checked: number; repairs: string[] } }

export function decideSegmentAsset(d: PulseSegmentDecision, brain: PulseSegmentBrain | undefined): AssetSegmentPlan {
  const terms = [...d.subjects, ...(brain?.places ?? []), ...(brain?.people ?? [])]
    .map(t => t.toLowerCase()).filter((t, i, a) => t && a.indexOf(t) === i).slice(0, 6);
  return {
    segmentIndex: d.index,
    queryTerms: terms,
    requireApproved: true,
    fallback: 'preserve-existing',
    varietyWindow: 3,
    reasons: [terms.length ? `approved-asset search: ${terms.join(', ')}` : 'no concrete subject: approved asset only, else preserve existing'],
  };
}
export function planAutonomousAssets(decisions: readonly PulseSegmentDecision[], brainSegments: readonly PulseSegmentBrain[] = []): AssetPlan {
  const segments = decisions.map(d => decideSegmentAsset(d, brainSegments[d.index]));
  return { version: 1, segments, qc: { checked: segments.length, repairs: [] } };
}
