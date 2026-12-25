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

/**
 * Layer easing family: sine curves, same family the bridge
 * transitions use. The old quart/expo/quint set peaked at
 * 4-5x average velocity (measured: ease-in 3.99 at the land,
 * ease-out 4.21 on the first frame, ease-in-out 4.97 at the
 * midpoint, with only 0.4-1.6% travel in the first quarter) —
 * a layer sat stuck, then rushed, then stopped dead. That is
 * the jitter Alisha kept seeing, inside every layer. Sine
 * peaks at ~1.57x, departs and lands at zero velocity where
 * the character wants it, and still reads clearly: ease-in
 * accelerates like weight, ease-out arrives and settles,
 * ease-in-out is gentle at both ends.
 */
function easeInSine(t: number): number {
  return 1 - Math.cos((t * Math.PI) / 2);
}

/**
 * Ease-in ENTRANCE curve: back-loaded like sine-in (33% of
 * travel by midpoint, accelerating like weight — PulseCut
 * directs it for descent slide-down), but it lands at rest.
 * Sine-in's velocity is maximal at t=1 (1.57x mean), so the
 * layer travelled 4.76% of its whole entrance in the last
 * 60fps frame of a 0.55s entrance and then stopped dead —
 * a fully-visible velocity teleport at the land, the same
 * flaw fixed for story/graph departures. Warping the raised
 * cosine by t^1.35 keeps the back-loaded character, peaks
 * ~1.79x mid-entrance, and brings first/last-frame travel
 * to ~0.02% / ~0.41%. Exit slide keeps plain sine-in: it
 * accelerates away and the scene cuts at its end, so there
 * is no land to soften.
 */
function easeInSettle(t: number): number {
  return (1 - Math.cos(Math.PI * Math.pow(t, 1.35))) / 2;
}

/**
 * Ease-out ENTRANCE curve: front-loaded like sine-out (70% of
 * travel by midpoint, arriving and settling — it is the
 * default directed entrance), but it departs gently. Sine-out
 * velocity is maximal at t=0 (1.57x mean), so a layer at rest
 * — invisible before its delay, or held flat before a key
 * segment — teleported to full speed in one frame, travelling
 * 4.76% of its whole entrance in the first 60fps frame of a
 * 0.55s entrance. The quintic below departs at 0.6x mean,
 * peaks ~1.65x early, keeps the 70%-by-midpoint character,
 * lands at rest, and brings first-frame travel to ~2.1%.
 */
function easeOutDepart(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * (0.6 + t * (3.4 + t * (-3.8 + 0.8 * t * t)));
}

function easeInOutSine(t: number): number {
  return (1 - Math.cos(t * Math.PI)) / 2;
}

/**
 * Spring released from rest (zero initial velocity), same
 * damped spring as MotionComposer's key easing. The old
 * easeOutBack form started at 4.2x average velocity and
 * travelled 75% in the first quarter — a joy pop teleported
 * most of the way on its first frames. This overshoots the
 * same ~5.7%, peaks ~2.9x, and settles by the end.
 */
function springSettle(t: number): number {
  return 1 - Math.exp(-4 * t) * (Math.cos(4.676 * t) + 0.8554 * Math.sin(4.676 * t)) - 0.01624 * t;
}

/**
 * Elastic released from rest, same true damped spring as
 * springSettle but looser (zeta 0.5, ~1.2 visible cycles):
 * overshoots ~17%, dips ~2% under, settles by the end. The
 * stock easings.net elastic it replaces was not released from
 * rest — initial velocity 6.9x average, peak 15.4x, 35% of
 * the whole travel inside the first 60fps frame of a 0.55s
 * entrance and 37% overshoot. That is a teleport, and this
 * easing is not only hand-picked: PulseCut directs it
 * whenever a motion plan asks for overshoot >= 0.1, so
 * directed scenes were lurching. Now peak velocity ~4.7x,
 * first frame ~3% of travel, still clearly more playful
 * than spring's 5.7% overshoot.
 */
function easeOutElastic(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.exp(-4.3301 * t) * (Math.cos(7.5 * t) + 0.57735 * Math.sin(7.5 * t)) + 0.01169 * t;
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
 * 'ease-out' departs gently, arrives early and settles (monotonic); 'spring'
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
      return easeInSettle(clamped);
    case 'ease-out':
      return easeOutDepart(clamped);
    case 'ease-in-out':
      return easeInOutSine(clamped);
    case 'spring':
      return springSettle(clamped);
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
  element: Pick<CanvasElement, 'animation' | 'easing' | 'animDuration' | 'delay' | 'text' | 'exitAnimation' | 'exitDuration'>,
  sceneDuration: number,
  resolvedEasing: MotionEasing,
  delay: number,
  animDuration: number,
  typeDur: number,
) {
  const exit = element.exitAnimation ?? 'none';
  // Exit window: directed layers carry an emotion-paced
  // exitDuration (grief lingers ~0.8s, urgency leaves in
  // ~0.3s); undirected layers keep the historic 0.45s.
  // Capped so an exit can never eat the scene it leaves.
  const exitDur = Math.max(0.2, Math.min(element.exitDuration ?? 0.45,
    Math.max(0.2, sceneDuration * 0.4)));
  const key = [element.animation, resolvedEasing, animDuration, delay, exit, exitDur, sceneDuration, typeDur].join('|');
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
      // Typing is a constant rate. The entrance easing used to
      // drive it, so ease-out sine typed 38% of the characters
      // in the first quarter and 8% in the last — a rush, then
      // a crawl, never like typing. Linear keeps chars/second
      // steady from first letter to last.
      tl.to(state, { type: 1, duration: typeDur, ease: 'none' }, delay);
    }
  }
  if (exit !== 'none' && sceneDuration > 0.8) {
    tl.addLabel('out', sceneDuration - exitDur);
    tl.to(state, { exit: 1, duration: exitDur, ease: 'none' }, sceneDuration - exitDur);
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
/**
 * Grapheme-safe typewriter reveal length, in UTF-16 code units
 * (the unit every painter slices with).
 *
 * The reveal used to be ceil(text.length * progress) code units,
 * so it sliced straight through grapheme clusters: Bengali
 * "ক্ষমা" (5 code units, 2 graphemes) revealed as "ক্", "ক্ষ",
 * "ক্ষম" — broken conjuncts and a dangling vowel sign on screen
 * for whole frames — Devanagari "नमस्ते" split its स्ते cluster,
 * and an emoji revealed as a lone surrogate half. The lyric
 * typewriter was made grapheme-safe earlier; the layer
 * typewriter was not. Progress now counts graphemes (ceil, so
 * completion timing is unchanged) and returns the code-unit
 * length of that grapheme prefix, so preview and export slices
 * always land on a cluster boundary. The typing-rate duration
 * below counts graphemes too: code units made Indic lines type
 * ~2.5x slower per visible character than Latin ones.
 */
const graphemeSegmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;
export function typewriterGraphemes(text: string): string[] {
  if (!text) return [];
  return graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(text), (s) => s.segment)
    : Array.from(text);
}
export function typewriterVisibleLength(text: string, progress: number): number {
  const parts = typewriterGraphemes(text);
  if (!parts.length) return 0;
  const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const count = Math.ceil(parts.length * p);
  let length = 0;
  for (let i = 0; i < count; i++) length += parts[i].length;
  return length;
}
/**
 * Typewriter duration fitted to the scene it must finish in.
 * The old fixed 0.45-1.6s ignored delay and exit: a long line
 * starting at 1s in a 2s scene was still typing as the exit
 * faded it, and the full text was never readable for one
 * frame. Desired rate (~31 chars/s) is kept when it fits;
 * otherwise typing compresses so the complete line lands
 * before the exit window with a readable hold reserved.
 */
function typewriterDuration(
  element: Pick<CanvasElement, 'text' | 'exitAnimation' | 'exitDuration'>,
  sceneDuration: number,
  delay: number,
): number {
  const desired = Math.max(0.45, Math.min(1.6, typewriterGraphemes(element.text ?? '').length * 0.032));
  if (!(sceneDuration > 0)) return desired;
  const exit = element.exitAnimation ?? 'none';
  const exitDur = exit !== 'none' && sceneDuration > 0.8
    ? Math.max(0.2, Math.min(element.exitDuration ?? 0.45, Math.max(0.2, sceneDuration * 0.4)))
    : 0;
  const holdReserve = Math.min(0.4, Math.max(0.12, sceneDuration * 0.12));
  const available = sceneDuration - delay - exitDur - holdReserve;
  // A cue word landing almost at the cut cannot type and hold;
  // floor keeps it a reveal, not a single-frame dump.
  return Math.max(0.18, Math.min(desired, available));
}

/**
 * Entrance duration fitted to the scene it must land in, the same
 * fitting typewriterDuration does for typing. A layer cued late
 * (delay 1.2s, entrance 0.55s, 2s scene, slide-down exit from
 * 1.55s) was still sliding up while the exit slid it down: peak
 * opacity measured 0.907 — it never fully arrived — and
 * translateY reversed mid-flight (2.47 -> 1.58 -> 4.68) as the
 * two motions fought. The entrance now compresses so it lands
 * before the exit window with a short readable hold; roomy
 * scenes keep the authored duration untouched, and the 0.18s
 * floor keeps a cue at the cut a reveal, not a dump.
 */
function fittedEntranceDuration(
  element: Pick<CanvasElement, 'exitAnimation' | 'exitDuration'>,
  sceneDuration: number,
  delay: number,
  desired: number,
): number {
  const exit = element.exitAnimation ?? 'none';
  if (!(sceneDuration > 0)) return desired;
  // No-exit layers were exempt from fitting, so a layer cued at
  // 1.8s in a 2.2s scene with a 0.55s entrance was still at
  // 92% opacity, 0.6px short of its place, when the cut took
  // it — it never fully arrived in its own scene. The scene
  // end is a wall whether or not an exit leans on it: fit to
  // the end (minus a short readable hold) in both cases.
  const exitDur = exit !== 'none' && sceneDuration > 0.8
    ? Math.max(0.2, Math.min(element.exitDuration ?? 0.45,
      Math.max(0.2, sceneDuration * 0.4)))
    : 0;
  const holdReserve = Math.min(0.25, Math.max(0.08, sceneDuration * 0.08));
  const available = sceneDuration - delay - exitDur - holdReserve;
  return Math.max(0.18, Math.min(desired, available));
}

/** GSAP timeline structure for a layer (labels/duration), for tests/diagnostics. */
export function layerTimelineInfo(
  element: Pick<CanvasElement, 'animation' | 'easing' | 'animDuration' | 'delay' | 'text' | 'exitAnimation' | 'exitDuration'>,
  sceneDuration = 4,
) {
  const delay = Math.max(0, element.delay ?? 0);
  const animDuration = fittedEntranceDuration(element, sceneDuration, delay,
    Math.max(0.18, element.animDuration ?? 0.55));
  const resolvedEasing: MotionEasing = element.easing ??
    (element.animation === 'pop' ? 'spring' : element.animation === 'bounce-in' ? 'bounce' : 'ease-out');
  const typeDur = typewriterDuration(element, sceneDuration, delay);
  const { tl } = layerTimeline(element, sceneDuration, resolvedEasing, delay, animDuration, typeDur);
  return { duration: tl.duration(), labels: { ...tl.labels } };
}
const remap = (progress: number, from: number, to: number) =>
  interpolate(progress, [0, 1], [from, to], { extrapolateLeft: 'extend', extrapolateRight: 'extend' });

/**
 * Spin-loop angle with spin-up from rest. The old form fed the
 * hashed breathing phase straight into the angle —
 * (elapsed*speed + phase/100) * 48 — so at the layer's delay
 * frame the rotation teleported by up to ~301 degrees (phase
 * 627 -> 300.96deg; id 'hero' -> 271.7deg) and was already at
 * full 48deg/s. With no entrance that pop was fully visible;
 * with one, the emblem entered rotated sideways. A spin cannot
 * be amplitude-enveloped like float/pulse (that snaps it
 * backwards), so the RATE ramps instead: smoothstep 0 -> 1
 * over 0.9 spin-seconds, integrated analytically — the same
 * mechanism spin-up vector/animated graphics use. Angle is
 * exactly 0 at the delay, rate reaches the steady 48*speed
 * deg/s with a constant half-ramp lag, and it keeps spinning
 * through the exit (a spinning thing spins until it leaves).
 */
