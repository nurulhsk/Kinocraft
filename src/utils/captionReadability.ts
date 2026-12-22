/**
 * Caption readability intelligence for Caption Studio.
 *
 * Pure and deterministic: no I/O, no randomness, no clock. This module only
 * *advises* on how caption text should be audited, broken into lines, chunked,
 * sized and placed. It never changes narration or Whisper timing — chunking
 * subdivides a caller-supplied narration window and preserves that window
 * exactly (first chunk starts at the window start, last chunk ends at the
 * window end, chunk durations sum to the window length).
 *
 * Multilingual by design: Bengali, Hindi (Devanagari) and English (Latin)
 * are counted in grapheme clusters (Intl.Segmenter), so Indic conjuncts and
 * vowel signs (e.g. ক্ষ, কি, क्ष, कि) are never split or miscounted as
 * multiple characters, and words are never split across lines or chunks.
 */

export type CaptionScript = 'bengali' | 'devanagari' | 'latin' | 'mixed' | 'unknown';

export interface CaptionScriptLimits {
  /** Comfortable reading speed, graphemes (incl. spaces) per second. */
  comfortableCps: number;
  /** Hard ceiling before a caption is rated too fast. */
  maxCps: number;
  /** Comfortable words per minute. */
  comfortableWpm: number;
  maxWpm: number;
  /** Maximum graphemes on one caption line for this script. */
  maxCharsPerLine: number;
  /** Line-height multiplier; Indic scripts need room for vowel signs. */
  lineHeightRatio: number;
}

export const CAPTION_SCRIPT_LIMITS: Record<
  Exclude<CaptionScript, 'mixed' | 'unknown'>,
  CaptionScriptLimits
> = {
  // Bengali/Devanagari glyphs are wider and denser than Latin, so both the
  // per-line budget and the comfortable reading speed are lower.
  bengali: { comfortableCps: 13, maxCps: 16, comfortableWpm: 130, maxWpm: 160, maxCharsPerLine: 36, lineHeightRatio: 1.38 },
  devanagari: { comfortableCps: 13, maxCps: 16, comfortableWpm: 130, maxWpm: 160, maxCharsPerLine: 38, lineHeightRatio: 1.36 },
  latin: { comfortableCps: 17, maxCps: 20, comfortableWpm: 160, maxWpm: 190, maxCharsPerLine: 42, lineHeightRatio: 1.25 },
};

const FALLBACK_LIMITS: CaptionScriptLimits = CAPTION_SCRIPT_LIMITS.latin;

// ---------------------------------------------------------------------------
// Grapheme / word primitives
// ---------------------------------------------------------------------------

const graphemeSegmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;
const wordSegmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'word' })
    : null;

/** Split text into grapheme clusters; a cluster is never broken apart. */
export function captionGraphemes(text: string): string[] {
  if (!text) return [];
  if (graphemeSegmenter) return Array.from(graphemeSegmenter.segment(text), (s) => s.segment);
  return Array.from(text);
}

export function captionGraphemeCount(text: string): number {
  return captionGraphemes(text).length;
}

/** Word-like tokens (letters/numbers), script-aware via Intl.Segmenter. */
export function captionWords(text: string): string[] {
  if (!text.trim()) return [];
  if (wordSegmenter) {
    return Array.from(wordSegmenter.segment(text))
      .filter((s) => s.isWordLike)
      .map((s) => s.segment);
  }
  return text.split(/\s+/).filter(Boolean);
}

/**
 * Whitespace-delimited tokens with their punctuation still attached. Line
 * breaking and chunking operate on these so a word (and its trailing
 * punctuation) is never split.
 */
function captionTokens(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

// ---------------------------------------------------------------------------
// Script detection
// ---------------------------------------------------------------------------

export interface CaptionScriptProfile {
  /** Dominant script, 'mixed' when a second script is substantial. */
  script: CaptionScript;
  /** The single largest script even when `script` is 'mixed'. */
  primaryScript: Exclude<CaptionScript, 'mixed'>;
  /** Grapheme counts per script (spaces/punctuation/digits excluded). */
  counts: Record<Exclude<CaptionScript, 'mixed' | 'unknown'>, number>;
  /** Effective limits; for mixed text, the strictest of the scripts present. */
  limits: CaptionScriptLimits;
}

function scriptOfGrapheme(grapheme: string): Exclude<CaptionScript, 'mixed' | 'unknown'> | null {
  for (const ch of grapheme) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0x0980 && cp <= 0x09ff) return 'bengali';
    if (cp >= 0x0900 && cp <= 0x097f) return 'devanagari';
    if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || (cp >= 0xc0 && cp <= 0x24f)) return 'latin';
  }
  return null;
}

