/**
 * Kinetic typography intelligence: pure, deterministic planning shared by
 * stage and export. Nothing here renders, reads a clock, or mutates input;
 * every plan is plain serialisable data a renderer samples at clip-local
 * times (seconds). Complements typeMotion.ts, which owns drawing.
 *
 * Grapheme safety: character reveal units are grapheme clusters, never code
 * units, code points, or isolated combining marks. A Bengali conjunct
 * (ক্ষ), a Hindi conjunct (क्ष) or a base+matra cluster is one unit and must
 * be drawn as that whole string so shaping inside the cluster survives.
 * Concatenating unit texts always reproduces the input exactly.
 */

export const KINETIC_CAPS = {
  /** Animated units per plan; overflow merges into the last unit (text kept). */
  maxUnits: 240,
  maxUnitDuration: 2,
  minUnitDuration: 0.05,
  maxStagger: 0.5,
  maxTranslatePx: 48,
  /** Emphasis scale ceiling — beyond this layout and legibility break down. */
  maxEmphasisScale: 1.35,
  maxPeakScale: 1.08,
  minFontWeight: 100,
  maxFontWeight: 900,
  /** Share of words that may be emphasised by default. */
  maxEmphasisRatio: 0.4,
  /** Reduced-motion fades are at most this long, with no transform. */
  reducedMotionDuration: 0.15,
} as const;

export type KineticScript = 'latin' | 'bengali' | 'devanagari' | 'mixed' | 'other';
export type KineticSplit = 'word' | 'grapheme' | 'line';
export type KineticEasing = 'linear' | 'easeOutCubic' | 'easeInOutCubic' | 'easeOutBack';
export type KineticDigitScript = 'latin' | 'bengali' | 'devanagari';

export interface KineticBeat {
  /** Clip-local time in seconds. */
  time: number;
  /** 0..1, defaults to 0.5. Stronger beats pop slightly larger (capped). */
  strength?: number;
}

export interface KineticRevealOptions {
  split?: KineticSplit;
  startTime?: number;
  /** Per-unit reveal duration, seconds. */
  duration?: number;
  stagger?: number;
  /** Vertical travel in px before settling (0 in reduced motion). */
  distance?: number;
  /** Schedule in reverse reading order (units stay in reading order). */
  reverse?: boolean;
  beats?: readonly KineticBeat[];
  /** Snap a unit start to a beat at most this far away (default 0.18s). */
  beatSnapWindow?: number;
  /** Hard deadline: stagger/duration compress so the plan ends by then. */
  endBy?: number;
  maxUnits?: number;
  reducedMotion?: boolean;
  locale?: string;
}

export interface KineticUnit {
  index: number;
  text: string;
  kind: 'word' | 'grapheme' | 'line' | 'space' | 'break';
  animated: boolean;
  /** Scheduling rank; starts are non-decreasing in this order. */
  order: number;
  lineIndex: number;
  wordIndex: number;
  /** Index within its word for grapheme units, else null. */
  graphemeIndex: number | null;
  /** Code-unit offsets into the source text. */
  startOffset: number;
  endOffset: number;
  start: number;
  end: number;
  duration: number;
  /** Beat this unit snapped to, or null. */
  beatTime: number | null;
  beatStrength: number;
  fromOpacity: number;
  toOpacity: number;
  fromScale: number;
  toScale: number;
  /** Transient overshoot ceiling (<= KINETIC_CAPS.maxPeakScale). */
  peakScale: number;
  fromTranslateY: number;
  toTranslateY: number;
}

