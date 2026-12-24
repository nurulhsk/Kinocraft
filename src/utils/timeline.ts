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
