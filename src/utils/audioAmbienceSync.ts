/**
 * Ambience + SFX sync intelligence for the KinoCraft audio engine.
 *
 * Pure and deterministic: caption text, tone/arc, visual beats and
 * approximate caption word timings go in; typed decisions come out.
 * No external dependencies, no randomness, no I/O. Rendering/mixing of
 * the actual beds and cues stays with the existing audio layers — this
 * module only decides *what* should play, *how loud* (dB under the
 * voice), and *when*.
 *
 * Three decision areas:
 *  1. Ambience bed per segment (rain/river/forest/city/room/wind/night/
 *     crowd/ocean/fire/none) from English/Bengali/Hindi keywords plus
 *     tone/arc, with continuity across segments: the same bed persists
 *     without re-fading, a changed bed crossfades, nothing ever cuts
 *     abruptly.
 *  2. SFX cue placement on visual beats, budgeted by segment
 *     duration/energy, minimum-spaced, priority-ordered, and shifted so
 *     a cue attack never masks the start of an emphasized narration
 *     keyword.
 *  3. Transition sound (whoosh/stinger/riser/none) from arc, topic
 *     shift and chapter boundaries, timed as a pre-lap relative to the
 *     cut with a bounded level.
 *
 * Explicit silence requests (English/Bengali/Hindi) override everything:
 * no bed, no cues, no transition sound.
 */

export type AmbienceBedKind =
  | 'rain'
  | 'river'
  | 'forest'
  | 'city'
  | 'room'
  | 'wind'
  | 'night'
  | 'crowd'
  | 'ocean'
  | 'fire'
  | 'none';

export type AudioTone =
  | 'calm'
  | 'neutral'
  | 'joyful'
  | 'somber'
  | 'tense'
  | 'mysterious'
  | 'dramatic';

export type AudioArcPhase =
  | 'opening'
  | 'rising'
  | 'climax'
  | 'falling'
  | 'closing'
  | 'steady';

/* ------------------------------------------------------------------ */
/* Small numeric helpers                                               */
/* ------------------------------------------------------------------ */

const clamp = (value: number, lo: number, hi: number): number =>
  Number.isFinite(value) ? Math.min(hi, Math.max(lo, value)) : lo;

/** Round to milliseconds, normalising -0 to 0. */
const r3 = (value: number): number => {
  const rounded = Math.round(value * 1000) / 1000;
  return rounded === 0 ? 0 : rounded;
};

/** Round dB values to one decimal, normalising -0 to 0. */
const r1 = (value: number): number => {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
};

const energy01 = (energy: number | undefined): number =>
  energy === undefined ? 0.5 : clamp(energy, 0, 1);

/* ------------------------------------------------------------------ */
/* Silence requests (English / Bengali / Hindi)                        */
/* ------------------------------------------------------------------ */

/**
 * Phrases that mean "give me silence here". Deliberately explicit:
 * descriptive adjectives alone ("a silent night", "নীরব রাত", "शांत
 * रात") do NOT count — only requests / editorial silence nouns do.
 */
const SILENCE_PHRASES: readonly string[] = [
  // English
  'a moment of silence',
  'moment of silence',
  'in complete silence',
  'in silence',
  'complete silence',
  'total silence',
  'let there be silence',
  'remain in silence',
  'stay silent',
  'be silent',
  'silent tribute',
  'observe silence',
  'no sound',
  'no audio',
  'no background sound',
  'without any sound',
  'silence please',
  'please be quiet',
  // Bengali
  'নীরবতা পালন',
  'নীরবতা',
  'নিস্তব্ধতা',
  'কোনো শব্দ নয়',
  'কোনো শব্দ নেই',
  'শব্দ ছাড়া',
  'চুপ থাকো',
  'চুপ করো',
  'চুপ',
  // Hindi (Devanagari + common romanisation)
  'एक पल का मौन',
  'मौन धारण',
  'मौन',
  'सन्नाटा',
  'कोई आवाज़ नहीं',
  'कोई आवाज नहीं',
  'बिना आवाज़',
  'चुप रहो',
  'चुप',
  'khamoshi',
  'chup raho',
];

/** "The silence broke" is the end of silence, not a request for it. */
const SILENCE_ENDED_PHRASES: readonly string[] = [
  'silence broke',
  'silence broken',
  'silence ended',
  'broke the silence',
  'breaks the silence',
  'নীরবতা ভাঙল',
  'নীরবতা ভেঙে',
  'মৌন ভাঙল',
  'मौन टूटा',
  'मौन तोड़ा',
  'सन्नाटा टूटा',
];

const isLatinText = (text: string): boolean => /^[\x00-\x7F]+$/.test(text);

/**
 * Index of a phrase occurrence that starts a word, or -1. Latin phrases
 * need word boundaries ("no soundtrack" is not "no sound"); Bengali /
 * Devanagari phrases must not be preceded by a same-script character,
 * so জীবন (life) never matches বন (forest) and जीवन never matches वन.
 * Inflection suffixes after the phrase (বৃষ্টিতে, बारिश में) still hit.
 */
