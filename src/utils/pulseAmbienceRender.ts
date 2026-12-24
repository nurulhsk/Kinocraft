import type { AmbienceBedKind } from './audioAmbienceSync';
import { normalizeAudioMaster } from './audioMaster';
import { sceneDurationSec } from './subtitles';
import type { VideoProject } from '../types/studio';

/**
 * Ambience bed rendering (Alisha 2026-12-24: engines must actually
 * be used, not exist in name; SFX/BGM must match the scene).
 *
 * The mix plan has decided an ambience bed per scene since the
 * ambience module landed (rain/ocean/river/... at ambienceDb under
 * the voice, continuity + silence rules in audioAmbienceSync), but
 * nothing ever rendered it — preview and both exports were dry.
 * This module is the missing renderer: Kinocraft synthesises the
 * bed itself (filtered noise, own-made like KinetiFoley, no
 * third-party audio), crossfades bed changes, and stays at the
 * planned level under the narration. Directed silence or a muted
 * project silences it. A manually enabled AudioMaster does not:
 * ambience is environment/foley, so it follows her foley and
 * headroom sliders instead of vanishing the moment she touches
 * her own mix ("Voice only" still silences it via foley 0).
 */

type Bed = Exclude<AmbienceBedKind, 'none'>;
const BEDS: ReadonlySet<string> = new Set([
  'rain', 'river', 'forest', 'city', 'room', 'wind', 'night', 'crowd', 'ocean', 'fire',
]);

export interface AmbienceVoice { bed: Bed; gain: number }

interface Span { start: number; end: number; bed: Bed | null; db: number }

function spans(project: VideoProject): Span[] {
  const out: Span[] = [];
  let t = 0;
  for (const s of project.scenes) {
    const d = sceneDurationSec(s);
    const m = s.pulseAudioMix;
    const bed = m && !m.silence && BEDS.has(m.ambienceBed) ? (m.ambienceBed as Bed) : null;
    const db = m && Number.isFinite(m.ambienceDb)
      ? Math.max(-38, Math.min(-18, m.ambienceDb)) : -28;
    out.push({ start: t, end: t + d, bed, db });
    t += d;
  }
  return out;
}

const CROSSFADE_SEC = 1.4;
const EDGE_FADE_SEC = 0.8;

/**
 * Master scale for the bed: user volume x the PulseCut mix's .9
 * headroom normally; when she enables AudioMaster, her foley and
 * headroom sliders replace that .9 (probe 2026-12-24: enabling
 * Balanced — or even pushing foley to max — silenced rain/ocean
 * ambience entirely, because manual master was treated as mute).
 */
function ambienceMasterScale(project: VideoProject): number {
  if (project.audioMuted) return 0;
  const volume = Number.isFinite(project.audioVolume)
    ? Math.max(0, Math.min(1, project.audioVolume)) : 1;
  if (!project.audioMaster?.enabled) return volume * 0.9;
  const master = normalizeAudioMaster(project.audioMaster);
  return volume * master.foley * master.headroom;
}

/**
 * Bed voices sounding at time t: one normally, two across a bed
 * change (equal-power crossfade centred on the scene boundary),
 * none in directed silence / no-bed scenes. Gain is the planned
 * ambienceDb under the voice, scaled by ambienceMasterScale —
 * never floored up, so a faint bed stays faint.
 */
export function ambienceVoicesAt(project: VideoProject, t: number): AmbienceVoice[] {
  if (!Number.isFinite(t) || t < 0) return [];
  const scale = ambienceMasterScale(project);
  if (scale <= 0) return [];
  const list = spans(project);
  if (!list.length) return [];
  const total = list[list.length - 1].end;
  if (t >= total) return [];
  const edge = Math.min(1, t / EDGE_FADE_SEC, Math.max(0, (total - t) / EDGE_FADE_SEC));
  const gainOf = (db: number) => Math.pow(10, db / 20) * scale * edge;

  const i = list.findIndex(s => t < s.end);
  const cur = list[i < 0 ? list.length - 1 : i];
  const half = CROSSFADE_SEC / 2;
  // Crossfade into the next bed across the boundary.
  const next = list[(i < 0 ? list.length - 1 : i) + 1];
  if (next && t >= cur.end - half && (cur.bed !== next.bed)) {
    const x = (t - (cur.end - half)) / CROSSFADE_SEC;
    const voices: AmbienceVoice[] = [];
    if (cur.bed) voices.push({ bed: cur.bed, gain: gainOf(cur.db) * Math.cos(x * Math.PI / 2) });
    if (next.bed) voices.push({ bed: next.bed, gain: gainOf(next.db) * Math.sin(x * Math.PI / 2) });
    return voices.filter(v => v.gain > 0.0004);
  }
  // Crossfade in from the previous bed just after a boundary.
  const prev = list[(i < 0 ? list.length - 1 : i) - 1];
  if (prev && t < cur.start + half && prev.bed !== cur.bed) {
    const x = (t - (cur.start - half)) / CROSSFADE_SEC;
    const voices: AmbienceVoice[] = [];
    if (prev.bed) voices.push({ bed: prev.bed, gain: gainOf(prev.db) * Math.cos(x * Math.PI / 2) });
    if (cur.bed) voices.push({ bed: cur.bed, gain: gainOf(cur.db) * Math.sin(x * Math.PI / 2) });
    return voices.filter(v => v.gain > 0.0004);
  }
  if (!cur.bed) return [];
  // Same bed across neighbours: ride the planned level smoothly.
  return [{ bed: cur.bed, gain: gainOf(cur.db) }];
}

