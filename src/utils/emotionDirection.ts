/**
 * emotionDirection — fine-grained emotion direction for PulseCut.
 *
 * Builds on scriptEmotion's lexicon arc (no AI model, deterministic)
 * and adds what a director actually needs per line:
 *  - mixed emotions: a real secondary feeling, named as a blend
 *    (joy+sorrow = bittersweet, hope+fear = anxious hope, ...),
 *  - the emotion's cause, lifted from because/when/after clauses,
 *  - an intensity curve shaped by intensifiers, punctuation, caps
 *    and repetition — not just which emotion words appear,
 *  - colour / motion / camera hints driven by intensity+valence,
 *    with camera restraint: locked unless the line is intense or
 *    a genuine turning point. A move must be earned.
 *
 * `primary`/`secondary` stay in scriptEmotion's label vocabulary so
 * downstream engines can consume them unchanged; the blend name and
 * the evidence live in `reasons`.
 */
import { analyzeEmotionArc, analyzeSentenceEmotion, type EmotionLabel } from './scriptEmotion';
import { analyzeIntention } from './sentenceIntention';

export interface FineEmotion {
  index: number;
  primary: string;
  secondary: string | null;
  mixed: boolean;
  cause: string | null;
  intensity: number; /* 0-1 */
  valence: number; /* -1..1 */
  arousal: number; /* 0..1 */
  colourHint: string;
  motionHint: string;
  cameraHint: 'locked' | 'zoom-in' | 'zoom-out' | 'slide-side' | 'slide-down' | 'slide-up';
  reasons: string[];
}

const clamp = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
const round = (v: number): number => {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
};

/** Valence sign per label, for opposing-feeling (mixed) detection. */
const SIGN: Record<string, number> = {
  joy: 1, hope: 1, calm: 1, wonder: 1, awe: 1, love: 1,
  sorrow: -1, fear: -1, anger: -1, disgust: -1, tension: -1, neutral: 0,
};

/** Named blends for the pairs a script really produces. */
const BLENDS: Record<string, string> = {
  'joy+sorrow': 'bittersweet', 'sorrow+joy': 'bittersweet',
  'love+sorrow': 'tender grief', 'sorrow+love': 'tender grief',
  'hope+fear': 'anxious hope', 'fear+hope': 'anxious hope',
  'hope+sorrow': 'hope through grief', 'sorrow+hope': 'hope through grief',
  'awe+fear': 'awed dread', 'fear+awe': 'awed dread',
  'wonder+fear': 'uneasy wonder', 'fear+wonder': 'uneasy wonder',
  'joy+fear': 'nervous joy', 'fear+joy': 'nervous joy',
  'anger+sorrow': 'grieving anger', 'sorrow+anger': 'grieving anger',
  'love+fear': 'fearful love', 'fear+love': 'fearful love',
  'calm+sorrow': 'quiet grief', 'sorrow+calm': 'quiet grief',
  'hope+tension': 'strained hope', 'tension+hope': 'strained hope',
  'joy+anger': 'defiant joy', 'anger+joy': 'defiant joy',
};

const PALETTE: Record<string, string> = {
  joy: 'warm amber-gold',
  hope: 'dawn peach and soft teal',
  calm: 'soft sage and pale blue',
  wonder: 'deep indigo-violet',
  awe: 'deep blue with a gold edge',
  love: 'warm rose and honey',
  sorrow: 'desaturated blue-grey',
  fear: 'dark teal-green, near-black shadows',
  anger: 'rust red and charcoal',
  disgust: 'sickly green-brown',
  tension: 'grey-amber, hard contrast',
  neutral: 'natural balanced colour',
};

const INTENSIFIERS = /\b(very|extremely|utterly|deeply|so|truly|absolutely|incredibly|completely|totally|desperately|terribly|painfully|really|always|forever|especially|overwhelmingly|intensely|profoundly|never|every|all)\b/gi;
const DIMINISHERS = /\b(slightly|somewhat|barely|faintly|mildly|hardly|scarcely|partly|a little|a bit|almost|perhaps|maybe)\b/gi;

/* --------------------------------------------------------------- cause */

/** Trim a clause to a readable cause phrase. */
function cleanClause(s: string): string {
  return s
    .split(/\s[—–]\s|\s+or\s+(?:a|an|the)\s/)[0]
    .replace(/\s+/g, ' ')
    .replace(/^[,;:\s—–-]+|[,;:\s.!?]+$/g, '')
    .trim()
    .slice(0, 96)
    .trim();
}

