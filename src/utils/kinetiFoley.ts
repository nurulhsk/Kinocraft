import { foleyPulsePeriod } from './mediaSafety';
import { PRO_FOLEY, PRO_FOLEY_MAP, renderProFoley } from './proFoley';
import { clipWindow } from './layerClips';
import { sceneDurationSec } from './subtitles';
import { normalizePhysics } from './physicsMotion';
import { defaultParts } from './sceneBuilder';
import type {
  CanvasElement,
  LayerSfxPreset,
  LayerSfxTrigger,
  LayerSoundFx,
  Scene,
} from '../types/studio';

export type FoleyCategory = 'Motion' | 'Impact' | 'UI & Data' | 'Editorial' | typeof PRO_FOLEY[number]['category'];

export interface FoleyPresetMeta {
  id: LayerSfxPreset;
  label: string;
  category: FoleyCategory;
  description: string;
  defaultVolume: number;
  defaultBrightness: number;
  baseDurationSec: number;
}

export const FOLEY_PRESETS: FoleyPresetMeta[] = [
  {
    id: 'silk-whoosh',
    label: 'Air Silk Whoosh',
    category: 'Motion',
    description: 'Band-swept velocity air glide',
    defaultVolume: 0.72,
    defaultBrightness: 0.65,
    baseDurationSec: 0.42,
  },
  {
    id: 'kinetic-snap',
    label: 'Kinetic Whip Snap',
    category: 'Motion',
    description: 'Fast transient swoosh + snap lock',
    defaultVolume: 0.75,
    defaultBrightness: 0.78,
    baseDurationSec: 0.28,
  },
  {
    id: 'sub-riser',
    label: 'Sub Swell Riser',
    category: 'Motion',
    description: 'Ascending low-end anticipation sweep',
    defaultVolume: 0.68,
    defaultBrightness: 0.5,
    baseDurationSec: 0.62,
  },
  {
    id: 'glass-pop',
    label: 'Crystal Glass Pop',
    category: 'Impact',
    description: 'Tactile bubble pop with glassy ring',
    defaultVolume: 0.76,
    defaultBrightness: 0.75,
    baseDurationSec: 0.24,
  },
  {
    id: 'elastic-boing',
    label: 'Elastic Spring',
    category: 'Impact',
    description: 'Harmonic FM pitch-wobble spring',
    defaultVolume: 0.7,
    defaultBrightness: 0.68,
    baseDurationSec: 0.56,
  },
  {
    id: 'rubber-bounce',
    label: 'Multi-Bounce Tap',
    category: 'Impact',
    description: 'Gravity-decaying tactile rebound hits',
    defaultVolume: 0.74,
    defaultBrightness: 0.6,
    baseDurationSec: 0.64,
  },
  {
    id: 'sub-thud',
    label: 'Cinema Sub Thud',
    category: 'Impact',
    description: 'Weighted low-frequency punch drop',
    defaultVolume: 0.82,
    defaultBrightness: 0.42,
    baseDurationSec: 0.38,
  },
  {
    id: 'mechanical-tick',
    label: 'Precision Key Tick',
    category: 'UI & Data',
    description: 'Crisp tactile micro-switch click',
    defaultVolume: 0.66,
    defaultBrightness: 0.85,
    baseDurationSec: 0.14,
  },
  {
    id: 'data-chime',
    label: 'Telemetry Chime',
    category: 'UI & Data',
    description: 'Ascending 2-note analytic confirmation',
    defaultVolume: 0.68,
    defaultBrightness: 0.78,
    baseDurationSec: 0.44,
  },
  {
    id: 'digital-glitch',
    label: 'Circuit Micro Spark',
    category: 'UI & Data',
    description: 'Stepped digital harmonic pulse',
    defaultVolume: 0.62,
    defaultBrightness: 0.82,
    baseDurationSec: 0.26,
  },
  {
    id: 'warm-bell',
    label: 'Studio Harmonic Bell',
    category: 'Editorial',
    description: 'Clean editorial overtone ping',
    defaultVolume: 0.64,
    defaultBrightness: 0.7,
    baseDurationSec: 0.68,
  },
  {
    id: 'vinyl-shimmer',
    label: 'Atmospheric Shimmer',
    category: 'Editorial',
    description: 'Airy chordal pad swell for visuals',
    defaultVolume: 0.52,
    defaultBrightness: 0.58,
    baseDurationSec: 0.78,
  },
];

FOLEY_PRESETS.push(...PRO_FOLEY.map(r=>({id:r.id,label:r.label,category:r.category,description:`${r.label} · ${r.mode} synthesis`,defaultVolume:.55,defaultBrightness:.8,baseDurationSec:r.duration})));

export const FOLEY_PRESET_MAP: Record<LayerSfxPreset, FoleyPresetMeta> = FOLEY_PRESETS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<LayerSfxPreset, FoleyPresetMeta>
);

export function createDefaultLayerSoundFx(
  preset: LayerSfxPreset = 'glass-pop',
  trigger: LayerSfxTrigger = 'on-enter'
): LayerSoundFx {
  const meta = FOLEY_PRESET_MAP[preset] ?? FOLEY_PRESETS[0];
  return {
    enabled: true,
    preset: meta.id,
    trigger,
    physicsCoupling: true,
    volume: meta.defaultVolume,
    pitchShift: 0,
    brightness: meta.defaultBrightness,
    spatialPan: 'auto',
    delayOffsetMs: 0,
  };
}

export interface EchoImpactPoint {
  offsetSec: number;
  gain: number;
  pitchMult: number;
}