export function hasAmbience(project: VideoProject): boolean {
  if (ambienceMasterScale(project) <= 0) return false;
  return project.scenes.some(s => s.pulseAudioMix && !s.pulseAudioMix.silence
    && BEDS.has(s.pulseAudioMix.ambienceBed));
}

/** Synthesis recipe per bed: filtered looping noise + slow swell. */
const RECIPES: Record<Bed, {
  type: BiquadFilterType; freq: number; q: number;
  /** One-pole lowpass coefficient while generating the noise. */
  smooth: number;
  swellRateHz: number; swellDepth: number;
  /** Filter-frequency LFO depth in Hz (wind gusts). */
  freqLfoHz: number;
  crackle: boolean;
}> = {
  rain:   { type: 'bandpass', freq: 1900, q: 0.45, smooth: 0.55, swellRateHz: 0.11, swellDepth: 0.06, freqLfoHz: 0, crackle: false },
  river:  { type: 'lowpass',  freq: 750,  q: 0.6,  smooth: 0.22, swellRateHz: 0.16, swellDepth: 0.14, freqLfoHz: 60, crackle: false },
  forest: { type: 'bandpass', freq: 850,  q: 0.5,  smooth: 0.3,  swellRateHz: 0.05, swellDepth: 0.18, freqLfoHz: 90, crackle: false },
  city:   { type: 'lowpass',  freq: 380,  q: 0.5,  smooth: 0.12, swellRateHz: 0.07, swellDepth: 0.12, freqLfoHz: 0, crackle: false },
  room:   { type: 'lowpass',  freq: 240,  q: 0.5,  smooth: 0.08, swellRateHz: 0.03, swellDepth: 0.05, freqLfoHz: 0, crackle: false },
  wind:   { type: 'bandpass', freq: 520,  q: 1.1,  smooth: 0.18, swellRateHz: 0.09, swellDepth: 0.3,  freqLfoHz: 260, crackle: false },
  night:  { type: 'lowpass',  freq: 620,  q: 0.5,  smooth: 0.2,  swellRateHz: 0.04, swellDepth: 0.1,  freqLfoHz: 0, crackle: false },
  crowd:  { type: 'bandpass', freq: 820,  q: 0.55, smooth: 0.34, swellRateHz: 0.55, swellDepth: 0.2,  freqLfoHz: 70, crackle: false },
  ocean:  { type: 'lowpass',  freq: 880,  q: 0.55, smooth: 0.26, swellRateHz: 0.075, swellDepth: 0.45, freqLfoHz: 140, crackle: false },
  fire:   { type: 'lowpass',  freq: 520,  q: 0.5,  smooth: 0.16, swellRateHz: 0.23, swellDepth: 0.16, freqLfoHz: 0, crackle: true },
};

