/**
 * Story-motion director (owner verdict 2026-12-22: "animation/motion
 * very bad").
 *
 * The old sentence-illustration motion was generic: every scene got the
 * same parallax drift, the same gentle push-in and a 'pulse' loop on
 * hero layers, whatever the sentence meant. A descent into deep water
 * moved exactly like a celebration.
 *
 * This module reads the WHOLE script first — story arc (descent /
 * ascent / journey), cumulative depth, tension curve, and each
 * sentence's intention (sentenceIntention.ts) — and only then directs
 * motion per scene, so movement argues the meaning:
 *
 *   descend / deep / sink  slow sink, camera tracks/tilts down,
 *                          particles drift UP past the subject, light
 *                          fades with cumulative story depth
 *   rise / hope / ending   subject rises and settles, camera tracks up
 *                          or pulls back, light returns
 *   warning / danger       restrained shake + heartbeat, nothing else
 *                          in the script shakes
 *   reveal                 a held beat of stillness, then a slow push-in
 *   question               hold: near-total stillness, slight tilt
 *   contrast               lateral pan between the two sides
 *   cause                  motion follows the arrow (cause -> effect)
 *   grief / silence        near-still slow drift, slow tempo
 *   joy / energy           livelier sway and tempo, still smooth
 *
 * Camera restraint (owner 2026-12-22): whole-frame zoom/slide ONLY
 * where meaning earns it (reveal, descent, conclusion, contrast,
 * journey), at most ~1/3 of scenes, never the same move twice in a
 * row. Every other scene is a locked camera — motion comes from
 * layers/characters/particles only. Still scenes are intentional.
 *
 * There is NO default pulse/bounce/pop anywhere: loops are 'none'
 * unless the meaning calls for drift, sway or a heartbeat, and easing
 * is anticipation -> overshoot -> settle on smooth curves.
 *
 * Pure and deterministic: no clocks, no randomness, inputs never
 * mutated. Outputs plug into the existing engines:
 *   - motionTracksForLayer() -> CanvasElement.motionTracks
 *     (motionComposer MotionTracks; x/y are ABSOLUTE stage %, so pass
 *     the element's base x/y — applyStoryMotion does this for you)
 *   - cameraMotionFor()      -> Scene.cameraMotion (cameraMotion.ts)
 *   - loopAnimationFor()     -> CanvasElement.loopAnimation
 *   - direction.entrance     -> CanvasElement.animation
 */
import { analyzeIntention, type Intention, type SentenceIntention } from './sentenceIntention';
import type { BezierCurve, KeyEasing, MotionKey, MotionTracks } from './motionComposer';
import type { CameraMotion } from './cameraMotion';
import type { CanvasElement, EntranceAnimation, LoopAnimation, Scene } from '../types/studio';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type StoryArcKind =
  | 'descent' | 'ascent' | 'descent-ascent' | 'ascent-descent'
  | 'journey' | 'tension-release' | 'flat';

export type CameraMove =
  | 'push-in' | 'pull-back' | 'pan-left' | 'pan-right'
  | 'tilt-down' | 'tilt-up' | 'track-down' | 'track-up' | 'hold';

export type SubjectMotion =
  | 'sink' | 'rise' | 'settle' | 'shake' | 'still' | 'drift'
  | 'follow-arrow' | 'advance' | 'sway' | 'recede';

export type MotionLoop = 'none' | 'drift' | 'sway' | 'heartbeat';

export type LayerRole = 'background' | 'midground' | 'foreground' | 'subject' | 'text' | 'particles';

/** Named smooth curves. Deliberately no bounce/elastic/spring names. */
export type MotionCurveName =
  | 'settle'            // fast start, long gentle arrival (ease-out)
  | 'slow-sink'         // heavy, even, ease-in-out over the whole scene
  | 'anticipate-settle' // small counter-move, overshoot, settle
  | 'hold-then-move'    // stillness first, then a smooth move
  | 'gentle-drift';     // near-linear slow drift, soft ends

// Bounded-velocity family, same language as layer/camera/type easing.
// The old stock beziers lurched: settle peaked at 5.25x average
// velocity with 76% of travel in the first quarter (a jump on the
// cue frame, then a crawl), anticipate-settle 3.47x / 73%,
// hold-then-move 3.12x. Characters kept, peaks now 1.57-1.82x.
// Departure matters as much as peak: these segments follow a hold
// (camera glideKeys holds, then moves; anticipationKeys holds,
// then counter-moves), so a curve starting at its peak velocity
// teleports the layer/camera speed in one frame — settle used to
// depart at 1.57x mean velocity (4.8% of travel in the first
// 60fps frame of a 0.55s segment), anticipate-settle at 1.95x
// (5.8%), and at the anticipation turnaround that same 1.95x
// departure reversed the counter-move's landing velocity
// instantly instead of passing through rest. Now settle departs
// at 0.73x and anticipate-settle at 0.87x (first frame ~2.5% /
// ~2.9%), landing velocities stay small (-0.12x / -0.19x) so
// segment joins do not kink, and the characters survive: settle
// still commits early (32% first quarter, long gentle arrival),
// anticipate-settle commits earlier (35%) with a whisper of
// overshoot (the explicit overshoot keyframes carry the rest),
// hold-then-move still holds (12% first quarter) then commits.
export const MOTION_CURVES: Record<MotionCurveName, { easing: KeyEasing; curve?: BezierCurve }> = {
  settle: { easing: 'bezier', curve: [0.3, 0.22, 0.5, 1.06] },
  'slow-sink': { easing: 'bezier', curve: [0.4, 0.05, 0.6, 0.95] },
  'anticipate-settle': { easing: 'bezier', curve: [0.3, 0.26, 0.48, 1.1] },
  'hold-then-move': { easing: 'bezier', curve: [0.45, 0, 0.55, 1] },
  'gentle-drift': { easing: 'smooth' },
};

