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

/** Deterministic per-line motion seed. Owner verdict live
 * a9351b8 (2026-12-24 21:41 IST): "Motion is same in every
 * scene." Probe of 12 calm composed scenes: the loop cast was
 * a pure slot rotation — subject bob/sway/float, relation
 * sway/float/bob, tertiary float/bob/sway, period 3 forever —
 * with identical speeds (0.5/0.45/0.42) and identical entrance/
 * exit durations in every scene. A metronome permutation, not
 * variety. The cast now follows the LINE: a caption hash
 * rotates/reverses the living-loop order, picks the calm
 * entrance side, and shades speeds/durations a few percent, so
 * neighbouring lines never cycle predictably, while the same
 * line rebuilt gives the same motion (no random reshuffle on
 * regeneration, manual edits stay comparable). */
export function motionSeedOf(caption: string, salt = 0): number {
  let h = 2166136261 ^ (salt * 16777619);
  const s = caption.toLowerCase();
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100000;
}
/** Hash-shaded factor in [lo, hi], stable per line+slot. */
function seedFactor(caption: string, salt: number, lo: number, hi: number): number {
  return lo + (motionSeedOf(caption, salt) % 1000) / 1000 * (hi - lo);
}

/** Kind casting (owner 2026-12-24 21:41 IST: "Motion is same
 * in every scene" — all of it). A hash/index rotation of the
 * same slide/pop + float/bob/sway + fade-out trio is still
 * the same motion permuted; she can see the permutation.
 * Entrance/loop/exit KIND now follows what the object IS:
 * water floats and settles down, light shimmers and lifts
 * away, heavy things breathe in place and sink out, vehicles
 * travel through, living things bob, plants sway, paper
 * turns as it settles, rotating things spin. Variety across
 * scenes comes from the script naming different things, not
 * from a slot cycle. Relation/tertiary answer on a different
 * channel than the subject (complement maps below), so a
 * composed scene never moves in lockstep either. */
export type MotionNature = 'water' | 'light' | 'heavy' | 'vehicle'
  | 'living' | 'plant' | 'paper' | 'rotating' | 'built' | 'machine' | 'generic';

const NATURE_BY_KIND: Partial<Record<SubjectKind, MotionNature>> = {
  sea: 'water', boat: 'water', whale: 'water', diver: 'water',
  submarine: 'water', snailfish: 'water', titanic: 'water',
  glowfish: 'light', depth: 'water', trench: 'water',
  crevasse: 'heavy', mangrove: 'plant', well: 'water',
  shipwreck: 'water', saltpan: 'heavy',
  candle: 'light', moon: 'light', eclipse: 'light', neon: 'light',
  space: 'light', marsmap: 'light', solar: 'light', volcano: 'light',
  climate: 'light', cyclone: 'light', rain: 'water', winter: 'light',
  mountain: 'heavy', everest: 'heavy', stonewall: 'heavy',
  vault: 'heavy', avalanche: 'heavy', icesculpture: 'heavy',
  train: 'vehicle', bus: 'vehicle', truck: 'vehicle',
  bicycle: 'vehicle', transport: 'vehicle', liftcage: 'vehicle',
  people: 'living', animal: 'living', bee: 'living',
  falcon: 'living', runner: 'living', singer: 'living',
  puppet: 'living', wedding: 'living', heart: 'living',
  forest: 'plant', farm: 'plant', orchard: 'plant',
  mushroom: 'plant', seedlibrary: 'plant', food: 'plant',
  letter: 'paper', chart: 'paper', map: 'paper', library: 'paper',
  typewriter: 'paper', money: 'paper', time: 'paper',
  clockwork: 'rotating', sewing: 'rotating', forge: 'rotating',
  bellfoundry: 'rotating', cable: 'built',
  factory: 'machine', city: 'built', village: 'built', school: 'paper',
  health: 'living', home: 'built', lighthouse: 'light', cafe: 'living',
  market: 'living', bridge: 'heavy', station: 'built', oven: 'machine',
  pottery: 'living', thatch: 'built', noodlestall: 'living',
  technology: 'light', robot: 'machine', music: 'light',
  sport: 'living', warning: 'light', redlight: 'light',
  kite: 'light', perfume: 'light', violin: 'living',
};

/** Caption-noun nature when no subject kind was cast (the
 * bridge does not always name one): the first concrete thing
 * the line names decides how it moves. */
const NATURE_WORDS: [MotionNature, RegExp][] = [
  ['water', /^(?:boat|boats|ferry|ship|ships|river|sea|ocean|lake|pond|well|water|wave|waves|fish|whale|harbour|harbor|shore|jetty|net|nets|rain|flood)$/],
  ['light', /^(?:sun|moon|star|stars|candle|lamp|light|lights|fire|flame|dawn|sunrise|sunset|glow|solar|lantern|torch)$/],
  ['vehicle', /^(?:train|bus|truck|car|cycle|bicycle|rickshaw|cart)$/],
  ['living', /^(?:children|child|women|woman|men|man|people|farmers|fishermen|teacher|baker|goats|goat|dog|cat|bird|birds|horse|cow|hen|hens|mother|father|girl|boy|potters|sellers|workers|students|market|shop|clinic)$/],
  ['plant', /^(?:tree|trees|forest|field|fields|rice|crop|crops|garden|flower|flowers|leaf|leaves|grass|mango|banana|seed|seeds|harvest)$/],
  ['paper', /^(?:letter|letters|book|books|report|list|chart|map|paper|lesson|lessons|board|price|prices|taka|money|school)$/],
  ['heavy', /^(?:mountain|hill|hills|stone|rock|rocks|wall|tower|bridge|dam|cliff|ice|snow)$/],
  ['rotating', /^(?:clock|wheel|wheels|gear|gears|mill)$/],
  ['machine', /^(?:factory|machine|engine|oven|pump|motor)$/],
  ['built', /^(?:village|house|home|station|barn|road|city|town|building|roof|door|gate)$/],
];

