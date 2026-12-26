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
  /** PulseCut internal operation trace, not separate engine calls. */
  operations:{owner:'pulsecut';capability:string;reason:string}[];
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
    /** Arrival/leave windows before the relation object's own
     * clause intensity shaded them: tertiary/extra layers
     * scale from these, so a calm relation clause never slows
     * a neighbour whose own clause says otherwise. */
    entranceBaseDuration: number; exitBaseDuration: number;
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
  /** Stillness scoped to its owner (see stillnessScope).
   * `scene` (grief/fear or scene-wide stillness) is the only
   * scope that may freeze companion/extra/compiled layers;
   * a stopped subject alone must not. */
  stillness: { subject: boolean; relation: boolean; scene: boolean };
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
  | 'leave' | 'rise' | 'open' | 'return' | 'orbit';
const MOTION_VERBS: [MotionVerbFamily, RegExp][] = [
  ['descent', /^(?:fall|falls|fell|falling|drop|drops|dropped|sink|sinks|sank|sinking|descend|descends|descended|crash|crashed|collapse|collapsed|plunge|plunges|plunged|plunging|dive|dives|dived|dove|plummet|plummets|plummeted|tumble|tumbles|tumbled)$/],
  ['bounce', /^(?:bounce|bounces|bounced|jump|jumps|jumped|hop|hops|hopped|leap|leaps|leapt|spring|springs|sprang|vault|vaults|vaulted|vaulting)$/],
  ['turn', /^(?:turn|turns|turned|spin|spins|spun|rotate|rotates|rotated|twist|twisted|swing|swings|swung|changed|became)$/],
  // Speed verbs are journeys too. Probe 2026-12-25: rushed,
  // strolled, crawled, sped, drifted and raced across all
  // cast NO travel track at all (x/y stayed 0, entrance/exit
  // fell back to nature) while walked/ran travelled — the
  // commonest everyday movement words were invisible to the
  // cast. Inflected forms mostly, so noun spellings ("the
  // race", "rush hour", "a stroll") do not enact a journey.
  ['travel', /^(?:journey|travel|travels|travelled|traveled|cross|crosses|crossed|arrive|arrives|arrived|enter|enters|entered|come|comes|came|went|headed|approach|approaches|approached|carries|carried|ran|run|runs|walk|walks|walked|ride|rides|rode|drive|drives|drove|flow|flows|flowed|march|marched|sail|sails|sailed|reached|rushed|rushes|hurried|hurries|dashed|dashes|strolled|strolls|wandered|wanders|raced|races|sped|crawled|crawls|crept|glided|glides|drifted|drifts|floated|swam|swims|cycled|pedalled|pedaled|migrated|migrates|fled|flees|galloped|sprinted|jogged|strode|ambled|trudged|limped|inched)$/],
  ['leave', /^(?:leave|leaves|left|depart|departs|departed|gone|disappear|disappears|disappeared|vanish|vanishes|vanished)$/],
  ['rise', /^(?:rise|rises|rising|rose|climb|climbs|climbed|grow|grows|grew|lift|lifts|lifted|soar|soars|soared|fly|flies|flew|launch|launches|launched|build|builds|built|surge|surges|surged)$/],
  ['open', /^(?:open|opens|opened|reveal|reveals|revealed|unlock|unlocked|unfold|unfolded|bloom|blooms|bloomed)$/],
  ['return', /^(?:return|returns|returned|retreat|retreats|retreated)$/],
  // Arc/orbit verbs. Probe 2026-12-25: "the boat circled the
  // island", "birds circled above the field", "the dancer
  // twirled across the stage" and "smoke spiralled up" cast
  // NO verb at all (x/y 0, nature fallback entrance/exit),
  // while walked-around travelled in a straight line and
  // jumped-over bounced in place. Curved motion is its own
  // family; assertedArc below shapes the curve.
  ['orbit', /^(?:circle|circles|circled|circling|orbit|orbits|orbited|orbiting|twirl|twirls|twirled|twirling|spiral|spirals|spiralled|spiraled|spiralling|spiraling|whirl|whirls|whirled|whirling|swirl|swirls|swirled|swirling|revolve|revolves|revolved|revolving)$/],
];
/** First word of any given family that the line actually
 * asserts, in spoken order — the shared scope reading behind
 * entrance/exit/travel, PhysicsMotion casting and the
 * follow-through answer. A negated, future, hoped-for,
 * purpose-infinitive, stopped or state-adjective word does
 * not enact; a later clause does not override the main one. */
function firstAssertedWord<T extends string>(
  caption: string, families: readonly (readonly [T, RegExp])[],
  phraseAt?: (words: string[], i: number) => T | null,
  skipAt?: (words: string[], i: number) => boolean,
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
      if (skipAt?.(words, i)) continue;
      const family = phraseAt?.(words, i)
        ?? families.find(([, rx]) => rx.test(w))?.[0];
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

/** Passage object that is not a place to pass: "passed over
 * the detail", "went through her notes", "prices climbed
 * over the winter" are idiom/metaphor, not a shaped path. */
const ABSTRACT_PASSAGE_OBJECT =
  /^(?:detail|details|question|questions|problem|problems|papers|notes|documents|list|book|chapter|winter|summer|spring|autumn|fall|year|years|month|months|week|weeks|time|exam|test|silence)$/;
function passageObject(words: string[], i: number): string {
  const p2 = words[i + 2] ?? '';
  return /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
    ? (words[i + 3] ?? '') : p2;
}

/** Ground travel the line asserts. Probe 2026-12-25: the
 * whole everyday ground class cast NOTHING — "the ball
 * rolled across the yard", "the dog followed the
 * children", "the cat chased the mouse", "she pushed the
 * cart", "he pulled the rope", "she dragged the sack",
 * "he hauled the net" all verb null at x/y 0 on a nature
 * fallback, and "the barrel rolled down the lane" only
 * sank straight down with no rolling travel or turn.
 * Ground travel is one carrying move with its own shape
 * (planSceneMotion): a roll turns as it travels, a chase
 * covers ground fast and leaning, a follow trails behind,
 * push/pull/drag move in effort steps with a working tilt.
 * The object/particle earns it — idioms do not travel:
 * followed the rules, chased his dreams, pushed her luck,
 * pulled strings, dragged his feet, rolled her eyes, fog
 * or thunder rolling, dinner followed by songs. Denied/
 * future/hoped ground travel rests via the same
 * clause-scope reading as every verb. */
type GroundKind = 'roll' | 'follow' | 'chase' | 'push'
  | 'pull' | 'drag';
interface GroundTravel {
  kind: GroundKind; dir: 1 | -1; vert: -1 | 0 | 1;
  round: boolean; leave: boolean;
}
const ROUND_THING =
  /^(?:ball|barrel|wheel|cart|log|stone|rock|tyre|tire|hoop|marble|boulder|cask|drum)$/;
function groundTravelAt(words: string[], i: number): GroundTravel | null {
  const v = words[i], p = words[i + 1] ?? '', p2 = words[i + 2] ?? '';
  const kind: GroundKind | null =
    /^(?:roll|rolls|rolled|rolling)$/.test(v) ? 'roll'
    : /^(?:follow|follows|followed|following)$/.test(v) ? 'follow'
    : /^(?:chase|chases|chased|chasing)$/.test(v) ? 'chase'
    : /^(?:push|pushes|pushed|pushing)$/.test(v) ? 'push'
    : /^(?:pull|pulls|pulled|pulling)$/.test(v) ? 'pull'
    : /^(?:drag|drags|dragged|dragging|haul|hauls|hauled|hauling|tow|tows|towed|towing)$/.test(v)
      ? 'drag' : null;
  if (!kind) return null;
  const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
  const obj = det ? p2 : p;
  const ahead = words.slice(i + 1, i + 8);
  if (kind === 'roll') {
    // Sound/fog rolling is atmosphere, not a rolling thing;
    // transitive rolling (dough, eyes, sleeves, a plan) is
    // making, unless the thing rolled is itself round.
    if (words.slice(Math.max(0, i - 3), i).some(w =>
      /^(?:thunder|fog|mist|applause|chord|note|sound|voice|wave|years|time)$/.test(w)))
      return null;
    if (v === 'rolling'
      && /^(?:hills|hill|thunder|stock|programme|program)$/.test(p))
      return null;
    if (p === 'up' || p === 'out') {
      // Rolled up/out the mat/carpet/map is folding a
      // flat thing (assertedHinge), never ground travel
      // — the determiner sits after the particle, so
      // the object is two words on, not one.
      const after = /^(?:the|a|an|that|this|her|his|their)$/.test(p2)
        ? (words[i + 3] ?? '') : p2;
      if (/^(?:sleeves|sleeve|plan|programme|program|carpet|mat|rug|poster|map|chart|banner|scroll|blanket|sheet|towel)$/.test(after)
        || words.slice(Math.max(0, i - 3), i).some(w =>
          /^(?:mat|carpet|rug|poster|map|blanket|sheet|towel)$/.test(w)))
        return null;
    }
    if (det && !ROUND_THING.test(obj)) return null;
    if (obj === 'eyes' || obj === 'eye') return null;
  }
  if (kind === 'follow') {
    if (p === 'by' || p === 'suit') return null;
    if (v === 'following'
      && /^(?:morning|day|week|year|night|afternoon|evening)$/.test(p))
      return null;
    if (/^(?:rules|rule|recipe|instructions|instruction|advice|example|lead|orders|order|pattern|trend)$/.test(obj))
      return null;
  }
  if (kind === 'chase'
    && /^(?:dreams|dream|shadow|scent|smell|fame|success|rain|wind|tail)$/.test(obj))
    return null;
  if (kind === 'push') {
    if (p === 'for' || p === 'against') return null;
    if (/^(?:luck|meeting|date|deadline|agenda|boundary|boundaries|limit|limits)$/.test(obj))
      return null;
  }
  if (kind === 'pull') {
    if (/^(?:over|up|together)$/.test(p)) return null;
    if (/^(?:strings|string|leg|face|plug|trigger|rank|weight|hair)$/.test(obj))
      return null;
    // Pulled the gloves ON is dressing, not hauling.
    if (/^(?:gloves|glove|shirt|coat|hat|socks|boots|jacket)$/.test(obj)
      && ahead.includes('on')) return null;
  }
  if (kind === 'drag') {
    if (p === 'on') return null;
    if (/^(?:feet|foot|heels|heel|meeting|conversation)$/.test(obj))
      return null;
  }
  const dir: 1 | -1 = ahead.some(w =>
    /^(?:back|home|west|westward|leftward)$/.test(w)) ? -1 : 1;
  const vert: -1 | 0 | 1 =
    ahead.some(w => /^(?:down|downhill|downstairs|south|southward)$/.test(w)) ? 1
    : ahead.some(w => /^(?:up|uphill|upstairs|north|northward)$/.test(w)) ? -1
    : 0;
  const round = ROUND_THING.test(obj)
    || words.slice(Math.max(0, i - 3), i)
      .some(w => ROUND_THING.test(w));
  const leave = ahead.slice(0, 4)
    .some(w => /^(?:away|off)$/.test(w));
  return { kind, dir, vert, round, leave };
}
function assertedGroundTravel(caption: string): GroundTravel | null {
  const coded = firstAssertedWord(caption, [] as const,
    (words, i) => {
      const g = groundTravelAt(words, i);
      return g ? `${g.kind}:${g.dir}:${g.vert}:${g.round ? 1 : 0}`
        : null;
    });
  if (!coded) return null;
  const [kind, dir, vert, round] = coded.split(':');
  return { kind: kind as GroundKind,
    dir: Number(dir) as 1 | -1,
    vert: Number(vert) as -1 | 0 | 1,
    round: round === '1', leave: false };
}

export function assertedMotionVerb(caption: string): MotionVerbFamily | null {
  // The particle is the direction. Probe 2026-12-25: the
  // commonest phrasal journeys cast nothing or the wrong
  // way — "prices shot up", "the boat set off", "she set
  // out", "the plane took off", "the ferry pulled away",
  // "she stepped back/forward", "rain poured down" all sat
  // at x/y 0 on a nature fallback, "the balloon floated
  // up/down" and "the sun came up" travelled sideways, and
  // "leaves fell down" slid right because the noun "leaves"
  // matched the leave verb before "fell". A verb+particle
  // phrase now casts in spoken order under the same
  // asserted-scope guards as a bare verb, so entrance,
  // travel track and exit stay one monotonic move in the
  // direction the particle asserts. Idiom/object spellings
  // do not enact: shot the arrow, set the table, took off
  // her shawl, set off the alarm, ran out of money,
  // drifted off to sleep, came/went up to the gate (the
  // approach reading the vertical cast already refuses).
  const phraseAt = (words: string[], i: number): MotionVerbFamily | null => {
    const v = words[i], p = words[i + 1] ?? '', p2 = words[i + 2] ?? '';
    // Ground travel casts before the particle rules: rolled
    // down is a rolling journey, not a straight sink, and
    // pushed/pulled/dragged back returns. Idiom ground
    // verbs cast nothing here and are not in MOTION_VERBS,
    // so the scan moves on to a later asserted verb.
    const ground = groundTravelAt(words, i);
    if (ground)
      return ground.dir < 0 ? 'return'
        : ground.leave ? 'leave' : 'travel';
    if (p === 'up'
      && /^(?:shot|shoots|shooting|float|floats|floated|floating|come|comes|came|go|goes|went|rise|rises|rose|rising|climb|climbs|climbed|soar|soars|soared|lift|lifts|lifted|spring|springs|sprang|stand|stands|stood|get|gets|got|drift|drifts|drifted|bubble|bubbles|bubbled)$/.test(v)
      && !(/^(?:come|comes|came|go|goes|went|get|gets|got)$/.test(v)
        && p2 === 'to'))
      return 'rise';
    if (p === 'down'
      && /^(?:float|floats|floated|floating|pour|pours|poured|pouring|fall|falls|fell|falling|come|comes|came|go|goes|went|sink|sinks|sank|sinking|drop|drops|dropped|roll|rolls|rolled|shot|shoots|slide|slides|slid|drift|drifts|drifted|tumble|tumbles|tumbled|crash|crashes|crashed)$/.test(v)
      && !(/^(?:come|comes|came|go|goes|went)$/.test(v) && p2 === 'to'))
      return 'descent';
    if (p === 'back'
      && /^(?:step|steps|stepped|move|moves|moved|walk|walks|walked|run|runs|ran|fly|flies|flew|sail|sails|sailed|drift|drifts|drifted|hurry|hurries|hurried|come|comes|came|go|goes|went|pull|pulls|pulled|rush|rushes|rushed|dash|dashes|dashed|wander|wanders|wandered|float|floats|floated|turn|turns|turned|bring|brings|brought)$/.test(v))
      return 'return';
    if (p === 'away'
      && /^(?:pull|pulls|pulled|walk|walks|walked|run|runs|ran|sail|sails|sailed|fly|flies|flew|drift|drifts|drifted|hurry|hurries|hurried|move|moves|moved|step|steps|stepped|rush|rushes|rushed|dash|dashes|dashed|wander|wanders|wandered|float|floats|floated)$/.test(v))
      return 'leave';
    if (p === 'forward'
      && /^(?:step|steps|stepped|move|moves|moved|walk|walks|walked|run|runs|ran|come|comes|came|go|goes|went|march|marches|marched|rush|rushes|rushed)$/.test(v))
      return 'travel';
    if (p === 'off') {
      if (/^(?:took|take|takes)$/.test(v)) {
        if (/^(?:the|a|an|her|his|their|my|your|its)$/.test(p2))
          return null;
        return words.some(w =>
          /^(?:plane|bird|birds|kite|balloon|rocket|glider|aircraft)$/.test(w))
          ? 'rise' : 'leave';
      }
      if (/^(?:set|sets|head|heads|headed)$/.test(v)
        && /^(?:the|a|an)$/.test(p2)) return null;
      if (v === 'drifted' && p2 === 'to' && words[i + 3] === 'sleep')
        return null;
      if (/^(?:set|sets|head|heads|headed|walk|walks|walked|run|runs|ran|sail|sails|sailed|fly|flies|flew|drift|drifts|drifted|rush|rushes|rushed|march|marches|marched|move|moves|moved)$/.test(v))
        return 'leave';
    }
    if (p === 'out') {
      if (/^(?:run|runs|ran)$/.test(v) && p2 === 'of') return null;
      if (/^(?:set|sets)$/.test(v)
        && /^(?:the|a|an)$/.test(p2)) return null;
      if (/^(?:come|comes|came)$/.test(v)) return 'travel';
      if (/^(?:set|sets|head|heads|headed|walk|walks|walked|run|runs|ran|go|goes|went|step|steps|stepped|sail|sails|sailed|fly|flies|flew|rush|rushes|rushed|march|marches|marched|move|moves|moved)$/.test(v))
        return 'leave';
    }
    if (p === 'in'
      && /^(?:pull|pulls|pulled|come|comes|came|walk|walks|walked|step|steps|stepped|rush|rushes|rushed|sail|sails|sailed|fly|flies|flew|move|moves|moved|march|marches|marched|run|runs|ran|drift|drifts|drifted)$/.test(v))
      return 'travel';
    if (p === 'on'
      && /^(?:walk|walks|walked|march|marches|marched|sail|sails|sailed|travel|travels|travelled|traveled|journey|journeyed|run|runs|ran|drive|drives|drove|ride|rides|rode)$/.test(v))
      return 'travel';
    if (p === 'home'
      && /^(?:come|comes|came|go|goes|went|head|heads|headed)$/.test(v))
      return 'return';
    // Passage is a journey with a shaped path (assertedArc):
    // probe 2026-12-25, "ducked under the branch", "squeezed
    // through the gate", "slipped between the stalls", "passed
    // under the bridge" and "stepped over the puddle" cast NO
    // verb at all (x/y 0), "climbed over the wall" rose
    // straight up and never landed on the other side, and
    // "looped/curved/wound/zigzagged" cast nothing. The
    // particle earns the passage, so object spellings do not
    // enact: ducked the question, squeezed the lemon, passed
    // the exam. A road/river curving or winding is the
    // setting's shape, not a mover.
    if (/^(?:duck|ducks|ducked|ducking|squeeze|squeezes|squeezed|squeezing|slip|slips|slipped|slipping|pass|passes|passed|passing|creep|creeps|crept|creeping|crawl|crawls|crawled|crawling|walk|walks|walked|run|runs|ran|go|goes|went|come|comes|came|step|steps|stepped|climb|climbs|climbed|climbing)$/.test(v)
      && /^(?:under|beneath|below|through|between|over)$/.test(p)
      && !ABSTRACT_PASSAGE_OBJECT.test(passageObject(words, i)))
      return 'travel';
    if (/^(?:loop|loops|looped|looping|curve|curves|curved|curving|zigzag|zigzags|zigzagged|zigzagging)$/.test(v)
      && /^(?:around|round|about|through|across|between)$/.test(p)
      && !/^(?:road|path|lane|track|river|stream)$/.test(words[i - 1] ?? ''))
      return 'orbit';
    if (v === 'wound'
      && /^(?:through|around|round|between)$/.test(p)
      && !/^(?:road|path|lane|track|river|stream)$/.test(words[i - 1] ?? ''))
      return 'orbit';
    if (/^(?:curl|curls|curled|curling)$/.test(v)
      && /^(?:up|from)$/.test(p))
      return 'rise';
    if (/^(?:dip|dips|dipped|dipping)$/.test(v)
      && /^(?:toward|towards|down|below)$/.test(p))
      return 'descent';
    // Around is a curve, not a straight journey: walked/ran/
    // sailed around travelled slide-right in a straight strip
    // (probe 2026-12-25), and spun around only rotated in
    // place on the turn cast. Looked around is not movement
    // and casts nothing; turned around stays turn (the arc
    // helper shapes its reversal).
    if (/^(?:around|round|about)$/.test(p)
      && /^(?:walk|walks|walked|run|runs|ran|sail|sails|sailed|fly|flies|flew|drift|drifts|drifted|wander|wanders|wandered|rush|rushes|rushed|march|marches|marched|move|moves|moved|go|goes|went|come|comes|came|spin|spins|spun|swing|swings|swung|float|floats|floated|dance|dances|danced)$/.test(v))
      return 'orbit';
    // A spiral's particle is its vertical direction, with
    // the curve on top (assertedArc).
    if (/^(?:spiral|spirals|spiralled|spiraled|spiralling|spiraling)$/.test(v)
      && p === 'up') return 'rise';
    if (/^(?:spiral|spirals|spiralled|spiraled|spiralling|spiraling)$/.test(v)
      && p === 'down') return 'descent';
    return null;
  };
  // "Leaves fell/swayed" is the tree's leaves, not a
  // departure: the noun spelling must not cast leave and
  // bury the real verb after it.
  const skipAt = (words: string[], i: number) =>
    (words[i] === 'leaves'
      && (/^(?:fell|fall|falls|falling|sway|sways|swayed|rustle|rustles|rustled|turn|turns|turned|cover|covers|covered|drift|drifts|drifted|float|floats|floated|drop|drops|dropped|shiver|shivers|shivered|tremble|trembles|trembled|flutter|flutters|fluttered|whisper|whispers|whispered|hang|hangs|hung|fill|fills|filled|would|will|could|shall|of)$/
        .test(words[i + 1] ?? '')
        // Determiner-led leaves is the noun head,
        // never the verb: "wanted the leaves to
        // steep" travelled out on it.
        || /^(?:the|a|an|that|this|these|those|her|his|their|its|my|your)$/
          .test(words[i - 1] ?? '')))
    // Idiom phrases whose bare verb would travel on its own.
    || (/^(?:run|runs|ran)$/.test(words[i])
      && words[i + 1] === 'out' && words[i + 2] === 'of')
    || (words[i] === 'drifted' && words[i + 1] === 'off'
      && words[i + 2] === 'to' && words[i + 3] === 'sleep');
  return firstAssertedWord(caption, MOTION_VERBS, phraseAt, skipAt);
}

/** Curved motion the line asserts, in spoken order. Probe
 * 2026-12-25: circled/twirled/spiralled cast nothing,
 * walked/ran around travelled in one straight strip,
 * jumped/hopped/leapt over or across bounced in place with
 * x/y 0, jumped up and jumped down were the identical
 * bounce, and turned around rotated in place with no
 * reversal travel. An arc is one carrying move with a
 * shaped path (planSceneMotion): around/circle curves
 * through, spin/twirl turns on the spot, a spiral curves
 * up or down, a turnaround reverses, a leap crosses.
 * Metaphor and object spellings do not arc: prices jumped,
 * her heart leapt, children jumped rope, looked around,
 * spun the wheel around (the wheel's own loop), the road
 * turned around the hill (the road is the setting). */
type ArcKind = 'around' | 'circle' | 'spin' | 'spiral-up'
  | 'spiral-down' | 'turnaround' | 'leap-over' | 'jump-up'
  | 'jump-down' | 'pass-under' | 'pass-over' | 'curve-through';
function assertedArc(caption: string): ArcKind | null {
  const phraseAt = (words: string[], i: number): ArcKind | null => {
    const v = words[i], p = words[i + 1] ?? '', p2 = words[i + 2] ?? '';
    if (/^(?:spiral|spirals|spiralled|spiraled|spiralling|spiraling)$/.test(v))
      return p === 'up' ? 'spiral-up' : p === 'down' ? 'spiral-down' : 'circle';
    if (/^(?:twirl|twirls|twirled|twirling|whirl|whirls|whirled|whirling)$/.test(v))
      return 'spin';
    if (/^(?:circle|circles|circled|circling|orbit|orbits|orbited|orbiting|swirl|swirls|swirled|swirling|revolve|revolves|revolved|revolving)$/.test(v))
      return 'circle';
    if (/^(?:spin|spins|spun)$/.test(v)
      && /^(?:around|round|about)$/.test(p)) return 'spin';
    if (/^(?:turn|turns|turned|swing|swings|swung)$/.test(v)
      && /^(?:around|round|about)$/.test(p)) {
      // Around the corner/bend is a path travelled, not a
      // reversal; the road/path itself turning is setting.
      if (p === 'around' && p2 === 'the'
        && /^(?:corner|bend)$/.test(words[i + 3] ?? ''))
        return 'around';
      if (/^(?:road|path|lane|river|track)$/.test(words[i - 1] ?? ''))
        return null;
      return 'turnaround';
    }
    if (/^(?:walk|walks|walked|run|runs|ran|sail|sails|sailed|fly|flies|flew|drift|drifts|drifted|wander|wanders|wandered|rush|rushes|rushed|march|marches|marched|move|moves|moved|go|goes|went|come|comes|came|float|floats|floated|dance|dances|danced)$/.test(v)
      && /^(?:around|round|about)$/.test(p)) return 'around';
    if (/^(?:jump|jumps|jumped|hop|hops|hopped|leap|leaps|leapt|bounce|bounces|bounced|spring|springs|sprang|vault|vaults|vaulted|vaulting)$/.test(v)) {
      if (/^(?:over|across)$/.test(p)) return 'leap-over';
      if (p === 'up') return 'jump-up';
      if (p === 'down' || p === 'off') return 'jump-down';
      // To her feet is a rise that lands standing, not a
      // bounce in place; a jumped object is crossed like a
      // jumped-over one ("jumped the fence", "leapt the
      // ditch", "vaulted the gate" sat at x/y 0). Idioms do
      // not cross: jumped the gun, jumped at the chance,
      // jumped rope (no determiner), her heart leapt.
      if (p === 'to'
        && /^(?:her|his|their|its|my|your)$/.test(p2)
        && words[i + 3] === 'feet') return 'jump-up';
      if (/^(?:the|a|an|that|this)$/.test(p)
        && !/^(?:gun|queue|line|ship|shark)$/.test(p2))
        return 'leap-over';
    }
    // Passage shapes: under dips and lands level ahead, over
    // lifts gently and lands on the other side (climbed over
    // the wall rose straight up and stayed up), through and
    // between weave. The particle earns it — ducked the
    // question, squeezed the lemon and passed the exam cast
    // no passage.
    if (/^(?:duck|ducks|ducked|ducking|squeeze|squeezes|squeezed|squeezing|slip|slips|slipped|slipping|pass|passes|passed|passing|creep|creeps|crept|creeping|crawl|crawls|crawled|crawling|walk|walks|walked|run|runs|ran|go|goes|went|come|comes|came|step|steps|stepped|climb|climbs|climbed|climbing)$/.test(v)
      && !ABSTRACT_PASSAGE_OBJECT.test(passageObject(words, i))) {
      if (/^(?:under|beneath|below)$/.test(p)) return 'pass-under';
      if (p === 'over' && p2 !== 'to') return 'pass-over';
      if (/^(?:through|between)$/.test(p)) return 'curve-through';
    }
    // Looped around completes the loop; curved/wound/
    // zigzagged through or around weaves an S. A road or
    // river curving/winding is the setting's shape.
    if (/^(?:loop|loops|looped|looping)$/.test(v)
      && /^(?:around|round|about)$/.test(p)) return 'circle';
    if ((/^(?:curve|curves|curved|curving|zigzag|zigzags|zigzagged|zigzagging)$/.test(v)
        || v === 'wound')
      && /^(?:around|round|about|through|across|between)$/.test(p)
      && !/^(?:road|path|lane|track|river|stream)$/.test(words[i - 1] ?? ''))
      return 'curve-through';
    if (/^(?:curl|curls|curled|curling)$/.test(v)
      && /^(?:up|from)$/.test(p)) return 'spiral-up';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Paired-direction oscillation the line asserts. Probe
 * 2026-12-25: "she paced back and forth" travelled x=0 (a
 * small rotation preset was the whole move), "the flag waved
 * side to side" and "he shook his head from side to side"
 * cast nothing at all, "the boat drifted in and out of the
 * harbour" travelled one way and left slide-right-out as if
 * it never came back, "the child bounced up and down" only
 * jumped up, and "the wheel turned round and round" REVERSED
 * left on the turnaround arc instead of turning in place.
 * A paired phrase is one carrying move on its own axis,
 * returning near its start: back/forth and side/side travel
 * sideways and back, up/down rises and falls, in/out enters
 * and returns, round/round turns on the spot. Denied,
 * future and hoped phrases do not enact (same clause-scope
 * reading as every verb); "in and out of trouble/fashion"
 * is idiom, not movement; "up and down the lane" paces
 * along the lane, so it travels sideways, not vertically. */
type OscillationKind = 'back-forth' | 'side-side' | 'up-down'
  | 'in-out' | 'round-round';
function assertedOscillation(caption: string): OscillationKind | null {
  const phraseAt = (words: string[], i: number): OscillationKind | null => {
    const w = words[i], p = words[i + 1] ?? '', p2 = words[i + 2] ?? '';
    // A hoped/waited-for oscillation is not happening yet:
    // "she hoped to swing back and forth" and "she waited
    // for the boat to come in and out" rest; the hope must
    // reach the phrase through to/would/for, so "she hoped,
    // then paced back and forth" still moves.
    const prev = words.slice(Math.max(0, i - 8), i);
    const hopeAt = prev.findIndex(b =>
      /^(?:hoped|hopes|wanted|wants|planned|intended|expected|waited|waiting)$/.test(b));
    if (hopeAt >= 0
      && prev.slice(hopeAt + 1).some(b => /^(?:to|would|for)$/.test(b)))
      return null;
    // A denied fragment clause does not restart the scene:
    // "the swing did not move, back and forth nothing went"
    // rests, while "she did not pace, she rocked back and
    // forth" moves — a new subject after the negation is
    // the restart, a bare fragment is not.
    const near = prev.slice(-6);
    const negAt = near.findIndex(b =>
      /^(?:not|never|no)$/.test(b) || b.endsWith("n't"));
    if (negAt >= 0
      && !near.slice(negAt + 1).some(b =>
        /^(?:she|he|they|it|we|i|you)$/.test(b)))
      return null;
    if (p !== 'and' && !(w === 'side' && p === 'to')) return null;
    if ((w === 'back' && p2 === 'forth')
      || (w === 'forth' && p2 === 'back')
      || (w === 'to' && p2 === 'fro')) return 'back-forth';
    if (w === 'side' && p === 'to' && p2 === 'side')
      return 'side-side';
    if ((w === 'up' && p2 === 'down')
      || (w === 'down' && p2 === 'up')) {
      // Up and down the lane/street paces ALONG it.
      if (words[i + 3] === 'the'
        && /^(?:lane|street|road|path|corridor|aisle|platform|shore|bank|coast)$/
          .test(words[i + 4] ?? ''))
        return 'back-forth';
      return 'up-down';
    }
    if ((w === 'in' && p2 === 'out')
      || (w === 'out' && p2 === 'in')) {
      if (words[i + 3] === 'of'
        && /^(?:trouble|fashion|love|favour|favor|debt|danger|reach|sight|earshot)$/
          .test(words[i + 4] ?? ''))
        return null;
      return 'in-out';
    }
    if ((w === 'round' && p2 === 'round')
      || (w === 'around' && p2 === 'around'))
      return 'round-round';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Posture the line asserts. Probe 2026-12-25: the whole
 * everyday posture class cast NOTHING — "she sat down",
 * "he knelt down", "she crouched down", "he bent over",
 * "she leaned forward/back/out", "he peeked around",
 * "she bowed her head", "he stooped", "children squatted"
 * all verb null at x/y 0 on a nature fallback, and sat
 * down even ENTERED slide-up, against the spoken move;
 * "he reached up for the jar" travelled sideways x+2.5
 * because bare reached is a travel verb. A posture is one
 * carrying move into a HELD pose (planSceneMotion): settle
 * sinks and stays, bend/bow tilts down, lean shifts and
 * tilts toward its particle, peek slides out and partly
 * back, reach stretches up/out. The particle/object earns
 * it — idioms do not pose: bent the rule, bowed out,
 * leaned on her friends, reached the station, stretched
 * the truth, sat the exam. Denied/future/hoped posture
 * rests via the same clause-scope reading as every verb. */
type PostureKind = 'settle-down' | 'bend-over' | 'lean-forward'
  | 'lean-back' | 'peek-out' | 'reach-up' | 'reach-out'
  | 'sit-up';
function assertedPosture(caption: string): PostureKind | null {
  const phraseAt = (words: string[], i: number): PostureKind | null => {
    const v = words[i], p = words[i + 1] ?? '', p2 = words[i + 2] ?? '';
    if (/^(?:sit|sits|sat)$/.test(v)) {
      if (p === 'up') return 'sit-up';
      if (/^(?:down|on|by|beside|near|at|in)$/.test(p))
        return 'settle-down';
      return null;
    }
    if (/^(?:kneel|kneels|knelt|kneeling|crouch|crouches|crouched|crouching|squat|squats|squatted|squatting|slump|slumps|slumped|slumping)$/.test(v))
      return 'settle-down';
    if (/^(?:lie|lies|lay|lying)$/.test(v) && p === 'down')
      return 'settle-down';
    if (/^(?:duck|ducks|ducked|ducking)$/.test(v) && p === 'down')
      return 'settle-down';
    if (/^(?:bend|bends|bent|bending|stoop|stoops|stooped|stooping|hunch|hunches|hunched|hunching)$/.test(v)
      && (/^(?:over|down|under)$/.test(p)
        || /^(?:her|his|their|its)$/.test(p)
          && /^(?:head|back)$/.test(p2)))
      return 'bend-over';
    if (/^(?:bow|bows|bowed|bowing)$/.test(v)
      && p !== 'out'
      && (p === 'down' || p === 'to'
        || /^(?:her|his|their|its)$/.test(p) && p2 === 'head'))
      return 'bend-over';
    if (/^(?:lean|leans|leaned|leaning|tilt|tilts|tilted|tilting)$/.test(v)) {
      if (p === 'back' || p === 'against') return 'lean-back';
      if (/^(?:forward|in|over|toward|towards)$/.test(p))
        return 'lean-forward';
      if (p === 'out') return 'peek-out';
      if (/^(?:her|his|their|its)$/.test(p) && p2 === 'head')
        return 'bend-over';
      return null;
    }
    if (/^(?:peek|peeks|peeked|peeking|peer|peers|peered|peering)$/.test(v)
      && /^(?:around|round|through|out|over|in|at)$/.test(p))
      return 'peek-out';
    if (/^(?:reach|reaches|reached|reaching|stretch|stretches|stretched|stretching)$/.test(v)) {
      if (p === 'up') return 'reach-up';
      if (/^(?:out|over|toward|towards|for)$/.test(p))
        return 'reach-out';
      if (/^(?:her|his|their|its)$/.test(p)
        && /^(?:arms|arm|hand|hands)$/.test(p2))
        return 'reach-out';
      return null;
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** In-place trembling the line asserts. Probe 2026-12-25:
 * the whole everyday in-place class cast NOTHING — "her
 * hands trembled", "the boat rocked on the waves", "the
 * curtain fluttered", "the leaves rustled", "the house
 * shook in the storm", "she shivered", "the candle
 * flickered", "the bridge vibrated", "the flag flapped",
 * "the window rattled" all verb null at x/y 0 on a nature
 * fallback entrance (slide-up/down/pop by kind), so the
 * one motion the line actually names never happened.
 * Trembling is one carrying move IN PLACE
 * (planSceneMotion): a tremble/shiver is a small fast
 * shudder, a rock/sway a slow tilt, a flutter/flap lifts
 * and settles, a rustle stirs sideways, a shake/rattle/
 * vibrate judders harder, a flicker breathes in scale —
 * each returning near its start, never travelling, never
 * departing in a direction. The spelling earns it —
 * noun/adjective forms do not enact ("a flutter of
 * wings", "her trembling hands reached", "the rocking
 * chair stood", "the rock stood by the river"),
 * transitive shaking of a person or an abstraction is not
 * the subject trembling ("shook his hand/head", "the
 * news shook the village"), and a light blinking is a
 * flicker while a person blinking is not. Denied/future/
 * hoped trembling rests via the same clause-scope
 * reading as every verb. */
type TrembleKind = 'tremble' | 'rock' | 'flutter'
  | 'rustle' | 'shake' | 'flicker';
function assertedTremble(caption: string): TrembleKind | null {
  const phraseAt = (words: string[], i: number): TrembleKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // -ing before a noun is an adjective/compound, not the
    // event: trembling hands, flickering candle, rocking
    // chair. An -ing verb takes a particle/preposition or
    // ends the clause ("hands trembling in the cold").
    if (/ing$/.test(v) && p
      && !/^(?:in|on|over|under|with|against|through|above|below|beside|gently|slowly|softly|wildly|violently|fiercely|hard|again|still|as|while|and)$/.test(p))
      return null;
    // Bare noun spellings: a flutter/rustle/shake/tremble
    // of something names the sound, it does not move.
    if (/^(?:flutter|rustle|shake|tremble|shiver|rock)$/.test(v)
      && /^(?:the|a|an|that|this)$/.test(prev))
      return null;
    if (/^(?:tremble|trembles|trembled|trembling|shiver|shivers|shivered|shivering|quiver|quivers|quivered|quivering)$/.test(v))
      return 'tremble';
    if (/^(?:rock|rocks|rocked|rocking|sway|sways|swayed|swaying|wobble|wobbles|wobbled|wobbling)$/.test(v)) {
      // Transitive rocking (rocked the baby) moves the
      // object, not the subject layer; the rock noun takes
      // no particle ("the rock stood", "rocks filled").
      if (det) return null;
      if (!/^(?:on|in|with|gently|slowly|softly|again|as|while|and|to|from|above|below|over|under|against|beside|near|at)$/.test(p)
        && p) return null;
      return 'rock';
    }
    if (/^(?:flutter|flutters|fluttered|fluttering|flap|flaps|flapped|flapping)$/.test(v)) {
      // Flapped its wings is the bird fluttering; flapped
      // the cloth is handling, not the subject in place.
      if (det && !/^(?:wings|wing)$/.test(obj)) return null;
      return 'flutter';
    }
    if (/^(?:rustle|rustles|rustled|rustling)$/.test(v)) {
      if (det) return null;
      return 'rustle';
    }
    if (/^(?:shake|shakes|shook|shaking|rattle|rattles|rattled|rattling|vibrate|vibrates|vibrated|vibrating|quake|quakes|quaked|quaking|judder|judders|juddered|juddering)$/.test(v)) {
      // Shaking a hand/head is a gesture, shaking a person
      // or a village is metaphor; shaking a physical thing
      // (wind shook the trees) judders that thing in place.
      if (det && !/^(?:tree|trees|branch|branches|window|windows|door|doors|house|wall|walls|bridge|gate|gates|fence|roof|chain|chains|bars|frame)$/.test(obj))
        return null;
      if (/^(?:him|her|them|me|us|you)$/.test(p)) return null;
      return 'shake';
    }
    if (/^(?:flicker|flickers|flickered|flickering)$/.test(v))
      return 'flicker';
    if (/^(?:blink|blinks|blinked|blinking)$/.test(v)
      && words.slice(Math.max(0, i - 3), i).some(w =>
        /^(?:light|lights|lamp|lamps|candle|neon|sign|signal|lantern)$/.test(w)))
      return 'flicker';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Liquid flow the line asserts. Probe 2026-12-25: the
 * whole flow class cast NOTHING — "water dripped from
 * the tap", "the roof leaked", "milk spilled across the
 * table", "the stream trickled", "rain poured", "oil
 * oozed", "tears streamed", "the bucket overflowed" all
 * sat at x/y 0 on a nature fallback entrance, so the one
 * motion the line names never happened. Flow is one
 * carrying move DOWNWARD in its own shape
 * (planSceneMotion): a drip falls in small repeated
 * drops, a trickle/ooze/seep sinks slow and continuous,
 * a leak sinks with a slight tilt, a spill spreads
 * sideways as it sinks and stays spread, a pour/stream/
 * gush falls straight and further, an overflow rises to
 * the brim then spills down. Liquid does not return to
 * its start. Idioms do not flow: spilled the secret/
 * beans, leaked the news, poured her heart/money out,
 * crowds poured/streamed out (people travel, they do
 * not sink), trickled in (slow arrival), overflowed
 * with joy, oozed charm, dripped with sarcasm, streamed
 * the match. A transitive liquid object still flows
 * ("she poured the tea" — the tea layer falls).
 * Denied/future/hoped flow rests via the same
 * clause-scope reading as every verb. */
type FlowKind = 'drip' | 'trickle' | 'leak' | 'spill'
  | 'pour' | 'overflow';
function assertedFlow(caption: string): FlowKind | null {
  const phraseAt = (words: string[], i: number): FlowKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    const people = before.some(w =>
      /^(?:people|crowd|crowds|visitors|children|students|villagers|passengers|shoppers|fans|workers)$/.test(w));
    // -ing before a noun is an adjective, not the event:
    // dripping tap, leaking roof, pouring rain. An -ing
    // verb takes a particle/preposition or ends the clause.
    if (/ing$/.test(v) && p
      && !/^(?:in|on|over|under|with|through|above|below|beside|from|into|across|down|out|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Bare noun spellings: a drip/leak/spill names the
    // thing, it does not move. Plural streams after a
    // determiner or count is the watercourses, not
    // pouring: the two streams merged (merge's cast),
    // while water streams down still pours.
    if (/^(?:drip|leak|spill|stream)$/.test(v)
      && /^(?:the|a|an|that|this)$/.test(prev))
      return null;
    if (v === 'streams'
      && /^(?:the|a|an|that|this|these|those|two|three|four|five|many|both|several)$/.test(prev))
      return null;
    if (/^(?:drip|drips|dripped|dripping)$/.test(v)) {
      // Dripped with sarcasm/jewels is dressed, not falling.
      if (p === 'with' && !/^(?:water|sweat|rain|oil|honey|blood|mud)$/.test(p2))
        return null;
      return 'drip';
    }
    if (/^(?:trickle|trickles|trickled|trickling|ooze|oozes|oozed|oozing|seep|seeps|seeped|seeping)$/.test(v)) {
      // Trickled in is a slow arrival of people/money;
      // oozed charm/confidence is manner, not liquid.
      if (p === 'in' && people) return null;
      if (/^(?:charm|confidence|style|sarcasm)$/.test(obj))
        return null;
      if (p === 'with' && /^(?:charm|confidence)$/.test(p2))
        return null;
      return 'trickle';
    }
    if (/^(?:leak|leaks|leaked|leaking)$/.test(v)) {
      // Leaked news/information is telling, not liquid;
      // leaked gas/water/oil still escapes downward.
      if (det && /^(?:news|information|story|details|document|documents|report|plan|plans|secret|secrets|data|name|names|photo|photos|video)$/.test(obj))
        return null;
      return 'leak';
    }
    if (/^(?:spill|spills|spilled|spilling|spilt)$/.test(v)) {
      if (det && /^(?:secret|secrets|beans|truth|news|story|details)$/.test(obj))
        return null;
      return 'spill';
    }
    if (/^(?:pour|pours|poured|pouring|stream|streams|streamed|streaming|gush|gushes|gushed|gushing|cascade|cascades|cascaded|cascading)$/.test(v)) {
      // People pouring/streaming out travel; they do not
      // sink. Poured heart/money/resources is giving;
      // streamed the match/video is broadcasting.
      if (people) return null;
      if (det && /^(?:heart|money|resources|funds|match|video|game|film|show|concert)$/.test(obj))
        return null;
      if (/^(?:her|his|their)$/.test(p) && p2 === 'heart')
        return null;
      return 'pour';
    }
    if (/^(?:overflow|overflows|overflowed|overflowing)$/.test(v)) {
      if (p === 'with'
        && /^(?:joy|gratitude|love|emotion|pride|happiness|relief)$/.test(p2))
        return null;
      return 'overflow';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Gathering/scattering the line asserts. Probe
 * 2026-12-25: the whole converge/disperse class cast
 * NOTHING — "children gathered around the teacher",
 * "birds flocked to the lake", "clouds gathered", "the
 * crowd dispersed", "birds scattered from the tree",
 * "people assembled" all sat at x/y 0 on a nature
 * fallback slide, so coming together / spreading apart
 * (the one motion named) never happened; "leaves
 * scattered across the yard" travelled one straight
 * strip like a journey. Gathering is one carrying move
 * INWARD (planSceneMotion): the layer starts offset and
 * wide, converges to centre and settles gathered; a
 * flock travels in and settles; scattering spreads
 * outward and widens and stays spread; dispersing
 * leaves outward. Idioms do not gather: gathered her
 * thoughts/courage, gathered dust, a flock of sheep
 * (noun), scattered rumours, spread the news. A
 * transitive physical object still moves ("scattered
 * the seeds", "dispersed the crowd"). Denied/future/
 * hoped gathering rests via the same clause-scope
 * reading as every verb. */
type GatherKind = 'gather' | 'flock' | 'scatter' | 'disperse';
function assertedGather(caption: string): GatherKind | null {
  const phraseAt = (words: string[], i: number): GatherKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // -ing before a noun is an adjective, not the event:
    // gathering clouds, scattering leaves. An -ing verb
    // takes a particle/preposition or ends the clause.
    if (/ing$/.test(v) && p
      && !/^(?:in|on|over|under|around|round|at|to|from|across|beside|near|again|still|as|while|and)$/.test(p))
      return null;
    // Bare noun spellings: a flock/gathering names the
    // group, it does not move.
    if (/^(?:flock|gathering|assembly)$/.test(v)
      && /^(?:the|a|an|that|this)$/.test(prev))
      return null;
    if (/^(?:gather|gathers|gathered|gathering|assemble|assembles|assembled|assembling|converge|converges|converged|converging|cluster|clusters|clustered|clustering)$/.test(v)) {
      // Gathered thoughts/courage/dust is collecting in
      // the mind or neglect, not bodies coming together;
      // gathered that... is understood, not assembled.
      if (p === 'that') return null;
      if (/^(?:thoughts|courage|strength|dust|speed|momentum|information|evidence|data|support|votes)$/.test(obj))
        return null;
      return 'gather';
    }
    if (/^(?:flock|flocks|flocked|flocking)$/.test(v)) {
      if (p === 'of') return null;
      return 'flock';
    }
    if (/^(?:scatter|scatters|scattered|scattering)$/.test(v)) {
      if (/^(?:rumours|rumors|news|ashes|light)$/.test(obj))
        return null;
      return 'scatter';
    }
    if (/^(?:disperse|disperses|dispersed|dispersing)$/.test(v))
      return 'disperse';
    if (/^(?:spread|spreads|spreading)$/.test(v)
      && p === 'out')
      return 'scatter';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Size/shape change the line asserts. Probe 2026-12-25:
 * the whole resize class cast NOTHING — "the river
 * widened", "the road narrowed", "the ice melted", "the
 * balloon expanded", "the shadow lengthened", "the
 * puddle evaporated", "the dough swelled", "the crack
 * deepened" all sat at x/y 0 with no scale track on a
 * nature fallback slide, so the one change the line
 * names never happened (grow/shrink already had the
 * magnitude preset; these verbs were in no list).
 * Resizing is one carrying move in place
 * (planSceneMotion): widening spreads sideways and
 * stays wide, narrowing draws in and stays narrow,
 * melting/thawing sinks and spreads low, expanding/
 * swelling grows to the cap and holds, lengthening
 * stretches out along the ground, shortening draws
 * back along it and stays short, deepening sinks in,
 * evaporating rises and thins away. Scale stays inside
 * the 4% auto cap. Idioms do not resize: a heart
 * melting, hopes evaporating, a market/business
 * expanding, eyes narrowing, choices narrowed down, a
 * crowd swelling (gathering owns that), pride swelling.
 * A transitive physical object still changes ("she
 * melted the butter", "workers widened the road").
 * Freezing is deliberately absent: stillnessScope
 * already owns "froze" as its owner resting. Denied/
 * future/hoped resizing rests via the same
 * clause-scope reading as every verb. */
type ResizeKind = 'widen' | 'narrow' | 'melt' | 'expand'
  | 'lengthen' | 'shorten' | 'deepen' | 'evaporate'
  | 'condense' | 'shallow';
function assertedResize(caption: string): ResizeKind | null {
  const phraseAt = (words: string[], i: number): ResizeKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a noun is an adjective, not the event:
    // melting ice, widening gap, swelling river.
    if (/ing$/.test(v) && p
      && !/^(?:in|on|over|under|with|through|above|below|beside|from|into|across|down|out|away|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Bare noun spellings name the thing, not the change.
    if (/^(?:melt|thaw|swell)$/.test(v)
      && /^(?:the|a|an|that|this)$/.test(prev))
      return null;
    if (/^(?:widen|widens|widened|widening)$/.test(v))
      return 'widen';
    if (/^(?:narrow|narrows|narrowed|narrowing)$/.test(v)) {
      // Eyes narrowing is suspicion; narrowed down is
      // choosing, not a shape drawing in.
      if (before.some(w => /^(?:eyes|eye)$/.test(w))) return null;
      if (p === 'down') return null;
      return 'narrow';
    }
    if (/^(?:melt|melts|melted|melting|thaw|thaws|thawed|thawing)$/.test(v)) {
      // A heart melting / melting her heart is feeling.
      if (before.some(w => /^(?:heart|hearts)$/.test(w))
        || /^(?:heart|hearts)$/.test(obj)) return null;
      return 'melt';
    }
    if (/^(?:expand|expands|expanded|expanding|swell|swells|swelled|swelling|swollen)$/.test(v)) {
      // A market/business expanding and pride swelling are
      // abstract; a crowd swelling is gathering's move.
      if (before.some(w => /^(?:market|markets|business|company|prices|price|economy|trade|heart|chest|crowd|pride)$/.test(w)))
        return null;
      if (/^(?:business|market|operations)$/.test(obj)) return null;
      if (p === 'with' && /^(?:pride|joy|love)$/.test(p2)) return null;
      return 'expand';
    }
    if (/^(?:lengthen|lengthens|lengthened|lengthening)$/.test(v)) {
      if (/^(?:meeting|stay|visit|sentence|list|queue)$/.test(obj))
        return null;
      return 'lengthen';
    }
    // Shortening is lengthening's missing twin (probe
    // 2026-12-25: shortened rope/days/shadows/ladder
    // cast nothing, and "the rope grew shorter" even
    // GREW on the magnitude preset). The carrier form
    // reads at "shorter" after grew/became/got; a
    // comparative label (a shorter rope) and a state
    // (the rope is shorter) rest. Abstract shortening
    // does not draw anything in: shortened the story/
    // visit/sentence, her patience shortened. A
    // participle label rests too: a shortened rope.
    if (v === 'shorter') {
      if (!/^(?:grow|grows|grew|growing|become|becomes|became|get|gets|got|turn|turns|turned)$/.test(prev))
        return null;
      if (before.some(w => /^(?:story|visit|sentence|patience|temper|life|meeting|stay|list|queue|odds)$/.test(w)))
        return null;
      return 'shorten';
    }
    if (/^(?:shorten|shortens|shortened|shortening)$/.test(v)) {
      if (/^(?:meeting|stay|visit|sentence|list|queue|story|stories|life|odds|patience|temper)$/.test(obj)
        || before.some(w => /^(?:patience|temper|life|story)$/.test(w)))
        return null;
      if (v === 'shortened' && p && !det
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly)$/.test(prev)
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
        return null;
      return 'shorten';
    }
    if (/^(?:deepen|deepens|deepened|deepening)$/.test(v)) {
      if (/^(?:voice|understanding|relationship|friendship|love|crisis|mystery|silence|darkness)$/.test(obj)
        || before.some(w => /^(?:voice|silence|darkness|mystery)$/.test(w)))
        return null;
      return 'deepen';
    }
    if (/^(?:evaporate|evaporates|evaporated|evaporating)$/.test(v)) {
      if (before.some(w => /^(?:hopes|hope|fears|fear|anger|support|savings|money|enthusiasm)$/.test(w)))
        return null;
      return 'evaporate';
    }
    // Condensing is evaporating's missing twin and
    // shallowing is deepening's (probe 2026-12-25:
    // steam/vapour/mist condensed, she condensed the
    // milk, the river/pond shallowed and workers
    // shallowed the channel all sat at x/y 0 with no
    // scale track on nature slides). Condensing
    // gathers in and sinks as droplets, shallowing
    // spreads low and thins. Abstract condensing
    // does not gather anything: condensed the story/
    // report/lesson. A participle label rests too:
    // a condensed milk tin, the shallowed channel.
    // The carrier form reads at "shallower" after
    // grew/became/got; a comparative label (a
    // shallower pond) and a state (the pond is
    // shallower) rest, as does the adjective itself
    // (a shallow pond, shallow breathing).
    if (/^(?:condense|condenses|condensed|condensing)$/.test(v)) {
      if (/^(?:story|stories|report|book|text|article|lesson|argument|idea|ideas|speech|history)$/.test(obj)
        || before.some(w => /^(?:story|report|argument|idea)$/.test(w)))
        return null;
      if (v === 'condensed' && p && !det
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly)$/.test(prev)
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
        return null;
      return 'condense';
    }
    if (v === 'shallower') {
      if (!/^(?:grow|grows|grew|growing|become|becomes|became|get|gets|got|turn|turns|turned)$/.test(prev))
        return null;
      if (before.some(w => /^(?:breathing|breath|thinking|analysis|sleep)$/.test(w)))
        return null;
      return 'shallow';
    }
    if (/^(?:shallow|shallows|shallowed|shallowing)$/.test(v)) {
      // The adjective names the state, not the
      // change: a shallow pond, shallow breathing,
      // the shallow end. The verb follows its
      // subject or takes a determiner object
      // (the pond shallowed, workers shallow the
      // channel).
      if (v === 'shallow' && !det && p
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
        return null;
      if (v === 'shallow'
        && /^(?:is|are|was|were|seems|seemed|looks|looked|feels|felt)$/.test(prev))
        return null;
      if (/^(?:breathing|breath|thinking|analysis|sleep)$/.test(obj)
        || before.some(w => /^(?:breathing|breath|thinking|analysis)$/.test(w)))
        return null;
      if (v === 'shallowed' && p && !det
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly)$/.test(prev)
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
        return null;
      return 'shallow';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Opening/closing/healing the line asserts. Probe
 * 2026-12-25: the hinge class had an entrance and
 * nothing else — "the gate opened", "the flower
 * bloomed", "she unfolded the map" rotated in on a
 * track that never moved (x/y 0, no scale) and rotated
 * back out as if closing again; "the buds blossomed",
 * "the seed sprouted", "the egg hatched", "the door
 * shut", "he folded the letter" and "the wound healed"
 * cast no verb at all on a nature slide, and "he rolled
 * up the mat" travelled sideways like a journey. A
 * hinge is one carrying move in place
 * (planSceneMotion): opening swings/spreads outward
 * and stays open, blooming/sprouting/hatching opens
 * upward, closing/folding draws inward and stays
 * shut, healing draws together and settles mended.
 * Idioms do not hinge: opened her heart / the meeting
 * / fire, closed the deal, folded her arms, a love or
 * career blossoming, hatched a plan, a mended
 * relationship. Noun/adjective spellings rest: the
 * open gate, an opening in the wall, blooming flowers,
 * closing time. Denied/future/hoped hinge rests via
 * the same clause-scope reading as every verb. */
type HingeKind = 'open' | 'bloom' | 'close' | 'heal';
function assertedHinge(caption: string): HingeKind | null {
  const phraseAt = (words: string[], i: number): HingeKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a noun is an adjective, not the event:
    // opening gate, blooming flowers, closing time,
    // folding chair, healing wound.
    if (/ing$/.test(v) && p
      && !/^(?:in|on|over|under|with|through|above|below|beside|from|into|across|down|out|up|slowly|steadily|gently|again|still|as|while|and|to)$/.test(p))
      return null;
    // Bare noun/adjective spellings name the state, not
    // the change: the open gate, an opening, the bloom,
    // a fold in the cloth, the close of day.
    if (/^(?:open|opening|bloom|fold|close|shut)$/.test(v)
      && /^(?:the|a|an|that|this)$/.test(prev))
      return null;
    // Swung/burst/cracked open and slammed/pulled shut:
    // the particle is the hinge.
    if (p === 'open'
      && /^(?:swing|swings|swung|burst|bursts|crack|cracks|cracked|split|splits|push|pushes|pushed|pull|pulls|pulled|throw|throws|threw|fling|flings|flung)$/.test(v))
      return 'open';
    if (p === 'shut'
      && /^(?:slam|slams|slammed|pull|pulls|pulled|push|pushes|pushed|swing|swings|swung|snap|snaps|snapped)$/.test(v))
      return 'close';
    // Rolled up/out is folding a flat thing away, not
    // ground travel (the mat/carpet/map/poster), in
    // either order: "rolled up the mat", "the mat
    // rolled up".
    if (/^(?:roll|rolls|rolled|rolling)$/.test(v)
      && /^(?:up|out)$/.test(p)) {
      const flat = /^(?:mat|carpet|rug|poster|map|chart|banner|scroll|sleeves|sleeve|blanket|sheet|towel)$/;
      const after = /^(?:the|a|an|that|this|her|his|their)$/.test(p2)
        ? (words[i + 3] ?? '') : p2;
      if (flat.test(after) || before.some(w => flat.test(w)))
        return 'close';
      return null;
    }
    if (/^(?:open|opens|opened|opening|unlock|unlocks|unlocked|unlocking|unfold|unfolds|unfolded|unfolding|unroll|unrolls|unrolled|unrolling|unwrap|unwraps|unwrapped|unwrapping|reveal|reveals|revealed|revealing)$/.test(v)) {
      // Opened heart/meeting/fire/account and revealed
      // truth/secret are telling or feeling, not a hinge;
      // an institution opening (market/shop/school) is
      // its doors opening and keeps the swing.
      if (/^(?:heart|mind|meeting|session|debate|discussion|conversation|account|fire|truth|secret|secrets|identity|plan|plans)$/.test(obj))
        return null;
      if (before.some(w => /^(?:heart|mind)$/.test(w)))
        return null;
      return 'open';
    }
    if (/^(?:bloom|blooms|bloomed|blooming|blossom|blossoms|blossomed|blossoming|sprout|sprouts|sprouted|sprouting|hatch|hatches|hatched|hatching|bud|buds|budded|budding|germinate|germinates|germinated|germinating)$/.test(v)) {
      // A love/career/idea blossoming and hatching a
      // plan are metaphor; a flower/seed/egg opening is
      // the thing itself. Germinating is sprouting's
      // twin (probe 2026-12-25: the seed germinated,
      // seeds germinated after the rain and she
      // germinated the beans all sat at x/y 0 with no
      // scale track); an idea germinating is metaphor
      // and a germinated seed is a label, not the
      // event.
      if (before.some(w => /^(?:love|friendship|career|business|idea|romance|talent)$/.test(w)))
        return null;
      if (/^(?:plan|plot|scheme|idea)$/.test(obj)) return null;
      if (v === 'germinated' && p && !det
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly)$/.test(prev)
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
        return null;
      return 'bloom';
    }
    if (/^(?:close|closes|closed|closing|shut|shuts|shutting|fold|folds|folded|folding|wrap|wraps|wrapped|wrapping)$/.test(v)) {
      // Closed deal/account/meeting and folded arms are
      // agreement or posture, not a thing shutting; a
      // wound closing is healing, below.
      if (/^(?:deal|agreement|account|meeting|session|arms|arm|hands|hand)$/.test(obj))
        return null;
      if (p === 'under') return null;
      if (before.some(w => /^(?:wound|wounds|crack|cut|scar)$/.test(w)))
        return 'heal';
      return 'close';
    }
    if (/^(?:heal|heals|healed|healing|mend|mends|mended|mending)$/.test(v)) {
      if (/^(?:relationship|divide|rift|heart|hearts|ways)$/.test(obj)
        || before.some(w => /^(?:relationship|divide|rift)$/.test(w)))
        return null;
      return 'heal';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Breaking the line asserts. Probe 2026-12-25: the whole
 * fracture class cast NOTHING — "the wall cracked", "the
 * ice split", "the branch snapped", "she tore the paper",
 * "the glass shattered", "the rope broke", "the dam
 * burst", "the balloon popped" all sat at x/y 0 on a
 * nature fallback slide (wall/ice even slid down and out
 * as if sinking), so the one change the line names never
 * happened and the thing left whole. Breaking is one
 * carrying move in place (planSceneMotion): a crack
 * shifts and tilts a little and stays cracked, a split
 * separates sideways and stays apart, a snap recoils and
 * settles offset, a tear pulls apart downward, a
 * shatter/crumble falls outward and down, a burst/pop
 * swells to the cap then collapses smaller. It ends
 * broken, never returning whole. Idioms do not break:
 * broke the silence/record, news/dawn broke, a heart
 * breaking, cracked a joke, split the bill, snapped at
 * the children, tore through the market (travel),
 * shattered dreams, burst into tears, popped in for a
 * visit. Noun/adjective spellings rest: a crack in the
 * wall, the broken bridge, breaking waves. A transitive
 * physical object still breaks ("he broke the stick").
 * Denied/future/hoped breaking rests via the same
 * clause-scope reading as every verb. */
type BreakKind = 'crack' | 'split' | 'snap' | 'tear'
  | 'shatter' | 'burst';
function assertedBreak(caption: string): BreakKind | null {
  const phraseAt = (words: string[], i: number): BreakKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a noun is an adjective, not the event:
    // breaking waves, cracking ice, tearing paper. An
    // -ing verb takes a particle/preposition or ends the
    // clause ("the wall cracking in the heat").
    if (/ing$/.test(v) && p
      && !/^(?:in|on|over|under|with|through|above|below|beside|from|into|across|apart|down|out|up|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Bare noun spellings name the thing, not the change:
    // a crack/split/snap/tear/break/pop in something.
    if (/^(?:crack|split|snap|tear|break|pop|burst)$/.test(v)
      && /^(?:the|a|an|that|this)$/.test(prev))
      return null;
    // Past-participle adjective before its noun: the
    // broken bridge, torn paper, shattered glass, cracked
    // wall. The same spelling as a verb takes a particle,
    // preposition, adverb or ends the clause.
    if (/^(?:broken|torn|shattered|cracked|snapped|split)$/.test(v)
      && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|beneath|behind|near|from|into|across|apart|down|out|up|off|away|slowly|suddenly|again|still|as|while|and|at|by|for|to)$/.test(p))
      return null;
    if (/^(?:crack|cracks|cracked|cracking|fracture|fractures|fractured|fracturing)$/.test(v)) {
      // Cracked a joke/code and a voice cracking are
      // telling/sound, not a thing fracturing.
      if (/^(?:joke|jokes|code|riddle|case)$/.test(obj)) return null;
      if (before.some(w => /^(?:voice|voices)$/.test(w))) return null;
      return 'crack';
    }
    if (/^(?:split|splits|splitting|cleave|cleaves|clove|cleft)$/.test(v)) {
      // Split the bill/cost and split up are sharing or
      // parting, not a thing separating.
      if (/^(?:bill|cost|difference|hairs|rent|money|profits)$/.test(obj))
        return null;
      if (p === 'up') return null;
      return 'split';
    }
    if (/^(?:snap|snaps|snapped|snapping)$/.test(v)) {
      // Snapped at/back is speech; snapped out of it is
      // waking from a mood, not a thing recoiling.
      if (/^(?:at|back)$/.test(p)) return null;
      if (p === 'out' && p2 === 'of') return null;
      return 'snap';
    }
    if (/^(?:tear|tears|tore|torn|tearing)$/.test(v)) {
      // Tore through/across/along is hurried travel; tears
      // as a noun (tears streamed/fell) is flow's move.
      if (/^(?:through|across|along|past)$/.test(p)) return null;
      if (v === 'tears' && !det) return null;
      if (p === 'away') return null;
      return 'tear';
    }
    if (/^(?:shatter|shatters|shattered|shattering|crumble|crumbles|crumbled|crumbling)$/.test(v)) {
      if (/^(?:dreams|dream|hopes|hope|silence|record|records|confidence|peace)$/.test(obj)
        || before.some(w => /^(?:dreams|hopes|hope)$/.test(w)))
        return null;
      return 'shatter';
    }
    if (/^(?:burst|bursts|bursting|pop|pops|popped|popping)$/.test(v)) {
      // Burst into tears/laughter/song and popped in/out/
      // by/up are feeling or visiting, not a thing bursting.
      if (p === 'into'
        && /^(?:tears|laughter|song|applause|cheers)$/.test(p2))
        return null;
      if (/^(?:pop|pops|popped|popping)$/.test(v)
        && (p === 'up'
          || /^(?:in|out|by|over)$/.test(p)
            && /^(?:for|to|at|again|later|the|a)$/.test(p2)
            && !/^(?:hand|hands|heat|sun|fire|oven|pan)$/
              .test(words[i + 3] ?? ''))) return null;
      if (p === 'with' && /^(?:pride|joy|love|energy)$/.test(p2))
        return null;
      return 'burst';
    }
    if (/^(?:break|breaks|broke|broken|breaking)$/.test(v)) {
      // Broke the silence/record/heart, news/dawn/day
      // breaking, broke free/loose/away/up are telling,
      // feeling or escape — not a thing fracturing. A
      // machine breaking down is the thing itself failing.
      if (/^(?:silence|record|records|heart|hearts|news|promise|rule|rules|law|habit|spell|deadlock|tie|ground|even|free)$/.test(obj))
        return null;
      if (before.some(w => /^(?:heart|hearts|news|dawn|day|morning|silence)$/.test(w)))
        return null;
      if (/^(?:free|loose|away|up|out)$/.test(p)) return null;
      if (p === 'down'
        && !before.some(w => /^(?:car|cars|bus|train|engine|machine|ferry|boat|truck|lorry|generator|pump|lift)$/.test(w))
        && !/^(?:car|bus|train|engine|machine|ferry|boat|truck|generator|pump)$/.test(obj))
        return null;
      return 'snap';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Level change the line asserts. Probe 2026-12-25: the
 * whole fill/empty class cast NOTHING — "the tank filled
 * with water", "she filled the bucket", "the hall filled
 * with people", "the bucket emptied", "the streets
 * emptied", "the tank drained", "she refilled the lamp",
 * "she topped up the kettle" all sat at x/y 0 with no
 * scale track on a nature fallback slide (the tank even
 * slid down and out as if sinking), so the one change
 * the line names — a level rising or falling — never
 * happened. A level change is one carrying move in place
 * (planSceneMotion): filling rises and grows to the cap
 * and stays full, emptying sinks, tilts a little and
 * shrinks and stays empty, draining sinks further and
 * thins. Scale stays inside the 4% auto cap. Idioms do
 * not fill: grief/fear filling a room, eyes filling
 * with tears, a heart filling/emptying, filling a form
 * or a vacancy, feeling drained, draining her energy.
 * Noun/adjective spellings rest: a drain in the yard,
 * the empty bucket, a filling station. A transitive
 * physical object still fills ("she filled the bucket",
 * as with melted butter / broke the stick). Denied/
 * future/hoped level change rests via the same
 * clause-scope reading as every verb. */
type LevelKind = 'fill' | 'empty' | 'drain';
function assertedLevel(caption: string): LevelKind | null {
  const phraseAt = (words: string[], i: number): LevelKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a noun is an adjective, not the event:
    // filling station, emptying hall (as a label).
    if (/ing$/.test(v) && p
      && !/^(?:in|on|over|under|with|through|above|below|beside|from|into|across|down|out|up|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Bare noun spellings name the thing, not the change:
    // a drain in the yard, the fill in the wall.
    if (/^(?:fill|drain)$/.test(v)
      && /^(?:the|a|an|that|this)$/.test(prev))
      return null;
    // Topped up is filling to the brim; top alone is a noun.
    if (/^(?:top|tops|topped|topping)$/.test(v))
      return p === 'up' ? 'fill' : null;
    if (/^(?:fill|fills|filled|filling|refill|refills|refilled|refilling)$/.test(v)) {
      // Grief/fear/silence filling a room and eyes/a heart
      // filling are feeling; filling a form/vacancy/gap is
      // paperwork or a role, not a level rising.
      if (before.some(w => /^(?:grief|fear|sorrow|silence|anger|joy|darkness|eyes|eye|heart|hearts|mind|words|flutter|rustle|music|sound|sounds|noise|laughter|rush|advertisements|news)$/.test(w)))
        return null;
      if (/^(?:form|forms|application|vacancy|post|role|gap|silence|heart|mind|time)$/.test(obj))
        return null;
      if (/^(?:in|out)$/.test(p)) return null;
      if (p === 'with'
        && /^(?:tears|joy|fear|anger|pride|sorrow|grief|love|hope|courage|people|crowd|visitors|children|students)$/.test(p2))
        return null;
      if (before.some(w => /^(?:crowd|people)$/.test(w)))
        return null;
      return 'fill';
    }
    if (/^(?:empty|empties|emptied|emptying)$/.test(v)) {
      // The empty bucket / bucket is empty names a state;
      // bare empty is a verb only with its object named.
      if (v === 'empty' && !det) return null;
      if (before.some(w => /^(?:heart|hearts|mind)$/.test(w)))
        return null;
      if (/^(?:heart|mind)$/.test(obj)) return null;
      if (p === 'of'
        && /^(?:hope|joy|love|meaning|purpose)$/.test(p2))
        return null;
      return 'empty';
    }
    if (/^(?:drain|drains|drained|draining)$/.test(v)) {
      // Feeling drained and draining energy/colour are
      // tiredness, not a level falling.
      if (/^(?:felt|feeling|looked|looks|seems|seemed)$/.test(prev))
        return null;
      if (/^(?:energy|strength|colour|color|life|savings|money)$/.test(obj))
        return null;
      if (before.some(w => /^(?:face|colour|color|savings|money)$/.test(w)))
        return null;
      if (p === 'of'
        && /^(?:energy|strength|colour|color|life)$/.test(p2))
        return null;
      return 'drain';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Settling/clearing the line asserts. Probe 2026-12-25:
 * the atmosphere class cast NOTHING — "the dust settled",
 * "the water settled in the jar", "the fog cleared",
 * "the smoke cleared", "the sky cleared" all sat at x/y 0
 * with no scale track on a nature slide (fog even slid up
 * and down-out), so the one change the line names — the
 * air coming to rest or opening up — never happened.
 * Settling/clearing is one carrying move in place
 * (planSceneMotion): dust/sediment/water sinks gently,
 * compacts a little and stays settled; fog/smoke/sky
 * drifts sideways, lifts and thins and stays clear.
 * Scale stays inside the 4% auto cap. Idioms do not
 * settle: a family settling in a village, a dispute/bill
 * settled, a baby settling, clearing the table/debt/her
 * name/her throat, a room clearing (people leaving),
 * anger dissipating. Noun/adjective spellings rest: a
 * clearing in the forest, settled weather, a clear sky.
 * Denied/future/hoped settling rests via the same
 * clause-scope reading as every verb. */
type SettleKind = 'settle' | 'clear';
function assertedSettle(caption: string): SettleKind | null {
  const phraseAt = (words: string[], i: number): SettleKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a bare noun is an adjective or compound,
    // not the event: settling dust (as a label), clearing
    // sky. An -ing verb takes a determiner object, a
    // particle/preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|from|into|across|down|out|up|slowly|steadily|gently|again|still|as|while|and)$/.test(p))
      return null;
    // Participle before its noun names the state, not the
    // change: settled weather, cleared path (as a label).
    if (/^(?:settled|cleared)$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|from|into|across|down|out|up|at|after|before|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    if (/^(?:settle|settles|settled|settling)$/.test(v)) {
      // A family/person settling is moving home or coming
      // to rest (posture's move); a dispute/bill settled
      // is agreement, not sediment sinking.
      if (p === 'down') return null;
      if (/^(?:dispute|bill|debt|argument|matter|case|account|children|baby|child)$/.test(obj))
        return null;
      if (before.some(w => /^(?:family|families|people|children|villagers|baby|child|she|he|they|we|i|you)$/.test(w)))
        return null;
      return 'settle';
    }
    if (/^(?:clear|clears|cleared|clearing|dissipate|dissipates|dissipated|dissipating)$/.test(v)) {
      // Bare clear/clearing before a noun or after a
      // determiner is the adjective or the forest opening;
      // the bare verb takes its object ("clear the fog").
      if (/^(?:clear|clearing)$/.test(v) && !det) return null;
      if (/^(?:the|a|an|that|this)$/.test(prev)) return null;
      // Clearing the table/debt/name/throat is removing or
      // telling; a room/hall clearing is people leaving;
      // anger dissipating is feeling, not air opening.
      if (/^(?:table|dishes|plates|debt|name|throat|conscience|path|road|way|hurdle|exam|test|check|room|hall|street)$/.test(obj))
        return null;
      if (before.some(w => /^(?:room|hall|street|anger|fear|tension|energy)$/.test(w)))
        return null;
      return 'clear';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Tension change the line asserts. Probe 2026-12-25:
 * the whole tension class cast NOTHING — "the rope
 * stretched across the river", "she stretched the
 * cloth", "the knot tightened", "he tightened the
 * rope", "the grip loosened", "she loosened the knot"
 * all sat at x/y 0 with no scale track on a nature
 * slide (the stretched rope even slid down and out as
 * if sinking), so the one change the line names — a
 * thing pulled taut, drawn tight, or let slack — never
 * happened. Tension is one carrying move in place
 * (planSceneMotion): stretching elongates sideways and
 * stays stretched, tightening draws in toward its
 * anchor and stays tight, loosening/slackening
 * releases outward, sags and stays slack. Scale stays
 * inside the 4% auto cap. Idioms do not tense:
 * stretching the truth/patience/budget, stretching
 * her legs, stretching out on the bed, tightening
 * security/the budget/her belt, loosening her tongue
 * or the rules, a pace slackening. Noun/adjective
 * spellings rest: a stretch of road, the stretched
 * cloth (as a label). A transitive physical object
 * still tenses ("she loosened the knot"). Denied/
 * future/hoped tension rests via the same clause-scope
 * reading as every verb. */
type TensionKind = 'stretch' | 'tighten' | 'loosen';
function assertedTension(caption: string): TensionKind | null {
  const phraseAt = (words: string[], i: number): TensionKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a bare noun is an adjective or compound,
    // not the event: stretching rope (as a label). An
    // -ing verb takes a determiner object, a particle/
    // preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle before its noun names the state, not the
    // change: the stretched cloth, a tightened knot.
    if (/^(?:stretched|tightened|loosened|slackened)$/.test(v)
      && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // Bare noun spelling names the extent, not the change:
    // a stretch of road.
    if (v === 'stretch'
      && /^(?:the|a|an|that|this)$/.test(prev))
      return null;
    if (/^(?:stretch|stretches|stretched|stretching)$/.test(v)) {
      // Stretching truth/patience/budget/rules or her
      // legs/arms is telling or posture; stretching out
      // on the bed is reclining; stretching over years
      // is duration; stretched thin is resources.
      if (/^(?:truth|patience|budget|money|rules|law|point|meaning|legs|leg|arms|arm|back|neck|imagination|credibility)$/.test(obj))
        return null;
      if (p === 'thin') return null;
      if (p === 'out'
        && before.some(w => /^(?:she|he|they|we|i|you|cat|dog)$/.test(w)))
        return null;
      if (p === 'over'
        && /^(?:years|months|weeks|days|hours|decades)$/.test(p2))
        return null;
      return 'stretch';
    }
    if (/^(?:tighten|tightens|tightened|tightening|tauten|tautens|tautened|tautening)$/.test(v)) {
      // Tightening security/budget/rules or her belt is
      // policy or austerity, not a thing drawn tight.
      if (/^(?:security|budget|rules|law|controls|restrictions|belt|belts|spending)$/.test(obj))
        return null;
      if (before.some(w => /^(?:security|budget|rules|restrictions)$/.test(w)))
        return null;
      return 'tighten';
    }
    if (/^(?:loosen|loosens|loosened|loosening|slacken|slackens|slackened|slackening)$/.test(v)) {
      // Loosening her tongue/the rules and a pace or rain
      // slackening are telling, policy or weather easing.
      if (/^(?:tongue|rules|law|restrictions|controls|policy)$/.test(obj))
        return null;
      if (before.some(w => /^(?:pace|speed|rain|wind|rules|restrictions)$/.test(w)))
        return null;
      return 'loosen';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Consistency change the line asserts. Probe 2026-12-25:
 * the whole texture class cast NOTHING — "the clay
 * hardened in the sun", "the butter softened near the
 * stove", "the soup thickened", "he thinned the paint"
 * all sat at x/y 0 with no scale track on a nature
 * slide (the clay even popped and slid up-out, the
 * thinned paint slid down-out as if sinking), so the
 * one change the line names — a thing setting firm,
 * going soft, growing dense or running thin — never
 * happened. Consistency is one carrying move in place
 * (planSceneMotion): hardening settles upright, compacts
 * and stays firm, softening sags, spreads and stays
 * soft, thickening rises, grows to the cap and stays
 * dense, thinning spreads sideways, sinks and stays
 * thin. Scale stays inside the 4% auto cap. Idioms do
 * not change consistency: a heart/voice softening,
 * attitudes hardening, a plot thickening, a crowd
 * thinning. Noun/adjective spellings rest: a hardened
 * clay pot, the softened butter, thin soup. A
 * transitive physical object still changes ("she
 * thickened the sauce"). Denied/future/hoped change
 * rests via the same clause-scope reading as every
 * verb. */
type TextureKind = 'harden' | 'soften' | 'thicken' | 'thin';
function assertedTexture(caption: string): TextureKind | null {
  const phraseAt = (words: string[], i: number): TextureKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a bare noun is an adjective or compound,
    // not the event: hardening clay (as a label). An
    // -ing verb takes a determiner object, a particle/
    // preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle before its noun names the state, not the
    // change: a hardened clay pot, the softened butter.
    if (/^(?:hardened|softened|thickened|thinned)$/.test(v)
      && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    if (/^(?:harden|hardens|hardened|hardening)$/.test(v)) {
      // Attitudes/a heart/a resolve hardening is feeling
      // or policy, not a thing setting firm.
      if (/^(?:heart|hearts|resolve|stance|position|attitudes|views)$/.test(obj))
        return null;
      if (before.some(w => /^(?:attitudes|views|heart|hearts|resolve|stance)$/.test(w)))
        return null;
      return 'harden';
    }
    if (/^(?:soften|softens|softened|softening)$/.test(v)) {
      // A heart/voice/tone softening and softening the
      // blow are feeling or telling, not a thing going
      // soft where it stands.
      if (/^(?:heart|hearts|voice|tone|stance|blow|impact|words|gaze|expression)$/.test(obj))
        return null;
      if (before.some(w => /^(?:heart|hearts|voice|tone|gaze|expression|stance)$/.test(w)))
        return null;
      return 'soften';
    }
    if (/^(?:thicken|thickens|thickened|thickening)$/.test(v)) {
      // A plot/mystery thickening is story, not density.
      if (/^(?:plot|mystery)$/.test(obj)) return null;
      if (before.some(w => /^(?:plot|mystery)$/.test(w)))
        return null;
      return 'thicken';
    }
    if (/^(?:thin|thins|thinned|thinning)$/.test(v)) {
      // Bare thin is the adjective ("thin soup stood");
      // the verb takes its object ("thin the paint").
      if (v === 'thin' && !det) return null;
      // A crowd/ranks thinning is people leaving, not a
      // thing running thin.
      if (/^(?:crowd|ranks|herd|flock)$/.test(obj))
        return null;
      if (before.some(w => /^(?:crowd|ranks)$/.test(w)))
        return null;
      return 'thin';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Light change the line asserts. Probe 2026-12-25:
 * the whole light class cast NOTHING — "the sky
 * darkened", "the lamp brightened", "the lantern
 * dimmed", "she dimmed the lamp" all sat at x/y 0
 * with no scale track on nature casts (the lamp even
 * popped and slid up-out, as if leaving brighter), so
 * the one change the line names — light failing,
 * growing or being turned down — never happened.
 * Light is one carrying move in place
 * (planSceneMotion): brightening lifts, grows to the
 * cap and stays bright, darkening sinks, compacts
 * and stays dark, dimming settles lower, shrinks and
 * stays dim. Scale stays inside the 4% auto cap.
 * Idioms do not change light: a face/mood/eyes
 * brightening or darkening, prospects dimming.
 * Adjective spellings rest: a darkened room, the
 * dimmed lamp, dim light. A transitive physical
 * object still changes ("she dimmed the lamp").
 * Denied/future/hoped change rests via the same
 * clause-scope reading as every verb. */
type LightKind = 'darken' | 'brighten' | 'dim';
function assertedLight(caption: string): LightKind | null {
  const phraseAt = (words: string[], i: number): LightKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    const after = words.slice(i + 1, i + 5);
    // -ing before a bare noun is an adjective or compound,
    // not the event: darkening sky (as a label). An
    // -ing verb takes a determiner object, a particle/
    // preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle before its noun names the state, not the
    // change: a darkened room, the brightened lamp.
    if (/^(?:darkened|brightened|dimmed)$/.test(v)
      && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // A face/mood/eyes/spirits/prospects changing is
    // feeling or fortune, not light where it stands —
    // including "the light dimmed in her eyes".
    if (/^(?:face|faces|mood|eyes|eye|spirits|prospects|future|outlook|hopes|hope|expression|smile)$/.test(obj))
      return null;
    if (before.some(w => /^(?:face|faces|mood|eyes|eye|spirits|prospects|future|outlook|hopes|hope|expression|smile)$/.test(w)))
      return null;
    if (after.some(w => /^(?:eyes|eye)$/.test(w))
      && before.some(w => /^(?:light|lights)$/.test(w)))
      return null;
    if (/^(?:darken|darkens|darkened|darkening)$/.test(v))
      return 'darken';
    if (/^(?:brighten|brightens|brightened|brightening)$/.test(v))
      return 'brighten';
    if (/^(?:dim|dims|dimmed|dimming)$/.test(v)) {
      // Bare dim is the adjective ("dim light stood");
      // the verb takes its object ("dim the lamp") or
      // a particle/preposition ("dimmed in the wind").
      if (v === 'dim' && !det) return null;
      return 'dim';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Temperature change the line asserts. Probe 2026-12-25:
 * the whole temperature class cast NOTHING — "the tea
 * warmed", "she warmed the milk", "the soup heated",
 * "the water boiled", "the tea cooled", "he chilled
 * the bottles" all sat at x/y 0 with no scale track on
 * nature casts (the heated soup even popped and slid
 * up-out, the boiled water slid down-out as if sinking),
 * so the one change the line names — a thing growing
 * warm, hot, boiling, cool or chilled — never happened.
 * Temperature is one carrying move in place
 * (planSceneMotion): warming lifts gently and stays
 * warm, heating lifts further, grows to the cap and
 * stays hot, boiling lifts most with a bubbling tilt
 * and stays at the boil, cooling sinks, compacts and
 * stays cool, chilling settles lower, shrinks and
 * stays chilled. Scale stays inside the 4% auto cap.
 * Idioms do not change temperature: a heart warming,
 * relations cooling, an argument heating up, blood
 * boiling, chilling out. Adjective/noun spellings
 * rest: warm tea, the boiled eggs, a chill in the
 * air. A transitive physical object still changes
 * ("she warmed the milk", "warmed up the soup").
 * Freezing is deliberately excluded: "froze" already
 * belongs to stillnessScope's owner resting.
 * Denied/future/hoped change rests via the same
 * clause-scope reading as every verb. */
type TemperatureKind = 'warm' | 'heat' | 'boil' | 'cool' | 'chill';
function assertedTemperature(caption: string): TemperatureKind | null {
  const phraseAt = (words: string[], i: number): TemperatureKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', p3 = words[i + 3] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Particle phrasals carry their object after the
    // particle: warmed up the soup, cooled down the
    // milk, boiled down the sauce.
    const particle = /^(?:up|down|off|over)$/.test(p);
    const particleDet = particle
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2);
    const obj = particleDet ? p3 : det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    const after = words.slice(i + 1, i + 5);
    // -ing before a bare noun is an adjective or compound,
    // not the event: boiling water (as a label), a
    // chilling wind. An -ing verb takes a determiner
    // object, a particle/preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|off|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle before its noun names the state, not the
    // change: the boiled eggs, warmed milk, chilled
    // bottles — including before a particle label
    // ("warmed up soup" as a dish, not the event).
    if (/^(?:warmed|heated|boiled|cooled|chilled)$/.test(v)) {
      if (particle && p2 && !particleDet
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p2))
        return null;
      if (p && !det && !particle
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|off|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
        return null;
    }
    // Bare warm/cool/chill/heat/boil before a bare noun
    // is the adjective or noun ("warm tea stood", "a
    // chill in the air", "the heat rose"); the verb
    // takes a determiner object, a particle/preposition,
    // or ends the clause after its subject. A be-verb
    // before it names the state, not the change.
    if (/^(?:warm|heat|boil|cool|chill)$/.test(v)) {
      if (/^(?:is|was|are|were|feels|felt|looks|looked|seems|seemed|a|an|the)$/.test(prev)
        && !det) return null;
      if (p && !det && !particle
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|off|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
        return null;
    }
    if (/^(?:warm|warms|warmed|warming)$/.test(v)) {
      // A heart warming and warming to an idea are
      // feeling, not a thing growing warm; warming up
      // with a people subject is exercise, not heat.
      if (/^(?:heart|hearts)$/.test(obj)) return null;
      if (before.some(w => /^(?:heart|hearts)$/.test(w)))
        return null;
      if (p === 'to') return null;
      if (p === 'up' && !particleDet
        && before.some(w => /^(?:she|he|they|children|players|athletes|singers|dancers|crowd|audience)$/.test(w)))
        return null;
      return 'warm';
    }
    if (/^(?:heat|heats|heated|heating)$/.test(v)) {
      // An argument/debate heating up and heated words
      // are telling, not a thing growing hot.
      if (/^(?:argument|debate|discussion|words|exchange)$/.test(obj))
        return null;
      if (before.some(w => /^(?:argument|debate|discussion|words|exchange)$/.test(w)))
        return null;
      return 'heat';
    }
    if (/^(?:boil|boils|boiled|boiling)$/.test(v)) {
      // Blood boiling, boiling with anger and boiling
      // down to a point are feeling or telling; boiling
      // down a sauce is the physical reduction.
      if (before.some(w => /^(?:blood|anger)$/.test(w)))
        return null;
      if (after.some(w => /^(?:anger|rage)$/.test(w)))
        return null;
      if (p === 'down' && !particleDet) return null;
      return 'boil';
    }
    if (/^(?:cool|cools|cooled|cooling)$/.test(v)) {
      // Relations cooling and cooling anger are feeling
      // or diplomacy, not a thing growing cool.
      if (/^(?:relations|relationship|anger|tempers|temper)$/.test(obj))
        return null;
      if (before.some(w => /^(?:relations|relationship|anger|tempers|temper)$/.test(w)))
        return null;
      return 'cool';
    }
    if (/^(?:chill|chills|chilled|chilling)$/.test(v)) {
      // Chilling out and chilled to the bone are rest
      // or feeling, not a thing being chilled.
      if (p === 'out' || p === 'to') return null;
      return 'chill';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Moisture change the line asserts. Probe 2026-12-25:
 * the whole moisture class cast NOTHING — "the clothes
 * dried on the line", "she dried the clothes", "the
 * pond dried up", "the rain wetted the roof", "the dew
 * dampened the grass", "he moistened the soil", "the
 * sponge soaked up the water" all sat at x/y 0 with no
 * scale track on nature casts (the dried clothes even
 * popped and slid up-out, the soaked ground slid
 * down-out), so the one change the line names — a thing
 * losing or taking on water — never happened. Moisture
 * is one carrying move in place (planSceneMotion):
 * drying lifts as it lightens, shrinks and stays dry,
 * wetting sinks, spreads and stays wet, dampening and
 * moistening sink less and stay damp/moist, soaking
 * sinks most, spreads widest, grows to the cap and
 * stays soaked. Scale stays inside the 4% auto cap.
 * Idioms do not change moisture: drying tears, a throat
 * drying with fear, funds drying up, dampening spirits,
 * eyes dampening, soaking up the sun. A leaking tap or
 * roof wetting the floor stays flow's established
 * reading, not a moisture move on the source. Adjective
 * spellings rest: dry leaves, the dried fish, wet
 * clothes, the wet season, a damp wall. A transitive
 * physical object still changes ("she dried the
 * clothes", "soaked the rice"). Denied/future/hoped
 * change rests via the same clause-scope reading as
 * every verb. */
type MoistureKind = 'dry' | 'wet' | 'dampen' | 'moisten'
  | 'soak';
function assertedMoisture(caption: string): MoistureKind | null {
  const phraseAt = (words: string[], i: number): MoistureKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '', p3 = words[i + 3] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Particle phrasals carry their object after the
    // particle: dried up the pond bed, soaked up the
    // water, dried out the cloth.
    const particle = /^(?:up|out|off)$/.test(p);
    const particleDet = particle
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2);
    const obj = particleDet ? p3 : det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a bare noun is an adjective or compound,
    // not the event: drying clothes (as a label), a
    // soaking cloth. An -ing verb takes a determiner
    // object, a particle/preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|off|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle before its noun names the state, not the
    // change: the dried fish, soaked rice, dampened
    // grass — including before a particle label ("dried
    // up pond" as a place, not the event).
    if (/^(?:dried|wetted|dampened|moistened|soaked)$/.test(v)) {
      if (particle && p2 && !particleDet
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p2))
        return null;
      if (p && !det && !particle
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|off|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
        return null;
    }
    // Bare dry/wet before a bare noun is the adjective
    // ("dry leaves covered the path", "wet clothes
    // hung"); a be-verb before it names the state, not
    // the change. The verb takes a determiner object, a
    // particle/preposition, or ends the clause.
    if (/^(?:dry|wet)$/.test(v)) {
      if (/^(?:is|was|are|were|feels|felt|looks|looked|seems|seemed|a|an|the)$/.test(prev)
        && !det) return null;
      if (p && !det && !particle
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|off|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
        return null;
    }
    if (/^(?:dry|dries|dried|drying)$/.test(v)) {
      // Drying tears and a throat/mouth drying are
      // feeling; funds drying up is money; a person
      // drying up/out is speech or recovery, not water
      // leaving a thing where it stands.
      if (/^(?:tears|eyes|eye|throat|mouth|funds|money|savings|income)$/.test(obj))
        return null;
      if (before.some(w => /^(?:tears|eyes|eye|throat|mouth|funds|money|savings|income)$/.test(w)))
        return null;
      if (particle && !particleDet
        && before.some(w => /^(?:she|he|they|we|i|you)$/.test(w)))
        return null;
      return 'dry';
    }
    if (/^(?:wet|wets|wetted|wetting)$/.test(v)) {
      // A dripping tap or a leak wetting the floor is
      // flow's established reading (the source does not
      // take on water); wetting her lips and eyes wet
      // with tears are feeling, not a thing getting wet.
      if (before.some(w => /^(?:tap|leak|dripping|drip|pipe)$/.test(w)))
        return null;
      if (/^(?:lips|eyes|eye)$/.test(obj)) return null;
      if (before.some(w => /^(?:eyes|eye)$/.test(w)))
        return null;
      return 'wet';
    }
    if (/^(?:dampen|dampens|dampened|dampening)$/.test(v)) {
      // Dampening spirits/enthusiasm and eyes dampening
      // are feeling, not a thing growing damp.
      if (/^(?:spirits|spirit|enthusiasm|mood|hopes|hope|ardour|ardor)$/.test(obj))
        return null;
      if (before.some(w => /^(?:eyes|eye|spirits|enthusiasm|mood)$/.test(w)))
        return null;
      return 'dampen';
    }
    if (/^(?:moisten|moistens|moistened|moistening)$/.test(v)) {
      // Eyes moistening are feeling, not soil taking
      // on water where it stands.
      if (before.some(w => /^(?:eyes|eye)$/.test(w)))
        return null;
      return 'moisten';
    }
    if (/^(?:soak|soaks|soaked|soaking)$/.test(v)) {
      // Soaking up the sun/atmosphere/knowledge is
      // enjoying or learning, not a thing taking on
      // water where it stands.
      if (/^(?:sun|atmosphere|knowledge|culture|praise|attention)$/.test(obj))
        return null;
      return 'soak';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Ageing change the line asserts. Probe 2026-12-25:
 * the whole ageing class cast NOTHING — "the mangoes
 * ripened", "the flowers wilted", "the seedlings
 * withered", "the fruit rotted", "the gate rusted",
 * "the cloth yellowed", "her cheeks reddened", "his
 * face paled", "her hair greyed" all sat at x/y 0
 * with no scale track on nature casts (the tarnished
 * lamp even popped and slid up-out, the old man slid
 * left as if travelling), so the one change the line
 * names — a thing ripening, wilting, decaying,
 * ageing or changing colour — never happened.
 * Ageing is one carrying move in place
 * (planSceneMotion): ripening lifts, grows to the
 * cap and stays ripe, wilting droops, tilts and
 * stays wilted, decaying sinks, shrinks and stays
 * decayed, ageing settles lower, compacts and stays
 * aged, reddening lifts and grows slightly, paling
 * sinks and shrinks. Scale stays inside the 4% auto
 * cap. Idioms do not age: hopes withering,
 * reddening with embarrassment, paling beside a
 * comparison. Adjective/noun spellings rest: ripe
 * mangoes, the wilted flowers, rust on the gate.
 * Fading is deliberately excluded: it already
 * belongs to the magnitude decline reading.
 * Denied/future/hoped change rests via the same
 * clause-scope reading as every verb. */
type AgeingKind = 'ripen' | 'wilt' | 'decay' | 'age'
  | 'redden' | 'pale';
function assertedAgeing(caption: string): AgeingKind | null {
  const phraseAt = (words: string[], i: number): AgeingKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    const after = words.slice(i + 1, i + 5);
    // -ing before a bare noun is an adjective or
    // compound, not the event: wilting flowers (as a
    // label), ageing parents. An -ing verb takes a
    // determiner object, a particle/preposition, or
    // ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle before its noun names the state, not
    // the change: the wilted flowers, aged parents,
    // rusted gate.
    if (/^(?:ripened|wilted|withered|rotted|decayed|rusted|tarnished|aged|greyed|grayed|yellowed|reddened|paled)$/.test(v)
      && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // Bare ripe/age/rust/pale before a bare noun is
    // the adjective or noun ("ripe mangoes hung",
    // "rust covered the gate", "pale light stood");
    // the verb takes a determiner object, a particle/
    // preposition, or ends the clause after its
    // subject. A be-verb before it names the state.
    if (/^(?:ripen|age|rust|pale)$/.test(v)) {
      if (/^(?:is|was|are|were|feels|felt|looks|looked|seems|seemed|a|an|the)$/.test(prev)
        && !det) return null;
      if (p && !det
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
        return null;
    }
    if (/^(?:ripen|ripens|ripened|ripening)$/.test(v))
      return 'ripen';
    if (/^(?:wilt|wilts|wilted|wilting|wither|withers|withered|withering)$/.test(v)) {
      // Hopes/spirits withering are feeling, not a
      // plant drooping where it stands.
      if (before.some(w => /^(?:hopes|hope|spirits|spirit|enthusiasm|dreams|dream)$/.test(w)))
        return null;
      return 'wilt';
    }
    if (/^(?:rot|rots|rotted|rotting|decay|decays|decayed|decaying|rust|rusts|rusted|rusting|tarnish|tarnishes|tarnished|tarnishing)$/.test(v)) {
      // A reputation tarnishing is telling, not a
      // thing decaying where it stands.
      if (before.some(w => /^(?:reputation|image|name)$/.test(w)))
        return null;
      if (/^(?:reputation|image|name)$/.test(obj))
        return null;
      return 'decay';
    }
    if (/^(?:age|ages|aged|ageing|aging|grey|greys|greyed|greying|gray|grays|grayed|graying|yellow|yellows|yellowed|yellowing)$/.test(v)) {
      // Bare yellow before a noun is the colour
      // adjective ("yellow flowers stood"); the verb
      // takes a particle/preposition or ends the
      // clause.
      if (/^(?:yellow|grey|gray)$/.test(v) && p && !det
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
        return null;
      return 'age';
    }
    if (/^(?:redden|reddens|reddened|reddening)$/.test(v)) {
      // Reddening with embarrassment/shame is feeling
      // named as such, not colour where it stands;
      // cheeks reddening in the cold still change.
      if (after.some(w => /^(?:embarrassment|shame)$/.test(w)))
        return null;
      return 'redden';
    }
    if (/^(?:pale|pales|paled|paling)$/.test(v)) {
      // Paling beside/in comparison is telling, not
      // a face losing colour where it stands.
      if (/^(?:beside|before|against)$/.test(p)
        || after.some(w => /^(?:comparison)$/.test(w)))
        return null;
      return 'pale';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Flame change the line asserts. Probe 2026-12-25:
 * the whole ignition/extinction class cast NOTHING —
 * "she lit the lamp", "the fire caught in the dry
 * grass", "she blew out the candle", "he extinguished
 * the flame", "she kindled the hearth fire" all sat at
 * x/y 0 with no scale track on nature casts (the lit
 * lamp popped and slid up-out as if departing, the
 * extinguished flame popped too), and "the candle went
 * out in the wind" travelled right 2.34 as if the
 * candle itself journeyed — so the one change the line
 * names, a flame catching or going out, never happened
 * and its opposite (departure) did. Flame is one
 * carrying move in place (planSceneMotion): igniting
 * lifts, leans and grows to the cap and stays lit,
 * extinguishing bends, sinks, shrinks and stays out,
 * a fire dying down sinks further and slower and stays
 * dead. Scale stays inside the 4% auto cap. Idioms do
 * not catch or go out: eyes/face lighting up, kindled
 * hope, ignited debate, extinguished hope, a person or
 * the tide going out, a person dying, a tyre blowing
 * out, putting out a hand or the cat. Adjective/noun
 * spellings rest: the lit lamp, light rain, the light
 * in the window. Denied/future/hoped change rests via
 * the same clause-scope reading as every verb. */
type FlameKind = 'ignite' | 'extinguish' | 'die';
function assertedFlame(caption: string): FlameKind | null {
  const FLAME = /^(?:fire|flame|flames|candle|candles|lamp|lamps|lantern|lanterns|light|lights|match|matches|stove|hearth|torch|torches|wick|ember|embers|bonfire|campfire)$/;
  const phraseAt = (words: string[], i: number): FlameKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // Object after a phrasal particle: blew/put OUT
    // the candle — the particle is not the object.
    const particleObj = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
      ? (words[i + 3] ?? '') : p2;
    const before = words.slice(Math.max(0, i - 4), i);
    const after = words.slice(i + 1, i + 5);
    const flameBefore = before.some(w => FLAME.test(w));
    // -ing before a bare noun is an adjective or
    // compound, not the event: lighting candles (as a
    // label), dying embers. An -ing verb takes a
    // determiner object, a particle/preposition, or
    // ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Igniting: light/lit/kindle/ignite a flame thing,
    // a thing catching fire/alight, setting fire to /
    // setting a thing alight, flames flaring.
    if (/^(?:light|lights|lit|lighting)$/.test(v)) {
      // Eyes/face/smile lighting up is feeling; the lit
      // lamp / well lit room names the state.
      if (before.some(w => /^(?:eyes|eye|face|smile|room)$/.test(w))
        && p === 'up' && !FLAME.test(obj)) return null;
      if (v === 'lit' && p && !det && p !== 'up'
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|well|brightly|dimly)$/.test(prev)
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
        return null;
      if (/^(?:well|brightly|dimly)$/.test(prev)) return null;
      // Bare light/lights is the noun unless it takes a
      // flame object ("light the stove", "lights
      // candles"); the light in the window rests.
      if (/^(?:light|lights)$/.test(v)
        && !(det && FLAME.test(obj)) && !FLAME.test(p))
        return null;
      return 'ignite';
    }
    if (/^(?:kindle|kindles|kindled|kindling|ignite|ignites|ignited|igniting)$/.test(v)) {
      // Kindled hope / ignited debate is telling, not a
      // flame catching where it stands.
      if (/^(?:hope|hopes|interest|spirit|debate|protest|protests|anger|passion|curiosity|imagination)$/.test(obj)
        || before.some(w => /^(?:debate|protest|protests|anger|hope)$/.test(w)))
        return null;
      return 'ignite';
    }
    if (/^(?:catch|catches|caught|catching)$/.test(v)) {
      if (p === 'fire' || p === 'alight' || flameBefore)
        return 'ignite';
      return null;
    }
    if (/^(?:set|sets|setting)$/.test(v)) {
      if (p === 'fire' || after.some(w => w === 'alight'))
        return 'ignite';
      return null;
    }
    if (/^(?:burst|bursts|bursting)$/.test(v)) {
      if (after.some(w => /^(?:flames|flame)$/.test(w)))
        return 'ignite';
      return null;
    }
    if (/^(?:flare|flares|flared|flaring)$/.test(v)) {
      // Tempers/pain flaring is feeling; flames flaring
      // is the fire catching higher.
      if (flameBefore) return 'ignite';
      return null;
    }
    // Extinguishing: extinguish/douse/snuff/blow/put
    // out a flame thing.
    if (/^(?:extinguish|extinguishes|extinguished|extinguishing)$/.test(v)) {
      if (/^(?:hope|hopes|debt|debts|light|claim|claims)$/.test(obj)
        && !FLAME.test(obj)) return null;
      if (/^(?:hope|hopes)$/.test(obj)) return null;
      return 'extinguish';
    }
    if (/^(?:douse|douses|doused|dousing|snuff|snuffs|snuffed|snuffing)$/.test(v)) {
      if (FLAME.test(obj) || after.some(w => FLAME.test(w)))
        return 'extinguish';
      return null;
    }
    if (/^(?:blow|blows|blew|blowing)$/.test(v)) {
      // A tyre blowing out bursts; blowing out a candle
      // ends its flame where it stands.
      if (before.some(w => /^(?:tyre|tire|tyres|tires)$/.test(w)))
        return null;
      if ((p === 'out' && FLAME.test(particleObj))
        || (FLAME.test(obj) && after.some(w => w === 'out')))
        return 'extinguish';
      return null;
    }
    if (/^(?:put|puts|putting)$/.test(v)) {
      // Putting out a hand or the cat is not putting
      // out the lamp.
      if (p === 'out' && FLAME.test(particleObj))
        return 'extinguish';
      return null;
    }
    // Going/dying/burning out: only a flame subject
    // goes out — a person or the tide going out
    // travels, a person dying is grief, not a flame.
    if (/^(?:go|goes|went|gone|going)$/.test(v)) {
      if (p === 'out' && flameBefore) return 'extinguish';
      return null;
    }
    if (/^(?:die|dies|died|dying)$/.test(v)) {
      if (flameBefore) return 'die';
      return null;
    }
    if (/^(?:burn|burns|burned|burnt|burning)$/.test(v)) {
      if (p === 'out' && flameBefore) return 'die';
      return null;
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Strength change the line asserts. Probe 2026-12-25:
 * the whole strength class cast NOTHING — "workers
 * strengthened the bridge", "the embankment weakened
 * in the flood", "villagers fortified the river bank",
 * "engineers reinforced the school roof", "the rope
 * weakened under the load" all sat at x/y 0 with no
 * scale track on nature casts (the strengthened bridge
 * slid left, the reinforced roof rotated in and out),
 * so the one change the line names — a thing made
 * stronger or weaker where it stands — never happened.
 * Strength is one carrying move in place
 * (planSceneMotion): strengthening lifts, straightens
 * and grows toward the cap and stays strong,
 * fortifying spreads wider, settles onto its base and
 * stays fortified, reinforcing straightens from a lean
 * and stays reinforced, weakening sags, tilts, shrinks
 * and stays weak. Scale stays inside the 4% auto cap.
 * Idioms do not strengthen: a resolve/argument/case/
 * bond strengthening, a currency/economy weakening, a
 * message reinforcing a warning or a belief.
 * Adjective spellings rest: the strengthened bridge,
 * weakened ropes, fortified wine, reinforced concrete
 * (the material label). A transitive physical object
 * still strengthens ("she strengthened the fence").
 * Denied/future/hoped change rests via the same
 * clause-scope reading as every verb. */
type StrengthKind = 'strengthen' | 'fortify'
  | 'reinforce' | 'weaken';
function assertedStrength(caption: string): StrengthKind | null {
  const ABSTRACT = /^(?:resolve|determination|argument|arguments|case|bond|bonds|relationship|relationships|position|hand|currency|dollar|rupee|economy|message|messages|warning|warnings|idea|ideas|belief|beliefs|hope|hopes|spirit|faith|claim|claims|stereotype|stereotypes|impression|view|views|feeling|feelings)$/;
  const phraseAt = (words: string[], i: number): StrengthKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a bare noun is an adjective or
    // compound, not the event: strengthening exercises,
    // weakening ropes (as a label). An -ing verb takes
    // a determiner object, a particle/preposition, or
    // ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle before its noun names the state or the
    // material, not the change: the strengthened
    // bridge, weakened ropes, fortified wine,
    // reinforced concrete.
    if (/^(?:strengthened|weakened|fortified|reinforced)$/.test(v)
      && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // An abstract subject or object is telling, not a
    // thing gaining or losing strength where it stands.
    if (ABSTRACT.test(obj)
      || before.some(w => ABSTRACT.test(w)))
      return null;
    if (/^(?:strengthen|strengthens|strengthened|strengthening)$/.test(v))
      return 'strengthen';
    if (/^(?:fortify|fortifies|fortified|fortifying)$/.test(v))
      return 'fortify';
    if (/^(?:reinforce|reinforces|reinforced|reinforcing)$/.test(v))
      return 'reinforce';
    if (/^(?:weaken|weakens|weakened|weakening)$/.test(v))
      return 'weaken';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Cleanliness change the line asserts. Probe
 * 2026-12-25: the whole cleanliness class cast
 * NOTHING — "she cleaned the courtyard", "workers
 * cleaned the canal", "she polished the brass lamp",
 * "mud dirtied the floor", "the cloth stained in the
 * dye" all sat at x/y 0 with no scale track on nature
 * casts (the polished lamp even popped and slid up
 * out), so the one change the line names — a thing
 * made clean or dirty where it stands — never
 * happened. Cleanliness is one carrying move in place
 * (planSceneMotion): cleaning sweeps across, lifts
 * and stays clean, washing rocks side to side as it
 * lifts and stays washed, polishing turns toward the
 * light, grows toward the cap and stays polished,
 * dirtying sinks, tilts and spreads and stays dirty,
 * staining spreads wider, sinks and stays stained.
 * Scale stays inside the 4% auto cap. Idioms do not
 * clean: cleaning up his act, washing her hands of
 * it, a polished performance, a stained reputation,
 * scrubbing the plan. Adjective/noun spellings rest:
 * clean water, the cleaned room, washed clothes, a
 * polished lamp, stained cloth, dirty money, the
 * wash, a stain. A transitive physical object still
 * cleans (\"she cleaned the courtyard\"). Denied/
 * future/hoped change rests via the same clause-scope
 * reading as every verb. */
type CleanlinessKind = 'clean' | 'wash' | 'polish'
  | 'dirty' | 'stain';
function assertedCleanliness(caption: string): CleanlinessKind | null {
  const ABSTRACT = /^(?:act|record|records|reputation|name|conscience|performance|speech|manners|plan|plans|mission|savings|image|history|honour|honor|character|past)$/;
  const phraseAt = (words: string[], i: number): CleanlinessKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // Object after a particle: cleaned UP the room,
    // washed UP the dishes — the particle is not the
    // object.
    const particleObj = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
      ? (words[i + 3] ?? '') : p2;
    const before = words.slice(Math.max(0, i - 4), i);
    const after = words.slice(i + 1, i + 5);
    // -ing before a bare noun is an adjective or
    // compound, not the event: cleaning supplies,
    // washing machine, polishing cloth. An -ing verb
    // takes a determiner object, a particle/
    // preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle before its noun names the state, not
    // the change: the cleaned room, washed clothes,
    // a polished lamp, stained cloth, dirtied floor.
    if (/^(?:cleaned|washed|scrubbed|rinsed|polished|dirtied|stained|soiled)$/.test(v)
      && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // An abstract subject or object is telling, not a
    // thing made clean or dirty where it stands.
    if (ABSTRACT.test(obj) || ABSTRACT.test(particleObj)
      || before.some(w => ABSTRACT.test(w)))
      return null;
    if (/^(?:clean|cleans|cleaned|cleaning)$/.test(v)) {
      // Bare clean before a noun is the adjective
      // (clean water); the verb takes a determiner
      // object or a particle (workers clean the canal,
      // she cleaned up).
      if (v === 'clean' && !det && p !== 'up' && p !== 'out')
        return null;
      return 'clean';
    }
    if (/^(?:wash|washes|washed|washing|scrub|scrubs|scrubbed|scrubbing|rinse|rinses|rinsed|rinsing)$/.test(v)) {
      // The wash is a noun; washing AWAY is removal,
      // not cleanliness; washing her hands OF it is
      // the idiom (washing her hands alone is the
      // hygiene act and still washes).
      if (/^(?:the|a|an|that|this)$/.test(prev)) return null;
      if (after.some(w => w === 'away')) return null;
      if (/^(?:hands|hand)$/.test(obj)
        && after.some(w => w === 'of')) return null;
      return 'wash';
    }
    if (/^(?:polish|polishes|polished|polishing)$/.test(v)) {
      if (/^(?:the|a|an|that|this)$/.test(prev)) return null;
      return 'polish';
    }
    // Bare dirty is the adjective (dirty money); only
    // the verb forms dirty a thing.
    if (/^(?:dirties|dirtied|dirtying|soiled|soiling)$/.test(v))
      return 'dirty';
    if (/^(?:stain|stains|stained|staining)$/.test(v)) {
      // A stain / stains covering is the noun; the
      // verb takes a determiner object (dye stains
      // the cloth) or a place phrase (stained in
      // the dye).
      if (/^(?:stain|stains)$/.test(v) && !det) return null;
      return 'stain';
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Charge change the line asserts. Probe 2026-12-25:
 * the whole charge class cast NOTHING — "the battery
 * charged overnight", "she charged the phone", "she
 * charged the battery with solar power" and "the
 * battery discharged by morning" all sat at x/y 0 with
 * no scale track on nature casts (the solar-charged
 * battery even popped and slid up out), so the one
 * change the line names — a battery filling or emptying
 * where it stands — never happened. Charge is one
 * carrying move in place (planSceneMotion): charging
 * lifts, straightens and grows toward the cap and stays
 * charged, recharging recovers from a sunk, shrunken
 * start and stays recharged, discharging sinks, tilts,
 * shrinks and stays empty. Scale stays inside the 4%
 * auto cap. Only an electrical telling counts — a
 * battery/phone/lamp/lantern/device as subject or
 * object — so the other charges never enact: charged
 * at the gate, charged a fee, charged with a crime,
 * in charge, a charged atmosphere, discharged from
 * hospital, discharged water into the river.
 * Adjective/noun spellings rest: the charged battery,
 * a charging cable, the charge. Denied/future/hoped
 * change rests via the same clause-scope reading as
 * every verb. */
type ChargeKind = 'charge' | 'recharge' | 'discharge';
function assertedCharge(caption: string): ChargeKind | null {
  const DEVICE = /^(?:battery|batteries|phone|phones|mobile|lamp|lamps|lantern|lanterns|torch|torches|radio|radios|tablet|tablets|laptop|laptops|cell|cells|pack|packs|powerbank|powerbanks|device|devices|light|lights|scooter|scooters|vehicle|vehicles|car|cars)$/;
  const phraseAt = (words: string[], i: number): ChargeKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // Object after a particle: charged UP the battery.
    const particleObj = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
      ? (words[i + 3] ?? '') : p2;
    const before = words.slice(Math.max(0, i - 4), i);
    // Electrical context only: a device subject before
    // the verb ("the battery charged") or a device
    // object after it ("charged the phone", "charged up
    // the lanterns"). Every other charge — attack, fee,
    // crime, atmosphere, hospital, river water — has no
    // device and rests.
    const electrical = before.some(w => DEVICE.test(w))
      || DEVICE.test(obj) || DEVICE.test(particleObj)
      || (det && DEVICE.test(words[i + 3] ?? ''));
    if (!electrical) return null;
    // Attack and accusation keep their own reading even
    // beside a device word: charged AT the gate,
    // charged WITH a crime (no device object).
    if (/^(?:at|toward|towards|into|ahead|forward)$/.test(p))
      return null;
    if (p === 'with' && !DEVICE.test(obj)
      && !before.some(w => DEVICE.test(w))) return null;
    // The charge / in charge is the noun, not the event.
    if (v === 'charge'
      && /^(?:the|a|an|that|this|in)$/.test(prev)) return null;
    // -ing before a bare non-device noun is a compound,
    // not the event: charging cable, charging station.
    if (/ing$/.test(v) && p && !det && !DEVICE.test(p)
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and|overnight)$/.test(p))
      return null;
    // Participle before its noun names the state, not
    // the change: the charged battery waited.
    if (/^(?:charged|recharged|discharged)$/.test(v)
      && DEVICE.test(p)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your|fully)$/.test(prev))
      return null;
    if (/^(?:charge|charges|charged|charging)$/.test(v))
      return 'charge';
    if (/^(?:recharge|recharges|recharged|recharging)$/.test(v))
      return 'recharge';
    if (/^(?:discharge|discharges|discharged|discharging)$/.test(v))
      return 'discharge';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Inflation change the line asserts. Probe
 * 2026-12-25: the whole inflation class cast
 * NOTHING — "she inflated the balloon", "he pumped
 * up the tyre", "she blew up the balloon", "the
 * tyre deflated overnight", "he deflated the
 * balloon" all sat at x/y 0 with no scale track on
 * nature casts, and "the ball went flat" even
 * travelled sideways (x 2.46) as if the ball were
 * journeying, so the one change the line names — a
 * thing filling with air or losing it where it
 * stands — never happened, and its opposite
 * (departure) did. Inflation is one carrying move
 * in place (planSceneMotion): inflating lifts and
 * grows toward the cap and stays full, deflating
 * sinks, tilts, shrinks and stays soft, going flat
 * sinks further, tilts more and stays flat. Scale
 * stays inside the 4% auto cap. Idioms do not
 * inflate: prices/costs/figures inflating, an ego
 * inflating, a deflated mood, a voice/party/beer
 * going flat. Blowing/pumping up counts only with
 * an inflatable thing — blowing up a bridge is an
 * explosion, pumping up a crowd is excitement.
 * Adjective spellings rest: the inflated balloon,
 * a deflated tyre, a flat tyre. Denied/future/
 * hoped change rests via the same clause-scope
 * reading as every verb. */
type InflationKind = 'inflate' | 'deflate' | 'flat';
function assertedInflation(caption: string): InflationKind | null {
  const INFLATABLE = /^(?:balloon|balloons|tyre|tyres|tire|tires|tube|tubes|raft|rafts|mattress|mattresses|ring|rings|ball|balls|dinghy|dinghies|cushion|cushions|pillow|pillows|vest|vests|pool|pools|boat|boats|castle|castles)$/;
  const ABSTRACT = /^(?:price|prices|cost|costs|figure|figures|number|numbers|currency|ego|egos|mood|moods|spirit|spirits|voice|voices|party|parties|beer|claim|claims|grade|grades|value|values|rate|rates|wage|wages|salary|salaries|rent|rents|fee|fees|bill|bills|debt|debts|hope|hopes|confidence|importance|reputation)$/;
  const phraseAt = (words: string[], i: number): InflationKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // Object after a particle: pumped/blown UP the
    // tyre — the particle is not the object.
    const particleObj = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
      ? (words[i + 3] ?? '') : p2;
    const before = words.slice(Math.max(0, i - 4), i);
    const after = words.slice(i + 1, i + 5);
    // -ing before a bare noun is an adjective or
    // compound, not the event: inflating prices (as
    // a label), a deflating balloon. An -ing verb
    // takes a determiner object, a particle/
    // preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle before its noun names the state, not
    // the change: the inflated balloon floated, a
    // deflated tyre leaned, inflated prices rose.
    if (/^(?:inflated|deflated)$/.test(v)
      && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to|overnight)$/.test(p))
      return null;
    // An abstract subject or object is telling, not a
    // thing filling or losing air where it stands.
    if (ABSTRACT.test(obj) || ABSTRACT.test(particleObj)
      || before.some(w => ABSTRACT.test(w)))
      return null;
    if (/^(?:inflate|inflates|inflated|inflating)$/.test(v))
      return 'inflate';
    if (/^(?:deflate|deflates|deflated|deflating)$/.test(v))
      return 'deflate';
    // Pumping/blowing up an inflatable thing fills
    // it; blowing up anything else explodes it and
    // pumping up people excites them — neither is
    // inflation. The particle may follow the object
    // ("pumped the tyre up").
    if (/^(?:pump|pumps|pumped|pumping|blow|blows|blew|blowing)$/.test(v)) {
      if ((p === 'up' && (INFLATABLE.test(particleObj)
          || INFLATABLE.test(words[i + 3] ?? '')))
        || (INFLATABLE.test(obj) && after.some(w => w === 'up')))
        return 'inflate';
      return null;
    }
    // Letting the air out empties the thing where it
    // stands.
    if (/^(?:let|lets|letting)$/.test(v)) {
      if (p === 'the' && p2 === 'air'
        && after.some(w => w === 'out'))
        return 'deflate';
      return null;
    }
    // Going flat: only an inflatable subject goes
    // flat — a voice, party or beer going flat is
    // telling, and a flat tyre names the state.
    if (/^(?:go|goes|went|gone|going)$/.test(v)) {
      if (p === 'flat' && before.some(w => INFLATABLE.test(w)))
        return 'flat';
      return null;
    }
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Edge change the line asserts. Probe 2026-12-25:
 * the whole edge class cast NOTHING — "she sharpened
 * the knife", "he sharpened the pencil", "the blade
 * sharpened on the stone", "she honed the sickle",
 * "the knife dulled with use" and "he blunted the
 * axe" all sat at x/y 0 with no scale track on nature
 * slide casts, so the one change the line names — an
 * edge growing keen or losing its bite where it
 * stands — never happened. Edge is one carrying move
 * in place (planSceneMotion): sharpening draws along
 * the edge, lifts, straightens and stays keen, honing
 * makes a smaller, finer pass and stays honed,
 * dulling sinks, tilts and stays dull, blunting
 * sinks further, spreads and stays blunt. Scale stays
 * inside the 4% auto cap. Idioms do not sharpen:
 * wits/skills/mind/voice/tone/pain/appetite/focus
 * sharpening, honing a craft, senses/mood dulling,
 * blunting criticism/impact. Adjective spellings
 * rest: a sharpened knife, the dull knife, a blunt
 * axe, a sharpening stone. Denied/future/hoped
 * change rests via the same clause-scope reading as
 * every verb. */
type EdgeKind = 'sharpen' | 'hone' | 'dull' | 'blunt';
function assertedEdge(caption: string): EdgeKind | null {
  const ABSTRACT = /^(?:wit|wits|skill|skills|mind|minds|voice|voices|tone|tones|pain|pains|appetite|curiosity|interest|interests|focus|image|images|craft|talent|talents|ability|abilities|sense|senses|mood|moods|criticism|impact|effect|effects|argument|arguments|point|points|speech|words|word|message|attack|attacks|edge)$/;
  const phraseAt = (words: string[], i: number): EdgeKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a bare noun is a compound, not the
    // event: a sharpening stone, a honing steel. An
    // -ing verb takes a determiner object, a
    // preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb before its
    // noun names the state: a sharpened knife, a
    // freshly honed blade. A subject before it is the
    // event (she sharpened the knife), and a passive
    // keeps it (the knife was sharpened).
    if (/^(?:sharpened|honed|dulled|blunted|whetted|stropped)$/.test(v)
      && p && !det
      && /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very)$/.test(prev)
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // Bare dull/blunt before a noun is the adjective
    // (the dull knife, a blunt axe); the verb takes a
    // determiner object or a place phrase (edges dull
    // with use).
    if (/^(?:dull|blunt)$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // The bare noun names the leather, not the
    // event: the strop waited. Whetting/stropping
    // a blade is the same edge change as
    // sharpening/honing it (probe 2026-12-25:
    // both sat at x/y 0); whetting an appetite
    // or curiosity rests on the abstract guard.
    if (/^(?:whet|strop)$/.test(v)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev)
      && !det)
      return null;
    // An abstract subject or object is telling, not
    // an edge changing where it stands. "Edge" itself
    // is abstract here: a competitive edge sharpening
    // is not a blade. A point/edge as subject is the
    // physical thing itself (the pencil point dulled,
    // the edge dulled), so it does not block.
    if (ABSTRACT.test(obj)
      || before.some(w => ABSTRACT.test(w)
        && !/^(?:point|points|edge)$/.test(w)))
      return null;
    if (/^(?:sharpen|sharpens|sharpened|sharpening|whet|whets|whetted|whetting)$/.test(v))
      return 'sharpen';
    if (/^(?:hone|hones|honed|honing|strop|strops|stropped|stropping)$/.test(v))
      return 'hone';
    if (/^(?:dull|dulls|dulled|dulling)$/.test(v))
      return 'dull';
    if (/^(?:blunt|blunts|blunted|blunting)$/.test(v))
      return 'blunt';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Solution change the line asserts. Probe
 * 2026-12-25: the whole solution class cast
 * NOTHING — "the sugar dissolved in the tea",
 * "she dissolved the salt in water", "the powder
 * dissolved slowly" and "the tablet dissolved in
 * the glass" all sat at x/y 0 with no scale track
 * on nature slide casts, so the one change the
 * line names — a solid spreading through liquid
 * where it stands — never happened. Solution is
 * one carrying move in place (planSceneMotion):
 * dissolving spreads, sinks, thins and stays
 * dissolved, crystallising draws together, lifts,
 * grows toward the cap and stays crystalline,
 * precipitating forms, sinks further and stays
 * settled out. Scale stays inside the 4% auto
 * cap. Idioms do not dissolve: a committee,
 * partnership or marriage dissolving, anger or
 * tension dissolving, dissolving into tears, an
 * idea crystallising, news precipitating a
 * crisis. Adjective spellings rest: dissolved
 * sugar, a dissolving tablet, crystallised
 * honey, precipitate action. Denied/future/hoped
 * change rests via the same clause-scope reading
 * as every verb. */
type SolutionKind = 'dissolve' | 'crystallize'
  | 'precipitate';
function assertedSolution(caption: string): SolutionKind | null {
  const ABSTRACT = /^(?:committee|committees|assembly|assemblies|parliament|partnership|partnerships|marriage|marriages|company|companies|union|unions|alliance|alliances|anger|fear|tension|tensions|hope|hopes|idea|ideas|plan|plans|thought|thoughts|crisis|panic|conflict|news|tears|laughter|boundary|boundaries|difference|differences|action|actions|decision|decisions)$/;
  const phraseAt = (words: string[], i: number): SolutionKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a bare noun is a compound or label,
    // not the event: a dissolving tablet, dissolving
    // sugar. An -ing verb takes a determiner object,
    // a preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb before its
    // noun names the state: dissolved sugar, freshly
    // crystallised honey. A subject before it is the
    // event (she dissolved the salt), and a passive
    // keeps it (the salt was dissolved).
    if (/^(?:dissolved|crystallized|crystallised|precipitated)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very|fully)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // Bare precipitate before a noun is the adjective
    // (precipitate action); the verb takes a
    // determiner object or a place phrase (minerals
    // precipitate from the water).
    if (v === 'precipitate' && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Dissolving INTO tears/laughter is feeling, not
    // a solid entering liquid.
    if (/^(?:dissolve|dissolves|dissolved|dissolving)$/.test(v)
      && p === 'into' && ABSTRACT.test(p2))
      return null;
    // An abstract subject or object is telling, not
    // matter changing state where it stands.
    if (ABSTRACT.test(obj)
      || before.some(w => ABSTRACT.test(w)))
      return null;
    if (/^(?:dissolve|dissolves|dissolved|dissolving)$/.test(v))
      return 'dissolve';
    if (/^(?:crystallize|crystallizes|crystallized|crystallizing|crystallise|crystallises|crystallised|crystallising)$/.test(v))
      return 'crystallize';
    if (/^(?:precipitate|precipitates|precipitated|precipitating)$/.test(v))
      return 'precipitate';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Colour change the line asserts. Probe
 * 2026-12-25: the whole colour class cast
 * NOTHING in place — "workers painted the wall",
 * "she painted the boat blue", "women dyed the
 * cloth indigo", "he whitewashed the courtyard
 * wall" and "she varnished the table" all sat at
 * x/y 0 with no scale track on nature slide casts,
 * while "the leaves turned red" and "the sky
 * turned orange" only rotated as generic turning,
 * so the one change the line names — a surface
 * taking colour where it stands — never happened.
 * Colour is one carrying move in place
 * (planSceneMotion): painting sweeps across and
 * stays painted, dyeing sinks and spreads through
 * the cloth and stays dyed, coating lays an even
 * covering pass and stays coated, turning colour
 * blooms gently and stays the new colour. Scale
 * stays inside the 4% auto cap. Idioms do not
 * paint: a rosy picture, painting yourself into a
 * corner, painting the town red, whitewashing a
 * scandal, varnishing the truth, colouring a
 * judgement, dyeing in the wool. Adjective/noun
 * spellings rest: the painted wall, a dyed cloth,
 * tinted glass, the paint, the colour of leaves.
 * Denied/future/hoped change rests via the same
 * clause-scope reading as every verb. */
type ColourKind = 'paint' | 'dye' | 'coat' | 'colour';
function assertedColour(caption: string): ColourKind | null {
  const COLOUR = /^(?:red|orange|yellow|green|blue|indigo|violet|purple|pink|black|white|brown|grey|gray|gold|golden|silver|crimson|scarlet|amber|turquoise|pale|dark|bright)$/;
  const ABSTRACT = /^(?:picture|pictures|portrait|portraits|story|stories|reputation|image|scandal|scandals|report|reports|history|truth|judgement|judgment|view|views|opinion|opinions|memory|memories|future|past|record|records|fact|facts|evidence|heart|soul|mood|spirit)$/;
  const phraseAt = (words: string[], i: number): ColourKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    const after = words.slice(i + 1, i + 6);
    // Turning/becoming/growing a colour is the
    // change itself; turning anything else keeps
    // its established turning/journey reading. A
    // heart or mood turning black is telling, and
    // turning green with envy is the idiom.
    if (/^(?:turn|turns|turned|turning|become|becomes|became|becoming|grow|grows|grew|growing)$/.test(v)) {
      if (COLOUR.test(p)
        && !before.some(w => /^(?:heart|soul|mood|spirit)$/.test(w))
        && !after.includes('envy'))
        return 'colour';
      return null;
    }
    // Changing colour names the change; changing
    // anything else is not this class.
    if (/^(?:change|changes|changed|changing)$/.test(v)) {
      if (/^(?:colour|color)$/.test(p)
        || (det && /^(?:colour|color)$/.test(p2)))
        return 'colour';
      return null;
    }
    // -ing before a bare noun is a compound or
    // label, not the event: painting supplies, a
    // dyeing vat, tinting film. An -ing verb takes
    // a determiner object, a preposition, or ends
    // the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb, or at
    // the head of the line, before its noun names
    // the state: the painted wall, a dyed cloth,
    // freshly varnished wood. A subject before it
    // is the event (she painted the wall), and a
    // passive keeps it (the wall was painted white).
    if (/^(?:painted|dyed|whitewashed|varnished|lacquered|enamelled|enameled|coloured|colored|tinted)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the material, not the
    // event: the paint dried, fresh paint covered
    // the wall, natural dye coloured the cloth, the
    // colour of the leaves. The verb takes an
    // object, bare or determined (workers paint
    // walls, women dye cloth).
    if (/^(?:paint|paints|dye|dyes|colour|colours|color|colors|tint|tints|varnish|varnishes|whitewash|whitewashes|lacquer|lacquers|enamel|enamels)$/.test(v)
      && (/^(?:the|a|an|that|this|her|his|their|its|my|your|fresh|wet|dry|natural|new|old|wall|floor|door|roof|hair|cloth|food|window|wood|metal|fabric|leather)$/.test(prev)
        || ((prev === '' || /^(?:the|a|an|that|this)$/.test(prev))
          && /^(?:on|in|of|for)$/.test(p)))
      && !det)
      return null;
    if (/^(?:colour|color)$/.test(v) && p === 'of')
      return null;
    // Idioms: painting a picture/story, painting
    // yourself into a corner, painting the town
    // red, dyeing in the wool. An abstract object
    // or subject is telling, not a surface taking
    // colour where it stands.
    if (ABSTRACT.test(obj)
      || after.some(w => /^(?:picture|pictures|portrait|portraits|story|stories)$/.test(w))
      || before.some(w => ABSTRACT.test(w)))
      return null;
    if (/^(?:paint|paints|painted|painting)$/.test(v)
      && ((/^(?:himself|herself|themselves|yourself|myself)$/.test(obj)
          && after.includes('into'))
        || (obj === 'town' && after.includes('red'))))
      return null;
    if (/^(?:dye|dyes|dyed|dyeing)$/.test(v)
      && p === 'in' && after.includes('wool'))
      return null;
    if (/^(?:paint|paints|painted|painting)$/.test(v))
      return 'paint';
    if (/^(?:dye|dyes|dyed|dyeing)$/.test(v))
      return 'dye';
    if (/^(?:whitewash|whitewashes|whitewashed|whitewashing|varnish|varnishes|varnished|varnishing|lacquer|lacquers|lacquered|lacquering|enamel|enamels|enamelled|enamelling|enameled|enameling)$/.test(v))
      return 'coat';
    if (/^(?:colour|colours|coloured|colouring|color|colors|colored|coloring|tint|tints|tinted|tinting)$/.test(v))
      return 'colour';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Wake/sleep change the line asserts. Probe
 * 2026-12-25: the whole wake/sleep class cast
 * NOTHING in place — "the children woke at dawn",
 * "she woke the baby", "the children slept
 * through the night", "she put the baby to sleep"
 * and "the dog dozed in the shade" all sat at x/y
 * 0 on nature slide casts, while "he fell asleep"
 * descended 2.61 as a falling journey, so the one
 * change the line names — a sleeper rising awake
 * or settling down asleep where it lies — never
 * happened, and once its opposite did. Wake/sleep
 * is one carrying move in place (planSceneMotion):
 * waking lifts and straightens out of its tilt
 * and stays awake, dozing sinks a little and
 * stays drowsy, sleeping sinks deeper, tilts and
 * stays asleep. Scale stays inside the 4% auto
 * cap. Idioms do not sleep: sleeping on a
 * decision, waking up to the truth, an awakened
 * curiosity, putting fears to sleep. Noun/state
 * spellings rest: a wake, in the wake of the
 * boat, her sleep was deep, the baby was asleep,
 * a sleeping child. Denied/future/hoped change
 * rests via the same clause-scope reading as
 * every verb. */
type WakeSleepKind = 'wake' | 'doze' | 'sleep';
function assertedWakeSleep(caption: string): WakeSleepKind | null {
  const ABSTRACT = /^(?:curiosity|interest|interests|fear|fears|conscience|memory|memories|anger|hope|hopes|truth|reality|decision|decisions|idea|ideas|spirit|soul|heart|mind|past|giant|partner|partners)$/;
  const phraseAt = (words: string[], i: number): WakeSleepKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    const after = words.slice(i + 1, i + 6);
    // Falling/going/drifting asleep or to sleep is
    // the change itself, read at the carrier verb
    // so the purpose-infinitive guard ("to sleep")
    // cannot swallow it and no falling/journey
    // track leaks underneath.
    if (/^(?:fell|fall|falls|falling|went|go|goes|going|drifted|drift|drifts|drifting|slipped|slip|slips|slipping)$/.test(v)
      && (p === 'asleep'
        || (p === 'to' && p2 === 'sleep')
        || (p === 'off' && p2 === 'to' && words[i + 3] === 'sleep')))
      return 'sleep';
    // Putting/rocking/singing someone to sleep:
    // the sleeper changes, unless what is put to
    // sleep is a fear or an idea.
    if (/^(?:put|puts|putting|rock|rocks|rocked|rocking|sing|sings|sang|singing|lull|lulls|lulled|lulling)$/.test(v)) {
      const toAt = after.indexOf('to');
      if (toAt >= 0 && toAt <= 3 && after[toAt + 1] === 'sleep'
        && !after.slice(0, toAt).some(w => ABSTRACT.test(w)))
        return 'sleep';
      return null;
    }
    // -ing before a bare noun is a label, not the
    // event: a sleeping child, waking hours. An
    // -ing verb takes a preposition or ends the
    // clause (children sleeping in their beds).
    if (/^(?:sleeping|waking|dozing|napping|slumbering|snoozing|catnapping)$/.test(v)
      && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|at|after|before|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // The bare noun names the thing, not the event:
    // a wake, in the wake of the boat, her sleep
    // was deep, a nap after lunch. The verb follows
    // its subject (the children wake, babies sleep).
    if (/^(?:wake|sleep|nap|doze|snooze|catnap)$/.test(v)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your|in)$/.test(prev))
      return null;
    // A wake-up call is a message, not a sleeper
    // rising; sleeping on a decision and waking up
    // to the truth are telling, not bodies changing
    // state where they lie.
    if (v === 'wake' && p === 'up' && p2 === 'call')
      return null;
    if (/^(?:sleep|sleeps|slept|sleeping)$/.test(v)
      && p === 'on' && (p2 === 'it' || ABSTRACT.test(p2)
        || (/^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
          && ABSTRACT.test(words[i + 3] ?? ''))))
      return null;
    if (/^(?:wake|wakes|woke|woken|waking|awake|awoke|awaken|awakens|awakened|awakening)$/.test(v)
      && ((p === 'up' && p2 === 'to'
          && (ABSTRACT.test(words[i + 3] ?? '')
            || (/^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(words[i + 3] ?? '')
              && ABSTRACT.test(words[i + 4] ?? ''))))
        || (p === 'to' && (ABSTRACT.test(p2)
          || (det && ABSTRACT.test(words[i + 3] ?? ''))))))
      return null;
    // An abstract subject or object is telling, not
    // a sleeper changing state: curiosity awakened,
    // she awakened her interest, his conscience woke.
    if (ABSTRACT.test(obj)
      || before.some(w => ABSTRACT.test(w)))
      return null;
    if (/^(?:wake|wakes|woke|woken|waking|awake|awoke|awaken|awakens|awakened|awakening|rouse|rouses|roused|rousing)$/.test(v))
      return 'wake';
    // Snoozing/catnapping is the same light
    // doze (probe 2026-12-25: both sat at
    // x/y 0); a snooze/catnap as a noun and
    // the snooze button rest above.
    if (/^(?:doze|dozes|dozed|dozing|nap|naps|napped|napping|snooze|snoozes|snoozed|snoozing|catnap|catnaps|catnapped|catnapping)$/.test(v))
      return 'doze';
    if (/^(?:sleep|sleeps|slept|sleeping|slumber|slumbers|slumbered|slumbering)$/.test(v))
      return 'sleep';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Works change the line asserts. Probe
 * 2026-12-25: the whole works class cast NOTHING
 * in place — "workers repaired the bridge", "she
 * fixed the pump", "workers installed the solar
 * panels", "she fitted the new door" and "workers
 * paved the road" all sat at x/y 0 with no scale
 * track on nature slide casts, so the one change
 * the line names — a broken thing made whole, a
 * new thing seated in place, a rough ground laid
 * level where it stands — never happened. Works
 * is one carrying move in place
 * (planSceneMotion): repairing draws together,
 * straightens out of its tilt and stays mended,
 * installing lowers into its seat and stays
 * installed, paving sweeps across, settles level
 * and stays paved. Scale stays inside the 4%
 * auto cap. Idioms do not build: fixing a price
 * or a match, fixing her eyes on the boat,
 * restoring order or confidence, paving the way,
 * costs mounting, a submarine surfacing. Noun/
 * label spellings rest: the repaired bridge, a
 * paved road, in repair, roof tiles. Denied/
 * future/hoped change rests via the same
 * clause-scope reading as every verb. */
type WorksKind = 'repair' | 'install' | 'pave';
function assertedWorks(caption: string): WorksKind | null {
  const ABSTRACT = /^(?:order|peace|confidence|faith|hope|hopes|balance|reputation|relationship|relationships|price|prices|rate|rates|date|dates|match|matches|election|elections|eyes|gaze|stare|attention|mind|way|income|deposit|deposits|campaign|campaigns|attack|attacks|defence|defense|challenge|challenges|truth|health|fortune|fortunes|harmony|calm)$/;
  const phraseAt = (words: string[], i: number): WorksKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Phrasal object: fixed up the house, fitted
    // out the kitchen, paved over the garden.
    const particle = /^(?:up|out|over)$/.test(p)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2);
    const obj = particle ? (words[i + 3] ?? '')
      : det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a bare noun is a compound or
    // label, not the event: repairing tools,
    // installing panels as a heading, paving
    // stones. An -ing verb takes a determiner
    // object, a preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det && !particle
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|steadily|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb, or at
    // the head of the line, before its noun names
    // the state: the repaired bridge, a paved
    // road, newly installed panels. A subject
    // before it is the event (workers repaired
    // the bridge), and a passive keeps it (the
    // bridge was repaired).
    if (/^(?:repaired|fixed|restored|renovated|refurbished|installed|fitted|mounted|paved|surfaced|resurfaced|tiled)$/.test(v)
      && p && !det && !particle
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the thing, not the
    // event: the repair began, in a fix, under
    // repair, the surface gleamed, roof tiles
    // fell. The verb follows its subject and
    // takes an object (workers repair bridges).
    if (/^(?:repair|fix|install|fit|mount|pave|surface|tile|tiles)$/.test(v)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your|in|under|roof|floor|wall|quick)$/.test(prev)
      && !det)
      return null;
    // Surfacing and tiling are only works with a
    // determined ground as object: they surfaced
    // the lane, she tiled the floor. A submarine
    // surfacing, the truth surfacing and tiles
    // falling are not laying a surface.
    if (/^(?:surface|surfaces|surfaced|surfacing|resurface|resurfaces|resurfaced|resurfacing|tile|tiles|tiled|tiling)$/.test(v)
      && !det)
      return null;
    // Fitting in, a dress fitting her, mounting a
    // horse and costs mounting are not seating a
    // thing in place; installing someone as a
    // leader and restoring someone to health are
    // telling, not works.
    if (/^(?:fit|fits|fitted|fitting)$/.test(v)
      && (p === 'in' || p === 'and'
        || /^(?:her|him|them|me|us|you)$/.test(obj)
        // A dress fitting her well sizes a person;
        // fitting her door seats a thing.
        || (/^(?:her|him|them)$/.test(p)
          && (p2 === ''
            || /^(?:well|perfectly|nicely|snugly|loosely|tightly)$/.test(p2)))))
      return null;
    if (/^(?:mount|mounts|mounted|mounting)$/.test(v)
      && (/^(?:horse|horses|bicycle|bicycles|bike|bikes|steps|stairs|police|everest)$/.test(obj)
        || before.some(w => /^(?:cost|costs|price|prices|debt|debts|tension|pressure)$/.test(w))))
      return null;
    if (/^(?:install|installs|installed|installing|restore|restores|restored|restoring)$/.test(v)
      && /^(?:as|to)$/.test(p))
      return null;
    // An abstract object or subject is telling,
    // not a thing made whole where it stands:
    // fixed the price, restored order, paved
    // the way.
    if (ABSTRACT.test(obj)
      || before.some(w => ABSTRACT.test(w)))
      return null;
    if (/^(?:repair|repairs|repaired|repairing|fix|fixes|fixed|fixing|restore|restores|restored|restoring|renovate|renovates|renovated|renovating|refurbish|refurbishes|refurbished|refurbishing)$/.test(v))
      return 'repair';
    if (/^(?:install|installs|installed|installing|fit|fits|fitted|fitting|mount|mounts|mounted|mounting)$/.test(v))
      return 'install';
    if (/^(?:pave|paves|paved|paving|surface|surfaces|surfaced|surfacing|resurface|resurfaces|resurfaced|resurfacing|tile|tiles|tiled|tiling)$/.test(v))
      return 'pave';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Shape change the line asserts. Probe
 * 2026-12-25: the whole shape class cast NOTHING
 * in place — "she straightened the wire", "she
 * bent the wire", "she curled the ribbon", "the
 * rope tangled around the post", "he untangled
 * the net" and "she twisted the rope" all sat at
 * x/y 0 with no scale track on nature slide/rotate
 * casts, so the one change the line names — a
 * thing taking a new shape where it stands —
 * never happened. Shape is one carrying move in
 * place (planSceneMotion): straightening draws
 * out of its tilt and stays straight, bending
 * sinks into its tilt and stays bent, curling
 * coils smaller and stays curled, tangling
 * crosses over itself and stays tangled,
 * untangling draws apart and stays loose,
 * twisting turns into its twist and stays
 * twisted. Scale stays inside the 4% auto cap.
 * Idioms do not shape: bending the rules, the
 * story twisting, straightening out a mess,
 * a twisted ankle. Noun/label spellings rest:
 * around the bend, a tangled rope, curling
 * iron. A person bending down or curling up is
 * posture/arc and keeps its own cast. Denied/
 * future/hoped change rests via the same
 * clause-scope reading as every verb. */
type ShapeKind = 'straighten' | 'bend' | 'curl'
  | 'tangle' | 'untangle' | 'twist';
function assertedShape(caption: string): ShapeKind | null {
  const ABSTRACT = /^(?:rule|rules|truth|story|plot|word|words|meaning|fact|facts|mess|problem|problems|situation|life|ankle|wrist|knee|logic|argument|record|records)$/;
  const phraseAt = (words: string[], i: number): ShapeKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Phrasal object: straightened out the wire.
    const particle = /^(?:out|up)$/.test(p)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2);
    const obj = particle ? (words[i + 3] ?? '')
      : det ? p2 : p;
    // -ing before a bare noun is a compound or
    // label, not the event: curling iron, bending
    // road. An -ing verb takes a determiner
    // object, a preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det && !particle
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb, or at
    // the head of the line, before its noun names
    // the state: a tangled rope, newly straightened
    // wire, bent nail. A subject before it is the
    // event, and a passive keeps it.
    if (/^(?:straightened|bent|curled|tangled|untangled|twisted)$/.test(v)
      && p && !det && !particle
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the thing, not the
    // event: around the bend, a twist in the
    // tale, in a tangle. The verb follows its
    // subject (children bend the wire).
    if (/^(?:bend|curl|tangle|twist)$/.test(v)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your|in|around|of)$/.test(prev)
      && !det)
      return null;
    // A person bending down/over, bent on leaving
    // and curling up to rest are posture/arc/
    // intention, not a thing taking a shape.
    if (/^(?:bend|bends|bent|bending)$/.test(v)
      && /^(?:down|over|low|on)$/.test(p))
      return null;
    if (/^(?:curl|curls|curled|curling)$/.test(v)
      && p === 'up')
      return null;
    // Straightening up a room is tidying, not a
    // shape change; straightening her back is.
    if (/^(?:straighten|straightens|straightened|straightening)$/.test(v)
      && p === 'up' && particle
      && /^(?:room|house|desk|kitchen|office|shop|place)$/.test(obj))
      return null;
    // An abstract object or subject is telling,
    // not a thing changing shape where it stands:
    // bent the rules, the story twisted, twisted
    // her ankle.
    if (ABSTRACT.test(obj) || ABSTRACT.test(prev))
      return null;
    if (/^(?:straighten|straightens|straightened|straightening)$/.test(v))
      return 'straighten';
    if (/^(?:bend|bends|bent|bending)$/.test(v))
      return 'bend';
    if (/^(?:curl|curls|curled|curling)$/.test(v))
      return 'curl';
    if (/^(?:tangle|tangles|tangled|tangling)$/.test(v))
      return 'tangle';
    if (/^(?:untangle|untangles|untangled|untangling)$/.test(v))
      return 'untangle';
    if (/^(?:twist|twists|twisted|twisting)$/.test(v))
      return 'twist';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Ferment change the line asserts. Probe
 * 2026-12-25: the whole ferment class cast
 * NOTHING in place — "the batter fermented
 * overnight", "she fermented the cabbage",
 * "the milk curdled in the heat", "the milk
 * soured by morning" and "the dough proofed"
 * all sat at x/y 0 with no scale track on
 * nature slide casts, and "the juice turned
 * sour" only rotated as a generic turn, so
 * the one change the line names — a thing
 * rising as it ferments, or separating and
 * sinking as it curdles/sours where it
 * stands — never happened. Ferment is one
 * carrying move in place (planSceneMotion):
 * fermenting lifts, bubbles and grows toward
 * the cap and stays risen, curdling sinks,
 * tilts and stays curdled, souring sinks
 * smaller and stays sour. Scale stays inside
 * the 4% auto cap. Idioms do not ferment:
 * unrest fermenting, blood curdling, relations
 * souring, sour grapes. Noun/label spellings
 * rest: the fermented batter, curdled milk,
 * a fermenting vat. Denied/future/hoped
 * change rests via the same clause-scope
 * reading as every verb. */
type FermentKind = 'ferment' | 'curdle' | 'sour';
function assertedFerment(caption: string): FermentKind | null {
  const ABSTRACT = /^(?:unrest|anger|rebellion|revolt|trouble|discontent|blood|relations|relation|mood|friendship|deal|talks|atmosphere|grapes|face|expression|note|notes)$/;
  const phraseAt = (words: string[], i: number): FermentKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // Turned/went sour is the souring itself,
    // read on the carrier so the generic turn
    // cast cannot rotate it instead.
    if (/^(?:turned|turns|went|goes|gone)$/.test(v)
      && p === 'sour')
      return ABSTRACT.test(prev) ? null : 'sour';
    // -ing before a bare noun is a compound or
    // label, not the event: fermenting vat,
    // curdling agent. An -ing verb takes a
    // determiner object, a preposition, or ends
    // the clause.
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb, or
    // at the head of the line, before its noun
    // names the state: the fermented batter,
    // curdled milk, soured cream. A subject
    // before it is the event, and a passive
    // keeps it.
    if (/^(?:fermented|curdled|soured|proofed)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // An abstract subject or object is telling,
    // not a thing fermenting where it stands:
    // unrest fermented, blood curdled, relations
    // soured, sour grapes.
    if (ABSTRACT.test(obj) || ABSTRACT.test(prev))
      return null;
    // Proofing is dough rising; proof as a noun
    // or a test is not. Only a dough/batter/
    // bread subject or object proofs.
    if (/^(?:proof|proofs|proofed|proofing)$/.test(v))
      return /^(?:dough|batter|bread|loaf|loaves)$/.test(prev)
        || /^(?:dough|batter|bread|loaf|loaves)$/.test(obj)
        ? 'ferment' : null;
    if (/^(?:ferment|ferments|fermented|fermenting)$/.test(v))
      return 'ferment';
    if (/^(?:curdle|curdles|curdled|curdling)$/.test(v))
      return 'curdle';
    if (/^(?:sour|sours|soured|souring)$/.test(v)
      && prev !== ''
      && !/^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev))
      return 'sour';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Order change the line asserts. Probe
 * 2026-12-25: the whole tidy class cast
 * NOTHING in place — "she tidied the room",
 * "he decluttered the desk", "she organised
 * the shelf", "she neatened the bed" and
 * "books cluttered the desk" all sat at x/y 0
 * with no scale track on nature slide casts,
 * so the one change the line names — a place
 * drawn together into order, or spread into
 * clutter where it stands — never happened.
 * Order is one carrying move in place
 * (planSceneMotion): tidying draws in from
 * its tilt and stays tidy, decluttering draws
 * in further and stays clear, cluttering
 * spreads, sinks and stays cluttered. Scale
 * stays inside the 4% auto cap. Idioms do
 * not tidy: tidied her thoughts, organised
 * the meeting, messed up the plan. Noun/label
 * spellings rest: a tidy room, the cluttered
 * desk, clutter filled the room (level's own
 * cast). Denied/future/hoped change rests via
 * the same clause-scope reading as every verb. */
type TidyKind = 'tidy' | 'declutter' | 'clutter';
function assertedTidy(caption: string): TidyKind | null {
  const ABSTRACT = /^(?:thought|thoughts|mind|life|meeting|meetings|festival|event|events|party|protest|march|plan|plans|affairs|finances|schedule|work|workers|team|union|election|campaign|trip|journey|wedding|funeral|class|classes|lesson|lessons)$/;
  const phraseAt = (words: string[], i: number): TidyKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Phrasal object: tidied up the room,
    // straightened up the kitchen, messed up
    // the desk. Tidying up with no object named
    // is still the tidying itself.
    const particle = /^(?:up)$/.test(p)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2);
    const obj = particle ? (words[i + 3] ?? '')
      : det ? p2 : p;
    // -ing before a bare noun is a compound or
    // label, not the event: tidying supplies,
    // organising committee. An -ing verb takes
    // a determiner object, a preposition, or
    // ends the clause.
    if (/ing$/.test(v) && p && !det && !particle
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb, or
    // at the head of the line, before its noun
    // names the state: a tidy room is the
    // adjective, the cluttered desk, neatly
    // organised shelves. A subject before it is
    // the event, and a passive keeps it (the
    // room was tidied).
    if (/^(?:tidied|decluttered|neatened|organised|organized|cluttered|littered)$/.test(v)
      && p && !det && !particle
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very|neatly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun/adjective names the thing
    // or its state, not the event: a tidy room,
    // the clutter grew, clutter filled the
    // room. The verb follows its subject and
    // takes an object (books clutter the desk,
    // she tidies rooms).
    if (/^(?:tidy|clutter|litter)$/.test(v)
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|in|of)$/.test(prev))
      && !det)
      return null;
    // Straightening is shape; only straightening
    // up a place is tidying it.
    if (/^(?:straighten|straightens|straightened|straightening)$/.test(v)
      && !(particle
        && /^(?:room|house|desk|kitchen|office|shop|place|shelf|bed|table|cupboard|drawer|wardrobe|yard|courtyard)$/.test(obj)))
      return null;
    // Messing up a plan is telling; messing up
    // a place is cluttering it.
    if (/^(?:mess|messes|messed|messing)$/.test(v)
      && !particle)
      return null;
    // An abstract object is telling, not a place
    // put in order where it stands: tidied her
    // thoughts, organised the meeting.
    if (ABSTRACT.test(obj))
      return null;
    if (/^(?:declutter|declutters|decluttered|decluttering)$/.test(v))
      return 'declutter';
    if (/^(?:clutter|clutters|cluttered|cluttering|litter|litters|littered|littering|mess|messes|messed|messing)$/.test(v))
      return 'clutter';
    if (/^(?:tidy|tidies|tidied|tidying|neaten|neatens|neatened|neatening|organise|organises|organised|organising|organize|organizes|organized|organizing|straighten|straightens|straightened|straightening)$/.test(v))
      return 'tidy';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Appearance change the line asserts. Probe
 * 2026-12-25: the whole appear class cast
 * NOTHING in place — "the boat appeared
 * through the mist", "a lamp appeared in the
 * window", "the moon emerged from the clouds",
 * "she materialized beside the gate" and
 * "stars appeared overhead" all sat at x/y 0
 * with no scale track on nature slide/pop
 * casts, so the one change the line names — a
 * thing coming into view where it stands —
 * never happened. Appearance is one carrying
 * move in place (planSceneMotion): appearing
 * lifts and blooms into view and stays
 * present, emerging rises further out of what
 * hid it and stays emerged, materializing
 * gathers in place and stays there. Scale
 * stays inside the 4% auto cap. Seeming does
 * not appear: it appeared that, she appeared
 * happy, appeared in the film, appeared
 * before the judge, the truth emerged, she
 * emerged victorious, an opening/clearing
 * appeared (a space, hinge/settle's own
 * reading). Label spellings rest:
 * emerging markets. Denied/future/hoped
 * change rests via the same clause-scope
 * reading as every verb. */
type AppearKind = 'appear' | 'emerge' | 'materialize';
function assertedAppear(caption: string): AppearKind | null {
  const ABSTRACT = /^(?:truth|problem|problems|pattern|patterns|idea|ideas|evidence|news|fear|fears|hope|hopes|crisis|question|questions|trend|trends|leader|leaders|consensus|picture|threat|risk|danger|opportunity|market|markets|economy|technology|nation|power|opening|clearing)$/;
  const phraseAt = (words: string[], i: number): AppearKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // The noun after a preposition phrase:
    // appeared in the film, before the judge,
    // in the window.
    const obj = det ? p2
      : /^(?:in|on|before|through|from|beside|behind|near|over|under|above|below|around|at)$/.test(p)
        && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
        ? (words[i + 3] ?? '') : p;
    // -ing before a bare noun is a compound or
    // label, not the event: emerging markets,
    // appearing act. An -ing verb takes a
    // preposition, an adverb, or ends the clause
    // (boat emerging from the mist, stars
    // appearing overhead).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|overhead|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Seeming is telling, not a thing coming
    // into view: it appeared that the boat had
    // gone, she appeared happy, it appeared to
    // be empty, he appears tired.
    if (/^(?:appear|appears|appeared|appearing)$/.test(v)
      && (p === 'that' || p === 'to'
        || /^(?:happy|sad|tired|calm|empty|ready|ill|young|old|surprised|worried|angry|pleased|confident|nervous|quiet|still|alive|dead|lost|certain|clear|likely|possible|impossible|true|false|well|fine|better|worse|different|same)$/.test(p)))
      return null;
    // A performance or a hearing is a role, not
    // a thing coming into view where it stands:
    // appeared in the film, on stage, before
    // the judge. Appearing in the window, in
    // the mist or before the gate still does.
    if (/^(?:appear|appears|appeared|appearing)$/.test(v)
      && /^(?:in|on|before)$/.test(p)
      && /^(?:film|films|movie|movies|play|plays|show|shows|stage|television|tv|screen|court|judge|committee|hearing|newspaper|newspapers|magazine|magazines|radio|concert|series|episode)$/.test(obj))
      return null;
    // Emerging as something, or emerging
    // victorious, is an outcome, not a thing
    // rising out of what hid it.
    if (/^(?:emerge|emerges|emerged|emerging)$/.test(v)
      && (p === 'as'
        || /^(?:victorious|stronger|weaker|triumphant|successful|unharmed|alive|leader|winner|champion)$/.test(p)))
      return null;
    // An abstract subject is telling, not a
    // thing coming into view: the truth
    // emerged, a pattern appeared, fear
    // materialized.
    if (ABSTRACT.test(prev)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|new|clear)$/.test(prev)))
      return null;
    // Showing/turning/popping up is the same
    // coming into view (probe 2026-12-25: all
    // sat at x/y 0). The particle must be the
    // arrival, not an object being raised:
    // turned up the volume, popped up the
    // toast and a pop-up shop rest — after
    // "up" only a place phrase, an adverb, or
    // the clause end enacts. Showing the boat
    // to the children never reaches here.
    if (/^(?:show|shows|showed|showing|turn|turns|turned|turning|pop|pops|popped|popping)$/.test(v)
      && p === 'up') {
      if (p2 && !/^(?:at|in|on|beside|behind|near|over|under|above|below|around|from|through|late|early|again|suddenly|quietly|slowly|overhead|and|while|as|after|before)$/.test(p2))
        return null;
      return /^(?:pop|pops|popped|popping)$/.test(v)
        ? 'emerge' : 'appear';
    }
    if (/^(?:appear|appears|appeared|appearing)$/.test(v))
      return 'appear';
    if (/^(?:emerge|emerges|emerged|emerging)$/.test(v))
      return 'emerge';
    if (/^(?:materialize|materializes|materialized|materializing|materialise|materialises|materialised|materialising)$/.test(v))
      return 'materialize';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Vanishing change the line asserts. Probe
 * 2026-12-25: the whole vanish class cast a
 * JOURNEY — "the boat disappeared into the
 * mist", "the lamp vanished from the window"
 * and "she vanished beside the gate" all
 * travelled right x to 2.24-2.42 on the leave
 * cast, as if the thing departed whole, and
 * "the moon faded behind the clouds" sat at
 * x/y 0 with only a magnitude dip. Vanishing
 * is one carrying move in place
 * (planSceneMotion): disappearing sinks and
 * shrinks where it stands and stays gone,
 * fading settles thinner and stays faded,
 * dematerializing scatters in place and stays
 * gone. Scale stays inside the 4% auto cap.
 * Abstract subjects do not vanish: the truth
 * vanished, her fears disappeared, the pain
 * faded, his anger vanished. Label spellings
 * rest: disappearing act, vanishing point,
 * fading light, a faded saree. Denied/future/
 * hoped change rests via the same clause-scope
 * reading as every verb. */
type VanishKind = 'vanish' | 'fade' | 'dematerialize';
function assertedVanish(caption: string): VanishKind | null {
  const ABSTRACT = /^(?:truth|fear|fears|hope|hopes|pain|anger|idea|ideas|problem|problems|memory|memories|sound|sounds|voice|voices|smile|laughter|joy|sorrow|grief|doubt|doubts|worry|worries|interest|enthusiasm|confidence|courage|patience|love|hate|hatred|trust|faith|dream|dreams|chance|chances|opportunity|threat|risk|danger|crisis|pattern|patterns|trend|trends|news|evidence|consensus)$/;
  const phraseAt = (words: string[], i: number): VanishKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // -ing before a bare noun is a compound or
    // label, not the event: disappearing act,
    // vanishing point, fading light. An -ing
    // verb takes a preposition, an adverb, or
    // ends the clause (boat disappearing into
    // the mist, stars fading overhead).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|overhead|away|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb, or
    // at the head of the line, before its noun
    // names the state: a faded saree, the
    // vanished boat. A subject before it is the
    // event (the boat vanished).
    if (/^(?:faded|vanished|disappeared)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|away|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // Fading to black is a film transition,
    // not a thing thinning where it stands.
    if (/^(?:fade|fades|faded|fading)$/.test(v)
      && p === 'to' && (words[i + 2] ?? '') === 'black')
      return null;
    // An abstract subject is telling, not a
    // thing going out of view: the truth
    // vanished, her fears disappeared, the
    // pain faded slowly.
    if (ABSTRACT.test(prev)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|new|clear)$/.test(prev)))
      return null;
    if (/^(?:disappear|disappears|disappeared|disappearing|vanish|vanishes|vanished|vanishing)$/.test(v))
      return 'vanish';
    if (/^(?:dematerialize|dematerializes|dematerialized|dematerializing|dematerialise|dematerialises|dematerialised|dematerialising)$/.test(v))
      return 'dematerialize';
    if (/^(?:fade|fades|faded|fading)$/.test(v))
      return 'fade';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Support change the line asserts. Probe
 * 2026-12-25: the whole support class cast
 * NOTHING in place — "workers bolstered the
 * embankment", "they shored up the old wall",
 * "she propped up the leaning fence", "the
 * pillars supported the roof" and "workers
 * braced the bridge" all sat at x/y 0 with no
 * scale track on nature slide casts (only
 * reinforced already moved, as strength), so
 * the one change the line names — a thing
 * held up, straightened out of its lean and
 * kept standing where it is — never happened.
 * Support is one carrying move in place
 * (planSceneMotion): bolstering lifts and
 * grows toward the cap and stays bolstered,
 * propping/shoring up rises furthest out of
 * its lean and stays propped, bracing settles
 * at its base, spreads and stays braced,
 * supporting straightens gently and stays
 * held. Scale stays inside the 4% auto cap.
 * Abstract support does not stand anything
 * up: bolstered his confidence, shored up
 * the economy, propped up the regime,
 * supported the plan, braced herself. Noun/
 * label spellings rest: support for the plan
 * grew, the supporting wall, a bolstered
 * embankment, props waited. Shore/prop need
 * their "up" (reached the shore, a film
 * prop). Denied/future/hoped change rests
 * via the same clause-scope reading as every
 * verb. */
type SupportKind = 'bolster' | 'prop' | 'brace' | 'support';
function assertedSupport(caption: string): SupportKind | null {
  const ABSTRACT = /^(?:confidence|morale|economy|finances|regime|government|currency|prices|price|plan|plans|idea|ideas|cause|team|family|children|claim|claims|argument|arguments|theory|theories|decision|decisions|policy|party|case|defence|defense|support|spirits|hopes|hope|faith|image|reputation|position|leadership|herself|himself|themselves|yourself|myself|her|him|them|me|us|you)$/;
  const phraseAt = (words: string[], i: number): SupportKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Phrasal object: shored up the wall,
    // propped up the fence, and the object in
    // the middle (shored the wall up).
    const particle = p === 'up'
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2);
    const obj = particle ? (words[i + 3] ?? '')
      : det ? p2 : p;
    // Shore/prop without their "up" are nouns,
    // not the holding up: reached the shore,
    // shore birds, a film prop, props waited.
    if (/^(?:shore|shores|shored|shoring|prop|props|propped|propping)$/.test(v)
      && p !== 'up'
      && !(det && (words[i + 3] ?? '') === 'up'))
      return null;
    // -ing before a bare noun is a compound or
    // label, not the event: the supporting
    // wall, supporting pillars. An -ing verb
    // takes a determiner object, its particle,
    // a preposition, or ends the clause.
    if (/ing$/.test(v) && p && !det && !particle
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb, or
    // at the head of the line, before its noun
    // names the state: a bolstered embankment,
    // the braced bridge, propped fences. A
    // subject before it is the event, and a
    // passive keeps it (the wall was shored up).
    if (/^(?:bolstered|shored|propped|braced|supported|underpinned|buttressed)$/.test(v)
      && p && !det && !particle
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the thing, not the
    // event: support for the plan grew, a
    // bolster waited. The verb follows its
    // subject and takes an object (pillars
    // support the roof, workers bolster walls).
    if (/^(?:support|bolster|brace|buttress)$/.test(v)
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|in|of|for)$/.test(prev))
      && !det)
      return null;
    // A buttress as a thing standing there is
    // a noun, not the holding up: the flying
    // buttress stood, the buttresses waited.
    // The verb takes an object (workers
    // buttress the wall, she buttresses walls).
    if (/^(?:buttress|buttresses)$/.test(v)
      && !det && !/s$/.test(p))
      return null;
    // Bracing for what comes is readiness, not
    // a thing held up where it stands: braced
    // for the storm, brace for impact.
    if (/^(?:brace|braces|braced|bracing)$/.test(v)
      && p === 'for')
      return null;
    // An abstract object is telling, not a
    // thing held up where it stands: bolstered
    // his confidence, shored up the economy,
    // propped up the regime, supported the plan.
    if (ABSTRACT.test(obj))
      return null;
    if (/^(?:bolster|bolsters|bolstered|bolstering)$/.test(v))
      return 'bolster';
    if (/^(?:shore|shores|shored|shoring|prop|props|propped|propping)$/.test(v))
      return 'prop';
    // Underpinning/buttressing is the same
    // holding up (probe 2026-12-25: both sat
    // at x/y 0); underpinning an argument or
    // buttressing a claim rests on the
    // abstract guard, a flying buttress on
    // the bare-noun guard.
    if (/^(?:brace|braces|braced|bracing|buttress|buttresses|buttressed|buttressing)$/.test(v))
      return 'brace';
    if (/^(?:support|supports|supported|supporting|underpin|underpins|underpinned|underpinning)$/.test(v))
      return 'support';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Lift change the line asserts. Probe
 * 2026-12-25: the whole raise/lower class
 * cast NOTHING in place — "they raised the
 * flag over the school", "workers hoisted
 * the sail", "she raised the lantern", "she
 * lowered the bucket into the well" and
 * "workers lowered the beam to the ground"
 * all sat at x/y 0 with no scale track on
 * nature slide/pop casts (only lifted
 * already moved, as a journey), so the one
 * change the line names — a thing taken up
 * or let down where it stands and left
 * raised or lowered — never happened. Lift
 * is one carrying move in place
 * (planSceneMotion): raising lifts and stays
 * raised, hoisting rises furthest with a
 * sway and stays hoisted, lowering sinks
 * and stays lowered. Scale stays inside the
 * 4% auto cap. Abstract raising does not
 * lift anything: raised the price, raised
 * her voice, raised her children, raised
 * money, raised concerns, lowered prices,
 * lowered her head. Noun/label spellings
 * rest: a raised platform, the lowered
 * gate, a pay raise, lower prices. Denied/
 * future/hoped change rests via the same
 * clause-scope reading as every verb. */
type LiftKind = 'raise' | 'hoist' | 'lower';
function assertedLift(caption: string): LiftKind | null {
  const ABSTRACT = /^(?:price|prices|tax|taxes|rent|rents|wage|wages|fee|fees|fare|fares|cost|costs|rate|rates|interest|voice|voices|tone|volume|concern|concerns|question|questions|issue|issues|money|fund|funds|children|child|family|spirits|spirit|hope|hopes|awareness|standard|standards|expectation|expectations|alarm|head|heads|hand|hands|eyebrow|eyebrows|eye|eyes|gaze|chin|shoulder|shoulders|arm|arms|cattle|goats|chickens|sheep|pigs|ducks|dead)$/;
  const phraseAt = (words: string[], i: number): LiftKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Phrasal object: raised up the flag,
    // hoisted up the sail, and the object in
    // the middle (raised the flag up, lowered
    // the bucket down).
    const particle = (p === 'up' || p === 'down')
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2);
    const obj = particle ? (words[i + 3] ?? '')
      : det ? p2 : p;
    // -ing before a bare noun is a compound or
    // label, not the event: raising prices,
    // lowering standards. An -ing verb takes a
    // determiner object or its particle
    // (raising the flag, hoisting up the sail).
    if (/ing$/.test(v) && p && !det && !particle
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|near|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb, or
    // at the head of the line, before its noun
    // names the state: a raised platform, the
    // lowered gate. A subject before it is the
    // event, and a passive keeps it (the flag
    // was raised).
    if (/^(?:raised|hoisted|lowered)$/.test(v)
      && p && !det && !particle
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun/adjective names the thing,
    // not the event: a pay raise, the lower
    // gate, lower prices fell. The verb takes
    // a determiner object or a subject before
    // it (workers raise flags).
    if (/^(?:raise|hoist|lower)$/.test(v)
      && (prev === '' || /^(?:the|a|an|that|this|her|his|their|its|my|your|pay)$/.test(prev))
      && !det)
      return null;
    // An abstract object is telling, not a
    // thing taken up or let down where it
    // stands: raised the price, raised her
    // voice, raised her children, lowered
    // prices, lowered her head.
    if (ABSTRACT.test(obj))
      return null;
    if (/^(?:raise|raises|raised|raising)$/.test(v))
      return 'raise';
    if (/^(?:hoist|hoists|hoisted|hoisting)$/.test(v))
      return 'hoist';
    if (/^(?:lower|lowers|lowered|lowering)$/.test(v))
      return 'lower';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Sag change the line asserts. Probe
 * 2026-12-25: the whole sag/droop class
 * cast NOTHING in place — "the tent sagged
 * under the rain", "the branches drooped
 * over the path", "the wire sagged between
 * the poles", "her head drooped over the
 * book" and "the old roof sagged in the
 * middle" all sat at x/y 0 with no scale
 * track on nature slide casts, so the one
 * change the line names — a thing sinking
 * in the middle under its own weight, or
 * bending down at its tip where it stands
 * — never happened. Sag is one carrying
 * move in place (planSceneMotion): sagging
 * sinks in the middle, spreads a little
 * and stays sagged, drooping bends down
 * with a growing tilt and stays drooped.
 * Scale stays inside the 4% auto cap.
 * Abstract sagging does not sink anything:
 * prices sagged, demand sagged, her
 * spirits drooped. Noun/label spellings
 * rest: a sagging roof, the drooping
 * branches, a sag in the wire. Denied/
 * future/hoped change rests via the same
 * clause-scope reading as every verb. */
type SagKind = 'sag' | 'droop';
function assertedSag(caption: string): SagKind | null {
  const ABSTRACT = /^(?:price|prices|demand|sales|market|markets|spirit|spirits|mood|morale|energy|confidence|interest|support|economy|currency|dollar|rupee|hope|hopes|enthusiasm)$/;
  const phraseAt = (words: string[], i: number): SagKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // -ing before a bare noun is a compound or
    // label, not the event: a sagging roof,
    // drooping branches. An -ing verb takes a
    // preposition, an adverb, or ends the
    // clause (tent sagging under the rain,
    // branches drooping over the path).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|low|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb, or
    // at the head of the line, before its noun
    // names the state: the sagged tent, a
    // drooped head. A subject before it is the
    // event (the tent sagged).
    if (/^(?:sagged|drooped)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|low|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the dip, not the
    // event: a sag in the wire, the sag grew.
    // The verb follows its subject (wires sag
    // between the poles).
    if (/^(?:sag|droop)$/.test(v)
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|in|of)$/.test(prev))
      && !det)
      return null;
    // An abstract subject or object is telling,
    // not a thing sinking where it stands:
    // prices sagged, demand sagged, her
    // spirits drooped.
    if (ABSTRACT.test(prev) || ABSTRACT.test(obj)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|new|clear)$/.test(prev)))
      return null;
    if (/^(?:sag|sags|sagged|sagging)$/.test(v))
      return 'sag';
    if (/^(?:droop|droops|drooped|drooping)$/.test(v))
      return 'droop';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Crumple change the line asserts. Probe
 * 2026-12-25: the whole crumple/wrinkle/
 * crease class cast NOTHING in place —
 * "she crumpled the letter" and "the paper
 * crumpled in her hand" even arrived
 * rotate-in on a generic turning cast,
 * while "the cloth wrinkled in the wash",
 * "she creased the page" and "the sari
 * creased at the fold" sat at x/y 0 with
 * no scale track on nature slide casts, so
 * the one change the line names — a flat
 * thing balling up, lining, or folding
 * where it stands — never happened.
 * Crumple is one carrying move in place
 * (planSceneMotion): crumpling draws in,
 * tilts and shrinks most and stays
 * crumpled, wrinkling crosses its tilt
 * and settles lined, creasing folds to a
 * held tilt and stays creased. Scale
 * stays inside the 4% auto cap. A face
 * does not wrinkle the layer (her
 * forehead wrinkled, he wrinkled his
 * nose, her face creased into a smile —
 * expression, not the thing changing),
 * a person crumpling under pressure or
 * to the floor is collapse, not paper,
 * and abstract crumpling rests: hopes
 * crumpled, resistance crumpled. Noun/
 * label spellings rest: a crumpled
 * letter, the wrinkled cloth, a crease
 * in the page, wrinkles deepened. Denied/
 * future/hoped change rests via the same
 * clause-scope reading as every verb. */
type CrumpleKind = 'crumple' | 'wrinkle' | 'crease';
function assertedCrumple(caption: string): CrumpleKind | null {
  const ABSTRACT = /^(?:forehead|nose|face|brow|brows|hope|hopes|dream|dreams|confidence|resistance|defence|defense|laughter|smile)$/;
  const phraseAt = (words: string[], i: number): CrumpleKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Phrasal object: crumpled up the
    // letter, and the object in the middle
    // (crumpled the letter up).
    const particle = p === 'up'
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2);
    const obj = particle ? (words[i + 3] ?? '')
      : det ? p2 : p;
    // -ing before a bare noun is a compound or
    // label, not the event: crumpling paper,
    // wrinkling cloth. An -ing verb takes a
    // determiner object or its particle
    // (crumpling the letter, creasing up
    // the page is not read; creasing the
    // page is).
    if (/ing$/.test(v) && p && !det && !particle
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb, or
    // at the head of the line, before its noun
    // names the state: a crumpled letter, the
    // wrinkled cloth, a creased page. A
    // subject before it is the event, and a
    // passive keeps it (the letter was
    // crumpled).
    if (/^(?:crumpled|wrinkled|creased|rumpled|scrunched)$/.test(v)
      && p && !det && !particle
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the line or fold,
    // not the event: a crease in the page,
    // the wrinkles deepened. The verb takes
    // a determiner object or a subject before
    // it (cloth wrinkles in the wash).
    if (/^(?:crumple|wrinkle|wrinkles|crease|rumple|scrunch)$/.test(v)
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev))
      && !det)
      return null;
    // A person crumpling is collapse, not a
    // thing balling up: she crumpled under
    // pressure, he crumpled to the floor.
    if (/^(?:crumple|crumples|crumpled|crumpling)$/.test(v)
      && /^(?:she|he|they|i|we|you)$/.test(prev)
      && /^(?:under|to|in|onto)$/.test(p))
      return null;
    // A person scrunching down is posture,
    // not paper balling up.
    if (/^(?:scrunch|scrunches|scrunched|scrunching)$/.test(v)
      && /^(?:she|he|they|i|we|you)$/.test(prev)
      && p === 'down')
      return null;
    // A face or abstract subject/object is
    // telling, not a flat thing changing
    // where it stands: her forehead
    // wrinkled, he wrinkled his nose, hopes
    // crumpled.
    if (ABSTRACT.test(prev) || ABSTRACT.test(obj)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|new|clear)$/.test(prev)))
      return null;
    // Rumpling/scrunching is the same flat
    // thing losing its smoothness (probe
    // 2026-12-25: both sat at x/y 0); a face
    // or nose scrunching rests on the
    // abstract guard above.
    if (/^(?:crumple|crumples|crumpled|crumpling|scrunch|scrunches|scrunched|scrunching)$/.test(v))
      return 'crumple';
    if (/^(?:wrinkle|wrinkles|wrinkled|wrinkling|rumple|rumples|rumpled|rumpling)$/.test(v))
      return 'wrinkle';
    if (/^(?:crease|creases|creased|creasing)$/.test(v))
      return 'crease';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Coil change the line asserts. Probe
 * 2026-12-25: the whole coil/wind/unwind
 * class cast NOTHING in place — "she
 * coiled the rope", "the snake coiled
 * beside the stone", "she wound the
 * thread around the spool" and "she
 * unwound the yarn" all sat at x/y 0
 * with no scale track on nature slide
 * casts, so the one change the line
 * names — a long thing winding into
 * loops, wrapping round, or loosening
 * back out where it stands — never
 * happened. Coil is one carrying move
 * in place (planSceneMotion): coiling
 * draws in, turns and compacts most and
 * stays coiled, winding sweeps its turn
 * widest and stays wound, unwinding
 * turns back, spreads and stays loose.
 * Scale stays inside the 4% auto cap.
 * The weather does not wind the layer
 * (the wind blew, strong winds rose),
 * an injury is not a winding (the wound
 * healed — its heal cast stands), a
 * person unwinding after work is rest,
 * not yarn, and the wound-up idiom
 * rests (wound up in hospital, wound up
 * doing the work) while wound up the
 * rope enacts. A winding road/story is
 * a route, not a coil. Noun/label
 * spellings rest: a coil of rope, a
 * coiled rope, the winding road. Denied/
 * future/hoped change rests via the same
 * clause-scope reading as every verb. */
type CoilKind = 'coil' | 'wind' | 'unwind';
function assertedCoil(caption: string): CoilKind | null {
  const ABSTRACT = /^(?:story|road|path|lane|trail|river|tension|stress|pressure|anxiety|anger|conversation|journey|route)$/;
  const PEOPLE = /^(?:she|he|they|i|we|you|workers|children|women|men|farmers|teachers|students|families|people|mother|father|girl|boy|man|woman)$/;
  const phraseAt = (words: string[], i: number): CoilKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Phrasal object: wound up the rope,
    // and the object in the middle (wound
    // the rope up, coiled the rope up).
    const particle = p === 'up'
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2);
    const obj = particle ? (words[i + 3] ?? '')
      : det ? p2 : p;
    // -ing before a bare noun is a compound or
    // label, not the event: winding road,
    // coiling rope. An -ing verb takes a
    // determiner object, its particle, or a
    // wrapping phrase (winding the thread,
    // rope winding around the spool).
    if (/ing$/.test(v) && p && !det && !particle
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|round|onto|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner/adverb, or
    // at the head of the line, before its noun
    // names the state: a coiled rope, the
    // unwound yarn. A subject before it is the
    // event, and a passive keeps it (the yarn
    // was unwound, the thread was wound).
    if (/^(?:coiled|wound|unwound)$/.test(v)
      && p && !det && !particle
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|freshly|newly|well|very|tightly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|around|round|onto|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the loops or the
    // weather, not the event: a coil of rope,
    // the wind blew, strong winds rose. The
    // verb takes a determiner object or a
    // subject before it (she coils rope, the
    // thread winds around the spool).
    if (/^(?:coil|coils|wind|winds)$/.test(v)
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|strong|cold|warm|hot|dry|north|south|east|west)$/.test(prev))
      && !det && !particle)
      return null;
    if (/^(?:wind|winds)$/.test(v) && !det && !particle
      && /^(?:of|across|through|over|in|from|down|up)$/.test(p))
      return null;
    // An injury is not a winding: the wound
    // healed, a wound opened. The verb takes
    // a determiner/particle object, a wrapping
    // phrase, or a passive subject.
    if (v === 'wound' && !det && !particle
      && /^(?:the|a|an|that|this|her|his|their|its|my|your|deep|old|fresh|open)$/.test(prev))
      return null;
    // The wound-up idiom ends somewhere, it
    // does not wrap anything: wound up in
    // hospital, wound up doing the work.
    // Wound up the rope enacts (particle).
    if (v === 'wound' && p === 'up' && !particle)
      return null;
    // A person unwinding is rest, not yarn:
    // she unwound after work. Unwinding a
    // thing (determiner object) enacts.
    if (/^(?:unwind|unwinds|unwound|unwinding)$/.test(v)
      && PEOPLE.test(prev) && !det && !particle)
      return null;
    // A route or abstract subject/object is
    // telling, not a long thing winding
    // where it stands: the road wound up
    // the hill, tension unwound.
    if (ABSTRACT.test(prev) || ABSTRACT.test(obj)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|new|clear)$/.test(prev)))
      return null;
    if (/^(?:coil|coils|coiled|coiling)$/.test(v))
      return 'coil';
    if (/^(?:unwind|unwinds|unwound|unwinding)$/.test(v))
      return 'unwind';
    if (/^(?:wind|winds|wound|winding)$/.test(v))
      return 'wind';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Merge change the line asserts. Probe
 * 2026-12-25: the whole merge/separate/
 * diverge class cast NOTHING in place —
 * "the two streams merged below the
 * bridge" travelled down and out, "workers
 * merged the two paths into one", "the
 * paths separated at the banyan tree",
 * "she separated the grain from the husk"
 * and "the roads diverged beyond the
 * village" all sat at x/y 0 with no scale
 * track on nature slide casts, so the one
 * change the line names — two things
 * becoming one, one thing parting from
 * another, a way forking apart where it
 * stands — never happened. (Converging is
 * gather's cast and a split is fracture's;
 * these verbs were in no list.) A second
 * probe the same day found the rest of the
 * family in the same state: "workers
 * combined the two channels", "the streams
 * combined", "workers united the two
 * pipes", "the road divided at the
 * market", "workers divided the field"
 * and "the paths parted" all sat at x/y 0
 * with no scale track on nature slide
 * casts. Merge is one carrying move in
 * place (planSceneMotion), each verb in
 * its own shape: merging draws in,
 * straightens and grows a little fuller
 * and stays one, combining sweeps across
 * and down into its mixture and stays
 * combined, uniting draws back and up
 * into one line and stays united,
 * separating pulls to one side, tilts
 * away and thins and stays apart,
 * dividing steps across, tilts the other
 * way and thins and stays divided,
 * parting sweeps back and down and stays
 * parted, diverging/forking angles off
 * the other way and stays forked. Scale
 * stays inside the 4% auto cap. Opinions
 * diverging or dividing, companies
 * merging, combined efforts, workers
 * uniting for wages, divided money and a
 * couple separating or parting are
 * telling, not a thing joining or parting
 * where it stands; a fork in the road and
 * forking hay are a noun and a tool, a
 * combine harvester and a spare part are
 * things, and the digital divide is a
 * gap, not a road forking. Noun/label
 * spellings rest: the merged streams, a
 * separate room, merging lanes, the
 * combined channels, a united front, the
 * divided field, parted curtains. Denied/
 * future/hoped change rests via the same
 * clause-scope reading as every verb. */
type MergeKind = 'merge' | 'combine' | 'unite'
  | 'separate' | 'divide' | 'part' | 'diverge';
function assertedMerge(caption: string): MergeKind | null {
  const ABSTRACT = /^(?:opinions|opinion|views|view|ideas|idea|companies|company|firms|firm|parties|party|accounts|account|data|records|record|files|file|lists|list|prices|price|truth|fiction|fact|facts|efforts|effort|strength|resources|money|cash|funds|income|cost|costs|bill|bills|rent|profits|loyalties|loyalty|ways|savings|hair|front|nations|states|kingdom|emirates|airlines)$/;
  const PEOPLE = /^(?:she|he|they|couple|husband|wife|partners|partner|workers|farmers|villagers|women|men|students|teachers|families)$/;
  const phraseAt = (words: string[], i: number): MergeKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // The object head sits past a count or
    // plain adjective: combined the two
    // channels, united the two pipes,
    // divided the old field.
    const obj = det
      && /^(?:two|three|four|five|six|several|many|new|old)$/.test(p2)
      ? (words[i + 3] ?? '') : det ? p2 : p;
    // -ing before a bare noun is a compound or
    // label, not the event: merging lanes,
    // diverging roads, combining channels as
    // a heading, parting gift. An -ing verb
    // takes a determiner object or a place
    // phrase (merging the paths, streams
    // merging below the bridge).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: the merged streams, the
    // separated grain, the combined channels,
    // a united front, the divided field,
    // parted curtains. A subject before it is
    // the event, and a passive keeps it (the
    // paths were merged, the field was
    // divided).
    if (/^(?:merged|combined|united|separated|divided|parted|diverged|forked)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // Separate before its noun is the adjective
    // (a separate room, separate ways), and
    // kept separate from is a state. The verb
    // takes a determiner object (separate the
    // grain) or a subject before it (the paths
    // separate here).
    if (v === 'separate' && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|kept|keep|keeps|stayed|stay|remained|remain)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // The bare noun names the thing, not the
    // event: a combine harvester, the combine
    // waited, a spare part, the part waited,
    // the digital divide widened. The verb
    // follows its subject (workers combine
    // channels, the paths part here, the road
    // divides at the market).
    if (v === 'combine'
      && (p === 'harvester'
        || (/^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev)
          && !det)))
      return null;
    if (v === 'part'
      && /^(?:the|a|an|that|this|her|his|their|its|my|your|spare|missing|main|first|last|other)$/.test(prev)
      && !det)
      return null;
    if (v === 'divide'
      && /^(?:the|a|an|that|this|her|his|their|its|my|your|digital|great|wide|widening)$/.test(prev)
      && !det)
      return null;
    // A fork is a noun or a tool unless a way
    // itself forks: a fork in the road, she
    // forked the hay. The road/trail/river
    // forking enacts, with no determiner object.
    if (/^(?:fork|forks|forked|forking)$/.test(v)) {
      if (det) return null;
      if (!/^(?:road|roads|path|paths|trail|trails|lane|lanes|track|tracks|river|rivers|stream|streams)$/
        .test(prev)
        && !/^(?:road|roads|path|paths|trail|trails|lane|lanes|track|tracks|river|rivers|stream|streams)$/
          .test(words[i - 2] ?? ''))
        return null;
      return 'diverge';
    }
    // An abstract subject or object is telling,
    // not a thing joining or parting where it
    // stands: opinions diverged or divided,
    // companies merged, she merged the
    // accounts, they combined their efforts,
    // she divided the money, they parted
    // ways, she parted her hair.
    if (ABSTRACT.test(prev) || ABSTRACT.test(obj)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|two|new)$/.test(prev)))
      return null;
    // People joining or parting in solidarity
    // or in life is telling, not a thing
    // joined or pulled apart: a couple
    // separating, workers uniting for wages,
    // they parted at the station, she parted
    // with her savings. Joining or parting a
    // thing (determiner object) enacts, and
    // so does parting into groups; separated
    // at birth is the idiom.
    if (/^(?:separate|separates|separated|separating)$/.test(v)
      && ((PEOPLE.test(prev) && !det && p !== 'into')
        || (p === 'at' && p2 === 'birth')))
      return null;
    // A bare object is still a thing joined
    // or parted (she combined flour, workers
    // parted reeds); no object, or only a
    // purpose/place phrase, is the people
    // themselves joining or parting.
    if (/^(?:combine|combines|combined|combining|unite|unites|united|uniting)$/.test(v)
      && PEOPLE.test(prev)
      && (p === ''
        || /^(?:for|to|against|behind|with|at|in|on|over|under|near|beside|after|before|as|while|and)$/.test(p)))
      return null;
    if (/^(?:part|parts|parted|parting)$/.test(v)
      && ((PEOPLE.test(prev)
          && (p === ''
            || /^(?:for|to|against|behind|with|at|in|on|over|under|near|beside|after|before|as|while|and)$/.test(p)))
        || p === 'with'))
      return null;
    // A family divided over land is a dispute;
    // children dividing into groups and
    // workers dividing a field enact.
    if (/^(?:divide|divides|divided|dividing)$/.test(v)
      && (PEOPLE.test(prev) || prev === 'family')
      && /^(?:over|on|about)$/.test(p))
      return null;
    if (/^(?:merge|merges|merged|merging)$/.test(v))
      return 'merge';
    if (/^(?:combine|combines|combined|combining)$/.test(v))
      return 'combine';
    if (/^(?:unite|unites|united|uniting)$/.test(v))
      return 'unite';
    if (/^(?:separate|separates|separated|separating)$/.test(v))
      return 'separate';
    if (/^(?:divide|divides|divided|dividing)$/.test(v))
      return 'divide';
    if (/^(?:part|parts|parted|parting)$/.test(v))
      return 'part';
    if (/^(?:diverge|diverges|diverged|diverging)$/.test(v))
      return 'diverge';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Gradual change the line asserts. Probe
 * 2026-12-25: the whole accumulate/erode/
 * mature class cast NOTHING in place —
 * "dust accumulated on the shelves", "snow
 * accumulated on the roof", "the riverbank
 * eroded after the flood", "waves eroded
 * the cliff", "the mangoes matured on the
 * tree" and "the cheese matured in the
 * cellar" all sat at x/y 0 with no scale
 * track on nature slide casts, so the one
 * change the line names — a pile building
 * up, a bank wearing away, fruit or cheese
 * coming to fullness where it stands —
 * never happened. (Ripening is ageing's
 * cast and filling is level's; these verbs
 * were in no list.) Gradual change is one
 * carrying move in place (planSceneMotion):
 * accumulating gathers in, rises and grows
 * fuller and stays piled, eroding sinks,
 * spreads and thins and stays worn away,
 * maturing lifts, straightens and grows
 * fuller and stays mature. Scale stays
 * inside the 4% auto cap. Interest
 * accumulating, trust eroding, a plan
 * maturing and a person maturing are
 * telling, not a thing changing where it
 * stands. Noun/label spellings rest:
 * accumulated dust, an eroded bank, a
 * mature tree, maturing cheese. Denied/
 * future/hoped change rests via the same
 * clause-scope reading as every verb. */
type GradualKind = 'accumulate' | 'erode' | 'mature';
function assertedGradual(caption: string): GradualKind | null {
  const ABSTRACT = /^(?:interest|debt|debts|evidence|wealth|trust|confidence|rights|support|authority|freedom|patience|resolve|plan|plans|idea|ideas|market|judgement|judgment|taste)$/;
  const PEOPLE = /^(?:she|he|they|i|we|you|children|women|men|farmers|teachers|students|families|people|mother|father|girl|boy|man|woman)$/;
  const phraseAt = (words: string[], i: number): GradualKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // -ing before a bare noun is a compound or
    // label, not the event: accumulating dust,
    // eroding bank, maturing cheese. An -ing
    // verb takes a determiner object or a
    // place phrase (dust accumulating on the
    // shelves, cheese maturing in the cellar).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: accumulated dust, an eroded
    // bank, matured cheese. A subject before
    // it is the event, and a passive keeps it
    // (the coins were accumulated).
    if (/^(?:accumulated|eroded|matured)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // Mature before its noun is the adjective
    // (a mature tree, mature students). The
    // verb takes a determiner object (mature
    // the wine) or a subject before it (the
    // mangoes mature on the tree).
    if (v === 'mature' && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // An abstract subject or object is telling,
    // not a thing building, wearing or coming
    // to fullness where it stands: interest
    // accumulated, trust eroded, the plan
    // matured, she accumulated evidence.
    if (ABSTRACT.test(prev) || ABSTRACT.test(obj)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your|public|new)$/.test(prev)))
      return null;
    // A person maturing is growing up, not
    // fruit or cheese coming to fullness.
    // Maturing a thing (determiner object)
    // enacts: she matured the wine.
    if (/^(?:mature|matures|matured|maturing)$/.test(v)
      && PEOPLE.test(prev) && !det)
      return null;
    if (/^(?:accumulate|accumulates|accumulated|accumulating)$/.test(v))
      return 'accumulate';
    if (/^(?:erode|erodes|eroded|eroding)$/.test(v))
      return 'erode';
    if (/^(?:mature|matures|matured|maturing)$/.test(v))
      return 'mature';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Kitchen change the line asserts. Probe
 * 2026-12-25: the whole brew/steep/simmer
 * class cast NOTHING in place — "she brewed
 * the tea", "the tea brewed in the pot",
 * "the soup simmered on the stove" and "she
 * simmered the dal" all sat at x/y 0 with
 * no scale track on nature slide/pop casts,
 * and "she steeped the leaves" / "the
 * leaves steeped in the cup" travelled
 * sideways out (x to 2.38) on the noun
 * "leaves" read as the leave verb, so the
 * one change the line names — tea coming
 * together, leaves sinking into the water,
 * a pot barely bubbling where it stands —
 * never happened. (Fermenting is ferment's
 * cast and boiling is temperature's; these
 * verbs were in no list.) Kitchen change
 * is one carrying move in place
 * (planSceneMotion): brewing gathers in,
 * rises and grows fuller and stays brewed,
 * steeping sinks and spreads into the
 * water and stays steeped, simmering lifts
 * with a bubbling tilt and stays simmering.
 * Scale stays inside the 4% auto cap. A
 * storm or trouble brewing, steeped in
 * history, and anger simmering are telling,
 * not a pot changing where it stands. The
 * adjective steep (a steep hill, the hill
 * was steep) and noun/label spellings rest:
 * brewed tea, steeped leaves, simmering
 * soup, the brew. Denied/future/hoped
 * change rests via the same clause-scope
 * reading as every verb. */
type KitchenKind = 'brew' | 'steep' | 'simmer';
function assertedKitchen(caption: string): KitchenKind | null {
  const ABSTRACT = /^(?:storm|trouble|anger|resentment|tension|discontent|conflict|rebellion|plan|plans|scheme|idea|ideas|history|tradition|lore|mystery|culture|herself|himself|themselves)$/;
  const phraseAt = (words: string[], i: number): KitchenKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // -ing before a bare noun is a compound or
    // label, not the event: brewing tea,
    // steeping leaves, simmering soup. An -ing
    // verb takes a determiner object or a
    // place phrase (tea brewing in the pot,
    // soup simmering on the stove).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: brewed tea, steeped leaves,
    // simmered dal. A subject before it is the
    // event, and a passive keeps it (the tea
    // was brewed).
    if (/^(?:brewed|steeped|simmered)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // Steep is an adjective before its noun or
    // after a copula (a steep hill, the hill
    // was steep, prices steep); the verb takes
    // a determiner object (steep the leaves)
    // or a subject before it (the leaves steep
    // in the cup).
    if (v === 'steep'
      && (/^(?:the|a|an|that|this|her|his|their|its|my|your|was|is|were|are|seems|seemed|grew|grows|looks|looked|very|too|so)$/.test(prev)
        || (prev === '' && p && !det)))
      return null;
    // A brew after a determiner is the drink,
    // not the making (the brew waited).
    if (v === 'brew'
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev))
      return null;
    // An abstract subject or object is telling,
    // not a pot changing where it stands: a
    // storm brewed, trouble brewing, she
    // steeped herself in history, anger
    // simmered, he simmered with resentment.
    if (ABSTRACT.test(prev) || ABSTRACT.test(obj)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev))
      || (/^(?:in|with)$/.test(p) && ABSTRACT.test(p2)))
      return null;
    if (/^(?:brew|brews|brewed|brewing)$/.test(v))
      return 'brew';
    if (/^(?:steep|steeps|steeped|steeping)$/.test(v))
      return 'steep';
    if (/^(?:simmer|simmers|simmered|simmering)$/.test(v))
      return 'simmer';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Blast change the line asserts. Probe
 * 2026-12-25: the whole explode/erupt class
 * cast NOTHING in place — "the volcano
 * erupted above the village", "the boiler
 * exploded in the shed", "workers exploded
 * the rock face" and "lava erupted from the
 * crater" all sat at x/y 0 with no scale
 * track on nature slide/fade casts, so the
 * one change the line names — a thing
 * bursting outward or a crater throwing its
 * contents up where it stands — never
 * happened. (Burst/pop is fracture's cast
 * and blowing up an inflatable is
 * inflation's; these verbs were in no list,
 * and blowing up anything else fell through
 * both.) Blast is one carrying move in
 * place (planSceneMotion): exploding swells
 * to the cap, then collapses, sinks and
 * stays exploded, erupting rises, spreads
 * fuller and stays erupted, detonating
 * kicks the other way and settles smaller.
 * Scale stays inside the 4% auto cap.
 * Anger exploding, a crowd erupting in
 * cheers, exploding with laughter and
 * prices/population exploding are telling,
 * not a thing bursting where it stands.
 * Noun/label spellings rest: an exploded
 * boiler, an erupting volcano, the eruption.
 * Denied/future/hoped change rests via the
 * same clause-scope reading as every verb. */
type BlastKind = 'explode' | 'erupt' | 'detonate';
function assertedBlast(caption: string): BlastKind | null {
  const ABSTRACT = /^(?:anger|rage|fury|laughter|cheers|applause|joy|violence|protests?|prices?|population|cases|demand|growth|news|controversy|scandal|debate|argument|tension|conflict|photo|photos|photograph|image|picture|balloon|tyre|tire|raft|mattress|ring|castle|toy|toys|boat|boats|bed|beds)$/;
  const PEOPLE = /^(?:she|he|they|i|we|you|crowd|audience|children|women|men|people|mother|father|girl|boy|man|woman)$/;
  const phraseAt = (words: string[], i: number): BlastKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const p3 = words[i + 3] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // Blowing up a non-inflatable thing
    // explodes it (blew up the bridge, blew
    // the bridge up, the bridge was blown
    // up, the boiler blew up). Blowing up an
    // inflatable is inflation's cast, blowing
    // up a photo enlarges it, and a person
    // blowing up is anger — all rest here.
    if (/^(?:blow|blows|blew|blowing|blown)$/.test(v)) {
      const upAfter = p === 'up';
      const objBeforeUp = det && p3 === 'up';
      if (!upAfter && !objBeforeUp) return null;
      const target = objBeforeUp ? p2
        : /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
          ? p3 : p2;
      if (ABSTRACT.test(target) || ABSTRACT.test(prev)
        || PEOPLE.test(prev)
        || (upAfter && /^(?:at|in|on|with)$/.test(p2)
          && !/^(?:shed|yard|street|road|village|town|city|field|market|station|depot|factory|warehouse|kitchen|room|house|building|face)$/.test(p3)))
        return null;
      return 'explode';
    }
    if (!/^(?:explode|explodes|exploded|exploding|erupt|erupts|erupted|erupting|detonate|detonates|detonated|detonating)$/.test(v))
      return null;
    // -ing before a bare noun is a compound or
    // label, not the event: exploding boiler,
    // erupting volcano. An -ing verb takes a
    // determiner object or a place phrase
    // (the volcano erupting above the
    // village, workers exploding the rock).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: an exploded boiler, erupted
    // lava. A subject before it is the event,
    // and a passive keeps it (the rock was
    // exploded).
    if (/^(?:exploded|erupted|detonated)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // An abstract subject or object, or a
    // person/crowd bursting with feeling, is
    // telling: anger exploded, prices
    // exploded, the crowd erupted in cheers,
    // he exploded with laughter, she exploded.
    // Blasting a thing (determiner object)
    // enacts: workers exploded the rock.
    if (ABSTRACT.test(prev) || ABSTRACT.test(obj)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev))
      || (/^(?:in|with)$/.test(p) && ABSTRACT.test(p2))
      || (PEOPLE.test(prev) && !det))
      return null;
    if (/^(?:explode|explodes|exploded|exploding)$/.test(v))
      return 'explode';
    if (/^(?:erupt|erupts|erupted|erupting)$/.test(v))
      return 'erupt';
    return 'detonate';
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Sorting change the line asserts. Probe
 * 2026-12-25: the whole sort/arrange class
 * cast NOTHING in place — "workers sorted
 * the grain in the yard", "she sorted the
 * letters on the table", "she arranged the
 * chairs in the hall" and "workers arranged
 * the flowers in the vase" all sat at x/y 0
 * with no scale track on nature slide/rotate
 * casts, so the one change the line names —
 * a heap sifted into kinds, things set in
 * their places where they stand — never
 * happened. (Tidying/organising a place is
 * tidy's cast and gathering things together
 * is gather's; these verbs were in no list.)
 * Sorting is one carrying move in place
 * (planSceneMotion): sorting sifts side to
 * side, settles level, compacts and stays
 * sorted, arranging sweeps across, lifts
 * into place, straightens and stays
 * arranged. Scale stays inside the 4% auto
 * cap. Sorting out a problem, arranging a
 * meeting or a marriage and a sort of boat
 * are telling, not things set in order
 * where they stand. Noun/label spellings
 * rest: the sorted grain, arranged chairs,
 * a sorting office. Denied/future/hoped
 * change rests via the same clause-scope
 * reading as every verb. */
type SortingKind = 'sort' | 'arrange';
function assertedSorting(caption: string): SortingKind | null {
  const ABSTRACT = /^(?:problem|problems|mess|affairs|meeting|meetings|marriage|loan|loans|transport|visit|visits|thoughts|life|finances|dispute|deal|agreement|appointment|appointments|interview|interviews|wedding|funeral|party|event|events|trip|journey|travel|delivery|payment|payments|insurance|care|support|help|herself|himself|themselves|myself|yourself)$/;
  const phraseAt = (words: string[], i: number): SortingKind | null => {
    const v = words[i];
    if (!/^(?:sort|sorts|sorted|sorting|arrange|arranges|arranged|arranging)$/.test(v))
      return null;
    const p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Phrasal object: sorted out the grain,
    // sorted through the letters.
    const particle = /^(?:out|through)$/.test(p)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2);
    const obj = particle ? (words[i + 3] ?? '')
      : det ? p2 : p;
    // A sort after a determiner, or before
    // "of", is the kind, not the sifting: a
    // sort of boat, the sort waited.
    if (v === 'sort'
      && (p === 'of'
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|what|which|every|each|any|some|no)$/.test(prev)))
      return null;
    // Arranging for something, or arranging
    // to do something, organises it; it does
    // not set a thing in its place.
    if (/^arrang/.test(v) && /^(?:for|to)$/.test(p))
      return null;
    // -ing before a bare noun is a compound or
    // label, not the event: sorting office,
    // arranging chairs as a heading. An -ing
    // verb takes a determiner object or a
    // place phrase (grain sorting in the
    // yard, workers sorting the grain).
    if (/ing$/.test(v) && p && !det && !particle
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: the sorted grain, arranged
    // chairs. A subject before it is the
    // event, and a passive keeps it (the
    // chairs were arranged).
    if (/^(?:sorted|arranged)$/.test(v)
      && p && !det && !particle
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // An abstract object is telling, not a
    // thing set in order where it stands:
    // sorted out the problem, arranged a
    // meeting, sorted herself out.
    if (ABSTRACT.test(obj)
      || (particle && ABSTRACT.test(p2)))
      return null;
    return /^sort/.test(v) ? 'sort' : 'arrange';
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Rebuild change the line asserts. Probe
 * 2026-12-25: the whole rebuild class cast
 * NOTHING in place — "workers rebuilt the
 * bridge", "mechanics overhauled the engine",
 * "workers reconstructed the jetty" and "she
 * remodelled the kitchen" all sat at x/y 0
 * with no scale track on nature slide casts
 * (overhauled even slid sideways), so the one
 * change the line names — a broken thing
 * built up whole again, a machine taken
 * apart and put right, a room made into a
 * new shape where it stands — never
 * happened. (Repairing/restoring/renovating
 * is works' cast; these verbs were in no
 * list.) Rebuild is one carrying move in
 * place (planSceneMotion): rebuilding rises
 * out of its tilt, grows fuller and stays
 * rebuilt, reconstructing gathers its pieces
 * in, rises and stays whole, overhauling
 * sweeps the other way, settles down
 * compact and stays overhauled, remodelling
 * sweeps across into its new tilt and stays
 * remodelled. Scale stays inside the 4%
 * auto cap. Abstract objects are telling,
 * not things built where they stand:
 * rebuilding her life or their confidence,
 * overhauling the system, remodelling her
 * image, reconstructing the events. Noun/
 * label spellings rest: the rebuilt bridge,
 * an overhauled engine, the overhaul.
 * Denied/future/hoped change rests via the
 * same clause-scope reading as every verb. */
type RebuildKind = 'rebuild' | 'reconstruct'
  | 'overhaul' | 'remodel';
function assertedRebuild(caption: string): RebuildKind | null {
  const ABSTRACT = /^(?:life|lives|confidence|trust|reputation|career|careers|relationship|relationships|finances|economy|image|events|event|scene|story|past|history|memory|memories|system|systems|process|policy|programme|program|organisation|organization|party|team|marriage|health|fortune|order|peace|hope|hopes|faith|future|identity|brand|business|company|government|society|community)$/;
  const phraseAt = (words: string[], i: number): RebuildKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a bare noun is a compound or
    // label, not the event: rebuilding work,
    // overhauling costs as a heading. An -ing
    // verb takes a determiner object or a
    // place phrase (workers rebuilding the
    // bridge, the bridge rebuilding in place
    // is no telling either way).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: the rebuilt bridge, an
    // overhauled engine, remodelled kitchens.
    // A subject before it is the event, and a
    // passive keeps it (the bridge was
    // rebuilt).
    if (/^(?:rebuilt|reconstructed|overhauled|remodelled|remodeled)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the thing, not the
    // event: the overhaul began, a rebuild
    // was planned. The verb follows its
    // subject and takes an object (mechanics
    // overhaul engines).
    if (/^(?:rebuild|overhaul|remodel)$/.test(v)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your|complete|total|major|full)$/.test(prev)
      && !det)
      return null;
    // An abstract object or subject is
    // telling, not a thing built up where it
    // stands: rebuilt her life, overhauled
    // the system, confidence rebuilt.
    if (ABSTRACT.test(obj)
      || before.some(w => ABSTRACT.test(w)))
      return null;
    if (/^(?:rebuild|rebuilds|rebuilt|rebuilding)$/.test(v))
      return 'rebuild';
    if (/^(?:reconstruct|reconstructs|reconstructed|reconstructing)$/.test(v))
      return 'reconstruct';
    if (/^(?:overhaul|overhauls|overhauled|overhauling)$/.test(v))
      return 'overhaul';
    if (/^(?:remodel|remodels|remodelled|remodeled|remodelling|remodeling)$/.test(v))
      return 'remodel';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Trimming change the line asserts. Probe
 * 2026-12-25: the whole trimming class cast
 * NOTHING in place — "she trimmed the
 * hedge", "workers pruned the mango trees",
 * "she clipped the hedge" and "the hedge
 * was trimmed" all sat at x/y 0 with no
 * scale track on nature slide casts, so the
 * one change the line names — a thing cut
 * back to shape where it stands — never
 * happened. (Shortening is resize's cast;
 * these verbs were in no list.) Trimming is
 * one carrying move in place
 * (planSceneMotion): trimming sweeps across,
 * levels down and stays trimmed, pruning
 * straightens out of its tilt, rises as it
 * lightens and stays pruned, clipping snips
 * sideways into its new tilt and stays
 * clipped. Scale stays inside the 4% auto
 * cap. Abstract objects are telling, not
 * things cut where they stand: trimming
 * the budget or costs, pruning spending,
 * clipping her wings or her speech. Noun/
 * label spellings rest: the trimmed hedge,
 * pruning shears, a trim figure, the clip.
 * Denied/future/hoped change rests via the
 * same clause-scope reading as every verb. */
type TrimmingKind = 'trim' | 'prune' | 'clip';
function assertedTrimming(caption: string): TrimmingKind | null {
  const ABSTRACT = /^(?:budget|budgets|cost|costs|expense|expenses|spending|price|prices|workforce|staff|list|lists|debt|debts|deficit|deficits|tax|taxes|wage|wages|salary|salaries|hours|speech|words|accent|voice|wings|programme|program|services|service|funding|support)$/;
  const phraseAt = (words: string[], i: number): TrimmingKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // -ing before a bare noun is a compound or
    // label, not the event: pruning shears,
    // trimming tools as a heading. An -ing
    // verb takes a determiner object or a
    // place phrase (workers pruning the
    // trees, the hedge trimming in the yard
    // is no telling either way).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: the trimmed hedge, pruned
    // trees, a clipped hedge. A subject
    // before it is the event, and a passive
    // keeps it (the hedge was trimmed).
    if (/^(?:trimmed|pruned|clipped)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun/adjective names the thing
    // or its shape, not the event: the clip
    // waited, a trim figure, the prune
    // harvest. The verb follows its subject
    // and takes an object (workers trim
    // hedges, she clips the hedge).
    if (/^(?:trim|prune|clip)$/.test(v)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev)
      && !det)
      return null;
    // An abstract object or subject is
    // telling, not a thing cut back where it
    // stands: trimmed the budget, pruned
    // spending, clipped her wings, costs
    // trimmed.
    if (ABSTRACT.test(obj)
      || before.some(w => ABSTRACT.test(w)))
      return null;
    if (/^(?:trim|trims|trimmed|trimming)$/.test(v))
      return 'trim';
    if (/^(?:prune|prunes|pruned|pruning)$/.test(v))
      return 'prune';
    if (/^(?:clip|clips|clipped|clipping)$/.test(v))
      return 'clip';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Mixing change the line asserts. Probe
 * 2026-12-25: the whole mixing class cast
 * NOTHING in place — "she stirred the soup",
 * "she whisked the eggs", "workers churned
 * the curd" and "she kneaded the dough" all
 * sat at x/y 0 with no scale track on nature
 * slide/rotate casts, so the one change the
 * line names — a thing worked round, beaten
 * light, rolled deep or pressed out where
 * it stands and left mixed — never happened.
 * (Brewing/steeping/simmering is kitchen's
 * cast; these verbs were in no list.) Mixing
 * is one carrying move in place
 * (planSceneMotion): stirring sweeps round
 * and settles mixed, whisking crosses light
 * and rises airy, churning rolls deep and
 * settles compact, kneading presses down
 * and spreads. Scale stays inside the 4%
 * auto cap. Abstract stirring does not mix
 * anything: stirred up trouble, anger
 * stirred, her stomach churned, churned out
 * reports, whisked the children away.
 * Noun/label spellings rest: the stirred
 * soup, a stirring spoon, the whisk waited.
 * Denied/future/hoped change rests via the
 * same clause-scope reading as every verb. */
type MixingKind = 'stir' | 'whisk' | 'churn' | 'knead';
function assertedMixing(caption: string): MixingKind | null {
  const ABSTRACT = /^(?:trouble|debate|controversy|anger|emotion|emotions|feeling|feelings|memory|memories|heart|soul|crowd|interest|curiosity|imagination|resentment|hatred|fear|hope|hopes|stomach|sleep|dream|dreams|bed|meal|dinner|lunch|reports|report|shoulders|shoulder|back|neck|muscles|muscle)$/;
  const phraseAt = (words: string[], i: number): MixingKind | null => {
    const v = words[i], p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Phrasal object: stirred in the salt,
    // whisked up the eggs, and the object in
    // the middle (stirred the salt in).
    const particle = (p === 'in' || p === 'up')
      && !!p2
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p2);
    const obj = particle
      ? (/^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
        ? (words[i + 3] ?? '') : p2)
      : det ? p2 : p;
    const before = words.slice(Math.max(0, i - 4), i);
    // Carrying off, producing and travelling
    // are not mixing where it stands: whisked
    // the children away, whisked away the
    // children, churned out reports, whisked
    // through the village.
    if (p === 'away' || p === 'out' || p === 'through'
      || (det && (words[i + 3] ?? '') === 'away'))
      return null;
    // -ing before a bare noun is a compound or
    // label, not the event: a stirring spoon,
    // whisking bowls. An -ing verb takes a
    // determiner object or a place phrase
    // (stirring the soup, soup stirring in
    // the pot).
    if (/ing$/.test(v) && p && !det && !particle
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: the stirred soup, whisked
    // eggs, kneaded dough. A subject before it
    // is the event, and a passive keeps it
    // (the soup was stirred).
    if (/^(?:stirred|whisked|churned|kneaded)$/.test(v)
      && p && !det && !particle
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the tool, not the
    // event: the whisk waited, a churn
    // waited. The verb follows its subject
    // and takes an object (she whisks eggs,
    // workers churn curd).
    if (/^(?:stir|whisk|churn)$/.test(v)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev)
      && !det)
      return null;
    // An abstract object or subject is
    // telling, not a thing mixed where it
    // stands: stirred up trouble, anger
    // stirred, her stomach churned, kneaded
    // her shoulders.
    if (ABSTRACT.test(obj)
      || before.some(w => ABSTRACT.test(w)))
      return null;
    if (/^(?:stir|stirs|stirred|stirring)$/.test(v))
      return 'stir';
    if (/^(?:whisk|whisks|whisked|whisking)$/.test(v))
      return 'whisk';
    if (/^(?:churn|churns|churned|churning)$/.test(v))
      return 'churn';
    if (/^(?:knead|kneads|kneaded|kneading)$/.test(v))
      return 'knead';
    return null;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Ordering change the line asserts. Probe
 * 2026-12-25: the whole stack/align/order
 * class cast NOTHING in place — "workers
 * stacked the bricks beside the wall" rose
 * on a nature slide (y to -2.59), while
 * "she aligned the chairs in the hall",
 * "she ordered the books on the shelf",
 * "workers piled the sacks in the store"
 * and "she lined up the bottles on the
 * table" all sat at x/y 0 with no scale
 * track, so the one change the line names —
 * things built into a pile, straightened
 * into a row, set in sequence or spread
 * along a line where they stand — never
 * happened. (Sorting/arranging is sorting's
 * cast and tidying a place is tidy's; these
 * verbs were in no list.) Ordering is one
 * carrying move in place (planSceneMotion):
 * stacking rises in steps and stays stacked,
 * piling sweeps in, settles low and stays
 * piled, aligning sweeps across, straightens
 * and stays aligned, ordering steps into
 * sequence and stays ordered, lining up
 * spreads along its line and stays lined
 * up. Scale stays inside the 4% auto cap.
 * Abstract ordering does not set a thing in
 * place: odds or a deck stacked, work or
 * pressure piling up, interests or values
 * aligning, support lining up. Ordering
 * only enacts with an arrangement cue (on
 * the shelf, in a row, by size), never a
 * purchase or command (ordered food, ordered
 * the workers to leave). Noun/label
 * spellings rest: the stack waited, stacked
 * bricks, aligned chairs, a line of bottles.
 * Denied/future/hoped change rests via the
 * same clause-scope reading as every verb. */
type OrderingKind = 'stack' | 'pile' | 'align'
  | 'order' | 'line';
function assertedOrdering(caption: string): OrderingKind | null {
  const ABSTRACT = /^(?:odds|deck|work|pressure|criticism|blame|problems|problem|evidence|charges|debt|debts|interests|interest|values|value|goals|goal|policy|policies|strategy|priorities|incentives|stars|support|votes|jobs|interviews|meetings|party|government|company|movement|food|meal|lunch|dinner|taxi|goods|supplies|equipment|medicine|tickets|payment|release|arrest|inquiry|investigation)$/;
  const phraseAt = (words: string[], i: number): OrderingKind | null => {
    const v = words[i];
    const kind: OrderingKind | null =
      /^(?:stack|stacks|stacked|stacking)$/.test(v) ? 'stack'
      : /^(?:pile|piles|piled|piling)$/.test(v) ? 'pile'
      : /^(?:align|aligns|aligned|aligning)$/.test(v) ? 'align'
      : /^(?:order|orders|ordered|ordering)$/.test(v) ? 'order'
      : /^(?:line|lines|lined|lining)$/.test(v) ? 'line'
      : null;
    if (!kind) return null;
    const p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const p3 = words[i + 3] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const particleUp = p === 'up';
    const objectBeforeUp = (det && p3 === 'up')
      || (!!p && !det && p2 === 'up'
        && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|at|after|by|near|behind|against|along)$/.test(p));
    const objIndex = particleUp
      ? (/^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
        ? i + 3 : i + 2)
      : objectBeforeUp ? (det ? i + 2 : i + 1)
      : det ? i + 2 : i + 1;
    const obj = words[objIndex] ?? '';
    const ahead = words.slice(i + 1, i + 10).join(' ');
    // Lining only enacts as the phrasal event
    // or along a surface: lined up the
    // bottles, bottles lined up, lined the
    // chairs along the wall. A line of
    // bottles, lined paper and lined pockets
    // name a thing or a state, not a row
    // being formed where it stands.
    if (kind === 'line'
      && !particleUp && !objectBeforeUp
      && !/^(?:along|across)$/.test(p)
      && !((det && /^(?:along|across)$/.test(p3))
        || (!det && !!p
          && /^(?:along|across)$/.test(p2))))
      return null;
    // Ordering only enacts when the line says
    // where or by what the things are set:
    // ordered the books on the shelf, in a
    // row, by size, alphabetically. Without
    // that cue it is a purchase or a command:
    // ordered food, ordered the workers to
    // leave, the court ordered payment.
    if (kind === 'order') {
      const cue = /\b(?:on|in|along|across) (?:the |a |an )?(?:shelf|shelves|table|desk|row|line|sequence|floor|wall)\b/.test(ahead)
        || /\bby (?:size|height|colour|color|date|name|age|weight|length)\b/.test(ahead)
        || /\binto (?:a |an )?(?:rows|lines|groups|piles|row|line|group|pile)\b/.test(ahead)
        || /\b(?:neatly|carefully|alphabetically|chronologically)\b/.test(ahead);
      if (!cue) return null;
      if ((det && p3 === 'to')
        || (!det && !!p && p2 === 'to'))
        return null;
    }
    // Cards or odds stacked against someone
    // are the idiom, not a pile being built;
    // snow stacked against a fence enacts.
    if (kind === 'stack' && p === 'against'
      && words.slice(Math.max(0, i - 3), i)
        .some(w => /^(?:cards|odds)$/.test(w)))
      return null;
    // Piling on pressure or criticism, and
    // aligning with a party or government,
    // are telling, not things set in place.
    if (kind === 'pile' && p === 'on') {
      const target = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
        ? p3 : p2;
      if (!target || ABSTRACT.test(target))
        return null;
    }
    if (kind === 'align' && p === 'with') {
      const target = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
        ? p3 : p2;
      if (ABSTRACT.test(target)) return null;
    }
    // -ing before a bare noun is a compound or
    // label, not the event: stacking bricks,
    // aligning chairs, ordering books as a
    // heading. An -ing verb takes a
    // determiner object, a particle, or a
    // place phrase (workers stacking the
    // bricks, bottles lining up).
    if (/ing$/.test(v) && p && !det
      && !particleUp && !objectBeforeUp
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|against|along|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: stacked bricks, piled sacks,
    // aligned chairs, ordered books. A subject
    // before it is the event, and a passive
    // keeps it (the bricks were stacked).
    if (/^(?:stacked|piled|aligned|ordered|lined)$/.test(v)
      && p && !det && !particleUp && !objectBeforeUp
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|against|along|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the thing, not the
    // event: the stack waited, a pile of
    // sacks, the order of books, a line of
    // bottles. The verb follows its subject
    // and takes an object or particle
    // (workers stack bricks, bottles line up).
    if (/^(?:stack|pile|order|line)$/.test(v)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev)
      && !det && !particleUp && !objectBeforeUp)
      return null;
    // An abstract subject or object is
    // telling, not a thing set in place where
    // it stands: work piled up, interests
    // aligned, stacked the odds, aligned
    // values, support lined up.
    if (ABSTRACT.test(prev) || ABSTRACT.test(obj)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev))
      || (/^(?:was|were|is|are|been|being)$/.test(prev)
        && words.slice(Math.max(0, i - 3), i)
          .some(w => ABSTRACT.test(w))))
      return null;
    return kind;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Magnitude change the line asserts. Probe
 * 2026-12-25: the whole multiply class cast
 * NOTHING in place — "prices doubled in five
 * years", "the population tripled in the
 * town", "the harvest halved after the
 * drought", "workers multiplied the
 * seedlings", "sales quadrupled in a year"
 * and "the crowd dwindled by evening" all
 * sat at x/y 0 with no scale track, while
 * "income grew" and "the river shrank"
 * already changed in place. In an explainer
 * the doubled/tripled/halved figure IS the
 * change the line names, and it never
 * happened. Magnitude is one carrying move
 * in place (planSceneMotion): doubling steps
 * up and stays doubled, tripling rises
 * further, multiplying spreads fuller,
 * halving sinks smaller and stays halved,
 * dwindling settles low and stays diminished.
 * Scale stays inside the 4% auto cap.
 * Turning back is not doubling (doubled back,
 * doubled over in pain), and an emotion
 * doubling is telling, not a figure changing
 * (her joy doubled, his grief multiplied,
 * hope dwindled). Noun/label spellings rest:
 * a double bed, the doubled prices, a
 * tripled harvest. Denied/future/hoped
 * change rests via the same clause-scope
 * reading as every verb. */
type MagnitudeKind = 'double' | 'triple'
  | 'multiply' | 'halve' | 'dwindle';
function assertedMagnitude(caption: string): MagnitudeKind | null {
  const ABSTRACT = /^(?:joy|grief|sorrow|anger|fear|fears|hope|hopes|pain|love|hatred|pride|shame|guilt|anxiety|worry|worries|trouble|troubles|problems|problem|pressure|stress|tension|interest|curiosity|appetite|hunger|thirst|efforts|effort|work|laughter|tears|silence|darkness|confidence|doubt|doubts)$/;
  const phraseAt = (words: string[], i: number): MagnitudeKind | null => {
    const v = words[i];
    const kind: MagnitudeKind | null =
      /^(?:double|doubles|doubled|doubling)$/.test(v) ? 'double'
      : /^(?:triple|triples|tripled|tripling|quadruple|quadruples|quadrupled|quadrupling)$/.test(v) ? 'triple'
      : /^(?:multiply|multiplies|multiplied|multiplying|proliferate|proliferates|proliferated|proliferating)$/.test(v) ? 'multiply'
      : /^(?:halve|halves|halved|halving)$/.test(v) ? 'halve'
      : /^(?:dwindle|dwindles|dwindled|dwindling)$/.test(v) ? 'dwindle'
      : null;
    if (!kind) return null;
    const p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const obj = det ? p2 : p;
    // Turning back or folding over is a body
    // or a road, not a figure doubling: he
    // doubled back to the house, she doubled
    // over in pain, the road doubled back.
    if (kind === 'double' && /^(?:back|over)$/.test(p))
      return null;
    // -ing before a bare noun is a compound or
    // label, not the event: doubling prices as
    // a heading. An -ing verb takes a
    // determiner object or a place phrase
    // (workers doubling the seedlings).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|against|along|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: the doubled prices, a tripled
    // harvest, halved potatoes. A subject
    // before it is the event, and a passive
    // keeps it (the price was doubled).
    if (/^(?:doubled|tripled|quadrupled|multiplied|halved|dwindled)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|against|along|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare adjective/noun names the thing,
    // not the event: a double bed, double
    // doors, the double waited. The verb
    // follows its subject (prices double,
    // workers double the recipe).
    if (/^(?:double|triple|halve)$/.test(v)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev)
      && !det)
      return null;
    // An emotion subject or object is telling,
    // not a figure changing where it stands:
    // her joy doubled, his grief multiplied,
    // hope dwindled, doubled her sorrow.
    if (ABSTRACT.test(prev) || ABSTRACT.test(obj)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev))
      || (/^(?:was|were|is|are|been|being)$/.test(prev)
        && words.slice(Math.max(0, i - 3), i)
          .some(w => ABSTRACT.test(w))))
      return null;
    return kind;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Farm-cycle change the line asserts. Probe
 * 2026-12-25: the whole farm cycle cast
 * NOTHING in place — "farmers planted the
 * rice", "farmers sowed the seeds", "she
 * transplanted the seedlings", "farmers
 * harvested the paddy", "workers threshed
 * the grain" and "women winnowed the chaff"
 * all sat at x/y 0 with no scale track on a
 * nature slide, while growing, ripening and
 * wilting already changed in place. In a
 * village explainer the planting, sowing
 * and harvest ARE the change the line
 * names, and none of it happened. The farm
 * cycle is one carrying move in place
 * (planSceneMotion): planting settles down
 * into the soil and stays planted, sowing
 * spreads across the field and stays sown,
 * transplanting lifts and resettles in its
 * new bed, harvesting sweeps in compact
 * and stays gathered, threshing beats down
 * loose and stays threshed, winnowing
 * tosses up light and stays winnowed.
 * Scale stays inside the 4% auto cap.
 * Abstract farm telling does not enact
 * (planted an idea, sowed discord,
 * harvested praise, winnowed the
 * candidates), and neither do noun/label
 * spellings (the power plant, the harvest
 * season, planted rice as a heading).
 * Denied/future/hoped change rests via
 * the same clause-scope reading as every
 * verb. */
type FarmKind = 'plant' | 'sow'
  | 'transplant' | 'harvest'
  | 'thresh' | 'winnow';
function assertedFarm(caption: string): FarmKind | null {
  const ABSTRACT = /^(?:idea|ideas|doubt|doubts|discord|fear|fears|hatred|confusion|suspicion|rumour|rumor|evidence|story|stories|praise|reward|rewards|benefit|benefits|profit|profits|data|information|candidates|applicants|options|choices|joy|grief|hope|hopes|anger|love|pride|shame)$/;
  const phraseAt = (words: string[], i: number): FarmKind | null => {
    const v = words[i];
    const kind: FarmKind | null =
      /^(?:plant|plants|planted|planting)$/.test(v) ? 'plant'
      : /^(?:sow|sows|sowed|sowing|sown)$/.test(v) ? 'sow'
      : /^(?:transplant|transplants|transplanted|transplanting)$/.test(v) ? 'transplant'
      : /^(?:harvest|harvests|harvested|harvesting)$/.test(v) ? 'harvest'
      : /^(?:thresh|threshes|threshed|threshing)$/.test(v) ? 'thresh'
      : /^(?:winnow|winnows|winnowed|winnowing)$/.test(v) ? 'winnow'
      : null;
    if (!kind) return null;
    const p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    const objIndex = det ? i + 2 : i + 1;
    const obj = words[objIndex] ?? '';
    // Planting herself in a chair is a body
    // settling, not a crop going into soil.
    if (/^(?:herself|himself|themselves|myself|yourself)$/.test(obj))
      return null;
    // Seeds of doubt are telling, not seed
    // scattered on a field.
    if (obj === 'seeds' && words[objIndex + 1] === 'of'
      && ABSTRACT.test(words[objIndex + 2] ?? ''))
      return null;
    // -ing before a bare noun is a compound or
    // label, not the event: planting rice,
    // harvesting paddy as a heading. An -ing
    // verb takes a determiner object or a
    // place phrase (farmers planting the
    // rice, women winnowing in the yard).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|against|along|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: the planted rice, harvested
    // paddy, sown seeds. A subject before it
    // is the event, and a passive keeps it
    // (the rice was planted).
    if (/^(?:planted|sown|transplanted|harvested|threshed|winnowed)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|against|along|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the thing, not the
    // event: the plant waited, the power
    // plant opened, the harvest was good,
    // the harvest season, the sow slept. The
    // verb follows its subject and takes an
    // object (farmers plant rice, farmers
    // harvest the paddy).
    if (/^(?:plant|harvest|sow)$/.test(v)
      && (/^(?:the|a|an|that|this|her|his|their|its|my|your|power|potted|tea|rubber|steel|chemical)$/.test(prev)
        || /(?:ed|ing)$/.test(prev)
        || /^(?:season|festival|moon|time|festivals|waited|came|slept|opened|was|is|began|grew|ended|arrived)$/.test(p))
      && !det)
      return null;
    // An abstract subject or object is
    // telling, not a crop changing where it
    // stands: planted an idea, sowed
    // discord, harvested praise, winnowed
    // the candidates.
    if (ABSTRACT.test(prev) || ABSTRACT.test(obj)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev))
      || (/^(?:was|were|is|are|been|being)$/.test(prev)
        && words.slice(Math.max(0, i - 3), i)
          .some(w => ABSTRACT.test(w))))
      return null;
    return kind;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Craft change the line asserts. Probe
 * 2026-12-25: the whole handcraft cast
 * NOTHING in place — "women wove the sari
 * on the loom", "she knitted the sweater",
 * "she sewed the shirt", "she stitched the
 * quilt", "she embroidered the cloth", "he
 * carved the wooden boat", "he sculpted
 * the clay figure" and "she moulded the
 * clay pot" all sat at x/y 0 with no scale
 * track on a nature slide, while painting,
 * planting and sorting already changed in
 * place. In a village explainer the loom,
 * the needle and the potter's hands ARE
 * the change the line names, and none of
 * it happened. Craft is one carrying move
 * in place (planSceneMotion): weaving
 * crosses over and under and stays woven,
 * knitting loops in and stays knitted,
 * sewing steps along the seam and stays
 * sewn, stitching steps back tighter and
 * stays stitched, embroidering crosses
 * fine and stays worked, carving cuts
 * down smaller and stays carved,
 * sculpting rises into form and stays
 * sculpted, moulding presses out wider
 * and stays moulded. Scale stays inside
 * the 4% auto cap. Abstract craft telling
 * does not enact (wove a story, carved
 * out a career, knitted her brows,
 * moulded her character), and neither do
 * noun/label spellings (the woven sari,
 * the mould waited, weaving saris as a
 * heading). Denied/future/hoped change
 * rests via the same clause-scope reading
 * as every verb. */
type CraftKind = 'weave' | 'knit' | 'sew'
  | 'stitch' | 'embroider' | 'carve'
  | 'sculpt' | 'mould';
function assertedCraft(caption: string): CraftKind | null {
  const ABSTRACT = /^(?:story|stories|tale|tales|career|brows|eyebrows|fate|dream|dreams|character|opinion|opinions|mind|minds|future|deal|victory|win|plan|plans|scheme|lie|lies|web|spell|magic|image|reputation|life|lives|destiny|argument|case|narrative|memory|memories|hope|hopes|fear|fears|joy|grief|love|pride|shame)$/;
  const phraseAt = (words: string[], i: number): CraftKind | null => {
    const v = words[i];
    const kind: CraftKind | null =
      /^(?:weave|weaves|wove|woven|weaving)$/.test(v) ? 'weave'
      : /^(?:knit|knits|knitted|knitting)$/.test(v) ? 'knit'
      : /^(?:sew|sews|sewed|sewn|sewing)$/.test(v) ? 'sew'
      : /^(?:stitch|stitches|stitched|stitching)$/.test(v) ? 'stitch'
      : /^(?:embroider|embroiders|embroidered|embroidering)$/.test(v) ? 'embroider'
      : /^(?:carve|carves|carved|carving)$/.test(v) ? 'carve'
      : /^(?:sculpt|sculpts|sculpted|sculpting)$/.test(v) ? 'sculpt'
      : /^(?:mould|moulds|moulded|moulding|mold|molds|molded|molding)$/.test(v) ? 'mould'
      : null;
    if (!kind) return null;
    const p = words[i + 1] ?? '';
    const p2 = words[i + 2] ?? '';
    const prev = words[i - 1] ?? '';
    const det = /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p);
    // Carving out a career, sewing up a
    // victory and stitching up a deal are
    // telling, not a blade or needle at
    // work: the particle leads to an
    // abstract object.
    const particleObj = /^(?:out|up)$/.test(p)
      ? (/^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(p2)
        ? (words[i + 3] ?? '') : p2)
      : '';
    if (particleObj && ABSTRACT.test(particleObj))
      return null;
    const obj = det ? p2 : p;
    // -ing before a bare noun is a compound or
    // label, not the event: weaving saris,
    // carving wood as a heading. An -ing
    // verb takes a determiner object or a
    // place phrase (women weaving the sari,
    // potters moulding in the yard).
    if (/ing$/.test(v) && p && !det
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|against|along|slowly|again|still|as|while|and)$/.test(p))
      return null;
    // Participle after a determiner, or at the
    // head of the line, before its noun names
    // the state: the woven sari, knitted
    // sweater, carved boat. A subject before
    // it is the event, and a passive keeps it
    // (the sari was woven).
    if (/^(?:woven|knitted|sewn|stitched|embroidered|carved|sculpted|moulded|molded)$/.test(v)
      && p && !det
      && (prev === ''
        || /^(?:the|a|an|that|this|her|his|their|its|my|your|newly|freshly|hand)$/.test(prev))
      && !/^(?:in|on|over|under|with|through|above|below|beside|between|among|from|into|across|down|out|up|at|after|by|near|behind|against|along|slowly|again|still|as|while|and|to)$/.test(p))
      return null;
    // The bare noun names the thing, not the
    // event: the weave waited, the stitch
    // held, the mould grew on the wall. The
    // verb follows its subject and takes an
    // object (women weave saris, she moulds
    // the clay).
    if (/^(?:weave|knit|sew|stitch|carve|sculpt|mould|mold)$/.test(v)
      && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev)
      && !det)
      return null;
    // An abstract subject or object is
    // telling, not cloth or clay changing
    // where it stands: wove a story, knitted
    // her brows, moulded her character.
    if (ABSTRACT.test(prev) || ABSTRACT.test(obj)
      || (prev !== '' && ABSTRACT.test(words[i - 2] ?? '')
        && /^(?:the|a|an|that|this|her|his|their|its|my|your)$/.test(prev))
      || (/^(?:was|were|is|are|been|being)$/.test(prev)
        && words.slice(Math.max(0, i - 3), i)
          .some(w => ABSTRACT.test(w))))
      return null;
    return kind;
  };
  return firstAssertedWord(caption, [] as const, phraseAt);
}

/** Horizontal direction the line itself asserts. Probe
 * 2026-12-25: every travelling line entered slide-right and
 * left slide-right-out whatever it said — a ferry RETURNING,
 * a boat sailing WEST, a child walking TO THE LEFT all moved
 * right, and the return entrance even reversed against its
 * own leftward travel track and slide-left-out exit (the
 * wobble in her "motion most hated" verdict). Direction now
 * follows the spoken word through entrance, travel track
 * and exit as one monotonic move. Bare "left" is the leave
 * verb, not a direction ("the train left the station" keeps
 * the default rightward departure); only "to the left"
 * counts. A negated/future direction does not enact ("did
 * not sail west, it sailed east" travels east), via the
 * same asserted-scope reading as the verb. */
function horizontalDirection(caption: string): 'left' | 'right' | null {
  const phrase = caption.toLowerCase()
    .match(/\bto the (left|right)\b/);
  if (phrase && phrase.index != null
    && !/\b(?:not|never|n't|will|would)\b[^,;]*$/
      .test(caption.toLowerCase().slice(0, phrase.index)))
    return phrase[1] as 'left' | 'right';
  return firstAssertedWord(caption, [
    ['left', /^(?:west|westward|leftward|back|homeward|return|returns|returned|retreat|retreats|retreated)$/],
    ['right', /^(?:east|eastward|rightward)$/],
  ] as const);
}

/** Vertical direction the line itself asserts. Probe
 * 2026-12-25 (the horizontal round's own leftover): uphill
 * and downhill both travelled slide-right with the identical
 * track, a caravan headed NORTH to the hills slid DOWN
 * (heavy nature cast, against the spoken direction), birds
 * flying north and south both rose, and "climbed downstairs"
 * rose because climb is a rise verb. North/uphill/upstairs
 * is up-screen, south/downhill/downstairs down-screen (map
 * convention), through entrance, travel track and exit as
 * one monotonic move, exactly as west/east now do.
 * The direction word must be asserted BY a movement: a
 * movement verb before it in the same clause ("headed
 * north", "walked uphill", "climbed downstairs"), or an
 * up/down-the-slope phrase ("carried the sacks up the
 * slope"). A descriptor does not enact: "north winds
 * crossed the plain" (wind FROM the north), "the southern
 * road", "the upstairs room", "an uphill battle" and "she
 * slept upstairs" cast nothing. Negated/future/hoped
 * direction does not enact either ("did not sail north, it
 * sailed south" travels south; "tomorrow will head north"
 * rests), via the same clause-scope reading as the verb. */
const MOVEMENT_VERBS = /^(?:head|heads|headed|heading|went|go|goes|going|came|come|comes|walk|walks|walked|run|runs|ran|travel|travels|travelled|traveled|journey|journeyed|sail|sails|sailed|fly|flies|flew|drive|drives|drove|ride|rides|rode|march|marched|cross|crosses|crossed|carry|carries|carried|climb|climbs|climbed|roll|rolls|rolled|migrate|migrates|migrated|move|moves|moved|turn|turns|turned|veer|veers|veered|hurry|hurries|hurried|rush|rushes|rushed|dash|dashes|dashed|wander|wanders|wandered|drift|drifts|drifted|float|floats|floated|swim|swims|swam|cycle|cycles|cycled|pedal|pedals|pedalled|pedaled|led|lead|leads|follow|follows|followed|return|returns|returned|leave|leaves|left|depart|departs|departed|approach|approaches|approached|flow|flows|flowed|slide|slides|slid|glide|glides|glided|descend|descends|descended|ascend|ascends|ascended|strolled|strolls|raced|races|sped|crawled|crawls|crept|galloped|sprinted|jogged|strode|ambled|trudged|limped|inched|fled|flees)$/;
function verticalDirection(caption: string): 'up' | 'down' | null {
  const words: string[] = [];
  const segment: number[] = [];
  let seg = 0;
  for (const tok of caption.toLowerCase().replace(/[’]/g, "'")
    .match(/[a-z']+|[,;:—–]/g) ?? []) {
    if (/^[,;:—–]$/.test(tok)) { seg++; continue; }
    if (/^(?:but|yet|however)$/.test(tok)) seg++;
    words.push(tok); segment.push(seg);
  }
  const UP = /^(?:north|northward|northwards|northbound|uphill|upstairs)$/;
  const DOWN = /^(?:south|southward|southwards|southbound|downhill|downstairs)$/;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    let dir: 'up' | 'down' | null = UP.test(w) ? 'up'
      : DOWN.test(w) ? 'down' : null;
    // Up/down-the-slope phrase: the particle carries the
    // direction, the slope word earns it ("down the lane"
    // is horizontal idiom and does not count).
    if (!dir && (w === 'up' || w === 'down')
      && words[i + 1] === 'the'
      && /^(?:slope|hill|stairs|steps|ladder|mountain|cliff|embankment)$/
        .test(words[i + 2] ?? ''))
      dir = w;
    if (!dir) continue;
    // Clause window before the direction word.
    let lo = i;
    while (lo > 0 && segment[lo - 1] === segment[i]) lo--;
    const before = words.slice(lo, i);
    // Negated/future/hoped direction does not enact.
    if (before.some(b => /^(?:not|never|no|will|would|shall|hoped|hope|wanted|planned|intended|expected)$/.test(b)
      || b.endsWith("n't")))
      continue;
    // Northbound/southbound names the journey itself.
    if (/^(?:northbound|southbound)$/.test(w)) return dir;
    // A movement verb must assert it, nearby in the clause.
    if (before.slice(-6).some(b => MOVEMENT_VERBS.test(b)))
      return dir;
  }
  return null;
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

/** Background-effect cast (owner 2026-12-24: background never
 * moves; an effect over it may move ONLY if needed). Probe of
 * 12 enhanced scenes: the pattern effect floated at exactly
 * loopSpeed 0.35 in EVERY scene — market, factory, train,
 * grief — so the whole frame carried the same slow drift
 * whatever the line said, the background-moving feel she
 * rejected, in effect form. The effect now moves only when
 * the line's atmosphere earns it: present water/wind floats,
 * light shimmers, leaves sway, snow/fog/dust air drifts
 * slower; a place, machine, vehicle or people line keeps the
 * effect still (the objects carry the life), grief/fear keep
 * it still, and a denied atmosphere ("no rain fell") never
 * drifts. Speed shades per line inside a gentle cap. */
export function backgroundEffectMotionFor(caption: string,
  kind: SubjectKind | null = null, emotion?: string):
  { loopAnimation: LoopAnimation; loopSpeed: number } {
  const still = { loopAnimation: 'none' as LoopAnimation, loopSpeed: 0 };
  if (emotion === 'sad' || emotion === 'fear') return still;
  const families: [RegExp, LoopAnimation, number, number][] = [
    [/^(?:rain|raining|monsoon|downpour|storm|river|sea|ocean|water|waves?|wind|breeze|stream|lake|pond|waterfall|tide|current|flood|flooded)$/,
      'float', 0.26, 0.4],
    [/^(?:sun|sunlight|moon|stars?|candle|flame|fire|lantern|lamp|glow|dawn|sunrise|sunset|light)$/,
      'shimmer', 0.3, 0.45],
    [/^(?:leaves|leaf|forest|garden|flowers?|trees?|grass|meadow|branches)$/,
      'sway', 0.24, 0.36],
    [/^(?:snow|snowing|fog|mist|dust|smoke|smoked|smoking|pollen)$/,
      'float', 0.2, 0.3],
  ];
  let denied = false;
  for (const [rx, loop, lo, hi] of families) {
    const state = mentionState(caption, rx);
    if (state === 'present')
      return { loopAnimation: loop,
        loopSpeed: +seedFactor(caption, 61, lo, hi).toFixed(3) };
    if (state === 'absent') denied = true;
  }
  if (denied) return still;
  const nature = motionNatureOf(caption, kind);
  if (nature === 'water')
    return { loopAnimation: 'float',
      loopSpeed: +seedFactor(caption, 61, 0.26, 0.4).toFixed(3) };
  if (nature === 'light')
    return { loopAnimation: 'shimmer',
      loopSpeed: +seedFactor(caption, 61, 0.3, 0.45).toFixed(3) };
  if (nature === 'plant')
    return { loopAnimation: 'sway',
      loopSpeed: +seedFactor(caption, 61, 0.24, 0.36).toFixed(3) };
  return still;
}

/** Setting fade tempo (owner 2026-12-24, motion same every
 * scene): probe of 12 varied enhanced scenes — backdrop and
 * background effect faded in exactly 0.5s at delay 0 and the
 * grade overlay exactly 0.9s at delay 0.1 in EVERY scene,
 * whatever the line felt. Objects had learned nature/line
 * casting; the setting still arrived on one metronome, so
 * every cut breathed at the same rate. The setting itself
 * never travels (background-never-moves) — only its fade
 * tempo follows the line: grief/fear establish slowly,
 * urgency quickly, calm lines shade per caption. Backdrop
 * and effect keep delay 0 so the frame is never empty at
 * the cut; the grade may arrive a breath after the art.
 * Each layer shades on its own salt so backdrop, effect
 * and grade never fade in lockstep. */
export function settingFadeFor(caption: string,
  emotion: string | undefined,
  layer: 'backdrop' | 'effect' | 'grade'):
  { delay: number; animDuration: number } {
  const heavy = emotion === 'sad' || emotion === 'fear';
  const urgent = emotion === 'urgent';
  const lively = emotion === 'joy' || emotion === 'wonder';
  if (layer === 'grade') {
    const [dLo, dHi] = heavy ? [0.12, 0.22] : urgent ? [0.03, 0.08] : [0.06, 0.18];
    const [lo, hi] = heavy ? [0.95, 1.25] : urgent ? [0.55, 0.75] : [0.7, 1.05];
    return { delay: snapFrameTime(seedFactor(caption, 97, dLo, dHi)),
      animDuration: snapFrameTime(seedFactor(caption, 101, lo, hi)) };
  }
  const [lo, hi] = heavy ? [0.6, 0.8] : urgent ? [0.28, 0.4]
    : lively ? [0.36, 0.5] : [0.4, 0.62];
  return { delay: 0,
    animDuration: snapFrameTime(layer === 'effect'
      ? seedFactor(caption, 103, lo * 0.85, hi * 1.05)
      : seedFactor(caption, 107, lo, hi)) };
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
  // Fifth entry is the crowded-scene last resort (probe
  // 2026-12-25: five composed layers exhausted the four
  // channels and the 5th object got loop 'none' — dead in a
  // living scene). A gentle ±2% pulse breath beats a frozen
  // layer; it is only reached when every nature channel is
  // already taken, so existing casts are unchanged. Heavy
  // keeps four: a mountain does not bob, and its pulse is
  // already first.
  water: ['float', 'sway', 'bob', 'shimmer', 'pulse'],
  light: ['shimmer', 'pulse', 'float', 'sway', 'bob'],
  heavy: ['pulse', 'shimmer', 'float', 'sway'],
  vehicle: ['bob', 'float', 'sway', 'shimmer', 'pulse'],
  living: ['bob', 'sway', 'float', 'shimmer', 'pulse'],
  plant: ['sway', 'float', 'shimmer', 'bob', 'pulse'],
  paper: ['sway', 'float', 'shimmer', 'bob', 'pulse'],
  rotating: ['spin-slow', 'sway', 'shimmer', 'float', 'pulse'],
  machine: ['pulse', 'bob', 'shimmer', 'float', 'sway'],
  built: ['shimmer', 'float', 'sway', 'bob', 'pulse'],
  generic: ['float', 'bob', 'sway', 'shimmer', 'pulse'],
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

/** Tempo by nature: kind casting changed WHERE each object
 * arrives from and which channel it lives on, but probe
 * 2026-12-24 late (same caption, ten kinds) showed the
 * candle's pop and the mountain's settle taking the identical
 * 0.817s, every loop breathing at the identical 0.5 speed,
 * every exit the identical 0.383s — direction varied, tempo
 * was one metronome under all of it, the sameness she named
 * ("motion is same in every scene", all of it). Weight is
 * tempo: light arrives and leaves quickly and shimmers
 * lively, heavy settles slowly and breathes slowest, a place
 * establishes slowly, a plant grows in, travel keeps moving.
 * Factors stay inside the calm breath budget — variety, not
 * forced speed. */
const TEMPO_BY_NATURE: Record<MotionNature,
  { entrance: number; loop: number; exit: number }> = {
  water:    { entrance: 1.05, loop: 0.85, exit: 1.05 },
  light:    { entrance: 0.72, loop: 1.18, exit: 0.85 },
  heavy:    { entrance: 1.18, loop: 0.68, exit: 1.15 },
  vehicle:  { entrance: 0.88, loop: 1.08, exit: 0.9 },
  living:   { entrance: 0.92, loop: 1.05, exit: 0.92 },
  plant:    { entrance: 1.12, loop: 0.82, exit: 1.0 },
  paper:    { entrance: 1.0,  loop: 0.9,  exit: 0.95 },
  rotating: { entrance: 0.95, loop: 0.92, exit: 0.95 },
  machine:  { entrance: 0.9,  loop: 1.12, exit: 0.9 },
  built:    { entrance: 1.1,  loop: 0.78, exit: 1.05 },
  generic:  { entrance: 1.0,  loop: 1.0,  exit: 1.0 },
};
export function motionTempoOf(caption: string,
  kind: SubjectKind | null): { entrance: number; loop: number; exit: number } {
  return TEMPO_BY_NATURE[motionNatureOf(caption, kind)];
}

/** Living-loop intensity follows the line's own words.
 * Probe 2026-12-25: every EARNED loop ran at exactly
 * 1/pace — a heart beating slowly and a heart beating
 * fast, a forest in a soft breeze and in a fierce storm,
 * a drum beaten softly and loudly, gentle waves and
 * violent waves ALL looped at 0.91 in a calm line. The
 * channel was earned, its tempo was one metronome. Heavy
 * words quicken the life, light words slow it; a negated
 * intensity ("not fast", "never loud") does not enact,
 * and heavy wins a mixed line, as in the atmosphere cast. */
function loopIntensityFactor(caption: string,
  heavyF: number, lightF: number): number {
  const asserted = (rx: RegExp) => {
    // Every mention is judged in its own clause: a denied
    // intensity does not poison an asserted one after a
    // contrast ("not a fierce storm but a soft breeze" is
    // soft, "no storm touched the forest" is neither).
    for (const m of caption.matchAll(new RegExp(rx.source, 'gi'))) {
      const before = caption.slice(0, m.index);
      const clause = before.slice(Math.max(
        before.lastIndexOf(','), before.lastIndexOf(';'),
        before.toLowerCase().lastIndexOf(' but '),
        before.toLowerCase().lastIndexOf(' yet '),
        before.toLowerCase().lastIndexOf(' however ')) + 1);
      if (!/\b(?:no|not|never|n't|without)\b/i.test(clause))
        return true;
    }
    return false;
  };
  if (asserted(HEAVY_INTENSITY)) return heavyF;
  if (asserted(LIGHT_INTENSITY)) return lightF;
  return 1;
}

const HEAVY_INTENSITY = /\b(?:fast|faster|racing|pounding|hammer\w*|loud\w*|fierce\w*|violent\w*|storm\w*|erupt\w*|crash\w*|roar\w*|heavy|thick|wild\w*|furious\w*|thunder\w*|lash\w*|gust\w*|rush\w*|hurri\w*|dash\w*|sprint\w*|gallop\w*|plung\w*|swift\w*|quick\w*|rapid\w*)\b/i;
const LIGHT_INTENSITY = /\b(?:slow\w*|gentl\w*|soft\w*|quiet\w*|calm\w*|light|faint\w*|dim\w*|still air|breeze|drift\w*|stroll\w*|wander\w*|crawl\w*|creep\w*|amble\w*|trudg\w*|leisurely)\b/i;

/** A companion hears ITS OWN clause's intensity, not the
 * whole caption's. Probe 2026-12-25: "the boat rushed past
 * while the forest stood calm" and "...drifted slowly while
 * the forest swayed in a fierce storm" gave the forest the
 * identical entrance/loop/exit factors (0.988/0.968/0.913 vs
 * 0.986/0.968/0.918) — heavy won the whole caption, so the
 * neighbour's rush quickened a calm forest and the boat's
 * drift never slowed a storm forest; a crawling train under
 * a loud crowd arrived fast, a faint candle beside a rushed
 * train flickered fast. When the clause naming the companion
 * carries its own intensity (asserted or denied), that clause
 * alone is judged. A companion clause with no intensity of
 * its own keeps the whole line, so a fronted scene setting
 * ("in a fierce storm, the boat crossed beside the forest")
 * still reaches it. No own text / no mention = whole line,
 * the established cast exactly. */
function ownClauseCaption(caption: string,
  ownText?: string | null): string {
  if (!ownText) return caption;
  const words = ownText.toLowerCase().match(/[a-z']+/g) ?? [];
  const head = [...words].reverse().find(w =>
    !/^(?:the|a|an|still|small|old|young)$/.test(w));
  if (!head) return caption;
  const mention = new RegExp(
    `\\b${head.replace(/'/g, "\\'")}(?:e?s)?\\b`, 'i').exec(caption);
  if (!mention) return caption;
  const at = mention.index;
  let start = 0, end = caption.length;
  for (const b of caption.matchAll(
    /,|;|\b(?:while|whereas|when|but|yet|however|and)\b/gi)) {
    if (b.index + b[0].length <= at)
      start = Math.max(start, b.index + b[0].length);
    else if (b.index >= at + mention[0].length) {
      end = Math.min(end, b.index); break;
    }
  }
  const clause = caption.slice(start, end);
  return HEAVY_INTENSITY.test(clause)
    || LIGHT_INTENSITY.test(clause) ? clause : caption;
}

/** The subject hears its OWN clause strictly. Probe
 * 2026-12-25: "the boat rushed past the forest" and "the
 * boat drifted slowly past the forest" left in exactly
 * 0.45s both, entrances only seed shade apart (0.933s vs
 * 0.983s), and a neutral crossing arrived slower than
 * either — companion arrival/leave had learned line
 * intensity, the subject's own clock had not. Unlike a
 * companion (whose clause may carry no intensity while a
 * fronted setting casts it), the subject clause is judged
 * alone, plus a comma-fronted setting before it ("in a
 * fierce storm, the boat crossed…"); a neighbour clause's
 * storm/calm never casts a neutral subject. No subject
 * text / no mention = whole line, the established cast. */
function subjectClauseCaption(caption: string,
  subjectText?: string | null): string {
  if (!subjectText) return caption;
  const words = subjectText.toLowerCase().match(/[a-z']+/g) ?? [];
  const head = [...words].reverse().find(w =>
    !/^(?:the|a|an|still|small|old|young)$/.test(w));
  if (!head) return caption;
  const mention = new RegExp(
    `\\b${head.replace(/'/g, "\\'")}(?:e?s)?\\b`, 'i').exec(caption);
  if (!mention) return caption;
  const at = mention.index;
  let start = 0, end = caption.length, fronted = false;
  for (const b of caption.matchAll(
    /,|;|\b(?:while|whereas|when|but|yet|however|and)\b/gi)) {
    if (b.index + b[0].length <= at) {
      start = Math.max(start, b.index + b[0].length);
      // Only a comma-fronted setting rides along; a clause
      // joined by while/when/but/and is a neighbour's.
      fronted = b[0] === ','
        && !/\b(?:while|whereas|when|but|yet|however|and)\b/i
          .test(caption.slice(0, b.index));
    } else if (b.index >= at + mention[0].length) {
      end = Math.min(end, b.index); break;
    }
  }
  return (fronted ? caption.slice(0, start) : '')
    + caption.slice(start, end);
}

/** Magnitude-preset intensity follows the line's own words.
 * Probe 2026-12-25: "prices rose sharply", "the village grew
 * slowly" and "savings increased a little" ALL swelled to
 * exactly +4.0% on the identical timing — the preset shape
 * was cast by meaning, its size and speed by nobody, and the
 * damped amplitude sat on the zoom cap so every growth scene
 * landed on the same peak. Strong words swell further and
 * land sooner, weak words barely and slowly; a negated
 * intensity ("not sharply") does not enact, strong wins a
 * mixed line, as in the loop/atmosphere casts. */
function magnitudeIntensityFactor(caption: string): number {
  const asserted = (rx: RegExp) => {
    const m = caption.match(rx);
    if (!m || m.index == null) return false;
    return !/\b(?:no|not|never|n't)\b[^,;]*$/i
      .test(caption.slice(0, m.index));
  };
  if (asserted(/\b(?:sharply|rapidly|dramatically|steeply|swiftly|quickly|greatly|hugely|vastly|suddenly|doubled|tripled)\b/i))
    return 1.3;
  if (asserted(/\b(?:slowly|gradually|slightly|barely|gently|modestly|faintly)\b|\ba little\b|\blittle by little\b/i))
    return 0.65;
  return 1;
}

/** Travel distance follows the line's own words. Probe
 * 2026-12-25: "walked a few steps", "walked across the
 * village" and "travelled far across the country" ALL
 * travelled exactly 2.38; "sank a little" and "sank deep"
 * both sank 2.6; "rose slightly" and "soared high" both
 * rose -2.4. Direction was cast by the verb, distance by
 * nobody — every journey crossed the same strip of frame.
 * Far/deep/high words travel further, few-steps/a-little/
 * slightly words barely move, a denied far ("not far")
 * is itself short, and a neutral line shades by seed so
 * neighbouring journeys are not one identical strip. */
function travelDistanceFactor(caption: string): number {
  const asserted = (rx: RegExp) => {
    for (const m of caption.matchAll(new RegExp(rx.source, 'gi'))) {
      const before = caption.slice(0, m.index);
      const clause = before.slice(
        Math.max(before.lastIndexOf(','), before.lastIndexOf(';')) + 1);
      if (!/\b(?:no|not|never|n't|without)\b/i.test(clause))
        return true;
    }
    return false;
  };
  const far = /\b(?:far|faraway|distant|deep|deeply|soared|soaring|plunged)\b|\bhigh above\b|\bacross the (?:country|ocean|sea|world|continent|desert)\b|\bwide (?:ocean|sea|river|plain|desert)\b|\blong (?:journey|way|road|voyage)\b|\b\d+\s*(?:km|kilometres?|kilometers?|miles?)\b/i;
  const near = /\ba few steps\b|\ba little\b|\bslightly\b|\bnarrow\b|\bnearby\b|\bshort (?:walk|way|distance|journey|trip)\b|\bjust (?:across|to|beyond)\b|\b\d+\s*(?:metres?|meters?)\b/i;
  if (asserted(far)) return 1.35;
  if (asserted(near) || far.test(caption)) return 0.55;
  if (near.test(caption)) return 1.35;
  return seedFactor(caption, 89, 0.92, 1.08);
}

/** Travel speed follows the line's own words. Probe
 * 2026-12-25: "walked far across the country" and "ran far
 * across the country" travelled byte-identical tracks —
 * same distance (right: same destination) on the same
 * clock (wrong: running arrives sooner); "walked slowly"
 * and "ran quickly" differed only by emotion/seed shade.
 * Distance is spoken (above); speed is spoken too, as
 * TIMING: a fast journey covers most of its strip by the
 * cue and is nearly arrived before the exit, a slow one is
 * still on its way at the cut. The last asserted speed
 * word wins ("did not run, she walked slowly" is slow;
 * "not slowly, she ran" is fast); a denied, future, hoped
 * or purpose speed does not enact, and noun compounds
 * ("fast food", "slow cooker") cast nothing. Neutral
 * lines keep the established clock exactly. */
function travelSpeedFactor(caption: string): number {
  const assertedAt = (rx: RegExp): number => {
    let at = -1;
    for (const m of caption.matchAll(new RegExp(rx.source, 'gi'))) {
      const before = caption.slice(0, m.index);
      const clause = before.slice(
        Math.max(before.lastIndexOf(','), before.lastIndexOf(';')) + 1);
      if (/\b(?:no|not|never|n't|without|will|would|shall|hoped|hopes|wanted|wants|planned|intended|expected)\b/i
        .test(clause)) continue;
      // Purpose infinitive ("walked to run the stall") is
      // not this scene's speed; "began to run" is.
      if (/\bto\s*$/i.test(clause)
        && !/\b(?:began|started)\s+to\s*$/i.test(clause)) continue;
      at = m.index;
    }
    return at;
  };
  const fastAt = assertedAt(
    /\b(?:quickly|swiftly|rapidly|hurriedly|rushed|hurried|dashed|raced|sped|sprinted|galloped|plunged|plummeted|dived|dove|surged|ran|runs|running)\b|\bfast\b(?!\s+(?:food|asleep))|\brun\b(?!\s+by)|\bshot (?:up|down)\b|\btook off\b/i);
  const slowAt = assertedAt(
    /\b(?:slowly|gradually|leisurely|gently|strolled|wandered|crawled|crept|drifted|floated|ambled|trudged|limped|inched)\b|\bslow\b(?!\s+cooker)/i);
  if (fastAt < 0 && slowAt < 0) return 1;
  return fastAt > slowAt ? 1.35 : 0.62;
}

/** Urgency emphasis follows the line's own strength and the
 * subject's weight. Probe 2026-12-25: "Emergency, evacuate
 * immediately", "Hurry to the ferry", "The urgent letter",
 * "Angry words in the market" — and even "This is not
 * urgent", "No emergency here", "Do not hurry" — ALL swelled
 * exactly +2.8% on identical timing. The emotion label was
 * cast, its strength by nobody, and a denied urgency enacted
 * like a real one. Now: a denied urgency does not swell at
 * all (an asserted emergency after the denial still does),
 * immediate/emergency words lean hardest, a hurry/rush
 * action next, the bare adjective less, anger least; heavy
 * and built subjects swell less than light/paper ones, and
 * a small seed shade keeps neighbouring urgent scenes off
 * one identical peak. Capped at +3% before voice energy —
 * under half the old +6% pulse the owner rejected. */
function urgencyEmphasisAmp(caption: string,
  kind: SubjectKind | null): number {
  const asserted = (rx: RegExp) => {
    for (const m of caption.matchAll(
      new RegExp(rx.source, 'gi'))) {
      const before = caption.slice(0, m.index);
      const clause = before.slice(
        Math.max(before.lastIndexOf(','), before.lastIndexOf(';')) + 1);
      if (!/\b(?:no|not|never|n't|without)\b/i.test(clause))
        return true;
    }
    return false;
  };
  const mention = /\b(?:urgent|emergency|hurry|rush\w*|crisis|deadline|quickly|angry|anger|furious|rage)\b/i;
  const strong = asserted(
    /\b(?:immediately|at once|right now|now or never|emergency|evacuat\w+)\b|\bdeadline\b[^.]*\b(?:today|tonight|now)\b/i);
  if (!strong && mention.test(caption) && !asserted(mention))
    return 0;
  const factor = strong ? 1.45
    : asserted(/\b(?:hurry|rush\w*|quickly)\b/i) ? 1.12
    : asserted(/\b(?:urgent|crisis|deadline)\b/i) ? 0.88
    : asserted(/\b(?:angry|anger|furious|rage)\b/i) ? 0.72
    : 1;
  const weight = {
    heavy: 0.88, built: 0.88, water: 0.9, vehicle: 1,
    machine: 1, living: 1, plant: 1, light: 1.08,
    paper: 1.08, rotating: 1.08, generic: 1,
  }[motionNatureOf(caption, kind)];
  return +(Math.min(0.03,
    0.022 * factor * weight * seedFactor(caption, 83, 0.96, 1.04))).toFixed(4);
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
  if (verb === 'bounce')
    return { animation: 'bounce-in', easing: 'bounce', reason: 'the verb itself bounces, so the object lands with a bounce' };
  // Round and round turns in place (see assertedOscillation):
  // "the wheel went round and round" is not a sideways
  // journey in, whatever the bare verb says.
  if (assertedOscillation(caption) === 'round-round')
    return { animation: 'rotate-in', easing: 'ease-out', reason: 'round and round arrives turning, settling upright' };
  // A posture arrives toward its held pose (see
  // assertedPosture): settling/bending enters downward,
  // leaning/peeking/reaching enters toward its particle —
  // sat down no longer enters slide-up on a nature cast,
  // reached up no longer enters sideways.
  const posture = assertedPosture(caption);
  if (posture) {
    const animation: EntranceAnimation =
      posture === 'settle-down' || posture === 'bend-over'
        ? 'slide-down'
      : posture === 'lean-back' ? 'slide-left'
      : posture === 'reach-up' || posture === 'sit-up'
        ? 'slide-up' : 'slide-right';
    return { animation, easing: 'ease-out',
      reason: `${posture} arrives toward its held pose (${animation})` };
  }
  // A hinge arrives as it changes (see assertedHinge):
  // opening/blooming/closing swings in a few degrees,
  // healing settles in where it mends — and an idiom
  // open (opened her heart/the meeting) earns no swing
  // at all, falling through to its nature cast.
  const hinge = assertedHinge(caption);
  if (hinge) {
    const animation: EntranceAnimation =
      hinge === 'heal' ? 'fade' : 'rotate-in';
    return { animation, easing: 'ease-in-out',
      reason: `${hinge} arrives ${animation === 'rotate-in' ? 'swinging open' : 'settling in place'} (${animation}), changing where it stands` };
  }
  // Breaking arrives whole in place (see assertedBreak):
  // it settles where it stands and fractures there —
  // never a nature slide that travels the thing the
  // line breaks, and no pop stacked on the burst track.
  const fracture = assertedBreak(caption);
  if (fracture)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${fracture} arrives in place (fade), breaking where it stands` };
  // A level change arrives in place (see assertedLevel):
  // filling/emptying/draining settles in where it stands
  // and its level changes there — never a nature slide
  // against the spoken change.
  const level = assertedLevel(caption);
  if (level)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${level} arrives in place (fade), its level changing where it stands` };
  // Settling/clearing arrives in place (see
  // assertedSettle): dust/fog settles in where it hangs
  // and comes to rest or opens there — never a nature
  // slide travelling the air the line keeps in place.
  const settle = assertedSettle(caption);
  if (settle)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${settle} arrives in place (fade), ${settle === 'settle' ? 'sinking to rest' : 'opening up'} where it hangs` };
  // A tension change arrives in place (see
  // assertedTension): stretching/tightening/loosening
  // settles in where it stands and changes there —
  // never a nature slide against the spoken change.
  const tension = assertedTension(caption);
  if (tension)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${tension} arrives in place (fade), ${tension === 'stretch' ? 'elongating' : tension === 'tighten' ? 'drawing tight' : 'letting slack'} where it stands` };
  // A consistency change arrives in place (see
  // assertedTexture): hardening/softening/thickening/
  // thinning settles in where it stands and changes
  // there — never a nature slide against the change.
  const texture = assertedTexture(caption);
  if (texture)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${texture} arrives in place (fade), ${texture === 'harden' ? 'setting firm' : texture === 'soften' ? 'going soft' : texture === 'thicken' ? 'growing dense' : 'running thin'} where it stands` };
  // A light change arrives in place (see
  // assertedLight): darkening/brightening/dimming
  // settles in where it stands and changes there —
  // never a nature pop/slide against the change.
  const light = assertedLight(caption);
  if (light)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${light} arrives in place (fade), ${light === 'brighten' ? 'growing bright' : light === 'darken' ? 'growing dark' : 'turning down'} where it stands` };
  // A temperature change arrives in place (see
  // assertedTemperature): warming/heating/boiling/
  // cooling/chilling settles in where it stands and
  // changes there — never a nature pop/slide against
  // the change.
  const temperature = assertedTemperature(caption);
  if (temperature)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${temperature} arrives in place (fade), ${temperature === 'warm' ? 'growing warm' : temperature === 'heat' ? 'growing hot' : temperature === 'boil' ? 'coming to the boil' : temperature === 'cool' ? 'growing cool' : 'being chilled'} where it stands` };
  // A moisture change arrives in place (see
  // assertedMoisture): drying/wetting/dampening/
  // moistening/soaking settles in where it stands and
  // changes there — never a nature pop/slide against
  // the change.
  const moisture = assertedMoisture(caption);
  if (moisture)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${moisture} arrives in place (fade), ${moisture === 'dry' ? 'drying' : moisture === 'wet' ? 'getting wet' : moisture === 'dampen' ? 'growing damp' : moisture === 'moisten' ? 'growing moist' : 'soaking'} where it stands` };
  // An ageing change arrives in place (see
  // assertedAgeing): ripening/wilting/decaying/ageing/
  // reddening/paling settles in where it stands and
  // changes there — never a nature pop/slide against
  // the change.
  const ageing = assertedAgeing(caption);
  if (ageing)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${ageing} arrives in place (fade), ${ageing === 'ripen' ? 'ripening' : ageing === 'wilt' ? 'wilting' : ageing === 'decay' ? 'decaying' : ageing === 'age' ? 'ageing' : ageing === 'redden' ? 'reddening' : 'paling'} where it stands` };
  // A flame change arrives in place (see
  // assertedFlame): igniting/extinguishing/dying
  // settles in where it stands and changes there —
  // never a nature pop, and never a journey for a
  // candle that only went out.
  const flame = assertedFlame(caption);
  if (flame)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${flame} arrives in place (fade), ${flame === 'ignite' ? 'catching light' : flame === 'extinguish' ? 'going out' : 'dying down'} where it stands` };
  // A strength change arrives in place (see
  // assertedStrength): strengthening/fortifying/
  // reinforcing/weakening settles in where it stands
  // and changes there — never a nature slide/rotate
  // against the change.
  const strength = assertedStrength(caption);
  if (strength)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${strength} arrives in place (fade), ${strength === 'weaken' ? 'losing strength' : 'gaining strength'} where it stands` };
  // A cleanliness change arrives in place (see
  // assertedCleanliness): cleaning/washing/polishing/
  // dirtying/staining settles in where it stands and
  // changes there — never a nature slide/pop against
  // the change.
  const cleanliness = assertedCleanliness(caption);
  if (cleanliness)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${cleanliness} arrives in place (fade), ${cleanliness === 'dirty' ? 'getting dirty' : cleanliness === 'stain' ? 'taking the stain' : 'being made clean'} where it stands` };
  // A charge change arrives in place (see
  // assertedCharge): charging/recharging/discharging
  // settles in where it stands and changes there —
  // never a nature pop/slide against the change.
  const charge = assertedCharge(caption);
  if (charge)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${charge} arrives in place (fade), ${charge === 'discharge' ? 'emptying' : 'filling with charge'} where it stands` };
  // An inflation change arrives in place (see
  // assertedInflation): inflating/deflating/going
  // flat settles in where it stands and changes
  // there — never a nature slide, and never a
  // journey for a ball that only went flat.
  const inflation = assertedInflation(caption);
  if (inflation)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${inflation} arrives in place (fade), ${inflation === 'inflate' ? 'filling with air' : inflation === 'flat' ? 'going flat' : 'losing air'} where it stands` };
  // An edge change arrives in place (see
  // assertedEdge): sharpening/honing/dulling/blunting
  // settles in where it stands and changes there —
  // never a nature slide against the change.
  const edge = assertedEdge(caption);
  if (edge)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${edge} arrives in place (fade), ${edge === 'sharpen' ? 'growing keen' : edge === 'hone' ? 'being honed' : edge === 'dull' ? 'losing its bite' : 'going blunt'} where it stands` };
  // A solution change arrives in place (see
  // assertedSolution): dissolving/crystallising/
  // precipitating settles in where it stands and
  // changes there — never a nature slide against
  // the change.
  const solution = assertedSolution(caption);
  if (solution)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${solution} arrives in place (fade), ${solution === 'dissolve' ? 'spreading through liquid' : solution === 'crystallize' ? 'forming crystals' : 'settling out of liquid'} where it stands` };
  // A colour change arrives in place (see
  // assertedColour): painting/dyeing/coating/
  // turning colour settles in where it stands and
  // changes there — never a nature slide, and
  // never a generic rotation for leaves that only
  // turned red.
  const colour = assertedColour(caption);
  if (colour)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${colour} arrives in place (fade), ${colour === 'paint' ? 'taking paint' : colour === 'dye' ? 'taking dye' : colour === 'coat' ? 'taking its coat' : 'changing colour'} where it stands` };
  // A wake/sleep change arrives in place (see
  // assertedWakeSleep): waking/dozing/sleeping
  // settles in where it lies and changes there —
  // never a nature slide, and never a falling
  // journey for a child who only fell asleep.
  const wakeSleep = assertedWakeSleep(caption);
  if (wakeSleep)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${wakeSleep} arrives in place (fade), ${wakeSleep === 'wake' ? 'rising awake' : wakeSleep === 'doze' ? 'nodding off' : 'settling asleep'} where it lies` };
  // A works change arrives in place (see
  // assertedWorks): repairing/installing/paving
  // settles in where it stands and changes there —
  // never a nature slide against the change.
  const works = assertedWorks(caption);
  if (works)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${works} arrives in place (fade), ${works === 'repair' ? 'being made whole' : works === 'install' ? 'being seated in place' : 'being laid level'} where it stands` };
  // A shape change arrives in place (see
  // assertedShape): straightening/bending/curling/
  // tangling/untangling/twisting settles in where
  // it stands and changes there — never a nature
  // slide or generic rotation against the change.
  const shape = assertedShape(caption);
  if (shape)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${shape} arrives in place (fade), taking its new shape where it stands` };
  // A ferment change arrives in place (see
  // assertedFerment): fermenting/curdling/souring
  // settles in where it stands and changes there
  // — never a nature slide, and never a generic
  // rotation for juice that only turned sour.
  const ferment = assertedFerment(caption);
  if (ferment)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${ferment} arrives in place (fade), ${ferment === 'ferment' ? 'rising as it ferments' : ferment === 'curdle' ? 'separating as it curdles' : 'turning sour'} where it stands` };
  // An order change arrives in place (see
  // assertedTidy): tidying/decluttering/cluttering
  // settles in where it stands and changes there
  // — never a nature slide against the change.
  const tidy = assertedTidy(caption);
  if (tidy)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${tidy} arrives in place (fade), ${tidy === 'clutter' ? 'spreading into clutter' : 'being put in order'} where it stands` };
  // An appearance arrives in place (see
  // assertedAppear): appearing/emerging/
  // materializing settles in where it stands
  // and comes into view there — never a nature
  // slide/pop against the change.
  const appear = assertedAppear(caption);
  if (appear)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${appear} arrives in place (fade), coming into view where it stands` };
  // A vanishing arrives in place (see
  // assertedVanish): disappearing/fading/
  // dematerializing settles in where it stands
  // and goes out of view there — never a
  // departure journey against the change.
  const vanish = assertedVanish(caption);
  if (vanish)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${vanish} arrives in place (fade), going out of view where it stands` };
  // A support change arrives in place (see
  // assertedSupport): bolstering/propping/
  // bracing/supporting settles in where it
  // stands and is held up there — never a
  // nature slide against the change.
  const support = assertedSupport(caption);
  if (support)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${support} arrives in place (fade), being held up where it stands` };
  // A lift change arrives in place (see
  // assertedLift): raising/hoisting/lowering
  // settles in where it stands and is taken
  // up or let down there — never a nature
  // slide/pop against the change.
  const lift = assertedLift(caption);
  if (lift)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${lift} arrives in place (fade), ${lift === 'lower' ? 'being let down' : 'being taken up'} where it stands` };
  // A sag change arrives in place (see
  // assertedSag): sagging/drooping settles in
  // where it stands and sinks there — never
  // a nature slide against the change.
  const sag = assertedSag(caption);
  if (sag)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${sag} arrives in place (fade), ${sag === 'sag' ? 'sinking in the middle' : 'bending down'} where it stands` };
  // A crumple change arrives in place (see
  // assertedCrumple): crumpling/wrinkling/
  // creasing settles in where it stands and
  // changes there — never a nature slide or
  // generic rotation against the change.
  const crumple = assertedCrumple(caption);
  if (crumple)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${crumple} arrives in place (fade), ${crumple === 'crumple' ? 'balling up' : crumple === 'wrinkle' ? 'lining' : 'folding'} where it stands` };
  // A coil change arrives in place (see
  // assertedCoil): coiling/winding/
  // unwinding settles in where it stands
  // and turns there — never a nature
  // slide against the change.
  const coil = assertedCoil(caption);
  if (coil)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${coil} arrives in place (fade), ${coil === 'coil' ? 'looping into coils' : coil === 'wind' ? 'wrapping round' : 'loosening back out'} where it stands` };
  // A merge change arrives in place (see
  // assertedMerge): merging/combining/
  // uniting/separating/dividing/parting/
  // diverging settles in where it stands
  // and joins or parts there — never a
  // nature slide against the change.
  const merge = assertedMerge(caption);
  if (merge)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${merge} arrives in place (fade), ${merge === 'merge' ? 'drawing together into one' : merge === 'combine' ? 'sweeping into its mixture' : merge === 'unite' ? 'drawing into one line' : merge === 'separate' ? 'parting from the rest' : merge === 'divide' ? 'stepping into its parts' : merge === 'part' ? 'sweeping apart' : 'forking apart'} where it stands` };
  // A gradual change arrives in place (see
  // assertedGradual): accumulating/eroding/
  // maturing settles in where it stands and
  // changes there — never a nature slide
  // against the change.
  const gradual = assertedGradual(caption);
  if (gradual)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${gradual} arrives in place (fade), ${gradual === 'accumulate' ? 'building up' : gradual === 'erode' ? 'wearing away' : 'coming to fullness'} where it stands` };
  // A kitchen change arrives in place (see
  // assertedKitchen): brewing/steeping/
  // simmering settles in where it stands
  // and changes there — never a nature
  // slide, and steeping never travels out
  // on the noun "leaves".
  const kitchen = assertedKitchen(caption);
  if (kitchen)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${kitchen} arrives in place (fade), ${kitchen === 'brew' ? 'coming together' : kitchen === 'steep' ? 'sinking into the water' : 'barely bubbling'} where it stands` };
  // A blast change arrives in place (see
  // assertedBlast): exploding/erupting/
  // detonating settles in where it stands
  // and bursts there — never a nature slide
  // against the change.
  const blast = assertedBlast(caption);
  if (blast)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${blast} arrives in place (fade), ${blast === 'erupt' ? 'throwing its contents up' : 'bursting outward'} where it stands` };
  // A sorting change arrives in place (see
  // assertedSorting): sorting/arranging
  // settles in where it stands and is set in
  // order there — never a nature slide or
  // generic rotation against the change.
  const sorting = assertedSorting(caption);
  if (sorting)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${sorting} arrives in place (fade), ${sorting === 'sort' ? 'being sifted into kinds' : 'being set in its place'} where it stands` };
  // A rebuild change arrives in place (see
  // assertedRebuild): rebuilding/
  // reconstructing/overhauling/remodelling
  // settles in where it stands and is built
  // up there — never a nature slide against
  // the change.
  const rebuild = assertedRebuild(caption);
  if (rebuild)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${rebuild} arrives in place (fade), ${rebuild === 'overhaul' ? 'being taken apart and put right' : rebuild === 'remodel' ? 'being made into a new shape' : 'being built up whole again'} where it stands` };
  // A trimming change arrives in place (see
  // assertedTrimming): trimming/pruning/
  // clipping settles in where it stands and
  // is cut back there — never a nature slide
  // against the change.
  const trimming = assertedTrimming(caption);
  if (trimming)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${trimming} arrives in place (fade), being cut back to shape where it stands` };
  // A mixing change arrives in place (see
  // assertedMixing): stirring/whisking/
  // churning/kneading settles in where it
  // stands and is worked there — never a
  // nature slide against the change.
  const mixing = assertedMixing(caption);
  if (mixing)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${mixing} arrives in place (fade), ${mixing === 'stir' ? 'being swept round' : mixing === 'whisk' ? 'being beaten light' : mixing === 'churn' ? 'being rolled deep' : 'being pressed out'} where it stands` };
  // An ordering change arrives in place (see
  // assertedOrdering): stacking/piling/
  // aligning/ordering/lining up settles in
  // where it stands and is set in place
  // there — never a nature slide against
  // the change.
  const ordering = assertedOrdering(caption);
  if (ordering)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${ordering} arrives in place (fade), ${ordering === 'stack' ? 'being built into a pile' : ordering === 'pile' ? 'being heaped together' : ordering === 'align' ? 'being straightened into a row' : ordering === 'order' ? 'being set in sequence' : 'being spread along its line'} where it stands` };
  // A magnitude change arrives in place (see
  // assertedMagnitude): doubling/tripling/
  // multiplying/halving/dwindling settles in
  // where it stands and changes there —
  // never a nature slide against the figure.
  const magnitude = assertedMagnitude(caption);
  if (magnitude)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${magnitude} arrives in place (fade), ${magnitude === 'double' ? 'stepping up to twice' : magnitude === 'triple' ? 'rising to threefold' : magnitude === 'multiply' ? 'spreading fuller' : magnitude === 'halve' ? 'sinking to half' : 'settling diminished'} where it stands` };
  // A farm-cycle change arrives in place
  // (see assertedFarm): planting/sowing/
  // transplanting/harvesting/threshing/
  // winnowing settles in where it stands
  // and is worked there — never a nature
  // slide against the crop.
  const farm = assertedFarm(caption);
  if (farm)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${farm} arrives in place (fade), ${farm === 'plant' ? 'being set into the soil' : farm === 'sow' ? 'being scattered across the field' : farm === 'transplant' ? 'being lifted into its new bed' : farm === 'harvest' ? 'being gathered in' : farm === 'thresh' ? 'being beaten loose' : 'being tossed light'} where it stands` };
  // A craft change arrives in place (see
  // assertedCraft): weaving/knitting/sewing/
  // stitching/embroidering/carving/sculpting/
  // moulding settles in where it stands and
  // is worked there — never a nature slide
  // against the cloth or clay.
  const craft = assertedCraft(caption);
  if (craft)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${craft} arrives in place (fade), ${craft === 'weave' ? 'being crossed over and under' : craft === 'knit' ? 'being looped together' : craft === 'sew' ? 'being seamed along its line' : craft === 'stitch' ? 'being stepped tight' : craft === 'embroider' ? 'being worked fine' : craft === 'carve' ? 'being cut into shape' : craft === 'sculpt' ? 'being formed up' : 'being pressed into shape'} where it stands` };
  // Shortening arrives in place too (see
  // assertedResize): it must outrank the verb/nature
  // cast below — "workers shortened the ladder"
  // slid in sideways and "the rope grew shorter"
  // rose like growth. Condensing and shallowing
  // likewise: "steam condensed on the window" rose
  // on a nature slide and "workers shallowed the
  // channel" slid in sideways.
  const earlyResize = assertedResize(caption);
  if (earlyResize === 'shorten' || earlyResize === 'condense'
    || earlyResize === 'shallow')
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${earlyResize} arrives in place (fade), ${earlyResize === 'shorten' ? 'drawing back' : earlyResize === 'condense' ? 'gathering in' : 'spreading low'} where it stands` };
  // Asserted vertical direction outranks the generic verb
  // family: "climbed downstairs" descends though climb is a
  // rise verb, "walked uphill" rises though walk is travel,
  // "headed north" rises though head is no verb family at
  // all (see verticalDirection).
  const vertical = verticalDirection(caption);
  if (vertical)
    return { animation: vertical === 'up' ? 'slide-up' : 'slide-down',
      easing: vertical === 'up' ? 'ease-out' : 'ease-in',
      reason: `the line travels ${vertical === 'up' ? 'up (north/uphill/upstairs)' : 'down (south/downhill/downstairs)'}, so it enters moving ${vertical}` };
  // Gathering arrives converging (see assertedGather):
  // a flock comes in from the side and settles, a
  // gathering fades in wide and draws together, a
  // scattering/dispersing starts gathered in place —
  // never a nature slide against the spoken move.
  const gather = assertedGather(caption);
  if (gather) {
    const animation: EntranceAnimation =
      gather === 'flock' ? 'slide-right' : 'fade';
    return { animation, easing: 'ease-out',
      reason: `${gather} arrives ${gather === 'flock' ? 'coming in to settle' : 'in place'} (${animation}), ${gather === 'scatter' || gather === 'disperse' ? 'spreading apart' : 'coming together'}` };
  }
  if (verb === 'descent')
    return { animation: 'slide-down', easing: 'ease-in', reason: 'descent enters from above, accelerating like weight' };
  if (verb === 'turn' || verb === 'orbit')
    return { animation: 'rotate-in', easing: 'ease-out', reason: 'a turning/circling line arrives turning, settling upright' };
  if (verb === 'travel' || verb === 'return' || verb === 'leave') {
    // One monotonic direction through entrance, track and
    // exit: returning/westward/back enters moving left, the
    // default journey/departure moves right (see
    // horizontalDirection).
    const dir = verb === 'return' ? 'left'
      : horizontalDirection(caption) ?? 'right';
    return { animation: dir === 'left' ? 'slide-left' : 'slide-right',
      easing: 'ease-out',
      reason: `${verb} enters moving ${dir}, the direction the line asserts` };
  }
  if (verb === 'rise')
    return { animation: 'slide-up', easing: 'ease-out', reason: 'rising subject enters upward and settles' };
  // Liquid flow arrives downward (see assertedFlow): a
  // drip/pour/stream falls in from above, a spill/
  // overflow/trickle/leak settles in where it spreads —
  // never a nature slide-up against the falling liquid.
  const flow = assertedFlow(caption);
  if (flow) {
    const animation: EntranceAnimation =
      flow === 'drip' || flow === 'pour'
        ? 'slide-down' : 'fade';
    return { animation,
      easing: animation === 'slide-down' ? 'ease-in' : 'ease-in-out',
      reason: `${flow} arrives ${animation === 'slide-down' ? 'falling from above' : 'settling where it spreads'} (${animation}), liquid moving down` };
  }
  // In-place trembling arrives in place (see
  // assertedTremble): a rocking/fluttering thing turns in
  // a few degrees, a trembling/flickering thing fades in
  // where it stands — never a nature slide up/down that
  // travels the object the line keeps in place.
  const tremble = assertedTremble(caption);
  if (tremble) {
    const animation: EntranceAnimation =
      tremble === 'rock' || tremble === 'flutter'
        ? 'rotate-in' : 'fade';
    return { animation, easing: 'ease-in-out',
      reason: `${tremble} arrives in place (${animation}), trembling where it stands` };
  }
  // A size/shape change arrives in place (see
  // assertedResize): widening/melting/expanding settles
  // in where it stands and changes there — never a
  // nature slide against the spoken change.
  const resize = assertedResize(caption);
  if (resize)
    return { animation: 'fade', easing: 'ease-in-out',
      reason: `${resize} arrives in place (fade), changing size where it stands` };
  if (meaning.emotion === 'sad' || meaning.emotion === 'fear')
    // Owner 2026-12-24: blur doesn't fit this kind of video.
    // Grief/fear arrives as a slow clean fade, no blur, no bounce.
    return { animation: 'fade', easing: 'ease-in-out', reason: 'grief/fear arrives slowly, clean fade, no blur, no bounce' };
  // Arrival is cast by what the object IS (kind casting, see
  // motionNatureOf), not rotated by scene/hash and not replaced
  // by emotion/intent: probe 2026-12-24 late, joy and question
  // made EVERY kind pop/spring (mountain, train, letter and
  // village alike) and urgency made every kind slide-left —
  // nature casting existed only on calm lines, so an emotional
  // video was the same entrance in every scene again. Emotion
  // and intent now set the TEMPO (entranceTimingFor pace, loop
  // pace, exit window); direction stays the object's own: a
  // joyful train still travels in, an urgent candle still pops,
  // a questioned letter still turns. The hook keeps its nature
  // arrival too — first scene is not automatically the same
  // slide-up as every other hook.
  const nature = motionNatureOf(caption, kind);
  if (nature === 'generic') {
    // Abstract line: no object nature, so emotion/intent
    // carries the arrival instead.
    const byIntent: Record<LineMeaning['intent'], EntranceAnimation> = {
      question: 'pop', comparison: 'slide-left', list: 'slide-up',
      cause: 'slide-right', statement: 'slide-up',
    };
    const animation = meaning.emotion === 'joy' || meaning.emotion === 'wonder'
      ? 'pop'
      : meaning.emotion === 'urgent' ? 'slide-left'
      : byIntent[meaning.intent];
    return { animation, easing: easingForEntrance(animation),
      reason: `abstract ${meaning.emotion}/${meaning.intent} line arrives by feeling (${animation}), no object nature to cast from` };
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
  /** Spoken name/cue of THIS companion: its arrival/life/leave
   * intensity is read from its own clause (ownClauseCaption),
   * never the neighbour's rush or calm. Absent = whole line. */
  ownText?: string | null;
  avoidEntrance?: EntranceAnimation[]; avoidLoop?: LoopAnimation[];
  avoidExit?: ExitAnimation[]; deniedLoop?: LoopAnimation;
  still?: boolean;
  /** Neighbour index within the scene (extra objects): shades
   * the seed clock so two same-nature companions in ONE scene
   * do not arrive/leave on the identical factor — the seed
   * was caption-only, so extras shared one clock. Default 0
   * keeps every existing cast byte-identical. */
  salt?: number;
}): { animation: EntranceAnimation; easing: MotionEasing;
  loopAnimation: LoopAnimation; exitAnimation: ExitAnimation;
  /** Nature tempo factors (see TEMPO_BY_NATURE): the caller
   * scales its entrance/loop/exit windows by these so a
   * companion also MOVES at its own weight, not only in its
   * own direction. */
  entranceFactor: number; loopFactor: number; exitFactor: number } {
  const nature = motionNatureOf(input.caption, input.kind);
  const tempo = TEMPO_BY_NATURE[nature];
  const intensityCaption = ownClauseCaption(input.caption,
    input.ownText);
  if (input.still) return { animation: 'fade', easing: 'ease-in-out',
    loopAnimation: 'none', exitAnimation: 'fade-out',
    entranceFactor: 1.15, loopFactor: 1, exitFactor: 1.1 };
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
  // The companion's OWN verb casts its channels, not only
  // its nature. Probe 2026-12-25: a candle FLICKERED and a
  // candle burned steadily beside the subject both popped/
  // shimmered/slid-up-out identically, a boat ROCKED and a
  // boat SANK both slid-up/floated/slid-down-out, leaves
  // SCATTERED and a forest STOOD both slid-up/swayed/faded
  // — the subject had learned its own clause (entrance,
  // track, exit, tempo), the companion beside it heard
  // only intensity. Its asserted shape class now casts
  // entrance/loop/exit as the subject's does, read in its
  // own clause strictly (subjectClauseCaption) so the
  // subject's verb never casts the companion in lockstep;
  // no own text / no mention keeps the nature cast, and a
  // channel another layer already took (avoid lists) or
  // the line denies still falls back to nature preference.
  const ownHead = input.ownText
    ? [...(input.ownText.toLowerCase().match(/[a-z']+/g) ?? [])]
      .reverse().find(w =>
        !/^(?:the|a|an|still|small|old|young)$/.test(w))
    : undefined;
  // Strictly its own segment, and only when the companion
  // heads that segment (determiner/adjectives before it):
  // "in a fierce storm, the boat crossed beside the
  // forest" must not cast the forest with the boat's
  // crossing — there the forest is scenery in the
  // subject's clause, not the owner of a verb.
  const ownClause = (() => {
    if (!ownHead) return null;
    const mention = new RegExp(
      `\\b${ownHead.replace(/'/g, "\\'")}(?:e?s)?\\b`, 'i')
      .exec(input.caption);
    if (!mention) return null;
    let start = 0, end = input.caption.length;
    for (const b of input.caption.matchAll(
      /,|;|\b(?:while|whereas|when|but|yet|however|and)\b/gi)) {
      if (b.index + b[0].length <= mention.index)
        start = Math.max(start, b.index + b[0].length);
      else if (b.index >= mention.index + mention[0].length) {
        end = Math.min(end, b.index); break;
      }
    }
    const before = (input.caption.slice(start, mention.index)
      .toLowerCase().match(/[a-z']+/g) ?? [])
      .filter(w => !/^(?:the|a|an|her|his|their|its|my|your)$/
        .test(w));
    // A phrasal verb puts actor + verb +
    // particle before its patient ("she lined
    // up the bottles", "workers stacked up
    // the bricks"): three words, still the
    // companion's own clause, not scenery in
    // the subject's.
    return before.length <= 2
      || (before.length === 3
        && /^(?:up|out|through)$/.test(before[2]))
      ? input.caption.slice(start, end) : null;
  })();
  type Cast = { animation: EntranceAnimation;
    loop: LoopAnimation; exit: ExitAnimation };
  const ownCast: Cast | null = !ownClause ? null
    : (() => {
      const oscillation = assertedOscillation(ownClause);
      if (oscillation) return oscillation === 'round-round'
        ? { animation: 'rotate-in', loop: 'spin-slow',
          exit: 'rotate-out' } as Cast
        : { animation: 'fade', loop: 'sway',
          exit: 'fade-out' } as Cast;
      const posture = assertedPosture(ownClause);
      if (posture) return {
        animation: (posture === 'settle-down'
          || posture === 'bend-over' ? 'slide-down'
          : posture === 'lean-back' ? 'slide-left'
          : posture === 'reach-up' || posture === 'sit-up'
            ? 'slide-up' : 'slide-right') as EntranceAnimation,
        loop: 'none', exit: 'fade-out' } as Cast;
      const vertical = verticalDirection(ownClause);
      if (vertical) return {
        animation: vertical === 'up' ? 'slide-up' : 'slide-down',
        loop: 'float',
        exit: vertical === 'up' ? 'slide-up-out'
          : 'slide-down-out' } as Cast;
      const gather = assertedGather(ownClause);
      if (gather) return gather === 'flock'
        ? { animation: 'slide-right', loop: 'bob',
          exit: 'fade-out' } as Cast
        : gather === 'disperse'
        ? { animation: 'fade', loop: 'bob',
          exit: 'slide-right-out' } as Cast
        : { animation: 'fade', loop: 'sway',
          exit: 'fade-out' } as Cast;
      const hinge = assertedHinge(ownClause);
      if (hinge) return hinge === 'heal'
        ? { animation: 'fade', loop: 'pulse',
          exit: 'fade-out' } as Cast
        : { animation: 'rotate-in',
          loop: hinge === 'close' ? 'pulse' : 'sway',
          exit: 'fade-out' } as Cast;
      const fracture = assertedBreak(ownClause);
      if (fracture) return {
        animation: fracture === 'burst' ? 'pop' : 'fade',
        loop: 'none', exit: 'fade-out' } as Cast;
      const level = assertedLevel(ownClause);
      if (level) return {
        animation: 'fade',
        loop: level === 'fill' ? 'pulse' : 'none',
        exit: 'fade-out' } as Cast;
      const settle = assertedSettle(ownClause);
      if (settle) return {
        animation: 'fade',
        loop: settle === 'clear' ? 'float' : 'none',
        exit: 'fade-out' } as Cast;
      const tension = assertedTension(ownClause);
      if (tension) return {
        animation: 'fade',
        loop: tension === 'stretch' ? 'pulse'
          : tension === 'loosen' ? 'sway' : 'none',
        exit: 'fade-out' } as Cast;
      const texture = assertedTexture(ownClause);
      if (texture) return {
        animation: 'fade',
        loop: texture === 'thicken' ? 'pulse'
          : texture === 'soften' ? 'sway'
          : texture === 'thin' ? 'float' : 'none',
        exit: 'fade-out' } as Cast;
      const light = assertedLight(ownClause);
      if (light) return {
        animation: 'fade',
        loop: light === 'brighten' ? 'shimmer' : 'none',
        exit: 'fade-out' } as Cast;
      const temperature = assertedTemperature(ownClause);
      if (temperature) return {
        animation: 'fade',
        loop: temperature === 'boil' ? 'shimmer'
          : temperature === 'warm' || temperature === 'heat'
          ? 'pulse' : 'none',
        exit: 'fade-out' } as Cast;
      const moisture = assertedMoisture(ownClause);
      if (moisture) return {
        animation: 'fade',
        loop: moisture === 'dry' ? 'sway'
          : moisture === 'soak' || moisture === 'wet'
          ? 'pulse' : 'none',
        exit: 'fade-out' } as Cast;
      const ageing = assertedAgeing(ownClause);
      if (ageing) return {
        animation: 'fade',
        loop: ageing === 'ripen' || ageing === 'redden'
          ? 'pulse' : ageing === 'wilt' ? 'sway' : 'none',
        exit: 'fade-out' } as Cast;
      const flame = assertedFlame(ownClause);
      if (flame) return {
        animation: 'fade',
        loop: flame === 'ignite' ? 'shimmer' : 'none',
        exit: 'fade-out' } as Cast;
      const strength = assertedStrength(ownClause);
      if (strength) return {
        animation: 'fade',
        loop: strength === 'strengthen' ? 'pulse'
          : strength === 'weaken' ? 'sway' : 'none',
        exit: 'fade-out' } as Cast;
      const cleanliness = assertedCleanliness(ownClause);
      if (cleanliness) return {
        animation: 'fade',
        loop: cleanliness === 'polish' ? 'shimmer'
          : cleanliness === 'clean' || cleanliness === 'wash'
          ? 'pulse' : 'sway',
        exit: 'fade-out' } as Cast;
      const charge = assertedCharge(ownClause);
      if (charge) return {
        animation: 'fade',
        loop: charge === 'discharge' ? 'sway' : 'shimmer',
        exit: 'fade-out' } as Cast;
      const inflation = assertedInflation(ownClause);
      if (inflation) return {
        animation: 'fade',
        loop: inflation === 'inflate' ? 'pulse' : 'sway',
        exit: 'fade-out' } as Cast;
      const edge = assertedEdge(ownClause);
      if (edge) return {
        animation: 'fade',
        loop: edge === 'sharpen' || edge === 'hone'
          ? 'shimmer' : 'sway',
        exit: 'fade-out' } as Cast;
      const solution = assertedSolution(ownClause);
      if (solution) return {
        animation: 'fade',
        loop: solution === 'crystallize' ? 'shimmer'
          : 'sway',
        exit: 'fade-out' } as Cast;
      const colour = assertedColour(ownClause);
      if (colour) return {
        animation: 'fade',
        loop: colour === 'coat' ? 'shimmer'
          : colour === 'dye' ? 'sway' : 'pulse',
        exit: 'fade-out' } as Cast;
      const wakeSleep = assertedWakeSleep(ownClause);
      if (wakeSleep) return {
        animation: 'fade',
        loop: wakeSleep === 'wake' ? 'pulse'
          : wakeSleep === 'doze' ? 'sway' : 'none',
        exit: 'fade-out' } as Cast;
      const works = assertedWorks(ownClause);
      if (works) return {
        animation: 'fade',
        loop: works === 'repair' ? 'pulse'
          : works === 'install' ? 'shimmer' : 'sway',
        exit: 'fade-out' } as Cast;
      const shape = assertedShape(ownClause);
      if (shape) return {
        animation: 'fade',
        loop: shape === 'straighten' || shape === 'untangle'
          ? 'pulse'
          : shape === 'curl' || shape === 'twist'
            ? 'shimmer' : 'sway',
        exit: 'fade-out' } as Cast;
      const ferment = assertedFerment(ownClause);
      if (ferment) return {
        animation: 'fade',
        loop: ferment === 'ferment' ? 'pulse' : 'sway',
        exit: 'fade-out' } as Cast;
      const tidy = assertedTidy(ownClause);
      if (tidy) return {
        animation: 'fade',
        loop: tidy === 'declutter' ? 'shimmer'
          : tidy === 'clutter' ? 'sway' : 'pulse',
        exit: 'fade-out' } as Cast;
      const appear = assertedAppear(ownClause);
      if (appear) return {
        animation: 'fade',
        loop: appear === 'materialize' ? 'shimmer'
          : appear === 'emerge' ? 'sway' : 'pulse',
        exit: 'fade-out' } as Cast;
      const vanish = assertedVanish(ownClause);
      if (vanish) return {
        animation: 'fade',
        loop: vanish === 'dematerialize' ? 'shimmer'
          : vanish === 'fade' ? 'none' : 'sway',
        exit: 'fade-out' } as Cast;
      const support = assertedSupport(ownClause);
      if (support) return {
        animation: 'fade',
        loop: support === 'bolster' ? 'pulse'
          : support === 'prop' ? 'shimmer' : 'none',
        exit: 'fade-out' } as Cast;
      const lift = assertedLift(ownClause);
      if (lift) return {
        animation: 'fade',
        loop: lift === 'raise' ? 'pulse'
          : lift === 'hoist' ? 'shimmer' : 'sway',
        exit: 'fade-out' } as Cast;
      const sag = assertedSag(ownClause);
      if (sag) return {
        animation: 'fade',
        loop: sag === 'droop' ? 'sway' : 'none',
        exit: 'fade-out' } as Cast;
      const crumple = assertedCrumple(ownClause);
      if (crumple) return {
        animation: 'fade',
        loop: crumple === 'crumple' ? 'sway'
          : crumple === 'wrinkle' ? 'shimmer' : 'none',
        exit: 'fade-out' } as Cast;
      const coil = assertedCoil(ownClause);
      if (coil) return {
        animation: 'fade',
        loop: coil === 'coil' ? 'sway'
          : coil === 'wind' ? 'shimmer' : 'float',
        exit: 'fade-out' } as Cast;
      const merge = assertedMerge(ownClause);
      if (merge) return {
        animation: 'fade',
        loop: merge === 'merge' || merge === 'unite' ? 'pulse'
          : merge === 'combine' ? 'shimmer'
          : merge === 'separate' || merge === 'divide' ? 'float'
          : 'sway',
        exit: 'fade-out' } as Cast;
      const gradual = assertedGradual(ownClause);
      if (gradual) return {
        animation: 'fade',
        loop: gradual === 'accumulate' ? 'pulse'
          : gradual === 'erode' ? 'sway' : 'shimmer',
        exit: 'fade-out' } as Cast;
      const kitchen = assertedKitchen(ownClause);
      if (kitchen) return {
        animation: 'fade',
        loop: kitchen === 'brew' ? 'shimmer'
          : kitchen === 'steep' ? 'sway' : 'pulse',
        exit: 'fade-out' } as Cast;
      const blast = assertedBlast(ownClause);
      if (blast) return {
        animation: 'fade',
        loop: blast === 'explode' ? 'pulse'
          : blast === 'erupt' ? 'shimmer' : 'sway',
        exit: 'fade-out' } as Cast;
      const sorting = assertedSorting(ownClause);
      if (sorting) return {
        animation: 'fade',
        loop: sorting === 'sort' ? 'sway' : 'shimmer',
        exit: 'fade-out' } as Cast;
      const rebuild = assertedRebuild(ownClause);
      if (rebuild) return {
        animation: 'fade',
        loop: rebuild === 'rebuild' ? 'pulse'
          : rebuild === 'reconstruct' ? 'shimmer'
          : rebuild === 'overhaul' ? 'sway' : 'float',
        exit: 'fade-out' } as Cast;
      const trimming = assertedTrimming(ownClause);
      if (trimming) return {
        animation: 'fade',
        loop: trimming === 'trim' ? 'sway'
          : trimming === 'prune' ? 'float' : 'pulse',
        exit: 'fade-out' } as Cast;
      const mixing = assertedMixing(ownClause);
      if (mixing) return {
        animation: 'fade',
        loop: mixing === 'stir' ? 'sway'
          : mixing === 'whisk' ? 'shimmer'
          : mixing === 'churn' ? 'pulse' : 'float',
        exit: 'fade-out' } as Cast;
      const ordering = assertedOrdering(ownClause);
      if (ordering) return {
        animation: 'fade',
        loop: ordering === 'stack' ? 'pulse'
          : ordering === 'pile' ? 'sway'
          : ordering === 'align' ? 'shimmer'
          : ordering === 'order' ? 'float' : 'bob',
        exit: 'fade-out' } as Cast;
      const magnitude = assertedMagnitude(ownClause);
      if (magnitude) return {
        animation: 'fade',
        loop: magnitude === 'double' ? 'pulse'
          : magnitude === 'triple' ? 'shimmer'
          : magnitude === 'multiply' ? 'bob'
          : magnitude === 'halve' ? 'sway' : 'float',
        exit: 'fade-out' } as Cast;
      const farm = assertedFarm(ownClause);
      if (farm) return {
        animation: 'fade',
        loop: farm === 'plant' ? 'sway'
          : farm === 'sow' ? 'bob'
          : farm === 'transplant' ? 'float'
          : farm === 'harvest' ? 'pulse'
          : farm === 'thresh' ? 'shimmer' : 'sway',
        exit: 'fade-out' } as Cast;
      const craft = assertedCraft(ownClause);
      if (craft) return {
        animation: 'fade',
        loop: craft === 'weave' ? 'sway'
          : craft === 'knit' ? 'bob'
          : craft === 'sew' ? 'float'
          : craft === 'stitch' ? 'pulse'
          : craft === 'embroider' ? 'shimmer'
          : craft === 'carve' ? 'sway'
          : craft === 'sculpt' ? 'float' : 'pulse',
        exit: 'fade-out' } as Cast;
      const verb = assertedMotionVerb(ownClause);
      if (verb === 'descent') return { animation: 'slide-down',
        loop: 'float', exit: 'slide-down-out' } as Cast;
      if (verb === 'rise') return { animation: 'slide-up',
        loop: 'float', exit: 'slide-up-out' } as Cast;
      if (verb === 'travel' || verb === 'leave'
        || verb === 'return') {
        const dir = verb === 'return' ? 'left'
          : horizontalDirection(ownClause) ?? 'right';
        return { animation: dir === 'left'
            ? 'slide-left' : 'slide-right',
          loop: 'bob',
          exit: dir === 'left' ? 'slide-left-out'
            : 'slide-right-out' } as Cast;
      }
      if (verb === 'turn' || verb === 'orbit')
        return { animation: 'rotate-in', loop: 'sway',
          exit: 'rotate-out' } as Cast;
      if (verb === 'bounce') return { animation: 'bounce-in',
        loop: 'bob', exit: 'slide-up-out' } as Cast;
      const flow = assertedFlow(ownClause);
      if (flow) return flow === 'drip' || flow === 'pour'
        ? { animation: 'slide-down', loop: 'float',
          exit: 'slide-down-out' } as Cast
        : { animation: 'fade', loop: 'float',
          exit: 'fade-out' } as Cast;
      const tremble = assertedTremble(ownClause);
      if (tremble) return {
        animation: tremble === 'rock' || tremble === 'flutter'
          ? 'rotate-in' : 'fade',
        loop: tremble === 'flicker' ? 'shimmer' : 'sway',
        exit: 'fade-out' } as Cast;
      const ownResize = assertedResize(ownClause);
      if (ownResize) return {
        animation: 'fade',
        loop: ownResize === 'condense' ? 'shimmer'
          : ownResize === 'shorten' || ownResize === 'shallow'
          ? 'sway' : 'pulse',
        exit: 'fade-out' } as Cast;
      const ground = assertedGroundTravel(ownClause);
      if (ground) return {
        animation: ground.dir < 0 ? 'slide-left' : 'slide-right',
        loop: 'bob',
        exit: ground.dir < 0 ? 'slide-left-out'
          : 'slide-right-out' } as Cast;
      return null;
    })();
  const castAnimation = ownCast
    && !input.avoidEntrance?.includes(ownCast.animation)
    ? ownCast.animation : animation;
  const castLoop = ownCast
    && !input.avoidLoop?.includes(ownCast.loop)
    && ownCast.loop !== input.deniedLoop
    ? ownCast.loop : loopAnimation;
  const castExit = ownCast
    && !input.avoidExit?.includes(ownCast.exit)
    ? ownCast.exit : exitAnimation;
  return { animation: castAnimation,
    easing: easingForEntrance(castAnimation, nature),
    loopAnimation: castLoop, exitAnimation: castExit,
    // Arrival and leave follow the line's intensity too, not
    // only the living loop. Probe 2026-12-25: a forest in a
    // fierce storm and in a soft breeze, a train rushing and
    // crawling past, a candle flickering fiercely and glowing
    // faintly ALL arrived and left on the identical nature
    // factor (1.12/1.0, 0.88/0.9, 0.72/0.85) — only the loop
    // heard the line. Strong words bring the companion in
    // and out sooner, soft words later, mildly; a small seed
    // shade keeps neighbouring same-nature companions off one
    // identical clock while the same line rebuilt is stable.
    // A denied intensity enacts neither (loopIntensityFactor
    // judges each mention in its own clause).
    entranceFactor: +(tempo.entrance
      * loopIntensityFactor(intensityCaption, 0.88, 1.12)
      * seedFactor(input.caption, 113 + (input.salt ?? 0) * 17, 0.96, 1.04)).toFixed(3),
    // Companion life also follows the line's intensity, mildly:
    // a forest beside the subject in a fierce storm sways
    // quicker than the same forest in a soft breeze.
    loopFactor: +(tempo.loop
      * loopIntensityFactor(intensityCaption, 1.18, 0.88)).toFixed(3),
    exitFactor: +(tempo.exit
      * loopIntensityFactor(intensityCaption, 0.9, 1.1)
      * seedFactor(input.caption, 127 + (input.salt ?? 0) * 19, 0.97, 1.03)).toFixed(3) };
}

/** Foreground reacting people cast by the REACTION the line
 * names, not one hard-coded pop. Probe 2026-12-24 late: every
 * reacting-people layer in every scene was pop/ease-out/0.7s/
 * bob, at the SUBJECT's loop speed, leaving on the SUBJECT's
 * exit — the same foreground gesture copied from the subject
 * whatever the crowd was doing (cheering, laughing, weeping,
 * gathering). A cheer pops, laughter bounces, a gathering
 * crowd arrives from the side, grief only fades in and sways
 * slowly; speed/duration are the people's own line-seeded
 * shade, and no channel copies the subject's.
 *
 * The reaction must be ASSERTED, in spoken order (probe
 * 2026-12-25): "no one cheered", "nobody gasped", "the crowd
 * never cheered" and "none of the neighbours gathered" all
 * popped/bounced/arrived exactly like the real reaction, a
 * fixed grief-first priority made "wept, then cheered" fade
 * and sway through the payoff, intensity was seed noise
 * ("cheered softly" looped FASTER than "cheered loudly"),
 * and every crowd left slide-left-out whatever it had done.
 * Now the first asserted reaction casts the entrance, the
 * last asserted reaction casts the living loop and the
 * leave, denied/future/hoped reactions cast nothing, and
 * spoken intensity (loudly/wildly vs softly/barely) sets
 * the tempo over the seed shade. */
export function reactingPeopleMotionFor(input: {
  caption: string;
  avoidEntrance?: EntranceAnimation[]; avoidLoop?: LoopAnimation[];
  avoidExit?: ExitAnimation[];
}): { animation: EntranceAnimation; easing: MotionEasing;
  loopAnimation: LoopAnimation; loopSpeed: number;
  entranceDuration: number; exitAnimation: ExitAnimation;
  /** Spoken word the people arrive on: the first asserted
   * reaction (or payoff act), never a hard-coded "cheered"
   * (probe: laughed/wept/gasped crowds landed at the 0.15s
   * fallback, present before their reaction was spoken, and
   * "did not cheer, they wept" landed on the denied word). */
  cueWord: string | null;
  /** A reaction is named but none is asserted and no payoff
   * act replaces it ("no one cheered"): no people layer at
   * all, not a neutral crowd enacting the denied reaction. */
  deniedOnly: boolean } {
  const c = input.caption;
  type Reaction = 'grief' | 'laugh' | 'cheer' | 'gasp'
    | 'wave' | 'gather' | 'quiet' | 'neutral';
  const CAST: Record<Reaction, { animation: EntranceAnimation;
    loop: LoopAnimation; speed: number; dur: [number, number];
    exit: ExitAnimation }> = {
    grief: { animation: 'fade', loop: 'sway', speed: 0.3,
      dur: [0.85, 1.05], exit: 'fade-out' },
    laugh: { animation: 'bounce-in', loop: 'bob', speed: 0.62,
      dur: [0.55, 0.75], exit: 'slide-right-out' },
    cheer: { animation: 'pop', loop: 'bob', speed: 0.56,
      dur: [0.5, 0.7], exit: 'slide-up-out' },
    gasp: { animation: 'pop', loop: 'pulse', speed: 0.5,
      dur: [0.4, 0.55], exit: 'fade-out' },
    wave: { animation: 'slide-up', loop: 'sway', speed: 0.48,
      dur: [0.6, 0.8], exit: 'slide-left-out' },
    gather: { animation: 'slide-left', loop: 'bob', speed: 0.46,
      dur: [0.65, 0.9], exit: 'slide-left-out' },
    quiet: { animation: 'fade', loop: 'sway', speed: 0.36,
      dur: [0.8, 1.0], exit: 'fade-out' },
    neutral: { animation: 'slide-up', loop: 'sway', speed: 0.44,
      dur: [0.65, 0.9], exit: 'slide-left-out' },
  };
  const FAMILY: [Reaction, RegExp][] = [
    ['grief', /^(?:wept|weep|weeps|weeping|mourn\w*|griev\w*|sob\w*|tears?)$/],
    ['laugh', /^(?:laugh\w*|giggl\w*|grinn\w*|grinned|chuckl\w*)$/],
    ['cheer', /^(?:cheer\w*|applaud\w*|applause|clap\w*|roar\w*|whoop\w*)$/],
    ['gasp', /^gasp\w*$/],
    ['wave', /^(?:waved|waving)$/],
    ['gather', /^(?:gather\w*|crowded|queued|spilled|leaned|nodded|smil\w*|beam\w*)$/],
    ['quiet', /^(?:quietly|silently|silent|silence)$/],
  ];
  // Asserted reactions in spoken order, clause-scoped like
  // every other motion verb: negation (no one / nobody /
  // none / never / not), future, hoped-for and purpose
  // reactions do not enact; a later asserted reaction after
  // the denial still does ("did not cheer, they wept").
  const words: string[] = [];
  const segment: number[] = [];
  let seg = 0;
  for (const tok of c.toLowerCase().replace(/[’]/g, "'")
    .match(/[a-z']+|[,;:—–]/g) ?? []) {
    if (/^[,;:—–]$/.test(tok)) { seg++; continue; }
    if (/^(?:but|yet|however)$/.test(tok)) seg++;
    words.push(tok); segment.push(seg);
  }
  const assertedAt = (i: number): boolean => {
    let lo = Math.max(0, i - 6);
    while (lo < i && segment[lo] !== segment[i]) lo++;
    const before = words.slice(lo, i);
    if (before.some((b, k) =>
      /^(?:not|never|no|nobody|none|nothing|without)$/.test(b)
      || b.endsWith("n't"))
      && !before.some((b, k) => b === 'not' && before[k + 1] === 'only'))
      return false;
    if (before.some(b => /^(?:will|would|shall|may|might)$/.test(b)))
      return false;
    if (words[i - 1] === 'to'
      && !/^(?:began|begin|begins|started|start|starts)$/
        .test(words[i - 2] ?? ''))
      return false;
    if (before.includes('tomorrow')) return false;
    return true;
  };
  const reactions: Reaction[] = [];
  const reactionSeg: number[] = [];
  const reactionWord: string[] = [];
  let namedReaction = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    // Phrases first: fell silent / held breath is grief,
    // burst into applause is a cheer, came running gathers.
    const phrase: Reaction | null =
      /^(?:fell|fall|falls|falling)$/.test(w)
        && /^(?:silent|quiet)$/.test(words[i + 1] ?? '') ? 'grief'
      : w === 'held'
        && /^(?:their|his|her|its)$/.test(words[i + 1] ?? '')
        && words[i + 2] === 'breath' ? 'grief'
      : w === 'burst' && words[i + 1] === 'into'
        && words[i + 2] === 'applause' ? 'cheer'
      : w === 'came'
        && /^(?:running|out)$/.test(words[i + 1] ?? '') ? 'gather'
      : null;
    const family = phrase
      ?? FAMILY.find(([, rx]) => rx.test(w))?.[0] ?? null;
    if (family) namedReaction = true;
    if (!family || !assertedAt(i)) continue;
    // "Quietly" modifying a reaction in the same clause is
    // its intensity, not a second reaction ("children
    // giggled quietly" still bounces and bobs, slower);
    // a quiet clause of its own ("watched quietly", "then
    // stood silent") is the reaction.
    if (family === 'quiet'
      && reactionSeg.some((s, k) => s === segment[i]
        && reactions[k] !== 'quiet'))
      continue;
    if (family !== 'quiet'
      && reactions[reactions.length - 1] === 'quiet'
      && reactionSeg[reactionSeg.length - 1] === segment[i]) {
      reactions.pop(); reactionSeg.pop(); reactionWord.pop();
    }
    if (reactions[reactions.length - 1] !== family) {
      reactions.push(family); reactionSeg.push(segment[i]);
      reactionWord.push(w);
    }
  }
  // No asserted reaction: a payoff act in the line (ordered
  // the whole crate, thanked him, family ate) still brings
  // the people, arriving on that word; a named reaction with
  // nothing asserted in its place brings nobody.
  const payoffWord = reactions.length ? null
    : words.find((w, i) =>
      /^(?:ordered|thanked|ate|bought|tasted|spelled|splashed|begged)$/
        .test(w) && assertedAt(i)) ?? null;
  const cueWord = reactionWord[0] ?? payoffWord;
  const deniedOnly = namedReaction && !reactions.length
    && !payoffWord;
  const first = CAST[reactions[0] ?? 'neutral'];
  const last = CAST[reactions[reactions.length - 1] ?? 'neutral'];
  // Spoken intensity over the seed shade: a loud/wild crowd
  // lives quicker and arrives sooner, a soft/barely crowd
  // slower and later; a denied intensity does not enact,
  // and grief/quiet only shade mildly (stillness is theirs).
  const intensityAt = (rx: RegExp): boolean => {
    for (const m of c.matchAll(new RegExp(rx.source, 'gi'))) {
      const before = c.slice(0, m.index);
      const clause = before.slice(
        Math.max(before.lastIndexOf(','), before.lastIndexOf(';')) + 1);
      if (!/\b(?:no|not|never|n't|without)\b/i.test(clause))
        return true;
    }
    return false;
  };
  const strong = intensityAt(
    /\b(?:loudly|wildly|joyfully|cheerfully|thunderously|deafeningly|roar\w*|erupt\w*)\b/i);
  const soft = !strong && intensityAt(
    /\b(?:softly|quietly|gently|barely|faintly|weakly|timidly)\b/i);
  const heavyLast = reactions.length > 0
    && (reactions[reactions.length - 1] === 'grief'
      || reactions[reactions.length - 1] === 'quiet');
  const speedFactor = strong ? (heavyLast ? 1.15 : 1.3)
    : soft ? (heavyLast ? 0.88 : 0.72) : 1;
  const animation = [first.animation, ...ENTRANCE_PREF_BY_NATURE.living]
    .find(a => !input.avoidEntrance?.includes(a)) ?? 'fade';
  const loopAnimation = [last.loop, ...LOOP_PREF_BY_NATURE.living]
    .find(l => !input.avoidLoop?.includes(l)) ?? 'none';
  const exitAnimation = [last.exit, ...EXIT_PREF_BY_NATURE.living]
    .find(a => !input.avoidExit?.includes(a)) ?? 'fade-out';
  return {
    animation, easing: easingForEntrance(animation, 'living'),
    loopAnimation,
    loopSpeed: +Math.min(0.78, last.speed * speedFactor
      * seedFactor(c, 71, 0.9, 1.1)).toFixed(3),
    entranceDuration: +Math.max(0.35, Math.min(1.15,
      seedFactor(c, 73, first.dur[0], first.dur[1])
      * (strong ? 0.85 : soft ? 1.15 : 1))).toFixed(3),
    exitAnimation, cueWord, deniedOnly,
  };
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
  // An oscillation ends where it started (see
  // assertedOscillation): it does not depart one way —
  // "drifted in and out" fading out, not sliding right out
  // as if it never returned. Round and round turns out.
  const oscillation = assertedOscillation(caption);
  if (oscillation)
    return oscillation === 'round-round' ? 'rotate-out' : 'fade-out';
  // A posture is held to the cut (see assertedPosture): it
  // does not depart in its particle's direction — sat down
  // does not sink out, reached up does not rise out.
  if (assertedPosture(caption)) return 'fade-out';
  // A hinge ends changed (see assertedHinge): opened
  // stays open, closed stays shut, healed stays mended
  // — it does not rotate back out as if reversing.
  if (assertedHinge(caption)) return 'fade-out';
  // Breaking ends broken (see assertedBreak): cracked
  // stays cracked, split stays apart, burst stays
  // collapsed — it does not slide away whole.
  if (assertedBreak(caption)) return 'fade-out';
  // A level change ends changed (see assertedLevel):
  // filled stays full, emptied/drained stays low — it
  // does not slide away at its old level.
  if (assertedLevel(caption)) return 'fade-out';
  // Settling/clearing ends changed (see assertedSettle):
  // settled stays at rest, cleared stays open — it does
  // not depart on a nature cast.
  if (assertedSettle(caption)) return 'fade-out';
  // A tension change ends changed (see assertedTension):
  // stretched stays stretched, tightened stays tight,
  // loosened stays slack — it does not depart whole on
  // a nature cast.
  if (assertedTension(caption)) return 'fade-out';
  // A consistency change ends changed (see
  // assertedTexture): hardened stays firm, softened
  // stays soft, thickened stays dense, thinned stays
  // thin — it does not depart on a nature cast.
  if (assertedTexture(caption)) return 'fade-out';
  // A light change ends changed (see assertedLight):
  // darkened stays dark, brightened stays bright,
  // dimmed stays dim — it does not depart on a nature
  // cast.
  if (assertedLight(caption)) return 'fade-out';
  // A temperature change ends changed (see
  // assertedTemperature): warmed stays warm, heated
  // stays hot, boiled stays at the boil, cooled stays
  // cool, chilled stays chilled — it does not depart
  // on a nature cast.
  if (assertedTemperature(caption)) return 'fade-out';
  // A moisture change ends changed (see
  // assertedMoisture): dried stays dry, wetted stays
  // wet, dampened stays damp, moistened stays moist,
  // soaked stays soaked — it does not depart on a
  // nature cast.
  if (assertedMoisture(caption)) return 'fade-out';
  // An ageing change ends changed (see
  // assertedAgeing): ripened stays ripe, wilted stays
  // wilted, decayed stays decayed, aged stays aged,
  // reddened/paled keep their colour — it does not
  // depart on a nature cast.
  if (assertedAgeing(caption)) return 'fade-out';
  // A flame change ends changed (see assertedFlame):
  // lit stays lit, put out stays out, died down stays
  // dead — it does not depart on a nature cast.
  if (assertedFlame(caption)) return 'fade-out';
  // A strength change ends changed (see
  // assertedStrength): strengthened/fortified/
  // reinforced stays strong, weakened stays weak — it
  // does not depart whole on a nature cast.
  if (assertedStrength(caption)) return 'fade-out';
  // A cleanliness change ends changed (see
  // assertedCleanliness): cleaned/washed/polished
  // stays clean, dirtied/stained stays marked — it
  // does not depart whole on a nature cast.
  if (assertedCleanliness(caption)) return 'fade-out';
  // A charge change ends changed (see assertedCharge):
  // charged/recharged stays full, discharged stays
  // empty — it does not depart whole on a nature cast.
  if (assertedCharge(caption)) return 'fade-out';
  // An inflation change ends changed (see
  // assertedInflation): inflated stays full,
  // deflated stays soft, flat stays flat — it does
  // not depart whole on a nature cast.
  if (assertedInflation(caption)) return 'fade-out';
  // An edge change ends changed (see assertedEdge):
  // sharpened/honed stays keen, dulled/blunted stays
  // blunt — it does not depart whole on a nature cast.
  if (assertedEdge(caption)) return 'fade-out';
  // A solution change ends changed (see
  // assertedSolution): dissolved stays dissolved,
  // crystallised stays crystalline, precipitated
  // stays settled out — it does not depart whole
  // on a nature cast.
  if (assertedSolution(caption)) return 'fade-out';
  // A colour change ends changed (see
  // assertedColour): painted stays painted, dyed
  // stays dyed, coated stays coated, turned stays
  // the new colour — it does not depart whole on
  // a nature cast.
  if (assertedColour(caption)) return 'fade-out';
  // A wake/sleep change ends changed (see
  // assertedWakeSleep): woken stays awake, dozed
  // stays drowsy, slept stays asleep — it does
  // not depart whole on a nature cast.
  if (assertedWakeSleep(caption)) return 'fade-out';
  // A works change ends changed (see
  // assertedWorks): repaired stays mended,
  // installed stays seated, paved stays level —
  // it does not depart whole on a nature cast.
  if (assertedWorks(caption)) return 'fade-out';
  // A shape change ends changed (see
  // assertedShape): straightened stays straight,
  // bent stays bent, curled stays curled, tangled
  // stays tangled, untangled stays loose, twisted
  // stays twisted — it does not depart whole on
  // a nature cast.
  if (assertedShape(caption)) return 'fade-out';
  // A ferment change ends changed (see
  // assertedFerment): fermented stays risen,
  // curdled stays curdled, soured stays sour —
  // it does not depart whole on a nature cast.
  if (assertedFerment(caption)) return 'fade-out';
  // An order change ends changed (see assertedTidy):
  // tidied stays tidy, decluttered stays clear,
  // cluttered stays cluttered — it does not depart
  // whole on a nature cast.
  if (assertedTidy(caption)) return 'fade-out';
  // An appearance ends present (see
  // assertedAppear): appeared stays in view,
  // emerged stays emerged, materialized stays
  // there — it does not depart whole on a
  // nature cast.
  if (assertedAppear(caption)) return 'fade-out';
  // A vanishing ends gone (see assertedVanish):
  // disappeared stays gone, faded stays faded,
  // dematerialized stays gone — it does not
  // depart whole on a nature cast.
  if (assertedVanish(caption)) return 'fade-out';
  // A support change ends held (see
  // assertedSupport): bolstered stays bolstered,
  // propped stays propped, braced stays braced,
  // supported stays held — it does not depart
  // whole on a nature cast.
  if (assertedSupport(caption)) return 'fade-out';
  // A lift change ends changed (see
  // assertedLift): raised stays raised,
  // hoisted stays hoisted, lowered stays
  // lowered — it does not depart whole on a
  // nature cast.
  if (assertedLift(caption)) return 'fade-out';
  // A sag change ends changed (see
  // assertedSag): sagged stays sagged,
  // drooped stays drooped — it does not
  // depart whole on a nature cast.
  if (assertedSag(caption)) return 'fade-out';
  // A crumple change ends changed (see
  // assertedCrumple): crumpled stays
  // crumpled, wrinkled stays lined, creased
  // stays creased — it does not depart
  // whole on a nature cast.
  if (assertedCrumple(caption)) return 'fade-out';
  // A coil change ends changed (see
  // assertedCoil): coiled stays coiled,
  // wound stays wound, unwound stays
  // loose — it does not depart whole on
  // a nature cast.
  if (assertedCoil(caption)) return 'fade-out';
  // A merge change ends changed (see
  // assertedMerge): merged/combined/united
  // stays one, separated/divided/parted
  // stays apart, diverged stays forked —
  // it does not depart whole on a nature
  // cast.
  if (assertedMerge(caption)) return 'fade-out';
  // A gradual change ends changed (see
  // assertedGradual): accumulated stays piled,
  // eroded stays worn away, matured stays
  // mature — it does not depart whole on a
  // nature cast.
  if (assertedGradual(caption)) return 'fade-out';
  // A kitchen change ends changed (see
  // assertedKitchen): brewed stays brewed,
  // steeped stays steeped, simmering stays
  // simmering — it does not depart whole
  // on a nature cast.
  if (assertedKitchen(caption)) return 'fade-out';
  // A blast change ends changed (see
  // assertedBlast): exploded stays exploded,
  // erupted stays erupted, detonated stays
  // detonated — it does not depart whole on
  // a nature cast.
  if (assertedBlast(caption)) return 'fade-out';
  // A sorting change ends changed (see
  // assertedSorting): sorted stays sorted,
  // arranged stays in its place — it does
  // not depart whole on a nature cast.
  if (assertedSorting(caption)) return 'fade-out';
  // A rebuild change ends changed (see
  // assertedRebuild): rebuilt stays rebuilt,
  // overhauled stays put right, remodelled
  // stays in its new shape — it does not
  // depart whole on a nature cast.
  if (assertedRebuild(caption)) return 'fade-out';
  // A trimming change ends changed (see
  // assertedTrimming): trimmed stays
  // trimmed, pruned stays pruned, clipped
  // stays clipped — it does not depart
  // whole on a nature cast.
  if (assertedTrimming(caption)) return 'fade-out';
  // A mixing change ends mixed (see
  // assertedMixing): stirred stays mixed,
  // whisked stays airy, churned stays
  // compact, kneaded stays pressed out — it
  // does not depart whole on a nature cast.
  if (assertedMixing(caption)) return 'fade-out';
  // An ordering change ends set in place
  // (see assertedOrdering): stacked stays
  // stacked, piled stays piled, aligned
  // stays aligned, ordered stays in
  // sequence, lined up stays in its row —
  // it does not depart whole on a nature
  // cast.
  if (assertedOrdering(caption)) return 'fade-out';
  // A magnitude change ends changed (see
  // assertedMagnitude): doubled stays
  // doubled, halved stays halved, dwindled
  // stays diminished — it does not depart
  // whole on a nature cast.
  if (assertedMagnitude(caption)) return 'fade-out';
  // A farm-cycle change ends worked (see
  // assertedFarm): planted stays planted,
  // sown stays sown, harvested stays
  // gathered — it does not depart whole
  // on a nature cast.
  if (assertedFarm(caption)) return 'fade-out';
  // A craft change ends worked (see
  // assertedCraft): woven stays woven, sewn
  // stays sewn, carved stays carved — it
  // does not depart whole on a nature cast.
  if (assertedCraft(caption)) return 'fade-out';
  // Shortening ends short (see assertedResize): it
  // fades where it stands, never leaving on the
  // growth/verb cast ("grew shorter" rose out).
  // Condensing ends gathered and shallowing ends
  // shallow the same way, never leaving on the
  // nature/verb cast.
  const earlyExitResize = assertedResize(caption);
  if (earlyExitResize === 'shorten'
    || earlyExitResize === 'condense'
    || earlyExitResize === 'shallow') return 'fade-out';
  // The leave continues the asserted vertical direction
  // (see verticalDirection): uphill leaves up, downhill
  // leaves down, never the nature/verb template against it.
  const vertical = verticalDirection(caption);
  if (vertical) return vertical === 'up' ? 'slide-up-out' : 'slide-down-out';
  // Gathering ends gathered (see assertedGather): it
  // stays together and fades; scattering stays spread
  // and fades; dispersing leaves outward.
  const gather = assertedGather(caption);
  if (gather)
    return gather === 'disperse' ? 'slide-right-out' : 'fade-out';
  if (verb === 'descent') return 'slide-down-out';
  if (verb === 'rise') return 'slide-up-out';
  if (verb === 'turn' || verb === 'orbit') return 'rotate-out';
  if (verb === 'return' || verb === 'travel' || verb === 'leave') {
    const dir = verb === 'return' ? 'left'
      : horizontalDirection(caption) ?? 'right';
    return dir === 'left' ? 'slide-left-out' : 'slide-right-out';
  }
  // Liquid flow ends downward or spread (see
  // assertedFlow): a drip/pour keeps falling out, a
  // spill/overflow stays spread and fades — it does not
  // depart up/sideways on a nature cast.
  const flow = assertedFlow(caption);
  if (flow)
    return flow === 'drip' || flow === 'pour'
      ? 'slide-down-out' : 'fade-out';
  // In-place trembling ends where it stands (see
  // assertedTremble): it does not depart up/down/sideways
  // on a nature cast the line never asserted.
  if (assertedTremble(caption)) return 'fade-out';
  // A size/shape change ends changed (see assertedResize):
  // widened stays wide, melted stays low, evaporated
  // thins away — all fade where they stand.
  if (assertedResize(caption)) return 'fade-out';
  if (meaning.emotion === 'sad' || meaning.emotion === 'fear')
    return 'fade-out';
  // Leave cast by nature (kind casting): probe of 16 calm
  // composed scenes had subject+relation fade-out in nearly
  // every scene — the same exit everywhere. Water settles
  // down, light lifts, vehicles travel out, paper turns;
  // only plant/built/generic places honestly fade. Joy and
  // urgency do not replace the cast either (probe 2026-12-24
  // late: joy sent every kind slide-right-out, urgency faded
  // every kind) — they set the exit WINDOW (joy 0.36s, urgent
  // 0.3s in exitTimingFor), the direction stays the object's.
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
  return meaning.emotion === 'joy' || meaning.emotion === 'wonder'
    ? 'slide-up-out'
    : meaning.emotion === 'urgent' ? 'slide-left-out'
    : byIntent[meaning.intent];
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
  relationKind: SubjectKind | null = null,
  subjectCaption: string = caption):
  { subjectSec: number; relationSec: number; typeSec: number;
    subjectAnimation: ExitAnimation; relationAnimation: ExitAnimation; reason: string } {
  const verb = assertedMotionVerb(subjectCaption);
  const vertical = verticalDirection(subjectCaption);
  const base = verb === 'descent' || vertical === 'down' ? 0.5
    : verb === 'travel' || verb === 'leave' || vertical === 'up' ? 0.45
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
  const layerExit = frameCarries ? 'none' as const : exitFor(subjectCaption, meaning, kind);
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
  // Type exit window shaded by line: subject/relation exits
  // already shade by nature+seed in planSceneMotion, but type
  // left in the identical emotion-constant window every scene
  // (probe 2026-12-24 late: every calm scene's eyebrow/headline/
  // scrim faded out over exactly 0.567s). Grief/fear keep the
  // exact slow window; the shade never drops type below the
  // relation window, so type still leaves first.
  const heavyExit = meaning.emotion === 'sad' || meaning.emotion === 'fear';
  const typeSec = fit((base + 0.18)
    * (heavyExit ? 1 : seedFactor(caption, 59, 0.9, 1.1)));
  return {
    subjectSec: fit(base), relationSec: fit(base + 0.1), typeSec,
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
 * delay + entrance + hold + exit <= duration, everything on
 * the 60fps grid. Long scenes keep the full desired window
 * untouched. */
const ENTRANCE_PACE: Record<LineMeaning['emotion'], number> = {
  wonder: 1.0, fear: 0.8, joy: 0.7, sad: 1.25, urgent: 0.55, calm: 1.05,
};
export function fitEntranceDuration(desiredSec: number, delaySec: number,
  duration: number, exitSec: number): number {
  // The window left after the cue word and the exit is split
  // between arriving and holding. The entrance share grows
  // with the desired pace (a slow heavy cast earns more of a
  // scarce window than a quick light one, which leaves more
  // hold), so the cast ordering survives even when the
  // window, not the desired pace, is what binds.
  // Probe 2026-12-25: the old budget (reserve a fixed 0.8s
  // hold, then cap a late entrance at exactly 0.45s) made
  // every late-cued companion/extra object arrive in the
  // identical 0.45s whatever its nature or the line's emotion
  // — desired 0.55s and 1.15s both landed at 0.45 — and it
  // cliffed: cueing 0.25s later (2.05s -> 2.3s in a 4s scene)
  // cut the entrance 0.67s -> 0.45s while the hold jumped
  // back up. A share of the actual window keeps the cast
  // ordering (a slow heavy arrival stays slower than a quick
  // light one), shrinks smoothly as the cue lands later, and
  // still leaves a real hold; a readable >=0.45s entrance
  // survives whenever the window affords ~0.78s. The desired
  // pace is never inflated, the minimum 0.18s hold is kept
  // while the window allows it, and a truly impossible
  // window keeps the 0.18s floor.
  const window = duration - Math.max(0, delaySec) - Math.max(0, exitSec);
  const share = Math.min(0.66, Math.max(0.5, 0.46 + desiredSec * 0.14));
  return snapFrameTime(Math.max(0.18,
    Math.min(desiredSec, window * share, window - 0.18)));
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

/** Stillness has an OWNER, it is not a scene-wide freeze by
 * keyword. Probe 2026-12-24 late: "the bus stopped beside
 * the tea stall", "the clock stopped ticking above the
 * market", "children ran past the silent bell" and "the
 * boat sat still while waves rocked the harbour" ALL froze
 * subject, companion and tertiary loops (loop none on every
 * layer) — one still word anywhere killed the whole cast,
 * the "no motion at all" verdict returning through the
 * stillness gate. A stopped subject stays stopped while the
 * stall/market/waves beside it live; a silent companion does
 * not stop the children running past it. Only scene-wide
 * stillness (silence falling over a place, everything still,
 * a silent village/morning) and grief/fear hold every layer. */
export function stillnessScope(caption: string,
  subjectKind: SubjectKind | null, relationKind?: SubjectKind | null,
): { subject: boolean; relation: boolean; scene: boolean } {
  const out = { subject: false, relation: false, scene: false };
  const words = caption.toLowerCase().replace(/[’]/g, "'")
    .match(/[a-z']+/g) ?? [];
  // Scene-wide stillness is also said without the word
  // "still": probe 2026-12-25, "nothing moved in the empty
  // market" slid/bobbed its whole cast, "a hush settled over
  // the school" rotated it in, "the whole village was quiet
  // and still" rested only the subject while the companion
  // travelled, and "over the village, silence fell" left the
  // tertiary swaying. The opposite fault rode along: "the
  // whole village watched the still boat" froze EVERY layer,
  // because "whole" near a still word read as scene-wide —
  // whole/entire only counts when the whole place itself is
  // the stillness predicate. An exception clause ("nothing
  // moved except the curtain", "silence fell, then drums
  // began") rests the subject and lets the named mover live.
  const text = words.join(' ');
  const PLACE = '(?:village|town|house|room|world|land|morning|night|evening|afternoon|dawn|dusk|air|market|school|harbour|harbor|street|lane|field|forest|garden|library|station|platform|courtyard|valley|ghat|jetty|shore|hall|classroom|kitchen|workshop|office|shop|bazaar|haat|temple|mosque|church|clinic|hospital|factory|warehouse|farm|orchard|meadow|beach|coast|island)';
  const PLACE_RX = new RegExp(`^${PLACE}$`);
  const nothingMoved = text.match(
    /\b(?:nothing|nobody|no one|not a thing|not a leaf|not a curtain|not a flag)\s+(?:moved|stirred|budged)\b/);
  const hushSilence = text.match(
    /\b(?:hush|silence|stillness)\s+(?:fell|settled|descended|spread|hung|lay|covered|falls|settles|descends)\b/)
    || text.match(
      /\b(?:a|the|deep|heavy|sudden|complete|total)\s+(?:deep\s+|heavy\s+|sudden\s+)?(?:hush|silence|stillness)\s+(?:over|across|through|in|on)\b/);
  const placePredicate = text.match(new RegExp(
    `\\b(?:the\\s+)?(?:whole\\s+|entire\\s+)?(?:the\\s+)?${PLACE}\\s+(?:was|is|were|are|remained|remains|stood|sat|lay|grew|became|seemed)\\s+(?:very\\s+|completely\\s+|utterly\\s+|so\\s+)?(?:quiet\\s+and\\s+|silent\\s+and\\s+|still\\s+and\\s+)?(?:still|silent|hushed|motionless)\\b`));
  const everythingStill = text.match(
    /\b(?:everything|all)\s+(?:(?:was|is|were|are|remained|stood|sat|lay|grew|became)\s+)?(?:very\s+|completely\s+|utterly\s+)?(?:quiet\s+and\s+)?(?:still|silent|motionless|quiet)\b/);
  // Probe 2026-12-25, the next stillness idioms: "not a
  // sound was heard", "the lane held its breath",
  // "everything froze", "time stood still" and "the world
  // seemed to stop" all slid/bobbed the whole cast, while
  // "silence, then drums began" and "everything was still
  // except the river" froze everyone including the mover
  // the line itself exempts. A place/everyone holding its
  // breath, a totality freezing/stopping, and no sound at
  // all are scene stillness; one person freezing or holding
  // their breath (below) rests only its owner.
  const noSound = text.match(
    /\bnot a sound(?:\s+(?:was heard|came|rose|in|from)\b|$)/)
    || text.match(/\bno sound\s+(?:was heard|came|rose)\b/)
    || text.match(/\bnot a word was\s+(?:spoken|said|heard)\b/)
    || text.match(/\b(?:nobody|no one)\s+made a sound\b/)
    || text.match(/\b(?:nobody|no one)\s+spoke in\b/);
  const heldBreathScene = text.match(new RegExp(
    `\\b(?:everyone|everybody|all|(?:the\\s+)?(?:whole|entire)\\s+\\w+|(?:the\\s+)?(?:\\w+\\s+)?${PLACE})\\s+held\\s+(?:its|their)\\s+breath\\b`));
  const frozeScene = text.match(new RegExp(
    `\\b(?:everything|all|everyone|everybody|time|(?:the|her|his|their)\\s+world|(?:the\\s+)?(?:whole|entire)\\s+\\w+|(?:the\\s+)?(?:\\w+\\s+)?${PLACE})\\s+(?:froze|stopped|stood still|seemed to stop|came to a\\s+(?:stop|halt|standstill))\\b`));
  const scenePhrase = nothingMoved || hushSilence
    || placePredicate || everythingStill || noSound
    || heldBreathScene || frozeScene;
  let sceneDowngraded = false;
  if (scenePhrase && scenePhrase.index != null) {
    const beforePhrase = text.slice(0, scenePhrase.index);
    const denied = !nothingMoved && !noSound
      && /\b(?:no|not|never|n't)\s+(?:\w+\s+)?$/.test(beforePhrase);
    const afterPhrase = text.slice(
      scenePhrase.index + scenePhrase[0].length);
    // Transitive freezing/stopping acts on its object, it does
    // not still the scene ("the market froze her savings").
    const transitive = scenePhrase === frozeScene
      && /^\s+(?:the|a|an|her|his|their|its|one)\b/.test(afterPhrase);
    if (!denied && !transitive) {
      // An excepted thing lives even with no verb of its own
      // ("everything was still except the river"); a temporal
      // except ("except for a moment") exempts nobody.
      const exceptMover = /\bexcept\s+(?:for\s+)?(?:the\s+|a\s+|an\s+|her\s+|his\s+|their\s+)?(?!moment\b|second\b|while\b|bit\b|in\b|on\b|at\b|during\b|when\b)[a-z]+/
        .test(afterPhrase);
      const exception = exceptMover
        || (!!nothingMoved && /\bbut\b/.test(afterPhrase))
        || /\b(?:except|but|yet|while|until|then)\b[^.]*\b(?:moved|stirred|ran|walked|rocked|fluttered|played|sang|cheered|flowed|blew|began|opened|arrived|rang|started|woke|came|returned)\b/
          .test(afterPhrase);
      if (exception) { out.subject = true; sceneDowngraded = true; }
      else return { subject: true, relation: true, scene: true };
    }
  }
  const kindWord = (kind: SubjectKind | null | undefined, w?: string) =>
    !!kind && !!w && (w === kind || w === `${kind}s` || w === `${kind}es`);
  // One owner freezing / holding their breath / coming to a
  // halt rests that owner, not the cast beside it. Transitive
  // freezing ("winter froze the pond", "the market froze her
  // savings") and a breath held to dive ("held his breath
  // and dove") enact their action, not stillness; denied
  // forms ("never held her breath") freeze nobody.
  const ownerPhrase = (rx: RegExp, skip?: (after: string) => boolean) => {
    const m = text.match(rx);
    if (!m || m.index == null) return;
    const beforeWords = text.slice(0, m.index).trim().split(/\s+/)
      .filter(Boolean);
    if (beforeWords.slice(-3)
      .some(b => /^(?:no|not|never)$/.test(b) || b.endsWith("n't"))) return;
    const afterText = text.slice(m.index + m[0].length);
    if (skip?.(afterText)) return;
    const boundary = beforeWords.findIndex(b =>
      /^(?:while|but|yet|however|past|beside|above|below|near|behind|as|when)$/.test(b));
    if (boundary !== -1
      && beforeWords.slice(boundary + 1)
        .some(b => kindWord(relationKind, b))) out.relation = true;
    else out.subject = true;
  };
  ownerPhrase(/\bheld\s+(?:her|his|their|its)\s+breath\b/,
    after => /^\s+and\s+(?:dove|dived|jumped|ran|swam|leapt|plunged|ducked|sank)\b/
      .test(after));
  ownerPhrase(/\bfroze\b/,
    after => /^\s+(?:the|a|an|her|his|their|its|one)\b/.test(after));
  ownerPhrase(/\bcame to a\s+(?:stop|halt|standstill)\b/);
  if (!presentMention(caption,
    /^(?:still|silent|silence|frozen|motionless|stopped|hushed|hush|stillness)$/))
    return out;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!/^(?:still|silent|silence|frozen|motionless|stopped|hushed|hush|stillness)$/.test(w)) continue;
    // Denied stillness is not stillness ("not still, it rocked").
    if (words.slice(Math.max(0, i - 3), i)
      .some(b => /^(?:no|not|never)$/.test(b) || b.endsWith("n't"))) continue;
    const before = words.slice(0, i);
    const after = words.slice(i + 1);
    // A bare opening silence broken by a named mover ("silence,
    // then drums began") rests the subject only; the mover
    // the line brings in lives.
    if (/^(?:silence|hush|stillness)$/.test(w) && i <= 2
      && /\b(?:then|but|yet|until)\b[^.]*\b(?:moved|stirred|ran|walked|rocked|fluttered|played|sang|cheered|flowed|blew|began|opened|arrived|rang|started|woke|came|returned)\b/
        .test(after.join(' '))) {
      out.subject = true;
      continue;
    }
    // Scene-wide: silence as the subject falling over a place,
    // everything/all still, a place/time itself silent/still.
    if (!sceneDowngraded && ((/^(?:silence|hush|stillness)$/.test(w) && i <= 2)
      || (/^(?:still|silent|motionless)$/.test(w)
        && /^(?:everything|all)$/.test(before[before.length - 1] ?? ''))
      || (/^(?:still|silent|hushed)$/.test(w)
        && PLACE_RX.test(after[0] ?? ''))
      || (/^(?:still|silent|hushed|motionless)$/.test(w)
        && PLACE_RX.test(before[before.length - 2] ?? '')
        && /^(?:was|is|were|are|remained|remains|fell|stood|sat|lay|grew|became|seemed)$/
          .test(before[before.length - 1] ?? '')))) {
      out.scene = true;
      continue;
    }
    // Adjective stillness owns the noun it modifies: "the
    // silent bell", "waves rocked the still boat".
    if (/^(?:still|silent|frozen|motionless|hushed)$/.test(w)
      && after[0] && !/^(?:while|and|but|as|when|in|on|at|over|beside|above|below|near|past|behind|before|after|with|without|for|to|from|into|through|across|under|against|between|among|around)$/.test(after[0])
      && !/^(?:was|is|were|are|sat|stood|remained|kept|lay|hung)$/.test(before[before.length - 1] ?? '')) {
      if (kindWord(subjectKind, after[0])) out.subject = true;
      else if (kindWord(relationKind, after[0])) out.relation = true;
      // A modified noun in a later phrase ("past the silent
      // bell") is not the subject; a modified noun opening
      // the line ("the frozen river…") is.
      else if (i <= 2) out.subject = true;
      continue;
    }
    // Predicate/verb stillness ("bus stopped", "boat sat
    // still") owns its clause subject. Before any boundary
    // (beside/while/and/past…) that subject is the scene
    // subject; after one, it is the companion only when the
    // companion kind is named as that clause's subject.
    const boundary = before.findIndex(b =>
      /^(?:while|but|yet|however|and|past|beside|above|below|near|behind|as|when)$/.test(b));
    if (boundary === -1 || boundary > i - 1) out.subject = true;
    else if (before.slice(boundary + 1).some(b => kindWord(relationKind, b)))
      out.relation = true;
    else if (before.slice(0, boundary).some(b => kindWord(subjectKind, b))
      && boundary >= i - 2) out.subject = true;
  }
  if (out.scene) { out.subject = true; out.relation = true; }
  return out;
}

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
  // Weight and intensity follow the line, not one cast per
  // mode (owner verdict 2026-12-24: motion same in every
  // scene). Probe: a light ball and a heavy stone bounced
  // with identical amplitude/speed/restitution, a great bell
  // and a gently swinging small lamp shared one pendulum, a
  // dry leaf fell at the same speed as a crashed iron gate,
  // trembling hands shook like a violent quake. Heavy things
  // fall fast and stay down, barely rebound, swing slow and
  // wide; light things drift down, rebound high, swing quick
  // and narrow. A neutral line shades by seed so neighbouring
  // same-mode scenes never share one tempo, while the same
  // line rebuilt keeps its cast.
  const asserted = (rx: RegExp) => {
    const m = caption.match(rx);
    if (!m || m.index == null) return false;
    return !/\b(?:no|not|never|n't)\b[^,;]*$/i.test(caption.slice(0, m.index));
  };
  const verb = firstAssertedWord(caption, PHYSICS_VERBS);
  // An explicit weight/intensity word outranks the thing's
  // usual nature: a small bell swings quick and narrow, a
  // great lamp slow and wide. Only with no explicit word
  // does the noun/verb default cast (bell/moon heavy, leaf/
  // ball light, crash heavy, tremble light).
  const explicitHeavy = asserted(/\b(?:heav\w*|great|huge|massive|violent\w*|loud\w*)\b/i);
  const explicitLight = asserted(/\b(?:light|small|tiny|gentl\w*|slow\w*|soft\w*)\b/i);
  const heavy = explicitHeavy
    || (!explicitLight && asserted(/\b(?:iron|stone|crash\w*|collaps\w*|plunge\w*|quake|thunder\w*|bell|moon)\b/i));
  const light = !heavy && (explicitLight
    || asserted(/\b(?:leaf|feather|paper|kite|ball|lamp|clock|satellite|hop\w*|trembl\w*)\b/i));
  // Per-mode response to weight: [amplitude, speed, damping
  // delta, restitution delta, angle] factors for heavy, then
  // light. Gravity heavy stays down (restitution near zero);
  // bounce light rebounds high; pendulum heavy is slow/wide,
  // light quick/narrow; oscillate heavy is a wide slow shake,
  // light a small quick tremble.
  const RESPONSE: Record<string, { heavy: number[]; light: number[] }> = {
    gravity: { heavy: [1.15, 1.35, 0.25, -0.22, 1], light: [0.7, 0.55, 0.1, -0.15, 1] },
    bounce: { heavy: [0.65, 0.9, 0.3, -0.32, 1], light: [1.15, 1.1, -0.1, 0.18, 1] },
    pendulum: { heavy: [1.15, 0.75, -0.05, 0, 1.25], light: [0.7, 1.25, 0.15, 0, 0.55] },
    orbit: { heavy: [1.2, 0.8, 0, 0, 1], light: [0.75, 1.3, 0, 0, 1] },
    oscillate: { heavy: [2.2, 0.75, -0.15, 0, 1], light: [0.6, 1.15, 0.2, 0, 1] },
    spring: { heavy: [1.35, 1.15, -0.05, 0.05, 1], light: [0.7, 0.85, 0.15, -0.05, 1] },
  };
  const mk = (p: PhysicsSettings, reason: string) => {
    const r = RESPONSE[p.mode];
    const f = heavy ? r.heavy : light ? r.light : null;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const shaped: PhysicsSettings = f ? {
      ...p,
      amplitude: +(p.amplitude * f[0]).toFixed(2),
      speed: +(p.speed * f[1]).toFixed(2),
      damping: +clamp(p.damping + f[2], 0.05, 1.2).toFixed(2),
      restitution: +clamp(p.restitution + f[3], 0.05, 0.85).toFixed(2),
      angle: +(p.angle * f[4]).toFixed(1),
    } : {
      ...p,
      amplitude: +(p.amplitude * seedFactor(caption, 101, 0.92, 1.08)).toFixed(2),
      speed: +(p.speed * seedFactor(caption, 103, 0.92, 1.08)).toFixed(2),
      angle: +(p.angle * seedFactor(caption, 107, 0.92, 1.08)).toFixed(1),
    };
    return { physics: normalizePhysics(shaped),
      reason: heavy ? `${reason}, heavy as the line says`
        : light ? `${reason}, light as the line says` : reason };
  };
  switch (verb) {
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
  // Intensity follows the line, not one cast per kind (owner
  // verdict 2026-12-24: motion same in every scene). Probe:
  // gentle rain, a violent storm, light snow, a blizzard and
  // thick fog all cast the identical count/speed/size — the
  // atmosphere moved the same whatever the line said. Heavy
  // words densify and quicken, light words thin and slow,
  // a neutral line shades by seed so neighbouring weather
  // scenes never share one tempo. Base counts sit under the
  // low-tier budget cap (50) the caller applies, so light
  // and heavy actually differ on screen instead of both
  // pinning at the cap.
  const asserted = (rx: RegExp) => {
    const m = caption.match(rx);
    if (!m || m.index == null) return false;
    return !/\b(?:no|not|never|n't)\b[^,;]*$/i.test(caption.slice(0, m.index));
  };
  const heavy = asserted(/\b(?:downpour|storm|blizzard|violent|heavy|thick|torrential|lash\w*|hammer\w*|pour\w*|burst\w*|dense|raging|fierce|hail\w*|erupt\w*|roar\w*)\b/i);
  const light = !heavy && asserted(/\b(?:gentle|gently|soft|softly|light|drizzle|fine|thin|slowly|quiet\w*|small|few|dust\w*|curl\w*|faint|dim)\b/i);
  const countF = heavy ? 1.25 : light ? 0.55 : seedFactor(caption, 73, 0.78, 0.92);
  const speedF = heavy ? 1.3 : light ? 0.72 : seedFactor(caption, 79, 0.92, 1.08);
  const sizeF = heavy ? 1.15 : light ? 0.85 : 1;
  const mk = (p: ParticleSettings, reason: string) => ({
    particles: normalizeParticles({ ...p,
      count: Math.max(8, Math.round(p.count * countF)),
      speed: +(p.speed * speedF).toFixed(2),
      size: +(p.size * sizeF).toFixed(2) }),
    reason: heavy ? `${reason}, heavy as the line says`
      : light ? `${reason}, light as the line says` : reason,
  });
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
  if (casts(/^(?:rain|raining|monsoon|downpour|storm|drizzle|shower|hail)$/, kind === 'rain'))
    return mk({ ...base, kind: 'rain', count: 56, speed: 1, size: 2.2, color: '#A8D8FF' }, 'rain the line names');
  if (casts(/^(?:snow|snowing|frost|fog|blizzard)$/, kind === 'winter'))
    return mk({ ...base, kind: 'snow', count: 56, speed: 0.7, size: 2.6, color: '#FFFFFF' }, 'snow/fog atmosphere');
  if (casts(/^(?:underwater|ocean|sea|bubbles?|dive|diver|submarine|snailfish|trench|abyss)$/,
    !!kind && ['sea', 'diver', 'submarine', 'snailfish', 'trench', 'everest', 'titanic', 'glowfish'].includes(kind)))
    return mk({ ...base, kind: 'bubbles', count: 42, speed: 0.55, size: 2.4, color: '#BFE9FF' }, 'rising bubbles in the underwater world');
  if (casts(/^(?:stars?|galaxy|universe|mars|planet)$/, kind === 'space' || kind === 'marsmap'))
    return mk({ ...base, kind: 'stars', count: 56, speed: 0.5, size: 1.8, color: '#FFFFFF' }, 'starfield');
  if (casts(/^(?:fire|flame|burn\w*|lava|erupt\w*|embers?)$/, kind === 'volcano'))
    return mk({ ...base, kind: 'embers', count: 52, speed: 0.8, size: 2.2, color: '#FFB35C' }, 'rising embers');
  if (casts(/^(?:smoke|pollution|exhaust)$/, kind === 'factory'))
    return mk({ ...base, kind: 'smoke', count: 34, speed: 0.6, size: 5, color: '#C9D4DE' }, 'drifting smoke');
  if (casts(/^(?:celebrat\w*|festival|fireworks?|sparks?|cheer\w*)$/, false))
    return mk({ ...base, kind: 'sparks', count: 52, speed: 0.9, size: 2.2 }, 'celebration sparks');
  if (casts(/^(?:pollen|garden|flowers?|spring|meadow)$/, false))
    return mk({ ...base, kind: 'pollen', count: 46, speed: 0.55, size: 2, color: '#FFE9A8' }, 'drifting pollen');
  if (casts(/^(?:data|network|digital|internet|signals?)$/, kind === 'technology'))
    return mk({ ...base, kind: 'data', count: 50, speed: 0.8, size: 1.8, color: '#8FE3FF' }, 'falling data');
  if (casts(/^(?:dust|ancient|library|attic|forgotten)$/, kind === 'library'))
    return mk({ ...base, kind: 'dust', count: 40, speed: 0.45, size: 1.7, color: '#F2E4C4' }, 'slow dust in still air');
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
  caption = '', nature: MotionNature = 'generic',
): MotionTracks {
  const pace = PACE[meaning.emotion];
  // The answering layer's own weight (owner 2026-12-24 21:41
  // IST, motion same every scene): probe of one caption with
  // the companion kind swapped — mountain (heavy), candle
  // (light), train (vehicle), village (built), people
  // (living) — gave a byte-identical tilt (-2.07deg at frac
  // 0.35, counter +1.04 at 0.554) for every kind, because the
  // companion kind never reached this cast. Weight is lag,
  // amplitude and settle time: heavy/built things answer
  // late, small and slow; light/paper things answer quickly
  // and a little larger; water/plant drift in between.
  // Generic (kind unknown) keeps the previous cast exactly.
  const weight: Record<MotionNature,
    { lag: number; amp: number; settle: number }> = {
    water: { lag: 1.15, amp: 0.85, settle: 1.15 },
    light: { lag: 0.7, amp: 1.12, settle: 0.8 },
    heavy: { lag: 1.4, amp: 0.5, settle: 1.35 },
    vehicle: { lag: 0.85, amp: 0.9, settle: 0.9 },
    living: { lag: 0.9, amp: 1.0, settle: 0.95 },
    plant: { lag: 1.2, amp: 0.8, settle: 1.2 },
    paper: { lag: 0.8, amp: 1.05, settle: 0.85 },
    rotating: { lag: 0.95, amp: 0.95, settle: 1.0 },
    machine: { lag: 0.9, amp: 0.85, settle: 0.9 },
    built: { lag: 1.3, amp: 0.6, settle: 1.25 },
    generic: { lag: 1, amp: 1, settle: 1 },
  };
  const w = weight[nature];
  // The answering shape follows the line, not one emotion
  // template (owner 2026-12-24 21:41 IST, motion same every
  // scene): probe of ten neutral composed lines gave a
  // byte-identical follow-through in every scene — tilt
  // +2.4deg at frac 0.475, counter -0.96 at 0.654, rest at
  // 0.921 — and grow/shrink/joy answers differed only by
  // their fixed emotion amplitude. Lag, amplitude, tilt
  // direction and settle timing now shade by caption hash
  // inside the same gentle caps, so neighbouring scenes
  // answer at their own weight and side while the same line
  // rebuilt answers identically. Meaning is untouched: grow
  // still grows, shrink still recedes, grief still rests.
  const lag = Math.min(0.16,
    0.07 * pace * w.lag * seedFactor(caption, 83, 0.75, 1.3));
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
  const baseAmp = (meaning.emotion === 'joy' ? 0.03
    : meaning.emotion === 'urgent' ? 0.022 : 0.016) * strength;
  // Weight scales the answer inside the emotion cap: a light
  // thing answers a little larger, never past the joy cap.
  const amp = Math.min(baseAmp,
    baseAmp * w.amp * seedFactor(caption, 89, 0.82, 1));
  const settle = Math.min(0.9,
    cue + 0.16 * pace * w.settle * seedFactor(caption, 97, 0.75, 1.3));
  const counter = Math.min(0.94,
    settle + 0.12 * pace * w.settle * seedFactor(caption, 103, 0.75, 1.3));
  const counterRatio = seedFactor(caption, 107, 0.25, 0.55);
  const tiltSign = motionSeedOf(caption, 113) % 2 ? -1 : 1;
  // Rest key follows weight too, not frac 0.92 for every
  // answering layer: heavy gathers late, light early.
  const rest = nature === 'generic' ? 0.92
    : Math.min(0.96, Math.max(settle + 0.05,
      0.92 * (0.85 + 0.15 * w.settle)));
  const tilt = (deg: number): MotionTracks => {
    const peak = tiltSign * Math.min(2.8,
      deg * strength * w.amp * seedFactor(caption, 109, 0.7, 1.15));
    return { rotation: [
      { at: 0, value: 0, easing: 'smooth' },
      { at: cue, value: +peak.toFixed(2), easing: 'smooth' },
      { at: settle, value: +(-peak * counterRatio).toFixed(2), easing: 'smooth' },
      { at: rest, value: 0, easing: 'ease-out' },
      { at: 1, value: 0, easing: 'smooth' },
    ] };
  };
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
          { at: settle, value: +(1 + amp * seedFactor(caption, 127, 0.2, 0.5)).toFixed(3), easing: 'smooth' },
          { at: 1, value: 1, easing: 'ease-out' },
        ] }
    : answer === 'shrink'
      ? { scale: [
          { at: 0, value: 1, easing: 'smooth' },
          { at: cue, value: +(1 - amp).toFixed(3), easing: 'smooth' },
          { at: settle, value: +(1 - amp * seedFactor(caption, 131, 0.45, 0.75)).toFixed(3), easing: 'smooth' },
          { at: 1, value: 1, easing: 'ease-out' },
        ] }
    : answer === 'turn'
      ? tilt(2.2)
    : meaning.emotion === 'joy' || meaning.emotion === 'urgent'
      ? { scale: [
          { at: 0, value: 1, easing: 'smooth' },
          { at: cue, value: +(1 + amp).toFixed(3), easing: 'smooth' },
          { at: settle, value: +(1 - amp * seedFactor(caption, 137, 0.15, 0.45)).toFixed(3), easing: 'smooth' },
          { at: counter, value: 1, easing: 'smooth' },
          { at: 1, value: 1, easing: 'smooth' },
        ],
        ...(meaning.emotion !== 'joy' ? {} : { rotation: [
          { at: 0, value: 0, easing: 'smooth' },
          { at: cue, value: +(amp * 18 * tiltSign).toFixed(2), easing: 'smooth' },
          { at: settle, value: +(-amp * 18 * tiltSign * counterRatio).toFixed(2), easing: 'smooth' },
          { at: rest, value: 0, easing: 'ease-out' },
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
        // Each side also answers at its own clause's weight:
        // a mountain side lags small and slow, a lamp side
        // answers quickly (see followThroughTracks weight).
        left: repairMotionSpikes(followThroughTracks(
          leftAt, meaning, 0.55, duration, leftDir ? leftClause : '',
          motionNatureOf(leftClause, null)), duration).tracks,
        right: repairMotionSpikes(followThroughTracks(
          cueFrac, meaning, 0.85, duration, rightDir ? rightClause : '',
          motionNatureOf(rightClause, null)), duration).tracks,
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
  // Lyric cast by what the line IS, inside the emotion family
  // (owner verdict 2026-12-24 21:41 IST, motion same every
  // scene): probe of a calm song gave float/serif/speed 0.91/
  // intensity 1 on EVERY line, layouts only alternating
  // romance/poetry; a joyful song gave impact poster/baseline
  // at identical tempo throughout. Emotion now sets the
  // family and tempo band; the thing the line names picks the
  // layout/animation inside it — a river line arcs and floats,
  // a letter line reads like a book page, a train line slides
  // like a ribbon, a candle line karaoke-lights word by word.
  // A generic line (nothing concrete named) takes a
  // line-seeded family member, stable on rebuild. Font stays
  // the emotion's identity; blur is never cast (owner verdict).
  type LyricPair = [LyricLayout, LyricAnimation];
  const nature = motionNatureOf(caption, null);
  const FAMILY: Record<string, Record<MotionNature, LyricPair>> = {
    calm: {
      water: ['arch', 'float'], light: ['underline', 'karaoke'],
      heavy: ['frame', 'dissolve'], vehicle: ['ribbon', 'slide'],
      living: ['romance', 'float'], plant: ['poetry', 'cascade'],
      paper: ['book', 'mask'], rotating: ['radial', 'rotate'],
      machine: ['asymmetric', 'slide'], built: ['frame', 'mask'],
      generic: ['romance', 'float'],
    },
    joy: {
      water: ['baseline', 'karaoke'], light: ['spectrum', 'impact'],
      heavy: ['poster', 'focus'], vehicle: ['marquee', 'slide'],
      living: ['poster', 'impact'], plant: ['cards', 'cascade'],
      paper: ['diagonal', 'rotate'], rotating: ['orbit', 'elastic'],
      machine: ['grid', 'elastic'], built: ['grid', 'cascade'],
      generic: ['poster', 'impact'],
    },
    sad: {
      water: ['poetry', 'cascade'], light: ['romance', 'float'],
      heavy: ['nostalgia', 'mask'], vehicle: ['book', 'mask'],
      living: ['romance', 'dissolve'], plant: ['poetry', 'dissolve'],
      paper: ['book', 'mask'], rotating: ['nostalgia', 'dissolve'],
      machine: ['book', 'cascade'], built: ['nostalgia', 'mask'],
      generic: ['nostalgia', 'mask'],
    },
    fear: {
      water: ['echo', 'echo'], light: ['mirror', 'echo'],
      heavy: ['frame', 'dissolve'], vehicle: ['asymmetric', 'slide'],
      living: ['echo', 'echo'], plant: ['frame', 'mask'],
      paper: ['side-note', 'typewriter'], rotating: ['radial', 'rotate'],
      machine: ['corner', 'split'], built: ['mirror', 'echo'],
      generic: ['echo', 'echo'],
    },
    urgent: {
      water: ['marquee', 'slide'], light: ['spectrum', 'impact'],
      heavy: ['poster', 'focus'], vehicle: ['diagonal', 'slide'],
      living: ['editorial', 'impact'], plant: ['grid', 'elastic'],
      paper: ['diagonal', 'rotate'], rotating: ['orbit', 'elastic'],
      machine: ['grid', 'impact'], built: ['headline', 'focus'],
      generic: ['editorial', 'impact'],
    },
    wonder: {
      water: ['arch', 'float'], light: ['spotlight', 'focus'],
      heavy: ['frame', 'dissolve'], vehicle: ['ribbon', 'slide'],
      living: ['romance', 'float'], plant: ['poetry', 'cascade'],
      paper: ['book', 'mask'], rotating: ['orbit', 'elastic'],
      machine: ['asymmetric', 'slide'], built: ['arch', 'cascade'],
      generic: ['arch', 'float'],
    },
    question: {
      water: ['headline', 'focus'], light: ['spotlight', 'focus'],
      heavy: ['frame', 'focus'], vehicle: ['asymmetric', 'slide'],
      living: ['headline', 'focus'], plant: ['poetry', 'cascade'],
      paper: ['side-note', 'typewriter'], rotating: ['radial', 'rotate'],
      machine: ['headline', 'slide'], built: ['asymmetric', 'focus'],
      generic: ['headline', 'focus'],
    },
  };
  let layout: LyricLayout, animation: LyricAnimation, font: LyricSettings['font'], why: string;
  let alternatives: LyricPair[] = [];
  const pickFrom = (pairs: LyricPair[]): LyricPair => {
    alternatives = pairs.filter((p, i) =>
      pairs.findIndex(q => q[0] === p[0]) === i);
    // Generic lines seed-pick only from the family's core
    // members — the extreme layouts (radial, corner…) are
    // earned by a named nature, never by hash alone.
    const pool = alternatives.slice(0, 5);
    return nature === 'generic'
      ? pool[motionSeedOf(caption, 97) % pool.length]
      : pairs[0];
  };
  if (words <= 3) {
    // Short line centre stage; light/turning things focus,
    // the rest land one word at a time.
    const pairs: LyricPair[] = nature === 'light' || nature === 'rotating'
      ? [['spotlight', 'focus'], ['centerpiece', 'replacement']]
      : [['centerpiece', 'replacement'], ['spotlight', 'focus']];
    [layout, animation] = pickFrom(pairs);
    font = 'sans'; why = 'short line lands centre stage';
  } else if (words >= 10) {
    // Long line never squeezed: columns, or split when the
    // line itself travels/works.
    const pairs: LyricPair[] =
      nature === 'vehicle' || nature === 'machine' || nature === 'rotating'
        ? [['split', 'split'], ['two-column', 'mask']]
        : [['two-column', 'mask'], ['split', 'split']];
    [layout, animation] = pickFrom(pairs);
    font = 'serif'; why = 'long line reads in columns, never squeezed';
  } else {
    const key = meaning.intent === 'question' ? 'question' : meaning.emotion;
    const family = FAMILY[key] ?? FAMILY.calm;
    const pairs = [family[nature],
      ...Object.values(family).filter(p => p !== family[nature])];
    [layout, animation] = pickFrom(pairs);
    font = meaning.emotion === 'joy' || meaning.emotion === 'urgent'
      || meaning.emotion === 'fear' ? 'sans' : 'serif';
    why = `${key} family, ${nature} line: ${layout}/${animation}`;
  }
  // Never the same layout two lines running (same-frame
  // failure): advance inside the same emotion family, keeping
  // that member's own animation, not a fixed alt map.
  if (layout === input.previousLayout && !userChose && alternatives.length > 1) {
    const next = alternatives.find(p => p[0] !== layout)!;
    [layout, animation] = next;
    why += '; layout varied from previous line';
  }
  // Tempo shaded per line inside the emotion band — identical
  // speed/intensity every line was its own metronome. Grief
  // and fear stay restrained whatever the shade.
  const intensityBase = meaning.emotion === 'joy' || meaning.emotion === 'urgent' ? 1.25
    : meaning.emotion === 'sad' || meaning.emotion === 'fear' ? 0.7 : 1;
  const settings = normalizeLyric({
    ...input.base,
    ...(userChose ? {} : { layout, animation, font }),
    speed: +((1 / pace) * seedFactor(caption, 83, 0.92, 1.08)).toFixed(2),
    intensity: +Math.min(
      meaning.emotion === 'sad' || meaning.emotion === 'fear' ? 0.8 : 1.4,
      intensityBase * seedFactor(caption, 89, 0.9, 1.1)).toFixed(2),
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
  /** Spoken line, for the per-line timing shade. */
  caption?: string;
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
  // Type timing shaded by line (probe 2026-12-24 late: every
  // calm 4s scene revealed type over the identical budget —
  // eyebrow exactly 0.467s, headline fade exactly 0.35s, scene
  // after scene, while the objects around the type already
  // moved at their own nature tempo). The shade sits INSIDE
  // the same land/hold/exit budget caps, so type still lands
  // on its word and holds readable; grief/fear stay exact.
  const heavyType = input.meaning.emotion === 'sad'
    || input.meaning.emotion === 'fear';
  const seedText = input.caption ?? input.hero;
  const desiredReveal = Math.min(1.05, Math.max(0.5,
    duration * 0.3 * Math.min(1.2, pace)))
    * (heavyType ? 1 : seedFactor(seedText, 61, 0.9, 1.1));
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
    Math.min(0.55, 0.42 * pace)
      * (heavyType ? 1 : seedFactor(seedText, 63, 0.88, 1.12)),
    eyebrowStartSec, duration, exitSec);
  // Element fade is the quick bed under TypeMotion, never a
  // second reveal: fitted to the same budget, done by land.
  const headlineFadeSec = Math.min(0.35, revealSec,
    fitEntranceDuration(0.35
      * (heavyType ? 1 : seedFactor(seedText, 67, 0.85, 1.1)),
      headlineStartSec, duration, exitSec));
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
  /** Spoken cue naming each companion, so its tempo hears its
   * own clause's intensity, not the subject clause's. */
  relationText?: string | null; tertiaryText?: string | null;
  /** Spoken cue naming the subject, so its arrival/leave and
   * earned loop hear its own clause, not a neighbour's. */
  subjectText?: string | null;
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
  const operations:SceneMotionPlan['operations']=[];
  // The subject's cast hears its own clause, strictly (see
  // subjectClauseCaption): probe 2026-12-25, children who
  // sank/rose/came back/headed north sat/rolled in the
  // neighbour clause cast the named boat's entrance, exit
  // and carrying move — it sank, rose, returned, sat and
  // rolled though its own clause only crossed. Speed and
  // distance already judged the clause; the verb, direction
  // and shape now do too. No subject text = whole line.
  const subjectClause = subjectClauseCaption(caption,
    input.subjectText);
  const ent = entranceFor(subjectClause, meaning, index, subjectKind);
  operations.push({owner:'pulsecut',capability: 'entrance/exit/loop + easing', reason: ent.reason });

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
    operations.push({owner:'pulsecut',capability: 'StoryMotion', reason: `${input.story.arc} arc read whole first; tension ${input.story.tension.toFixed(2)}, depth ${input.story.depthStart.toFixed(2)}→${input.story.depthEnd.toFixed(2)} scale travel and camera restraint` });
  if (input.voiceEnergy != null)
    operations.push({owner:'pulsecut',capability: 'Waveform voice timing', reason: `voice energy ${input.voiceEnergy} from waveform peaks scales motion amplitude; cue lands on the real voice` });
  // Direction is the verb: a journey travels sideways, a return
  // travels back, rising lifts, sinking descends. The world
  // moves the way the line says it moves — never a generic
  // drift pasted on every scene.
  // Travel direction follows the asserted verb too: a negated
  // crossing does not travel, a later clause's sinking does
  // not pull a rising subject down (assertedMotionVerb).
  const motionVerb = assertedMotionVerb(subjectClause);
  const arc = assertedArc(subjectClause);
  const oscillation = assertedOscillation(subjectClause);
  const posture = assertedPosture(subjectClause);
  const ground = assertedGroundTravel(subjectClause);
  const tremble = assertedTremble(subjectClause);
  const flow = assertedFlow(subjectClause);
  const gather = assertedGather(subjectClause);
  const resize = assertedResize(subjectClause);
  const hinge = assertedHinge(subjectClause);
  const fracture = assertedBreak(subjectClause);
  const level = assertedLevel(subjectClause);
  const settle = assertedSettle(subjectClause);
  const tension = assertedTension(subjectClause);
  const texture = assertedTexture(subjectClause);
  const light = assertedLight(subjectClause);
  const temperature = assertedTemperature(subjectClause);
  const moisture = assertedMoisture(subjectClause);
  const ageing = assertedAgeing(subjectClause);
  const flame = assertedFlame(subjectClause);
  const strength = assertedStrength(subjectClause);
  const cleanliness = assertedCleanliness(subjectClause);
  const charge = assertedCharge(subjectClause);
  const inflation = assertedInflation(subjectClause);
  const edge = assertedEdge(subjectClause);
  const solution = assertedSolution(subjectClause);
  const colour = assertedColour(subjectClause);
  const wakeSleep = assertedWakeSleep(subjectClause);
  const works = assertedWorks(subjectClause);
  const shape = assertedShape(subjectClause);
  const ferment = assertedFerment(subjectClause);
  const tidy = assertedTidy(subjectClause);
  const appear = assertedAppear(subjectClause);
  const vanish = assertedVanish(subjectClause);
  const support = assertedSupport(subjectClause);
  const lift = assertedLift(subjectClause);
  const sag = assertedSag(subjectClause);
  const crumple = assertedCrumple(subjectClause);
  const coil = assertedCoil(subjectClause);
  const merge = assertedMerge(subjectClause);
  const gradual = assertedGradual(subjectClause);
  const kitchen = assertedKitchen(subjectClause);
  const blast = assertedBlast(subjectClause);
  const sorting = assertedSorting(subjectClause);
  const rebuild = assertedRebuild(subjectClause);
  const trimming = assertedTrimming(subjectClause);
  const mixing = assertedMixing(subjectClause);
  const ordering = assertedOrdering(subjectClause);
  const magnitude = assertedMagnitude(subjectClause);
  const farm = assertedFarm(subjectClause);
  const craft = assertedCraft(subjectClause);
  // Leaving is a journey too: "the ferry departed" and "she
  // left home" entered and exited sideways on a track that
  // never moved (x stayed 0), while "the ferry arrived"
  // travelled — departure was the one journey with no travel.
  const journey = motionVerb === 'travel' || motionVerb === 'leave';
  // Returning must be asserted too: probe 2026-12-24 late,
  // "she never came back home", "tomorrow she will come back
  // home" and "he did not go back home" ALL travelled back
  // (-2.38) — the phrase scan never read the negation/future
  // around it. The back/homeward word goes through the same
  // asserted scope reading as every other motion verb.
  const returning = motionVerb === 'return'
    || (has(/\b(?:back home|came back|comes back|went back|homeward)\b/i, subjectClause)
      && firstAssertedWord(subjectClause, [['return', /^(?:back|homeward)$/]] as const) === 'return');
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
  // Stillness is scoped to its owner (see stillnessScope):
  // a stopped bus does not freeze the tea stall beside it.
  const stillness = stillnessScope(caption, subjectKind, input.relationKind);
  const heavyLine = meaning.emotion === 'sad' || meaning.emotion === 'fear';
  const living = !heavyLine && !stillness.subject;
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
  // Asserted vertical direction carries the travel instead
  // of the sideways journey drift: one carrying move, in
  // the direction the line asserts (see verticalDirection).
  const vertical = verticalDirection(subjectClause);
  // Distance is spoken too (see travelDistanceFactor): a
  // few steps barely moves, far across the country crosses
  // more frame, sank deep sinks further than sank a little.
  // It is the SUBJECT's spoken distance/speed, judged in
  // its own clause like its arrival/leave/loop: probe
  // 2026-12-25, a neutral boat crossing beside children who
  // "rushed" covered 47% of its strip by the cue and
  // breathed at 0.48, beside children who "strolled" 22%
  // and 0.36, and children walking "far across the country"
  // stretched the boat's own crossing to 3.21 while "a few
  // steps" shrank it to 1.31 — the neighbour clause cast
  // the subject's journey. A comma-fronted setting still
  // rides along; no subject text = whole line, established.
  const travelDist = travelDistanceFactor(subjectClause);
  // A flame going out is not a journey: "the candle
  // went out" earns no travel strip, so stillness
  // resting the flame track cannot leak the journey
  // track underneath it (see assertedFlame).
  const travelX = flame || inflation || wakeSleep || vanish || vertical ? 0
    : returning
    || (journey && horizontalDirection(subjectClause) === 'left')
    ? -drift * 1.7 * travelDist : journey ? drift * 1.7 * travelDist : 0;
  const descend = motionVerb === 'descent';
  const ascend = motionVerb === 'rise';
  const depthGain = input.story ? Math.max(0, input.story.depthEnd - input.story.depthStart) * 6 : 0;
  const travelY = flame || inflation || wakeSleep || vanish ? 0
    : vertical === 'down' ? 2.6 * travelDist + depthGain
    : vertical === 'up' ? -2.4 * travelDist
    : descend ? 2.6 * travelDist + depthGain : ascend ? -2.4 * travelDist : 0;
  // Move–hold–move: professional motion rests. A long scene
  // whose line is not itself travelling (no journey/descent/
  // ascent verb) settles after the cue and HOLDS still while
  // the eye reads, then gathers for the exit. Constant drift
  // through every second is forced animation; a held frame
  // with living layers (particles, relation, type) is not
  // dead. Travelling lines never hold — their verb is motion.
  const holds = duration >= 3 && cueFrac <= 0.55
    && !journey && !returning && !descend && !ascend && !vertical
    && !arc && !oscillation && !posture && !ground && !tremble
    && !flow && !gather && !resize && !hinge && !fracture
    && !level && !settle && !tension && !texture && !light
    && !temperature && !moisture && !ageing && !flame;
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
  // Speed is spoken timing (see travelSpeedFactor): running
  // covers most of the strip by the cue, strolling is still
  // on its way at the cut — same destination, different clock.
  const travelSpeed = travelSpeedFactor(subjectClause);
  const cueShare = Math.min(0.62, Math.max(0.14, 0.35 * travelSpeed));
  const lateShare = travelSpeed > 1 ? 0.94
    : travelSpeed < 1 ? 0.68 : 0.85;
  const midShare = Math.min(0.85, Math.max(0.32, 0.6 * travelSpeed));
  let tracks: MotionTracks = normalizeTracks({
    x: [
      { at: 0, value: 0, easing: 'smooth' },
      { at: cueFrac, value: travelX * cueShare, easing: 'smooth' },
      ...(holds ? [{ at: holdEnd, value: travelX * cueShare, easing: 'smooth' as const }] : []),
      { at: 0.92, value: travelX * lateShare, easing: 'ease-out' },
      { at: 1, value: travelX, easing: 'smooth' },
    ],
    y: [
      { at: 0, value: 0, easing: 'smooth' },
      { at: 0.5, value: travelY * midShare, easing: 'smooth' },
      { at: 1, value: travelY, easing: 'smooth' },
    ],
  });
  // Curved motion is one carrying move with a shaped path,
  // not a straight strip and not a bounce in place (see
  // assertedArc): around curves through and lands ahead,
  // circle curves out and back near its start, spin turns
  // on the spot, a spiral curves up/down, a turnaround
  // reverses, a leap crosses and lands, jump up/down land
  // where the particle says. Stillness rests it entirely;
  // grief/fear halve it. Amplitude seed-shaded so two arc
  // scenes are not one identical curve.
  if (arc && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * seedFactor(caption, 89, 0.92, 1.08);
    const dist = arc === 'around' || arc === 'leap-over'
      || arc === 'pass-under' || arc === 'pass-over'
      || arc === 'curve-through'
      ? travelDist : 1;
    const SHAPE: Record<ArcKind, { x: number[]; y: number[];
      r: number[] }> = {
      around: { x: [0, 0.9, 1.7, 2.2], y: [0, -0.9, -0.35, 0],
        r: [0, 2.2, 1.2, 0] },
      circle: { x: [0, 1.5, 0.7, 0.2], y: [0, -0.8, 0.35, 0],
        r: [0, 2.5, -1.5, 0] },
      spin: { x: [0, 0.45, -0.3, 0], y: [0, -0.5, 0, 0],
        r: [0, 5, -3, 0] },
      turnaround: { x: [0, 0.7, -0.7, -1.5],
        y: [0, -0.45, -0.2, 0], r: [0, 3.5, 1.5, 0] },
      'spiral-up': { x: [0, 0.9, -0.5, 0.3],
        y: [0, -0.8, -1.6, -2.3], r: [0, 2.5, -2, 0] },
      'spiral-down': { x: [0, 0.9, -0.5, 0.3],
        y: [0, 0.8, 1.7, 2.5], r: [0, 2.5, -2, 0] },
      'leap-over': { x: [0, 0.8, 1.7, 2.3],
        y: [0, -1.5, -0.7, 0], r: [0, -2, -1, 0] },
      'jump-up': { x: [0, 0, 0, 0], y: [0, -1.6, -0.5, 0],
        r: [0, -1.5, -0.5, 0] },
      'jump-down': { x: [0, 0.4, 0.8, 1.0],
        y: [0, -0.7, 0.7, 1.3], r: [0, -1.5, 1, 0] },
      // Passage: under dips below the branch/bridge and
      // lands level ahead; over lifts gently (climb/step,
      // not a leap) and lands on the other side; through/
      // between weaves an S, banking both ways.
      'pass-under': { x: [0, 0.8, 1.6, 2.2],
        y: [0, 0.75, 0.45, 0], r: [0, 1.5, 0.7, 0] },
      'pass-over': { x: [0, 0.7, 1.5, 2.2],
        y: [0, -1.1, -0.55, 0], r: [0, -1.2, -0.5, 0] },
      'curve-through': { x: [0, 0.8, 1.6, 2.3],
        y: [0, -0.65, 0.35, 0], r: [0, 2, -1.6, 0] },
    };
    const s = SHAPE[arc];
    // Hold through the entrance, curve from the cue: an arc
    // rotating during a rotate-in entrance stacks two gestures
    // and the de-stack rule rightly replaced the entrance.
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const peakAt = Math.max(holdAt + 0.18,
      Math.min(0.58, cueFrac + 0.22));
    const at = [0, holdAt, peakAt, 0.78, 1];
    const keys = (vals: number[], scale: number) =>
      [0, ...vals].map((value, i) => ({ at: at[i],
        value: +(value * scale * amp).toFixed(3),
        easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x, dist), y: keys(s.y, 1),
      rotation: keys(s.r, 1),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer arc',
      reason: `${arc} curves through the scene as one carrying move, landing where the line says` });
  }
  // A posture is one carrying move into a held pose (see
  // assertedPosture): settle sinks and stays seated, bend
  // tilts down and stays bent, lean shifts toward its
  // particle, peek slides out and partly back, reach
  // stretches and holds. It outranks the bare verb cast
  // (reached up is not a sideways journey); oscillation
  // below still outranks it ("leaned back and forth"
  // swings). Stillness rests it; grief/fear halve it.
  if (posture && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * seedFactor(caption, 149, 0.92, 1.08);
    const SHAPE: Record<PostureKind, { x: number[];
      y: number[]; r: number[] }> = {
      'settle-down': { x: [0, 0.1, 0.2, 0.25],
        y: [0, 0.7, 1.05, 1.15], r: [0, 0.5, 0.9, 1] },
      'bend-over': { x: [0, 0.35, 0.55, 0.6],
        y: [0, 0.55, 0.8, 0.85], r: [0, 2.6, 3.8, 4] },
      'lean-forward': { x: [0, 0.65, 0.95, 1],
        y: [0, 0.25, 0.4, 0.42], r: [0, 1.8, 2.6, 2.7] },
      'lean-back': { x: [0, -0.65, -0.95, -1],
        y: [0, -0.15, -0.25, -0.25], r: [0, -1.8, -2.6, -2.7] },
      'peek-out': { x: [0, 0.85, 1.05, 0.7],
        y: [0, 0.1, 0.15, 0.1], r: [0, 2.8, 3.4, 2.2] },
      'reach-up': { x: [0, 0.2, 0.35, 0.4],
        y: [0, -0.75, -1.05, -1.1], r: [0, -1.2, -1.8, -1.9] },
      'reach-out': { x: [0, 0.8, 1.1, 1.15],
        y: [0, -0.2, -0.35, -0.35], r: [0, 1.5, 2.2, 2.3] },
      'sit-up': { x: [0, 0.05, 0.1, 0.1],
        y: [0, -0.6, -0.85, -0.9], r: [0, -0.5, -0.8, -0.9] },
    };
    const s = SHAPE[posture];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const peakAt = Math.max(holdAt + 0.18,
      Math.min(0.58, cueFrac + 0.22));
    const at = [0, holdAt, peakAt, 0.78, 1];
    const keys = (vals: number[]) =>
      [0, ...vals].map((value, i) => ({ at: at[i],
        value: +(value * amp).toFixed(3),
        easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer posture',
      reason: `${posture} moves into its held pose as one carrying move, staying where the line puts it` });
  }
  // Ground travel is one carrying move with its own shape
  // (see assertedGroundTravel): a roll turns as it travels,
  // a chase covers ground fast and leaning, a follow trails
  // behind on a late clock, push/pull/drag move in effort
  // steps with a working tilt — not the one straight strip
  // every journey used to share. An arc/passage or posture
  // cast already shaped the scene and keeps it; oscillation
  // below still outranks it ("rolled back and forth"
  // swings). An asserted vertical slope keeps its
  // established pure-vertical cast (cart rolled down the
  // slope enters, travels and leaves down, x 0) — the roll
  // still turns on it. Stillness rests it; grief/fear
  // halve it; spoken distance scales the ground covered.
  if (ground && !arc && !posture && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * seedFactor(caption, 167, 0.92, 1.08);
    const SHAPE: Record<GroundKind, { x: number[];
      y: number[]; r: number[]; at: number[] }> = {
      roll: { x: [0, 0.7, 1.45, 2.05, 2.45],
        y: [0, -0.1, 0, -0.05, 0], r: [0, 3, 6, 8.5, 10],
        at: [0, 0.3, 0.55, 0.82, 1] },
      follow: { x: [0, 0.25, 0.8, 1.45, 1.9],
        y: [0, -0.15, 0, -0.1, 0], r: [0, 1, 1.5, 1.2, 1],
        at: [0, 0.38, 0.62, 0.86, 1] },
      chase: { x: [0, 0.9, 1.7, 2.35, 2.7],
        y: [0, -0.25, 0, -0.2, 0], r: [0, 2.5, 2, 2.5, 1.5],
        at: [0, 0.24, 0.45, 0.72, 1] },
      push: { x: [0, 0.3, 0.75, 1.25, 1.85],
        y: [0, 0.15, 0.1, 0.2, 0.15], r: [0, 2.2, -0.8, 1.8, 0.5],
        at: [0, 0.34, 0.56, 0.8, 1] },
      pull: { x: [0, 0.3, 0.7, 1.2, 1.8],
        y: [0, 0.1, 0.05, 0.15, 0.1], r: [0, -2.2, -0.6, -1.8, -0.5],
        at: [0, 0.34, 0.56, 0.8, 1] },
      drag: { x: [0, 0.2, 0.55, 0.95, 1.45],
        y: [0, 0.3, 0.35, 0.4, 0.4], r: [0, 1.2, 0.6, 1.4, 0.8],
        at: [0, 0.4, 0.64, 0.88, 1] },
    };
    const s = SHAPE[ground.kind];
    const vertY = ground.vert
      ? [0, 0.45, 0.9, 1.3, 1.55].map(v => v * ground.vert)
      : s.y;
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = s.at.map((v, i) => i === 1 ? holdAt : v);
    const keys = (vals: number[], scale: number) =>
      vals.map((value, i) => ({ at: at[i],
        value: +(value * scale * amp).toFixed(3),
        easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x, vertical ? 0 : ground.dir * travelDist),
      y: keys(vertY, 1),
      rotation: keys(s.r,
        ground.dir * (ground.kind === 'roll' && !ground.round
          ? 0.25 : 1)),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer ground travel',
      reason: `${ground.kind} travels the ground in its own shape as one carrying move, entrance track exit one direction` });
  }
  // In-place trembling is one carrying move where the
  // object stands (see assertedTremble): a small smooth
  // shudder/tilt/lift returning near its start, shaped by
  // kind — a rock tilts slow and wide, a tremble shudders
  // small and fast, a flutter lifts, a flicker breathes
  // in scale. Smooth keys only, never jitter: the hated
  // motion was wobble stacked on travel, and this neither
  // travels nor stacks — an arc/passage, posture or
  // ground cast already shaped the scene and keeps it,
  // and oscillation below still outranks it ("rocked
  // back and forth" swings). Stillness rests it entirely;
  // grief/fear halve it; the line's intensity widens or
  // narrows it (violently shook, gently rocked).
  if (tremble && !arc && !posture && !ground
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.3, 0.7)
      * seedFactor(caption, 181, 0.92, 1.08);
    const SHAPE: Record<TrembleKind, { x: number[];
      y: number[]; r: number[]; s?: number[] }> = {
      tremble: { x: [0, 0, 0.28, -0.28, 0.2, -0.12, 0],
        y: [0, 0, -0.08, 0.06, -0.05, 0, 0],
        r: [0, 0, 0.7, -0.7, 0.45, -0.25, 0] },
      rock: { x: [0, 0, 0.45, -0.45, 0.25, -0.1, 0],
        y: [0, 0, -0.18, 0.05, -0.1, 0, 0],
        r: [0, 0, 1.9, -1.9, 1.1, -0.5, 0] },
      flutter: { x: [0, 0, 0.3, -0.2, 0.22, -0.08, 0],
        y: [0, 0, -0.65, 0.3, -0.5, 0.15, 0],
        r: [0, 0, 2, -1.4, 1.6, -0.7, 0] },
      rustle: { x: [0, 0, 0.35, -0.3, 0.25, -0.12, 0],
        y: [0, 0, -0.15, 0.1, -0.08, 0, 0],
        r: [0, 0, 1.6, -1.3, 1.1, -0.5, 0] },
      shake: { x: [0, 0, 0.5, -0.5, 0.38, -0.2, 0],
        y: [0, 0, -0.12, 0.1, -0.08, 0, 0],
        r: [0, 0, 0.9, -0.9, 0.65, -0.3, 0] },
      flicker: { x: [0, 0, 0.12, -0.1, 0.08, -0.04, 0],
        y: [0, 0, -0.1, 0.06, -0.08, 0, 0],
        r: [0, 0, 0.6, -0.5, 0.4, -0.2, 0],
        s: [1, 1, 0.985, 1.015, 0.99, 1.008, 1] },
    };
    const s = SHAPE[tremble];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      ...(s.s ? { scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + (value - 1) * amp).toFixed(4),
        easing: 'smooth' as const })) } : {}),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer tremble',
      reason: `${tremble} moves in place as one carrying move, returning near its start, never travelling` });
  }
  // Liquid flow is one carrying move downward in its own
  // shape (see assertedFlow): a drip falls in repeated
  // small drops, a trickle sinks slow with a slight
  // wander, a leak sinks tilting, a spill spreads
  // sideways and widens as it sinks and stays spread, a
  // pour falls straight and further, an overflow rises
  // to the brim then spills down and widens. Liquid does
  // not return to its start and never travels sideways
  // as a journey. An arc/posture/ground/tremble cast
  // already shaped the scene and keeps it; oscillation
  // below still outranks it. Stillness rests it; grief/
  // fear halve it; the line's intensity widens or
  // narrows it (poured heavily, trickled slowly). Scale
  // stays inside the 4% auto cap (owner: too much zoom).
  if (flow && !arc && !posture && !ground && !tremble
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.3, 0.7)
      * seedFactor(caption, 191, 0.92, 1.08);
    const SHAPE: Record<FlowKind, { x: number[];
      y: number[]; r: number[]; s?: number[] }> = {
      // Drip/pour fall straight (x 0): the established
      // phrasal descent ("rain poured down") is pure
      // vertical through entrance, track and exit.
      drip: { x: [0, 0, 0, 0, 0, 0, 0],
        y: [0, 0, 0.4, 0.48, 0.85, 0.95, 1.25],
        r: [0, 0, 0.3, 0.2, 0.4, 0.3, 0.4] },
      trickle: { x: [0, 0, 0.18, 0.3, 0.42, 0.5, 0.58],
        y: [0, 0, 0.25, 0.5, 0.75, 0.95, 1.15],
        r: [0, 0, 0.4, 0.6, 0.8, 0.9, 1] },
      leak: { x: [0, 0, 0.12, 0.22, 0.32, 0.4, 0.46],
        y: [0, 0, 0.3, 0.55, 0.8, 1, 1.2],
        r: [0, 0, -0.8, -1.2, -1.6, -1.9, -2.1] },
      spill: { x: [0, 0, 0.35, 0.65, 0.9, 1.05, 1.15],
        y: [0, 0, 0.2, 0.4, 0.55, 0.65, 0.72],
        r: [0, 0, 0.6, 1, 1.3, 1.5, 1.6],
        s: [1, 1, 1.012, 1.022, 1.03, 1.035, 1.038] },
      pour: { x: [0, 0, 0, 0, 0, 0, 0],
        y: [0, 0, 0.7, 1.25, 1.75, 2.1, 2.4],
        r: [0, 0, 0.2, 0.3, 0.4, 0.45, 0.5] },
      overflow: { x: [0, 0, 0.15, 0.4, 0.65, 0.85, 0.98],
        y: [0, 0, -0.3, 0.05, 0.45, 0.7, 0.88],
        r: [0, 0, -0.4, 0.4, 1, 1.4, 1.6],
        s: [1, 1, 1.008, 1.02, 1.03, 1.036, 1.04] },
    };
    const s = SHAPE[flow];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      ...(s.s ? { scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.min(0.04, (value - 1) * amp)).toFixed(4),
        easing: 'smooth' as const })) } : {}),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer flow',
      reason: `${flow} flows downward as one carrying move in its own shape, never returning to its start` });
  }
  // Gathering/scattering is one carrying move inward or
  // outward (see assertedGather): a gathering starts
  // offset and wide and converges to centre, settling
  // gathered; a flock travels in with a lift and
  // settles; scattering spreads outward, widens and
  // stays spread; dispersing leaves outward. Scale
  // stays inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow cast already shaped the scene
  // and keeps it; oscillation below still outranks it.
  // Stillness rests it; grief/fear halve it; intensity
  // widens or narrows it.
  if (gather && !arc && !posture && !ground && !tremble
    && !flow && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.3, 0.7)
      * seedFactor(caption, 197, 0.92, 1.08);
    const SHAPE: Record<GatherKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      gather: { x: [-0.95, -0.8, -0.45, -0.18, -0.05, 0, 0],
        y: [0.25, 0.2, 0.12, 0.05, 0, 0, 0],
        r: [-1.2, -1, -0.6, -0.25, 0, 0, 0],
        s: [1.035, 1.03, 1.018, 1.008, 1.002, 1, 1] },
      flock: { x: [-0.7, -0.45, 0.15, 0.6, 0.85, 0.95, 1],
        y: [0.3, 0.1, -0.35, -0.2, 0.05, 0.12, 0.15],
        r: [-1, -0.5, 1.2, 0.8, 0.3, 0.15, 0.1],
        s: [1.02, 1.018, 1.01, 1.004, 1, 1, 1] },
      scatter: { x: [0, 0, 0.3, 0.6, 0.85, 1, 1.1],
        y: [0, 0, -0.25, -0.1, 0.12, 0.2, 0.25],
        r: [0, 0, 1.4, 2.2, 2.8, 3.1, 3.3],
        s: [1, 1, 1.012, 1.024, 1.033, 1.038, 1.04] },
      disperse: { x: [0, 0, 0.4, 0.8, 1.15, 1.4, 1.55],
        y: [0, 0, -0.15, 0, 0.15, 0.25, 0.3],
        r: [0, 0, 0.8, 1.4, 1.9, 2.2, 2.4],
        s: [1, 1, 1.008, 1.016, 1.022, 1.026, 1.028] },
    };
    const s = SHAPE[gather];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer gather',
      reason: `${gather} ${gather === 'scatter' || gather === 'disperse' ? 'spreads apart' : 'comes together'} as one carrying move in its own shape` });
  }
  // A size/shape change is one carrying move in place
  // (see assertedResize): widening spreads sideways and
  // stays wide, narrowing draws in, melting sinks and
  // spreads low, expanding grows and holds, lengthening
  // stretches along the ground, deepening sinks in,
  // evaporating rises and thins. It ends changed, never
  // returning to its start size. Scale stays inside the
  // 4% auto cap. An arc/posture/ground/tremble/flow/
  // gather cast already shaped the scene and keeps it;
  // oscillation below still outranks it. Stillness rests
  // it; grief/fear halve it; intensity widens/narrows it.
  if (resize && !arc && !posture && !ground && !tremble
    && !flow && !gather && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.3, 0.7)
      * seedFactor(caption, 211, 0.92, 1.08);
    const SHAPE: Record<ResizeKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      widen: { x: [0, 0, 0.35, 0.65, 0.85, 0.95, 1],
        y: [0, 0, 0.05, 0.08, 0.1, 0.1, 0.1],
        r: [0, 0, 0.4, 0.6, 0.7, 0.7, 0.7],
        s: [0.97, 0.975, 0.99, 1.01, 1.025, 1.035, 1.04] },
      narrow: { x: [0, 0, -0.15, -0.25, -0.3, -0.32, -0.32],
        y: [0, 0, 0.05, 0.08, 0.1, 0.1, 0.1],
        r: [0, 0, -0.4, -0.6, -0.7, -0.7, -0.7],
        s: [1.03, 1.025, 1.012, 0.995, 0.98, 0.97, 0.965] },
      melt: { x: [0, 0, 0.2, 0.45, 0.65, 0.78, 0.85],
        y: [0, 0, 0.35, 0.7, 0.95, 1.1, 1.18],
        r: [0, 0, 0.8, 1.4, 1.9, 2.2, 2.3],
        s: [1, 1, 1.01, 1.022, 1.032, 1.038, 1.04] },
      expand: { x: [0, 0, 0.1, 0.18, 0.24, 0.27, 0.28],
        y: [0, 0, -0.2, -0.38, -0.5, -0.56, -0.58],
        r: [0, 0, 0.3, 0.5, 0.6, 0.65, 0.65],
        s: [0.965, 0.97, 0.99, 1.012, 1.028, 1.037, 1.04] },
      lengthen: { x: [0, 0, 0.45, 0.9, 1.25, 1.45, 1.55],
        y: [0, 0, 0.08, 0.14, 0.18, 0.2, 0.2],
        r: [0, 0, 0.5, 0.8, 1, 1.1, 1.1],
        s: [0.98, 0.985, 1, 1.015, 1.028, 1.035, 1.038] },
      shorten: { x: [0, 0, -0.4, -0.8, -1.1, -1.3, -1.4],
        y: [0, 0, 0.05, 0.1, 0.14, 0.16, 0.17],
        r: [0, 0, -0.45, -0.75, -0.95, -1.05, -1.05],
        s: [1.032, 1.03, 1.016, 1.0, 0.985, 0.972, 0.965] },
      deepen: { x: [0, 0, 0.08, 0.14, 0.18, 0.2, 0.2],
        y: [0, 0, 0.4, 0.75, 1, 1.15, 1.22],
        r: [0, 0, -0.5, -0.9, -1.2, -1.4, -1.4],
        s: [1.01, 1.008, 1, 0.992, 0.985, 0.98, 0.978] },
      evaporate: { x: [0, 0, 0.15, 0.3, 0.42, 0.5, 0.55],
        y: [0, 0, -0.4, -0.8, -1.1, -1.3, -1.42],
        r: [0, 0, 0.6, 1.1, 1.5, 1.8, 1.9],
        s: [1.02, 1.015, 1, 0.985, 0.972, 0.964, 0.96] },
      condense: { x: [0.45, 0.45, 0.3, 0.15, 0.05, 0, -0.02],
        y: [-0.35, -0.35, -0.15, 0.08, 0.26, 0.37, 0.42],
        r: [1.4, 1.4, 0.9, 0.4, 0, -0.25, -0.4],
        s: [1.035, 1.033, 1.018, 1.0, 0.985, 0.973, 0.966] },
      shallow: { x: [-0.1, -0.1, 0.15, 0.4, 0.62, 0.76, 0.85],
        y: [-0.3, -0.3, -0.08, 0.16, 0.36, 0.48, 0.55],
        r: [-0.8, -0.8, -0.3, 0.2, 0.55, 0.78, 0.9],
        s: [1.02, 1.018, 1.008, 0.998, 0.988, 0.979, 0.972] },
    };
    const s = SHAPE[resize];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer resize',
      reason: `${resize} changes size in place as one carrying move, ending changed where it stands` });
  }
  // A hinge is one carrying move in place (see
  // assertedHinge): opening swings/spreads outward from
  // a tilted, narrower start and stays open, blooming
  // opens upward, closing/folding draws inward and
  // stays shut, healing draws together and settles.
  // It ends changed, never rotating back to its start.
  // Scale stays inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize cast already
  // shaped the scene and keeps it; oscillation below
  // still outranks it. Stillness rests it; grief/fear
  // halve it; intensity widens or narrows it.
  if (hinge && !arc && !posture && !ground && !tremble
    && !flow && !gather && !resize && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 223, 0.92, 1.08);
    const SHAPE: Record<HingeKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      // Start tilt stays inside the de-stack window:
      // the rotate-in entrance is the swing's first
      // beat, the track continues it — a bigger held
      // tilt read as stacked rotation and the entrance
      // was replaced with a slide-up.
      open: { x: [0, 0, 0.3, 0.58, 0.78, 0.88, 0.92],
        y: [0, 0, -0.06, -0.11, -0.14, -0.15, -0.15],
        r: [-1.45, -1.45, -0.95, -0.45, -0.15, -0.03, 0],
        s: [0.965, 0.968, 0.99, 1.012, 1.028, 1.036, 1.04] },
      bloom: { x: [0, 0, 0.12, 0.24, 0.33, 0.38, 0.4],
        y: [0, 0, -0.3, -0.55, -0.72, -0.8, -0.83],
        r: [-1.25, -1.25, -0.8, -0.35, -0.05, 0.08, 0.12],
        s: [0.96, 0.963, 0.985, 1.01, 1.028, 1.037, 1.04] },
      close: { x: [0.45, 0.45, 0.32, 0.18, 0.08, 0.02, 0],
        y: [0, 0, 0.08, 0.15, 0.2, 0.23, 0.24],
        r: [0, 0, 0.7, 1.3, 1.7, 1.9, 2],
        s: [1.03, 1.028, 1.015, 0.998, 0.98, 0.97, 0.965] },
      heal: { x: [0.55, 0.55, 0.42, 0.28, 0.15, 0.06, 0],
        y: [0.2, 0.2, 0.15, 0.1, 0.05, 0.02, 0],
        r: [1.3, 1.3, 0.95, 0.6, 0.3, 0.1, 0],
        s: [1.022, 1.02, 1.014, 1.008, 1.003, 1, 0.998] },
    };
    const s = SHAPE[hinge];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer hinge',
      reason: `${hinge} changes in place as one carrying move, ending ${hinge === 'open' || hinge === 'bloom' ? 'open' : hinge === 'close' ? 'shut' : 'mended'} where it stands` });
  }
  // Breaking is one carrying move in place (see
  // assertedBreak): a crack shifts and tilts and stays
  // cracked, a split separates sideways and stays apart,
  // a snap recoils then settles offset, a tear pulls
  // apart downward, a shatter falls outward and down, a
  // burst swells to the cap then collapses smaller. It
  // ends broken, never returning whole. Scale stays
  // inside the 4% auto cap. An arc/posture/ground/
  // tremble/flow/gather/resize/hinge cast already shaped
  // the scene and keeps it ("cracked open" is hinge's
  // swing); oscillation below still outranks it.
  // Stillness rests it; grief/fear halve it; intensity
  // widens or narrows it.
  if (fracture && !arc && !posture && !ground && !tremble
    && !flow && !gather && !resize && !hinge
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.3, 0.7)
      * seedFactor(caption, 227, 0.92, 1.08);
    const SHAPE: Record<BreakKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      crack: { x: [0, 0, 0.12, 0.24, 0.32, 0.36, 0.38],
        y: [0, 0, 0.06, 0.12, 0.16, 0.18, 0.19],
        r: [0, 0, 0.7, 1.2, 1.5, 1.65, 1.7],
        s: [1, 1, 0.998, 0.996, 0.995, 0.994, 0.994] },
      split: { x: [0, 0, 0.3, 0.6, 0.82, 0.94, 1],
        y: [0, 0, 0.04, 0.08, 0.11, 0.12, 0.13],
        r: [0, 0, 0.8, 1.5, 2, 2.3, 2.4],
        s: [0.98, 0.982, 0.995, 1.012, 1.026, 1.035, 1.04] },
      snap: { x: [0, 0, -0.18, 0.42, 0.55, 0.6, 0.62],
        y: [0, 0, -0.1, 0.18, 0.3, 0.36, 0.38],
        r: [0, 0, -1.4, 2.2, 2.8, 3, 3.1],
        s: [1, 1, 0.995, 0.99, 0.988, 0.987, 0.987] },
      tear: { x: [0, 0, 0.28, 0.55, 0.75, 0.86, 0.92],
        y: [0, 0, 0.18, 0.38, 0.55, 0.65, 0.7],
        r: [0, 0, 1, 1.9, 2.6, 3, 3.2],
        s: [0.985, 0.987, 1, 1.014, 1.026, 1.034, 1.038] },
      shatter: { x: [0, 0, 0.25, 0.5, 0.68, 0.78, 0.84],
        y: [0, 0, 0.3, 0.58, 0.8, 0.94, 1.02],
        r: [0, 0, 1.2, 2.3, 3.1, 3.6, 3.9],
        s: [1.01, 1.008, 0.998, 0.988, 0.98, 0.974, 0.97] },
      burst: { x: [0, 0, 0.18, 0.38, 0.52, 0.6, 0.64],
        y: [0, 0, -0.22, 0.12, 0.42, 0.6, 0.7],
        r: [0, 0, 0.8, 1.7, 2.4, 2.8, 3],
        s: [0.97, 0.975, 1.04, 1.01, 0.985, 0.97, 0.962] },
    };
    const s = SHAPE[fracture];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer break',
      reason: `${fracture} breaks in place as one carrying move, ending broken where it stands` });
  }
  // A level change is one carrying move in place (see
  // assertedLevel): filling rises and grows to the cap
  // and stays full, emptying sinks, tilts a little and
  // shrinks and stays empty, draining sinks further and
  // thins. It ends at its new level, never returning to
  // its start. Scale stays inside the 4% auto cap. An
  // arc/posture/ground/tremble/flow/gather/resize/hinge/
  // fracture cast already shaped the scene and keeps it
  // ("filled and overflowed" is flow's spill); oscillation
  // below still outranks it. Stillness rests it; grief/
  // fear halve it; intensity widens or narrows it.
  if (level && !arc && !posture && !ground && !tremble
    && !flow && !gather && !resize && !hinge && !fracture
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.3, 0.7)
      * seedFactor(caption, 229, 0.92, 1.08);
    const SHAPE: Record<LevelKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      fill: { x: [0, 0, 0.1, 0.18, 0.24, 0.27, 0.28],
        y: [0, 0, -0.18, -0.36, -0.48, -0.55, -0.58],
        r: [0, 0, 0.2, 0.4, 0.5, 0.6, 0.6],
        s: [0.962, 0.966, 0.988, 1.012, 1.028, 1.037, 1.04] },
      empty: { x: [0, 0, 0.16, 0.3, 0.4, 0.46, 0.48],
        y: [0, 0, 0.22, 0.45, 0.62, 0.72, 0.76],
        r: [0, 0, 0.5, 0.9, 1.2, 1.35, 1.4],
        s: [1.032, 1.028, 1.012, 0.992, 0.976, 0.966, 0.962] },
      drain: { x: [0, 0, 0.06, 0.11, 0.15, 0.17, 0.18],
        y: [0, 0, 0.35, 0.68, 0.92, 1.08, 1.16],
        r: [0, 0, -0.6, -1.1, -1.4, -1.6, -1.65],
        s: [1.025, 1.022, 1.008, 0.992, 0.98, 0.972, 0.968] },
    };
    const s = SHAPE[level];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer level',
      reason: `${level} changes level in place as one carrying move, ending ${level === 'fill' ? 'full' : 'low'} where it stands` });
  }
  // Settling/clearing is one carrying move in place (see
  // assertedSettle): settling sinks gently, compacts a
  // little and stays at rest, clearing drifts sideways,
  // lifts and thins and stays open. It ends changed,
  // never returning to its start. Scale stays inside the
  // 4% auto cap. An arc/posture/ground/tremble/flow/
  // gather/resize/hinge/fracture/level cast already
  // shaped the scene and keeps it; oscillation below
  // still outranks it. Stillness rests it; grief/fear
  // halve it; intensity widens or narrows it.
  if (settle && !arc && !posture && !ground && !tremble
    && !flow && !gather && !resize && !hinge && !fracture
    && !level && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 233, 0.92, 1.08);
    const SHAPE: Record<SettleKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      settle: { x: [0, 0, 0.05, 0.1, 0.14, 0.17, 0.18],
        y: [0, 0, 0.28, 0.52, 0.72, 0.85, 0.92],
        r: [0, 0, 0.25, 0.45, 0.62, 0.72, 0.78],
        s: [1.018, 1.016, 1.01, 1.002, 0.995, 0.99, 0.988] },
      clear: { x: [0, 0, 0.3, 0.55, 0.75, 0.88, 0.95],
        y: [0, 0, -0.22, -0.42, -0.58, -0.68, -0.74],
        r: [0, 0, 0.5, 0.95, 1.3, 1.5, 1.6],
        s: [1.03, 1.027, 1.014, 0.998, 0.982, 0.97, 0.964] },
    };
    const s = SHAPE[settle];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer settle',
      reason: `${settle} ${settle === 'settle' ? 'sinks to rest' : 'opens up'} in place as one carrying move, ending ${settle === 'settle' ? 'settled' : 'clear'} where it hangs` });
  }
  // A tension change is one carrying move in place
  // (see assertedTension): stretching elongates
  // sideways and stays stretched, tightening draws in
  // toward its anchor and stays tight, loosening
  // releases outward, sags and stays slack. It ends
  // changed, never returning to its start. Scale stays
  // inside the 4% auto cap. An arc/posture/ground/
  // tremble/flow/gather/resize/hinge/fracture/level/
  // settle cast already shaped the scene and keeps it;
  // oscillation below still outranks it ("stretched
  // back and forth" swings). Stillness rests it;
  // grief/fear halve it; intensity widens or narrows it.
  if (tension && !arc && !posture && !ground && !tremble
    && !flow && !gather && !resize && !hinge && !fracture
    && !level && !settle && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 239, 0.92, 1.08);
    const SHAPE: Record<TensionKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      stretch: { x: [0, 0, 0.45, 0.85, 1.15, 1.32, 1.4],
        y: [0, 0, -0.08, -0.14, -0.18, -0.2, -0.2],
        r: [0, 0, 0.5, 0.9, 1.2, 1.35, 1.4],
        s: [0.97, 0.972, 0.99, 1.012, 1.028, 1.036, 1.04] },
      tighten: { x: [0.5, 0.5, 0.38, 0.24, 0.12, 0.04, 0],
        y: [0, 0, -0.06, -0.1, -0.13, -0.14, -0.15],
        r: [-1.2, -1.2, -0.9, -0.55, -0.25, -0.08, 0],
        s: [1.03, 1.028, 1.015, 0.998, 0.98, 0.97, 0.965] },
      loosen: { x: [0, 0, 0.18, 0.35, 0.48, 0.55, 0.58],
        y: [0, 0, 0.18, 0.36, 0.5, 0.58, 0.62],
        r: [0, 0, 0.8, 1.5, 2, 2.3, 2.4],
        s: [0.975, 0.978, 0.992, 1.008, 1.02, 1.028, 1.032] },
    };
    const s = SHAPE[tension];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer tension',
      reason: `${tension} changes tension in place as one carrying move, ending ${tension === 'stretch' ? 'stretched' : tension === 'tighten' ? 'tight' : 'slack'} where it stands` });
  }
  // A consistency change is one carrying move in place
  // (see assertedTexture): hardening settles upright,
  // compacts and stays firm, softening sags, spreads
  // and stays soft, thickening rises, grows to the cap
  // and stays dense, thinning spreads sideways, sinks
  // and stays thin. It ends changed, never returning
  // to its start. Scale stays inside the 4% auto cap.
  // An arc/posture/ground/tremble/flow/gather/resize/
  // hinge/fracture/level/settle/tension cast already
  // shaped the scene and keeps it; oscillation below
  // still outranks it. Stillness rests it; grief/fear
  // halve it; intensity widens or narrows it.
  if (texture && !arc && !posture && !ground && !tremble
    && !flow && !gather && !resize && !hinge && !fracture
    && !level && !settle && !tension && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 241, 0.92, 1.08);
    const SHAPE: Record<TextureKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      harden: { x: [0.3, 0.3, 0.2, 0.11, 0.05, 0.01, 0],
        y: [0, 0, 0.1, 0.19, 0.26, 0.31, 0.34],
        r: [1.2, 1.2, 0.85, 0.5, 0.25, 0.08, 0],
        s: [1.02, 1.018, 1.01, 1.0, 0.992, 0.987, 0.985] },
      soften: { x: [0, 0, 0.16, 0.32, 0.45, 0.53, 0.57],
        y: [0, 0, 0.22, 0.44, 0.62, 0.74, 0.8],
        r: [0, 0, 0.6, 1.15, 1.6, 1.9, 2.05],
        s: [0.98, 0.982, 0.995, 1.012, 1.026, 1.034, 1.038] },
      thicken: { x: [0, 0, 0.05, 0.1, 0.14, 0.17, 0.18],
        y: [0, 0, -0.13, -0.26, -0.36, -0.43, -0.46],
        r: [0, 0, 0.15, 0.3, 0.4, 0.47, 0.5],
        s: [0.965, 0.968, 0.988, 1.012, 1.028, 1.037, 1.04] },
      thin: { x: [0, 0, 0.2, 0.4, 0.56, 0.66, 0.71],
        y: [0, 0, 0.15, 0.3, 0.43, 0.51, 0.55],
        r: [0, 0, -0.45, -0.85, -1.15, -1.32, -1.4],
        s: [1.03, 1.027, 1.014, 0.998, 0.982, 0.97, 0.965] },
    };
    const s = SHAPE[texture];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer texture',
      reason: `${texture} changes consistency in place as one carrying move, ending ${texture === 'harden' ? 'firm' : texture === 'soften' ? 'soft' : texture === 'thicken' ? 'dense' : 'thin'} where it stands` });
  }
  // A light change is one carrying move in place
  // (see assertedLight): brightening lifts, grows to
  // the cap and stays bright, darkening sinks,
  // compacts and stays dark, dimming settles lower,
  // shrinks and stays dim. It ends changed, never
  // returning to its start. Scale stays inside the
  // 4% auto cap. An arc/posture/ground/tremble/flow/
  // gather/resize/hinge/fracture/level/settle/
  // tension/texture cast already shaped the scene and
  // keeps it; oscillation below still outranks it.
  // Stillness rests it; grief/fear halve it;
  // intensity widens or narrows it.
  if (light && !arc && !posture && !ground && !tremble
    && !flow && !gather && !resize && !hinge && !fracture
    && !level && !settle && !tension && !texture
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 251, 0.92, 1.08);
    const SHAPE: Record<LightKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      brighten: { x: [0, 0, 0.08, 0.15, 0.2, 0.23, 0.24],
        y: [0, 0, -0.16, -0.3, -0.42, -0.5, -0.54],
        r: [0, 0, -0.3, -0.55, -0.75, -0.88, -0.95],
        s: [0.965, 0.968, 0.99, 1.014, 1.03, 1.037, 1.04] },
      darken: { x: [0, 0, 0.14, 0.26, 0.35, 0.4, 0.42],
        y: [0, 0, 0.2, 0.38, 0.52, 0.61, 0.65],
        r: [0, 0, 0.45, 0.85, 1.15, 1.32, 1.4],
        s: [1.03, 1.027, 1.012, 0.996, 0.98, 0.969, 0.963] },
      dim: { x: [0.2, 0.2, 0.13, 0.06, 0.02, 0, 0],
        y: [0, 0, 0.16, 0.31, 0.43, 0.5, 0.54],
        r: [0.9, 0.9, 0.62, 0.36, 0.16, 0.05, 0],
        s: [1.025, 1.022, 1.008, 0.993, 0.978, 0.967, 0.961] },
    };
    const s = SHAPE[light];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer light',
      reason: `${light} changes light in place as one carrying move, ending ${light === 'brighten' ? 'bright' : light === 'darken' ? 'dark' : 'dim'} where it stands` });
  }
  // A temperature change is one carrying move in place
  // (see assertedTemperature): warming lifts gently
  // and stays warm, heating lifts further, grows to
  // the cap and stays hot, boiling lifts most with a
  // bubbling tilt and stays at the boil, cooling
  // sinks, compacts and stays cool, chilling settles
  // lower, shrinks and stays chilled. It ends changed,
  // never returning to its start. Scale stays inside
  // the 4% auto cap. An arc/posture/ground/tremble/
  // flow/gather/resize/hinge/fracture/level/settle/
  // tension/texture/light cast already shaped the
  // scene and keeps it; oscillation below still
  // outranks it. Stillness rests it; grief/fear halve
  // it; intensity widens or narrows it.
  if (temperature && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 257, 0.92, 1.08);
    const SHAPE: Record<TemperatureKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      warm: { x: [0, 0, 0.06, 0.11, 0.15, 0.18, 0.19],
        y: [0, 0, -0.1, -0.19, -0.26, -0.31, -0.33],
        r: [0, 0, -0.2, -0.35, -0.5, -0.58, -0.62],
        s: [0.985, 0.987, 0.997, 1.01, 1.02, 1.026, 1.029] },
      heat: { x: [0, 0, 0.09, 0.17, 0.23, 0.27, 0.29],
        y: [0, 0, -0.17, -0.32, -0.44, -0.52, -0.56],
        r: [0, 0, -0.35, -0.65, -0.9, -1.05, -1.12],
        s: [0.962, 0.965, 0.988, 1.013, 1.03, 1.038, 1.04] },
      boil: { x: [0, 0, 0.05, -0.04, 0.06, 0.03, 0.05],
        y: [0, 0, -0.22, -0.4, -0.54, -0.63, -0.67],
        r: [0, 0, 0.7, -0.55, 0.45, -0.2, 0.1],
        s: [0.958, 0.96, 0.985, 1.015, 1.034, 1.04, 1.036] },
      cool: { x: [0.16, 0.16, 0.11, 0.06, 0.02, 0, 0],
        y: [0, 0, 0.14, 0.27, 0.38, 0.45, 0.48],
        r: [0.7, 0.7, 0.48, 0.27, 0.11, 0.03, 0],
        s: [1.02, 1.018, 1.006, 0.993, 0.981, 0.974, 0.971] },
      chill: { x: [0.24, 0.24, 0.17, 0.1, 0.04, 0.01, 0],
        y: [0, 0, 0.18, 0.34, 0.47, 0.55, 0.59],
        r: [1.05, 1.05, 0.74, 0.44, 0.19, 0.05, 0],
        s: [1.03, 1.027, 1.011, 0.994, 0.978, 0.967, 0.962] },
    };
    const s = SHAPE[temperature];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer temperature',
      reason: `${temperature} changes temperature in place as one carrying move, ending ${temperature === 'warm' ? 'warm' : temperature === 'heat' ? 'hot' : temperature === 'boil' ? 'at the boil' : temperature === 'cool' ? 'cool' : 'chilled'} where it stands` });
  }
  // A moisture change is one carrying move in place
  // (see assertedMoisture): drying lifts as it
  // lightens, shrinks and stays dry, wetting sinks,
  // spreads and stays wet, dampening/moistening sink
  // less and stay damp/moist, soaking sinks most,
  // spreads widest, grows to the cap and stays
  // soaked. It ends changed, never returning to its
  // start. Scale stays inside the 4% auto cap. An
  // arc/posture/ground/tremble/flow/gather/resize/
  // hinge/fracture/level/settle/tension/texture/
  // light/temperature cast already shaped the scene
  // and keeps it; oscillation below still outranks
  // it. Stillness rests it; grief/fear halve it;
  // intensity widens or narrows it.
  if (moisture && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 263, 0.92, 1.08);
    const SHAPE: Record<MoistureKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      dry: { x: [0, 0, 0.1, 0.18, 0.24, 0.28, 0.3],
        y: [0, 0, -0.14, -0.26, -0.36, -0.42, -0.45],
        r: [0, 0, 0.35, 0.65, 0.9, 1.05, 1.12],
        s: [1.028, 1.025, 1.01, 0.995, 0.98, 0.969, 0.964] },
      wet: { x: [0, 0, 0.12, 0.22, 0.3, 0.35, 0.37],
        y: [0, 0, 0.17, 0.32, 0.44, 0.51, 0.54],
        r: [0, 0, -0.4, -0.75, -1.05, -1.22, -1.3],
        s: [0.97, 0.972, 0.987, 1.005, 1.02, 1.03, 1.034] },
      dampen: { x: [0, 0, 0.06, 0.11, 0.15, 0.18, 0.19],
        y: [0, 0, 0.11, 0.2, 0.28, 0.33, 0.35],
        r: [0, 0, -0.2, -0.38, -0.53, -0.62, -0.66],
        s: [0.985, 0.986, 0.995, 1.006, 1.015, 1.021, 1.024] },
      moisten: { x: [0, 0, 0.04, 0.08, 0.11, 0.13, 0.14],
        y: [0, 0, 0.08, 0.15, 0.2, 0.24, 0.26],
        r: [0, 0, 0.15, 0.28, 0.4, 0.47, 0.5],
        s: [0.99, 0.991, 0.997, 1.005, 1.012, 1.016, 1.018] },
      soak: { x: [0, 0, 0.16, 0.3, 0.41, 0.48, 0.51],
        y: [0, 0, 0.22, 0.41, 0.56, 0.65, 0.69],
        r: [0, 0, -0.55, -1.0, -1.4, -1.63, -1.74],
        s: [0.96, 0.962, 0.982, 1.008, 1.028, 1.037, 1.04] },
    };
    const s = SHAPE[moisture];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer moisture',
      reason: `${moisture} changes moisture in place as one carrying move, ending ${moisture === 'dry' ? 'dry' : moisture === 'wet' ? 'wet' : moisture === 'dampen' ? 'damp' : moisture === 'moisten' ? 'moist' : 'soaked'} where it stands` });
  }
  // An ageing change is one carrying move in place
  // (see assertedAgeing): ripening lifts, grows to
  // the cap and stays ripe, wilting droops, tilts
  // and stays wilted, decaying sinks, shrinks and
  // stays decayed, ageing settles lower, compacts
  // and stays aged, reddening lifts and grows
  // slightly, paling sinks and shrinks. It ends
  // changed, never returning to its start. Scale
  // stays inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/light/
  // temperature/moisture cast already shaped the
  // scene and keeps it; oscillation below still
  // outranks it. Stillness rests it; grief/fear
  // halve it; intensity widens or narrows it.
  if (ageing && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 271, 0.92, 1.08);
    const SHAPE: Record<AgeingKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      ripen: { x: [0, 0, 0.07, 0.13, 0.18, 0.21, 0.22],
        y: [0, 0, -0.13, -0.24, -0.33, -0.39, -0.41],
        r: [0, 0, -0.25, -0.45, -0.62, -0.72, -0.76],
        s: [0.966, 0.969, 0.99, 1.014, 1.03, 1.037, 1.04] },
      wilt: { x: [0, 0, 0.13, 0.24, 0.33, 0.38, 0.4],
        y: [0, 0, 0.18, 0.34, 0.47, 0.55, 0.58],
        r: [0, 0, 0.65, 1.2, 1.65, 1.92, 2.02],
        s: [1.026, 1.023, 1.008, 0.992, 0.978, 0.969, 0.965] },
      decay: { x: [0, 0, 0.16, 0.3, 0.41, 0.48, 0.5],
        y: [0, 0, 0.21, 0.39, 0.54, 0.63, 0.66],
        r: [0, 0, -0.5, -0.92, -1.27, -1.48, -1.55],
        s: [1.03, 1.027, 1.011, 0.994, 0.978, 0.967, 0.962] },
      age: { x: [0.18, 0.18, 0.12, 0.07, 0.03, 0.01, 0],
        y: [0, 0, 0.13, 0.25, 0.34, 0.4, 0.43],
        r: [0.8, 0.8, 0.55, 0.31, 0.13, 0.04, 0],
        s: [1.02, 1.018, 1.007, 0.994, 0.982, 0.975, 0.972] },
      redden: { x: [0, 0, 0.05, 0.09, 0.13, 0.15, 0.16],
        y: [0, 0, -0.09, -0.17, -0.23, -0.27, -0.29],
        r: [0, 0, -0.18, -0.33, -0.45, -0.53, -0.56],
        s: [0.982, 0.984, 0.995, 1.008, 1.018, 1.024, 1.027] },
      pale: { x: [0.14, 0.14, 0.09, 0.05, 0.02, 0, 0],
        y: [0, 0, 0.12, 0.22, 0.31, 0.36, 0.38],
        r: [0.62, 0.62, 0.42, 0.24, 0.1, 0.02, 0],
        s: [1.018, 1.016, 1.005, 0.994, 0.984, 0.978, 0.975] },
    };
    const s = SHAPE[ageing];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer ageing',
      reason: `${ageing} changes with age in place as one carrying move, ending ${ageing === 'ripen' ? 'ripe' : ageing === 'wilt' ? 'wilted' : ageing === 'decay' ? 'decayed' : ageing === 'age' ? 'aged' : ageing === 'redden' ? 'reddened' : 'pale'} where it stands` });
  }
  // A flame change is one carrying move in place
  // (see assertedFlame): igniting lifts, leans and
  // grows to the cap and stays lit, extinguishing
  // bends, sinks, shrinks and stays out, dying down
  // sinks further and slower and stays dead. It ends
  // changed, never returning to its start and never
  // travelling. Scale stays inside the 4% auto cap.
  // An arc/posture/ground/tremble/flow/gather/resize/
  // hinge/fracture/level/settle/tension/texture/light/
  // temperature/moisture/ageing cast already shaped
  // the scene and keeps it; oscillation below still
  // outranks it. Stillness rests it; grief/fear halve
  // it; intensity widens or narrows it.
  if (flame && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 277, 0.92, 1.08);
    const SHAPE: Record<FlameKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      ignite: { x: [0, 0, 0.06, 0.11, 0.15, 0.18, 0.19],
        y: [0, 0, -0.17, -0.31, -0.43, -0.5, -0.53],
        r: [0, 0, -0.4, -0.74, -1.02, -1.19, -1.25],
        s: [0.962, 0.965, 0.988, 1.012, 1.029, 1.037, 1.04] },
      extinguish: { x: [0, 0, 0.14, 0.25, 0.34, 0.4, 0.42],
        y: [0, 0, 0.17, 0.32, 0.44, 0.52, 0.55],
        r: [0, 0, 0.55, 1.02, 1.4, 1.63, 1.72],
        s: [1.03, 1.027, 1.01, 0.992, 0.977, 0.967, 0.962] },
      die: { x: [0.16, 0.16, 0.12, 0.08, 0.04, 0.01, 0],
        y: [0, 0, 0.15, 0.3, 0.45, 0.58, 0.64],
        r: [0.7, 0.7, 0.52, 0.34, 0.18, 0.05, 0],
        s: [1.026, 1.024, 1.01, 0.992, 0.975, 0.962, 0.956] },
    };
    const s = SHAPE[flame];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer flame',
      reason: `${flame} changes flame in place as one carrying move, ending ${flame === 'ignite' ? 'lit' : flame === 'extinguish' ? 'out' : 'dead'} where it stands` });
  }
  // A strength change is one carrying move in place
  // (see assertedStrength): strengthening lifts,
  // straightens and grows toward the cap and stays
  // strong, fortifying spreads wider, settles onto its
  // base and stays fortified, reinforcing straightens
  // from a lean and stays reinforced, weakening sags,
  // tilts, shrinks and stays weak. It ends changed,
  // never returning to its start. Scale stays inside
  // the 4% auto cap. An arc/posture/ground/tremble/
  // flow/gather/resize/hinge/fracture/level/settle/
  // tension/texture/light/temperature/moisture/ageing/
  // flame cast already shaped the scene and keeps it;
  // oscillation below still outranks it. Stillness
  // rests it; grief/fear halve it; intensity widens
  // or narrows it.
  if (strength && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 283, 0.92, 1.08);
    const SHAPE: Record<StrengthKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      strengthen: { x: [0, 0, 0.05, 0.09, 0.12, 0.14, 0.15],
        y: [0, 0, -0.12, -0.22, -0.3, -0.35, -0.37],
        r: [-0.9, -0.9, -0.62, -0.38, -0.18, -0.05, 0],
        s: [0.97, 0.972, 0.99, 1.01, 1.025, 1.033, 1.037] },
      fortify: { x: [0, 0, 0.14, 0.26, 0.36, 0.42, 0.45],
        y: [0, 0, 0.07, 0.13, 0.18, 0.21, 0.22],
        r: [0, 0, -0.3, -0.55, -0.76, -0.89, -0.94],
        s: [0.966, 0.969, 0.99, 1.014, 1.03, 1.037, 1.04] },
      reinforce: { x: [0.2, 0.2, 0.14, 0.09, 0.04, 0.01, 0],
        y: [0, 0, -0.08, -0.15, -0.2, -0.24, -0.25],
        r: [1.6, 1.6, 1.1, 0.62, 0.28, 0.07, 0],
        s: [0.978, 0.98, 0.994, 1.008, 1.018, 1.024, 1.027] },
      weaken: { x: [0, 0, 0.13, 0.24, 0.33, 0.38, 0.4],
        y: [0, 0, 0.18, 0.34, 0.47, 0.55, 0.58],
        r: [0, 0, 0.7, 1.3, 1.78, 2.08, 2.18],
        s: [1.028, 1.025, 1.01, 0.994, 0.98, 0.97, 0.966] },
    };
    const s = SHAPE[strength];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer strength',
      reason: `${strength} changes strength in place as one carrying move, ending ${strength === 'weaken' ? 'weak' : 'strong'} where it stands` });
  }
  // A cleanliness change is one carrying move in
  // place (see assertedCleanliness): cleaning sweeps
  // across, lifts and stays clean, washing rocks side
  // to side as it lifts and stays washed, polishing
  // turns toward the light, grows toward the cap and
  // stays polished, dirtying sinks, tilts and spreads
  // and stays dirty, staining spreads wider, sinks
  // and stays stained. It ends changed, never
  // returning to its start. Scale stays inside the
  // 4% auto cap. An arc/posture/ground/tremble/flow/
  // gather/resize/hinge/fracture/level/settle/
  // tension/texture/light/temperature/moisture/
  // ageing/flame/strength cast already shaped the
  // scene and keeps it; oscillation below still
  // outranks it. Stillness rests it; grief/fear
  // halve it; intensity widens or narrows it.
  if (cleanliness && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 293, 0.92, 1.08);
    const SHAPE: Record<CleanlinessKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      clean: { x: [-0.3, -0.3, 0.18, -0.1, 0.06, 0.02, 0],
        y: [0, 0, -0.14, -0.26, -0.36, -0.41, -0.43],
        r: [1.1, 1.1, 0.7, 0.4, 0.16, 0.04, 0],
        s: [0.968, 0.97, 0.99, 1.01, 1.025, 1.032, 1.035] },
      wash: { x: [0, 0, 0.42, -0.34, 0.18, -0.06, 0],
        y: [0, 0, -0.1, -0.18, -0.25, -0.29, -0.31],
        r: [0, 0, 1.3, -1.1, 0.6, -0.2, 0],
        s: [0.972, 0.974, 0.992, 1.008, 1.02, 1.027, 1.03] },
      polish: { x: [0, 0, 0.22, 0.1, -0.08, -0.03, 0],
        y: [0, 0, -0.16, -0.28, -0.38, -0.44, -0.47],
        r: [-1.5, -1.5, -0.9, -0.5, -0.2, -0.05, 0],
        s: [0.964, 0.966, 0.988, 1.012, 1.03, 1.038, 1.04] },
      dirty: { x: [0, 0, 0.14, 0.24, 0.33, 0.38, 0.4],
        y: [0, 0, 0.17, 0.32, 0.44, 0.51, 0.54],
        r: [0, 0, 0.6, 1.1, 1.5, 1.7, 1.8],
        s: [0.978, 0.98, 0.994, 1.01, 1.022, 1.03, 1.033] },
      stain: { x: [0, 0, 0.2, 0.36, 0.48, 0.54, 0.56],
        y: [0, 0, 0.12, 0.22, 0.31, 0.36, 0.38],
        r: [0, 0, -0.4, -0.7, -0.95, -1.08, -1.14],
        s: [0.966, 0.968, 0.99, 1.014, 1.03, 1.038, 1.04] },
    };
    const s = SHAPE[cleanliness];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer cleanliness',
      reason: `${cleanliness} changes cleanliness in place as one carrying move, ending ${cleanliness === 'dirty' ? 'dirty' : cleanliness === 'stain' ? 'stained' : 'clean'} where it stands` });
  }
  // A charge change is one carrying move in place
  // (see assertedCharge): charging lifts, straightens
  // and grows toward the cap and stays charged,
  // recharging recovers from a sunk, shrunken start
  // and stays recharged, discharging sinks, tilts,
  // shrinks and stays empty. It ends changed, never
  // returning to its start. Scale stays inside the 4%
  // auto cap. An arc/posture/ground/tremble/flow/
  // gather/resize/hinge/fracture/level/settle/tension/
  // texture/light/temperature/moisture/ageing/flame/
  // strength/cleanliness cast already shaped the scene
  // and keeps it; oscillation below still outranks it.
  // Stillness rests it; grief/fear halve it; intensity
  // widens or narrows it.
  if (charge && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 307, 0.92, 1.08);
    const SHAPE: Record<ChargeKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      charge: { x: [0, 0, 0.05, 0.08, 0.11, 0.12, 0.13],
        y: [0, 0, -0.16, -0.29, -0.4, -0.46, -0.49],
        r: [-1.1, -1.1, -0.74, -0.42, -0.18, -0.05, 0],
        s: [0.966, 0.968, 0.99, 1.012, 1.03, 1.038, 1.04] },
      recharge: { x: [-0.2, -0.2, -0.08, 0, 0.05, 0.07, 0.08],
        y: [0.34, 0.34, 0.16, 0, -0.16, -0.26, -0.3],
        r: [1.4, 1.4, 0.92, 0.48, 0.18, 0.04, 0],
        s: [0.958, 0.96, 0.982, 1.002, 1.02, 1.029, 1.033] },
      discharge: { x: [0, 0, 0.14, 0.25, 0.33, 0.37, 0.39],
        y: [0, 0, 0.19, 0.35, 0.48, 0.56, 0.6],
        r: [0, 0, 0.72, 1.32, 1.8, 2.06, 2.16],
        s: [1.032, 1.029, 1.012, 0.994, 0.978, 0.967, 0.961] },
    };
    const s = SHAPE[charge];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer charge',
      reason: `${charge} changes charge in place as one carrying move, ending ${charge === 'discharge' ? 'empty' : 'charged'} where it stands` });
  }

  // An inflation change is one carrying move in
  // place (see assertedInflation): inflating lifts
  // and grows toward the cap and stays full,
  // deflating sinks, tilts, shrinks and stays soft,
  // going flat sinks further, tilts more and stays
  // flat. It ends changed, never returning to its
  // start. Scale stays inside the 4% auto cap. An
  // arc/posture/ground/tremble/flow/gather/resize/
  // hinge/fracture/level/settle/tension/texture/
  // light/temperature/moisture/ageing/flame/
  // strength/cleanliness/charge cast already shaped
  // the scene and keeps it; oscillation below still
  // outranks it. Stillness rests it; grief/fear
  // halve it; intensity widens or narrows it.
  if (inflation && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 311, 0.92, 1.08);
    const SHAPE: Record<InflationKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      inflate: { x: [0, 0, 0.04, 0.07, 0.1, 0.11, 0.12],
        y: [0.18, 0.18, -0.05, -0.26, -0.42, -0.5, -0.54],
        r: [1.2, 1.2, 0.8, 0.42, 0.16, 0.04, 0],
        s: [0.96, 0.962, 0.986, 1.01, 1.03, 1.038, 1.04] },
      deflate: { x: [0, 0, 0.12, 0.22, 0.3, 0.34, 0.36],
        y: [0, 0, 0.18, 0.34, 0.46, 0.53, 0.56],
        r: [0, 0, 0.66, 1.22, 1.66, 1.9, 2.0],
        s: [1.034, 1.031, 1.014, 0.996, 0.98, 0.969, 0.963] },
      flat: { x: [0, 0, 0.16, 0.3, 0.42, 0.48, 0.51],
        y: [0, 0, 0.24, 0.45, 0.61, 0.7, 0.74],
        r: [0, 0, 0.9, 1.68, 2.3, 2.64, 2.78],
        s: [1.03, 1.027, 1.008, 0.988, 0.97, 0.959, 0.953] },
    };
    const s = SHAPE[inflation];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer inflation',
      reason: `${inflation} changes inflation in place as one carrying move, ending ${inflation === 'inflate' ? 'full' : inflation === 'flat' ? 'flat' : 'soft'} where it stands` });
  }

  // An edge change is one carrying move in place
  // (see assertedEdge): sharpening draws along the
  // edge, lifts, straightens and stays keen, honing
  // makes a smaller, finer pass and stays honed,
  // dulling sinks, tilts and stays dull, blunting
  // sinks further, spreads and stays blunt. It ends
  // changed, never returning to its start. Scale
  // stays inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/light/
  // temperature/moisture/ageing/flame/strength/
  // cleanliness/charge/inflation cast already shaped
  // the scene and keeps it; oscillation below still
  // outranks it. Stillness rests it; grief/fear
  // halve it; intensity widens or narrows it.
  if (edge && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 313, 0.92, 1.08);
    const SHAPE: Record<EdgeKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      sharpen: { x: [-0.34, -0.34, 0.18, 0.34, 0.22, 0.16, 0.14],
        y: [0.14, 0.14, -0.08, -0.28, -0.4, -0.46, -0.48],
        r: [-1.6, -1.6, 0.9, 0.5, 0.18, 0.04, 0],
        s: [0.968, 0.97, 0.99, 1.012, 1.03, 1.037, 1.04] },
      hone: { x: [-0.2, -0.2, 0.1, 0.2, 0.13, 0.1, 0.09],
        y: [0.08, 0.08, -0.04, -0.16, -0.26, -0.31, -0.33],
        r: [-1.0, -1.0, 0.55, 0.3, 0.1, 0.02, 0],
        s: [0.976, 0.978, 0.992, 1.008, 1.022, 1.029, 1.032] },
      dull: { x: [0, 0, 0.1, 0.19, 0.26, 0.3, 0.32],
        y: [0, 0, 0.15, 0.29, 0.4, 0.46, 0.49],
        r: [0, 0, 0.6, 1.1, 1.5, 1.72, 1.8],
        s: [1.03, 1.027, 1.012, 0.996, 0.981, 0.971, 0.966] },
      blunt: { x: [0, 0, 0.16, 0.3, 0.42, 0.49, 0.52],
        y: [0, 0, 0.21, 0.4, 0.55, 0.63, 0.67],
        r: [0, 0, 0.85, 1.58, 2.16, 2.48, 2.6],
        s: [1.032, 1.029, 1.01, 0.99, 0.972, 0.961, 0.955] },
    };
    const s = SHAPE[edge];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer edge',
      reason: `${edge} changes the edge in place as one carrying move, ending ${edge === 'sharpen' || edge === 'hone' ? 'keen' : edge === 'dull' ? 'dull' : 'blunt'} where it stands` });
  }
  // A solution change is one carrying move in place
  // (see assertedSolution): dissolving spreads,
  // sinks, thins and stays dissolved, crystallising
  // draws together, lifts, grows toward the cap and
  // stays crystalline, precipitating forms, sinks
  // further and stays settled out. It ends changed,
  // never returning to its start. Scale stays
  // inside the 4% auto cap. An arc/posture/ground/
  // tremble/flow/gather/resize/hinge/fracture/
  // level/settle/tension/texture/light/temperature/
  // moisture/ageing/flame/strength/cleanliness/
  // charge/inflation/edge cast already shaped the
  // scene and keeps it; oscillation below still
  // outranks it. Stillness rests it; grief/fear
  // halve it; intensity widens or narrows it.
  if (solution && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 317, 0.92, 1.08);
    const SHAPE: Record<SolutionKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      dissolve: { x: [0, 0, 0.18, 0.34, 0.46, 0.53, 0.56],
        y: [0, 0, 0.17, 0.32, 0.45, 0.54, 0.58],
        r: [0, 0, 0.7, 1.3, 1.8, 2.05, 2.15],
        s: [1.032, 1.029, 1.01, 0.99, 0.972, 0.962, 0.958] },
      crystallize: { x: [0.2, 0.2, 0.12, 0.05, 0.01, 0, 0],
        y: [0.2, 0.2, 0.02, -0.18, -0.34, -0.41, -0.44],
        r: [-1.5, -1.5, -0.95, -0.5, -0.2, -0.05, 0],
        s: [0.966, 0.968, 0.99, 1.012, 1.03, 1.037, 1.039] },
      precipitate: { x: [0, 0, 0.08, 0.15, 0.21, 0.24, 0.26],
        y: [0, 0, 0.22, 0.42, 0.58, 0.68, 0.72],
        r: [0, 0, 0.55, 1.05, 1.45, 1.66, 1.74],
        s: [0.972, 0.974, 0.992, 1.01, 1.023, 1.029, 1.031] },
    };
    const s = SHAPE[solution];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer solution',
      reason: `${solution} changes solution in place as one carrying move, ending ${solution === 'dissolve' ? 'dissolved' : solution === 'crystallize' ? 'crystalline' : 'settled out'} where it stands` });
  }
  // A colour change is one carrying move in place
  // (see assertedColour): painting sweeps across
  // and stays painted, dyeing sinks and spreads
  // through the cloth and stays dyed, coating lays
  // an even covering pass and stays coated,
  // turning colour blooms gently and stays the new
  // colour. It ends changed, never returning to
  // its start. Scale stays inside the 4% auto cap.
  // An arc/posture/ground/tremble/flow/gather/
  // resize/hinge/fracture/level/settle/tension/
  // texture/light/temperature/moisture/ageing/
  // flame/strength/cleanliness/charge/inflation/
  // edge/solution cast already shaped the scene
  // and keeps it; oscillation below still outranks
  // it. Stillness rests it; grief/fear halve it;
  // intensity widens or narrows it.
  if (colour && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 331, 0.92, 1.08);
    const SHAPE: Record<ColourKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      paint: { x: [-0.42, -0.42, -0.1, 0.28, 0.42, 0.36, 0.3],
        y: [0, 0, -0.08, -0.2, -0.32, -0.38, -0.4],
        r: [-1.6, -1.6, -0.7, 0.5, 1.2, 1, 0.8],
        s: [0.968, 0.97, 0.988, 1.008, 1.026, 1.034, 1.037] },
      dye: { x: [-0.18, -0.18, 0.05, 0.28, 0.44, 0.5, 0.52],
        y: [0, 0, 0.18, 0.34, 0.4, 0.34, 0.28],
        r: [-0.8, -0.8, -0.2, 0.6, 1.1, 1.25, 1.3],
        s: [0.966, 0.968, 0.986, 1.006, 1.024, 1.034, 1.038] },
      coat: { x: [-0.32, -0.32, -0.08, 0.18, 0.3, 0.26, 0.2],
        y: [0, 0, -0.06, -0.16, -0.26, -0.31, -0.33],
        r: [-1.1, -1.1, -0.4, 0.3, 0.7, 0.6, 0.45],
        s: [0.97, 0.972, 0.99, 1.01, 1.027, 1.035, 1.038] },
      colour: { x: [-0.12, -0.12, -0.04, 0.06, 0.13, 0.16, 0.17],
        y: [0, 0, -0.1, -0.22, -0.33, -0.39, -0.42],
        r: [-0.7, -0.7, -0.35, 0.1, 0.45, 0.55, 0.6],
        s: [0.968, 0.97, 0.989, 1.01, 1.028, 1.036, 1.039] },
    };
    const s = SHAPE[colour];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer colour',
      reason: `${colour} changes colour in place as one carrying move, ending ${colour === 'paint' ? 'painted' : colour === 'dye' ? 'dyed' : colour === 'coat' ? 'coated' : 'the new colour'} where it stands` });
  }
  // A wake/sleep change is one carrying move in
  // place (see assertedWakeSleep): waking lifts
  // and straightens out of its tilt and stays
  // awake, dozing sinks a little and stays
  // drowsy, sleeping sinks deeper, tilts and
  // stays asleep. It ends changed, never
  // returning to its start. Scale stays inside
  // the 4% auto cap. An arc/posture/ground/
  // tremble/flow/gather/resize/hinge/fracture/
  // level/settle/tension/texture/light/
  // temperature/moisture/ageing/flame/strength/
  // cleanliness/charge/inflation/edge/solution/
  // colour cast already shaped the scene and
  // keeps it; oscillation below still outranks
  // it. Stillness rests it; grief/fear halve it;
  // intensity widens or narrows it.
  if (wakeSleep && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 347, 0.92, 1.08);
    const SHAPE: Record<WakeSleepKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      wake: { x: [-0.14, -0.14, -0.05, 0.04, 0.1, 0.13, 0.14],
        y: [0.55, 0.55, 0.3, 0.02, -0.24, -0.38, -0.44],
        r: [2.3, 2.3, 1.5, 0.7, 0.25, 0.05, 0],
        s: [0.966, 0.968, 0.986, 1.006, 1.024, 1.034, 1.038] },
      doze: { x: [0, 0, 0.04, 0.08, 0.11, 0.13, 0.14],
        y: [0, 0, 0.12, 0.23, 0.32, 0.37, 0.4],
        r: [0, 0, 0.5, 0.95, 1.3, 1.5, 1.6],
        s: [1.012, 1.011, 1.002, 0.992, 0.982, 0.976, 0.972] },
      sleep: { x: [0, 0, 0.06, 0.12, 0.17, 0.2, 0.21],
        y: [0, 0, 0.2, 0.38, 0.52, 0.6, 0.64],
        r: [0, 0, 0.8, 1.5, 2.1, 2.4, 2.55],
        s: [1.028, 1.026, 1.01, 0.992, 0.976, 0.966, 0.96] },
    };
    const s = SHAPE[wakeSleep];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer wake-sleep',
      reason: `${wakeSleep} changes wakefulness in place as one carrying move, ending ${wakeSleep === 'wake' ? 'awake' : wakeSleep === 'doze' ? 'drowsy' : 'asleep'} where it lies` });
  }
  // A works change is one carrying move in place
  // (see assertedWorks): repairing draws together,
  // straightens out of its tilt and stays mended,
  // installing lowers into its seat and stays
  // installed, paving sweeps across, settles level
  // and stays paved. It ends changed, never
  // returning to its start. Scale stays inside
  // the 4% auto cap. An arc/posture/ground/
  // tremble/flow/gather/resize/hinge/fracture/
  // level/settle/tension/texture/light/
  // temperature/moisture/ageing/flame/strength/
  // cleanliness/charge/inflation/edge/solution/
  // colour/wake-sleep cast already shaped the
  // scene and keeps it; oscillation below still
  // outranks it. Stillness rests it; grief/fear
  // halve it; intensity widens or narrows it.
  if (works && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 359, 0.92, 1.08);
    const SHAPE: Record<WorksKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      repair: { x: [0.3, 0.3, 0.2, 0.1, 0.03, 0, 0],
        y: [0.42, 0.42, 0.26, 0.08, -0.14, -0.3, -0.38],
        r: [2.4, 2.4, 1.7, 1, 0.45, 0.12, 0],
        s: [0.962, 0.964, 0.982, 1.002, 1.02, 1.032, 1.038] },
      install: { x: [-0.18, -0.18, -0.1, -0.03, 0.02, 0.03, 0.03],
        y: [-0.62, -0.62, -0.42, -0.2, -0.05, 0.02, 0.04],
        r: [-1.4, -1.4, -0.9, -0.4, -0.1, 0.05, 0],
        s: [0.972, 0.974, 0.986, 0.998, 1.008, 1.014, 1.016] },
      pave: { x: [-0.46, -0.46, -0.16, 0.16, 0.4, 0.46, 0.48],
        y: [-0.18, -0.18, -0.1, -0.02, 0.05, 0.09, 0.11],
        r: [-1.8, -1.8, -1.1, -0.4, -0.05, 0.05, 0.1],
        s: [0.966, 0.968, 0.986, 1.006, 1.024, 1.032, 1.036] },
    };
    const s = SHAPE[works];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer works',
      reason: `${works} changes in place as one carrying move, ending ${works === 'repair' ? 'mended' : works === 'install' ? 'installed' : 'paved level'} where it stands` });
  }
  // A shape change is one carrying move in place
  // (see assertedShape): straightening draws out
  // of its tilt and stays straight, bending sinks
  // into its tilt and stays bent, curling coils
  // smaller and stays curled, tangling crosses
  // over itself and stays tangled, untangling
  // draws apart and stays loose, twisting turns
  // into its twist and stays twisted. It ends
  // changed, never returning to its start. Scale
  // stays inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/light/
  // temperature/moisture/ageing/flame/strength/
  // cleanliness/charge/inflation/edge/solution/
  // colour/wake-sleep/works cast already shaped
  // the scene and keeps it; oscillation below
  // still outranks it. Stillness rests it;
  // grief/fear halve it; intensity widens or
  // narrows it.
  if (shape && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 367, 0.92, 1.08);
    const SHAPE: Record<ShapeKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      straighten: { x: [-0.3, -0.3, -0.2, -0.1, -0.03, 0, 0],
        y: [0.34, 0.34, 0.18, 0.02, -0.16, -0.3, -0.36],
        r: [2.6, 2.6, 1.8, 1, 0.45, 0.12, 0],
        s: [0.965, 0.967, 0.985, 1.005, 1.024, 1.034, 1.038] },
      bend: { x: [0, 0, 0.12, 0.24, 0.34, 0.4, 0.43],
        y: [0, 0, 0.16, 0.32, 0.45, 0.52, 0.56],
        r: [0, 0, 0.9, 1.8, 2.6, 3.05, 3.25],
        s: [1.03, 1.028, 1.012, 0.994, 0.978, 0.969, 0.965] },
      curl: { x: [0.28, 0.28, 0.12, -0.05, -0.18, -0.26, -0.3],
        y: [0.1, 0.1, -0.02, -0.14, -0.24, -0.3, -0.33],
        r: [0, 0, 1, 2, 2.9, 3.4, 3.65],
        s: [1.032, 1.03, 1.014, 0.996, 0.98, 0.97, 0.965] },
      tangle: { x: [-0.34, -0.34, 0.08, -0.14, 0.18, 0.27, 0.31],
        y: [0, 0, 0.14, 0.24, 0.33, 0.39, 0.42],
        r: [0, 0, 1.1, 0.4, 1.7, 2.5, 2.85],
        s: [1.028, 1.026, 1.01, 0.994, 0.98, 0.971, 0.967] },
      untangle: { x: [0.31, 0.31, 0.1, -0.06, -0.16, -0.22, -0.25],
        y: [0.42, 0.42, 0.22, 0.04, -0.14, -0.25, -0.31],
        r: [2.85, 2.85, 1.9, 1.05, 0.45, 0.12, 0],
        s: [0.967, 0.969, 0.986, 1.004, 1.02, 1.03, 1.035] },
      twist: { x: [-0.26, -0.26, -0.08, 0.08, 0.19, 0.25, 0.28],
        y: [0.12, 0.12, 0.02, -0.06, -0.12, -0.16, -0.18],
        r: [0, 0, 1.4, 2.7, 3.8, 4.4, 4.7],
        s: [1.02, 1.019, 1.008, 0.996, 0.985, 0.978, 0.974] },
    };
    const s = SHAPE[shape];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer shape',
      reason: `${shape} changes shape in place as one carrying move, ending ${shape === 'straighten' ? 'straight' : shape === 'bend' ? 'bent' : shape === 'curl' ? 'curled' : shape === 'tangle' ? 'tangled' : shape === 'untangle' ? 'loose' : 'twisted'} where it stands` });
  }
  // A ferment change is one carrying move in
  // place (see assertedFerment): fermenting
  // lifts, bubbles and grows toward the cap
  // and stays risen, curdling sinks, tilts
  // and stays curdled, souring sinks smaller
  // and stays sour. It ends changed, never
  // returning to its start. Scale stays inside
  // the 4% auto cap. An arc/posture/ground/
  // tremble/flow/gather/resize/hinge/fracture/
  // level/settle/tension/texture/light/
  // temperature/moisture/ageing/flame/strength/
  // cleanliness/charge/inflation/edge/solution/
  // colour/wake-sleep/works/shape cast already
  // shaped the scene and keeps it; oscillation
  // below still outranks it. Stillness rests
  // it; grief/fear halve it; intensity widens
  // or narrows it.
  if (ferment && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 373, 0.92, 1.08);
    const SHAPE: Record<FermentKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      ferment: { x: [0, 0, -0.06, 0.05, -0.03, 0.02, 0.03],
        y: [0.3, 0.3, 0.16, -0.02, -0.2, -0.32, -0.38],
        r: [0, 0, 0.7, -0.5, 0.35, -0.15, 0],
        s: [0.964, 0.966, 0.984, 1.004, 1.022, 1.033, 1.038] },
      curdle: { x: [0, 0, 0.1, 0.2, 0.28, 0.33, 0.36],
        y: [0, 0, 0.18, 0.34, 0.47, 0.55, 0.59],
        r: [0, 0, 0.8, 1.5, 2.1, 2.45, 2.65],
        s: [1.026, 1.024, 1.008, 0.99, 0.975, 0.966, 0.962] },
      sour: { x: [0, 0, 0.06, 0.12, 0.17, 0.2, 0.22],
        y: [0, 0, 0.12, 0.23, 0.32, 0.38, 0.41],
        r: [0, 0, 0.5, 0.95, 1.35, 1.55, 1.65],
        s: [1.018, 1.017, 1.004, 0.991, 0.98, 0.973, 0.97] },
    };
    const s = SHAPE[ferment];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer ferment',
      reason: `${ferment} changes in place as one carrying move, ending ${ferment === 'ferment' ? 'risen' : ferment === 'curdle' ? 'curdled' : 'sour'} where it stands` });
  }
  // An order change is one carrying move in
  // place (see assertedTidy): tidying draws in
  // from its tilt and stays tidy, decluttering
  // draws in further, compacts and stays clear,
  // cluttering spreads, sinks, tilts and stays
  // cluttered. It ends changed, never returning
  // to its start. Scale stays inside the 4%
  // auto cap. An arc/posture/ground/tremble/
  // flow/gather/resize/hinge/fracture/level/
  // settle/tension/texture/light/temperature/
  // moisture/ageing/flame/strength/cleanliness/
  // charge/inflation/edge/solution/colour/
  // wake-sleep/works/shape/ferment cast already
  // shaped the scene and keeps it; oscillation
  // below still outranks it. Stillness rests
  // it; grief/fear halve it; intensity widens
  // or narrows it.
  if (tidy && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 379, 0.92, 1.08);
    const SHAPE: Record<TidyKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      tidy: { x: [0.34, 0.34, 0.22, 0.12, 0.05, 0.01, 0],
        y: [0.28, 0.28, 0.16, 0.04, -0.08, -0.16, -0.2],
        r: [2.6, 2.6, 1.8, 1.05, 0.45, 0.12, 0],
        s: [1.03, 1.028, 1.018, 1.008, 1.0, 0.994, 0.99] },
      declutter: { x: [0.46, 0.46, 0.3, 0.16, 0.07, 0.02, 0],
        y: [0.34, 0.34, 0.2, 0.05, -0.1, -0.2, -0.26],
        r: [3.1, 3.1, 2.15, 1.25, 0.55, 0.15, 0],
        s: [1.038, 1.036, 1.024, 1.01, 0.998, 0.99, 0.984] },
      clutter: { x: [0, 0, 0.16, 0.3, 0.41, 0.48, 0.52],
        y: [0, 0, 0.15, 0.29, 0.4, 0.47, 0.51],
        r: [0, 0, 0.9, 1.7, 2.4, 2.85, 3.1],
        s: [0.97, 0.971, 0.982, 0.994, 1.006, 1.014, 1.02] },
    };
    const s = SHAPE[tidy];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer tidy',
      reason: `${tidy} changes in place as one carrying move, ending ${tidy === 'tidy' ? 'tidy' : tidy === 'declutter' ? 'clear' : 'cluttered'} where it stands` });
  }
  // An appearance is one carrying move in
  // place (see assertedAppear): appearing
  // lifts and blooms into view and stays
  // present, emerging rises further out of
  // what hid it and stays emerged,
  // materializing gathers in place and stays
  // there. It ends changed, never returning
  // to its start. Scale stays inside the 4%
  // auto cap. An arc/posture/ground/tremble/
  // flow/gather/resize/hinge/fracture/level/
  // settle/tension/texture/light/temperature/
  // moisture/ageing/flame/strength/cleanliness/
  // charge/inflation/edge/solution/colour/
  // wake-sleep/works/shape/ferment/tidy cast
  // already shaped the scene and keeps it;
  // oscillation below still outranks it.
  // Stillness rests it; grief/fear halve it;
  // intensity widens or narrows it.
  if (appear && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 383, 0.92, 1.08);
    const SHAPE: Record<AppearKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      appear: { x: [-0.08, -0.08, -0.03, 0.02, 0.05, 0.06, 0.06],
        y: [0.28, 0.28, 0.14, 0.0, -0.1, -0.16, -0.19],
        r: [-1.2, -1.2, -0.7, -0.3, -0.1, 0, 0],
        s: [0.96, 0.962, 0.978, 0.996, 1.014, 1.03, 1.037] },
      emerge: { x: [-0.12, -0.12, -0.05, 0.02, 0.06, 0.08, 0.09],
        y: [0.62, 0.62, 0.38, 0.14, -0.02, -0.09, -0.12],
        r: [1.6, 1.6, 1.05, 0.55, 0.2, 0.05, 0],
        s: [0.966, 0.968, 0.984, 1.0, 1.016, 1.027, 1.032] },
      materialize: { x: [-0.16, -0.16, 0.08, -0.04, 0.03, 0.01, 0],
        y: [0.18, 0.18, 0.06, -0.06, -0.15, -0.21, -0.24],
        r: [-2.0, -2.0, -1.1, -0.5, -0.15, 0, 0],
        s: [0.959, 0.961, 0.977, 0.995, 1.015, 1.032, 1.039] },
    };
    const s = SHAPE[appear];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer appear',
      reason: `${appear} comes into view in place as one carrying move, ending present where it stands` });
  }
  // A vanishing is one carrying move in
  // place (see assertedVanish): disappearing
  // sinks and shrinks where it stands and
  // stays gone, fading settles thinner and
  // stays faded, dematerializing scatters in
  // place and stays gone. It ends changed,
  // never returning to its start. Scale stays
  // inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/
  // light/temperature/moisture/ageing/flame/
  // strength/cleanliness/charge/inflation/
  // edge/solution/colour/wake-sleep/works/
  // shape/ferment/tidy/appear cast already
  // shaped the scene and keeps it; oscillation
  // below still outranks it. Stillness rests
  // it; grief/fear halve it; intensity widens
  // or narrows it.
  if (vanish && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 389, 0.92, 1.08);
    const SHAPE: Record<VanishKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      vanish: { x: [-0.06, -0.06, 0.02, 0.08, 0.11, 0.12, 0.12],
        y: [-0.16, -0.16, -0.04, 0.1, 0.22, 0.3, 0.34],
        r: [0, 0, 0.5, 1.1, 1.6, 1.9, 2.0],
        s: [1.037, 1.035, 1.02, 0.998, 0.978, 0.965, 0.96] },
      fade: { x: [0, 0, 0.02, 0.04, 0.05, 0.06, 0.06],
        y: [-0.1, -0.1, -0.02, 0.08, 0.16, 0.22, 0.25],
        r: [0, 0, 0.3, 0.7, 1.0, 1.2, 1.3],
        s: [1.03, 1.028, 1.016, 1.0, 0.986, 0.976, 0.972] },
      dematerialize: { x: [0.14, 0.14, -0.08, 0.05, -0.02, 0, 0],
        y: [-0.2, -0.2, -0.08, 0.06, 0.18, 0.26, 0.3],
        r: [0, 0, 0.9, 1.7, 2.2, 2.5, 2.6],
        s: [1.039, 1.037, 1.021, 1.0, 0.98, 0.967, 0.961] },
    };
    const s = SHAPE[vanish];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer vanish',
      reason: `${vanish} goes out of view in place as one carrying move, ending gone where it stands` });
  }
  // A support change is one carrying move in
  // place (see assertedSupport): bolstering
  // lifts, straightens and grows toward the
  // cap and stays bolstered, propping rises
  // furthest out of its lean and stays
  // propped, bracing settles at its base,
  // spreads and stays braced, supporting
  // straightens gently and stays held. It
  // ends changed, never returning to its
  // start. Scale stays inside the 4% auto
  // cap. An arc/posture/ground/tremble/flow/
  // gather/resize/hinge/fracture/level/settle/
  // tension/texture/light/temperature/
  // moisture/ageing/flame/strength/cleanliness/
  // charge/inflation/edge/solution/colour/
  // wake-sleep/works/shape/ferment/tidy/appear/
  // vanish cast already shaped the scene and
  // keeps it; oscillation below still outranks
  // it. Stillness rests it; grief/fear halve
  // it; intensity widens or narrows it.
  if (support && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 397, 0.92, 1.08);
    const SHAPE: Record<SupportKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      bolster: { x: [0.22, 0.22, 0.14, 0.06, 0.02, 0, 0],
        y: [0.3, 0.3, 0.16, 0.02, -0.14, -0.26, -0.32],
        r: [2.2, 2.2, 1.5, 0.85, 0.35, 0.1, 0],
        s: [0.964, 0.966, 0.982, 1.0, 1.018, 1.03, 1.036] },
      prop: { x: [0.38, 0.38, 0.26, 0.14, 0.05, 0.01, 0],
        y: [0.48, 0.48, 0.3, 0.1, -0.1, -0.24, -0.3],
        r: [3.4, 3.4, 2.4, 1.35, 0.55, 0.15, 0],
        s: [0.97, 0.971, 0.984, 0.998, 1.012, 1.022, 1.028] },
      brace: { x: [-0.3, -0.3, -0.18, -0.06, 0.04, 0.1, 0.12],
        y: [-0.12, -0.12, -0.04, 0.03, 0.07, 0.1, 0.11],
        r: [-2.0, -2.0, -1.35, -0.7, -0.25, -0.05, 0],
        s: [0.972, 0.973, 0.986, 1.0, 1.014, 1.026, 1.032] },
      support: { x: [0.16, 0.16, 0.1, 0.04, 0.01, 0, 0],
        y: [0.2, 0.2, 0.1, 0.0, -0.1, -0.17, -0.2],
        r: [1.6, 1.6, 1.1, 0.6, 0.25, 0.05, 0],
        s: [0.976, 0.977, 0.99, 1.002, 1.014, 1.022, 1.026] },
    };
    const s = SHAPE[support];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer support',
      reason: `${support} is held up in place as one carrying move, ending ${support === 'bolster' ? 'bolstered' : support === 'prop' ? 'propped' : support === 'brace' ? 'braced' : 'held'} where it stands` });
  }
  // A lift change is one carrying move in
  // place (see assertedLift): raising lifts
  // and stays raised, hoisting rises furthest
  // with a sway and stays hoisted, lowering
  // sinks and stays lowered. It ends changed,
  // never returning to its start. Scale stays
  // inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/
  // light/temperature/moisture/ageing/flame/
  // strength/cleanliness/charge/inflation/
  // edge/solution/colour/wake-sleep/works/
  // shape/ferment/tidy/appear/vanish/support
  // cast already shaped the scene and keeps
  // it; oscillation below still outranks it.
  // Stillness rests it; grief/fear halve it;
  // intensity widens or narrows it.
  if (lift && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 401, 0.92, 1.08);
    const SHAPE: Record<LiftKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      raise: { x: [0.08, 0.08, 0.04, 0, -0.02, 0, 0],
        y: [0.34, 0.34, 0.18, 0.02, -0.16, -0.28, -0.34],
        r: [1.2, 1.2, 0.7, 0.3, 0.1, 0, 0],
        s: [0.972, 0.973, 0.986, 1.0, 1.014, 1.024, 1.028] },
      hoist: { x: [0.16, 0.16, 0.08, 0.02, -0.02, 0, 0],
        y: [0.52, 0.52, 0.3, 0.08, -0.16, -0.3, -0.36],
        r: [2.4, 2.4, 1.5, 0.7, 0.25, 0.05, 0],
        s: [0.968, 0.969, 0.984, 0.998, 1.014, 1.026, 1.03] },
      lower: { x: [-0.06, -0.06, -0.03, 0, 0.02, 0.03, 0.04],
        y: [-0.36, -0.36, -0.2, -0.04, 0.14, 0.26, 0.32],
        r: [-1.4, -1.4, -0.8, -0.35, -0.1, 0, 0],
        s: [1.028, 1.026, 1.014, 1.0, 0.988, 0.978, 0.974] },
    };
    const s = SHAPE[lift];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer lift',
      reason: `${lift} is ${lift === 'lower' ? 'let down' : 'taken up'} in place as one carrying move, ending ${lift === 'raise' ? 'raised' : lift === 'hoist' ? 'hoisted' : 'lowered'} where it stands` });
  }
  // A sag change is one carrying move in
  // place (see assertedSag): sagging sinks
  // in the middle, spreads a little and
  // stays sagged, drooping bends down with
  // a growing tilt and stays drooped. It
  // ends changed, never returning to its
  // start. Scale stays inside the 4% auto
  // cap. An arc/posture/ground/tremble/flow/
  // gather/resize/hinge/fracture/level/settle/
  // tension/texture/light/temperature/
  // moisture/ageing/flame/strength/cleanliness/
  // charge/inflation/edge/solution/colour/
  // wake-sleep/works/shape/ferment/tidy/appear/
  // vanish/support/lift cast already shaped
  // the scene and keeps it; oscillation below
  // still outranks it. Stillness rests it;
  // grief/fear halve it; intensity widens or
  // narrows it.
  if (sag && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 409, 0.92, 1.08);
    const SHAPE: Record<SagKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      sag: { x: [-0.3, -0.3, -0.2, -0.1, 0, 0.07, 0.1],
        y: [-0.3, -0.3, -0.14, 0.04, 0.22, 0.34, 0.4],
        r: [1.3, 1.3, 0.9, 0.5, 0.25, 0.12, 0.08],
        s: [1.03, 1.028, 1.016, 1.002, 0.988, 0.978, 0.973] },
      droop: { x: [-0.16, -0.16, -0.05, 0.08, 0.2, 0.28, 0.32],
        y: [-0.24, -0.24, -0.08, 0.1, 0.28, 0.42, 0.5],
        r: [0, 0, 0.9, 1.9, 2.7, 3.2, 3.45],
        s: [1.024, 1.022, 1.01, 0.996, 0.983, 0.974, 0.969] },
    };
    const s = SHAPE[sag];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer sag',
      reason: `${sag} sinks in place as one carrying move, ending ${sag === 'sag' ? 'sagged' : 'drooped'} where it stands` });
  }
  // A crumple change is one carrying move
  // in place (see assertedCrumple):
  // crumpling draws in, tilts and shrinks
  // most and stays crumpled, wrinkling
  // crosses its tilt and settles lined,
  // creasing folds to a held tilt and stays
  // creased. It ends changed, never
  // returning to its start. Scale stays
  // inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/
  // light/temperature/moisture/ageing/flame/
  // strength/cleanliness/charge/inflation/
  // edge/solution/colour/wake-sleep/works/
  // shape/ferment/tidy/appear/vanish/support/
  // lift/sag cast already shaped the scene
  // and keeps it; oscillation below still
  // outranks it. Stillness rests it; grief/
  // fear halve it; intensity widens or
  // narrows it.
  if (crumple && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 421, 0.92, 1.08);
    const SHAPE: Record<CrumpleKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      crumple: { x: [0.32, 0.32, 0.2, 0.08, -0.02, -0.06, -0.08],
        y: [-0.26, -0.26, -0.12, 0.04, 0.2, 0.3, 0.35],
        r: [-1.6, -1.6, -0.6, 0.5, 1.7, 2.5, 2.9],
        s: [1.035, 1.033, 1.018, 1.0, 0.982, 0.97, 0.963] },
      wrinkle: { x: [-0.2, -0.2, -0.12, -0.02, 0.07, 0.12, 0.15],
        y: [-0.15, -0.15, -0.07, 0.02, 0.12, 0.19, 0.23],
        r: [1.9, 1.9, 1.1, 0.2, -0.9, -1.7, -2.1],
        s: [1.021, 1.02, 1.011, 1.0, 0.99, 0.983, 0.979] },
      crease: { x: [0.22, 0.22, 0.13, 0.03, -0.07, -0.13, -0.16],
        y: [-0.3, -0.3, -0.17, -0.04, 0.08, 0.15, 0.19],
        r: [0.4, 0.4, -0.4, -1.3, -2.2, -2.8, -3.05],
        s: [1.028, 1.026, 1.014, 1.0, 0.988, 0.978, 0.972] },
    };
    const s = SHAPE[crumple];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer crumple',
      reason: `${crumple} changes in place as one carrying move, ending ${crumple === 'crumple' ? 'crumpled' : crumple === 'wrinkle' ? 'lined' : 'creased'} where it stands` });
  }
  // A coil change is one carrying move in
  // place (see assertedCoil): coiling
  // draws in, turns and compacts most and
  // stays coiled, winding sweeps its turn
  // widest and stays wound, unwinding
  // turns back, spreads and stays loose.
  // It ends changed, never returning to
  // its start. Scale stays inside the 4%
  // auto cap. An arc/posture/ground/
  // tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/
  // light/temperature/moisture/ageing/flame/
  // strength/cleanliness/charge/inflation/
  // edge/solution/colour/wake-sleep/works/
  // shape/ferment/tidy/appear/vanish/support/
  // lift/sag/crumple cast already shaped
  // the scene and keeps it; oscillation
  // below still outranks it. Stillness
  // rests it; grief/fear halve it;
  // intensity widens or narrows it.
  if (coil && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 431, 0.92, 1.08);
    const SHAPE: Record<CoilKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      coil: { x: [0.34, 0.34, 0.22, 0.08, -0.04, -0.1, -0.13],
        y: [-0.28, -0.28, -0.14, 0.02, 0.16, 0.24, 0.29],
        r: [-2.6, -2.6, -1.2, 0.4, 1.8, 2.6, 3.0],
        s: [1.036, 1.034, 1.02, 1.002, 0.984, 0.972, 0.965] },
      wind: { x: [-0.3, -0.3, -0.34, -0.1, 0.18, 0.3, 0.34],
        y: [0.24, 0.24, 0.12, 0, -0.1, -0.16, -0.19],
        r: [-3.4, -3.4, -1.8, 0.2, 2.0, 3.0, 3.4],
        s: [1.03, 1.028, 1.016, 1.0, 0.99, 0.982, 0.977] },
      unwind: { x: [-0.1, -0.1, -0.02, 0.1, 0.24, 0.34, 0.4],
        y: [0.2, 0.2, 0.12, 0.02, -0.08, -0.14, -0.17],
        r: [3.2, 3.2, 1.9, 0.4, -1.2, -2.2, -2.6],
        s: [0.966, 0.967, 0.98, 0.996, 1.012, 1.024, 1.03] },
    };
    const s = SHAPE[coil];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer coil',
      reason: `${coil} turns in place as one carrying move, ending ${coil === 'coil' ? 'coiled' : coil === 'wind' ? 'wound' : 'loose'} where it stands` });
  }
  // A merge change is one carrying move in
  // place (see assertedMerge): merging draws
  // in, straightens and grows a little
  // fuller and stays one, combining sweeps
  // across and down into its mixture and
  // stays combined, uniting draws back and
  // up into one line and stays united,
  // separating pulls to one side, tilts
  // away and thins and stays apart,
  // dividing steps across, tilts the other
  // way and thins and stays divided,
  // parting sweeps back and down and stays
  // parted, diverging angles off the other
  // way and stays forked. It ends
  // changed, never returning to its start.
  // Scale stays inside the 4% auto cap. An
  // arc/posture/ground/tremble/flow/gather/
  // resize/hinge/fracture/level/settle/
  // tension/texture/light/temperature/
  // moisture/ageing/flame/strength/
  // cleanliness/charge/inflation/edge/
  // solution/colour/wake-sleep/works/shape/
  // ferment/tidy/appear/vanish/support/lift/
  // sag/crumple/coil cast already shaped the
  // scene and keeps it; oscillation below
  // still outranks it. Stillness rests it;
  // grief/fear halve it; intensity widens
  // or narrows it.
  if (merge && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 433, 0.92, 1.08);
    const SHAPE: Record<MergeKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      merge: { x: [0.42, 0.42, 0.28, 0.14, 0.04, -0.01, -0.03],
        y: [-0.22, -0.22, -0.1, 0.02, 0.1, 0.14, 0.16],
        r: [2.6, 2.6, 1.6, 0.8, 0.4, 0.25, 0.2],
        s: [0.97, 0.971, 0.986, 1.004, 1.02, 1.028, 1.031] },
      combine: { x: [-0.38, -0.38, -0.2, 0, 0.14, 0.2, 0.22],
        y: [-0.26, -0.26, -0.12, 0.02, 0.12, 0.17, 0.19],
        r: [-2.8, -2.8, -1.7, -0.7, 0, 0.12, 0.16],
        s: [0.968, 0.969, 0.985, 1.004, 1.021, 1.03, 1.034] },
      unite: { x: [0.34, 0.34, 0.2, 0.06, -0.05, -0.1, -0.12],
        y: [0.24, 0.24, 0.12, 0, -0.09, -0.14, -0.16],
        r: [3.0, 3.0, 1.9, 0.9, 0.2, -0.05, -0.12],
        s: [0.972, 0.973, 0.988, 1.005, 1.02, 1.028, 1.032] },
      separate: { x: [-0.05, -0.05, 0.1, 0.26, 0.38, 0.44, 0.47],
        y: [0.1, 0.1, 0.05, -0.01, -0.07, -0.1, -0.12],
        r: [-0.4, -0.4, -1, -1.7, -2.2, -2.5, -2.65],
        s: [1.03, 1.029, 1.016, 1.0, 0.986, 0.977, 0.973] },
      divide: { x: [-0.24, -0.24, -0.08, 0.08, 0.24, 0.34, 0.38],
        y: [0.2, 0.2, 0.12, 0.02, -0.08, -0.14, -0.17],
        r: [0.5, 0.5, 1.1, 1.7, 2.2, 2.5, 2.65],
        s: [1.032, 1.031, 1.018, 1.0, 0.986, 0.976, 0.97] },
      part: { x: [0.3, 0.3, 0.16, 0, -0.16, -0.26, -0.3],
        y: [-0.18, -0.18, -0.08, 0.02, 0.12, 0.18, 0.21],
        r: [-0.6, -0.6, -1.3, -1.9, -2.5, -2.85, -3.0],
        s: [1.028, 1.027, 1.015, 1.0, 0.988, 0.98, 0.976] },
      diverge: { x: [0.02, 0.02, -0.12, -0.26, -0.36, -0.42, -0.45],
        y: [0.16, 0.16, 0.08, -0.02, -0.13, -0.2, -0.24],
        r: [0.6, 0.6, 1.4, 2.2, 2.8, 3.1, 3.25],
        s: [1.02, 1.019, 1.01, 0.998, 0.988, 0.981, 0.978] },
    };
    const s = SHAPE[merge];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer merge',
      reason: `${merge} joins or parts in place as one carrying move, ending ${merge === 'merge' || merge === 'unite' ? 'one' : merge === 'combine' ? 'combined' : merge === 'separate' ? 'apart' : merge === 'divide' ? 'divided' : merge === 'part' ? 'parted' : 'forked'} where it stands` });
  }
  // A gradual change is one carrying move in
  // place (see assertedGradual): accumulating
  // gathers in, rises and grows fuller and
  // stays piled, eroding sinks, spreads and
  // thins and stays worn away, maturing
  // lifts, straightens and grows fuller and
  // stays mature. It ends changed, never
  // returning to its start. Scale stays
  // inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/
  // light/temperature/moisture/ageing/flame/
  // strength/cleanliness/charge/inflation/
  // edge/solution/colour/wake-sleep/works/
  // shape/ferment/tidy/appear/vanish/support/
  // lift/sag/crumple/coil/merge cast already
  // shaped the scene and keeps it; oscillation
  // below still outranks it. Stillness rests
  // it; grief/fear halve it; intensity widens
  // or narrows it.
  if (gradual && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !merge
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 439, 0.92, 1.08);
    const SHAPE: Record<GradualKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      accumulate: { x: [-0.3, -0.3, -0.18, -0.06, 0.02, 0.07, 0.09],
        y: [0.3, 0.3, 0.18, 0.05, -0.06, -0.13, -0.16],
        r: [-1.7, -1.7, -1.1, -0.5, -0.1, 0.2, 0.35],
        s: [0.968, 0.969, 0.982, 0.998, 1.014, 1.025, 1.03] },
      erode: { x: [-0.08, -0.08, 0.04, 0.17, 0.29, 0.37, 0.41],
        y: [-0.26, -0.26, -0.12, 0.04, 0.19, 0.3, 0.35],
        r: [0.5, 0.5, 1.1, 1.7, 2.2, 2.55, 2.75],
        s: [1.031, 1.03, 1.018, 1.002, 0.988, 0.977, 0.972] },
      mature: { x: [0.26, 0.26, 0.16, 0.07, 0.01, -0.03, -0.05],
        y: [0.26, 0.26, 0.13, -0.02, -0.16, -0.26, -0.31],
        r: [-2.1, -2.1, -1.4, -0.7, -0.25, 0.05, 0.25],
        s: [0.97, 0.971, 0.984, 1.0, 1.015, 1.025, 1.03] },
    };
    const s = SHAPE[gradual];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer gradual',
      reason: `${gradual} changes in place as one carrying move, ending ${gradual === 'accumulate' ? 'piled' : gradual === 'erode' ? 'worn away' : 'mature'} where it stands` });
  }
  // A kitchen change is one carrying move in
  // place (see assertedKitchen): brewing
  // gathers in, rises and grows fuller and
  // stays brewed, steeping sinks and spreads
  // into the water and stays steeped,
  // simmering lifts with a bubbling tilt and
  // stays simmering. It ends changed, never
  // returning to its start. Scale stays
  // inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/
  // light/temperature/moisture/ageing/flame/
  // strength/cleanliness/charge/inflation/
  // edge/solution/colour/wake-sleep/works/
  // shape/ferment/tidy/appear/vanish/support/
  // lift/sag/crumple/coil/merge/gradual cast
  // already shaped the scene and keeps it;
  // oscillation below still outranks it.
  // Stillness rests it; grief/fear halve it;
  // intensity widens or narrows it.
  if (kitchen && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !merge
    && !gradual && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 449, 0.92, 1.08);
    const SHAPE: Record<KitchenKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      brew: { x: [0.3, 0.3, 0.19, 0.08, 0.01, -0.03, -0.04],
        y: [0.24, 0.24, 0.11, -0.04, -0.18, -0.28, -0.33],
        r: [-1.8, -1.8, -1.15, -0.55, -0.1, 0.18, 0.3],
        s: [0.97, 0.971, 0.984, 1.0, 1.015, 1.026, 1.031] },
      steep: { x: [-0.28, -0.28, -0.13, 0.04, 0.17, 0.25, 0.29],
        y: [-0.3, -0.3, -0.15, 0.02, 0.17, 0.27, 0.32],
        r: [1.6, 1.6, 0.9, 0.1, -0.9, -1.7, -2.1],
        s: [0.986, 0.987, 0.994, 1.002, 1.01, 1.016, 1.019] },
      simmer: { x: [-0.12, -0.12, -0.02, 0.07, 0.11, 0.13, 0.14],
        y: [0.16, 0.16, 0.07, -0.05, -0.16, -0.23, -0.27],
        r: [-1.2, -1.2, 0.9, -0.7, 0.5, 0.2, 0.1],
        s: [0.98, 0.981, 0.991, 1.002, 1.012, 1.019, 1.023] },
    };
    const s = SHAPE[kitchen];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer kitchen',
      reason: `${kitchen} changes in place as one carrying move, ending ${kitchen === 'brew' ? 'brewed' : kitchen === 'steep' ? 'steeped' : 'simmering'} where it stands` });
  }
  // A blast change is one carrying move in
  // place (see assertedBlast): exploding
  // swells to the cap, then collapses, sinks
  // and stays exploded, erupting rises,
  // spreads fuller and stays erupted,
  // detonating kicks the other way and
  // settles smaller. It ends changed, never
  // returning to its start. Scale stays
  // inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/
  // light/temperature/moisture/ageing/flame/
  // strength/cleanliness/charge/inflation/
  // edge/solution/colour/wake-sleep/works/
  // shape/ferment/tidy/appear/vanish/support/
  // lift/sag/crumple/coil/merge/gradual/
  // kitchen cast already shaped the scene and
  // keeps it; oscillation below still
  // outranks it. Stillness rests it;
  // grief/fear halve it; intensity widens or
  // narrows it.
  if (blast && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !merge
    && !gradual && !kitchen && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 457, 0.92, 1.08);
    const SHAPE: Record<BlastKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      explode: { x: [-0.05, -0.05, 0.28, -0.18, 0.22, 0.3, 0.34],
        y: [0.18, 0.18, -0.42, -0.1, 0.18, 0.3, 0.36],
        r: [0, 0, -2.6, 1.8, -1, 2.2, 2.8],
        s: [0.985, 0.986, 1.038, 1.02, 0.99, 0.972, 0.964] },
      erupt: { x: [-0.2, -0.2, -0.08, 0.08, 0.2, 0.28, 0.32],
        y: [0.34, 0.34, 0.05, -0.34, -0.52, -0.6, -0.64],
        r: [-1.4, -1.4, -0.6, 0.4, 1.2, 1.7, 2],
        s: [0.972, 0.973, 0.99, 1.014, 1.028, 1.034, 1.036] },
      detonate: { x: [0.04, 0.04, -0.34, 0.26, -0.12, 0.18, 0.24],
        y: [0.12, 0.12, -0.5, -0.18, 0.14, 0.28, 0.34],
        r: [0, 0, 3, -2.2, 1.2, -1.8, -2.4],
        s: [0.99, 0.991, 1.039, 1.012, 0.984, 0.97, 0.962] },
    };
    const s = SHAPE[blast];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer blast',
      reason: `${blast} bursts in place as one carrying move, ending ${blast === 'explode' ? 'exploded' : blast === 'erupt' ? 'erupted' : 'detonated'} where it stands` });
  }
  // A sorting change is one carrying move in
  // place (see assertedSorting): sorting
  // sifts side to side, settles level,
  // compacts and stays sorted, arranging
  // sweeps across, lifts into place,
  // straightens and stays arranged. It ends
  // changed, never returning to its start.
  // Scale stays inside the 4% auto cap. An
  // arc/posture/ground/tremble/flow/gather/
  // resize/hinge/fracture/level/settle/
  // tension/texture/light/temperature/
  // moisture/ageing/flame/strength/
  // cleanliness/charge/inflation/edge/
  // solution/colour/wake-sleep/works/shape/
  // ferment/tidy/appear/vanish/support/lift/
  // sag/crumple/coil/merge/gradual/kitchen/
  // blast cast already shaped the scene and
  // keeps it; oscillation below still
  // outranks it. Stillness rests it;
  // grief/fear halve it; intensity widens or
  // narrows it.
  if (sorting && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !merge
    && !gradual && !kitchen && !blast && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 461, 0.92, 1.08);
    const SHAPE: Record<SortingKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      sort: { x: [-0.34, -0.34, 0.22, -0.12, 0.08, 0.03, 0],
        y: [-0.18, -0.18, -0.05, 0.06, 0.14, 0.19, 0.21],
        r: [1.8, 1.8, -1.4, 0.8, -0.4, -0.1, 0],
        s: [1.018, 1.017, 1.01, 1.0, 0.992, 0.988, 0.986] },
      arrange: { x: [-0.42, -0.42, -0.2, 0.08, 0.26, 0.34, 0.37],
        y: [0.22, 0.22, 0.1, -0.04, -0.14, -0.19, -0.21],
        r: [-2.4, -2.4, -1.4, -0.5, 0.1, 0.3, 0.35],
        s: [0.978, 0.979, 0.989, 1.0, 1.012, 1.019, 1.022] },
    };
    const s = SHAPE[sorting];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer sorting',
      reason: `${sorting} changes in place as one carrying move, ending ${sorting === 'sort' ? 'sorted' : 'arranged'} where it stands` });
  }
  // A rebuild change is one carrying move in
  // place (see assertedRebuild): rebuilding
  // rises out of its tilt, grows fuller and
  // stays rebuilt, reconstructing gathers
  // its pieces in, rises and stays whole,
  // overhauling sweeps the other way,
  // settles down compact and stays
  // overhauled, remodelling sweeps across
  // into its new tilt and stays remodelled.
  // It ends changed, never returning to its
  // start. Scale stays inside the 4% auto
  // cap. An arc/posture/ground/tremble/flow/
  // gather/resize/hinge/fracture/level/
  // settle/tension/texture/light/temperature/
  // moisture/ageing/flame/strength/
  // cleanliness/charge/inflation/edge/
  // solution/colour/wake-sleep/works/shape/
  // ferment/tidy/appear/vanish/support/lift/
  // sag/crumple/coil/merge/gradual/kitchen/
  // blast/sorting cast already shaped the
  // scene and keeps it; oscillation below
  // still outranks it. Stillness rests it;
  // grief/fear halve it; intensity widens or
  // narrows it.
  if (rebuild && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !merge
    && !gradual && !kitchen && !blast && !sorting
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 467, 0.92, 1.08);
    const SHAPE: Record<RebuildKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      rebuild: { x: [-0.44, -0.44, -0.26, -0.08, 0.04, 0.09, 0.11],
        y: [0.34, 0.34, 0.2, 0.02, -0.18, -0.3, -0.36],
        r: [3.1, 3.1, 2.1, 1.1, 0.4, 0.05, -0.15],
        s: [0.962, 0.963, 0.978, 0.996, 1.014, 1.026, 1.032] },
      reconstruct: { x: [0.38, 0.38, 0.22, 0.08, -0.01, -0.05, -0.07],
        y: [0.3, 0.3, 0.17, 0.0, -0.17, -0.27, -0.32],
        r: [-3, -3, -2, -1, -0.35, 0.05, 0.2],
        s: [0.966, 0.967, 0.981, 0.998, 1.014, 1.024, 1.03] },
      overhaul: { x: [0.44, 0.44, 0.24, 0.06, -0.04, -0.08, -0.1],
        y: [-0.14, -0.14, -0.06, 0.03, 0.12, 0.18, 0.21],
        r: [2.9, 2.9, 1.9, 0.9, 0.2, -0.2, -0.35],
        s: [1.032, 1.031, 1.02, 1.004, 0.993, 0.987, 0.984] },
      remodel: { x: [-0.2, -0.2, -0.02, 0.16, 0.3, 0.38, 0.42],
        y: [0.28, 0.28, 0.15, -0.01, -0.14, -0.21, -0.25],
        r: [2.3, 2.3, 1.4, 0.4, -0.6, -1.2, -1.5],
        s: [0.978, 0.979, 0.99, 1.002, 1.014, 1.022, 1.027] },
    };
    const s = SHAPE[rebuild];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer rebuild',
      reason: `${rebuild} changes in place as one carrying move, ending ${rebuild === 'overhaul' ? 'put right' : rebuild === 'remodel' ? 'in its new shape' : 'whole again'} where it stands` });
  }
  // A trimming change is one carrying move
  // in place (see assertedTrimming):
  // trimming sweeps across, levels down and
  // stays trimmed, pruning straightens out
  // of its tilt, rises as it lightens and
  // stays pruned, clipping snips sideways
  // into its new tilt and stays clipped. It
  // ends changed, never returning to its
  // start. Scale stays inside the 4% auto
  // cap. An arc/posture/ground/tremble/flow/
  // gather/resize/hinge/fracture/level/
  // settle/tension/texture/light/temperature/
  // moisture/ageing/flame/strength/
  // cleanliness/charge/inflation/edge/
  // solution/colour/wake-sleep/works/shape/
  // ferment/tidy/appear/vanish/support/lift/
  // sag/crumple/coil/merge/gradual/kitchen/
  // blast/sorting/rebuild cast already
  // shaped the scene and keeps it;
  // oscillation below still outranks it.
  // Stillness rests it; grief/fear halve
  // it; intensity widens or narrows it.
  if (trimming && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !merge
    && !gradual && !kitchen && !blast && !sorting
    && !rebuild && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 479, 0.92, 1.08);
    const SHAPE: Record<TrimmingKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      trim: { x: [-0.3, -0.3, -0.14, 0.02, 0.1, 0.13, 0.14],
        y: [-0.16, -0.16, -0.08, 0, 0.07, 0.11, 0.13],
        r: [2.2, 2.2, 1.4, 0.6, 0.15, 0, -0.1],
        s: [1.024, 1.023, 1.014, 1.002, 0.994, 0.989, 0.987] },
      prune: { x: [0.36, 0.36, 0.2, 0.06, -0.02, -0.05, -0.06],
        y: [0.1, 0.1, 0.04, -0.03, -0.09, -0.13, -0.15],
        r: [-2.8, -2.8, -1.8, -0.8, -0.25, 0, 0.15],
        s: [1.032, 1.031, 1.02, 1.006, 0.996, 0.99, 0.988] },
      clip: { x: [-0.16, -0.16, -0.05, 0.08, 0.16, 0.2, 0.21],
        y: [-0.22, -0.22, -0.12, 0, 0.09, 0.14, 0.16],
        r: [-2.4, -2.4, -1.2, 0.2, 0.7, 0.85, 0.9],
        s: [1.02, 1.019, 1.01, 1, 0.993, 0.989, 0.987] },
    };
    const s = SHAPE[trimming];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer trimming',
      reason: `${trimming} changes in place as one carrying move, ending cut back to shape where it stands` });
  }
  // A mixing change is one carrying move
  // in place (see assertedMixing): stirring
  // sweeps round across its tilt and settles
  // mixed, whisking crosses light and rises
  // airy, churning rolls deep and settles
  // compact, kneading presses down and
  // spreads. It ends changed, never
  // returning to its start. Scale stays
  // inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/
  // light/temperature/moisture/ageing/flame/
  // strength/cleanliness/charge/inflation/
  // edge/solution/colour/wake-sleep/works/
  // shape/ferment/tidy/appear/vanish/support/
  // lift/sag/crumple/coil/merge/gradual/
  // kitchen/blast/sorting/rebuild/trimming
  // cast already shaped the scene and keeps
  // it; oscillation below still outranks it.
  // Stillness rests it; grief/fear halve
  // it; intensity widens or narrows it.
  if (mixing && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !merge
    && !gradual && !kitchen && !blast && !sorting
    && !rebuild && !trimming && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 491, 0.92, 1.08);
    const SHAPE: Record<MixingKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      stir: { x: [-0.36, -0.36, 0.2, -0.1, 0.07, 0.12, 0.14],
        y: [0.18, 0.18, -0.18, 0.08, -0.03, -0.07, -0.09],
        r: [-2.6, -2.6, 1.7, -0.6, 0.1, 0.35, 0.45],
        s: [0.986, 0.987, 1.002, 1.01, 1.016, 1.019, 1.02] },
      whisk: { x: [0.3, 0.3, -0.22, 0.14, -0.02, 0.04, 0.06],
        y: [-0.24, -0.24, 0.15, -0.08, 0.01, -0.04, -0.06],
        r: [3, 3, -2.4, 1.2, -0.3, 0.1, 0.2],
        s: [0.97, 0.971, 0.99, 1.008, 1.02, 1.027, 1.03] },
      churn: { x: [-0.18, -0.18, 0.28, -0.16, 0.1, 0.16, 0.18],
        y: [0.3, 0.3, -0.05, 0.2, -0.02, -0.1, -0.14],
        r: [-3.2, -3.2, 2.2, -1.4, 0.4, 0.8, 0.9],
        s: [1.03, 1.029, 1.016, 1.002, 0.994, 0.99, 0.988] },
      knead: { x: [-0.28, -0.28, 0.3, -0.08, 0.18, 0.24, 0.26],
        y: [-0.28, -0.28, 0.18, -0.05, 0.12, 0.16, 0.18],
        r: [2.4, 2.4, -1.6, 0.6, -0.2, -0.5, -0.6],
        s: [0.978, 0.979, 0.994, 1.008, 1.018, 1.024, 1.027] },
    };
    const s = SHAPE[mixing];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer mixing',
      reason: `${mixing} changes in place as one carrying move, ending ${mixing === 'stir' ? 'mixed' : mixing === 'whisk' ? 'airy' : mixing === 'churn' ? 'compact' : 'pressed out'} where it stands` });
  }
  // An ordering change is one carrying move
  // in place (see assertedOrdering):
  // stacking rises in steps and stays
  // stacked, piling sweeps in, settles low
  // and stays piled, aligning sweeps across,
  // straightens and stays aligned, ordering
  // steps into sequence and stays ordered,
  // lining up spreads along its line and
  // stays lined up. It ends changed, never
  // returning to its start. Scale stays
  // inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/
  // light/temperature/moisture/ageing/flame/
  // strength/cleanliness/charge/inflation/
  // edge/solution/colour/wake-sleep/works/
  // shape/ferment/tidy/appear/vanish/support/
  // lift/sag/crumple/coil/merge/gradual/
  // kitchen/blast/sorting/rebuild/trimming/
  // mixing cast already shaped the scene and
  // keeps it; oscillation below still
  // outranks it. Stillness rests it;
  // grief/fear halve it; intensity widens
  // or narrows it.
  if (ordering && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !merge
    && !gradual && !kitchen && !blast && !sorting
    && !rebuild && !trimming && !mixing
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 503, 0.92, 1.08);
    const SHAPE: Record<OrderingKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      stack: { x: [-0.24, -0.24, -0.12, -0.03, 0.03, 0.06, 0.07],
        y: [0.22, 0.22, 0.1, -0.04, -0.14, -0.2, -0.23],
        r: [2.4, 2.4, 1.5, 0.7, 0.2, 0, -0.1],
        s: [0.982, 0.983, 0.992, 1.004, 1.016, 1.023, 1.026] },
      pile: { x: [0.34, 0.34, 0.16, 0.02, -0.08, -0.12, -0.14],
        y: [-0.18, -0.18, -0.04, 0.08, 0.15, 0.19, 0.21],
        r: [-2.6, -2.6, -1.4, -0.4, 0.3, 0.6, 0.7],
        s: [0.976, 0.977, 0.99, 1.006, 1.02, 1.029, 1.032] },
      align: { x: [-0.42, -0.42, -0.2, 0.02, 0.18, 0.26, 0.3],
        y: [0.2, 0.2, 0.1, 0.02, -0.03, -0.05, -0.06],
        r: [-3, -3, -1.8, -0.7, -0.2, 0, 0],
        s: [0.988, 0.989, 0.996, 1.004, 1.012, 1.016, 1.018] },
      order: { x: [0.38, 0.38, 0.18, 0, -0.14, -0.2, -0.23],
        y: [-0.14, -0.14, -0.05, 0.03, 0.08, 0.11, 0.13],
        r: [2.8, 2.8, 1.7, 0.7, 0.2, 0, -0.1],
        s: [1.02, 1.019, 1.012, 1.004, 0.996, 0.992, 0.99] },
      line: { x: [-0.18, -0.18, 0.12, 0.28, 0.38, 0.43, 0.46],
        y: [0.16, 0.16, 0.07, 0, -0.04, -0.06, -0.07],
        r: [2.2, 2.2, 1.2, 0.4, 0.1, 0, 0],
        s: [0.984, 0.985, 0.994, 1.004, 1.014, 1.021, 1.024] },
    };
    const s = SHAPE[ordering];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer ordering',
      reason: `${ordering} changes in place as one carrying move, ending ${ordering === 'stack' ? 'stacked' : ordering === 'pile' ? 'piled' : ordering === 'align' ? 'aligned' : ordering === 'order' ? 'in sequence' : 'in its row'} where it stands` });
  }
  // A magnitude change is one carrying move
  // in place (see assertedMagnitude):
  // doubling steps up and stays doubled,
  // tripling rises further and stays
  // threefold, multiplying spreads fuller and
  // stays multiplied, halving sinks smaller
  // and stays halved, dwindling settles low
  // and stays diminished. It ends changed,
  // never returning to its start. Scale stays
  // inside the 4% auto cap. An arc/posture/
  // ground/tremble/flow/gather/resize/hinge/
  // fracture/level/settle/tension/texture/
  // light/temperature/moisture/ageing/flame/
  // strength/cleanliness/charge/inflation/
  // edge/solution/colour/wake-sleep/works/
  // shape/ferment/tidy/appear/vanish/support/
  // lift/sag/crumple/coil/merge/gradual/
  // kitchen/blast/sorting/rebuild/trimming/
  // mixing/ordering cast already shaped the
  // scene and keeps it; oscillation below
  // still outranks it. Stillness rests it;
  // grief/fear halve it; intensity widens
  // or narrows it.
  if (magnitude && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !merge
    && !gradual && !kitchen && !blast && !sorting
    && !rebuild && !trimming && !mixing && !ordering
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 509, 0.92, 1.08);
    const SHAPE: Record<MagnitudeKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      double: { x: [-0.3, -0.3, -0.12, 0.02, 0.14, 0.2, 0.22],
        y: [0.26, 0.26, 0.12, -0.02, -0.16, -0.24, -0.28],
        r: [2.2, 2.2, 1.2, 0.3, -0.4, -0.7, -0.8],
        s: [0.972, 0.973, 0.988, 1.006, 1.022, 1.031, 1.034] },
      triple: { x: [0.34, 0.34, 0.16, 0, -0.14, -0.22, -0.26],
        y: [0.34, 0.34, 0.16, -0.04, -0.24, -0.36, -0.42],
        r: [-2.6, -2.6, -1.4, -0.3, 0.5, 0.9, 1.1],
        s: [0.966, 0.967, 0.984, 1.008, 1.028, 1.036, 1.038] },
      multiply: { x: [-0.38, -0.38, -0.18, 0.04, 0.24, 0.36, 0.42],
        y: [0.18, 0.18, 0.08, -0.02, -0.1, -0.15, -0.18],
        r: [2.8, 2.8, 1.6, 0.5, -0.4, -0.9, -1.1],
        s: [0.97, 0.971, 0.986, 1.004, 1.02, 1.03, 1.033] },
      halve: { x: [0.3, 0.3, 0.14, 0, -0.12, -0.18, -0.21],
        y: [-0.24, -0.24, -0.1, 0.04, 0.18, 0.26, 0.3],
        r: [-2.2, -2.2, -1.2, -0.2, 0.6, 1, 1.2],
        s: [1.03, 1.029, 1.014, 0.996, 0.98, 0.972, 0.969] },
      dwindle: { x: [-0.22, -0.22, -0.1, 0.02, 0.1, 0.15, 0.17],
        y: [-0.16, -0.16, -0.06, 0.05, 0.16, 0.23, 0.27],
        r: [1.8, 1.8, 1, 0.3, -0.3, -0.6, -0.8],
        s: [1.026, 1.025, 1.012, 0.996, 0.982, 0.975, 0.972] },
    };
    const s = SHAPE[magnitude];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer magnitude',
      reason: `${magnitude} changes in place as one carrying move, ending ${magnitude === 'double' ? 'doubled' : magnitude === 'triple' ? 'threefold' : magnitude === 'multiply' ? 'multiplied' : magnitude === 'halve' ? 'halved' : 'diminished'} where it stands` });
  }
  // A farm-cycle change is one carrying move
  // in place (see assertedFarm): planting
  // settles down into the soil and stays
  // planted, sowing spreads across the
  // field and stays sown, transplanting
  // lifts and resettles in its new bed,
  // harvesting sweeps in compact and stays
  // gathered, threshing beats down loose
  // and stays threshed, winnowing tosses up
  // light and stays winnowed. It ends
  // worked, never returning to its start.
  // Scale stays inside the 4% auto cap. An
  // arc/posture/ground/tremble/flow/gather/
  // resize/hinge/fracture/level/settle/
  // tension/texture/light/temperature/
  // moisture/ageing/flame/strength/
  // cleanliness/charge/inflation/edge/
  // solution/colour/wake-sleep/works/shape/
  // ferment/tidy/appear/vanish/support/
  // lift/sag/crumple/coil/merge/gradual/
  // kitchen/blast/sorting/rebuild/trimming/
  // mixing/ordering/magnitude cast already
  // shaped the scene and keeps it;
  // oscillation below still outranks it.
  // Stillness rests it; grief/fear halve
  // it; intensity widens or narrows it.
  if (farm && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !merge
    && !gradual && !kitchen && !blast && !sorting
    && !rebuild && !trimming && !mixing && !ordering
    && !magnitude
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 521, 0.92, 1.08);
    const SHAPE: Record<FarmKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      plant: { x: [-0.28, -0.28, -0.14, -0.02, 0.05, 0.09, 0.1],
        y: [-0.3, -0.3, -0.12, 0.04, 0.14, 0.19, 0.21],
        r: [-2.4, -2.4, -1.3, -0.4, 0.1, 0.3, 0.4],
        s: [0.978, 0.979, 0.99, 1.002, 1.012, 1.018, 1.02] },
      sow: { x: [-0.4, -0.4, -0.16, 0.08, 0.28, 0.38, 0.42],
        y: [-0.14, -0.14, -0.04, 0.04, 0.1, 0.13, 0.14],
        r: [2.6, 2.6, 1.4, 0.4, -0.3, -0.6, -0.7],
        s: [0.976, 0.977, 0.99, 1.004, 1.016, 1.023, 1.026] },
      transplant: { x: [-0.34, -0.34, -0.16, 0.02, 0.18, 0.26, 0.3],
        y: [0.2, 0.2, -0.08, -0.28, -0.06, 0.1, 0.16],
        r: [2.2, 2.2, 1.2, 0.2, -0.5, -0.8, -0.9],
        s: [0.984, 0.985, 0.994, 1.004, 1.012, 1.017, 1.019] },
      harvest: { x: [0.4, 0.4, 0.2, 0.02, -0.1, -0.15, -0.17],
        y: [-0.12, -0.12, -0.02, 0.07, 0.14, 0.18, 0.2],
        r: [-2.8, -2.8, -1.5, -0.5, 0.2, 0.5, 0.6],
        s: [1.02, 1.019, 1.012, 1.004, 0.997, 0.993, 0.991] },
      thresh: { x: [0.3, 0.3, 0.14, 0, -0.1, -0.15, -0.17],
        y: [-0.22, -0.22, -0.06, 0.08, 0.17, 0.22, 0.24],
        r: [3, 3, 1.6, 0.4, -0.7, -1.3, -1.6],
        s: [1.024, 1.023, 1.014, 1.004, 0.995, 0.99, 0.988] },
      winnow: { x: [-0.32, -0.32, -0.12, 0.08, 0.22, 0.29, 0.32],
        y: [0.26, 0.26, 0.08, -0.1, -0.22, -0.28, -0.3],
        r: [-2.4, -2.4, -1.2, -0.2, 0.5, 0.8, 0.9],
        s: [1.018, 1.017, 1.01, 1.002, 0.995, 0.991, 0.989] },
    };
    const s = SHAPE[farm];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer farm',
      reason: `${farm} changes in place as one carrying move, ending ${farm === 'plant' ? 'planted' : farm === 'sow' ? 'sown' : farm === 'transplant' ? 'resettled in its new bed' : farm === 'harvest' ? 'gathered' : farm === 'thresh' ? 'threshed' : 'winnowed'} where it stands` });
  }
  // A craft change is one carrying move in
  // place (see assertedCraft): weaving
  // crosses over and under and stays woven,
  // knitting loops in and stays knitted,
  // sewing steps along the seam and stays
  // sewn, stitching steps back tighter and
  // stays stitched, embroidering crosses
  // fine and stays worked, carving cuts
  // down smaller and stays carved,
  // sculpting rises into form and stays
  // sculpted, moulding presses out wider
  // and stays moulded. It ends worked,
  // never returning to its start. Scale
  // stays inside the 4% auto cap. An
  // arc/posture/ground/tremble/flow/gather/
  // resize/hinge/fracture/level/settle/
  // tension/texture/light/temperature/
  // moisture/ageing/flame/strength/
  // cleanliness/charge/inflation/edge/
  // solution/colour/wake-sleep/works/shape/
  // ferment/tidy/appear/vanish/support/
  // lift/sag/crumple/coil/merge/gradual/
  // kitchen/blast/sorting/rebuild/trimming/
  // mixing/ordering/magnitude/farm cast
  // already shaped the scene and keeps it;
  // oscillation below still outranks it.
  // Stillness rests it; grief/fear halve
  // it; intensity widens or narrows it.
  if (craft && !arc && !posture && !ground
    && !tremble && !flow && !gather && !resize && !hinge
    && !fracture && !level && !settle && !tension
    && !texture && !light && !temperature && !moisture
    && !ageing && !flame && !strength && !cleanliness
    && !charge && !inflation && !edge && !solution
    && !colour && !wakeSleep && !works && !shape
    && !ferment && !tidy && !appear && !vanish && !support
    && !lift && !sag && !crumple && !coil && !merge
    && !gradual && !kitchen && !blast && !sorting
    && !rebuild && !trimming && !mixing && !ordering
    && !magnitude && !farm
    && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 523, 0.92, 1.08);
    const SHAPE: Record<CraftKind, { x: number[];
      y: number[]; r: number[]; s: number[] }> = {
      weave: { x: [-0.36, -0.36, -0.16, 0.04, 0.2, 0.3, 0.34],
        y: [0.16, 0.16, -0.08, 0.06, -0.04, -0.1, -0.12],
        r: [2.8, 2.8, 1.2, -0.6, 0.2, -0.4, -0.6],
        s: [0.976, 0.977, 0.99, 1.004, 1.016, 1.023, 1.026] },
      knit: { x: [0.26, 0.26, 0.1, -0.04, -0.14, -0.2, -0.22],
        y: [-0.18, -0.18, 0.04, -0.06, 0.08, 0.13, 0.15],
        r: [-2.2, -2.2, -0.8, 0.6, -0.3, 0.3, 0.5],
        s: [0.982, 0.983, 0.993, 1.004, 1.013, 1.019, 1.021] },
      sew: { x: [-0.3, -0.3, -0.18, -0.02, 0.12, 0.24, 0.28],
        y: [-0.14, -0.14, 0.08, -0.08, 0.06, -0.02, 0.02],
        r: [-2, -2, 0.8, -0.8, 0.5, -0.2, 0],
        s: [0.984, 0.985, 0.994, 1.004, 1.012, 1.017, 1.019] },
      stitch: { x: [0.32, 0.32, 0.2, 0.04, -0.1, -0.2, -0.24],
        y: [0.12, 0.12, -0.08, 0.07, -0.05, 0.01, -0.02],
        r: [2.4, 2.4, -0.9, 0.9, -0.5, 0.2, 0],
        s: [0.98, 0.981, 0.992, 1.004, 1.014, 1.02, 1.022] },
      embroider: { x: [-0.24, -0.24, -0.08, 0.08, -0.02, 0.12, 0.16],
        y: [0.2, 0.2, 0.02, -0.1, 0.02, -0.08, -0.1],
        r: [-2.6, -2.6, -0.6, 1, -0.4, 0.4, 0.6],
        s: [0.986, 0.987, 0.995, 1.004, 1.01, 1.015, 1.017] },
      carve: { x: [0.34, 0.34, 0.18, 0.02, -0.1, -0.16, -0.18],
        y: [-0.26, -0.26, -0.08, 0.06, 0.14, 0.19, 0.21],
        r: [-3, -3, -1.4, -0.2, 0.5, 0.8, 0.9],
        s: [1.026, 1.025, 1.016, 1.005, 0.996, 0.991, 0.989] },
      sculpt: { x: [-0.28, -0.28, -0.12, 0.02, 0.12, 0.18, 0.2],
        y: [0.28, 0.28, 0.1, -0.06, -0.16, -0.22, -0.24],
        r: [2.4, 2.4, 1.1, 0.1, -0.5, -0.8, -0.9],
        s: [0.974, 0.975, 0.989, 1.005, 1.018, 1.026, 1.029] },
      mould: { x: [-0.38, -0.38, -0.18, 0.04, 0.22, 0.32, 0.36],
        y: [-0.22, -0.22, -0.04, 0.08, 0.14, 0.18, 0.19],
        r: [2.6, 2.6, 1.3, 0.3, -0.4, -0.7, -0.8],
        s: [0.972, 0.973, 0.988, 1.005, 1.019, 1.028, 1.031] },
    };
    const s = SHAPE[craft];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.42, 0.58, 0.74, 0.88, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y), rotation: keys(s.r),
      scale: s.s.map((value, i) => ({
        at: at[i],
        value: +(1 + Math.max(-0.04,
          Math.min(0.04, (value - 1) * amp))).toFixed(4),
        easing: 'smooth' as const })),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer craft',
      reason: `${craft} changes in place as one carrying move, ending ${craft === 'weave' ? 'woven' : craft === 'knit' ? 'knitted' : craft === 'sew' ? 'sewn' : craft === 'stitch' ? 'stitched' : craft === 'embroider' ? 'worked' : craft === 'carve' ? 'carved' : craft === 'sculpt' ? 'sculpted' : 'moulded'} where it stands` });
  }
  // Paired-direction oscillation is one carrying move on
  // its own axis, returning near its start (see
  // assertedOscillation) — it outranks the arc/journey cast
  // the bare verb earned ("turned round and round" is not a
  // turnaround reversal, "drifted in and out" is not a
  // one-way journey, "bounced up and down" falls as well as
  // rises). Stillness rests it; grief/fear halve it; the
  // line's intensity widens or narrows the swing.
  if (oscillation && !stillness.subject) {
    const amp = (heavyLine ? 0.5 : 1)
      * loopIntensityFactor(subjectClause, 1.25, 0.75)
      * seedFactor(caption, 131, 0.92, 1.08);
    const SHAPE: Record<OscillationKind, { x: number[];
      y: number[]; r: number[] }> = {
      'back-forth': { x: [0, 0, 1.15, -1.15, 0.5, 0],
        y: [0, 0, -0.25, -0.25, -0.1, 0],
        r: [0, 0, 1.4, -1.4, 0.6, 0] },
      'side-side': { x: [0, 0, 0.9, -0.9, 0.4, 0],
        y: [0, 0, 0, 0, 0, 0], r: [0, 0, 2.2, -2.2, 0.9, 0] },
      'up-down': { x: [0, 0, 0, 0, 0, 0],
        y: [0, 0, -1.15, 0.85, -0.45, 0],
        r: [0, 0, -1.2, 0.8, -0.4, 0] },
      'in-out': { x: [0, 0, 1.25, -0.45, 0.65, 0],
        y: [0, 0, -0.2, 0, -0.1, 0], r: [0, 0, 0, 0, 0, 0] },
      'round-round': { x: [0, 0, 0.35, -0.35, 0.15, 0],
        y: [0, 0, -0.3, 0.1, -0.1, 0],
        r: [0, 0, 6, -4, 2.5, 0] },
    };
    const s = SHAPE[oscillation];
    const holdAt = Math.max(0.16, Math.min(0.3, cueFrac));
    const at = [0, holdAt, 0.45, 0.65, 0.85, 1];
    const keys = (vals: number[]) => vals.map((value, i) => ({
      at: at[i], value: +(value * amp).toFixed(3),
      easing: 'smooth' as const }));
    tracks = normalizeTracks({
      x: keys(s.x), y: keys(s.y),
      ...(s.r.some(v => v !== 0) ? { rotation: keys(s.r) } : {}),
    });
    operations.push({owner:'pulsecut',capability: 'MotionComposer oscillation',
      reason: `${oscillation} swings on its own axis as one carrying move, returning near its start` });
  }
  if (holds)
    operations.push({owner:'pulsecut',capability: 'MotionComposer hold', reason: input.voicePause
      ? `settles on the cue, rests through the voice pause ${input.voicePause.startSec}s-${input.voicePause.endSec}s, resumes as the voice resumes`
      : input.voicePause === null
        ? 'voice never pauses, so the rest stays short — holding against continuous speech reads frozen'
        : `settles on the cue then holds still ${(holdEnd - cueFrac).toFixed(2)} of the scene while the eye reads; no forced drift` });
  if (journey || returning || descend || ascend || vertical)
    operations.push({owner:'pulsecut',capability: 'MotionComposer direction', reason: vertical ? `asserted vertical direction travels ${vertical} through the scene, entrance track exit one move`
      : returning ? 'return travels back against the journey direction'
      : journey ? 'journey travels sideways through the scene'
      : descend ? 'descent keeps sinking through the scene' : 'rising line keeps lifting through the scene' });
  else if (living)
    operations.push({owner:'pulsecut',capability: 'MotionComposer living motion', reason: 'one carrying move: the slow living loop alone, no drift/bob tracks stacked under it, no zoom' });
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
  const emphasisAmp = meaning.emotion === 'urgent'
    ? urgencyEmphasisAmp(subjectClause, subjectKind) : 0;
  if (emphasisAmp > 0) {
    tracks = emphasisTracks(tracks, input.cueSec, duration,
      emphasisAmp
      * (input.voiceEnergy == null ? 1 : 0.6 + input.voiceEnergy * 0.8));
    operations.push({owner:'pulsecut',capability: 'MotionComposer', reason: `anticipation, settle, earned emphasis +${(emphasisAmp * 100).toFixed(1)}% on the spoken cue word at the line's urgency strength (${meaning.emotion}/${meaning.intent})` });
  } else {
    operations.push({owner:'pulsecut',capability: 'MotionComposer', reason: meaning.emotion === 'urgent'
      ? 'anticipation and settle only — the line denies its urgency, so the world does not swell'
      : `anticipation and settle only — no emphasis pulse, a ${meaning.emotion} line does not swell the world` });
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
  const presetWord = firstAssertedWord(subjectClause, [
    ['measured-growth', /^(?:grow|grows|growing|grew|rise|rises|rising|rose|increase|increases|increased|bigger|taller)$/],
    ['measured-decline', /^(?:shrink|shrinks|shrank|decline|declines|declined|falling|fell|dropped|fewer|disappear|disappears|disappeared|fading|faded)$/],
    ['anticipatory-accent', /^(?:suddenly|instead|turned|changed|became)$/],
    ['gentle-oscillation', /^(?:swings|swung|alternating|alternates|alternated)$/],
  ] as const);
  // Oscillation phrases carry no verb of their own; they count
  // only with no denial/future before them ("the swing did
  // not move, back and forth nothing went" does not oscillate).
  const oscillationPhrase = /\b(?:back and forth|again and again)\b/i.exec(subjectClause);
  const magnitudePhrase = /\b(more|less) and \1\b/i.exec(subjectClause);
  const presetId = stillness.subject ? null : presetWord
    ?? (magnitudePhrase
      && !/\b(?:not|never|no|will|would|hoped|waited)\b/i.test(subjectClause.slice(0, magnitudePhrase.index))
      ? (magnitudePhrase[1].toLowerCase() === 'more' ? 'measured-growth' : 'measured-decline')
      : oscillationPhrase
      && !/\b(?:not|never|no|will|would|hoped|waited)\b/i.test(subjectClause.slice(0, oscillationPhrase.index))
      ? 'gentle-oscillation'
      : meaning.intent === 'list' ? 'double-accent' : null);
  if (presetId) {
    // Size and speed at the line's own intensity (see
    // magnitudeIntensityFactor): a sharp rise lands sooner
    // and swells to the zoom cap, a slow growth barely
    // swells and takes its time, and a neutral line shades
    // by seed so neighbouring growth scenes are not one
    // identical +4.0% swell. The 4% auto-scale cap still
    // bounds every peak (owner: too much zoom).
    const magFactor = magnitudeIntensityFactor(subjectClause);
    const PRESET_SPAN: Record<string, number> = {
      'measured-growth': 1.2, 'measured-decline': 1.2,
      'anticipatory-accent': 0.8, 'gentle-oscillation': 1.6,
      'double-accent': 1.1,
    };
    const spanFactor = magFactor > 1 ? 0.7
      : magFactor < 1 ? 1.5 : seedFactor(caption, 73, 0.92, 1.08);
    const fitted = fitMotionPreset(presetId, {
      clipDuration: duration,
      duration: (PRESET_SPAN[presetId] ?? 1.2) * spanFactor,
      intensity: meaning.emotion === 'urgent' ? 1.15 : 0.9,
    });
    // An anticipatory accent is secondary: it must
    // not replace a carrying state-change scale
    // track that ends changed (leaves turned red
    // stay red, they do not pulse back to rest).
    if (fitted?.scale
      && !(presetId === 'anticipatory-accent' && tracks.scale)
      // "Fell asleep" is not a magnitude decline:
      // the sleep scale track ends asleep and the
      // decline preset must not replace it.
      && !(wakeSleep && tracks.scale)
      // Disappearing/fading is not a magnitude
      // decline either: the vanish scale track
      // ends gone and the decline preset must
      // not replace it.
      && !(vanish && tracks.scale)
      // "Grew shorter" is not measured growth: the
      // shorten scale track ends short and the growth
      // preset must not replace it. "Grew shallower"
      // is the same reading.
      && !((resize === 'shorten' || resize === 'shallow')
        && tracks.scale)) {
      // Preset amplitudes are authored for a single object the
      // user picks (+16% growth, +12% accent, +9% double beat).
      // Auto-cast onto the full-frame world that is the "too
      // much zoom / forcibly animated" the owner rejected, so
      // the auto path keeps the shape but damps deviation from
      // rest — under the cap for a neutral line, so intensity
      // has room to read. Manual preset choice is untouched.
      const damp = 0.24 * magFactor * seedFactor(caption, 79, 0.94, 1.06);
      const damped = fitted.scale.map(k => ({
        ...k, value: +(1 + (k.value - 1) * damp).toFixed(4),
      }));
      tracks = normalizeTracks({ ...tracks, scale: damped });
      operations.push({owner:'pulsecut',capability: 'MotionPresetLibrary', reason: `"${presetId}" fitted to the scene by meaning at the line's intensity (x${magFactor}), amplitude damped for the full-frame world` });
    } else if (fitted?.rotation && !tracks.rotation) {
      // Gentle oscillation is a rotation preset; only scale
      // used to be applied, so a swing/alternation line cast
      // the preset and then moved nothing at all. Same damping,
      // at the line's intensity: a gentle swing barely tilts
      // and takes its time, a sudden one answers wider, sooner.
      const damp = 0.35 * magFactor * seedFactor(caption, 79, 0.94, 1.06);
      const damped = fitted.rotation.map(k => ({
        ...k, value: +(k.value * damp).toFixed(3),
      }));
      tracks = normalizeTracks({ ...tracks, rotation: damped });
      operations.push({owner:'pulsecut',capability: 'MotionPresetLibrary', reason: `"${presetId}" fitted to the scene by meaning at the line's intensity (x${magFactor}), amplitude damped for the full-frame world` });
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
      operations.push({owner:'pulsecut',capability: 'MotionChoreographyLibrary', reason: 'cause-response: subject accents, relation answers' });
    }
  }
  // Joy's pop entrance is the gesture; a second spring scale
  // track on the full-frame world was the same zoom pulse again
  // (owner 2026-12-24 evening), so MotionDynamics stands down.
  // MotionValidation: no invalid track ever reaches the stage.
  if (validateMotionTracks(tracks).length) {
    tracks = normalizeTracks({ x: tracks.x, y: tracks.y });
    operations.push({owner:'pulsecut',capability: 'MotionValidation', reason: 'invalid tracks repaired before the stage' });
  }
  operations.push({owner:'pulsecut',capability: 'DepthMotion', reason: 'parallax planes: pattern behind, subject mid, text front' });
  operations.push({owner:'pulsecut',capability: 'CameraMotion', reason: 'framing move executed from the CameraIntelligence cast' });

  const loop = earnedLoop(subjectClause, subjectKind);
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
  const subjectLiving = !heavyLine && !stillness.subject;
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
  const nature = motionNatureOf(subjectClause, subjectKind);
  const natureLoops = LOOP_BY_NATURE[nature]
    .filter(l => l !== deniedChannel);
  const genericLoop: LoopAnimation = nature === 'generic'
    ? (meaning.intent === 'comparison' ? 'bob'
      : meaning.intent === 'question' ? 'sway' : 'float')
    : natureLoops[0] ?? 'float';
  // A subject the line itself stops does not keep an earned
  // loop either ("the heart stopped" does not heartbeat on).
  const subjectLoop: LoopAnimation = stillness.subject ? 'none'
    : loop !== 'none' ? loop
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
  // The generic
  // breath also runs at the object's own weight (nature
  // tempo): a mountain pulse is slower than a candle shimmer
  // in the same line, capped so lively natures stay a breath,
  // never a jiggle.
  const subjectTempo = TEMPO_BY_NATURE[nature];
  // Earned pace is the KIND's own, at the line's intensity —
  // not 1/pace for everything (probe 2026-12-25: slow heart,
  // fast heart, soft drum, loud drum, gentle sea, violent
  // sea all looped at exactly 0.91). A bee's hover is lively,
  // deep water and starlight are slow, a heart keeps its
  // beat; heavy words quicken, light words slow, and a small
  // seed shade keeps neighbouring earned scenes off one
  // tempo. Capped so urgency + intensity never jiggles.
  const EARNED_LOOP_FACTOR: Partial<Record<SubjectKind, number>> = {
    bee: 1.18, heart: 1.02, music: 1.0, volcano: 0.95,
    solar: 0.92, glowfish: 0.92, sea: 0.9, diver: 0.9,
    forest: 0.9, farm: 0.9, space: 0.85, marsmap: 0.85,
    submarine: 0.82, snailfish: 0.78,
  };
  const subjectLoopSpeed = loop !== 'none'
    ? +Math.min(1.75, Math.max(0.42, (1 / pace)
      * (subjectKind ? EARNED_LOOP_FACTOR[subjectKind] ?? 1 : 1)
      * loopIntensityFactor(
        subjectClauseCaption(caption, input.subjectText), 1.3, 0.8)
      * seedFactor(caption, 37, 0.94, 1.06))).toFixed(2)
    : +Math.min(0.62, (1 / pace) * 0.55
      * seedFactor(caption, 31, 0.88, 1.12) * subjectTempo.loop
      // The living breath keeps the line's spoken speed too,
      // mildly: a rushing subject breathes quicker than a
      // strolling one, never a jiggle (cap above).
      * (travelSpeed > 1 ? 1.15 : travelSpeed < 1 ? 0.85 : 1)).toFixed(2);
  if (subjectLoop !== 'none')
    operations.push({owner:'pulsecut',capability: 'entrance/exit/loop + easing',
      reason: `subject object lives in the hold (${subjectLoop}), offset from the relation loop — primary object never frozen` });

  const phys = physicsFor(caption, meaning);
  if (phys.physics && input.hasRelation)
    operations.push({owner:'pulsecut',capability: 'PhysicsMotion', reason: phys.reason! });

  const part = particlesFor(caption, subjectKind, seed + index * 131, accent);
  if (part.particles) {
    // ParticleEmission budget for her low-end machine: the
    // atmosphere stays, the count never hurts playback.
    const budget = decidePerformanceBudget({ canvasWidth: 1280, canvasHeight: 720, deviceTier: 'low', requestedCount: part.particles.count });
    part.particles = { ...part.particles, count: Math.min(part.particles.count, budget.recommendedCount),
      speed: +(part.particles.speed * (input.story ? Math.min(1.6, Math.max(0.4, input.story.particleSpeed)) : 1)).toFixed(2) };
    operations.push({owner:'pulsecut',capability: 'ParticleForge', reason: part.reason! });
    operations.push({owner:'pulsecut',capability: 'ParticleEmission', reason: 'low-tier performance budget caps the count' });
  }

  // Data/Geo graphics carry the line's own numbers/places, so
  // they outrank a generic relation object; concept graphics
  // yield to a real relation object already in the scene.
  const rawGraphic = graphicFor(caption, meaning, duration);
  const graphic = rawGraphic && input.hasRelation
    && !rawGraphic.kind.startsWith('dm-') && !rawGraphic.kind.startsWith('gm-')
    ? undefined : rawGraphic;
  if (graphic) operations.push({
    owner:'pulsecut',capability: graphic.kind.startsWith('gm-') ? 'GeoMotion' : graphic.kind.startsWith('dm-') ? 'DataMotion' : 'AnimatedGraphics',
    reason: graphic.reason,
  });

  // Exit first: the hero reveal is budgeted against the type
  // exit window, so type lands and holds before it leaves.
  const exitTiming = exitTimingFor(caption, meaning, duration, input.outgoingTransition ?? 'cut', subjectKind, input.relationKind ?? null, subjectClause);
  const heroTiming = heroRevealPlan({
    hero: input.hero, cueSec: input.cueSec, duration, meaning,
    caption, exitSec: exitTiming.typeSec });
  // Type cast (owner verdict 2026-12-24 21:41 IST, motion
  // same every scene): emotion/intent sets the FAMILY, the
  // subject's nature picks inside it — joyful candle scales
  // up like light, joyful letter flips like a page, joyful
  // mountain drops and settles; urgent train slides, urgent
  // river wipes. Neutral/sad/fear type still only fades
  // (forced-animation rule), question still focuses,
  // comparison still slides, figures still count.
  const typeNature = motionNatureOf(subjectClause, subjectKind);
  const JOY_TYPE: Record<MotionNature, string> = {
    water: 'rise', light: 'scale', heavy: 'drop',
    vehicle: 'slide', living: 'rise', plant: 'rise',
    paper: 'flip', rotating: 'flip', machine: 'scale',
    built: 'rise', generic: 'rise',
  };
  const URGENT_TYPE: Record<MotionNature, string> = {
    water: 'wipe', light: 'scale', heavy: 'drop',
    vehicle: 'slide', living: 'scale', plant: 'scale',
    paper: 'flip', rotating: 'scale', machine: 'slide',
    built: 'scale', generic: 'scale',
  };
  const headlineType = normalizeTypeMotion({
    effect: /\d/.test(input.hero) ? 'counter'
      : meaning.intent === 'question' ? 'focus'
      : meaning.intent === 'comparison' ? 'slide'
      : meaning.emotion === 'joy' ? JOY_TYPE[typeNature]
      : meaning.emotion === 'urgent' ? URGENT_TYPE[typeNature]
      : meaning.emotion === 'wonder' ? 'gradient'
      : 'fade',
    // Short heroes reveal per character (each letter lands);
    // long heroes per word — character stagger on a long line
    // reads as noise and delays the meaning. Duration+stagger
    // come from ONE reveal budget (heroRevealPlan) so the hero
    // lands on its spoken word instead of starting there.
    split: heroTiming.split,
    duration: heroTiming.typeDurationSec,
    stagger: heroTiming.staggerSec,
    // Travel shaded per line inside the gentle cap — the
    // same 12px every scene was its own metronome.
    distance: +seedFactor(caption, 41, 9, 12).toFixed(1),
    reverse: false, accent, startValue: 0,
  })!;
  // Eyebrow arrives first and quiet, but not identically:
  // water wipes in, paper types in, a vehicle slides in,
  // living things rise; grief/fear and heavy/generic lines
  // keep the plain fade. Travel stays inside the gentle cap.
  const EYEBROW_TYPE: Record<MotionNature, string> = {
    water: 'wipe', light: 'type', heavy: 'fade',
    vehicle: 'slide', living: 'rise', plant: 'rise',
    paper: 'type', rotating: 'type', machine: 'slide',
    built: 'wipe', generic: 'fade',
  };
  const eyebrowType = normalizeTypeMotion({
    effect: meaning.emotion === 'sad' || meaning.emotion === 'fear'
      ? 'fade' : EYEBROW_TYPE[typeNature],
    split: 'word', duration: heroTiming.eyebrowDurationSec,
    stagger: +seedFactor(caption, 43, 0.02, 0.045).toFixed(3),
    distance: +seedFactor(caption, 47, 4, 6).toFixed(1),
    reverse: false, accent, startValue: 0,
  })!;
  planKineticReveal(input.hero, {
    split: heroTiming.split === 'character' ? 'grapheme' : 'word' });
  // MotionTiming sanity: the budgeted reveal must sit inside
  // what the timing engine earns for this travel/energy.
  decideDuration({ distancePx: 60, energy: meaning.emotion === 'urgent' ? 0.9 : 0.5 });
  scheduleStagger({ count: Math.max(1, segmentGraphemes(input.hero).length), itemDurationSec: 0.5 });
  operations.push({owner:'pulsecut',capability: 'TypeKinetic + MotionTiming', reason: `reveal budgeted ${heroTiming.revealSec}s, lands ${heroTiming.landSec}s on the spoken word, then holds` });
  operations.push({owner:'pulsecut',capability: 'TypeMotion', reason: `headline "${headlineType.effect}" by ${typeNature} nature inside the ${meaning.emotion} family, eyebrow "${eyebrowType.effect}" first` });

  // MotionGraph: velocity shapes cast on every track segment.
  tracks = snapTrackTimes(castGraphCurves(tracks, cueFrac, meaning), duration);
  operations.push({owner:'pulsecut',capability: 'MotionGraph', reason: 'bezier velocity cast per segment: anticipate into the cue, cinematic settle out; keyframes snapped to the 60fps rendering grid' });

  // CameraIntelligence cast (comfort-capped in castCamera).
  const camera = castCamera({
    caption, meaning, index, total: input.total ?? index + 1,
    subjectCount: (subjectKind ? 1 : 0) + (input.hasRelation ? 1 : 0) + (graphic ? 1 : 0),
    hasGraphic: !!graphic, song: !!input.song, previous: input.previousCameraPlan,
    previousPanSign: input.previousPanSign, story: input.story,
  });
  operations.push({owner:'pulsecut',capability: 'CameraIntelligence', reason: camera.reason });

  // One screen speed: camera + subject balanced together, then
  // audited on the 60fps grid the render will actually use.
  const capped = capAutoSubjectScale(tracks);
  if (capped.capped) {
    tracks = capped.tracks;
    operations.push({owner:'pulsecut',capability: 'MotionComposer scale budget',
      reason: `auto subject scale peaked at ${(capped.peakBefore * 100).toFixed(0)}% — capped to 4% so the full-frame world never swells (owner: too much zoom)` });
  }
  const balanced = balanceCombinedMotion(tracks, camera.motion);
  if (balanced.damped) {
    tracks = balanced.tracks;
    // The budget may damp the camera tilt itself (descent/rise
    // verb reversal) — the balanced camera is what ships.
    camera.motion = balanced.camera;
    operations.push({owner:'pulsecut',capability: 'MotionComposer combined-motion budget', reason: balanced.reason! });
  }
  const spikeRepair = repairMotionSpikes(tracks, duration);
  if (spikeRepair.repaired) {
    tracks = spikeRepair.tracks;
    operations.push({owner:'pulsecut',capability: 'MotionValidation spike repair',
      reason: `velocity spike re-timed toward constant screen speed; max step ${spikeRepair.before.maxStepPct}% -> ${spikeRepair.after.maxStepPct}%/frame, endpoints and cue kept` });
  }
  const smoothness = auditMotionSmoothness(tracks, duration);
  operations.push({owner:'pulsecut',capability: 'MotionValidation 60fps audit',
    reason: `${smoothness.frames} rendered frames sampled; max step ${smoothness.maxStepPct}%/frame, ${smoothness.spikes} velocity spikes` });

  operations.push({owner:'pulsecut',capability: 'entrance/exit/loop + easing', reason: exitTiming.reason });
  const entranceTiming = entranceTimingFor(meaning, duration, exitTiming);
  operations.push({owner:'pulsecut',capability: 'entrance/exit/loop + easing', reason: entranceTiming.reason });
  // Per-line timing shade: every calm scene used to arrive in
  // exactly 0.9s and leave in exactly 0.383s — same tempo,
  // scene after scene. Durations shade a few percent by line
  // hash, re-fitted through the same entrance budget so a
  // short scene still settles and holds before its exit, and
  // snapped to the 60fps grid. Heavy lines keep their exact
  // slow timing; stillness is not shaded.
  const heavyTiming = meaning.emotion === 'sad' || meaning.emotion === 'fear';
  // Nature tempo (see TEMPO_BY_NATURE): the seed shade varied
  // duration by line, but a candle pop and a mountain settle
  // in the same line still took the identical window. Each
  // layer now arrives/leaves at its own weight — light quick,
  // heavy slow — re-fitted through the same entrance budget.
  // Heavy lines keep their exact slow timing, unshaded.
  const relationTempo = input.relationKind
    ? motionTempoOf(caption, input.relationKind)
    : TEMPO_BY_NATURE.generic;
  // Stillness owns the arrival and the leave too, not only
  // the loop (probe 2026-12-25: "everything was still" slid
  // the subject in and out and rotated the companion in,
  // "the bus stopped" travelled in sideways, "the silent
  // bell" slid in and out — only their loops rested). A
  // still owner fades in and out, slowly; the living cast
  // beside it keeps its own entrance/exit, and a transition
  // carrying the frame still holds it to the cut.
  const subjectStill = stillness.subject || stillness.scene;
  const relationStill = stillness.relation || stillness.scene;
  const subjectExitAnimation: ExitAnimation =
    exitTiming.subjectAnimation === 'none' || !subjectStill
      ? exitTiming.subjectAnimation : 'fade-out';
  const relationExitAnimation: ExitAnimation =
    exitTiming.relationAnimation === 'none' || !relationStill
      ? exitTiming.relationAnimation : 'fade-out';
  // Subject arrival/leave hear its own clause's intensity,
  // same mild factors as a companion's: a rushed subject
  // arrives/leaves sooner, a drifting one later, a neutral
  // subject beside a storm neighbour neither. Stillness
  // and grief/fear keep their exact timing.
  const subjectIntensityCaption = subjectClauseCaption(caption,
    input.subjectText);
  const subjectIntensityLive = !heavyTiming && !subjectStill;
  const subjectEntranceIntensity = subjectIntensityLive
    ? loopIntensityFactor(subjectIntensityCaption, 0.88, 1.12) : 1;
  const subjectExitIntensity = subjectIntensityLive
    ? loopIntensityFactor(subjectIntensityCaption, 0.9, 1.1) : 1;
  const subjectEntranceSec = heavyTiming ? entranceTiming.subjectSec
    : fitEntranceDuration(entranceTiming.subjectSec
      * seedFactor(caption, 41, 0.9, 1.1) * subjectTempo.entrance
      * (subjectStill ? 1.15 : subjectEntranceIntensity),
      0.15, duration, exitTiming.subjectSec);
  // Relation arrival/leave hear its OWN clause too, not only
  // its living loop. Probe 2026-12-25: naming the relation
  // slowed the calm forest's loop beside a rushed boat
  // (0.46 -> 0.34) yet its entrance stayed 0.933s and its
  // exit 0.55s, identical to the whole-caption cast — the
  // neighbour's rush still brought it in and took it out.
  // Same mild factors as a companion's arrival/leave; a
  // still relation rests at its exact slow fade and grief/
  // fear keep their exact timing, neither quickened by a
  // neighbour clause. The unshaded base windows ride along
  // in the plan so tertiary/extra layers scale from the
  // base, never inheriting the relation clause's calm.
  const relationIntensityCaption = ownClauseCaption(caption,
    input.relationText);
  const relationIntensityLive = input.hasRelation
    && !heavyTiming && !relationStill;
  const relationEntranceIntensity = relationIntensityLive
    ? loopIntensityFactor(relationIntensityCaption, 0.88, 1.12) : 1;
  const relationExitIntensity = relationIntensityLive
    ? loopIntensityFactor(relationIntensityCaption, 0.9, 1.1) : 1;
  const relationEntranceBaseSec = heavyTiming
    ? entranceTiming.relationSec
    : fitEntranceDuration(entranceTiming.relationSec
      * seedFactor(caption, 43, 0.9, 1.1) * relationTempo.entrance
      * (relationStill ? 1.15 : 1),
      0.15, duration, exitTiming.relationSec);
  const relationEntranceSec = relationEntranceIntensity === 1
    ? relationEntranceBaseSec
    : fitEntranceDuration(entranceTiming.relationSec
      * seedFactor(caption, 43, 0.9, 1.1) * relationTempo.entrance
      * relationEntranceIntensity,
      0.15, duration, exitTiming.relationSec);
  const subjectExitBaseSec = heavyTiming ? exitTiming.subjectSec
    : snapFrameTime(Math.max(0.24, exitTiming.subjectSec
      * seedFactor(caption, 47, 0.9, 1.05) * subjectTempo.exit
      * (subjectStill ? 1.1 : 1)));
  const subjectExitSec = subjectExitIntensity === 1
    ? subjectExitBaseSec
    : snapFrameTime(Math.max(0.24, exitTiming.subjectSec
      * seedFactor(caption, 47, 0.9, 1.05) * subjectTempo.exit
      * subjectExitIntensity));
  // Base floor is the subject's UNSHADED leave, so tertiary/
  // extra layers never inherit the subject clause's calm;
  // the relation's own leave still floors on the shaded
  // subject leave, keeping subject-lingers-last.
  const relationExitBaseSec = heavyTiming ? exitTiming.relationSec
    : snapFrameTime(Math.max(subjectExitBaseSec, exitTiming.relationSec
      * seedFactor(caption, 53, 0.92, 1.05) * relationTempo.exit
      * (relationStill ? 1.1 : 1)));
  const relationExitSec = relationExitIntensity === 1
    ? relationExitBaseSec
    : snapFrameTime(Math.max(subjectExitSec, exitTiming.relationSec
      * seedFactor(caption, 53, 0.92, 1.05) * relationTempo.exit
      * relationExitIntensity));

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
  const subjectEntrance = subjectStill
    ? { animation: 'fade' as const, easing: 'ease-in-out' as const }
    : entranceStacks
    ? { animation: freeEntrance, easing: 'ease-out' as const }
    : { animation: ent.animation, easing: ent.easing };
  if (subjectEntrance.animation !== ent.animation)
    operations.push({owner:'pulsecut',capability: 'MotionComposer one carrying move',
      reason: `subject tracks already move in the ${ent.animation} channel during the entrance window (scale ${(winScaleDev * 100).toFixed(1)}%, rotation ${winRotDev.toFixed(1)}deg, travel ${winDx.toFixed(1)}/${winDy.toFixed(1)}); entrance arrives on the free ${freeEntrance} channel instead of stacking or fading` });

  // LyricMotion: song flow only — explainer captions never get it.
  const lyric = input.song ? castLyricMotion({
    caption, meaning, index, base: input.lyricBase, accent,
    previousLayout: input.previousLyricLayout, repeatOf: input.lyricRepeatOf,
  }) : undefined;
  if (lyric) operations.push({owner:'pulsecut',capability: 'LyricMotion', reason: lyric.reason });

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
  const relationLiving = !heavyLine && !stillness.scene && !stillness.relation;
  const tertiaryLiving = !heavyLine && !stillness.scene;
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
          ownText: input.relationText, avoidLoop: [subjectLoop],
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
  // The companion answers at ITS weight, not the subject's:
  // its kind reaches the follow-through cast (heavy lags
  // small/slow, light answers quick), unknown kind generic.
  const relationRaw = input.hasRelation && !phys.physics && loop === 'none' && relationLoop !== 'sway' && !entranceIsGesture && !relationStill
    ? repairMotionSpikes(followThroughTracks(cueFrac, meaning, 1, duration, caption,
      input.relationKind ? motionNatureOf(caption, input.relationKind) : 'generic'), duration).tracks : undefined;
  // Grief/fear follow-through is stillness (empty tracks): that
  // is not a carrying move, so the entrance cast carries it.
  const relationTracks = hasKeys(relationRaw) ? relationRaw : undefined;
  if (relationTracks)
    operations.push({owner:'pulsecut',capability: 'MotionComposer follow-through', reason: 'relation object answers the cue in the verb\u2019s own move (grow/shrink/turn/tilt), never the same zoom pulse' });
  else if (relationLoop !== 'none')
    operations.push({owner:'pulsecut',capability: 'MotionComposer one carrying move', reason: `relation object lives on its own ${relationLoop} loop, offset from the subject loop; no follow-through stacked on it` });
  // The mechanism answers at its own family weight too, and
  // no longer shares the relation layer's exact shade in the
  // same scene (same caption seed, strength 0.7 only).
  const graphicNature: MotionNature = !graphic ? 'generic'
    : /^(?:orbit|atom|dna|gears|turbine|radar|scale)$/.test(graphic.kind) ? 'rotating'
    : /^(?:heart|battery|solar)$/.test(graphic.kind) ? 'light'
    : /^(?:wave|water-cycle)$/.test(graphic.kind) ? 'water'
    : graphic.kind === 'forest' ? 'plant'
    : graphic.kind === 'traffic' || graphic.kind === 'rocket' ? 'vehicle'
    : graphic.kind.startsWith('dm-') || graphic.kind.startsWith('gm-') ? 'paper'
    : 'machine';
  const graphicRaw = graphic && !phys.physics && !stillness.scene
    ? repairMotionSpikes(followThroughTracks(cueFrac, meaning, 0.7, duration, caption,
      graphicNature), duration).tracks : undefined;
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
    operations.push({owner:'pulsecut',capability: 'MotionComposer one carrying move',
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
    if (relationStill)
      return { animation: 'fade', easing: 'ease-in-out' };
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
          ownText: input.relationText,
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
      relationSec: relationExitSec, subjectAnimation: subjectExitAnimation,
      relationAnimation: relationExitAnimation, reason: exitTiming.reason },
    operations,
    // Left side anticipates the claim; right side answers it
    // when its word lands — each by its own clause's verb,
    // never both sides copying one whole-caption move
    // (comparisonMotionFor).
    comparison: stillness.scene
      ? { left: {}, right: {} }
      : comparisonMotionFor(caption, cueFrac, meaning, duration),
    stillness: { ...stillness, scene: stillness.scene || heavyLine },
    subject: {
      animation: subjectEntrance.animation, easing: subjectEntrance.easing,
      entranceDuration: subjectEntranceSec,
      loopAnimation: subjectLoop, loopSpeed: subjectLoopSpeed,
      exitAnimation: subjectExitAnimation, exitDuration: subjectExitSec,
      depthMotion: { factor: depthFactor({ factor: input.story ? 0.3 + input.story.parallax.background * 0.5 : 0.55 }) },
      motionTracks: tracks,
    },
    relation: {
      // Uncarried relation arrives from its own side, never a
      // copy of the subject's entrance (see relationEntrance).
      animation: relationEntrance.animation,
      easing: relationEntrance.easing,
      entranceDuration: relationEntranceSec,
      entranceBaseDuration: relationEntranceBaseSec,
      exitBaseDuration: relationExitBaseSec,
      // One primary motion per layer: when PhysicsMotion owns
      // the relation object, no loop fights it (jitter source).
      loopAnimation: relationLoop, // no forced float
      // Generic companion loop: same slow breath as the subject
      // (0.5 pace factor, offset period so layers never sync),
      // at the COMPANION's own nature tempo — the old speed
      // keyed off the SUBJECT kind, so a forest beside a
      // mountain breathed at mountain pace and a lighthouse
      // beside a boat at boat pace.
      loopSpeed: +Math.min(0.62, (1 / pace) * 0.5
        * seedFactor(caption, 59, 0.97, 1.12) * relationTempo.loop
        // Its own clause's intensity, mildly — the relation
        // loop was the one companion life that heard no
        // intensity at all (extra/tertiary already did).
        * loopIntensityFactor(
          ownClauseCaption(caption, input.relationText),
          1.18, 0.88)).toFixed(2),
      exitAnimation: relationExitAnimation, exitDuration: relationExitSec,
      physicsMotion: input.hasRelation ? phys.physics : undefined,
      motionTracks: relationTracks,
      depthMotion: { factor: depthFactor({ factor: input.story ? 0.8 + input.story.parallax.foreground * 0.7 : 1.35 }) },
    },
    tertiary: (() => {
      // Known third kind casts by its own nature (probe:
      // tertiary sway 11/16 scenes by complement elimination).
      const own = input.tertiaryKind && tertiaryLiving
        ? companionMotionFor({ kind: input.tertiaryKind, caption,
            ownText: input.tertiaryText,
            avoidEntrance: [subjectEntrance.animation, relationEntrance.animation],
            avoidLoop: [subjectLoop, relationLoop],
            avoidExit: [subjectExitAnimation, relationExitAnimation],
            deniedLoop: loop === 'none' ? deniedChannel : undefined })
        : null;
      // Third layer at its own nature tempo too — the loop
      // factor used to be one constant 0.46 whatever it was.
      const t = own
        ? { ...own, loopSpeedFactor: 0.46 * own.loopFactor }
        : tertiaryMotionFor({
        animation: relationEntrance.animation,
        loopAnimation: relationLoop,
        exitAnimation: relationExitAnimation,
        subjectAnimation: subjectEntrance.animation,
        subjectLoopAnimation: subjectLoop,
        subjectExitAnimation: subjectExitAnimation,
        still: !tertiaryLiving,
        deniedLoop: loop === 'none' ? deniedChannel : undefined,
        nature,
      }, meaning.emotion, index);
      return {
        animation: t.animation, easing: t.easing,
        // Base window, not the relation's intensity-shaded
        // one: the third layer hears its own clause (own
        // factor), never the relation clause's calm.
        entranceDuration: +(relationEntranceBaseSec
          * seedFactor(caption, 61, 1.05, 1.2)
          * (own?.entranceFactor ?? 1)).toFixed(3),
        loopAnimation: t.loopAnimation,
        loopSpeed: +Math.min(0.62, (1 / pace) * t.loopSpeedFactor
          * seedFactor(caption, 67, 0.88, 1.0)).toFixed(2),
        exitAnimation: t.exitAnimation,
        exitDuration: +(relationExitBaseSec
          * seedFactor(caption, 71, 1.04, 1.16)
          * (own?.exitFactor ?? 1)).toFixed(3),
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
  // Atmosphere establishes as what it IS, not one fade: probe
  // 2026-12-24 late, rain/snow/sparks/stars all faded in over
  // the identical 1.1s ease-out at the identical 0.2s delay.
  // Falling rain/data arrives quickly, snow/pollen/dust/smoke
  // gathers slowly, sparks/embers catch fast; the seed shades
  // each line's window so no two scenes establish in lockstep.
  // The layer itself never travels — particles move inside it,
  // the background/effect frame stays put (owner rule).
  const establish: Record<string, [number, number, MotionEasing]> = {
    rain: [0.55, 0.8, 'ease-in'], data: [0.6, 0.85, 'ease-in'],
    sparks: [0.45, 0.7, 'ease-out'], embers: [0.6, 0.9, 'ease-out'],
    snow: [1.3, 1.7, 'ease-in-out'], pollen: [1.25, 1.6, 'ease-in-out'],
    dust: [1.35, 1.75, 'ease-in-out'], smoke: [1.2, 1.55, 'ease-in-out'],
    bubbles: [1.0, 1.35, 'ease-in-out'], stars: [1.05, 1.4, 'ease-in-out'],
  };
  const [lo, hi, easing] = establish[particles.kind] ?? [0.9, 1.2, 'ease-in-out' as MotionEasing];
  const shade = ((particles.seed * 2654435761) >>> 0) % 1000 / 1000;
  // Atmosphere also LEAVES as what it is, not as the relation
  // object: probe 2026-12-24 late, 12 enhanced scenes — the
  // particle layer copied the relation exit whole, so the
  // full-frame weather slid down out of the frame in the
  // identical 0.467s in scene after scene (rain, smoke,
  // candle sparks, snow all the same travelling exit). The
  // layer never travels, in or out (owner rule: background
  // still, effect only): particles keep moving inside it
  // while it fades, sparks/embers die fast, gathered
  // snow/dust/smoke lingers longest, falling rain/data in
  // between — each shaded by seed inside the exit budget the
  // caller cast. Only a transition that carries the frame
  // (exit 'none') holds the atmosphere to the cut, as before.
  const leave: Record<string, [number, number]> = {
    sparks: [0.5, 0.7], embers: [0.6, 0.8],
    rain: [0.8, 1.0], data: [0.8, 1.0],
    bubbles: [0.95, 1.15], stars: [1.0, 1.2],
    snow: [1.1, 1.3], pollen: [1.05, 1.25],
    dust: [1.1, 1.3], smoke: [1.05, 1.25],
  };
  const [leaveLo, leaveHi] = leave[particles.kind] ?? [0.9, 1.1];
  const leaveShade = ((particles.seed * 2246822519) >>> 0) % 1000 / 1000;
  const ownExitSec = snapFrameTime(Math.max(0.24,
    exitSec * (leaveLo + leaveShade * (leaveHi - leaveLo))));
  return {
    id: `${sceneId}-director-particles`, type: 'shape', label: 'Director particles',
    x: 0, y: 0, width: 100, height: 100, color: particles.color,
    fontSize: 16, opacity: 0.85, animation: 'fade', easing,
    delay, animDuration: +(lo + shade * (hi - lo)).toFixed(3), zIndex: 12, hidden: false,
    exitAnimation: exitAnimation === 'none' ? 'none' : 'fade-out',
    exitDuration: exitAnimation === 'none' ? exitSec : ownExitSec,
    particleForge: particles, depthMotion: { factor: 1 },
  } as CanvasElement;
}

/** Animated-graphic / data / geo layer in the relation zone. */
export function graphicElement(
  sceneId: string, graphic: NonNullable<SceneMotionPlan['graphic']>,
  zone: { x: number; y: number; width: number; height: number },
  delay: number, accent: string, soft: string, exitSec = 0.55, exitAnimation: ExitAnimation = 'fade-out',
  emotion?: LineMeaning['emotion'], still = false,
): CanvasElement {
  // The graphic arrives as what it IS, not one slide-up:
  // probe 2026-12-24 late, all 22 graphic kinds (orbit, heart,
  // traffic, forest, data compare, map highlight…) entered
  // slide-up / ease-out / 0.8s at speed 1, intensity 0.9 —
  // subject/companion/people/atmosphere cast by nature, the
  // mechanism layer still metronome. Rotating things turn in,
  // flow travels sideways, pulse/light pops, rising/water
  // lifts, forest loss fades quiet, data bars grow up, a map
  // spotlight lands. Duration/speed/intensity shade by scene
  // so the same kind never runs at identical tempo twice;
  // data/geo keep speed 1 (their own duration is the sync).
  const GRAPHIC_ENTRANCE: Record<string,
    [EntranceAnimation, MotionEasing, number]> = {
    orbit: ['rotate-in', 'ease-in-out', 0.9],
    atom: ['rotate-in', 'ease-in-out', 0.9],
    dna: ['rotate-in', 'ease-in-out', 0.9],
    gears: ['rotate-in', 'ease-in-out', 0.85],
    turbine: ['rotate-in', 'ease-in-out', 0.9],
    radar: ['rotate-in', 'ease-in-out', 0.85],
    scale: ['rotate-in', 'ease-in-out', 0.85],
    network: ['slide-right', 'ease-out', 0.75],
    chip: ['slide-right', 'ease-out', 0.75],
    traffic: ['slide-right', 'ease-out', 0.8],
    pipeline: ['slide-right', 'ease-out', 0.8],
    factory: ['slide-right', 'ease-out', 0.8],
    coins: ['slide-right', 'ease-out', 0.7],
    heart: ['pop', 'spring', 0.6],
    battery: ['pop', 'spring', 0.65],
    solar: ['pop', 'spring', 0.65],
    rocket: ['slide-up', 'ease-out', 0.85],
    wave: ['slide-up', 'ease-in-out', 0.85],
    'water-cycle': ['slide-up', 'ease-in-out', 0.9],
    forest: ['fade', 'ease-in-out', 1.0],
    'dm-compare': ['slide-up', 'ease-out', 0.8],
    'gm-highlight': ['pop', 'spring', 0.7],
  };
  const [castAnimation, castEasing, castSec] =
    GRAPHIC_ENTRANCE[graphic.kind] ?? ['slide-up', 'ease-out', 0.8] as
      [EntranceAnimation, MotionEasing, number];
  let shadeHash = 0;
  const shadeSeed = `${sceneId}:${graphic.kind}`;
  for (let i = 0; i < shadeSeed.length; i++)
    shadeHash = (shadeHash * 31 + shadeSeed.charCodeAt(i)) % 9973;
  const shade = (shadeHash % 1000) / 1000;
  const dataGeo = graphic.kind.startsWith('dm-')
    || graphic.kind.startsWith('gm-');
  // The graphic also LEAVES as what it is, not as the relation
  // object: probe 2026-12-24 late, entrance was nature-cast
  // (orbit rotate-in, traffic slide-right, heart pop, forest
  // fade) yet every kind copied the relation exit whole —
  // slide-down-out in the identical 0.467s, scene after scene.
  // Rotating things turn out, flow continues sideways, pulse/
  // light lifts, a rocket keeps rising, a wave settles down,
  // forest loss fades quiet, data bars sink, a map spotlight
  // fades. Duration shades inside the caller's exit budget so
  // even a shared channel never runs in lockstep. Physics
  // graphics keep a clean fade (one carrying move), and a
  // transition that carries the frame (exit 'none') still
  // holds the graphic to the cut.
  const GRAPHIC_EXIT: Record<string, [ExitAnimation, number, number]> = {
    orbit: ['rotate-out', 1.05, 1.2], atom: ['rotate-out', 1.05, 1.2],
    dna: ['rotate-out', 1.05, 1.2], gears: ['rotate-out', 1.0, 1.15],
    turbine: ['rotate-out', 1.05, 1.2], radar: ['rotate-out', 1.0, 1.15],
    scale: ['rotate-out', 1.0, 1.15],
    network: ['slide-right-out', 0.85, 1.0], chip: ['slide-right-out', 0.85, 1.0],
    traffic: ['slide-right-out', 0.9, 1.05], pipeline: ['slide-right-out', 0.9, 1.05],
    factory: ['slide-right-out', 0.9, 1.05], coins: ['slide-right-out', 0.8, 0.95],
    heart: ['slide-up-out', 0.75, 0.9], battery: ['slide-up-out', 0.8, 0.95],
    solar: ['slide-up-out', 0.8, 0.95],
    rocket: ['slide-up-out', 0.85, 1.0], wave: ['slide-down-out', 0.95, 1.1],
    'water-cycle': ['slide-up-out', 0.95, 1.1],
    forest: ['fade-out', 1.15, 1.3],
    'dm-compare': ['slide-down-out', 0.9, 1.05],
    'gm-highlight': ['fade-out', 0.85, 1.0],
  };
  const [castExit, exitLo, exitHi] =
    GRAPHIC_EXIT[graphic.kind] ?? ['fade-out', 0.9, 1.05] as
      [ExitAnimation, number, number];
  // Emotion sets the graphic's tempo and quietness, nature
  // keeps its direction — the same rule the object cast
  // follows. Probe 2026-12-24 late: the graphic layer never
  // heard the line's emotion at all, so gears in a grief
  // scene rotated in/out at full mechanism speed and a heart
  // in a death line popped spring and lifted out, while every
  // object around it faded and held still. Heavy lines: the
  // mechanism fades in and out slow, runs at a slowed,
  // dimmed pace (data/geo keep speed 1 — their own duration
  // is the sync, as before). Joy/wonder and urgency shade
  // speed/intensity and arrival pace up a little; calm is
  // byte-identical to the nature cast alone.
  const heavy = emotion === 'sad' || emotion === 'fear';
  // Scene-wide stillness rests the mechanism too, not only
  // its follow-through: a calm "nothing moved" line cast
  // gears rotate-in/rotate-out at full speed while every
  // object around it faded and held (probe 2026-12-25).
  // Still takes the heavy quiet cast — fade in/out slow,
  // mechanism slowed and dimmed, data/geo sync kept.
  const quiet = heavy || still;
  const lively = emotion === 'joy' || emotion === 'wonder';
  const urgent = emotion === 'urgent';
  const ownExitAnimation: ExitAnimation = exitAnimation === 'none' ? 'none'
    : graphic.physicsMotion || quiet ? 'fade-out' : castExit;
  const ownExitSec = exitAnimation === 'none' ? exitSec
    : snapFrameTime(Math.max(0.24,
      exitSec * (quiet ? 1.1 + shade * 0.15
        : exitLo + shade * (exitHi - exitLo))));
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
    animation: graphic.physicsMotion || quiet ? 'fade' : castAnimation,
    easing: graphic.physicsMotion || quiet ? 'ease-in-out' : castEasing,
    delay, animDuration: snapFrameTime(Math.max(0.45,
      castSec * (0.9 + shade * 0.2) * (quiet ? 1.3 : urgent ? 0.8 : 1))),
    zIndex: 15, hidden: false,
    exitAnimation: ownExitAnimation, exitDuration: ownExitSec,
    graphicKind: graphic.kind,
    graphicSpeed: dataGeo ? 1
      : quiet ? +(0.6 + shade * 0.12).toFixed(2)
      : lively ? +(1.02 + shade * 0.12).toFixed(2)
      : urgent ? +(1.08 + shade * 0.12).toFixed(2)
      : +(0.92 + shade * 0.16).toFixed(2),
    graphicIntensity: quiet ? +(0.62 + shade * 0.1).toFixed(2)
      : lively || urgent ? +(0.95 + shade * 0.1).toFixed(2)
      : +(0.85 + shade * 0.1).toFixed(2),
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
