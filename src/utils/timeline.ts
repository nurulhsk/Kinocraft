import { gsap } from 'gsap';
import { interpolate } from 'remotion';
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
 * Layer in/out is driven by a real GSAP timeline (paused, seeked to
 * the scene clock — deterministic for preview and export, no ticker
 * or wall clock) whose eased progress values are mapped to layer
 * properties with Remotion's frame-style interpolate(). The timeline
 * is cached per animation signature so 60fps preview only seeks.
 * Labels: 'in' at the entrance delay, 'out' at the exit window.
 */
interface LayerTimelineState { enter: number; enterRaw: number; type: number; exit: number }
const layerTimelineCache = new Map<string, { tl: gsap.core.Timeline; state: LayerTimelineState }>();
function layerTimeline(
  element: Pick<CanvasElement, 'animation' | 'easing' | 'animDuration' | 'delay' | 'text' | 'exitAnimation'>,
  sceneDuration: number,
  resolvedEasing: MotionEasing,
  delay: number,
  animDuration: number,
  typeDur: number,
) {
  const exit = element.exitAnimation ?? 'none';
  const key = [element.animation, resolvedEasing, animDuration, delay, exit, sceneDuration, typeDur].join('|');
  const hit = layerTimelineCache.get(key);
  if (hit) { layerTimelineCache.delete(key); layerTimelineCache.set(key, hit); return hit; }
  const state: LayerTimelineState = {
    enter: element.animation === 'none' ? 1 : 0,
    enterRaw: element.animation === 'none' ? 1 : 0,
    type: element.animation === 'typewriter' ? 0 : 1,
    exit: 0,
  };
  const tl = gsap.timeline({ paused: true });
  if (element.animation !== 'none') {
    tl.addLabel('in', delay);
    tl.to(state, { enter: 1, duration: animDuration, ease: (t: number) => evaluateEasing(resolvedEasing, t) }, delay);
    tl.to(state, { enterRaw: 1, duration: animDuration, ease: 'none' }, delay);
    if (element.animation === 'typewriter') {
      tl.to(state, {
        type: 1, duration: typeDur,
        ease: (t: number) => Math.max(0, Math.min(1, evaluateEasing(resolvedEasing, t))),
      }, delay);
    }
  }
  if (exit !== 'none' && sceneDuration > 0.8) {
    tl.addLabel('out', sceneDuration - 0.45);
    tl.to(state, { exit: 1, duration: 0.45, ease: 'none' }, sceneDuration - 0.45);
  }
  const entry = { tl, state };
  layerTimelineCache.set(key, entry);
  if (layerTimelineCache.size > 256) {
    const oldest = layerTimelineCache.keys().next().value as string;
    layerTimelineCache.get(oldest)?.tl.kill();
    layerTimelineCache.delete(oldest);
  }
  return entry;
}
/** GSAP timeline structure for a layer (labels/duration), for tests/diagnostics. */
export function layerTimelineInfo(
  element: Pick<CanvasElement, 'animation' | 'easing' | 'animDuration' | 'delay' | 'text' | 'exitAnimation'>,
  sceneDuration = 4,
) {
  const delay = Math.max(0, element.delay ?? 0);
  const animDuration = Math.max(0.18, element.animDuration ?? 0.55);
  const resolvedEasing: MotionEasing = element.easing ??
    (element.animation === 'pop' ? 'spring' : element.animation === 'bounce-in' ? 'bounce' : 'ease-out');
  const typeDur = Math.max(0.45, Math.min(1.6, (element.text?.length ?? 0) * 0.032));
  const { tl } = layerTimeline(element, sceneDuration, resolvedEasing, delay, animDuration, typeDur);
  return { duration: tl.duration(), labels: { ...tl.labels } };
}
const remap = (progress: number, from: number, to: number) =>
  interpolate(progress, [0, 1], [from, to], { extrapolateLeft: 'extend', extrapolateRight: 'extend' });

