/**
 * Scene self-check + repair — PulseCut intelligence WITHOUT an AI model
 * (owner, 2026-12-22: "Can you make it without ai model").
 *
 * After PulseCut directs a scene (rule director in scriptUnderstanding.ts
 * or the optional local model) and Vector Forge picks an illustration
 * family (sentenceIllustration.ts), this pass judges each scene against
 * its sentence meaning and, where it falls short, says exactly why and
 * what to change. Deterministic, offline, explainable: every problem
 * names the evidence, every repair is concrete enough to apply
 * (repairedSubject / repairedFamilyHint / repairedCamera).
 *
 * Checks, in order:
 *  1. Negated hero — the drawn subject is the span the sentence denies
 *     ("not one big purchase…", "not the king, but the farmers").
 *     Always 'wrong'; repair is the affirmed focus.
 *  2. Subject presence — subject keywords must appear in the caption or
 *     its plain meaning (synonym-aware, lightly stemmed). Absent subject
 *     is 'wrong'; partial, vague ("salary — It") or whole-sentence
 *     subjects are 'weak' with a drawable-hero repair.
 *  3. Family fit — a generic/abstract family (editorial, pattern, icon…)
 *     for a concrete sentence is 'weak'; a specific family whose own
 *     keywords are absent while another family is clearly indicated is
 *     a mismatch. Repair hints reuse sentenceIllustration family names
 *     where one exists, else a descriptive hint (money-leaks, sea-depth).
 *  4. Emotion fit — a happy visual (joy emotion, smiling/sunny/festival
 *     subject or setting) for a sorrow/fear sentence, or the reverse.
 *  5. Camera restraint — a move must be earned by intention or caption
 *     cue, mirroring cameraFor() in scriptUnderstanding.ts (reveal /
 *     turning point zoom in, conclusion zooms out, contrast slides,
 *     journey slides down). Unearned moves repair to 'locked'.
 *  6. Repetition — same family + same setting as the previous scene.
 *     Strong when the subject also repeats; a small note when only the
 *     world/setting continues (sea-descent continuity) so framing can
 *     still be varied.
 *
 * Score is meaning match 0–1: 'good' >= 0.85, 'weak' >= 0.45, else
 * 'wrong' (a negated hero caps the score at 0.2). A 'good' scene may
 * still carry a polish repair (e.g. subject is the whole sentence).
 * Input is assumed in scene order; `family: undefined` means "not
 * chosen yet / unknown" and skips the family check, while `null`
 * means "no family" and is judged.
 */
import { analyzeIntention } from './sentenceIntention';

export interface SceneCheckInput {
  index: number;
  caption: string;
  meaning?: string;
  subject?: string;
  emotion?: string;
  intention?: string;
  family?: string | null;
  setting?: string;
  camera?: string;
}

export interface SceneCheck {
  index: number;
  score: number; /* 0-1 meaning match */
  verdict: 'good' | 'weak' | 'wrong';
  problems: string[];
  repairs: string[];
  repairedSubject: string | null;
  repairedFamilyHint: string | null;
  repairedCamera: string | null;
}

/* ---------------- text helpers ---------------- */

const STOPWORDS = new Set(
  ('a an the and or but if then else when while of at by for with about into through after over ' +
    'before between under again once here there all any both each few more most other some such no nor ' +
    'not only own same so than too very can will just should now is are was were be been being have has ' +
    'had do does did would could shall may might must it its this that these those i you he she we they ' +
    'me him her us them my your his their our who whom what which where why how as on in to from up down ' +
    'out off one two first').split(' '),
);

/** Words that describe a subject without naming a drawable thing. */
const GENERIC_SUBJECT_WORDS = new Set(
  'subject shown showing quality thing person someone something scene image illustration visual concept idea'.split(' '),
);

const VERBISH = new Set(
  ('arrives arrive dances dance descend descends drift drifts fades fade turns turn glow glows waits wait ' +
    'empties empty drain drains grow grows stop stops stay stays plug plugs becomes become paint paints ' +
    'show shows kept keep wrote write protect protects lives live survives survive crush crushes feel feels ' +
    'begins begin means mean fed feed makes make takes take goes go comes come').split(' '),
);

