import type { CaptionStyleConfig, Scene } from '../types/studio';
import { sceneCaptionTiming, sceneDurationSec } from './subtitles';

export type CaptionWindow = NonNullable<Scene['captionWindow']>;
export const clampNumber = (value: number | undefined, fallback: number, min: number, max: number) =>
  Math.max(min, Math.min(max, typeof value === 'number' && Number.isFinite(value) ? value : fallback));

export function captionAdvancedStyle(style: CaptionStyleConfig) {
  return {
    xOffsetPct: clampNumber(style.horizontalOffsetPct, 0, -40, 40),
    heightScale: clampNumber(style.captionHeightScale, 1, 0.5, 2),
    opacity: clampNumber(style.captionOpacity, 1, 0, 1),
  };
}

/** Keep caption windows inside the scene, without modifying scene duration. */
export function editCaptionWindow(scene: Scene, edge: 'start' | 'end', value: number): CaptionWindow {
  const timing = sceneCaptionTiming(scene);
  const duration = sceneDurationSec(scene);
  const min = Math.min(0.001, duration);
  const start = Math.min(timing.start, duration - min);
  const end = Math.max(start + min, Math.min(duration, timing.end));
  return edge === 'start'
    ? { startSec: clampNumber(value, start, 0, end - min), endSec: end }
    : { startSec: start, endSec: clampNumber(value, end, start + min, duration) };
}

/** Literal replacement: no regex or replacement-string metacharacter expansion. */
export function replaceCaptionText(text: string, find: string, replacement: string): string {
  return find.length ? text.split(find).join(replacement) : text;
}