export interface KineticPlan {
  text: string;
  script: KineticScript;
  /** All supported scripts read left-to-right, top-to-bottom. */
  readingDirection: 'ltr';
  split: KineticSplit;
  units: KineticUnit[];
  animatedCount: number;
  startTime: number;
  endTime: number;
  totalDuration: number;
  reducedMotion: boolean;
  /** True when maxUnits merged overflow text into the final unit. */
  capped: boolean;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const fin = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

export function kineticEasing(name: KineticEasing, p: number): number {
  const t = clamp(fin(p, 0), 0, 1);
  switch (name) {
    case 'linear': return t;
    // Names kept for API compatibility; curves are the depart/settle
    // family shared with layer/type/lyric motion. True cubic peaked
    // at 3x mean velocity (58% of travel in the first quarter, then
    // crawl) — the stuck-then-rush jitter. Ease-in-out keeps the
    // raised cosine (zero slope at both ends); ease-out below is
    // the depart quintic, not sine-out.
    case 'easeInOutCubic': return (1 - Math.cos(t * Math.PI)) / 2;
    // Back overshoot as a true damped spring released from rest — the
    // same spring as timeline/motionComposer. The stock easeOutBack
    // polynomial (c=1.2) started at 4.2x mean velocity: 14.8% of the
    // whole travel inside the first 60fps frame of a default 0.45s
    // unit, 74.7% by the first quarter, and because pose/counter
    // callers clamp eased progress to 1, opacity/translate/count
    // finished at ~45% of the unit and sat frozen while scale kept
    // settling. This overshoots the same ~5.7% (stock: ~5.3%), peaks
    // ~2.9x, departs at zero velocity and settles exactly on 1.
    case 'easeOutBack':
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      return 1 - Math.exp(-4 * t) * (Math.cos(4.676 * t) + 0.8554 * Math.sin(4.676 * t)) - 0.01624 * t;
    // Ease-out depart quintic (timeline easeOutDepart): sine-out
    // velocity is maximal at t=0 (1.57x mean; 5.81% of travel in
    // the first 60fps frame of a default 0.45s unit), so a kinetic
    // word teleported to full speed. Quintic departs at 0.6x,
    // peaks ~1.65x, keeps 70%-by-midpoint character, first frame
    // ~2.67%, endpoints exact.
    default: return t <= 0 ? 0 : t >= 1 ? 1 : t * (0.6 + t * (3.4 + t * (-3.8 + 0.8 * t * t)));
  }
}

export function detectKineticScript(text: string): KineticScript {
  let latin = 0, bengali = 0, devanagari = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x0980 && c <= 0x09ff) bengali++;
    else if (c >= 0x0900 && c <= 0x097f) devanagari++;
    else if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a) || (c >= 0xc0 && c <= 0x24f)) latin++;
  }
  const present = [latin > 0, bengali > 0, devanagari > 0].filter(Boolean).length;
  if (present > 1) return 'mixed';
  if (bengali) return 'bengali';
  if (devanagari) return 'devanagari';
  if (latin) return 'latin';
  return 'other';
}

const localeFor = (script: KineticScript, locale?: string) =>
  locale ?? (script === 'bengali' ? 'bn' : script === 'devanagari' ? 'hi' : 'en');

/** Grapheme clusters; never splits a conjunct, matra, ZWJ sequence or emoji. */
export function segmentGraphemes(text: string, locale?: string): string[] {
  if (!text) return [];
  const loc = localeFor(detectKineticScript(text), locale);
  if (typeof Intl.Segmenter === 'function') {
    return Array.from(new Intl.Segmenter(loc, { granularity: 'grapheme' }).segment(text), s => s.segment);
  }
  // Fallback: attach marks/modifiers to their base, keep ZWJ and virama
  // conjuncts together, and pair regional indicators.
  const out: string[] = [];
  let prev = '';
  for (const ch of text) {
    const join = out.length > 0 && (
      /\p{M}|\p{Emoji_Modifier}|[\u200c\u200d\ufe0e\ufe0f]/u.test(ch)
      || prev === '\u200d' || prev === '\u09cd' || prev === '\u094d'
      || (/[\u{1f1e6}-\u{1f1ff}]/u.test(ch) && [...out[out.length - 1]].length % 2 === 1
        && /^[\u{1f1e6}-\u{1f1ff}]+$/u.test(out[out.length - 1])));
    if (join) out[out.length - 1] += ch; else out.push(ch);
    prev = ch;
  }
  return out;
}

interface LineSpan { text: string; breakText: string; startOffset: number }
function lineSpans(text: string): LineSpan[] {
  const spans: LineSpan[] = [];
  const re = /([^\r\n]*)(\r\n|\n|\r|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    spans.push({ text: m[1], breakText: m[2], startOffset: m.index });
    if (!m[2] || m.index + m[0].length >= text.length) break;
  }
  return spans.length ? spans : [{ text: '', breakText: '', startOffset: 0 }];
}

interface RawToken {
  text: string; kind: KineticUnit['kind']; animated: boolean;
  lineIndex: number; wordIndex: number; graphemeIndex: number | null; startOffset: number;
}

function tokenize(text: string, split: KineticSplit, locale?: string): RawToken[] {
  const tokens: RawToken[] = [];
  let wordIndex = -1;
  lineSpans(text).forEach((line, lineIndex) => {
    if (split === 'line') {
      if (line.text) {
        wordIndex++;
        tokens.push({ text: line.text, kind: 'line', animated: true, lineIndex, wordIndex, graphemeIndex: null, startOffset: line.startOffset });
      }
    } else {
      let offset = line.startOffset;
      for (const part of line.text.match(/\S+|\s+/gu) ?? []) {
        if (/^\s+$/u.test(part)) {
          tokens.push({ text: part, kind: 'space', animated: false, lineIndex, wordIndex: Math.max(wordIndex, 0), graphemeIndex: null, startOffset: offset });
        } else if (split === 'word') {
          wordIndex++;
          tokens.push({ text: part, kind: 'word', animated: true, lineIndex, wordIndex, graphemeIndex: null, startOffset: offset });
        } else {
          wordIndex++;
          let gOffset = offset;
          segmentGraphemes(part, locale).forEach((g, graphemeIndex) => {
            tokens.push({ text: g, kind: 'grapheme', animated: true, lineIndex, wordIndex, graphemeIndex, startOffset: gOffset });
            gOffset += g.length;
          });
        }
        offset += part.length;
      }
    }
    if (line.breakText) {
      tokens.push({ text: line.breakText, kind: 'break', animated: false, lineIndex, wordIndex: Math.max(wordIndex, 0), graphemeIndex: null, startOffset: line.startOffset + line.text.length });
    }
  });
  return tokens;
}

