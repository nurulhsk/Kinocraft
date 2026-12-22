/**
 * Documentary structure intelligence.
 *
 * Pure and deterministic: no I/O, no randomness, no clock, no external
 * model. It decides *structure* only — chapters, lower-thirds, document /
 * archival treatment, timeline order, quote cards and source lines.
 *
 * HARD RULE — never invent facts, sources or dates:
 *  - A chapter title is shown only when a heading / topic label was
 *    literally supplied; otherwise the chapter is numbered, not named.
 *  - A lower-third name or role is shown only when that exact text is
 *    literally present in the segment (supplied fields are verified
 *    against the text, extracted fields come from explicit appositive
 *    patterns). A role is never inferred from what someone does.
 *  - A timeline entry is dated only by a date literally given for it.
 *    Undated and ambiguous entries are returned separately, never
 *    assigned a guessed date. Relative dates ("three years later") are
 *    not resolved.
 *  - A quote card shows only text that is actually quoted (or a supplied
 *    quote verified verbatim in the text). Indirect speech never becomes
 *    a quote. Attribution is literal or absent.
 *  - A source line is composed only from supplied / literally stated
 *    parts. Placeholder text is rejected. Sources are user-entered and
 *    are never claimed to be verified.
 *  - Paper / highlight / pacing are presentation decisions; they assert
 *    nothing about a document's age, authenticity or contents beyond
 *    what was supplied.
 */

// ------------------------------------------------------------- utilities --

/** Normalise Bengali (০-৯) and Devanagari (०-९) digits to ASCII. */
export function normalizeStructureDigits(text: string): string {
  return text.replace(/[০-৯०-९]/g, (ch) => {
    const code = ch.codePointAt(0) ?? 48;
    const base = code >= 0x09e6 && code <= 0x09ef ? 0x09e6 : 0x0966;
    return String(code - base);
  });
}

const clean = (v: unknown): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';

