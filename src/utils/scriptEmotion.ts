/**
 * scriptEmotion — emotion-arc intelligence for narration scripts.
 *
 * Pure, deterministic, lexicon-based scoring (no AI model, no I/O): each
 * caption/sentence gets a valence (-1..1), arousal (0..1), a dominant
 * emotion label and an intensity, with negation flipping/dampening
 * ("not happy", "no longer afraid"), intensifiers/diminishers ("deeply",
 * "slightly"), rhetorical-question and warning boosts, and context
 * smoothing across the script (carryover with decay) so PulseCut / music /
 * grading engines can follow the emotional arc: turning points, climax
 * position and overall arc shape (rising, falling, U-shaped, ...).
 *
 * English lexicon; unknown words simply contribute nothing (neutral).
 */

export type EmotionLabel =
  | 'joy' | 'hope' | 'calm' | 'wonder' | 'awe' | 'love'
  | 'sorrow' | 'fear' | 'anger' | 'disgust' | 'tension' | 'neutral';

export type ArcShape =
  | 'rising' | 'falling' | 'U-shaped' | 'inverted-U'
  | 'climax-at-end' | 'volatile' | 'flat' | 'steady';

export interface EmotionHit {
  word: string;
  emotion: EmotionLabel;
  valence: number;
  arousal: number;
  weight: number;
  negated: boolean;
  modifier: number;
}

export interface SentenceEmotion {
  index: number;
  text: string;
  /** Context-smoothed valence, -1 (very negative) .. 1 (very positive). */
  valence: number;
  /** Context-smoothed arousal, 0 (still) .. 1 (highly activated). */
  arousal: number;
  /** Valence/arousal of this sentence alone, before carryover smoothing. */
  rawValence: number;
  rawArousal: number;
  emotion: EmotionLabel;
  /** 0..1 strength of the emotional signal. */
  intensity: number;
  /** Normalised per-emotion scores; sums to ~1. */
  scores: Record<EmotionLabel, number>;
  hits: EmotionHit[];
  rhetoricalQuestion: boolean;
  warning: boolean;
  exclamation: boolean;
  /** True when the label/valence is mostly inherited from the previous line. */
  carriedOver: boolean;
}

export interface TurningPoint {
  index: number;
  kind: 'peak' | 'valley' | 'shift';
  from: EmotionLabel;
  to: EmotionLabel;
  deltaValence: number;
}

export interface EmotionArcSummary {
  shape: ArcShape;
  meanValence: number;
  meanArousal: number;
  /** Valence slope per sentence (least squares). */
  trend: number;
  valenceRange: number;
  dominantEmotion: EmotionLabel;
  startEmotion: EmotionLabel;
  endEmotion: EmotionLabel;
  peakIndex: number;
  valleyIndex: number;
  climaxIndex: number;
  turningPoints: TurningPoint[];
}

export interface EmotionArc {
  sentences: SentenceEmotion[];
  arc: EmotionArcSummary;
}

export type PrevEmotion =
  | Pick<SentenceEmotion, 'valence' | 'arousal' | 'emotion' | 'intensity'>
  | null
  | undefined;

/* ------------------------------------------------------------------ lexicon */

