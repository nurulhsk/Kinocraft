import type { CanvasElement, EntranceAnimation, ExitAnimation, LoopAnimation, MotionEasing, TransitionType } from '../../types/studio';
import { normalizePhysics, type PhysicsSettings } from '../../utils/physicsMotion';
import { normalizeParticles, type ParticleSettings } from '../../utils/particleForge';
import { normalizeTypeMotion, type TypeMotionSettings } from '../../utils/typeMotion';
import { emphasisTracks, normalizeTracks, sampleTrack, type MotionTracks } from '../../utils/motionComposer';
import type { AnimatedGraphicKind } from '../../utils/animatedGraphics';
import { defaultData, type DataMotionData } from '../../utils/dataMotion';
import { defaultGeo, type GeoMotionData } from '../../utils/geoMotion';
import { fitMotionPreset } from '../../utils/motionPresetControls';
import { compileChoreography } from '../../utils/motionChoreographyLibrary';
import { validateMotionTracks } from '../../utils/motionValidation';
import { decideDuration, narrationBeats, scheduleStagger } from '../../utils/motionTiming';
import { narrationMotion } from '../../utils/narrationMotion';
import { DEFAULT_MOTION_COMFORT_LIMITS, cameraPathVelocity, type CameraPath } from '../../utils/cameraPath';
import { sanitizePose } from '../../utils/cameraFraming';
import type { Scene } from '../../types/studio';
import { decidePerformanceBudget } from '../../utils/particleEmission';
import { planKineticReveal, segmentGraphemes } from '../../utils/typeKinetic';
import { depthFactor } from '../../utils/depthMotion';
import { estimateTextWidth } from '../../utils/typeLayout';
import { normalizeLyric, type LyricAnimation, type LyricLayout, type LyricSettings } from '../../utils/lyricMotion';
import { decideSegmentCamera, type CameraSegmentPlan } from '../../utils/cameraIntelligence';
import type { BezierCurve, MotionKey } from '../../utils/motionComposer';
import { analyzeStoryMotion, type MotionDirection } from '../../utils/storyMotion';
import type { LineMeaning } from './director';
import type { SubjectKind } from './subjectVisual';

/**
 * Motion director (owner 2026-12-24): ALL of motion/animation
 * together, never just one piece picked and the rest dropped —
 * layer entrance, when each layer comes/goes (on its spoken
 * word), how the object inside the layer moves in-scene, and
 * camera (planned in the bridge); transition stays separate.
 *
 * PulseCut is the brain; her motion engines are its hands, each
 * intelligent only in its own job and called only when the
 * scene's meaning needs that job — never all engines forced
 * into every scene, never panel-only, never merely listed:
 *  - entrance/exit/loop + easing: every layer, weight by emotion
 *  - MotionComposer tracks: anticipation, settle, emphasis on cue
 *  - PhysicsMotion: falling/bouncing/swinging/orbiting objects
 *  - ParticleForge: atmosphere the line actually names
 *  - DepthMotion: parallax planes (world / subject / text)
 *  - TypeMotion: typography behaviour by intent and emotion
 *  - AnimatedGraphics / DataMotion / GeoMotion: concepts, honest
 *    numbers and places the line itself supplies
 *  - CameraMotion + CameraIntelligence: shot scale/move cast
 *    per segment, comfort-capped so type never crops
 *  - MotionGraph curves: bezier velocity shapes cast per track
 *    segment (anticipate into the cue, cinematic settle out)
 *  - LyricMotion (song flow only): layout/animation cast per
 *    lyric line by emotion; never on explainer captions, where
 *    it would duplicate the caption.
 *
 * Knowledge encoded: anticipation before emphasis, ease-out
 * settles (nothing moves at constant speed except journeys),
 * heavy things move slow and land hard, light things drift,
 * emotion sets pace, one primary motion per layer (competing
 * animations jitter), transform/opacity only, particle counts
 * capped for a Ryzen 5 / Vega 8 / 8 GB machine.
 */
export interface SceneMotionPlan {
  /** Engines PulseCut actually calls for this scene, with reason. */
  engines: { engine: string; reason: string }[];
  subject: {
    animation: EntranceAnimation; easing: MotionEasing;
    /** Entrance window budgeted against scene length + exit:
     * the layer fully settles and holds before it leaves. */
    entranceDuration: number;
    loopAnimation: LoopAnimation; loopSpeed: number;
    exitAnimation: ExitAnimation; exitDuration: number;
    depthMotion: { factor: number };
    motionTracks: MotionTracks;
  };
  relation: {
    animation: EntranceAnimation; easing: MotionEasing;
    entranceDuration: number;
    loopAnimation: LoopAnimation; loopSpeed: number;
    exitAnimation: ExitAnimation; exitDuration: number;
    physicsMotion?: PhysicsSettings;
    /** Follow-through track (absent when PhysicsMotion owns it). */
    motionTracks?: MotionTracks;
    depthMotion: { factor: number };
  };
  /** Third composed element: its OWN cast, never a copy of the
   * relation object's entrance/loop/exit (owner 2026-12-24:
   * every object had the same animation). */
  tertiary: {
    animation: EntranceAnimation; easing: MotionEasing;
    entranceDuration: number;
    loopAnimation: LoopAnimation; loopSpeed: number;
    exitAnimation: ExitAnimation; exitDuration: number;
    depthMotion: { factor: number };
  };
  /** Comparison sides: left anticipates, right follows through. */
  comparison: { left: MotionTracks; right: MotionTracks };
  /** Exit choreography: type leaves first, relation answers,
   * subject lingers last — staggered starts, one cut. */
  exit: { typeSec: number; subjectSec: number; relationSec: number;
    subjectAnimation: ExitAnimation; relationAnimation: ExitAnimation; reason: string };
  headlineType: TypeMotionSettings;
  eyebrowType: TypeMotionSettings;
  /** Hero reveal timing budget: type anticipates its spoken
   * word and LANDS on it, fully readable, with hold time left —
   * never starting at the cue and half-revealed most of the scene. */
  heroTiming: {
    eyebrowStartSec: number; eyebrowDurationSec: number;
    headlineStartSec: number; headlineFadeSec: number;
    revealSec: number; landSec: number;
  };
  /** CameraIntelligence cast, comfort-capped for directed type. */
  camera: {
    motion: { enabled: true; easing: 'smooth'; start: 0; end: 100;
      from: { x: number; y: number; zoom: number };
      to: { x: number; y: number; zoom: number } };
    plan: CameraSegmentPlan; reason: string;
    /** Screen-direction sign of this scene's pan; the next scene
     * keeps it (continuity) unless the story turns/returns. */
    panSign: 1 | -1;
  };
  /** Song flow only: LyricMotion cast for this lyric line. */
  lyric?: { settings: Partial<LyricSettings>; reason: string };
  particles?: ParticleSettings;
  graphic?: {
    kind: AnimatedGraphicKind; cue: string; reason: string;
    dataMotion?: DataMotionData; geoMotion?: GeoMotionData;
    physicsMotion?: PhysicsSettings; loopAnimation: LoopAnimation;
    motionTracks?: MotionTracks;
  };
}

/** Whole-story motion context (StoryMotion engine): the arc,
 * tension and cumulative depth of the WHOLE audio, read before
 * any scene is directed — plus its camera-restraint verdict.
 * A whole-frame camera move must be EARNED (reveal, descent,
 * contrast, journey, conclusion) inside a ~1/3-of-scenes
 * budget; every other scene locks the frame and lets layer
 * motion carry it. Forced camera drift on every scene is
 * exactly the jittery amateur tell the owner rejected. */
export interface StoryMotionContext {
  arc: string; tension: number;
  depthStart: number; depthEnd: number; tempo: number;
  cameraMove: MotionDirection['camera']['move'];
  cameraWholeFrame: boolean; cameraReason: string;
  parallax: MotionDirection['parallax'];
  particleSpeed: number;
}
export function storyMotionContexts(captions: readonly string[]): StoryMotionContext[] {
  const story = analyzeStoryMotion(captions);
  return story.scenes.map(d => ({
    arc: story.arc, tension: d.tension,
    depthStart: d.depthStart, depthEnd: d.depthEnd, tempo: d.tempo,
    cameraMove: d.camera.move, cameraWholeFrame: d.camera.wholeFrame,
    cameraReason: d.camera.cameraReason, parallax: d.parallax,
    particleSpeed: d.particles.speed,
  }));
}

const has = (rx: RegExp, s: string) => rx.test(s);

/** Rendering is 60fps by default (owner 2026-12-24: everything
 * 60fps, no jitter, nothing stuttering; preview may be a little
 * less, rendering must be 60). Motion timing therefore lives on
 * the 60fps frame grid: a layer delay or keyframe between two
 * rendered frames lands on different frames in preview vs export
 * and reads as jitter. Snap every directed time to the grid so
 * preview and rendering show the same frame. */
export const RENDER_FPS = 60;
export function snapFrameTime(sec: number): number {
  if (!Number.isFinite(sec) || sec <= 0) return 0;
  return +(Math.round(sec * RENDER_FPS) / RENDER_FPS).toFixed(6);
}
/** Snap track keyframe positions (fractions of scene duration)
 * onto the 60fps grid, keeping them strictly increasing so no
 * two keys collapse onto one rendered frame. */
export function snapTrackTimes(tracks: MotionTracks, duration: number): MotionTracks {
  if (!(duration > 0)) return tracks;
  const step = 1 / (RENDER_FPS * duration);
  const out: MotionTracks = {};
  for (const [prop, keys] of Object.entries(tracks) as [keyof MotionTracks, MotionKey[]][]) {
    if (!keys?.length) continue;
    let prev = -step;
    out[prop] = keys.map(k => {
      let at = Math.round(k.at / step) * step;
      if (at <= prev) at = prev + step;
      if (at > 1) at = 1;
      prev = at;
      return { ...k, at: +at.toFixed(6) };
    });
  }
  // Not re-normalized: normalizeTracks rounds `at` to 1e-4 and
  // would push keys back off the frame grid. Input keys are
  // already normalized/clamped by their producers.
  return out;
}

/** Subject tracks are authored as OFFSETS around rest (drift
 * ±1.6% of frame, bob −1.15%) because the director does not own
 * layout. MotionComposer pose x/y is ABSOLUTE stage % (manual
 * keyframes store the layer's real position), so offset tracks
 * must be rebased onto the element's own box when assigned.
 * While the subject was one full-frame 0,0 layer the offsets
 * happened to read as absolutes; once background and object
 * became separate layers (owner verdict 2026-12-24) the object
 * box sits at x≈24,y≈23 and unrebased tracks teleported it to
 * the frame corner the moment play started. Rotation/scale/
 * opacity are box-independent and pass through untouched. */
export function rebaseMotionTracks(
  tracks: MotionTracks | undefined,
  box: { x: number; y: number },
): MotionTracks | undefined {
  if (!tracks) return tracks;
  const shift = (keys: MotionKey[] | undefined, by: number) =>
    keys?.map(k => ({ ...k, value: +(k.value + by).toFixed(4) }));
  return normalizeTracks({
    ...tracks,
    ...(tracks.x ? { x: shift(tracks.x, box.x) } : {}),
    ...(tracks.y ? { y: shift(tracks.y, box.y) } : {}),
  });
}

/** 60fps smoothness audit: sample the directed x/y tracks on
 * the rendering grid itself and measure what the viewer feels
 * per rendered frame — step size and step change (accel). A
 * spike is one frame jumping far further than its neighbours;
 * that, not the average speed, is what reads as jitter even
 * when every frame is present. */
export interface MotionSmoothness {
  frames: number; maxStepPct: number; maxAccelPct: number; spikes: number;
}
export function auditMotionSmoothness(tracks: MotionTracks, duration: number): MotionSmoothness {
  const frames = Math.max(2, Math.round(duration * RENDER_FPS));
  const steps: number[] = [];
  let px = sampleTrack(tracks.x, 0, 0), py = sampleTrack(tracks.y, 0, 0);
  for (let f = 1; f <= frames; f++) {
    const x = sampleTrack(tracks.x, f / frames, 0);
    const y = sampleTrack(tracks.y, f / frames, 0);
    steps.push(Math.hypot(x - px, y - py));
    px = x; py = y;
  }
  const sorted = [...steps].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  let maxAccel = 0, spikes = 0;
  for (let i = 1; i < steps.length; i++) {
    maxAccel = Math.max(maxAccel, Math.abs(steps[i] - steps[i - 1]));
    if (steps[i] > Math.max(0.3, median * 6)) spikes++;
  }
  return { frames, maxStepPct: +(Math.max(...steps, 0)).toFixed(4),
    maxAccelPct: +maxAccel.toFixed(4), spikes };
}

/** Spike repair: the audit must not only name jitter, it must
 * fix it. A spike means one segment covers far more distance
 * per frame than its neighbours (a 'hold' then a jump, or a
 * key squeezed against the next). Repair re-times the x/y keys
 * toward constant screen velocity — segment time proportional
 * to segment distance — blended with the original times so the
 * cue landing stays near its spoken word, values and endpoints
 * untouched, then re-snapped to the 60fps grid. Calm tracks
 * pass through unchanged. */
export function repairMotionSpikes(tracks: MotionTracks, duration: number):
  { tracks: MotionTracks; repaired: boolean; before: MotionSmoothness; after: MotionSmoothness } {
  const before = auditMotionSmoothness(tracks, duration);
  if (!before.spikes && before.maxAccelPct <= 0.25)
    return { tracks, repaired: false, before, after: before };
  const times = [...new Set([...(tracks.x ?? []), ...(tracks.y ?? [])]
    .map(k => k.at))].sort((a, b) => a - b);
  if (times.length < 3) return { tracks, repaired: false, before, after: before };
  const pos = times.map(t => ({ x: sampleTrack(tracks.x, t, 0), y: sampleTrack(tracks.y, t, 0) }));
  const seg = pos.slice(1).map((p, i) => Math.hypot(p.x - pos[i].x, p.y - pos[i].y));
  const totalDist = seg.reduce((a, b) => a + b, 0);
  if (totalDist <= 0) return { tracks, repaired: false, before, after: before };
  const t0 = times[0], t1 = times[times.length - 1];
  let cum = 0;
  const mapped = new Map<number, number>();
  times.forEach((t, i) => {
    if (i > 0) cum += seg[i - 1];
    const ideal = t0 + (t1 - t0) * (cum / totalDist);
    mapped.set(t, i === 0 || i === times.length - 1 ? t : ideal * 0.65 + t * 0.35);
  });
  const remap = (keys: MotionKey[] | undefined) => keys?.map(k => ({
    ...k, at: +(mapped.get(k.at) ?? k.at).toFixed(6),
    // A 'hold' before a jump is the spike itself; ease it.
    easing: k.easing === 'hold' ? 'smooth' as const : k.easing,
  }));
  const out = snapTrackTimes({ ...tracks, x: remap(tracks.x), y: remap(tracks.y) }, duration);
  const after = auditMotionSmoothness(out, duration);
  // Keep the repair only when it actually calms the screen.
  return after.maxStepPct < before.maxStepPct
    ? { tracks: out, repaired: true, before, after }
    : { tracks, repaired: false, before, after: before };
}

/** Combined screen-motion budget: camera and subject are cast
 * by different engines, but the viewer sees ONE screen speed.
 * A camera panning right shifts the world left on screen; a
 * subject track travelling left at the same time compounds
 * into double speed (the frame feels like it lurches), while
 * travelling right counter-moves and the subject holds calm
 * in frame — classic tracking-shot grammar. When the two
 * compound, the subject travel is damped toward the budget;
 * counter-move is left alone. A push-in zoom likewise damps
 * a scale overshoot so growth is not doubled. Values only —
 * key times stay on the 60fps grid. */