/** Case/quote/whitespace-insensitive form used only for literal matching. */
function fold(text: string): string {
  return clean(text)
    .replace(/[“”«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .toLowerCase();
}

const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && /[\p{L}\p{N}]/u.test(ch);

/**
 * True when `phrase` occurs literally in `text` (case, curly quotes and
 * whitespace may differ) as a whole phrase, not inside a larger word.
 */
export function literallyPresent(text: string, phrase: string): boolean {
  const hay = fold(text);
  const needle = fold(phrase);
  if (!needle) return false;
  let from = 0;
  for (;;) {
    const at = hay.indexOf(needle, from);
    if (at < 0) return false;
    if (!isWordChar(hay[at - 1]) && !isWordChar(hay[at + needle.length])) return true;
    from = at + 1;
  }
}

const clamp = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
const round2 = (v: number): number => Math.round(v * 100) / 100;

// ------------------------------------------------------------ reading time --

export interface ReadingTimeOptions {
  /** Characters per second for on-screen reading. Default 15, clamped 8–25. */
  charsPerSecond?: number;
  /** Words per second. Default 2.6 (~156 wpm), clamped 1.2–4.5. */
  wordsPerSecond?: number;
  /** Floor for any non-empty text, seconds. Default 1.2. */
  minSec?: number;
}

/**
 * Seconds a viewer needs to read `text` on screen. Uses whichever of the
 * character / word rates is slower, so scripts without space-separated
 * words and long-word text are both paced safely. Empty text needs 0.
 */
export function estimateReadingSec(text: string, options: ReadingTimeOptions = {}): number {
  const t = clean(text);
  if (!t) return 0;
  const cps = clamp(options.charsPerSecond ?? 15, 8, 25);
  const wps = clamp(options.wordsPerSecond ?? 2.6, 1.2, 4.5);
  const chars = Array.from(t).length;
  const words = t.split(/\s+/).filter(Boolean).length;
  return round2(Math.max(clamp(options.minSec ?? 1.2, 0, 10), chars / cps, words / wps));
}

// -------------------------------------------------------- chapter detection --

export interface DocumentarySegment {
  id?: string;
  text: string;
  /** Explicit heading literally supplied for this segment, if any. */
  heading?: string;
  /** Caller-supplied topic label for this segment, if any. */
  topic?: string;
  startSec?: number;
  endSec?: number;
}

export type ChapterBoundaryReason =
  | 'start'
  | 'explicit-heading'
  | 'topic-label-shift'
  | 'topic-shift'
  | 'transition-marker'
  | 'topic-shift+transition';

export interface DocumentaryChapter {
  /** 1-based chapter number. */
  index: number;
  /** Structural label, e.g. "Chapter 2". Never a claimed title. */
  label: string;
  /** Literal heading / topic label, or null — titles are never invented. */
  title: string | null;
  titleSource: 'explicit-heading' | 'topic-label' | 'none';
  startSegmentIndex: number;
  /** Exclusive. */
  endSegmentIndex: number;
  segmentIds: (string | null)[];
  boundaryReason: ChapterBoundaryReason;
  /** 0–1 dissimilarity from the previous chapter; null for chapter 1. */
  shiftScore: number | null;
  /** Most frequent literal content words of the chapter (ties: A–Z). */
  keywords: string[];
  startSec: number | null;
  endSec: number | null;
}

export interface ChapterOptions {
  /** Jaccard similarity at/below which a segment counts as shifted. Default 0.08. */
  shiftSimilarityThreshold?: number;
  /** Minimum segments before a topic shift may open a chapter. Default 2. */
  minSegmentsPerChapter?: number;
  /** Use a supplied topic label as the chapter title. Default true. */
  useTopicAsTitle?: boolean;
  maxKeywords?: number;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'were', 'was', 'are',
  'had', 'has', 'have', 'been', 'into', 'over', 'after', 'before', 'their',
  'they', 'them', 'then', 'than', 'but', 'not', 'who', 'what', 'when',
  'where', 'which', 'while', 'about', 'there', 'these', 'those', 'would',
  'could', 'should', 'also', 'more', 'most', 'other', 'some', 'such', 'only',
  'very', 'just', 'like', 'because', 'through', 'between', 'under', 'again',
  'once', 'here', 'its', 'it', 'in', 'on', 'of', 'to', 'a', 'an', 'is', 'as',
  'at', 'by', 'or', 'if', 'so', 'we', 'he', 'she', 'you', 'his', 'her',
  'এবং', 'কিন্তু', 'তখন', 'যখন', 'যেখানে', 'সেখানে', 'একটি', 'হয়', 'ছিল', 'থেকে',
  'জন্য', 'সঙ্গে', 'পরে', 'আগে', 'এই', 'সেই', 'তার', 'তারা', 'করে', 'হয়ে',
  'और', 'लेकिन', 'तब', 'जब', 'जहाँ', 'वहाँ', 'एक', 'है', 'था', 'थी', 'से',
  'के', 'की', 'का', 'में', 'पर', 'लिए', 'साथ', 'बाद', 'पहले', 'यह', 'वह',
]);

function contentTokens(text: string): string[] {
  const raw = fold(normalizeStructureDigits(text)).match(/[\p{L}\p{N}]+/gu) ?? [];
  return raw.filter((tok) => {
    if (STOPWORDS.has(tok) || /^\d+$/.test(tok)) return false;
    const len = Array.from(tok).length;
    // Latin words need 3+ letters; other scripts carry more per character.
    return /^[\x00-\x7f]+$/.test(tok) ? len >= 3 : len >= 2;
  });
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared++;
  return shared / (a.size + b.size - shared);
}

const TRANSITION_MARKERS = [
  'meanwhile', 'elsewhere', 'turning to', 'in contrast', 'on the other hand',
  'years later', 'decades later', 'the following year', 'back in',
  'finally', 'next,', 'now consider', 'shift to',
  'এরপর', 'অন্যদিকে', 'বছর পরে', 'শেষে', 'এবার',
  'इसके बाद', 'दूसरी ओर', 'साल बाद', 'अंत में', 'अब',
];

function startsWithTransition(text: string): boolean {
  const head = fold(text).slice(0, 60);
  return TRANSITION_MARKERS.some((m) => head.startsWith(m));
}

/** Heading literally written at the start of a segment, if any. */
export function explicitHeading(segment: DocumentarySegment): string | null {
  const supplied = clean(segment.heading ?? '');
  if (supplied) return supplied;
  const firstLine = (segment.text ?? '').split(/\r?\n/)[0]?.trim() ?? '';
  const md = firstLine.match(/^#{1,3}\s+(.+)$/);
  if (md) return clean(md[1]);
  const numbered = firstLine.match(
    /^(?:chapter|part|section|অধ্যায়|अध्याय|भाग)\s+[\p{L}\p{N}]+(?:\s*[:.\-–—]\s*(.+))?$/iu,
  );
  if (numbered) return clean(numbered[1] ?? firstLine);
  return null;
}

/**
 * Group segments into chapters. A new chapter opens on an explicit
 * heading, a changed supplied topic label, or a confirmed topic shift
 * (low lexical overlap with the running chapter, confirmed by the next
 * segment so a one-segment aside does not split a chapter). Transition
 * markers strengthen a shift but never open a chapter on their own.
 */
export function detectChapters(
  segments: readonly DocumentarySegment[],
  options: ChapterOptions = {},
): DocumentaryChapter[] {
  const usable = segments.filter((s) => clean(s.text) || clean(s.heading ?? ''));
  if (!usable.length) return [];
  const threshold = clamp(options.shiftSimilarityThreshold ?? 0.08, 0, 0.9);
  const minSegs = Math.max(1, Math.round(options.minSegmentsPerChapter ?? 2));

  interface Draft {
    start: number; reason: ChapterBoundaryReason; shift: number | null;
    title: string | null; titleSource: DocumentaryChapter['titleSource'];
  }
  const drafts: Draft[] = [];
  let chapterTokens = new Set(contentTokens(usable[0].text));
  let prevTopic = clean(usable[0].topic ?? '');

  const openDraft = (i: number, reason: ChapterBoundaryReason, shift: number | null): void => {
    const heading = explicitHeading(usable[i]);
    const topic = clean(usable[i].topic ?? '');
    const useTopic = options.useTopicAsTitle !== false && topic !== '';
    drafts.push({
      start: i, reason, shift,
      title: heading ?? (useTopic ? topic : null),
      titleSource: heading ? 'explicit-heading' : useTopic ? 'topic-label' : 'none',
    });
    chapterTokens = new Set(contentTokens(usable[i].text));
  };
  openDraft(0, explicitHeading(usable[0]) ? 'explicit-heading' : 'start', null);

  for (let i = 1; i < usable.length; i++) {
    const seg = usable[i];
    const topic = clean(seg.topic ?? '');
    const sinceStart = i - drafts[drafts.length - 1].start;
    const segTokens = new Set(contentTokens(seg.text));
    const similarity = jaccard(segTokens, chapterTokens);
    const shift = round2(1 - similarity);

    if (explicitHeading(seg)) {
      openDraft(i, 'explicit-heading', shift);
    } else if (topic && prevTopic && fold(topic) !== fold(prevTopic) && sinceStart >= 1) {
      openDraft(i, 'topic-label-shift', shift);
    } else if (
      sinceStart >= minSegs &&
      segTokens.size >= 4 &&
      similarity <= threshold
    ) {
      // Confirm with the next segment: a lone aside that immediately
      // returns to the chapter topic is not a new chapter.
      const next = usable[i + 1];
      const confirmed = !next
        || jaccard(new Set(contentTokens(next.text)), chapterTokens) <= threshold
        || jaccard(new Set(contentTokens(next.text)), segTokens) >= 0.1;
      if (confirmed) {
        openDraft(i, startsWithTransition(seg.text) ? 'topic-shift+transition' : 'topic-shift', shift);
      } else {
        for (const t of segTokens) chapterTokens.add(t);
      }
    } else {
      for (const t of segTokens) chapterTokens.add(t);
    }
    if (topic) prevTopic = topic;
  }

  return drafts.map((draft, ci) => {
    const end = ci + 1 < drafts.length ? drafts[ci + 1].start : usable.length;
    const slice = usable.slice(draft.start, end);
    const freq = new Map<string, number>();
    for (const s of slice) for (const t of contentTokens(s.text)) {
      freq.set(t, (freq.get(t) ?? 0) + 1);
    }
    const keywords = [...freq.entries()]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, Math.max(0, Math.round(options.maxKeywords ?? 5)))
      .map(([t]) => t);
    const starts = slice.map((s) => s.startSec).filter((v): v is number => Number.isFinite(v));
    const ends = slice.map((s) => s.endSec).filter((v): v is number => Number.isFinite(v));
    return {
      index: ci + 1,
      label: `Chapter ${ci + 1}`,
      title: draft.title,
      titleSource: draft.titleSource,
      startSegmentIndex: draft.start,
      endSegmentIndex: end,
      segmentIds: slice.map((s) => s.id ?? null),
      boundaryReason: draft.reason,
      shiftScore: draft.shift,
      keywords,
      startSec: starts.length ? Math.min(...starts) : null,
      endSec: ends.length ? Math.max(...ends) : null,
    };
  });
}

// --------------------------------------------------------------- lower-third --

export interface LowerThirdInput {
  text: string;
  /** Supplied name; shown only if literally present in `text`. */
  name?: string;
  /** Supplied role; shown only if literally present in `text`. */
  role?: string;
  /** Names already introduced earlier (repeat lower-thirds are suppressed). */
  seenNames?: readonly string[];
  startSec?: number;
  lastShownAtSec?: number;
  /** Allow re-showing after this gap, seconds. Default: never repeat. */
  repeatAfterSec?: number;
}

export interface LowerThirdDecision {
  show: boolean;
  name: string | null;
  /** Literal role text, or null — never inferred. */
  role: string | null;
  source: 'supplied' | 'extracted' | 'none';
  reason:
    | 'literal-name-and-role' | 'literal-name-only' | 'name-not-literal'
    | 'role-not-literal' | 'no-literal-name' | 'already-introduced';
  /** Supplied fields dropped because they were not literally present. */
  rejected: ('name' | 'role')[];
  holdSec: number;
}

const NAME_TOKEN = String.raw`(?:\p{Lu}[\p{L}'’.-]*|de|del|van|von|bin|ibn|al-[\p{L}]+)`;
const NAME_RE = new RegExp(String.raw`${NAME_TOKEN}(?:\s+${NAME_TOKEN}){0,3}`, 'u');
const NOT_A_NAME = new Set([
  'meanwhile', 'elsewhere', 'finally', 'however', 'then', 'next', 'now',
  'the', 'this', 'that', 'there', 'when', 'after', 'before', 'but', 'and',
  'in', 'on', 'at', 'for', 'chapter', 'part', 'he', 'she', 'they', 'we', 'it', 'i',
]);
const ROLE_STOP_START = /^(who|which|that|and|but|then|when|where|while|as|so|the day|a day)\b/i;

function plausibleName(name: string): boolean {
  const first = fold(name).split(' ')[0];
  return name.length >= 2 && !NOT_A_NAME.has(first)
    && name.split(/\s+/).some((t) => /^\p{Lu}/u.test(t));
}

function plausibleRole(role: string): boolean {
  const words = role.split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > 8 || role.length > 70) return false;
  if (ROLE_STOP_START.test(role)) return false;
  // A lone capitalised word after a comma is another name/place, not a role.
  if (words.length === 1 && /^\p{Lu}/u.test(words[0])) return false;
  return /[\p{Ll}]/u.test(role);
}