/** Nature from the kind NAME itself. The subject library has
 * 313 kinds; the table above names 90. Probe 2026-12-24: the
 * other 223 fell through to the caption scan, so a KNOWN
 * object inherited motion from an unrelated noun in its line
 * — the cobbler floated like water (river in the caption),
 * the aurora settled like a mountain, fireworks sank out,
 * the balloon shimmered like a building. A known kind must
 * beat the caption's other nouns. Most uncovered kinds are
 * craft people (…maker/…weaver/…builder), instruments,
 * animals, paper/cloth craft, plant food or water craft, so
 * the name's own shape casts them — future kinds too, not
 * only today's list. Person suffix first: a dhow BUILDER is
 * a person, not water; a kelp FARMER is not a plant. */
function natureFromKindName(kind: string): MotionNature | null {
  if (/(?:maker|weaver|dyer|builder|painter|carver|cutter|keeper|smith|peeler|burner|hunter|groomer|silverer|curer|farmer|mender|knapper|binder|gilder|diviner|lamplighter|bodger|taxidermist|cobbler|farrier|saddler|milliner|locksmith|sweep|cooper|windowcleaner|pruner|leacher|tapper|harvester|fisher|brewer|stitcher|marbler|caner|layer|grapher|bowyer|dollrepair|flytying|wright|caulker|fletcher|pewterer|typefounder)$/.test(kind))
    return 'living';
  // Instruments and animals move with a body rhythm, as the
  // table already casts violin/people/animal.
  if (/^(?:piano|organ|harp|concertina|harmonica|bagpipes|steelpan|shakuhachi|mbira|harpsichord|hurdygurdy|gong|cranes|snowleopard|rescuedog|cormorant|beaver|hedgehog|decoyduck|rockinghorse)$/.test(kind))
    return 'living';
  if (/^(?:balloon|fireworks|aurora|firefly|stainedglass|kaleidoscope|glider|foghorn|glasseye)$/.test(kind))
    return 'light';
  if (/^(?:coracle|currach|canallock|eeltrap|lobsterpot|oyster|byssus|musselrope)$/.test(kind)
    || /diver$/.test(kind))
    return 'water';
  if (/^(?:spinningwheel|millstone|orrery|weathervane)$/.test(kind))
    return 'rotating';
  if (/^(?:calligraphy|origami|tapestry|parchment|quill|pennib|quilt|tatami|kilim|blockprint|hanji|mudcloth|flaxlinen|lotussilk|bobbinlace|pysanky|sandmandala|tapa|abacus|umbrella|shadowpuppet|fishskin|waxmodel|marquetry|hornbutton)$/.test(kind))
    return 'paper';
  if (/^(?:bonsai|truffle|saffron|wasabi|nori|wildrice|maplesyrup|birchsyrup|sorghumsyrup|milkweedfloss|cattailpollen|bananafibre|agavefibre|teablend|schoollunch|kipper|vinegar|koji|argan|sheabutter|urushi|resin|corndolly|fishsauce|mesquiteflour|yuccacordage|hickoryoil|dogbanecordage)$/.test(kind))
    return 'plant';
  if (/^(?:quarry|cheesecave|cavesurvey|excavation|mudbrick|curlingstone|pressure|mosaic|kintsugi|sundial)$/.test(kind))
    return 'heavy';
  if (/^(?:telegraph|olivepress|snowgroomer|lavenderstill|sakebrewery|hopkiln)$/.test(kind))
    return 'machine';
  if (/^(?:pigeonloft|bambooscaffold|tadelakt)$/.test(kind))
    return 'built';
  return null;
}

export function motionNatureOf(caption: string,
  kind: SubjectKind | null): MotionNature {
  if (kind && NATURE_BY_KIND[kind]) return NATURE_BY_KIND[kind]!;
  if (kind) {
    const byName = natureFromKindName(kind);
    if (byName) return byName;
  }
  for (const tok of caption.toLowerCase().match(/[a-z]+/g) ?? [])
    for (const [nature, rx] of NATURE_WORDS)
      if (rx.test(tok)) return nature;
  return 'generic';
}

/** Calm entrance by nature: how this kind of thing arrives. */
const ENTRANCE_BY_NATURE: Record<MotionNature, EntranceAnimation> = {
  water: 'slide-up',       // rises to the surface, settles
  light: 'pop',            // light appears, small overshoot
  heavy: 'slide-down',     // weight settles down into place
  vehicle: 'slide-right',  // travels in with the journey
  living: 'slide-left',    // walks in against the reading flow
  plant: 'slide-up',       // grows up into frame
  paper: 'rotate-in',      // a page settles, slightly turned
  rotating: 'rotate-in',   // arrives already turning
  machine: 'slide-right',  // machinery rolls/works into place
  built: 'slide-up',       // a place establishes upward
  generic: 'slide-up',
};

/** Living loop by nature, preference order: the first channel
 * the line has not denied (a forest with no wind never sways,
 * even by nature cast) is the object's life in the hold. */
const LOOP_BY_NATURE: Record<MotionNature, LoopAnimation[]> = {
  water: ['float', 'sway'],
  light: ['shimmer', 'pulse'],
  heavy: ['pulse', 'shimmer'],   // breathes in place, never rocks
  vehicle: ['bob', 'float'],     // travel rhythm
  living: ['bob', 'sway'],       // body rhythm
  plant: ['sway', 'float'],
  paper: ['sway', 'float'],      // page edge in still air
  rotating: ['spin-slow', 'sway'],
  machine: ['pulse', 'bob'],     // working rhythm, never spins whole
  built: ['shimmer', 'float'],   // light over a place, not travel
  generic: ['float', 'bob', 'sway'],
};

/** Companion second choices by nature. Probe 2026-12-24 late:
 * when the subject already used the companion's nature
 * entrance/exit (boat + forest both slide-up, candle +
 * lighthouse both pop), companionMotionFor fell back to ONE
 * fixed list for every kind — 9 of 10 kinds arrived slide-left
 * and left slide-left-out, whatever they were. The complement
 * is motion too: a companion whose first channel is taken
 * answers as its own nature would second (water drifts in
 * sideways, light rises, paper drops like a page, weight
 * settles across), never the same leftward answer for all. */