/**
 * Word / grapheme / line reveal schedule, optionally snapped to beats.
 * Starts are monotonic in scheduling order even after snapping, capping,
 * compression to `endBy`, or reverse order.
 */
export function planKineticReveal(text: string, options: KineticRevealOptions = {}): KineticPlan {
  const split = options.split ?? 'word';
  const reducedMotion = options.reducedMotion === true;
  const startTime = Math.max(0, fin(options.startTime, 0));
  let duration = clamp(fin(options.duration, 0.45), KINETIC_CAPS.minUnitDuration, KINETIC_CAPS.maxUnitDuration);
  let stagger = reducedMotion ? 0 : clamp(fin(options.stagger, split === 'grapheme' ? 0.035 : 0.09), 0, KINETIC_CAPS.maxStagger);
  const distance = reducedMotion ? 0 : clamp(fin(options.distance, 18), 0, KINETIC_CAPS.maxTranslatePx);
  const maxUnits = Math.max(1, Math.floor(clamp(fin(options.maxUnits, KINETIC_CAPS.maxUnits), 1, KINETIC_CAPS.maxUnits)));
  if (reducedMotion) duration = Math.min(duration, KINETIC_CAPS.reducedMotionDuration);

  let tokens = tokenize(text, split, options.locale);
  let capped = false;
  const animatedTotal = tokens.filter(t => t.animated).length;
  if (animatedTotal > maxUnits) {
    // Merge everything from the maxUnits-th animated token onward into one
    // final unit so no text is dropped and concatenation still round-trips.
    capped = true;
    let seen = 0;
    const cut = tokens.findIndex(t => t.animated && ++seen === maxUnits);
    const head = tokens.slice(0, cut);
    const tail = tokens.slice(cut);
    tokens = [...head, { ...tail[0], text: tail.map(t => t.text).join('') }];
  }
  const animated = tokens.filter(t => t.animated);
  const n = animated.length;

  const endBy = typeof options.endBy === 'number' && Number.isFinite(options.endBy)
    ? Math.max(startTime + KINETIC_CAPS.minUnitDuration, options.endBy) : undefined;
  if (endBy !== undefined && n > 0) {
    const available = endBy - startTime;
    const span = (n - 1) * stagger + duration;
    if (span > available) {
      const f = available / span;
      duration = Math.max(KINETIC_CAPS.minUnitDuration, duration * f);
      stagger = n > 1 ? Math.max(0, Math.min(stagger * f, (available - duration) / (n - 1))) : 0;
      if (duration > available) duration = available;
    }
  }

  const beats: { time: number; strength: number }[] = reducedMotion ? [] : (options.beats ?? [])
    .filter(b => b && Number.isFinite(b.time) && b.time >= 0)
    .map(b => ({ time: b.time, strength: clamp(fin(b.strength, 0.5), 0, 1) }))
    .sort((a, b) => a.time - b.time);
  const snapWindow = clamp(fin(options.beatSnapWindow, 0.18), 0, 1);

  // Schedule in `order` space first, then write back onto reading-order units.
  const starts = new Array<number>(n).fill(startTime);
  const beatOf = new Array<{ time: number; strength: number } | null>(n).fill(null);
  let prevStart = -Infinity;
  for (let order = 0; order < n; order++) {
    let start = startTime + order * stagger;
    if (beats.length && snapWindow > 0) {
      let best: { time: number; strength: number } | null = null;
      for (const beat of beats) {
        if (Math.abs(beat.time - start) <= snapWindow
          && (!best || Math.abs(beat.time - start) < Math.abs(best.time - start))) best = beat;
      }
      if (best) { start = best.time; beatOf[order] = best; }
    }
    if (endBy !== undefined) start = Math.min(start, Math.max(startTime, endBy - duration));
    start = Math.max(start, prevStart, startTime); // monotonic, always
    starts[order] = round6(start);
    prevStart = start;
  }

  let reading = -1;
  const units: KineticUnit[] = tokens.map((t, index) => {
    const order = t.animated ? (options.reverse ? n - 1 - ++reading : ++reading) : -1;
    const start = t.animated ? starts[order] : startTime;
    const beat = t.animated ? beatOf[order] : null;
    return {
      index, text: t.text, kind: t.kind, animated: t.animated, order,
      lineIndex: t.lineIndex, wordIndex: t.wordIndex, graphemeIndex: t.graphemeIndex,
      startOffset: t.startOffset, endOffset: t.startOffset + t.text.length,
      start, end: round6(start + (t.animated ? duration : 0)),
      duration: t.animated ? round6(duration) : 0,
      beatTime: beat ? beat.time : null, beatStrength: beat ? beat.strength : 0,
      fromOpacity: 0, toOpacity: 1,
      fromScale: reducedMotion ? 1 : 0.92, toScale: 1,
      peakScale: reducedMotion ? 1 : round6(Math.min(KINETIC_CAPS.maxPeakScale, 1 + (beat ? beat.strength * 0.06 : 0.02))),
      fromTranslateY: distance, toTranslateY: 0,
    };
  });
  const endTime = n ? Math.max(...units.filter(u => u.animated).map(u => u.end)) : startTime;
  return {
    text, script: detectKineticScript(text), readingDirection: 'ltr', split, units,
    animatedCount: n, startTime, endTime: round6(endTime),
    totalDuration: round6(endTime - startTime), reducedMotion, capped,
  };
}