export interface PhysicsAudioProfile {
  pan: number; // -0.9 to +0.9
  sizePitchFactor: number; // ~0.76 (large hero) to ~1.30 (tiny badge)
  effectivePitchMult: number;
  durationSec: number;
  cutoffHz: number;
  elasticModDepth: number; // 0 when inactive, >0 for elastic/spring FM wobble
  echoImpacts: EchoImpactPoint[];
  physicsSummary: string;
  waveformBars: number[]; // 32 normalized preview bars
}

export interface ScheduledFoleyCue {
  element: CanvasElement;
  phase: 'enter' | 'exit' | 'loop';
  cueTimeSec: number;
}

/**
 * Pure Physics-to-Sound Coupling Engine:
 * Translates a layer's live visual geometry (X position, area weight), animation duration,
 * and motion easing curve (Bounce, Elastic, Spring, Typewriter) into exact acoustic parameters.
 */
export function computeLayerPhysicsAudioProfile(
  element: Pick<
    CanvasElement,
    'x' | 'y' | 'width' | 'height' | 'animation' | 'easing' | 'animDuration' | 'soundFx'
  >,
  phase: 'enter' | 'exit' | 'loop' = 'enter'
): PhysicsAudioProfile {
  const sfx = element.soundFx ?? createDefaultLayerSoundFx('glass-pop');
  const meta = FOLEY_PRESET_MAP[sfx.preset] ?? FOLEY_PRESETS[0];
  const coupled = sfx.physicsCoupling !== false;

  // 1. Stereo Spatial Panning from layer horizontal center (0..100 -> -0.85..+0.85)
  const centerX = Math.max(0, Math.min(100, element.x + element.width / 2));
  const autoPan = Number((((centerX - 50) / 50) * 0.85).toFixed(2));
  const pan =
    sfx.spatialPan === 'auto'
      ? coupled
        ? autoPan
        : 0
      : Math.max(-1, Math.min(1, sfx.spatialPan));

  // 2. Size-to-Weight Pitch Scaling (bigger element => deeper physical resonance)
  const areaNorm = Math.max(0.02, Math.min(1, (element.width * element.height) / 5500));
  const sizePitchFactor = coupled
    ? Number((1.28 - Math.pow(areaNorm, 0.55) * 0.52).toFixed(3))
    : 1;

  // 3. Semitone shift + Phase contour (exit drops a minor third, loop softens slightly)
  const semitoneMult = Math.pow(2, (sfx.pitchShift ?? 0) / 12);
  const phaseMult = phase === 'exit' ? 0.84 : phase === 'loop' ? 1.06 : 1;
  const effectivePitchMult = Number(
    Math.max(0.35, Math.min(2.8, sizePitchFactor * semitoneMult * phaseMult)).toFixed(3)
  );

  // 4. Duration coupled to element entrance speed
  const animDur = Math.max(0.2, Math.min(2.0, element.animDuration ?? 0.55));
  const coupledDur = coupled
    ? meta.baseDurationSec * 0.55 + animDur * 0.45
    : meta.baseDurationSec;
  const durationSec = Number(
    Math.max(0.12, Math.min(1.25, phase === 'loop' ? coupledDur * 0.55 : coupledDur)).toFixed(2)
  );

  // 5. Filter Brightness cutoff (450Hz warm to 9200Hz crisp)
  const bright = Math.max(0, Math.min(1, sfx.brightness ?? meta.defaultBrightness));
  const cutoffHz = Math.round(450 + Math.pow(bright, 1.5) * 8750);

  // 6. Motion Curve Coupling (Bounce multi-rebounds, Elastic/Spring FM wobble, Typewriter burst)
  const activeEasing =
    element.easing ??
    (element.animation === 'bounce-in'
      ? 'bounce'
      : element.animation === 'pop'
      ? 'spring'
      : 'ease-out');

  let elasticModDepth = sfx.preset === 'elastic-boing' ? 0.28 : 0;
  const echoImpacts: EchoImpactPoint[] = [];
  let physicsTag = 'Linear Envelope';

  if (sfx.cueAnchor === 'first-impact' && phase === 'enter') {
    physicsTag = 'First physics impact';
  } else if (coupled && phase !== 'loop') {
    if (activeEasing === 'bounce' || sfx.preset === 'rubber-bounce') {
      // Robert Penner 4-bounce impact offsets
      echoImpacts.push(
        { offsetSec: 0, gain: 1.0, pitchMult: 1.0 },
        { offsetSec: Number((durationSec * 0.36).toFixed(3)), gain: 0.62, pitchMult: 1.12 },
        { offsetSec: Number((durationSec * 0.64).toFixed(3)), gain: 0.36, pitchMult: 1.24 },
        { offsetSec: Number((durationSec * 0.84).toFixed(3)), gain: 0.18, pitchMult: 1.35 }
      );
      physicsTag = 'Bounce 4× Rebound';
    } else if (activeEasing === 'elastic' || activeEasing === 'spring') {
      elasticModDepth = Math.max(elasticModDepth, activeEasing === 'elastic' ? 0.32 : 0.16);
      physicsTag = activeEasing === 'elastic' ? 'Elastic FM Wobble' : 'Spring Resonance';
    } else if (element.animation === 'typewriter') {
      const clicks = 5;
      for (let i = 0; i < clicks; i++) {
        echoImpacts.push({
          offsetSec: Number(((i / clicks) * Math.min(0.45, durationSec)).toFixed(3)),
          gain: 0.85 - i * 0.08,
          pitchMult: 0.96 + (i % 3) * 0.07,
        });
      }
      physicsTag = 'Typewriter Key Burst';
    } else {
      physicsTag = `${activeEasing.replace('-', ' ')} Contour`;
    }
  } else if (!coupled) {
    physicsTag = 'Manual (Uncoupled)';
  } else {
    physicsTag = 'Loop Micro-Pulse';
  }

  // 7. Build deterministic 32-bar visual envelope preview matching the exact acoustic profile
  const barCount = 32;
  const waveformBars: number[] = [];
  for (let i = 0; i < barCount; i++) {
    const t = i / (barCount - 1);
    let env = 0;
    if (echoImpacts.length > 1) {
      for (const hit of echoImpacts) {
        const hitT = hit.offsetSec / Math.max(0.15, durationSec);
        const dist = Math.abs(t - hitT);
        if (dist < 0.14) {
          env = Math.max(env, hit.gain * Math.exp(-dist * 18));
        }
      }
    } else if (sfx.preset === 'silk-whoosh' || sfx.preset === 'sub-riser' || sfx.preset === 'vinyl-shimmer') {
      const peakT = sfx.preset === 'sub-riser' ? 0.72 : 0.42;
      env = Math.exp(-Math.pow((t - peakT) / 0.28, 2));
    } else {
      // Percussive attack + exponential decay (+ elastic ripple if coupled)
      const attack = Math.min(1, t / 0.08);
      const decay = Math.exp(-t * (3.6 - bright * 0.8));
      const wobble = elasticModDepth > 0 ? 1 + Math.sin(t * Math.PI * 7) * elasticModDepth * 0.55 : 1;
      env = attack * decay * wobble;
    }
    waveformBars.push(Number(Math.max(0.08, Math.min(1, env * sfx.volume)).toFixed(3)));
  }

  return {
    pan,
    sizePitchFactor,
    effectivePitchMult,
    durationSec,
    cutoffHz,
    elasticModDepth,
    echoImpacts,
    physicsSummary: physicsTag,
    waveformBars,
  };
}

