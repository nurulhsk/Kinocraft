import type { PulseSegmentBrain } from './pulseAdvancedDirector';
import type { PulseSegmentDecision } from './pulseSceneDirector';

/** Type Motion autonomous intelligence (2026-12-22 sequence).
 * Typography is its own step, never burned into illustration. */
export interface TypeSegmentPlan {
  segmentIndex: number;
  effect: 'fade' | 'rise' | 'drop' | 'slide' | 'scale' | 'flip' | 'wipe' | 'type' | 'focus' | 'gradient' | 'counter' | 'orbit';
  split: 'word' | 'character' | 'line';
  durationMs: number;
  staggerMs: number;
  emphasisScale: number;
  hierarchy: 'headline' | 'support' | 'accent';
  reasons: string[];
}
export interface TypePlan { version: 1; segments: TypeSegmentPlan[]; qc: { checked: number; repairs: string[] } }
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const r2 = (v: number) => Math.round(v * 100) / 100;

export function decideSegmentType(d: PulseSegmentDecision, brain: PulseSegmentBrain | undefined): TypeSegmentPlan {
  const energy = clamp(brain?.energy ?? 0.4, 0, 1);
  const effect: TypeSegmentPlan['effect'] =
    brain?.numbers.length ? 'counter'
    : d.arc === 'hook' ? 'scale'
    : d.arc === 'turn' ? 'focus'
    : energy > 0.75 ? 'drop'
    : d.tone === 'loss' ? 'fade' : 'rise';
  const words = d.caption.trim().split(/\s+/).filter(Boolean).length;
  return {
    segmentIndex: d.index, effect,
    split: words <= 3 ? 'character' : words > 10 ? 'line' : 'word',
    durationMs: Math.round(clamp(820 - energy * 420, 350, 900)),
    staggerMs: Math.round(clamp(85 - energy * 45, 35, 95)),
    emphasisScale: r2(clamp(1.05 + energy * 0.14, 1.03, 1.22)),
    hierarchy: d.arc === 'hook' || d.textTier === 'kinetic' ? 'headline' : 'support',
    reasons: [`${effect} kinetic type, ${words} words`],
  };
}
export function planAutonomousType(decisions: readonly PulseSegmentDecision[], brainSegments: readonly PulseSegmentBrain[] = []): TypePlan {
  const segments = decisions.map(d => decideSegmentType(d, brainSegments[d.index]));
  const repairs: string[] = [];
  for (const s of segments) if (s.emphasisScale > 1.22) { s.emphasisScale = 1.22; repairs.push(`segment ${s.segmentIndex}: emphasis capped`); }
  return { version: 1, segments, qc: { checked: segments.length, repairs } };
}