function phraseIndex(text: string, phrase: string, strictShortEnd = true, from = 0): number {
  if (isLatinText(phrase)) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'g');
    regex.lastIndex = from;
    const match = regex.exec(text);
    return match ? match.index : -1;
  }
  const scriptOf = (char: string): string => {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 0x0980 && code <= 0x09ff) return 'bengali';
    if (code >= 0x0900 && code <= 0x097f) return 'devanagari';
    return 'other';
  };
  const script = scriptOf(phrase[0]);
  for (;;) {
    const index = text.indexOf(phrase, from);
    if (index < 0) return -1;
    const beforeOk = index === 0 || scriptOf(text[index - 1]) !== script;
    // Very short bare words (চুপ, चुप, मौन) must also end the word, so
    // চুপচাপ (quietly, descriptive) is not read as "be quiet!".
    const after = text[index + phrase.length];
    const afterOk = !strictShortEnd || phrase.length > 3 || after === undefined || scriptOf(after) !== script;
    if (beforeOk && afterOk) return index;
    from = index + 1;
  }
}

export function requestsSilence(text: string): boolean {
  if (!text) return false;
  const normalized = text.toLowerCase();
  if (SILENCE_ENDED_PHRASES.some((phrase) => phraseIndex(normalized, phrase) >= 0)) {
    return false;
  }
  return SILENCE_PHRASES.some((phrase) => phraseIndex(normalized, phrase) >= 0);
}

/* ------------------------------------------------------------------ */
/* Ambience beds                                                       */
/* ------------------------------------------------------------------ */

/**
 * Keyword tables per bed: English, Bengali script, Hindi (Devanagari)
 * and common romanisations of Bengali/Hindi. Multi-word phrases score
 * double. Matching is substring-based so Bengali/Hindi inflections
 * (বৃষ্টিতে, बारिश में) still hit; Latin keywords additionally require
 * word boundaries so "training" never triggers "rain".
 */
const BED_KEYWORDS: Record<Exclude<AmbienceBedKind, 'none'>, readonly string[]> = {
  rain: [
    'rain', 'rainfall', 'monsoon', 'drizzle', 'downpour', 'thunderstorm',
    'বৃষ্টি', 'বর্ষা', 'ঝড়বৃষ্টি', 'brishti',
    'बारिश', 'बरसात', 'barish', 'baarish',
  ],
  river: [
    'river', 'stream', 'waterfall', 'creek', 'riverbank',
    'নদী', 'ঝরনা', 'স্রোত', 'নদীর পাড়', 'nodi',
    'नदी', 'झरना', 'nadi', 'jharna',
  ],
  forest: [
    'forest', 'jungle', 'woods', 'birdsong', 'woodland',
    'বন', 'জঙ্গল', 'পাখির ডাক', 'bon',
    'जंगल', 'वन',
  ],
  city: [
    'city', 'street', 'traffic', 'market', 'downtown',
    'শহর', 'রাস্তা', 'বাজার', 'যানজট', 'shohor',
    'शहर', 'सड़क', 'बाज़ार', 'बाजार', 'sheher', 'bazaar',
  ],
  room: [
    'room', 'indoor', 'indoors', 'office', 'classroom',
    'ঘর', 'অফিস', 'কামরা',
    'कमरा', 'कार्यालय', 'kamra',
  ],
  wind: [
    'wind', 'breeze', 'gust', 'storm wind',
    'হাওয়া', 'বাতাস', 'ঝড়ো হাওয়া', 'hawa',
    'हवा', 'आंधी',
  ],
  night: [
    'night', 'midnight', 'moonlight', 'moonlit',
    'রাত', 'রাত্রি', 'চাঁদ', 'raat',
    'रात', 'चाँद', 'चांद',
  ],
  crowd: [
    'crowd', 'festival', 'gathering', 'cheering',
    'ভিড়', 'জনতা', 'উৎসব', 'bhir',
    'भीड़', 'जनसमूह', 'bheed',
  ],
  ocean: [
    'ocean', 'sea', 'waves', 'beach', 'seashore', 'coast',
    'সমুদ্র', 'ঢেউ', 'সৈকত', 'somudro',
    'समुद्र', 'लहर', 'samundar',
  ],
  fire: [
    'campfire', 'fireplace', 'bonfire', 'flames',
    'আগুন', 'অগ্নি',
    'आग', 'अलाव', 'aag',
  ],
};

/**
 * Deterministic tie-break order: specific, unmistakable beds win over
 * generic ones (night/room) when keyword scores are equal.
 */
const BED_PRIORITY: readonly Exclude<AmbienceBedKind, 'none'>[] = [
  'rain', 'ocean', 'river', 'fire', 'crowd',
  'city', 'forest', 'wind', 'night', 'room',
];

/** Base bed level in dB relative to (under) the narration voice. */
const BED_BASE_LEVEL_DB: Record<Exclude<AmbienceBedKind, 'none'>, number> = {
  rain: -22,
  river: -24,
  forest: -26,
  city: -28,
  room: -34,
  wind: -27,
  night: -30,
  crowd: -26,
  ocean: -23,
  fire: -28,
};

