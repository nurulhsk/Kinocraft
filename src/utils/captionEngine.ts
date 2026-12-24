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

const NUMBER_WORDS = new Set([
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven',
  'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen',
  'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty',
  'seventy', 'eighty', 'ninety',
]);
const SCALE_WORDS = new Set([
  'hundred', 'thousand', 'lakh', 'million', 'billion',
  'trillion', 'crore',
]);
const FIGURE_UNITS = new Set([
  'percent', 'taka', 'rupee', 'rupees', 'dollar', 'dollars',
  'euro', 'euros', 'pound', 'pounds', 'feet', 'foot', 'metre',
  'metres', 'meter', 'meters', 'kilometre', 'kilometres',
  'kilometer', 'kilometers', 'km', 'mile', 'miles', 'kg',
  'gram', 'grams', 'kilogram', 'kilograms', 'litre', 'litres',
  'liter', 'liters', 'acre', 'acres', 'bigha', 'katha',
  'degree', 'degrees', 'year', 'years', 'month', 'months',
  'week', 'weeks', 'hour', 'hours', 'minute', 'minutes',
  'second', 'seconds', 'days',
]);
// A number word followed by one of these is grammar, not a
// counted thing ("two of them", "five in the morning").
const NOT_COUNTED_AFTER = new Set([
  'of', 'in', 'on', 'at', 'to', 'for', 'with', 'and', 'or',
  'but', 'is', 'are', 'be', 'been', 'had', 'has', 'have',
  'will', 'would', 'than', 'then', 'more', 'most', 'very',
  'so', 'as', 'by', 'from', 'into', 'over', 'under', 'after',
  'before', 'when', 'while',
]);

/** Indexes of spelled-out figures in a caption ("forty taka",
 * "five hundred families", "forty-five percent", "one in
 * five"). Lone "one" is article-like and stays plain unless a
 * unit or scale makes it a measured claim ("one percent",
 * "one lakh"); "one day / one of / one winter" never colour. */