/** Same text and order, motion removed: one short shared fade, no transform. */
export function toReducedMotionPlan(plan: KineticPlan): KineticPlan {
  const duration = Math.min(KINETIC_CAPS.reducedMotionDuration, Math.max(...plan.units.map(u => u.duration), 0));
  const units = plan.units.map(u => ({
    ...u,
    start: plan.startTime, end: round6(plan.startTime + (u.animated ? duration : 0)),
    duration: u.animated ? round6(duration) : 0,
    beatTime: null, beatStrength: 0,
    fromScale: 1, toScale: 1, peakScale: 1, fromTranslateY: 0, toTranslateY: 0,
  }));
  const endTime = plan.animatedCount ? plan.startTime + duration : plan.startTime;
  return { ...plan, units, endTime: round6(endTime), totalDuration: round6(endTime - plan.startTime), reducedMotion: true };
}

export interface KineticPose { progress: number; opacity: number; scale: number; translateY: number; visible: boolean }

/**
 * Reveal scale trajectory: rise fromScale -> peakScale over the first 65%
 * (sine ease-out, arriving at the peak at rest), then settle
 * peakScale -> toScale over the last 35% on a raised cosine (zero slope at
 * both ends). The old curve eased monotonically up to the peak and then
 * snapped to toScale in the single frame raw reached 1 — a 2-6% shrink
 * teleport at the settle moment, preview and export alike. Endpoints and
 * the peak are exact; scale never exceeds the capped peak.
 */
export function kineticSettleScale(fromScale: number, toScale: number, peakScale: number, raw: number): number {
  const t = clamp(fin(raw, 0), 0, 1);
  const from = fin(fromScale, 1);
  const to = fin(toScale, 1);
  const peak = clamp(Math.max(fin(peakScale, to), from, to), 0, KINETIC_CAPS.maxPeakScale);
  if (t <= 0) return from;
  if (t >= 1) return to;
  const PEAK_AT = 0.65;
  if (t < PEAK_AT) return from + (peak - from) * Math.sin((t / PEAK_AT) * Math.PI / 2);
  const q = (t - PEAK_AT) / (1 - PEAK_AT);
  return peak + (to - peak) * ((1 - Math.cos(q * Math.PI)) / 2);
}

/** Sample one reveal unit. Scale never exceeds the unit's capped peak. */
export function kineticPoseAt(unit: KineticUnit, time: number, easing: KineticEasing = 'easeOutCubic'): KineticPose {
  if (!unit.animated) return { progress: 1, opacity: 1, scale: 1, translateY: 0, visible: true };
  const raw = unit.duration > 0 ? clamp((fin(time, 0) - unit.start) / unit.duration, 0, 1) : (time >= unit.start ? 1 : 0);
  const e = kineticEasing(easing, raw);
  const scale = kineticSettleScale(unit.fromScale, unit.toScale, unit.peakScale, raw);
  return {
    progress: raw,
    opacity: clamp(unit.fromOpacity + (unit.toOpacity - unit.fromOpacity) * clamp(e, 0, 1), 0, 1),
    scale: round6(scale),
    translateY: round6(unit.fromTranslateY + (unit.toTranslateY - unit.fromTranslateY) * clamp(e, 0, 1)),
    visible: raw > 0,
  };
}

/* ------------------------------------------------------------------ lines */

export interface KineticLine {
  index: number;
  text: string;
  /** Reading order: top-to-bottom (all supported scripts are LTR). */
  readingOrder: number;
  start: number;
  end: number;
  wordCount: number;
  graphemeCount: number;
  animated: boolean;
}

export interface KineticLinePlan {
  text: string;
  script: KineticScript;
  readingDirection: 'ltr';
  lines: KineticLine[];
  /** Word units scheduled inside their line, in reading order. */
  units: KineticUnit[];
  startTime: number;
  endTime: number;
  reducedMotion: boolean;
}