function bedBuffer(ctx: BaseAudioContext, bed: Bed): AudioBuffer {
  const recipe = RECIPES[bed];
  const len = Math.floor(ctx.sampleRate * 4);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Deterministic seed per bed: preview and export render the same
  // bed, and the loop point is crossfaded by wrapping the filter
  // state through a second pass instead of clicking.
  let seed = 987654321;
  for (const ch of bed) seed = (Math.imul(seed, 31) + ch.charCodeAt(0)) >>> 0;
  const white = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 * 2 - 1;
  };
  let state = 0;
  const raw = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    state += recipe.smooth * (white() - state);
    raw[i] = state;
  }
  // Wrap-blend the tail into the head so the loop has no seam.
  const blend = Math.floor(ctx.sampleRate * 0.25);
  let peak = 0.0001;
  for (let i = 0; i < len; i++) {
    const v = i < blend
      ? raw[i] * (i / blend) + raw[len - blend + i] * (1 - i / blend)
      : raw[i];
    data[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  const norm = 0.72 / peak;
  for (let i = 0; i < len; i++) data[i] *= norm;
  if (recipe.crackle) {
    // Sparse deterministic pops over the low rumble.
    for (let n = 0; n < 90; n++) {
      const at = Math.floor((white() * 0.5 + 0.5) * (len - 800));
      const amp = 0.12 + Math.abs(white()) * 0.3;
      for (let j = 0; j < 240; j++) {
        data[at + j] += amp * white() * Math.exp(-j / 42);
      }
    }
  }
  return buf;
}

interface BedNodes { gain: GainNode; stop: () => void }

/**
 * Phase of a bed at an absolute project time. Offline export
 * renders in 10s chunks with 5s warmup, each chunk a fresh engine:
 * restarting the noise buffer and swell LFO at phase zero made the
 * bed jump at every chunk join (buffer position and swell level
 * both discontinuous under the voice). Anchoring buffer offset and
 * LFO phase to project time makes chunk N's warmup land exactly
 * where chunk N-1 left off, and preview/seek agree with export.
 */
export function ambienceBedPhase(projectTimeSec: number, swellRateHz: number): {
  bufferOffsetSec: number; swellPhaseRad: number; freqPhaseRad: number;
} {
  const mod = (x: number, m: number) => ((x % m) + m) % m;
  return {
    bufferOffsetSec: mod(projectTimeSec, 4),
    swellPhaseRad: 2 * Math.PI * swellRateHz * projectTimeSec,
    freqPhaseRad: 2 * Math.PI * swellRateHz * 0.83 * projectTimeSec,
  };
}

/** Oscillator wave sin(θ+φ) via PeriodicWave coefficients. */
function phaseWave(ctx: BaseAudioContext, phaseRad: number): PeriodicWave {
  return ctx.createPeriodicWave(
    new Float32Array([0, Math.sin(phaseRad)]),
    new Float32Array([0, Math.cos(phaseRad)]),
    { disableNormalization: true },
  );
}

/**
 * Live/offline ambience player. One looping voice per bed kind,
 * created lazily and kept; update() rides each bed's gain to the
 * planned voice list, so bed changes crossfade and silence eases
 * out instead of cutting.
 */
export class PulseAmbienceEngine {
  constructor(
    private readonly exportContext?: AudioContext | OfflineAudioContext,
    private readonly output?: AudioNode,
  ) {}
  private ctx: AudioContext | OfflineAudioContext | null = null;
  private beds = new Map<Bed, BedNodes>();

  private ensureContext(): AudioContext | OfflineAudioContext | null {
    if (this.exportContext) { this.ctx = this.exportContext; return this.ctx; }
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext
      || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx instanceof AudioCtx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private bedNodes(ctx: BaseAudioContext, bed: Bed, projectTimeAtStart: number): BedNodes {
    const existing = this.beds.get(bed);
    if (existing) return existing;
    const recipe = RECIPES[bed];
    const phase = ambienceBedPhase(projectTimeAtStart, recipe.swellRateHz);
    const source = ctx.createBufferSource();
    source.buffer = bedBuffer(ctx, bed);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = recipe.type;
    filter.frequency.value = recipe.freq;
    filter.Q.value = recipe.q;
    const swell = ctx.createGain();
    swell.gain.value = 1 - recipe.swellDepth / 2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter); filter.connect(swell); swell.connect(gain);
    gain.connect(this.output ?? ctx.destination);
    const lfo = ctx.createOscillator();
    lfo.setPeriodicWave(phaseWave(ctx, phase.swellPhaseRad));
    lfo.frequency.value = recipe.swellRateHz;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = recipe.swellDepth / 2;
    lfo.connect(lfoGain); lfoGain.connect(swell.gain);
    let freqLfo: OscillatorNode | undefined;
    if (recipe.freqLfoHz > 0) {
      freqLfo = ctx.createOscillator();
      freqLfo.setPeriodicWave(phaseWave(ctx, phase.freqPhaseRad));
      freqLfo.frequency.value = recipe.swellRateHz * 0.83;
      const fg = ctx.createGain();
      fg.gain.value = recipe.freqLfoHz;
      freqLfo.connect(fg); fg.connect(filter.frequency);
      freqLfo.start();
    }
    source.start(0, phase.bufferOffsetSec);
    lfo.start();
    const nodes: BedNodes = {
      gain,
      stop: () => {
        try { source.stop(); } catch { /* already stopped */ }
        try { lfo.stop(); } catch { /* already stopped */ }
        try { freqLfo?.stop(); } catch { /* already stopped */ }
        gain.disconnect();
      },
    };
    this.beds.set(bed, nodes);
    return nodes;
  }

  /** Start (or re-aim) the bed at project time t. */
  start(project: VideoProject, t: number, at?: number): void {
    this.update(project, t, at);
  }

  update(project: VideoProject, t: number, at?: number): void {
    const voices = ambienceVoicesAt(project, t);
    if (!voices.length && !this.beds.size) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const when = at ?? ctx.currentTime;
    const wanted = new Map(voices.map(v => [v.bed, v.gain]));
    for (const [bed, nodes] of this.beds) {
      if (!wanted.has(bed)) {
        nodes.gain.gain.setTargetAtTime(0, when, 0.18);
      }
    }
    // Project time at ctx time zero (offline chunk warmup start /
    // live now), so a freshly created bed starts in phase with the
    // absolute timeline instead of restarting at phase zero.
    const projectTimeAtStart = t - (when - ctx.currentTime);
    for (const [bed, gain] of wanted) {
      const nodes = this.bedNodes(ctx, bed, projectTimeAtStart);
      nodes.gain.gain.setTargetAtTime(gain, when, 0.18);
    }
  }

  stop(): void {
    for (const nodes of this.beds.values()) nodes.stop();
    this.beds.clear();
    if (!this.exportContext && this.ctx && 'close' in this.ctx) {
      void (this.ctx as AudioContext).close().catch(() => {});
    }
    this.ctx = null;
  }
}