/** A bed under voice never gets louder than this, however energetic. */
const BED_MAX_LEVEL_DB = -18;
const BED_MIN_LEVEL_DB = -38;
/** Without narration the bed may carry the scene a little more. */
const BED_MAX_LEVEL_DB_NO_VOICE = -12;

/** Shortest fade ever emitted — beds never start or stop abruptly. */
const MIN_FADE_SEC = 0.4;
const DEFAULT_CROSSFADE_SEC = 1.2;

export interface AmbienceSegmentInput {
  id?: string;
  caption: string;
  durationSec: number;
  tone?: AudioTone;
  arc?: AudioArcPhase;
  /** 0..1 scene energy; defaults to 0.5. */
  energy?: number;
  /** Defaults to true. When false the bed may sit higher. */
  hasVoice?: boolean;
}

export type AmbienceContinuity =
  | 'start'      // first bed of a run, faded in
  | 'persist'    // same bed as previous segment, carried over seamlessly
  | 'crossfade'  // bed changed, crossfaded from the previous bed
  | 'fade-out'   // bed ends here (silence or no bed follows)
  | 'silent';    // no bed at all in this segment

export interface AmbienceDecision {
  segmentId?: string;
  bed: AmbienceBedKind;
  /** dB under the voice (negative); null when there is no bed. */
  levelDb: number | null;
  fadeInSec: number;
  fadeOutSec: number;
  /** Overlap with the previous bed; 0 unless continuity is 'crossfade'. */
  crossfadeSec: number;
  continuity: AmbienceContinuity;
  previousBed: AmbienceBedKind;
  /** 0..1 — keyword strength, or low for tone/persistence fallbacks. */
  confidence: number;
  silenceRequested: boolean;
  matchedKeywords: string[];
  reason: string;
}

/**
 * Every occurrence of a keyword, in spoken order. A line can mention
 * a sound more than once with different truth each time ("the rain
 * stopped, then rain fell again"), so state is read per occurrence
 * and the last mention wins — never just the first.
 */
function keywordOccurrences(text: string, keyword: string): number[] {
  const indices: number[] = [];
  let from = 0;
  for (;;) {
    const index = phraseIndex(text, keyword, false, from);
    if (index < 0) return indices;
    indices.push(index);
    from = index + Math.max(1, keyword.length);
  }
}

/**
 * "No rain", "বৃষ্টি নেই", "बारिश नहीं" must not summon a rain bed.
 * Checks a short window around one occurrence for negation.
 */
function occurrenceNegated(text: string, keyword: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 24), index);
  const after = text.slice(index + keyword.length, index + keyword.length + 16);
  if (/\b(?:no|not|never|without)\s+(?:\w+\s+){0,2}$/.test(before)) return true;
  if (/(?:নেই|নয়|नहीं|नही)/.test(after)) return true;
  return false;
}

/**
 * The narration says the sound itself is over or never arrived:
 * "the rain stopped", "rain never came", "the river dried up",
 * "বৃষ্টি থেমে গেছে", "बारिश रुक गई". Such a mention must not summon
 * the bed — and when that bed is already running it must ease out,
 * not persist under a line that says it ended.
 */
function occurrenceEnded(text: string, keyword: string, index: number): boolean {
  const after = text.slice(index + keyword.length, index + keyword.length + 42);
  if (/^\s+(?:has\s+|had\s+|have\s+)?(?:stopped|ended|ceased|gone|disappeared|faded(?:\s+away)?|dried\s+up|never\s+(?:came|arrived|fell|returned|reached))\b/.test(after)) return true;
  if (/^\s+(?:is|was|were)\s+(?:gone|over|finished|dry)\b/.test(after)) return true;
  if (/(?:থেমে|শেষ\s+হয়ে|শুকিয়ে|रुक\s+ग|बंद\s+हो\s+ग|सूख\s+ग)/.test(after)) return true;
  return false;
}

/**
 * Awaited, future or conditional sound is not sounding yet:
 * "waiting for the rain", "tomorrow the rain will come",
 * "if the river rises". Summoning the bed now puts weather under a
 * line that is only hoping or predicting it.
 */
function occurrenceNotYet(text: string, keyword: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 42), index);
  const after = text.slice(index + keyword.length, index + keyword.length + 24);
  if (/\b(?:waiting|waited|awaiting|awaited|hoping|hoped|praying|prayed|longing|longed)\s+for\s+(?:the\s+)?$/.test(before)) return true;
  if (/\b(?:if|whether)\s+(?:the\s+)?$/.test(before)) return true;
  if (/\btomorrow\b[^.!?]*$/.test(before)) return true;
  if (/^\s+(?:will|would|shall)\b/.test(after)) return true;
  return false;
}

interface KeywordState {
  /** A present mention stands after any ended/negated mention. */
  present: boolean;
  /** The last word on this sound is that it ended or never came. */
  ended: boolean;
}

