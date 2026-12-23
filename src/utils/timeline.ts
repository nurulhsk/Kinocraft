import { sceneDurationSec } from './subtitles';
import type { AspectRatio, CanvasElement, MotionEasing, Scene } from '../types/studio';

export interface ScenePlaybackSlice {
  sceneIndex: number;
  scene: Scene;
  localTime: number;
  progress: number;
}

export interface AnimationFrameState {
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
  rotationDelta: number;
  blurPx: number;
  visibleTextLength?: number;
}

/**
 * Computes total duration across all scenes in seconds.
 */
export function getTotalDuration(scenes: Scene[]): number {
  return scenes.reduce((sum, scene) => sum + sceneDurationSec(scene), 0);
}

/**
 * Returns the cumulative start timestamp (in seconds) for a scene index.
 */
export function getSceneStartTime(scenes: Scene[], targetIndex: number): number {
  let elapsed = 0;
  const clamped = Math.max(0, Math.min(targetIndex, scenes.length - 1));
  for (let i = 0; i < clamped; i++) {
    elapsed += sceneDurationSec(scenes[i]);
  }
  return elapsed;
}

/**
 * Resolves which scene is active at a given global timeline timestamp.
 */
export function getSceneAtTime(scenes: Scene[], timeSec: number): ScenePlaybackSlice | null {
  return createTimelineIndex(scenes).at(timeSec);
}

/** Snapshot index for an immutable scene list. Rebuild when scenes change. */
export function createTimelineIndex(scenes: Scene[]) {
  const durations = scenes.map(sceneDurationSec);
  const starts = [0];
  for (const duration of durations) starts.push(starts[starts.length - 1] + duration);
  const total = starts[starts.length - 1];
  return {
    total,
    start(index: number) {
      return starts[Math.max(0, Math.min(index, scenes.length - 1))];
    },
    at(timeSec: number): ScenePlaybackSlice | null {
      if (!scenes.length) return null;
      const time = Math.max(0, Math.min(Number.isNaN(timeSec) ? 0 : timeSec, total));
      let lo = 0, hi = scenes.length - 1;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (time < starts[mid + 1]) hi = mid;
        else lo = mid + 1;
      }
      const duration = durations[lo];
      const localTime = Math.max(0, Math.min(duration, time - starts[lo]));
      return { sceneIndex: lo, scene: scenes[lo], localTime, progress: Math.min(1, localTime / duration) };
    },
  };
}

/**
 * Immutably reorders items in an array (e.g., dragging scene cards on the timeline).
 */
export function reorderItems<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return items.slice();
  }
  const next = items.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Formats seconds into tabular studio timecode `MM:SS.d`.
 */
export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalTenths = Math.floor(safe * 10 + 1e-6);
  const mins = Math.floor(totalTenths / 600);
  const secs = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

/** Accelerating curve: gentle departure, speed builds toward the end. */
function easeInQuart(t: number): number {
  return t * t * t * t;
}

/**
 * easeOutExpo-style entrance: fast start, long gentle settle.
 * Exponent 6 (not the classic 10) keeps the first frame from jumping while
 * still front-loading motion; normalized so f(1) is exactly 1.
 */
function easeOutExpo(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return (1 - Math.pow(2, -6 * t)) / (1 - Math.pow(2, -6));
}

function easeInOutQuint(t: number): number {
  return t < 0.5 ? 16 * Math.pow(t, 5) : 1 - Math.pow(-2 * t + 2, 5) / 2;
}

/**
 * Soft spring settle: easeOutBack with c1 = 1.2 peaks at ~5.3% overshoot
 * (vs ~10% for the classic cartoon c1 = 1.70158) and lands exactly on 1.
 */
function easeOutBack(t: number): number {
  const c1 = 1.2;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutElastic(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
}

function easeOutBounce(t: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) {
    return n1 * t * t;
  } else if (t < 2 / d1) {
    const x = t - 1.5 / d1;
    return n1 * x * x + 0.75;
  } else if (t < 2.5 / d1) {
    const x = t - 2.25 / d1;
    return n1 * x * x + 0.9375;
  } else {
    const x = t - 2.625 / d1;
    return n1 * x * x + 0.984375;
  }
}

/**
 * Evaluates a named professional easing function at normalized progress t in [0, 1].
 * 'ease-out' is an expo-style decelerate (monotonic, long settle); 'spring'
 * overshoots by only ~5% before settling. 'elastic'/'bounce' keep their
 * deliberately playful character for elements that explicitly choose them.
 */
export function evaluateEasing(easing: MotionEasing, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped === 0) return 0;
  if (clamped === 1) return 1;
  switch (easing) {
    case 'linear':
      return clamped;
    case 'ease-in':
      return easeInQuart(clamped);
    case 'ease-out':
      return easeOutExpo(clamped);
    case 'ease-in-out':
      return easeInOutQuint(clamped);
    case 'spring':
      return easeOutBack(clamped);
    case 'elastic':
      return easeOutElastic(clamped);
    case 'bounce':
      return easeOutBounce(clamped);
  }
}