/** Explicit "Name, role," / "Name (role)" / "Name — role —" in the text. */
export function extractLowerThird(text: string): { name: string; role: string } | null {
  const t = clean(text);
  const patterns = [
    new RegExp(String.raw`(${NAME_RE.source})\s*\(([^)]{2,70})\)`, 'u'),
    new RegExp(String.raw`(${NAME_RE.source})\s*,\s*([^,.;:]{2,70}?)\s*(?:,|—|–|-)`, 'u'),
    new RegExp(String.raw`(${NAME_RE.source})\s*[—–]\s*([^,.;:—–]{2,70}?)\s*(?:[—–]|,|\.)`, 'u'),
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (!m) continue;
    const name = clean(m[1]).replace(/[.,;:]+$/, '');
    const role = clean(m[2]);
    if (plausibleName(name) && plausibleRole(role) && literallyPresent(t, name)
      && literallyPresent(t, role)) {
      return { name, role };
    }
  }
  return null;
}

/**
 * Decide a lower-third. Supplied name/role are verified literally against
 * the segment text; anything not literally present is dropped, never
 * repaired or inferred. Without a supplied name, only an explicit
 * appositive pattern in the text can produce one.
 */
export function decideLowerThird(input: LowerThirdInput): LowerThirdDecision {
  const text = input.text ?? '';
  const rejected: ('name' | 'role')[] = [];
  let name: string | null = null;
  let role: string | null = null;
  let source: LowerThirdDecision['source'] = 'none';

  const suppliedName = clean(input.name ?? '');
  const suppliedRole = clean(input.role ?? '');
  if (suppliedName) {
    if (literallyPresent(text, suppliedName)) { name = suppliedName; source = 'supplied'; }
    else rejected.push('name');
  }
  if (suppliedRole) {
    if (literallyPresent(text, suppliedRole)) role = suppliedRole;
    else rejected.push('role');
  }
  if (!name && !suppliedName) {
    const extracted = extractLowerThird(text);
    if (extracted) {
      name = extracted.name;
      if (!role && !suppliedRole) role = extracted.role;
      source = 'extracted';
    }
  }

  const finish = (
    show: boolean, reason: LowerThirdDecision['reason'],
  ): LowerThirdDecision => ({
    show,
    name: show ? name : null,
    role: show ? role : null,
    source: show ? source : 'none',
    reason,
    rejected,
    holdSec: show && name
      ? round2(clamp(estimateReadingSec(role ? `${name} ${role}` : name) + 1.2, 2.5, 6))
      : 0,
  });

  if (!name) {
    return finish(false, rejected.includes('name') ? 'name-not-literal' : 'no-literal-name');
  }
  const seen = (input.seenNames ?? []).some((n) => fold(n) === fold(name as string));
  if (seen) {
    const gapOk = input.repeatAfterSec !== undefined
      && Number.isFinite(input.startSec) && Number.isFinite(input.lastShownAtSec)
      && (input.startSec as number) - (input.lastShownAtSec as number) >= input.repeatAfterSec;
    if (!gapOk) return finish(false, 'already-introduced');
  }
  if (rejected.includes('role')) return finish(true, 'role-not-literal');
  return finish(true, role ? 'literal-name-and-role' : 'literal-name-only');
}