/** [defaultValence, defaultArousal, words]; trailing '!' = strong, '~' = weak. */
const LEXICON: Record<Exclude<EmotionLabel, 'neutral'>, [number, number, string]> = {
  joy: [0.78, 0.62, 'happy joy joyful! delight delighted laugh laughter smile smiling cheerful glad celebrate celebration triumph triumphant wonderful beautiful bright sunny playful dance dancing sing singing alive free freedom grateful gratitude merry bliss! ecstatic! elated proud pride success successful win winning victory golden radiant sparkle sparkling fun funny humour humor witty charming lovely sweet pleasant enjoy enjoyed pleasure'],
  hope: [0.62, 0.45, 'hope hopeful promise promised dawn tomorrow dream dreams future grow growing growth heal healing return returning rise rising rebuild rebuilt survive survival resilient courage brave bravery possible possibility seed seeds spring bloom blooming light sunrise beginning beginnings renew renewal recover recovery overcome endure enduring faith believe believing wish wishes opportunity chance chances save saved rescue rescued relief relieved improve improving progress forward onward'],
  calm: [0.45, 0.18, 'calm calmly quiet quietly gentle gently peaceful peace still stillness soft softly safe safety rest resting breathe breathing slow slowly serene serenity silence~ silent~ tender tenderness soothe soothing relaxed relax ease easy tranquil harmony harmonious balance balanced steady steadiness patient patience trust trusting accept acceptance surrender release released let'],
  wonder: [0.42, 0.55, 'wonder wondering curious curiosity mystery mysterious strange unknown discover discovery discoverer explore exploring exploration vast endless deep depths hidden secret secrets ancient distant glow glowing glimmer shimmer shimmering drift drifting float floating wander wandering gaze gazing stare staring question questions riddle enigma peculiar eerie~ magical magic enchanted dreamlike surreal otherworldly abyssal'],
  awe: [0.68, 0.72, 'awe awesome magnificent majestic breathtaking! immense colossal sacred sublime overwhelming towering infinite infinity eternity eternal grandeur glorious glory spectacular stunning astonishing astounding marvel marvelous wondrous monumental cosmic celestial divine holy reverence humbling vastness enormity gigantic mammoth titanic'],
  love: [0.72, 0.38, 'love loved loving beloved mother father daughter son child children family embrace hugging hug kiss kisses dear darling heart hearts together care caring warmth warm affectionate affection devoted devotion cherish cherished letter~ letters~ home~ friend friends friendship companion companions bond bonds unity united belong belonging welcome welcoming kindness kind generous generosity compassion compassionate empathy'],
  sorrow: [-0.72, 0.35, 'sorrow sorrowful grief grieving sad sadness unhappy loss lost lose losing died death dead dying gone empty emptiness alone lonely loneliness tears tear crying cry weep weeping mourning mourn goodbye farewell missing miss missed broken pain painful suffering suffer suffered hunger hungry poverty poor faded grave graves widow orphan abandoned abandonment forgotten forget regret regrets shame ashamed guilt guilty disappointment disappointed hopeless despair desperate desperation miserable misery heartbreak heartbroken ache aching wound wounds scar scars'],
  fear: [-0.74, 0.82, 'fear fears afraid terrified! terror! horror! horrifying panic panicked scream screamed screaming dark~ darkness danger dangerous threat threatened threatening drown drowning sinking sink predator predators shark sharks storm storms trapped trap abyss nightmare nightmares vanish vanished disappear disappeared crushing crush suffocating choke choking trembling shiver shivering dread dreadful fright frightened scared scary eerie haunted ghost ghosts shadow shadows looming menace menacing perilous deadly fatal kill killed killing blood bloody wound~'],
  anger: [-0.72, 0.8, 'anger angry furious! rage! raging injustice unjust cruel cruelty betray betrayed betrayal destroy destroyed destruction war wars violence violent greed greedy blame blamed outrage outraged protest protests fight fighting attack attacked enemy enemies hate hated hatred revenge vengeance punish punishment oppression oppressed exploit exploited corrupt corruption liar lies lying steal stolen theft robbed invasion invade conquer conquered'],
  disgust: [-0.68, 0.55, 'disgust disgusting rotten rot filth filthy pollution polluted toxic waste decay decaying corpse corpses stink stinking poison poisoned poisonous contaminated contamination ugly vile revolting repulsive sewage sludge plastic~ oil~ spill spills garbage trash dirty dirt foul nauseating sickening depraved perverse'],
  tension: [-0.42, 0.72, 'tension tense urgent urgency suddenly race racing chase chasing edge cliff cliffs fragile unstable collapse collapsing crack cracking tremble shaking alarm alarms siren sirens countdown risk risks risky peril struggle struggling beware warning warnings caution alert alerts rush rushing hurry hurried pressure pressing squeeze squeezed narrow narrowing closing approaching looming~ countdown ticking deadline desperate~ frantic frantically chaos chaotic turmoil crisis crises emergency emergencies'],
};

/** Multi-word entries, matched before single words: [phrase, emotion, valence, arousal]. */
const PHRASES: ReadonlyArray<readonly [string, EmotionLabel, number, number]> = [
  ['broken heart', 'sorrow', -0.9, 0.45],
  ['fall in love', 'love', 0.9, 0.65],
  ['watch out', 'tension', -0.55, 0.9],
  ['be careful', 'tension', -0.45, 0.7],
  ['never again', 'sorrow', -0.8, 0.6],
  ['turning point', 'wonder', 0.45, 0.6],
  ['deep sea', 'wonder', 0.45, 0.5],
  ['rise again', 'hope', 0.75, 0.55],
  ['once again', 'hope', 0.4, 0.4],
  ['at last', 'hope', 0.65, 0.45],
  ['let go', 'calm', 0.4, 0.25],
];

