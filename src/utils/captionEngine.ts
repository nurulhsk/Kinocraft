import { isCustomCaptionFont, customFontCss } from './captionFonts';
import { sceneDurationSec, sceneCaptionTiming } from './subtitles';
import type {
  CaptionFontFamily,
  CaptionStyleConfig,
  CaptionTemplateId,
  CaptionTextCase,
  Scene,
} from '../types/studio';

export interface CaptionTemplateMeta {
  id: CaptionTemplateId;
  name: string;
  badge: string;
  description: string;
  sampleWords: [string, string, string];
  style: CaptionStyleConfig;
}

export const CAPTION_TEMPLATES: CaptionTemplateMeta[] = [
  {
    id: 'creator-pop',
    name: 'Creator Pop',
    badge: 'Viral Reels',
    description: 'Bold uppercase kinetic pop with crisp stroke & vivid active word scale',
    sampleWords: ['SHIP', 'FASTER', 'TODAY'],
    style: {
      templateId: 'creator-pop',
      wordAnimation: 'pop-scale',
      fontFamily: 'display',
      fontSize: 32,
      fontWeight: 900,
      textCase: 'uppercase',
      letterSpacing: 0.02,
      lineHeight: 1.15,
      textColor: '#FFFFFF',
      activeWordColor: '#FFB703',
      activePillColor: 'transparent',
      keywordColor: '#FF5722',
      bgColor: '#0F1115',
      bgOpacity: 0,
      bgBlurPx: 0,
      borderRadiusPx: 10,
      strokeWidthPx: 2.5,
      strokeColor: '#090B10',
      shadowStyle: 'deep-3d',
      position: 'bottom',
      verticalOffsetPct: 80,
      align: 'center',
      maxWidthPct: 86,
      wordsPerChunk: 4,
      autoEmphasizeKeywords: true,
      showSpeakingDot: false,
    },
  },
  {
    id: 'karaoke-pill',
    name: 'Karaoke Pill',
    badge: 'Studio Pro',
    description: 'Frosted dark bar with a glowing coral highlight pill tracking every spoken word',
    sampleWords: ['Clear', 'team', 'decisions'],
    style: {
      templateId: 'karaoke-pill',
      wordAnimation: 'karaoke-pill',
      fontFamily: 'display',
      fontSize: 24,
      fontWeight: 700,
      textCase: 'normal',
      letterSpacing: 0,
      lineHeight: 1.32,
      textColor: '#CBD5E1',
      activeWordColor: '#FFFFFF',
      activePillColor: '#FF5722',
      keywordColor: '#FDE047',
      bgColor: '#0F1115',
      bgOpacity: 0.84,
      bgBlurPx: 10,
      borderRadiusPx: 14,
      strokeWidthPx: 0,
      strokeColor: '#000000',
      shadowStyle: 'soft',
      position: 'bottom',
      verticalOffsetPct: 86,
      align: 'center',
      maxWidthPct: 90,
      wordsPerChunk: 7,
      autoEmphasizeKeywords: true,
      showSpeakingDot: false,
    },
  },
  {
    id: 'cinema-editorial',
    name: 'Cinema Editorial',
    badge: 'Film Sub',
    description: 'Refined theatrical lower-third captions with editorial ivory clarity',
    sampleWords: ['Story', 'meets', 'clarity'],
    style: {
      templateId: 'cinema-editorial',
      wordAnimation: 'fade-smooth',
      fontFamily: 'serif',
      fontSize: 22,
      fontWeight: 500,
      textCase: 'normal',
      letterSpacing: 0.03,
      lineHeight: 1.38,
      textColor: '#F5EFE6',
      activeWordColor: '#FFFFFF',
      activePillColor: 'transparent',
      keywordColor: '#F5C469',
      bgColor: '#0B0D12',
      bgOpacity: 0.68,
      bgBlurPx: 6,
      borderRadiusPx: 6,
      strokeWidthPx: 0,
      strokeColor: '#000000',
      shadowStyle: 'soft',
      position: 'bottom',
      verticalOffsetPct: 88,
      align: 'center',
      maxWidthPct: 88,
      wordsPerChunk: 12,
      autoEmphasizeKeywords: false,
      showSpeakingDot: false,
    },
  },
  {
    id: 'neon-glow',
    name: 'Neon Pulse',
    badge: 'Tech / AI',
    description: 'Electric cyan luminous word glow over smoked obsidian glass',
    sampleWords: ['NEXT', 'LEVEL', 'SYNC'],
    style: {
      templateId: 'neon-glow',
      wordAnimation: 'glow-pulse',
      fontFamily: 'display',
      fontSize: 27,
      fontWeight: 700,
      textCase: 'uppercase',
      letterSpacing: 0.05,
      lineHeight: 1.25,
      textColor: '#CBD5E1',
      activeWordColor: '#38BDF8',
      activePillColor: 'rgba(56,189,248,0.18)',
      keywordColor: '#C084FC',
      bgColor: '#0A0D16',
      bgOpacity: 0.78,
      bgBlurPx: 12,
      borderRadiusPx: 14,
      strokeWidthPx: 0,
      strokeColor: '#000000',
      shadowStyle: 'neon',
      position: 'bottom',
      verticalOffsetPct: 83,
      align: 'center',
      maxWidthPct: 86,
      wordsPerChunk: 5,
      autoEmphasizeKeywords: true,
      showSpeakingDot: false,
    },
  },
  {
    id: 'highlighter-tape',
    name: 'Highlighter Tape',
    badge: 'Editorial',
    description: 'Punchy electric lime marker sweep behind the active spoken word',
    sampleWords: ['Instant', 'team', 'clarity'],
    style: {
      templateId: 'highlighter-tape',
      wordAnimation: 'karaoke-pill',
      fontFamily: 'display',
      fontSize: 26,
      fontWeight: 900,
      textCase: 'normal',
      letterSpacing: -0.01,
      lineHeight: 1.28,
      textColor: '#F8FAFC',
      activeWordColor: '#090B10',
      activePillColor: '#D9F99D',
      keywordColor: '#34D399',
      bgColor: '#0F1115',
      bgOpacity: 0.62,
      bgBlurPx: 8,
      borderRadiusPx: 10,
      strokeWidthPx: 0,
      strokeColor: '#000000',
      shadowStyle: 'soft',
      position: 'bottom',
      verticalOffsetPct: 84,
      align: 'center',
      maxWidthPct: 86,
      wordsPerChunk: 6,
      autoEmphasizeKeywords: true,
      showSpeakingDot: false,
    },
  },
  {
    id: 'podcast-box',
    name: 'Podcast Studio',
    badge: 'Broadcast',
    description: 'High-contrast speaker card with live pulse dot and smooth spoken fill',
    sampleWords: ['Live', 'voice', 'insight'],
    style: {
      templateId: 'podcast-box',
      wordAnimation: 'fade-smooth',
      fontFamily: 'sans',
      fontSize: 22,
      fontWeight: 700,
      textCase: 'normal',
      letterSpacing: 0,
      lineHeight: 1.35,
      textColor: '#F4F6F8',
      activeWordColor: '#34D399',
      activePillColor: 'transparent',
      keywordColor: '#FF8A65',
      bgColor: '#121620',
      bgOpacity: 0.92,
      bgBlurPx: 10,
      borderRadiusPx: 18,
      strokeWidthPx: 0,
      strokeColor: '#000000',
      shadowStyle: 'soft',
      position: 'bottom',
      verticalOffsetPct: 86,
      align: 'left',
      maxWidthPct: 88,
      wordsPerChunk: 9,
      autoEmphasizeKeywords: true,
      showSpeakingDot: true,
    },
  },
  {
    id: 'typewriter-wire',
    name: 'Typewriter Code',
    badge: 'Developer',
    description: 'Progressive monospace terminal captions with live accent cursor',
    sampleWords: ['build()', 'ship', 'fast'],
    style: {
      templateId: 'typewriter-wire',
      wordAnimation: 'type-reveal',
      fontFamily: 'mono',
      fontSize: 20,
      fontWeight: 700,
      textCase: 'normal',
      letterSpacing: 0.02,
      lineHeight: 1.4,
      textColor: '#E2E8F0',
      activeWordColor: '#34D399',
      activePillColor: 'transparent',
      keywordColor: '#38BDF8',
      bgColor: '#0A0D12',
      bgOpacity: 0.9,
      bgBlurPx: 4,
      borderRadiusPx: 8,
      strokeWidthPx: 0,
      strokeColor: '#000000',
      shadowStyle: 'none',
      position: 'bottom',
      verticalOffsetPct: 87,
      align: 'left',
      maxWidthPct: 88,
      wordsPerChunk: 8,
      autoEmphasizeKeywords: true,
      showSpeakingDot: false,
    },
  },
  {
    id: 'gradient-impact',
    name: 'Sunset Impact',
    badge: 'Keynote',
    description: 'Oversized bold center captions with warm coral bounce-lift kinetics',
    sampleWords: ['DOUBLE', 'YOUR', 'GROWTH'],
    style: {
      templateId: 'gradient-impact',
      wordAnimation: 'bounce-lift',
      fontFamily: 'display',
      fontSize: 34,
      fontWeight: 900,
      textCase: 'uppercase',
      letterSpacing: 0.01,
      lineHeight: 1.12,
      textColor: '#F8FAFC',
      activeWordColor: '#FF5722',
      activePillColor: 'transparent',
      keywordColor: '#FBBF24',
      bgColor: '#0F1115',
      bgOpacity: 0,
      bgBlurPx: 0,
      borderRadiusPx: 12,
      strokeWidthPx: 2,
      strokeColor: '#0D0F14',
      shadowStyle: 'deep-3d',
      position: 'middle',
      verticalOffsetPct: 74,
      align: 'center',
      maxWidthPct: 84,
      wordsPerChunk: 3,
      autoEmphasizeKeywords: true,
      showSpeakingDot: false,
    },
  },
  {
    id: 'minimalist-air',
    name: 'Minimalist Air',
    badge: 'Clean SaaS',
    description: 'Frameless crisp typography with soft drop shadow and refined pacing',
    sampleWords: ['Simple', 'modern', 'workflow'],
    style: {
      templateId: 'minimalist-air',
      wordAnimation: 'bounce-lift',
      fontFamily: 'sans',
      fontSize: 23,
      fontWeight: 700,
      textCase: 'normal',
      letterSpacing: 0.01,
      lineHeight: 1.32,
      textColor: '#FFFFFF',
      activeWordColor: '#FF8A65',
      activePillColor: 'transparent',
      keywordColor: '#38BDF8',
      bgColor: '#0F1115',
      bgOpacity: 0,
      bgBlurPx: 0,
      borderRadiusPx: 8,
      strokeWidthPx: 0,
      strokeColor: '#000000',
      shadowStyle: 'soft',
      position: 'bottom',
      verticalOffsetPct: 87,
      align: 'center',
      maxWidthPct: 88,
      wordsPerChunk: 8,
      autoEmphasizeKeywords: false,
      showSpeakingDot: false,
    },
  },
  {
    id: 'split-headline',
    name: 'Spotlight Hook',
    badge: 'Shorts',
    description: 'High-retention 4-word rhythm chunks with glowing amber keyword pills',
    sampleWords: ['10X', 'BETTER', 'RESULTS'],
    style: {
      templateId: 'split-headline',
      wordAnimation: 'karaoke-pill',
      fontFamily: 'display',
      fontSize: 28,
      fontWeight: 900,
      textCase: 'title',
      letterSpacing: 0,
      lineHeight: 1.22,
      textColor: '#F8FAFC',
      activeWordColor: '#11141B',
      activePillColor: '#FBBF24',
      keywordColor: '#FF6B3D',
      bgColor: '#0F1115',
      bgOpacity: 0.72,
      bgBlurPx: 10,
      borderRadiusPx: 16,
      strokeWidthPx: 0,
      strokeColor: '#000000',
      shadowStyle: 'deep-3d',
      position: 'bottom',
      verticalOffsetPct: 82,
      align: 'center',
      maxWidthPct: 84,
      wordsPerChunk: 4,
      autoEmphasizeKeywords: true,
      showSpeakingDot: false,
    },
  },
];