/**
 * Read one keyword's truth across the whole line. Occurrences inside
 * a metaphor span ("waves of anger") do not count either way, so a
 * literal mention later in the same line still sounds.
 */
function keywordState(
  text: string,
  keyword: string,
  metaphorSpans: readonly (readonly [number, number])[] = [],
): KeywordState {
  let lastPresent = -1;
  let lastEnded = -1;
  for (const index of keywordOccurrences(text, keyword)) {
    if (metaphorSpans.some(([a, b]) => index >= a && index < b)) continue;
    if (occurrenceEnded(text, keyword, index) || occurrenceNegated(text, keyword, index)) {
      lastEnded = index;
    } else if (!occurrenceNotYet(text, keyword, index)) {
      lastPresent = index;
    }
  }
  return {
    present: lastPresent > lastEnded,
    ended: lastEnded > lastPresent,
  };
}

/**
 * Metaphor/idiom uses must not summon a literal bed (Alisha
 * 2026-12-24: illogical sound that does not match the scene).
 * "An ocean of data", "waves of anger", "the market crashed",
 * "room for improvement", "Wall Street" are not places the
 * narration is standing in, so no bed sounds under them.
 */
const BED_METAPHORS: Partial<Record<Exclude<AmbienceBedKind, 'none'>, RegExp>> = {
  ocean: /\b(?:ocean|sea|waves?)\s+of\b|\bsea\s+change\b/,
  river: /\b(?:river|stream)\s+of\b/,
  rain: /\brain\s+of\b|\brain\s+check\b/,
  forest: /\b(?:forest|jungle)\s+of\b/,
  wind: /\bwind\s+of\b/,
  crowd: /\bcrowd\s+of\b/,
  fire: /\b(?:fire|flames?)\s+(?:of|in)\b/,
  city: /\bwall\s+street\b|\b(?:stock|share|job|housing|property|labou?r)\s+market\b|\bmarket\s+(?:crashed|crash|rose|fell|dropped|surged|rewards?|share)\b/,
  room: /\broom\s+for\b|\bbox\s+office\b/,
};

interface BedMatch {
  bed: Exclude<AmbienceBedKind, 'none'>;
  score: number;
  keywords: string[];
}

function matchBed(caption: string): BedMatch | null {
  const text = caption.toLowerCase();
  let best: BedMatch | null = null;
  for (const bed of BED_PRIORITY) {
    // Metaphor spans silence only the mention inside them; a literal
    // mention later in the line ("waves of anger, then ocean waves
    // hit the shore") still summons the bed.
    const metaphor = BED_METAPHORS[bed];
    const metaphorSpans: [number, number][] = metaphor
      ? [...text.matchAll(new RegExp(metaphor.source, 'g'))].map(
          (m) => [m.index, m.index + m[0].length] as [number, number],
        )
      : [];
    const keywords: string[] = [];
    let score = 0;
    for (const keyword of BED_KEYWORDS[bed]) {
      if (!keywordState(text, keyword, metaphorSpans).present) continue;
      keywords.push(keyword);
      score += keyword.includes(' ') ? 2 : 1;
    }
    // Strictly greater keeps the earlier (higher-priority) bed on ties.
    if (score > 0 && (best === null || score > best.score)) {
      best = { bed, score, keywords };
    }
  }
  return best;
}

function bedLevelDb(
  bed: Exclude<AmbienceBedKind, 'none'>,
  input: AmbienceSegmentInput,
  persisted: boolean,
): number {
  let level = BED_BASE_LEVEL_DB[bed];
  const energy = energy01(input.energy);
  level += (energy - 0.5) * 4; // ±2 dB with scene energy
  if (input.tone === 'calm' || input.tone === 'somber') level -= 2;
  if (input.tone === 'dramatic' || input.tone === 'tense') level += 1;
  if (input.arc === 'climax') level += 2;
  if (input.arc === 'closing') level -= 2;
  if (persisted) level -= 1; // a carried-over bed settles slightly lower
  const ceiling = input.hasVoice === false
    ? BED_MAX_LEVEL_DB_NO_VOICE
    : BED_MAX_LEVEL_DB;
  return r1(clamp(level, BED_MIN_LEVEL_DB, ceiling));
}

/**
 * Decide the ambience bed for one segment. Pass the previous segment's
 * decision (or use planAmbienceContinuity) so continuity rules apply:
 * an unmarked segment inherits the running bed, the same bed persists
 * with no re-fade, and a changed bed crossfades — never an abrupt cut.
 */