/** Shared entrance time used by preview, smart placement and offline export. */
export function foleyEnterTime(el:CanvasElement, clipStart:number):number {
 if(Number.isFinite(el.soundFx?.narrationCueSec))return el.soundFx!.narrationCueSec!;
 const physics=normalizePhysics(el.physicsMotion);
 const delay=Number.isFinite(el.delay)?el.delay:0;
 // Physics starts at the layer's entrance delay (motionPose), so the
 // first impact lands delay + fall time after the clip opens — the
 // cue must follow the visible impact, not precede it by the delay.
 const impact=el.soundFx?.cueAnchor==='first-impact' && physics && physics.speed>0 && physics.amplitude>0 && ['bounce','gravity'].includes(physics.mode)?Math.max(0,delay)+1/physics.speed:undefined;
 const anchor=impact??delay;
 const offset=Number.isFinite(el.soundFx?.delayOffsetMs)?el.soundFx!.delayOffsetMs/1000:0;
 return Number(Math.max(clipStart,clipStart+anchor+offset).toFixed(3));
}

/**
 * Deterministic timeline cue scheduler:
 * Returns every per-layer sound cue that should fire between (prevLocalTime, nextLocalTime].
 */
export function collectFoleyCuesInWindow(
  scene: Scene,
  prevLocalTime: number,
  nextLocalTime: number
): ScheduledFoleyCue[] {
  if (!Number.isFinite(prevLocalTime)||!Number.isFinite(nextLocalTime)||nextLocalTime < prevLocalTime) return [];
  const cues: ScheduledFoleyCue[] = [];
  const sceneDur = sceneDurationSec(scene);
  nextLocalTime=Math.min(nextLocalTime,sceneDur);
  if(nextLocalTime<prevLocalTime)return [];

  const crossed = (cueTime: number): boolean => {
    if (prevLocalTime < 0 && cueTime === 0 && nextLocalTime >= 0) return true;
    return cueTime > prevLocalTime && cueTime <= nextLocalTime;
  };

  for (const el of scene.elements) {
    if (el.hidden || !el.soundFx?.enabled) continue;
    const window = clipWindow(el, sceneDur);
    if (window.end <= window.start) continue;
    const sfx = el.soundFx;
    const offsetSec = (sfx.delayOffsetMs ?? 0) / 1000;
    const enterTime = foleyEnterTime(el, window.start);
    // Exit sound at the moment the visual exit window opens:
    // directed layers carry an emotion-paced exitDuration (grief
    // ~0.8s, urgency ~0.3s, timeline.ts clamps it the same way);
    // a fixed 0.45 landed the sound after a slow exit had already
    // half-vanished, or before a fast one had begun.
    const exitDur = Math.max(0.2, Math.min(el.exitDuration ?? 0.45, Math.max(0.2, sceneDur * 0.4)));
    const exitTime = Number(Math.max(window.start, window.end - exitDur + offsetSec).toFixed(3));

    if (sfx.trigger === 'on-enter' || sfx.trigger === 'enter-and-exit') {
      if (enterTime>=window.start && enterTime < window.end && crossed(enterTime)) {
        cues.push({ element: el, phase: 'enter', cueTimeSec: enterTime });
      }
    }

    if (sfx.trigger === 'on-exit' || sfx.trigger === 'enter-and-exit') {
      if (window.end - window.start > 0.7 && exitTime < window.end && crossed(exitTime)) {
        cues.push({ element: el, phase: 'exit', cueTimeSec: exitTime });
      }
    }

    if (sfx.trigger === 'loop-pulse') {
      const period = foleyPulsePeriod(el.loopSpeed);
      const firstPulse = enterTime;
      if (firstPulse>=window.start && nextLocalTime >= firstPulse) {
        const startStep = Math.max(0, Math.floor((prevLocalTime - firstPulse) / period));
        const endStep = Math.floor((Math.min(nextLocalTime,window.end-.12) - firstPulse) / period);
        for (let k = startStep; k <= endStep; k++) {
          const pulseT = Number((firstPulse + k * period).toFixed(3));
          if (pulseT <= window.end - 0.12 && crossed(pulseT)) {
            cues.push({ element: el, phase: k === 0 ? 'enter' : 'loop', cueTimeSec: pulseT });
          }
        }
      }
    }
  }

  return cues;
}

