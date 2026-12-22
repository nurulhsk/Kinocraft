/**
 * Caption emphasis / style intelligence (Caption Studio upgrade).
 *
 * Pure and deterministic: no I/O, no randomness, no clock. Nothing here
 * changes narration timing — karaoke allocation only subdivides the fixed
 * caption window it is given, and its word spans always sum back to that
 * window exactly. Works for English, Bengali and Hindi text (including
 * Bengali ০-৯ and Devanagari ०-९ digits).
 */

export type CaptionLanguage = 'en' | 'bn' | 'hi' | 'mixed' | 'unknown';

export type EmphasisReason =
  | 'number'
  | 'named-entity'
  | 'negation'
  | 'quoted-speech'
  | 'keyword';

export interface EmphasisToken {
  index: number;
  /** Original token exactly as written, punctuation included. */
  text: string;
  /** Token with surrounding punctuation/quotes stripped (case preserved). */
  core: string;
  startChar: number;
  endChar: number;
  emphasized: boolean;
  reasons: EmphasisReason[];
  /** 0..1; 0 when not emphasized. */
  strength: number;
}

export interface EmphasisDetection {
  language: CaptionLanguage;
  tokens: EmphasisToken[];
  emphasizedIndices: number[];
}

export interface EmphasisOptions {
  /** Extra caller-supplied keywords (matched case-insensitively). */
  keywords?: readonly string[];
  /**
   * Optional cap on the share of tokens that may stay emphasized (0..1).
   * Default 1 (no cap): a line of numbers keeps every number. When a cap
   * bites, the strongest tokens win; ties keep the earlier token.
   */
  maxEmphasizedRatio?: number;
}

/* ------------------------------------------------------------------ */
/* Lexicons                                                            */
/* ------------------------------------------------------------------ */

const NEGATIONS = new Set([
  // English
  'no', 'not', 'never', 'none', 'nobody', 'nothing', 'nowhere', 'neither',
  'nor', 'cannot', "can't", "couldn't", "don't", "doesn't", "didn't",
  "won't", "wouldn't", "isn't", "aren't", "wasn't", "weren't", "hasn't",
  "haven't", "hadn't", "shouldn't", 'without',
  // Bengali
  'না', 'নয়', 'নেই', 'নাই', 'বিনা', 'কভু', 'নিষেধ',
  // Hindi
  'नहीं', 'न', 'मत', 'ना', 'बिना',
]);

/** Bengali pronouns ending in নি that are not verb negations. */
const BENGALI_NI_EXCLUSIONS = new Set(['তিনি', 'যিনি', 'ইনি', 'উনি', 'এনি', 'ওনি', 'কিনি']);

const KEYWORDS = new Set([
  // English
  'important', 'danger', 'dangerous', 'warning', 'secret', 'must', 'always',
  'suddenly', 'finally', 'remember', 'free', 'first', 'last', 'only', 'now',
  'stop', 'listen', 'look', 'careful',
  // Bengali
  'গুরুত্বপূর্ণ', 'সাবধান', 'বিপদ', 'গোপন', 'অবশ্যই', 'হঠাৎ', 'প্রথম', 'শেষ',
  'থামো', 'শোনো', 'দেখো',
  // Hindi
  'महत्वपूर्ण', 'सावधान', 'खतरा', 'गुप्त', 'ज़रूर', 'जरूर', 'अचानक', 'पहला',
  'आख़िर', 'रुको', 'सुनो', 'देखो',
]);

const NUMBER_WORDS = new Set([
  // English
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight',
  'nine', 'ten', 'eleven', 'twelve', 'twenty', 'thirty', 'forty', 'fifty',
  'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'thousand', 'million',
  'billion', 'first', 'second', 'third',
  // Bengali
  'শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়', 'দশ',
  'এগারো', 'বারো', 'বিশ', 'ত্রিশ', 'চল্লিশ', 'পঞ্চাশ', 'ষাট', 'সত্তর', 'আশি',
  'নব্বই', 'শত', 'হাজার', 'লাখ', 'কোটি',
  // Hindi
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'पांच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'बीस', 'तीस', 'चालीस', 'पचास', 'साठ', 'सत्तर',
  'अस्सी', 'नब्बे', 'सौ', 'हज़ार', 'हजार', 'लाख', 'करोड़',
]);

