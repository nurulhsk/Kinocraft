import type { CanvasElement } from '../types/studio';
import { isDecorativeOverlay } from './stageSelection';
export type ClipWindow = { start: number; end: number };
export function clipWindow(el: Pick<CanvasElement,'clipWindow'>, duration: number): ClipWindow {
  const d = Math.max(0, duration);
  const start = Math.max(0, Math.min(d, Number.isFinite(el.clipWindow?.start) ? el.clipWindow!.start : 0));
  const end = Math.max(start, Math.min(d, Number.isFinite(el.clipWindow?.end) ? el.clipWindow!.end : d));
  return {start,end};
}
export function clipVisible(el: Pick<CanvasElement,'clipWindow'|'hidden'>, time: number, duration: number): boolean {
  const w = clipWindow(el,duration);
  return !el.hidden && w.end > w.start && time >= w.start && (time < w.end || (time === duration && w.end === duration));
}
export function editClip(w: ClipWindow, mode: 'move'|'start'|'end', delta: number, duration: number): ClipWindow {
  const min = Math.min(1/60, duration); // one frame at 60fps (owner: everything 60fps)
  const clamp = (n:number,a:number,b:number) => Math.min(b,Math.max(a,n));
  if (mode === 'move') { const length = w.end-w.start; const start=clamp(w.start+delta,0,duration-length); return {start,end:start+length}; }
  if (mode === 'start') return {start:clamp(w.start+delta,0,Math.max(0,w.end-min)),end:w.end};
  return {start:w.start,end:clamp(w.end+delta,Math.min(duration,w.start+min),duration)};
}
export function snapClipDelta(w: ClipWindow, mode:'move'|'start'|'end', delta:number, targets:number[], threshold:number):number {
  const edges=mode==='move'?[w.start,w.end]:[mode==='start'?w.start:w.end];
  let best=threshold, result=delta;
  for(const edge of edges) for(const target of targets){const distance=Math.abs(target-edge-delta);if(distance<best){best=distance;result=target-edge;}}
  return result;
}

export type LayerInOutPatch = Pick<CanvasElement, 'clipWindow' | 'animation' | 'exitAnimation'>;

/**
 * Objects come/go layer by layer (owner 2026-12-23): stagger every
 * visible, unlocked object layer's own in/out window so the scene
 * builds back-to-front and dismantles front-to-back (foreground
 * leaves first). Setting layers (backdrop/effect/grade/grain) are
 * not staggered at all — they hold the full scene (see below).
 * Entrance/exit animations already run relative to each layer's
 * clip window in preview and export (clipMotionClock), so moving
 * the window is what makes the stagger real — no new timing model.
 *
 * Existing windows are respected as bounds: a layer never starts
 * before its current start or ends after its current end, and every
 * layer keeps a minimum visible hold. Layers with no entrance/exit
 * animation gain a fade so coming/going is animated, not a hard
 * cut; chosen animations are never replaced. Returns patches by
 * element id (empty when the scene is too short or has <2 layers).
 */
/**
 * Setting layers hold the whole scene and never stagger (owner
 * 2026-12-24: background and object are separate, background never
 * moves/leaves). The backdrop, background-effect, grade, scrim,
 * paper-grain and compiled setting planes used to be staggered like
 * objects: the backdrop gained a fade-out exit (background leaving
 * before the cut, bare ground behind it), the grade/grain arrived
 * late and left early (first/last frames ungraded, a visible pop),
 * and every setting layer consumed a stagger slot that pushed the
 * real objects later. Her own added layer is never setting,
 * whatever she named it — she pressed stagger herself.
 */
function isSettingLayer(el: CanvasElement): boolean {
  if (el.manualAdded) return false;
  if (isDecorativeOverlay(el)) return true;
  if (/(^|\/ )(Setting (background|midground)|Environment\b|Paper grain|Foreground frame\b)/.test(el.label)) return true;
  // A full-bleed full-frame ground is the background itself.
  return !!el.fullBleed && el.x <= 1 && el.y <= 1 && el.width >= 98 && el.height >= 98;
}

export function staggerLayerInOut(
  elements: readonly CanvasElement[],
  sceneDuration: number,
): Map<string, LayerInOutPatch> {
  const patches = new Map<string, LayerInOutPatch>();
  const duration = Number.isFinite(sceneDuration) ? sceneDuration : 0;
  const eligible = elements
    .filter(el => !el.hidden && !el.locked && !isSettingLayer(el))
    .sort((a, b) => a.zIndex - b.zIndex);
  if (eligible.length < 2 || duration < 1.2) return patches;
  const step = Math.min(0.18, (duration * 0.25) / (eligible.length - 1));
  const minHold = Math.min(1, duration * 0.35);
  const round = (n: number) => Math.round(n * 1000) / 1000;
  eligible.forEach((el, i) => {
    const base = clipWindow(el, duration);
    const start = Math.min(base.start + i * step, Math.max(base.start, base.end - minHold));
    // Front-to-back out: the frontmost layer (highest i) ends
    // first; the backdrop (i=0) holds to its full end.
    const end = Math.max(base.end - i * step, Math.min(base.end, start + minHold));
    const window = { start: round(start), end: round(Math.max(end, start)) };
    if (window.end <= window.start) return;
    patches.set(el.id, {
      clipWindow: window,
      animation: el.animation === 'none' ? 'fade' : el.animation,
      exitAnimation: !el.exitAnimation || el.exitAnimation === 'none' ? 'fade-out' : el.exitAnimation,
    });
  });
  return patches;
}