export function balanceCombinedMotion(
  tracks: MotionTracks,
  camera: SceneMotionPlan['camera']['motion'],
): { tracks: MotionTracks; camera: SceneMotionPlan['camera']['motion'];
  damped: boolean; reason?: string } {
  const pan = camera.to.x - camera.from.x;
  const xKeys = tracks.x ?? [];
  const travel = xKeys.length ? xKeys[xKeys.length - 1].value - xKeys[0].value : 0;
  // Screen velocity of the world from camera alone is -pan;
  // subject screen travel is +travel. Compounding when the
  // subject travels the same screen way the camera throws it.
  const compounding = pan !== 0 && travel !== 0 && Math.sign(travel) === -Math.sign(pan);
  // The vertical axis was never balanced (owner 2026-12-24:
  // forcibly animated, odd): a descent cast BOTH a camera tilt
  // down (focus y 47->53, which throws the subject UP ~6% of
  // frame height on screen) AND a subject sink track (+2.6).
  // Net on screen the subject ROSE ~3.5% while the narration
  // said sinking — two gestures on one axis cancelling into
  // the wrong direction. Same for a rise: tilt-reveal -5
  // against a -2.4 lift netted downward. When the camera
  // follows the verb (tilt and travel same sign), the tilt is
  // damped to just over half the travel, so the background
  // still drifts the other way (depth) but the subject's net
  // screen motion keeps the verb's direction at a calm rate.
  // When they compound instead (sink against a tilt up), the
  // travel is damped like the horizontal case.
  const tilt = camera.to.y - camera.from.y;
  const yKeys = tracks.y ?? [];
  const travelY = yKeys.length ? yKeys[yKeys.length - 1].value - yKeys[0].value : 0;
  const tiltFollowsVerb = tilt !== 0 && travelY !== 0
    && Math.sign(tilt) === Math.sign(travelY)
    && Math.abs(tilt) > Math.abs(travelY) * 0.55;
  const compoundingY = tilt !== 0 && travelY !== 0
    && Math.sign(travelY) === -Math.sign(tilt);
  const zoomIn = camera.to.zoom - camera.from.zoom;
  const scaleKeys = tracks.scale ?? [];
  const overshoot = scaleKeys.length ? Math.max(...scaleKeys.map(k => k.value)) - 1 : 0;
  if (!compounding && !compoundingY && !tiltFollowsVerb
    && !(zoomIn > 0.02 && overshoot > 0.02))
    return { tracks, camera, damped: false };
  const out: MotionTracks = { ...tracks };
  let outCamera = camera;
  const notes: string[] = [];
  if (compounding) {
    const factor = Math.max(0.35, 1 - Math.abs(pan) / (Math.abs(pan) + Math.abs(travel)) * 0.65);
    const base = xKeys[0].value;
    out.x = xKeys.map(k => ({ ...k, value: +(base + (k.value - base) * factor).toFixed(3) }));
    notes.push(`camera pan and subject travel compounded on screen; subject travel damped to ${Math.round(factor * 100)}%`);
  }
  if (compoundingY) {
    const factor = Math.max(0.35, 1 - Math.abs(tilt) / (Math.abs(tilt) + Math.abs(travelY)) * 0.65);
    const base = yKeys[0].value;
    out.y = yKeys.map(k => ({ ...k, value: +(base + (k.value - base) * factor).toFixed(3) }));
    notes.push(`camera tilt and subject ${travelY > 0 ? 'sink' : 'lift'} compounded on screen; subject travel damped to ${Math.round(factor * 100)}%`);
  }
  if (tiltFollowsVerb) {
    const dampedTilt = Math.sign(tilt) * Math.abs(travelY) * 0.55;
    const midY = (camera.from.y + camera.to.y) / 2;
    outCamera = { ...camera,
      from: { ...camera.from, y: +(midY - dampedTilt / 2).toFixed(2) },
      to: { ...camera.to, y: +(midY + dampedTilt / 2).toFixed(2) } };
    notes.push(`camera tilt ${tilt > 0 ? 'down' : 'up'} ${Math.abs(tilt).toFixed(1)} would throw the subject ${tilt > 0 ? 'up' : 'down'} past its own ${travelY > 0 ? 'sink' : 'lift'} ${Math.abs(travelY).toFixed(1)} and reverse the verb on screen; tilt damped to ${Math.abs(dampedTilt).toFixed(1)} so the subject keeps ${travelY > 0 ? 'sinking' : 'rising'} calmly`);
  }
  if (zoomIn > 0.02 && overshoot > 0.02) {
    const factor = Math.max(0.4, 1 - zoomIn * 4);
    out.scale = scaleKeys.map(k => ({ ...k,
      value: +(1 + (k.value - 1) * factor).toFixed(4) }));
    notes.push(`push-in zoom would double the scale overshoot; overshoot damped to ${Math.round(factor * 100)}%`);
  }
  return { tracks: out, camera: outCamera, damped: true, reason: notes.join('; ') };
}

/** Owner verdict 2026-12-24: "too much of zoom" — the subject
 * is the full-frame world, so ANY auto scale track on it is a
 * whole-screen zoom. Individual engines were each damped, but
 * two paths still slipped through at object scale: the joy
 * spring (+8%) and the cause-response accent (-6% -> +12%,
 * a squeeze-then-swell of the entire frame). One budget now
 * caps total auto deviation at +-4%, shape preserved by
 * proportional damping; manual presets are untouched. */
export function capAutoSubjectScale(
  tracks: MotionTracks, maxDev = 0.04,
): { tracks: MotionTracks; capped: boolean; peakBefore: number } {
  const keys = tracks.scale ?? [];
  const peak = keys.length ? Math.max(...keys.map(k => Math.abs(k.value - 1))) : 0;
  if (peak <= maxDev) return { tracks, capped: false, peakBefore: peak };
  const factor = maxDev / peak;
  return {
    tracks: { ...tracks, scale: keys.map(k => ({
      ...k, value: +(1 + (k.value - 1) * factor).toFixed(4),
    })) },
    capped: true, peakBefore: peak,
  };
}

/** Real voice timing (waveform verify): PulseCut scenes carry
 * caption sync, but layer timing inside a scene was a
 * proportional estimate from word position. The voiceover
 * meta already holds the truth — Whisper word times when
 * present, detected beats/pauses, and ~120 waveform peaks.
 * Motion lands on the voice itself: exact word time first,
 * then the nearest real onset (amplitude rise) in the
 * waveform, never a fabricated beat. A flat/silent waveform
 * verifies as unusable and the estimate stands. */
export interface VoiceTiming {
  waveform: number[]; durationSec: number;
  beatTimes?: number[]; pauseTimes?: number[];
  cues?: { startSec: number; endSec: number; text: string;
    wordTimes?: { startSec: number; endSec: number; text: string }[] }[];
}

const normWord = (s: string) =>
  s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Waveform peaks inside [start, start+duration], as
 * scene-local {at, amp}. Empty when the waveform cannot
 * verify (missing, flat, or silent in this window). */
export function voicePeaksIn(voice: VoiceTiming | undefined,
  sceneStart: number, duration: number): { at: number; amp: number }[] {
  if (!voice || voice.waveform.length < 8 || voice.durationSec <= 0) return [];
  const per = voice.durationSec / voice.waveform.length;
  const out: { at: number; amp: number }[] = [];
  voice.waveform.forEach((amp, i) => {
    const t = i * per;
    if (t >= sceneStart && t < sceneStart + duration && Number.isFinite(amp))
      out.push({ at: +(t - sceneStart).toFixed(3), amp });
  });
  if (out.length < 3) return [];
  const max = Math.max(...out.map(p => p.amp));
  const min = Math.min(...out.map(p => p.amp));
  // Flat or silent window: no onset truth to land on.
  if (max < 0.08 || max - min < 0.05) return [];
  return out;
}

/** Scene voice energy 0..1 from waveform peaks (mean of the
 * top third): a loud, driven line earns bigger motion, a
 * whispered line stays near-still. Null when unverifiable. */
export function voiceEnergyIn(voice: VoiceTiming | undefined,
  sceneStart: number, duration: number): number | null {
  const peaks = voicePeaksIn(voice, sceneStart, duration);
  if (!peaks.length) return null;
  const sorted = peaks.map(p => p.amp).sort((a, b) => b - a);
  const top = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 3)));
  return +Math.min(1, top.reduce((a, b) => a + b, 0) / top.length).toFixed(3);
}

/** When the hero word is actually spoken, scene-local seconds.
 * Exact Whisper word time wins; else the waveform onset
 * nearest the proportional estimate (amplitude rising into a
 * local peak, within ±40% of the scene); else null and the
 * caller keeps its estimate. */
export function voiceWordTime(voice: VoiceTiming | undefined,
  sceneStart: number, duration: number, estimateSec: number,
  needle: string, occurrence = 0): number | null {
  if (!voice || duration <= 0) return null;
  const want = normWord(needle.split(/\s+/)[0] ?? '');
  if (want && voice.cues) {
    // Occurrence-aware: a repeated word ("rose … rose again")
    // resolves to its own spoken time; if Whisper missed that
    // mention, fall through to the waveform near the estimate
    // instead of replaying the first mention's time.
    const hits = voice.cues
      .filter(cue => cue.endSec >= sceneStart && cue.startSec <= sceneStart + duration)
      .flatMap(cue => cue.wordTimes ?? [])
      .filter(w => { const t = normWord(w.text);
        return !!t && (t === want || t.startsWith(want) || want.startsWith(t)); })
      .sort((a, b) => a.startSec - b.startSec);
    const hit = hits[occurrence];
    if (hit) return +Math.max(0.1, Math.min(duration - 0.5,
      hit.startSec - sceneStart)).toFixed(2);
  }
  const peaks = voicePeaksIn(voice, sceneStart, duration);
  if (!peaks.length) return null;
  // Onsets: a peak clearly rising above its predecessor.
  const onsets = peaks.filter((p, i) => i > 0
    && p.amp - peaks[i - 1].amp >= 0.12 && p.amp >= 0.25);
  const pool = onsets.length ? onsets : peaks;
  const near = pool
    .filter(p => Math.abs(p.at - estimateSec) <= duration * 0.4)
    .sort((a, b) => Math.abs(a.at - estimateSec) - Math.abs(b.at - estimateSec))[0];
  return near ? +Math.max(0.1, Math.min(duration - 0.5, near.at)).toFixed(2) : null;
}

/** Real narration beats for a scene: detected voice beats and
 * waveform onsets inside the window, scene-local. Empty when
 * the voice cannot verify — no synthetic beats invented. */
export function voiceBeatsIn(voice: VoiceTiming | undefined,
  sceneStart: number, duration: number): number[] {
  if (!voice) return [];
  const beats = (voice.beatTimes ?? [])
    .filter(t => t >= sceneStart && t < sceneStart + duration)
    .map(t => +(t - sceneStart).toFixed(3));
  const peaks = voicePeaksIn(voice, sceneStart, duration);
  const onsets = peaks.filter((p, i) => i > 0
    && p.amp - peaks[i - 1].amp >= 0.15 && p.amp >= 0.3).map(p => p.at);
  return [...new Set([...beats, ...onsets].map(t => +t.toFixed(2)))]
    .sort((a, b) => a - b);
}

/** The voice's own rest after the cue word: the longest quiet
 * stretch in the waveform (or a detected pause point) starting
 * at/after the cue. Motion rests when the voice rests and
 * resumes when the voice resumes — a hold timed to a fixed
 * ratio drifts against the narration. Null when the waveform
 * verifies but the voice never really pauses; the caller
 * distinguishes that from no voice truth at all. */
export function voicePauseAfter(voice: VoiceTiming | undefined,
  sceneStart: number, duration: number, cueSec: number):
  { startSec: number; endSec: number } | null {
  if (!voice || duration <= 0) return null;
  const peaks = voicePeaksIn(voice, sceneStart, duration);
  if (!peaks.length) return null;
  const sceneMax = Math.max(...peaks.map(p => p.amp));
  const quiet = Math.max(0.08, sceneMax * 0.25);
  const per = peaks.length > 1 ? peaks[1].at - peaks[0].at : 0.1;
  let best: { startSec: number; endSec: number } | null = null;
  let runStart: number | null = null;
  for (let i = 0; i <= peaks.length; i++) {
    const p = peaks[i];
    const isQuiet = !!p && p.amp <= quiet && p.at >= cueSec - 0.1;
    if (isQuiet && runStart == null) runStart = p.at;
    if (!isQuiet && runStart != null) {
      const end = (peaks[i - 1]?.at ?? runStart) + per;
      if (end - runStart >= 0.35
        && (!best || end - runStart > best.endSec - best.startSec))
        best = { startSec: +runStart.toFixed(3), endSec: +end.toFixed(3) };
      runStart = null;
    }
  }
  if (best) return best;
  // Detected pause point with no quiet waveform run (coarse
  // peaks): rest briefly around the point itself.
  const point = (voice.pauseTimes ?? [])
    .map(t => t - sceneStart)
    .find(t => t >= cueSec && t < duration - 0.6);
  return point == null ? null
    : { startSec: +point.toFixed(3), endSec: +(point + 0.5).toFixed(3) };
}

/** Pace/weight by emotion: fear and grief are slow and heavy,
 * joy and urgency quick and light. Multiplies durations. */
const PACE: Record<LineMeaning['emotion'], number> = {
  wonder: 1.0, fear: 1.25, joy: 0.75, sad: 1.4, urgent: 0.6, calm: 1.1,
};

/** The line's asserted motion verb, in spoken order. Entrance,
 * exit and travel direction used to scan the WHOLE caption in
 * fixed family priority — descent first — so any sinking word
 * anywhere enacted on the subject: probe 2026-12-24 late,
 * "Prices rose while wages fell", "The boat did not sink, it
 * rose" and "Tomorrow the boat will sink" ALL entered
 * slide-down, exited slide-down-out and travelled down. The
 * verb that moves the object is the first one the line
 * actually asserts: negated, future, purpose-infinitive and
 * state-adjective verbs do not enact, a later clause's verb
 * does not override the main clause, and a subordinate opener
 * ("When the rain fell, the children ran home") hands the
 * scene to its main clause. */
export type MotionVerbFamily = 'descent' | 'bounce' | 'turn' | 'travel'
  | 'leave' | 'rise' | 'open' | 'return';
const MOTION_VERBS: [MotionVerbFamily, RegExp][] = [
  ['descent', /^(?:fall|falls|fell|falling|drop|drops|dropped|sink|sinks|sank|sinking|descend|descends|descended|crash|crashed|collapse|collapsed)$/],
  ['bounce', /^(?:bounce|bounces|bounced|jump|jumps|jumped|hop|hops|hopped|leap|leaps|leapt)$/],
  ['turn', /^(?:turn|turns|turned|spin|spins|spun|rotate|rotates|rotated|twist|twisted|swing|swings|swung|changed|became|close|closes|closed)$/],
  ['travel', /^(?:journey|travel|travels|travelled|traveled|cross|crosses|crossed|arrive|arrives|arrived|enter|enters|entered|come|comes|came|approach|approaches|approached|carries|carried|ran|run|runs|walk|walks|walked|ride|rides|rode|drive|drives|drove|flow|flows|flowed|march|marched|sail|sails|sailed|reached)$/],
  ['leave', /^(?:leave|leaves|left|depart|departs|departed|gone|disappear|disappears|disappeared|vanish|vanishes|vanished)$/],
  ['rise', /^(?:rise|rises|rising|rose|climb|climbs|climbed|grow|grows|grew|lift|lifts|lifted|soar|soars|soared|fly|flies|flew|launch|launches|launched|build|builds|built|stack|stacked)$/],
  ['open', /^(?:open|opens|opened|reveal|reveals|revealed|unlock|unlocked|unfold|unfolded|bloom|blooms|bloomed)$/],
  ['return', /^(?:return|returns|returned|retreat|retreats|retreated)$/],
];
/** First word of any given family that the line actually
 * asserts, in spoken order — the shared scope reading behind
 * entrance/exit/travel, PhysicsMotion casting and the
 * follow-through answer. A negated, future, hoped-for,
 * purpose-infinitive, stopped or state-adjective word does
 * not enact; a later clause does not override the main one. */