/**
 * Lift the cause clause: "afraid because the sea rose" -> "the sea rose";
 * "Because the roots slowed the waves, homes were safe" -> the because
 * clause; "when the letter arrived" / "after the storm" likewise.
 * Returns null when the line states a feeling with no stated cause —
 * inventing one would misdirect the scene.
 */
export function emotionCause(text: string): string | null {
  const t = ` ${text.replace(/\s+/g, ' ').trim()} `;
  // Leading subordinate clause: "Because/When/After/Since X, Y."
  const leading = t.match(
    /^\s*(because|when|after|since|as soon as|once)\s+(.+)/i,
  );
  if (leading) {
    // The clause ends at the comma that hands over to a new subject —
    // list commas inside it ("rent, fees and subscriptions leave
    // automatically, her account...") must not cut it short.
    const rest = leading[2];
    const handover = rest.match(
      /^(.+?),\s+(?=(?:her|his|their|the|she|he|they|it|we|you|no one|everyone|children|workers|villagers)\b)/i,
    );
    const clause = handover ? handover[1] : rest.split(',')[0];
    if (cleanClause(clause).length >= 4 && cleanClause(clause).split(' ').length >= 3) {
      return cleanClause(clause);
    }
  }
  // Trailing cause markers, strongest first.
  const trailing = t.match(
    /\b(?:because of|because|due to|thanks to|owing to|as a result of)\s+(.+?)(?:[.!?]|$)/i,
  );
  if (trailing && cleanClause(trailing[1]).length >= 3) {
    return cleanClause(trailing[1]);
  }
  const temporal = t.match(
    /\b(?:when|after|once|the moment|ever since)\s+(.+?)(?:[.!?]|$)/i,
  );
  if (temporal && cleanClause(temporal[1]).split(' ').length >= 3) {
    // Only a cause if the line actually carries a feeling/change;
    // a bare timetable ("after lunch they left") is not one. The
    // caller gates this on emotional signal; here we just return it.
    return cleanClause(temporal[1]);
  }
  // "The letter made her cry" / "the news left him afraid": causer subject.
  const made = t.match(
    /^\s*(?:the|that|this|his|her|their)?\s*([a-z][a-z' -]{2,40}?)\s+(?:made|makes|left|leaves)\s+(?:her|him|them|us|me|everyone|the \w+)\b/i,
  );
  if (made && cleanClause(made[1]).length >= 3) return cleanClause(made[1]);
  return null;
}

/* ------------------------------------------------------------- intensity */

interface IntensitySignal {
  delta: number;
  notes: string[];
}

/** Punctuation, caps, repetition and modifiers shape the curve. */
function intensitySignal(text: string): IntensitySignal {
  const notes: string[] = [];
  let delta = 0;

  const intensifiers = text.match(INTENSIFIERS)?.length ?? 0;
  if (intensifiers > 0) {
    delta += Math.min(0.18, intensifiers * 0.06);
    notes.push(`intensifier x${intensifiers}`);
  }
  const diminishers = text.match(DIMINISHERS)?.length ?? 0;
  if (diminishers > 0) {
    delta -= Math.min(0.15, diminishers * 0.06);
    notes.push(`diminisher x${diminishers}`);
  }
  const bangs = (text.match(/!/g) ?? []).length;
  if (bangs > 0) {
    delta += Math.min(0.2, 0.07 + (bangs - 1) * 0.05);
    notes.push(bangs > 1 ? `exclamation x${bangs}` : 'exclamation');
  }
  if (text.includes('?')) {
    delta += 0.04;
    notes.push('question lift');
  }
  if (/\.\.\.|…/.test(text)) {
    delta -= 0.03;
    notes.push('trailing-off softens');
  }
  // SHOUTED words (2+ letters, all caps) — a voice raised in the line.
  const caps = (text.match(/\b[A-Z]{2,}\b/g) ?? [])
    .filter((w) => !/^(I|A)$/.test(w)).length;
  if (caps > 0) {
    delta += Math.min(0.18, caps * 0.07);
    notes.push(`caps x${caps}`);
  }
  // Repetition: "again and again", "never, never", a doubled word.
  const words = text.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const seen = new Map<string, number>();
  for (const w of words) if (w.length >= 4) seen.set(w, (seen.get(w) ?? 0) + 1);
  const repeated = [...seen.entries()].filter(([, n]) => n >= 2);
  if (/\b(\w+)\s+and\s+\1\b/i.test(text) || repeated.length > 0) {
    delta += Math.min(0.14, 0.06 + repeated.length * 0.03);
    notes.push(`repetition (${repeated.map(([w]) => w).slice(0, 3).join(', ') || 'echo'})`);
  }
  return { delta, notes };
}

/* ----------------------------------------------------------------- irony */

/**
 * Narrow sarcasm read: a bright word doing bitter work ("Oh wonderful,
 * another bill"). Surface joy becomes the secondary; the felt emotion
 * is tension/sorrow. Deliberately narrow — plain joy is never flipped.
 */
function ironyOf(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    /\b(oh|well|just|how)\s+(great|wonderful|perfect|lovely|brilliant|fantastic)\b/.test(lower) &&
    /\b(another|again|bill|debt|leak|broken|empty|lost|gone|fee|fees|charge|charges|rent|price|prices|flood|storm|fail|failed|worse|empty)\b/.test(lower)
  ) || /\b(great|wonderful|perfect)\b[^.!?]*\banother\b/.test(lower);
}

/* ------------------------------------------------------------- direction */

function colourFor(primary: string, secondary: string | null, mixed: boolean,
  intensity: number, valence: number): string {
  const base = PALETTE[primary] ?? PALETTE.neutral;
  const grade = intensity >= 0.72 ? 'saturated, high contrast'
    : intensity >= 0.45 ? 'clear, moderately saturated'
    : intensity >= 0.22 ? 'muted, soft contrast'
    : 'pale, near-natural';
  if (mixed && secondary && PALETTE[secondary]) {
    // Two feelings, two colour temperatures in one frame.
    return `${base} against ${PALETTE[secondary]} (split palette), ${grade}`;
  }
  const temperature = valence <= -0.45 ? ', cooled shadows'
    : valence >= 0.45 ? ', warmed highlights' : '';
  return `${base}, ${grade}${temperature}`;
}

function motionFor(primary: string, intensity: number, arousal: number,
  valence: number, mixed: boolean): string {
  if (intensity < 0.22) return 'near-still; only ambient drift';
  if (mixed && intensity >= 0.45) {
    return 'two motions in tension: a slow push against a held, still frame';
  }
  if (arousal >= 0.75 && intensity >= 0.6) {
    return valence < 0
      ? 'urgent, unsteady movement; elements press inward'
      : 'surging upward/outward movement, released energy';
  }
  if (primary === 'sorrow' || (valence < -0.35 && arousal < 0.45)) {
    return 'slow sinking drift; movement settles and empties';
  }
  if (primary === 'fear' || primary === 'tension') {
    return 'held tension: small trembling motion, nothing resolves';
  }
  if (primary === 'hope' || primary === 'joy' || primary === 'awe') {
    return 'gentle rising drift; light and elements open outward';
  }
  if (primary === 'calm' || primary === 'love') {
    return 'slow breathing motion, soft and even';
  }
  if (primary === 'wonder') return 'slow wandering drift toward the unknown element';
  if (primary === 'anger') return 'hard, directional movement; no softening';
  return 'gentle natural motion, nothing forced';
}

const CONTRAST = /\b(but|however|yet|although|though|while|whereas|instead|rather than)\b/i;
const DESCENT = /\b(fall|falling|fell|sink|sinking|sank|down|below|into the deep|depths|drown|drowning|collapse|collapsed|descend\w*)\b/i;
const ASCENT = /\b(rise|rising|rose|lift|lifting|upward|dawn|sunrise|grow|growing|bloom|return|returning|rebuild|climb|climbing|soar)\b/i;

export function analyzeFineEmotion(captions: readonly string[]): FineEmotion[] {
  const list = (Array.isArray(captions) ? captions : [])
    .map((c) => (typeof c === 'string' ? c : ''));
  if (list.length === 0) return [];
  const arc = analyzeEmotionArc(list);

  return list.map((text, index) => {
    const s = arc.sentences[index];
    const reasons: string[] = [];

    // Rank feelings by score; neutral never counts as a feeling.
    const ranked = (Object.entries(s.scores) as Array<[EmotionLabel, number]>)
      .filter(([label, score]) => label !== 'neutral' && score > 0.04)
      .sort((a, b) => b[1] - a[1]);

    let primary: string = ranked[0]?.[0] ?? 'neutral';
    let secondary: string | null = null;
    let valence = s.valence;
    let arousal = s.arousal;

    const ironic = ironyOf(text);
    if (ironic) {
      secondary = primary === 'neutral' ? 'joy' : primary;
      primary = /\b(bill|debt|fee|fees|charge|charges|rent|price|prices)\b/i.test(text)
        ? 'tension' : 'sorrow';
      valence = -Math.max(0.35, Math.abs(valence) * 0.8);
      arousal = Math.max(arousal, 0.55);
      reasons.push(`irony: bright surface (${secondary}) over ${primary}`);
    } else if (ranked.length >= 2) {
      const [topLabel, topScore] = ranked[0];
      const [secondLabel, secondScore] = ranked[1];
      // A secondary must be a real share of the line, not a trace.
      if (secondScore >= 0.16 && secondScore >= topScore * 0.35) {
        secondary = secondLabel;
        primary = topLabel;
      }
    }

    /* Contrast-clause split: "hopeful, but deeply afraid" — each side
       of the turn carries its own feeling even when one word outweighs
       the other in the whole-line score. The line lands post-turn. */
    if (!ironic && CONTRAST.test(text)) {
      const sides = text.split(/\b(?:but|however|yet|although|though)\b/i);
      if (sides.length >= 2) {
        const before = analyzeSentenceEmotion(sides[0]).emotion;
        const after = analyzeSentenceEmotion(sides.slice(1).join(' ')).emotion;
        if (before !== 'neutral' && after !== 'neutral' && before !== after &&
            SIGN[before] !== SIGN[after]) {
          primary = after;
          secondary = before;
        }
      }
    }

    /* Undercurrent: a bright surface with a hard fact underneath
       ("earns more than her father, but borrowing for groceries"),
       and plain-language states the lexicon misses (dirty water,
       a warning with no emotion word, a superlative place). */
    const intention = analyzeIntention(text, { captions: list, index });
    if (!ironic && SIGN[primary] > 0 && !secondary &&
        /\b(borrowing|debt|leaks?|empty|empties|bills?|fees?|charges?|rent due|flood\w*|storm|cyclone|broken|lost|gone)\b/i.test(text) &&
        CONTRAST.test(text)) {
      secondary = 'tension';
      valence = Math.min(valence, 0.05);
      reasons.push('bright surface with a hard undercurrent');
    }
    if (/\b(no longer clean|not clean|dirty|polluted|filthy|contaminated)\b/i.test(text) &&
        (primary === 'calm' || primary === 'neutral' || primary === 'joy')) {
      secondary = primary === 'neutral' ? secondary : primary;
      primary = 'disgust';
      valence = Math.min(valence, -0.3);
      reasons.push('unclean state stated plainly');
    } else if (primary === 'neutral' &&
        (intention.intention === 'warning' || intention.tone === 'danger')) {
      primary = 'tension';
      valence = Math.min(valence, -0.3);
      arousal = Math.max(arousal, 0.55);
      reasons.push('warning line: tension even without an emotion word');
    } else if (primary === 'neutral' &&
        /\b(richest|greatest|vast|magnificent|grandest)\b/i.test(text)) {
      primary = 'awe';
      valence = Math.max(valence, 0.3);
      reasons.push('superlative scale reads as awe');
    }

    const opposing = secondary !== null &&
      SIGN[primary] !== 0 && SIGN[secondary] !== 0 &&
      SIGN[primary] !== SIGN[secondary];
    // Mixed means feelings in tension, not merely two pleasant ones.
    const mixed = secondary !== null && (opposing || ironic);
    if (secondary && mixed) {
      const blend = BLENDS[`${primary}+${secondary}`];
      reasons.push(blend
        ? `mixed emotion: ${blend} (${primary} + ${secondary})`
        : `mixed emotion: ${primary} with ${secondary} underneath`);
    } else if (secondary) {
      reasons.push(`secondary feeling: ${secondary}`);
    }
    if (s.carriedOver) reasons.push('feeling carried from the previous line');
    if (primary === 'neutral') reasons.push('no strong feeling stated; keep it plain');

    // Intensity curve: base strength, shaped by how the line is said.
    const signal = intensitySignal(text);
    let intensity = s.intensity + signal.delta;
    if (mixed) {
      // Opposing feelings cancel in valence but not in strength:
      // bittersweet is not mild just because it averages near zero.
      intensity += 0.1;
      intensity = Math.max(intensity, 0.48);
    }
    if (reasons.some((r) => r.includes('superlative'))) intensity = Math.max(intensity, 0.32);
    if (primary === 'tension' && intention.intention === 'warning') {
      intensity = Math.max(intensity, 0.5);
    }
    if (ironic) intensity = Math.max(intensity, 0.5);

    // Curve position: a turn or a peak against neighbours earns weight.
    const prev = arc.sentences[index - 1];
    const next = arc.sentences[index + 1];
    const isTurning = arc.arc.turningPoints.some((t) => t.index === index);
    const valenceSwing = prev ? Math.abs(s.valence - prev.valence) : 0;
    if (isTurning || valenceSwing >= 0.55) {
      intensity += 0.07;
      reasons.push('emotional turning point in the arc');
    }
    if (prev && intensity > 0.3) {
      const prevIntensity = prev.intensity;
      if (intensity >= prevIntensity + 0.22) reasons.push('intensity rising against the previous line');
      else if (intensity <= prevIntensity - 0.22) reasons.push('intensity releasing after the previous line');
    }
    if (signal.notes.length) reasons.push(`intensity shaped by ${signal.notes.join(', ')}`);
    intensity = clamp(intensity, 0, 1);
    arousal = clamp(arousal + Math.max(0, signal.delta) * 0.5, 0, 1);
    valence = clamp(valence, -1, 1);

    // Cause only when there is a feeling to explain (or a clear
    // because-clause): a timetable is not an emotional cause.
    let cause = emotionCause(text);
    if (cause && primary === 'neutral' && !/\bbecause\b/i.test(text)) cause = null;
    if (cause) reasons.push(`cause: ${cause}`);

    /* Camera restraint: locked is the default. A move needs high
       intensity, a turning point, or a clear spatial emotion
       (descent/ascent/contrast) at real strength. */
    let cameraHint: FineEmotion['cameraHint'] = 'locked';
    const isLast = index === list.length - 1 && list.length > 1;
    const releasing = prev !== undefined && prev.intensity >= 0.6 &&
      intensity <= prev.intensity - 0.18 && valence >= (prev.valence ?? 0);
    const hasPerson = /\b(she|he|her|his|they|mother|father|girl|boy|woman|man|child|children|family|heart|tears?|face|eyes)\b/i.test(text);
    if (isLast && valence > 0.15 && intensity >= 0.45 && intensity < 0.82) {
      // A warm closing line widens; it does not push in harder.
      cameraHint = 'zoom-out';
      reasons.push('camera pulls back: closing widening');
    } else if (intensity >= 0.62 && CONTRAST.test(text) && (mixed || opposing)) {
      cameraHint = 'slide-side';
      reasons.push('camera slides side: two feelings/sides held in one move');
    } else if (intensity >= 0.66 && DESCENT.test(text) && valence < -0.2) {
      cameraHint = 'slide-down';
      reasons.push('camera slides down with the descent in the line');
    } else if (intensity >= 0.66 && ASCENT.test(text) && valence > 0.2) {
      cameraHint = 'slide-up';
      reasons.push('camera slides up with the rising line');
    } else if ((intensity >= 0.72 && (hasPerson || intensity >= 0.86)) ||
        (isTurning && intensity >= 0.62 && hasPerson)) {
      // Pushing in is for a face/feeling; a strong fact stays locked.
      cameraHint = 'zoom-in';
      reasons.push('camera pushes in: intensity earns the move');
    } else if (releasing) {
      cameraHint = 'zoom-out';
      reasons.push('camera pulls back: release / closing widening');
    } else {
      reasons.push('camera locked: intensity does not earn a move');
    }
    void next;

    return {
      index,
      primary,
      secondary,
      mixed,
      cause,
      intensity: round(intensity),
      valence: round(valence),
      arousal: round(arousal),
      colourHint: colourFor(primary, secondary, mixed, intensity, valence),
      motionHint: motionFor(primary, intensity, arousal, valence, mixed),
      cameraHint,
      reasons,
    };
  });
}