/** Light deterministic stemmer: leaks->leak, empties->empty, waves->wav, saving(s)->sav. */
function stem(word: string): string {
  let w = word.toLowerCase().replace(/'s$/, '');
  if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3).replace(/(.)\1$/, '$1');
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2).replace(/(.)\1$/, '$1');
  else if (w.length > 3 && w.endsWith('es')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s')) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

interface ContentWord { raw: string; stem: string }

function contentWords(text: string | undefined): ContentWord[] {
  if (!text) return [];
  const seen = new Set<string>();
  const out: ContentWord[] = [];
  for (const raw of text.toLowerCase().match(/[a-z][a-z'-]*/g) ?? []) {
    const clean = raw.replace(/^'+|'+$/g, '');
    if (!clean || STOPWORDS.has(clean)) continue;
    const s = stem(clean);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push({ raw: clean, stem: s });
  }
  return out;
}

const stemSet = (text: string | undefined): Set<string> =>
  new Set(contentWords(text).map(w => w.stem));

/** Synonym groups so "salary" can match "account", "billboard" an "advertisement". */
const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['sea', 'ocean', 'waves', 'water', 'reef', 'underwater', 'tide'],
  ['money', 'salary', 'savings', 'cash', 'coins', 'account', 'budget', 'income', 'rupees', 'dollars'],
  ['leak', 'drain', 'drip', 'leaking'],
  ['clean', 'pure', 'fresh', 'sparkle'],
  ['company', 'corporation', 'business', 'corporate'],
  ['advertisement', 'ad', 'billboard', 'poster', 'campaign'],
  ['mountain', 'peak', 'himalaya'],
  ['energy', 'power', 'electricity', 'solar', 'battery'],
  ['car', 'vehicle', 'bus', 'train', 'tram', 'bicycle', 'transportation', 'transport'],
  ['forest', 'tree', 'trees', 'nature', 'jungle'],
  ['city', 'urban', 'building', 'buildings', 'skyline', 'street', 'town'],
  ['mother', 'mom', 'amma'],
  ['purchase', 'shopping', 'buy', 'buying'],
  ['dark', 'darkness', 'black', 'shadow'],
  ['light', 'glow', 'glowing', 'sunlight', 'shine', 'bright'],
  ['sank', 'fall', 'falling', 'drop', 'dropping', 'disappointment', 'sadness', 'sorrow'],
  ['king', 'queen', 'royal', 'throne', 'palace'],
  ['farmer', 'farmers', 'crop', 'field', 'harvest'],
  ['technology', 'tech', 'computer', 'chip', 'robot', 'digital', 'device'],
  ['factory', 'industrial', 'industry', 'smokestack', 'plant'],
  ['product', 'package', 'packaging', 'bottle', 'brand', 'label'],
  ['house', 'home', 'room', 'door'],
  ['letter', 'letters', 'ribbon', 'envelope'],
];
const SYNONYMS = new Map<string, Set<string>>();
for (const group of SYNONYM_GROUPS) {
  const stems = new Set(group.map(stem));
  for (const s of stems) SYNONYMS.set(s, stems);
}

function stemMatches(s: string, haystack: Set<string>): boolean {
  if (haystack.has(s)) return true;
  const group = SYNONYMS.get(s);
  if (!group) return false;
  for (const g of group) if (haystack.has(g)) return true;
  return false;
}

/** Fraction of `needles` present (synonym-aware) in `haystack`; 1 when no needles. */
function overlapRatio(needles: readonly string[], haystack: Set<string>): number {
  if (!needles.length) return 1;
  return needles.filter(s => stemMatches(s, haystack)).length / needles.length;
}

const cleanPhrase = (s: string): string =>
  s.replace(/\s+/g, ' ').replace(/^[,;:—-]+|[,;:—-]+$/g, '').replace(/[.!?]+$/, '').trim();

/** Plain meaning without the rule director's relation prefix ("opens the story: …"). */
function meaningFocus(meaning: string | undefined): string {
  if (!meaning) return '';
  return cleanPhrase(
    meaning.replace(
      /^(opens the story|continues the same thread|shows the cause or its effect|turns against what came before|gives a concrete example|lands the main point|answers the question raised|deepens the previous point|moves the journey one step on|is the turning point)\s*:\s*/i,
      '',
    ),
  );
}

/* ---------------- concrete / family knowledge ---------------- */

/** Drawable things: a caption naming one deserves a concrete family. */
const CONCRETE = new Set(
  ('sea ocean wave reef turtle lanternfish anglerfish submarine water river forest tree mountain village ' +
    'farm field garden earth nature city building street factory industrial advertisement billboard product ' +
    'bottle package energy solar wind turbine technology computer chip robot transport bus train car bicycle ' +
    'road money salary savings account leak subscription fee snack delivery purchase coin cash budget debt ' +
    'letter mother house ribbon hand shoulder king farmer crop rain storm cloud sun sunlight star darkness ' +
    'light pressure surface guardian corporation company word clean question advertisement green').split(' ').map(stem),
);

/**
 * Family hints from caption keywords, most specific first. Names mirror
 * SentenceIllustrationFamily in sentenceIllustration.ts; money-leaks and
 * sea-depth are descriptive hints where no family exists yet.
 */
const FAMILY_HINTS: readonly { hint: string; rx: RegExp }[] = [
  { hint: 'clean-where', rx: /\bclean\s+where\b|\bwhere\b[^.?!]*\bclean\b/i },
  { hint: 'question', rx: /\bhave a question\b|\b(question|questions)\b[^.?!]*\?|\?\s*$|\b(ask|asked|wonder|wondering)\b/i },
  { hint: 'guardian-nature', rx: /\b(guardian|guardians|protect\w*|defend\w*)\b[^.?!]*\b(nature|forest|earth|planet|environment)\b|\b(nature|forest|earth|planet|environment)\b[^.?!]*\b(guardian|protect\w*)\b/i },
  { hint: 'advertisement-green', rx: /\b(advertisement|advertisements|advert|ad|ads|billboard|poster|campaign|marketing)\b|\bpaint\w*\b[^.?!]*\bgreen\b/i },
  { hint: 'product-word', rx: /\b(product|products|package|packaging|brand|brands|bottle|label)\b/i },
  { hint: 'mountains', rx: /\b(mountain|mountains|peak|peaks|himalaya\w*)\b/i },
  { hint: 'clean-transportation', rx: /\b(transportation|transport|vehicle|vehicles|electric car|bus|train|tram|bicycle|bike|traffic|road|roads|journey|travel)\b/i },
  { hint: 'clean-technology', rx: /\b(technology|technologies|tech|digital|chip|chips|circuit|software|computer|computers|ai|robot|device|devices|innovation)\b/i },
  { hint: 'clean-energy', rx: /\b(energy|power|electricity|solar|wind turbine|renewable|battery|fuel)\b/i },
  { hint: 'clean-future', rx: /\b(future|tomorrow|next generation|coming years)\b/i },
  { hint: 'industrial', rx: /\b(industrial|industry|factory|factories|manufacturing|plant|plants|smokestack|refinery)\b/i },
  { hint: 'word-corporate', rx: /\b(word|words|language|name|names)\b[^.?!]*\b(corporation|corporations|corporate|company|companies|business)\b|\b(corporation|corporations|corporate|company|companies)\b[^.?!]*\b(word|words|fond|love|name)\b/i },
  { hint: 'money-leaks', rx: /\b(salary|money|savings|account|leaks?|subscriptions?|fees?|budget|debt|coins?|cash|income|expenses?|purchase)\b/i },
  { hint: 'sea-depth', rx: /\b(sea|ocean|reef|waves?|underwater|anglerfish|lanternfish|twilight zone|submarine|turtles?|descend\w*|deeper)\b/i },
  { hint: 'landscape', rx: /\b(nature|forest|forests|tree|trees|river|lake|village|farm|field|fields|garden|earth|planet|climate|environment)\b/i },
  { hint: 'city', rx: /\b(city|cities|urban|skyline|building|buildings|town|street)\b/i },
  { hint: 'word-corporate', rx: /\b(corporation|corporations|corporate|company|companies|business|beautiful word)\b/i },
  { hint: 'clean-word', rx: /\b(clean|pure|fresh|sparkle|sparkles)\b/i },
];

function familyHintFor(caption: string, meaning: string | undefined): string | null {
  for (const text of [caption, meaningFocus(meaning)]) {
    if (!text) continue;
    for (const rule of FAMILY_HINTS) if (rule.rx.test(text)) return rule.hint;
  }
  return null;
}

/** Families that acceptably stage each hint (sea-depth may use landscape, etc.). */
const ACCEPTABLE: Record<string, readonly string[]> = {
  'sea-depth': ['sea-depth', 'landscape'],
  'landscape': ['landscape', 'sea-depth'],
  'question': ['question', 'clean-where'],
  'clean-where': ['clean-where', 'question'],
};

/** Keywords that prove a specific family belongs to this caption. */
const FAMILY_KEYWORDS: Record<string, RegExp> = {
  'word-corporate': /\b(word|corporation|corporate|company|companies|business)\b/i,
  'clean-word': /\b(clean|pure|fresh)\b/i,
  'clean-energy': /\b(energy|power|electricity|solar|renewable|battery|fuel)\b/i,
  'clean-technology': /\b(technology|tech|digital|chip|software|computer|robot|device)\b/i,
  'clean-transportation': /\b(transportation|transport|vehicle|car|bus|train|bicycle|road|journey)\b/i,
  'clean-future': /\b(future|tomorrow|generation)\b/i,
  'product-word': /\b(product|package|brand|bottle|label)\b/i,
  'advertisement-green': /\b(advertisement|ad|billboard|poster|campaign|green)\b/i,
  'mountains': /\b(mountain|peak|himalaya)\b/i,
  'industrial': /\b(industrial|industry|factory|manufacturing|smokestack)\b/i,
  'guardian-nature': /\b(guardian|protect|nature|forest|earth|planet)\b/i,
  'question': /\b(question|ask|wonder)\b|\?/i,
  'clean-where': /\bclean\b|\bwhere\b/i,
  'landscape': /\b(nature|forest|tree|river|ocean|sea|lake|village|farm|field|garden|earth|planet|climate|environment|waves?|reef|anglerfish|lanternfish|turtles?)\b/i,
  'city': /\b(city|urban|skyline|building|town|street)\b/i,
  'money-leaks': /\b(salary|money|savings|account|leak|subscription|fee|budget|debt|coin|cash|purchase)\b/i,
  'sea-depth': /\b(sea|ocean|reef|wave|underwater|anglerfish|lanternfish|submarine|turtle|descend|deeper|surface|bottom|darkness)\b/i,
};

const GENERIC_FAMILIES = new Set([
  '', 'editorial', 'abstract', 'generic', 'pattern', 'decorative-pattern',
  'shapes', 'gradient', 'icon', 'placeholder', 'none', 'default',
]);

/* ---------------- negation / affirmed focus ---------------- */

interface NegationInfo {
  /** Span the sentence denies — never the hero. */
  negated: string;
  /** Clause the sentence affirms, when the grammar names one. */
  affirmed: string;
}

function negationInfo(caption: string): NegationInfo {
  const text = cleanPhrase(caption);
  let m = text.match(/\bnot\s+(.+?)(?:,?\s+but\s+)(.+)$/i);
  if (m) return { negated: cleanPhrase(m[1]), affirmed: cleanPhrase(m[2]) };
  m = text.match(/\bdoes not begin with\s+(.+?);\s*(?:it\s+)?begins with\s+(.+)$/i);
  if (m) return { negated: cleanPhrase(m[1]), affirmed: cleanPhrase(m[2]) };
  m = text.match(/^(.+?),\s*not\s+(.+)$/i);
  if (m && !/\b(is|are|was|were)\s*$/i.test(m[1])) {
    return { negated: cleanPhrase(m[2]), affirmed: cleanPhrase(m[1]) };
  }
  if (text.includes(';')) {
    const parts = text.split(';').map(cleanPhrase).filter(Boolean);
    const negPart = parts.find(p => /\b(not|never)\b/i.test(p));
    const affPart = parts.find(p => p !== negPart && !/\b(not|never)\b/i.test(p));
    if (negPart && affPart) {
      const span = negPart.match(/\bnot\s+(.+)$/i)?.[1] ?? negPart;
      return { negated: cleanPhrase(span), affirmed: affPart };
    }
  }
  m = text.match(/\bthere\s+(?:is|was)\s+no\s+(.+?)(?:,|$)/i)
    ?? text.match(/\b(?:has|have|with)\s+no\s+(.+?)(?:,|$)/i)
    ?? text.match(/\bnever\s+(?:the|a|an)\s+(.+?)(?:,|$)/i);
  if (m) return { negated: cleanPhrase(m[1]), affirmed: '' };
  // "It is not one big purchase that empties the account": the denied
  // span stops at the relative clause, which carries the affirmed tail.
  m = text.match(/\bnot\s+(?:just\s+|only\s+)?(.+?)(?:\s+that\s+|,|;|$)/i);
  if (m) {
    const tail = text.match(/\bthat\s+(.+)$/i)?.[1] ?? '';
    return { negated: cleanPhrase(m[1]), affirmed: cleanPhrase(tail) };
  }
  return { negated: '', affirmed: '' };
}

/** Drawable-hero phrase from caption keywords: concrete nouns first. */
function heroPhrase(caption: string, meaning: string | undefined): string {
  const words = contentWords(`${caption} ${meaningFocus(meaning)}`)
    .filter(w => !VERBISH.has(w.raw) && !GENERIC_SUBJECT_WORDS.has(w.raw));
  const concrete = words.filter(w => CONCRETE.has(w.stem));
  const picked = (concrete.length ? concrete : words).slice(0, 3).map(w => w.raw);
  return picked.join(' + ');
}

/**
 * The subject the scene should draw: affirmed clause > plain meaning >
 * previous scene's affirmed subject (pronoun lines like "It is not one
 * big purchase…" inherit the leaks from the line before) > hero keywords.
 */
function affirmedSubject(
  scene: SceneCheckInput, neg: NegationInfo, prev: SceneCheckInput | undefined,
): string {
  const negStems = stemSet(neg.negated);
  const usable = (s: string): boolean =>
    s.length >= 4 && overlapRatio([...stemSet(s)], negStems) < 0.6;
  // A relative-clause tail ("…that empties the account") is a verb
  // phrase, not a hero: plain meaning / previous context outrank it.
  const affirmedIsHero = neg.affirmed && usable(neg.affirmed)
    && !/^(it|that|this)\b/i.test(neg.affirmed)
    && !VERBISH.has(neg.affirmed.toLowerCase().match(/[a-z]+/)?.[0] ?? '');
  if (affirmedIsHero) return cleanPhrase(neg.affirmed).slice(0, 90);
  const meaning = meaningFocus(scene.meaning);
  const meaningVague = contentWords(meaning).length <= 2
    && (/\b(it|they|he|she|this|that)\b/i.test(meaning)
      || contentWords(meaning).some(w => GENERIC_SUBJECT_WORDS.has(w.raw)));
  if (meaning && usable(meaning) && !meaningVague
    && meaning.toLowerCase() !== cleanPhrase(scene.caption).toLowerCase()
    && meaning.toLowerCase() !== cleanPhrase(scene.subject ?? '').toLowerCase()) {
    return meaning.slice(0, 90);
  }
  const prevCore = prev?.subject ? cleanPhrase(prev.subject.split(':')[0]).replace(/\s+it$/i, '') : '';
  if (prevCore && usable(prevCore)) {
    const tail = neg.affirmed && usable(neg.affirmed) ? ` (${cleanPhrase(neg.affirmed)})` : '';
    return `${prevCore}${tail}`.slice(0, 90);
  }
  if (neg.affirmed && usable(neg.affirmed)) return cleanPhrase(neg.affirmed).slice(0, 90);
  return heroPhrase(scene.caption, scene.meaning);
}

/* ---------------- emotion ---------------- */

const NEGATIVE_WORDS = new Set(
  ('died death grief sorrow sad lonely alone empty silent sank lost lose fear afraid crush danger debt ' +
    'ruined broken tears crying funeral dark cold fade fades drain drains empties emptying').split(' ').map(stem),
);
const STRONG_NEGATIVE = new Set('died death grief sank funeral'.split(' ').map(stem));
const POSITIVE_WORDS = new Set(
  'rich joy happy celebrate celebration laughter laugh dances dancing beautiful hope love warm finally festival'.split(' ').map(stem),
);
const HAPPY_VISUAL_WORDS = /\b(smiling|smile|sunny|festival|confetti|dancing|cheerful|celebration|laughing|party|bright colours|bright colors)\b/i;
const SAD_VISUAL_WORDS = /\b(ruined|funeral|tears|crying|grey|gray|storm|empty|silent|dark|broken|abandoned)\b/i;
const HAPPY_EMOTIONS = new Set(['joy', 'happy', 'happiness', 'cheerful', 'celebration', 'festive', 'playful']);
const SAD_EMOTIONS = new Set(['sorrow', 'sad', 'sadness', 'grief', 'fear', 'anger', 'disgust']);

/* ---------------- camera ---------------- */

function cameraEarned(scene: SceneCheckInput, move: string): boolean {
  const intention = (scene.intention ?? analyzeIntention(scene.caption).intention).toLowerCase();
  const caption = scene.caption.toLowerCase();
  const setting = (scene.setting ?? '').toLowerCase();
  if (['reveal', 'conclusion', 'contrast', 'warning', 'sequence', 'turning-point'].includes(intention)) return true;
  if (intention === 'question' && move === 'zoom-in') return true;
  if (/\b(suddenly|revealed|reveal|turned out|discovered|hidden twist)\b/.test(caption)) return true;
  if (/\b(therefore|finally|in the end|in conclusion)\b/.test(caption)) return true;
  if (/\b(but|however|yet|although)\b/.test(caption) && move.startsWith('slide')) return true;
  if ((move === 'slide-down' || move === 'slide-up')
    && (/\b(descend|deeper|journey|travel|down|up|bottom|surface|climb|rise)\b/.test(caption)
      || /\b(journey|world)\b/.test(setting))) return true;
  return false;
}

/* ---------------- main check ---------------- */

export function checkScenes(scenes: readonly SceneCheckInput[]): SceneCheck[] {
  let consecutiveMoves = 0;
  return scenes.map((scene, i) => {
    const prev = i > 0 ? scenes[i - 1] : undefined;
    const problems: string[] = [];
    const repairs: string[] = [];
    let repairedSubject: string | null = null;
    let repairedFamilyHint: string | null = null;
    let repairedCamera: string | null = null;
    let score = 1;
    let negatedHero = false;

    const caption = (scene.caption ?? '').trim();
    if (!caption) {
      consecutiveMoves = 0;
      return {
        index: scene.index, score: 0, verdict: 'wrong' as const,
        problems: ['empty caption: nothing to match the scene against'],
        repairs: ['give the scene its sentence before directing it'],
        repairedSubject: null, repairedFamilyHint: null, repairedCamera: null,
      };
    }

    const meaning = meaningFocus(scene.meaning);
    const captionStems = stemSet(`${caption} ${meaning}`);
    const subjectWords = contentWords(scene.subject);
    const subjectStems = subjectWords.map(w => w.stem);
    const hint = familyHintFor(caption, scene.meaning);
    const neg = negationInfo(caption);
    const affirmed = (): string => affirmedSubject(scene, neg, prev);

    /* 1. Negated hero */
    if (neg.negated && subjectStems.length) {
      const inNegated = overlapRatio(subjectStems, stemSet(neg.negated));
      const affirmedStems = stemSet(`${neg.affirmed} ${meaning}`);
      const inAffirmed = overlapRatio(subjectStems, affirmedStems);
      if (inNegated >= 0.6 && inAffirmed < 0.6) {
        negatedHero = true;
        problems.push(`subject "${scene.subject}" draws the negated span "${neg.negated}" — the sentence denies it`);
        repairedSubject = affirmed();
        repairs.push(`change subject to the affirmed focus: "${repairedSubject}"`);
      }
    }

    /* 2. Subject presence / vagueness */
    if (!negatedHero) {
      if (!scene.subject?.trim() || !subjectStems.length) {
        score -= 0.35;
        problems.push('no drawable subject named for this sentence');
        repairedSubject = affirmed();
        repairs.push(`set subject to the affirmed focus: "${repairedSubject}"`);
      } else {
        const present = overlapRatio(subjectStems, captionStems);
        const vague = subjectWords.some(w => GENERIC_SUBJECT_WORDS.has(w.raw))
          || (subjectStems.length <= 2 && /\b(it|they|he|she|this|that)\b/i.test(scene.subject));
        if (present === 0) {
          score -= 0.6;
          problems.push(`subject "${scene.subject}" shares no keyword with the sentence or its meaning`);
          repairedSubject = affirmed();
          repairs.push(`change subject to what the sentence is about: "${repairedSubject}"`);
        } else if (present < 0.34) {
          score -= 0.35;
          problems.push(`subject "${scene.subject}" barely appears in the sentence (${Math.round(present * 100)}% of its keywords)`);
          repairedSubject = affirmed();
          repairs.push(`refocus subject on the affirmed focus: "${repairedSubject}"`);
        } else if (present < 0.66) {
          score -= 0.2;
          problems.push(`subject "${scene.subject}" only partly matches the sentence (${Math.round(present * 100)}% of its keywords)`);
          repairs.push(`trim the subject to the part the sentence names, or add the missing element from: "${affirmed()}"`);
        }
        if (vague && present > 0) {
          score -= 0.25;
          problems.push(`subject "${scene.subject}" is vague — it names no drawable hero`);
          repairedSubject = affirmed();
          repairs.push(`name a concrete hero instead: "${repairedSubject}"`);
        } else if (cleanPhrase(scene.subject).toLowerCase() === cleanPhrase(caption).toLowerCase()) {
          score -= 0.1;
          problems.push('subject is the whole sentence verbatim, not a drawable hero');
          repairedSubject = heroPhrase(caption, scene.meaning);
          repairs.push(`name the hero the sentence is about: "${repairedSubject}"`);
        }
      }
    }

    /* 3. Family fit */
    if (scene.family !== undefined) {
      const family = (scene.family ?? '').trim().toLowerCase();
      const concreteWords = contentWords(caption).filter(w => CONCRETE.has(w.stem));
      if (GENERIC_FAMILIES.has(family)) {
        if (hint || concreteWords.length >= 2) {
          score -= 0.3;
          problems.push(`generic family "${family || 'none'}" for a concrete sentence (${concreteWords.slice(0, 3).map(w => w.raw).join(', ') || hint})`);
          repairedFamilyHint = hint ?? `${concreteWords[0]?.raw ?? 'sentence'}-scene`;
          repairs.push(`use the "${repairedFamilyHint}" family so the illustration stages what the sentence names`);
        }
      } else if (hint && !(ACCEPTABLE[hint] ?? [hint]).includes(family)) {
        const ownKeywords = FAMILY_KEYWORDS[family];
        const staged = ownKeywords?.test(`${caption} ${scene.subject ?? ''} ${scene.setting ?? ''}`);
        if (!staged) {
          score -= 0.35;
          problems.push(`family "${family}" stages nothing the sentence names; the sentence points to "${hint}"`);
          repairedFamilyHint = hint;
          repairs.push(`switch family to "${hint}"`);
        }
      }
    }

    /* 4. Emotion fit */
    const captionWordStems = [...stemSet(`${caption} ${meaning}`)];
    const negHits = captionWordStems.filter(s => NEGATIVE_WORDS.has(s));
    const posHits = captionWordStems.filter(s => POSITIVE_WORDS.has(s));
    const strongNeg = negHits.some(s => STRONG_NEGATIVE.has(s));
    const emotion = (scene.emotion ?? '').trim().toLowerCase();
    const visualText = `${scene.subject ?? ''} ${scene.setting ?? ''}`;
    const happyVisual = HAPPY_EMOTIONS.has(emotion) || HAPPY_VISUAL_WORDS.test(visualText);
    const sadVisual = SAD_EMOTIONS.has(emotion) || SAD_VISUAL_WORDS.test(visualText);
    if ((strongNeg || negHits.length >= 2) && happyVisual) {
      score -= 0.3;
      const label = negHits.some(s => ['fear', 'danger', 'crush'].map(stem).includes(s)) ? 'fear' : 'sorrow';
      problems.push(`happy visual (emotion "${emotion || 'cheerful staging'}") for a ${label} sentence`);
      repairs.push(`restyle to ${label}: muted palette, quiet/empty framing, no smiling or sunny celebration`);
      if (HAPPY_VISUAL_WORDS.test(scene.subject ?? '')) {
        repairedSubject = `${heroPhrase(caption, scene.meaning)}, quiet muted framing`;
        repairs.push(`change subject to: "${repairedSubject}"`);
      }
    } else if (posHits.length >= 2 && negHits.length === 0 && sadVisual) {
      score -= 0.3;
      problems.push(`sombre visual (emotion "${emotion || 'dark staging'}") for a joyful sentence`);
      repairs.push('restyle to the sentence mood: warm light, open framing, no ruined/empty staging');
      if (SAD_VISUAL_WORDS.test(scene.subject ?? '')) {
        repairedSubject = `${heroPhrase(caption, scene.meaning)}, warm open framing`;
        repairs.push(`change subject to: "${repairedSubject}"`);
      }
    }

    /* 5. Camera restraint */
    const move = (scene.camera ?? 'locked').trim().toLowerCase().replace(/[\s_]+/g, '-');
    const moving = move !== '' && move !== 'locked' && move !== 'static' && move !== 'none';
    if (moving) {
      const journeySlide = (move === 'slide-down' || move === 'slide-up')
        && /\b(journey|world)\b/i.test(scene.setting ?? '');
      consecutiveMoves = journeySlide ? 0 : consecutiveMoves + 1;
      if (!cameraEarned(scene, move)) {
        score -= 0.2;
        problems.push(`camera "${move}" is not earned by intention "${scene.intention ?? analyzeIntention(caption).intention}"`);
        repairedCamera = 'locked';
        repairs.push('lock the camera; let layer motion carry the scene');
      } else if (consecutiveMoves >= 3) {
        score -= 0.12;
        problems.push(`camera moves ${consecutiveMoves} scenes in a row — over the restraint budget`);
        repairedCamera = 'locked';
        repairs.push('lock this camera so the earned moves around it still read as emphasis');
      }
    } else {
      consecutiveMoves = 0;
    }

    /* 6. Repetition vs previous scene */
    if (prev) {
      const family = (scene.family ?? '').trim().toLowerCase();
      const prevFamily = (prev.family ?? '').trim().toLowerCase();
      const settingStems = stemSet(scene.setting);
      const prevSettingStems = stemSet(prev.setting);
      const settingSame = !!scene.setting && !!prev.setting
        && (cleanPhrase(scene.setting).toLowerCase() === cleanPhrase(prev.setting).toLowerCase()
          || overlapRatio([...settingStems], prevSettingStems) >= 0.6);
      const subjectSimilar = subjectStems.length > 0
        && overlapRatio(subjectStems, stemSet(prev.subject)) >= 0.5;
      if (family && family === prevFamily && settingSame) {
        score -= subjectSimilar ? 0.25 : 0.08;
        problems.push(subjectSimilar
          ? `same family "${family}", setting and subject as the previous scene — the shot repeats`
          : `same family "${family}" and setting as the previous scene — vary the framing`);
        const keyword = contentWords(caption).find(w => CONCRETE.has(w.stem))?.raw ?? 'the hero';
        repairs.push(`vary the setting/framing: stage ${keyword} in close-up foreground, change depth or time of day from the previous scene`);
        if (hint && hint !== family && !repairedFamilyHint) repairedFamilyHint = hint;
      } else if (!family && !prevFamily && settingSame && !subjectSimilar) {
        score -= 0.05;
        problems.push('same setting as the previous scene — continuity is fine, but vary depth/framing');
        repairs.push('vary depth or framing within the continuing setting so the shot does not repeat');
      }
    }

    if (negatedHero) score = Math.min(score, 0.2);
    score = Math.round(Math.max(0, Math.min(1, score)) * 100) / 100;
    const verdict: SceneCheck['verdict'] = negatedHero || score < 0.45 ? 'wrong' : score < 0.85 ? 'weak' : 'good';
    return {
      index: scene.index, score, verdict, problems, repairs,
      repairedSubject, repairedFamilyHint, repairedCamera,
    };
  });
}