/** Build once per immutable scene-array revision; preserve the original cue window rules.
 * Preview lateness budget .6s: on a low-end machine a frame stall
 * over .25s silently dropped the layer-in/out cue entirely —
 * placed, collectable, never heard. A cue up to .6s late still
 * lands on its layer moment; older than that is stale and dropped.
 * Realtime export passes its own explicit budget, unaffected. */
export function createRecentFoleyIndex(scenes: Scene[]) {
  const starts = [0];
  const durations = scenes.map(sceneDurationSec);
  for (const duration of durations) starts.push(starts[starts.length - 1] + duration);
  return (previous: number, now: number, maxLateness = .6): ScheduledFoleyCue[] => {
    if (!Number.isFinite(previous) || !Number.isFinite(now) || !Number.isFinite(maxLateness) || now <= previous) return [];
    const lower = Math.max(previous, now - maxLateness - 1e-9);
    let lo = 0, hi = scenes.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (starts[mid + 1] <= lower) lo = mid + 1;
      else hi = mid;
    }
    const results: ScheduledFoleyCue[] = [];
    for (let i = lo; i < scenes.length && starts[i] <= now; i++) {
      const start = starts[i];
      const duration = durations[i];
      if (start + duration <= lower) continue;
      for (const cue of collectFoleyCuesInWindow(scenes[i], Math.max(-.001, lower-start), Math.min(duration, now-start))) {
        const at = start + cue.cueTimeSec;
        if (at > lower && at <= now + 1e-9) results.push({...cue, cueTimeSec: at});
      }
    }
    return results.sort((a,b)=>a.cueTimeSec-b.cueTimeSec);
  };
}

/** Collect recent crossed cues across every scene, dropping stale events after a playback stall. */
export function collectRecentProjectFoley(scenes:Scene[], previous:number, now:number, maxLateness=.6): ScheduledFoleyCue[] {
  if(now<=previous) return [];
  const lower=Math.max(previous, now-maxLateness-1e-9);
  const results:ScheduledFoleyCue[]=[];
  let start=0;
  for(const scene of scenes){
    const duration=sceneDurationSec(scene);
    if(start<=now && start+duration>lower){
      for(const cue of collectFoleyCuesInWindow(scene,Math.max(-.001,lower-start),Math.min(duration,now-start))){
        const at=start+cue.cueTimeSec;
        if(at>lower && at<=now+1e-9)results.push({...cue,cueTimeSec:at});
      }
    }
    start+=duration;
    if(start>now)break;
  }
  return results.sort((a,b)=>a.cueTimeSec-b.cueTimeSec);
}

/**
 * Smart Scene Foley Composer:
 * Automatically assigns cohesive, non-clashing KinetiFoley sound effects to every individual
 * layer in a scene based on its element type, entrance motion, and easing curve.
 */
export function legacyScoreSceneFoley(scene: Scene): CanvasElement[] {
  return scene.elements.map((el, idx) => {
    let preset: LayerSfxPreset = 'glass-pop';
    let volume = 0.68;
    let trigger: LayerSfxTrigger = el.exitAnimation && el.exitAnimation !== 'none' ? 'enter-and-exit' : 'on-enter';

    if (el.animation === 'typewriter') {
      preset = 'mechanical-tick';
      volume = 0.62;
    } else if (el.easing === 'bounce' || el.animation === 'bounce-in') {
      preset = 'rubber-bounce';
      volume = 0.74;
    } else if (el.easing === 'elastic') {
      preset = 'elastic-boing';
      volume = 0.7;
    } else {
      switch (el.type) {
        case 'heading':
          preset =
            el.animation === 'blur-in' || el.animation === 'zoom-in'
              ? 'sub-riser'
              : idx === 0
                ? 'silk-whoosh'
                : 'kinetic-snap';
          volume = 0.72;
          break;
        case 'body':
        case 'chat-bubble':
          preset = 'silk-whoosh';
          volume = 0.54;
          break;
        case 'callout':
          preset = 'sub-thud';
          volume = 0.78;
          break;
        case 'step-badge':
          preset = 'mechanical-tick';
          volume = 0.64;
          break;
        case 'chart':
        case 'donut-chart':
        case 'line-chart':
        case 'funnel-chart':
        case 'progress-bar':
        case 'metric':
        case 'stat-pair':
          preset = 'data-chime';
          volume = 0.68;
          break;
        case 'process-flow':
        case 'checklist':
        case 'comparison':
          preset = 'kinetic-snap';
          volume = 0.66;
          break;
        case 'vector-icon':
        case 'graphic-shape':
          preset = 'glass-pop';
          volume = 0.7;
          break;
        case 'ui-toast':
        case 'browser-card':
        case 'device-frame':
          preset = 'warm-bell';
          volume = 0.62;
          break;
        case 'pattern-visual':
        case 'image':
          preset = 'vinyl-shimmer';
          volume = 0.44;
          break;
        default:
          preset = 'glass-pop';
      }
    }

    const meta = FOLEY_PRESET_MAP[preset];
    return {
      ...el,
      soundFx: {
        enabled: true,
        preset,
        trigger,
        physicsCoupling: true,
        volume,
        pitchShift: 0,
        brightness: meta.defaultBrightness,
        spatialPan: 'auto',
        delayOffsetMs: preset === 'silk-whoosh' || preset === 'sub-riser' ? -40 : 0,
      },
    };
  });
}

