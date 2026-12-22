import type { PulseSegmentBrain } from './pulseAdvancedDirector';
import type { PulseSegmentDecision } from './pulseSceneDirector';

/** Camera Motion autonomous intelligence (2026-12-22, engine sequence).
 * PulseCut instructs arc/energy; camera decides shot scale, move,
 * framing target, parallax and comfort caps. Flat layers only, never
 * 3D modelling. Manual camera always wins downstream. */
export interface CameraSegmentPlan {
  segmentIndex: number;
  shotScale: 'wide' | 'medium' | 'close' | 'extreme-close';
  move: 'push-in' | 'pull-back' | 'pan-follow' | 'static-hold' | 'gentle-drift' | 'match-move' | 'tilt-reveal';
  fromZoom: number; toZoom: number;
  targetX: number; targetY: number; // percent, caption-safe
  parallaxFactor: number;
  handheld: number; // 0..1 amplitude, capped
  maxPanSpeedPctPerSec: number;
  reasons: string[];
}
export interface CameraPlan { version: 1; segments: CameraSegmentPlan[]; qc: { checked: number; repairs: string[] } }
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const r2 = (v: number) => Math.round(v * 100) / 100;

export function decideSegmentCamera(d: PulseSegmentDecision, brain: PulseSegmentBrain | undefined, previous?: CameraSegmentPlan): CameraSegmentPlan {
  const reasons: string[] = [];
  const energy = clamp(brain?.energy ?? 0.4, 0, 1);
  const subjects = d.subjects.length;
  const shotScale: CameraSegmentPlan['shotScale'] =
    d.arc === 'hook' && subjects <= 1 ? 'medium'
    : subjects >= 3 ? 'wide'
    : brain?.retentionBeat === 'payoff' ? 'close'
    : d.mode === 'data-visual' ? 'wide'
    : subjects === 1 && energy > 0.6 ? 'close' : 'medium';
  let move: CameraSegmentPlan['move'] = brain?.cameraMove ?? 'gentle-drift';
  if (d.arc === 'turn') move = 'push-in';
  if (d.arc === 'resolution') move = 'pull-back';
  if (previous && previous.move === move && move === 'gentle-drift' && energy > 0.55) {
    move = 'pan-follow'; reasons.push('move varied from previous drift');
  }
  const baseZoom = shotScale === 'wide' ? 1 : shotScale === 'medium' ? 1.18 : shotScale === 'close' ? 1.45 : 1.8;
  const delta = move === 'push-in' ? 0.22 + energy * 0.18 : move === 'pull-back' ? -(0.18 + energy * 0.12) : 0.05;
  const fromZoom = r2(clamp(previous && move === 'match-move' ? previous.toZoom : baseZoom, 1, 2.2));
  const toZoom = r2(clamp(fromZoom + delta, 1, 2.4));
  const plan: CameraSegmentPlan = {
    segmentIndex: d.index, shotScale, move, fromZoom, toZoom,
    targetX: subjects === 1 ? 42 : 50, // look-room off-centre for single subject
    targetY: 44, // above caption band
    parallaxFactor: d.mode === 'scene' ? 1 : 0.4,
    handheld: r2(clamp(energy > 0.7 && d.arc === 'conflict' ? 0.35 : 0.08, 0, 0.4)),
    maxPanSpeedPctPerSec: Math.round(clamp(4 + energy * 8, 3, 14)),
    reasons,
  };
  reasons.push(`${shotScale} ${move} zoom ${fromZoom}->${toZoom}, parallax ${plan.parallaxFactor}`);
  return plan;
}

export function planAutonomousCamera(decisions: readonly PulseSegmentDecision[], brainSegments: readonly PulseSegmentBrain[] = []): CameraPlan {
  const segments: CameraSegmentPlan[] = [];
  for (const d of decisions) segments.push(decideSegmentCamera(d, brainSegments[d.index], segments[segments.length - 1]));
  const repairs: string[] = [];
  for (const s of segments) {
    if (Math.abs(s.toZoom - s.fromZoom) > 0.45) { s.toZoom = r2(s.fromZoom + Math.sign(s.toZoom - s.fromZoom) * 0.45); repairs.push(`segment ${s.segmentIndex}: zoom travel capped`); }
    if (s.targetY > 62) { s.targetY = 62; repairs.push(`segment ${s.segmentIndex}: framing lifted above caption band`); }
  }
  return { version: 1, segments, qc: { checked: segments.length, repairs } };
}
