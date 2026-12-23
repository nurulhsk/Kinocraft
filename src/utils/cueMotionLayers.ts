import type { CanvasElement, Scene, TransitionType } from '../types/studio';
import { wordAnchor, cameraPresetFor, storyboardShots } from './repoCapabilities';

/**
 * Cue-timed motion + layered transitions (owner 2026-12-23).
 * Ideas chosen from repos Alisha sent, implemented as original
 * Kinocraft code (no code/branding copied; see NOTICE):
 * - digitalsamba/agent-video-toolkit (MIT): frame-deterministic
 *   animation, named narration cues, progress-based transitions.
 * - rediumvex/ai-video-generator-claude (MIT): transition timing
 *   rules (directional wipe .3-.8s, morph ~.8s, hold after, audio
 *   onset near the transition frame, every scene visible motion).
 * - tt-a1i/archify (Apache-2.0): story route / explainer clarity —
 *   a persistent progress route so viewers know where they are.
 * - paperclipai/paperclip (MIT) + oh-my-openagent (Sustainable Use
 *   License — ideas only, nothing bundled/copied): orchestration as
 *   parallel checks with verify-and-retry, approval gate before ship.
 * VectorForge stays OFF; this pass only touches motion, transition
 * metadata and small overlay layers. Manual transitions untouched.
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
  { id: 'continuity-dissolve', transition: 'dissolve', duration: 0.55, direction: 'none', audioOffsetFrames: 3, reason: 'same-world continuity dissolve' },
  { id: 'push-left', transition: 'slide', duration: 0.55, direction: 'left', audioOffsetFrames: 3, reason: 'journey continues sideways' },
];
const preset = (id: string) => TRANSITION_PRESETS.find(p => p.id === id)!;

export function chooseTransition(prev: Scene, next: Scene, index: number): TransitionPreset {
  const a = prev.caption.toLowerCase(), b = next.caption.toLowerCase();
  const depth = (s: string) => { const m = s.replace(/,/g, '').match(/(\d+)\s*(?:meters?|metres?)/); return m ? +m[1] : null; };
  const da = depth(a), db = depth(b);
  if (db !== null && (da === null || db > da) && /meter|metre|deep|ocean|underwater|trench/.test(a+' '+b)) return preset(['descent-push','zoom-through','descent-push','blur-crossfade','descent-push'][(index - 1) % 5]);
  if (/mars|planet|space|orbit/.test(b) && !/mars|planet|space|orbit/.test(a)) return preset('dip-chapter');
  if (/before|after|versus|vs\.?|compared|instead|but now/.test(b)) return preset('directional-wipe');
  if (/dark|gone|forever|memory|remember|dream|night/.test(b)) return preset('blur-crossfade');
  if (/reveal|look|see|inside|closer|zoom|discover/.test(b)) return preset('zoom-through');
  // Rotate continuity/push so joins never feel stamped identical.
  return preset(['push-left', 'zoom-through', 'continuity-dissolve', 'directional-wipe'][(index - 1) % 4]);
}

/** Named cues resolved to frames; retiming narration only moves cues. */
export function sceneCues(scene: Scene): SceneCue[] {
  const d = Math.max(0.5, scene.duration);
  const words = Math.max(1, scene.caption.split(/\s+/).filter(Boolean).length);
  const marks: [string, number][] = [
    ['enter', 0], ['headline', Math.min(0.45, d * 0.08)],
    ['subject', Math.min(0.9, d * 0.16)], ['detail', d * 0.45],
    ['hold', Math.max(d * 0.7, d - 0.6)], ['exit', Math.max(0, d - 0.45)],
  ];
  void words;
  return marks.map(([name, atSec]) => ({ name, atSec: +atSec.toFixed(3), frame: Math.round(atSec * CUE_FPS) }));
}

const isText = (e: CanvasElement) => Boolean(e.text || e.accentValue);
function overlayLayers(scene: Scene, index: number, total: number, gentle: boolean, all: Scene[]): CanvasElement[] {
  void total; void all;
  const maxZ = Math.max(0, ...scene.elements.map(e => e.zIndex || 0));
  // Foreground depth only. Story-route dots / keyword chips /
  // headline rules were removed 2026-12-23: owner judged them a
  // copied reference layout with no content. The content world
  // (contentRichLayers) carries the scene instead.
  return Array.from({ length: gentle ? 4 : 7 }, (_, i) => ({
    id: `${scene.id}-mote-${i}`, type: 'shape', label: 'Motion layer / foreground depth mote',
    x: 4 + ((i * 29 + index * 13) % 88), y: 10 + ((i * 37 + index * 7) % 72),
    width: 0.55 + (i % 3) * 0.3, height: 0.8 + (i % 3) * 0.45,
    color: '#ffffff', fontSize: 12, opacity: 0.1 + (i % 3) * 0.05,
    animation: 'fade', easing: 'ease-out', animDuration: 1.1,
    delay: 0.3 + i * 0.09, shapeKind: 'circle', zIndex: maxZ + 6,
    loopAnimation: 'float', loopSpeed: 0.35 + (i % 3) * 0.12,
  })) as CanvasElement[];
}