/** Rule-based visual/subject matching. It is not audio recognition or generative AI. */
export function recommendSmartFoley(el:CanvasElement): LayerSfxPreset | undefined {
 if(el.hidden || el.opacity===0)return;
 const kind=el.graphicKind??'';
 const motion=normalizePhysics(el.physicsMotion);
 if(motion?.speed && motion.amplitude){
   if(motion.mode==='bounce')return 'pro-rubber-slap';
   if(motion.mode==='gravity')return 'pro-stone-hit';
   if(motion.mode==='spring')return 'elastic-boing';
 }
 if(el.animation==='typewriter')return 'pro-type-key';
 if(el.easing==='elastic')return 'elastic-boing';
 if(el.easing==='bounce'||el.animation==='bounce-in')return 'rubber-bounce';
 if(el.type==='body'||el.type==='pattern-visual'||el.type==='chat-bubble'||el.type==='shape')return;
 const activeGraphic=(el.graphicSpeed??1)>0;
 const specific:Record<string,LayerSfxPreset>={turbine:'pro-turbine-spin',solar:'pro-charge-up','water-cycle':'pro-rain-patter',forest:'pro-leaf-rustle',factory:'pro-conveyor',orbit:'pro-orbit-sweep',atom:'pro-orbit-sweep',dna:'pro-soft-reveal',heart:'pro-heartbeat',network:'pro-network-link',chip:'pro-electric-spark',battery:'pro-charge-up',scale:'pro-balance-shift',coins:'pro-coin-stack',pipeline:'pro-water-flow',traffic:'pro-car-pass',gears:'pro-gear-turn',radar:'pro-radar-ping',wave:'pro-soft-slide',rocket:'pro-rocket-ignition'};
 if(activeGraphic && specific[kind])return specific[kind];
 if(activeGraphic && kind.startsWith('dm-'))return /race|line|area/.test(kind)?'pro-data-count':'pro-data-complete';
 if(activeGraphic && kind.startsWith('gm-'))return kind==='gm-route'?'pro-orbit-sweep':'pro-radar-ping';
 if(activeGraphic && kind.startsWith('ds-'))return kind==='ds-timeline'?'pro-clock-tick':kind==='ds-document'?'pro-marker-swipe':kind==='ds-source'?'pro-stamp':'pro-paper-turn';
 if(activeGraphic && kind.startsWith('vm-')){if(/water/.test(kind))return 'pro-water-flow';if(/power/.test(kind))return 'pro-turbine-spin';if(/blood/.test(kind))return 'pro-heartbeat';if(/robot/.test(kind))return 'pro-robot-servo';if(/container/.test(kind))return 'pro-truck-pass';if(/erosion/.test(kind))return 'pro-rain-patter';}
 if(activeGraphic && kind.startsWith('sb-')){
   const map:Record<string,LayerSfxPreset>={rain:'pro-rain-patter',river:'pro-water-flow',truck:'pro-truck-pass',turbine:'pro-turbine-spin',factory:'pro-conveyor',tree:'pro-leaf-rustle'};
   const part=[...(el.sceneParts??defaultParts(el.graphicKind))].filter(p=>p.visible && p.opacity>0 && p.speed>0 && map[p.kind]).sort((a,b)=>b.size-a.size)[0];
   if(part)return map[part.kind];
 }
 if(el.animation==='none' && (!el.loopAnimation || el.loopAnimation==='none') && !Object.values(el.motionTracks??{}).some(keys=>keys.length>1))return;
 if(['chart','donut-chart','line-chart','funnel-chart','progress-bar','metric','stat-pair'].includes(el.type)){
   const v=el.chartValues??[];
   if((el.type==='line-chart'||el.type==='progress-bar')&&v.length>1&&v.every(Number.isFinite)&&v[0]!==v[v.length-1])return v[v.length-1]>v[0]?'pro-data-up':'pro-data-down';
   return 'pro-data-complete';
 }
 const text=`${el.label} ${el.text??''} ${el.subtext??''}`;
 if(el.type==='heading'||el.type==='callout'){
   if(/[%％]|[0-9০-৯०-९]\s*(?:million|billion|lakh|crore|লক্ষ|কোটি|लाख|करोड़)/i.test(text))return 'pro-data-count';
   if(/\b(?:warning|danger|crisis|risk)\b|বিপদ|সংকট|खतरा|संकट/i.test(text))return 'pro-suspense-pulse';
   if(el.type==='callout')return 'pro-deep-impact';
   return el.animation==='zoom-in'?'pro-light-riser':'pro-fast-air';
 }
 if(el.type==='image')return 'pro-soft-reveal';
 if(el.type==='vector-icon'||el.type==='graphic-shape'){
   const label=`${el.label} ${el.lucideIconName??''}`.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase();
   if(/\b(coins?|wallet|payment|money|currency)\b/.test(label))return 'pro-coin-drop';
   if(/\b(train|railway)\b/.test(label))return 'pro-train-roll';
   if(/\b(truck|lorry)\b/.test(label))return 'pro-truck-pass';
   if(/\b(rain|droplet|water)\b/.test(label))return 'pro-water-drop';
   if(/\b(gear|cog|motor)\b/.test(label))return 'pro-gear-turn';
   if(/\b(clock|timer|watch)\b/.test(label))return 'pro-clock-tick';
   if(/\b(heart|heartbeat)\b/.test(label))return 'pro-heartbeat';
   if(/\b(rocket)\b/.test(label))return 'pro-rocket-ignition';
 }
 return 'pro-ui-toggle';
}