export interface MotionDirection {
  index: number;
  caption: string;
  intention: Intention;
  tone: SentenceIntention['tone'];
  arcPhase: SentenceIntention['arc'];
  /** Cumulative story depth at scene start/end, 0 = surface, 1 = deepest. */
  depthStart: number;
  depthEnd: number;
  /** Smoothed whole-script tension at this scene, 0..1. */
  tension: number;
  camera: {
    move: CameraMove;
    /**
     * Magnitude in the move's natural unit: zoom delta for
     * push-in/pull-back (0.03..0.12), focus travel in stage % for
     * pan/tilt/track (0..8), 0 for hold.
     */
    amount: number;
    easing: MotionCurveName;
    /** Fraction of the scene held still before the move starts, 0..0.6. */
    holdBefore: number;
    /** Slight frame tilt in degrees (question/warning), else 0. */
    tiltDeg: number;
    /** True only when this scene earned a whole-frame move within budget. */
    wholeFrame: boolean;
    /** Why the camera moves, or why it is locked. */
    cameraReason: string;
  };
  subject: {
    motion: SubjectMotion;
    /** In-frame travel over the scene, stage % (+x right, +y down). */
    dx: number;
    dy: number;
    scaleFrom: number;
    scaleTo: number;
    /** Restrained shake amplitude in stage %; >0 ONLY for warnings. */
    shake: number;
  };
  /** How much each plane follows the camera, 0 = locked, 1 = subject plane. */
  parallax: { background: number; midground: number; foreground: number; subject: number };
  particles: {
    direction: 'up' | 'down' | 'left' | 'right' | 'outward' | 'still';
    /** Speed multiplier for ParticleSettings.speed, 0..2. */
    speed: number;
    /** Suggested particleForge kind when the meaning implies one. */
    kindHint: 'bubbles' | 'dust' | 'embers' | 'pollen' | 'snow' | null;
  };
  /** Light/opacity multiplier across the scene (1 = unchanged). */
  light: { from: number; to: number };
  entrance: EntranceAnimation;
  loop: MotionLoop;
  /** Tempo multiplier: <1 slow/heavy, >1 lively. Scales durations. */
  tempo: number;
  easing: MotionCurveName;
  /** Why this motion — for director transparency / debugging. */
  reason: string;
}

export interface StoryMotion {
  arc: StoryArcKind;
  /** Smoothed tension per scene, 0..1. */
  tensionCurve: number[];
  /** Cumulative story depth after each scene, 0..1. */
  depthCurve: number[];
  scenes: MotionDirection[];
}

/* ------------------------------------------------------------------ */
/* Meaning signals                                                     */
/* ------------------------------------------------------------------ */

const clamp = (v: number, lo: number, hi: number, fallback = lo): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const round4 = (v: number) => Math.round(v * 10000) / 10000;

interface Signals {
  descent: number; ascent: number; danger: number; grief: number;
  joy: number; energy: number; journey: number; water: number;
  wind: number; heart: number; silence: number;
}

const LEXICON: Record<keyof Signals, RegExp> = {
  descent: /\b(descend\w*|sink\w*|sank|deep\w*|deeper|below|beneath|underwater|drown\w*|plunge\w*|abyss|sea ?floor|ocean floor|bottom of|down into|metres down|meters down|down,|falls? into|falling into|drop\w* into|darkness below|गहरा\w*|गहराई|डूब\w*|नीचे|गভীর|ডুবে|নিচে|তলদেশ)\b/gi,
  ascent: /\b(ris\w+|rose|surface|emerg\w+|climb\w*|lift\w*|hope|dawn|recover\w*|restor\w*|rebuild\w*|return\w* of (?:the )?light|up into|ऊपर|उठ\w*|उम्मीद|উপরে|উঠ\w*|আশা|ভোর)\b/gi,
  danger: /\b(danger\w*|warning|beware|risk|threat\w*|destroy\w*|collapse\w*|crash\w*|poison\w*|trap\w*|storm|cyclone|flood|die|died|death|खतरा|चेतावनी|বিপদ|সতর্ক)\b/gi,
  grief: /\b(grief|mourning|sorrow|sad\w*|lonely|alone|empty|gone|memory|remember\w*|loss|lost|दुख|शोक|দুঃখ|শোক|স্মৃতি)\b/gi,
  joy: /\b(joy\w*|celebrat\w*|danc\w+|laugh\w*|festival|alive|vibrant|delight\w*|खुशी|जश्न|আনন্দ|উৎসব|হাসি)\b/gi,
  energy: /\b(energy|rush\w*|race|racing|burst\w*|surge\w*|powerful|swift\w*|ऊर्जा|শক্তি)\b/gi,
  journey: /\b(journey|travel\w*|across|along the (?:road|river|coast)|voyage|wander\w*|miles|road (?:continues|winds|leads|runs)|river carries|carries [^.]* toward|toward the (?:sea|distant|horizon)|यात्रा|যাত্রা|পথ)\b/gi,
  water: /\b(sea|ocean|water|river|underwater|fish|coral|trawl\w*|wave\w*|tide|समुद्र|पानी|সমুদ্র|পানি|নদী|মাছ)\b/gi,
  wind: /\b(wind|breeze|sway\w*|grass|trees?|leaves|हवा|বাতাস|গাছ)\b/gi,
  heart: /\b(heart|heartbeat|pulse of|दिल|হৃদয়)\b/gi,
  silence: /\b(silence|silent|quiet\w*|stillness|hush\w*|शांति|নীরব|শান্ত)\b/gi,
};