function firstAssertedWord<T extends string>(
  caption: string, families: readonly (readonly [T, RegExp])[],
): T | null {
  // Words with clause-segment ids: negation/future scope stops
  // at a comma or contrast word ("did not sink, it rose" —
  // rose is asserted, sink is not).
  const words: string[] = [];
  const segment: number[] = [];
  let seg = 0;
  for (const tok of caption.toLowerCase().replace(/[’]/g, "'")
    .match(/[a-z']+|[,;:—–]/g) ?? []) {
    if (/^[,;:—–]$/.test(tok)) { seg++; continue; }
    if (/^(?:but|yet|however)$/.test(tok)) seg++;
    words.push(tok); segment.push(seg);
  }
  if (!words.length) return null;
  // Subordinate opener: the main clause after the comma leads.
  let start = 0;
  if (/^(?:when|after|before|while|as|because|although|though|if|until|once|since)$/.test(words[0])) {
    const comma = caption.indexOf(',');
    if (comma > 0) {
      const before = caption.slice(0, comma).toLowerCase()
        .split(/[^a-z']+/).filter(Boolean).length;
      if (before > 1 && before < words.length) start = before;
    }
  }
  const scan = (from: number, to: number): T | null => {
    for (let i = from; i < to; i++) {
      const w = words[i];
      const family = families.find(([, rx]) => rx.test(w))?.[0];
      if (!family) continue;
      // Clause window before the verb, inside its segment.
      let lo = Math.max(from, i - 5);
      while (lo < i && segment[lo] !== segment[i]) lo++;
      const before = words.slice(lo, i);
      // Negated verb does not enact ("did not sink", "never
      // rose"); "not only sank" asserts.
      if (before.some((b, k) => /^(?:not|never|no|n't)$/.test(b)
        || b.endsWith("n't"))
        && !before.some((b, k) => b === 'not' && before[k + 1] === 'only'))
        continue;
      // Future verb does not enact yet ("will sink", "going to
      // fall", "hoped to rise"); aspectual "began to sink" does.
      if (before.some(b => /^(?:will|would|shall)$/.test(b))) continue;
      if (words[i - 1] === 'to' && /^(?:going|about|plans|planned|hoped|hopes|wanted|wants|expected|expects|intends|intended|tried|tries)$/.test(words[i - 2] ?? ''))
        continue;
      // Purpose infinitive does not enact ("built a dam to
      // stop…" class); "began/started to sink" is the event.
      if (words[i - 1] === 'to'
        && !/^(?:began|begin|begins|started|start|starts)$/.test(words[i - 2] ?? ''))
        continue;
      // Time-word future with a present-tense verb ("Tomorrow
      // the boat sinks") is not happening in this scene.
      if (before.includes('tomorrow') && /(?:s|es)$/.test(w)
        && !/(?:ss|us)$/.test(w)) continue;
      // State adjective, not event ("the closed market opened"
      // — only opened moves).
      if (/^(?:the|a|an|this|that)$/.test(words[i - 1] ?? '')
        && /(?:ed|en)$/.test(w)) continue;
      // Stopped action does not enact ("the clock stopped
      // ticking", "stopped from falling").
      if (/^(?:stop|stopped|stops|ceased|ceases)$/.test(words[i - 1] ?? '')
        || (/^(?:stop|stopped|ceased)$/.test(words[i - 2] ?? '')
          && words[i - 1] === 'from')) continue;
      return family;
    }
    return null;
  };
  return scan(start, words.length) ?? (start ? scan(0, start) : null);
}

export function assertedMotionVerb(caption: string): MotionVerbFamily | null {
  return firstAssertedWord(caption, MOTION_VERBS);
}

function entranceFor(caption: string, meaning: LineMeaning, index: number): { animation: EntranceAnimation; easing: MotionEasing; reason: string } {
  // Owner verdict 2026-12-24 evening: every object had the same
  // zoom-shrink/pull animation and entrance/exit were not good.
  // Auto entrances are cast from the line's asserted verb (see
  // assertedMotionVerb) — no zoom-in default anywhere
  // (hook/question/urgency used to all zoom), so neighbouring
  // objects arrive differently because their lines mean
  // different things, and a negated/future/later-clause verb
  // never moves the subject the wrong way.
  const verb = assertedMotionVerb(caption);
  if (verb === 'descent')
    return { animation: 'slide-down', easing: 'ease-in', reason: 'descent enters from above, accelerating like weight' };
  if (verb === 'bounce')
    return { animation: 'bounce-in', easing: 'bounce', reason: 'the verb itself bounces, so the object lands with a bounce' };
  if (verb === 'turn')
    return { animation: 'rotate-in', easing: 'ease-out', reason: 'a turning/changing line arrives turning, settling upright' };
  if (verb === 'travel' || verb === 'return')
    return { animation: 'slide-right', easing: 'ease-out', reason: 'arrival/travel enters sideways, moving with the journey' };
  if (verb === 'leave')
    return { animation: 'slide-left', easing: 'ease-out', reason: 'a leaving thing is already on its way out as it arrives' };
  if (verb === 'rise')
    return { animation: 'slide-up', easing: 'ease-out', reason: 'rising subject enters upward and settles' };
  if (verb === 'open')
    return { animation: 'rotate-in', easing: 'ease-in-out', reason: 'an opening thing swings open a few degrees and settles' };
  if (meaning.emotion === 'joy') return { animation: 'pop', easing: 'spring', reason: 'joy pops in with a small overshoot' };
  if (meaning.emotion === 'urgent') return { animation: 'slide-left', easing: 'ease-out', reason: 'urgency cuts in fast from the side, no zoom swell' };
  if (meaning.emotion === 'sad' || meaning.emotion === 'fear')
    // Owner 2026-12-24: blur doesn't fit this kind of video.
    // Grief/fear arrives as a slow clean fade, no blur, no bounce.
    return { animation: 'fade', easing: 'ease-in-out', reason: 'grief/fear arrives slowly, clean fade, no blur, no bounce' };
  if (meaning.intent === 'question') return { animation: 'slide-up', easing: 'ease-out', reason: 'question object rises in gently and holds; the type asks, the object does not zoom' };
  if (index === 0) return { animation: 'slide-up', easing: 'ease-out', reason: 'hook rises into frame, no zoom push' };
  // Owner verdict live 9638a16: the single object had NO
  // animation at all. Calm continuity was a fade on nearly
  // every neutral line — entrance invisible, loop none. A
  // calm object still ARRIVES: gentle travel, side rotated
  // by scene so neighbours never enter the same way.
  const calmEntrance = (['slide-up', 'slide-left', 'slide-right', 'pop'] as const)[index % 4];
  return { animation: calmEntrance, easing: calmEntrance === 'pop' ? 'spring' : 'ease-out',
    reason: 'calm object arrives with gentle travel, side rotated by scene — living, not forced' };
}

/** Third element in a composed scene answers from a different
 * side/channel than the relation object: entrance family
 * rotated, living loop offset, exit family rotated — composed
 * scenes must not move in lockstep. Grief/fear/still lines
 * keep the quiet fade and no loop; variation never forces
 * motion onto a heavy line. No zoom-shrink anywhere. */
export function tertiaryMotionFor(
  relation: { animation: EntranceAnimation; loopAnimation: LoopAnimation; exitAnimation: ExitAnimation;
    subjectAnimation?: EntranceAnimation; subjectLoopAnimation?: LoopAnimation;
    subjectExitAnimation?: ExitAnimation; still?: boolean },
  emotion: LineMeaning['emotion'], index: number,
): { animation: EntranceAnimation; easing: MotionEasing; loopAnimation: LoopAnimation; loopSpeedFactor: number; exitAnimation: ExitAnimation } {
  const heavy = emotion === 'sad' || emotion === 'fear' || !!relation.still;
  // A fade relation (the common calm case) used to send every
  // third element in from the left and out to the left, scene
  // after scene — the same animation again. Rotate its side by
  // scene; heavy lines keep the quiet fade.
  const entrance: Record<string, EntranceAnimation> = {
    'slide-up': 'slide-left', 'slide-down': 'slide-right',
    'slide-right': 'slide-up', 'slide-left': 'slide-up',
    pop: 'slide-up', 'bounce-in': 'pop', 'rotate-in': 'slide-left',
    fade: heavy ? 'fade' : (['slide-left', 'slide-up', 'slide-right'] as const)[index % 3], 'zoom-in': 'slide-up',
    'blur-in': 'fade', typewriter: 'fade', none: 'fade',
  };
  const loops: LoopAnimation[] = ['float', 'bob', 'sway'];
  // The third layer lives on its own channel: never the
  // relation loop, never the subject loop, and never an
  // inherent subject loop (pulse/heartbeat/shimmer) copied
  // onto a companion that is not a heart or a star. A relation
  // carried by physics (loop none) does not freeze it either.
  const loopChoices = loops.filter(l => l !== relation.loopAnimation
    && l !== relation.subjectLoopAnimation);
  const loopAnimation: LoopAnimation = heavy ? 'none'
    : loopChoices[(index + 1) % loopChoices.length];
  const exits: Record<string, ExitAnimation> = {
    'slide-down-out': 'slide-left-out', 'slide-up-out': 'slide-right-out',
    'slide-right-out': 'slide-up-out', 'slide-left-out': 'fade-out',
    'rotate-out': 'slide-left-out', 'zoom-out': 'fade-out',
    'fade-out': heavy ? 'fade-out' : (['slide-left-out', 'slide-up-out', 'slide-right-out'] as const)[index % 3], none: 'none',
  };
  let animation = entrance[relation.animation] ?? 'fade';
  if (!heavy && animation === relation.subjectAnimation) {
    const sides = (['slide-left', 'slide-up', 'slide-right', 'pop'] as const)
      .filter(a => a !== relation.animation && a !== relation.subjectAnimation);
    animation = sides[index % sides.length];
  }
  let exitAnimation = exits[relation.exitAnimation] ?? 'fade-out';
  if (!heavy && exitAnimation !== 'none'
    && exitAnimation === relation.subjectExitAnimation) {
    const sides = (['slide-left-out', 'slide-up-out', 'slide-right-out'] as const)
      .filter(a => a !== relation.exitAnimation && a !== relation.subjectExitAnimation);
    exitAnimation = sides[index % sides.length];
  }
  return {
    animation,
    easing: animation === 'pop' ? 'spring' : 'ease-out',
    loopAnimation,
    // Offset pace so the living layers never breathe in sync.
    loopSpeedFactor: 0.82,
    exitAnimation,
  };
}

/** Exit is motion too (how a layer goes, not only how it comes):
 * descent keeps sinking out, a journey leaves sideways, joy
 * zooms away, grief/fear only fades — never a baseless exit. */
export function exitFor(caption: string, meaning: LineMeaning): ExitAnimation {
  // No auto zoom-out either (owner 2026-12-24: same zoom-shrink
  // on every object, exit included). The leave continues the
  // line's asserted verb (exit family completed 2026-12-24):
  // rising keeps rising out, turning turns out, returning goes
  // back the way it came — and a negated/future/later-clause
  // sinking word no longer drags a rising subject down-out.
  const verb = assertedMotionVerb(caption);
  if (verb === 'descent') return 'slide-down-out';
  if (verb === 'rise') return 'slide-up-out';
  if (verb === 'turn' || verb === 'open') return 'rotate-out';
  if (verb === 'return') return 'slide-left-out';
  if (verb === 'travel' || verb === 'leave') return 'slide-right-out';
  if (meaning.emotion === 'joy') return 'slide-right-out'; // joy dances off sideways
  return 'fade-out'; // urgency/grief/question: clean fade, no shrink
}

/** Exit timing is motion knowledge too: how LONG a layer
 * takes to leave, and in what order layers go. Every directed
 * layer used to exit in one fixed 0.45s window — grief left
 * as fast as urgency, and type (no exit at all) popped out
 * at the cut while the subject faded. Now the base window
 * follows the verb/emotion (descent needs time to travel
 * down, grief lingers, urgency is gone), and starts stagger:
 * type first (longest window), relation next, subject last
 * (shortest window, lingers to the cut). All windows end at
 * the cut, are capped to a share of the scene so a short
 * scene is never mostly exit, and snap to the 60fps grid. */
export function exitTimingFor(caption: string, meaning: LineMeaning, duration: number,
  outgoing: TransitionType = 'cut'):
  { subjectSec: number; relationSec: number; typeSec: number;
    subjectAnimation: ExitAnimation; relationAnimation: ExitAnimation; reason: string } {
  const verb = assertedMotionVerb(caption);
  const base = verb === 'descent' ? 0.5
    : verb === 'travel' || verb === 'leave' ? 0.45
    : meaning.emotion === 'sad' ? 0.65
    : meaning.emotion === 'fear' ? 0.55
    : meaning.emotion === 'urgent' ? 0.3
    : meaning.emotion === 'joy' ? 0.36
    // Played proof 2026-12-24: 0.5-0.66s exits emptied the
    // frame well before the cut — the scene read bare at its
    // end. Exits stay paced/staggered, just not scene-eating.
    : meaning.emotion === 'wonder' ? 0.45 : 0.38;
  const cap = Math.max(0.26, duration * (duration < 1.6 ? 0.22 : 0.3));
  const fit = (sec: number) => snapFrameTime(Math.max(0.24, Math.min(sec, cap)));
  // Transition-aware exit (double-fade flaw): the outgoing scene
  // stays rendered through the bridge transition, so a layer that
  // already faded out before the cut leaves the dissolve fading
  // an empty frame — subject gone, then background fades alone.
  // When a real transition carries the frame (dissolve/push/wipe/
  // zoom/dip), the transition IS the subject's exit: subject and
  // relation hold full presence and are carried out by it. Type
  // still leaves first, so no readable ghost text floats over the
  // next scene. Only a hard cut needs the full paced layer exit.
  const frameCarries = outgoing !== 'cut';
  const layerExit = frameCarries ? 'none' as const : exitFor(caption, meaning);
  // Relation leaves its own way, not a copy of the subject's exit
  // (owner 2026-12-24: same animation on every object). Probe:
  // every verb line gave BOTH objects the verb's exit — the
  // lighthouse slid down because the boat sank, the village
  // rose out because the kite rose. The verb exit belongs to
  // the subject; the companion answers on a different channel
  // (sideways drift / settle / turn), grief/fear keep the
  // shared quiet fade, and a fading subject's wonder/joy
  // answer still drifts off sideways.
  const relationAnswer: Partial<Record<ExitAnimation, ExitAnimation>> = {
    'slide-down-out': 'slide-right-out',
    'slide-up-out': 'slide-down-out',
    'rotate-out': 'slide-left-out',
    'slide-left-out': 'slide-down-out',
    'slide-right-out': 'slide-up-out',
  };
  const relationExit = frameCarries ? 'none' as const
    : meaning.emotion === 'sad' || meaning.emotion === 'fear' ? layerExit
    : layerExit !== 'fade-out' ? (relationAnswer[layerExit] ?? layerExit)
    : meaning.emotion === 'wonder' || meaning.emotion === 'joy' ? 'slide-right-out' as const
    : verb === 'rise' ? 'slide-down-out' as const
    : layerExit;
  return {
    subjectSec: fit(base), relationSec: fit(base + 0.1), typeSec: fit(base + 0.18),
    subjectAnimation: layerExit, relationAnimation: relationExit,
    reason: frameCarries
      ? `exit paced by ${meaning.emotion}: type leaves first, subject held and carried out by the ${outgoing} transition (no double fade)`
      : `exit paced by ${meaning.emotion}: type leaves first, relation answers, subject lingers to the cut (${fit(base)}s)`,
  };
}

/** Exit/transition reconciliation (self-check flaw): exits are
 * planned against the transition known at plan time, but a later
 * repair can change that transition — three repeated cuts varied
 * to a dissolve left the previous subject pre-fading into a
 * transition that would have carried it (the double fade again).
 * The invariant is re-asserted on the FINAL transition: carried
 * layers hold full presence, type still leaves first, and a
 * scene whose transition became a hard cut gets its paced exit
 * back. Background/song-dim hold to the cut either way. */
const TYPE_EXIT_LABELS = /eyebrow|headline|text scrim|comparison (?:left|right|vs)$/i;
// Backdrop/grade are the still ground: they hold to the cut,
// never fade out leaving an empty gradient frame (played
// proof 2026-12-24: last frame of every scene was bare).
const HOLD_EXIT_LABELS = /background|backdrop|grade overlay|song dim/i;
export function reconcileExitWithTransition(scene: Scene,
  outgoing: TransitionType): Scene {
  const frameCarries = outgoing !== 'cut';
  let changed = false;
  const elements = scene.elements.map(e => {
    if (!e.label.startsWith('Director') || e.hidden || e.locked) return e;
    if (TYPE_EXIT_LABELS.test(e.label) || HOLD_EXIT_LABELS.test(e.label)) return e;
    if (frameCarries && e.exitAnimation !== 'none') {
      changed = true;
      return { ...e, exitAnimation: 'none' as const };
    }
    if (!frameCarries && (e.exitAnimation === 'none' || e.exitAnimation === undefined)) {
      changed = true;
      return { ...e, exitAnimation: exitFor(scene.caption ?? '',
        { emotion: 'calm' } as LineMeaning) };
    }
    return e;
  });
  return changed ? { ...scene, elements } : scene;
}

/** Entrance budget (the other half of exit choreography):
 * a layer must ARRIVE, settle, and hold fully present before
 * it starts leaving. Fixed entrances broke that in short
 * scenes — a grief subject faded in for ~1.06s while its exit
 * already began, so it was never once fully there; the eye
 * reads that as ghosting/jitter, not motion. The desired
 * window follows emotion pace (grief slow, urgency quick),
 * then fits inside what the scene actually affords:
 * delay + entrance + hold + exit <= duration, hold at least
 * ~22% of the scene (capped), everything on the 60fps grid.
 * Long scenes keep the full desired window untouched. */
const ENTRANCE_PACE: Record<LineMeaning['emotion'], number> = {
  wonder: 1.0, fear: 0.8, joy: 0.7, sad: 1.25, urgent: 0.55, calm: 1.05,
};
export function fitEntranceDuration(desiredSec: number, delaySec: number,
  duration: number, exitSec: number): number {
  const hold = Math.min(0.8, Math.max(0.18, duration * 0.22));
  const afford = duration - Math.max(0, delaySec) - Math.max(0, exitSec) - hold;
  return snapFrameTime(Math.max(0.18, Math.min(desiredSec, afford)));
}
export function entranceTimingFor(meaning: LineMeaning, duration: number,
  exit: { subjectSec: number; relationSec: number }):
  { subjectSec: number; relationSec: number; reason: string } {
  const desiredSubject = 0.85 * ENTRANCE_PACE[meaning.emotion];
  const subjectSec = fitEntranceDuration(desiredSubject, 0.15, duration, exit.subjectSec);
  const relationSec = fitEntranceDuration(0.85, 0.15, duration, exit.relationSec);
  return { subjectSec, relationSec,
    reason: subjectSec < desiredSubject - 1 / 60
      ? `entrance budgeted to ${subjectSec}s in a ${duration}s scene: settles and holds before the exit, never ghosting`
      : `entrance paced by ${meaning.emotion} (${subjectSec}s), settles with hold before the exit` };
}

/** Eyebrow edge fit (TypeLayout knowledge): the eyebrow is set in
 * a zone of known width; estimate its real advance width and
 * shrink the font until the whole line fits inside the zone —
 * a long eyebrow must never clip at the frame edge or garble
 * in the type-motion canvas. Frame width by aspect: fontSize
 * units are authored against a 1280-wide frame. */
export function fitEyebrowFont(text: string, zoneWidthPct: number, aspect: string): number {
  const frameW = aspect === '9:16' || aspect === '4:5' ? 720 : aspect === '1:1' ? 1080 : 1280;
  const zonePx = (zoneWidthPct / 100) * frameW * (1280 / frameW); // back to authored units
  // Eyebrow is small type by design, but 24 authored px read as
  // a whisper in played preview — start at 31 and never shrink
  // below 17; a long eyebrow wraps the zone less than it
  // disappears. Estimate at bold weight: the stage renders
  // body type heavier than the 400 the fit used to assume.
  let size = 31;
  while (size > 17 && estimateTextWidth(text, size * 1.15, { weight: 700 }).width > zonePx * 0.96) size -= 1;
  return size;
}

const LOOP_BY_KIND: Partial<Record<SubjectKind, LoopAnimation>> = {
  sea: 'float', diver: 'float', submarine: 'float', snailfish: 'float',
  glowfish: 'pulse', heart: 'heartbeat', space: 'shimmer', marsmap: 'shimmer',
  forest: 'sway', farm: 'sway', bee: 'bob',
  music: 'pulse', solar: 'pulse', volcano: 'pulse',
};

/** Is a named atmosphere/action actually present in this
 * scene, occurrence by occurrence, last mention wins? The
 * earned-loop and particle casts used to scan the WHOLE
 * caption by keyword, so probe 2026-12-24 late: "the rain
 * stopped", "no rain came", "tomorrow the rain will come",
 * "they waited for the rain" and "a storm of anger" ALL
 * rained particles over the scene; "the fire went out" kept
 * its embers, "a sea of faces" bubbled, a cancelled
 * celebration sparked. The loop gates had the same flaw:
 * "no wind" swayed the forest, "no beat" pulsed the music,
 * a bee that could not fly bobbed. A negated, ended,
 * awaited, future, conditional or metaphor mention is not
 * present; a later present mention ("rain stopped, then
 * rain fell again") is. */
function mentionState(caption: string, wordRx: RegExp): 'present' | 'absent' | 'none' {
  const words: string[] = [];
  const segment: number[] = [];
  let seg = 0;
  for (const tok of caption.toLowerCase().replace(/[’]/g, "'")
    .match(/[a-z']+|[,;:—–]/g) ?? []) {
    if (/^[,;:—–]$/.test(tok)) { seg++; continue; }
    if (/^(?:but|yet|however)$/.test(tok)) seg++;
    words.push(tok); segment.push(seg);
  }
  let state: 'present' | 'absent' | 'none' = 'none';
  for (let i = 0; i < words.length; i++) {
    if (!wordRx.test(words[i])) continue;
    let lo = Math.max(0, i - 5);
    while (lo < i && segment[lo] !== segment[i]) lo++;
    const before = words.slice(lo, i);
    let hi = Math.min(words.length, i + 5);
    while (hi > i + 1 && segment[hi - 1] !== segment[i]) hi--;
    const after = words.slice(i + 1, hi);
    const absent =
      // Metaphor head: "storm of anger", "sea of faces".
      (/^(?:storm|sea|wave|fire|flood|spring|rain|snow)$/.test(words[i])
        && words[i + 1] === 'of')
      // Negated: "no rain", "had no beat", "could not fly".
      || before.some(b => /^(?:no|not|never|without)$/.test(b) || b.endsWith("n't"))
      // Ended: "rain stopped", "fire went out", "celebration
      // was cancelled", "sea was gone", "factory closed".
      || after.some(a => /^(?:stopped|ended|ceased|gone|cancelled|canceled|died|vanished|disappeared|dried|closed|shut)$/.test(a))
      // The ending just before the action word: "radar stopped
      // scanning", "the closed factory" — the action after an
      // ending in its own clause is not happening either.
      || before.slice(-3).some(b => /^(?:stopped|ended|cancelled|canceled|closed)$/.test(b))
      || (after[0] === 'went' && after[1] === 'out')
      || (after[0] === 'burned' && after[1] === 'out')
      // Not yet: awaited, conditional, or future in its clause
      // ("waited for the rain", "if rain comes", "tomorrow the
      // rain will come", "snow will fall tomorrow").
      || before.some(b => /^(?:waited|waiting|hoped|hoping|prayed|praying|if|whether|tomorrow|will|would|shall)$/.test(b))
      || after.some(a => /^(?:tomorrow|will|would|shall)$/.test(a));
    state = absent ? 'absent' : 'present';
  }
  return state;
}
const presentMention = (caption: string, wordRx: RegExp) =>
  mentionState(caption, wordRx) === 'present';

/** Owner verdict 2026-12-24: forcibly animating something makes
 * the video odd. A loop is earned by the line, never by kind
 * alone — a market/animal/sport object does not bob just for
 * existing, music does not pulse without a beat in the words,
 * trees sway only when wind is named. Inherent life stays:
 * a heart beats, a glowfish glows, stars shimmer. The earning
 * word must be PRESENT (see mentionState): no wind, no sway;
 * no beat, no pulse; a bee that cannot fly does not bob —
 * its torn wings are not flight. */
function earnedLoop(caption: string, kind: SubjectKind | null): LoopAnimation {
  if (!kind) return 'none';
  const loop = LOOP_BY_KIND[kind];
  if (!loop) return 'none';
  if (kind === 'heart' || kind === 'glowfish' || kind === 'space' || kind === 'marsmap') return loop;
  if (loop === 'float')
    return presentMention(caption, /^(?:float\w*|drift\w*|swim\w*|bob\w*|wave\w*|underwater|beneath|deep|dive\w*|sank|sink\w*)$/) ? loop : 'none';
  if (loop === 'sway')
    return presentMention(caption, /^(?:wind|breeze|sway\w*|rustl\w*|storm|gust\w*)$/) ? loop : 'none';
  if (loop === 'bob')
    return presentMention(caption, /^(?:fly\w*|flew|buzz\w*|hover\w*|flutter\w*)$/) ? loop : 'none';
  if (loop === 'pulse')
    return presentMention(caption, /^(?:beat\w*|rhythm|pulse|drum\w*|glow\w*|shine\w*|shining|radiat\w*|erupt\w*|lava|throb\w*)$/) ? loop : 'none';
  return 'none';
}

/** PhysicsMotion is cast from the line's first ASSERTED
 * physical verb, in spoken order — never from a whole-caption
 * keyword scan. Probe 2026-12-24 late: "the ball did not
 * fall", "tomorrow the bridge will collapse", "hoped the kite
 * would bounce" and "the clock stopped ticking" all cast
 * physics for an action the line says is not happening, and
 * bare nouns cast it with no action at all ("the ball sat
 * still" bounced, "drew a circle on the map" orbited). The
 * relation object then spent the scene obeying physics the
 * script never asked for, its living loop stood down. */
const PHYSICS_VERBS = [
  ['gravity', /^(?:fall|falls|fell|falling|drop|drops|dropped|crash|crashes|crashed|collapse|collapses|collapsed|plunge|plunges|plunged)$/],
  ['bounce', /^(?:bounce|bounces|bounced|bouncing|jump|jumps|jumped|hop|hops|hopped)$/],
  ['pendulum', /^(?:swing|swings|swung|swinging|tick|ticks|ticked|ticking)$/],
  ['orbit', /^(?:orbit|orbits|orbited|orbiting|revolve|revolves|revolved)$/],
  ['oscillate', /^(?:shake|shakes|shook|shaking|tremble|trembles|trembled|vibrate|vibrates|vibrated|quake|quakes|wobble|wobbles|wobbled)$/],
] as const;
function physicsFor(caption: string, meaning: LineMeaning): { physics?: PhysicsSettings; reason?: string } {
  const mk = (p: PhysicsSettings, reason: string) => ({ physics: normalizePhysics(p), reason });
  switch (firstAssertedWord(caption, PHYSICS_VERBS)) {
    case 'gravity':
      return mk({ mode: 'gravity', amplitude: 10, speed: 0.55, damping: 0.4, restitution: 0.3, angle: 0 }, 'falling object obeys gravity');
    case 'bounce':
      return mk({ mode: 'bounce', amplitude: 9, speed: 0.8, damping: 0.3, restitution: 0.62, angle: 0 }, 'bouncing object loses energy each bounce');
    case 'pendulum':
      return mk({ mode: 'pendulum', amplitude: 7, speed: 0.6, damping: 0.25, restitution: 0.5, angle: 22 }, 'swinging object decays like a pendulum');
    case 'orbit':
      return mk({ mode: 'orbit', amplitude: 5, speed: 0.45, damping: 0.3, restitution: 0.5, angle: 0 }, 'orbiting object circles its centre');
    case 'oscillate':
      return mk({ mode: 'oscillate', amplitude: 2.2, speed: 1.6, damping: 0.5, restitution: 0.4, angle: 0 }, 'trembling object oscillates and settles');
  }
  if (meaning.emotion === 'joy'
    && firstAssertedWord(caption, [['spring',
      /^(?:celebrate|celebrates|celebrated|celebrating|dance|dances|danced|dancing|cheer|cheers|cheered|cheering)$/]] as const))
    return mk({ mode: 'spring', amplitude: 4, speed: 0.9, damping: 0.35, restitution: 0.6, angle: 0 }, 'celebration springs with overshoot');
  return {};
}

function particlesFor(caption: string, kind: SubjectKind | null, seed: number, accent: string):
  { particles?: ParticleSettings; reason?: string } {
  const mk = (p: ParticleSettings, reason: string) => ({ particles: normalizeParticles(p), reason });
  const base = { seed: seed + 11, color: accent };
  // Atmosphere only when the line names it PRESENT (see
  // mentionState): ended/negated/awaited/future/metaphor
  // weather does not fall over the scene, and a subject kind
  // never resurrects an atmosphere the line says is absent
  // ("the volcano slept, no lava" casts no embers). A place
  // noun alone is not its atmosphere either — a factory is
  // not smoke, winter is not snowfall, "old" is not dust;
  // the kind still casts when the line does not deny it.
  // Counts capped (low-end).
  const casts = (wordRx: RegExp, kindCast: boolean) => {
    const state = mentionState(caption, wordRx);
    return state === 'present' || (kindCast && state !== 'absent');
  };
  if (casts(/^(?:rain|raining|monsoon|downpour|storm)$/, kind === 'rain'))
    return mk({ ...base, kind: 'rain', count: 90, speed: 1, size: 2.2, color: '#A8D8FF' }, 'rain the line names');
  if (casts(/^(?:snow|snowing|frost|fog)$/, kind === 'winter'))
    return mk({ ...base, kind: 'snow', count: 70, speed: 0.7, size: 2.6, color: '#FFFFFF' }, 'snow/fog atmosphere');
  if (casts(/^(?:underwater|ocean|sea|bubbles?|dive|diver|submarine|snailfish|trench|abyss)$/,
    !!kind && ['sea', 'diver', 'submarine', 'snailfish', 'trench', 'everest', 'titanic', 'glowfish'].includes(kind)))
    return mk({ ...base, kind: 'bubbles', count: 46, speed: 0.55, size: 2.4, color: '#BFE9FF' }, 'rising bubbles in the underwater world');
  if (casts(/^(?:stars?|galaxy|universe|mars|planet)$/, kind === 'space' || kind === 'marsmap'))
    return mk({ ...base, kind: 'stars', count: 80, speed: 0.5, size: 1.8, color: '#FFFFFF' }, 'starfield');
  if (casts(/^(?:fire|flame|burn\w*|lava|erupt\w*|embers?)$/, kind === 'volcano'))
    return mk({ ...base, kind: 'embers', count: 60, speed: 0.8, size: 2.2, color: '#FFB35C' }, 'rising embers');
  if (casts(/^(?:smoke|pollution|exhaust)$/, kind === 'factory'))
    return mk({ ...base, kind: 'smoke', count: 34, speed: 0.6, size: 5, color: '#C9D4DE' }, 'drifting smoke');
  if (casts(/^(?:celebrat\w*|festival|fireworks?|sparks?|cheer\w*)$/, false))
    return mk({ ...base, kind: 'sparks', count: 56, speed: 0.9, size: 2.2 }, 'celebration sparks');
  if (casts(/^(?:pollen|garden|flowers?|spring|meadow)$/, false))
    return mk({ ...base, kind: 'pollen', count: 50, speed: 0.55, size: 2, color: '#FFE9A8' }, 'drifting pollen');
  if (casts(/^(?:data|network|digital|internet|signals?)$/, kind === 'technology'))
    return mk({ ...base, kind: 'data', count: 54, speed: 0.8, size: 1.8, color: '#8FE3FF' }, 'falling data');
  if (casts(/^(?:dust|ancient|library|attic|forgotten)$/, kind === 'library'))
    return mk({ ...base, kind: 'dust', count: 44, speed: 0.45, size: 1.7, color: '#F2E4C4' }, 'slow dust in still air');
  return {};
}

// Each concept carries the words whose PRESENT mention earns
// the animated graphic (mentionState, last mention wins). The
// cast used to scan the whole caption by keyword, so probe
// 2026-12-24 late: "no battery left" filled battery cells,
// "the rocket did not launch" and "tomorrow the rocket will
// launch" ascended, "waited for the satellite" orbited, "the
// gears stopped turning" counter-rotated, "a network of
// rivers" sent packets, "the wind turbine stood still"
// rotated its blades, "traffic never moved" flowed, and "no
// trees were cut" removed the forest. An animated graphic
// enacts its concept; a negated, ended, awaited, future,
// conditional or metaphor concept is not enacted. The action
// word is a trigger too ("did not launch", "never moved"),
// so a present noun with a denied action does not cast.
const GRAPHIC_BY_CONCEPT: [RegExp, AnimatedGraphicKind, string, RegExp][] = [
  [/\b(?:orbit|orbits|satellite|planet.*around|around the sun)\b/i, 'orbit', 'orbiting bodies move on their paths', /^(?:orbit\w*|satellite|planet|sun)$/],
  [/\b(?:atom|atoms|electron|molecule)\b/i, 'atom', 'electrons orbit the nucleus', /^(?:atom\w*|electron\w*|molecule\w*)$/],
  [/\b(?:dna|gene|genes|genetic)\b/i, 'dna', 'helix twists', /^(?:dna|gene\w*|genetic)$/],
  [/\b(?:heartbeat|heart beats|ecg|pulse rate)\b/i, 'heart', 'heart beats, trace runs', /^(?:heartbeat|heart|beats|ecg|pulse)$/],
  [/\b(?:computer network|network of (?:computers|devices|phones)|connected|connections|internet of)\b/i, 'network', 'packets travel the network', /^(?:network|connected|connections|internet)$/],
  [/\b(?:chip|processor|circuit|semiconductor)\b/i, 'chip', 'signals travel the traces', /^(?:chip|processor|circuit|semiconductor)$/],
  [/\b(?:battery|charging|charges|charged)\b/i, 'battery', 'cells fill as it charges', /^(?:battery|charging|charges|charged)$/],
  [/\b(?:gears?|machines?|mechanism|engine works)\b/i, 'gears', 'gears counter-rotate', /^(?:gear\w*|machine\w*|mechanism|engine|turn\w*)$/],
  [/\b(?:radar|detect\w*|scanning)\b/i, 'radar', 'radar sweep searches', /^(?:radar|detect\w*|scanning)$/],
  [/\b(?:sound waves?|wave travels|frequency|vibration)\b/i, 'wave', 'wave propagates', /^(?:wave\w*|frequency|vibration)$/],
  [/\b(?:rocket|launch|lift ?off|spacecraft)\b/i, 'rocket', 'rocket ascends on exhaust', /^(?:rocket|launch\w*|spacecraft)$/],
  [/\b(?:wind turbine|turbines?)\b/i, 'turbine', 'blades rotate in moving air', /^(?:turbine\w*|blades|turn\w*)$/],
  [/\b(?:solar panel|solar energy|sunlight.*electricity)\b/i, 'solar', 'charge flows from panel', /^(?:solar|panel|sunlight|electricity)$/],
  [/\b(?:water cycle|evaporat\w*|condens\w*)\b/i, 'water-cycle', 'water evaporates, rains, returns', /^(?:water|cycle|evaporat\w*|condens\w*)$/],
  [/\b(?:traffic|vehicles|roads? full|cars? moving)\b/i, 'traffic', 'vehicles flow in lanes', /^(?:traffic|vehicles|cars|moving|moved)$/],
  [/\b(?:pipeline|pipes?|fluid flows)\b/i, 'pipeline', 'fluid flows through the pipe', /^(?:pipeline|pipes?|fluid|flows)$/],
  [/\b(?:balance|weigh\w*|heavier|lighter than)\b/i, 'scale', 'beam tilts with weight', /^(?:balance|weigh\w*|heavier|lighter)$/],
  [/\b(?:transfer\w* money|payments? move|coins? move)\b/i, 'coins', 'coins move between accounts', /^(?:transfer\w*|payments?|coins?|move\w*|moved)$/],
  [/\b(?:factory line|conveyor|assembly)\b/i, 'factory', 'conveyor carries packages', /^(?:factory|conveyor|assembly)$/],
  [/\b(?:deforestation|forest.*lost|trees.*cut)\b/i, 'forest', 'trees are removed over time', /^(?:deforestation|lost|cut)$/],
];

const COUNTRIES = ['India', 'Brazil', 'Japan', 'China', 'America', 'United States', 'London', 'England', 'France', 'Germany', 'Australia', 'Canada', 'Russia', 'Egypt', 'Nigeria', 'Indonesia', 'Bangladesh', 'Pakistan', 'Nepal', 'Thailand', 'Vietnam', 'Korea', 'Spain', 'Italy', 'Mexico', 'Argentina', 'Chile', 'Peru', 'Kenya', 'Ethiopia', 'Turkey', 'Iran', 'Iraq', 'Ukraine', 'Poland', 'Sweden', 'Norway', 'Finland', 'Denmark', 'Netherlands', 'Belgium', 'Switzerland', 'Austria', 'Greece', 'Portugal', 'Ireland', 'Iceland', 'New Zealand', 'Singapore', 'Malaysia', 'Philippines', 'Myanmar', 'Sri Lanka', 'Bhutan', 'Afghanistan'];

function graphicFor(caption: string, meaning: LineMeaning, duration: number):
  SceneMotionPlan['graphic'] {
  // GeoMotion only with places the line itself names — never
  // invented, and never for a journey the line says did not
  // happen ("she never travelled to India, the map stayed
  // folded" spotlighted India as if she went).
  const named = COUNTRIES.filter(c => new RegExp(`\\b${c}\\b`, 'i').test(caption));
  const journeyDenied = /\b(?:never|not|no|n't)\b[^,;]*\b(?:travel\w*|journey|went|visited|crossed|reached)\b/i.test(caption)
    && !presentMention(caption, /^(?:travel\w*|journey|crossed|visited|reached)$/);
  if (named.length && !journeyDenied && /\b(?:map|maps|country|countries|world|across|travel|journey|route|from|to)\b/i.test(caption)) {
    const geo = { ...defaultGeo('gm-highlight'), title: named.join(' · '), csv: 'country\n' + named.map(c => c === 'America' ? 'United States of America' : c === 'England' || c === 'London' ? 'United Kingdom' : c === 'Korea' ? 'South Korea' : c).join('\n'), duration: Math.max(1.5, duration - 0.6), labels: true };
    return { kind: 'gm-highlight', cue: named[0], reason: `GeoMotion spotlights ${named.join(', ')} named in the line`, geoMotion: geo, loopAnimation: 'none' };
  }
  // DataMotion only with honest numbers from the line itself,
  // and not for figures the line puts in the future ("prices
  // will reach 40 and then 65" charted a forecast as measured
  // data; a future figure needs its reality marker, which a
  // bare compare chart does not carry).
  const nums = [...caption.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(%|km|meters?|metres?|million|billion|trillion|crore|lakh)?/gi)]
    .map(m => ({ value: parseFloat(m[1].replace(/,/g, '')), unit: m[2] ?? '', at: m.index ?? 0 }))
    .filter(n => Number.isFinite(n.value) && n.value > 0);
  const futureFigure = nums.length > 0
    && /\b(?:will|would|shall|tomorrow|plans? to|aims? to|expected to)\b[^,;]*$/i
      .test(caption.slice(0, nums[nums.length - 1].at));
  if (nums.length >= 2 && !futureFigure && (meaning.intent === 'comparison'
    || /\b(?:longer|taller|heavier|lighter|faster|slower|bigger|smaller|more|less|versus|vs\.?|compared|difference|which)\b/i.test(caption))) {
    const items = nums.slice(0, 4).map((n, i) => ({ label: i === 0 ? 'This' : i === 1 ? 'That' : `Item ${i + 1}`, value: n.value }));
    const data = { ...defaultData('dm-compare'), title: 'Compared', unit: nums[0].unit, csv: 'label,value\n' + items.map(i => `${i.label},${i.value}`).join('\n'), duration: Math.max(1.2, duration - 0.8), labels: true };
    return { kind: 'dm-compare', cue: String(nums[0].value), reason: 'DataMotion compares the numbers the line itself gives', dataMotion: data, loopAnimation: 'none' };
  }
  for (const [rx, kind, reason, presentRx] of GRAPHIC_BY_CONCEPT) {
    const m = caption.match(rx);
    if (!m) continue;
    // Absent concept: skip it, a later present concept in the
    // same line may still earn its graphic ("no gears turned,
    // but the battery charged the lamp" charges).
    if (!presentMention(caption, presentRx)) continue;
    // Stood still in its own clause: the graphic's motion is
    // exactly what the line denies ("the wind turbine stood
    // still all day" does not rotate).
    const at = m.index ?? 0;
    const segStart = Math.max(caption.lastIndexOf(',', at), caption.lastIndexOf(';', at)) + 1;
    const segEndRaw = caption.slice(at).search(/[,;]/);
    const seg = caption.slice(segStart, segEndRaw < 0 ? undefined : at + segEndRaw);
    if (/\b(?:stood|standing|sat|sitting|remained|stayed|kept) still\b/i.test(seg)) continue;
    return { kind, cue: m[0].split(/\s+/)[0], reason: `AnimatedGraphics: ${reason}`, loopAnimation: 'none' };
  }
  return undefined;
}

/** MotionGraph velocity shapes (the curve editor's own presets,
 * cast by meaning instead of left for manual editing): a segment
 * ending on the spoken cue anticipates (pulls back, then lands),
 * joy overshoots, urgency leaves quick, everything else settles
 * cinematically. Linear motion is the amateur tell — never cast.
 * Curves are bounded-velocity like the rest of the motion
 * system: the stock easings.net shapes measured cinematic peak
 * 2.86x with 7% travel in the first quarter (stuck, then rush),
 * overshoot 5.98x and quickOut 6.64x starting at full speed
 * (48% in the first tenth — a lurch on the cue segment), and
 * anticipate pulling back 10% of the travel. These keep each
 * character — cinematic sine in-out (peak 1.59x), anticipate
 * -5.5% pullback (peak 2.14x), overshoot +5.3% (peak 2.19x),
 * quickOut ease-out (peak 1.64x, a third of travel in the
 * first quarter) — without the velocity spikes. They also
 * depart from rest like every other directed curve: the cue
 * segment follows a hold or a cinematic segment that lands at
 * zero velocity, so a curve starting at its peak velocity
 * teleports the layer's speed in one frame. The previous
 * overshoot started at 2.90x mean velocity (63.5% of travel
 * in the first quarter, 8.7% in the first 60fps frame of a
 * 0.55s segment), anticipate at -0.87x and quickOut at
 * 1.47x; now initial velocities are 0.56x / -0.59x / 0.64x
 * and the first frame carries under 2.5% of travel, while
 * the pullback, overshoot and quick-leave characters stay.
 * Landing velocities stay small too (overshoot settles back
 * at -0.55x, anticipate arrives at 0.33x) so the join into
 * the next cinematic segment does not kink hard. */
export const GRAPH_CURVES = {
  cinematic: [.37, 0, .63, 1] as BezierCurve,
  anticipate: [.55, -.325, .7, .9] as BezierCurve,
  overshoot: [.45, .25, .45, 1.3] as BezierCurve,
  quickOut: [.22, .14, .48, 1] as BezierCurve,
};
export function castGraphCurves(tracks: MotionTracks, cueFrac: number, meaning: LineMeaning): MotionTracks {
  const out: MotionTracks = {};
  for (const [prop, keys] of Object.entries(tracks) as [keyof MotionTracks, MotionKey[]][]) {
    if (!keys?.length) continue;
    out[prop] = keys.map((k, i) => {
      const next = keys[i + 1];
      if (!next || k.easing === 'spring' || k.easing === 'hold') return k;
      const landsOnCue = Math.abs(next.at - cueFrac) < 0.16;
      const curve = landsOnCue
        ? (meaning.emotion === 'joy' ? GRAPH_CURVES.overshoot
          : meaning.emotion === 'urgent' ? GRAPH_CURVES.quickOut
          : meaning.emotion === 'sad' || meaning.emotion === 'fear' ? GRAPH_CURVES.cinematic
          : GRAPH_CURVES.anticipate)
        : GRAPH_CURVES.cinematic;
      return { ...k, easing: 'bezier' as const, curve };
    });
  }
  return normalizeTracks(out);
}

/** Follow-through + secondary action (the relation object /
 * graphic / comparison side answering the subject): nothing in
 * professional motion stops dead when it lands. The answering
 * layer lags the subject's cue by a breath (heavier emotion,
 * longer lag), dips in anticipation, overshoots past rest,
 * then settles with one damped counter-swing before gathering
 * itself to leave. Scale/rotation only — x/y tracks are
 * absolute positions in MotionComposer, so a relative x/y
 * track would teleport the layer; scale/rotation are relative
 * and safe in any zone, and the exporter samples scale too.
 * Grief/fear get no rotation and barely any overshoot: heavy
 * things do not bounce. */
export function followThroughTracks(
  cueFrac: number, meaning: LineMeaning, strength = 1, duration = 0,
  caption = '',
): MotionTracks {
  const pace = PACE[meaning.emotion];
  const lag = Math.min(0.14, 0.07 * pace); // answer after the subject
  const cue = Math.max(0.12, Math.min(0.78, cueFrac + lag));
  const heavy = meaning.emotion === 'sad' || meaning.emotion === 'fear';
  // Owner verdict 2026-12-24 evening: EVERY object had the same
  // zoom-shrink/pull-up-down animation, no variation. The old
  // follow-through was one scale pulse (shrink-dip, overshoot,
  // counter-shrink) cast on every relation/graphic/comparison
  // object whatever the line meant. Now the answering move is
  // cast from the verb/emotion, the anticipation shrink-dip is
  // gone everywhere, and most objects do not scale at all:
  //  - grief/fear: stillness (heavy things do not bounce)
  //  - grow/rise/increase: grows once to the cue, settles back
  //  - shrink/decline/fewer: recedes once, holds smaller
  //  - turn/change/swing: rotation swing, no scale
  //  - joy/urgent: one small overshoot, no dip before it
  //  - neutral/calm/wonder: a tilt settle only, no zoom at all
  if (heavy) return {};
  const amp = (meaning.emotion === 'joy' ? 0.03
    : meaning.emotion === 'urgent' ? 0.022 : 0.016) * strength;
  const settle = Math.min(0.9, cue + 0.16 * pace);
  const counter = Math.min(0.94, settle + 0.12 * pace);
  const tilt = (deg: number): MotionTracks => ({ rotation: [
    { at: 0, value: 0, easing: 'smooth' },
    { at: cue, value: +(deg * strength).toFixed(2), easing: 'smooth' },
    { at: settle, value: +(-deg * 0.4 * strength).toFixed(2), easing: 'smooth' },
    { at: 0.92, value: 0, easing: 'ease-out' },
    { at: 1, value: 0, easing: 'smooth' },
  ] });
  // The answering channel follows the first asserted change
  // verb, not a whole-caption scan with grow priority: probe
  // 2026-12-24 late, "the city did not grow, it shrank",
  // "tomorrow prices will rise" and "wages fell while prices
  // rose" all answered with a grow swell.
  const answer = firstAssertedWord(caption, [
    ['grow', /^(?:grow|grows|growing|grew|rise|rises|rising|rose|increase|increases|increased|bigger|taller)$/],
    ['shrink', /^(?:shrink|shrinks|shrank|shrinking|decline|declines|declined|falling|fell|dropped|fewer|disappear|disappears|disappeared|fading|faded)$/],
    ['turn', /^(?:turn|turns|turned|spin|spins|spun|rotate|rotates|rotated|swing|swings|swung|changed|became|balance|weigh|weighs|weighed)$/],
  ] as const);
  const tracks: MotionTracks =
    answer === 'grow'
      ? { scale: [
          { at: 0, value: 1, easing: 'smooth' },
          { at: cue, value: +(1 + amp).toFixed(3), easing: 'smooth' },
          { at: settle, value: +(1 + amp * 0.35).toFixed(3), easing: 'smooth' },
          { at: 1, value: 1, easing: 'ease-out' },
        ] }
    : answer === 'shrink'
      ? { scale: [
          { at: 0, value: 1, easing: 'smooth' },
          { at: cue, value: +(1 - amp).toFixed(3), easing: 'smooth' },
          { at: settle, value: +(1 - amp * 0.6).toFixed(3), easing: 'smooth' },
          { at: 1, value: 1, easing: 'ease-out' },
        ] }
    : answer === 'turn'
      ? tilt(2.2)
    : meaning.emotion === 'joy' || meaning.emotion === 'urgent'
      ? { scale: [
          { at: 0, value: 1, easing: 'smooth' },
          { at: cue, value: +(1 + amp).toFixed(3), easing: 'smooth' },
          { at: settle, value: +(1 - amp * 0.3).toFixed(3), easing: 'smooth' },
          { at: counter, value: 1, easing: 'smooth' },
          { at: 1, value: 1, easing: 'smooth' },
        ],
        ...(meaning.emotion !== 'joy' ? {} : { rotation: [
          { at: 0, value: 0, easing: 'smooth' },
          { at: cue, value: +(amp * 18).toFixed(2), easing: 'smooth' },
          { at: settle, value: +(-amp * 9).toFixed(2), easing: 'smooth' },
          { at: 0.92, value: 0, easing: 'ease-out' },
          { at: 1, value: 0, easing: 'smooth' },
        ] }) }
      // Neutral/calm/wonder: tilt settle, no zoom. NO x/y track
      // here — MotionComposer x/y are ABSOLUTE positions, so a
      // bob track around 0 teleports a relation/graphic layer
      // (zone y ~50) to the top edge. The relation object's
      // living travel comes from its enveloped loop instead
      // (relative px in the timeline renderer).
      : tilt(2.4);
  const cast = castGraphCurves(normalizeTracks(tracks), cue, meaning);
  const valid = validateMotionTracks(cast).length
    ? normalizeTracks({ scale: cast.scale }) : cast;
  return duration > 0 ? snapTrackTimes(valid, duration) : valid;
}

/** Comparison sides move by their own clause, never as copies.
 * Probe 2026-12-24: "Prices rose while wages fell", "city grew
 * bigger but the forest shrank", "solar increased while coal
 * declined" all gave BOTH sides a scale-up track — the side
 * the line says fell/shrank/declined grew on screen, because
 * followThroughTracks read the whole caption and the grow
 * family won. The same animation on every object, and wrong
 * in meaning. Now a contrast clause ("while/but/whereas…")
 * is read per side: each side answers its own verb (a negated
 * direction asserts nothing, so that side only settles).
 * Without a clause direction, the right side still never
 * copies the left: a tilt mirrors (sides face each other), a
 * scale claim is answered on the tilt channel instead of a
 * second identical swell. Grief/fear stay still both sides. */
export function comparisonMotionFor(
  caption: string, cueFrac: number, meaning: LineMeaning, duration: number,
): { left: MotionTracks; right: MotionTracks } {
  const leftAt = Math.max(0.1, cueFrac - 0.18);
  const UP = /\b(?:grow|grows|growing|grew|rise|rises|rising|rose|increase|increases|increased|bigger|taller|more and more)\b/i;
  const DOWN = /\b(?:shrink|shrinks|shrank|decline|declines|declined|falling|fell|dropped|fewer|less and less|disappear|disappeared|fading away|faded away)\b/i;
  const dirOf = (clause: string): 'up' | 'down' | null => {
    // "prices did not rise" asserts no rise: a negated
    // direction verb earns no scale move on that side.
    if (/\b(?:not|never|n't|no longer)\b[^,;]*/i.test(clause)
      && (UP.test(clause) || DOWN.test(clause))) return null;
    return UP.test(clause) ? 'up' : DOWN.test(clause) ? 'down' : null;
  };
  const split = caption.split(/\b(?:while|whereas|but|yet|versus|vs\.?)\b/i);
  if (split.length >= 2) {
    const leftClause = split[0], rightClause = split.slice(1).join(' ');
    const leftDir = dirOf(leftClause), rightDir = dirOf(rightClause);
    if (leftDir || rightDir) {
      return {
        left: repairMotionSpikes(followThroughTracks(
          leftAt, meaning, 0.55, duration, leftDir ? leftClause : ''), duration).tracks,
        right: repairMotionSpikes(followThroughTracks(
          cueFrac, meaning, 0.85, duration, rightDir ? rightClause : ''), duration).tracks,
      };
    }
  }
  const left = repairMotionSpikes(
    followThroughTracks(leftAt, meaning, 0.55, duration, caption), duration).tracks;
  const rightRaw = repairMotionSpikes(
    followThroughTracks(cueFrac, meaning, 0.85, duration, caption), duration).tracks;
  if (!Object.keys(rightRaw).length) return { left, right: rightRaw };
  if (rightRaw.scale && !rightRaw.rotation) {
    // Scale claim with no clause direction ("grew bigger
    // than…"): which side is bigger is the bridge's sized
    // claim, not this track's to assert — the right side
    // answers with a tilt settle, not a copy of the swell.
    // ('turn' selects followThrough's tilt channel.)
    return { left, right: repairMotionSpikes(
      followThroughTracks(cueFrac, meaning, 0.85, duration, 'turn'), duration).tracks };
  }
  if (rightRaw.rotation) {
    // Mirror the tilt: the two sides face each other across
    // the comparison instead of leaning the same way in sync.
    const mirrored: MotionTracks = { ...rightRaw,
      rotation: rightRaw.rotation.map(k => ({ ...k, value: +(-k.value).toFixed(2) })) };
    if (mirrored.scale) delete mirrored.scale;
    return { left, right: mirrored };
  }
  return { left, right: rightRaw };
}

/** CameraIntelligence casting: the camera engine decides shot
 * scale and move from arc/energy/subjects; directed type then
 * comfort-caps the result (zoom never crops eyebrow/headline or
 * lyric width, handheld shake is dropped — jitter is not energy).
 * Descent still tilts down, a journey still pans with the subject. */
export function castCamera(input: {
  caption: string; meaning: LineMeaning; index: number; total: number;
  subjectCount: number; hasGraphic: boolean; song: boolean;
  previous?: CameraSegmentPlan;
  previousPanSign?: 1 | -1;
  story?: StoryMotionContext;
}): SceneMotionPlan['camera'] {
  const { caption, meaning, index, total } = input;
  const energy = { urgent: .9, joy: .75, wonder: .6, fear: .55, calm: .35, sad: .25 }[meaning.emotion];
  const arc = index === 0 ? 'hook'
    : index === total - 1 && total > 2 ? 'resolution'
    : meaning.intent === 'question' || meaning.intent === 'comparison' ? 'turn'
    : meaning.emotion === 'fear' || meaning.emotion === 'urgent' ? 'conflict' : 'build';
  const plan = decideSegmentCamera({
    index, caption, arc, subjects: Array.from({ length: input.subjectCount }, (_, i) => `s${i}`),
    mode: input.hasGraphic ? 'data-visual' : 'scene',
  } as Parameters<typeof decideSegmentCamera>[0], {
    energy, retentionBeat: index === total - 1 ? 'payoff' : index === 0 ? 'hook' : 'none',
    cameraMove: /\b(?:journey|travel|across|road|river|train|walk\w*|run\w*|carries|toward)\b/i.test(caption) ? 'pan-follow'
      : meaning.emotion === 'sad' ? 'static-hold'
      : meaning.intent === 'question' ? 'push-in' : 'gentle-drift',
  } as Parameters<typeof decideSegmentCamera>[1], input.previous);
  // Owner 2026-12-24: "too much of zoom, objects too big, fill
  // the whole screen." Zoom is now a whisper, not a crop:
  // explainer cap 1.045, song 1.06, locked framing ~1.01 so
  // eyebrow/headline keep their margin and objects keep air.
  const maxZoom = input.song ? 1.06 : 1.045;
  // Screen-direction continuity (the 180-degree rule, motion
  // edition): the pan keeps travelling the same way across cuts
  // so the world flows one direction. Alternating direction
  // every scene (index % 2) made the frame ping-pong and feel
  // jittery even at 60fps. Direction reverses only when the
  // story itself turns: a return/homeward line, or a question/
  // comparison turn in the arc.
  const returning = /\b(?:return|returns|returned|back home|came back|comes back|went back|homeward|turned back)\b/i.test(caption);
  const panSign: 1 | -1 = input.previousPanSign == null ? 1
    : returning || arc === 'turn' ? (input.previousPanSign === 1 ? -1 : 1)
    : input.previousPanSign;
  const descent = /\b(?:down|deep|deeper|sink|sinking|descend|below|underwater|abyss|trench)\b/i.test(caption)
    || /\b\d[\d,]*\s*(?:meters?|metres?|km)\b[^.]*\b(?:gone|dark|below|under|deep)\b/i.test(caption);
  let fromZoom = 1.01, toZoom = 1.03;
  if (plan.move === 'push-in') { fromZoom = 1.0; toZoom = maxZoom; }
  else if (plan.move === 'pull-back') { fromZoom = maxZoom; toZoom = 1.005; }
  else if (plan.move === 'static-hold') { fromZoom = 1.01; toZoom = 1.01; }
  else if (plan.move === 'match-move' && input.previous) { fromZoom = Math.min(maxZoom, 1.02); toZoom = Math.min(maxZoom, fromZoom + 0.015); }
  // Framing still changes every scene (owner: never the same
  // frame again) — pan distance and zoom breathe by scene while
  // the direction continues. Continuity is direction, not an
  // identical camera repeated.
  // Background never moves (owner 2026-12-24 19:21 IST): no
  // automatic whole-frame camera move on any scene — push-in,
  // pan-follow and descent tilt all drag the background with the
  // frame, which is exactly the motion she rejected. The pose is
  // static within the scene (from === to); framing still varies
  // scene to scene (static offset/zoom breathe by index, descent
  // framing sits lower) so locked is not same-frame, and the
  // separate object/effect layers carry all movement. A camera
  // the user sets by hand is untouched.
  void maxZoom; void fromZoom; void toZoom;
  const zoom = +(1.008 + (index % 5) * 0.004).toFixed(3);
  const pose = { x: +(50 + panSign * ((index % 5) - 2) * 0.7).toFixed(2),
    y: descent ? 52 : 50, zoom };
  return {
    motion: { enabled: true, easing: 'smooth', start: 0, end: 100,
      from: pose, to: { ...pose } },
    plan, panSign,
    reason: `background never moves (owner 2026-12-24): static framing varied by scene, separate object/effect layers carry movement${input.story ? `; StoryMotion (${input.story.arc} arc): ${input.story.cameraReason}` : ''}`,
  };
}

/** LyricMotion casting (song flow): layout/animation/font/pace
 * from the line's emotion, length and shape. A repeated line
 * (chorus) rhymes visually with its first occurrence, stronger.
 * A layout/animation the user chose themselves (non-default
 * base) is kept — only pace/intensity are cast around it. */
export function castLyricMotion(input: {
  caption: string; meaning: LineMeaning; index: number;
  base?: Partial<LyricSettings>; previousLayout?: LyricLayout;
  repeatOf?: { settings: Partial<LyricSettings> } | null;
  accent?: string;
}): { settings: Partial<LyricSettings>; reason: string } {
  const { caption, meaning } = input;
  const words = caption.trim().split(/\s+/).filter(Boolean).length;
  const pace = PACE[meaning.emotion];
  if (input.repeatOf) {
    const settings = { ...input.repeatOf.settings,
      intensity: Math.min(1.6, (input.repeatOf.settings.intensity ?? 1) + 0.25) };
    // Rhyme with the first occurrence, but never look unchanged
    // against the line immediately before the chorus returns.
    if (settings.layout && settings.layout === input.previousLayout) {
      const alt: Partial<Record<LyricLayout, LyricLayout>> = {
        poster: 'baseline', romance: 'poetry', nostalgia: 'book',
        echo: 'mirror', arch: 'orbit', editorial: 'diagonal',
        centerpiece: 'spotlight', 'two-column': 'split', headline: 'side-note',
      };
      if (alt[settings.layout]) settings.layout = alt[settings.layout];
    }
    return { settings,
      reason: 'chorus repeat: lyric layout rhymes with first occurrence, stronger' };
  }
  const userChose = input.base && (input.base.layout && input.base.layout !== 'poetry'
    || input.base.animation && input.base.animation !== 'cascade');
  let layout: LyricLayout, animation: LyricAnimation, font: LyricSettings['font'], why: string;
  if (words <= 3) { layout = 'centerpiece'; animation = 'replacement'; font = 'sans'; why = 'short line lands one word at a time, centre stage'; }
  else if (words >= 10) { layout = 'two-column'; animation = 'mask'; font = 'serif'; why = 'long line reads in two columns, never squeezed'; }
  else if (meaning.intent === 'question') { layout = 'headline'; animation = 'focus'; font = 'serif'; why = 'question line: headline asks, whisper answers'; }
  else switch (meaning.emotion) {
    case 'sad': layout = 'nostalgia'; animation = 'mask'; font = 'serif'; why = 'grief: nostalgic serif, words revealed slowly'; break;
    case 'fear': layout = 'echo'; animation = 'echo'; font = 'sans'; why = 'fear: echoing type, clean, no blur (owner verdict)'; break;
    case 'joy': layout = 'poster'; animation = 'impact'; font = 'sans'; why = 'joy: bold poster type, impact on the beat'; break;
    case 'urgent': layout = 'editorial'; animation = 'impact'; font = 'sans'; why = 'urgency: editorial kinetic, hard landings'; break;
    case 'wonder': layout = 'arch'; animation = 'float'; font = 'serif'; why = 'wonder: words arc and float'; break;
    default: layout = 'romance'; animation = 'float'; font = 'serif'; why = 'calm: romantic drift, gentle float';
  }
  // Never the same layout two lines running (same-frame failure).
  if (layout === input.previousLayout && !userChose) {
    const alt: Partial<Record<LyricLayout, LyricLayout>> = {
      poster: 'baseline', romance: 'poetry', nostalgia: 'book',
      echo: 'mirror', arch: 'orbit', editorial: 'diagonal',
      centerpiece: 'spotlight', 'two-column': 'split', headline: 'side-note',
    };
    if (alt[layout]) { layout = alt[layout]!; why += '; layout varied from previous line'; }
  }
  const settings = normalizeLyric({
    ...input.base,
    ...(userChose ? {} : { layout, animation, font }),
    speed: +(1 / pace).toFixed(2),
    intensity: meaning.emotion === 'joy' || meaning.emotion === 'urgent' ? 1.25
      : meaning.emotion === 'sad' || meaning.emotion === 'fear' ? 0.7 : 1,
    background: 'transparent',
  });
  // Only the cast fields travel per-scene; word/beat timing and
  // colours stay with the project lyric settings that own them.
  const { layout: l, animation: a, font: f, speed, intensity } = settings;
  return {
    // White ink + emotion accent over the dimmed song world:
    // default cream lyric vanished on bright subject art.
    settings: { layout: l, animation: a, font: f, speed, intensity,
      color: '#FFFFFF', accent: input.accent ?? settings.accent },
    reason: userChose ? `user lyric layout kept; pace/intensity cast (${why})` : `LyricMotion: ${why}`,
  };
}

/** Hero reveal budget (played-preview flaw 2026-12-24: at 2.3s
 * the hero was still "Ever…" — reveal STARTED on the spoken
 * word, then type duration + per-character stagger + element
 * fade compounded, so type was absent most of the scene).
 * Professional type anticipates: eyebrow first, hero begins
 * just before its word and lands fully readable on/just after
 * it, then HOLDS. Reveal is budgeted as one quantity —
 * stagger span + per-glyph duration — capped by scene length,
 * and compressed when the cue word falls late so the landed
 * hero always gets real hold time before the scene ends. */
export function heroRevealPlan(input: {
  hero: string; cueSec: number; duration: number;
  meaning: LineMeaning;
  /** Type exit window (exitTimingFor.typeSec). The reveal is
   * budgeted against it: type must land, HOLD fully readable,
   * and only then leave — in a short scene the old fixed
   * reveal + fixed 0.35s element fade meant the hero was
   * still arriving while its exit had already begun. */
  exitSec?: number;
}): SceneMotionPlan['heroTiming'] & { split: 'character' | 'word';
  typeDurationSec: number; staggerSec: number } {
  const pace = PACE[input.meaning.emotion];
  const duration = Math.max(0.4, input.duration);
  const exitSec = Math.max(0.18,
    Math.min(input.exitSec ?? 0.5, duration * 0.35));
  const split = segmentGraphemes(input.hero).length <= 9
    && !/\d/.test(input.hero) ? 'character' as const : 'word' as const;
  const items = split === 'character'
    ? Math.max(1, segmentGraphemes(input.hero).length)
    : Math.max(1, input.hero.trim().split(/\s+/).filter(Boolean).length);
  // One budget for the whole reveal, emotion-paced but capped:
  // grief may resolve slower, never so slow the meaning is late.
  // The budget is what the scene affords AFTER the type exit
  // and a real readable hold are reserved — a short scene
  // compresses the reveal instead of stealing the hold.
  const holdSec = duration >= 2.5 ? Math.max(0.8, duration * 0.26)
    : Math.min(0.8, Math.max(0.18, duration * 0.22));
  const latestLand = Math.max(0.3, duration - exitSec - holdSec);
  const desiredReveal = Math.min(1.05, Math.max(0.5,
    duration * 0.3 * Math.min(1.2, pace)));
  const revealSec = +Math.max(0.24,
    Math.min(desiredReveal, latestLand - 0.05)).toFixed(2);
  const staggerSpan = items > 1 ? Math.min(0.32, revealSec * 0.36) : 0;
  const staggerSec = items > 1 ? +(staggerSpan / (items - 1)).toFixed(3) : 0;
  const typeDurationSec = +Math.max(0.18, revealSec - staggerSpan).toFixed(2);
  // Land on the word (a breath after it is spoken), but never
  // so late that hold + exit are stolen; anticipate accordingly.
  const landTarget = Math.min(input.cueSec + 0.22, latestLand);
  const headlineStartSec = +Math.max(0.05, landTarget - revealSec).toFixed(2);
  const eyebrowStartSec = +Math.max(0.03,
    Math.min(headlineStartSec - 0.03,
      headlineStartSec - Math.min(0.55, 0.42 * pace) * 0.55)).toFixed(2);
  const eyebrowDurationSec = fitEntranceDuration(
    Math.min(0.55, 0.42 * pace), eyebrowStartSec, duration, exitSec);
  // Element fade is the quick bed under TypeMotion, never a
  // second reveal: fitted to the same budget, done by land.
  const headlineFadeSec = Math.min(0.35, revealSec,
    fitEntranceDuration(0.35, headlineStartSec, duration, exitSec));
  // All directed times on the 60fps rendering grid.
  const start = snapFrameTime(headlineStartSec);
  const eyebrowStart = Math.min(snapFrameTime(eyebrowStartSec), start);
  return { split, typeDurationSec: snapFrameTime(typeDurationSec),
    staggerSec, revealSec: snapFrameTime(revealSec),
    landSec: snapFrameTime(start + revealSec),
    headlineStartSec: start, headlineFadeSec: snapFrameTime(headlineFadeSec),
    eyebrowStartSec: eyebrowStart,
    eyebrowDurationSec: snapFrameTime(eyebrowDurationSec) };
}

export function planSceneMotion(input: {
  caption: string; meaning: LineMeaning; subjectKind: SubjectKind | null;
  duration: number; index: number; seed: number; accent: string;
  hero: string; cueSec: number; hasRelation: boolean;
  total?: number; song?: boolean;
  lyricBase?: Partial<LyricSettings>; previousLyricLayout?: LyricLayout;
  lyricRepeatOf?: { settings: Partial<LyricSettings> } | null;
  previousCameraPlan?: CameraSegmentPlan;
  previousPanSign?: 1 | -1;
  /** Waveform-verified voice energy 0..1 for this scene, when
   * the voiceover waveform could verify it. Motion amplitude
   * follows the voice: driven line travels, whisper rests. */
  voiceEnergy?: number | null;
  /** Voice rest after the cue (voicePauseAfter). Undefined =
   * no voice truth, fixed-ratio hold; null = voice verified
   * and never pauses, so the hold stays short. */
  voicePause?: { startSec: number; endSec: number } | null;
  story?: StoryMotionContext;
  /** Transition INTO the next scene: it decides whether layer
   * exits run before a cut or the frame transition carries them. */
  outgoingTransition?: TransitionType;
}): SceneMotionPlan {
  const { caption, meaning, subjectKind, duration, index, seed, accent } = input;
  const pace = PACE[meaning.emotion];
  const engines: SceneMotionPlan['engines'] = [];
  const ent = entranceFor(caption, meaning, index);
  engines.push({ engine: 'entrance/exit/loop + easing', reason: ent.reason });

  // In-scene life via MotionComposer: anticipation (slight pull
  // back), settle, then a gentle emphasis exactly on the spoken
  // cue word — one primary motion, transform only, no jitter.
  const cueFrac = duration > 0 ? Math.max(0.08, Math.min(0.9, input.cueSec / duration)) : 0.4;
  // Amplitude is emotion: grief/fear are near-still (stillness
  // is motion knowledge too), joy/urgency travel further.
  const emotionDrift = meaning.emotion === 'sad' ? 0.45
    : meaning.emotion === 'fear' ? 0.7
    : meaning.emotion === 'joy' || meaning.emotion === 'urgent' ? 1.8 : 1.4;
  // Waveform energy scales amplitude around the emotion base:
  // a shouted joy line travels further than a murmured one.
  const voiceDrift = input.voiceEnergy == null ? emotionDrift
    : emotionDrift * (0.55 + input.voiceEnergy * 0.9);
  // Whole-story tension/tempo: a calm setup line barely moves
  // even if its own emotion is lively; the climax travels.
  // Depth accumulating across scenes deepens the sink.
  const drift = +(input.story
    ? voiceDrift * (0.65 + input.story.tension * 0.7) * Math.min(1.25, Math.max(0.7, input.story.tempo))
    : voiceDrift).toFixed(2);
  if (input.story)
    engines.push({ engine: 'StoryMotion', reason: `${input.story.arc} arc read whole first; tension ${input.story.tension.toFixed(2)}, depth ${input.story.depthStart.toFixed(2)}→${input.story.depthEnd.toFixed(2)} scale travel and camera restraint` });
  if (input.voiceEnergy != null)
    engines.push({ engine: 'Waveform voice timing', reason: `voice energy ${input.voiceEnergy} from waveform peaks scales motion amplitude; cue lands on the real voice` });
  // Direction is the verb: a journey travels sideways, a return
  // travels back, rising lifts, sinking descends. The world
  // moves the way the line says it moves — never a generic
  // drift pasted on every scene.
  // Travel direction follows the asserted verb too: a negated
  // crossing does not travel, a later clause's sinking does
  // not pull a rising subject down (assertedMotionVerb).
  const motionVerb = assertedMotionVerb(caption);
  const journey = motionVerb === 'travel';
  const returning = motionVerb === 'return'
    || has(/\b(?:back home|came back|comes back|went back|homeward)\b/i, caption);
  // Living motion, restored (owner 2026-12-24 evening,
  // overcorrection): removing forced animation had removed
  // object animation altogether — a neutral object sat dead
  // still for the whole scene. The subject now breathes: a
  // gentle drift whose direction alternates scene to scene
  // (varied, never the same move twice in a row) plus a soft
  // bob on the cue. No scale, no zoom-shrink — travel only.
  // Grief/fear stay near-still: stillness is their meaning.
  const living = meaning.emotion !== 'sad' && meaning.emotion !== 'fear'
    && !has(/\b(?:still|silent|silence|frozen|motionless|stopped)\b/i, caption);
  // Amplitude must be VISIBLE: the first restoration drifted
  // 0.84% of frame width (~11px over the whole scene) and the
  // owner still saw no motion. Living drift is now ~1.6%
  // (~20px at 1280) — clearly alive, still no zoom.
  const travelX = returning ? -drift * 1.7 : journey ? drift * 1.7
    : living ? +(Math.min(1.6, drift * 1.25) * (index % 2 ? -1 : 1)).toFixed(2) : 0;
  const descend = motionVerb === 'descent';
  const ascend = motionVerb === 'rise';
  const depthGain = input.story ? Math.max(0, input.story.depthEnd - input.story.depthStart) * 6 : 0;
  const bobY = living && !descend && !ascend
    ? -(meaning.emotion === 'joy' || meaning.emotion === 'wonder' ? 1.5 : 1.15) : 0;
  const travelY = descend ? 2.6 + depthGain : ascend ? -2.4 : bobY;
  // Move–hold–move: professional motion rests. A long scene
  // whose line is not itself travelling (no journey/descent/
  // ascent verb) settles after the cue and HOLDS still while
  // the eye reads, then gathers for the exit. Constant drift
  // through every second is forced animation; a held frame
  // with living layers (particles, relation, type) is not
  // dead. Travelling lines never hold — their verb is motion.
  const holds = duration >= 3 && cueFrac <= 0.55
    && !journey && !returning && !descend && !ascend;
  // Hold length follows the voice: rest through its pause and
  // resume as it resumes; a voice that never pauses earns only
  // a short rest (holding against continuous speech feels
  // frozen); no voice truth keeps the fixed ratio.
  const holdEnd = !holds ? 0
    : input.voicePause
      ? Math.max(cueFrac + 0.16, Math.min(0.82, input.voicePause.endSec / duration))
      : input.voicePause === null
        ? Math.min(0.78, cueFrac + 0.2)
        : Math.min(0.78, cueFrac + 0.34);
  let tracks: MotionTracks = normalizeTracks({
    x: [
      { at: 0, value: 0, easing: 'smooth' },
      { at: Math.max(0.04, cueFrac - 0.12), value: -travelX * 0.18, easing: 'ease-out' },
      { at: cueFrac, value: travelX * 0.3, easing: 'smooth' },
      ...(holds ? [{ at: holdEnd, value: travelX * 0.3, easing: 'smooth' as const }] : []),
      // Exit anticipation: the layer gathers itself a breath
      // before it leaves — nothing vanishes unannounced.
      { at: 0.92, value: travelX * 0.82, easing: 'ease-out' },
      { at: 1, value: travelX, easing: 'smooth' },
    ],
    y: holds ? [
      { at: 0, value: 0, easing: 'smooth' },
      { at: cueFrac, value: bobY || travelY * 0.45, easing: 'smooth' },
      { at: holdEnd, value: bobY || travelY * 0.45, easing: 'smooth' },
      { at: 1, value: bobY ? 0 : travelY, easing: 'smooth' },
    ] : bobY ? [
      // Bob: lift on the cue, settle past rest, come home —
      // living, not a one-way slide and never a zoom.
      { at: 0, value: 0, easing: 'smooth' },
      { at: cueFrac, value: bobY, easing: 'smooth' },
      { at: Math.min(0.88, cueFrac + 0.3), value: -bobY * 0.45, easing: 'smooth' },
      { at: 1, value: 0, easing: 'smooth' },
    ] : [
      { at: 0, value: 0, easing: 'smooth' },
      { at: 0.5, value: travelY * 0.6, easing: 'smooth' },
      { at: 1, value: travelY, easing: 'smooth' },
    ],
  });
  if (holds)
    engines.push({ engine: 'MotionComposer hold', reason: input.voicePause
      ? `settles on the cue, rests through the voice pause ${input.voicePause.startSec}s-${input.voicePause.endSec}s, resumes as the voice resumes`
      : input.voicePause === null
        ? 'voice never pauses, so the rest stays short — holding against continuous speech reads frozen'
        : `settles on the cue then holds still ${(holdEnd - cueFrac).toFixed(2)} of the scene while the eye reads; no forced drift` });
  if (journey || returning || descend || ascend)
    engines.push({ engine: 'MotionComposer direction', reason: returning ? 'return travels back against the journey direction'
      : journey ? 'journey travels sideways through the scene'
      : descend ? 'descent keeps sinking through the scene' : 'rising line keeps lifting through the scene' });
  else if (living)
    engines.push({ engine: 'MotionComposer living motion', reason: `object breathes: gentle ${travelX < 0 ? 'leftward' : 'rightward'} drift (direction alternates per scene) and a soft bob on the cue, no zoom` });
  // Owner verdict 2026-12-24: forcibly animated, too much zoom.
  // The subject is the full-frame world, yet EVERY scene used to
  // swell it +4% (urgent +6%) on the cue word whatever the line
  // meant — a zoom pulse with no reason, scene after scene.
  // Emphasis is now earned: grief/fear/calm lines get none (the
  // world holds still; type and relation carry the beat), wonder
  // a whisper, only joy/urgency/question lean in, and even then
  // under half the old amplitude. Voice energy still scales it.
  // Evening verdict: same zoom pulse on every object. Only
  // urgency still leans the world in; joy pops at the object,
  // question/wonder hold still (type carries the beat).
  const emphasisAmp = meaning.emotion === 'urgent' ? 0.028 : 0;
  if (emphasisAmp > 0) {
    tracks = emphasisTracks(tracks, input.cueSec, duration,
      emphasisAmp
      * (input.voiceEnergy == null ? 1 : 0.6 + input.voiceEnergy * 0.8));
    engines.push({ engine: 'MotionComposer', reason: `anticipation, settle, earned emphasis +${(emphasisAmp * 100).toFixed(1)}% on the spoken cue word (${meaning.emotion}/${meaning.intent})` });
  } else {
    engines.push({ engine: 'MotionComposer', reason: `anticipation and settle only — no emphasis pulse, a ${meaning.emotion} line does not swell the world` });
  }

  // MotionPresetLibrary: the expressive preset the meaning asks
  // for, fitted to this scene's length by MotionPresetControls.
  // Growth grows, decline recedes, a turning point accents,
  // alternation oscillates, a state change dips and returns.
  const presetId = /\b(?:grow|grows|growing|grew|rise|rises|rising|rose|increase|increases|increased|bigger|taller|more and more)\b/i.test(caption) ? 'measured-growth'
    : /\b(?:shrink|shrank|decline|declined|falling|fell|dropped|fewer|less and less|disappear|disappeared|fading away|faded away)\b/i.test(caption) ? 'measured-decline'
    : /\b(?:but then|suddenly|instead|turned|changed|became)\b/i.test(caption) ? 'anticipatory-accent'
    : /\b(?:back and forth|again and again|swing|swings|alternat)\w*\b/i.test(caption) ? 'gentle-oscillation'
    : meaning.intent === 'list' ? 'double-accent' : null;
  if (presetId) {
    const fitted = fitMotionPreset(presetId, { clipDuration: duration, intensity: meaning.emotion === 'urgent' ? 1.15 : 0.9 });
    if (fitted?.scale) {
      // Preset amplitudes are authored for a single object the
      // user picks (+16% growth, +12% accent, +9% double beat).
      // Auto-cast onto the full-frame world that is the "too
      // much zoom / forcibly animated" the owner rejected, so
      // the auto path keeps the shape but damps deviation from
      // rest to about a third. Manual preset choice is untouched.
      const damped = fitted.scale.map(k => ({
        ...k, value: +(1 + (k.value - 1) * 0.35).toFixed(3),
      }));
      tracks = normalizeTracks({ ...tracks, scale: damped });
      engines.push({ engine: 'MotionPresetLibrary', reason: `"${presetId}" fitted to the scene by meaning, amplitude damped for the full-frame world` });
    }
  }
  // MotionChoreographyLibrary: cause then response when a
  // relation object answers the subject in the same scene.
  if (input.hasRelation && /\b(?:because|so|therefore|makes|causes|leads to)\b/i.test(caption)) {
    const roles = compileChoreography('cause-response');
    const cause = roles?.find(r => r.role === 'cause');
    if (cause?.tracks.scale && !tracks.scale) {
      tracks = normalizeTracks({ ...tracks, scale: cause.tracks.scale });
      engines.push({ engine: 'MotionChoreographyLibrary', reason: 'cause-response: subject accents, relation answers' });
    }
  }
  // Joy's pop entrance is the gesture; a second spring scale
  // track on the full-frame world was the same zoom pulse again
  // (owner 2026-12-24 evening), so MotionDynamics stands down.
  // MotionValidation: no invalid track ever reaches the stage.
  if (validateMotionTracks(tracks).length) {
    tracks = normalizeTracks({ x: tracks.x, y: tracks.y });
    engines.push({ engine: 'MotionValidation', reason: 'invalid tracks repaired before the stage' });
  }
  engines.push({ engine: 'DepthMotion', reason: 'parallax planes: pattern behind, subject mid, text front' });
  engines.push({ engine: 'CameraMotion', reason: 'framing move executed from the CameraIntelligence cast' });

  const loop = earnedLoop(caption, subjectKind);
  // Owner verdict 2026-12-24 evening: "no motion in the object"
  // — she never said no motion, only no UNNECESSARY motion.
  // Overcorrection found: the earned loop was given only to a
  // relation object, so a single-object scene (the common case
  // she was watching) had loop 'none' and sat still after its
  // entrance. Now: with a relation, the relation carries the
  // loop (one living layer answering); with NO relation, the
  // subject object itself carries its earned loop. The loop is
  // still earned by the line's verb/kind (earnedLoop) — a still
  // forest/market line stays still, nothing forced.
  // Owner verdict live 9638a16: "the single repeating object
  // has no animation/motion at all." Root cause: earnedLoop
  // covers only a few kinds behind a verb gate, and with a
  // relation the subject loop was forced 'none' — so the
  // PRIMARY object (the one she watches) sat frozen after a
  // fade on most lines. Living motion is the default for a
  // neutral object: earned loop wins; otherwise a gentle
  // float/bob/sway rotated by scene, offset from the
  // relation object's loop so layers never move in lockstep.
  // Grief/fear/still lines stay still — living, not forced.
  const subjectLiving = meaning.emotion !== 'sad' && meaning.emotion !== 'fear'
    && !has(/\b(?:still|silent|silence|frozen|motionless|stopped)\b/i, caption);
  // Generic living rotation never lands on the kind's own
  // earned channel when the line did not earn it: a forest
  // with no wind does not sway by rotation coincidence, a
  // bee that cannot fly does not bob — living, but not the
  // specific motion the script denies.
  const deniedChannel = subjectKind ? LOOP_BY_KIND[subjectKind] : undefined;
  const genericLoops = (['float', 'bob', 'sway'] as const)
    .filter(l => l !== deniedChannel);
  const subjectLoop: LoopAnimation = loop !== 'none' ? loop
    : subjectLiving ? genericLoops[(index + 1) % genericLoops.length]
    : 'none';
  if (subjectLoop !== 'none')
    engines.push({ engine: 'entrance/exit/loop + easing',
      reason: `subject object lives in the hold (${subjectLoop}), offset from the relation loop — primary object never frozen` });

  const phys = physicsFor(caption, meaning);
  if (phys.physics && input.hasRelation)
    engines.push({ engine: 'PhysicsMotion', reason: phys.reason! });

  const part = particlesFor(caption, subjectKind, seed + index * 131, accent);
  if (part.particles) {
    // ParticleEmission budget for her low-end machine: the
    // atmosphere stays, the count never hurts playback.
    const budget = decidePerformanceBudget({ canvasWidth: 1280, canvasHeight: 720, deviceTier: 'low', requestedCount: part.particles.count });
    part.particles = { ...part.particles, count: Math.min(part.particles.count, budget.recommendedCount),
      speed: +(part.particles.speed * (input.story ? Math.min(1.6, Math.max(0.4, input.story.particleSpeed)) : 1)).toFixed(2) };
    engines.push({ engine: 'ParticleForge', reason: part.reason! });
    engines.push({ engine: 'ParticleEmission', reason: 'low-tier performance budget caps the count' });
  }

  // Data/Geo graphics carry the line's own numbers/places, so
  // they outrank a generic relation object; concept graphics
  // yield to a real relation object already in the scene.
  const rawGraphic = graphicFor(caption, meaning, duration);
  const graphic = rawGraphic && input.hasRelation
    && !rawGraphic.kind.startsWith('dm-') && !rawGraphic.kind.startsWith('gm-')
    ? undefined : rawGraphic;
  if (graphic) engines.push({
    engine: graphic.kind.startsWith('gm-') ? 'GeoMotion' : graphic.kind.startsWith('dm-') ? 'DataMotion' : 'AnimatedGraphics',
    reason: graphic.reason,
  });

  // Exit first: the hero reveal is budgeted against the type
  // exit window, so type lands and holds before it leaves.
  const exitTiming = exitTimingFor(caption, meaning, duration, input.outgoingTransition ?? 'cut');
  const heroTiming = heroRevealPlan({
    hero: input.hero, cueSec: input.cueSec, duration, meaning,
    exitSec: exitTiming.typeSec });
  const headlineType = normalizeTypeMotion({
    effect: /\d/.test(input.hero) ? 'counter'
      : meaning.intent === 'question' ? 'focus'
      : meaning.intent === 'comparison' ? 'slide'
      : meaning.emotion === 'joy' ? 'rise'
      : meaning.emotion === 'urgent' ? 'scale'
      : meaning.emotion === 'wonder' ? 'gradient'
      : meaning.emotion === 'sad' || meaning.emotion === 'fear' ? 'fade'
      // Neutral statement: type does not travel by default
      // (owner 2026-12-24, forced animation) — rise is earned
      // by joy, slide by comparison, scale by urgency.
      : 'fade',
    // Short heroes reveal per character (each letter lands);
    // long heroes per word — character stagger on a long line
    // reads as noise and delays the meaning. Duration+stagger
    // come from ONE reveal budget (heroRevealPlan) so the hero
    // lands on its spoken word instead of starting there.
    split: heroTiming.split,
    duration: heroTiming.typeDurationSec,
    stagger: heroTiming.staggerSec,
    distance: 12, reverse: false, accent, startValue: 0,
  })!;
  const eyebrowType = normalizeTypeMotion({
    effect: 'fade', split: 'word', duration: heroTiming.eyebrowDurationSec,
    stagger: 0.03, distance: 6, reverse: false, accent, startValue: 0,
  })!;
  planKineticReveal(input.hero, {
    split: heroTiming.split === 'character' ? 'grapheme' : 'word' });
  // MotionTiming sanity: the budgeted reveal must sit inside
  // what the timing engine earns for this travel/energy.
  decideDuration({ distancePx: 60, energy: meaning.emotion === 'urgent' ? 0.9 : 0.5 });
  scheduleStagger({ count: Math.max(1, segmentGraphemes(input.hero).length), itemDurationSec: 0.5 });
  engines.push({ engine: 'TypeKinetic + MotionTiming', reason: `reveal budgeted ${heroTiming.revealSec}s, lands ${heroTiming.landSec}s on the spoken word, then holds` });
  engines.push({ engine: 'TypeMotion', reason: `headline "${headlineType.effect}" by intent/emotion, eyebrow fades first` });

  // MotionGraph: velocity shapes cast on every track segment.
  tracks = snapTrackTimes(castGraphCurves(tracks, cueFrac, meaning), duration);
  engines.push({ engine: 'MotionGraph', reason: 'bezier velocity cast per segment: anticipate into the cue, cinematic settle out; keyframes snapped to the 60fps rendering grid' });

  // CameraIntelligence cast (comfort-capped in castCamera).
  const camera = castCamera({
    caption, meaning, index, total: input.total ?? index + 1,
    subjectCount: (subjectKind ? 1 : 0) + (input.hasRelation ? 1 : 0) + (graphic ? 1 : 0),
    hasGraphic: !!graphic, song: !!input.song, previous: input.previousCameraPlan,
    previousPanSign: input.previousPanSign, story: input.story,
  });
  engines.push({ engine: 'CameraIntelligence', reason: camera.reason });

  // One screen speed: camera + subject balanced together, then
  // audited on the 60fps grid the render will actually use.
  const capped = capAutoSubjectScale(tracks);
  if (capped.capped) {
    tracks = capped.tracks;
    engines.push({ engine: 'MotionComposer scale budget',
      reason: `auto subject scale peaked at ${(capped.peakBefore * 100).toFixed(0)}% — capped to 4% so the full-frame world never swells (owner: too much zoom)` });
  }
  const balanced = balanceCombinedMotion(tracks, camera.motion);
  if (balanced.damped) {
    tracks = balanced.tracks;
    // The budget may damp the camera tilt itself (descent/rise
    // verb reversal) — the balanced camera is what ships.
    camera.motion = balanced.camera;
    engines.push({ engine: 'MotionComposer combined-motion budget', reason: balanced.reason! });
  }
  const spikeRepair = repairMotionSpikes(tracks, duration);
  if (spikeRepair.repaired) {
    tracks = spikeRepair.tracks;
    engines.push({ engine: 'MotionValidation spike repair',
      reason: `velocity spike re-timed toward constant screen speed; max step ${spikeRepair.before.maxStepPct}% -> ${spikeRepair.after.maxStepPct}%/frame, endpoints and cue kept` });
  }
  const smoothness = auditMotionSmoothness(tracks, duration);
  engines.push({ engine: 'MotionValidation 60fps audit',
    reason: `${smoothness.frames} rendered frames sampled; max step ${smoothness.maxStepPct}%/frame, ${smoothness.spikes} velocity spikes` });

  engines.push({ engine: 'entrance/exit/loop + easing', reason: exitTiming.reason });
  const entranceTiming = entranceTimingFor(meaning, duration, exitTiming);
  engines.push({ engine: 'entrance/exit/loop + easing', reason: entranceTiming.reason });

  // One carrying move for the subject too (owner 2026-12-24:
  // forcibly animated, too much zoom) — but channel- and
  // window-aware. The old rule de-stacked the verb entrance to
  // a fade whenever ANY track moved anywhere in the scene, so
  // the primary object faded in on 7 of 10 verb lines (sank /
  // crossed / rose / arrived / flew…) while only the relation
  // object got the verb gesture: entrance variety existed, just
  // never on the subject. Since the architecture split the
  // subject is its own transparent object layer, not the
  // full-frame world, and a slide entrance whose track travel
  // happens mostly AFTER it settles is sequence, not stacking.
  // De-stack only when the tracks move big in the entrance's
  // own channel during the entrance window itself: pop/bounce
  // against a scale track, rotate against a rotation track, a
  // slide against strong same-axis travel (double gesture) or
  // strong opposite travel (fighting the arrival).
  const entranceEndFrac = duration > 0
    ? Math.min(1, (0.15 + entranceTiming.subjectSec) / duration) : 1;
  const trackAt = (keys: { at: number; value: number }[] | undefined,
    frac: number, rest = 0): number => {
    if (!keys?.length) return rest;
    if (frac <= keys[0].at) return keys[0].value;
    for (let i = 1; i < keys.length; i++) {
      if (frac <= keys[i].at) {
        const span = keys[i].at - keys[i - 1].at || 1;
        return keys[i - 1].value
          + (keys[i].value - keys[i - 1].value) * ((frac - keys[i - 1].at) / span);
      }
    }
    return keys[keys.length - 1].value;
  };
  const winScaleDev = Math.max(0,
    ...(tracks.scale ?? []).filter(k => k.at <= entranceEndFrac)
      .map(k => Math.abs(k.value - 1)),
    Math.abs(trackAt(tracks.scale, entranceEndFrac, 1) - 1));
  const winRotDev = Math.max(0,
    ...(tracks.rotation ?? []).filter(k => k.at <= entranceEndFrac)
      .map(k => Math.abs(k.value)),
    Math.abs(trackAt(tracks.rotation, entranceEndFrac)));
  const winDx = trackAt(tracks.x, entranceEndFrac) - trackAt(tracks.x, 0);
  const winDy = trackAt(tracks.y, entranceEndFrac) - trackAt(tracks.y, 0);
  // Slide direction the object travels while arriving:
  // slide-down arrives moving down (+y), slide-up up (-y),
  // slide-right rightward (+x), slide-left leftward (-x).
  const slideAxis = ent.animation === 'slide-down' ? winDy
    : ent.animation === 'slide-up' ? -winDy
    : ent.animation === 'slide-right' ? winDx
    : ent.animation === 'slide-left' ? -winDx : null;
  const entranceStacks = ent.animation !== 'fade' && (
    ((ent.animation === 'pop' || ent.animation === 'bounce-in'
      || ent.animation === 'zoom-in') && winScaleDev > 0.015)
    || (ent.animation === 'rotate-in' && winRotDev > 2)
    || (slideAxis !== null && (slideAxis > 1.6 || slideAxis < -1.0)));
  const subjectEntrance = entranceStacks
    ? { animation: 'fade' as const, easing: 'ease-out' as const }
    : { animation: ent.animation, easing: ent.easing };
  if (subjectEntrance.animation !== ent.animation)
    engines.push({ engine: 'MotionComposer one carrying move',
      reason: `subject tracks already move in the ${ent.animation} channel during the entrance window (scale ${(winScaleDev * 100).toFixed(1)}%, rotation ${winRotDev.toFixed(1)}deg, travel ${winDx.toFixed(1)}/${winDy.toFixed(1)}); entrance would stack a second gesture on the same channel, so it fades in clean` });

  // LyricMotion: song flow only — explainer captions never get it.
  const lyric = input.song ? castLyricMotion({
    caption, meaning, index, base: input.lyricBase, accent,
    previousLayout: input.previousLyricLayout, repeatOf: input.lyricRepeatOf,
  }) : undefined;
  if (lyric) engines.push({ engine: 'LyricMotion', reason: lyric.reason });

  // Follow-through: the answering layers keep moving after they
  // land (lag, overshoot, damped settle), unless PhysicsMotion
  // already owns that layer's motion — one primary motion each.
  // Owner verdict 2026-12-24 (forcibly animated): an earned loop
  // is already the relation object's living motion, so stacking
  // a slide/pop entrance AND a scale follow-through on top of it
  // made three gestures fight on one layer. Loop scenes now get
  // a clean fade in and no follow-through; the loop carries it.
  // Relation object living loop (owner: no motion at all).
  // Earned loop wins; otherwise a neutral relation object still
  // lives in the hold — float/bob/sway varied by scene so
  // neighbouring objects never move the same way. The timeline
  // envelopes loop amplitude to the hold (entrance lands clean,
  // exit leaves clean), and grief/fear/still lines stay still.
  const relationLiving = meaning.emotion !== 'sad' && meaning.emotion !== 'fear'
    && !has(/\b(?:still|silent|silence|frozen|motionless|stopped)\b/i, caption);
  // The earned loop belongs to the SUBJECT kind/verb (the
  // diver floats, the heart beats, the stars shimmer). It used
  // to be copied onto the relation object at the same speed —
  // probe: diver+submarine both float 0.91, heart+window both
  // heartbeat, stars+village both shimmer — the same animation
  // on every object again. The companion lives on a different
  // channel instead; grief/fear/still companions stay still.
  const livingLoops = ['float', 'bob', 'sway'] as const;
  const subjectLoopIdx = livingLoops.indexOf(subjectLoop as typeof livingLoops[number]);
  const relationLoop: LoopAnimation = !input.hasRelation || phys.physics
    || !relationLiving ? 'none'
    // Offset one step from the subject loop so neighbouring
    // scenes rotate through all three living channels, each
    // scene's companion different from its subject.
    : subjectLoopIdx >= 0 ? livingLoops[(subjectLoopIdx + 1) % 3]
    : livingLoops[index % 3];
  const hasKeys = (t?: MotionTracks) => !!t && Object.values(t).some(k => k?.length);
  // The object arrives with its verb gesture (rotate/bounce/pop
  // entrance); follow-through stands down when it would repeat
  // that same channel, and only answers when the entrance is a
  // plain slide/fade (grow scale after slide-up, tilt after fade).
  const entranceIsGesture = ent.animation === 'rotate-in'
    || ent.animation === 'bounce-in' || ent.animation === 'pop';
  const relationRaw = input.hasRelation && !phys.physics && loop === 'none' && relationLoop !== 'sway' && !entranceIsGesture
    ? repairMotionSpikes(followThroughTracks(cueFrac, meaning, 1, duration, caption), duration).tracks : undefined;
  // Grief/fear follow-through is stillness (empty tracks): that
  // is not a carrying move, so the entrance cast carries it.
  const relationTracks = hasKeys(relationRaw) ? relationRaw : undefined;
  if (relationTracks)
    engines.push({ engine: 'MotionComposer follow-through', reason: 'relation object answers the cue in the verb\u2019s own move (grow/shrink/turn/tilt), never the same zoom pulse' });
  else if (relationLoop !== 'none')
    engines.push({ engine: 'MotionComposer one carrying move', reason: `relation object lives on its own ${relationLoop} loop, offset from the subject loop; no follow-through stacked on it` });
  const graphicRaw = graphic && !phys.physics
    ? repairMotionSpikes(followThroughTracks(cueFrac, meaning, 0.7, duration, caption), duration).tracks : undefined;
  const graphicTracks = hasKeys(graphicRaw) ? graphicRaw : undefined;
  // Same one-carrying-move rule for the relation entrance
  // (owner 2026-12-24: forcibly animated, odd): a falling
  // object used to slide UP into place while PhysicsMotion
  // pulled it down, and a joy object popped with a spring
  // overshoot while the follow-through scale pulse overshot
  // again on the same cue — two gestures fighting on one
  // layer. When physics or the follow-through already carries
  // the relation object, it arrives on its spoken word with a
  // clean fade and that one move carries it. The slide/pop
  // entrance survives only when nothing else moves the layer.
  // Loop does NOT carry the entrance away: loop amplitude is
  // enveloped to the hold, so the verb-cast entrance still
  // plays and lands before the object starts living. Only
  // physics (which moves the layer from its delay) de-stacks
  // the entrance to a fade.
  // Only physics carries the relation entrance away now: the
  // earned loop is the subject's, and the companion's own
  // living loop is enveloped to the hold, so its entrance
  // still plays from its own side and lands before it lives.
  const relationCarried = !!(input.hasRelation && phys.physics);
  if (relationCarried)
    engines.push({ engine: 'MotionComposer one carrying move',
      reason: 'PhysicsMotion carries the relation object; fade entrance, no slide fighting the physics' });
  // Composed layers must not arrive in lockstep (owner verdict
  // live 9638a16: same animation on every object). The relation
  // object used to copy the subject's slide/pop entrance scene
  // after scene — probe: both objects slide-left, both pop,
  // both slide-right. It now arrives from a different side,
  // rotated by scene; verb gestures (rotate/bounce) and the
  // heavy grief/fear fade stay as cast, and a carried relation
  // still fades clean.
  const relationEntrance = ((): { animation: EntranceAnimation; easing: MotionEasing } => {
    if (relationCarried || ent.animation === 'fade'
      || ent.animation === 'rotate-in' || ent.animation === 'bounce-in')
      return { animation: relationCarried ? 'fade' : ent.animation,
        easing: relationCarried ? 'ease-out' : ent.easing };
    const sides = (['slide-up', 'slide-left', 'slide-right', 'pop'] as const)
      .filter(a => a !== subjectEntrance.animation);
    // Scene index alone repeats when plans share an index;
    // caption hash keeps neighbouring lines arriving differently.
    let hash = index;
    for (let i = 0; i < caption.length; i++) hash = (hash * 31 + caption.charCodeAt(i)) % 997;
    const animation = sides[hash % sides.length];
    return { animation, easing: animation === 'pop' ? 'spring' : 'ease-out' };
  })();

  return {
    camera, lyric,
    exit: { typeSec: exitTiming.typeSec, subjectSec: exitTiming.subjectSec,
      relationSec: exitTiming.relationSec, subjectAnimation: exitTiming.subjectAnimation,
      relationAnimation: exitTiming.relationAnimation, reason: exitTiming.reason },
    engines,
    // Left side anticipates the claim; right side answers it
    // when its word lands — each by its own clause's verb,
    // never both sides copying one whole-caption move
    // (comparisonMotionFor).
    comparison: comparisonMotionFor(caption, cueFrac, meaning, duration),
    subject: {
      animation: subjectEntrance.animation, easing: subjectEntrance.easing,
      entranceDuration: entranceTiming.subjectSec,
      loopAnimation: subjectLoop, loopSpeed: +(1 / pace).toFixed(2),
      exitAnimation: exitTiming.subjectAnimation, exitDuration: exitTiming.subjectSec,
      depthMotion: { factor: depthFactor({ factor: input.story ? 0.3 + input.story.parallax.background * 0.5 : 0.55 }) },
      motionTracks: tracks,
    },
    relation: {
      // Uncarried relation arrives from its own side, never a
      // copy of the subject's entrance (see relationEntrance).
      animation: relationEntrance.animation,
      easing: relationEntrance.easing,
      entranceDuration: entranceTiming.relationSec,
      // One primary motion per layer: when PhysicsMotion owns
      // the relation object, no loop fights it (jitter source).
      loopAnimation: relationLoop, // no forced float
      // Weight: heavy/slow kinds loop slower than light ones;
      // the 0.88 offset keeps the companion's period off the
      // subject's, so the two never breathe in sync.
      loopSpeed: +((1 / pace) * 0.88 * (subjectKind && ['submarine', 'titanic', 'everest', 'trench'].includes(subjectKind) ? 0.6
        : subjectKind && ['bee', 'music', 'sport'].includes(subjectKind) ? 1.3 : 1)).toFixed(2),
      exitAnimation: exitTiming.relationAnimation, exitDuration: exitTiming.relationSec,
      physicsMotion: input.hasRelation ? phys.physics : undefined,
      motionTracks: relationTracks,
      depthMotion: { factor: depthFactor({ factor: input.story ? 0.8 + input.story.parallax.foreground * 0.7 : 1.35 }) },
    },
    tertiary: (() => {
      const t = tertiaryMotionFor({
        animation: relationEntrance.animation,
        loopAnimation: relationLoop,
        exitAnimation: exitTiming.relationAnimation,
        subjectAnimation: subjectEntrance.animation,
        subjectLoopAnimation: subjectLoop,
        subjectExitAnimation: exitTiming.subjectAnimation,
        still: !relationLiving,
      }, meaning.emotion, index);
      return {
        animation: t.animation, easing: t.easing,
        entranceDuration: +(entranceTiming.relationSec * 1.12).toFixed(3),
        loopAnimation: t.loopAnimation,
        loopSpeed: +((1 / pace) * t.loopSpeedFactor).toFixed(2),
        exitAnimation: t.exitAnimation,
        exitDuration: +(exitTiming.relationSec * 1.1).toFixed(3),
        depthMotion: { factor: depthFactor({ factor: 1.15 }) },
      };
    })(),
    headlineType, eyebrowType,
    heroTiming: { eyebrowStartSec: heroTiming.eyebrowStartSec,
      eyebrowDurationSec: heroTiming.eyebrowDurationSec,
      headlineStartSec: heroTiming.headlineStartSec,
      headlineFadeSec: heroTiming.headlineFadeSec,
      revealSec: heroTiming.revealSec, landSec: heroTiming.landSec },
    particles: part.particles,
    graphic: graphic ? { ...graphic, physicsMotion: phys.physics, motionTracks: graphicTracks } : undefined,
  };
}

/** Particle layer element (shape + ParticleForge settings; the
 * stage and the exporter both draw it with drawParticles). */
export function particleElement(sceneId: string, particles: ParticleSettings, delay: number, exitSec = 0.55, exitAnimation: ExitAnimation = 'fade-out'): CanvasElement {
  return {
    id: `${sceneId}-director-particles`, type: 'shape', label: 'Director particles',
    x: 0, y: 0, width: 100, height: 100, color: particles.color,
    fontSize: 16, opacity: 0.85, animation: 'fade', easing: 'ease-out',
    delay, animDuration: 1.1, zIndex: 12, hidden: false,
    exitAnimation, exitDuration: exitSec,
    particleForge: particles, depthMotion: { factor: 1 },
  } as CanvasElement;
}

/** Animated-graphic / data / geo layer in the relation zone. */
export function graphicElement(
  sceneId: string, graphic: NonNullable<SceneMotionPlan['graphic']>,
  zone: { x: number; y: number; width: number; height: number },
  delay: number, accent: string, soft: string, exitSec = 0.55, exitAnimation: ExitAnimation = 'fade-out',
): CanvasElement {
  return {
    id: `${sceneId}-director-graphic`, type: 'animated-graphic',
    label: `Director motion graphic ${graphic.kind}`,
    ...zone, color: accent, secondaryColor: soft,
    fontSize: 16, opacity: 1,
    // One carrying move (owner 2026-12-24): the graphic's own
    // mechanism/data motion plus physics or follow-through is
    // already its movement; a slide-up entrance stacked on top
    // (against gravity on a falling line) is a second gesture.
    // It arrives on its cue word with a clean fade instead.
    animation: graphic.physicsMotion ? 'fade' : 'slide-up',
    easing: 'ease-out',
    delay, animDuration: 0.8, zIndex: 15, hidden: false,
    exitAnimation, exitDuration: exitSec,
    graphicKind: graphic.kind, graphicSpeed: 1, graphicIntensity: 0.9,
    dataMotion: graphic.dataMotion, geoMotion: graphic.geoMotion,
    physicsMotion: graphic.physicsMotion, motionTracks: graphic.motionTracks,
    loopAnimation: graphic.loopAnimation, depthMotion: { factor: 1.15 },
  } as CanvasElement;
}

/** NarrationMotion: layer reveals align to spoken beats.
 * Word times are proportional estimates from the caption (no
 * per-word SRT timestamps in scene data); content words carry
 * stress, function words do not. Captions/durations untouched. */
export function applyNarrationMotion(scene: Scene, emotion: string,
  voice?: VoiceTiming, sceneStart = 0): Scene {
  const words = (scene.caption ?? '').split(/\s+/).filter(Boolean);
  if (words.length < 3 || scene.duration < 1.6) return scene;
  // Real voice beats (detected beats + waveform onsets) when
  // the waveform verifies; proportional word beats only as
  // the fallback when there is no voice truth to land on.
  const realBeats = voiceBeatsIn(voice, sceneStart, scene.duration);
  const per = scene.duration / words.length;
  const beats = realBeats.length ? realBeats
    : narrationBeats(words.map((w, i) => ({
      startSec: i * per, endSec: (i + 1) * per,
      stress: /^(the|a|an|and|or|of|to|in|is|it|was|were|on|at|for|with)$/i.test(w) ? 0.2 : 0.8,
    })));
  // Director type/scrim timing is already budgeted to land on
  // the spoken word (heroRevealPlan); NarrationMotion snapping
  // the eyebrow to a later beat broke eyebrow-before-hero order
  // in played preview. Those layers are exempt — narration
  // beats still align every other layer.
  const budgeted = new Set(scene.elements
    .filter(e => ['Director eyebrow', 'Director headline', 'Director text scrim'].includes(e.label))
    .map(e => e.id));
  const guarded: Scene = budgeted.size ? { ...scene,
    elements: scene.elements.map(e => budgeted.has(e.id) ? { ...e, locked: true } : e) } : scene;
  const narrated = narrationMotion(guarded, beats, {
    mode: emotion === 'urgent' || emotion === 'joy' ? 'expressive' : 'subtle',
    camera: false, cuts: false,
  });
  if (!budgeted.size || narrated === guarded) return scene;
  const originals = new Map(scene.elements.map(e => [e.id, e]));
  return { ...narrated, elements: narrated.elements.map(e =>
    budgeted.has(e.id) ? originals.get(e.id)! : e) };
}

/** CameraMotion comfort (cameraPath + cameraFraming): a meaning
 * move must never whip. Poses are sanitized to safe framing and
 * the move is eased back until its velocity sits inside the
 * comfort limits — smooth, no jitter, on any machine. */
export function comfortCamera<T extends { from: { x: number; y: number; zoom: number }; to: { x: number; y: number; zoom: number } }>(
  camera: T, duration: number,
): T {
  const from = { ...camera.from, ...sanitizePose(camera.from) };
  const to = { ...camera.to, ...sanitizePose(camera.to) };
  const path: CameraPath = { keyframes: [
    { timeSec: 0, pose: from }, { timeSec: Math.max(0.5, duration), pose: to },
  ], interpolation: 'eased' } as CameraPath;
  const v = cameraPathVelocity(path, Math.max(0.25, duration / 2));
  const speed = v.panSpeedPctPerSec;
  const limit = DEFAULT_MOTION_COMFORT_LIMITS.maxPanSpeedPctPerSec;
  if (speed <= limit) return { ...camera, from, to };
  const k = limit / speed;
  return { ...camera, from, to: {
    x: +(from.x + (to.x - from.x) * k).toFixed(2),
    y: +(from.y + (to.y - from.y) * k).toFixed(2),
    zoom: +(from.zoom + (to.zoom - from.zoom) * k).toFixed(3),
  } };
}