interface LexEntry { emotion: EmotionLabel; valence: number; arousal: number }

const WORDS = new Map<string, LexEntry>();
for (const [emotion, [valence, arousal, words]] of Object.entries(LEXICON) as
  Array<[Exclude<EmotionLabel, 'neutral'>, [number, number, string]]>) {
  for (const raw of words.split(' ')) {
    const strong = raw.endsWith('!');
    const weak = raw.endsWith('~');
    const word = strong || weak ? raw.slice(0, -1) : raw;
    if (WORDS.has(word)) continue; // first (most specific) group wins
    WORDS.set(word, {
      emotion,
      valence: strong
        ? Math.sign(valence) * Math.min(1, Math.abs(valence) * 1.18 + 0.08)
        : weak ? valence * 0.65 : valence,
      arousal: Math.min(1, strong ? arousal + 0.12 : weak ? arousal * 0.75 : arousal),
    });
  }
}
export const SCRIPT_EMOTION_LEXICON_SIZE = WORDS.size;

const INTENSIFIERS = new Map<string, number>([
  ['very', 1.4], ['extremely', 1.8], ['utterly', 1.7], ['deeply', 1.5],
  ['so', 1.3], ['truly', 1.4], ['absolutely', 1.7], ['incredibly', 1.7],
  ['completely', 1.5], ['totally', 1.5], ['desperately', 1.5], ['terribly', 1.5],
  ['painfully', 1.4], ['really', 1.3], ['most', 1.4], ['more', 1.2],
  ['always', 1.2], ['forever', 1.3], ['quite', 1.15], ['especially', 1.3],
  ['overwhelmingly', 1.7], ['intensely', 1.6], ['profoundly', 1.5],
]);
const DIMINISHERS = new Map<string, number>([
  ['slightly', 0.55], ['somewhat', 0.7], ['bit', 0.6], ['little', 0.65],
  ['barely', 0.4], ['almost', 0.75], ['faintly', 0.5], ['mildly', 0.6],
  ['rather', 0.85], ['maybe', 0.8], ['perhaps', 0.8], ['hardly', 0.45],
  ['scarcely', 0.45], ['nearly', 0.8], ['partly', 0.7],
]);
const NEGATORS = new Set([
  'not', 'no', 'never', 'neither', 'nor', 'without', 'cannot', 'nobody',
  'nothing', 'nowhere', 'none', 'non',
]);
/** Emotion a negated hit counts toward ("not happy" -> sorrow, "no longer afraid" -> calm). */
const NEGATED_AS: Record<EmotionLabel, EmotionLabel> = {
  joy: 'sorrow', hope: 'sorrow', calm: 'tension', wonder: 'neutral',
  awe: 'neutral', love: 'sorrow', sorrow: 'calm', fear: 'calm',
  anger: 'calm', disgust: 'calm', tension: 'calm', neutral: 'neutral',
};

/* ------------------------------------------------------------------ helpers */

const clamp = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
const round = (v: number): number => {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
};
const LABELS: EmotionLabel[] = [
  'joy', 'hope', 'calm', 'wonder', 'awe', 'love',
  'sorrow', 'fear', 'anger', 'disgust', 'tension', 'neutral',
];