function applyPass(scenes: Scene[], gentle: boolean): Scene[] {
  return scenes.map((scene, index) => {
    const cues = sceneCues(scene);
    const cueAt = (n: string) => cues.find(c => c.name === n)!.atSec;
    const visible = scene.elements.filter(e => !e.hidden)
      .sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
    const rank = new Map(visible.map((e, i) => [e.id, i]));
    const elements = scene.elements.map(e => {
      if (e.hidden) return e;
      const i = rank.get(e.id) ?? 0;
      const ground = /ground|world|background/i.test(e.label);
      const stagger = ground ? 0 : Math.min(gentle ? 0.65 : 1.05, 0.12 + i * (gentle ? 0.055 : 0.085));
      const next: CanvasElement = {
        ...e,
        delay: Math.max(e.delay || 0, +stagger.toFixed(3), /headline|depth unit/.test(e.label) ? Math.min(wordAnchor(scene.caption, scene.duration).atSec, 1.2) : 0),
        animDuration: Math.max(e.animDuration || 0, isText(e) ? 0.62 : 0.78),
        easing: e.easing ?? 'ease-out',
        exitAnimation: e.exitAnimation && e.exitAnimation !== 'none' ? e.exitAnimation : 'fade-out',
      };
      // Deterministic scale breathing on subject/hero layers only.
      if (!next.motionTracks && !ground && !isText(e) && (e.width || 0) >= 18) {
        const amp = gentle ? 0.012 : 0.022;
        next.motionTracks = { scale: [
          { at: 0, value: 1, easing: 'smooth' },
          { at: Math.min(0.92, cueAt('hold') / Math.max(scene.duration, 0.5)), value: 1 + amp, easing: 'smooth' },
          { at: 1, value: 1 + amp * 0.4, easing: 'smooth' },
        ] };
      }
      // Storyboard shot size made visible: close pushes subject scale,
      // wide settles it back; camera preset named in transition reason.
      const shot = storyboardShots([scene])[0].shot;
      if (!ground && !isText(e) && (e.width || 0) >= 18 && next.motionTracks?.scale) {
        const end = shot === 'close' ? 1.07 : shot === 'wide' ? 0.985 : 1.03;
        next.motionTracks = { ...next.motionTracks, scale: [
          { at: 0, value: 1, easing: 'smooth' },
          { at: 0.75, value: gentle ? 1 + (end - 1) / 2 : end, easing: 'smooth' },
          { at: 1, value: gentle ? 1 + (end - 1) / 2 : end, easing: 'smooth' },
        ] };
      }
      if (!next.loopAnimation || next.loopAnimation === 'none') {
        if (/particle|snow|glow|light|ray/i.test(e.label)) { next.loopAnimation = 'float'; next.loopSpeed = 0.4; }
      }
      return next;
    });
    const withOverlays = [...elements, ...overlayLayers(scene, index, scenes.length, gentle, scenes)];
    let out: Scene = { ...scene, elements: withOverlays };
    if (index > 0 && scene.transitionSource !== 'manual') {
      const p = chooseTransition(scenes[index - 1], scene, index);
      out = { ...out, transition: p.transition,
        transitionDuration: gentle ? Math.min(p.duration, 0.6) : p.duration,
        transitionSource: 'smart',
        transitionReason: `${p.id}: ${p.reason}; camera ${cameraPresetFor(scene.caption).id}; audio onset +${p.audioOffsetFrames}f @${CUE_FPS}fps; hold after` };
    }
    return out;
  });
}

/** Parallel checks (orchestration idea): all gates judged together. */
export function verifyCueMotion(scenes: Scene[]): string[] {
  const issues: string[] = [];
  scenes.forEach((s, i) => {
    const vis = s.elements.filter(e => !e.hidden);
    if (vis.length < 6) issues.push(`scene ${i + 1}: only ${vis.length} layers`);
    if (vis.some(e => e.vectorForge || /^Vector Forge/.test(e.label))) issues.push(`scene ${i + 1}: VectorForge layer`);
    if (vis.some(e => /Story route|Word anchor|headline rule/.test(e.label))) issues.push(`scene ${i + 1}: copied-reference overlay`);
    if (vis.some(e => (e.delay || 0) > s.duration - 0.4)) issues.push(`scene ${i + 1}: layer enters too late`);
    if (i > 0 && s.transitionSource !== 'manual' && (!s.transition || s.transition === 'cut'))
      issues.push(`scene ${i + 1}: no transition`);
    const kinds = new Set(scenes.slice(1).map(x => x.transition));
    if (scenes.length > 3 && kinds.size < 3) issues.push('transitions stamped identical');
  });
  return [...new Set(issues)];
}

/** Verify-and-retry: if the rich pass fails a gate, retry gentler. */
export function applyCueMotionLayers(scenes: Scene[]): { scenes: Scene[]; issues: string[]; retried: boolean } {
  const first = applyPass(structuredClone(scenes), false);
  const issues = verifyCueMotion(first);
  if (!issues.length) return { scenes: first, issues, retried: false };
  const second = applyPass(structuredClone(scenes), true);
  const issues2 = verifyCueMotion(second);
  return issues2.length <= issues.length
    ? { scenes: second, issues: issues2, retried: true }
    : { scenes: first, issues, retried: true };
}

/** Quality score vs kept baseline: higher = clearer/more layered.
 * Round ships only if score beats baseline and gate passes. */
export function scoreCueMotion(scenes: Scene[]): number {
  let score = 0;
  const kinds = new Set(scenes.slice(1).map(s => s.transition));
  score += kinds.size * 4;
  for (const s of scenes) {
    const vis = s.elements.filter(e => !e.hidden);
    score += Math.min(vis.length, 26);
    score += vis.filter(e => e.label.startsWith('Content world /')).length * 6;
    if (vis.some(e => /Story route|Word anchor|headline rule/.test(e.label))) score -= 12;
    if (vis.some(e => e.vectorForge)) score -= 50;
  }
  return score - verifyCueMotion(scenes).length * 10;
}
