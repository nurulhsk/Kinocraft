import type { CanvasElement } from '../types/studio';

// The caller memoizes the immutable scene array. Never sort project data in place.
export function sortStageLayers<T extends { zIndex: number }>(elements: readonly T[]): T[] {
  return [...elements].sort((a, b) => a.zIndex - b.zIndex);
}

/** Model ranks may be fractional to preserve order across regeneration.
 * CSS z-index is integer-only; use integer paint rank inside the scene's
 * stacking context so DOM preview and numeric-order canvas export agree. */
export function stageLayerZIndex(paintIndex:number):number {
  return paintIndex+1;
}

interface LayerVisualProps {
  el: CanvasElement;
  graphicTime: number;
  routeProgress?: number;
  displayText: string;
  textScale: number;
  isEditing: boolean;
  onFinishEdit: (text: string) => void;
}

// Explicit whitelist: unknown future layer types must not silently freeze.
const staticTypes = new Set<CanvasElement['type']>([
  'heading', 'body', 'callout', 'metric', 'stat-pair', 'step-badge', 'chart',
  'funnel-chart', 'device-frame', 'browser-card', 'chat-bubble', 'shape',
  'graphic-shape', 'image', 'donut-chart', 'line-chart', 'progress-bar',
  'checklist', 'process-flow', 'comparison', 'vector-icon', 'pattern-visual', 'ui-toast',
]);

export function sameLayerVisual(a: LayerVisualProps, b: LayerVisualProps): boolean {
  if (a.el !== b.el || a.displayText !== b.displayText || a.textScale !== b.textScale || a.isEditing !== b.isEditing) return false;
  // Editing always receives current callbacks; animated graphics receive exact time.
  if (a.isEditing || b.isEditing) return false;
  if (b.el.routeReveal) return Object.is(a.routeProgress,b.routeProgress);
  if (b.el.particleForge || b.el.mediaKind==='video') return Object.is(a.graphicTime, b.graphicTime);
  return staticTypes.has(b.el.type) || Object.is(a.graphicTime, b.graphicTime);
}