// ------------------------------------------------- document / archival -----

export type DocumentKind =
  | 'document' | 'archival' | 'newspaper' | 'letter' | 'report' | 'record' | 'unknown';
export type PaperTreatment = 'clean-paper' | 'aged-paper' | 'newsprint' | 'none';

export interface DocumentTreatmentInput {
  /** Narration / segment text the treatment would accompany. */
  text: string;
  /** Caller-declared kind; otherwise detected from literal cues only. */
  kind?: DocumentKind;
  /** Supplied document lines (excerpt). At most 8 are used, as in ds-document. */
  lines?: readonly string[];
  /** 1-based line the caller designated for highlighting. */
  highlightLine?: number;
  /** Literal text to highlight; matched against the supplied lines. */
  highlightText?: string;
  /** Seconds available on screen, if the edit already fixes it. */
  availableDurationSec?: number;
  reading?: ReadingTimeOptions;
}

export interface DocumentLineTiming {
  /** 1-based, matching the supplied lines. */
  lineIndex: number;
  text: string;
  startOffsetSec: number;
  revealSec: number;
  readingSec: number;
}

export interface DocumentTreatmentDecision {
  show: boolean;
  treatment: 'document' | 'archival' | 'none';
  kind: DocumentKind;
  paper: PaperTreatment;
  /** Presentation only — no claim about the document's actual age. */
  ageClaim: null;
  revealMode: 'line-by-line' | 'sweep' | 'none';
  /** 1-based highlighted line, or null when nothing designates one. */
  highlightLine: number | null;
  highlightReason:
    | 'designated-line' | 'designated-text' | 'narration-overlap' | 'none';
  lines: DocumentLineTiming[];
  omittedLineCount: number;
  readingSec: number;
  /** Reveal stagger + final hold: total screen time the treatment needs. */
  totalSec: number;
  recommendedDurationSec: number;
  fitsAvailable: boolean | null;
  reason: 'supplied-lines' | 'literal-document-cue' | 'declared-kind' | 'no-document-cue';
}

const KIND_CUES: [DocumentKind, RegExp][] = [
  ['newspaper', /\b(newspaper|headline|front page)\b|সংবাদপত্র|শিরোনাম|अख़बार|अखबार|समाचार पत्र/iu],
  ['letter', /\b(letter|diary|manuscript)\b|চিঠি|ডায়েরি|पांडुलिपि|डायरी/iu],
  ['report', /\b(report|study|survey)\b|প্রতিবেদন|रिपोर्ट|अध्ययन/iu],
  ['record', /\b(records?|register|certificate|notice|file)\b|নথি|दस्तावेज़|दस्तावेज|रिकॉर्ड/iu],
  ['archival', /\b(archive|archival|archived)\b|আর্কাইভ|अभिलेख/iu],
  ['document', /\b(document|excerpt|page reads|text reads)\b|নথিপত্র/iu],
];
const ARCHIVAL_CUE = /\b(archive|archival|old letter|historical|century-old)\b|আর্কাইভ|পুরনো চিঠি|अभिलेख/iu;

/**
 * Decide archival/document treatment and its reveal pacing. Eligible only
 * with supplied lines, a declared kind, or a literal document cue in the
 * narration. The highlighted line is the designated one, or the supplied
 * line the narration literally overlaps most — never an arbitrary pick.
 * Pacing is driven by reading time: longer lines reveal later and hold
 * longer, and a too-short slot is flagged instead of sped past reading.
 */