export function decideAmbience(
  input: AmbienceSegmentInput,
  previous?: AmbienceDecision | null,
): AmbienceDecision {
  const duration = Number.isFinite(input.durationSec) ? input.durationSec : 0;
  const previousBed: AmbienceBedKind = previous?.bed ?? 'none';
  const base = {
    segmentId: input.id,
    previousBed,
    silenceRequested: false,
    matchedKeywords: [] as string[],
  };

  if (duration <= 0) {
    return {
      ...base, bed: 'none', levelDb: null, fadeInSec: 0, fadeOutSec: 0,
      crossfadeSec: 0, continuity: 'silent', confidence: 1,
      reason: 'zero-duration segment carries no bed',
    };
  }

  if (requestsSilence(input.caption)) {
    return {
      ...base, bed: 'none', levelDb: null, fadeInSec: 0,
      // A running bed eases out into the silence; it never hard-cuts.
      fadeOutSec: previousBed === 'none' ? 0 : r3(Math.min(1.5, Math.max(MIN_FADE_SEC, duration / 3))),
      crossfadeSec: 0,
      continuity: previousBed === 'none' ? 'silent' : 'fade-out',
      confidence: 1, silenceRequested: true,
      reason: 'explicit silence request overrides ambience',
    };
  }

  const match = matchBed(input.caption ?? '');

  // The line says the running bed itself ended ("then the rain
  // stopped"): ease it out instead of persisting it under dry words.
  if (!match && previousBed !== 'none') {
    const text = (input.caption ?? '').toLowerCase();
    const ended = BED_KEYWORDS[previousBed].some(
      (keyword) => keywordState(text, keyword).ended,
    );
    if (ended) {
      return {
        ...base, bed: 'none', levelDb: null, fadeInSec: 0,
        fadeOutSec: r3(Math.min(1.5, Math.max(MIN_FADE_SEC, duration / 3))),
        crossfadeSec: 0, continuity: 'fade-out', confidence: 0.9,
        reason: `caption ends the ${previousBed} bed; it eases out`,
      };
    }
  }

  let bed: AmbienceBedKind;
  let confidence: number;
  let reason: string;
  let persisted = false;

  if (match) {
    bed = match.bed;
    confidence = r3(clamp(0.55 + match.score * 0.15, 0, 0.97));
    reason = `caption keywords: ${match.keywords.join(', ')}`;
    base.matchedKeywords = match.keywords;
  } else if (previousBed !== 'none') {
    // No location cue in this segment: keep the running bed rather than
    // dropping to dry narration and re-entering later.
    bed = previousBed;
    persisted = true;
    confidence = 0.45;
    reason = 'no location cue; previous bed persists for continuity';
  } else if (input.tone === 'somber' || input.tone === 'mysterious') {
    bed = 'night';
    confidence = 0.3;
    reason = `${input.tone} tone with no location cue; faint night bed`;
  } else {
    return {
      ...base, bed: 'none', levelDb: null, fadeInSec: 0, fadeOutSec: 0,
      crossfadeSec: 0, continuity: 'silent', confidence: 0.6,
      reason: 'no ambience cue in caption or tone',
    };
  }

  const levelDb = bedLevelDb(bed as Exclude<AmbienceBedKind, 'none'>, input, persisted);
  // Fades fit inside the segment but never drop below the minimum
  // unless the segment itself is shorter than that.
  const fadeCap = Math.max(0, Math.min(duration / 2, 2.5));
  const fade = (wanted: number): number =>
    r3(clamp(wanted, Math.min(MIN_FADE_SEC, fadeCap), Math.max(fadeCap, 0)));

  if (previousBed === bed) {
    return {
      ...base, bed, levelDb, fadeInSec: 0, fadeOutSec: fade(1),
      crossfadeSec: 0, continuity: 'persist', confidence,
      reason: persisted ? reason : `same bed as previous segment; ${reason}`,
    };
  }
  if (previousBed !== 'none') {
    const crossfadeSec = fade(
      input.arc === 'climax' ? DEFAULT_CROSSFADE_SEC * 0.7 : DEFAULT_CROSSFADE_SEC,
    );
    return {
      ...base, bed, levelDb, fadeInSec: crossfadeSec, fadeOutSec: fade(1),
      crossfadeSec, continuity: 'crossfade', confidence,
      reason: `bed change ${previousBed} -> ${bed}; ${reason}`,
    };
  }
  return {
    ...base, bed, levelDb,
    fadeInSec: fade(input.arc === 'opening' ? 2 : 1.2),
    fadeOutSec: fade(input.arc === 'closing' ? 2 : 1),
    crossfadeSec: 0, continuity: 'start', confidence, reason,
  };
}

/**
 * Plan beds for a whole sequence with continuity: same bed persists,
 * changes crossfade (the outgoing segment's fade-out is lengthened to
 * cover the crossfade), silence eases the bed out, and the final bed
 * always fades out at the end. No boundary is ever abrupt.
 */
export function planAmbienceContinuity(
  segments: readonly AmbienceSegmentInput[],
): AmbienceDecision[] {
  const decisions: AmbienceDecision[] = [];
  let previous: AmbienceDecision | null = null;
  for (const segment of segments) {
    const decision = decideAmbience(segment, previous);
    if (decision.continuity === 'crossfade' && previous && decisions.length > 0) {
      const outgoing = decisions[decisions.length - 1];
      outgoing.fadeOutSec = r3(Math.max(outgoing.fadeOutSec, decision.crossfadeSec));
    }
    decisions.push(decision);
    previous = decision;
  }
  const last = decisions[decisions.length - 1];
  if (last && last.bed !== 'none') {
    const duration = segments[segments.length - 1].durationSec;
    const cap = Number.isFinite(duration) ? Math.max(0, duration / 2) : 0;
    last.fadeOutSec = r3(clamp(Math.max(last.fadeOutSec, 1.2), 0, Math.max(cap, MIN_FADE_SEC)));
  }
  return decisions;
}