function signalsFor(text: string): Signals {
  const out = {} as Signals;
  (Object.keys(LEXICON) as (keyof Signals)[]).forEach((k) => {
    out[k] = Math.min(3, text.match(LEXICON[k])?.length ?? 0);
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* Whole-script analysis                                               */
/* ------------------------------------------------------------------ */

/**
 * Read the whole script first (arc, depth, tension), then direct each
 * scene. Accepts caption strings or {text} rows.
 */
export function analyzeStoryMotion(
  captions: readonly (string | { text: string })[],
): StoryMotion {
  const texts = (captions ?? []).map((c) => (typeof c === 'string' ? c : c?.text ?? ''));
  const n = texts.length;
  if (!n) return { arc: 'flat', tensionCurve: [], depthCurve: [], scenes: [] };

  const intentions = texts.map((t, i) => analyzeIntention(t, { captions: texts, index: i }));
  const signals = texts.map(signalsFor);

  // Cumulative raw depth: descent pushes down, ascent brings back up.
  // Raw (not per-script normalised) so light/sink amounts stay honest:
  // one mild "deep" must not plunge the frame into darkness.
  const rawDepth: number[] = [0];
  signals.forEach((s) => {
    const delta = s.descent * 0.9 - s.ascent * 0.8;
    rawDepth.push(clamp(rawDepth[rawDepth.length - 1] + delta, 0, 4));
  });
  const depthOf = (raw: number) => clamp(raw / 4, 0, 1);
  const depthCurve = rawDepth.slice(1).map(depthOf);
  const lightOf = (raw: number) => round4(1 - 0.55 * depthOf(raw));

  // Tension: intention + danger/question pressure, smoothed over
  // neighbours so the curve is a story shape, not per-line jitter.
  const rawTension = texts.map((t, i) => {
    const s = signals[i];
    const base =
      intentions[i].intention === 'warning' ? 0.85
      : intentions[i].intention === 'reveal' ? 0.65
      : intentions[i].intention === 'question' ? 0.55
      : intentions[i].intention === 'contrast' ? 0.5
      : intentions[i].intention === 'cause' ? 0.45
      : intentions[i].intention === 'conclusion' ? 0.25
      : 0.35;
    return clamp(base + s.danger * 0.12 + s.descent * 0.05 - s.joy * 0.1 - s.silence * 0.15, 0, 1);
  });
  const tensionCurve = rawTension.map((v, i) =>
    round4(clamp((rawTension[i - 1] ?? v) * 0.25 + v * 0.5 + (rawTension[i + 1] ?? v) * 0.25, 0, 1)));

  const arc = classifyArc(rawDepth, signals, tensionCurve);

  let contrastCount = 0;
  const scenes = texts.map((caption, i) => {
    const dir = directScene({
      index: i, caption, intention: intentions[i], s: signals[i],
      rawDepthStart: rawDepth[i], rawDepthEnd: rawDepth[i + 1],
      depthStart: depthOf(rawDepth[i]), depthEnd: depthOf(rawDepth[i + 1]),
      lightStart: lightOf(rawDepth[i]), lightEnd: lightOf(rawDepth[i + 1]),
      tension: tensionCurve[i], arc,
      contrastFlip: intentions[i].intention === 'contrast' ? contrastCount++ % 2 === 1 : false,
      isLast: i === n - 1,
    });
    return dir;
  });

  applyCameraRestraint(scenes, signals, intentions);
  // Owner 2026-12-24 evening: "no motion in the object" — she never
  // said no motion, only no UNNECESSARY motion. Reveal/contrast/
  // journey scenes left the subject still because the camera was to
  // carry them; when the camera budget then locked the frame, and
  // for plain statements, the object froze completely. A locked
  // frame must still breathe: gentle travel-only drift, direction
  // alternating per scene, no scale/zoom. Question stillness and
  // warning shake are intentional and untouched.
  scenes.forEach((d, i) => {
    const frozen = !d.camera.wholeFrame && d.subject.shake === 0
      && Math.abs(d.subject.dx) < 0.05 && Math.abs(d.subject.dy) < 0.05
      && Math.abs(d.subject.scaleTo - d.subject.scaleFrom) < 0.002
      && d.loop === 'none' && d.intention !== 'question' && d.intention !== 'warning';
    if (!frozen) return;
    d.subject = {
      motion: 'drift', dx: i % 2 ? -0.7 : 0.7, dy: -0.3,
      scaleFrom: 1, scaleTo: 1, shake: 0,
    };
    d.reason += '; locked frame, object breathes with a gentle drift (no zoom)';
  });
  return { arc, tensionCurve, depthCurve, scenes };
}


/**
 * Background never moves (owner 2026-12-24 19:21 IST): "background
 * কখনো motion থাকবে না" — an effect layer over the background may
 * move so it FEELS like movement, but the background itself, and
 * therefore the whole frame, stays still. No scene earns a
 * whole-frame camera move any more, however strong the meaning:
 * reveal/descent/journey/conclusion are carried by the separate
 * object layers and effect/particle layers, which is also what
 * makes per-object motion and manual editing possible. A camera
 * the user sets by hand is untouched — this only governs the
 * automatic direction.
 */
function applyCameraRestraint(
  scenes: MotionDirection[], signals: Signals[], intentions: SentenceIntention[],
): void {
  void signals; void intentions;
  scenes.forEach((d) => {
    d.camera = {
      move: 'hold', amount: 0, easing: d.camera.easing, holdBefore: 0,
      tiltDeg: d.intention === 'question' || d.intention === 'warning' ? d.camera.tiltDeg : 0,
      wholeFrame: false,
      cameraReason: 'locked: background never moves; separate object/effect layers carry the movement',
    };
  });
}

function classifyArc(rawDepth: number[], signals: Signals[], tension: number[]): StoryArcKind {
  const start = rawDepth[0];
  const end = rawDepth[rawDepth.length - 1];
  const peak = Math.max(...rawDepth);
  const trough = Math.min(...rawDepth);
  const journeyScore = signals.reduce((a, s) => a + s.journey, 0);
  if (peak - Math.max(start, end) >= 0.8 && end <= start + 0.4) return 'descent-ascent';
  if (Math.min(start, end) - trough >= 0.8) return 'ascent-descent';
  if (end - start >= 0.8) return 'descent';
  if (start - end >= 0.8) return 'ascent';
  if (journeyScore >= 2) return 'journey';
  if (Math.max(...tension) - tension[tension.length - 1] >= 0.3) return 'tension-release';
  return 'flat';
}

/* ------------------------------------------------------------------ */
/* Per-scene direction                                                 */
/* ------------------------------------------------------------------ */

interface SceneInput {
  index: number; caption: string; intention: SentenceIntention; s: Signals;
  rawDepthStart: number; rawDepthEnd: number;
  depthStart: number; depthEnd: number;
  lightStart: number; lightEnd: number;
  tension: number; arc: StoryArcKind; contrastFlip: boolean; isLast: boolean;
}

function directScene(inp: SceneInput): MotionDirection {
  const { intention, s } = inp;
  const kind = intention.intention;
  const sinking = inp.rawDepthEnd > inp.rawDepthStart + 0.05;
  const rising = inp.rawDepthEnd < inp.rawDepthStart - 0.05;
  const deep = inp.depthEnd >= 0.35;
  const grief = s.grief > 0 || s.silence > 0 || intention.tone === 'sorrow';
  const joyful = s.joy > 0 || s.energy > 0;

  const d: MotionDirection = {
    index: inp.index, caption: inp.caption, intention: kind,
    tone: intention.tone, arcPhase: intention.arc,
    depthStart: round4(inp.depthStart), depthEnd: round4(inp.depthEnd),
    tension: inp.tension,
    camera: { move: 'hold', amount: 0, easing: 'settle', holdBefore: 0, tiltDeg: 0, wholeFrame: false, cameraReason: 'locked: statement, layer motion only' },
    subject: { motion: 'drift', dx: 0, dy: 0, scaleFrom: 1, scaleTo: 1, shake: 0 },
    parallax: { background: 0.2, midground: 0.45, foreground: 0.8, subject: 1 },
    particles: { direction: 'still', speed: 0, kindHint: null },
    light: { from: inp.lightStart, to: inp.lightEnd },
    entrance: 'fade', loop: 'none', tempo: 0.9, easing: 'settle',
    reason: 'statement: gentle directed drift',
  };

  // Owner 2026-12-24: forced animation makes the video odd. One
  // scene = one carrying move. Camera, subject travel, entrance and
  // loop must not all fire together (joy was push-in + sway travel
  // + zoom-in entrance + sway loop + fast particles at once).
  const stillness = () => {
    d.parallax = { background: 0.03, midground: 0.05, foreground: 0.08, subject: 1 };
  };

  if (kind === 'question') {
    // A question hangs in the air: hold the frame, let it breathe.
    d.camera = { move: 'hold', amount: 0, easing: 'hold-then-move', holdBefore: 0.5, tiltDeg: 0, wholeFrame: false, cameraReason: 'locked: question hangs still' };
    d.subject = { motion: 'still', dx: 0, dy: 0, scaleFrom: 1, scaleTo: 1, shake: 0 };
    d.entrance = 'fade'; d.loop = 'none'; d.tempo = 0.6; d.easing = 'hold-then-move';
    d.particles = { direction: 'still', speed: 0.15, kindHint: s.water ? 'bubbles' : 'dust' };
    stillness();
    d.reason = 'question: held frame, slight tilt, stillness';
  } else if (kind === 'warning') {
    // The only shake in the film, and restrained: dread, not disaster.
    d.camera = { move: 'hold', amount: 0, easing: 'hold-then-move', holdBefore: 0.2, tiltDeg: 0, wholeFrame: false, cameraReason: 'locked: shake carries the warning alone' };
    d.subject = { motion: 'shake', dx: 0, dy: 0, scaleFrom: 1, scaleTo: 1, shake: 0.35 };
    d.entrance = 'fade'; d.loop = 'none'; d.tempo = 1; d.easing = 'hold-then-move';
    d.particles = { direction: 'outward', speed: 0.7, kindHint: s.water ? 'bubbles' : 'dust' };
    d.light = { from: inp.lightStart, to: round4(Math.min(inp.lightEnd, inp.lightStart * 0.94)) };
    d.reason = 'warning: restrained shake alone, frame locked';
  } else if (kind === 'reveal') {
    d.camera = { move: 'push-in', amount: 0.025, easing: 'hold-then-move', holdBefore: 0.35, tiltDeg: 0 , wholeFrame: false, cameraReason: '' };
    d.subject = { motion: 'still', dx: 0, dy: 0, scaleFrom: 1, scaleTo: 1, shake: 0 }; // push-in carries reveal alone
    // owner 2026-12-24: blur entrances don't fit this video
    d.entrance = 'fade'; d.loop = 'none'; d.tempo = 0.75; d.easing = 'hold-then-move';
    d.light = { from: inp.lightStart, to: round4(Math.min(1, Math.max(inp.lightEnd, inp.lightStart * 1.06))) };
    d.reason = 'reveal: held beat, then slow push-in as light lifts';
  } else if (kind === 'contrast') {
    const dirSign = inp.contrastFlip ? -1 : 1;
    d.camera = { move: dirSign > 0 ? 'pan-right' : 'pan-left', amount: 4, easing: 'settle', holdBefore: 0.1, tiltDeg: 0, wholeFrame: false, cameraReason: 'contrast: pan alone, subject does not also travel' };
    d.subject = { motion: 'still', dx: 0, dy: 0, scaleFrom: 1, scaleTo: 1, shake: 0 };
    d.entrance = 'fade';
    d.loop = 'none'; d.tempo = 0.95; d.easing = 'settle';
    d.reason = 'contrast: lateral pan from the other side to the focus side';
  } else if (kind === 'cause') {
    // Follow the arrow: cause on the left drives effect to the right.
    d.camera = { move: 'hold', amount: 0, easing: 'settle', holdBefore: 0.05, tiltDeg: 0, wholeFrame: false, cameraReason: 'locked: subject follows the arrow alone' };
    d.subject = { motion: 'follow-arrow', dx: 3.2, dy: 0, scaleFrom: 1, scaleTo: 1, shake: 0 };
    d.entrance = 'fade'; d.loop = 'none'; d.tempo = 1; d.easing = 'anticipate-settle';
    d.particles = { direction: 'right', speed: 0.8, kindHint: null };
    d.reason = 'cause: motion follows the arrow, cause to effect';
  } else if (kind === 'conclusion' || (inp.isLast && intention.tone === 'hope')) {
    d.camera = { move: rising || s.ascent ? 'track-up' : 'pull-back', amount: rising || s.ascent ? 4.5 : 0.025, easing: 'settle', holdBefore: 0.1, tiltDeg: 0 , wholeFrame: false, cameraReason: '' };
    d.subject = { motion: 'settle', dx: 0, dy: -0.5, scaleFrom: 1, scaleTo: 1.005, shake: 0 };
    d.entrance = 'fade'; d.loop = 'none'; d.tempo = 0.8; d.easing = 'anticipate-settle';
    d.light = { from: inp.lightStart, to: round4(Math.min(1, Math.max(inp.lightEnd, inp.lightStart + 0.05))) };
    d.particles = { direction: 'down', speed: 0.35, kindHint: 'pollen' };
    d.reason = 'conclusion: rise and settle, light returns, frame opens';
  } else if (grief && !sinking) {
    d.camera = { move: 'hold', amount: 0, easing: 'gentle-drift', holdBefore: 0.15, tiltDeg: 0, wholeFrame: false, cameraReason: 'locked: grief is near-still' };
    d.subject = { motion: 'drift', dx: 0, dy: 0.4, scaleFrom: 1, scaleTo: 0.997, shake: 0 };
    d.entrance = 'fade'; d.loop = 'drift'; d.tempo = 0.55; d.easing = 'gentle-drift';
    d.particles = { direction: 'down', speed: 0.2, kindHint: 'dust' };
    stillness();
    d.reason = 'grief/silence: near-still slow drift, frame recedes';
  } else if (joyful && !sinking) {
    d.camera = { move: 'hold', amount: 0, easing: 'anticipate-settle', holdBefore: 0, tiltDeg: 0, wholeFrame: false, cameraReason: 'locked: joyful sway carries alone, no zoom' };
    d.subject = { motion: 'sway', dx: 0.5, dy: -0.6, scaleFrom: 1, scaleTo: 1.012, shake: 0 };
    d.entrance = 'fade'; d.loop = 'sway'; d.tempo = 1.15; d.easing = 'anticipate-settle';
    d.particles = { direction: 'up', speed: 0.55, kindHint: s.water ? 'bubbles' : 'embers' };
    d.light = { from: inp.lightStart, to: round4(Math.min(1, Math.max(inp.lightEnd, inp.lightStart + 0.03))) };
    d.reason = 'joy/energy: gentle sway alone, frame locked';
  } else if (kind === 'negation') {
    d.camera = { move: 'hold', amount: 0, easing: 'settle', holdBefore: 0.1, tiltDeg: 0, wholeFrame: false, cameraReason: 'locked: denied thing recedes alone' };
    d.subject = { motion: 'recede', dx: 0, dy: 0.4, scaleFrom: 1.01, scaleTo: 0.995, shake: 0 };
    d.entrance = 'fade'; d.loop = 'none'; d.tempo = 0.85; d.easing = 'settle';
    d.reason = 'negation: denied thing recedes, frame pulls back';
  } else if (s.journey > 0) {
    d.camera = { move: 'pan-right', amount: 4, easing: 'gentle-drift', holdBefore: 0, tiltDeg: 0, wholeFrame: false, cameraReason: 'journey: pan alone, subject does not also advance' };
    d.subject = { motion: 'still', dx: 0, dy: 0, scaleFrom: 1, scaleTo: 1, shake: 0 };
    d.entrance = 'fade'; d.loop = 'none'; d.tempo = 0.95; d.easing = 'gentle-drift';
    d.particles = { direction: 'left', speed: 0.5, kindHint: s.water ? 'bubbles' : 'pollen' };
    d.reason = 'journey: travelling pan, world streams past';
  } else if (kind === 'metaphor') {
    d.camera = { move: 'hold', amount: 0, easing: 'gentle-drift', holdBefore: 0.1, tiltDeg: 0, wholeFrame: false, cameraReason: 'locked: metaphor drift alone, no push-in' };
    d.subject = { motion: 'drift', dx: 0.3, dy: -0.3, scaleFrom: 1, scaleTo: 1.005, shake: 0 };
    // owner 2026-12-24: blur entrances don't fit this video
    d.entrance = 'fade'; d.loop = s.wind ? 'sway' : 'none'; d.tempo = 0.8; d.easing = 'gentle-drift';
    d.reason = 'metaphor: slow drift into the image';
  }

  // Vertical story overlay: depth/light/particles follow the whole
  // script's descent/ascent whatever the local intention, except that
  // a question's stillness and a warning's shake keep the subject.
  if (sinking || (deep && !rising)) {
    const sinkDy = round4(1.2 + 3.4 * Math.max(0, inp.depthEnd - inp.depthStart) + (deep ? 0.8 : 0));
    // A reveal/conclusion keeps its own camera even at depth; only the
    // particles and light below still follow the descent.
    if (kind !== 'question' && kind !== 'warning' && kind !== 'reveal' && kind !== 'conclusion' && kind !== 'contrast' && kind !== 'cause') {
      d.camera = {
        move: s.descent >= 2 ? 'track-down' : 'tilt-down',
        amount: s.descent >= 2 ? 5 : 4,
        easing: 'slow-sink', holdBefore: 0, tiltDeg: 0,
        wholeFrame: false, cameraReason: '',
      };
      d.subject = { motion: 'sink', dx: 0, dy: round4(sinkDy * 0.4), scaleFrom: 1, scaleTo: 0.995, shake: 0 }; // camera tracks down; subject does not also plunge
      d.entrance = 'fade'; d.easing = 'slow-sink'; d.tempo = Math.min(d.tempo, 0.7);
      if (d.loop === 'sway') d.loop = 'drift';
      d.reason = 'descent: slow sink, camera follows down, light fades with depth';
    }
    // Particles stream UP past a sinking subject (bubbles in water).
    d.particles = {
      direction: 'up',
      speed: round4(0.5 + inp.depthEnd * 0.7),
      kindHint: s.water ? 'bubbles' : 'dust',
    };
    d.light = { from: inp.lightStart, to: inp.lightEnd };
  } else if (rising && kind !== 'question' && kind !== 'warning' && kind !== 'conclusion') {
    d.camera = { move: 'track-up', amount: 4.5, easing: 'settle', holdBefore: 0.05, tiltDeg: 0 , wholeFrame: false, cameraReason: '' };
    d.subject = { motion: 'rise', dx: 0, dy: -0.8, scaleFrom: 1, scaleTo: 1.008, shake: 0 }; // camera tracks up; gentle rise only
    d.entrance = 'slide-up'; d.easing = 'anticipate-settle'; d.tempo = Math.max(d.tempo, 0.85);
    d.particles = { direction: 'down', speed: 0.4, kindHint: s.water ? 'bubbles' : 'pollen' };
    d.light = { from: inp.lightStart, to: inp.lightEnd };
    d.reason = 'ascent: subject rises toward light, camera tracks up';
  }

  if (s.heart > 0 && d.loop === 'none') d.loop = 'heartbeat';
  if (s.wind > 0 && d.loop === 'none' && kind !== 'question') d.loop = 'sway';

  d.subject.dx = round4(d.subject.dx);
  d.subject.dy = round4(d.subject.dy);
  return d;
}

/* ------------------------------------------------------------------ */
/* Keyframe helpers (motionComposer-compatible)                        */
/* ------------------------------------------------------------------ */

export function curveKey(at: number, value: number, curve: MotionCurveName): MotionKey {
  const c = MOTION_CURVES[curve];
  return { at: round4(clamp(at, 0, 1)), value: round4(value), easing: c.easing, ...(c.curve ? { curve: [...c.curve] as BezierCurve } : {}) };
}

export interface AnticipationOptions {
  from: number;
  to: number;
  /** Scene fraction where the move starts / settles. Defaults 0 / 0.85. */
  startAt?: number;
  settleAt?: number;
  /** Counter-move before the move, fraction of travel. Default 0.08. */
  anticipation?: number;
  /** Overshoot past the target, fraction of travel. Default 0.06. */
  overshoot?: number;
  curve?: MotionCurveName;
}

/**
 * Anticipation -> overshoot -> settle keyframes for one numeric track.
 * The classic animation-principle shape, on smooth curves — this is
 * what replaces generic bounce/pulse. Travel of 0 yields a held track.
 */
export function anticipationKeys(opts: AnticipationOptions): MotionKey[] {
  const from = clamp(opts.from, -1e6, 1e6, 0);
  const to = clamp(opts.to, -1e6, 1e6, from);
  const startAt = clamp(opts.startAt ?? 0, 0, 0.9);
  const settleAt = clamp(opts.settleAt ?? 0.85, startAt + 0.05, 1);
  const curve = opts.curve ?? 'anticipate-settle';
  const travel = to - from;
  if (Math.abs(travel) < 1e-9) {
    return [curveKey(0, from, curve), curveKey(1, to, curve)];
  }
  const anti = clamp(opts.anticipation ?? 0.08, 0, 0.4) * travel;
  const over = clamp(opts.overshoot ?? 0.06, 0, 0.4) * travel;
  const span = settleAt - startAt;
  const keys: MotionKey[] = [];
  if (startAt > 0) keys.push({ at: 0, value: round4(from), easing: 'hold' });
  keys.push(curveKey(startAt, from, curve));
  if (anti !== 0) keys.push(curveKey(startAt + span * 0.18, from - anti, curve));
  if (over !== 0) keys.push(curveKey(startAt + span * 0.78, to + over, curve));
  keys.push(curveKey(settleAt, to, curve));
  if (settleAt < 1) keys.push(curveKey(1, to, curve));
  return dedupeKeys(keys);
}

function dedupeKeys(keys: MotionKey[]): MotionKey[] {
  const byAt = new Map<number, MotionKey>();
  keys.forEach((k) => byAt.set(k.at, k));
  return [...byAt.values()].sort((a, b) => a.at - b.at);
}

/** Smooth two-point track, optionally held still before it moves. */
function glideKeys(from: number, to: number, curve: MotionCurveName, holdBefore = 0): MotionKey[] {
  if (holdBefore > 0.01 && Math.abs(to - from) > 1e-9) {
    return dedupeKeys([
      { at: 0, value: round4(from), easing: 'hold' },
      curveKey(holdBefore, from, curve),
      curveKey(1, to, curve),
    ]);
  }
  return [curveKey(0, from, curve), curveKey(1, to, curve)];
}

/* ------------------------------------------------------------------ */
/* Layer tracks                                                        */
/* ------------------------------------------------------------------ */

export interface LayerBase { x?: number; y?: number; opacity?: number; rotation?: number }

/**
 * MotionTracks for one layer of a directed scene.
 * depth: 0 = far background, 1 = nearest foreground (subject plane).
 * base: the element's own x/y/opacity/rotation — x/y tracks are
 * absolute stage % in motionComposer, so offsets ride on the base.
 * Full-bleed illustration layers (background/mid/foreground) keep
 * scale >= ~1.03 so camera travel never reveals a frame edge.
 */
export function motionTracksForLayer(
  direction: MotionDirection,
  depth: number,
  role: LayerRole,
  base: LayerBase = {},
): MotionTracks {
  const dep = clamp(depth, 0, 1);
  const bx = clamp(base.x ?? 0, -200, 200);
  const by = clamp(base.y ?? 0, -200, 200);
  const bo = clamp(base.opacity ?? 1, 0, 1, 1);
  const br = clamp(base.rotation ?? 0, -360, 360);
  const cam = direction.camera;
  const sub = direction.subject;

  const parallax =
    role === 'subject' ? 1
    : role === 'text' ? 0
    : role === 'particles' ? direction.parallax.foreground
    : direction.parallax.background +
      (direction.parallax.foreground - direction.parallax.background) * dep;

  // Camera travel in stage % (focus movement); layers drift opposite.
  const camDx = cam.move === 'pan-right' ? cam.amount : cam.move === 'pan-left' ? -cam.amount : 0;
  const camDy =
    cam.move === 'track-down' || cam.move === 'tilt-down' ? cam.amount
    : cam.move === 'track-up' || cam.move === 'tilt-up' ? -cam.amount : 0;
  const zoomDelta =
    cam.move === 'push-in' ? cam.amount : cam.move === 'pull-back' ? -cam.amount : 0;

  // Subject travel share: the subject itself takes all of it;
  // illustration planes take a depth-weighted share so a sink/rise
  // still reads when the hero is painted into a full-bleed layer.
  const subjectShare =
    role === 'subject' ? 1
    : role === 'text' ? 0
    : role === 'particles' ? 0.15
    : 0.3 + 0.55 * dep;

  // Locked camera: illustration planes stay put (no constant drift
  // repaint on every full-bleed layer — that was remaining glitch).
  // Only the subject/particles move; light may still fade.
  // Background/midground/foreground planes NEVER move (owner
  // 2026-12-24): only subject objects and effect/particle layers
  // travel. Even a hand-made wholeFrame direction cannot drag a
  // background plane; light may still fade (an effect, not motion).
  const planeStill = role !== 'subject' && role !== 'particles';
  const dxTotal = planeStill ? 0 : sub.dx * subjectShare - camDx * parallax * 0.25;
  const dyTotal = planeStill ? 0 : sub.dy * subjectShare - camDy * parallax * 0.15;

  const tracks: MotionTracks = {};

  // X: shake (warning subject only), anticipation travel, or glide.
  if (role === 'subject' && sub.shake > 0) {
    const a = sub.shake;
    const pts: [number, number][] = [
      [0, 0], [0.3, 0], [0.38, a], [0.46, -a * 0.85], [0.54, a * 0.6],
      [0.62, -a * 0.4], [0.7, a * 0.2], [0.78, 0], [1, 0],
    ];
    tracks.x = pts.map(([at, v]) => curveKey(at, bx + v, 'gentle-drift'));
  } else if (Math.abs(dxTotal) > 0.01) {
    tracks.x = sub.motion === 'follow-arrow' || sub.motion === 'advance'
      ? anticipationKeys({ from: bx, to: bx + dxTotal, startAt: cam.holdBefore, anticipation: 0.05, overshoot: 0.04 })
      : glideKeys(bx, bx + dxTotal, direction.easing, cam.holdBefore);
  }

  // Y: sink/rise/settle. Sinking is heavy (no overshoot); rising and
  // settling anticipate and overshoot a little, then rest.
  if (Math.abs(dyTotal) > 0.01) {
    tracks.y =
      sub.motion === 'sink' || direction.easing === 'slow-sink'
        ? glideKeys(by, by + dyTotal, 'slow-sink', cam.holdBefore)
        : anticipationKeys({
            from: by, to: by + dyTotal, startAt: cam.holdBefore,
            anticipation: sub.motion === 'rise' || sub.motion === 'settle' ? 0.1 : 0.04,
            overshoot: 0.05, curve: direction.easing,
          });
  }

  // Scale: camera zoom shared by parallax; subject scale on subject.
  const fullBleed = role === 'background' || role === 'midground' || role === 'foreground';
  const scaleBase = fullBleed ? 1.03 + dep * 0.025 : 1;
  let scaleFrom = scaleBase;
  let scaleTo = planeStill ? scaleBase : scaleBase + zoomDelta * (0.35 + 0.65 * parallax);
  if (role === 'subject') {
    scaleFrom = sub.scaleFrom;
    scaleTo = sub.scaleTo + zoomDelta * 0.5;
  }
  if (role === 'text') { scaleFrom = 1; scaleTo = 1; }
  scaleFrom = clamp(scaleFrom, fullBleed ? 1.02 : 0.9, 1.3);
  scaleTo = clamp(scaleTo, fullBleed ? 1.02 : 0.9, 1.35);
  if (Math.abs(scaleTo - scaleFrom) > 0.002) {
    tracks.scale = cam.holdBefore > 0.01
      ? glideKeys(scaleFrom, scaleTo, cam.easing, cam.holdBefore)
      : anticipationKeys({
          from: scaleFrom, to: scaleTo, anticipation: 0,
          overshoot: direction.loop === 'sway' ? 0.15 : 0.03, curve: cam.easing,
        });
  }
  // No constant "safe" scale on a still plane: background/midground/
  // foreground planes never travel (above), so the old 1.03+ constant
  // scale track only held every setting band permanently zoomed past
  // its composed position — a cropped, shifted ground, not safety.
  // A still plane sits at exact composition scale (absent a track,
  // scale falls back to 1), like the background plane itself.

  // Light: illustration planes take the full depth fade; the subject
  // keeps a little more presence; text never dims (readability).
  if (role !== 'text' && Math.abs(direction.light.to - direction.light.from) > 0.005) {
    const share = role === 'subject' ? 0.65 : 1;
    const from = clamp(bo * (1 - (1 - direction.light.from) * share), 0, 1);
    const to = clamp(bo * (1 - (1 - direction.light.to) * share), 0, 1);
    tracks.opacity = glideKeys(from, to, 'slow-sink');
  }

  // Tilt: question/warning frame lean, subject plane only.
  if (role === 'subject' && cam.tiltDeg !== 0) {
    tracks.rotation = glideKeys(br, br + cam.tiltDeg, 'gentle-drift', cam.holdBefore);
  }

  return tracks;
}

/** LoopAnimation for a layer. Never 'pulse'. Drift lives in tracks. */
export function loopAnimationFor(direction: MotionDirection, role: LayerRole): LoopAnimation {
  if (role !== 'subject') return 'none';
  if (direction.loop === 'heartbeat') return 'heartbeat';
  if (direction.loop === 'sway') return 'sway';
  return 'none'; // 'drift' is realised by the motion tracks themselves
}

/**
 * Scene.cameraMotion for a directed scene. Undefined for a hold
 * (question/stillness): no camera move at all is the direction.
 * Pan/tilt/track ride on a slight zoom so the focus can travel
 * without exposing frame edges (cameraAtTime clamps focus by zoom).
 */
export function cameraMotionFor(direction: MotionDirection): CameraMotion | undefined {
  // Background never moves (owner 2026-12-24): automatic direction
  // never produces a whole-frame camera move. Movement lives on
  // the separate object/effect layers. (A cameraMotion the user
  // sets manually on a scene is a different path and stays hers.)
  void direction;
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Applying direction to elements / a scene                            */
/* ------------------------------------------------------------------ */

export interface ApplyStoryMotionOptions {
  /** Element id that is the story subject (hero). */
  subjectId?: string;
  /** Override role/depth inference per element. */
  roleFor?: (element: CanvasElement, index: number) => { role: LayerRole; depth: number } | undefined;
  /** Set entrance animation on subject/text (default true). */
  setEntrance?: boolean;
}

const TEXT_TYPES = new Set(['heading', 'body', 'callout', 'metric', 'stat-pair', 'step-badge']);

/**
 * A split setting subpart is still setting, not an object
 * (owner architecture verdict 2026-12-24: background never
 * moves; object and background are different things). The
 * background plane splits into named pieces — library shelf,
 * bank columns, market bunting, rooftop skyline — and each
 * piece used to drift on its own sign, so the room tore
 * itself apart shelf one way, table the other: background
 * motion in pieces. Setting-background pieces stay still;
 * sun/cloud/birds are atmosphere effect over the background
 * and keep living. Setting-midground fixtures and furniture
 * (counter, bench, cabinet, sofa, desk) stay still too,
 * while the people, vehicles and water living in that
 * midground (teller, pupil, train, ripple) keep their
 * motion. A near-frame-spanning foreground ground band
 * (field foreground, riverbank reed, garden foreground)
 * is ground, not an object: sliding it moves the earth
 * the scene stands on.
 */
export function isStillSettingLabel(label: string, width = 0): boolean {
  const setting = label.match(/(?:^|\/ )Setting (background|midground)(?: \/ (.+))?$/);
  if (setting) {
    const part = setting[2] ?? '';
    if (!part) return true;
    if (setting[1] === 'background') {
      return !/\b(sun|cloud|birds|moon|stars?)\b/i.test(part);
    }
    return !/\b(teller|pupil|teacher|people|person|children|visitor|witness|farmer|train|boat|ferry|bus|bicycle|ripple|clothes|birds|fish|dog|cat|horse|goat)\b/i.test(part);
  }
  // Numbered foreground planes ("Foreground and people 1 / Field
  // stone", 82 wide) are the same ground band — the ordinal and a
  // slightly narrower span let it slide and own object clicks.
  // Floor/ground material is setting at ANY width: the kitchen/
  // home/library rug (38 wide), riverbank stone and clay, field
  // dirt and workshop sawdust are the floor the scene stands on,
  // yet under the old width gate each one slid up, drifted on its
  // own sign against the still counter/cabinet, owned the click
  // over its box and staggered like an object — the room floor
  // moving in pieces. A lamp or fence is a grabbable object when
  // narrow, so those stay setting only as a wide band; the near/
  // far bank strips are ground bands by name.
  const foreground = label.match(/(?:^|\/ )Foreground and people(?: \d+)? \/ (.+)$/);
  if (foreground) {
    if (/\b(foreground|reed|grass|stone|dirt|clay|sawdust|floor|ground|pavement|road|platform|mat|rug|carpet|seam|stepping)\b/i.test(foreground[1])) return true;
    if (width >= 80 && /\b(lamp|fence|near|far)\b/i.test(foreground[1])) return true;
    return false;
  }
  // A ground band under any plane name (solar field / field
  // grass) is still ground when it nearly spans the frame.
  const part = label.split('/').pop() ?? '';
  if (width >= 85 && /\b(grass|foreground)\b/i.test(part)) return true;
  return false;
}

/**
 * Pure: returns NEW elements with meaning-driven motionTracks,
 * generic 'pulse' loops removed, heartbeat/sway only on the subject,
 * and the directed entrance on subject/text. Delays, layout, colours
 * and every other field are preserved. Illustration planes are
 * depth-ranked by zIndex among full-bleed/diagram image layers.
 */
export function applyStoryMotion(
  elements: readonly CanvasElement[],
  direction: MotionDirection,
  options: ApplyStoryMotionOptions = {},
): CanvasElement[] {
  const planes = elements
    .filter((e) => e.type === 'image' && (e.fullBleed || e.diagram))
    .slice()
    .sort((a, b) => a.zIndex - b.zIndex);
  const planeDepth = new Map<string, number>();
  planes.forEach((e, i) => planeDepth.set(e.id, planes.length <= 1 ? 0.6 : i / (planes.length - 1)));

  return elements.map((el, i) => {
    const override = options.roleFor?.(el, i);
    let role: LayerRole;
    let depth: number;
    if (override) {
      ({ role, depth } = override);
    } else if (options.subjectId ? el.id === options.subjectId : /hero|subject/i.test(el.label)) {
      role = 'subject'; depth = 1;
    } else if (TEXT_TYPES.has(el.type)) {
      role = 'text'; depth = 1;
    } else if (planeDepth.has(el.id)) {
      depth = planeDepth.get(el.id)!;
      role = depth < 0.34 ? 'background' : depth < 0.75 ? 'midground' : 'foreground';
    } else {
      role = 'foreground'; depth = 0.8;
    }

    const next: CanvasElement = {
      ...el,
      // Part sublayers keep their own oscillation tracks (owner
      // 2026-12-23: multi-layer parts movement, not whole-frame only);
      // direction tracks fill the rest.
      // Layer tracks set at composition time (parallax travel, part
      // oscillation, hero action) must SURVIVE direction — overwriting
      // them here froze every plane (owner verdict 2026-12-23: no
      // animation, one layer). Direction fills opacity/rotation and
      // any axis the layer did not already animate.
      motionTracks: el.motionTracks && Object.keys(el.motionTracks).length
        ? { ...motionTracksForLayer(direction, depth, role, {
            x: el.x, y: el.y, opacity: el.opacity, rotation: el.rotation ?? 0,
          }), ...el.motionTracks }
        : motionTracksForLayer(direction, depth, role, {
            x: el.x, y: el.y, opacity: el.opacity, rotation: el.rotation ?? 0,
          }),
      // Character/object life set at composition time survives direction:
      // overwriting it here left every character frozen (owner
      // 2026-12-23). Direction loop only fills in when none was set.
      loopAnimation: el.loopAnimation && ['float','sway','bob','heartbeat','shimmer'].includes(el.loopAnimation)
        ? el.loopAnimation : loopAnimationFor(direction, role),
      loopSpeed: el.loopAnimation && ['float','sway','bob','heartbeat','shimmer'].includes(el.loopAnimation)
        ? (el.loopSpeed ?? direction.tempo) : direction.tempo,
    };
    // Architecture guard (owner verdict 2026-12-24): the farthest
    // plane is the background, a separate still layer. Composition
    // tracks merged above must not smuggle parallax travel or zoom
    // back onto it — only a light/opacity effect may change over it.
    // Object planes above keep their own drift. The same rule covers
    // every frame-spanning setting band above the background (river,
    // lawn, road, ground, street): it is setting, not an object, so
    // a merged drift/scale track or a slide/pop entrance would move
    // the ground itself. The hero subject and effect overlays
    // (intention/relation/paper grain/foreground frame) are exempt —
    // object and effect motion is exactly what may move.
    const environmentBand = role !== 'subject' && role !== 'text' && role !== 'particles'
      && el.type === 'image'
      && ((el.width >= 99 || el.height >= 99) || isStillSettingLabel(el.label, el.width))
      && !/(^|\/ )Hero\b/.test(el.label)
      && !/\b(Intention|Relation|Paper grain|Foreground frame)\b/.test(el.label);
    if ((role === 'background' && planeDepth.get(el.id) === 0) || environmentBand) {
      if (next.motionTracks) {
        const { x: _x, y: _y, scale: _scale, rotation: _rotation, ...rest } = next.motionTracks;
        next.motionTracks = rest;
      }
      if (!next.loopAnimation || next.loopAnimation === 'float' || next.loopAnimation === 'bob') {
        next.loopAnimation = 'none';
      }
      if (environmentBand && next.animation !== 'fade' && next.animation !== 'none') {
        next.animation = 'fade';
      }
    }
    if (options.setEntrance !== false && (role === 'subject' || role === 'text')) {
      next.animation = direction.entrance;
      next.easing = 'ease-out';
      next.animDuration = round4(clamp(0.55 / direction.tempo, 0.3, 1.4));
    }
    // The subject role is not permission to move a clipped, nearly
    // frame-wide illustration on that axis. The composition pass already
    // omitted those tracks, but the story-motion merge above filled them
    // back in, exposing the frame edge on portrait crops. Preserve motion
    // on the free axis; avoid indirect translation via loops/entrances.
    // This applies to generated diagram/image planes, not ordinary or
    // manually authored artwork.
    if(el.type==='image'&&(el.fullBleed||el.diagram)&&!el.manualAdded&&!el.manualEdit&&!el.locked&&!el.agentEdited){
      const spansX=el.width>=99,spansY=el.height>=99;
      if(spansX||spansY){
        const tracks={...next.motionTracks};
        if(spansX)delete tracks.x;
        if(spansY)delete tracks.y;
        // Keep the remaining cropped plane inside the available frame
        // slack. Monotone easing avoids a Bezier overshoot beyond a
        // clamped key (e.g. a 100%-wide field touching the bottom edge).
        const bounded=(keys:MotionTracks['x'],size:number)=>keys?.map(k=>({
          at:k.at,value:round4(clamp(k.value,0,Math.max(0,100-size))),easing:'smooth' as const,
        }));
        if(spansX&&!spansY&&tracks.y)tracks.y=bounded(tracks.y,el.height);
        if(spansY&&!spansX&&tracks.x)tracks.x=bounded(tracks.x,el.width);
        delete tracks.rotation;delete tracks.scale;
        next.motionTracks=tracks;
        if(next.loopAnimation&&next.loopAnimation!=='none'&&next.loopAnimation!=='shimmer')next.loopAnimation='none';
        const horizontal=next.animation==='slide-left'||next.animation==='slide-right';
        const vertical=next.animation==='slide-up'||next.animation==='slide-down'||next.animation==='bounce-in';
        if(spansX&&horizontal||spansY&&vertical||['pop','zoom-in','rotate-in'].includes(next.animation))next.animation='fade';
        const exit=next.exitAnimation;
        if(spansX&&(exit==='slide-left-out'||exit==='slide-right-out')||spansY&&(exit==='slide-up-out'||exit==='slide-down-out')||exit==='rotate-out'||exit==='zoom-out')next.exitAnimation='fade-out';
      }
    }
    return next;
  });
}

/**
 * Pure scene-level wiring: directed elements + directed camera.
 * A 'hold' direction removes cameraMotion (stillness is the point)
 * unless preserveCamera is set (e.g. a user-authored camera).
 */
export function applyStoryMotionToScene(
  scene: Scene,
  direction: MotionDirection,
  options: ApplyStoryMotionOptions & { preserveCamera?: boolean } = {},
): Scene {
  return {
    ...scene,
    elements: applyStoryMotion(scene.elements, direction, options),
    cameraMotion: options.preserveCamera ? scene.cameraMotion : cameraMotionFor(direction),
  };
}