/** ASCII, Bengali (০-৯) and Devanagari (०-९) digits. */
const DIGIT_RE = /[0-9\u09E6-\u09EF\u0966-\u096F]/;

const REASON_STRENGTH: Record<EmphasisReason, number> = {
  number: 1,
  negation: 0.9,
  'named-entity': 0.85,
  keyword: 0.75,
  'quoted-speech': 0.7,
};

const clamp01 = (v: number): number =>
  Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;

/** Strip surrounding punctuation/quotes/brackets, keep inner characters. */
function coreOf(token: string): string {
  return token
    .replace(/^[\s"'“”‘’«»()[\]{}<>.,;:!?।॥…—–-]+/u, '')
    .replace(/[\s"'“”‘’«»()[\]{}<>.,;:!?।॥…—–-]+$/u, '');
}

export function detectCaptionLanguage(text: string): CaptionLanguage {
  const hasLatin = /[A-Za-z]/.test(text);
  const hasBengali = /[\u0980-\u09FF]/.test(text);
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  const scripts = [hasLatin, hasBengali, hasDevanagari].filter(Boolean).length;
  if (scripts === 0) return 'unknown';
  if (scripts > 1) return 'mixed';
  return hasBengali ? 'bn' : hasDevanagari ? 'hi' : 'en';
}

/** Character spans enclosed in paired quotes (double, curly, guillemet, single). */
function quotedSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  const patterns = [
    /“[^”]*”/g,
    /«[^»]*»/g,
    /"[^"\n]*"/g,
    /‘[^’]*’/g,
    // Single quotes only when opening is at start/after space, so contractions
    // like don't never open a quoted span.
    /(?:^|(?<=\s))'[^'\n]+'(?=\s|$|[.,;:!?।])/g,
  ];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      if (m.index !== undefined) spans.push([m.index, m.index + m[0].length]);
    }
  }
  return spans;
}