/* ------------------------------------------------------------------ */
/* SFX placement sync                                                  */
/* ------------------------------------------------------------------ */

export type SfxCueKind =
  | 'impact'
  | 'whoosh'
  | 'click'
  | 'chime'
  | 'pop'
  | 'riser'
  | 'stinger'
  | 'foley'
  | 'accent';

export interface VisualBeat {
  /** Seconds from segment start. */
  timeSec: number;
  /** e.g. 'cut', 'zoom', 'reveal', 'impact', 'text', 'number'. */
  kind?: string;
  /** 0..1 visual intensity; defaults to 0.5. */
  intensity?: number;
  /** Explicit editorial priority; higher wins budget/spacing contests. */
  priority?: number;
  /** Force a specific cue sound instead of mapping from `kind`. */
  cueKind?: SfxCueKind;
  label?: string;
}

export interface CaptionWordTiming {
  word: string;
  startSec: number;
  endSec?: number;
  /** Emphasized words / narration keywords a cue must not mask. */
  emphasized?: boolean;
  keyword?: boolean;
}

export interface SfxSegmentInput {
  caption?: string;
  durationSec: number;
  /** 0..1; drives cue budget and minimum spacing. Defaults to 0.5. */
  energy?: number;
  beats: readonly VisualBeat[];
  words?: readonly CaptionWordTiming[];
  /** Hard cap on cues, applied on top of the computed budget. */
  maxCues?: number;
  /** Override the energy-derived minimum spacing between cues. */
  minSpacingSec?: number;
}

export interface PlacedSfxCue {
  timeSec: number;
  /** The visual beat this cue was placed for. */
  beatTimeSec: number;
  /** timeSec - beatTimeSec; non-zero when shifted off a keyword. */
  offsetSec: number;
  kind: SfxCueKind;
  priority: number;
  intensity: number;
  /** dB under the voice (negative), bounded per cue kind. */
  levelDb: number;
  shiftedOffKeyword: boolean;
  label?: string;
}

export type SfxDropReason =
  | 'silence'
  | 'budget'
  | 'spacing'
  | 'keyword-mask'
  | 'out-of-range';

export interface DroppedSfxBeat {
  beatTimeSec: number;
  reason: SfxDropReason;
}

export interface SfxPlan {
  cues: PlacedSfxCue[];
  /** Cue budget the segment was allowed (0 under silence). */
  budget: number;
  minSpacingSec: number;
  silenceRequested: boolean;
  dropped: DroppedSfxBeat[];
}

/** How far a cue may move from its beat to dodge a keyword. */
const MAX_CUE_SHIFT_SEC = 0.75;
/** Protected window around an emphasized word start. */
const KEYWORD_GUARD_BEFORE_SEC = 0.05;
const KEYWORD_GUARD_AFTER_SEC = 0.35;

const BEAT_CUE_KIND: Record<string, SfxCueKind> = {
  cut: 'whoosh', transition: 'whoosh', zoom: 'whoosh', pan: 'whoosh',
  whip: 'whoosh', slide: 'whoosh',
  reveal: 'chime', appear: 'pop', highlight: 'chime',
  impact: 'impact', hit: 'impact', slam: 'impact', drop: 'impact',
  text: 'click', number: 'pop', chart: 'pop', list: 'click',
  build: 'riser', climax: 'stinger', sting: 'stinger',
  foley: 'foley', step: 'foley', door: 'foley',
};

const CUE_BASE_LEVEL_DB: Record<SfxCueKind, number> = {
  impact: -10, stinger: -11, riser: -14, whoosh: -16,
  chime: -15, pop: -17, click: -19, foley: -18, accent: -16,
};

/** Cue budget from duration and energy: denser scenes earn more cues. */
export function sfxBudget(durationSec: number, energy?: number): number {
  if (!Number.isFinite(durationSec) || durationSec < 1) return 0;
  const e = energy01(energy);
  const secondsPerCue = e >= 0.66 ? 2.5 : e >= 0.33 ? 4 : 6;
  return clamp(Math.round(durationSec / secondsPerCue), 1, 8);
}

function defaultMinSpacing(energy: number): number {
  return energy >= 0.66 ? 0.9 : energy >= 0.33 ? 1.2 : 1.6;
}

interface CueCandidate {
  beat: VisualBeat;
  kind: SfxCueKind;
  priority: number;
  intensity: number;
  index: number;
}