export function decideDocumentTreatment(
  input: DocumentTreatmentInput,
): DocumentTreatmentDecision {
  const text = input.text ?? '';
  const suppliedLines = (input.lines ?? []).map((l) => l.trim()).filter(Boolean);
  const lines = suppliedLines.slice(0, 8);
  const omittedLineCount = suppliedLines.length - lines.length;

  let kind: DocumentKind = input.kind ?? 'unknown';
  let reason: DocumentTreatmentDecision['reason'] = 'no-document-cue';
  if (suppliedLines.length) reason = 'supplied-lines';
  else if (input.kind && input.kind !== 'unknown') reason = 'declared-kind';
  if (kind === 'unknown') {
    for (const [k, re] of KIND_CUES) if (re.test(text)) { kind = k; break; }
    if (kind !== 'unknown' && reason === 'no-document-cue') reason = 'literal-document-cue';
  }

  const show = reason !== 'no-document-cue';
  if (!show) {
    return {
      show: false, treatment: 'none', kind, paper: 'none', ageClaim: null,
      revealMode: 'none', highlightLine: null, highlightReason: 'none',
      lines: [], omittedLineCount, readingSec: 0, totalSec: 0,
      recommendedDurationSec: 0, fitsAvailable: null, reason,
    };
  }

  const archival = kind === 'archival' || kind === 'letter' || ARCHIVAL_CUE.test(text);
  const paper: PaperTreatment = kind === 'newspaper'
    ? 'newsprint'
    : archival ? 'aged-paper' : 'clean-paper';

  // Highlight: designated line/text first (validated), else best literal
  // overlap between a supplied line and the narration.
  let highlightLine: number | null = null;
  let highlightReason: DocumentTreatmentDecision['highlightReason'] = 'none';
  if (input.highlightLine !== undefined && Number.isFinite(input.highlightLine)) {
    const n = Math.round(input.highlightLine);
    if (n >= 1 && n <= lines.length) {
      highlightLine = n; highlightReason = 'designated-line';
    }
  }
  if (highlightLine === null && clean(input.highlightText ?? '')) {
    const at = lines.findIndex((l) => literallyPresent(l, input.highlightText as string));
    if (at >= 0) { highlightLine = at + 1; highlightReason = 'designated-text'; }
  }
  if (highlightLine === null && lines.length && clean(text)) {
    const narration = new Set(contentTokens(text));
    let best = 0;
    lines.forEach((line, i) => {
      const toks = [...new Set(contentTokens(line))];
      if (toks.length < 3) return;
      const overlap = toks.filter((t) => narration.has(t)).length / toks.length;
      if (overlap >= 0.5 && overlap > best) {
        best = overlap; highlightLine = i + 1; highlightReason = 'narration-overlap';
      }
    });
  }

  // Reveal pacing by reading time. Each line sweeps in, the next starts
  // after a stagger proportional to the previous line's reading time, and
  // the whole page then holds long enough to finish reading it.
  const timings: DocumentLineTiming[] = [];
  let cursor = 0;
  lines.forEach((line, i) => {
    const readingSec = estimateReadingSec(line, input.reading);
    const revealSec = round2(clamp(0.35 + readingSec * 0.25, 0.4, 1.4));
    timings.push({
      lineIndex: i + 1, text: line,
      startOffsetSec: round2(cursor), revealSec, readingSec,
    });
    cursor += clamp(readingSec * 0.55, 0.35, 2.2);
  });
  const readingSec = lines.length
    ? round2(lines.reduce((sum, l) => sum + estimateReadingSec(l, input.reading), 0))
    : estimateReadingSec(text, input.reading);
  const lastRevealEnd = timings.length
    ? timings[timings.length - 1].startOffsetSec + timings[timings.length - 1].revealSec
    : 0.6;
  const totalSec = round2(clamp(Math.max(lastRevealEnd + 1.2, readingSec + 0.8), 2.5, 30));
  const available = input.availableDurationSec;

  return {
    show: true,
    treatment: archival ? 'archival' : 'document',
    kind,
    paper,
    ageClaim: null,
    revealMode: lines.length > 1 ? 'line-by-line' : 'sweep',
    highlightLine,
    highlightReason,
    lines: timings,
    omittedLineCount,
    readingSec,
    totalSec,
    recommendedDurationSec: totalSec,
    fitsAvailable: Number.isFinite(available) ? totalSec <= (available as number) : null,
    reason,
  };
}

// ------------------------------------------------------------------ timeline --

export interface TimelineDate {
  /** Signed: negative for BC/BCE. */
  year: number;
  month: number | null;
  day: number | null;
  precision: 'day' | 'month' | 'year';
  era: 'CE' | 'BCE';
  /** The date text exactly as given. */
  asGiven: string;
}

export interface TimelineEntryInput {
  id?: string;
  label: string;
  detail?: string;
  /** Date text literally given for this entry. Falls back to a date-like label. */
  dateText?: string;
  /** Structured date literally given by the caller. */
  date?: { year: number; month?: number; day?: number };
}

export interface OrderedTimelineEntry extends TimelineEntryInput {
  parsedDate: TimelineDate;
  originalIndex: number;
  /** 0-based position in the ordered timeline. */
  position: number;
  /** True when another entry shares the same given date precision/value. */
  sameDateAsNeighbour: boolean;
}

export interface TimelineOrdering {
  ordered: OrderedTimelineEntry[];
  /** Entries with no usable given date — never assigned one. */
  undated: { entry: TimelineEntryInput; originalIndex: number; reason: string }[];
  reordered: boolean;
}

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4,
  may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8,
  september: 9, sep: 9, sept: 9, october: 10, oct: 10, november: 11, nov: 11,
  december: 12, dec: 12,
  'জানুয়ারি': 1, 'ফেব্রুয়ারি': 2, 'মার্চ': 3, 'এপ্রিল': 4, 'মে': 5, 'জুন': 6,
  'জুলাই': 7, 'আগস্ট': 8, 'সেপ্টেম্বর': 9, 'অক্টোবর': 10, 'নভেম্বর': 11, 'ডিসেম্বর': 12,
  'जनवरी': 1, 'फ़रवरी': 2, 'फरवरी': 2, 'मार्च': 3, 'अप्रैल': 4, 'मई': 5, 'जून': 6,
  'जुलाई': 7, 'अगस्त': 8, 'सितंबर': 9, 'अक्टूबर': 10, 'नवंबर': 11, 'दिसंबर': 12,
};
const MONTH_NAME = Object.keys(MONTHS).sort((a, b) => b.length - a.length)
  .map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