export interface KineticLineOptions extends Omit<KineticRevealOptions, 'split' | 'stagger' | 'reverse'> {
  lineStagger?: number;
  wordStagger?: number;
}

/** Line-by-line reveal: line starts monotonic, words stagger within a line. */
export function planLineReveal(text: string, options: KineticLineOptions = {}): KineticLinePlan {
  const reducedMotion = options.reducedMotion === true;
  const startTime = Math.max(0, fin(options.startTime, 0));
  const lineStagger = reducedMotion ? 0 : clamp(fin(options.lineStagger, 0.35), 0, 2);
  const wordStagger = reducedMotion ? 0 : clamp(fin(options.wordStagger, 0.06), 0, KINETIC_CAPS.maxStagger);
  const wordPlan = planKineticReveal(text, { ...options, split: 'word', stagger: 0, beats: undefined });
  const spans = lineSpans(text);
  // Snap line starts (not words) to beats, then enforce monotonic order.
  const beats = reducedMotion ? [] : (options.beats ?? [])
    .filter(b => b && Number.isFinite(b.time) && b.time >= 0).map(b => b.time).sort((a, b) => a - b);
  const snapWindow = clamp(fin(options.beatSnapWindow, 0.18), 0, 1);
  let prevLineStart = -Infinity;
  const lines: KineticLine[] = spans.map((span, index) => {
    const words = span.text.match(/\S+/gu) ?? [];
    let start = startTime + index * lineStagger;
    const beat = beats.filter(t => Math.abs(t - start) <= snapWindow)
      .sort((a, b) => Math.abs(a - start) - Math.abs(b - start))[0];
    if (beat !== undefined) start = beat;
    start = round6(Math.max(start, prevLineStart, startTime));
    prevLineStart = start;
    const spanDur = words.length ? (words.length - 1) * wordStagger + (wordPlan.units.find(u => u.animated)?.duration ?? 0) : 0;
    return {
      index, text: span.text, readingOrder: index, start,
      end: round6(start + spanDur), wordCount: words.length,
      graphemeCount: segmentGraphemes(span.text.replace(/\s+/gu, ''), options.locale).length,
      animated: words.length > 0,
    };
  });
  const perLineSeen = new Map<number, number>();
  const units = wordPlan.units.map(u => {
    if (!u.animated) return { ...u, start: lines[u.lineIndex]?.start ?? startTime, end: lines[u.lineIndex]?.start ?? startTime };
    const within = perLineSeen.get(u.lineIndex) ?? 0;
    perLineSeen.set(u.lineIndex, within + 1);
    const start = round6((lines[u.lineIndex]?.start ?? startTime) + within * wordStagger);
    return { ...u, start, end: round6(start + u.duration) };
  });
  const endTime = lines.length ? Math.max(...lines.map(l => l.end), startTime) : startTime;
  return { text, script: detectKineticScript(text), readingDirection: 'ltr', lines, units, startTime, endTime: round6(endTime), reducedMotion };
}

/* --------------------------------------------------------------- emphasis */

export interface KineticEmphasisOptions {
  /** Word indices to emphasise. */
  indices?: readonly number[];
  /** Words to emphasise (case-insensitive, surrounding punctuation ignored). */
  keywords?: readonly string[];
  /** Per-word strength 0..1 by word index; default 0.7. */
  strengths?: Readonly<Record<number, number>>;
  baseWeight?: number;
  /** Requested ceiling; hard-capped at KINETIC_CAPS.maxEmphasisScale. */
  maxScale?: number;
  /** Hard cap on emphasised words; default floor(40% of words), at least 1. */
  maxEmphasized?: number;
  reducedMotion?: boolean;
}

export interface KineticEmphasisWord {
  index: number;
  text: string;
  startOffset: number;
  endOffset: number;
  emphasized: boolean;
  strength: number;
  scale: number;
  weight: number;
}

export interface KineticEmphasisPlan {
  words: KineticEmphasisWord[];
  emphasizedIndices: number[];
  /** Requested emphasis dropped by the count cap, earliest-kept ordering. */
  droppedIndices: number[];
  capped: boolean;
  /** Reserve this scale for every word so emphasis causes no layout shift. */
  reserveScale: number;
  maxScale: number;
  reducedMotion: boolean;
}

const stripPunct = (w: string) => w.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '').toLowerCase();