const SENTENCE_END_RE = /[.!?।॥…]["”’»)]*$/u;

export function detectCaptionEmphasis(
  text: string,
  options: EmphasisOptions = {},
): EmphasisDetection {
  const extraKeywords = new Set(
    (options.keywords ?? []).map((k) => coreOf(k).toLowerCase()).filter(Boolean),
  );
  const spans = quotedSpans(text);
  const raw: Array<{ text: string; startChar: number; endChar: number }> = [];
  for (const m of text.matchAll(/\S+/g)) {
    if (m.index !== undefined) {
      raw.push({ text: m[0], startChar: m.index, endChar: m.index + m[0].length });
    }
  }

  const tokens: EmphasisToken[] = raw.map((tok, index) => {
    const core = coreOf(tok.text);
    const lower = core.toLowerCase().replace(/’/g, "'");
    const reasons: EmphasisReason[] = [];

    if (DIGIT_RE.test(core) || NUMBER_WORDS.has(lower)) reasons.push('number');

    // Named entity: capitalised (or ALL-CAPS acronym) and not merely the
    // first word of a sentence. Bengali/Hindi scripts have no letter case,
    // so this only fires on Latin-script names, as intended.
    const sentenceInitial =
      index === 0 || SENTENCE_END_RE.test(raw[index - 1].text);
    const isAcronym = /^[A-Z]{2,}$/.test(core);
    const isCapitalised = /^[A-Z][a-z]+(?:['’-][A-Z]?[a-z]+)*$/.test(core);
    if (core !== 'I' && (isAcronym || (isCapitalised && !sentenceInitial))) {
      reasons.push('named-entity');
    }

    const bengaliVerbNegation =
      /[\u0980-\u09FF]/.test(core) &&
      core.endsWith('নি') &&
      core.length > 2 &&
      !BENGALI_NI_EXCLUSIONS.has(core);
    if (NEGATIONS.has(lower) || bengaliVerbNegation) reasons.push('negation');

    if (spans.some(([s, e]) => tok.startChar >= s && tok.endChar <= e)) {
      reasons.push('quoted-speech');
    }

    if (KEYWORDS.has(lower) || extraKeywords.has(lower)) reasons.push('keyword');

    const strength = reasons.length
      ? Math.min(
          1,
          Math.max(...reasons.map((r) => REASON_STRENGTH[r])) +
            0.05 * (reasons.length - 1),
        )
      : 0;

    return {
      index,
      text: tok.text,
      core,
      startChar: tok.startChar,
      endChar: tok.endChar,
      emphasized: reasons.length > 0,
      reasons,
      strength,
    };
  });

  const ratio = options.maxEmphasizedRatio;
  if (ratio !== undefined && tokens.length > 0) {
    const cap = Math.max(1, Math.floor(clamp01(ratio) * tokens.length));
    const emphasized = tokens.filter((t) => t.emphasized);
    if (emphasized.length > cap) {
      const keep = new Set(
        [...emphasized]
          .sort((a, b) => b.strength - a.strength || a.index - b.index)
          .slice(0, cap)
          .map((t) => t.index),
      );
      for (const t of tokens) {
        if (t.emphasized && !keep.has(t.index)) {
          t.emphasized = false;
          t.strength = 0;
        }
      }
    }
  }

  return {
    language: detectCaptionLanguage(text),
    tokens,
    emphasizedIndices: tokens.filter((t) => t.emphasized).map((t) => t.index),
  };
}

/* ------------------------------------------------------------------ */
/* Karaoke timing allocation inside a fixed window                     */
/* ------------------------------------------------------------------ */

export interface KaraokeWordInput {
  text: string;
  emphasized?: boolean;
}

export interface KaraokeWordTiming {
  index: number;
  text: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  /** Relative speaking weight the span was allocated from. */
  weight: number;
  /** Portion of this span reserved as the pause after the word. */
  pauseAfterSec: number;
}

/**
 * Syllable-ish estimate: vowel groups for Latin words; base letters
 * (combining vowel signs stripped) for Bengali/Devanagari aksharas;
 * each digit counts as a spoken unit.
 */
export function estimateSyllables(word: string): number {
  const core = coreOf(word);
  if (!core) return 1;
  const digits = (core.match(new RegExp(DIGIT_RE.source, 'g')) ?? []).length;
  const letters = core.replace(new RegExp(DIGIT_RE.source, 'g'), '');
  let syllables = digits;
  if (/[A-Za-z]/.test(letters)) {
    const latin = letters.toLowerCase().replace(/[^a-z]/g, '');
    const groups = latin.match(/[aeiouy]+/g)?.length ?? 0;
    const silentE = /[^aeiouy]e$/.test(latin) && groups > 1 ? 1 : 0;
    syllables += Math.max(1, groups - silentE);
  } else if (letters) {
    const base = letters.replace(/\p{M}/gu, '').replace(/[^\p{L}]/gu, '');
    syllables += Math.max(1, [...base].length);
  }
  return Math.max(1, syllables);
}

function pauseWeight(word: string): number {
  if (/(?:\.\.\.|…)["”’»)]*$/u.test(word)) return 0.9;
  if (/[.!?।॥]["”’»)]*$/u.test(word)) return 0.7;
  if (/[,;:]["”’»)]*$/u.test(word)) return 0.35;
  if (/[—–-]["”’»)]*$/u.test(word)) return 0.25;
  return 0;
}

/**
 * Subdivide [startSec, endSec] across words, weighted by syllable-ish
 * length plus a pause allowance after punctuation. Spans are contiguous,
 * monotonic, and sum exactly to the window: the narration window itself
 * is never moved, trimmed or extended.
 */
export function allocateKaraokeTimings(
  words: readonly (string | KaraokeWordInput)[],
  window: { startSec: number; endSec: number },
): KaraokeWordTiming[] {
  const { startSec, endSec } = window;
  if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec <= startSec) {
    throw new RangeError(
      `allocateKaraokeTimings: invalid window [${startSec}, ${endSec}]`,
    );
  }
  if (words.length === 0) return [];

  const inputs = words.map((w) => (typeof w === 'string' ? { text: w } : w));
  const parts = inputs.map((w) => {
    const speak = (0.6 + 0.45 * estimateSyllables(w.text)) * (w.emphasized ? 1.15 : 1);
    const pause = pauseWeight(w.text);
    return { speak, pause, weight: speak + pause };
  });
  const totalWeight = parts.reduce((a, p) => a + p.weight, 0);
  const span = endSec - startSec;

  const timings: KaraokeWordTiming[] = [];
  let cursor = startSec;
  let consumedWeight = 0;
  inputs.forEach((w, index) => {
    consumedWeight += parts[index].weight;
    const isLast = index === inputs.length - 1;
    // Last boundary pinned to endSec so spans sum to the window exactly.
    const end = isLast ? endSec : startSec + (consumedWeight / totalWeight) * span;
    const durationSec = end - cursor;
    timings.push({
      index,
      text: w.text,
      startSec: cursor,
      endSec: end,
      durationSec,
      weight: parts[index].weight,
      pauseAfterSec: durationSec * (parts[index].pause / parts[index].weight),
    });
    cursor = end;
  });
  return timings;
}

/* ------------------------------------------------------------------ */
/* WCAG contrast decision + repair                                     */
/* ------------------------------------------------------------------ */

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export type ColorInput = string | RgbColor;

export function parseColor(color: ColorInput): RgbColor {
  if (typeof color !== 'string') {
    const ch = (v: number) =>
      Math.round(Math.min(255, Math.max(0, Number.isFinite(v) ? v : 0)));
    return { r: ch(color.r), g: ch(color.g), b: ch(color.b) };
  }
  const hex = color.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    const [r, g, b] = [...hex].map((c) => parseInt(c + c, 16));
    return { r, g, b };
  }
  if (/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(hex)) {
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
    };
  }
  const rgb = color.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (rgb) return { r: +rgb[1], g: +rgb[2], b: +rgb[3] };
  throw new TypeError(`parseColor: unsupported colour "${color}"`);
}

const toHex = ({ r, g, b }: RgbColor): string =>
  '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

/** WCAG 2.x relative luminance, 0 (black) .. 1 (white). */
export function relativeLuminance(color: ColorInput): number {
  const { r, g, b } = parseColor(color);
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio, 1 (identical) .. 21 (black on white). */
export function contrastRatio(a: ColorInput, b: ColorInput): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export interface ContrastDecision {
  ratio: number;
  targetRatio: number;
  passes: boolean;
  grade: 'AAA' | 'AA' | 'AA-large' | 'fail';
  backgroundIsLight: boolean;
  /** 0..1 — how much outline the pairing needs to stay readable. */
  outlineStrength: number;
  /** Outline width in em, capped at 0.08. */
  outlineWidthEm: number;
  /** 0..1 drop-shadow strength. */
  shadowStrength: number;
  needsRepair: boolean;
  /** Text colour minimally blended toward black/white to hit the target. */
  repairedTextColor: string;
  repairedRatio: number;
  repairedPasses: boolean;
}

export function decideCaptionContrast(input: {
  textColor: ColorInput;
  backgroundColor: ColorInput;
  /** WCAG target; default 4.5 (AA normal text). Clamped to 1..21. */
  targetRatio?: number;
}): ContrastDecision {
  const text = parseColor(input.textColor);
  const bg = parseColor(input.backgroundColor);
  const target = Math.min(
    21,
    Math.max(1, Number.isFinite(input.targetRatio) ? (input.targetRatio as number) : 4.5),
  );
  const ratio = contrastRatio(text, bg);
  const passes = ratio >= target;

  const outlineStrength = clamp01((7 - ratio) / 5);
  const shadowStrength = clamp01(outlineStrength * 0.8);

  // Repair: blend toward whichever extreme contrasts better with the
  // background, in fixed 1/255 steps, stopping at the first pass.
  let repaired = text;
  if (!passes) {
    const towardWhite =
      contrastRatio({ r: 255, g: 255, b: 255 }, bg) >=
      contrastRatio({ r: 0, g: 0, b: 0 }, bg);
    const extreme = towardWhite ? 255 : 0;
    for (let step = 1; step <= 255; step++) {
      const t = step / 255;
      repaired = {
        r: Math.round(text.r + (extreme - text.r) * t),
        g: Math.round(text.g + (extreme - text.g) * t),
        b: Math.round(text.b + (extreme - text.b) * t),
      };
      if (contrastRatio(repaired, bg) >= target) break;
    }
  }
  const repairedRatio = contrastRatio(repaired, bg);

  return {
    ratio,
    targetRatio: target,
    passes,
    grade: ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : ratio >= 3 ? 'AA-large' : 'fail',
    backgroundIsLight: relativeLuminance(bg) > 0.5,
    outlineStrength,
    outlineWidthEm: Math.min(0.08, outlineStrength * 0.08),
    shadowStrength,
    needsRepair: !passes,
    repairedTextColor: toHex(repaired),
    repairedRatio,
    repairedPasses: repairedRatio >= target,
  };
}

/* ------------------------------------------------------------------ */
/* Style decision by tone / energy                                     */
/* ------------------------------------------------------------------ */

export type CaptionTone =
  | 'excited'
  | 'urgent'
  | 'joyful'
  | 'neutral'
  | 'serious'
  | 'calm'
  | 'sad'
  | 'whisper';

export type CaptionStyleMode = 'pop' | 'hold' | 'quiet';

/** Hard cap: an emphasized word never scales past this, at any energy. */
export const MAX_EMPHASIZED_SCALE = 1.22;
export const MAX_QUIET_SCALE = 1.05;
export const MAX_HOLD_SCALE = 1.12;

const TONE_ENERGY: Record<CaptionTone, number> = {
  excited: 0.9,
  urgent: 0.85,
  joyful: 0.7,
  neutral: 0.5,
  serious: 0.45,
  calm: 0.3,
  sad: 0.25,
  whisper: 0.1,
};

export interface CaptionStyleDecision {
  mode: CaptionStyleMode;
  /** Effective energy used, 0..1 (explicit energy wins over tone). */
  energy: number;
  /** Scale for the emphasized word, capped per mode and overall. */
  emphasizedScale: number;
  baseScale: 1;
  fontWeight: 600 | 700 | 800;
  /** Entrance animation length; 0 for hold (word simply stays). */
  animationDurationMs: number;
  /** Uppercase the emphasized word (Latin script only; never bn/hi). */
  uppercaseEmphasis: boolean;
  letterSpacingEm: number;
}

export function decideCaptionStyle(input: {
  tone?: CaptionTone;
  /** 0..1; overrides the tone's implied energy when provided. */
  energy?: number;
  /** Strength of the strongest emphasized token, 0..1 (default 1). */
  emphasizedStrength?: number;
  language?: CaptionLanguage;
}): CaptionStyleDecision {
  const energy = clamp01(
    input.energy !== undefined && Number.isFinite(input.energy)
      ? input.energy
      : TONE_ENERGY[input.tone ?? 'neutral'],
  );
  const strength = clamp01(
    input.emphasizedStrength !== undefined && Number.isFinite(input.emphasizedStrength)
      ? input.emphasizedStrength
      : 1,
  );

  const mode: CaptionStyleMode =
    energy >= 0.7 ? 'pop' : energy <= 0.3 ? 'quiet' : 'hold';
  const cap =
    mode === 'pop'
      ? MAX_EMPHASIZED_SCALE
      : mode === 'hold'
        ? MAX_HOLD_SCALE
        : MAX_QUIET_SCALE;
  const emphasizedScale = Math.min(
    cap,
    MAX_EMPHASIZED_SCALE,
    1 + (0.04 + 0.18 * energy) * strength,
  );

  return {
    mode,
    energy,
    emphasizedScale,
    baseScale: 1,
    fontWeight: mode === 'pop' ? 800 : mode === 'hold' ? 700 : 600,
    animationDurationMs:
      mode === 'pop'
        ? Math.round(240 - 90 * energy)
        : mode === 'quiet'
          ? 320
          : 0,
    uppercaseEmphasis:
      mode === 'pop' &&
      input.tone === 'urgent' &&
      (input.language === undefined || input.language === 'en'),
    letterSpacingEm: mode === 'quiet' ? 0.02 : 0,
  };
}

/* ------------------------------------------------------------------ */
/* Speaker-change indication                                           */
/* ------------------------------------------------------------------ */

export interface SpeakerChangeDecision {
  changed: boolean;
  indicator: 'none' | 'dash' | 'label' | 'label+dash';
  showLabel: boolean;
  /** Display label for the current speaker, when known. */
  label: string | null;
  /** Prefix to render before the caption text ('' or '- '). */
  prefix: string;
  /** Stable palette slot for this speaker (same speaker, same slot). */
  colorIndex: number;
}

/** Deterministic FNV-1a hash → palette slot. */
export function speakerColorIndex(speakerId: string, paletteSize = 6): number {
  const size = Math.max(1, Math.floor(paletteSize) || 1);
  let hash = 0x811c9dc5;
  for (const ch of speakerId) {
    hash ^= ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % size;
}

/** Parse a leading "Name:" speaker label from caption text, if present. */
export function parseSpeakerLabel(text: string): string | null {
  const m = text.match(/^\s*([\p{L}][\p{L}\p{M} .'-]{0,30}?)\s*[:：]\s+\S/u);
  return m ? m[1].trim() : null;
}

export function decideSpeakerChange(input: {
  previousSpeakerId?: string | null;
  currentSpeakerId?: string | null;
  previousText?: string;
  currentText?: string;
  paletteSize?: number;
}): SpeakerChangeDecision {
  const prevId = input.previousSpeakerId?.trim() || null;
  const currId = input.currentSpeakerId?.trim() || null;
  const prevLabel = prevId ?? (input.previousText ? parseSpeakerLabel(input.previousText) : null);
  const currLabel = currId ?? (input.currentText ? parseSpeakerLabel(input.currentText) : null);

  const changed =
    prevLabel !== null && currLabel !== null
      ? prevLabel.toLowerCase() !== currLabel.toLowerCase()
      : prevId !== null && currId !== null
        ? prevId !== currId
        : false;

  const showLabel = changed && currLabel !== null;
  return {
    changed,
    indicator: !changed ? 'none' : showLabel ? 'label+dash' : 'dash',
    showLabel,
    label: currLabel,
    prefix: changed ? '- ' : '',
    colorIndex: speakerColorIndex(currLabel ?? '', input.paletteSize),
  };
}

/* ------------------------------------------------------------------ */
/* Combined plan                                                       */
/* ------------------------------------------------------------------ */

export interface CaptionEmphasisPlan {
  language: CaptionLanguage;
  tokens: EmphasisToken[];
  emphasizedIndices: number[];
  timings: KaraokeWordTiming[];
  contrast: ContrastDecision;
  style: CaptionStyleDecision;
  speaker: SpeakerChangeDecision;
}

/**
 * One-call plan for a caption line: emphasis tokens, karaoke timings inside
 * the fixed narration window, contrast decision, tone/energy style and
 * speaker-change indication. Pure; the window is never altered.
 */
export function planCaptionEmphasis(input: {
  text: string;
  window: { startSec: number; endSec: number };
  textColor?: ColorInput;
  backgroundColor?: ColorInput;
  targetRatio?: number;
  tone?: CaptionTone;
  energy?: number;
  keywords?: readonly string[];
  maxEmphasizedRatio?: number;
  previousSpeakerId?: string | null;
  currentSpeakerId?: string | null;
  previousText?: string;
}): CaptionEmphasisPlan {
  const detection = detectCaptionEmphasis(input.text, {
    keywords: input.keywords,
    maxEmphasizedRatio: input.maxEmphasizedRatio,
  });
  const timings = allocateKaraokeTimings(
    detection.tokens.map((t) => ({ text: t.text, emphasized: t.emphasized })),
    input.window,
  );
  const strongest = detection.tokens.reduce((a, t) => Math.max(a, t.strength), 0);
  return {
    language: detection.language,
    tokens: detection.tokens,
    emphasizedIndices: detection.emphasizedIndices,
    timings,
    contrast: decideCaptionContrast({
      textColor: input.textColor ?? '#ffffff',
      backgroundColor: input.backgroundColor ?? '#000000',
      targetRatio: input.targetRatio,
    }),
    style: decideCaptionStyle({
      tone: input.tone,
      energy: input.energy,
      emphasizedStrength: strongest,
      language: detection.language,
    }),
    speaker: decideSpeakerChange({
      previousSpeakerId: input.previousSpeakerId,
      currentSpeakerId: input.currentSpeakerId,
      previousText: input.previousText,
      currentText: input.text,
    }),
  };
}
