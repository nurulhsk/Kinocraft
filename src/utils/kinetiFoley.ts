import type {
  CanvasElement,
  LayerSfxPreset,
  LayerSfxTrigger,
  LayerSoundFx,
  Scene,
} from '../types/studio';

export type FoleyCategory = 'Motion' | 'Impact' | 'UI & Data' | 'Editorial';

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

  if (coupled && phase !== 'loop') {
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

/**
 * Deterministic timeline cue scheduler:
 * Returns every per-layer sound cue that should fire between (prevLocalTime, nextLocalTime].
 */
export function collectFoleyCuesInWindow(
  scene: Scene,
  prevLocalTime: number,
  nextLocalTime: number
): ScheduledFoleyCue[] {
  if (nextLocalTime < prevLocalTime) return [];
  const cues: ScheduledFoleyCue[] = [];
  const sceneDur = Math.max(0.5, scene.duration);

  const crossed = (cueTime: number): boolean => {
    if (prevLocalTime <= 0 && cueTime === 0 && nextLocalTime >= 0) return true;
    return cueTime > prevLocalTime && cueTime <= nextLocalTime;
  };

  for (const el of scene.elements) {
    if (el.hidden || !el.soundFx?.enabled) continue;
    const sfx = el.soundFx;
    const offsetSec = (sfx.delayOffsetMs ?? 0) / 1000;
    const enterTime = Number(Math.max(0, (el.delay ?? 0) + offsetSec).toFixed(3));
    const exitTime = Number(Math.max(0.1, sceneDur - 0.45 + offsetSec).toFixed(3));

    if (sfx.trigger === 'on-enter' || sfx.trigger === 'enter-and-exit') {
      if (crossed(enterTime)) {
        cues.push({ element: el, phase: 'enter', cueTimeSec: enterTime });
      }
    }

    if (sfx.trigger === 'on-exit' || sfx.trigger === 'enter-and-exit') {
      if (sceneDur > 0.7 && crossed(exitTime)) {
        cues.push({ element: el, phase: 'exit', cueTimeSec: exitTime });
      }
    }

    if (sfx.trigger === 'loop-pulse') {
      const speed = Math.max(0.4, el.loopSpeed ?? 1);
      const period = Number((1.1 / speed).toFixed(3));
      const firstPulse = enterTime;
      if (nextLocalTime >= firstPulse) {
        const startStep = Math.max(0, Math.floor((prevLocalTime - firstPulse) / period));
        const endStep = Math.floor((nextLocalTime - firstPulse) / period);
        for (let k = startStep; k <= endStep; k++) {
          const pulseT = Number((firstPulse + k * period).toFixed(3));
          if (pulseT <= sceneDur - 0.12 && crossed(pulseT)) {
            cues.push({ element: el, phase: k === 0 ? 'enter' : 'loop', cueTimeSec: pulseT });
          }
        }
      }
    }
  }

  return cues;
}

/**
 * Smart Scene Foley Composer:
 * Automatically assigns cohesive, non-clashing KinetiFoley sound effects to every individual
 * layer in a scene based on its element type, entrance motion, and easing curve.
 */
export function autoScoreSceneFoley(scene: Scene): CanvasElement[] {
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

/**
 * Real-time Web Audio Procedural Synthesizer for KinetiFoley™.
 * Zero static MP3 files required — synthesizes stereo spatial, physics-coupled foley live.
 */
class KinetiFoleyAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Slightly pink-tilted smooth noise for silky cinematic whooshes
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.96 * b0 + white * 0.09;
      b1 = 0.72 * b1 + white * 0.25;
      data[i] = Math.max(-1, Math.min(1, b0 + b1));
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private createOutputNode(ctx: AudioContext, pan: number, gainValue: number): AudioNode {
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(Math.max(0.001, Math.min(1, gainValue)), ctx.currentTime);

    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime);
      masterGain.connect(panner);
      panner.connect(ctx.destination);
    } else {
      masterGain.connect(ctx.destination);
    }
    return masterGain;
  }

  public playLayerElement(
    element: CanvasElement,
    phase: 'enter' | 'exit' | 'loop' = 'enter',
    masterVolume = 0.85
  ): void {
    const sfx = element.soundFx;
    if (!sfx || !sfx.enabled) return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const profile = computeLayerPhysicsAudioProfile(element, phase);
    const vol = Math.max(0.02, Math.min(0.95, sfx.volume * masterVolume * (phase === 'loop' ? 0.45 : 0.7)));
    const dest = this.createOutputNode(ctx, profile.pan, vol);
    const now = ctx.currentTime + 0.008;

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
          hit.gain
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
      1
    );
  }

  public triggerCue(cue: ScheduledFoleyCue, masterVolume = 0.85): void {
    this.playLayerElement(cue.element, cue.phase, masterVolume);
  }

  private synthesizeSinglePreset(
    ctx: AudioContext,
    dest: AudioNode,
    preset: LayerSfxPreset,
    startTime: number,
    dur: number,
    pitchMult: number,
    cutoffHz: number,
    elasticDepth: number,
    gainScale: number
  ): void {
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
