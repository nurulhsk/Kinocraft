import type {CaptionStyleConfig} from '../types/studio';

export interface CaptionWordTiming {
  localTimeSec: number;
  startSec: number;
  endSec: number;
}

const raisedCosine = (u: number) => {
  const c = Math.max(0, Math.min(1, u));
  return (1 - Math.cos(Math.PI * c)) / 2;
};
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/**
 * A pill colour at a given strength. Hex and rgb()/rgba() colours (the
 * forms caption presets and the colour picker produce) get their alpha
 * scaled; anything else is returned unchanged so an exotic colour is
 * never silently recoloured.
 */
export function pillColorWithAlpha(color: string, alpha: number): string {
  const a = Math.max(0, Math.min(1, alpha));
  const clean = color.trim();
  const hex = clean.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1];
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  const rgb = clean.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
  if (rgb) {
    const base = rgb[4] === undefined ? 1 : rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
    return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${Math.max(0, Math.min(1, base)) * a})`;
  }
  return color;
}

type Rgba = {r: number; g: number; b: number; a: number};

function parseCaptionColor(color: string): Rgba | null {
  const clean = color.trim().toLowerCase();
  if (clean === 'transparent') return {r: 0, g: 0, b: 0, a: 0};
  const hex = clean.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
  if (hex) {
    const h = hex[1].length <= 4
      ? hex[1].split('').map((c) => c + c).join('')
      : hex[1];
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    };
  }
  const rgb = clean.match(/^rgba?\(\s*([\d.]+%?)[,\s]+([\d.]+%?)[,\s]+([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
  if (!rgb) return null;
  const channel = (value: string) => value.endsWith('%')
    ? parseFloat(value) * 2.55
    : parseFloat(value);
  const alpha = rgb[4] === undefined
    ? 1
    : rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
  const parsed = {r: channel(rgb[1]), g: channel(rgb[2]), b: channel(rgb[3]), a: alpha};
  return Object.values(parsed).every(Number.isFinite) ? parsed : null;
}

/**
 * The spoken word's colour at a given emphasis. Preview and export both
 * call this with the pose emphasis, so the active colour arrives and
 * settles on the same spoken-word curve in both. Previously preview hid
 * a one-frame colour switch behind a CSS transition while export changed
 * colour instantly at the word boundary.
 *
 * Hex/rgb/rgba/transparent colours (the forms presets and colour inputs
 * produce) blend channel-by-channel. An exotic colour that cannot be
 * parsed is never silently recoloured: it switches at half emphasis,
 * identically in preview and export.
 */
export function captionWordColor(baseColor: string, activeColor: string, emphasis: number): string {
  const u = Math.max(0, Math.min(1, Number.isFinite(emphasis) ? emphasis : 0));
  if (u <= 0) return baseColor;
  if (u >= 1) return activeColor;
  const base = parseCaptionColor(baseColor);
  const active = parseCaptionColor(activeColor);
  if (!base || !active) return u >= .5 ? activeColor : baseColor;
  const channel = (a: number, b: number) => Math.round(lerp(a, b, u));
  return `rgba(${channel(base.r, active.r)}, ${channel(base.g, active.g)}, ${channel(base.b, active.b)}, ${lerp(base.a, active.a, u)})`;
}

/**
 * One word's visual pose. Does not modify caption text, word timing, or chunk boundaries.
 *
 * With `timing`, emphasis is a raised-cosine blend driven by the word's own
 * spoken window: it rises after the word starts and settles after it ends, so
 * scale/lift/opacity never jump in a single frame. Preview and export call
 * this with the same timing and therefore draw the same pose; previously the
 * preview smoothed the jump with a CSS transition while the export canvas
 * teleported between poses every word.
 * Without `timing`, the original discrete pose is returned unchanged.
 */
export function captionWordPose(
  animation: CaptionStyleConfig['wordAnimation'],
  index: number,
  activeIndex: number,
  timing?: CaptionWordTiming,
) {
  const active = index === activeIndex, future = index > activeIndex;
  let activeScale = 1, activeLift = 0, futureOpacity = 1, pastOpacity = 1, reserveScale = false;
  switch (animation) {
    case 'pop-scale': activeScale = 1.1; futureOpacity = .78; reserveScale = true; break;
    case 'karaoke-pill': activeScale = 1.03; futureOpacity = .82; break;
    case 'bounce-lift': activeScale = 1.06; activeLift = -4; futureOpacity = .76; reserveScale = true; break;
    case 'glow-pulse': activeScale = 1.05; futureOpacity = .72; reserveScale = true; break;
    case 'type-reveal': futureOpacity = 0; break;
    case 'fade-smooth': futureOpacity = .65; pastOpacity = .94; break;
  }

  const timed = timing !== undefined
    && Number.isFinite(timing.localTimeSec)
    && Number.isFinite(timing.startSec)
    && Number.isFinite(timing.endSec)
    && timing.endSec > timing.startSec;

  if (!timed) {
    const visible = animation !== 'type-reveal' || !future;
    return {
      active,
      visible,
      scale: active ? activeScale : 1,
      lift: active ? activeLift : 0,
      opacity: active ? 1 : future ? futureOpacity : pastOpacity,
      reserveScale,
      emphasis: active ? 1 : 0,
      pillAlpha: active ? 1 : 0,
    };
  }

  const {localTimeSec: t, startSec, endSec} = timing;
  const duration = endSec - startSec;
  // Rise reaches full emphasis by about the word's midpoint (capped at the
  // 150ms the preview transition used to take); very short words still rise
  // over at least 80ms so a 60fps frame never carries most of the jump.
  const rampIn = Math.max(.08, Math.min(.15, duration * .5));
  const rampOut = .15;
  // In-ramp is capped at the word's end so a very short word peaks as it
  // finishes instead of after it; out-ramp then settles emphasis and
  // opacity to the past pose. Both ramps are continuous at the boundaries.
  const inRamp = t < startSec ? 0 : raisedCosine((Math.min(t, endSec) - startSec) / rampIn);
  const outRamp = t < endSec ? 0 : raisedCosine((t - endSec) / rampOut);
  const emphasis = inRamp * (1 - outRamp);
  const visible = animation !== 'type-reveal' || t >= startSec;
  return {
    active,
    visible,
    scale: lerp(1, activeScale, emphasis),
    lift: lerp(0, activeLift, emphasis),
    opacity: visible ? lerp(lerp(futureOpacity, 1, inRamp), pastOpacity, outRamp) : 0,
    reserveScale,
    emphasis,
    // The active-word pill rides the same emphasis curve: it fades in as
    // the word is spoken and settles out after it, instead of appearing
    // at full strength in one frame (export) while the preview hid the
    // pop behind a CSS background transition.
    pillAlpha: emphasis,
  };
}