function validDay(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

function makeDate(
  year: number, month: number | null, day: number | null, asGiven: string,
): TimelineDate | null {
  if (!Number.isInteger(year) || year === 0 || Math.abs(year) > 9999) return null;
  if (month !== null && (month < 1 || month > 12)) return null;
  if (day !== null && (month === null || !validDay(Math.abs(year), month, day))) return null;
  return {
    year, month, day,
    precision: day !== null ? 'day' : month !== null ? 'month' : 'year',
    era: year < 0 ? 'BCE' : 'CE',
    asGiven,
  };
}

/**
 * Parse a date exactly as given: ISO, "12 March 1945", "March 12, 1945",
 * "March 1945", a bare year, optional BC/BCE/AD/CE, Bengali/Hindi digits
 * and month names. Ambiguous numeric forms (03/04/1945) and relative
 * dates return null rather than being guessed.
 */
export function parseGivenDate(raw: string): TimelineDate | null {
  const asGiven = clean(raw);
  if (!asGiven) return null;
  let s = normalizeStructureDigits(asGiven);
  let sign = 1;
  let hadEra = false;
  const era = s.match(/\b(BC|BCE|AD|CE)\b\.?$/i);
  if (era) {
    hadEra = true;
    if (/^B/i.test(era[1])) sign = -1;
    s = clean(s.slice(0, era.index));
  }
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return makeDate(sign * +m[1], +m[2], +m[3], asGiven);
  m = s.match(/^(\d{4})-(\d{1,2})$/);
  if (m) return makeDate(sign * +m[1], +m[2], null, asGiven);
  const yearPat = hadEra ? String.raw`\d{1,4}` : String.raw`\d{3,4}`;
  m = s.match(new RegExp(String.raw`^(\d{1,2})(?:st|nd|rd|th)?\s+(${MONTH_NAME})\s+(${yearPat})$`, 'iu'));
  if (m) return makeDate(sign * +m[3], MONTHS[fold(m[2])] ?? MONTHS[m[2]], +m[1], asGiven);
  m = s.match(new RegExp(String.raw`^(${MONTH_NAME})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(${yearPat})$`, 'iu'));
  if (m) return makeDate(sign * +m[3], MONTHS[fold(m[1])] ?? MONTHS[m[1]], +m[2], asGiven);
  m = s.match(new RegExp(String.raw`^(${MONTH_NAME})\s+(${yearPat})$`, 'iu'));
  if (m) return makeDate(sign * +m[2], MONTHS[fold(m[1])] ?? MONTHS[m[1]], null, asGiven);
  m = s.match(hadEra ? /^(\d{1,4})$/ : /^(\d{3,4})$/);
  if (m) return makeDate(sign * +m[1], null, null, asGiven);
  return null;
}

/** Compare only at the precision both dates were given; else keep order. */
function compareGivenDates(a: TimelineDate, b: TimelineDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== null && b.month !== null && a.month !== b.month) return a.month - b.month;
  if (a.month !== null && a.month === b.month
    && a.day !== null && b.day !== null && a.day !== b.day) return a.day - b.day;
  return 0;
}

/**
 * Order timeline entries by their given dates only. Dated entries are
 * stably ordered (equal or incomparable-precision dates keep supplied
 * order); undated/ambiguous entries are returned separately and are
 * never placed by guessing. Input is not mutated.
 */
export function orderTimelineEntries(
  entries: readonly TimelineEntryInput[],
): TimelineOrdering {
  const dated: (OrderedTimelineEntry)[] = [];
  const undated: TimelineOrdering['undated'] = [];
  entries.forEach((entry, originalIndex) => {
    let parsed: TimelineDate | null = null;
    let reason = 'no-date-given';
    if (entry.date) {
      parsed = makeDate(entry.date.year, entry.date.month ?? null,
        entry.date.day ?? null, clean(entry.dateText ?? entry.label));
      if (!parsed) reason = 'invalid-given-date';
    } else {
      const candidate = clean(entry.dateText ?? '')
        || (parseGivenDate(entry.label) ? entry.label : '');
      if (candidate) {
        parsed = parseGivenDate(candidate);
        if (!parsed) {
          reason = /^\d{1,2}[/.]\d{1,2}[/.]\d{2,4}$/.test(normalizeStructureDigits(candidate))
            ? 'ambiguous-numeric-date'
            : /\b(later|earlier|following|previous|next year|same year)\b|পরে|আগে|बाद|पहले/iu
              .test(candidate) ? 'relative-date-not-resolved'
            : new RegExp(String.raw`(?:${MONTH_NAME})|\d{4}-\d{1,2}`, 'iu').test(candidate)
              ? 'invalid-given-date' : 'unparseable-date';
        }
      }
    }
    if (parsed) {
      dated.push({ ...entry, parsedDate: parsed, originalIndex, position: 0, sameDateAsNeighbour: false });
    } else {
      undated.push({ entry, originalIndex, reason });
    }
  });

  // Stable insertion sort with the precision-aware comparator.
  const ordered = [...dated];
  for (let i = 1; i < ordered.length; i++) {
    const item = ordered[i];
    let j = i - 1;
    while (j >= 0 && compareGivenDates(ordered[j].parsedDate, item.parsedDate) > 0) {
      ordered[j + 1] = ordered[j];
      j--;
    }
    ordered[j + 1] = item;
  }
  ordered.forEach((e, i) => {
    e.position = i;
    const prev = ordered[i - 1]?.parsedDate;
    const next = ordered[i + 1]?.parsedDate;
    e.sameDateAsNeighbour = [prev, next].some((d) => d !== undefined
      && d.year === e.parsedDate.year && d.month === e.parsedDate.month
      && d.day === e.parsedDate.day);
  });
  return {
    ordered,
    undated,
    reordered: ordered.some((e, i) => e.originalIndex !== dated[i]?.originalIndex),
  };
}