export function spinLoopAngleDeg(elapsedSec: number, loopSpeed = 1): number {
  if (!Number.isFinite(elapsedSec) || elapsedSec <= 0) return 0;
  const speed = Math.max(0.25, Number.isFinite(loopSpeed) ? loopSpeed : 1);
  const spinSec = elapsedSec * speed;
  const ramp = 0.9;
  const integrated = spinSec >= ramp
    ? spinSec - ramp / 2
    : ramp * ((spinSec / ramp) ** 3 - 0.5 * (spinSec / ramp) ** 4);
  return (48 * integrated) % 360;
}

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
    | 'exitDuration'
  > & { id?: string },
  sceneLocalTime: number,
  sceneDuration = 4
): AnimationFrameState {
  const baseOpacity = element.opacity ?? 1;
  const delay = Math.max(0, element.delay ?? 0);
  const desiredEntrance = Math.max(0.18, element.animDuration ?? 0.55);
  const animDuration = fittedEntranceDuration(element, sceneDuration, delay,
    desiredEntrance);
  // A late cue compresses the entrance to the 0.18s floor, but
  // the travel stayed full-size: probe (slide-left, bounce
  // easing, delay 0.72 in a 1.2s scene) measured 10.4px in one
  // 60fps frame — the whole 24px arrival in ~11 frames reads
  // as a teleport, not an entrance. Amplitude scales with the
  // fitted duration so peak velocity stays at the authored
  // entrance's; the 0.3 floor keeps the direction hint. Roomy
  // scenes (fitted == desired) are untouched.
  const entranceAmp = Math.max(0.3, Math.min(1, animDuration / desiredEntrance));
  // Per-object travel variety (owner: same motion every scene):
  // the same cast entrance/exit kind travels a hashed 0.78-1.0x
  // distance per layer id, so two slide-ups in neighbouring
  // scenes never arrive with identical gesture size.
  let travelHash = 0;
  const travelSeed = element.id ?? '';
  for (let i = 0; i < travelSeed.length; i++) travelHash = (travelHash * 31 + travelSeed.charCodeAt(i)) % 997;
  const travelFactor = travelSeed ? 0.78 + (travelHash % 100) / 450 : 1;
  const travel = (px: number) => px * entranceAmp * travelFactor;
  // Scale gestures vary per object too: pop/zoom/rotate/blur
  // used the identical start scale in every scene while slides
  // already travelled a hashed distance (owner: motion same
  // in every scene). No id keeps the authored scale exactly.
  const scaleFrom = (s: number) => 1 + (s - 1) * entranceAmp * travelFactor;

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
  const typeDur = typewriterDuration(element, sceneDuration, delay);
  const { tl, state } = layerTimeline(element, sceneDuration, resolvedEasing, delay, animDuration, typeDur);
  tl.seek(Math.max(0, Math.min(Math.max(sceneDuration, delay + animDuration), sceneLocalTime || 0)), false);

  // 1. Entrance animation (GSAP timeline 'in' tween, Remotion-mapped)
  if (element.animation !== 'none') {
    const elapsed = sceneLocalTime - delay;
    if (elapsed <= 0) {
      // The pre-delay pose is the entrance's exact start pose,
      // not identity: slide/bounce layers used to sit at 0
      // offset before their cue and teleport 18-24px to the
      // entrance offset on the first frame after it (probe:
      // 24px in one 60fps frame). Opacity is 0 in playback,
      // but the paused ghost/edit view and bridge lead show
      // this pose, so the jump was visible there. Fade with
      // an overshoot easing also starts scaled (see switch).
      const overshootFade = element.animation === 'fade' &&
        (resolvedEasing === 'elastic' || resolvedEasing === 'spring' || resolvedEasing === 'bounce');
      return {
        opacity: 0,
        translateX:
          element.animation === 'slide-left' ? travel(24)
          : element.animation === 'slide-right' ? travel(-24)
          : 0,
        translateY:
          element.animation === 'slide-up' ? travel(18)
          : element.animation === 'slide-down' ? travel(-18)
          : element.animation === 'bounce-in' ? travel(-22)
          : 0,
        scale:
          element.animation === 'pop'
            ? scaleFrom(0.95)
            : element.animation === 'zoom-in' || overshootFade
            ? scaleFrom(0.94)
            : element.animation === 'rotate-in'
            ? scaleFrom(0.96)
            : element.animation === 'bounce-in'
            ? scaleFrom(0.96)
            : element.animation === 'blur-in'
            ? scaleFrom(1.015)
            : 1,
        rotationDelta: element.animation === 'rotate-in' ? travel(-4) : 0,
        blurPx: element.animation === 'blur-in' ? travel(6) : 0,
        visibleTextLength: element.animation === 'typewriter' ? 0 : undefined,
      };
    }
    const eased = state.enter;
    const hasOvershootOrBounce =
      resolvedEasing === 'elastic' || resolvedEasing === 'spring' || resolvedEasing === 'bounce';
    // Overshoot/bounce curves cross 1 early, so opacity follows its own
    // smooth ease-out fade instead of a capped linear ramp (which kinked at the cap).
    const alphaCurve = hasOvershootOrBounce
      ? interpolate(state.enterRaw, [0, 1], [0, 1], { easing: easeOutDepart, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : Math.max(0, Math.min(1, eased));

    switch (element.animation) {
      case 'fade':
        opacity = baseOpacity * alphaCurve;
        if (hasOvershootOrBounce) scale = remap(eased, scaleFrom(0.94), 1);
        break;
      // Entrance travel 18-24px (owner 2026-12-24 evening: the
      // 8-10px overcorrection read as no entrance at all).
      // Clearly seen arrival, still calm — not a showcase slide.
      case 'slide-up':
        opacity = baseOpacity * alphaCurve;
        translateY = remap(eased, travel(18), 0);
        break;
      case 'slide-down':
        opacity = baseOpacity * alphaCurve;
        translateY = remap(eased, travel(-18), 0);
        break;
      case 'slide-left':
        opacity = baseOpacity * alphaCurve;
        translateX = remap(eased, travel(24), 0);
        break;
      case 'slide-right':
        opacity = baseOpacity * alphaCurve;
        translateX = remap(eased, travel(-24), 0);
        break;
      case 'pop':
        opacity = baseOpacity * alphaCurve;
        scale = remap(eased, scaleFrom(0.95), 1);
        break;
      case 'zoom-in':
        opacity = baseOpacity * alphaCurve;
        scale = remap(eased, scaleFrom(0.94), 1);
        break;
      case 'rotate-in':
        opacity = baseOpacity * alphaCurve;
        scale = remap(eased, scaleFrom(0.96), 1);
        rotationDelta = remap(eased, travel(-4), 0);
        break;
      case 'bounce-in':
        opacity = baseOpacity * alphaCurve;
        translateY = remap(eased, travel(-22), 0);
        scale = remap(eased, scaleFrom(0.96), 1);
        break;
      case 'blur-in':
        opacity = baseOpacity * alphaCurve;
        blurPx = Math.max(0, remap(Math.min(1, eased), travel(6), 0));
        scale = remap(eased, scaleFrom(1.015), 1);
        break;
      case 'typewriter':
        visibleTextLength = typewriterVisibleLength(element.text ?? '', state.type);
        break;
    }
  }

  // 2. Continuous loop motion, enveloped to the HOLD: living
  // motion belongs between entrance and exit. The loop used to
  // run at full amplitude from the delay onward — a relation
  // object floated ±9px while it was still sliding in, and kept
  // bobbing against its own exit slide. Three motions fighting
  // on one layer is jitter, not life. Amplitude now rises over
  // the entrance's last quarter and is gone by mid-exit, so the
  // entrance lands clean, the hold breathes, the exit leaves.
  const loop = element.loopAnimation ?? 'none';
  if (loop !== 'none' && sceneLocalTime >= delay) {
    const smooth01 = (v: number) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };
    // Onset ramp from the delay itself: with animation 'none'
    // enterRaw is 1 from the start, so the envelope was fully
    // open at the delay frame and every loop teleported to its
    // hashed phase offset in one frame — float up to 9px, bob
    // 11px, heartbeat scale 7%, sway 2.8deg. Amplitude now
    // grows from exactly 0 over 0.45s (zero slope at onset);
    // with an entrance the enterRaw term still owns the timing
    // and this ramp is long finished by the hold.
    // Owner verdict live 9638a16: "no animation at all, no
    // motion at all." Probe: a word-cued object (delay 0.6s)
    // in a 1.3s scene — the common short explainer line — had
    // a float range of only ~2px: the fixed 0.45s onset ramp
    // plus the exit envelope ate the whole hold, so the loop
    // never opened. The ramp now scales with the hold that
    // actually exists (scene minus delay minus exit), floor
    // 0.22s so onset still grows from 0 with zero slope — no
    // teleport returns. Roomy scenes keep the 0.45s ramp.
    const holdSec = Math.max(0.1, sceneDuration - delay
      - (element.exitAnimation && element.exitAnimation !== 'none'
        ? (element.exitDuration ?? 0.45) : 0));
    const loopRamp = Math.min(0.45, Math.max(0.22, holdSec * 0.5));
    // Entrance term in time, rate-capped: with a compressed
    // 0.18s entrance the enterRaw term opened the envelope in
    // ~3 frames and the loop stepped ~1.9px/frame at onset.
    const loopEnv = (element.animation === 'none' ? 1
        : smooth01((sceneLocalTime - delay - animDuration * 0.55)
          / Math.max(animDuration * 0.25, loopRamp * 0.35)))
      * (1 - smooth01(state.exit / 0.5))
      * smooth01((sceneLocalTime - delay - animDuration * 0.35) / loopRamp);
    // Individual life: each character/object breathes on its own phase
    // (hashed from its id) so layers never bob in lockstep, and amplitudes
    // stay subtle — the old 7-10px generic float read as forced motion.
    let phase = 0;
    const seed = element.id ?? '';
    for (let i = 0; i < seed.length; i++) phase = (phase * 31 + seed.charCodeAt(i)) % 628;
    // Short scene, late cue: the float period (1.43s) is
    // longer than the whole visible window, so only a flat
    // slice of the wave showed (~2px — "no motion"). Tempo
    // scales so roughly a full breath fits the window, cap
    // 1.8x (peak float velocity stays under 0.6px/frame at
    // 60fps — living, not jitter). Roomy scenes unchanged.
    const loopTempo = Math.max(1, Math.min(2.4,
      1.35 / Math.max(0.3, sceneDuration - delay)));
    // Phase offset is small (±0.08s): a full hashed phase put
    // the wave near its peak at the delay, so the opening
    // envelope stepped ~1.9px/frame in a short scene. Layers
    // still breathe offset from each other (and land on
    // different spoken words), but every loop starts near
    // rest and grows — visible without a pop.
    const phaseOff = (phase / 628 - 0.5) * 0.16;
    const loopElapsed = Math.max(0, sceneLocalTime - delay - animDuration * 0.5);
    const t = loopElapsed * Math.max(0.25, element.loopSpeed ?? 1) + phaseOff;
    // Owner verdict live a9351b8 (2026-12-24 21:40 IST): "The
    // most hated thing is the motion parts" — same in every
    // scene, too much AND too little AND jerky. Measured over
    // 15 real scenes: every scene ran the same slot choreography
    // (bob/sway/float rotating by position, speeds 0.91/0.8/0.75),
    // every loop a pure sine — float ±5px on a 1.43s period,
    // bob 6px on a 0.625s period (fast piston), sway rocking
    // whole illustrations (mountain, factory) ±1.6deg with zero
    // translation. A metronome, not life. Feel fix, system level:
    //  - breathing waveform: fundamental + a hashed second
    //    harmonic, so rise and fall are asymmetric and no two
    //    objects share a curve;
    //  - per-object hashed amplitude (0.75-1.0) and period
    //    (0.85-1.25) factors from the layer id, so the same loop
    //    kind never moves identically in two scenes;
    //  - slower base period (1.43s -> ~2.2s; short scenes keep
    //    the tempo compensation so motion stays visible);
    //  - sway calmed to ~1.15deg with a small coupled drift so
    //    it reads as weight shifting, not a rocking sign;
    //  - float gains a slight phase-shifted x so it traces a
    //    shallow ellipse instead of a vertical piston line.
    const ampFactor = seed ? 0.72 + ((phase * 37) % 100) / 385 : 1;
    const periodFactor = seed ? 0.78 + ((phase * 53) % 100) / 185 : 1;
    const harmonic = seed ? 0.12 + ((phase * 29) % 100) / 357 : 0.22;
    // Short window: start the breath near its trough so the
    // visible slice still travels (envelope grows from 0, so
    // no pop), and boost amplitude a little — a 0.7s hold at
    // roomy amplitude measured only ~2px range ("no motion").
    const shortBoost = Math.max(1, Math.min(1.9,
      2.0 / Math.max(0.3, sceneDuration - delay)));
    const wavePhase = (loopElapsed
      * Math.max(0.25, element.loopSpeed ?? 1) * loopTempo / periodFactor
      + phaseOff) * Math.PI * 1.12
      - Math.min(1.1, Math.max(0, loopTempo - 1) * 0.85);
    const wave = (Math.sin(wavePhase)
      + harmonic * Math.sin(wavePhase * 2 + 1.3)) / (1 + harmonic);
    const waveX = (Math.sin(wavePhase - Math.PI / 2.6)
      + harmonic * Math.sin(wavePhase * 2 + 0.4)) / (1 + harmonic);
    // Owner verdict 2026-12-24: forcibly animated. Loop
    // amplitudes were object-showcase scale (float ±9px = 18px
    // peak-to-peak, bob 11px, sway 2.8deg, heartbeat +7%) —
    // every living layer visibly heaved. Now a breath, not a
    // gesture: roughly half, still clearly alive in the hold.
    switch (loop) {
      case 'float':
        translateY += wave * 5 * ampFactor * shortBoost * loopEnv;
        translateX += waveX * 1.8 * ampFactor * shortBoost * loopEnv;
        break;
      case 'pulse':
        scale *= 1 + wave * 0.02 * ampFactor * loopEnv;
        break;
      case 'bob':
        // Period ~1.33s (was 0.625s piston), per-object period.
        translateY += ((1 - Math.cos(t * Math.PI * 1.5 * loopTempo / periodFactor)) / 2) * -6 * ampFactor * shortBoost * loopEnv;
        translateX += waveX * 1.1 * ampFactor * loopEnv;
        break;
      case 'sway':
        rotationDelta += wave * 1.6 * ampFactor * shortBoost * loopEnv;
        translateX += waveX * 1.4 * ampFactor * loopEnv;
        break;
      case 'spin-slow':
        // Rotation accumulates; enveloping it would snap the
        // wheel backwards. A spinning thing spins until it
        // leaves — but it spins UP from rest at its delay,
        // upright, with no hashed-phase teleport (see
        // spinLoopAngleDeg).
        rotationDelta += spinLoopAngleDeg(
          sceneLocalTime - delay,
          Math.max(0.25, element.loopSpeed ?? 1),
        );
        break;
      case 'heartbeat': {
        // Per-object pace/strength like every other loop:
        // heartbeat and shimmer ran the identical curve at the
        // identical rate in every scene.
        const beat = Math.pow(Math.max(0,
          Math.sin(t * Math.PI * 2.1 / periodFactor)), 6);
        scale *= 1 + beat * 0.04 * ampFactor * loopEnv;
        break;
      }
      case 'shimmer':
        opacity *= 1 - loopEnv * ampFactor * (0.14 - 0.07 * (1 + wave));
        break;
    }
  }

  // 3. Exit animation in the final exit window of the scene (GSAP timeline 'out'
  // tween progress, Remotion-mapped; exits accelerate away rather
  // than replaying the entrance decelerate). Same sine family as
  // entrance/bridge: the old pow curves peaked at 2.2x velocity
  // at the cut and dropped 39% of opacity in the final quarter,
  // so a layer lingered, then vanished in the last frames.
  // Sine-in still gathers speed leaving (peak ~1.57x); the fade
  // is sine in-out, gentle at both ends, half gone at midpoint.
  const exit = element.exitAnimation ?? 'none';
  if (exit !== 'none' && sceneDuration > 0.8 && state.exit > 0) {
    const exitEase = interpolate(state.exit, [0, 1], [0, 1], { easing: easeInSine });
    const exitFade = interpolate(state.exit, [0, 1], [0, 1], { easing: easeInOutSine });
    switch (exit) {
      case 'fade-out':
        opacity *= 1 - exitFade;
        break;
      // Owner 2026-12-24: forced animation / too much zoom. Exits
      // were still 2-3x the entrance family (slide-out 20/24px vs
      // slide-in 8/10px, zoom-out to 0.82 vs zoom-in from 0.94),
      // so every layer left with a bigger gesture than it arrived
      // with. Exit travel now matches the entrance scale — the
      // fade carries the leave, the move only hints direction.
      case 'slide-down-out':
        opacity *= 1 - exitFade;
        translateY += remap(exitEase, 0, 18 * travelFactor);
        break;
      case 'zoom-out':
        opacity *= 1 - exitFade;
        scale *= Math.max(0.1, remap(exitEase, 1, 1 - 0.06 * travelFactor));
        break;
      case 'slide-right-out':
        opacity *= 1 - exitFade;
        translateX += remap(exitEase, 0, 24 * travelFactor);
        break;
      // Exit family completed (owner 2026-12-24: entrance/exit
      // not good, same animation on every object). Entrances
      // had ten kinds, exits four — a rising thing could not
      // leave upward, a turning thing could not turn out, so
      // every leave collapsed to fade/down/right. Same calm
      // travel as the entrance family; fade carries the leave.
      case 'slide-up-out':
        opacity *= 1 - exitFade;
        translateY += remap(exitEase, 0, -18 * travelFactor);
        break;
      case 'slide-left-out':
        opacity *= 1 - exitFade;
        translateX += remap(exitEase, 0, -24 * travelFactor);
        break;
      case 'rotate-out':
        opacity *= 1 - exitFade;
        rotationDelta += remap(exitEase, 0, 4 * travelFactor);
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
 *
 * Architecture (owner 2026-12-24): the background is its own
 * full-bleed layer and the frame never exposes bare ground.
 * The old size cap (96x92) broke that the moment she touched a
 * full-frame layer on stage: resizing the 100x100 backdrop —
 * even dragging the handle outward — instantly shrank it to
 * 96x92, the 103% overscan effect layer to 96x92, and a
 * 100-wide ground band to 96, leaving a bare strip at the
 * frame edge. The shrunken width also fed the position clamp,
 * so dragging the backdrop sideways moved it to x=4 and exposed
 * the left edge. Sizes are now preserved up to a generous cap,
 * and a layer at least frame-sized on an axis can only move
 * within its overscan on that axis (a 100-wide backdrop stays
 * at x=0; the 103% effect may shift between -3 and 0, always
 * covering). The old minimums made small layers jump bigger
 * when resized (letterbox bars are 4.5 tall), so the floor is
 * just a positive size.
 */
/**
 * Rotated frame coverage, in pixel space (frame aspect x 1).
 * A frame-covering layer turned even 15° bares all four frame
 * corners: position alone cannot fix that, because the rotated
 * rectangle's edges cut across the corners however it is
 * centred — at 16:9 a 100x100 backdrop needs about 1.43x size
 * to cover again. The centre offset from the frame centre,
 * read in the layer's own rotated axes (p, q), is what decides
 * coverage: the frame corners reach U along the layer's width
 * axis and V along its height axis, so the layer covers
 * exactly when |p| <= w/2 - U and |q| <= h/2 - V. That one
 * judgement drives the rotate scale-up, the centre clamp every
 * placement path shares, and the typed-size floor, so a turned
 * backdrop can never quietly bare the frame again.
 */
function coveringRotation(
  el: { x: number; y: number; width: number; height: number },
  rotation: number,
  aspect: number
) {
  if (el.width < 100 || el.height < 100) return null;
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = ((el.x + el.width / 2) / 100 - 0.5) * aspect;
  const dy = (el.y + el.height / 2) / 100 - 0.5;
  const p = dx * cos + dy * sin;
  const q = -dx * sin + dy * cos;
  const U = (aspect * Math.abs(cos) + Math.abs(sin)) / 2;
  const V = (aspect * Math.abs(sin) + Math.abs(cos)) / 2;
  const wPx = (el.width / 100) * aspect;
  const hPx = el.height / 100;
  return {
    cos,
    sin,
    p,
    q,
    scale: Math.max(1, (2 * (U + Math.abs(p))) / wPx, (2 * (V + Math.abs(q))) / hPx),
    minWidth: (200 * (U + Math.abs(p))) / aspect,
    minHeight: 200 * (V + Math.abs(q)),
    pBound: wPx / 2 - U,
    qBound: hPx / 2 - V,
  };
}

/**
 * Centre clamped to where a rotated covering layer still
 * covers every frame corner, or null when the layer is too
 * small to cover at any centre (the rotate path enlarges it;
 * a drag cannot). The offset clamps in the layer's own axes,
 * so the layer slides the minimum needed along the direction
 * that bares a corner and no further.
 */
function clampCoveringCentre(
  x: number,
  y: number,
  width: number,
  height: number,
  rotation: number,
  aspect: number
): { x: number; y: number } | null {
  const info = coveringRotation({ x, y, width, height }, rotation, aspect);
  if (!info || info.pBound < 0 || info.qBound < 0) return null;
  const p = Math.max(-info.pBound, Math.min(info.pBound, info.p));
  const q = Math.max(-info.qBound, Math.min(info.qBound, info.q));
  const dx = p * info.cos - q * info.sin;
  const dy = p * info.sin + q * info.cos;
  return {
    x: Number((((dx / aspect + 0.5) * 100) - width / 2).toFixed(2)),
    y: Number((((dy + 0.5) * 100) - height / 2).toFixed(2)),
  };
}

/**
 * Single-axis form of the coverage clamp for align and typed
 * X/Y: only the named axis moves, the other stays exactly
 * where she put it, even when that means the axis cannot move
 * at all — a backdrop at its exact covering size rests under
 * align-left rather than sliding diagonally to satisfy it.
 * Returns the clamped position on that axis, or null when the
 * layer is too small to cover at any centre.
 */
function clampCoveringAxis(
  el: { x: number; y: number; width: number; height: number },
  axis: 'x' | 'y',
  target: number,
  rotation: number,
  aspect: number
): number | null {
  const info = coveringRotation(el, rotation, aspect);
  if (!info || info.pBound < 0 || info.qBound < 0) return null;
  const dx = ((el.x + el.width / 2) / 100 - 0.5) * aspect;
  const dy = (el.y + el.height / 2) / 100 - 0.5;
  // p and q are linear in the moving offset; each bound gives
  // an interval for it, and the axis may move inside both.
  let lo = -Infinity;
  let hi = Infinity;
  const constrain = (coef: number, rest: number, bound: number) => {
    if (Math.abs(coef) < 1e-12) return;
    const a = (-bound - rest) / coef;
    const b = (bound - rest) / coef;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  };
  if (axis === 'x') {
    constrain(info.cos, dy * info.sin, info.pBound);
    constrain(-info.sin, dy * info.cos, info.qBound);
    const wanted = ((target + el.width / 2) / 100 - 0.5) * aspect;
    const clamped = Math.max(lo, Math.min(hi, wanted));
    return Number((((clamped / aspect + 0.5) * 100) - el.width / 2).toFixed(2));
  }
  constrain(info.sin, dx * info.cos, info.pBound);
  constrain(info.cos, -dx * info.sin, info.qBound);
  const wanted = (target + el.height / 2) / 100 - 0.5;
  const clamped = Math.max(lo, Math.min(hi, wanted));
  return Number((((clamped + 0.5) * 100) - el.height / 2).toFixed(2));
}

export function clampElementBounds(
  x: number,
  y: number,
  width: number,
  height: number,
  preserve?: { x: number; y: number },
  rotation = 0,
  aspect = 16 / 9
): { x: number; y: number; width: number; height: number } {
  // A covering layer she rotated was enlarged past the 120 cap
  // so its corners still cover; dragging it must not shrink it
  // back under the cap and bare them again.
  const coveringSize = width >= 100 && height >= 100;
  const w = Math.max(1, Math.min(coveringSize ? Math.max(120, width) : 120, width));
  const h = Math.max(1, Math.min(coveringSize ? Math.max(120, height) : 120, height));
  if (rotation && coveringSize) {
    const centred = clampCoveringCentre(x, y, w, h, rotation, aspect);
    if (centred) {
      return { x: centred.x, y: centred.y, width: Number(w.toFixed(2)), height: Number(h.toFixed(2)) };
    }
  }
  // A layer she already placed partly off-frame (a bleed object)
  // keeps that placement while dragged: the allowed range widens
  // to include where it started, so a small drag does not jump
  // it back inside. Frame-covering axes still only move within
  // their overscan, so a backdrop can never expose bare ground.
  // A rotated ordinary layer clamps by the box she sees, not its
  // unrotated box: a 60x10 bar turned 90° is a thin vertical
  // strip, but the unrotated clamp stopped its visual left edge
  // at 27 and its visual right edge at 73 — it could never be
  // dragged to either frame edge — while vertically the strip
  // (visual height 107) slid until only a stub was on stage.
  // The visual box now stays inside the frame (or, when it is
  // frame-sized itself, covers it), with the same bleed-start
  // widening. A frame-covering layer she rotated keeps the
  // overscan rule, so drag never bares the frame behind it.
  const visual = elementVisualSize({ width: w, height: h, rotation }, aspect);
  const clampAxis = (pos: number, size: number, visualSize: number, kept?: number) => {
    if (size >= 100) return Math.max(100 - size, Math.min(0, pos));
    if (!rotation) {
      return Math.max(Math.min(0, kept ?? 0), Math.min(Math.max(100 - size, kept ?? 0), pos));
    }
    const offset = (size - visualSize) / 2;
    const visualPos = pos + offset;
    const keptVisual = kept === undefined ? undefined : kept + offset;
    const lo = visualSize >= 100
      ? Math.min(100 - visualSize, keptVisual ?? 100 - visualSize)
      : Math.min(0, keptVisual ?? 0);
    const hi = visualSize >= 100
      ? Math.max(0, keptVisual ?? 0)
      : Math.max(100 - visualSize, keptVisual ?? 0);
    return Math.max(lo, Math.min(hi, visualPos)) - offset;
  };
  const clampedX = clampAxis(x, w, visual.width, preserve?.x);
  const clampedY = clampAxis(y, h, visual.height, preserve?.y);
  return {
    x: Number(clampedX.toFixed(2)),
    y: Number(clampedY.toFixed(2)),
    width: Number(w.toFixed(2)),
    height: Number(h.toFixed(2)),
  };
}

/** Which corner handle she is dragging; the opposite corner anchors. */
export type ResizeCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/**
 * Any resize handle: a corner, or the midpoint of an edge.
 * Edge handles were missing, so changing one axis only meant
 * dragging a corner perfectly straight — a mostly-sideways
 * widen drag with a little downward drift grew the height too
 * (30x25 widened by 20 came out 50x28). An edge handle moves
 * only its own axis; the opposite edge anchors. The sign pair
 * is the handle's direction from the centre, so an edge has a
 * zero on the axis it must not touch.
 */
export type ResizeHandle = ResizeCorner | 'left' | 'right' | 'top' | 'bottom';

const resizeHandleSigns = (handle: ResizeHandle) => ({
  sx: handle === 'right' || handle.endsWith('-right')
    ? 1
    : handle === 'left' || handle.endsWith('-left')
      ? -1
      : 0,
  sy: handle === 'bottom' || handle.startsWith('bottom-')
    ? 1
    : handle === 'top' || handle.startsWith('top-')
      ? -1
      : 0,
});

/** Largest size a resize drag may reach toward the dragged side. */
const resizeCapAxis = (pos: number, origSize: number, sign: number) => {
  // The axis an edge handle does not move keeps its size exactly.
  if (sign === 0) return origSize;
  const covering = origSize >= 100 || (pos <= 0 && pos + origSize >= 100);
  // Room to grow toward the dragged handle: right/down read
  // the far frame edge, left/up read back to the near edge
  // from the anchored far edge (pos + origSize).
  const room = sign > 0 ? 100 - pos : pos + origSize;
  return covering ? Math.max(origSize, 120) : Math.max(origSize, Math.min(120, room));
};

/**
 * A rotated ordinary layer caps by the box she sees, not its
 * unrotated box. The unrotated cap both cropped and stopped
 * early: a 20x10 bar at 90° near the corner grew until its
 * visual bottom sat at 113 (cropped by the frame), while the
 * same bar growing along its visual length stopped at width
 * 30 with its visual bottom at 86, nowhere near the edge —
 * the cap was reading x+width, a box that is not on stage.
 * The anchored corner stays put and every visual edge moves
 * linearly with size, so the drag stops where the first
 * visual edge reaches the frame — or, for a layer already
 * bleeding past an edge, where it started, so a bleed object
 * cannot grow further out but can still shrink. A
 * frame-covering layer keeps the overscan rule below even
 * when rotated, so resizing a backdrop never bares the frame.
 */
function resizeRotatedBounds(
  orig: { x: number; y: number; width: number; height: number },
  reqW: number,
  reqH: number,
  rotation: number,
  aspect: number,
  corner: ResizeHandle
): { x: number; y: number; width: number; height: number } {
  const visualBox = (w: number, h: number) => {
    const pos = anchoredResizePosition(orig, w, h, rotation, aspect, corner);
    const visual = elementVisualSize({ width: w, height: h, rotation }, aspect);
    const cx = pos.x + w / 2;
    const cy = pos.y + h / 2;
    return {
      left: cx - visual.width / 2,
      right: cx + visual.width / 2,
      top: cy - visual.height / 2,
      bottom: cy + visual.height / 2,
    };
  };
  const start = visualBox(orig.width, orig.height);
  const end = visualBox(reqW, reqH);
  let t = 1;
  const limit = (from: number, to: number, cap: number, growing: boolean) => {
    // Only an edge that actually crosses its cap limits the
    // drag; the anchored position rounds to 2dp, and that
    // noise alone must not freeze a bleed object's shrink.
    if (growing ? to > cap + 0.01 : to < cap - 0.01) {
      t = Math.min(t, Math.max(0, (cap - from) / (to - from)));
    }
  };
  limit(start.right, end.right, Math.max(100, start.right), true);
  limit(start.bottom, end.bottom, Math.max(100, start.bottom), true);
  limit(start.left, end.left, Math.min(0, start.left), false);
  limit(start.top, end.top, Math.min(0, start.top), false);
  const finalW = Number((orig.width + t * (reqW - orig.width)).toFixed(2));
  const finalH = Number((orig.height + t * (reqH - orig.height)).toFixed(2));
  // Bottom-right keeps the historical x/y (the caller anchors
  // the drawn corner itself); other corners report the
  // anchored position so the held edge is in the result.
  const pos = corner === 'bottom-right'
    ? { x: orig.x, y: orig.y }
    : anchoredResizePosition(orig, finalW, finalH, rotation, aspect, corner);
  return { x: pos.x, y: pos.y, width: finalW, height: finalH };
}

/**
 * Bounds for a corner resize drag. The opposite corner is
 * the anchor and never moves; growth stops at the frame edge.
 * There used to be only a bottom-right handle, so a layer could
 * only grow right and down: making it wider to the left (right
 * edge held) meant dragging it left first, then resizing, then
 * nudging it back — and the cap read the far edge, so a
 * grow-left request ran the right edge to 100 instead.
 * The generic clamp instead shifts x/y left/up to fit the new
 * size, and the resize caller applies only width/height — so an
 * object near the right/bottom edge grew past the frame and was
 * cropped (x=80 resized to width 35 ended at 115). A layer that
 * already covers the frame on an axis (backdrop, overscan
 * effect, ground band) may still grow into overscan, and a
 * layer already overflowing keeps its size as the cap so a
 * shrink drag does not jump.
 */
export function resizeElementBounds(
  orig: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
  rotation = 0,
  aspect = 16 / 9,
  corner: ResizeHandle = 'bottom-right'
): { x: number; y: number; width: number; height: number } {
  const { sx, sy } = resizeHandleSigns(corner);
  if (rotation && orig.width < 100 && orig.height < 100) {
    // An edge handle never moves the other axis, whatever the
    // request says; aspect-locked edge scaling asks the rotated
    // helper for both axes itself.
    const reqW = sx === 0 ? orig.width : Math.max(1, Math.min(120, width));
    const reqH = sy === 0 ? orig.height : Math.max(1, Math.min(120, height));
    return resizeRotatedBounds(orig, reqW, reqH, rotation, aspect, corner);
  }
  const w = Math.max(1, Math.min(resizeCapAxis(orig.x, orig.width, sx), width));
  const h = Math.max(1, Math.min(resizeCapAxis(orig.y, orig.height, sy), height));
  const pos = anchoredResizePosition(orig, w, h, 0, aspect, corner);
  return {
    x: pos.x,
    y: pos.y,
    width: Number(w.toFixed(2)),
    height: Number(h.toFixed(2)),
  };
}

/**
 * Smallest scale a shape-locked shrink may reach. The 1% size
 * floor used to apply per axis after the locked scale, so
 * shrinking a 40x2 rule bar with Shift held came out 4x1 —
 * the thin axis hit the floor and stopped while the long axis
 * kept shrinking, breaking the very shape Shift promises to
 * keep (20:1 became 4:1, and a harder drag made it 1x1). The
 * floor is now on the scale itself: the shrink stops where
 * the smaller axis reaches 1%, both axes in proportion. A
 * layer already below the floor on an axis (a generated hair
 * line) never grows under Shift — the scale floor caps at 1,
 * so the locked shrink simply holds its size; free resize is
 * still there to change one axis.
 */
const lockedMinScale = (orig: { width: number; height: number }) =>
  Math.min(1, Math.max(1 / orig.width, 1 / orig.height));

/**
 * Bounds for a Shift-held resize drag: the layer keeps its own
 * shape. The corner handle used to take width and height
 * independently, so an uneven diagonal drag stretched the object
 * she placed — a 40x20 illustration dragged mostly sideways came
 * out 60x22, a third wider for its height, with no way to grow
 * it true. The dominant axis (the one she moved furthest,
 * relative to its own size) sets one scale for both axes, and
 * the frame-edge cap then shrinks that scale uniformly instead
 * of capping one axis and breaking the ratio at the edge. The
 * rotated path already interpolates along the drag, so a
 * same-ratio request stays same-ratio there too. Without Shift
 * the free resize above is unchanged.
 */
export function aspectLockedResizeBounds(
  orig: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
  rotation = 0,
  aspect = 16 / 9,
  corner: ResizeHandle = 'bottom-right'
): { x: number; y: number; width: number; height: number } {
  const { sx, sy } = resizeHandleSigns(corner);
  if (sx === 0 || sy === 0) {
    // Shift on an edge handle scales from the opposite edge:
    // the dragged axis sets the scale, the other axis grows
    // symmetrically about its centre, and the cap is whichever
    // runs out first — room toward the dragged side, or room
    // for the centred axis to grow both ways. A frame-covering
    // axis may grow into overscan, so a backdrop scaled from
    // its right edge still covers the frame.
    const scale = sx !== 0 ? width / orig.width : height / orig.height;
    let fit = scale;
    if (rotation && orig.width < 100 && orig.height < 100) {
      const capped = resizeRotatedBounds(
        orig,
        Math.max(1, Math.min(120, orig.width * scale)),
        Math.max(1, Math.min(120, orig.height * scale)),
        rotation,
        aspect,
        corner
      );
      fit = Math.min(capped.width / orig.width, capped.height / orig.height);
    } else {
      const dragCap = sx !== 0
        ? resizeCapAxis(orig.x, orig.width, sx)
        : resizeCapAxis(orig.y, orig.height, sy);
      const dragOrig = sx !== 0 ? orig.width : orig.height;
      const otherOrig = sx !== 0 ? orig.height : orig.width;
      const otherCentre = sx !== 0 ? orig.y + orig.height / 2 : orig.x + orig.width / 2;
      const otherCap = otherOrig >= 100
        ? Math.max(120, otherOrig)
        : Math.max(otherOrig, Math.min(120, 2 * Math.min(otherCentre, 100 - otherCentre)));
      fit = Math.min(scale, dragCap / dragOrig, otherCap / otherOrig);
    }
    fit = Math.max(fit, lockedMinScale(orig));
    const finalW = Number((orig.width * fit).toFixed(2));
    const finalH = Number((orig.height * fit).toFixed(2));
    const pos = anchoredResizePosition(orig, finalW, finalH, rotation, aspect, corner);
    return { x: pos.x, y: pos.y, width: finalW, height: finalH };
  }
  const scaleW = width / orig.width;
  const scaleH = height / orig.height;
  const scale = Math.abs(scaleW - 1) >= Math.abs(scaleH - 1) ? scaleW : scaleH;
  const capped = resizeElementBounds(
    orig,
    orig.width * scale,
    orig.height * scale,
    rotation,
    aspect,
    corner
  );
  const fit = Math.max(
    Math.min(capped.width / orig.width, capped.height / orig.height),
    lockedMinScale(orig)
  );
  const finalW = Number((orig.width * fit).toFixed(2));
  const finalH = Number((orig.height * fit).toFixed(2));
  // Re-anchor at the fitted size: when the cap shrank the scale,
  // the capped position belongs to a bigger box and would move
  // the held corner.
  const pos = corner === 'bottom-right'
    ? { x: orig.x, y: orig.y }
    : anchoredResizePosition(orig, finalW, finalH, rotation, aspect, corner);
  return { x: pos.x, y: pos.y, width: finalW, height: finalH };
}

/**
 * Bounds for an Alt-held resize drag: the layer grows from its
 * centre, both sides at once, the way every editor she knows
 * behaves. Without it a centred layer could only grow right and
 * down — a 30x20 object centred at 50,50 resized to 50x30 ended
 * centred at 60,55, so keeping it centred meant resize, then
 * drag back by eye, then nudge. The centre never moves here;
 * growth stops where the first side reaches the frame edge (a
 * bleed side cannot grow further out, but can shrink), a
 * frame-covering axis may still grow into overscan so a
 * backdrop never bares the frame, and Shift+Alt keeps the
 * layer's shape about the same centre. An edge handle with Alt
 * grows only its own axis, symmetrically; with Shift too, the
 * dragged axis sets the scale for both. A rotated layer caps
 * by the visual box she sees, centred where it was.
 */
export function centreResizeBounds(
  orig: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
  rotation = 0,
  aspect = 16 / 9,
  corner: ResizeHandle = 'bottom-right',
  lockAspect = false
): { x: number; y: number; width: number; height: number } {
  const { sx, sy } = resizeHandleSigns(corner);
  const cx = orig.x + orig.width / 2;
  const cy = orig.y + orig.height / 2;
  // A rotated covering layer enlarged past 120 keeps its size
  // as the cap, so an Alt drag does not shrink it back bare.
  const capW = orig.width >= 100 ? Math.max(120, orig.width) : 120;
  const capH = orig.height >= 100 ? Math.max(120, orig.height) : 120;
  let reqW = Math.max(1, Math.min(capW, width));
  let reqH = Math.max(1, Math.min(capH, height));
  if (lockAspect) {
    const scale = sx === 0
      ? height / orig.height
      : sy === 0
        ? width / orig.width
        : Math.abs(width / orig.width - 1) >= Math.abs(height / orig.height - 1)
          ? width / orig.width
          : height / orig.height;
    reqW = Math.max(1, Math.min(capW, orig.width * scale));
    reqH = Math.max(1, Math.min(capH, orig.height * scale));
  } else {
    if (sx === 0) reqW = orig.width;
    if (sy === 0) reqH = orig.height;
  }
  let finalW = reqW;
  let finalH = reqH;
  if (rotation && orig.width < 100 && orig.height < 100) {
    const start = elementVisualSize({ width: orig.width, height: orig.height, rotation }, aspect);
    const end = elementVisualSize({ width: reqW, height: reqH, rotation }, aspect);
    let t = 1;
    const limit = (from: number, to: number, cap: number) => {
      if (to > cap + 0.01) t = Math.min(t, Math.max(0, (cap - from) / (to - from)));
    };
    limit(start.width, end.width, Math.max(start.width, 2 * Math.min(cx, 100 - cx)));
    limit(start.height, end.height, Math.max(start.height, 2 * Math.min(cy, 100 - cy)));
    finalW = orig.width + t * (reqW - orig.width);
    finalH = orig.height + t * (reqH - orig.height);
  } else {
    const capAxis = (centre: number, origSize: number, moves: boolean) => {
      if (!moves && !lockAspect) return origSize;
      if (origSize >= 100) return Math.max(120, origSize);
      return Math.max(origSize, Math.min(120, 2 * Math.min(centre, 100 - centre)));
    };
    const capW = capAxis(cx, orig.width, sx !== 0);
    const capH = capAxis(cy, orig.height, sy !== 0);
    if (lockAspect) {
      const fit = Math.min(reqW / orig.width, capW / orig.width, capH / orig.height);
      finalW = orig.width * fit;
      finalH = orig.height * fit;
    } else {
      finalW = Math.min(reqW, capW);
      finalH = Math.min(reqH, capH);
    }
  }
  if (lockAspect) {
    // Same uniform floor as the anchored locked resize: a
    // Shift+Alt shrink stops where the smaller axis reaches
    // 1%, in proportion, instead of the per-axis floor
    // flattening a thin bar's shape about its centre.
    const minScale = lockedMinScale(orig);
    if (Math.min(finalW / orig.width, finalH / orig.height) < minScale) {
      finalW = orig.width * minScale;
      finalH = orig.height * minScale;
    }
    finalW = Number(finalW.toFixed(2));
    finalH = Number(finalH.toFixed(2));
  } else {
    finalW = Number(Math.max(1, finalW).toFixed(2));
    finalH = Number(Math.max(1, finalH).toFixed(2));
  }
  return {
    x: Number((cx - finalW / 2).toFixed(2)),
    y: Number((cy - finalH / 2).toFixed(2)),
    width: finalW,
    height: finalH,
  };
}

/**
 * Pointer delta for a resize drag, projected onto the layer's own
 * axes. The handle sits on the rotated bottom-right corner, but
 * the drag used to add screen dx to width and screen dy to
 * height: dragging a 90°-rotated layer's handle down (the way its
 * visual length grows) changed its height instead of its width,
 * so the layer grew across itself. Deltas arrive in stage percent
 * (dx of width, dy of height); rotation happens in pixel space,
 * so x is scaled by the stage aspect before rotating back.
 */
export function resizeDeltaForRotation(
  dxPct: number,
  dyPct: number,
  rotation: number,
  aspect = 16 / 9,
  corner: ResizeHandle = 'bottom-right',
): { dw: number; dh: number } {
  // The projected delta is how far the handle travelled along
  // the layer's own axes; a left/top handle grows the layer by
  // travelling the other way, so its sign flips per axis. An
  // edge handle's zero sign drops the other axis entirely, so
  // pointer drift sideways cannot change the height.
  const { sx, sy } = resizeHandleSigns(corner);
  if (!rotation) return { dw: sx * dxPct, dh: sy * dyPct };
  const rad = (-rotation * Math.PI) / 180;
  const px = dxPct * aspect;
  const py = dyPct;
  return {
    dw: sx * ((px * Math.cos(rad) - py * Math.sin(rad)) / aspect),
    dh: sy * (px * Math.sin(rad) + py * Math.cos(rad)),
  };
}

/**
 * Top-left position after resizing so the corner opposite the
 * handle stays where it was drawn. Rotation is about the box
 * centre, so growing width/height at the same x/y moves every
 * corner — the anchored corner slid across the stage while she
 * dragged. Unrotated bottom-right, the anchor is x/y itself;
 * unrotated top-left, the bottom-right corner is held instead,
 * so x/y move back by exactly the growth.
 */
export function anchoredResizePosition(
  orig: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
  rotation: number,
  aspect = 16 / 9,
  corner: ResizeHandle = 'bottom-right',
): { x: number; y: number } {
  const { sx, sy } = resizeHandleSigns(corner);
  if (!rotation) {
    // An edge handle holds the opposite edge and centres the
    // axis it does not drag (unchanged in a free edge resize,
    // grown symmetrically in a Shift edge scale).
    return {
      x: Number((sx > 0 ? orig.x : sx < 0 ? orig.x + orig.width - width : orig.x + (orig.width - width) / 2).toFixed(2)),
      y: Number((sy > 0 ? orig.y : sy < 0 ? orig.y + orig.height - height : orig.y + (orig.height - height) / 2).toFixed(2)),
    };
  }
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // Anchored (opposite) corner in height-normalised pixel units.
  const cx = (orig.x + orig.width / 2) * aspect;
  const cy = orig.y + orig.height / 2;
  const anchorOffset = (w: number, h: number) => ({
    x: ((-sx * w * aspect) / 2) * cos - ((-sy * h) / 2) * sin,
    y: ((-sx * w * aspect) / 2) * sin + ((-sy * h) / 2) * cos,
  });
  const before = anchorOffset(orig.width, orig.height);
  const after = anchorOffset(width, height);
  const ncx = cx + before.x - after.x;
  const ncy = cy + before.y - after.y;
  return {
    x: Number((ncx / aspect - width / 2).toFixed(2)),
    y: Number((ncy - height / 2).toFixed(2)),
  };
}

/**
 * Inspector align, keyboard nudge and duplicate offset share the
 * stage bounds rules. Each used to do its own arithmetic, and
 * each broke frame coverage its own way: align-left put the
 * 100x100 backdrop at x=6 (bare left strip), a nudge jumped the
 * 103% overscan effect from x=-1.5 to -3 or 0, and duplicating
 * the backdrop placed the copy at (-8,-10). A layer covering the
 * frame on an axis only ever moves within its overscan; an
 * ordinary object keeps the old margins, and a partly off-frame
 * bleed placement moves by the step asked for instead of
 * jumping back inside.
 */
export type ElementAlignMode = 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom';

/**
 * Size of the layer as she sees it: the axis-aligned box around
 * the rotated layer, in stage percent. Rotation happens in pixel
 * space, where x-percent and y-percent are different lengths, so
 * the width is computed in height-normalised units (x scaled by
 * the stage aspect) and converted back.
 */
export function elementVisualSize(
  el: { width: number; height: number; rotation?: number },
  aspect = 16 / 9,
): { width: number; height: number } {
  const rot = el.rotation ?? 0;
  if (!rot) return { width: el.width, height: el.height };
  const rad = (rot * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  return {
    width: (el.width * aspect * cos + el.height * sin) / aspect,
    height: el.width * aspect * sin + el.height * cos,
  };
}

export function alignElementPosition(
  el: { x: number; y: number; width: number; height: number; rotation?: number },
  mode: ElementAlignMode,
  aspect = 16 / 9
): { x?: number; y?: number } {
  // Align lands exact, never on an integer grid: the targets
  // used to Math.round, so a 33.33-wide layer align-right put
  // its edge at 94.33 instead of the 94 margin, a 33-wide
  // layer centred at 50.5, and the 103% overscan effect
  // centred at -1 instead of -1.5 — the buttons visibly missed
  // the margin/centre they promise on every fractional or
  // odd-sized layer (most generated layers). Targets now keep
  // the same 2dp precision every other placement path stores.
  // A rotated covering layer aligns only as far as its corners
  // stay covered: align-left used to slide it to x=0 inside its
  // unrotated overscan and bare the corners the rotate scale-up
  // had just covered. Only the aligned axis moves; at the exact
  // covering size it rests instead of sliding diagonally.
  if (el.rotation && el.width >= 100 && el.height >= 100) {
    const horizontal = mode === 'left' || mode === 'right' || mode === 'center-h';
    const target = mode === 'left' ? 6
      : mode === 'right' ? 94 - el.width
      : mode === 'center-h' ? (100 - el.width) / 2
      : mode === 'top' ? 6
      : mode === 'bottom' ? 94 - el.height
      : (100 - el.height) / 2;
    const clamped = clampCoveringAxis(el, horizontal ? 'x' : 'y', target, el.rotation, aspect);
    if (clamped !== null) return horizontal ? { x: clamped } : { y: clamped };
  }
  if (mode === 'center-v') {
    return { y: Number(clampElementBounds(el.x, (100 - el.height) / 2, el.width, el.height, undefined, el.rotation ?? 0, aspect).y.toFixed(2)) };
  }
  // Top/bottom were missing entirely: the row offered left,
  // centre and right horizontally but only centre vertically,
  // so placing a layer on the top or bottom margin meant
  // dragging or nudging it there by eye. They mirror left/right
  // exactly — same 6/94 margins, the visual edge for a rotated
  // layer, and the overscan rule for a frame-covering one, so
  // align-top never bares the frame behind a backdrop.
  if (mode === 'top' || mode === 'bottom') {
    if (el.rotation && el.height < 100) {
      const visualHeight = elementVisualSize(el, aspect).height;
      const visualTop = mode === 'top'
        ? Math.max(0, Math.min(6, 100 - visualHeight))
        : Math.min(100, Math.max(94, visualHeight)) - visualHeight;
      const y = visualTop + visualHeight / 2 - el.height / 2;
      return { y: Number(y.toFixed(2)) };
    }
    const targetY = mode === 'top' ? 6 : 94 - el.height;
    return { y: Number(clampElementBounds(el.x, targetY, el.width, el.height, undefined, el.rotation ?? 0, aspect).y.toFixed(2)) };
  }
  // Align moves the edge she sees. A rotated layer aligned by its
  // unrotated box landed nowhere near the margin: a 60x10 bar at
  // 90° (a thin vertical strip on stage) align-left put its
  // visual left edge at 33, align-right its visual right edge at
  // 67 — the buttons looked broken. Centre modes are unaffected
  // (rotation is about the centre), and a frame-covering layer
  // keeps the overscan rule above even when rotated, so align
  // never bares the frame behind a backdrop she turned.
  if (el.rotation && el.width < 100 && mode !== 'center-h') {
    const visualWidth = elementVisualSize(el, aspect).width;
    const visualLeft = mode === 'left'
      ? Math.max(0, Math.min(6, 100 - visualWidth))
      : Math.min(100, Math.max(94, visualWidth)) - visualWidth;
    const x = visualLeft + visualWidth / 2 - el.width / 2;
    return { x: Number(x.toFixed(2)) };
  }
  const targetX = mode === 'left'
    ? 6
    : mode === 'right'
      ? 94 - el.width
      : (100 - el.width) / 2;
  return { x: Number(clampElementBounds(targetX, el.y, el.width, el.height, undefined, el.rotation ?? 0, aspect).x.toFixed(2)) };
}

export function nudgeElementPosition(
  el: { x: number; y: number; width: number; height: number; rotation?: number },
  dx: number,
  dy: number,
  aspect = 16 / 9
): { x: number; y: number } {
  const visual = elementVisualSize(el, aspect);
  const axis = (pos: number, size: number, visualSize: number, step: number) => {
    if (size >= 100) return Math.max(100 - size, Math.min(0, pos + step));
    // An ordinary object moves exactly one step, even partly
    // off-frame, but never so far that no part of it is left
    // on stage to grab again. The limit is the visual box: a
    // 90°-rotated bar nudged by its unrotated width walked its
    // thin strip completely off stage (visual left 126) and
    // was lost.
    const offset = (size - visualSize) / 2;
    return Math.max(-(visualSize - 1), Math.min(99, pos + step + offset)) - offset;
  };
  const nudged = {
    x: Number(axis(el.x, el.width, visual.width, dx).toFixed(2)),
    y: Number(axis(el.y, el.height, visual.height, dy).toFixed(2)),
  };
  // A rotated covering layer nudges only while its corners
  // stay covered; at the exact covering size it cannot move
  // at all without baring one, so the nudge rests there.
  if (el.rotation && el.width >= 100 && el.height >= 100) {
    return clampCoveringCentre(nudged.x, nudged.y, el.width, el.height, el.rotation, aspect) ?? nudged;
  }
  return nudged;
}

export function duplicateElementPosition(
  el: { x: number; y: number; width: number; height: number; rotation?: number },
  aspect = 16 / 9
): { x: number; y: number } {
  const visual = elementVisualSize(el, aspect);
  const axis = (pos: number, size: number, visualSize: number) => {
    if (size >= 100) return Math.max(100 - size, Math.min(0, pos + 4));
    // The copy must land visibly offset, never exactly under
    // the original. The old margin cap (92/90) broke that: a
    // layer whose visual edge sat at or past the cap — an
    // ordinary object near the right/bottom margin, a bleed
    // layer, a rotated strip near the edge — duplicated in
    // place, so Duplicate looked like it did nothing, and
    // repeated paste stacked every copy on the same spot once
    // the cascade reached the cap. The real limit is the
    // frame edge, not the margin: step down-right while the
    // visual edge stays inside the frame, and when that would
    // cross the frame (or the layer already bleeds past it)
    // step back up-left instead, never pushing the visual
    // start past where the original already sat. A covering
    // axis above still only moves within its overscan, so
    // duplicating a backdrop never bares the frame.
    const offset = (size - visualSize) / 2;
    const visualStart = pos + offset;
    if (visualStart + visualSize + 4 <= 100) return pos + 4;
    const floor = Math.min(0, visualStart);
    return Math.max(floor, visualStart - 4) - offset;
  };
  const copy = {
    x: Number(axis(el.x, el.width, visual.width).toFixed(2)),
    y: Number(axis(el.y, el.height, visual.height).toFixed(2)),
  };
  // The copy of a rotated covering layer steps only while its
  // corners stay covered, like the nudge above.
  if (el.rotation && el.width >= 100 && el.height >= 100) {
    return clampCoveringCentre(copy.x, copy.y, el.width, el.height, el.rotation, aspect) ?? copy;
  }
  return copy;
}

/**
 * Patch for the Inspector rotation slider. Rotation is about the
 * centre, and the slider used to change only the angle: a 60x10
 * bar turned 90° became a strip whose visual box ran from -3 to
 * 103 — cropped top and bottom — and an object near an edge
 * rotated straight out of the frame, even though drag, resize,
 * align, nudge and duplicate all keep the box she sees inside.
 * The centre stays where it was unless the new visual box would
 * cross an edge it did not already cross: a layer she placed
 * bleeding past an edge keeps that bleed amount, a layer that
 * was fully inside stays fully inside (or, when the rotated box
 * is frame-sized itself, covering), and a frame-covering axis
 * only moves within its overscan. Overscan alone was not
 * enough for a turned backdrop, though: a 100x100 layer at 15°
 * bares all four frame corners at every position, because the
 * rotated edges cut across them. A covering layer therefore
 * scales up about its centre by exactly the factor its corners
 * need (about 1.43x at 15° in 16:9, nothing at 180°), so the
 * tilt she asked for lands with the frame still covered.
 * Turning back down keeps the enlarged size — still covering,
 * never bare — and every placement path preserves it.
 */
export function rotateElementPatch(
  el: { x: number; y: number; width: number; height: number; rotation?: number },
  rotation: number,
  aspect = 16 / 9
): { x: number; y: number; rotation: number; width?: number; height?: number } {
  const covering = coveringRotation(el, rotation, aspect);
  if (covering && covering.scale > 1.0001) {
    // Round the size up, never down, so 2dp storage cannot
    // shave the last fraction off a corner.
    const width = Math.ceil(el.width * covering.scale * 100) / 100;
    const height = Math.ceil(el.height * covering.scale * 100) / 100;
    return {
      x: Number((el.x + el.width / 2 - width / 2).toFixed(2)),
      y: Number((el.y + el.height / 2 - height / 2).toFixed(2)),
      rotation,
      width,
      height,
    };
  }
  const axis = (pos: number, size: number, oldVisual: number, newVisual: number) => {
    if (size >= 100) return Math.max(100 - size, Math.min(0, pos));
    const centre = pos + size / 2;
    const oldStart = centre - oldVisual / 2;
    const bleedStart = Math.max(0, -oldStart);
    const bleedEnd = Math.max(0, oldStart + oldVisual - 100);
    const lo = Math.min(0, 100 - newVisual) - bleedStart;
    const hi = Math.max(0, 100 - newVisual) + bleedEnd;
    const visualStart = Math.max(lo, Math.min(hi, centre - newVisual / 2));
    return visualStart + newVisual / 2 - size / 2;
  };
  const oldVisual = elementVisualSize(el, aspect);
  const newVisual = elementVisualSize({ width: el.width, height: el.height, rotation }, aspect);
  return {
    x: Number(axis(el.x, el.width, oldVisual.width, newVisual.width).toFixed(2)),
    y: Number(axis(el.y, el.height, oldVisual.height, newVisual.height).toFixed(2)),
    rotation,
  };
}

/**
 * Numeric rotation field in the Inspector. Rotation was the
 * last transform with no exact entry: X/Y/Width/Height can be
 * typed, but the angle was a 1-degree slider between -180 and
 * 180, so a precise tilt (12.5 degrees, matching another
 * layer's angle) was slider guesswork. A typed angle goes
 * through the same rotate judgement as the slider — centre
 * held, bleed kept, covering axis within its overscan — and
 * wraps into the slider's range instead of landing outside
 * it: typing 270 turns the layer to -90, the orientation she
 * asked for, rather than storing an angle the slider then
 * shows clamped at its end. Values already inside
 * [-180, 180] are kept exactly as typed. Non-numeric input
 * changes nothing.
 */
export function typedRotationPatch(
  el: { x: number; y: number; width: number; height: number; rotation?: number },
  value: number,
  aspect = 16 / 9
): { x: number; y: number; rotation: number; width?: number; height?: number } | null {
  if (!Number.isFinite(value)) return null;
  let rotation = Number(value.toFixed(2));
  if (rotation > 180 || rotation < -180) {
    rotation = Number((((rotation + 180) % 360 + 360) % 360 - 180).toFixed(2));
    // The wrap lands 180 itself on -180; keep the end she
    // typed when she typed a whole number of half turns.
    if (rotation === -180 && value > 0) rotation = 180;
  }
  if (rotation === 0) rotation = 0; // never store -0
  return rotateElementPatch(el, rotation, aspect);
}

/**
 * Numeric opacity field in the Inspector, in percent.
 * Opacity was slider-only between 20% and 100% in 5% steps,
 * yet generated layers already carry fainter values (9-18%
 * paper grain, washes and glows): the slider showed those
 * clamped at its floor, and the first drag jumped the layer
 * to 20% or more instead of nudging the value she saw. A
 * typed percent lands exactly, fractional included, anywhere
 * in the visible 0-100 range; outside it clamps to the end
 * she pointed past rather than storing a value the slider
 * would show clamped. Non-numeric input changes nothing.
 */
export function typedOpacityPatch(value: number): { opacity: number } | null {
  if (!Number.isFinite(value)) return null;
  const percent = Math.max(0, Math.min(100, Number(value.toFixed(2))));
  return { opacity: Number((percent / 100).toFixed(4)) };
}

/**
 * Visible text-scale range in the Inspector, in reference px.
 * It has to cover the typography generation itself produces:
 * decorative rules at 10px, headlines at 76-128px, counters
 * at 110px and a question mark at 230px.
 */
export const FONT_SIZE_MIN = 8;
export const FONT_SIZE_MAX = 240;

/**
 * Numeric text-scale field in the Inspector, in px. Text
 * scale was slider-only between 14px and 64px, yet generated
 * headlines, counters and question marks already carry
 * 76-230px (fractional, too, from the world headline scale)
 * and decorative rules carry 10px: the slider showed those
 * clamped at an end, and the first drag jumped the layer to
 * 14 or 64 instead of nudging the size she saw. A typed size
 * lands exactly, fractional included, anywhere in the
 * visible range; outside it clamps to the end she pointed
 * past rather than storing a value the slider would show
 * clamped, and text can never be typed to zero or negative.
 * Non-numeric input changes nothing.
 */
export function typedFontSizePatch(value: number): { fontSize: number } | null {
  if (!Number.isFinite(value)) return null;
  const fontSize = Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, Number(value.toFixed(2))));
  return { fontSize };
}

/**
 * Visible motion-timing ranges in the Inspector. They have
 * to cover the timing generation itself produces — entrances
 * fitted to the 0.18s render floor, living loops at
 * 0.24-0.45x, emotion-paced exits of 0.24-0.75s — and stop
 * where the renderer stops honouring the value (entrance
 * floor 0.18s, loop floor 0.25x, exit capped at 40% of the
 * scene), so a typed value is never stored where playback
 * would silently play something else.
 */
export const ANIM_DURATION_MIN = 0.18;
export const ANIM_DURATION_MAX = 2.5;
export const LOOP_SPEED_MIN = 0.25;
export const LOOP_SPEED_MAX = 2.5;
export const EXIT_DURATION_MIN = 0.2;

const clampTiming = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Number(value.toFixed(3))));

/**
 * Numeric motion-timing fields in the Inspector, in seconds
 * (loop speed in x). Timing was slider-only, and the sliders
 * did not cover generated values: the entrance slider
 * floored at 0.2s above the 0.18s fitted entrances, the
 * loop slider floored at 0.5x above the 0.24-0.45x living
 * loops and showed them rounded to one decimal, the start
 * delay showed the spoken-word cue (1.37s) as 1.4s and
 * snapped the first drag to a 0.1s grid, and exit duration
 * had no control at all. A typed value lands exactly,
 * fractional included, inside the range the renderer
 * honours; outside it clamps to the end she pointed past.
 * Non-numeric input changes nothing.
 */
export function typedAnimDurationPatch(value: number): { animDuration: number } | null {
  if (!Number.isFinite(value)) return null;
  return { animDuration: clampTiming(value, ANIM_DURATION_MIN, ANIM_DURATION_MAX) };
}

export function typedLoopSpeedPatch(value: number): { loopSpeed: number } | null {
  if (!Number.isFinite(value)) return null;
  return { loopSpeed: clampTiming(value, LOOP_SPEED_MIN, LOOP_SPEED_MAX) };
}

export function typedDelayPatch(value: number, sceneDuration: number): { delay: number } | null {
  if (!Number.isFinite(value) || !(sceneDuration > 0)) return null;
  return { delay: clampTiming(value, 0, sceneDuration) };
}

export function typedExitDurationPatch(value: number, sceneDuration: number): { exitDuration: number } | null {
  if (!Number.isFinite(value) || !(sceneDuration > 0)) return null;
  const max = Math.max(EXIT_DURATION_MIN, sceneDuration * 0.4);
  return { exitDuration: clampTiming(value, EXIT_DURATION_MIN, max) };
}

export type ElementTransformField = 'x' | 'y' | 'width' | 'height';

/**
 * Numeric X/Y/Width/Height fields in the Inspector. Precise
 * placement used to be drag-and-nudge guesswork only: the panel
 * offered rotation and opacity sliders but no way to type the
 * exact box, even though every other placement path (drag,
 * resize, align, nudge, duplicate, rotate) already shares the
 * stage bounds rules. A typed value now goes through the same
 * judgement: a frame-covering axis only moves within its
 * overscan and can never shrink below covering, so typing a
 * backdrop width of 80 cannot bare the frame; an ordinary
 * layer may be typed partly off-frame on purpose (a bleed
 * placement) but never so far that less than 1% of the box
 * she sees is left on stage to grab again; a typed size grows
 * from the layer's own corner and stops where the first
 * visual edge reaches the frame, and a layer already bleeding
 * past an edge cannot grow further out on that edge but can
 * always shrink. Non-numeric input changes nothing.
 */
export function elementTransformPatch(
  el: { x: number; y: number; width: number; height: number; rotation?: number },
  field: ElementTransformField,
  value: number,
  aspect = 16 / 9
): { x: number; y: number; width: number; height: number } | null {
  if (!Number.isFinite(value)) return null;
  const typed = Number(value.toFixed(2));
  const round = (n: number) => Number(n.toFixed(2));
  if (field === 'x' || field === 'y') {
    const size = field === 'x' ? el.width : el.height;
    if (size >= 100) {
      const pos = Math.max(100 - size, Math.min(0, typed));
      const placed = field === 'x'
        ? { x: round(pos), y: el.y, width: el.width, height: el.height }
        : { x: el.x, y: round(pos), width: el.width, height: el.height };
      // A rotated covering layer typed sideways stops where a
      // corner would bare, not at its unrotated overscan edge,
      // and the other axis stays exactly where she put it.
      if (el.rotation && el.width >= 100 && el.height >= 100) {
        const clamped = clampCoveringAxis(el, field, pos, el.rotation, aspect);
        if (clamped !== null) return field === 'x' ? { ...placed, x: clamped } : { ...placed, y: clamped };
      }
      return placed;
    }
    const visual = elementVisualSize(el, aspect);
    const visualSize = field === 'x' ? visual.width : visual.height;
    const offset = (size - visualSize) / 2;
    const visualPos = Math.max(-(visualSize - 1), Math.min(99, typed + offset));
    const pos = round(visualPos - offset);
    return field === 'x'
      ? { x: pos, y: el.y, width: el.width, height: el.height }
      : { x: el.x, y: pos, width: el.width, height: el.height };
  }
  const current = field === 'width' ? el.width : el.height;
  if (current >= 100) {
    // Covering axis: never below covering, up to the shared
    // size cap, and the position re-settles inside the new
    // overscan so the frame stays covered. A rotated covering
    // layer's floor is higher — the size its corners need at
    // this angle and centre — and its cap rises with the size
    // the rotate scale-up gave it, so typing a width cannot
    // shrink a turned backdrop back to bare corners.
    const covering = el.rotation ? coveringRotation(el, el.rotation, aspect) : null;
    const floor = covering ? Math.max(100, field === 'width' ? covering.minWidth : covering.minHeight) : 100;
    const cap = Math.max(120, current, floor);
    const size = Math.max(floor, Math.min(cap, typed));
    const placed = field === 'width'
      ? { x: round(Math.max(100 - size, Math.min(0, el.x))), y: el.y, width: round(size), height: el.height }
      : { x: el.x, y: round(Math.max(100 - size, Math.min(0, el.y))), width: el.width, height: round(size) };
    if (covering && el.rotation) {
      const centred = clampCoveringCentre(placed.x, placed.y, placed.width, placed.height, el.rotation, aspect);
      if (centred) return { ...placed, ...centred };
    }
    return placed;
  }
  // Visual edges move linearly with the typed size; measure
  // each edge's slope from the current box and cap growth
  // where an edge that is still inside would leave the frame.
  const edgesAt = (size: number) => {
    const w = field === 'width' ? size : el.width;
    const h = field === 'height' ? size : el.height;
    const visual = elementVisualSize({ width: w, height: h, rotation: el.rotation }, aspect);
    const cx = el.x + w / 2;
    const cy = el.y + h / 2;
    return {
      left: cx - visual.width / 2,
      right: cx + visual.width / 2,
      top: cy - visual.height / 2,
      bottom: cy + visual.height / 2,
    };
  };
  const now = edgesAt(current);
  const next = edgesAt(current + 1);
  let cap = 120;
  const limit = (edge: number, slope: number, bound: number, growingOut: boolean) => {
    if (!growingOut || Math.abs(slope) < 1e-9) return;
    if ((bound === 0 && edge < 0) || (bound === 100 && edge > 100)) {
      // Already bleeding past this edge: no further growth out.
      cap = Math.min(cap, current);
      return;
    }
    cap = Math.min(cap, current + (bound - edge) / slope);
  };
  limit(now.left, next.left - now.left, 0, next.left < now.left);
  limit(now.right, next.right - now.right, 100, next.right > now.right);
  limit(now.top, next.top - now.top, 0, next.top < now.top);
  limit(now.bottom, next.bottom - now.bottom, 100, next.bottom > now.bottom);
  const size = round(Math.max(1, Math.min(Math.max(1, cap), typed)));
  return field === 'width'
    ? { x: el.x, y: el.y, width: size, height: el.height }
    : { x: el.x, y: el.y, width: el.width, height: size };
}

/**
 * Default placement when a library/vault asset is tapped into a
 * scene. This was the last placement path doing its own margin
 * arithmetic: a saved 100x100 backdrop (or the 103% overscan
 * effect, a 100-wide ground band) re-added from the vault landed
 * at (4,8) — bare strip top/left, cropped right/bottom — because
 * the margin floor beat the frame edge. Ordinary assets keep the
 * old centred-with-offset placement exactly; the shared bounds
 * then keep a covering layer covering and a wide/tall layer
 * inside the frame. Placement lands at the same 2dp precision
 * every other path stores, never on an integer grid: a
 * 36.5x40.5 asset centred at (32,30) instead of (31.75,29.75),
 * and a 92.6-tall asset at y=7 instead of the frame-edge 7.4.
 */
export function addedElementPosition(
  width: number,
  height: number,
  offset: number,
  rotation = 0,
  aspect = 16 / 9
): { x: number; y: number } {
  const desiredX = Math.max(4, Math.min(92 - width, (100 - width) / 2 + offset));
  const desiredY = Math.max(8, Math.min(88 - height, (100 - height) / 2 + offset));
  const bounded = clampElementBounds(desiredX, desiredY, width, height, undefined, rotation, aspect);
  return { x: bounded.x, y: bounded.y };
}

/**
 * Placement for an asset dropped on the stage, centred on the
 * drop point. The library drop already judged this through the
 * shared bounds, but a file dropped from outside did its own
 * clamp in App and then rounded to integers — the layer landed
 * up to half a percent from where she dropped it, and a
 * wider-than-frame import sat at x=0 cropped instead of
 * covering. One judgement for both drops: centre on the point,
 * shared bounds keep it inside (or covering), exact 2dp.
 */
export function droppedElementPosition(
  width: number,
  height: number,
  dropX: number,
  dropY: number,
  rotation = 0,
  aspect = 16 / 9
): { x: number; y: number } {
  const bounded = clampElementBounds(
    dropX - width / 2, dropY - height / 2, width, height, undefined, rotation, aspect
  );
  return { x: bounded.x, y: bounded.y };
}

/**
 * Magnetic snap while dragging. This used to know only the
 * centre axis: a layer dragged near the align margin (6/94),
 * the frame edge, or another layer's edge landed wherever the
 * pointer stopped, a fraction off, with no guide — aligning
 * two objects by eye, or resting one on the same margin the
 * Inspector align buttons use, was guesswork. Now the visual
 * box she sees snaps by its near edge to the frame edge and
 * the 6 margin, by its far edge to 94 and the far frame edge,
 * by its centre to 50, and by any of its three anchors to a
 * guide line from another layer (its edges/centre, supplied
 * by the caller). The nearest candidate inside the threshold
 * wins, centre first on a tie so the old behaviour is kept.
 * A frame-covering axis never snaps (it only moves within
 * its overscan), and a snap the clamp then moves off its
 * guide reports no guide, so the line she sees is always
 * where the layer actually rests.
 *
 * Equal spacing between two neighbours is a candidate too:
 * dragged between two layers in the same row (or column),
 * the layer rests where the gap on both sides is the same,
 * instead of stopping a fraction off with gaps of 11.4 and
 * 8.6 and no guide at all. The caller supplies each
 * neighbour's visual box on the axis plus its span across
 * the axis, and spacing only counts when the dragged layer
 * actually shares that row/column with both neighbours —
 * a layer at the top of the frame must not magnetise a
 * drag at the bottom. The guides then mark both gap
 * boundaries on each side, so she can see the two equal
 * gaps she is resting in; guideX/guideY keep reporting the
 * layer's centre line for callers that draw one line.
 *
 * The same judgement extends past the pair: dragged beside
 * two neighbours that already sit a gap apart, the layer
 * rests where its own gap repeats theirs, and dragged
 * between the 6/94 margin and a neighbour it rests with
 * the same gap to the margin as to the neighbour — laying
 * out a row of three evenly, or centring one object in the
 * space left beside another, was still guesswork by eye.
 * A spacing rest that would land on top of another layer
 * in the row, or partly outside the frame, lends nothing.
 */
export interface SnapNeighbourBox {
  start: number;
  end: number;
  crossStart: number;
  crossEnd: number;
}

export function snapPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  thresholdPct = 2.2,
  preserve?: { x: number; y: number },
  rotation = 0,
  aspect = 16 / 9,
  guides?: {
    x?: number[];
    y?: number[];
    boxes?: { x?: SnapNeighbourBox[]; y?: SnapNeighbourBox[] };
  }
): {
  x: number; y: number; snappedX: boolean; snappedY: boolean;
  guideX: number | null; guideY: number | null;
  guidesX: number[]; guidesY: number[];
} {
  const visual = elementVisualSize({ width, height, rotation }, aspect);
  const snapAxis = (
    pos: number, size: number, visualSize: number, lines: number[] | undefined,
    boxes: SnapNeighbourBox[] | undefined, crossPos: number, crossSize: number,
    crossVisualSize: number
  ) => {
    const none = { pos, guide: null as number | null, guides: [] as number[], spacingStart: null as number | null };
    if (size >= 100 || visualSize >= 100) return none;
    const offset = (size - visualSize) / 2;
    const start = pos + offset;
    const anchors = [start, start + visualSize / 2, start + visualSize];
    // [anchor index, target] pairs: near edge to 0/6, centre
    // to 50, far edge to 94/100; another layer's line takes
    // whichever anchor reaches it.
    const candidates: Array<[number, number]> = [
      [1, 50],
      [0, 6],
      [2, 94],
      [0, 0],
      [2, 100],
      ...(lines ?? []).flatMap((line): Array<[number, number]> => [[0, line], [1, line], [2, line]]),
    ];
    let best: { delta: number; guide: number } | null = null;
    for (const [anchor, target] of candidates) {
      const delta = target - anchors[anchor];
      if (Math.abs(delta) <= thresholdPct && (!best || Math.abs(delta) < Math.abs(best.delta))) {
        best = { delta, guide: target };
      }
    }
    // Equal spacing between two neighbours in the same
    // row/column: the resting start that leaves the same gap
    // on both sides. Pairs that overlap on this axis, leave
    // no room for the layer, or sit in a different row/column
    // (no shared span across the axis) lend nothing.
    const crossStart = crossPos + (crossSize - crossVisualSize) / 2;
    const crossEnd = crossStart + crossVisualSize;
    const sharesRow = (box: SnapNeighbourBox) =>
      Math.min(crossEnd, box.crossEnd) - Math.max(crossStart, box.crossStart) > 0;
    const spacingBox: {
      current: { delta: number; start: number; guides: number[] } | null;
    } = { current: null };
    const sorted = [...(boxes ?? [])].sort((a, b) => a.start - b.start);
    const considerSpacing = (targetStart: number, rawMarks: number[]) => {
      const delta = targetStart - start;
      if (Math.abs(delta) > thresholdPct) return;
      if (spacingBox.current && Math.abs(delta) >= Math.abs(spacingBox.current.delta)) return;
      // The rest must lie inside the frame and clear of
      // every other layer sharing the row: a spacing magnet
      // must never pull the layer on top of a neighbour or
      // partly off stage.
      if (targetStart < -0.01 || targetStart + visualSize > 100.01) return;
      const overlapsRow = sorted.some((box) => sharesRow(box)
        && Math.min(targetStart + visualSize, box.end)
          - Math.max(targetStart, box.start) > 0.01);
      if (overlapsRow) return;
      const marks = rawMarks.filter((mark, index, all) =>
        index === 0 || Math.abs(mark - all[index - 1]) > 0.01);
      spacingBox.current = { delta, start: targetStart, guides: marks };
    };
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const left = sorted[i];
        const right = sorted[j];
        if (left.end > right.start) continue;
        if (!sharesRow(left) || !sharesRow(right)) continue;
        const room = right.start - left.end;
        if (room >= visualSize) {
          const targetStart = left.end + (room - visualSize) / 2;
          considerSpacing(targetStart, [
            left.end, targetStart, targetStart + visualSize, right.start,
          ]);
        }
        // Beside the pair, repeat the pair's own gap: a
        // third object in the row rests the same distance
        // from its neighbour as the first two sit apart.
        // A zero gap is flush, which the anchor snap owns.
        if (room > 0.01) {
          considerSpacing(right.end + room, [
            left.end, right.start, right.end, right.end + room,
          ]);
          const leftTarget = left.start - room - visualSize;
          considerSpacing(leftTarget, [
            leftTarget + visualSize, left.start, left.end, right.start,
          ]);
        }
      }
    }
    // Between the align margin and a neighbour, rest with
    // the same gap to the margin as to the neighbour.
    for (const box of sorted) {
      if (!sharesRow(box)) continue;
      const leftRoom = box.start - 6;
      if (leftRoom >= visualSize) {
        const targetStart = 6 + (leftRoom - visualSize) / 2;
        considerSpacing(targetStart, [
          6, targetStart, targetStart + visualSize, box.start,
        ]);
      }
      const rightRoom = 94 - box.end;
      if (rightRoom >= visualSize) {
        const targetStart = box.end + (rightRoom - visualSize) / 2;
        considerSpacing(targetStart, [
          box.end, targetStart, targetStart + visualSize, 94,
        ]);
      }
    }
    // The nearest candidate wins; on a tie the anchor snap
    // keeps its old behaviour over the spacing snap.
    const spacing = spacingBox.current;
    if (spacing && (!best || Math.abs(spacing.delta) < Math.abs(best.delta))) {
      return {
        pos: pos + spacing.delta,
        guide: spacing.start + visualSize / 2,
        guides: spacing.guides,
        spacingStart: spacing.start,
      };
    }
    return best
      ? { pos: pos + best.delta, guide: best.guide, guides: [best.guide], spacingStart: null }
      : none;
  };
  const snappedXAxis = snapAxis(
    x, width, visual.width, guides?.x, guides?.boxes?.x, y, height, visual.height
  );
  const snappedYAxis = snapAxis(
    y, height, visual.height, guides?.y, guides?.boxes?.y, x, width, visual.width
  );
  const bounded = clampElementBounds(
    snappedXAxis.pos, snappedYAxis.pos, width, height, preserve, rotation, aspect
  );
  // The clamp wins over the magnet: if it moved the layer off
  // the guide (a bleed start, a frame-sized visual box), the
  // guide is gone rather than drawn where nothing rests. A
  // spacing snap is held only while the layer still sits at
  // the equal-gap start it snapped to.
  const guideHeld = (
    pos: number, size: number, visualSize: number,
    axis: { guide: number | null; guides: number[]; spacingStart: number | null }
  ) => {
    if (axis.guide === null) return { guide: null as number | null, guides: [] as number[] };
    const start = pos + (size - visualSize) / 2;
    if (axis.spacingStart !== null) {
      return Math.abs(start - axis.spacingStart) <= 0.01
        ? { guide: axis.guide, guides: axis.guides }
        : { guide: null as number | null, guides: [] as number[] };
    }
    const anchors = [start, start + visualSize / 2, start + visualSize];
    return anchors.some((anchor) => Math.abs(anchor - axis.guide!) <= 0.01)
      ? { guide: axis.guide, guides: axis.guides }
      : { guide: null as number | null, guides: [] as number[] };
  };
  const heldX = guideHeld(bounded.x, width, visual.width, snappedXAxis);
  const heldY = guideHeld(bounded.y, height, visual.height, snappedYAxis);
  return {
    x: bounded.x,
    y: bounded.y,
    snappedX: heldX.guide !== null,
    snappedY: heldY.guide !== null,
    guideX: heldX.guide,
    guideY: heldY.guide,
    guidesX: heldX.guides,
    guidesY: heldY.guides,
  };
}