export const CAPTION_TEMPLATE_MAP: Record<CaptionTemplateId, CaptionTemplateMeta> =
  CAPTION_TEMPLATES.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<CaptionTemplateId, CaptionTemplateMeta>
  );

export function createDefaultCaptionStyle(
  templateId: CaptionTemplateId = 'karaoke-pill'
): CaptionStyleConfig {
  return { ...CAPTION_TEMPLATE_MAP[templateId].style };
}

export function applyCaptionTemplate(
  current: CaptionStyleConfig,
  templateId: CaptionTemplateId
): CaptionStyleConfig {
  const next = CAPTION_TEMPLATE_MAP[templateId]?.style ?? CAPTION_TEMPLATE_MAP['karaoke-pill'].style;
  const { lyricMotion: _lyricMotion, ...standard } = current;
  return {
    ...standard,
    ...next,
  };
}

/**
 * Balanced caption wrap width, in `ch`, or null when no narrowing
 * is needed. Greedy wrap at the template max width (86-90% of the
 * frame) made one very long line plus a short orphan, and the pill
 * stretched nearly frame-wide over the subject (visible-quality
 * sheet 2026-12-24). A caption longer than one readable line
 * (~44 chars) instead wraps into two balanced lines and the pill
 * hugs them. `ch` is the '0' advance (~0.55em); average caption
 * glyphs run narrower, so the cap is scaled down and padded for
 * the pill's own horizontal padding (border-box).
 */