/** Estimate audible duration including legacy echo impacts; suppress only new conflicting cues. */
function foleyTail(el:CanvasElement, phase:ScheduledFoleyCue['phase']='enter'):number {
 const p=computeLayerPhysicsAudioProfile(el,phase);
 const last=p.echoImpacts.at(-1)?.offsetSec??0;
 return p.echoImpacts.length>1?last+Math.max(.09,p.durationSec*.35)+.04:p.durationSec+.04;
}
/** Contextual scoring. replaceExisting is reserved for explicitly re-scoring unlocked layers
 * or freshly generated scenes; existing muted assignments and locked layers are protected. */
export interface FoleyReservation {start:number;end:number}
export function sceneFoleyReservations(scene:Scene,offset=0):FoleyReservation[]{
 return collectFoleyCuesInWindow(scene,-.001,sceneDurationSec(scene)).filter(c=>c.element.soundFx!.volume>0).map(c=>({start:offset+c.cueTimeSec,end:offset+c.cueTimeSec+foleyTail(c.element,c.phase)}));
}
export function autoScoreSceneFoley(scene:Scene,replaceExisting=false,coordination?:{reserved:FoleyReservation[];maxNew:number;allowCue?:(element:CanvasElement,preset:LayerSfxPreset)=>boolean;cueTime?:(preset:LayerSfxPreset)=>number|undefined}):CanvasElement[]{
 const duration=sceneDurationSec(scene);
 const elements=replaceExisting?scene.elements.map(e=>e.soundFx?.enabled&&!e.locked&&!e.hidden?{...e,soundFx:undefined}:e):scene.elements;
 const used=collectFoleyCuesInWindow({...scene,elements},-.001,duration).map(c=>({start:c.cueTimeSec,end:c.cueTimeSec+foleyTail(c.element,c.phase)}));
 const assigned=new Map<string,LayerSoundFx>();
 const time=(e:CanvasElement)=>foleyEnterTime(e,clipWindow(e,duration).start);
 const priority=(e:CanvasElement)=>e.graphicKind?5:e.type==='heading'||e.type==='callout'?4:/chart|metric|stat/.test(e.type)?3:1;
 const candidates=elements.filter(e=>!e.soundFx&&!e.locked&&!e.hidden).sort((a,b)=>priority(b)-priority(a)||time(a)-time(b)||a.id.localeCompare(b.id));
 for(const e of candidates){
   if(coordination && assigned.size>=coordination.maxNew)break;
   const preset=recommendSmartFoley(e);if(!preset || (coordination?.allowCue && !coordination.allowCue(e,preset)))continue;
   const w=clipWindow(e,duration);const motion=normalizePhysics(e.physicsMotion);
   const impact=motion && motion.speed>0 && motion.amplitude>0 && ['gravity','bounce'].includes(motion.mode);
   const fx=createDefaultLayerSoundFx(preset,'on-enter');
   if(impact)fx.cueAnchor='first-impact';
   const narrated=coordination?.cueTime?.(preset);if(Number.isFinite(narrated))fx.narrationCueSec=narrated;
   const item={...e,soundFx:fx};const t=time(item);
   if(t>=w.end||t<w.start+Math.max(0,e.delay??0)-.001)continue;
   const end=t+foleyTail(item);
   if(used.some(x=>t<x.end+.06 && end>x.start-.06)||used.length>=Math.max(1,Math.ceil(duration*1.2)))continue;
   if(coordination?.reserved.some(x=>t<x.end+.06 && end>x.start-.06))continue;
   const speaking=Boolean(scene.caption?.trim()) && t<(scene.captionWindow?.endSec??duration) && end>(scene.captionWindow?.startSec??0);
   fx.volume=Math.min(fx.volume,speaking?.35:.55);
   assigned.set(e.id,fx);used.push({start:t,end});
 }
 return elements.map(e=>assigned.has(e.id)?{...e,soundFx:assigned.get(e.id)}:e);
}

/**
 * Real-time Web Audio Procedural Synthesizer for KinetiFoley™.
 * Zero static MP3 files required — synthesizes stereo spatial, physics-coupled foley live.
 */
/**
 * Playback gain for one cue. Enter/exit transients pass at cue
 * volume x master with no extra phase attenuation — the old 0.7
 * factor was one of four stacked attenuations (cue .55 x foley
 * master x 0.7 x preset peak ~.5) that left layer in/out sounds
 * near .05 peak under narration (Alisha 2026-12-24: not a drop of
 * SFX heard). Loops repeat, so they stay tucked under. A cue the
 * user set to volume 0 is silent, not floored back up.
 */