/**
 * Magnetic snap while resizing. Move drags snapped to the
 * align margin (6/94), the frame edge and a neighbour layer's
 * edges/centre, but a resize drag knew none of them: growing
 * a layer until its right edge sat at 92.5, 98.5, or a fraction
 * short of the layer beside it left it exactly there, with no
 * guide — resting the dragged edge on the same margin the
 * Inspector align buttons use, or flush against a neighbour,
 * was guesswork by eye. Now the dragged edge (both edges when
 * Alt grows from the centre, or when Shift scales the axis an
 * edge handle does not drag) snaps to those lines inside the
 * same threshold as a move, and the guide is drawn where the
 * edge actually rests.
 *
 * The snap adjusts the requested size and re-runs the same
 * bounds rule the drag already uses — free, Shift aspect-lock
 * or Alt centre — so the anchor corner, the centre, the shape
 * and the frame-edge cap all keep their existing behaviour,
 * and a candidate the cap then moves off its guide is
 * rejected rather than drawn where nothing rests. With Shift
 * the two axes are one scale, so only the nearest guide of
 * the two axes wins; without it a corner can snap on both
 * axes at once. Every moving edge that ends resting on a
 * guide line reports it (guidesX/guidesY, guideX/guideY
 * keeping the first): an Alt or Shift-symmetric axis can
 * land both edges on the two margins at once — 6 and 94 —
 * and drawing only one line hid that the far edge had
 * rested too, so she could not tell the layer was centred
 * between the margins rather than merely touching one.
 * A frame-covering axis never snaps, so
 * resizing a backdrop can never pull it off the frame edge
 * and bare the ground behind it.
 *
 * A rotated layer snaps by the visual box she sees, the
 * same box a move drag, align and the resize cap already
 * read. It used not to snap at all: a bottom-right drag
 * that left the visual right edge at 92.3, inside the
 * magnet's reach of the 94 margin, rested exactly there
 * with no guide, and a 90° bar grown until its visual
 * bottom sat a fraction short of the frame edge never
 * rested on it. The visual edges move linearly with the
 * size being dragged (both sizes on a free corner, one
 * scale under Shift, both sides under Alt), so the snap
 * measures how each visual edge actually travels with
 * that size and solves for the adjustment that lands it
 * on the guide, then re-runs the same bounds rule — the
 * anchored corner or centre, the shape and the visual
 * frame-edge cap all keep their existing behaviour, and
 * a candidate the cap keeps off its guide is rejected.
 * An edge the size change does not move (the side edges
 * of a 90° bar grown along its length) lends no guide,
 * however exactly it already sits on a margin, and the
 * magnet never changes a size by more than twice the
 * threshold, so a near-stationary edge cannot distort
 * the layer's shape to reach a line.
 */
