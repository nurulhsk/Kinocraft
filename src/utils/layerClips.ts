import type { CanvasElement } from '../types/studio';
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
  const min = Math.min(1/30, duration);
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