/** Lowercase tokens; '|' marks a clause break that stops negation/modifier scope. */
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/n['’]t\b/g, ' not')
    .replace(/['’](re|ve|ll|d|s|m)\b/g, '')
    .replace(/[,;:()[\]"“”«»—–…]/g, ' | ')
    .replace(/[^a-z| ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** Light stemming candidates so smiling/hopes/tears find smile/hope/tear. */
function lookup(word: string): LexEntry | undefined {
  const direct = WORDS.get(word);
  if (direct) return direct;
  const candidates: string[] = [];
  if (word.endsWith('ies') && word.length > 4) candidates.push(`${word.slice(0, -3)}y`);
  if (word.endsWith('ing') && word.length > 5) {
    candidates.push(word.slice(0, -3), `${word.slice(0, -3)}e`,
      word.slice(0, -4)); // running -> run
  }
  if (word.endsWith('ed') && word.length > 4) {
    candidates.push(word.slice(0, -2), word.slice(0, -1), word.slice(0, -3));
  }
  if (word.endsWith('ly') && word.length > 4) candidates.push(word.slice(0, -2));
  if (word.endsWith('es') && word.length > 3) candidates.push(word.slice(0, -2));
  if (word.endsWith('s') && word.length > 3) candidates.push(word.slice(0, -1));
  if (word.endsWith('ness') && word.length > 6) candidates.push(word.slice(0, -4));
  if (word.endsWith('est') && word.length > 5) candidates.push(word.slice(0, -3));
  if (word.endsWith('er') && word.length > 4) candidates.push(word.slice(0, -2));
  for (const c of candidates) {
    const hit = WORDS.get(c);
    if (hit) return hit;
  }
  return undefined;
}

/** Negation count in the 3 tokens before `i` (clause breaks and but/yet stop scope). */
function negationCount(tokens: string[], i: number): number {
  let count = 0;
  for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
    const t = tokens[j];
    if (t === '|' || t === 'but' || t === 'yet' || t === 'however') break;
    if (NEGATORS.has(t)) {
      count++;
      // "no longer" / "no more" is a single negation, not two.
      if (t === 'no' && (tokens[j + 1] === 'longer' || tokens[j + 1] === 'more')) {
        // counted once already; nothing extra to add
      }
    }
  }
  return count;
}

function modifierFor(tokens: string[], i: number): number {
  let modifier = 1;
  for (let j = i - 1; j >= Math.max(0, i - 2); j--) {
    const t = tokens[j];
    if (t === '|' || t === 'but' || t === 'yet') break;
    const m = INTENSIFIERS.get(t) ?? DIMINISHERS.get(t);
    if (m !== undefined) modifier *= m;
    else if (lookup(t)) break; // another emotion word ends the scope
  }
  return clamp(modifier, 0.3, 2.2);
}

/* ------------------------------------------------------------ sentence level */

export function analyzeSentenceEmotion(
  text: string,
  prev?: PrevEmotion,
  index = 0,
): SentenceEmotion {
  const safeText = typeof text === 'string' ? text : '';
  const tokens = tokenize(safeText);
  const consumed = new Array<boolean>(tokens.length).fill(false);
  const hits: EmotionHit[] = [];

  const addHit = (word: string, entry: LexEntry, at: number): void => {
    const negated = negationCount(tokens, at) % 2 === 1;
    const modifier = modifierFor(tokens, at);
    hits.push({
      word,
      emotion: negated ? NEGATED_AS[entry.emotion] : entry.emotion,
      // Negation flips and dampens: "not happy" is unhappy, not ecstatic grief.
      // The modifier rides on `weight` only, so its effect is not squared.
      valence: round(negated ? -entry.valence * 0.8 : entry.valence),
      arousal: round(clamp(entry.arousal * (0.85 + 0.15 * modifier), 0, 1)),
      weight: round(modifier),
      negated,
      modifier: round(modifier),
    });
  };

  // Phrases first (longest match wins), then single words.
  for (const [phrase, emotion, valence, arousal] of
    [...PHRASES].sort((a, b) => b[0].length - a[0].length)) {
    const parts = phrase.split(' ');
    for (let i = 0; i + parts.length <= tokens.length; i++) {
      if (parts.every((p, k) => tokens[i + k] === p && !consumed[i + k])) {
        parts.forEach((_, k) => { consumed[i + k] = true; });
        addHit(phrase, { emotion, valence, arousal }, i);
      }
    }
  }
  tokens.forEach((token, i) => {
    // Modifier words ("deeply", "painfully") modify a hit; they are not hits.
    if (consumed[i] || token === '|' ||
        INTENSIFIERS.has(token) || DIMINISHERS.has(token)) return;
    const entry = lookup(token);
    if (entry) addHit(token, entry, i);
  });

  const rhetoricalQuestion =
    safeText.includes('?') &&
    /\b(why|how|what|when|where|who|whom|which|whose|can|could|would|is|are|do|does|did)\b/i
      .test(safeText);
  const warning =
    /\b(warning|beware|caution|watch out|danger ahead|do not|never ignore|alert)\b/i
      .test(safeText) ||
    (safeText.includes('!') && /\b(run|stop|look|listen|hurry|hide)\b/i.test(safeText));
  const exclamation = safeText.includes('!');

  let rawValence = 0;
  let rawArousal = 0.15;
  const scoreRaw = Object.fromEntries(LABELS.map((l) => [l, 0])) as Record<EmotionLabel, number>;
  if (hits.length > 0) {
    const sum = hits.reduce((acc, h) => acc + h.valence * h.weight, 0);
    rawValence = Math.tanh(sum / (1.0 + 0.4 * Math.sqrt(hits.length)));
    const weightSum = hits.reduce((acc, h) => acc + h.weight, 0);
    rawArousal = hits.reduce((acc, h) => acc + h.arousal * h.weight, 0) / weightSum;
    for (const h of hits) {
      scoreRaw[h.emotion] += h.weight * (0.4 + Math.abs(h.valence));
    }
  }
  if (rhetoricalQuestion) {
    rawArousal += 0.12;
    if (hits.length === 0) { rawValence = 0.08; scoreRaw.wonder = 0.5; }
    else scoreRaw.wonder += 0.25;
  }
  if (warning) {
    rawArousal += 0.15;
    scoreRaw.tension += 0.45;
    if (rawValence > 0) rawValence *= 0.6;
  }
  if (exclamation) rawArousal += 0.08;
  rawValence = clamp(rawValence, -1, 1);
  rawArousal = clamp(rawArousal, 0, 1);

  const totalScore = LABELS.reduce((acc, l) => acc + scoreRaw[l], 0);
  const scores = Object.fromEntries(LABELS.map((l) => [
    l, totalScore > 0 ? round(scoreRaw[l] / totalScore) : l === 'neutral' ? 1 : 0,
  ])) as Record<EmotionLabel, number>;
  let emotion: EmotionLabel = 'neutral';
  let best = 0.18; // below this the line reads as neutral
  for (const l of LABELS) {
    if (l !== 'neutral' && scoreRaw[l] > best) { best = scoreRaw[l]; emotion = l; }
  }

  // Context smoothing: emotional lines mostly speak for themselves, neutral
  // lines inherit the running mood, which decays as new lines arrive.
  let valence = rawValence;
  let arousal = rawArousal;
  let carriedOver = false;
  if (prev && Number.isFinite(prev.valence) && Number.isFinite(prev.arousal)) {
    const ownWeight = hits.length > 0 ? 0.72 : 0.3;
    valence = ownWeight * rawValence + (1 - ownWeight) * clamp(prev.valence, -1, 1);
    arousal = ownWeight * rawArousal + (1 - ownWeight) * clamp(prev.arousal, 0, 1);
    if (hits.length === 0 && prev.emotion && prev.emotion !== 'neutral' &&
        Math.abs(valence) > 0.12) {
      emotion = prev.emotion;
      carriedOver = true;
    }
  }
  valence = clamp(valence, -1, 1);
  arousal = clamp(arousal, 0, 1);
  const intensity = emotion === 'neutral' && hits.length === 0 && !carriedOver
    ? round(clamp(0.1 * arousal + (rhetoricalQuestion || warning ? 0.15 : 0), 0, 1))
    : round(clamp(0.55 * Math.abs(valence) + 0.45 * arousal, 0, 1));

  return {
    index, text: safeText,
    valence: round(valence), arousal: round(arousal),
    rawValence: round(rawValence), rawArousal: round(rawArousal),
    emotion, intensity, scores, hits,
    rhetoricalQuestion, warning, exclamation, carriedOver,
  };
}

/* ---------------------------------------------------------------- arc level */

function segmentMean(values: number[], from: number, to: number): number {
  const slice = values.slice(from, to);
  return slice.length ? slice.reduce((a, b) => a + b, 0) / slice.length : 0;
}

export function analyzeEmotionArc(captions: readonly string[]): EmotionArc {
  const list = Array.isArray(captions) ? captions : [];
  const sentences: SentenceEmotion[] = [];
  for (let i = 0; i < list.length; i++) {
    sentences.push(analyzeSentenceEmotion(list[i], sentences[i - 1], i));
  }

  if (sentences.length === 0) {
    return {
      sentences,
      arc: {
        shape: 'flat', meanValence: 0, meanArousal: 0, trend: 0, valenceRange: 0,
        dominantEmotion: 'neutral', startEmotion: 'neutral', endEmotion: 'neutral',
        peakIndex: -1, valleyIndex: -1, climaxIndex: -1, turningPoints: [],
      },
    };
  }

  const valences = sentences.map((s) => s.valence);
  const n = sentences.length;
  const meanValence = segmentMean(valences, 0, n);
  const meanArousal = segmentMean(sentences.map((s) => s.arousal), 0, n);
  const valenceRange = Math.max(...valences) - Math.min(...valences);

  // Least-squares valence trend per sentence.
  const xMean = (n - 1) / 2;
  let num = 0; let den = 0;
  valences.forEach((v, i) => { num += (i - xMean) * (v - meanValence); den += (i - xMean) ** 2; });
  const trend = den > 0 ? num / den : 0;

  // Climax = peak activation (arousal, intensity as tie-break).
  const climaxIndex = sentences.reduce((best, s, i) =>
    (s.arousal + 0.25 * s.intensity > sentences[best].arousal + 0.25 * sentences[best].intensity
      ? i : best), 0);
  const peakIndex = valences.indexOf(Math.max(...valences));
  const valleyIndex = valences.indexOf(Math.min(...valences));

  const emotionWeight = new Map<EmotionLabel, number>();
  for (const s of sentences) {
    emotionWeight.set(s.emotion, (emotionWeight.get(s.emotion) ?? 0) + 0.2 + s.intensity);
  }
  const dominantEmotion = [...emotionWeight.entries()]
    .sort((a, b) => b[1] - a[1])[0][0];

  // Turning points: smoothed-valence peaks/valleys with real prominence,
  // plus abrupt shifts (label change with a large valence jump).
  const turningPoints: TurningPoint[] = [];
  for (let i = 1; i < n - 1; i++) {
    const before = valences[i] - valences[i - 1];
    const after = valences[i + 1] - valences[i];
    const isPeak = before > 0.08 && after < -0.08;
    const isValley = before < -0.08 && after > 0.08;
    if ((isPeak || isValley) && Math.abs(before) + Math.abs(after) >= 0.3) {
      turningPoints.push({
        index: i, kind: isPeak ? 'peak' : 'valley',
        from: sentences[i - 1].emotion, to: sentences[i + 1].emotion,
        deltaValence: round(after),
      });
    }
  }
  for (let i = 1; i < n; i++) {
    const delta = valences[i] - valences[i - 1];
    if (Math.abs(delta) >= 0.5 && sentences[i].emotion !== sentences[i - 1].emotion &&
        !turningPoints.some((t) => Math.abs(t.index - i) <= 1)) {
      turningPoints.push({
        index: i, kind: 'shift',
        from: sentences[i - 1].emotion, to: sentences[i].emotion,
        deltaValence: round(delta),
      });
    }
  }
  turningPoints.sort((a, b) => a.index - b.index);

  // Arc shape from start / middle / end thirds.
  const third = Math.max(1, Math.floor(n / 3));
  const startV = segmentMean(valences, 0, third);
  const midV = segmentMean(valences, third, Math.max(third + 1, n - third));
  const endV = segmentMean(valences, n - third, n);
  const last = sentences[n - 1];
  let shape: ArcShape;
  if (valenceRange < 0.18) shape = 'flat';
  else if (midV < startV - 0.22 && midV < endV - 0.22) shape = 'U-shaped';
  else if (midV > startV + 0.22 && midV > endV + 0.22) shape = 'inverted-U';
  else if (climaxIndex === n - 1 && last.intensity >= 0.75 && last.arousal >= 0.75 &&
           last.arousal >= sentences[0].arousal + 0.2) shape = 'climax-at-end';
  else if (turningPoints.length >= 3 && valenceRange >= 0.7) shape = 'volatile';
  else if (endV - startV >= 0.3 && trend > 0) shape = 'rising';
  else if (startV - endV >= 0.3 && trend < 0) shape = 'falling';
  else shape = 'steady';

  return {
    sentences,
    arc: {
      shape,
      meanValence: round(meanValence),
      meanArousal: round(meanArousal),
      trend: round(trend),
      valenceRange: round(valenceRange),
      dominantEmotion,
      startEmotion: sentences[0].emotion,
      endEmotion: last.emotion,
      peakIndex, valleyIndex, climaxIndex,
      turningPoints,
    },
  };
}