/** Capped emphasis: scale <= 1.35, weight <= 900, count capped by ratio. */
export function planEmphasis(text: string, options: KineticEmphasisOptions = {}): KineticEmphasisPlan {
  const reducedMotion = options.reducedMotion === true;
  const baseWeight = clamp(Math.round(fin(options.baseWeight, 400) / 100) * 100, KINETIC_CAPS.minFontWeight, KINETIC_CAPS.maxFontWeight);
  const maxScale = clamp(fin(options.maxScale, KINETIC_CAPS.maxEmphasisScale), 1, KINETIC_CAPS.maxEmphasisScale);
  const raw: { text: string; startOffset: number }[] = [];
  for (const m of text.matchAll(/\S+/gu)) raw.push({ text: m[0], startOffset: m.index });
  const keywords = new Set((options.keywords ?? []).map(k => stripPunct(k)).filter(Boolean));
  const requested = new Set<number>();
  for (const i of options.indices ?? []) if (Number.isInteger(i) && i >= 0 && i < raw.length) requested.add(i);
  raw.forEach((w, i) => { if (keywords.has(stripPunct(w.text))) requested.add(i); });

  const strengthOf = (i: number) => clamp(fin(options.strengths?.[i], 0.7), 0, 1);
  const cap = Math.max(0, Math.floor(clamp(
    fin(options.maxEmphasized, Math.max(1, Math.floor(raw.length * KINETIC_CAPS.maxEmphasisRatio))),
    0, raw.length)));
  // Keep the strongest, ties broken by earliest position: deterministic.
  const ranked = [...requested].sort((a, b) => strengthOf(b) - strengthOf(a) || a - b);
  const kept = new Set(ranked.slice(0, cap));
  const droppedIndices = ranked.slice(cap).sort((a, b) => a - b);

  const words: KineticEmphasisWord[] = raw.map((w, index) => {
    const emphasized = kept.has(index);
    const strength = emphasized ? strengthOf(index) : 0;
    return {
      index, text: w.text, startOffset: w.startOffset, endOffset: w.startOffset + w.text.length,
      emphasized, strength,
      scale: emphasized && !reducedMotion ? round6(1 + strength * (maxScale - 1)) : 1,
      weight: emphasized
        ? clamp(Math.round((baseWeight + strength * (KINETIC_CAPS.maxFontWeight - baseWeight)) / 100) * 100,
          KINETIC_CAPS.minFontWeight, KINETIC_CAPS.maxFontWeight)
        : baseWeight,
    };
  });
  return {
    words,
    emphasizedIndices: [...kept].sort((a, b) => a - b),
    droppedIndices,
    capped: droppedIndices.length > 0,
    reserveScale: words.reduce((m, w) => Math.max(m, w.scale), 1),
    maxScale, reducedMotion,
  };
}

/* ---------------------------------------------------------------- counter */

const DIGITS: Record<KineticDigitScript, string> = {
  latin: '0123456789',
  bengali: '০১২৩৪৫৬৭৮৯',
  devanagari: '०१२३४५६७८९',
};
const digitValue = (ch: string): number => {
  for (const script of Object.keys(DIGITS) as KineticDigitScript[]) {
    const i = DIGITS[script].indexOf(ch);
    if (i >= 0) return i;
  }
  return -1;
};
const digitScriptOf = (token: string): KineticDigitScript => {
  for (const ch of token) {
    if (DIGITS.bengali.includes(ch)) return 'bengali';
    if (DIGITS.devanagari.includes(ch)) return 'devanagari';
    if (DIGITS.latin.includes(ch)) return 'latin';
  }
  return 'latin';
};
const toLatinDigits = (s: string) => [...s].map(ch => {
  const v = digitValue(ch);
  return v >= 0 ? String(v) : ch;
}).join('');
const fromLatinDigits = (s: string, script: KineticDigitScript) =>
  script === 'latin' ? s : [...s].map(ch => (ch >= '0' && ch <= '9' ? DIGITS[script][Number(ch)] : ch)).join('');

export type KineticGrouping = 'none' | 'western' | 'indian';

export interface KineticNumber {
  /** Exact matched token, e.g. "১,০০,০০০" or "-42.5". */
  token: string;
  value: number;
  startOffset: number;
  endOffset: number;
  digitScript: KineticDigitScript;
  decimals: number;
  grouping: KineticGrouping;
  /** Integer digit count without commas. */
  integerWidth: number;
  /** Width to zero-pad to: full width only for grouped or leading-zero
   *  numbers (1,000 / 007); a plain 42 counts up from 0, not 00. */
  padWidth: number;
}

const NUMBER_RE = /[+\-−]?[0-9০-৯०-९][0-9০-৯०-९,]*(?:\.[0-9০-৯०-९]+)?/gu;

function groupingOf(intPartLatin: string): KineticGrouping {
  if (!intPartLatin.includes(',')) return 'none';
  // Indian (lakh/crore): last group 3, earlier groups 2. 1,00,000 / ১,০০,০০০.
  if (/^\d{1,2}(,\d{2})+,\d{3}$/.test(intPartLatin)) return 'indian';
  return 'western';
}

function applyGrouping(intDigits: string, grouping: KineticGrouping): string {
  if (grouping === 'none' || intDigits.length <= 3) return intDigits;
  if (grouping === 'western') return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const head = intDigits.slice(0, -3);
  return `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${intDigits.slice(-3)}`;
}

