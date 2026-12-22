import type { PulseSegmentBrain } from './pulseAdvancedDirector';
import type { PulseSegmentDecision } from './pulseSceneDirector';

/** Documentary Studio autonomous intelligence (2026-12-22 sequence).
 * Chapter/lower-third/editorial framing from literal narration only;
 * never invent facts, names, dates or sources. */
export interface DocumentarySegmentPlan {
  segmentIndex: number;
  treatment: 'chapter-card' | 'lower-third' | 'document-reveal' | 'quote-card' | 'editorial-frame' | 'none';
  chapterTitle: string | null;
  revealPacingSec: number;
  highlightLine: number;
  reasons: string[];
}
export interface DocumentaryPlan { version: 1; segments: DocumentarySegmentPlan[]; qc: { checked: number; repairs: string[] } }

export function decideSegmentDocumentary(d: PulseSegmentDecision, brain: PulseSegmentBrain | undefined): DocumentarySegmentPlan {
  const quoted = /["“”«»]/.test(d.caption);
  const treatment: DocumentarySegmentPlan['treatment'] =
    d.chapter && d.index > 0 ? 'chapter-card'
    : quoted ? 'quote-card'
    : d.mode === 'data-visual' ? 'editorial-frame'
    : brain?.people.length ? 'lower-third'
    : d.topicShift ? 'document-reveal' : 'none';
  return {
    segmentIndex: d.index, treatment,
    chapterTitle: treatment === 'chapter-card' ? (d.chapter ?? null) : null,
    revealPacingSec: Math.round(Math.max(1.2, Math.min(4, d.timing.durationSec * 0.6)) * 10) / 10,
    highlightLine: brain?.emphasis.length ? 0 : -1,
    reasons: [treatment === 'none' ? 'no documentary treatment cued' : `${treatment} from literal narration cues`],
  };
}
export function planAutonomousDocumentary(decisions: readonly PulseSegmentDecision[], brainSegments: readonly PulseSegmentBrain[] = []): DocumentaryPlan {
  const segments = decisions.map(d => decideSegmentDocumentary(d, brainSegments[d.index]));
  return { version: 1, segments, qc: { checked: segments.length, repairs: [] } };
}