export function captionBalancedMaxWidthCh(text: string): number | null {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  const total = words.join(' ').length;
  if (total <= 44) return null;
  let best = total;
  let left = 0;
  for (let i = 0; i < words.length - 1; i++) {
    left += words[i].length + (i > 0 ? 1 : 0);
    const right = total - left - 1;
    best = Math.min(best, Math.max(left, right));
  }
  return Math.ceil(best * 0.92) + 4;
}

export function getCaptionFontCss(fontFamily: CaptionFontFamily): string {
  if (isCustomCaptionFont(fontFamily)) return customFontCss(fontFamily);
  switch (fontFamily) {
    case 'display':
      return '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    case 'sans':
      return '"DM Sans", system-ui, -apple-system, sans-serif';
    case 'mono':
      return '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
    case 'serif':
      return 'Georgia, "Times New Roman", serif';
    default: return 'system-ui, sans-serif';
  }
}

export function formatCaptionWordText(raw: string, textCase: CaptionTextCase): string {
  const clean = raw.replace(/^\*+|\*+$/g, '');
  if (textCase === 'uppercase') return clean.toUpperCase();
  if (textCase === 'title') {
    return clean.length > 0 ? clean[0].toUpperCase() + clean.slice(1) : clean;
  }
  return clean;
}