/** Every number in the text, Latin / Bengali / Devanagari digits alike. */
export function findKineticNumbers(text: string): KineticNumber[] {
  const out: KineticNumber[] = [];
  for (const m of text.matchAll(NUMBER_RE)) {
    let token = m[0];
    // A sign only counts when it is not glued to a preceding word/number
    // (so "2020-2025" is two numbers, "well-known 5" keeps 5 unsigned).
    const before = m.index > 0 ? text[m.index - 1] : '';
    let signStripped = 0;
    if (/^[+\-−]/.test(token) && /[\p{L}\p{N}]/u.test(before)) { token = token.slice(1); signStripped = 1; }
    token = token.replace(/,+$/, '');
    if (!token || !/[0-9০-৯०-९]/u.test(token)) continue;
    const startOffset = m.index + signStripped;
    const latin = toLatinDigits(token).replace('−', '-');
    const value = Number(latin.replace(/,/g, ''));
    if (!Number.isFinite(value)) continue;
    const [intPart = '', fracPart = ''] = latin.replace(/^[+-]/, '').split('.');
    out.push({
      token, value,
      startOffset, endOffset: startOffset + token.length,
      digitScript: digitScriptOf(token),
      decimals: fracPart.length,
      grouping: groupingOf(intPart),
      integerWidth: intPart.replace(/,/g, '').length,
      padWidth: groupingOf(intPart) !== 'none' || /^0\d/.test(intPart.replace(/,/g, ''))
        ? intPart.replace(/,/g, '').length : 1,
    });
  }
  return out;
}

export interface KineticCounterOptions {
  /** Which number in the text to animate (default first). */
  occurrence?: number;
  fromValue?: number;
  /** Override the target; default is the number as written. */
  toValue?: number;
  startTime?: number;
  duration?: number;
  easing?: KineticEasing;
  reducedMotion?: boolean;
}

export interface KineticCounterPlan {
  found: boolean;
  text: string;
  number: KineticNumber | null;
  prefix: string;
  suffix: string;
  fromValue: number;
  toValue: number;
  startTime: number;
  duration: number;
  endTime: number;
  easing: KineticEasing;
  reducedMotion: boolean;
}

/**
 * Counter plan preserving the written format: digit script, grouping
 * (western or Indian), decimal places, leading-zero width, sign, and the
 * surrounding prefix/suffix (%, units, words) all survive animation.
 */
export function planCounter(text: string, options: KineticCounterOptions = {}): KineticCounterPlan {
  const numbers = findKineticNumbers(text);
  const occurrence = clamp(Math.floor(fin(options.occurrence, 0)), 0, Math.max(0, numbers.length - 1));
  const number = numbers[occurrence] ?? null;
  const startTime = Math.max(0, fin(options.startTime, 0));
  const reducedMotion = options.reducedMotion === true;
  const duration = reducedMotion ? 0
    : clamp(fin(options.duration, 1.2), KINETIC_CAPS.minUnitDuration, 10);
  return {
    found: number !== null,
    text,
    number,
    prefix: number ? text.slice(0, number.startOffset) : text,
    suffix: number ? text.slice(number.endOffset) : '',
    fromValue: fin(options.fromValue, 0),
    toValue: number ? fin(options.toValue, number.value) : 0,
    startTime, duration, endTime: round6(startTime + duration),
    easing: options.easing ?? 'easeOutCubic',
    reducedMotion,
  };
}

function formatCounterValue(plan: KineticCounterPlan, value: number): string {
  const n = plan.number!;
  const signChar = n.token.startsWith('−') ? '−' : '-';
  const fixed = Math.abs(value).toFixed(n.decimals);
  const [intRaw = '0', fracRaw = ''] = fixed.split('.');
  const intPadded = intRaw.padStart(n.padWidth, '0');
  const grouped = applyGrouping(intPadded, n.grouping);
  const body = n.decimals > 0 ? `${grouped}.${fracRaw.padEnd(n.decimals, '0')}` : grouped;
  const sign = value < 0 ? signChar : n.token.startsWith('+') ? '+' : '';
  return plan.prefix + sign + fromLatinDigits(body, n.digitScript) + plan.suffix;
}

export function counterValueAt(plan: KineticCounterPlan, time: number): number {
  if (!plan.found) return 0;
  if (plan.reducedMotion || plan.duration <= 0) return time >= plan.startTime ? plan.toValue : plan.fromValue;
  const p = clamp((fin(time, 0) - plan.startTime) / plan.duration, 0, 1);
  // Clamp eased progress so an overshooting easing never passes the target.
  const e = clamp(kineticEasing(plan.easing, p), 0, 1);
  return plan.fromValue + (plan.toValue - plan.fromValue) * e;
}

/**
 * Rendered counter text at a time. Endpoints are exact: at/after the end
 * the original text returns verbatim (unless toValue was overridden);
 * reduced motion shows the final value from the start, no counting.
 */