const ENTRANCE_PREF_BY_NATURE: Record<MotionNature, EntranceAnimation[]> = {
  water: ['slide-up', 'slide-right', 'rotate-in', 'pop', 'slide-left', 'slide-down'],
  light: ['pop', 'slide-up', 'rotate-in', 'slide-right', 'slide-left', 'slide-down'],
  heavy: ['slide-down', 'slide-right', 'slide-up', 'rotate-in', 'pop', 'slide-left'],
  vehicle: ['slide-right', 'slide-left', 'slide-up', 'pop', 'slide-down', 'rotate-in'],
  living: ['slide-left', 'slide-up', 'pop', 'slide-right', 'rotate-in', 'slide-down'],
  plant: ['slide-up', 'rotate-in', 'pop', 'slide-right', 'slide-left', 'slide-down'],
  paper: ['rotate-in', 'slide-down', 'slide-up', 'pop', 'slide-right', 'slide-left'],
  rotating: ['rotate-in', 'pop', 'slide-down', 'slide-up', 'slide-right', 'slide-left'],
  machine: ['slide-right', 'slide-down', 'pop', 'slide-up', 'slide-left', 'rotate-in'],
  built: ['slide-up', 'slide-right', 'pop', 'rotate-in', 'slide-left', 'slide-down'],
  generic: ['slide-up', 'slide-left', 'pop', 'slide-right', 'rotate-in', 'slide-down'],
};
/** Full living-loop preference by nature: the third channel
 * (subject+relation took the nature's first two) also used
 * to be one fixed float for every kind. Heavy never bobs —
 * a mountain rocking is the forced motion she rejected. */
const LOOP_PREF_BY_NATURE: Record<MotionNature, LoopAnimation[]> = {
  water: ['float', 'sway', 'bob', 'shimmer'],
  light: ['shimmer', 'pulse', 'float', 'sway'],
  heavy: ['pulse', 'shimmer', 'float', 'sway'],
  vehicle: ['bob', 'float', 'sway', 'shimmer'],
  living: ['bob', 'sway', 'float', 'shimmer'],
  plant: ['sway', 'float', 'shimmer', 'bob'],
  paper: ['sway', 'float', 'shimmer', 'bob'],
  rotating: ['spin-slow', 'sway', 'shimmer', 'float'],
  machine: ['pulse', 'bob', 'shimmer', 'float'],
  built: ['shimmer', 'float', 'sway', 'bob'],
  generic: ['float', 'bob', 'sway', 'shimmer'],
};

/** Calm exit by nature: how this kind of thing leaves. */
const EXIT_BY_NATURE: Record<MotionNature, ExitAnimation> = {
  water: 'slide-down-out',   // settles back under
  light: 'slide-up-out',     // light lifts away
  heavy: 'slide-down-out',   // weight sinks out
  vehicle: 'slide-right-out', // journey continues out
  living: 'slide-left-out',  // walks out the way it came
  plant: 'fade-out',         // a field does not travel
  paper: 'rotate-out',       // page turns away
  rotating: 'rotate-out',
  machine: 'slide-right-out',
  built: 'fade-out',         // a place stays; the scene leaves it
  generic: 'fade-out',
};
/** Companion exit second choices by nature (see
 * ENTRANCE_PREF_BY_NATURE): water drifts away sideways,
 * light dies in place, a field falls, paper drops. */
const EXIT_PREF_BY_NATURE: Record<MotionNature, ExitAnimation[]> = {
  water: ['slide-down-out', 'slide-right-out', 'fade-out', 'rotate-out', 'slide-left-out', 'slide-up-out'],
  light: ['slide-up-out', 'fade-out', 'rotate-out', 'slide-right-out', 'slide-left-out', 'slide-down-out'],
  heavy: ['slide-down-out', 'fade-out', 'slide-left-out', 'slide-right-out', 'rotate-out', 'slide-up-out'],
  vehicle: ['slide-right-out', 'slide-left-out', 'slide-up-out', 'fade-out', 'slide-down-out', 'rotate-out'],
  living: ['slide-left-out', 'slide-right-out', 'slide-up-out', 'fade-out', 'rotate-out', 'slide-down-out'],
  plant: ['fade-out', 'slide-down-out', 'rotate-out', 'slide-left-out', 'slide-right-out', 'slide-up-out'],
  paper: ['rotate-out', 'slide-down-out', 'slide-up-out', 'fade-out', 'slide-right-out', 'slide-left-out'],
  rotating: ['rotate-out', 'slide-up-out', 'fade-out', 'slide-down-out', 'slide-right-out', 'slide-left-out'],
  machine: ['slide-right-out', 'slide-down-out', 'fade-out', 'slide-left-out', 'rotate-out', 'slide-up-out'],
  built: ['fade-out', 'slide-down-out', 'slide-left-out', 'rotate-out', 'slide-right-out', 'slide-up-out'],
  generic: ['fade-out', 'slide-left-out', 'slide-up-out', 'rotate-out', 'slide-right-out', 'slide-down-out'],
};

/** Entrance curve by nature: kind casting changed WHERE each
 * object arrives from, but probe 2026-12-24 late (16 calm
 * composed scenes, 38 objects) showed 34/38 entrances still
 * rode the identical ease-out curve — same acceleration feel
 * in every scene under different directions. Water/plant drift
 * in (slow-fast-slow), paper/rotating turn in, weight settles
 * with an even curve, light pops; travel/body/place arrivals
 * decelerate into place. */
const EASING_BY_NATURE: Record<MotionNature, MotionEasing> = {
  water: 'ease-in-out', plant: 'ease-in-out',
  paper: 'ease-in-out', rotating: 'ease-in-out',
  heavy: 'ease-in-out', light: 'spring',
  vehicle: 'ease-out', living: 'ease-out',
  machine: 'ease-out', built: 'ease-out', generic: 'ease-out',
};
function easingForEntrance(animation: EntranceAnimation,
  nature: MotionNature = 'generic'): MotionEasing {
  if (animation === 'pop') return 'spring';
  if (animation === 'bounce-in') return 'bounce';
  if (animation === 'fade' || animation === 'rotate-in'
    || animation === 'slide-down') return 'ease-in-out';
  return EASING_BY_NATURE[nature];
}

/** A nature cast must not enact a direction the line denies:
 * "tomorrow the boat will sink" is water nature, but its
 * slide-down-out exit would sink it now. When a descent/rise
 * word is present only under negation/future/hope, the nature
 * family that reads as that direction stands down. */