const POWER_KEYWORDS = new Set([
  'instant',
  'seconds',
  'free',
  'double',
  'auto',
  'automated',
  'live',
  'growth',
  'faster',
  'clarity',
  'zero',
  'smart',
  'real-time',
  'verified',
  'mobile',
  'android',
  'ai',
  'save',
  'hours',
  'minutes',
  'decisions',
  'results',
  'launch',
  'spectrum',
]);

export interface TimedCaptionWord {
  index: number;
  rawText: string;
  displayText: string;
  startSec: number;
  endSec: number;
  isKeyword: boolean;
  isManuallyHighlighted: boolean;
}

/**
 * Splits a scene's voiceover caption into deterministic syllable/punctuation-weighted
 * word timings spanning the active narration window of the scene.
 */
export function buildTimedCaptionWords(
  caption: string,
  sceneDuration: number,
  options?: {
    textCase?: CaptionTextCase;
    autoEmphasizeKeywords?: boolean;
    manualHighlights?: number[];
    /** Real word onsets (Whisper / karaoke SRT), seconds relative to
     * the same window as sceneDuration. Used only when they align
     * token-for-token with the caption; otherwise estimated timing. */
    wordTimes?: readonly { text: string; startSec: number; endSec: number }[];
  }
): TimedCaptionWord[] {
  const trimmed = caption.trim();
  if (!trimmed) return [];

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  const safeDur = Math.max(0.001, sceneDuration);
  // Leave subtle breath lead-in (4%) and tail margin (6%) so narration feels natural
  const leadIn = Math.min(0.16, safeDur * 0.04);
  const usableDur = Math.max(0.0001, safeDur - leadIn - Math.min(0.22, safeDur * 0.06));

  const manualSet = new Set(options?.manualHighlights ?? []);
  const textCase = options?.textCase ?? 'normal';
  const autoKeywords = options?.autoEmphasizeKeywords ?? true;

  // Compute syllable/character + punctuation weights
  const weights = tokens.map((tok) => {
    const clean = tok.replace(/[^a-zA-Z0-9]/g, '');
    const lenWeight = Math.max(2, Math.min(10, clean.length * 0.65 + 1.5));
    const hasHardPause = /[.!?]$/.test(tok) ? 2.4 : 0;
    const hasSoftPause = /[,;:—-]$/.test(tok) ? 1.2 : 0;
    return lenWeight + hasHardPause + hasSoftPause;
  });

  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  let cursor = leadIn;

  // Expand real word timings to caption tokens. A timing entry may
  // hold several tokens; its span is shared evenly. Alignment is
  // all-or-nothing: a transcript edit must not inherit stale onsets.
  const realTimes: { startSec: number; endSec: number }[] | null = (() => {
    const entries = options?.wordTimes;
    if (!entries?.length) return null;
    const expanded: { text: string; startSec: number; endSec: number }[] = [];
    for (const entry of entries) {
      const parts = entry.text.trim().split(/\s+/).filter(Boolean);
      if (!parts.length || !Number.isFinite(entry.startSec) || !Number.isFinite(entry.endSec) || entry.endSec < entry.startSec) return null;
      const span = (entry.endSec - entry.startSec) / parts.length;
      parts.forEach((text, k) => expanded.push({
        text, startSec: entry.startSec + span * k, endSec: entry.startSec + span * (k + 1),
      }));
    }
    const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
    if (expanded.length !== tokens.length) return null;
    let prev = -Infinity;
    for (let i = 0; i < tokens.length; i++) {
      if (norm(expanded[i].text) !== norm(tokens[i]) || expanded[i].startSec < prev) return null;
      prev = expanded[i].startSec;
    }
    return expanded.map(w => ({
      startSec: Number(Math.max(0, Math.min(safeDur, w.startSec)).toFixed(3)),
      endSec: Number(Math.max(0, Math.min(safeDur, Math.max(w.endSec, w.startSec))).toFixed(3)),
    }));
  })();

  return tokens.map((rawText, index) => {
    const span = (weights[index] / totalWeight) * usableDur;
    const estimatedStart = Number(cursor.toFixed(3));
    cursor += span;
    const estimatedEnd = Number(cursor.toFixed(3));
    const startSec = realTimes ? realTimes[index].startSec : estimatedStart;
    const endSec = realTimes ? Math.max(realTimes[index].endSec, startSec) : estimatedEnd;

    const explicitStar = /^\*.+\*$/.test(rawText);
    const cleanLower = rawText.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase();
    const hasNumber = /\d/.test(cleanLower);
    const isKeyword =
      explicitStar ||
      (autoKeywords && (hasNumber || POWER_KEYWORDS.has(cleanLower)));
    const isManuallyHighlighted = manualSet.has(index) || explicitStar;

    return {
      index,
      rawText,
      displayText: formatCaptionWordText(rawText, textCase),
      startSec,
      endSec,
      isKeyword,
      isManuallyHighlighted,
    };
  });
}

