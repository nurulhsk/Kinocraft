import type { CanvasElement, Scene, TransitionType } from '../types/studio';
import { wordAnchor } from './repoCapabilities';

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
  return preset(index % 2 ? 'push-left' : 'continuity-dissolve');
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
function overlayLayers(scene: Scene, index: number, total: number, gentle: boolean): CanvasElement[] {
  if (scene.elements.some(e => e.label.startsWith('Story route'))) return [];
  const maxZ = Math.max(0, ...scene.elements.map(e => e.zIndex || 0));
  const base: CanvasElement = {
    id: `${scene.id}-route`, type: 'shape', label: 'Story route / progress rail',
    x: 6, y: 3.2, width: 30, height: 0.45, color: '#ffffff', fontSize: 12,
    opacity: gentle ? 0.22 : 0.34, animation: 'fade', easing: 'ease-out',
    animDuration: 0.7, delay: 0.15, shapeKind: 'pill-bar', zIndex: maxZ + 8,
  };
  const dots: CanvasElement[] = Array.from({ length: Math.min(total, 12) }, (_, i) => ({
    id: `${scene.id}-route-dot-${i}`, type: 'shape',
    label: `Story route / step ${i + 1}${i === index ? ' current' : ''}`,
    x: 6 + i * 2.55, y: 2.55, width: i === index ? 1.5 : 0.95, height: i === index ? 2.1 : 1.35,
    color: i === index ? '#ffd166' : '#ffffff', fontSize: 12,
    opacity: i === index ? 0.95 : 0.42, animation: 'pop', easing: 'spring',
    animDuration: 0.45, delay: 0.2 + i * 0.045, shapeKind: 'circle', zIndex: maxZ + 9,
    loopAnimation: i === index ? 'pulse' : 'none', loopSpeed: 0.6,
  }));
  // Foreground depth layer: a few soft drifting motes, never covering text.
  const motes: CanvasElement[] = Array.from({ length: gentle ? 4 : 7 }, (_, i) => ({
    id: `${scene.id}-mote-${i}`, type: 'shape', label: 'Motion layer / foreground depth mote',
    x: 4 + ((i * 29 + index * 13) % 88), y: 10 + ((i * 37 + index * 7) % 72),
    width: 0.55 + (i % 3) * 0.3, height: 0.8 + (i % 3) * 0.45,
    color: '#ffffff', fontSize: 12, opacity: 0.1 + (i % 3) * 0.05,
    animation: 'fade', easing: 'ease-out', animDuration: 1.1,
    delay: 0.3 + i * 0.09, shapeKind: 'circle', zIndex: maxZ + 6,
    loopAnimation: 'float', loopSpeed: 0.35 + (i % 3) * 0.12,
  }));
  return [base, ...dots, ...motes];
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
      if (!next.loopAnimation || next.loopAnimation === 'none') {
        if (/particle|snow|glow|light|ray/i.test(e.label)) { next.loopAnimation = 'float'; next.loopSpeed = 0.4; }
      }
      return next;
    });
    const withOverlays = [...elements, ...overlayLayers(scene, index, scenes.length, gentle)];
    let out: Scene = { ...scene, elements: withOverlays };
    if (index > 0 && scene.transitionSource !== 'manual') {
      const p = chooseTransition(scenes[index - 1], scene, index);
      out = { ...out, transition: p.transition,
        transitionDuration: gentle ? Math.min(p.duration, 0.6) : p.duration,
        transitionSource: 'smart',
        transitionReason: `${p.id}: ${p.reason}; audio onset +${p.audioOffsetFrames}f @${CUE_FPS}fps; hold after` };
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
    if (!vis.some(e => e.label.startsWith('Story route'))) issues.push(`scene ${i + 1}: no story route`);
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
