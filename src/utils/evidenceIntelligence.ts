import type { PulseSegmentBrain } from './pulseAdvancedDirector';
import type { PulseSegmentDecision } from './pulseSceneDirector';

/** Evidence autonomous intelligence (2026-12-22 sequence).
 * HARD RULE: only numbers/places literally in narration; nothing invented. */
export interface EvidenceSegmentPlan {
  segmentIndex: number;
  kind: 'stat-callout' | 'compare' | 'share' | 'trend' | 'geo-highlight' | 'none';
  literalNumbers: string[];
  literalPlaces: string[];
  axisHonest: boolean;
  highlight: 'max' | 'narrated' | 'none';
  buildOrder: 'narration' | 'ascending' | 'descending';
  reasons: string[];
}
export interface EvidencePlan { version: 1; segments: EvidenceSegmentPlan[]; qc: { checked: number; repairs: string[] } }

export function decideSegmentEvidence(d: PulseSegmentDecision, brain: PulseSegmentBrain | undefined): EvidenceSegmentPlan {
  const numbers = brain?.numbers ?? [];
  const places = brain?.places ?? [];
  const kind: EvidenceSegmentPlan['kind'] =
    places.length && !numbers.length ? 'geo-highlight'
    : numbers.length >= 3 && d.rhetoric === 'comparison' ? 'compare'
    : numbers.length >= 3 ? 'trend'
    : numbers.length >= 1 ? 'stat-callout' : 'none';
  return {
    segmentIndex: d.index, kind,
    literalNumbers: numbers, literalPlaces: places,
    axisHonest: true,
    highlight: numbers.length ? 'narrated' : 'none',
    buildOrder: 'narration',
    reasons: [kind === 'none' ? 'no literal data: nothing invented' : `${kind} from ${numbers.length} literal number(s), ${places.length} place(s)`],
  };
}
export function planAutonomousEvidence(decisions: readonly PulseSegmentDecision[], brainSegments: readonly PulseSegmentBrain[] = []): EvidencePlan {
  const segments = decisions.map(d => decideSegmentEvidence(d, brainSegments[d.index]));
  return { version: 1, segments, qc: { checked: segments.length, repairs: [] } };
}