export function snapResizeBounds(
  orig: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
  rotation = 0,
  aspect = 16 / 9,
  handle: ResizeHandle = 'bottom-right',
  options: {
    centre?: boolean;
    lockAspect?: boolean;
    thresholdPct?: number;
    guides?: { x?: number[]; y?: number[] };
  } = {}
): {
  x: number; y: number; width: number; height: number;
  guideX: number | null; guideY: number | null;
  guidesX: number[]; guidesY: number[];
} {
  const centre = !!options.centre;
  const lockAspect = !!options.lockAspect;
  const thresholdPct = options.thresholdPct ?? 2.2;
  const resolve = (w: number, h: number) => centre
    ? centreResizeBounds(orig, w, h, rotation, aspect, handle, lockAspect)
    : lockAspect
      ? aspectLockedResizeBounds(orig, w, h, rotation, aspect, handle)
      : resizeElementBounds(orig, w, h, rotation, aspect, handle);
  const proposed = resolve(width, height);
  if (rotation) {
    // A frame-covering rotated layer keeps the overscan
    // rule and never snaps, so resizing a backdrop she
    // turned cannot pull it off the frame and bare the
    // ground behind it.
    if (orig.width >= 100 || orig.height >= 100 || width <= 0 || height <= 0) {
      return { ...proposed, guideX: null, guideY: null, guidesX: [], guidesY: [] };
    }
    const { sx, sy } = resizeHandleSigns(handle);
    type Bounds = ReturnType<typeof resolve>;
    // The bounds as she will see them: Alt bounds already
    // carry their centred position, every other drag rests
    // where the anchored corner/edge puts it (the caller
    // re-anchors from the size, so the snap must read the
    // same final box, not the historical bottom-right x/y).
    const finalOf = (reqW: number, reqH: number): Bounds => {
      const bounds = resolve(reqW, reqH);
      if (centre) return bounds;
      const pos = anchoredResizePosition(orig, bounds.width, bounds.height, rotation, aspect, handle);
      return { ...bounds, x: pos.x, y: pos.y };
    };
    interface VisualEdge {
      axis: 'x' | 'y';
      far: boolean;
      value: number;
      targets: number[];
    }
    const edgesOf = (bounds: Bounds): VisualEdge[] => {
      const visual = elementVisualSize(
        { width: bounds.width, height: bounds.height, rotation }, aspect
      );
      const cx = bounds.x + bounds.width / 2;
      const cy = bounds.y + bounds.height / 2;
      const edges: VisualEdge[] = [];
      // A visual axis already frame-sized lends no edge,
      // the same judgement a move drag makes.
      if (visual.width < 100) {
        edges.push(
          {
            axis: 'x', far: false, value: cx - visual.width / 2,
            targets: [...new Set([6, 0, 50, ...(options.guides?.x ?? [])])],
          },
          {
            axis: 'x', far: true, value: cx + visual.width / 2,
            targets: [...new Set([94, 100, 50, ...(options.guides?.x ?? [])])],
          },
        );
      }
      if (visual.height < 100) {
        edges.push(
          {
            axis: 'y', far: false, value: cy - visual.height / 2,
            targets: [...new Set([6, 0, 50, ...(options.guides?.y ?? [])])],
          },
          {
            axis: 'y', far: true, value: cy + visual.height / 2,
            targets: [...new Set([94, 100, 50, ...(options.guides?.y ?? [])])],
          },
        );
      }
      return edges;
    };
    // The drag's degrees of freedom: one scale under
    // Shift, both sizes on a free corner, the dragged
    // size alone on an edge handle. The magnet may move
    // a size by at most twice the threshold — the same
    // most an Alt axis moves unrotated — so an edge that
    // barely travels with the size cannot distort the
    // layer's shape to reach a guide.
    interface SnapVar {
      base: number;
      step: number;
      maxDelta: number;
      naturalAxis: 'x' | 'y' | null;
    }
    let vars: SnapVar[];
    let toReq: (state: number[]) => [number, number];
    if (lockAspect) {
      vars = [{
        base: 1,
        step: 0.01,
        maxDelta: (2 * thresholdPct) / Math.max(width, height, 1),
        naturalAxis: null,
      }];
      toReq = (state) => [width * state[0], height * state[0]];
    } else if (sx !== 0 && sy !== 0) {
      vars = [
        { base: width, step: 1, maxDelta: 2 * thresholdPct, naturalAxis: 'x' },
        { base: height, step: 1, maxDelta: 2 * thresholdPct, naturalAxis: 'y' },
      ];
      toReq = (state) => [state[0], state[1]];
    } else if (sx !== 0) {
      vars = [{ base: width, step: 1, maxDelta: 2 * thresholdPct, naturalAxis: 'x' }];
      toReq = (state) => [state[0], height];
    } else {
      vars = [{ base: height, step: 1, maxDelta: 2 * thresholdPct, naturalAxis: 'y' }];
      toReq = (state) => [width, state[0]];
    }
    const baseState = vars.map((variable) => variable.base);
    const baseBounds = finalOf(...toReq(baseState));
    const baseEdges = edgesOf(baseBounds);
    // How each visual edge travels with each size, read
    // both ways around the final size, not the request:
    // a pointer dragged past the frame-edge cap leaves
    // the request beyond the cap, where both slopes read
    // flat and an edge resting exactly on the frame edge
    // would lend no guide. Around the final size the
    // backward slope still moves, and that is the slope
    // a snap to a line inside the frame solves with; an
    // adjustment the cap then keeps off its guide is
    // rejected by the resting check below.
    const effectiveState = lockAspect
      ? [baseBounds.width / width]
      : vars.length === 2
        ? [baseBounds.width, baseBounds.height]
        : [sx !== 0 ? baseBounds.width : baseBounds.height];
    const derivatives: Array<Array<[number, number]>> = baseEdges.map(
      () => vars.map(() => [0, 0] as [number, number])
    );
    vars.forEach((variable, varIndex) => {
      const forward = [...effectiveState];
      forward[varIndex] += variable.step;
      const backward = [...effectiveState];
      backward[varIndex] -= variable.step;
      const forwardEdges = edgesOf(finalOf(...toReq(forward)));
      const backwardEdges = edgesOf(finalOf(...toReq(backward)));
      baseEdges.forEach((edge, edgeIndex) => {
        const fwd = forwardEdges.find((e) => e.axis === edge.axis && e.far === edge.far);
        const back = backwardEdges.find((e) => e.axis === edge.axis && e.far === edge.far);
        derivatives[edgeIndex][varIndex] = [
          fwd ? (fwd.value - edge.value) / variable.step : 0,
          back ? (edge.value - back.value) / variable.step : 0,
        ];
      });
    });
    const movable = (edgeIndex: number) => derivatives[edgeIndex].some(
      ([forward, backward]) => Math.max(Math.abs(forward), Math.abs(backward)) > 0.02
    );
    const restingGuides = (bounds: Bounds) => {
      const guidesX: number[] = [];
      const guidesY: number[] = [];
      for (const edge of edgesOf(bounds)) {
        const baseIndex = baseEdges.findIndex(
          (e) => e.axis === edge.axis && e.far === edge.far
        );
        // An edge the size change does not move lends no
        // guide, however exactly it sits on a margin.
        if (baseIndex < 0 || !movable(baseIndex)) continue;
        for (const target of edge.targets) {
          if (Math.abs(edge.value - target) <= 0.02) {
            const list = edge.axis === 'x' ? guidesX : guidesY;
            if (!list.includes(target)) list.push(target);
          }
        }
      }
      return { guidesX, guidesY };
    };
    const withGuides = (bounds: Bounds) => {
      const { guidesX, guidesY } = restingGuides(bounds);
      return {
        ...bounds,
        guideX: guidesX[0] ?? null,
        guideY: guidesY[0] ?? null,
        guidesX,
        guidesY,
      };
    };
    const restsOn = (bounds: Bounds, axis: 'x' | 'y', far: boolean, target: number) => {
      const edge = edgesOf(bounds).find((e) => e.axis === axis && e.far === far);
      return !!edge && Math.abs(edge.value - target) <= 0.02;
    };
    interface EdgeOption {
      edgeIndex: number;
      target: number;
      distance: number;
    }
    const optionsFor = (axis: 'x' | 'y'): EdgeOption[] => {
      const found: EdgeOption[] = [];
      baseEdges.forEach((edge, edgeIndex) => {
        if (edge.axis !== axis || !movable(edgeIndex)) return;
        for (const target of edge.targets) {
          const distance = Math.abs(target - edge.value);
          if (distance <= thresholdPct) found.push({ edgeIndex, target, distance });
        }
      });
      return found.sort((a, b) => a.distance - b.distance);
    };
    // A free corner has both sizes to spend, so a vertical
    // and a horizontal guide can both rest at once: solve
    // the two edge equations together instead of snapping
    // one axis and knocking the other off its line.
    if (vars.length === 2) {
      const pairs = optionsFor('x').slice(0, 3).flatMap(
        (x) => optionsFor('y').slice(0, 3).map(
          (y) => ({ x, y, score: Math.max(x.distance, y.distance) })
        )
      ).sort((a, b) => a.score - b.score);
      for (const pair of pairs) {
        for (const dir of [0, 1] as const) {
          const j00 = derivatives[pair.x.edgeIndex][0][dir];
          const j01 = derivatives[pair.x.edgeIndex][1][dir];
          const j10 = derivatives[pair.y.edgeIndex][0][dir];
          const j11 = derivatives[pair.y.edgeIndex][1][dir];
          const det = j00 * j11 - j01 * j10;
          if (Math.abs(det) < 1e-4) continue;
          const dx = pair.x.target - baseEdges[pair.x.edgeIndex].value;
          const dy = pair.y.target - baseEdges[pair.y.edgeIndex].value;
          const d0 = (dx * j11 - dy * j01) / det;
          const d1 = (j00 * dy - j10 * dx) / det;
          if (Math.abs(d0) > vars[0].maxDelta || Math.abs(d1) > vars[1].maxDelta) continue;
          const bounds = finalOf(...toReq([baseState[0] + d0, baseState[1] + d1]));
          if (
            restsOn(bounds, 'x', baseEdges[pair.x.edgeIndex].far, pair.x.target)
            && restsOn(bounds, 'y', baseEdges[pair.y.edgeIndex].far, pair.y.target)
          ) {
            return withGuides(bounds);
          }
        }
      }
    }
    // One adjustment, nearest guide wins; on a tie the
    // size the guide's own axis names is spent first, so
    // a corner drag does not change its height to rest a
    // vertical edge its width could have rested. The cap
    // wins over the magnet: an adjustment the cap keeps
    // off its guide does not rest there and is rejected.
    const bestBox: {
      current: { bounds: Bounds; score: number } | null;
    } = { current: null };
    baseEdges.forEach((edge, edgeIndex) => {
      if (!movable(edgeIndex)) return;
      for (const target of edge.targets) {
        const distance = Math.abs(target - edge.value);
        if (distance > thresholdPct) continue;
        vars.forEach((variable, varIndex) => {
          for (const deriv of derivatives[edgeIndex][varIndex]) {
            if (Math.abs(deriv) <= 0.02) continue;
            const delta = (target - edge.value) / deriv;
            if (Math.abs(delta) > variable.maxDelta) continue;
            const state = [...baseState];
            state[varIndex] += delta;
            const bounds = finalOf(...toReq(state));
            if (!restsOn(bounds, edge.axis, edge.far, target)) continue;
            const score = distance
              + (variable.naturalAxis && variable.naturalAxis !== edge.axis ? 0.01 : 0)
              + (Math.abs(delta) / variable.maxDelta) * 0.001;
            if (!bestBox.current || score < bestBox.current.score) {
              bestBox.current = { bounds, score };
            }
          }
        });
      }
    });
    return withGuides(bestBox.current ? bestBox.current.bounds : baseBounds);
  }

  const { sx, sy } = resizeHandleSigns(handle);
  type Bounds = ReturnType<typeof resolve>;
  interface Candidate {
    axis: 'x' | 'y';
    guide: number;
    delta: number;
    reqW: number;
    reqH: number;
    bounds: Bounds;
  }
  // The moving edges of one axis in a given bounds, or null
  // when that axis may not snap at all.
  const anchorsFor = (
    axis: 'x' | 'y',
    bounds: Bounds
  ): { symmetric: boolean; size: number; anchors: Array<{ edge: number; far: boolean }> } | null => {
    const sign = axis === 'x' ? sx : sy;
    const origSize = axis === 'x' ? orig.width : orig.height;
    // A covering axis only moves within its overscan; it
    // must never be pulled to a guide inside the frame.
    if (origSize >= 100) return null;
    // Without Shift only the dragged axis moves. With Shift
    // both axes scale, including the one an edge handle does
    // not drag, which grows symmetrically about its centre.
    if (!lockAspect && sign === 0) return null;
    const symmetric = centre || (lockAspect && sign === 0);
    const pos = axis === 'x' ? bounds.x : bounds.y;
    const size = axis === 'x' ? bounds.width : bounds.height;
    return {
      symmetric,
      size,
      anchors: symmetric
        ? [{ edge: pos, far: false }, { edge: pos + size, far: true }]
        : [{ edge: sign > 0 ? pos + size : pos, far: sign > 0 }],
    };
  };
  const targetsFor = (axis: 'x' | 'y', far: boolean) => {
    const lines = axis === 'x' ? options.guides?.x : options.guides?.y;
    return far ? [94, 100, 50, ...(lines ?? [])] : [6, 0, 50, ...(lines ?? [])];
  };
  const candidatesFor = (
    axis: 'x' | 'y',
    reqW: number,
    reqH: number,
    bounds: Bounds
  ): Candidate[] => {
    const moving = anchorsFor(axis, bounds);
    if (!moving) return [];
    const { symmetric, size, anchors } = moving;
    const found: Candidate[] = [];
    for (const anchor of anchors) {
      const targets = targetsFor(axis, anchor.far);
      for (const guide of targets) {
        const delta = guide - anchor.edge;
        if (Math.abs(delta) > thresholdPct) continue;
        // How much the size must change for this edge to land
        // on the guide: a far edge grows with the size, a near
        // edge against it, and a symmetric axis moves both
        // edges at once so the size changes by twice as much.
        const sizeDelta = (anchor.far ? delta : -delta) * (symmetric ? 2 : 1);
        const desiredSize = size + sizeDelta;
        if (desiredSize < 1) continue;
        let nextReqW = reqW;
        let nextReqH = reqH;
        if (lockAspect) {
          // One scale for both axes: scale the request by the
          // factor this axis needs and let the aspect-locked
          // rule re-derive the size, so the shape is kept.
          const factor = desiredSize / size;
          nextReqW = reqW * factor;
          nextReqH = reqH * factor;
        } else if (axis === 'x') {
          nextReqW = reqW + sizeDelta;
        } else {
          nextReqH = reqH + sizeDelta;
        }
        const next = resolve(nextReqW, nextReqH);
        const nextPos = axis === 'x' ? next.x : next.y;
        const nextSize = axis === 'x' ? next.width : next.height;
        const nextEdge = anchor.far ? nextPos + nextSize : nextPos;
        // The cap wins over the magnet: if it kept the edge
        // off the guide, this candidate does not rest there.
        if (Math.abs(nextEdge - guide) > 0.01) continue;
        found.push({ axis, guide, delta, reqW: nextReqW, reqH: nextReqH, bounds: next });
      }
    }
    return found;
  };
  const nearest = (candidates: Candidate[]) => candidates.reduce<Candidate | null>(
    (best, candidate) => (!best || Math.abs(candidate.delta) < Math.abs(best.delta) ? candidate : best),
    null
  );
  // Every moving edge resting on a guide line in the final
  // bounds — both edges of a symmetric axis when both land,
  // not only the candidate that won the snap. An anchored
  // edge is not a moving edge, so it never lends a guide.
  const restingGuides = (axis: 'x' | 'y', bounds: Bounds): number[] => {
    const moving = anchorsFor(axis, bounds);
    if (!moving) return [];
    const guides: number[] = [];
    for (const anchor of moving.anchors) {
      for (const guide of targetsFor(axis, anchor.far)) {
        if (Math.abs(anchor.edge - guide) <= 0.01 && !guides.includes(guide)) {
          guides.push(guide);
        }
      }
    }
    return guides;
  };
  const withGuides = (bounds: Bounds) => {
    const guidesX = restingGuides('x', bounds);
    const guidesY = restingGuides('y', bounds);
    return {
      ...bounds,
      guideX: guidesX[0] ?? null,
      guideY: guidesY[0] ?? null,
      guidesX,
      guidesY,
    };
  };

  if (lockAspect) {
    // Both axes are one scale, so snapping one moves the
    // other off its guide: the nearest guide overall wins.
    const best = nearest([
      ...candidatesFor('x', width, height, proposed),
      ...candidatesFor('y', width, height, proposed),
    ]);
    return withGuides(best ? best.bounds : proposed);
  }

  // Free resize: the axes are independent, so a corner can
  // rest on a vertical and a horizontal guide at once.
  let reqW = width;
  let reqH = height;
  let bounds = proposed;
  const bestX = nearest(candidatesFor('x', reqW, reqH, bounds));
  if (bestX) {
    reqW = bestX.reqW;
    bounds = bestX.bounds;
  }
  const bestY = nearest(candidatesFor('y', reqW, reqH, bounds));
  if (bestY) {
    reqH = bestY.reqH;
    bounds = bestY.bounds;
  }
  return withGuides(bounds);
}

/** Numeric stage aspect (width / height) for a project ratio. */
export function aspectRatioValue(ratio: AspectRatio): number {
  return ratio === '9:16' ? 9 / 16 : ratio === '1:1' ? 1 : ratio === '4:5' ? 4 / 5 : 16 / 9;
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