// Rendered loudness differs by preset: measured RMS at gain 1 —
// pro-soft-slide .080 and pro-spin-air .090 against pro-fast-air
// .150 / pro-swipe-double .148. Slide is now the main matched
// transition, so the commonest gesture was the quietest (Alisha
// 2026-12-24: no SFX at transitions). Compensate the quiet
// movement presets toward the family loudness; cap still holds.
const PRESET_LOUDNESS: Record<string, number> = {
  'pro-soft-slide': 1.45,
  'pro-spin-air': 1.3,
  'pro-light-riser': 1.05,
};
export function foleyPlaybackGain(volume: number, masterVolume: number, phase: 'enter' | 'exit' | 'loop' = 'enter', preset?: string): number {
  if (!Number.isFinite(volume) || !Number.isFinite(masterVolume) || volume <= 0 || masterVolume <= 0) return 0;
  return Math.min(0.95, volume * masterVolume * (phase === 'loop' ? 0.45 : 1) * (preset ? PRESET_LOUDNESS[preset] ?? 1 : 1));
}

export class KinetiFoleyAudioEngine {
  constructor(private readonly exportContext?: AudioContext | OfflineAudioContext, private readonly output?: AudioNode) {}
  private ctx: AudioContext | OfflineAudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  public stopLive(): void {
    if (this.exportContext) return;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && 'close' in ctx) void ctx.close().catch(() => {});
  }

  private ensureContext(): AudioContext | OfflineAudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = this.exportContext ?? new AudioCtx();
    }
    if (this.ctx instanceof AudioCtx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Slightly pink-tilted smooth noise for silky cinematic whooshes
    let b0 = 0;
    let b1 = 0;
    let seed = 123456789;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (this.exportContext && typeof OfflineAudioContext !== 'undefined' && this.exportContext instanceof OfflineAudioContext ? seed / 4294967296 : Math.random()) * 2 - 1;
      b0 = 0.96 * b0 + white * 0.09;
      b1 = 0.72 * b1 + white * 0.25;
      data[i] = Math.max(-1, Math.min(1, b0 + b1));
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private createOutputNode(ctx: BaseAudioContext, pan: number, gainValue: number): AudioNode {
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(Math.max(0.001, Math.min(1, gainValue)), ctx.currentTime);

    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime);
      masterGain.connect(panner);
      panner.connect(this.output ?? ctx.destination);
    } else {
      masterGain.connect(this.output ?? ctx.destination);
    }
    return masterGain;
  }

  public playLayerElement(
    element: CanvasElement,
    phase: 'enter' | 'exit' | 'loop' = 'enter',
    masterVolume = 0.85,
    scheduledTime?: number
  ): void {
    const sfx = element.soundFx;
    if (!sfx || !sfx.enabled) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const profile = computeLayerPhysicsAudioProfile(element, phase);
    const vol = foleyPlaybackGain(sfx.volume, masterVolume, phase, sfx.preset);
    if (vol <= 0) return;
    const dest = this.createOutputNode(ctx, profile.pan, vol);
    const now = scheduledTime ?? ctx.currentTime + 0.008;

    // If Bounce or Typewriter multi-impacts are coupled, trigger each mathematically timed echo hit
    if (profile.echoImpacts.length > 1) {
      for (const hit of profile.echoImpacts) {
        this.synthesizeSinglePreset(
          ctx,
          dest,
          sfx.preset,
          now + hit.offsetSec,
          Math.max(0.09, profile.durationSec * 0.35),
          profile.effectivePitchMult * hit.pitchMult,
          profile.cutoffHz,
          profile.elasticModDepth,
          hit.gain,
          sfx.sourceNarrated===true
        );
      }
      return;
    }

    this.synthesizeSinglePreset(
      ctx,
      dest,
      sfx.preset,
      now,
      profile.durationSec,
      profile.effectivePitchMult,
      profile.cutoffHz,
      profile.elasticModDepth,
      1,
      sfx.sourceNarrated===true
    );
  }

  /** Prepare the live clock before reserving cues; a suspended context has
   * no advancing audio clock and must not consume future timeline events. */
  public prepareLive(): boolean {return this.ensureContext()?.state==='running';}

  /** A cue's relative delay is measured from the authoritative voice clock.
   * Web Audio owns the actual start sample; RAF never plays a crossed cue
   * late merely because the preview paint or device stalled. */
  public triggerCueAhead(cue:ScheduledFoleyCue,masterVolume:number,delaySec:number):void {
    const ctx=this.ensureContext();if(!ctx||ctx.state!=='running'||!Number.isFinite(delaySec)||delaySec<-.02)return;
    this.triggerCue(cue,masterVolume,ctx.currentTime+Math.max(0,delaySec));
  }

  public triggerCue(cue: ScheduledFoleyCue, masterVolume = 0.85, scheduledTime?: number): void {
    if (masterVolume <= 0) return;
    this.playLayerElement(cue.element, cue.phase, masterVolume, scheduledTime);
  }

  private synthesizeSinglePreset(
    ctx: BaseAudioContext,
    dest: AudioNode,
    preset: LayerSfxPreset,
    startTime: number,
    dur: number,
    pitchMult: number,
    cutoffHz: number,
    elasticDepth: number,
    gainScale: number,
    sourceNarrated = false
  ): void {
    const recipe = PRO_FOLEY_MAP.get(preset);
    if(recipe){
      const samples=renderProFoley(recipe,ctx.sampleRate,dur,pitchMult,cutoffHz,gainScale);
      // Low native recipe levels previously stacked with layer/master
      // attenuation and disappeared beneath dialogue. Calibrate only
      // newly source-authored physical cues; preserve manual mix, silence,
      // peak headroom and every original sample/time boundary.
      if(sourceNarrated&&gainScale>0){
        let sum=0,peak=0;
        for(const x of samples){sum+=x*x;peak=Math.max(peak,Math.abs(x));}
        const rms=Math.sqrt(sum/Math.max(1,samples.length));
        const sustained=recipe.mode==='motor'||recipe.mode==='rumble'||recipe.id==='pro-train-roll'||recipe.mode==='sweep'||recipe.mode==='scrape';
        const target=(sustained?.145:.11)*gainScale;
        const trim=Math.min(3,target/Math.max(.00001,rms),.82*gainScale/Math.max(.00001,peak));
        if(trim>1)for(let i=0;i<samples.length;i++)samples[i]*=trim;
      }
      const buffer=ctx.createBuffer(1,samples.length,ctx.sampleRate);
      buffer.getChannelData(0).set(samples);
      const source=ctx.createBufferSource();source.buffer=buffer;source.connect(dest);source.start(startTime);
      return;
    }
    const env = ctx.createGain();
    env.connect(dest);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);
    filter.connect(env);

    const playTone = (
      type: OscillatorType,
      fStart: number,
      fEnd: number,
      peak: number,
      t0: number,
      len: number
    ) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(35, fStart * pitchMult), t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(35, fEnd * pitchMult), t0 + len);

      // Inject Elastic / Spring FM harmonic wobble when coupled
      if (elasticDepth > 0.05) {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.setValueAtTime(14, t0);
        lfoGain.gain.setValueAtTime(fEnd * pitchMult * elasticDepth * 0.5, t0);
        lfoGain.gain.exponentialRampToValueAtTime(1, t0 + len);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        lfo.start(t0);
        lfo.stop(t0 + len + 0.02);
      }

      g.gain.setValueAtTime(0.0008, t0);
      g.gain.linearRampToValueAtTime(Math.max(0.001, peak * gainScale), t0 + Math.min(0.025, len * 0.15));
      g.gain.exponentialRampToValueAtTime(0.0006, t0 + len);

      osc.connect(g);
      g.connect(filter);
      osc.start(t0);
      osc.stop(t0 + len + 0.03);
    };

    const playFilteredNoise = (freqStart: number, freqPeak: number, freqEnd: number, q: number, peak: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(q, startTime);
      bp.frequency.setValueAtTime(Math.max(90, freqStart * pitchMult), startTime);
      bp.frequency.exponentialRampToValueAtTime(Math.max(120, freqPeak * pitchMult), startTime + dur * 0.42);
      bp.frequency.exponentialRampToValueAtTime(Math.max(90, freqEnd * pitchMult), startTime + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, startTime);
      g.gain.linearRampToValueAtTime(peak * gainScale, startTime + dur * 0.35);
      g.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

      src.connect(bp);
      bp.connect(g);
      g.connect(filter);
      src.start(startTime);
      src.stop(startTime + dur + 0.04);
    };

    switch (preset) {
      case 'silk-whoosh':
        playFilteredNoise(260, 1750, 420, 2.1, 0.72);
        playTone('sine', 180, 95, 0.22, startTime, dur);
        break;
      case 'kinetic-snap':
        playFilteredNoise(420, 3200, 900, 1.6, 0.62);
        playTone('triangle', 980, 160, 0.45, startTime + dur * 0.25, dur * 0.55);
        break;
      case 'sub-riser':
        playTone('sawtooth', 72, 240, 0.32, startTime, dur);
        playFilteredNoise(180, 1200, 2200, 2.5, 0.38);
        break;
      case 'glass-pop':
        playTone('sine', 420, 880, 0.48, startTime, Math.min(0.18, dur));
        playTone('triangle', 1320, 1760, 0.24, startTime + 0.015, Math.min(0.22, dur));
        break;
      case 'elastic-boing':
        playTone('sine', 210, 520, 0.5, startTime, dur);
        playTone('triangle', 420, 260, 0.22, startTime + 0.02, dur * 0.85);
        break;
      case 'rubber-bounce':
        playTone('sine', 340, 130, 0.56, startTime, Math.min(0.16, dur));
        playTone('triangle', 620, 240, 0.18, startTime, Math.min(0.09, dur));
        break;
      case 'sub-thud':
        playTone('sine', 145, 42, 0.78, startTime, dur);
        playFilteredNoise(220, 160, 75, 1.2, 0.34);
        break;
      case 'mechanical-tick':
        playTone('square', 1850, 620, 0.34, startTime, Math.min(0.06, dur));
        playFilteredNoise(2400, 3800, 1400, 3.0, 0.38);
        break;
      case 'data-chime':
        playTone('sine', 587.33, 592, 0.36, startTime, dur * 0.55);
        playTone('sine', 880, 886, 0.34, startTime + dur * 0.22, dur * 0.72);
        break;
      case 'digital-glitch':
        playTone('square', 1120, 440, 0.28, startTime, dur * 0.42);
        playTone('sawtooth', 660, 1580, 0.24, startTime + dur * 0.35, dur * 0.55);
        break;
      case 'warm-bell':
        playTone('sine', 523.25, 521, 0.4, startTime, dur);
        playTone('sine', 1046.5, 1042, 0.22, startTime, dur * 0.75);
        playTone('triangle', 1567.98, 1560, 0.12, startTime, dur * 0.5);
        break;
      case 'vinyl-shimmer':
        playTone('sine', 329.63, 334, 0.24, startTime, dur);
        playTone('sine', 493.88, 498, 0.2, startTime + 0.04, dur * 0.9);
        playFilteredNoise(680, 1650, 920, 3.2, 0.22);
        break;
    }
  }
}

export const kinetiFoleyEngine = new KinetiFoleyAudioEngine();