export function detectCaptionScript(text: string): CaptionScriptProfile {
  const counts = { bengali: 0, devanagari: 0, latin: 0 };
  for (const g of captionGraphemes(text)) {
    const s = scriptOfGrapheme(g);
    if (s) counts[s] += 1;
  }
  const total = counts.bengali + counts.devanagari + counts.latin;
  if (total === 0) {
    return { script: 'unknown', primaryScript: 'unknown', counts, limits: { ...FALLBACK_LIMITS } };
  }
  const ranked = (Object.entries(counts) as Array<[keyof typeof counts, number]>)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const primary = ranked[0][0];
  const isMixed = ranked.length > 1 && ranked[1][1] / total >= 0.25;
  const present = ranked.map(([s]) => CAPTION_SCRIPT_LIMITS[s]);
  const limits: CaptionScriptLimits = isMixed
    ? {
        comfortableCps: Math.min(...present.map((l) => l.comfortableCps)),
        maxCps: Math.min(...present.map((l) => l.maxCps)),
        comfortableWpm: Math.min(...present.map((l) => l.comfortableWpm)),
        maxWpm: Math.min(...present.map((l) => l.maxWpm)),
        maxCharsPerLine: Math.min(...present.map((l) => l.maxCharsPerLine)),
        lineHeightRatio: Math.max(...present.map((l) => l.lineHeightRatio)),
      }
    : { ...CAPTION_SCRIPT_LIMITS[primary] };
  return { script: isMixed ? 'mixed' : primary, primaryScript: primary, counts, limits };
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

const STRONG_END = /[.!?…।॥]$/u;
const CLAUSE_END = /[,;:—–-]$/u;
/** Words that naturally start a new phrase, so breaking before them reads well. */
const PHRASE_STARTERS = new Set([
  'and', 'but', 'or', 'so', 'because', 'then', 'while', 'when',
  'এবং', 'কিন্তু', 'আর', 'তাই', 'কারণ', 'তারপর', 'যখন', 'অথবা',
  'और', 'लेकिन', 'या', 'इसलिए', 'क्योंकि', 'फिर', 'जब', 'तब',
]);

function bareWord(token: string): string {
  return token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').toLowerCase();
}

/** Bonus (negative cost) for breaking between tokens[i-1] and tokens[i]. */
function phraseBreakBonus(tokens: string[], i: number): number {
  if (i <= 0 || i >= tokens.length) return 0;
  let bonus = 0;
  if (STRONG_END.test(tokens[i - 1])) bonus += 18;
  else if (CLAUSE_END.test(tokens[i - 1])) bonus += 12;
  if (PHRASE_STARTERS.has(bareWord(tokens[i]))) bonus += 8;
  return bonus;
}

/**
 * Partition `tokens` into exactly `parts` contiguous groups minimising
 * `segmentCost(start, endExclusive, partIndex)`. Deterministic: ties keep
 * the earliest break. Returns group start indices (length parts + 1).
 */
function partitionTokens(
  tokens: string[],
  parts: number,
  segmentCost: (start: number, end: number, part: number) => number,
): number[] {
  const n = tokens.length;
  const k = clamp(Math.trunc(parts), 1, Math.max(1, n));
  if (n === 0) return [0, 0];
  if (k === 1) return [0, n];
  const INF = Number.POSITIVE_INFINITY;
  // dp[p][i] = min cost to cover first i tokens with p groups.
  const dp: number[][] = Array.from({ length: k + 1 }, () => new Array<number>(n + 1).fill(INF));
  const prev: number[][] = Array.from({ length: k + 1 }, () => new Array<number>(n + 1).fill(-1));
  dp[0][0] = 0;
  for (let p = 1; p <= k; p++) {
    for (let i = p; i <= n - (k - p); i++) {
      for (let j = p - 1; j < i; j++) {
        if (dp[p - 1][j] === INF) continue;
        const cost = dp[p - 1][j] + segmentCost(j, i, p - 1) - (p > 1 ? phraseBreakBonus(tokens, j) : 0);
        if (cost < dp[p][i] - 1e-9) {
          dp[p][i] = cost;
          prev[p][i] = j;
        }
      }
    }
  }
  const starts: number[] = new Array(k + 1);
  starts[k] = n;
  let cursor = n;
  for (let p = k; p >= 1; p--) {
    cursor = prev[p][cursor];
    starts[p - 1] = cursor;
  }
  return starts;
}

// ---------------------------------------------------------------------------
// Readability audit (CPS + WPM)
// ---------------------------------------------------------------------------

export type CaptionReadabilityRating = 'empty' | 'comfortable' | 'acceptable' | 'fast' | 'too-fast';
export type CaptionReadabilityIssue =
  | 'empty-text'
  | 'invalid-window'
  | 'cps-above-comfortable'
  | 'cps-above-max'
  | 'wpm-above-comfortable'
  | 'wpm-above-max'
  | 'line-too-long';

export interface CaptionAuditInput {
  text: string;
  /** Narration window; either start/end or a bare duration. Never altered. */
  startSec?: number;
  endSec?: number;
  durationSec?: number;
  maxCharsPerLine?: number;
  comfortableCps?: number;
  maxCps?: number;
}

export interface CaptionAudit {
  script: CaptionScript;
  primaryScript: Exclude<CaptionScript, 'mixed'>;
  /** Graphemes incl. internal spaces (trimmed) — the CPS numerator. */
  graphemeCount: number;
  wordCount: number;
  durationSec: number;
  charsPerSecond: number;
  wordsPerMinute: number;
  rating: CaptionReadabilityRating;
  issues: CaptionReadabilityIssue[];
  limits: CaptionScriptLimits;
  /** Duration this text needs at the comfortable / maximum CPS. */
  recommendedMinDurationSec: number;
  absoluteMinDurationSec: number;
  maxCharsPerLine: number;
  /** Lines the text needs at maxCharsPerLine (word-safe). */
  estimatedLineCount: number;
}

export function auditCaptionReadability(input: CaptionAuditInput): CaptionAudit {
  const text = (input.text ?? '').trim();
  const profile = detectCaptionScript(text);
  const limits: CaptionScriptLimits = {
    ...profile.limits,
    comfortableCps: clamp(finiteOr(input.comfortableCps, profile.limits.comfortableCps), 1, 60),
    maxCps: clamp(finiteOr(input.maxCps, profile.limits.maxCps), 1, 80),
    maxCharsPerLine: Math.trunc(clamp(finiteOr(input.maxCharsPerLine, profile.limits.maxCharsPerLine), 8, 120)),
  };
  if (limits.maxCps < limits.comfortableCps) limits.maxCps = limits.comfortableCps;

  const graphemeCount = captionGraphemeCount(text);
  const wordCount = captionWords(text).length;
  const rawDuration =
    input.durationSec !== undefined
      ? finiteOr(input.durationSec, 0)
      : finiteOr(input.endSec, 0) - finiteOr(input.startSec, 0);
  const durationSec = Math.max(0, rawDuration);
  const invalidWindow = !(durationSec > 0);

  const charsPerSecond = graphemeCount === 0 ? 0 : invalidWindow ? Number.POSITIVE_INFINITY : graphemeCount / durationSec;
  const wordsPerMinute = wordCount === 0 ? 0 : invalidWindow ? Number.POSITIVE_INFINITY : (wordCount / durationSec) * 60;

  const lines = breakCaptionLines(text, { maxCharsPerLine: limits.maxCharsPerLine, maxLines: 99 });
  const issues: CaptionReadabilityIssue[] = [];
  if (graphemeCount === 0) issues.push('empty-text');
  if (invalidWindow && graphemeCount > 0) issues.push('invalid-window');
  if (charsPerSecond > limits.maxCps) issues.push('cps-above-max');
  else if (charsPerSecond > limits.comfortableCps) issues.push('cps-above-comfortable');
  if (wordsPerMinute > limits.maxWpm) issues.push('wpm-above-max');
  else if (wordsPerMinute > limits.comfortableWpm) issues.push('wpm-above-comfortable');
  if (lines.overflow) issues.push('line-too-long');

  let rating: CaptionReadabilityRating;
  if (graphemeCount === 0) rating = 'empty';
  else if (charsPerSecond > limits.maxCps || wordsPerMinute > limits.maxWpm * 1.25) rating = 'too-fast';
  else if (charsPerSecond > limits.comfortableCps || wordsPerMinute > limits.maxWpm) rating = 'fast';
  else if (wordsPerMinute > limits.comfortableWpm) rating = 'acceptable';
  else rating = 'comfortable';

  return {
    script: profile.script,
    primaryScript: profile.primaryScript,
    graphemeCount,
    wordCount,
    durationSec,
    charsPerSecond,
    wordsPerMinute,
    rating,
    issues,
    limits,
    recommendedMinDurationSec: graphemeCount / limits.comfortableCps,
    absoluteMinDurationSec: graphemeCount / limits.maxCps,
    maxCharsPerLine: limits.maxCharsPerLine,
    estimatedLineCount: lines.lines.length,
  };
}

// ---------------------------------------------------------------------------
// Line breaking
// ---------------------------------------------------------------------------

export interface CaptionLineBreakOptions {
  /** Defaults to the script limit for the detected script. */
  maxCharsPerLine?: number;
  /** Preferred maximum lines (default 2). Respected unless the per-line
   *  grapheme budget forces more lines; then `exceedsMaxLines` is set. */
  maxLines?: number;
}

export interface CaptionLineBreak {
  lines: string[];
  lineGraphemeCounts: number[];
  script: CaptionScript;
  maxCharsPerLine: number;
  /** True when a single unbreakable word exceeds maxCharsPerLine. */
  overflow: boolean;
  exceedsMaxLines: boolean;
  /** max line length / min line length (1 = perfectly balanced). */
  balanceRatio: number;
}

export function breakCaptionLines(text: string, options: CaptionLineBreakOptions = {}): CaptionLineBreak {
  const profile = detectCaptionScript(text);
  const maxCharsPerLine = Math.trunc(
    clamp(finiteOr(options.maxCharsPerLine, profile.limits.maxCharsPerLine), 8, 120),
  );
  const maxLines = Math.trunc(clamp(finiteOr(options.maxLines, 2), 1, 99));
  const tokens = captionTokens(text ?? '');
  if (tokens.length === 0) {
    return { lines: [], lineGraphemeCounts: [], script: profile.script, maxCharsPerLine, overflow: false, exceedsMaxLines: false, balanceRatio: 1 };
  }
  const tokenLens = tokens.map(captionGraphemeCount);
  const total = tokenLens.reduce((a, b) => a + b, 0) + (tokens.length - 1);
  // Fewest lines that can respect the per-line budget, but never fewer than
  // needed to balance, and at most one line per word.
  const needed = Math.ceil(total / maxCharsPerLine);
  const lineCount = clamp(Math.max(needed, 1), 1, tokens.length);
  const target = total / lineCount;

  const starts = partitionTokens(tokens, lineCount, (start, end, part) => {
    const len = tokenLens.slice(start, end).reduce((a, b) => a + b, 0) + (end - start - 1);
    let cost = (len - target) * (len - target);
    if (len > maxCharsPerLine) cost += (len - maxCharsPerLine) * (len - maxCharsPerLine) * 100 + 500;
    // Orphan: a lone short final line reads badly.
    if (part === lineCount - 1 && lineCount > 1 && end - start === 1 && len < target * 0.4) cost += 60;
    return cost;
  });

  const lines: string[] = [];
  for (let p = 0; p < starts.length - 1; p++) {
    lines.push(tokens.slice(starts[p], starts[p + 1]).join(' '));
  }
  const lineGraphemeCounts = lines.map(captionGraphemeCount);
  const minLen = Math.min(...lineGraphemeCounts);
  const maxLen = Math.max(...lineGraphemeCounts);
  return {
    lines,
    lineGraphemeCounts,
    script: profile.script,
    maxCharsPerLine,
    overflow: lineGraphemeCounts.some((n, i) => n > maxCharsPerLine && captionTokens(lines[i]).length === 1),
    exceedsMaxLines: lines.length > maxLines,
    balanceRatio: minLen > 0 ? maxLen / minLen : 1,
  };
}

// ---------------------------------------------------------------------------
// Chunking inside a fixed narration window
// ---------------------------------------------------------------------------

export interface CaptionChunkOptions {
  maxCharsPerLine?: number;
  maxLinesPerChunk?: number;
  /** Grapheme budget per chunk; defaults to maxCharsPerLine × maxLines. */
  maxCharsPerChunk?: number;
  minChunkDurationSec?: number;
  maxChunkDurationSec?: number;
}

export interface CaptionChunk {
  index: number;
  text: string;
  lines: string[];
  startSec: number;
  endSec: number;
  durationSec: number;
  graphemeCount: number;
  wordCount: number;
  charsPerSecond: number;
  wordsPerMinute: number;
  /** Reading-time weight used for proportional allocation. */
  readingWeight: number;
  belowMinDuration: boolean;
  aboveMaxDuration: boolean;
}

export interface CaptionChunkPlan {
  chunks: CaptionChunk[];
  script: CaptionScript;
  windowStartSec: number;
  windowEndSec: number;
  windowDurationSec: number;
  maxCharsPerChunk: number;
  minChunkDurationSec: number;
  maxChunkDurationSec: number;
  /** True when min/max chunk durations could not all be honoured inside
   *  the fixed window (the window itself is still preserved exactly). */
  durationBoundsRelaxed: boolean;
}

/** Reading weight: graphemes plus a pause allowance after punctuation. */
function tokenReadingWeight(token: string): number {
  let weight = captionGraphemeCount(token) + 1; // +1 for the following space/pause
  if (STRONG_END.test(token)) weight += 4;
  else if (CLAUSE_END.test(token)) weight += 2;
  return weight;
}

/**
 * Split caption text into chunks that exactly tile [windowStartSec,
 * windowEndSec]. Chunk count honours the per-chunk grapheme budget and the
 * min/max chunk durations when the window allows; durations are allocated
 * proportionally to reading weight (clamped to min/max via a deterministic
 * water-filling solve). The narration window is never moved or resized.
 */
export function chunkCaptionInWindow(
  text: string,
  windowStartSec: number,
  windowEndSec: number,
  options: CaptionChunkOptions = {},
): CaptionChunkPlan {
  const profile = detectCaptionScript(text);
  const maxCharsPerLine = Math.trunc(clamp(finiteOr(options.maxCharsPerLine, profile.limits.maxCharsPerLine), 8, 120));
  const maxLinesPerChunk = Math.trunc(clamp(finiteOr(options.maxLinesPerChunk, 2), 1, 4));
  const maxCharsPerChunk = Math.trunc(
    clamp(finiteOr(options.maxCharsPerChunk, maxCharsPerLine * maxLinesPerChunk), 8, 480),
  );
  const minChunkDurationSec = clamp(finiteOr(options.minChunkDurationSec, 1.0), 0.1, 30);
  const maxChunkDurationSec = Math.max(
    minChunkDurationSec,
    clamp(finiteOr(options.maxChunkDurationSec, 4.0), 0.1, 60),
  );

  const start = finiteOr(windowStartSec, 0);
  const end = Math.max(start, finiteOr(windowEndSec, start));
  const windowDurationSec = end - start;

  const base: CaptionChunkPlan = {
    chunks: [],
    script: profile.script,
    windowStartSec: start,
    windowEndSec: end,
    windowDurationSec,
    maxCharsPerChunk,
    minChunkDurationSec,
    maxChunkDurationSec,
    durationBoundsRelaxed: false,
  };

  const tokens = captionTokens(text ?? '');
  if (tokens.length === 0 || windowDurationSec <= 0) return base;

  const tokenLens = tokens.map(captionGraphemeCount);
  const totalChars = tokenLens.reduce((a, b) => a + b, 0) + (tokens.length - 1);

  // Chunk count: enough for the grapheme budget and the max duration, but
  // not so many that the min duration cannot fit — unless the grapheme
  // budget forces it (readability wins, bounds are flagged as relaxed).
  const byChars = Math.ceil(totalChars / maxCharsPerChunk);
  const byMaxDuration = Math.ceil(windowDurationSec / maxChunkDurationSec);
  const byMinDuration = Math.max(1, Math.floor(windowDurationSec / minChunkDurationSec));
  let chunkCount = Math.max(1, byChars, Math.min(byMaxDuration, byMinDuration));
  if (byChars > byMinDuration) chunkCount = byChars;
  chunkCount = clamp(chunkCount, 1, tokens.length);

  const weights = tokens.map(tokenReadingWeight);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const targetWeight = totalWeight / chunkCount;

  const starts = partitionTokens(tokens, chunkCount, (s, e) => {
    const chars = tokenLens.slice(s, e).reduce((a, b) => a + b, 0) + (e - s - 1);
    const weight = weights.slice(s, e).reduce((a, b) => a + b, 0);
    let cost = (weight - targetWeight) * (weight - targetWeight);
    if (chars > maxCharsPerChunk) cost += (chars - maxCharsPerChunk) * (chars - maxCharsPerChunk) * 100 + 500;
    return cost;
  });

  const groups: string[][] = [];
  for (let p = 0; p < starts.length - 1; p++) groups.push(tokens.slice(starts[p], starts[p + 1]));
  const groupWeights = groups.map((g) => g.reduce((a, t) => a + tokenReadingWeight(t), 0));

  // Proportional allocation, clamped to [min, max] when feasible:
  // duration_i = clamp(lambda * weight_i, min, max), solve lambda by bisection.
  const feasible =
    chunkCount * minChunkDurationSec <= windowDurationSec + 1e-9 &&
    chunkCount * maxChunkDurationSec >= windowDurationSec - 1e-9;
  let durations: number[];
  if (feasible) {
    let lo = 0;
    let hi = windowDurationSec / Math.max(1e-9, Math.min(...groupWeights)) + maxChunkDurationSec;
    for (let iter = 0; iter < 100; iter++) {
      const mid = (lo + hi) / 2;
      const sum = groupWeights.reduce((a, w) => a + clamp(mid * w, minChunkDurationSec, maxChunkDurationSec), 0);
      if (sum < windowDurationSec) lo = mid;
      else hi = mid;
    }
    const lambda = (lo + hi) / 2;
    durations = groupWeights.map((w) => clamp(lambda * w, minChunkDurationSec, maxChunkDurationSec));
  } else {
    durations = groupWeights.map((w) => (w / totalWeight) * windowDurationSec);
  }
  // Absorb floating-point residue into the last chunk so durations sum to
  // the window exactly (residue is ~1e-15s, far below any bound tolerance).
  const allocated = durations.reduce((a, b) => a + b, 0);
  durations[durations.length - 1] += windowDurationSec - allocated;

  let cursor = start;
  const chunks: CaptionChunk[] = groups.map((group, index) => {
    const chunkText = group.join(' ');
    const durationSec = durations[index];
    const chunkStart = cursor;
    const chunkEnd = index === groups.length - 1 ? end : cursor + durationSec;
    cursor = chunkEnd;
    const graphemeCount = captionGraphemeCount(chunkText);
    const wordCount = captionWords(chunkText).length;
    return {
      index,
      text: chunkText,
      lines: breakCaptionLines(chunkText, { maxCharsPerLine, maxLines: maxLinesPerChunk }).lines,
      startSec: chunkStart,
      endSec: chunkEnd,
      durationSec: chunkEnd - chunkStart,
      graphemeCount,
      wordCount,
      charsPerSecond: durationSec > 0 ? graphemeCount / durationSec : Number.POSITIVE_INFINITY,
      wordsPerMinute: durationSec > 0 ? (wordCount / durationSec) * 60 : Number.POSITIVE_INFINITY,
      readingWeight: groupWeights[index],
      belowMinDuration: durationSec < minChunkDurationSec - 1e-6,
      aboveMaxDuration: durationSec > maxChunkDurationSec + 1e-6,
    };
  });

  return {
    ...base,
    chunks,
    durationBoundsRelaxed: !feasible || chunks.some((c) => c.belowMinDuration || c.aboveMaxDuration),
  };
}

// ---------------------------------------------------------------------------
// Safe-area placement
// ---------------------------------------------------------------------------

export type CaptionAnchor = 'bottom-center' | 'top-center';
export type CaptionOccupiedZone = 'lower-third' | 'bottom' | 'top' | 'right-rail';

export interface CaptionPlacementInput {
  frameWidthPx?: number;
  frameHeightPx?: number;
  /** width / height; derived from frame size when omitted. Default 16/9. */
  aspectRatio?: number;
  lineCount?: number;
  occupiedZones?: CaptionOccupiedZone[];
}

export interface CaptionPlacement {
  anchor: CaptionAnchor;
  /** Caption block centre as % of frame height from the top (matches the
   *  existing CaptionStyleConfig.verticalOffsetPct semantics). */
  verticalOffsetPct: number;
  horizontalOffsetPct: number;
  maxWidthPct: number;
  align: 'center';
  safeArea: { leftPct: number; rightPct: number; topPct: number; bottomPct: number };
  orientation: 'landscape' | 'portrait' | 'square';
  reason: string;
}

export function decideCaptionPlacement(input: CaptionPlacementInput = {}): CaptionPlacement {
  const width = finiteOr(input.frameWidthPx, 0);
  const height = finiteOr(input.frameHeightPx, 0);
  const aspect = clamp(
    finiteOr(input.aspectRatio, width > 0 && height > 0 ? width / height : 16 / 9),
    0.2,
    5,
  );
  const orientation: CaptionPlacement['orientation'] =
    aspect < 0.9 ? 'portrait' : aspect > 1.1 ? 'landscape' : 'square';
  const occupied = new Set(input.occupiedZones ?? []);
  const bottomBlocked = occupied.has('lower-third') || occupied.has('bottom');
  const rightRail = occupied.has('right-rail') || orientation === 'portrait';

  // Portrait frames must clear platform UI: bottom action bar + right rail.
  const safeArea =
    orientation === 'portrait'
      ? { leftPct: 5, rightPct: 16, topPct: 8, bottomPct: 18 }
      : orientation === 'square'
        ? { leftPct: 6, rightPct: 6, topPct: 6, bottomPct: 10 }
        : { leftPct: 5, rightPct: 5, topPct: 5, bottomPct: 6 };
  if (occupied.has('right-rail')) safeArea.rightPct = Math.max(safeArea.rightPct, 16);

  const maxWidthPct = clamp(100 - safeArea.leftPct - safeArea.rightPct, 40, 92);
  const horizontalOffsetPct = rightRail ? -Math.round((safeArea.rightPct - safeArea.leftPct) / 2) : 0;

  if (bottomBlocked && !occupied.has('top')) {
    return {
      anchor: 'top-center',
      verticalOffsetPct: orientation === 'portrait' ? 14 : 11,
      horizontalOffsetPct,
      maxWidthPct,
      align: 'center',
      safeArea,
      orientation,
      reason: 'Bottom zone occupied (lower-third/UI); caption moved to top safe area.',
    };
  }
  const verticalOffsetPct =
    orientation === 'portrait' ? 76 : orientation === 'square' ? 84 : 88;
  return {
    anchor: 'bottom-center',
    verticalOffsetPct,
    horizontalOffsetPct,
    maxWidthPct,
    align: 'center',
    safeArea,
    orientation,
    reason:
      orientation === 'portrait'
        ? 'Portrait: raised above bottom platform UI and clear of the right action rail.'
        : 'Bottom-centre inside the title-safe area.',
  };
}

// ---------------------------------------------------------------------------
// Font-size decision
// ---------------------------------------------------------------------------

export interface CaptionFontSizeInput {
  /** Longest line in graphemes; or pass text/lines and it is measured. */
  longestLineGraphemes?: number;
  text?: string;
  lines?: string[];
  frameWidthPx?: number;
  frameHeightPx?: number;
  aspectRatio?: number;
  lineCount?: number;
  minFontSizePx?: number;
  maxFontSizePx?: number;
}

export interface CaptionFontSize {
  fontSizePx: number;
  lineHeightPx: number;
  lineHeightRatio: number;
  script: CaptionScript;
  longestLineGraphemes: number;
  /** 1 = full base size; < 1 when shrunk to fit a long line. */
  scale: number;
  clampedToMin: boolean;
  clampedToMax: boolean;
}

export function decideCaptionFontSize(input: CaptionFontSizeInput = {}): CaptionFontSize {
  const measuredText = input.lines?.join(' ') ?? input.text ?? '';
  const profile = detectCaptionScript(measuredText);
  const longestLineGraphemes = Math.max(
    0,
    Math.trunc(
      finiteOr(
        input.longestLineGraphemes,
        input.lines?.length
          ? Math.max(...input.lines.map(captionGraphemeCount))
          : captionGraphemeCount((input.text ?? '').trim()),
      ),
    ),
  );

  const width = finiteOr(input.frameWidthPx, 0);
  const height = finiteOr(input.frameHeightPx, 0);
  const aspect = clamp(
    finiteOr(input.aspectRatio, width > 0 && height > 0 ? width / height : 16 / 9),
    0.2,
    5,
  );
  // Reference frame: long edge 1920 when only an aspect ratio is known.
  const frameHeight = height > 0 ? height : aspect >= 1 ? 1920 / aspect : 1920;
  const orientationRatio = aspect < 0.9 ? 0.03 : aspect > 1.1 ? 0.045 : 0.04;
  const basePx = frameHeight * orientationRatio;

  const reference = profile.limits.maxCharsPerLine;
  const lengthScale =
    longestLineGraphemes <= reference
      ? 1
      : Math.max(0.6, Math.pow(reference / longestLineGraphemes, 0.7));
  const lineCount = Math.trunc(clamp(finiteOr(input.lineCount, input.lines?.length ?? 1), 1, 4));
  const lineScale = lineCount >= 3 ? 0.92 : 1;
  const scale = lengthScale * lineScale;

  const minPx = clamp(finiteOr(input.minFontSizePx, 14), 8, 96);
  const maxPx = Math.max(minPx, clamp(finiteOr(input.maxFontSizePx, 72), 8, 160));
  const rawPx = basePx * scale;
  const fontSizePx = roundTo(clamp(rawPx, minPx, maxPx), 0.5);
  const lineHeightRatio = profile.limits.lineHeightRatio;
  return {
    fontSizePx,
    lineHeightPx: roundTo(fontSizePx * lineHeightRatio, 0.5),
    lineHeightRatio,
    script: profile.script,
    longestLineGraphemes,
    scale,
    clampedToMin: rawPx < minPx,
    clampedToMax: rawPx > maxPx,
  };
}

// ---------------------------------------------------------------------------
// Combined plan
// ---------------------------------------------------------------------------

export interface CaptionReadabilityPlanInput extends CaptionChunkOptions {
  text: string;
  windowStartSec: number;
  windowEndSec: number;
  frameWidthPx?: number;
  frameHeightPx?: number;
  aspectRatio?: number;
  occupiedZones?: CaptionOccupiedZone[];
}

export interface CaptionReadabilityPlan {
  audit: CaptionAudit;
  chunkPlan: CaptionChunkPlan;
  placement: CaptionPlacement;
  /** Per-chunk font decisions, parallel to chunkPlan.chunks. */
  chunkFontSizes: CaptionFontSize[];
}

/** One-call plan: audit + window-exact chunks + placement + font sizes. */
export function planCaptionReadability(input: CaptionReadabilityPlanInput): CaptionReadabilityPlan {
  const audit = auditCaptionReadability({
    text: input.text,
    startSec: input.windowStartSec,
    endSec: input.windowEndSec,
    maxCharsPerLine: input.maxCharsPerLine,
  });
  const chunkPlan = chunkCaptionInWindow(input.text, input.windowStartSec, input.windowEndSec, input);
  const maxLineCount = Math.max(1, ...chunkPlan.chunks.map((c) => c.lines.length));
  const placement = decideCaptionPlacement({
    frameWidthPx: input.frameWidthPx,
    frameHeightPx: input.frameHeightPx,
    aspectRatio: input.aspectRatio,
    lineCount: maxLineCount,
    occupiedZones: input.occupiedZones,
  });
  const chunkFontSizes = chunkPlan.chunks.map((chunk) =>
    decideCaptionFontSize({
      lines: chunk.lines,
      frameWidthPx: input.frameWidthPx,
      frameHeightPx: input.frameHeightPx,
      aspectRatio: input.aspectRatio,
      lineCount: chunk.lines.length,
    }),
  );
  return { audit, chunkPlan, placement, chunkFontSizes };
}
