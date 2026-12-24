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
  { id: 'sharp-cut', transition: 'cut', duration: 0, direction: 'none', audioOffsetFrames: 0, reason: 'sharp turn in the narration: clean cut' },
];
const preset = (id: string) => TRANSITION_PRESETS.find(p => p.id === id)!;
export function chooseTransition(prev: Scene, next: Scene, index: number): TransitionPreset {
  const a = prev.caption.toLowerCase(), b = next.caption.toLowerCase();
  const depth = (x: string) => { const m = x.replace(/,/g, '').match(/(\d+)\s*(?:meters?|metres?|km)/); return m ? +m[1] * (/km/.test(m[0]) ? 1000 : 1) : null; };
  const da = depth(a), db = depth(b);
  // Owner correction 2026-12-24: transitions stay, needed when
  // needed — not every scene the same, not baseless here-and-there,
  // not the same dissolve over the same frame. Type follows the
  // meaning/shot change, paired with different framing per scene.
  void index;
  if (/mars|planet|space|orbit|another world|new chapter/.test(b) && !/mars|planet|space|orbit/.test(a)) return preset('dip-chapter');
  if (/\b(?:better|worse|compared|versus|vs|instead|before and after|than)\b/.test(b) && /\b(?:better|worse|compared|versus|vs|instead|before and after)\b/.test(b)) return preset('directional-wipe');
  if ((da !== null && db !== null && db > da) || /\b(?:deeper|descend|sinking|going down|further down)\b/.test(b)) return preset('descent-push');
  if (/\b(?:suddenly|but then|crash|fear|storm broke|erupted|explod\w*)\b/.test(b)) return preset('sharp-cut');
  if (/\b(?:found|discovered|reveal|look|see|first time|appears?|celebrat\w*|wonder|amazing)\b/.test(b) || b.includes('?')) return preset('zoom-through');
  if (/\b(?:remember|memory|dream|quiet|darkness|dark|own light|waited|years passed|grew older)\b/.test(b)) return preset('blur-crossfade');
  if (/\b(?:journey|travel|across|arrived|reached|next stop|crossed|carried|flowed|sailed|drove|walked)\b/.test(b)) return preset('push-left');
  if (/\b(?:rose|rising|grew|growth|climbed|higher|increased)\b/.test(b)) return preset('descent-push');
  return preset('continuity-dissolve');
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