export function counterTextAt(plan: KineticCounterPlan, time: number): string {
  if (!plan.found) return plan.text;
  const t = fin(time, 0);
  const overridden = plan.number !== null && plan.toValue !== plan.number.value;
  if (plan.reducedMotion) return t >= plan.startTime
    ? (overridden ? formatCounterValue(plan, plan.toValue) : plan.text)
    : formatCounterValue(plan, plan.fromValue);
  if (t >= plan.endTime) return overridden ? formatCounterValue(plan, plan.toValue) : plan.text;
  if (t <= plan.startTime) return formatCounterValue(plan, plan.fromValue);
  return formatCounterValue(plan, counterValueAt(plan, t));
}

/* ------------------------------------------------------------------- exit */

export type KineticExitOrder = 'forward' | 'reverse' | 'center-out' | 'edges-in';

export interface KineticExitOptions {
  /** Default: reveal end + hold. Clamped to reveal end unless allowOverlap. */
  exitStart?: number;
  hold?: number;
  duration?: number;
  stagger?: number;
  order?: KineticExitOrder;
  distance?: number;
  allowOverlap?: boolean;
  reducedMotion?: boolean;
}

export interface KineticExitUnit {
  index: number;
  text: string;
  /** Exit scheduling rank; exit starts are non-decreasing in this order. */
  rank: number;
  exitStart: number;
  exitEnd: number;
  duration: number;
  fromOpacity: number;
  toOpacity: number;
  fromScale: number;
  toScale: number;
  fromTranslateY: number;
  toTranslateY: number;
}

export interface KineticExitPlan {
  units: KineticExitUnit[];
  startTime: number;
  endTime: number;
  order: KineticExitOrder;
  reducedMotion: boolean;
}

/** Exit choreography for a reveal plan (or raw text, word-split). */
export function planKineticExit(source: KineticPlan | string, options: KineticExitOptions = {}): KineticExitPlan {
  const plan = typeof source === 'string' ? planKineticReveal(source) : source;
  const reducedMotion = options.reducedMotion ?? plan.reducedMotion;
  const order = options.order ?? 'forward';
  let duration = clamp(fin(options.duration, 0.35), KINETIC_CAPS.minUnitDuration, KINETIC_CAPS.maxUnitDuration);
  if (reducedMotion) duration = Math.min(duration, KINETIC_CAPS.reducedMotionDuration);
  const stagger = reducedMotion ? 0 : clamp(fin(options.stagger, 0.04), 0, KINETIC_CAPS.maxStagger);
  const distance = reducedMotion ? 0 : clamp(fin(options.distance, 14), 0, KINETIC_CAPS.maxTranslatePx);
  const hold = clamp(fin(options.hold, 0.4), 0, 10);
  let startTime = Math.max(0, fin(options.exitStart, plan.endTime + hold));
  if (!options.allowOverlap) startTime = Math.max(startTime, plan.endTime);

  const animated = plan.units.filter(u => u.animated);
  const centre = (animated.length - 1) / 2;
  const ranked = animated.map((u, i) => ({ u, i })).sort((a, b) => {
    if (order === 'reverse') return b.i - a.i;
    if (order === 'center-out') return Math.abs(a.i - centre) - Math.abs(b.i - centre) || a.i - b.i;
    if (order === 'edges-in') return Math.abs(b.i - centre) - Math.abs(a.i - centre) || a.i - b.i;
    return a.i - b.i;
  });
  const rankOf = new Map(ranked.map((r, rank) => [r.u.index, rank]));
  const units: KineticExitUnit[] = animated.map(u => {
    const rank = rankOf.get(u.index) ?? 0;
    const exitStart = round6(startTime + rank * stagger);
    return {
      index: u.index, text: u.text, rank,
      exitStart, exitEnd: round6(exitStart + duration), duration: round6(duration),
      fromOpacity: 1, toOpacity: 0,
      fromScale: 1, toScale: reducedMotion ? 1 : 0.96,
      fromTranslateY: 0, toTranslateY: -distance,
    };
  });
  const endTime = units.length ? Math.max(...units.map(u => u.exitEnd)) : startTime;
  return { units, startTime: round6(startTime), endTime: round6(endTime), order, reducedMotion };
}

export function kineticExitPoseAt(unit: KineticExitUnit, time: number, easing: KineticEasing = 'easeInOutCubic'): KineticPose {
  const raw = unit.duration > 0 ? clamp((fin(time, 0) - unit.exitStart) / unit.duration, 0, 1) : (time >= unit.exitStart ? 1 : 0);
  const e = clamp(kineticEasing(easing, raw), 0, 1);
  return {
    progress: raw,
    opacity: clamp(unit.fromOpacity + (unit.toOpacity - unit.fromOpacity) * e, 0, 1),
    scale: round6(unit.fromScale + (unit.toScale - unit.fromScale) * e),
    translateY: round6(unit.fromTranslateY + (unit.toTranslateY - unit.fromTranslateY) * e),
    visible: raw < 1,
  };
}