/** Parse the existing "label | detail" timeline entry format. */
export function parseTimelineEntryLines(raw: string): TimelineEntryInput[] {
  return raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const at = line.indexOf('|');
    const label = clean(at < 0 ? line : line.slice(0, at));
    const detail = at < 0 ? '' : clean(line.slice(at + 1));
    return { label, detail, dateText: parseGivenDate(label) ? label : undefined };
  });
}

// ---------------------------------------------------------------- quote card --

export interface QuotedSpan {
  quote: string;
  startIndex: number;
  endIndex: number;
}

export function extractQuotedSpans(text: string): QuotedSpan[] {
  const spans: QuotedSpan[] = [];
  const re = /“([^”]{1,600})”|"([^"\n]{1,600})"|«([^»]{1,600})»|‘([^’]{1,600})’/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text ?? '')) !== null) {
    const quote = clean(m[1] ?? m[2] ?? m[3] ?? m[4] ?? '');
    if (quote) spans.push({ quote, startIndex: m.index, endIndex: m.index + m[0].length });
  }
  return spans;
}

export interface QuoteCardInput {
  text: string;
  /** Supplied quote; used only if literally present in `text`. */
  quote?: string;
  /** Supplied attribution; used only if literally present in `text`. */
  attribution?: string;
  source?: string;
  publisher?: string;
  dateText?: string;
  minWords?: number;
  maxWords?: number;
  reading?: ReadingTimeOptions;
}

export interface QuoteCardDecision {
  show: boolean;
  quote: string | null;
  /** Literal attribution, or null — never guessed. */
  attribution: string | null;
  sourceLine: string | null;
  holdSec: number;
  candidates: QuotedSpan[];
  reason:
    | 'quoted-text' | 'supplied-quote-literal' | 'quote-not-literal'
    | 'no-quoted-text' | 'quote-too-short' | 'quote-too-long';
}

function literalAttribution(text: string, span: QuotedSpan): string | null {
  const after = text.slice(span.endIndex, span.endIndex + 90);
  const before = text.slice(Math.max(0, span.startIndex - 90), span.startIndex);
  const afterMatch = after.match(
    new RegExp(String.raw`^[\s,.;:—–-]*\b(?:said|says|wrote|writes|recalled|added|noted)\s+(${NAME_RE.source})`, 'iu'),
  ) ?? after.match(new RegExp(String.raw`^[\s]*[—–-]\s*(${NAME_RE.source})\s*(?:$|[.,;])`, 'u'));
  const beforeMatch = before.match(
    new RegExp(String.raw`(${NAME_RE.source})\s+(?:said|says|wrote|writes|recalled|added|noted)[\s,:—–-]*$`, 'iu'),
  );
  const name = clean(afterMatch?.[1] ?? beforeMatch?.[1] ?? '').replace(/[.,;:]+$/, '');
  return name && plausibleName(name) && literallyPresent(text, name) ? name : null;
}

/**
 * Decide a quote card. Only actually-quoted text qualifies; a supplied
 * quote must occur verbatim in the segment. Attribution and source are
 * literal or absent.
 */
export function decideQuoteCard(input: QuoteCardInput): QuoteCardDecision {
  const text = input.text ?? '';
  const candidates = extractQuotedSpans(text);
  const minWords = Math.max(1, Math.round(input.minWords ?? 3));
  const maxWords = Math.max(minWords, Math.round(input.maxWords ?? 45));
  const base = { attribution: null, sourceLine: null, holdSec: 0, candidates };

  let quote: string | null = null;
  let span: QuotedSpan | null = null;
  let reason: QuoteCardDecision['reason'] = 'no-quoted-text';

  const supplied = clean(input.quote ?? '');
  if (supplied) {
    if (!literallyPresent(text, supplied)) {
      return { ...base, show: false, quote: null, reason: 'quote-not-literal' };
    }
    span = candidates.find((c) => fold(c.quote).includes(fold(supplied))) ?? null;
    if (!span) return { ...base, show: false, quote: null, reason: 'quote-not-literal' };
    quote = supplied;
    reason = 'supplied-quote-literal';
  } else {
    span = candidates.find((c) => {
      const words = c.quote.split(/\s+/).filter(Boolean).length;
      return words >= minWords && words <= maxWords;
    }) ?? null;
    if (span) { quote = span.quote; reason = 'quoted-text'; }
    else if (candidates.length) {
      const words = candidates[0].quote.split(/\s+/).filter(Boolean).length;
      reason = words < minWords ? 'quote-too-short' : 'quote-too-long';
    }
  }
  if (!quote) return { ...base, show: false, quote: null, reason };

  const words = quote.split(/\s+/).filter(Boolean).length;
  if (words < minWords) return { ...base, show: false, quote: null, reason: 'quote-too-short' };
  if (words > maxWords) return { ...base, show: false, quote: null, reason: 'quote-too-long' };

  const suppliedAttribution = clean(input.attribution ?? '');
  const attribution = suppliedAttribution && literallyPresent(text, suppliedAttribution)
    ? suppliedAttribution
    : span ? literalAttribution(text, span) : null;
  const source = decideSourceLine({
    text, source: input.source, publisher: input.publisher, dateText: input.dateText,
  });
  return {
    show: true,
    quote,
    attribution,
    sourceLine: source.show ? source.line : null,
    holdSec: round2(clamp(estimateReadingSec(quote, input.reading) + 1.2, 3, 14)),
    candidates,
    reason,
  };
}

// --------------------------------------------------------------- source line --

export interface SourceLineInput {
  /** Segment text; an explicit "Source: …" statement may be read from it. */
  text?: string;
  source?: string;
  publisher?: string;
  /** Date exactly as given; shown verbatim, never completed. */
  dateText?: string;
  url?: string;
  /** Label prefix. Default "Source: "; pass "" for none. */
  prefix?: string;
}

