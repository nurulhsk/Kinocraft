import { cueSceneSpans, type SubtitleCue } from './subtitles';
import type {
  CanvasElement,
  DetectedBeat,
  DetectedPause,
  EntranceAnimation,
  GraphicShapeKind,
  LoopAnimation,
  MotionEasing,
  PatternVisualKind,
  Scene,
  SceneArchetype,
  TransitionType,
  VoiceoverCutMode,
  VoiceoverVisualStyle,
} from '../types/studio';

export const ATTACHED_STUDIO_VOICEOVER = {
  name: 'Clean? — Brand Narrator VO',
  audioUrl: '/assets/aistudio/ElevenLabs_2026-11-29T03_29_40__s100_sim100_v4_78cc814f.mp3',
  transcript:
    "There's a beautiful word that corporations have become particularly fond of. Clean. Clean energy, clean technology, clean transportation, a clean future. Put that word beside a product, paint the advertisement green, show a few mountains in the background, and suddenly an industrial corporation becomes a guardian of nature. But I have a question. Clean where?",
};

export type PulseCutLayoutId =
  | 'editorial-split-right'
  | 'editorial-split-left'
  | 'kinetic-spotlight'
  | 'cadence-process-flow'
  | 'metric-wave-deck'
  | 'contrast-comparison'
  | 'checklist-breakdown'
  | 'browser-showcase'
  | 'device-reel-focus'
  | 'donut-spotlight'
  | 'quote-chat-card'
  | 'finale-callout-banner';

export const PULSECUT_LAYOUT_LABELS: Record<PulseCutLayoutId, string> = {
  'editorial-split-right': 'Editorial Split',
  'editorial-split-left': 'Mirrored Feature',
  'kinetic-spotlight': 'Kinetic Spotlight',
  'cadence-process-flow': 'Cadence Flow',
  'metric-wave-deck': 'Energy Wave Deck',
  'contrast-comparison': 'Contrast Compare',
  'checklist-breakdown': 'Beat Checklist',
  'browser-showcase': 'Browser Showcase',
  'device-reel-focus': 'Mobile Spotlight',
  'donut-spotlight': 'Energy Donut',
  'quote-chat-card': 'Quote Callout',
  'finale-callout-banner': 'Finale Banner',
};

export interface AcousticProfile {
  durationSec: number;
  frameDurationSec: number;
  rms: number[];
  flux: number[];
  zcr: number[];
  noiseFloor: number;
  peakRms: number;
  meanRms: number;
  waveform: number[]; // 120 normalized bars for UI visualization
}

export interface PulseCutSettings {
  cutMode: VoiceoverCutMode;
  minPauseMs: number; // 120 - 650
  beatSensitivity: number; // 0.25 - 0.95 (higher = detects more beats)
  visualStyle: VoiceoverVisualStyle;
  transcript?: string;
  audioName?: string;
  variationSeed?: number;
  manualCutsSec?: number[];
  removedCutsSec?: number[];
  subtitleCues?: SubtitleCue[];
}

export interface SceneSegmentBlueprint {
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  cutReason: 'opener' | 'pause' | 'beat' | 'cadence' | 'manual';
  precededByPauseMs: number;
  avgEnergy: number;
  peakEnergy: number;
  spectralBrightness: number;
  energyCurve: number[];
  beatOffsetsSec: number[];
  cadenceRate: number;
  archetype: SceneArchetype;
  archetypeLabel: string;
  layoutId: PulseCutLayoutId;
  layoutLabel: string;
  easing: MotionEasing;
  headline: string;
  caption: string;
  subItems: string[];
  matchedIcon: string;
  sceneSeed: number;
}

export interface PulseCutAnalysisResult {
  profile: AcousticProfile;
  pauses: DetectedPause[];
  beats: DetectedBeat[];
  cutTimesSec: number[];
  segments: SceneSegmentBlueprint[];
  acousticSeed: number;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx];
}

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Computes a deterministic 32-bit acoustic fingerprint from an audio track's real PCM features,
 * optional filename, and user remix variation seed. Different voiceover recordings naturally
 * produce distinct layout choreography, palettes, patterns, and transitions.
 */
export function computeAcousticFingerprint(
  profile: AcousticProfile,
  audioName = '',
  variationSeed = 0
): number {
  let h = 2166136261 >>> 0;
  const mix = (n: number) => {
    h ^= Math.round(n) >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
  };

  mix(profile.durationSec * 1000);
  mix(profile.peakRms * 10000);
  mix(profile.meanRms * 10000);
  mix(profile.noiseFloor * 10000);
  mix(variationSeed * 7919 + 131);

  // Sample 16 evenly spaced waveform peaks + ZCR values to reflect unique vocal contour
  const wfLen = profile.waveform.length;
  for (let i = 0; i < 16 && wfLen > 0; i++) {
    const idx = Math.floor((i / 16) * wfLen);
    mix(profile.waveform[idx] * 997 + i * 31);
  }
  const zcrLen = profile.zcr.length;
  for (let i = 0; i < 8 && zcrLen > 0; i++) {
    const idx = Math.floor((i / 8) * zcrLen);
    mix(profile.zcr[idx] * 4093);
  }

  if (audioName.trim()) {
    mix(hashString(audioName.trim().toLowerCase()));
  }

  return h >>> 0;
}

