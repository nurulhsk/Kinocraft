import type {CanvasElement} from '../types/studio';
import {normalizeTracks} from './motionComposer';

/** The preview and exporter evaluate entrances relative to each clip's
 * own clock. This is conservative structural validation, not pixel proof. */
export function layerRenderability(layer: CanvasElement, duration: number): {
  possible: boolean;
  issues: string[];
} {
  if (layer.hidden) return {possible: false, issues: []};
  const issues: string[] = [];
  const {x, y, width, height} = layer;
  if (![x,y,width,height].every(Number.isFinite) || width <= 0 || height <= 0)
    issues.push('has non-finite or empty geometry');

  const window = layer.clipWindow ?? {start: 0, end: duration};
  const validWindow = Number.isFinite(duration) && duration > 0
    && Number.isFinite(window.start) && Number.isFinite(window.end)
    && window.start >= 0 && window.end <= duration + .001 && window.end > window.start;
  if (!validWindow) issues.push('has an invalid or out-of-scene clip window');

  const delay = layer.delay ?? 0;
  // For animation "none" the renderer does not wait for an entrance.
  if (!Number.isFinite(delay) || delay < 0)
    issues.push('has an invalid entrance delay');
  else if (validWindow && layer.animation !== 'none'
    && delay >= Math.min(duration, window.end) - window.start)
    issues.push('starts after its own clip ends');

  const opacity = layer.opacity ?? 1;
  const keys = normalizeTracks(layer.motionTracks).opacity;
  const possibleOpacity = keys?.length
    ? keys.some(k => Number.isFinite(k.value) && k.value > 0)
    : Number.isFinite(opacity) && opacity > 0;
  if (!possibleOpacity) issues.push('is transparent for its whole clip');
  return {possible: issues.length === 0, issues};
}