/**
 * Computes deterministic entrance + continuous loop + exit animation transforms for a canvas element.
 * Entrance/exit progress comes from the cached GSAP timeline above,
 * seeked to sceneLocalTime; property values are Remotion interpolate()
 * mappings of that progress. Loop motion stays analytic (sine phase).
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
  const typeDur = Math.max(0.45, Math.min(1.6, (element.text?.length ?? 0) * 0.032));
  const { tl, state } = layerTimeline(element, sceneDuration, resolvedEasing, delay, animDuration, typeDur);
  tl.seek(Math.max(0, Math.min(Math.max(sceneDuration, delay + animDuration), sceneLocalTime || 0)), false);

  // 1. Entrance animation (GSAP timeline 'in' tween, Remotion-mapped)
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
    const eased = state.enter;
    const hasOvershootOrBounce =
      resolvedEasing === 'elastic' || resolvedEasing === 'spring' || resolvedEasing === 'bounce';
    // Overshoot/bounce curves cross 1 early, so opacity follows its own
    // smooth expo fade instead of a capped linear ramp (which kinked at the cap).
    const alphaCurve = hasOvershootOrBounce
      ? interpolate(state.enterRaw, [0, 1], [0, 1], { easing: easeOutExpo, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : Math.max(0, Math.min(1, eased));

    switch (element.animation) {
      case 'fade':
        opacity = baseOpacity * alphaCurve;
        if (hasOvershootOrBounce) scale = remap(eased, 0.94, 1);
        break;
      case 'slide-up':
        opacity = baseOpacity * alphaCurve;
        translateY = remap(eased, 18, 0);
        break;
      case 'slide-down':
        opacity = baseOpacity * alphaCurve;
        translateY = remap(eased, -18, 0);
        break;
      case 'slide-left':
        opacity = baseOpacity * alphaCurve;
        translateX = remap(eased, 22, 0);
        break;
      case 'slide-right':
        opacity = baseOpacity * alphaCurve;
        translateX = remap(eased, -22, 0);
        break;
      case 'pop':
        opacity = baseOpacity * alphaCurve;
        scale = remap(eased, 0.86, 1);
        break;
      case 'zoom-in':
        opacity = baseOpacity * alphaCurve;
        scale = remap(eased, 0.78, 1);
        break;
      case 'rotate-in':
        opacity = baseOpacity * alphaCurve;
        scale = remap(eased, 0.88, 1);
        rotationDelta = remap(eased, -12, 0);
        break;
      case 'bounce-in':
        opacity = baseOpacity * alphaCurve;
        translateY = remap(eased, -24, 0);
        scale = remap(eased, 0.92, 1);
        break;
      case 'blur-in':
        opacity = baseOpacity * alphaCurve;
        blurPx = Math.max(0, remap(Math.min(1, eased), 6, 0));
        scale = remap(eased, 1.035, 1);
        break;
      case 'typewriter':
        visibleTextLength = Math.ceil((element.text?.length ?? 0) * state.type);
        break;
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
        translateY += wave * 9;
        break;
      case 'pulse':
        scale *= 1 + wave * 0.035;
        break;
      case 'bob':
        translateY += ((1 - Math.cos(t * Math.PI * 3.2)) / 2) * -11; // smooth bob, no velocity cusp
        break;
      case 'sway':
        rotationDelta += wave * 2.8;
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

  // 3. Exit animation in final 0.45s of scene (GSAP timeline 'out'
  // tween progress, Remotion-mapped; exits accelerate away rather
  // than replaying the entrance decelerate).
  const exit = element.exitAnimation ?? 'none';
  if (exit !== 'none' && sceneDuration > 0.8 && state.exit > 0) {
    const exitEase = interpolate(state.exit, [0, 1], [0, 1], { easing: (t) => Math.pow(t, 2.2) });
    const exitFade = interpolate(state.exit, [0, 1], [0, 1], { easing: (t) => Math.pow(t, 1.7) });
    switch (exit) {
      case 'fade-out':
        opacity *= 1 - exitFade;
        break;
      case 'slide-down-out':
        opacity *= 1 - exitFade;
        translateY += remap(exitEase, 0, 20);
        break;
      case 'zoom-out':
        opacity *= 1 - exitFade;
        scale *= Math.max(0.1, remap(exitEase, 1, 0.82));
        break;
      case 'slide-right-out':
        opacity *= 1 - exitFade;
        translateX += remap(exitEase, 0, 24);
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