function humanizeAudioTopic(audioName?: string): string {
  if (!audioName) return '';
  const cleaned = audioName
    .replace(/\.[^.]+$/, '')
    .replace(/\b(elevenlabs|audio|voiceover|vo|recording|final|v\d+|s\d+|sim\d+|mp3|wav|m4a)\b/gi, ' ')
    .replace(/[0-9]{4}[-_][0-9]{2}[-_][0-9]{2}/g, ' ')
    .replace(/[0-9a-f]{6,}/gi, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned.length < 3) return '';
  const words = cleaned
    .split(' ')
    .filter((w) => w.length >= 2 && !/^\d+$/.test(w))
    .slice(0, 4);
  if (words.length === 0) return '';
  return words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

/**
 * Stage 1: Real acoustic DSP extraction on raw mono PCM audio samples.
 * Computes 20ms frame RMS energy, spectral/amplitude onset flux, zero-crossing rate,
 * adaptive noise floor, and a 120-bar normalized waveform summary.
 */
export function extractAcousticFeatures(
  samples: Float32Array,
  sampleRate: number
): AcousticProfile {
  const safeRate = Math.max(8000, sampleRate || 44100);
  const durationSec = samples.length / safeRate;
  const frameDurationSec = 0.02; // 20ms analysis window (50 fps)
  const frameSize = Math.max(64, Math.round(safeRate * frameDurationSec));
  const frameCount = Math.max(1, Math.floor(samples.length / frameSize));

  const rms: number[] = new Array(frameCount);
  const zcr: number[] = new Array(frameCount);
  const flux: number[] = new Array(frameCount);

  let prevRms = 0;
  let prevZcr = 0;
  let rmsSum = 0;

  for (let f = 0; f < frameCount; f++) {
    const offset = f * frameSize;
    let sumSq = 0;
    let crossings = 0;
    let prevSample = samples[offset] || 0;

    for (let i = 0; i < frameSize; i++) {
      const s = samples[offset + i] || 0;
      sumSq += s * s;
      if ((s >= 0 && prevSample < 0) || (s < 0 && prevSample >= 0)) {
        crossings++;
      }
      prevSample = s;
    }

    const frameRms = Math.sqrt(sumSq / frameSize);
    const frameZcr = crossings / frameSize;
    rms[f] = frameRms;
    zcr[f] = frameZcr;
    rmsSum += frameRms;

    // Positive onset flux combines upward energy surge + consonant ZCR articulation
    const energyDelta = Math.max(0, frameRms - prevRms);
    const zcrDelta = Math.max(0, frameZcr - prevZcr) * 0.15;
    flux[f] = energyDelta + zcrDelta * frameRms;

    prevRms = frameRms;
    prevZcr = frameZcr;
  }

  const noiseFloor = percentile(rms, 0.12);
  const peakRms = Math.max(noiseFloor + 0.01, percentile(rms, 0.98));
  const meanRms = rmsSum / frameCount;

  // Downsample RMS envelope cleanly into 120 visual bars in [0.05, 1]
  const barCount = 120;
  const waveform: number[] = [];
  for (let b = 0; b < barCount; b++) {
    const startF = Math.floor((b / barCount) * frameCount);
    const endF = Math.max(startF + 1, Math.floor(((b + 1) / barCount) * frameCount));
    let localPeak = 0;
    for (let f = startF; f < endF && f < frameCount; f++) {
      if (rms[f] > localPeak) localPeak = rms[f];
    }
    const norm = Math.max(0.05, Math.min(1, localPeak / peakRms));
    waveform.push(Number(norm.toFixed(3)));
  }

  return {
    durationSec: Number(durationSec.toFixed(3)),
    frameDurationSec,
    rms,
    flux,
    zcr,
    noiseFloor,
    peakRms,
    meanRms,
    waveform,
  };
}

/**
 * Stage 2: Detects authentic vocal breath/silence pause valleys and vocal emphasis beats.
 */
export function detectPausesAndBeats(
  profile: AcousticProfile,
  minPauseMs: number,
  beatSensitivity: number
): { pauses: DetectedPause[]; beats: DetectedBeat[] } {
  const { rms, flux, frameDurationSec, noiseFloor, peakRms, durationSec } = profile;
  const dynamicRange = Math.max(0.008, peakRms - noiseFloor);

  // Adaptive silence threshold scales cleanly with recording loudness
  const silenceThreshold = noiseFloor + dynamicRange * 0.11;
  const minPauseFrames = Math.max(3, Math.round(minPauseMs / (frameDurationSec * 1000)));

  const pauses: DetectedPause[] = [];
  let inSilence = false;
  let silenceStart = 0;
  let silenceRmsSum = 0;

  for (let i = 0; i < rms.length; i++) {
    const quiet = rms[i] <= silenceThreshold;
    if (quiet && !inSilence) {
      inSilence = true;
      silenceStart = i;
      silenceRmsSum = rms[i];
    } else if (quiet && inSilence) {
      silenceRmsSum += rms[i];
    } else if (!quiet && inSilence) {
      const len = i - silenceStart;
      if (len >= minPauseFrames) {
        const startSec = silenceStart * frameDurationSec;
        const endSec = i * frameDurationSec;
        // Ignore outer leading/trailing padding silence
        if (startSec > 0.35 && endSec < durationSec - 0.35) {
          const avgSil = silenceRmsSum / len;
          const depth = Math.max(0, Math.min(1, 1 - avgSil / Math.max(0.001, silenceThreshold)));
          pauses.push({
            startSec: Number(startSec.toFixed(2)),
            endSec: Number(endSec.toFixed(2)),
            midSec: Number(((startSec + endSec) / 2).toFixed(2)),
            durationMs: Math.round((endSec - startSec) * 1000),
            depth: Number(depth.toFixed(2)),
          });
        }
      }
      inSilence = false;
    }
  }

  // Beat / Vocal Emphasis Peak Detection using onset flux + vocal loudness
  const peakFlux = Math.max(0.005, percentile(flux, 0.97));
  const clampedSens = Math.max(0.2, Math.min(0.95, beatSensitivity));
  const scoreThreshold = 0.62 - clampedSens * 0.36;
  const minBeatGapFrames = Math.round(0.34 / frameDurationSec); // 340ms min inter-beat gap

  const rawScores = rms.map((r, i) => {
    const normR = Math.min(1.2, Math.max(0, (r - noiseFloor) / dynamicRange));
    const normF = Math.min(1.2, flux[i] / peakFlux);
    return 0.58 * normF + 0.42 * normR;
  });

  const beats: DetectedBeat[] = [];
  let lastBeatFrame = -minBeatGapFrames;

  for (let i = 2; i < rawScores.length - 2; i++) {
    const s = rawScores[i];
    if (s < scoreThreshold) continue;
    if (
      s >= rawScores[i - 1] &&
      s >= rawScores[i - 2] &&
      s > rawScores[i + 1] &&
      s >= rawScores[i + 2]
    ) {
      if (i - lastBeatFrame >= minBeatGapFrames) {
        const timeSec = Number((i * frameDurationSec).toFixed(2));
        if (timeSec >= 0.12 && timeSec <= durationSec - 0.15) {
          const strength = Number(Math.min(1, s / 1.05).toFixed(2));
          const followsPause = pauses.some(
            (p) => timeSec >= p.endSec - 0.06 && timeSec <= p.endSec + 0.32
          );
          beats.push({
            timeSec,
            strength,
            isPrimary: strength >= 0.68 || followsPause,
          });
          lastBeatFrame = i;
        }
      }
    }
  }

  return { pauses, beats };
}

/**
 * Sentence-first scene units (owner verdict 2026-12-22): when a transcript
 * is present, scenes follow the SENTENCES, not acoustic segments — one
 * scene per sentence, with list/long sentences split at their commas so
 * each spoken item ("clean energy", "clean technology", ...) gets its own
 * matching scene, and a transformation ("an industrial corporation
 * becomes a guardian of nature") split into subject scene + result scene.
 * Acoustic pauses only TIME these units; they never invent or merge them.
 */
export function splitTranscriptIntoSceneUnits(transcript: string): string[] {
  const cleaned = transcript.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const sentences = cleaned
    .split(/(?<=[.!?\u0964])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const units: string[] = [];
  const pushUnit = (raw: string) => {
    const unit = raw.replace(/^[,;:\s]+|[,;:\s]+$/g, '').trim();
    if (!unit) return;
    // Transformation: subject scene, then result scene.
    const m = unit.match(/^(.+?)\s+(?:becomes|became|turns into|turned into)\s+(.+)$/i);
    if (m && m[1].split(/\s+/).length >= 3 && m[2].split(/\s+/).length >= 3) {
      units.push(m[1].trim(), m[2].trim());
      return;
    }
    units.push(unit);
  };
  for (const sentence of sentences) {
    const clauses = sentence
      .split(/(?<=[,;:])\s+/)
      .map((c) => c.trim())
      .filter(Boolean);
    const listLike = clauses.length >= 3
      || (clauses.length >= 2 && sentence.length > 58)
      || (clauses.length >= 2 && clauses.every((c) => c.split(/\s+/).length <= 5));
    if (listLike) clauses.forEach(pushUnit);
    else pushUnit(sentence);
  }
  return units;
}

function splitScriptClauses(transcript: string): string[] {
  const cleaned = transcript.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const clauses: string[] = [];
  for (const sent of sentences) {
    if (sent.length <= 58) {
      clauses.push(sent);
    } else {
      const subParts = sent
        .split(/(?<=[,;:])\s+/)
        .map((p) => p.trim())
        .filter(Boolean);
      clauses.push(...subParts);
    }
  }
  return clauses;
}

const KEYWORD_ICON_RULES: Array<[RegExp, string]> = [
  [/\b(questions?|where|why|how|ask|wonder)\b/i, 'HelpCircle'],
  [/\b(mountains?|peaks?|summits?|hills?|alps)\b/i, 'Mountain'],
  [/\b(nature|forests?|trees?|leaf|leaves|green|eco|earth|planet|guardians?)\b/i, 'Leaf'],
  [/\b(energy|power|electric|solar|volts?|bolts?)\b/i, 'Zap'],
  [/\b(tech|technology|chips?|ai|digital|code|software)\b/i, 'Cpu'],
  [/\b(transport|transportation|cars?|vehicles?|transit|drive|ev)\b/i, 'Car'],
  [/\b(industry|industrial|factor(?:y|ies)|corporations?|corporate|compan(?:y|ies)|buildings?)\b/i, 'Factory'],
  [/\b(future|tomorrow|world|global|vision)\b/i, 'Globe'],
  [/\b(products?|brands?|packages?|launch|box)\b/i, 'Package'],
  [/\b(paint|ads?|advertisements?|marketing|campaigns?|design)\b/i, 'Palette'],
  [/\b(clean|pure|fresh|spark|beautiful|words?)\b/i, 'Sparkles'],
  [/\b(shields?|protect|safe|trust|security)\b/i, 'ShieldCheck'],
  [/\b(growth|metrics?|charts?|revenue|scale|data)\b/i, 'TrendingUp'],
  [/\b(money|prices?|costs?|profits?|banks?|finance)\b/i, 'Wallet'],
  [/\b(phones?|apps?|mobile|android)\b/i, 'Smartphone'],
  [/\b(time|fast|speed|instant|seconds?)\b/i, 'Timer'],
  [/\b(music|audio|sound|voice|podcast|mic|listen)\b/i, 'AudioWaveform'],
  [/\b(team|people|users?|community|customers?|creator)\b/i, 'Users'],
  [/\b(video|film|cinema|story|scene|studio|camera)\b/i, 'Clapperboard'],
  [/\b(health|medical|fitness|heart|wellness|sleep)\b/i, 'HeartPulse'],
];

const ARCHETYPE_FALLBACK_ICONS: Record<SceneArchetype, string[]> = {
  'hook-opener': ['Sparkles', 'Mic', 'Compass', 'Radio', 'Rocket', 'Aperture'],
  'punch-word': ['Zap', 'Flame', 'Target', 'Crosshair', 'Bolt', 'Award'],
  'rapid-cadence': ['Layers', 'Activity', 'Workflow', 'Cpu', 'Gauge', 'BarChart3'],
  'editorial-story': ['Globe', 'Lightbulb', 'Sliders', 'TrendingUp', 'ShieldCheck', 'Compass', 'Boxes', 'Radar'],
  'cliffhanger-cta': ['HelpCircle', 'ArrowUpRight', 'Rocket', 'Eye', 'Send', 'CheckCircle2'],
};

export function matchIconForText(
  text: string,
  archetype: SceneArchetype,
  index: number,
  seedOffset = 0
): string {
  for (const [pattern, iconName] of KEYWORD_ICON_RULES) {
    if (pattern.test(text)) return iconName;
  }
  const pool = ARCHETYPE_FALLBACK_ICONS[archetype];
  return pool[(index + seedOffset) % pool.length];
}

function summarizeHeadline(
  clause: string,
  archetype: SceneArchetype,
  layoutId: PulseCutLayoutId,
  index: number,
  audioTopic: string,
  peakEnergy: number
): string {
  const clean = clause.replace(/^["'\s]+|["'\s]+$/g, '').trim();
  if (clean) {
    if (clean.length <= 36) return clean;
    const words = clean.split(/\s+/);
    return `${words.slice(0, 6).join(' ')}…`;
  }

  // Acoustic-driven contextual headline when no written script is supplied
  if (index === 0 && audioTopic) {
    return audioTopic;
  }

  const layoutHeadlines: Record<PulseCutLayoutId, string[]> = {
    'editorial-split-right': ['Core Story Arc', 'Key Perspective', 'Narrative Angle'],
    'editorial-split-left': ['Closer Breakdown', 'Inside The Shift', 'Key Turning Point'],
    'kinetic-spotlight': ['Peak Emphasis', 'Standout Moment', 'Key Impact'],
    'cadence-process-flow': ['Three-Beat Sequence', 'Step-by-Step Cadence', 'Momentum Chain'],
    'metric-wave-deck': ['Energy Surge', 'Momentum Signal', 'Key Performance'],
    'contrast-comparison': ['Before vs After', 'The Contrast Shift', 'Two Approaches'],
    'checklist-breakdown': ['Key Takeaways', 'Essential Pillars', 'Core Highlights'],
    'browser-showcase': ['Live Walkthrough', 'Workspace Preview', 'Platform In Action'],
    'device-reel-focus': ['Mobile Experience', 'On-Device Moment', 'Pocket Preview'],
    'donut-spotlight': ['Impact Share', 'Focus Spotlight', 'Signal Ratio'],
    'quote-chat-card': ['Direct Takeaway', 'Featured Voice', 'Key Statement'],
    'finale-callout-banner': [
      audioTopic ? `${audioTopic} · Next` : 'What Happens Next?',
      'Final Takeaway',
      'Closing Callout',
    ],
  };

  if (archetype === 'punch-word' && peakEnergy >= 0.85) {
    return 'High-Impact Peak';
  }
  const pool = layoutHeadlines[layoutId];
  return pool[index % pool.length];
}

function extractSubItems(
  clause: string,
  beatCount: number,
  layoutId: PulseCutLayoutId,
  audioTopic: string
): string[] {
  const commaParts = clause
    .split(/[,;]+/)
    .map((p) => p.replace(/\.$/, '').trim())
    .filter((p) => p.length >= 3);
  if (commaParts.length >= 2) {
    return commaParts.slice(0, 3);
  }
  const words = clause.replace(/[.!?]/g, '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 6) {
    const chunk = Math.ceil(words.length / 3);
    return [
      words.slice(0, chunk).join(' '),
      words.slice(chunk, chunk * 2).join(' '),
      words.slice(chunk * 2).join(' '),
    ].filter(Boolean);
  }
  if (layoutId === 'checklist-breakdown') {
    return [
      audioTopic ? `${audioTopic} intro` : 'Synced to vocal beats',
      'Dynamic motion presets',
      'Editable canvas layers',
    ];
  }
  const fallback = ['Setup Cue', 'Build Energy', 'Key Payoff'];
  return fallback.slice(0, Math.max(2, Math.min(3, beatCount || 3)));
}

/**
 * Selects a visually distinct, non-repeating composition layout for each voiceover segment
 * based on its archetype, real acoustic characteristics, and the track's unique acoustic hash.
 */
function selectSegmentLayout(params: {
  archetype: SceneArchetype;
  idx: number;
  acousticSeed: number;
  avgEnergy: number;
  peakEnergy: number;
  spectralBrightness: number;
  precededByPauseMs: number;
  cadenceRate: number;
  usedLayouts: PulseCutLayoutId[];
  prevLayout: PulseCutLayoutId | null;
}): PulseCutLayoutId {
  const {
    archetype,
    idx,
    acousticSeed,
    avgEnergy,
    peakEnergy,
    spectralBrightness,
    precededByPauseMs,
    cadenceRate,
    usedLayouts,
    prevLayout,
  } = params;

  let candidates: PulseCutLayoutId[];

  if (archetype === 'hook-opener') {
    candidates = [
      'editorial-split-right',
      'browser-showcase',
      'device-reel-focus',
      'editorial-split-left',
      'metric-wave-deck',
    ];
  } else if (archetype === 'cliffhanger-cta') {
    candidates = [
      'finale-callout-banner',
      'quote-chat-card',
      'kinetic-spotlight',
      'donut-spotlight',
    ];
  } else if (archetype === 'punch-word') {
    candidates = [
      'kinetic-spotlight',
      'donut-spotlight',
      'metric-wave-deck',
      'quote-chat-card',
    ];
  } else if (archetype === 'rapid-cadence') {
    candidates = [
      'cadence-process-flow',
      'checklist-breakdown',
      'metric-wave-deck',
      'contrast-comparison',
    ];
  } else {
    // Rich editorial narrative pool ranked dynamically by real segment acoustics
    const dynamicPool: PulseCutLayoutId[] = [];
    if (precededByPauseMs >= 320) dynamicPool.push('contrast-comparison', 'quote-chat-card');
    if (peakEnergy >= 0.72 || avgEnergy >= 0.56) dynamicPool.push('metric-wave-deck', 'donut-spotlight');
    if (spectralBrightness >= 0.08) dynamicPool.push('browser-showcase', 'device-reel-focus');
    if (cadenceRate >= 0.75) dynamicPool.push('checklist-breakdown', 'cadence-process-flow');

    const fullNarrativePool: PulseCutLayoutId[] = [
      ...dynamicPool,
      'editorial-split-left',
      'contrast-comparison',
      'metric-wave-deck',
      'checklist-breakdown',
      'browser-showcase',
      'device-reel-focus',
      'donut-spotlight',
      'quote-chat-card',
      'editorial-split-right',
      'cadence-process-flow',
      'kinetic-spotlight',
    ];
    // Deduplicate while preserving acoustic priority order
    candidates = Array.from(new Set(fullNarrativePool));
  }

  // Rotate starting offset using the unique acoustic fingerprint so every upload picks a fresh composition!
  const rot = (acousticSeed + idx * 5) % candidates.length;
  const rotated = [...candidates.slice(rot), ...candidates.slice(0, rot)];

  // 1st priority: unused layout that differs from previous scene
  const unused = rotated.find((id) => id !== prevLayout && !usedLayouts.includes(id));
  if (unused) return unused;

  // 2nd priority: least-recently-used layout that differs from previous scene
  const nonAdjacent = rotated.filter((id) => id !== prevLayout);
  if (nonAdjacent.length > 0) {
    nonAdjacent.sort((a, b) => usedLayouts.lastIndexOf(a) - usedLayouts.lastIndexOf(b));
    return nonAdjacent[0];
  }

  return rotated[0];
}

/**
 * Stage 3: Acoustic-Cadence Cut Scoring + Archetype Classification + Non-Repeating Layout Assignment.
 * Dynamically creates as many scenes as the audio's pauses and vocal beats demand.
 */
export function analyzeVoiceoverToBlueprints(
  profile: AcousticProfile,
  settings: PulseCutSettings
): PulseCutAnalysisResult {
  const { pauses, beats } = detectPausesAndBeats(
    profile,
    settings.minPauseMs,
    settings.beatSensitivity
  );
  const timedSpans = settings.subtitleCues?.length ? cueSceneSpans(settings.subtitleCues, profile.durationSec) : undefined;
  // Never silently pad a short voiceover or round each scene independently:
  // the generated cut boundaries must share the narration's clock.
  const totalSec = profile.durationSec;
  if (!Number.isFinite(totalSec) || totalSec <= 0) throw new Error('Invalid voiceover duration.');
  const acousticSeed = computeAcousticFingerprint(
    profile,
    settings.audioName,
    settings.variationSeed ?? 0
  );
  const audioTopic = humanizeAudioTopic(settings.audioName);

  // Sentence-first mode: a transcript decides WHAT the scenes are (one per
  // sentence / list item); acoustic pauses only decide WHEN each starts.
  // Manual cuts and timed subtitle cues keep their existing authority.
  const sentenceUnits = !timedSpans && settings.transcript && !(settings.manualCutsSec?.length)
    ? splitTranscriptIntoSceneUnits(settings.transcript)
    : [];
  const sentenceMode = sentenceUnits.length >= 2
    && totalSec / sentenceUnits.length >= 0.55;
  const sentenceCuts: { timeSec: number; pauseMs: number }[] = [];
  if (sentenceMode) {
    // Short list-item pauses (~150ms) matter here, below the cut threshold.
    const finePauses = detectPausesAndBeats(
      profile, Math.min(110, settings.minPauseMs), settings.beatSensitivity,
    ).pauses;
    const removedCuts = settings.removedCutsSec ?? [];
    // Spoken weight: characters plus a per-unit breath allowance.
    const weights = sentenceUnits.map((u) => u.replace(/\s/g, '').length + 7);
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const expected: number[] = [];
    let cum = 0;
    for (let i = 0; i < weights.length - 1; i++) {
      cum += weights[i];
      expected.push((cum / totalWeight) * totalSec);
    }
    // DP: choose one boundary per unit gap, preferring real pause
    // midpoints near the expected position, monotonic with >=0.5s scenes.
    interface Choice { timeSec: number; pauseMs: number; cost: number; prev: number }
    let layer: Choice[] = [{ timeSec: 0, pauseMs: 0, cost: 0, prev: -1 }];
    const layers: Choice[][] = [layer];
    for (let i = 0; i < expected.length; i++) {
      const exp = expected[i];
      const options = new Map<number, number>();
      options.set(Number(exp.toFixed(2)), 0);
      for (const pause of finePauses) {
        if (Math.abs(pause.midSec - exp) > 1.7) continue;
        if (removedCuts.some((r) => Math.abs(r - pause.midSec) < 0.3)) continue;
        options.set(pause.midSec, pause.durationMs);
      }
      const next: Choice[] = [];
      for (const [timeSec, pauseMs] of options) {
        if (timeSec < 0.5 || timeSec > totalSec - 0.5) continue;
        let best: Choice | null = null;
        layer.forEach((prevChoice, prevIndex) => {
          if (timeSec - prevChoice.timeSec < 0.5) return;
          const cost = prevChoice.cost + Math.abs(timeSec - exp)
            + (pauseMs > 0 ? -0.35 : 0.45);
          if (!best || cost < best.cost) {
            best = { timeSec, pauseMs, cost, prev: prevIndex };
          }
        });
        if (best) next.push(best);
      }
      layer = next.length ? next : [{
        timeSec: Number(Math.min(totalSec - 0.5, Math.max(0.5, exp)).toFixed(2)),
        pauseMs: 0, cost: 1e9, prev: 0,
      }];
      layers.push(layer);
    }
    let cursor = layer.reduce((bi, c, i) => (c.cost < layer[bi].cost ? i : bi), 0);
    const chosen: { timeSec: number; pauseMs: number }[] = [];
    for (let i = layers.length - 1; i >= 1; i--) {
      const choice = layers[i][cursor];
      chosen.unshift({ timeSec: choice.timeSec, pauseMs: choice.pauseMs });
      cursor = Math.max(0, choice.prev);
    }
    sentenceCuts.push(...chosen);
  }

  const minSegSec =
    settings.cutMode === 'beats' ? 1.15 : settings.cutMode === 'hybrid' ? 1.35 : 1.7;
  const maxSegSec =
    settings.cutMode === 'beats' ? 3.2 : settings.cutMode === 'hybrid' ? 4.8 : 6.4;

  interface CandidateCut {
    timeSec: number;
    score: number;
    reason: 'pause' | 'beat' | 'cadence' | 'manual';
    pauseMs: number;
  }

  const candidates: CandidateCut[] = [];

  if (!timedSpans) for (const pause of pauses) {
    const cutTime = Number(Math.min(pause.endSec - 0.04, pause.midSec + 0.04).toFixed(2));
    const pauseScore = Math.min(1, pause.durationMs / 450) * 0.75 + pause.depth * 0.25;
    candidates.push({
      timeSec: Math.max(0.5, Math.min(totalSec - 0.5, cutTime)),
      score: settings.cutMode === 'beats' ? pauseScore * 0.85 : pauseScore * 1.15,
      reason: 'pause',
      pauseMs: pause.durationMs,
    });
  }

  if (!timedSpans && (settings.cutMode === 'hybrid' || settings.cutMode === 'beats')) {
    for (const beat of beats) {
      const nearPause = pauses.some(
        (p) => Math.abs(beat.timeSec - p.endSec) < 0.45 || Math.abs(beat.timeSec - p.midSec) < 0.45
      );
      if (nearPause) continue;
      if (settings.cutMode === 'hybrid' && !beat.isPrimary) continue;
      if (beat.timeSec < minSegSec || beat.timeSec > totalSec - minSegSec) continue;
      candidates.push({
        timeSec: beat.timeSec,
        score: settings.cutMode === 'beats' ? beat.strength * 1.05 : beat.strength * 0.72,
        reason: beat.isPrimary ? 'beat' : 'cadence',
        pauseMs: 0,
      });
    }
  }

  const removed = settings.removedCutsSec ?? [];
  const manual = settings.manualCutsSec ?? [];
  const selected: CandidateCut[] = [];

  if (!timedSpans) for (const mTime of manual) {
    if (mTime > 0.5 && mTime < totalSec - 0.5) {
      selected.push({ timeSec: Number(mTime.toFixed(2)), score: 2, reason: 'manual', pauseMs: 0 });
    }
  }

  const sortedCandidates = candidates.slice().sort((a, b) => b.score - a.score);
  for (const cand of sortedCandidates) {
    const isRemoved = removed.some((r) => Math.abs(r - cand.timeSec) < 0.3);
    if (isRemoved) continue;

    const effectiveMinGap = cand.pauseMs >= 320 ? Math.min(minSegSec, 0.95) : minSegSec;
    const tooClose =
      cand.timeSec < effectiveMinGap ||
      totalSec - cand.timeSec < 0.85 ||
      selected.some((s) => Math.abs(s.timeSec - cand.timeSec) < effectiveMinGap);

    if (!tooClose) {
      selected.push(cand);
    }
  }

  selected.sort((a, b) => a.timeSec - b.timeSec);

  // Enforce maxSegSec: subdivide any overly long unbroken span at its strongest internal beat
  // Scales dynamically with totalSec so 10-minute, 30-minute, or hour-long videos segment smoothly.
  const maxSafetyLoops = Math.max(24, Math.ceil(totalSec / Math.max(1.5, maxSegSec)) * 2);
  let changed = !timedSpans && !sentenceMode;
  let safetyLoops = 0;
  while (changed && safetyLoops < maxSafetyLoops) {
    changed = false;
    safetyLoops++;
    const boundaries = [0, ...selected.map((s) => s.timeSec), totalSec];
    for (let i = 0; i < boundaries.length - 1; i++) {
      const spanStart = boundaries[i];
      const spanEnd = boundaries[i + 1];
      const spanDur = spanEnd - spanStart;
      if (spanDur > maxSegSec) {
        const windowStart = spanStart + Math.max(minSegSec, spanDur * 0.3);
        const windowEnd = spanEnd - Math.max(minSegSec, spanDur * 0.3);
        const midBeats = beats.filter((b) => b.timeSec >= windowStart && b.timeSec <= windowEnd);
        const bestBeat = midBeats.sort((a, b) => b.strength - a.strength)[0];
        const splitTime = Number(
          (bestBeat ? bestBeat.timeSec : (spanStart + spanEnd) / 2).toFixed(2)
        );
        const isRemoved = removed.some((r) => Math.abs(r - splitTime) < 0.3);
        if (!isRemoved && splitTime - spanStart >= 0.9 && spanEnd - splitTime >= 0.9) {
          selected.push({
            timeSec: splitTime,
            score: 0.6,
            reason: bestBeat ? 'beat' : 'cadence',
            pauseMs: 0,
          });
          selected.sort((a, b) => a.timeSec - b.timeSec);
          changed = true;
          break;
        }
      }
    }
  }

  if (timedSpans) {
    selected.splice(0, selected.length, ...timedSpans.slice(1).map(s => ({timeSec: s.startSec, score: 2, reason: 'manual' as const, pauseMs: 0})));
  }
  if (sentenceMode) {
    selected.splice(0, selected.length, ...sentenceCuts.map(c => ({
      timeSec: c.timeSec, score: 2, reason: 'pause' as const, pauseMs: c.pauseMs,
    })));
  }
  if (!timedSpans) {
    // Use one shared millisecond boundary for neighbouring scenes, and
    // discard duplicate/out-of-range cuts before giving them identities.
    let previous = 0;
    const normalized = selected.map(c => ({...c,timeSec:Math.round(c.timeSec*1000)/1000}))
      .sort((a,b)=>a.timeSec-b.timeSec).filter(c=>{
        if (!Number.isFinite(c.timeSec) || c.timeSec<=previous || c.timeSec>=totalSec) return false;
        previous=c.timeSec; return true;
      });
    selected.splice(0,selected.length,...normalized);
  }
  const cutTimesSec = selected.map((s) => s.timeSec);
  const boundaries = [0, ...cutTimesSec, totalSec];
  const clauses = sentenceMode ? sentenceUnits : !timedSpans && settings.transcript ? splitScriptClauses(settings.transcript) : [];

  const rawSegments = boundaries.slice(0, -1).map((startSec, idx) => {
    const endSec = boundaries[idx + 1];
    const durationSec = timedSpans ? timedSpans[idx].durationSec : endSec - startSec;
    const startF = Math.max(0, Math.floor(startSec / profile.frameDurationSec));
    const endF = Math.min(profile.rms.length, Math.ceil(endSec / profile.frameDurationSec));

    let eSum = 0;
    let ePeak = 0;
    let zcrSum = 0;
    let speechFrames = 0;
    const speechFloor = profile.noiseFloor + (profile.peakRms - profile.noiseFloor) * 0.14;
    for (let f = startF; f < endF; f++) {
      const val = profile.rms[f] / Math.max(0.01, profile.peakRms);
      eSum += val;
      if (val > ePeak) ePeak = val;
      zcrSum += profile.zcr[f] ?? 0;
      if (profile.rms[f] > speechFloor) speechFrames++;
    }
    const frameSpan = Math.max(1, endF - startF);
    const avgEnergy = Number((eSum / frameSpan).toFixed(2));
    const peakEnergy = Number(Math.min(1, ePeak).toFixed(2));
    const spectralBrightness = Number(Math.min(1, zcrSum / frameSpan).toFixed(3));
    const speechWeight = Math.max(0.25, speechFrames * profile.frameDurationSec);

    // Extract a real 5-point acoustic energy curve from this segment's RMS envelope
    const energyCurve: number[] = [];
    for (let b = 0; b < 5; b++) {
      const bStart = startF + Math.floor((b / 5) * frameSpan);
      const bEnd = Math.max(bStart + 1, startF + Math.floor(((b + 1) / 5) * frameSpan));
      let bPeak = 0;
      for (let f = bStart; f < bEnd && f < profile.rms.length; f++) {
        const norm = profile.rms[f] / Math.max(0.01, profile.peakRms);
        if (norm > bPeak) bPeak = norm;
      }
      energyCurve.push(Math.max(16, Math.min(96, Math.round(bPeak * 92))));
    }

    const localBeats = beats.filter((b) => b.timeSec >= startSec + 0.05 && b.timeSec < endSec - 0.08);
    const beatOffsetsSec = localBeats.map((b) => Number((b.timeSec - startSec).toFixed(2)));
    const cadenceRate = Number((beatOffsetsSec.length / Math.max(0.5, durationSec)).toFixed(2));

    const cutInfo = idx === 0 ? null : selected[idx - 1];
    const precededByPauseMs = cutInfo?.pauseMs ?? 0;

    return {
      index: idx,
      startSec,
      endSec,
      durationSec,
      cutReason: (idx === 0 ? 'opener' : cutInfo?.reason ?? 'pause') as SceneSegmentBlueprint['cutReason'],
      precededByPauseMs,
      avgEnergy,
      peakEnergy,
      spectralBrightness,
      energyCurve,
      beatOffsetsSec,
      cadenceRate,
      speechWeight,
    };
  });

  // Distribute script clauses across segments cleanly
  const segmentClauses: string[] = rawSegments.map(() => '');
  if (clauses.length > 0 && rawSegments.length > 0) {
    if (clauses.length === rawSegments.length) {
      clauses.forEach((c, i) => {
        segmentClauses[i] = c;
      });
    } else if (clauses.length > rawSegments.length) {
      const totalWeight = rawSegments.reduce((s, seg) => s + seg.speechWeight, 0);
      const totalChars = clauses.reduce((s, c) => s + c.length, 0);
      let cursor = 0;
      let cumWeight = 0;
      for (let i = 0; i < rawSegments.length; i++) {
        cumWeight += rawSegments[i].speechWeight;
        const targetChars = (cumWeight / totalWeight) * totalChars;
        const bucket: string[] = [];
        let bucketChars = 0;
        const remainingSegs = rawSegments.length - 1 - i;
        while (cursor < clauses.length - remainingSegs) {
          bucket.push(clauses[cursor]);
          bucketChars += clauses[cursor].length;
          cursor++;
          const prevChars = segmentClauses
            .slice(0, i)
            .reduce((s, t) => s + t.length, 0);
          if (prevChars + bucketChars >= targetChars && bucket.length > 0) break;
        }
        if (i === rawSegments.length - 1 && cursor < clauses.length) {
          bucket.push(...clauses.slice(cursor));
          cursor = clauses.length;
        }
        segmentClauses[i] = bucket.join(' ');
      }
    } else {
      const totalSpeech = rawSegments.reduce((s, seg) => s + seg.speechWeight, 0);
      const totalWords = clauses.join(' ').split(/\s+/).filter(Boolean);
      let wordIdx = 0;
      for (let i = 0; i < rawSegments.length; i++) {
        const share =
          i === rawSegments.length - 1
            ? totalWords.length - wordIdx
            : Math.max(1, Math.round((rawSegments[i].speechWeight / totalSpeech) * totalWords.length));
        const slice = totalWords.slice(wordIdx, wordIdx + share);
        wordIdx += slice.length;
        segmentClauses[i] = slice.join(' ');
      }
    }
  }

  const ARCHETYPE_NAMES: Record<SceneArchetype, string> = {
    'hook-opener': 'Opening Hook',
    'punch-word': 'Punch Emphasis',
    'rapid-cadence': 'Rapid Cadence',
    'editorial-story': 'Narrative Beat',
    'cliffhanger-cta': 'Question Finale',
  };

  const usedLayouts: PulseCutLayoutId[] = [];
  let prevLayout: PulseCutLayoutId | null = null;

  const segments: SceneSegmentBlueprint[] = rawSegments.map((seg, idx) => {
    const spoken = timedSpans?.[idx].caption ?? segmentClauses[idx] ?? '';
    const isFirst = idx === 0;
    const isLast = idx === rawSegments.length - 1 && rawSegments.length > 1;
    const isShortPunch =
      seg.durationSec <= 2.25 &&
      (seg.precededByPauseMs >= 160 || spoken.split(/\s+/).filter(Boolean).length <= 4 || seg.peakEnergy >= 0.72);
    const isRapidCadence =
      !isShortPunch && (seg.cadenceRate >= 1.05 || seg.beatOffsetsSec.length >= 4 || spoken.split(',').length >= 3);

    let archetype: SceneArchetype;
    if (isFirst) archetype = 'hook-opener';
    else if (isLast) archetype = 'cliffhanger-cta';
    else if (isShortPunch) archetype = 'punch-word';
    else if (isRapidCadence) archetype = 'rapid-cadence';
    else archetype = 'editorial-story';

    const layoutId = selectSegmentLayout({
      archetype,
      idx,
      acousticSeed,
      avgEnergy: seg.avgEnergy,
      peakEnergy: seg.peakEnergy,
      spectralBrightness: seg.spectralBrightness,
      precededByPauseMs: seg.precededByPauseMs,
      cadenceRate: seg.cadenceRate,
      usedLayouts,
      prevLayout,
    });
    usedLayouts.push(layoutId);
    prevLayout = layoutId;

    const easingPool: MotionEasing[] = ['ease-out', 'spring', 'elastic', 'bounce', 'ease-in-out'];
    const easing: MotionEasing =
      archetype === 'punch-word'
        ? 'elastic'
        : archetype === 'cliffhanger-cta'
        ? 'bounce'
        : archetype === 'rapid-cadence'
        ? 'spring'
        : archetype === 'hook-opener'
        ? 'ease-out'
        : easingPool[(acousticSeed + idx) % easingPool.length];

    const headline = summarizeHeadline(
      spoken,
      archetype,
      layoutId,
      idx,
      audioTopic,
      seg.peakEnergy
    );
    const fallbackCaptions: Record<PulseCutLayoutId, string> = {
      'editorial-split-right': audioTopic
        ? `Introducing ${audioTopic} — built for clear, engaging storytelling.`
        : 'Set the stage with your opening voiceover line.',
      'editorial-split-left': 'Break down the key moment as the narration shifts.',
      'kinetic-spotlight': 'Highlight the standout phrase on this vocal emphasis peak.',
      'cadence-process-flow': 'Walk through each beat in rhythm with your voiceover.',
      'metric-wave-deck': 'Turn vocal momentum into a crisp visual takeaway.',
      'contrast-comparison': 'Contrast the old approach against the new breakthrough.',
      'checklist-breakdown': 'Summarize the core points as your voiceover builds.',
      'browser-showcase': 'Showcase the workflow in action while you narrate.',
      'device-reel-focus': 'Bring the mobile experience directly into focus.',
      'donut-spotlight': 'Spotlight the single insight that matters most here.',
      'quote-chat-card': 'Feature a memorable spoken quote in its own beat.',
      'finale-callout-banner': audioTopic
        ? `Wrap up ${audioTopic} with a clear next step.`
        : 'Close strong with a memorable final takeaway.',
    };

    const caption = spoken || fallbackCaptions[layoutId];

    const iconSourceText = spoken || (idx === 0 ? audioTopic : '');
    const sceneSeed = ((acousticSeed ^ Math.imul(idx + 1, 2654435761)) >>> 0) % 100000;

    return {
      index: seg.index,
      startSec: seg.startSec,
      endSec: seg.endSec,
      durationSec: seg.durationSec,
      cutReason: seg.cutReason,
      precededByPauseMs: seg.precededByPauseMs,
      avgEnergy: seg.avgEnergy,
      peakEnergy: seg.peakEnergy,
      spectralBrightness: seg.spectralBrightness,
      energyCurve: seg.energyCurve,
      beatOffsetsSec: seg.beatOffsetsSec,
      cadenceRate: seg.cadenceRate,
      archetype,
      archetypeLabel: ARCHETYPE_NAMES[archetype],
      layoutId,
      layoutLabel: PULSECUT_LAYOUT_LABELS[layoutId],
      easing,
      headline,
      caption,
      subItems: extractSubItems(spoken, seg.beatOffsetsSec.length, layoutId, audioTopic),
      matchedIcon: matchIconForText(iconSourceText, archetype, idx, acousticSeed % 17),
      sceneSeed,
    };
  });

  return {
    profile,
    pauses,
    beats,
    cutTimesSec,
    segments,
    acousticSeed,
  };
}

interface PaletteScheme {
  backgrounds: Array<{ color: string; gradient: string }>;
  accents: string[];
  patterns: PatternVisualKind[];
  shapes: GraphicShapeKind[];
}

const VISUAL_PALETTES: Record<VoiceoverVisualStyle, PaletteScheme> = {
  editorial: {
    backgrounds: [
      { color: '#11141B', gradient: 'linear-gradient(135deg, #11141B 0%, #1F2636 100%)' },
      { color: '#17151D', gradient: 'linear-gradient(145deg, #17151D 0%, #271E2B 100%)' },
      { color: '#0F1820', gradient: 'linear-gradient(135deg, #0F1820 0%, #1B2C3B 100%)' },
      { color: '#181414', gradient: 'linear-gradient(145deg, #181414 0%, #2B1F1B 100%)' },
      { color: '#121822', gradient: 'linear-gradient(155deg, #121822 0%, #222B3E 100%)' },
      { color: '#16141B', gradient: 'linear-gradient(125deg, #16141B 0%, #262235 100%)' },
    ],
    accents: ['#FF5722', '#F59E0B', '#38BDF8', '#10B981', '#FB7185', '#A78BFA'],
    patterns: ['soundwave', 'prism-rays', 'topography', 'constellation', 'radial-burst', 'arch-portal', 'dot-halftone', 'ribbon-flow'],
    shapes: ['arrow-curved', 'spark-cluster', 'corner-frame', 'underline-swoosh', 'target-reticle', 'bracket-pair'],
  },
  kinetic: {
    backgrounds: [
      { color: '#0C0E14', gradient: 'linear-gradient(135deg, #0C0E14 0%, #1B1F2E 100%)' },
      { color: '#16111B', gradient: 'linear-gradient(135deg, #16111B 0%, #2B1835 100%)' },
      { color: '#141210', gradient: 'linear-gradient(135deg, #141210 0%, #2C2118 100%)' },
      { color: '#0E151B', gradient: 'linear-gradient(145deg, #0E151B 0%, #172B36 100%)' },
      { color: '#191015', gradient: 'linear-gradient(135deg, #191015 0%, #311A27 100%)' },
      { color: '#11141E', gradient: 'linear-gradient(150deg, #11141E 0%, #202742 100%)' },
    ],
    accents: ['#FF5722', '#FB7185', '#FACC15', '#22D3EE', '#C084FC', '#34D399'],
    patterns: ['radial-burst', 'wave-mesh', 'bauhaus', 'ribbon-flow', 'orbital', 'prism-rays', 'soundwave', 'dot-halftone'],
    shapes: ['lightning-flash', 'starburst', 'arrow-zigzag', 'step-chevron', 'spark-cluster', 'infinity-loop'],
  },
  documentary: {
    backgrounds: [
      { color: '#0E1917', gradient: 'linear-gradient(135deg, #0E1917 0%, #19312B 100%)' },
      { color: '#11161C', gradient: 'linear-gradient(145deg, #11161C 0%, #1E2933 100%)' },
      { color: '#171A15', gradient: 'linear-gradient(135deg, #171A15 0%, #283024 100%)' },
      { color: '#131820', gradient: 'linear-gradient(150deg, #131820 0%, #1E2A3A 100%)' },
      { color: '#191612', gradient: 'linear-gradient(135deg, #191612 0%, #2C251B 100%)' },
      { color: '#0F1A1D', gradient: 'linear-gradient(140deg, #0F1A1D 0%, #1A3038 100%)' },
    ],
    accents: ['#10B981', '#F59E0B', '#38BDF8', '#FF5722', '#84CC16', '#EAB308'],
    patterns: ['mountain-layers', 'topography', 'constellation', 'hex-hive', 'radar-sweep', 'arch-portal', 'wave-mesh', 'orbital'],
    shapes: ['shield-crest', 'map-pin', 'dotted-arc', 'corner-frame', 'seal-check', 'ribbon-banner'],
  },
  data: {
    backgrounds: [
      { color: '#0D131F', gradient: 'linear-gradient(135deg, #0D131F 0%, #18253C 100%)' },
      { color: '#101521', gradient: 'linear-gradient(145deg, #101521 0%, #1F293D 100%)' },
      { color: '#0B161B', gradient: 'linear-gradient(135deg, #0B161B 0%, #142A33 100%)' },
      { color: '#121324', gradient: 'linear-gradient(150deg, #121324 0%, #212442 100%)' },
      { color: '#0F171A', gradient: 'linear-gradient(135deg, #0F171A 0%, #1B2C32 100%)' },
      { color: '#131622', gradient: 'linear-gradient(140deg, #131622 0%, #22283C 100%)' },
    ],
    accents: ['#38BDF8', '#10B981', '#FF5722', '#A78BFA', '#22D3EE', '#F59E0B'],
    patterns: ['circuit-board', 'data-matrix', 'grid-perspective', 'iso-grid', 'molecular-graph', 'radar-sweep', 'dna-helix', 'hex-hive'],
    shapes: ['target-reticle', 'hexagon', 'bracket-pair', 'arrow-double', 'diamond', 'step-chevron'],
  },
};

// Owner 2026-12-24: no auto dissolve/blur/wipe/zoom — clean cut
// default, matched slide/slide-up, dip-black for chapter turns.
const BRIDGE_TRANSITIONS: TransitionType[] = [
  'cut',
  'slide',
  'slide-up',
  'dip-black',
];

/**
 * Stage 4: Compiles acoustic scene blueprints into complete, directly editable KinoCraft Scenes
 * across 12 distinct motion-graphics layouts with beat-synced delays, varied transitions,
 * acoustic-driven data visuals, matched icons, and Motion Presets.
 */
export function buildScenesFromBlueprints(
  blueprints: SceneSegmentBlueprint[],
  visualStyle: VoiceoverVisualStyle,
  seedOffset = 0
): Scene[] {
  const palette = VISUAL_PALETTES[visualStyle];
  const uid = Date.now().toString(36);
  let prevTransition: TransitionType | null = null;

  return blueprints.map((bp, idx) => {
    const colorIdx = (bp.sceneSeed + idx + seedOffset) % palette.accents.length;
    const bgIdx = (bp.sceneSeed + idx * 3 + seedOffset) % palette.backgrounds.length;
    const patIdx = (bp.sceneSeed + idx * 5 + seedOffset) % palette.patterns.length;
    const shapeIdx = (bp.sceneSeed + idx * 7 + seedOffset) % palette.shapes.length;

    const bg = palette.backgrounds[bgIdx];
    const accent = palette.accents[colorIdx];
    const secondary = palette.accents[(colorIdx + 2) % palette.accents.length];
    const pattern = palette.patterns[patIdx];
    const shapeKind = palette.shapes[shapeIdx];

    // Derive beat-synced element stagger delays directly from real vocal beats inside the scene
    const beat0 = bp.beatOffsetsSec[0] !== undefined ? Math.min(0.25, bp.beatOffsetsSec[0]) : 0.05;
    const beat1 =
      bp.beatOffsetsSec[1] !== undefined
        ? Math.min(bp.durationSec * 0.45, Math.max(0.2, bp.beatOffsetsSec[1]))
        : Math.min(0.32, bp.durationSec * 0.22);
    const beat2 =
      bp.beatOffsetsSec[2] !== undefined
        ? Math.min(bp.durationSec * 0.68, Math.max(beat1 + 0.16, bp.beatOffsetsSec[2]))
        : Math.min(0.62, bp.durationSec * 0.4);

    // Choose a varied scene bridge transition that never repeats back-to-back
    let transition: TransitionType =
      bp.layoutId === 'kinetic-spotlight' || bp.layoutId === 'finale-callout-banner'
        ? 'cut'
        : bp.layoutId === 'cadence-process-flow' || bp.layoutId === 'editorial-split-left'
        ? 'slide'
        : bp.layoutId === 'contrast-comparison'
        ? 'slide'
        : bp.layoutId === 'metric-wave-deck' || bp.layoutId === 'device-reel-focus'
        ? 'slide-up'
        : BRIDGE_TRANSITIONS[(bp.sceneSeed + idx) % BRIDGE_TRANSITIONS.length];

    if (transition !== 'cut' && transition === prevTransition) {
      const nextIdx = (BRIDGE_TRANSITIONS.indexOf(transition) + 1) % BRIDGE_TRANSITIONS.length;
      transition = BRIDGE_TRANSITIONS[nextIdx];
    }
    prevTransition = transition;

    const elements: CanvasElement[] = [];
    const energyPct = Math.max(42, Math.min(99, Math.round(bp.peakEnergy * 100)));
    const shortCaption =
      bp.caption.length > 96 ? `${bp.caption.slice(0, 94)}…` : bp.caption;

    switch (bp.layoutId) {
      case 'kinetic-spotlight': {
        elements.push(
          {
            id: `vo-${uid}-${idx}-bg`,
            type: 'pattern-visual',
            label: 'Prosody Pulse Art',
            x: 6,
            y: 8,
            width: 88,
            height: 84,
            color: accent,
            secondaryColor: secondary,
            patternKind: 'radial-burst',
            visualSeed: 100 + bp.sceneSeed % 900,
            fontSize: 18,
            opacity: 0.44,
            animation: 'zoom-in',
            easing: 'ease-out',
            animDuration: 0.45,
            delay: 0,
            loopAnimation: 'pulse',
            loopSpeed: 1.15,
            zIndex: 1,
          },
          {
            id: `vo-${uid}-${idx}-icon`,
            type: 'vector-icon',
            label: `${bp.matchedIcon} Stamp`,
            x: 42,
            y: 14,
            width: 16,
            height: 22,
            text: bp.archetypeLabel,
            lucideIconName: bp.matchedIcon,
            badgeStyle: 'solid',
            color: accent,
            bgColor: '#151923',
            fontSize: 15,
            opacity: 1,
            animation: 'pop',
            easing: 'elastic',
            animDuration: 0.72,
            delay: beat0,
            loopAnimation: 'heartbeat',
            loopSpeed: 1.1,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-title`,
            type: 'heading',
            label: 'Punch Word',
            x: 10,
            y: 42,
            width: 80,
            height: 24,
            text: bp.headline,
            color: '#F4F6F8',
            fontSize: 50,
            opacity: 1,
            animation: 'pop',
            easing: 'elastic',
            animDuration: 0.8,
            delay: beat0,
            zIndex: 3,
          },
          {
            id: `vo-${uid}-${idx}-shape`,
            type: 'graphic-shape',
            label: 'Motion Accent',
            x: 34,
            y: 68,
            width: 32,
            height: 11,
            graphicShapeKind: 'underline-swoosh',
            color: secondary,
            secondaryColor: accent,
            fontSize: 16,
            opacity: 0.9,
            animation: 'slide-right',
            easing: 'spring',
            animDuration: 0.5,
            delay: beat1,
            zIndex: 4,
          }
        );
        break;
      }

      case 'cadence-process-flow': {
        elements.push(
          {
            id: `vo-${uid}-${idx}-kicker`,
            type: 'step-badge',
            label: 'Cadence Marker',
            x: 6,
            y: 9,
            width: 38,
            height: 11,
            accentValue: String(idx + 1).padStart(2, '0'),
            text: `${bp.beatOffsetsSec.length || 3} Synced Beats`,
            color: accent,
            bgColor: '#1B202C',
            fontSize: 18,
            opacity: 1,
            animation: 'slide-right',
            easing: 'ease-out',
            animDuration: 0.4,
            delay: 0,
            zIndex: 1,
          },
          {
            id: `vo-${uid}-${idx}-flow`,
            type: 'process-flow',
            label: 'Beat-Synced Flow',
            x: 6,
            y: 26,
            width: 88,
            height: 36,
            text: bp.headline,
            listItems: bp.subItems,
            color: accent,
            bgColor: '#161B26',
            fontSize: 18,
            opacity: 1,
            animation: 'slide-up',
            easing: 'spring',
            animDuration: 0.58,
            delay: beat1,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-bar`,
            type: 'progress-bar',
            label: 'Cadence Meter',
            x: 6,
            y: 67,
            width: 64,
            height: 14,
            text: 'Vocal Momentum',
            accentValue: `${energyPct}%`,
            chartValues: [energyPct],
            color: secondary,
            bgColor: '#161B26',
            fontSize: 16,
            opacity: 1,
            animation: 'slide-left',
            easing: 'ease-out',
            animDuration: 0.5,
            delay: beat2,
            zIndex: 3,
          },
          {
            id: `vo-${uid}-${idx}-icon`,
            type: 'vector-icon',
            label: `${bp.matchedIcon} Accent`,
            x: 78,
            y: 9,
            width: 15,
            height: 14,
            text: bp.matchedIcon,
            lucideIconName: bp.matchedIcon,
            badgeStyle: 'outline',
            color: secondary,
            bgColor: '#151923',
            fontSize: 14,
            opacity: 1,
            animation: 'pop',
            easing: 'spring',
            animDuration: 0.52,
            delay: beat2,
            loopAnimation: 'float',
            loopSpeed: 1,
            zIndex: 4,
          }
        );
        break;
      }

      case 'metric-wave-deck': {
        elements.push(
          {
            id: `vo-${uid}-${idx}-title`,
            type: 'heading',
            label: 'Deck Headline',
            x: 6,
            y: 10,
            width: 56,
            height: 20,
            text: bp.headline,
            color: '#F4F6F8',
            fontSize: 34,
            opacity: 1,
            animation: 'slide-up',
            easing: bp.easing,
            animDuration: 0.52,
            delay: beat0,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-metric`,
            type: 'metric',
            label: 'Vocal Peak Metric',
            x: 66,
            y: 10,
            width: 28,
            height: 26,
            accentValue: `${energyPct}%`,
            text: 'Vocal Intensity',
            subtext: `${bp.beatOffsetsSec.length || 2} beats · ${bp.durationSec.toFixed(1)}s`,
            lucideIconName: bp.matchedIcon,
            color: accent,
            bgColor: '#161B26',
            fontSize: 32,
            opacity: 1,
            animation: 'pop',
            easing: 'spring',
            animDuration: 0.58,
            delay: beat1,
            zIndex: 3,
          },
          {
            id: `vo-${uid}-${idx}-line`,
            type: 'line-chart',
            label: 'Acoustic Energy Curve',
            x: 6,
            y: 40,
            width: 88,
            height: 40,
            text: shortCaption,
            accentValue: `+${Math.max(12, Math.round(bp.cadenceRate * 24))}%`,
            chartValues: bp.energyCurve,
            chartLabels: ['B1', 'B2', 'B3', 'B4', 'B5'],
            color: accent,
            bgColor: '#141924',
            fontSize: 17,
            opacity: 1,
            animation: 'slide-up',
            easing: 'ease-out',
            animDuration: 0.62,
            delay: beat2,
            zIndex: 4,
          }
        );
        break;
      }

      case 'contrast-comparison': {
        const beforeText = bp.subItems[0] || 'Standard pace';
        const afterText = bp.subItems[1] || bp.headline;
        elements.push(
          {
            id: `vo-${uid}-${idx}-kicker`,
            type: 'step-badge',
            label: 'Shift Marker',
            x: 6,
            y: 10,
            width: 36,
            height: 11,
            accentValue: String(idx + 1).padStart(2, '0'),
            text: bp.layoutLabel,
            color: accent,
            bgColor: '#1A202D',
            fontSize: 17,
            opacity: 1,
            animation: 'slide-right',
            easing: 'ease-out',
            animDuration: 0.42,
            delay: 0,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-title`,
            type: 'heading',
            label: 'Contrast Headline',
            x: 6,
            y: 24,
            width: 72,
            height: 16,
            text: bp.headline,
            color: '#F4F6F8',
            fontSize: 32,
            opacity: 1,
            animation: 'slide-up',
            easing: bp.easing,
            animDuration: 0.5,
            delay: beat0,
            zIndex: 3,
          },
          {
            id: `vo-${uid}-${idx}-compare`,
            type: 'comparison',
            label: 'Contrast Card',
            x: 6,
            y: 44,
            width: 88,
            height: 36,
            text: shortCaption,
            subtext: beforeText,
            accentValue: afterText,
            color: accent,
            bgColor: '#161C27',
            fontSize: 17,
            opacity: 1,
            animation: 'zoom-in',
            easing: 'spring',
            animDuration: 0.58,
            delay: beat1,
            zIndex: 4,
          },
          {
            id: `vo-${uid}-${idx}-shape`,
            type: 'graphic-shape',
            label: 'Contrast Symbol',
            x: 80,
            y: 10,
            width: 14,
            height: 18,
            graphicShapeKind: shapeKind,
            color: secondary,
            secondaryColor: '#F4F6F8',
            fontSize: 15,
            opacity: 0.9,
            animation: 'pop',
            easing: 'elastic',
            animDuration: 0.6,
            delay: beat2,
            zIndex: 5,
          }
        );
        break;
      }

      case 'checklist-breakdown': {
        elements.push(
          {
            id: `vo-${uid}-${idx}-title`,
            type: 'heading',
            label: 'Breakdown Title',
            x: 6,
            y: 12,
            width: 42,
            height: 28,
            text: bp.headline,
            color: '#F4F6F8',
            fontSize: 34,
            opacity: 1,
            animation: 'slide-right',
            easing: bp.easing,
            animDuration: 0.52,
            delay: beat0,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-toast`,
            type: 'ui-toast',
            label: 'Highlight Cue',
            x: 6,
            y: 48,
            width: 42,
            height: 20,
            text: bp.archetypeLabel,
            subtext: `${bp.beatOffsetsSec.length || 2} synced voice cues`,
            lucideIconName: bp.matchedIcon,
            color: accent,
            bgColor: '#161B26',
            fontSize: 16,
            opacity: 1,
            animation: 'slide-up',
            easing: 'spring',
            animDuration: 0.54,
            delay: beat1,
            zIndex: 3,
          },
          {
            id: `vo-${uid}-${idx}-list`,
            type: 'checklist',
            label: 'Beat Checklist',
            x: 52,
            y: 14,
            width: 42,
            height: 62,
            text: 'Key Points',
            listItems: bp.subItems,
            color: accent,
            bgColor: '#151A25',
            fontSize: 19,
            opacity: 1,
            animation: 'slide-left',
            easing: 'spring',
            animDuration: 0.6,
            delay: beat2,
            zIndex: 4,
          }
        );
        break;
      }

      case 'browser-showcase': {
        elements.push(
          {
            id: `vo-${uid}-${idx}-browser`,
            type: 'browser-card',
            label: 'Showcase Frame',
            x: 6,
            y: 14,
            width: 50,
            height: 64,
            text: bp.headline,
            subtext: bp.subItems[0] || shortCaption,
            accentValue: `scene-${String(idx + 1).padStart(2, '0')}.studio`,
            lucideIconName: bp.matchedIcon,
            color: accent,
            bgColor: '#151924',
            fontSize: 20,
            opacity: 1,
            animation: 'zoom-in',
            easing: 'spring',
            animDuration: 0.62,
            delay: beat0,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-kicker`,
            type: 'step-badge',
            label: 'Chapter Tag',
            x: 60,
            y: 14,
            width: 34,
            height: 11,
            accentValue: String(idx + 1).padStart(2, '0'),
            text: bp.layoutLabel,
            color: secondary,
            bgColor: '#1A202D',
            fontSize: 16,
            opacity: 1,
            animation: 'slide-left',
            easing: 'ease-out',
            animDuration: 0.45,
            delay: beat1,
            zIndex: 3,
          },
          {
            id: `vo-${uid}-${idx}-body`,
            type: 'body',
            label: 'Narration Summary',
            x: 60,
            y: 29,
            width: 34,
            height: 22,
            text: shortCaption,
            color: '#CBD5E1',
            fontSize: 18,
            opacity: 0.96,
            animation: 'fade',
            easing: 'ease-out',
            animDuration: 0.5,
            delay: beat1,
            zIndex: 4,
          },
          {
            id: `vo-${uid}-${idx}-stat`,
            type: 'stat-pair',
            label: 'Signal Pair',
            x: 60,
            y: 54,
            width: 34,
            height: 24,
            text: 'Cadence',
            subtext: `${bp.durationSec.toFixed(1)}s`,
            accentValue: `${energyPct}%`,
            color: accent,
            bgColor: '#181E2B',
            fontSize: 15,
            opacity: 1,
            animation: 'pop',
            easing: 'spring',
            animDuration: 0.55,
            delay: beat2,
            zIndex: 5,
          }
        );
        break;
      }

      case 'device-reel-focus': {
        elements.push(
          {
            id: `vo-${uid}-${idx}-device`,
            type: 'device-frame',
            label: 'Mobile Stage Preview',
            x: 62,
            y: 10,
            width: 30,
            height: 76,
            text: bp.headline,
            subtext: shortCaption,
            lucideIconName: bp.matchedIcon,
            color: accent,
            bgColor: '#0F1218',
            fontSize: 17,
            opacity: 1,
            animation: 'slide-up',
            easing: 'spring',
            animDuration: 0.64,
            delay: beat0,
            loopAnimation: 'float',
            loopSpeed: 0.85,
            zIndex: 3,
          },
          {
            id: `vo-${uid}-${idx}-kicker`,
            type: 'step-badge',
            label: 'Mobile Cue',
            x: 6,
            y: 12,
            width: 38,
            height: 11,
            accentValue: String(idx + 1).padStart(2, '0'),
            text: bp.archetypeLabel,
            color: accent,
            bgColor: '#1A202D',
            fontSize: 17,
            opacity: 1,
            animation: 'slide-right',
            easing: 'ease-out',
            animDuration: 0.44,
            delay: 0,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-title`,
            type: 'heading',
            label: 'Feature Title',
            x: 6,
            y: 28,
            width: 50,
            height: 26,
            text: bp.headline,
            color: '#F4F6F8',
            fontSize: 34,
            opacity: 1,
            animation: 'slide-up',
            easing: bp.easing,
            animDuration: 0.55,
            delay: beat1,
            zIndex: 4,
          },
          {
            id: `vo-${uid}-${idx}-callout`,
            type: 'callout',
            label: 'Action Callout',
            x: 6,
            y: 58,
            width: 50,
            height: 22,
            text: bp.subItems[0] || 'Audio-Synced Frame',
            subtext: bp.subItems[1] || `${bp.beatOffsetsSec.length || 2} vocal accents matched`,
            lucideIconName: bp.matchedIcon,
            color: accent,
            bgColor: '#181E2B',
            fontSize: 18,
            opacity: 1,
            animation: 'pop',
            easing: 'spring',
            animDuration: 0.55,
            delay: beat2,
            zIndex: 5,
          }
        );
        break;
      }

      case 'donut-spotlight': {
        elements.push(
          {
            id: `vo-${uid}-${idx}-donut`,
            type: 'donut-chart',
            label: 'Vocal Focus Ring',
            x: 8,
            y: 14,
            width: 36,
            height: 64,
            text: 'Vocal Peak',
            accentValue: `${energyPct}%`,
            chartValues: [energyPct],
            color: accent,
            bgColor: '#151B26',
            fontSize: 30,
            opacity: 1,
            animation: 'zoom-in',
            easing: 'spring',
            animDuration: 0.62,
            delay: beat0,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-title`,
            type: 'heading',
            label: 'Spotlight Headline',
            x: 48,
            y: 16,
            width: 46,
            height: 28,
            text: bp.headline,
            color: '#F4F6F8',
            fontSize: 34,
            opacity: 1,
            animation: 'slide-left',
            easing: bp.easing,
            animDuration: 0.54,
            delay: beat1,
            zIndex: 3,
          },
          {
            id: `vo-${uid}-${idx}-toast`,
            type: 'ui-toast',
            label: 'Context Pill',
            x: 48,
            y: 50,
            width: 46,
            height: 22,
            text: bp.subItems[0] || bp.layoutLabel,
            subtext: shortCaption,
            lucideIconName: bp.matchedIcon,
            color: secondary,
            bgColor: '#181E2C',
            fontSize: 17,
            opacity: 1,
            animation: 'slide-up',
            easing: 'ease-out',
            animDuration: 0.52,
            delay: beat2,
            zIndex: 4,
          }
        );
        break;
      }

      case 'quote-chat-card': {
        elements.push(
          {
            id: `vo-${uid}-${idx}-pattern`,
            type: 'pattern-visual',
            label: 'Ambient Accent Strip',
            x: 68,
            y: 12,
            width: 26,
            height: 68,
            color: accent,
            secondaryColor: secondary,
            patternKind: pattern,
            visualSeed: 310 + (bp.sceneSeed % 700),
            fontSize: 16,
            opacity: 0.85,
            animation: 'fade',
            easing: 'ease-out',
            animDuration: 0.5,
            delay: 0,
            zIndex: 1,
          },
          {
            id: `vo-${uid}-${idx}-kicker`,
            type: 'step-badge',
            label: 'Speaker Cue',
            x: 6,
            y: 12,
            width: 38,
            height: 11,
            accentValue: String(idx + 1).padStart(2, '0'),
            text: bp.archetypeLabel,
            color: accent,
            bgColor: '#1B202C',
            fontSize: 17,
            opacity: 1,
            animation: 'slide-right',
            easing: 'ease-out',
            animDuration: 0.42,
            delay: beat0,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-chat`,
            type: 'chat-bubble',
            label: 'Voiceover Quote',
            x: 6,
            y: 28,
            width: 58,
            height: 46,
            text: bp.headline,
            subtext: shortCaption !== bp.headline ? shortCaption : 'Voiceover Highlight',
            accentValue: `${bp.durationSec.toFixed(1)}s`,
            color: accent,
            bgColor: '#171C28',
            fontSize: 22,
            opacity: 1,
            animation: 'pop',
            easing: 'spring',
            animDuration: 0.62,
            delay: beat1,
            zIndex: 3,
          }
        );
        break;
      }

      case 'editorial-split-left': {
        elements.push(
          {
            id: `vo-${uid}-${idx}-visual`,
            type: 'pattern-visual',
            label: 'Left Generative Visual',
            x: 6,
            y: 12,
            width: 38,
            height: 66,
            color: accent,
            secondaryColor: secondary,
            patternKind: pattern,
            visualSeed: 520 + (bp.sceneSeed % 800),
            fontSize: 18,
            opacity: 0.94,
            animation: 'slide-right',
            easing: bp.easing,
            animDuration: 0.62,
            delay: beat0,
            loopAnimation: bp.avgEnergy > 0.48 ? 'bob' : 'none',
            loopSpeed: 0.9,
            zIndex: 1,
          },
          {
            id: `vo-${uid}-${idx}-title`,
            type: 'heading',
            label: 'Right Headline',
            x: 48,
            y: 14,
            width: 46,
            height: 26,
            text: bp.headline,
            color: '#F4F6F8',
            fontSize: 34,
            opacity: 1,
            animation: 'slide-left',
            easing: bp.easing,
            animDuration: 0.54,
            delay: beat0,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-callout`,
            type: 'callout',
            label: 'Editorial Callout',
            x: 48,
            y: 44,
            width: 46,
            height: 22,
            text: bp.subItems[0] || bp.archetypeLabel,
            subtext: shortCaption,
            lucideIconName: bp.matchedIcon,
            color: accent,
            bgColor: '#171D2A',
            fontSize: 17,
            opacity: 1,
            animation: 'slide-up',
            easing: 'spring',
            animDuration: 0.56,
            delay: beat1,
            zIndex: 3,
          },
          {
            id: `vo-${uid}-${idx}-shape`,
            type: 'graphic-shape',
            label: 'Directional Graphic',
            x: 48,
            y: 70,
            width: 24,
            height: 11,
            graphicShapeKind: shapeKind,
            color: secondary,
            secondaryColor: '#F4F6F8',
            fontSize: 15,
            opacity: 0.9,
            animation: 'fade',
            easing: 'ease-out',
            animDuration: 0.48,
            delay: beat2,
            zIndex: 4,
          }
        );
        break;
      }

      case 'finale-callout-banner': {
        elements.push(
          {
            id: `vo-${uid}-${idx}-bg`,
            type: 'pattern-visual',
            label: 'Finale Backdrop',
            x: 8,
            y: 8,
            width: 84,
            height: 82,
            color: accent,
            secondaryColor: secondary,
            patternKind: 'orbital',
            visualSeed: 400 + (bp.sceneSeed % 700),
            fontSize: 18,
            opacity: 0.36,
            animation: 'fade',
            easing: 'ease-out',
            animDuration: 0.5,
            delay: 0,
            zIndex: 1,
          },
          {
            id: `vo-${uid}-${idx}-icon`,
            type: 'vector-icon',
            label: 'Spotlight Icon',
            x: 42,
            y: 12,
            width: 16,
            height: 22,
            text: 'Finale',
            lucideIconName: bp.matchedIcon,
            badgeStyle: 'solid',
            color: accent,
            bgColor: '#151923',
            fontSize: 16,
            opacity: 1,
            animation: 'bounce-in',
            easing: 'bounce',
            animDuration: 0.78,
            delay: beat0,
            loopAnimation: 'pulse',
            loopSpeed: 1.1,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-callout`,
            type: 'callout',
            label: 'Closing Callout',
            x: 10,
            y: 42,
            width: 80,
            height: 28,
            text: bp.headline,
            subtext: bp.caption !== bp.headline ? shortCaption : 'Voiceover finale beat',
            color: '#FFFFFF',
            bgColor: accent,
            fontSize: 32,
            opacity: 1,
            animation: 'bounce-in',
            easing: 'bounce',
            animDuration: 0.78,
            delay: beat1,
            zIndex: 3,
          }
        );
        break;
      }

      case 'editorial-split-right':
      default: {
        const titleAnim: EntranceAnimation = bp.archetype === 'hook-opener' ? 'slide-up' : 'slide-left';
        const loopAnim: LoopAnimation = bp.avgEnergy > 0.45 ? 'float' : 'none';
        elements.push(
          {
            id: `vo-${uid}-${idx}-visual`,
            type: 'pattern-visual',
            label: 'Acoustic Generative Visual',
            x: 54,
            y: 14,
            width: 40,
            height: 60,
            color: accent,
            secondaryColor: secondary,
            patternKind: pattern,
            visualSeed: 220 + (bp.sceneSeed % 900),
            fontSize: 18,
            opacity: 0.92,
            animation: 'zoom-in',
            easing: bp.easing,
            animDuration: 0.62,
            delay: beat1,
            loopAnimation: loopAnim,
            loopSpeed: 0.9,
            zIndex: 1,
          },
          {
            id: `vo-${uid}-${idx}-kicker`,
            type: 'step-badge',
            label: 'Scene Cue',
            x: 6,
            y: 14,
            width: 38,
            height: 11,
            accentValue: String(idx + 1).padStart(2, '0'),
            text: bp.archetypeLabel,
            color: accent,
            bgColor: '#1B202C',
            fontSize: 18,
            opacity: 1,
            animation: 'slide-right',
            easing: 'ease-out',
            animDuration: 0.45,
            delay: 0,
            zIndex: 2,
          },
          {
            id: `vo-${uid}-${idx}-title`,
            type: 'heading',
            label: 'Headline',
            x: 6,
            y: 30,
            width: 45,
            height: 28,
            text: bp.headline,
            color: '#F4F6F8',
            fontSize: 34,
            opacity: 1,
            animation: titleAnim,
            easing: bp.easing,
            animDuration: 0.55,
            delay: beat0,
            zIndex: 3,
          },
          {
            id: `vo-${uid}-${idx}-icon`,
            type: 'vector-icon',
            label: `${bp.matchedIcon} Badge`,
            x: 6,
            y: 62,
            width: 16,
            height: 20,
            text: bp.matchedIcon,
            lucideIconName: bp.matchedIcon,
            badgeStyle: 'card',
            color: accent,
            bgColor: '#181D29',
            fontSize: 15,
            opacity: 1,
            animation: 'pop',
            easing: 'spring',
            animDuration: 0.55,
            delay: beat2,
            zIndex: 4,
          }
        );

        if (bp.caption && bp.caption !== bp.headline) {
          elements.push({
            id: `vo-${uid}-${idx}-body`,
            type: 'body',
            label: 'Narrative Beat Copy',
            x: 24,
            y: 63,
            width: 28,
            height: 19,
            text: shortCaption,
            color: '#B8C0CC',
            fontSize: 17,
            opacity: 0.95,
            animation: 'fade',
            easing: 'ease-out',
            animDuration: 0.5,
            delay: beat2,
            zIndex: 5,
          });
        }
        break;
      }
    }

    return {
      id: `vo-scene-${uid}-${idx}`,
      title: `${bp.layoutLabel} · ${bp.startSec.toFixed(1)}s`,
      duration: bp.durationSec,
      backgroundType: 'gradient',
      backgroundColor: bg.color,
      backgroundGradient: bg.gradient,
      transition,
      caption: bp.caption,
      elements,
    };
  });
}

/**
 * Browser helper: Decodes any audio URL, Blob, or File into mono PCM samples + sample rate.
 */
export async function decodeAudioSourceToMonoPcm(
  source: File | Blob | string
): Promise<{ samples: Float32Array; sampleRate: number }> {
  const arrayBuffer =
    typeof source === 'string'
      ? await fetch(source).then((res) => {
          if (!res.ok) throw new Error(`Could not load audio (${res.status})`);
          return res.arrayBuffer();
        })
      : await source.arrayBuffer();

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is not available in this browser');
  }

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    const length = decoded.length;
    const mono = new Float32Array(length);
    const channelCount = decoded.numberOfChannels;
    for (let ch = 0; ch < channelCount; ch++) {
      const data = decoded.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        mono[i] += data[i] / channelCount;
      }
    }
    return { samples: mono, sampleRate: decoded.sampleRate };
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * Browser helper: Decodes any audio URL, Blob, or File into an AcousticProfile via Web Audio API.
 */
export async function decodeAudioSourceToProfile(
  source: File | Blob | string
): Promise<AcousticProfile> {
  const { samples, sampleRate } = await decodeAudioSourceToMonoPcm(source);
  return extractAcousticFeatures(samples, sampleRate);
}