/**
 * Generates normalized curve samples for rendering accurate easing preview sparklines.
 */
export function sampleEasingCurve(
  easing: MotionEasing,
  steps = 28
): Array<{ t: number; y: number }> {
  const count = Math.max(4, steps);
  const points: Array<{ t: number; y: number }> = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    points.push({ t, y: evaluateEasing(easing, t) });
  }
  return points;
}

/**
 * Computes deterministic entrance + continuous loop + exit animation transforms for a canvas element.
 */
export function computeElementAnimationState(
  element: Pick<
    CanvasElement,
    | 'animation'
    | 'easing'
    | 'animDuration'
    | 'delay'
    | 'opacity'
    | 'text'
    | 'loopAnimation'
    | 'loopSpeed'
    | 'exitAnimation'
  > & { id?: string },
  sceneLocalTime: number,
  sceneDuration = 4
): AnimationFrameState {
  const baseOpacity = element.opacity ?? 1;
  const delay = Math.max(0, element.delay ?? 0);
  const animDuration = Math.max(0.18, element.animDuration ?? 0.55);

  let opacity = baseOpacity;
  let translateX = 0;
  let translateY = 0;
  let scale = 1;
  let rotationDelta = 0;
  let blurPx = 0;
  let visibleTextLength: number | undefined;

  const resolvedEasing: MotionEasing =
    element.easing ??
    (element.animation === 'pop'
      ? 'spring'
      : element.animation === 'bounce-in'
      ? 'bounce'
      : 'ease-out');

  // 1. Entrance animation
  if (element.animation !== 'none') {
    const elapsed = sceneLocalTime - delay;
    if (elapsed <= 0) {
      return {
        opacity: 0,
        translateX: 0,
        translateY: 0,
        scale:
          element.animation === 'pop'
            ? 0.86
            : element.animation === 'zoom-in'
            ? 0.78
            : element.animation === 'rotate-in'
            ? 0.88
            : element.animation === 'bounce-in'
            ? 0.92
            : element.animation === 'blur-in'
            ? 1.035
            : 1,
        rotationDelta: element.animation === 'rotate-in' ? -12 : 0,
        blurPx: element.animation === 'blur-in' ? 6 : 0,
        visibleTextLength: element.animation === 'typewriter' ? 0 : undefined,
      };
    }

    const rawProgress = Math.min(1, elapsed / animDuration);
    const eased = evaluateEasing(resolvedEasing, rawProgress);
    const hasOvershootOrBounce =
      resolvedEasing === 'elastic' || resolvedEasing === 'spring' || resolvedEasing === 'bounce';
    // Overshoot/bounce curves cross 1 early, so opacity follows its own
    // smooth expo fade instead of a capped linear ramp (which kinked at the cap).
    const alphaCurve = hasOvershootOrBounce
      ? easeOutExpo(rawProgress)
      : Math.max(0, Math.min(1, eased));

    switch (element.animation) {
      case 'fade':
        opacity = baseOpacity * alphaCurve;
        if (hasOvershootOrBounce) {
          scale = 0.94 + 0.06 * eased;
        }
        break;
      case 'slide-up':
        opacity = baseOpacity * alphaCurve;
        translateY = (1 - eased) * 18;
        break;
      case 'slide-down':
        opacity = baseOpacity * alphaCurve;
        translateY = -(1 - eased) * 18;
        break;
      case 'slide-left':
        opacity = baseOpacity * alphaCurve;
        translateX = (1 - eased) * 22;
        break;
      case 'slide-right':
        opacity = baseOpacity * alphaCurve;
        translateX = -(1 - eased) * 22;
        break;
      case 'pop':
        opacity = baseOpacity * alphaCurve;
        scale = 0.86 + 0.14 * eased;
        break;
      case 'zoom-in':
        opacity = baseOpacity * alphaCurve;
        scale = 0.78 + 0.22 * eased;
        break;
      case 'rotate-in':
        opacity = baseOpacity * alphaCurve;
        scale = 0.88 + 0.12 * eased;
        rotationDelta = (1 - eased) * -12;
        break;
      case 'bounce-in':
        opacity = baseOpacity * alphaCurve;
        translateY = -(1 - eased) * 24;
        scale = 0.92 + 0.08 * eased;
        break;
      case 'blur-in':
        opacity = baseOpacity * alphaCurve;
        blurPx = Math.max(0, (1 - Math.min(1, eased)) * 6);
        scale = 1.035 - 0.035 * eased;
        break;
      case 'typewriter': {
        const len = element.text?.length ?? 0;
        const typeDur = Math.max(0.45, Math.min(1.6, len * 0.032));
        const typeProg = Math.min(1, elapsed / typeDur);
        const typeEased = Math.max(0, Math.min(1, evaluateEasing(resolvedEasing, typeProg)));
        visibleTextLength = Math.ceil(len * typeEased);
        break;
      }
    }
  }

  // 2. Continuous loop motion (active once element has entered)
  const loop = element.loopAnimation ?? 'none';
  if (loop !== 'none' && sceneLocalTime >= delay) {
    // Individual life: each character/object breathes on its own phase
    // (hashed from its id) so layers never bob in lockstep, and amplitudes
    // stay subtle — the old 7-10px generic float read as forced motion.
    let phase = 0;
    const seed = element.id ?? '';
    for (let i = 0; i < seed.length; i++) phase = (phase * 31 + seed.charCodeAt(i)) % 628;
    const t = (sceneLocalTime - delay) * Math.max(0.25, element.loopSpeed ?? 1) + phase / 100;
    const wave = Math.sin(t * Math.PI * 1.4);
    switch (loop) {
      case 'float':
        translateY += wave * 3.2;
        break;
      case 'pulse':
        scale *= 1 + wave * 0.022;
        break;
      case 'bob':
        translateY += ((1 - Math.cos(t * Math.PI * 3.2)) / 2) * -4.5; // smooth bob, no velocity cusp
        break;
      case 'sway':
        rotationDelta += wave * 1.6;
        break;
      case 'spin-slow':
        rotationDelta += (t * 48) % 360;
        break;
      case 'heartbeat': {
        const beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2.1)), 6);
        scale *= 1 + beat * 0.07;
        break;
      }
      case 'shimmer':
        opacity *= 0.78 + 0.22 * (0.5 + 0.5 * wave);
        break;
    }
  }

  // 3. Exit animation in final 0.45s of scene
  const exit = element.exitAnimation ?? 'none';
  const exitWindow = 0.45;
  if (exit !== 'none' && sceneDuration > 0.8 && sceneLocalTime > sceneDuration - exitWindow) {
    const exitProg = Math.min(1, Math.max(0, (sceneLocalTime - (sceneDuration - exitWindow)) / exitWindow));
    // Exits accelerate away (ease-in) rather than replaying the entrance
    // decelerate: movement starts gently and gathers speed as it leaves.
    const exitEase = Math.pow(exitProg, 2.2);
    const exitFade = Math.pow(exitProg, 1.7);
    switch (exit) {
      case 'fade-out':
        opacity *= 1 - exitFade;
        break;
      case 'slide-down-out':
        opacity *= 1 - exitFade;
        translateY += exitEase * 20;
        break;
      case 'zoom-out':
        opacity *= 1 - exitFade;
        scale *= Math.max(0.1, 1 - exitEase * 0.18);
        break;
      case 'slide-right-out':
        opacity *= 1 - exitFade;
        translateX += exitEase * 24;
        break;
    }
  }

  return {
    opacity: Math.max(0, Math.min(1, opacity)),
    translateX,
    translateY,
    scale,
    rotationDelta,
    blurPx,
    visibleTextLength,
  };
}