export interface ComputedCaptionFrame {
  visibleWords: TimedCaptionWord[];
  activeWordIndex: number; // global word index currently spoken (-1 if none)
  chunkIndex: number;
  totalChunks: number;
  allWords: TimedCaptionWord[];
}

/**
 * Pure frame evaluator computing the visible chunk and active karaoke word at `localTime`
 * inside a scene. Used identically by StageCanvas, CaptionStudioModal, and videoExporter.
 */
export function computeCaptionFrameAtTime(
  caption: string,
  sceneDuration: number,
  localTime: number,
  style: CaptionStyleConfig,
  manualHighlights?: number[],
  wordTimes?: readonly { text: string; startSec: number; endSec: number }[]
): ComputedCaptionFrame {
  const allWords = buildTimedCaptionWords(caption, sceneDuration, {
    textCase: style.textCase,
    autoEmphasizeKeywords: style.autoEmphasizeKeywords,
    manualHighlights,
    wordTimes,
  });

  if (allWords.length === 0) {
    return {
      visibleWords: [],
      activeWordIndex: -1,
      chunkIndex: 0,
      totalChunks: 0,
      allWords: [],
    };
  }

  const clampedTime = Math.max(0, Math.min(Math.max(0.001, sceneDuration), localTime));

  // Resolve currently spoken word
  let activeWordIndex = 0;
  for (let i = 0; i < allWords.length; i++) {
    if (clampedTime >= allWords[i].startSec) {
      activeWordIndex = i;
    } else {
      break;
    }
  }

  const maxChunk = style.wordsPerChunk >= 12 ? allWords.length : Math.max(2, Math.round(style.wordsPerChunk));
  // Chunk boundaries follow phrases: a chunk never ends on a
  // function word ("...key in the" reads as truncated). Extend by
  // one word instead; boundaries are computed once, deterministically.
  const FUNCTION_WORD = /^(the|a|an|in|on|at|of|to|for|with|and|or|but|is|are|was|were|be|by|from|as|it|its|this|that)$/i;
  const bounds: number[] = [0];
  while (bounds[bounds.length - 1] < allWords.length) {
    let end = Math.min(allWords.length, bounds[bounds.length - 1] + maxChunk);
    // Phrase completion, capped so a chunk can never run away:
    // never end on a function word ("...key in the"), and never
    // end one word after an article ("...on the sixty" — the
    // noun phrase is cut in half and reads as truncation).
    // Pull the next word in until the phrase lands.
    let pulled = 0;
    while (end < allWords.length && pulled < 3) {
      const last = allWords[end - 1].rawText.replace(/[^A-Za-z]/g, '');
      const beforeLast = end >= 2 ? allWords[end - 2].rawText.replace(/[^A-Za-z]/g, '') : '';
      if (FUNCTION_WORD.test(last) || /^(the|a|an)$/i.test(beforeLast)) { end += 1; pulled += 1; }
      else break;
    }
    bounds.push(end);
  }
  const totalChunks = bounds.length - 1;
  let chunkIndex = totalChunks - 1;
  for (let c = 0; c < totalChunks; c++) if (activeWordIndex < bounds[c + 1]) { chunkIndex = c; break; }
  const visibleWords = allWords.slice(bounds[chunkIndex], bounds[chunkIndex + 1]);

  return {
    visibleWords,
    activeWordIndex,
    chunkIndex,
    totalChunks,
    allWords,
  };
}

