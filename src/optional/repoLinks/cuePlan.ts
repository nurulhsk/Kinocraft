import type { Scene, TransitionType } from '../../types/studio';
/**
 * OPTIONAL, isolated (owner 2026-12-23): pure cue/transition PLAN
 * only. Nothing in PulseCut or the app imports this file; it never
 * mutates scenes. Ideas: digitalsamba/agent-video-toolkit (MIT)
 * frame cues + progress transitions; rediumvex/ai-video-generator
 * (MIT) transition timing; tt-a1i/archify (Apache-2.0) diagram
 * clarity; heygen-com/hyperframes (Apache-2.0) deterministic
 * frame timing. Original code, see NOTICE.
 */
export const CUE_FPS = 60;
export interface SceneCue { name: string; atSec: number; frame: number }
export interface TransitionPreset {
  id: string; transition: TransitionType; duration: number;
  direction: 'up' | 'left' | 'in' | 'none'; audioOffsetFrames: number; reason: string;
}
export const TRANSITION_PRESETS: TransitionPreset[] = [
  { id: 'descent-push', transition: 'slide-up', duration: 0.65, direction: 'up', audioOffsetFrames: 3, reason: 'descent: world pushes up into deeper scene' },
  { id: 'zoom-through', transition: 'zoom', duration: 0.7, direction: 'in', audioOffsetFrames: 2, reason: 'reveal: camera pushes through to subject' },
  { id: 'directional-wipe', transition: 'wipe', duration: 0.55, direction: 'left', audioOffsetFrames: 3, reason: 'comparison/before-after directional wipe' },
  { id: 'blur-crossfade', transition: 'blur-dissolve', duration: 0.8, direction: 'none', audioOffsetFrames: 4, reason: 'memory/darkness morph dissolve' },
  { id: 'dip-chapter', transition: 'dip-black', duration: 0.8, direction: 'none', audioOffsetFrames: 0, reason: 'chapter turn into a new world' },
  { id: 'continuity-dissolve', transition: 'dissolve', duration: 0.85, direction: 'none', audioOffsetFrames: 3, reason: 'same-world continuity dissolve' },
  { id: 'push-left', transition: 'slide', duration: 0.55, direction: 'left', audioOffsetFrames: 3, reason: 'journey continues sideways' },
];
const preset = (id: string) => TRANSITION_PRESETS.find(p => p.id === id)!;
export function chooseTransition(prev: Scene, next: Scene, index: number): TransitionPreset {
  const a = prev.caption.toLowerCase(), b = next.caption.toLowerCase();
  const depth = (s: string) => { const m = s.replace(/,/g, '').match(/(\d+)\s*(?:meters?|metres?)/); return m ? +m[1] : null; };
  const da = depth(a), db = depth(b);
  if (db !== null && (da === null || db > da) && /meter|metre|deep|ocean|underwater|trench/.test(a + ' ' + b))
    return preset(['descent-push', 'zoom-through', 'descent-push', 'blur-crossfade', 'descent-push'][(index - 1) % 5]);
  if (/mars|planet|space|orbit/.test(b) && !/mars|planet|space|orbit/.test(a)) return preset('dip-chapter');
  if (/before|after|versus|vs\.?|compared|instead|but now/.test(b)) return preset('directional-wipe');
  if (/dark|gone|forever|memory|remember|dream|night/.test(b)) return preset('blur-crossfade');
  if (/reveal|look|see|inside|closer|zoom|discover/.test(b)) return preset('zoom-through');
  return preset('continuity-dissolve'); // calm default: no random slide/wipe she never asked for
}
export function sceneCues(scene: Scene): SceneCue[] {
  const d = Math.max(0.5, scene.duration);
  const marks: [string, number][] = [
    ['enter', 0], ['headline', Math.min(0.45, d * 0.08)],
    ['subject', Math.min(0.9, d * 0.16)], ['detail', d * 0.45],
    ['hold', Math.max(d * 0.7, d - 0.6)], ['exit', Math.max(0, d - 0.45)],
  ];
  return marks.map(([name, atSec]) => ({ name, atSec: +atSec.toFixed(3), frame: Math.round(atSec * CUE_FPS) }));
}
/** Plan only — returns metadata, scenes are read, never changed. */
export function cueTransitionPlan(scenes: Scene[]) {
  return scenes.map((s, i) => ({
    scene: i + 1, cues: sceneCues(s),
    transitionIn: i === 0 ? null : chooseTransition(scenes[i - 1], s, i),
  }));
}