/**
 * Clamps normalized element coordinates and dimensions cleanly within the stage.
 */
export function clampElementBounds(
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number; width: number; height: number } {
  const w = Math.max(8, Math.min(96, width));
  const h = Math.max(6, Math.min(92, height));
  const clampedX = Math.max(0, Math.min(100 - w, x));
  const clampedY = Math.max(0, Math.min(100 - h, y));
  return {
    x: Number(clampedX.toFixed(2)),
    y: Number(clampedY.toFixed(2)),
    width: Number(w.toFixed(2)),
    height: Number(h.toFixed(2)),
  };
}

/**
 * Snaps an element horizontally/vertically to the center axis when dragged near 50%.
 */
export function snapPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  thresholdPct = 2.2
): { x: number; y: number; snappedX: boolean; snappedY: boolean } {
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  let nextX = x;
  let nextY = y;
  let snappedX = false;
  let snappedY = false;

  if (Math.abs(centerX - 50) <= thresholdPct) {
    nextX = 50 - width / 2;
    snappedX = true;
  }
  if (Math.abs(centerY - 50) <= thresholdPct) {
    nextY = 50 - height / 2;
    snappedY = true;
  }

  const bounded = clampElementBounds(nextX, nextY, width, height);
  return { x: bounded.x, y: bounded.y, snappedX, snappedY };
}

/**
 * Returns exact pixel export dimensions for each social media aspect ratio & resolution.
 */
export function getCanvasDimensions(
  aspectRatio: AspectRatio,
  resolution: '720p' | '1080p'
): { width: number; height: number } {
  const isHD = resolution === '1080p';
  switch (aspectRatio) {
    case '9:16':
      return isHD ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
    case '16:9':
      return isHD ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
    case '1:1':
      return isHD ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
    case '4:5':
      return isHD ? { width: 1080, height: 1350 } : { width: 720, height: 900 };
  }
}