/**
 * Place SFX cues on visual beats for one segment.
 *
 * Candidates compete by priority (explicit priority, then intensity);
 * winners are accepted greedily subject to the duration/energy budget
 * and minimum spacing, then returned in time order. A cue whose attack
 * would land on an emphasized narration keyword is shifted just past
 * the word start (or just before it) within MAX_CUE_SHIFT_SEC; if no
 * clean spot exists near the beat, the cue is dropped rather than
 * masking the narration. Silence requests drop every cue.
 */
export function planSfxCues(input: SfxSegmentInput): SfxPlan {
  const duration = Number.isFinite(input.durationSec) ? input.durationSec : 0;
  const energy = energy01(input.energy);
  const minSpacingSec = r3(
    input.minSpacingSec !== undefined && Number.isFinite(input.minSpacingSec)
      ? clamp(input.minSpacingSec, 0.1, 10)
      : defaultMinSpacing(energy),
  );
  const silenceRequested = requestsSilence(input.caption ?? '');

  let budget = sfxBudget(duration, energy);
  if (input.maxCues !== undefined && Number.isFinite(input.maxCues)) {
    budget = Math.min(budget, Math.max(0, Math.floor(input.maxCues)));
  }
  if (silenceRequested) budget = 0;

  const dropped: DroppedSfxBeat[] = [];
  const candidates: CueCandidate[] = [];
  input.beats.forEach((beat, index) => {
    if (!Number.isFinite(beat.timeSec) || beat.timeSec < 0 || beat.timeSec >= duration) {
      dropped.push({ beatTimeSec: r3(beat.timeSec), reason: 'out-of-range' });
      return;
    }
    if (silenceRequested) {
      dropped.push({ beatTimeSec: r3(beat.timeSec), reason: 'silence' });
      return;
    }
    const intensity = clamp(beat.intensity ?? 0.5, 0, 1);
    candidates.push({
      beat,
      kind: beat.cueKind ?? BEAT_CUE_KIND[(beat.kind ?? '').toLowerCase()] ?? 'accent',
      priority: beat.priority !== undefined && Number.isFinite(beat.priority)
        ? beat.priority
        : intensity,
      intensity,
      index,
    });
  });

  // Priority order: explicit priority, then intensity, then earliest
  // beat, then input order — fully deterministic.
  candidates.sort((a, b) =>
    b.priority - a.priority ||
    b.intensity - a.intensity ||
    a.beat.timeSec - b.beat.timeSec ||
    a.index - b.index,
  );

  const protectedStarts = (input.words ?? [])
    .filter((word) => (word.emphasized || word.keyword) && Number.isFinite(word.startSec))
    .map((word) => word.startSec)
    .sort((a, b) => a - b);

  const masksKeyword = (timeSec: number): number | null => {
    for (const start of protectedStarts) {
      if (timeSec >= start - KEYWORD_GUARD_BEFORE_SEC &&
          timeSec <= start + KEYWORD_GUARD_AFTER_SEC) {
        return start;
      }
    }
    return null;
  };

  /** Find a clean time near the beat, preferring just after the word. */
  const resolveTime = (beatTime: number): number | null => {
    const latest = duration - 0.15;
    let time = clamp(beatTime, 0.03, Math.max(0.03, latest));
    for (let attempt = 0; attempt < 4; attempt++) {
      const start = masksKeyword(time);
      if (start === null) {
        return Math.abs(time - beatTime) <= MAX_CUE_SHIFT_SEC ? time : null;
      }
      const after = start + KEYWORD_GUARD_AFTER_SEC + 0.08;
      const before = start - KEYWORD_GUARD_BEFORE_SEC - 0.15;
      if (after <= latest && after - beatTime <= MAX_CUE_SHIFT_SEC) {
        time = after;
      } else if (before >= 0.03 && beatTime - before <= MAX_CUE_SHIFT_SEC) {
        time = before;
      } else {
        return null;
      }
    }
    return masksKeyword(time) === null ? time : null;
  };

  const accepted: PlacedSfxCue[] = [];
  for (const candidate of candidates) {
    const beatTimeSec = r3(candidate.beat.timeSec);
    if (accepted.length >= budget) {
      dropped.push({ beatTimeSec, reason: 'budget' });
      continue;
    }
    const resolved = resolveTime(candidate.beat.timeSec);
    if (resolved === null) {
      dropped.push({ beatTimeSec, reason: 'keyword-mask' });
      continue;
    }
    const timeSec = r3(resolved);
    if (accepted.some((cue) => Math.abs(cue.timeSec - timeSec) < minSpacingSec)) {
      dropped.push({ beatTimeSec, reason: 'spacing' });
      continue;
    }
    accepted.push({
      timeSec,
      beatTimeSec,
      offsetSec: r3(timeSec - beatTimeSec),
      kind: candidate.kind,
      priority: candidate.priority,
      intensity: candidate.intensity,
      levelDb: r1(clamp(
        CUE_BASE_LEVEL_DB[candidate.kind] + (candidate.intensity - 0.5) * 6,
        -24, -6,
      )),
      shiftedOffKeyword: Math.abs(timeSec - beatTimeSec) > 0.001,
      label: candidate.beat.label,
    });
  }

  accepted.sort((a, b) => a.timeSec - b.timeSec);
  dropped.sort((a, b) => a.beatTimeSec - b.beatTimeSec);
  return { cues: accepted, budget, minSpacingSec, silenceRequested, dropped };
}

