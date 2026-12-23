import type { PulseSegmentBrain } from './pulseAdvancedDirector';
import type { PulseSegmentDecision } from './pulseSceneDirector';
import { GEO_BOUNDARIES } from '../data/geoBoundaries';

/** Literal country names in the caption (audit 2026-12-23): the brain's
 * "places" are generic nouns (map/river/home), which GeoMotion rightly
 * rejects as unknown countries — so geography never showed. */
export function countriesInCaption(caption: string): string[] {
  const found: string[] = [];
  for (const [name] of GEO_BOUNDARIES) {
    if (name.length < 4) continue;
    const rx = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (rx.test(caption) && !found.includes(name)) found.push(name);
  }
  return found.slice(0, 8);
}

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
  const countries = countriesInCaption(d.caption);
  // Geography earns a map only with a geographic cue or 2+ countries;
  // a story merely naming one country keeps its illustration.
  const geoCue = /\b(map|country|countries|border|route|journey|travel|across|trade|between)\b|মানচিত্র|देश|नक्शा/iu.test(d.caption);
  const places = countries.length && (geoCue || countries.length >= 2) ? countries : [];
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