function spelledFigureIndexes(words: string[]): Set<number> {
  const marked = new Set<number>();
  const isNumber = (w: string | undefined): boolean =>
    !!w && (NUMBER_WORDS.has(w) ||
      (w.includes('-') && w.split('-').every((p) => NUMBER_WORDS.has(p))));
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const next = words[i + 1];
    // Fraction of a whole is a proportion claim ("half the
    // village", "half percent"); clock time is not ("half past").
    if ((word === 'half' || word === 'quarter') &&
        next && (FIGURE_UNITS.has(next) || next === 'of' ||
          next === 'the' || next === 'a' || next === 'an')) {
      marked.add(i);
      continue;
    }
    // "a thousand trees": the scale carries the figure.
    if ((word === 'a' || word === 'an') && next && SCALE_WORDS.has(next)) {
      marked.add(i + 1);
      continue;
    }
    if (!isNumber(word)) continue;
    // Range / ratio: both ends are the claim ("forty to fifty
    // percent", "one in five").
    if ((next === 'to' || next === 'in') && isNumber(words[i + 2])) {
      marked.add(i);
      marked.add(i + 2);
      continue;
    }
    // "between forty and fifty percent": the first end of the
    // range is the claim too, not grammar before "and".
    if (next === 'and' && isNumber(words[i + 2]) &&
        (words[i - 1] === 'between' ||
          (words[i + 3] && FIGURE_UNITS.has(words[i + 3])))) {
      marked.add(i);
      marked.add(i + 2);
      continue;
    }
    // Clock time is not a counted thing ("half past five").
    if (words[i - 1] === 'past') continue;
    // Scale phrase, whole: "five hundred", "five lakh",
    // "five hundred and forty" — every part colours together.
    if (next && SCALE_WORDS.has(next)) {
      marked.add(i);
      let j = i + 1;
      marked.add(j);
      for (;;) {
        if (isNumber(words[j + 1]) || (words[j + 1] && SCALE_WORDS.has(words[j + 1]))) {
          j += 1;
          marked.add(j);
        } else if (words[j + 1] === 'and' && isNumber(words[j + 2])) {
          marked.add(j + 2);
          j += 2;
        } else break;
      }
      i = j;
      continue;
    }
    if (word === 'zero') { marked.add(i); continue; }
    // Measured claim: number + unit, even lone "one percent".
    if (next && FIGURE_UNITS.has(next)) { marked.add(i); continue; }
    if (word === 'one') continue;
    // Counted thing, counted subject, or a bare counted total
    // at line end ("two boats", "five were saved", "counted
    // forty"). Hyphen compounds are figures by construction.
    if (word.includes('-') || !next ||
        next === 'was' || next === 'were' ||
        (/^[a-z]+$/.test(next) && !NOT_COUNTED_AFTER.has(next))) {
      marked.add(i);
    }
  }
  return marked;
}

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

  // A marketing "power word" alone is not emphasis-worthy: in an
  // ordinary explainer/story line it coloured random words the
  // line was not about ("the fish LIVE in deep water", "set the
  // bird FREE", "HOURS passed") — typography randomly picked,
  // matching nothing in the scene (visible probe 2026-12-24).
  // Figures themselves always earn the highlight, and a power
  // word earns it only beside a figure, where it is part of the
  // claim ("2x faster", "save 40%", "free for 30 days").
  const cleanLowers = tokens.map((tok) => tok.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase());
  // A spoken figure is a figure: narration says "forty taka",
  // "five hundred families", "forty-five percent" far more often
  // than it shows digits, and those lines got no highlight at
  // all while "40 percent" did (visible probe 2026-12-24).
  // Spelled quantities earn the same highlight, but article-like
  // and idiomatic uses do not: "one day", "one of the children",
  // "one winter" stay plain, as do ordinals ("first the rain").
  const spelledFigures = spelledFigureIndexes(cleanLowers);
  const figureIndexes = cleanLowers
    .map((word, i) => (/\d/.test(word) || spelledFigures.has(i) ? i : -1))
    .filter((i) => i >= 0);

  return tokens.map((rawText, index) => {
    const span = (weights[index] / totalWeight) * usableDur;
    const estimatedStart = Number(cursor.toFixed(3));
    cursor += span;
    const estimatedEnd = Number(cursor.toFixed(3));
    const startSec = realTimes ? realTimes[index].startSec : estimatedStart;
    const endSec = realTimes ? Math.max(realTimes[index].endSec, startSec) : estimatedEnd;

    const explicitStar = /^\*.+\*$/.test(rawText);
    const cleanLower = cleanLowers[index];
    const hasNumber = /\d/.test(cleanLower) || spelledFigures.has(index);
    const powerBesideFigure =
      POWER_KEYWORDS.has(cleanLower) &&
      figureIndexes.some((figure) => figure !== index && Math.abs(figure - index) <= 2);
    const isKeyword =
      explicitStar ||
      (autoKeywords && (hasNumber || powerBesideFigure));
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

const CHUNK_END_FUNCTION_WORD = /^(the|a|an|in|on|at|of|to|for|with|and|or|but|is|are|was|were|be|been|by|from|as|it|its|this|that|these|those|her|his|their|my|your|our|than|before|after|while|because|although|unless|until|when|where|which|who|whom|into|onto|over|under|through|between|without|within|per|via|if|so|such|no|not|very|more|most)$/i;

/**
 * Balanced caption chunk boundaries. Greedy max-size chunks left
 * an orphan tail on screen ("...corporations have" then a pill
 * holding only "for this."; "...rocks in the" then "dark.") —
 * the pill visibly shrank to one or two words and read as
 * truncation (visible probe 2026-12-24). Words are instead
 * shared evenly across the chunk count the max size requires,
 * and each boundary is chosen near its balanced target where
 * the phrase lands: never ending on a function word or one
 * word after an article, preferring a punctuation break, and
 * balancing pill width (characters) as well as word count.
 * With maxChunk >= 4 and >= 6 words no chunk drops below three
 * words; a chunk may exceed maxChunk by one only to land a
 * phrase (never at small settings).
 */
export function captionChunkBounds(rawWords: readonly string[], maxChunk: number): number[] {
  const n = rawWords.length;
  if (n === 0) return [0];
  const max = Math.max(1, Math.round(maxChunk));
  if (n <= max) return [0, n];
  const count = Math.ceil(n / max);
  // A 3-word template still must not strand a one-word pill
  // ("There's | a beautiful word | ..."): at max 3 every chunk
  // holds at least two words, which is always feasible since
  // count = ceil(n/3) leaves room for 2s and 3s.
  const minSize = max >= 4 && n >= 6 ? 3 : max >= 3 ? 2 : 1;
  // One word over the max is allowed (at a cost) when it is the
  // only way a boundary lands on a phrase instead of a function
  // word — "taller than | Everest" at exactly 7+7. Small chunk
  // settings (<= 4) are the user's explicit choice: never exceed.
  const maxSize = max >= 5 ? max + 1 : max;
  const targetWords = n / count;
  const charPrefix = [0];
  rawWords.forEach((w, i) => charPrefix.push(charPrefix[i] + w.length + 1));
  const targetChars = charPrefix[n] / count;
  const clean = (w: string) => w.replace(/[^A-Za-z]/g, '');
  // dp[c][i] = cheapest cost covering first i words in c chunks.
  const INF = Number.POSITIVE_INFINITY;
  const dp: number[][] = Array.from({ length: count + 1 }, () => Array(n + 1).fill(INF));
  const from: number[][] = Array.from({ length: count + 1 }, () => Array(n + 1).fill(-1));
  dp[0][0] = 0;
  for (let c = 1; c <= count; c++) {
    for (let end = 1; end <= n; end++) {
      for (let size = minSize; size <= maxSize && size <= end; size++) {
        const start = end - size;
        if (dp[c - 1][start] === INF) continue;
        // Remaining words must still fit the remaining chunks.
        const rest = n - end;
        const restChunks = count - c;
        if (rest > restChunks * maxSize || rest < restChunks * minSize) continue;
        let cost = dp[c - 1][start]
          + (size - targetWords) ** 2 * 2
          + ((charPrefix[end] - charPrefix[start] - targetChars) / 8) ** 2
          + Math.max(0, size - max) * 7;
        if (end < n) {
          const last = rawWords[end - 1];
          if (CHUNK_END_FUNCTION_WORD.test(clean(last))) cost += 12;
          // Ending on the article itself ("There's a | beautiful
          // word") is the worst cut of all: the noun it promises
          // is on the next pill.
          if (/^(the|a|an)$/i.test(clean(last))) cost += 10;
          // Ending on a prenominal modifier splits it from its
          // noun ("from the village | well to their homes").
          if (/^(village|local|modern|traditional|beautiful|broken|single|warm|old|new|great|small|big|long|short|flooded|muddy|wet|dry|deep|high|low|first|last|next|other|same|whole|full|empty|narrow|wide|quiet|loud|bright|dark|young|poor|rich|free|real|true|main|early|late|daily|weekly|annual|national|global|natural|human|public|private|general|special|common|certain|ready|able|likely|sure|glad|sorry|happy|sad|angry|afraid|alone|alive|asleep|awake)$/i.test(clean(last))
            && !CHUNK_END_FUNCTION_WORD.test(clean(rawWords[end]))) cost += 6;
          // Ending on a figure splits it from what it counts
          // ("carried forty | taka worth of rice", "two |
          // boats"): the number colours alone on one pill and
          // its unit or counted thing lands on the next. A
          // figure before a verb/function word is a complete
          // claim ("forty were saved") and may end a chunk.
          if (/^(\d[\d,.]*|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakh|million|billion|trillion|crore)$/i.test(last.replace(/[^A-Za-z0-9,.]/g, ''))
            && /^[A-Za-z]+$/.test(clean(rawWords[end]))
            && !CHUNK_END_FUNCTION_WORD.test(clean(rawWords[end]))
            && !/^(was|were|is|are|had|has|have|will|would|came|went|rose|fell|died|left|remained|stayed|arrived|returned|survived)$/i.test(clean(rawWords[end]))) cost += 9;
          // Ending one word after an article cuts the noun phrase
          // only when that word cannot be the noun itself — a
          // number or adjective ("on the sixty", "the beautiful").
          // "crossed the river" is a complete phrase and lands fine.
          if (size >= 2 && /^(the|a|an)$/i.test(clean(rawWords[end - 2]))
            && /^(\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|first|second|third|.*(?:ous|ful|less|ive|able|ible|est))$/i.test(clean(last))) cost += 8;
          if (/[.!?]["')\]]?$/.test(last)) cost -= 6;
          else if (/[,;:—-]["')\]]?$/.test(last)) cost -= 4;
        }
        if (cost < dp[c][end]) { dp[c][end] = cost; from[c][end] = start; }
      }
    }
  }
  if (from[count][n] < 0) { // infeasible constraints: plain greedy
    const bounds = [0];
    while (bounds[bounds.length - 1] < n) bounds.push(Math.min(n, bounds[bounds.length - 1] + max));
    return bounds;
  }
  const bounds = [n];
  for (let c = count, end = n; c > 0; c--) { end = from[c][end]; bounds.unshift(end); }
  return bounds;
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

  const maxChunk = style.wordsPerChunk >= 12 ? allWords.length : Math.max(2, Math.round(style.wordsPerChunk));
  // Balanced chunks (see captionChunkBounds): no orphan tail
  // pill, boundaries where the phrase lands.
  const bounds = captionChunkBounds(allWords.map(w => w.rawText), maxChunk);
  const totalChunks = bounds.length - 1;

  // The caption belongs to the spoken words, not the whole
  // scene. With real Whisper/SRT onsets the narration can start
  // seconds into the scene or end seconds before it, and the
  // pill used to sit on screen through that silence — the line
  // read before it was spoken and lingered after it finished
  // (visible probe 2026-12-24: words at 2.0-3.2s in a 6s scene,
  // caption visible at t=0 and still at t=5.9). A short lead
  // (caption lands just before the voice) and a reading hold
  // after the last word are normal subtitle practice and keep
  // the estimated-timing path flicker-free: its lead-in is at
  // most 0.16s and its tail at most 0.22s, both inside these
  // allowances, so estimated captions never blink at a cut.
  const firstWord = allWords[0];
  const lastWord = allWords[allWords.length - 1];
  if (clampedTime < firstWord.startSec - 0.25 || clampedTime > lastWord.endSec + 0.9) {
    return {
      visibleWords: [],
      activeWordIndex: -1,
      chunkIndex: clampedTime < firstWord.startSec ? 0 : totalChunks - 1,
      totalChunks,
      allWords,
    };
  }

  // Resolve currently spoken word. Before the first onset no
  // word is active yet (-1): defaulting to word 0 marked it
  // spoken during the lead-in silence.
  let activeWordIndex = -1;
  for (let i = 0; i < allWords.length; i++) {
    if (clampedTime >= allWords[i].startSec) {
      activeWordIndex = i;
    } else {
      break;
    }
  }

  let chunkIndex = totalChunks - 1;
  for (let c = 0; c < totalChunks; c++) if (Math.max(0, activeWordIndex) < bounds[c + 1]) { chunkIndex = c; break; }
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
      // Same balanced bounds as the on-screen caption, so the
      // exported cue never strands an orphan tail either.
      const bounds = captionChunkBounds(words.map(w => w.rawText), chunkSize);
      for (let b = 0; b < bounds.length - 1; b++) {
        const group = words.slice(bounds[b], bounds[b + 1]);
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
 if(!rows)return {text:scene.caption,time,duration:scene.duration,startSec:0,wordTimes:undefined,highlights:scene.captionHighlightedWords};
 const rowIndex=rows.findIndex(row=>time>=row.startSec&&time<row.endSec);if(rowIndex<0)return;const row=rows[rowIndex];const count=(text:string)=>text.trim().split(/\s+/).filter(Boolean).length;const first=rows.slice(0,rowIndex).reduce((sum,r)=>sum+count(r.text),0);const end=first+count(row.text);
 // The row's verified word onsets, shifted into row time, so the
 // karaoke highlight follows the spoken word inside the row
 // instead of estimated timing spread over the whole row.
 // buildTimedCaptionWords re-validates them token-for-token, so
 // a stale/mismatched row timing falls back to the estimate.
 const wordTimes=row.wordTimes?.length?row.wordTimes.map(w=>({text:w.text,startSec:Number((w.startSec-row.startSec).toFixed(3)),endSec:Number((w.endSec-row.startSec).toFixed(3))})):undefined;
 return {text:row.text,time:time-row.startSec,duration:row.endSec-row.startSec,startSec:row.startSec,wordTimes,highlights:scene.captionHighlightedWords?.filter(i=>Number.isInteger(i)&&i>=first&&i<end).map(i=>i-first)};
}

export interface CaptionCueWordTimes {
  text: string;
  startSec: number;
  endSec: number;
  wordTimes?: readonly { text: string; startSec: number; endSec: number }[];
}

/**
 * Real Whisper/SRT word onsets for one scene's caption, shifted
 * into caption-window time. The onsets live on the voiceover's
 * subtitle cues (absolute project time); preview and export
 * never passed them to the caption frame, so the karaoke
 * highlight always ran on estimated timing spread evenly over
 * the scene — the spoken word and the coloured word drifted
 * apart whenever narration paused or rushed (visible probe
 * 2026-12-24). A cue qualifies only when its text still matches
 * the caption (an edited caption must not inherit stale
 * onsets; buildTimedCaptionWords re-validates token-for-token)
 * and it overlaps the scene; duplicate lines resolve to the
 * cue nearest this scene's caption window. Returns undefined
 * when no cue qualifies, keeping estimated timing.
 */
export function captionWordTimesForScene(
  cues: readonly CaptionCueWordTimes[] | undefined,
  caption: string,
  sceneStartSec: number,
  sceneDurationSec: number,
  captionWindowStartSec = 0,
): { text: string; startSec: number; endSec: number }[] | undefined {
  if (!cues?.length || !caption.trim()) return undefined;
  const normalize = (text: string) =>
    text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
  const wanted = normalize(caption);
  if (!wanted) return undefined;
  const windowStart = sceneStartSec + captionWindowStartSec;
  const sceneEnd = sceneStartSec + Math.max(0, sceneDurationSec);
  let best: CaptionCueWordTimes | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const cue of cues) {
    if (!cue.wordTimes?.length) continue;
    if (normalize(cue.text) !== wanted) continue;
    if (!(cue.endSec > sceneStartSec && cue.startSec < sceneEnd)) continue;
    const distance = Math.abs(cue.startSec - windowStart);
    if (distance < bestDistance) { best = cue; bestDistance = distance; }
  }
  if (!best?.wordTimes) return undefined;
  return best.wordTimes.map((word) => ({
    text: word.text,
    startSec: Number((word.startSec - windowStart).toFixed(3)),
    endSec: Number((word.endSec - windowStart).toFixed(3)),
  }));
}