/* ------------------------------------------------------------------ */
/* Transition sounds                                                   */
/* ------------------------------------------------------------------ */

export type TransitionSoundKind = 'whoosh' | 'stinger' | 'riser' | 'none';

export interface TransitionSoundInput {
  /** Arc phase of the incoming segment. */
  arc?: AudioArcPhase;
  previousArc?: AudioArcPhase;
  tone?: AudioTone;
  previousTone?: AudioTone;
  /** true, or 0..1 strength of the topic change across the cut. */
  topicShift?: boolean | number;
  chapterBoundary?: boolean;
  /** 0..1 energy of the incoming segment; defaults to 0.5. */
  energy?: number;
  /** Caption of either side; checked for silence requests. */
  caption?: string;
}

export interface TransitionSoundDecision {
  kind: TransitionSoundKind;
  /** Start relative to the cut; negative is a pre-lap before the cut. */
  startOffsetSec: number;
  /** Where the sound peaks relative to the cut (0 = on the cut). */
  peakOffsetSec: number;
  durationSec: number;
  /** dB under the voice (negative), bounded; null when kind is none. */
  levelDb: number | null;
  silenceRequested: boolean;
  reason: string;
}

const TRANSITION_LEVEL_BOUNDS: Record<Exclude<TransitionSoundKind, 'none'>, [number, number]> = {
  whoosh: [-22, -12],
  riser: [-20, -10],
  stinger: [-18, -8],
};

/**
 * Decide the sound across a cut. Chapter boundaries get a stinger
 * peaking on the cut; a strong topic shift into a rising/climax arc
 * gets a riser that pre-laps and lands on the cut; a moderate shift
 * gets a soft whoosh straddling the cut; a seamless continuation
 * (same arc/tone, no shift) gets nothing. Silence always wins.
 */
export function decideTransitionSound(input: TransitionSoundInput): TransitionSoundDecision {
  const silenceRequested = requestsSilence(input.caption ?? '');
  const none = (reason: string): TransitionSoundDecision => ({
    kind: 'none', startOffsetSec: 0, peakOffsetSec: 0, durationSec: 0,
    levelDb: null, silenceRequested, reason,
  });
  if (silenceRequested) return none('explicit silence request; no transition sound');

  const shift = input.topicShift === true
    ? 1
    : typeof input.topicShift === 'number'
      ? clamp(input.topicShift, 0, 1)
      : 0;
  const energy = energy01(input.energy);
  const level = (kind: Exclude<TransitionSoundKind, 'none'>, base: number): number => {
    const [lo, hi] = TRANSITION_LEVEL_BOUNDS[kind];
    return r1(clamp(base + (energy - 0.5) * 4, lo, hi));
  };

  if (input.chapterBoundary) {
    if (input.arc === 'rising' || input.arc === 'climax') {
      return {
        kind: 'riser', startOffsetSec: -1.1, peakOffsetSec: 0,
        durationSec: 1.25, levelDb: level('riser', -13),
        silenceRequested, reason: 'chapter boundary into rising arc; riser lands on cut',
      };
    }
    return {
      kind: 'stinger', startOffsetSec: -0.12, peakOffsetSec: 0,
      durationSec: 0.9, levelDb: level('stinger', -12),
      silenceRequested, reason: 'chapter boundary; stinger peaks on cut',
    };
  }

  const arcEscalates =
    (input.arc === 'climax' && input.previousArc !== 'climax') ||
    (input.arc === 'rising' && input.previousArc === 'opening');
  if (arcEscalates && shift >= 0.3) {
    return {
      kind: 'riser', startOffsetSec: -0.9, peakOffsetSec: 0,
      durationSec: 1.05, levelDb: level('riser', -14),
      silenceRequested, reason: 'arc escalation with topic shift; riser pre-laps to cut',
    };
  }
  if (shift >= 0.7) {
    return {
      kind: 'whoosh', startOffsetSec: -0.45, peakOffsetSec: 0.05,
      durationSec: 0.8, levelDb: level('whoosh', -15),
      silenceRequested, reason: 'strong topic shift; whoosh straddles cut',
    };
  }
  if (shift >= 0.3) {
    return {
      kind: 'whoosh', startOffsetSec: -0.35, peakOffsetSec: 0.05,
      durationSec: 0.65, levelDb: level('whoosh', -18),
      silenceRequested, reason: 'moderate topic shift; soft whoosh pre-lap',
    };
  }
  if (input.tone && input.previousTone && input.tone !== input.previousTone && shift > 0) {
    return {
      kind: 'whoosh', startOffsetSec: -0.3, peakOffsetSec: 0.05,
      durationSec: 0.6, levelDb: level('whoosh', -19),
      silenceRequested, reason: 'tone change across cut; faint whoosh pre-lap',
    };
  }
  return none('seamless continuation; no transition sound');
}