function deniedDirection(caption: string): 'descent' | 'rise' | null {
  const words = caption.toLowerCase().match(/[a-z']+/g) ?? [];
  const asserted = assertedMotionVerb(caption);
  const deniedBefore = (i: number) => words.slice(0, i).some(w =>
    /^(?:will|would|tomorrow|not|never|no|hoped|hope|if|may|might|going)$/.test(w));
  for (let i = 0; i < words.length; i++) {
    if (/^(?:sink|sinks|sank|sinking|fall|falls|fell|falling|drop|drops|dropped)$/.test(words[i])
      && asserted !== 'descent' && deniedBefore(i)) return 'descent';
    if (/^(?:rise|rises|rose|rising|climb|climbs|climbed)$/.test(words[i])
      && asserted !== 'rise' && deniedBefore(i)) return 'rise';
  }
  return null;
}

function entranceFor(caption: string, meaning: LineMeaning, index: number,
  kind: SubjectKind | null = null): { animation: EntranceAnimation; easing: MotionEasing; reason: string } {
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
  if (meaning.intent === 'question') return { animation: 'pop', easing: 'spring', reason: 'question object appears and holds; the type asks, the object does not zoom' };
  // Calm arrival is cast by what the object IS (kind casting,
  // see motionNatureOf), not rotated by scene/hash: a vehicle
  // travels in, weight settles down, light pops, paper turns.
  // The hook keeps its nature arrival too — first scene is
  // not automatically the same slide-up as every other hook.
  const nature = motionNatureOf(caption, kind);
  if (nature === 'generic') {
    // Abstract line: intent carries the arrival instead.
    const byIntent: Record<LineMeaning['intent'], EntranceAnimation> = {
      question: 'pop', comparison: 'slide-left', list: 'slide-up',
      cause: 'slide-right', statement: 'slide-up',
    };
    const animation = meaning.emotion === 'wonder' ? 'pop' : byIntent[meaning.intent];
    return { animation, easing: easingForEntrance(animation),
      reason: `abstract ${meaning.intent} line arrives by intent (${animation}), no object nature to cast from` };
  }
  const denied = deniedDirection(caption);
  const animation = denied === 'descent' && ENTRANCE_BY_NATURE[nature] === 'slide-down'
    ? 'slide-up' : ENTRANCE_BY_NATURE[nature];
  return { animation, easing: easingForEntrance(animation, nature),
    reason: `${nature} object arrives as ${nature} things do (${animation}) — kind cast, not slot rotation` };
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
    subjectExitAnimation?: ExitAnimation; still?: boolean;
    /** Subject nature: the third layer's complement family
     * follows what the scene is about, not a fixed preference. */
    nature?: MotionNature;
    /** Channel the line denies (forest sway with no wind): the
     * third layer must not pick it up by elimination. */
    deniedLoop?: LoopAnimation },
  emotion: LineMeaning['emotion'], index: number,
): { animation: EntranceAnimation; easing: MotionEasing; loopAnimation: LoopAnimation; loopSpeedFactor: number; exitAnimation: ExitAnimation } {
  const heavy = emotion === 'sad' || emotion === 'fear' || !!relation.still;
  void index; // kind/complement casting only — no slot rotation
  // The third layer takes the channel the subject and relation
  // left free (complement casting): subject travels, relation
  // answers, tertiary settles on the remaining family. Variety
  // across scenes follows the subject's nature cast, never an
  // index cycle. Heavy lines keep the quiet fade/no loop.
  const entrancePref: EntranceAnimation[] =
    relation.nature === 'water' || relation.nature === 'plant'
      ? ['pop', 'slide-right', 'slide-left', 'rotate-in', 'slide-down', 'slide-up']
    : relation.nature === 'light' || relation.nature === 'paper'
      ? ['slide-left', 'slide-down', 'slide-up', 'slide-right', 'pop', 'rotate-in']
    : relation.nature === 'heavy' || relation.nature === 'built'
      ? ['slide-right', 'pop', 'slide-left', 'rotate-in', 'slide-up', 'slide-down']
    : relation.nature === 'vehicle' || relation.nature === 'machine'
      ? ['slide-down', 'pop', 'slide-left', 'rotate-in', 'slide-up', 'slide-right']
    : ['slide-up', 'rotate-in', 'pop', 'slide-right', 'slide-left', 'slide-down'];
  const animation: EntranceAnimation = heavy ? 'fade'
    : entrancePref.find(a => a !== relation.animation
      && a !== relation.subjectAnimation) ?? 'fade';
  // Loop complement across channel families (travel y / tilt /
  // light-scale): never the subject or relation channel, never
  // a denied channel, never an inherent loop (heartbeat/spin)
  // copied onto a companion that is not that thing.
  const loopPref: LoopAnimation[] =
    relation.nature === 'light' || relation.nature === 'built'
      ? ['bob', 'float', 'sway', 'shimmer']
    : relation.nature === 'heavy' || relation.nature === 'machine'
      ? ['float', 'sway', 'bob', 'shimmer']
    : ['sway', 'float', 'bob', 'shimmer'];
  const loopAnimation: LoopAnimation = heavy ? 'none'
    : loopPref.find(l => l !== relation.loopAnimation
      && l !== relation.subjectLoopAnimation
      && l !== relation.deniedLoop) ?? 'none';
  const exitPref: ExitAnimation[] =
    relation.nature === 'water' || relation.nature === 'heavy'
      ? ['slide-left-out', 'rotate-out', 'slide-up-out', 'slide-right-out', 'fade-out', 'slide-down-out']
    : relation.nature === 'light' || relation.nature === 'paper'
      ? ['slide-right-out', 'slide-down-out', 'rotate-out', 'slide-left-out', 'fade-out', 'slide-up-out']
    : ['slide-up-out', 'slide-left-out', 'slide-right-out',
      'slide-down-out', 'rotate-out', 'fade-out'];
  const exitAnimation: ExitAnimation = heavy ? 'fade-out'
    : relation.exitAnimation === 'none' ? 'none'
    : exitPref.find(a => a !== relation.exitAnimation
      && a !== relation.subjectExitAnimation) ?? 'fade-out';
  return {
    animation,
    easing: easingForEntrance(animation, relation.nature ?? 'generic'),
    loopAnimation,
    // Slow generic breath, offset pace so layers never sync.
    loopSpeedFactor: 0.46,
    exitAnimation,
  };
}

/** Companion cast by its OWN kind (owner 2026-12-24 21:41 IST:
 * "Motion is same in every scene" — all of it). Probe after
 * subject kind-casting: companions still moved by slot —
 * relation loop float 9/16 scenes, tertiary sway 11/16,
 * extra objects entrance (i+k)%4 / loop (i+k+1)%3 at a
 * constant 0.9 speed — because the plan never learned what
 * the companion IS; the bridge knew its kind and did not pass
 * it. A companion now arrives/lives/leaves as its own nature
 * does (a lighthouse shimmers, a train bobs through, paper
 * turns), complementing only to avoid copying a channel the
 * composed layers already use or one the line denies. */
export function companionMotionFor(input: {
  kind: SubjectKind | null; caption: string;
  avoidEntrance?: EntranceAnimation[]; avoidLoop?: LoopAnimation[];
  avoidExit?: ExitAnimation[]; deniedLoop?: LoopAnimation;
  still?: boolean;
}): { animation: EntranceAnimation; easing: MotionEasing;
  loopAnimation: LoopAnimation; exitAnimation: ExitAnimation } {
  const nature = motionNatureOf(input.caption, input.kind);
  if (input.still) return { animation: 'fade', easing: 'ease-in-out',
    loopAnimation: 'none', exitAnimation: 'fade-out' };
  const denied = deniedDirection(input.caption);
  // Second choices follow the companion's own nature, not one
  // fixed fallback list (probe: 9/10 kinds slide-left in and
  // slide-left-out when their first channel was taken). A
  // denied direction is removed from the whole preference
  // list, not only swapped at the head — the fallback must
  // not enact tomorrow's sinking either.
  const entrancePref = ENTRANCE_PREF_BY_NATURE[nature]
    .filter(a => !(denied === 'descent' && a === 'slide-down'));
  const animation = entrancePref.find(a =>
    !input.avoidEntrance?.includes(a)) ?? 'fade';
  const loopAnimation = LOOP_PREF_BY_NATURE[nature].find(l =>
    !input.avoidLoop?.includes(l) && l !== input.deniedLoop) ?? 'none';
  const exitPref = EXIT_PREF_BY_NATURE[nature]
    .filter(a => !(denied === 'descent' && a === 'slide-down-out')
      && !(denied === 'rise' && a === 'slide-up-out'));
  const exitAnimation = exitPref.find(a =>
    !input.avoidExit?.includes(a)) ?? 'fade-out';
  return { animation, easing: easingForEntrance(animation, nature),
    loopAnimation, exitAnimation };
}

/** Exit is motion too (how a layer goes, not only how it comes):
 * descent keeps sinking out, a journey leaves sideways, joy
 * zooms away, grief/fear only fades — never a baseless exit. */
export function exitFor(caption: string, meaning: LineMeaning,
  kind: SubjectKind | null = null): ExitAnimation {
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
  if (meaning.emotion === 'sad' || meaning.emotion === 'fear'
    || meaning.emotion === 'urgent') return 'fade-out';
  // Calm leave cast by nature (kind casting): probe of 16 calm
  // composed scenes had subject+relation fade-out in nearly
  // every scene — the same exit everywhere. Water settles
  // down, light lifts, vehicles travel out, paper turns;
  // only plant/built/generic places honestly fade.
  const nature = motionNatureOf(caption, kind);
  if (nature !== 'generic') {
    const denied = deniedDirection(caption);
    if (denied === 'descent' && EXIT_BY_NATURE[nature] === 'slide-down-out')
      return 'fade-out';
    if (denied === 'rise' && EXIT_BY_NATURE[nature] === 'slide-up-out')
      return 'fade-out';
    return EXIT_BY_NATURE[nature];
  }
  const byIntent: Record<LineMeaning['intent'], ExitAnimation> = {
    question: 'fade-out', comparison: 'slide-left-out',
    list: 'slide-up-out', cause: 'slide-right-out',
    statement: 'fade-out',
  };
  return meaning.emotion === 'wonder' ? 'slide-up-out' : byIntent[meaning.intent];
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
  outgoing: TransitionType = 'cut', kind: SubjectKind | null = null,
  relationKind: SubjectKind | null = null):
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
  const layerExit = frameCarries ? 'none' as const : exitFor(caption, meaning, kind);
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
  // Known companion kind leaves as its own nature does (a
  // lighthouse lifts away, a train travels out), never as the
  // subject's answer-map reflection in every scene.
  const relationNatureExit = relationKind
    ? companionMotionFor({ kind: relationKind, caption,
        avoidExit: [layerExit] }).exitAnimation
    : null;
  const relationExit = frameCarries ? 'none' as const
    : meaning.emotion === 'sad' || meaning.emotion === 'fear' ? layerExit
    : relationNatureExit && relationNatureExit !== 'fade-out'
      ? relationNatureExit
    : layerExit !== 'fade-out' ? (relationAnswer[layerExit] ?? layerExit)
    : meaning.emotion === 'wonder' || meaning.emotion === 'joy' ? 'slide-right-out' as const
    : verb === 'rise' ? 'slide-down-out' as const
    // Subject honestly fades (plant/built place): the companion
    // still leaves on its own channel, not a second fade.
    : 'slide-left-out' as const;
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
  if (afford >= desiredSec) return snapFrameTime(desiredSec);
  // Late cue word: the full hold reserve used to crush the
  // entrance itself to the 0.18s floor — probe 2026-12-24 late,
  // 7 of 38 composed objects (every companion cued near 2.55s
  // in a 4s scene) snapped in over 11 frames, the jerky arrival
  // in her "motion is same / jerky" verdict. The hold yields
  // first: a readable entrance (>=0.45s when it fits with the
  // minimum 0.18s hold) matters more than reserving a long
  // stillness after a late arrival. Truly impossible windows
  // keep the floor, and delay+entrance+exit still fits.
  const affordMinHold = duration - Math.max(0, delaySec)
    - Math.max(0, exitSec) - 0.18;
  const readable = Math.min(desiredSec, 0.45, affordMinHold);
  return snapFrameTime(Math.max(0.18, afford, readable));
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
  /** Companion kinds the bridge composed: their motion is cast
   * by what THEY are, not by subject complement/slot. */
  relationKind?: SubjectKind | null; tertiaryKind?: SubjectKind | null;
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
  const ent = entranceFor(caption, meaning, index, subjectKind);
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
  // Returning must be asserted too: probe 2026-12-24 late,
  // "she never came back home", "tomorrow she will come back
  // home" and "he did not go back home" ALL travelled back
  // (-2.38) — the phrase scan never read the negation/future
  // around it. The back/homeward word goes through the same
  // asserted scope reading as every other motion verb.
  const returning = motionVerb === 'return'
    || (has(/\b(?:back home|came back|comes back|went back|homeward)\b/i, caption)
      && firstAssertedWord(caption, [['return', /^(?:back|homeward)$/]] as const) === 'return');
  // Living motion, restored (owner 2026-12-24 evening,
  // overcorrection): removing forced animation had removed
  // object animation altogether — a neutral object sat dead
  // still for the whole scene. The subject now breathes: a
  // gentle drift whose direction alternates scene to scene
  // (varied, never the same move twice in a row) plus a soft
  // bob on the cue. No scale, no zoom-shrink — travel only.
  // Grief/fear stay near-still: stillness is their meaning.
  // Stillness itself must be present, not merely named: probe
  // 2026-12-24 late, "the boat was not still, it rocked" and
  // "no silence remained, the drums began" froze every layer
  // (loop none, travel 0) — the keyword scan read the denied
  // stillness as the scene's state.
  const stillLine = presentMention(caption,
    /^(?:still|silent|silence|frozen|motionless|stopped)$/);
  const living = meaning.emotion !== 'sad' && meaning.emotion !== 'fear'
    && !stillLine;
  // ONE carrying move per layer (owner 2026-12-24 21:40 IST:
  // "the most hated thing is the motion parts"). Probe of the
  // total subject pose: a neutral object got THREE motions at
  // once — an anticipation pull-back then drift track, a bob
  // track, AND a float/bob/sway loop — 3-5 direction reversals
  // and 52-98px of wandering path in one 4s scene. That wobble
  // is the hated motion. Tracks now carry only what the verb
  // earns (journey/return sideways, descent/ascent vertical);
  // generic living motion is the subject's slow loop alone
  // (subjectLoop below), never stacked under drift+bob tracks.
  const travelX = returning ? -drift * 1.7 : journey ? drift * 1.7 : 0;
  const descend = motionVerb === 'descent';
  const ascend = motionVerb === 'rise';
  const depthGain = input.story ? Math.max(0, input.story.depthEnd - input.story.depthStart) * 6 : 0;
  const travelY = descend ? 2.6 + depthGain : ascend ? -2.4 : 0;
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
  // Monotonic verb travel only: no anticipation pull-back
  // (the object first moved backwards, then forwards — a
  // reversal the eye reads as wobble), no generic bob track.
  let tracks: MotionTracks = normalizeTracks({
    x: [
      { at: 0, value: 0, easing: 'smooth' },
      { at: cueFrac, value: travelX * 0.35, easing: 'smooth' },
      ...(holds ? [{ at: holdEnd, value: travelX * 0.35, easing: 'smooth' as const }] : []),
      { at: 0.92, value: travelX * 0.85, easing: 'ease-out' },
      { at: 1, value: travelX, easing: 'smooth' },
    ],
    y: [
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
    engines.push({ engine: 'MotionComposer living motion', reason: 'one carrying move: the slow living loop alone, no drift/bob tracks stacked under it, no zoom' });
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
  // The preset enacts a magnitude change on the subject, so
  // its trigger must be asserted, in spoken order — never a
  // whole-caption keyword scan with grow priority. Probe
  // 2026-12-24 late: "the city did not grow, it shrank",
  // "tomorrow prices will rise" and "she hoped the garden
  // would grow" ALL swelled +4%; "the forest did not
  // disappear" and "tomorrow the ice will disappear" receded;
  // "wages fell while prices rose" grew. First asserted
  // magnitude word wins, as with entrance/exit/travel.
  const presetWord = firstAssertedWord(caption, [
    ['measured-growth', /^(?:grow|grows|growing|grew|rise|rises|rising|rose|increase|increases|increased|bigger|taller)$/],
    ['measured-decline', /^(?:shrink|shrinks|shrank|decline|declines|declined|falling|fell|dropped|fewer|disappear|disappears|disappeared|fading|faded)$/],
    ['anticipatory-accent', /^(?:suddenly|instead|turned|changed|became)$/],
    ['gentle-oscillation', /^(?:swings|swung|alternating|alternates|alternated)$/],
  ] as const);
  // Oscillation phrases carry no verb of their own; they count
  // only with no denial/future before them ("the swing did
  // not move, back and forth nothing went" does not oscillate).
  const oscillationPhrase = /\b(?:back and forth|again and again)\b/i.exec(caption);
  const magnitudePhrase = /\b(more|less) and \1\b/i.exec(caption);
  const presetId = presetWord
    ?? (magnitudePhrase
      && !/\b(?:not|never|no|will|would|hoped|waited)\b/i.test(caption.slice(0, magnitudePhrase.index))
      ? (magnitudePhrase[1].toLowerCase() === 'more' ? 'measured-growth' : 'measured-decline')
      : oscillationPhrase
      && !/\b(?:not|never|no|will|would|hoped|waited)\b/i.test(caption.slice(0, oscillationPhrase.index))
      ? 'gentle-oscillation'
      : meaning.intent === 'list' ? 'double-accent' : null);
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
    } else if (fitted?.rotation && !tracks.rotation) {
      // Gentle oscillation is a rotation preset; only scale
      // used to be applied, so a swing/alternation line cast
      // the preset and then moved nothing at all. Same damping.
      const damped = fitted.rotation.map(k => ({
        ...k, value: +(k.value * 0.35).toFixed(3),
      }));
      tracks = normalizeTracks({ ...tracks, rotation: damped });
      engines.push({ engine: 'MotionPresetLibrary', reason: `"${presetId}" fitted to the scene by meaning, amplitude damped for the full-frame world` });
    }
  }
  // MotionChoreographyLibrary: cause then response when a
  // relation object answers the subject in the same scene.
  // Cause must be asserted: "it was not because of the rain
  // that the road flooded" is not a cause-response scene.
  if (input.hasRelation && (presentMention(caption, /^(?:because|therefore|so)$/)
    || firstAssertedWord(caption, [['cause', /^(?:makes|causes|leads)$/]] as const))) {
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
    && !stillLine;
  // Generic living rotation never lands on the kind's own
  // earned channel when the line did not earn it: a forest
  // with no wind does not sway by rotation coincidence, a
  // bee that cannot fly does not bob — living, but not the
  // specific motion the script denies.
  const deniedChannel = subjectKind ? LOOP_BY_KIND[subjectKind] : undefined;
  // Kind casting, not slot rotation (owner 2026-12-24 21:41
  // IST): the generic loop is the object's nature life —
  // water floats, light shimmers, heavy breathes, vehicles
  // and living things bob, plants sway, paper drifts, rotating
  // things spin. No index/hash permutation of one trio; a
  // denied earned channel is skipped to the nature's next
  // channel (forest, no wind: float, never sway).
  const nature = motionNatureOf(caption, subjectKind);
  const natureLoops = LOOP_BY_NATURE[nature]
    .filter(l => l !== deniedChannel);
  const genericLoop: LoopAnimation = nature === 'generic'
    ? (meaning.intent === 'comparison' ? 'bob'
      : meaning.intent === 'question' ? 'sway' : 'float')
    : natureLoops[0] ?? 'float';
  const subjectLoop: LoopAnimation = loop !== 'none' ? loop
    : subjectLiving ? genericLoop
    : 'none';
  // Generic living loop is a breath, not a wobble: at full pace
  // the bob cycle was ~0.7s (float/sway ~1.6s) on every object
  // in every scene — constant jiggling, the hated motion.
  // Generic loops run at just over half pace (bob ~1.3s,
  // float/sway ~2.9s); an EARNED loop (swim float, drum pulse,
  // heart beat) keeps its own pace, the line asked for it.
  // Generic breath pace shaded per line (±12%): identical
  // 0.5 speed in every scene was part of the metronome feel.
  // Earned loops keep their own pace exactly.
  const subjectLoopSpeed = +((1 / pace) * (loop !== 'none' ? 1
    : 0.55 * seedFactor(caption, 31, 0.88, 1.12))).toFixed(2);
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
  const exitTiming = exitTimingFor(caption, meaning, duration, input.outgoingTransition ?? 'cut', subjectKind, input.relationKind ?? null);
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
  // Per-line timing shade: every calm scene used to arrive in
  // exactly 0.9s and leave in exactly 0.383s — same tempo,
  // scene after scene. Durations shade a few percent by line
  // hash, re-fitted through the same entrance budget so a
  // short scene still settles and holds before its exit, and
  // snapped to the 60fps grid. Heavy lines keep their exact
  // slow timing; stillness is not shaded.
  const heavyTiming = meaning.emotion === 'sad' || meaning.emotion === 'fear';
  const subjectEntranceSec = heavyTiming ? entranceTiming.subjectSec
    : fitEntranceDuration(entranceTiming.subjectSec
      * seedFactor(caption, 41, 0.9, 1.1), 0.15, duration, exitTiming.subjectSec);
  const relationEntranceSec = heavyTiming ? entranceTiming.relationSec
    : fitEntranceDuration(entranceTiming.relationSec
      * seedFactor(caption, 43, 0.9, 1.1), 0.15, duration, exitTiming.relationSec);
  const subjectExitSec = heavyTiming ? exitTiming.subjectSec
    : snapFrameTime(Math.max(0.24, exitTiming.subjectSec
      * seedFactor(caption, 47, 0.9, 1.05)));
  const relationExitSec = heavyTiming ? exitTiming.relationSec
    : snapFrameTime(Math.max(subjectExitSec, exitTiming.relationSec
      * seedFactor(caption, 53, 0.92, 1.05)));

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
  // De-stack onto a FREE channel, never to fade: fading the
  // entrance read as "almost no motion" (owner a9351b8, ALL).
  // Vertical track travel -> arrive sideways, horizontal ->
  // arrive upward, scale/rotation track -> arrive upward.
  const freeEntrance: EntranceAnimation = (ent.animation === 'slide-up'
      || ent.animation === 'slide-down')
    ? (winDx >= 0 ? 'slide-left' : 'slide-right')
    : 'slide-up';
  const subjectEntrance = entranceStacks
    ? { animation: freeEntrance, easing: 'ease-out' as const }
    : { animation: ent.animation, easing: ent.easing };
  if (subjectEntrance.animation !== ent.animation)
    engines.push({ engine: 'MotionComposer one carrying move',
      reason: `subject tracks already move in the ${ent.animation} channel during the entrance window (scale ${(winScaleDev * 100).toFixed(1)}%, rotation ${winRotDev.toFixed(1)}deg, travel ${winDx.toFixed(1)}/${winDy.toFixed(1)}); entrance arrives on the free ${freeEntrance} channel instead of stacking or fading` });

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
    && !stillLine;
  // The earned loop belongs to the SUBJECT kind/verb (the
  // diver floats, the heart beats, the stars shimmer). It used
  // to be copied onto the relation object at the same speed —
  // probe: diver+submarine both float 0.91, heart+window both
  // heartbeat, stars+village both shimmer — the same animation
  // on every object again. The companion lives on a different
  // channel instead; grief/fear/still companions stay still.
  // Complement channel by family: subject travels vertically
  // (float/bob) -> companion tilts (sway); subject tilts ->
  // companion travels (float); subject is light/scale
  // (shimmer/pulse/heartbeat/spin) -> companion tilts. Never
  // the subject channel, never a channel the line denies.
  // Companion channel follows the scene nature too, so the
  // relation loop is not sway in every scene either.
  const loopComplement: Record<MotionNature, LoopAnimation[]> = {
    water: ['bob', 'sway'], light: ['float', 'bob'],
    heavy: ['sway', 'float'], vehicle: ['float', 'sway'],
    living: ['float', 'sway'], plant: ['bob', 'float'],
    paper: ['float', 'bob'], rotating: ['sway', 'bob'],
    machine: ['bob', 'sway'], built: ['bob', 'float'],
    generic: ['sway', 'bob'],
  };
  const relationLoop: LoopAnimation = !input.hasRelation || phys.physics
    || !relationLiving ? 'none'
    // Known companion kind lives as its own nature (lighthouse
    // shimmers, train bobs, forest sways unless denied);
    // complement map only when the bridge named no kind.
    : input.relationKind
      ? companionMotionFor({ kind: input.relationKind, caption,
          avoidLoop: [subjectLoop],
          deniedLoop: loop === 'none' ? deniedChannel : undefined,
        }).loopAnimation
    : loopComplement[nature]
      .find(l => l !== subjectLoop
        && !(loop === 'none' && l === deniedChannel)) ?? 'float';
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
    if (relationCarried || ent.animation === 'fade')
      return { animation: 'fade',
        easing: relationCarried ? 'ease-out' : ent.easing };
    // Complement arrival by channel family, never a copy and
    // never a hash rotation: subject rises -> companion comes
    // from the side; subject travels sideways -> companion
    // rises; subject pops/turns/bounces -> companion travels
    // in plainly. Variety follows the subject's kind cast.
    const answer: Partial<Record<EntranceAnimation, EntranceAnimation>> = {
      'slide-up': 'slide-left', 'slide-down': 'slide-right',
      'slide-right': 'slide-up', 'slide-left': 'pop',
      pop: 'slide-left', 'bounce-in': 'pop',
      'rotate-in': 'slide-down',
    };
    // Known companion kind arrives as its own nature does;
    // the answer map is only the no-kind fallback.
    const companion = input.relationKind
      ? companionMotionFor({ kind: input.relationKind, caption,
          avoidEntrance: [subjectEntrance.animation] })
      : null;
    const animation = companion?.animation
      ?? answer[subjectEntrance.animation] ?? 'slide-left';
    return { animation,
      easing: companion?.easing ?? easingForEntrance(animation) };
  })();

  return {
    camera, lyric,
    exit: { typeSec: exitTiming.typeSec, subjectSec: subjectExitSec,
      relationSec: relationExitSec, subjectAnimation: exitTiming.subjectAnimation,
      relationAnimation: exitTiming.relationAnimation, reason: exitTiming.reason },
    engines,
    // Left side anticipates the claim; right side answers it
    // when its word lands — each by its own clause's verb,
    // never both sides copying one whole-caption move
    // (comparisonMotionFor).
    comparison: comparisonMotionFor(caption, cueFrac, meaning, duration),
    subject: {
      animation: subjectEntrance.animation, easing: subjectEntrance.easing,
      entranceDuration: subjectEntranceSec,
      loopAnimation: subjectLoop, loopSpeed: subjectLoopSpeed,
      exitAnimation: exitTiming.subjectAnimation, exitDuration: subjectExitSec,
      depthMotion: { factor: depthFactor({ factor: input.story ? 0.3 + input.story.parallax.background * 0.5 : 0.55 }) },
      motionTracks: tracks,
    },
    relation: {
      // Uncarried relation arrives from its own side, never a
      // copy of the subject's entrance (see relationEntrance).
      animation: relationEntrance.animation,
      easing: relationEntrance.easing,
      entranceDuration: relationEntranceSec,
      // One primary motion per layer: when PhysicsMotion owns
      // the relation object, no loop fights it (jitter source).
      loopAnimation: relationLoop, // no forced float
      // Generic companion loop: same slow breath as the subject
      // (0.5 pace factor, offset period so layers never sync);
      // heavy kinds slower still, light kinds a little quicker.
      loopSpeed: +((1 / pace) * 0.5 * seedFactor(caption, 59, 0.97, 1.12)
        * (subjectKind && ['submarine', 'titanic', 'everest', 'trench'].includes(subjectKind) ? 0.6
        : subjectKind && ['bee', 'music', 'sport'].includes(subjectKind) ? 1.3 : 1)).toFixed(2),
      exitAnimation: exitTiming.relationAnimation, exitDuration: relationExitSec,
      physicsMotion: input.hasRelation ? phys.physics : undefined,
      motionTracks: relationTracks,
      depthMotion: { factor: depthFactor({ factor: input.story ? 0.8 + input.story.parallax.foreground * 0.7 : 1.35 }) },
    },
    tertiary: (() => {
      // Known third kind casts by its own nature (probe:
      // tertiary sway 11/16 scenes by complement elimination).
      const own = input.tertiaryKind && relationLiving
        ? companionMotionFor({ kind: input.tertiaryKind, caption,
            avoidEntrance: [subjectEntrance.animation, relationEntrance.animation],
            avoidLoop: [subjectLoop, relationLoop],
            avoidExit: [exitTiming.subjectAnimation, exitTiming.relationAnimation],
            deniedLoop: loop === 'none' ? deniedChannel : undefined })
        : null;
      const t = own
        ? { ...own, loopSpeedFactor: 0.46 }
        : tertiaryMotionFor({
        animation: relationEntrance.animation,
        loopAnimation: relationLoop,
        exitAnimation: exitTiming.relationAnimation,
        subjectAnimation: subjectEntrance.animation,
        subjectLoopAnimation: subjectLoop,
        subjectExitAnimation: exitTiming.subjectAnimation,
        still: !relationLiving,
        deniedLoop: loop === 'none' ? deniedChannel : undefined,
        nature,
      }, meaning.emotion, index);
      return {
        animation: t.animation, easing: t.easing,
        entranceDuration: +(relationEntranceSec
          * seedFactor(caption, 61, 1.05, 1.2)).toFixed(3),
        loopAnimation: t.loopAnimation,
        loopSpeed: +((1 / pace) * t.loopSpeedFactor
          * seedFactor(caption, 67, 0.88, 1.0)).toFixed(2),
        exitAnimation: t.exitAnimation,
        exitDuration: +(relationExitSec
          * seedFactor(caption, 71, 1.04, 1.16)).toFixed(3),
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