function formatSubtitleTimestamp(seconds: number, separator: ',' | '.'): string {
  const safeMs = Math.max(0, Math.round(seconds * 1000));
  const hrs = Math.floor(safeMs / 3600000);
  const mins = Math.floor((safeMs % 3600000) / 60000);
  const secs = Math.floor((safeMs % 60000) / 1000);
  const ms = safeMs % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

/**
 * Generates standards-compliant .SRT or .VTT subtitle files across all project scenes.
 */
export function exportProjectSubtitles(
  scenes: Scene[],
  format: 'srt' | 'vtt',
  wordsPerChunk = 12
): string {
  const sep = format === 'srt' ? ',' : '.';
  const cues: string[] = [];
  let cursorSec = 0;
  let cueNum = 1;

  const addCue=(start:number,end:number,text:string)=>{
    const timeline=`${formatSubtitleTimestamp(start,sep)} --> ${formatSubtitleTimestamp(end,sep)}`;
    cues.push(format==='srt'?`${cueNum}\n${timeline}\n${text}`:`${timeline}\n${text}`);
    cueNum++;
  };
  for (const scene of scenes) {
    const dur = sceneDurationSec(scene);
    const sourceRows=matchingCaptionRows(scene);
    if(sourceRows){
      for(const row of sourceRows){
        const start=Math.max(0,row.startSec),end=Math.min(dur,row.endSec);
        if(end>start)addCue(cursorSec+start,cursorSec+end,row.text);
      }
      cursorSec+=dur;continue;
    }
    if (scene.captionWindow) {
      const timing = sceneCaptionTiming(scene);
      if (scene.caption.trim() && timing.duration > 0) {
        const line = `${formatSubtitleTimestamp(cursorSec + timing.start, sep)} --> ${formatSubtitleTimestamp(cursorSec + timing.end, sep)}`;
        cues.push(format === 'srt' ? `${cueNum}\n${line}\n${scene.caption}` : `${line}\n${scene.caption}`);
        cueNum++;
      }
      cursorSec += dur;
      continue;
    }
    const words = buildTimedCaptionWords(scene.caption, dur, {
      textCase: 'normal',
      autoEmphasizeKeywords: false,
    });

    if (words.length > 0) {
      const chunkSize = wordsPerChunk >= 12 ? words.length : Math.max(2, Math.round(wordsPerChunk));
      for (let i = 0; i < words.length; i += chunkSize) {
        const group = words.slice(i, i + chunkSize);
        const start = cursorSec + group[0].startSec;
        const end = cursorSec + group[group.length - 1].endSec;
        const text = group.map((w) => w.displayText).join(' ');
        const timeLine = `${formatSubtitleTimestamp(start, sep)} --> ${formatSubtitleTimestamp(end, sep)}`;
        if (format === 'srt') {
          cues.push(`${cueNum}\n${timeLine}\n${text}`);
        } else {
          cues.push(`${timeLine}\n${text}`);
        }
        cueNum += 1;
      }
    }
    cursorSec += dur;
  }

  if (format === 'vtt') {
    return `WEBVTT\n\n${cues.join('\n\n')}\n`;
  }
  return `${cues.join('\n\n')}\n`;
}

// A deliberate transcript text edit must not silently reassociate old verified word timings.
export function matchingCaptionRows(scene:Pick<Scene,'caption'|'captionRows'>){
 const normalize=(text:string)=>text.trim().replace(/\s+/g,' ');
 const rows=scene.captionRows;
 return rows?.length&&normalize(rows.map(row=>row.text).join(' '))===normalize(scene.caption)?rows:undefined;
}

/** Resolve separate source caption rows while retaining the existing untimed scene-caption path. */
export function captionAtSceneTime(scene:Pick<import('../types/studio').Scene,'caption'|'captionRows'|'duration'|'captionHighlightedWords'>,time:number){
 const rows=matchingCaptionRows(scene);
 if(!rows)return {text:scene.caption,time,duration:scene.duration,highlights:scene.captionHighlightedWords};
 const rowIndex=rows.findIndex(row=>time>=row.startSec&&time<row.endSec);if(rowIndex<0)return;const row=rows[rowIndex];const count=(text:string)=>text.trim().split(/\s+/).filter(Boolean).length;const first=rows.slice(0,rowIndex).reduce((sum,r)=>sum+count(r.text),0);const end=first+count(row.text);return {text:row.text,time:time-row.startSec,duration:row.endSec-row.startSec,highlights:scene.captionHighlightedWords?.filter(i=>Number.isInteger(i)&&i>=first&&i<end).map(i=>i-first)};
}