export interface SourceLineDecision {
  show: boolean;
  line: string | null;
  parts: { source: string | null; publisher: string | null; dateText: string | null; url: string | null };
  /** Parts dropped as placeholders / invalid / duplicated. */
  rejected: string[];
  /** User-entered sources are never claimed verified. */
  verification: 'not-verified';
  reason: 'supplied' | 'stated-in-text' | 'no-source-given' | 'placeholder-only';
}

const PLACEHOLDER = /^(add\b.*|source title|your headline|tbd|unknown|n\/?a|none|placeholder.*|replace\b.*|sample\b.*)$/i;

function usablePart(value: string | undefined, rejected: string[], name: string): string | null {
  const v = clean(value ?? '');
  if (!v) return null;
  if (PLACEHOLDER.test(v)) { rejected.push(name); return null; }
  return v;
}

/**
 * Compose a source line only from supplied or literally stated parts.
 * Placeholders (including the Documentary Studio defaults) are rejected,
 * duplicates collapse, a supplied URL contributes only itself (or its
 * literal hostname when nothing else names the source), and no part is
 * completed, corrected or verified.
 */
export function decideSourceLine(input: SourceLineInput): SourceLineDecision {
  const rejected: string[] = [];
  let source = usablePart(input.source, rejected, 'source');
  let statedInText = false;
  if (!source && input.text) {
    const m = input.text.match(/(?:^|\n)\s*source\s*:\s*([^\n.;]{2,120})/i);
    if (m) {
      source = usablePart(m[1], rejected, 'source');
      statedInText = source !== null;
    }
  }
  let publisher = usablePart(input.publisher, rejected, 'publisher');
  if (publisher && source && fold(publisher) === fold(source)) {
    rejected.push('publisher-duplicate');
    publisher = null;
  }
  const dateText = usablePart(input.dateText, rejected, 'dateText');
  let url: string | null = null;
  const rawUrl = clean(input.url ?? '');
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') url = rawUrl;
      else rejected.push('url');
    } catch { rejected.push('url'); }
  }
  if (!source && url) {
    // The hostname is a literal component of the supplied URL.
    source = new URL(url).hostname.replace(/^www\./, '');
  }

  const parts = { source, publisher, dateText, url };
  const shown = [source, publisher, dateText].filter((p): p is string => p !== null);
  if (!shown.length) {
    return {
      show: false, line: null, parts, rejected, verification: 'not-verified',
      reason: rejected.length ? 'placeholder-only' : 'no-source-given',
    };
  }
  const prefix = input.prefix ?? 'Source: ';
  return {
    show: true,
    line: `${prefix}${shown.join(' · ')}`,
    parts, rejected, verification: 'not-verified',
    reason: statedInText ? 'stated-in-text' : 'supplied',
  };
}

// ------------------------------------------------------------- whole plan ----

export interface DocumentaryStructureInput {
  segments: readonly DocumentarySegment[];
  chapterOptions?: ChapterOptions;
  /** Per-segment supplied fields, keyed by segment index. */
  segmentDetails?: Readonly<Record<number, {
    name?: string; role?: string; quote?: string; attribution?: string;
    source?: string; publisher?: string; dateText?: string; url?: string;
    documentKind?: DocumentKind; documentLines?: readonly string[];
    highlightLine?: number; highlightText?: string; availableDurationSec?: number;
  }>>;
  timelineEntries?: readonly TimelineEntryInput[];
}

export interface DocumentaryStructurePlan {
  chapters: DocumentaryChapter[];
  segments: {
    index: number;
    id: string | null;
    chapterIndex: number | null;
    lowerThird: LowerThirdDecision;
    quoteCard: QuoteCardDecision;
    document: DocumentTreatmentDecision;
    sourceLine: SourceLineDecision;
  }[];
  timeline: TimelineOrdering;
}

/**
 * Plan the whole documentary structure in one deterministic pass.
 * Lower-third repeats are suppressed across segments in order; every
 * other decision follows the literal-only rules of its own function.
 */
export function planDocumentaryStructure(
  input: DocumentaryStructureInput,
): DocumentaryStructurePlan {
  const segments = input.segments.filter((s) => clean(s.text) || clean(s.heading ?? ''));
  const chapters = detectChapters(segments, input.chapterOptions);
  const seenNames: string[] = [];
  const planned = segments.map((segment, index) => {
    const detail = input.segmentDetails?.[index] ?? {};
    const lowerThird = decideLowerThird({
      text: segment.text, name: detail.name, role: detail.role,
      seenNames, startSec: segment.startSec,
    });
    if (lowerThird.show && lowerThird.name) seenNames.push(lowerThird.name);
    const chapter = chapters.find(
      (c) => index >= c.startSegmentIndex && index < c.endSegmentIndex,
    );
    return {
      index,
      id: segment.id ?? null,
      chapterIndex: chapter?.index ?? null,
      lowerThird,
      quoteCard: decideQuoteCard({
        text: segment.text, quote: detail.quote, attribution: detail.attribution,
        source: detail.source, publisher: detail.publisher, dateText: detail.dateText,
      }),
      document: decideDocumentTreatment({
        text: segment.text, kind: detail.documentKind, lines: detail.documentLines,
        highlightLine: detail.highlightLine, highlightText: detail.highlightText,
        availableDurationSec: detail.availableDurationSec,
      }),
      sourceLine: decideSourceLine({
        text: segment.text, source: detail.source, publisher: detail.publisher,
        dateText: detail.dateText, url: detail.url,
      }),
    };
  });
  return {
    chapters,
    segments: planned,
    timeline: orderTimelineEntries(input.timelineEntries ?? []),
  };
}
