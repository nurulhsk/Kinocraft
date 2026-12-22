import type { PulseSegmentBrain } from './pulseAdvancedDirector';
import type { PulseSegmentDecision } from './pulseSceneDirector';

/** Caption Studio autonomous intelligence (2026-12-22 sequence).
 * Narration/Whisper timing is NEVER changed; captions are chunked,
 * emphasised and styled inside the fixed window. Bengali Whisper
 * remains skipped per owner; no larger model. Manual caption style
 * always wins downstream. */
export interface CaptionSegmentPlan {
  segmentIndex: number;
  style: 'word-pop' | 'line-hold' | 'number-pop' | 'quiet' | 'karaoke';
  maxCharsPerLine: number;
  maxLines: number;
  chunks: number;
  charsPerSecond: number;
  emphasisWords: string[];
  fontScale: number;
  placement: 'bottom-safe' | 'lower-third' | 'top-safe';
  outlineStrength: number; // 0..1
  reasons: string[];
}
export interface CaptionPlan { version: 1; segments: CaptionSegmentPlan[]; qc: { checked: number; repairs: string[] } }
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const r2 = (v: number) => Math.round(v * 100) / 100;

export function decideSegmentCaption(d: PulseSegmentDecision, brain: PulseSegmentBrain | undefined): CaptionSegmentPlan {
  const reasons: string[] = [];
  const text = d.caption.trim();
  const chars = [...text].length;
  const dur = Math.max(0.1, d.timing.durationSec);
  const cps = chars / dur;
  const energy = clamp(brain?.energy ?? 0.4, 0, 1);
  const style: CaptionSegmentPlan['style'] =
    brain?.numbers.length ? 'number-pop'
    : brain?.captionEmphasis === 'quiet' || d.tone === 'loss' ? 'quiet'
    : energy > 0.7 ? 'word-pop'
    : brain?.pacing === 'slow' ? 'line-hold' : 'karaoke';
  const maxCharsPerLine = brain?.language === 'bengali' || brain?.language === 'hindi' ? 34 : 42;
  const chunks = Math.max(1, Math.ceil(chars / (maxCharsPerLine * 2)));
  const plan: CaptionSegmentPlan = {
    segmentIndex: d.index, style,
    maxCharsPerLine, maxLines: 2, chunks,
    charsPerSecond: r2(cps),
    emphasisWords: [...(brain?.emphasis ?? []), ...(brain?.numbers ?? [])].slice(0, 4),
    fontScale: r2(clamp(1.08 - Math.max(0, cps - 14) * 0.012, 0.82, 1.12)),
    placement: 'bottom-safe',
    outlineStrength: r2(clamp(0.45 + energy * 0.3, 0.3, 0.85)),
    reasons,
  };
  reasons.push(`${style} captions, ${chunks} chunk(s) in fixed ${dur.toFixed(1)}s window, ${plan.charsPerSecond} cps`);
  return plan;
}

export function planAutonomousCaptions(decisions: readonly PulseSegmentDecision[], brainSegments: readonly PulseSegmentBrain[] = []): CaptionPlan {
  const segments = decisions.map(d => decideSegmentCaption(d, brainSegments[d.index]));
  const repairs: string[] = [];
  for (const s of segments) {
    if (s.charsPerSecond > 21) {
      // Reading-speed QC: more chunks + smaller font, timing untouched.
      s.chunks += 1; s.fontScale = r2(Math.max(0.8, s.fontScale - 0.06));
      repairs.push(`segment ${s.segmentIndex}: fast narration, extra caption chunk (timing unchanged)`);
    }
  }
  return { version: 1, segments, qc: { checked: segments.length, repairs } };
}
