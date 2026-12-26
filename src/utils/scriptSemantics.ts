/**
 * scriptSemantics — deeper, deterministic sentence semantics for PulseCut.
 *
 * No AI model, no network: lexicons + morphology + clause heuristics only.
 * For every caption it answers the questions a director actually asks:
 * who does what to whom, when (and in what order), compared to what,
 * what a number *means* (not just that it exists), where/when the scene is
 * grounded, what a character wants and what blocks them, which early line
 * is a setup for which later payoff, whether praise is really sarcasm,
 * what kind of question is being asked, and what small words (only / even /
 * still / already / again …) quietly imply.
 *
 * English first; Bengali/Hindi digits (০-৯ / ०-९), common units and a small
 * SOV verb lexicon are handled so mixed-language scripts still parse.
 * Every detection appends a human-readable entry to `reasons`, so PulseCut
 * can explain *why* it staged a scene the way it did.
 */

export interface SemanticNumber {
  raw: string;
  value: number | null;
  scale: 'small' | 'large' | 'huge' | 'percent' | 'money' | 'time' | 'count' | string;
  meaning: string;
}

export interface SentenceSemantics {
  index: number;
  agent: string | null;
  action: string | null;
  patient: string | null;
  temporal: 'past' | 'present' | 'future' | 'sequence' | 'duration' | null;
  temporalCue: string | null;
  comparison: {
    type: 'more' | 'less' | 'equal' | 'superlative' | 'contrast-scale';
    cue: string;
    bigger: string | null;
    smaller: string | null;
  } | null;
  numbers: SemanticNumber[];
  place: string | null;
  timeGround: string | null;
  goal: string | null;
  conflict: string | null;
  foreshadowOf: number | null;
  payoffOf: number | null;
  irony: { isIrony: boolean; cue: string; literal: string; intended: string } | null;
  questionType: 'rhetorical' | 'genuine' | 'choice' | 'challenge' | null;
  implied: string | null;
  reasons: string[];
}

/* ------------------------------------------------------------------ */
/* Digit normalisation (Bengali / Devanagari / Arabic-Indic -> Latin)  */
/* ------------------------------------------------------------------ */

const DIGIT_MAP: Record<string, string> = {};
'০১২৩৪৫৬৭৮৯'.split('').forEach((d, i) => (DIGIT_MAP[d] = String(i)));
'०१२३४५६७८९'.split('').forEach((d, i) => (DIGIT_MAP[d] = String(i)));
'٠١٢٣٤٥٦٧٨٩'.split('').forEach((d, i) => (DIGIT_MAP[d] = String(i)));

/** 1-char-to-1-char, so indices still line up with the original string. */
function normalizeDigits(text: string): string {
  return text.replace(/[০-৯०-९٠-٩]/g, (d) => DIGIT_MAP[d] ?? d);
}

/* ------------------------------------------------------------------ */
/* Lexicons                                                            */
/* ------------------------------------------------------------------ */

const AUX = new Set(
  'am is are was were be been being has have had will would can could shall should may might must do does did'.split(' '),
);
const BE = new Set('am is are was were be been being'.split(' '));
const ADVERBS = new Set(
  'not never always still already just even only really very now then soon often quietly slowly suddenly finally at last'.split(' '),
);
const DETERMINERS = new Set('the a an this that these those my his her their our your its such all each every any some no another'.split(' '));
const PREPS = new Set(
  'in on at to for with from by into over under near beneath below above across through against toward towards upon off out about after before during between behind beside inside outside around along past'.split(' '),
);
const CONJ = new Set('and but or yet so because while when if as than that who which'.split(' '));

const VERBS = new Set(
  (
    'abandon absorb accept accuse achieve act add admire admit adopt advance advise affect afford agree allow announce answer appear apply approach argue arrive ask attack attempt avoid awake ' +
    'bake ban bear beat become beg begin behave believe belong bend betray bind bite blame bleed bless block blow boil borrow bounce break breathe bring build burn bury buy ' +
    'call calm carry catch cause celebrate change charge chase check choose chop claim clean clear climb close collect come command compare complain complete compose contain continue cook copy count cover crack crash create cross crush cry cure cut ' +
    'dance dare deal decide declare defeat defend delay deliver demand deny depend describe design destroy die dig discover discuss dive divide drag drain draw dream dress drift drink drive drop drown dry dump ' +
    'earn eat empty end enjoy enter escape examine exist expand expect explain explore expose extend ' +
    'face fade fail fall fear feed feel fight fill film find finish fire fish fix flee float flood flow fly fold follow forbid force forget forgive form freeze frighten ' +
    'gain gather give glance glide go govern grab grant grow guard guess guide ' +
    'hand hang happen harm harvest haul have hear heat help hide hire hit hold hope hunt hurry hurt ' +
    'ignore imagine improve include increase invade invent invite ' +
    'join judge jump ' +
    'keep kick kill kiss knock know ' +
    'land last laugh lay lead lean learn leave lend let lie lift light like listen live load lock look lose love lower ' +
    'make manage march mark marry matter measure meet melt mend mention miss mix move multiply ' +
    'name need notice ' +
    'obey occur offer open operate order organize owe own ' +
    'pack paint pass pay perform pick plant play please plot plough point poison pollute pour praise pray predict prepare present press pretend prevent print promise protect protest prove pull punish push put ' +
    'rain raise reach read realize receive record refuse regret reign release remain remember remind remove rent repair repeat replace reply report rescue resist rest return reveal ride ring rise risk roam rob roll row ruin rule run ' +
    'sail save say scatter search see seek seem seize sell send serve set settle shake share shed shine ship shout show shut sign sing sink sit sleep slide slip smell smile sow spare speak spend spill spin split spread stand stare start starve steal steer step stir stop store strike struggle study succeed suffer suggest supply support survive swallow sweep swim swing ' +
    'take talk taste teach tear tell thank think throw tie tighten touch tow trace trade train trap travel treat tremble trick try turn twist ' +
    'understand unite unlock use ' +
    'vanish visit vote ' +
    'wait wake walk wander want warn wash waste watch water wave wear weave weep weigh welcome whisper win wipe wish wonder work worry wound wrap write'
  ).split(' '),
);

/** Irregular past / participle -> base form. */
const IRREGULAR: Record<string, string> = {
  was: 'be', were: 'be', been: 'be', had: 'have', did: 'do', went: 'go', gone: 'go', came: 'come',
  took: 'take', taken: 'take', gave: 'give', given: 'give', saw: 'see', seen: 'see', made: 'make',
  found: 'find', told: 'tell', became: 'become', left: 'leave', felt: 'feel', brought: 'bring',
  began: 'begin', begun: 'begin', kept: 'keep', held: 'hold', wrote: 'write', written: 'write',
  stood: 'stand', heard: 'hear', let: 'let', meant: 'mean', set: 'set', met: 'meet', ran: 'run',
  paid: 'pay', sat: 'sit', spoke: 'speak', spoken: 'speak', lay: 'lie', led: 'lead', read: 'read',
  grew: 'grow', grown: 'grow', lost: 'lose', fell: 'fall', fallen: 'fall', sent: 'send', built: 'build',
  understood: 'understand', drew: 'draw', drawn: 'draw', broke: 'break', broken: 'break', spent: 'spend',
  cut: 'cut', rose: 'rise', risen: 'rise', drove: 'drive', driven: 'drive', bought: 'buy', wore: 'wear',
  worn: 'wear', chose: 'choose', chosen: 'choose', caught: 'catch', taught: 'teach', fought: 'fight',
  threw: 'throw', thrown: 'throw', hid: 'hide', hidden: 'hide', stole: 'steal', stolen: 'steal',
  shook: 'shake', shaken: 'shake', sang: 'sing', sung: 'sing', sank: 'sink', sunk: 'sink', swam: 'swim',
  swum: 'swim', won: 'win', forgot: 'forget', forgotten: 'forget', forgave: 'forgive', froze: 'freeze',
  frozen: 'freeze', blew: 'blow', blown: 'blow', tore: 'tear', torn: 'tear', bound: 'bind', dug: 'dig',
  fed: 'feed', fled: 'flee', sold: 'sell', shot: 'shoot', slept: 'sleep', swept: 'sweep', wept: 'weep',
  awoke: 'awake', bore: 'bear', borne: 'bear', bit: 'bite', bitten: 'bite', bled: 'bleed', bred: 'breed',
  dealt: 'deal', hung: 'hang', laid: 'lay', lent: 'lend', lit: 'light', rode: 'ride', ridden: 'ride',
  rang: 'ring', rung: 'ring', sought: 'seek', shone: 'shine', shrank: 'shrink', slid: 'slide',
  spun: 'spin', spat: 'spit', split: 'split', spread: 'spread', sprang: 'spring', stuck: 'stick',
  stung: 'sting', struck: 'strike', swore: 'swear', sworn: 'swear', swung: 'swing', woke: 'wake',
  woken: 'wake', wound: 'wind', withdrew: 'withdraw', withdrawn: 'withdraw', underwent: 'undergo',
};

const INTRANSITIVE = new Set(
  'go come arrive die live sleep rain fall rise grow return happen exist remain stay sit stand wait laugh cry smile vanish appear disappear emerge fade drift float sink swim fly run walk wander shine glow tremble'.split(' '),
);
/** Verbs whose object hides behind a preposition ("look at the sea"). */
const PREP_OBJECT: Record<string, string> = {
  look: 'at', listen: 'to', wait: 'for', search: 'for', stare: 'at', glance: 'at', depend: 'on', belong: 'to', care: 'for',
};
const PARTICLES = new Set('up down out off away back over'.split(' '));

const PLACE_NOUNS = new Set(
  (
    'sea ocean coast shore beach harbour harbor port village town city river lake pond field forest jungle mountain hill valley desert island ' +
    'market school home house kitchen street road bridge station temple mosque church palace fort prison hospital office factory farm garden ' +
    'courtyard roof room hall gate wall well seabed shore reef cave cliff plain plateau delta marsh swamp harbourfront dock pier boat ship ' +
    'world country land earth sky ground floor bed table door window corner centre center edge bank side top bottom depths deep water'
  ).split(' '),
);

const STOPWORDS = new Set(
  (
    'the a an and or but of to in on at for with from by as is are was were be been being has have had will would can could shall should may might must ' +
    'it its this that these those there here then than so such into over under after before when while who whom which what where why how all any no not ' +
    'she he they we you i her his their our your my him them us me one two first last more most other some only also just very'
  ).split(' '),
);

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const lower = (s: string) => s.toLowerCase();
const cleanWord = (w: string) => lower(w).replace(/^[^a-z0-9\u0980-\u09FF\u0900-\u097F]+|[^a-z0-9\u0980-\u09FF\u0900-\u097F]+$/gi, '');

interface Tok { raw: string; word: string; start: number }

function tokenize(text: string): Tok[] {
  const out: Tok[] = [];
  const re = /[^\s,;:()"'“”‘’—–-]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push({ raw: m[0], word: cleanWord(m[0]), start: m.index });
  return out.filter((t) => t.word.length > 0);
}

/** Light stem for cross-sentence word matching (promise/promised -> promis). */
function stem(w: string): string {
  let s = w;
  if (s.endsWith('ies') && s.length > 4) s = s.slice(0, -3) + 'y';
  else if (s.endsWith('ing') && s.length > 5) s = s.slice(0, -3);
  else if (s.endsWith('ed') && s.length > 4) s = s.slice(0, -2);
  else if (s.endsWith('es') && s.length > 4) s = s.slice(0, -2);
  else if (s.endsWith('s') && s.length > 3) s = s.slice(0, -1);
  if (s.endsWith('e') && s.length > 4) s = s.slice(0, -1);
  if (/(.)\1$/.test(s) && s.length > 4) s = s.slice(0, -1);
  return s;
}

function contentStems(text: string): Set<string> {
  const out = new Set<string>();
  for (const t of tokenize(normalizeDigits(text))) {
    if (t.word.length >= 4 && !STOPWORDS.has(t.word) && !/^\d+$/.test(t.word)) out.add(stem(t.word));
  }
  return out;
}

/** Trim a noun-phrase-ish span: drop lead-ins, trailing junk, cap length. */
function cleanNP(span: string): string | null {
  let s = span.replace(/\s+/g, ' ').replace(/^[\s,;:—–-]+|[\s,;:—–.!?]+$/g, '').trim();
  s = s.replace(/^(and|but|so|then|now|yet|still|even|only|just|already|again|finally|first|next|later|meanwhile|suddenly|quietly|slowly|today|yesterday|tomorrow|tonight)\s+/i, '');
  s = s.replace(/^(and|but|so|then|now|yet|still|even|only|just|already|again)\s+/i, '');
  if (!s || /^(it|there)$/i.test(s)) return null;
  const words = s.split(' ');
  s = s.replace(/\s+(truly|really|quietly|slowly|suddenly|finally|just|still|already|even|only)$/i, '');
  if (words.length > 9) s = words.slice(0, 9).join(' ');
  return s;
}

/** NP starting at token i: stop at prep/conjunction/comma/2nd determiner. */
function npFrom(toks: Tok[], i: number, original: string): string | null {
  const parts: string[] = [];
  for (let j = i; j < toks.length && parts.length < 6; j++) {
    const w = toks[j].word;
    if (parts.length > 0) {
      if (PREPS.has(w) || CONJ.has(w) || AUX.has(w)) break;
      // "earns $2.5 billion a year" -> stop at "a", but "such a storm" is one NP
      if (DETERMINERS.has(w) && parts.some((p) => !DETERMINERS.has(cleanWord(p)))) break;
      const between = original.slice(toks[j - 1].start + toks[j - 1].raw.length, toks[j].start);
      if (/[,;:—–]/.test(between)) break;
    }
    parts.push(toks[j].raw.replace(/[.!?]+$/, ''));
  }
  return cleanNP(parts.join(' '));
}

/** Lemma of a token if it is (a form of) a known verb, else null. */
export function verbLemma(word: string): string | null {
  if (IRREGULAR[word]) return IRREGULAR[word];
  if (VERBS.has(word)) return word;
  const tries: string[] = [];
  if (word.endsWith('ies')) tries.push(word.slice(0, -3) + 'y');
  if (word.endsWith('ing')) {
    const b = word.slice(0, -3);
    tries.push(b, b + 'e', /(.)\1$/.test(b) ? b.slice(0, -1) : b);
  }
  if (word.endsWith('ed')) {
    const b = word.slice(0, -2);
    tries.push(b, b + 'e', word.slice(0, -1), /(.)\1$/.test(b) ? b.slice(0, -1) : b);
  }
  if (word.endsWith('es')) tries.push(word.slice(0, -2), word.slice(0, -1));
  if (word.endsWith('s')) tries.push(word.slice(0, -1));
  for (const t of tries) if (VERBS.has(t)) return t;
  return null;
}
const isPastForm = (word: string) =>
  (word in IRREGULAR && !['been', 'gone', 'taken', 'given', 'seen', 'written', 'spoken', 'grown', 'fallen', 'drawn', 'broken', 'driven', 'worn', 'chosen', 'hidden', 'stolen', 'shaken', 'sung', 'sunk', 'swum', 'forgotten', 'frozen', 'blown', 'torn', 'bitten', 'ridden', 'rung', 'sworn', 'woken', 'withdrawn'].includes(word)) ||
  (word.endsWith('ed') && verbLemma(word) !== null);
const isParticiple = (word: string) => word in IRREGULAR || (word.endsWith('ed') && verbLemma(word) !== null);

/* ------------------------------------------------------------------ */
/* Who does what to whom                                               */
/* ------------------------------------------------------------------ */

interface Clause { agent: string | null; action: string | null; patient: string | null; tense: 'past' | 'present' | 'future' | null; passive: boolean }

const BN_VERBS: Record<string, string> = {
  'বাঁচাল': 'save', 'ধরল': 'catch', 'খেল': 'eat', 'গেল': 'go', 'এল': 'come', 'বানাল': 'make',
  'ভাঙল': 'break', 'কাটল': 'cut', 'দিল': 'give', 'নিল': 'take', 'দেখল': 'see', 'বলল': 'say',
  'লিখল': 'write', 'পড়ল': 'read', 'কিনল': 'buy', 'বেচল': 'sell', 'খুলল': 'open', 'বন্ধ': 'close',
  'মারল': 'hit', 'ডাকল': 'call', 'রাখল': 'keep', 'ফেলল': 'throw', 'তুলল': 'lift', 'নামল': 'descend',
};
const HI_VERBS: Record<string, string> = {
  'बचाया': 'save', 'पकड़ा': 'catch', 'खाया': 'eat', 'गया': 'go', 'आया': 'come', 'बनाया': 'make',
  'तोड़ा': 'break', 'काटा': 'cut', 'दिया': 'give', 'लिया': 'take', 'देखा': 'see', 'कहा': 'say',
  'लिखा': 'write', 'पढ़ा': 'read', 'खरीदा': 'buy', 'बेचा': 'sell', 'खोला': 'open', 'मारा': 'hit',
  'बुलाया': 'call', 'रखा': 'keep', 'फेंका': 'throw', 'उठाया': 'lift',
};

function parseIndic(text: string): Clause | null {
  const toks = tokenize(text);
  const words = toks.map((t) => t.raw.replace(/[।.!?]+$/, ''));
  // Hindi ergative: "माँ ने बच्चे को बचाया" — agent before ने, patient before को.
  const ne = words.indexOf('ने');
  if (ne > 0) {
    const verbTok = words[words.length - 1];
    const ko = words.indexOf('को');
    return {
      agent: words.slice(0, ne).join(' '),
      action: HI_VERBS[verbTok] ?? verbTok,
      patient: ko > ne ? words.slice(ne + 1, ko).join(' ') : null,
      tense: 'past', passive: false,
    };
  }
  // Bengali SOV: subject first, verb last ("মা শিশুটিকে বাঁচাল").
  for (let i = words.length - 1; i >= 1; i--) {
    if (BN_VERBS[words[i]] || HI_VERBS[words[i]]) {
      return {
        agent: words[0],
        action: BN_VERBS[words[i]] ?? HI_VERBS[words[i]],
        patient: i >= 2 ? words.slice(1, i).join(' ') : null,
        tense: 'past', passive: false,
      };
    }
  }
  return null;
}

function parseClause(text: string, reasons: string[]): Clause {
  const indic = /[\u0980-\u09FF\u0900-\u097F]/.test(text) ? parseIndic(text) : null;
  if (indic) {
    reasons.push(`SOV clause: "${indic.agent}" does "${indic.action}"${indic.patient ? ` to "${indic.patient}"` : ''}`);
    return indic;
  }
  const toks = tokenize(text);
  const words = toks.map((t) => t.word);

  // Passive: be/get + (adverb)* + past participle, optional "by <agent>".
  for (let i = 0; i < toks.length; i++) {
    if (!(BE.has(words[i]) || words[i] === 'got' || words[i] === 'gets')) continue;
    let j = i + 1;
    while (j < toks.length && ADVERBS.has(words[j])) j++;
    if (j >= toks.length || !isParticiple(words[j])) continue;
    // A passive buried after an active main clause ("the fleet earns …, but
    // 40% is thrown away") is subordinate — the active clause wins.
    const earlierVerb = words.slice(0, i).some((w, k) => !AUX.has(w) && verbLemma(w) && !(k > 0 && DETERMINERS.has(words[k - 1])));
    if (earlierVerb) continue;
    const action = verbLemma(words[j]) ?? words[j];
    const patient = cleanNP(text.slice(0, toks[i].start).split(/[,;:]/).pop() ?? '');
    let agent: string | null = null;
    const byIdx = words.indexOf('by', j + 1);
    if (byIdx > j) agent = npFrom(toks, byIdx + 1, text);
    reasons.push(
      `passive voice: "${patient ?? 'something'}" receives "${action}"${agent ? `, done by "${agent}"` : ' (doer not named)'}`,
    );
    return { agent, action, patient, tense: words[i] === 'was' || words[i] === 'were' || words[i] === 'got' ? 'past' : 'present', passive: true };
  }

  // Active: first main verb, skipping auxiliaries/modals/adverbs before it.
  let verbIdx = -1;
  let action: string | null = null;
  let tense: Clause['tense'] = null;
  for (let i = 0; i < toks.length; i++) {
    const w = words[i];
    if (AUX.has(w)) {
      if (w === 'will' || w === 'shall') tense = 'future';
      else if (w === 'was' || w === 'were' || w === 'had' || w === 'did') tense = tense ?? 'past';
      else if (BE.has(w) || w === 'has' || w === 'have') tense = tense ?? 'present';
      continue;
    }
    if (ADVERBS.has(w) || PREPS.has(w) || DETERMINERS.has(w) || CONJ.has(w)) continue;
    const lemma = verbLemma(w);
    if (!lemma) continue;
    // "The sea was calm" — base-form word after a copula is a predicate
    // adjective/noun, not the action. ("was calming" still counts.)
    if (i > 0 && BE.has(words[i - 1]) && w === lemma) continue;
    // "another oil spill has ruined…" — a base-form "verb" immediately
    // followed by an auxiliary is the subject noun, not the action.
    if (w === lemma && i + 1 < toks.length && AUX.has(words[i + 1])) continue;
    // A bare noun that happens to be a verb ("the catch is…") right after a
    // determiner/adjective is not the main verb — require it not to be
    // immediately preceded by a determiner unless nothing else is found.
    if (i > 0 && DETERMINERS.has(words[i - 1]) && verbIdx === -1) {
      const later = words.slice(i + 1).some((x) => verbLemma(x) && !AUX.has(x));
      if (later) continue;
    }
    verbIdx = i;
    action = lemma;
    if (!tense) tense = isPastForm(w) ? 'past' : 'present';
    if (tense === 'present' && (words[i - 1] === 'has' || words[i - 1] === 'have' || words[i - 1] === 'had')) tense = 'past';
    break;
  }

  if (verbIdx === -1) {
    // Copula-only sentence: "The sea was calm." — state, no patient.
    const beIdx = words.findIndex((w) => BE.has(w));
    if (beIdx > 0) {
      const agent = cleanNP(text.slice(0, toks[beIdx].start).split(/[,;:]/).pop() ?? '');
      reasons.push(`state sentence: "${agent ?? 'subject'}" simply is — no action on a patient`);
      return { agent, action: 'be', patient: null, tense: words[beIdx] === 'was' || words[beIdx] === 'were' ? 'past' : 'present', passive: false };
    }
    return { agent: null, action: null, patient: null, tense: null, passive: false };
  }

  // Agent: text before the verb (minus aux chain), last comma segment.
  let before = text.slice(0, toks[verbIdx].start);
  before = before.replace(/\b(am|is|are|was|were|be|been|being|has|have|had|will|would|can|could|shall|should|may|might|must|do|does|did)\b[^,;:]*$/i, '');
  const agent = cleanNP(before.split(/[,;:]/).pop() ?? '');

  // Patient: NP after the verb.
  let patient: string | null = null;
  let j = verbIdx + 1;
  while (j < toks.length && (ADVERBS.has(words[j]) || PARTICLES.has(words[j]))) j++;
  if (j < toks.length && words[j] === 'to' && action && PREP_OBJECT[action] !== 'to') {
    patient = null; // infinitive goal, not a patient ("wanted to save…")
  } else if (action && PREP_OBJECT[action] && words[j] === PREP_OBJECT[action]) {
    patient = npFrom(toks, j + 1, text);
  } else if (j < toks.length && !PREPS.has(words[j]) && !CONJ.has(words[j])) {
    patient = npFrom(toks, j, text);
  }
  if (action && INTRANSITIVE.has(action) && patient && PREPS.has(words[j] ?? '')) patient = null;

  reasons.push(
    `active clause: "${agent ?? 'unnamed doer'}" does "${action}"${patient ? ` to "${patient}"` : ' (no patient)'}`,
  );
  return { agent, action, patient, tense, passive: false };
}

/* ------------------------------------------------------------------ */
/* Numbers and what they mean                                          */
/* ------------------------------------------------------------------ */

const SCALE_WORDS: Record<string, number> = {
  thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12, lakh: 1e5, crore: 1e7,
  'হাজার': 1e3, 'লাখ': 1e5, 'কোটি': 1e7, 'हज़ार': 1e3, 'हजार': 1e3, 'लाख': 1e5, 'करोड़': 1e7,
};
const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};

function magnitudeWord(v: number): string {
  if (v < 20) return 'a small, countable few';
  if (v < 100) return 'dozens — a modest count';
  if (v < 1000) return 'hundreds';
  if (v < 1e6) return 'thousands — a crowd-scale count';
  if (v < 1e9) return 'millions — population scale';
  return 'billions — planet scale';
}

function describeNumber(
  raw: string, value: number, kind: string, unit: string | null, deep: boolean,
): SemanticNumber {
  let scale: SemanticNumber['scale'];
  let meaning: string;
  if (kind === 'percent') {
    scale = 'percent';
    const share =
      value <= 0 ? 'none at all' : value < 10 ? 'a small share' : value < 34 ? 'a minority share'
      : value < 45 ? 'a large share, nearly half' : value <= 55 ? 'about half'
      : value < 75 ? 'a clear majority' : value < 100 ? 'an overwhelming majority' : 'all of it';
    meaning = `${raw} — ${share} of the whole`;
  } else if (kind === 'money') {
    scale = 'money';
    const size = value < 1000 ? 'a modest sum' : value < 1e6 ? 'a substantial sum'
      : value < 1e9 ? 'a fortune' : 'a huge sum, industry-scale money';
    meaning = `${raw} — ${size}`;
  } else if (kind === 'year') {
    scale = 'time';
    meaning = `${raw} — a specific year, grounding the scene in ${value < 1900 ? 'the distant past' : value < 2000 ? 'living-memory history' : 'the recent past / present era'}`;
  } else if (kind === 'duration') {
    scale = 'time';
    const span = unit?.startsWith('year') || unit === 'বছর' || unit === 'साल'
      ? value < 2 ? 'a single year' : value < 10 ? 'a few years' : value < 50 ? 'a generation of time'
        : value < 100 ? 'a lifetime' : 'centuries-scale time'
      : value < 2 ? `a single ${unit?.replace(/s$/, '')}` : `${value} ${unit} of elapsed time`;
    meaning = `${raw} — ${span}`;
  } else if (kind === 'distance') {
    scale = deep ? 'depth' : 'distance';
    const metres = unit === 'km' || unit?.startsWith('kilomet') ? value * 1000
      : unit === 'miles' || unit === 'mile' ? value * 1609
      : unit === 'feet' || unit === 'foot' || unit === 'ft' ? value * 0.3048 : value;
    const size = deep
      ? metres < 10 ? 'shallow water' : metres < 100 ? 'properly deep' : metres < 1000 ? 'great depth, far below any diver' : 'abyssal depth'
      : metres < 100 ? 'a short distance' : metres < 5000 ? 'a walkable distance' : metres < 100000 ? 'a journey-scale distance' : 'a vast distance';
    meaning = `${raw} — ${size}`;
  } else if (kind === 'mass') {
    scale = 'mass';
    meaning = `${raw} — ${value < 100 ? 'a haul one boat could land' : value < 10000 ? 'an industrial-scale weight' : 'a staggering weight'}`;
  } else {
    scale = value >= 1e6 ? 'huge' : value >= 100 ? 'large' : 'small';
    meaning = `${raw} — ${magnitudeWord(value)}${unit ? ` (${unit})` : ''}`;
  }
  return { raw, value, scale, meaning };
}

const UNIT_KIND: Record<string, string> = {
  year: 'duration', years: 'duration', month: 'duration', months: 'duration', week: 'duration', weeks: 'duration',
  day: 'duration', days: 'duration', hour: 'duration', hours: 'duration', minute: 'duration', minutes: 'duration',
  second: 'duration', seconds: 'duration', 'বছর': 'duration', 'সাল': 'duration', 'দিন': 'duration', 'दिन': 'duration',
  metre: 'distance', metres: 'distance', meter: 'distance', meters: 'distance', kilometre: 'distance',
  kilometres: 'distance', kilometer: 'distance', kilometers: 'distance', km: 'distance', mile: 'distance',
  miles: 'distance', feet: 'distance', foot: 'distance', ft: 'distance', 'মিটার': 'distance', 'मीटर': 'distance',
  tonne: 'mass', tonnes: 'mass', ton: 'mass', tons: 'mass', kg: 'mass', kilogram: 'mass', kilograms: 'mass',
  dollar: 'money', dollars: 'money', rupee: 'money', rupees: 'money', pound: 'money', pounds: 'money',
  euro: 'money', euros: 'money', 'টাকা': 'money', 'रुपये': 'money', 'रुपया': 'money',
};

function parseNumbers(original: string, reasons: string[]): SemanticNumber[] {
  const text = normalizeDigits(original);
  const out: SemanticNumber[] = [];
  const consumed: Array<[number, number]> = [];
  const overlaps = (a: number, b: number) => consumed.some(([x, y]) => a < y && b > x);
  const push = (n: SemanticNumber, a: number, b: number) => { out.push(n); consumed.push([a, b]); };

  // "one in five" — a share, not two counts.
  const shareRe = /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+in\s+(two|three|four|five|six|seven|eight|nine|ten|hundred|\d+)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = shareRe.exec(text))) {
    const num = NUMBER_WORDS[lower(m[1])] ?? parseFloat(m[1]);
    const den = NUMBER_WORDS[lower(m[2])] ?? parseFloat(m[2]);
    if (den > 0) {
      const pct = Math.round((num / den) * 1000) / 10;
      push({ raw: original.slice(m.index, m.index + m[0].length), value: pct, scale: 'percent',
        meaning: `${m[0]} — ${pct}% , a share of the whole` }, m.index, m.index + m[0].length);
    }
  }

  // Digit numbers (Bengali/Hindi digits already normalised, raw preserved).
  const digitRe = /([$₹£€])?\s*(\d(?:[\d,]*\d)?(?:\.\d+)?)\s*(%|percent|per\s*cent|শতাংশ|प्रतिशत)?\s*(thousand|million|billion|trillion|lakh|crore|হাজার|লাখ|কোটি|हज़ार|हजार|लाख|करोड़)?\s*(dollars?|rupees?|pounds?|euros?|টাকা|रुपये|रुपया|years?|months?|weeks?|days?|hours?|minutes?|seconds?|বছর|সাল|দিন|साल|दिन|metres?|meters?|kilometres?|kilometers?|km|miles?|feet|foot|ft|মিটার|मीटर|tonnes?|tons?|kg|kilograms?|litres?|liters?|people|children|families|boats?|ships?|species|homes?|villages?|fishermen|workers?|students?)?/gi;
  while ((m = digitRe.exec(text))) {
    if (!m[0].trim() || overlaps(m.index, m.index + m[0].length)) continue;
    const base = parseFloat(m[2].replace(/,/g, ''));
    if (!Number.isFinite(base)) continue;
    const mult = m[4] ? SCALE_WORDS[lower(m[4])] ?? 1 : 1;
    const value = base * mult;
    const unit = m[5] ? lower(m[5]) : null;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 12);
    const deep = /^\s*(deep|below|down)\b/i.test(after) || /\b(deep|depth)\b/i.test(text.slice(Math.max(0, m.index - 24), m.index));
    const isYear = !m[1] && !m[3] && !m[4] && !unit && /^\d{4}$/.test(m[2]) && base >= 1000 && base <= 2099;
    const kind = m[3] ? 'percent' : m[1] || (unit && UNIT_KIND[unit] === 'money') ? 'money'
      : isYear ? 'year' : unit && UNIT_KIND[unit] ? UNIT_KIND[unit] : 'count';
    const raw = original.slice(m.index, m.index + m[0].trimEnd().length).trim();
    push(describeNumber(raw, value, kind, unit, deep), m.index, m.index + m[0].length);
  }

  // Number words: "three children", "thirty years", "half", "a dozen".
  const wordRe = /\b(half|quarter|dozen|twice|double)\b|\b((?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[-\s])?(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred))\s+(percent|years?|months?|weeks?|days?|hours?|metres?|meters?|kilometres?|km|miles?|tonnes?|people|children|families|boats?|ships?|species|homes?|villages?|fishermen|workers?|students?|dollars?|rupees?)\b/gi;
  while ((m = wordRe.exec(text))) {
    if (overlaps(m.index, m.index + m[0].length)) continue;
    const raw = original.slice(m.index, m.index + m[0].length);
    if (m[1]) {
      const w = lower(m[1]);
      if (w === 'half' || w === 'quarter') {
        push({ raw, value: w === 'half' ? 50 : 25, scale: 'percent',
          meaning: `${raw} — ${w === 'half' ? 'half' : 'a quarter'} of the whole` }, m.index, m.index + m[0].length);
      } else if (w === 'dozen') {
        push(describeNumber(raw, 12, 'count', null, false), m.index, m.index + m[0].length);
      } else {
        push({ raw, value: 2, scale: 'count', meaning: `${raw} — two times as much, a doubling` }, m.index, m.index + m[0].length);
      }
      continue;
    }
    const parts = lower(m[2]).split(/[-\s]+/);
    let value = 0;
    for (const p of parts) value = p === 'hundred' ? (value || 1) * 100 : value + (NUMBER_WORDS[p] ?? 0);
    const unit = lower(m[3]);
    if (value === 1 && (unit === 'day' || unit === 'days')) continue; // "one day…" is an idiom, not a count
    const kind = unit === 'percent' ? 'percent' : UNIT_KIND[unit] ?? 'count';
    push(describeNumber(raw, value, kind, unit, false), m.index, m.index + m[0].length);
  }

  out.sort((a, b) => original.indexOf(a.raw) - original.indexOf(b.raw));
  for (const n of out) reasons.push(`number meaning: ${n.meaning}`);
  return out;
}

/* ------------------------------------------------------------------ */
/* Temporal order, place & time grounding                              */
/* ------------------------------------------------------------------ */

function temporalOf(text: string, clause: Clause, reasons: string[]):
  { temporal: SentenceSemantics['temporal']; cue: string | null } {
  const t = lower(normalizeDigits(text));
  const checks: Array<[SentenceSemantics['temporal'], RegExp, string]> = [
    ['duration', /\b(for\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|hundred|many|several)\s+(?:years?|months?|weeks?|days?|hours?|generations?|centuries)|all\s+(?:night|day|winter|summer|year)|throughout|since\s+\d{4}|during\s+the|for\s+centuries|for\s+generations)\b/, 'elapsed span'],
    ['future', /\b(will|shall|tomorrow|next\s+(?:year|week|month|summer|winter|morning)|soon|one\s+day|going\s+to|in\s+the\s+future|years\s+from\s+now)\b/, 'points ahead'],
    ['sequence', /\b(first|then|next|after|before|finally|at\s+last|meanwhile|afterwards|later|once\s+again|in\s+the\s+end|eventually)\b/, 'orders events'],
    ['past', /\b(yesterday|ago|once|long\s+ago|in\s+those\s+days|back\s+then|last\s+(?:night|week|month|year|summer|winter)|used\s+to)\b/, 'points back'],
    ['present', /\b(now|today|tonight|this\s+(?:morning|evening|year)|currently|these\s+days)\b/, 'present moment'],
  ];
  for (const [temporal, re, why] of checks) {
    const m = t.match(re);
    if (m) {
      reasons.push(`temporal ${temporal}: cue "${m[0]}" ${why}`);
      return { temporal, cue: m[0] };
    }
  }
  if (clause.tense) {
    reasons.push(`temporal ${clause.tense}: from verb tense ("${clause.action ?? ''}")`);
    return { temporal: clause.tense, cue: clause.action };
  }
  return { temporal: null, cue: null };
}

function placeOf(text: string, reasons: string[]): string | null {
  const toks = tokenize(text);
  // Preposition + NP ending in a place noun: "in the village school".
  for (let i = 0; i < toks.length; i++) {
    if (!PREPS.has(toks[i].word)) continue;
    const np = npFrom(toks, i + 1, text);
    if (!np) continue;
    const words = np.split(' ').map(cleanWord);
    if (words.some((w) => PLACE_NOUNS.has(w))) {
      reasons.push(`place grounding: "${np}"`);
      return np;
    }
    // Proper name after a preposition: "in Kolkata", "at Chandanpur".
    const first = toks[i + 1];
    if (first && /^[A-Z][a-z]+$/.test(first.raw) && first.start > 0) {
      reasons.push(`place grounding: proper name "${np}"`);
      return np;
    }
  }
  // Bare place-noun mention still grounds the scene ("the ocean remembers").
  for (const tok of toks) {
    if (PLACE_NOUNS.has(tok.word) && tok.word !== 'deep' && tok.word !== 'water') {
      const place = tok.raw.replace(/[.!?]+$/, '');
      reasons.push(`place grounding: setting noun "${place}"`);
      return place;
    }
  }
  return null;
}

function timeGroundOf(text: string, reasons: string[]): string | null {
  const t = normalizeDigits(text);
  const patterns = [
    /\bin\s+(?:the\s+)?\d{4}s?\b/i, /\b(?:centuries|generations|years|decades)\s+ago\b/i,
    /\b(?:last|next|this)\s+(?:night|morning|evening|week|month|year|summer|winter|spring|autumn)\b/i,
    /\b(?:at|before|after)\s+(?:dawn|dusk|noon|midnight|sunrise|sunset)\b/i,
    /\bin\s+the\s+(?:morning|evening|afternoon|night|dry\s+season|monsoon|winter|summer|spring)\b/i,
    /\bthat\s+(?:night|morning|day|summer|winter|year)\b/i, /\bduring\s+the\s+(?:war|famine|flood|drought|monsoon|night|day)\b/i,
    /\b(?:yesterday|today|tomorrow|tonight)\b/i, /\bsince\s+\d{4}\b/i,
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (m) {
      reasons.push(`time grounding: "${m[0]}"`);
      return m[0];
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Comparison / scale                                                  */
/* ------------------------------------------------------------------ */

const BIGGER_WORDS = new Set('more bigger larger greater higher deeper longer wider stronger faster richer older heavier taller further farther better worse'.split(' '));
const SMALLER_WORDS = new Set('less fewer smaller lower shallower shorter narrower weaker slower poorer younger lighter'.split(' '));
const SUPERLATIVES = new Set(
  'biggest largest smallest deepest shallowest longest shortest widest narrowest highest lowest strongest weakest richest poorest oldest youngest greatest least most best worst first last only'.split(' '),
);

function comparisonOf(text: string, clause: Clause, reasons: string[]): SentenceSemantics['comparison'] {
  const t = lower(text);
  const toks = tokenize(text);
  const subject = clause.agent;

  // Multiplier / equality: "twice as wide as", "as wide as", "the same as".
  let m = t.match(/\b(twice|double|half|three times|\d+\s*times)\s+as\s+(\w+)\s+as\b/);
  if (m) {
    const end = (m.index ?? 0) + m[0].length;
    const after = npFrom(toks, toks.findIndex((x) => x.start >= end), text);
    reasons.push(`comparison: "${m[0]}" scales one side against the other`);
    return { type: m[1] === 'half' ? 'less' : 'more', cue: m[0], bigger: m[1] === 'half' ? after : subject, smaller: m[1] === 'half' ? subject : after };
  }
  m = t.match(/\bas\s+(\w+)\s+as\b|\bthe\s+same\s+as\b|\bequal\s+to\b/);
  if (m) {
    const idx = toks.findIndex((x) => x.start >= (m!.index ?? 0) + m![0].length);
    const other = idx >= 0 ? npFrom(toks, idx, text) : null;
    reasons.push(`comparison: equality cue "${m[0]}"`);
    return { type: 'equal', cue: m[0], bigger: subject, smaller: other };
  }

  // Comparative + than: "more fish than the giant ships", "deeper than the well".
  m = t.match(/\b(more|less|fewer|bigger|larger|greater|higher|deeper|longer|wider|stronger|faster|richer|older|heavier|taller|further|farther|better|worse|smaller|lower|shallower|shorter|narrower|weaker|slower|poorer|younger|lighter)\b[^.!?]*?\bthan\b/);
  if (m) {
    const word = m[1];
    const thanEnd = (m.index ?? 0) + m[0].length;
    const idx = toks.findIndex((x) => x.start >= thanEnd);
    const other = idx >= 0 ? npFrom(toks, idx, text) : null;
    const isMore = BIGGER_WORDS.has(word);
    reasons.push(`comparison: "${word} … than" — ${isMore ? 'subject side is bigger' : 'subject side is smaller'}`);
    return {
      type: isMore ? 'more' : 'less', cue: m[0].trim(),
      bigger: isMore ? subject : other, smaller: isMore ? other : subject,
    };
  }

  // Superlative: "the largest port", "the oldest fisherman".
  m = t.match(/\bthe\s+(biggest|largest|smallest|deepest|shallowest|longest|shortest|widest|narrowest|highest|lowest|strongest|weakest|richest|poorest|oldest|youngest|greatest|best|worst)\b/)
    || t.match(/\b(most|least)\s+(\w+)\b/);
  if (m && SUPERLATIVES.has(m[1])) {
    reasons.push(`comparison: superlative "${m[0]}" — one against everything else`);
    return { type: 'superlative', cue: m[0], bigger: subject, smaller: null };
  }

  // Contrast of scale: "not a boat but a city", "tiny … enormous", "dwarfed".
  m = t.match(/\bnot\s+(?:a\s+|an\s+|the\s+)?(\w+)[^.!?]*?\bbut\s+(?:a\s+|an\s+|the\s+)?(\w+)/)
    || t.match(/\b(dwarf(?:ed|s)?|compared\s+(?:to|with)|versus|vs\.?|against\s+the\s+(?:vast|huge|enormous))\b/);
  if (m) {
    reasons.push(`comparison: contrast-of-scale cue "${m[0]}"`);
    return { type: 'contrast-scale', cue: m[0], bigger: m[2] ?? null, smaller: m[1] ?? null };
  }
  const hasTiny = /\b(tiny|small|little|miniature|speck)\b/.test(t);
  const hasHuge = /\b(huge|enormous|vast|giant|massive|immense|colossal)\b/.test(t);
  if (hasTiny && hasHuge) {
    reasons.push('comparison: tiny and enormous in one frame — contrast of scale');
    return { type: 'contrast-scale', cue: 'tiny … enormous', bigger: null, smaller: null };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Goal & conflict                                                     */
/* ------------------------------------------------------------------ */

function goalOf(text: string, reasons: string[]): string | null {
  const patterns = [
    /\b(?:wanted|wants|want|hoped|hopes|hope|dreamed|dreams|dream|tried|tries|try|needed|needs|need|decided|decides|planned|plans|plan|promised|promises|promise|set\s+out|longed|wished|wishes|wish|fought|struggled|worked|aimed|vowed|swore)\s+to\s+([^,;.!?]+)/i,
    /\b(?:searched|searching|looked|looking|hunted|hunting|waited|waiting)\s+for\s+([^,;.!?]+)/i,
    /\b(?:goal|dream|mission)\s+(?:was|is)\s+(?:to\s+)?([^,;.!?]+)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const goal = cleanNP(m[1].replace(/\s+(but|yet|however)\b.*$/i, ''));
      if (goal) {
        reasons.push(`goal: wants to "${goal}"`);
        return goal;
      }
    }
  }
  if (/চায়|চেয়েছিল|চাই/.test(text)) { reasons.push('goal: Bengali চায়/চেয়েছিল (wants/wanted)'); return 'চাওয়া (wanted)'; }
  if (/चाहता|चाहती|चाहा/.test(text)) { reasons.push('goal: Hindi चाहता/चाहा (wants/wanted)'); return 'चाहना (wanted)'; }
  return null;
}

const NEGATIVE = /\b(blocked|prevented|stopped|refused|failed|denied|forbidden|banned|trapped|stuck|ruined|destroyed|killed|died|dead|empty|lost|gone|broken|poison(?:ed)?|pollut\w+|plastic|oil\s+spill|dumped|thrown\s+away|starv\w+|hungry|flood\w*|storm|threat\w*|enemy|war|attack\w*|could\s+not|couldn't|cannot|can't|no\s+(?:money|food|water|home|choice)|ran\s+out|against)\b/i;

function conflictOf(text: string, goal: string | null, reasons: string[]): string | null {
  const but = text.match(/\b(?:but|however|yet|nevertheless)\b[,\s]+([^.!?]+)/i);
  if (but && (goal || NEGATIVE.test(but[1]) || NEGATIVE.test(text))) {
    const conflict = cleanNP(but[1]);
    if (conflict) {
      reasons.push(`conflict: turn against the goal — "${conflict}"`);
      return conflict;
    }
  }
  const blocked = text.match(/\b(blocked|prevented|stopped|refused|failed|denied|forbidden|banned|trapped|struggled|fought|threatened|attacked)\b([^.!?]*)/i)
    || text.match(/\b(could\s+not|couldn't|cannot|can't)\s+([^.!?]+)/i);
  if (blocked) {
    const conflict = cleanNP(`${blocked[1]}${blocked[2] ?? ''}`);
    if (conflict) {
      reasons.push(`conflict: obstacle — "${conflict}"`);
      return conflict;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Irony / sarcasm                                                     */
/* ------------------------------------------------------------------ */

const STRONG_PRAISE = [
  /\bjust\s+perfect\b/i, /\boh,?\s+great\b/i, /\bgreat,?\s+another\b/i, /\bwhat\s+a\s+(?:perfect|wonderful|lovely|beautiful|brilliant)\b/i,
  /\bclean\s+guardians?\b/i, /\bguardians?\s+of\s+the\b/i, /\bprotectors?\s+of\s+the\b/i,
  /\bsaviou?rs?\s+of\s+the\b/i, /\bnot\s+exactly\s+(?:clean|perfect|safe|honest)\b/i, /\bhardly\s+a\s+(?:guardian|hero|protector)\b/i,
];
const WEAK_PRAISE = /\b(great|perfect|wonderful|brilliant|lovely|beautiful|generous|hero(?:es)?|genius|clean|safe|honest|kind)\b/i;

function ironyOf(text: string, neighbours: string, reasons: string[]): SentenceSemantics['irony'] {
  const negativeHere = NEGATIVE.test(text);
  for (const re of STRONG_PRAISE) {
    const m = text.match(re);
    if (m && (negativeHere || NEGATIVE.test(neighbours))) {
      const guardian = /guardian|protector|saviou?r|clean/i.test(m[0]);
      reasons.push(`irony: praise "${m[0]}" against a negative context — meant as its opposite`);
      return {
        isIrony: true, cue: m[0], literal: m[0],
        intended: guardian
          ? 'the opposite — harming the very thing they claim to protect'
          : 'the opposite — this is bad, not good',
      };
    }
  }
  const weak = text.match(WEAK_PRAISE);
  const quoted = text.match(/["“](great|perfect|clean|safe|honest|wonderful)["”]/i);
  if ((weak && negativeHere) || quoted) {
    const cue = (quoted ?? weak)![0];
    reasons.push(`irony: praise word "${cue}" inside a damaging scene reads as sarcasm`);
    return { isIrony: true, cue, literal: cue, intended: 'the opposite — this is bad, not good' };
  }
  if (weak) reasons.push(`praise "${weak[0]}" with no negative context — read as sincere, not irony`);
  return null;
}

/* ------------------------------------------------------------------ */
/* Question type & implied meaning                                     */
/* ------------------------------------------------------------------ */

function questionOf(text: string, reasons: string[]): SentenceSemantics['questionType'] {
  if (!text.includes('?')) return null;
  const t = lower(text);
  let type: SentenceSemantics['questionType'];
  if (/\b(which|whether|should|shall|do|does|is|are|can|could)\b[^?]*\bor\b/.test(t)) type = 'choice';
  else if (/\b(prove|dare|says\s+who|why\s+should\s+(?:we|i|anyone)|how\s+dare|do\s+you\s+really\s+think|who\s+are\s+you\s+to)\b/.test(t)) type = 'challenge';
  else if (/\b(who\s+would|how\s+many\s+more|what\s+if|isn't\s+it|aren't\s+we|don't\s+we|can\s+we\s+afford|why\s+wait|what\s+good|how\s+long\s+(?:must|can|will)|who\s+will\s+(?:save|stop|listen))\b/.test(t)) type = 'rhetorical';
  else type = 'genuine';
  reasons.push(`question type: ${type}`);
  return type;
}

const IMPLIED: Array<[RegExp, string]> = [
  [/\bonly\b/i, 'only — less than expected; exclusion / smallness'],
  [/\beven\b/i, 'even — beyond expectation; the extreme case also holds'],
  [/\bstill\b/i, 'still — persists against expectation that it would stop'],
  [/\balready\b/i, 'already — earlier than expected'],
  [/\bagain\b/i, 'again — repetition; this has happened before'],
  [/\bjust\b/i, 'just — minimising; presented as small or recent'],
  [/\bnever\b/i, 'never — absolute; not once, ever'],
  [/\balways\b/i, 'always — absolute; without exception'],
  [/\bat\s+least\b/i, 'at least — a floor, with worse possibly hidden'],
  [/\b(?:hardly|barely)\b/i, 'hardly/barely — near-failure; almost not at all'],
  [/\bactually\b/i, 'actually — corrects an assumption the listener may hold'],
  [/\byet\b/i, 'yet — contrast with what was expected by now'],
];

function impliedOf(text: string, reasons: string[]): string | null {
  const hits = IMPLIED.filter(([re]) => re.test(text)).map(([, gloss]) => gloss);
  if (!hits.length) return null;
  reasons.push(`implied meaning: ${hits.join('; ')}`);
  return hits.join('; ');
}

/* ------------------------------------------------------------------ */
/* Foreshadowing -> payoff linking                                     */
/* ------------------------------------------------------------------ */

const SETUP_CUE = /\b(little\s+did\s+\w+\s+know|would\s+later|one\s+day|secret|hidden|promise[ds]?|vow(?:ed)?|omen|warning|strange|kept\s+(?:the|a|his|her)|remember\s+this|named|born|seed|map|key|letter|locked|buried|whispered)\b/i;
const PAYOFF_CUE = /\b(at\s+last|finally|that\s+is\s+why|that's\s+why|turned\s+out|revealed|the\s+secret\s+was|kept\s+(?:his|her|the)\s+promise|years\s+later|returned|opened|unlocked|found|grew\s+into|came\s+true|in\s+the\s+end)\b/i;
/** Setup object -> payoff verb/object synonyms. */
const SETUP_PAYOFF_PAIRS: Array<[RegExp, RegExp]> = [
  [/\bpromise[ds]?\b/i, /\b(kept|fulfilled|honoured|honored|promise)\b/i],
  [/\bsecret\b/i, /\b(revealed|told|secret|truth)\b/i],
  [/\bseed\b/i, /\b(grew|tree|flower|bloomed|harvest)\b/i],
  [/\bkey\b/i, /\b(opened|unlocked|key|gate|door)\b/i],
  [/\bmap\b/i, /\b(found|treasure|reached|map)\b/i],
  [/\bletter\b/i, /\b(read|arrived|letter|news)\b/i],
  [/\bwarning\b/i, /\b(came\s+true|ignored|warning|too\s+late)\b/i],
  [/\bhidden|buried|locked\b/i, /\b(found|opened|uncovered|dug\s+up|revealed)\b/i],
];

function linkForeshadowing(captions: readonly string[], out: SentenceSemantics[]): void {
  const stems = captions.map(contentStems);
  const bestForPayoff = new Map<number, { setup: number; score: number }>();

  const score = (i: number, j: number): number => {
    let shared = 0;
    for (const s of stems[i]) if (stems[j].has(s)) shared++;
    let synonym = 0;
    for (const [setupRe, payoffRe] of SETUP_PAYOFF_PAIRS) {
      if (setupRe.test(captions[i]) && payoffRe.test(captions[j])) synonym++;
    }
    return shared * 2 + synonym * 3;
  };

  for (let j = 0; j < captions.length; j++) {
    const isPayoff = PAYOFF_CUE.test(captions[j]);
    for (let i = 0; i < j; i++) {
      const isSetup = SETUP_CUE.test(captions[i]);
      if (!isSetup && !isPayoff) continue;
      const s = score(i, j);
      // Evidence bar: a payoff cue needs a real link back; a strong setup
      // ("little did they know / would later") may link on one shared word.
      const strongSetup = /little\s+did\s+\w+\s+know|would\s+later/i.test(captions[i]);
      const enough = isPayoff ? s >= 4 : strongSetup && s >= 2;
      if (!enough) continue;
      const prev = bestForPayoff.get(j);
      if (!prev || s > prev.score) bestForPayoff.set(j, { setup: i, score: s });
    }
  }

  for (const [j, { setup: i }] of [...bestForPayoff.entries()].sort((a, b) => a[0] - b[0])) {
    if (out[j].payoffOf === null) {
      out[j].payoffOf = i;
      out[j].reasons.push(`payoff: resolves the setup planted in caption ${i}`);
    }
    if (out[i].foreshadowOf === null) {
      out[i].foreshadowOf = j;
      out[i].reasons.push(`foreshadowing: setup planted here pays off in caption ${j}`);
    }
  }
  // Setup cues with no evidenced payoff stay unlinked — never fabricate one.
  for (let i = 0; i < captions.length; i++) {
    if (out[i].foreshadowOf === null && SETUP_CUE.test(captions[i])) {
      out[i].reasons.push('setup cue present, but no later payoff found in this script');
    }
  }
}

/* ------------------------------------------------------------------ */
/* Public entry point                                                  */
/* ------------------------------------------------------------------ */

export function analyzeSemantics(captions: readonly string[]): SentenceSemantics[] {
  const out: SentenceSemantics[] = captions.map((raw, index) => {
    const text = (raw ?? '').trim();
    const reasons: string[] = [];
    if (!text) {
      return {
        index, agent: null, action: null, patient: null, temporal: null, temporalCue: null,
        comparison: null, numbers: [], place: null, timeGround: null, goal: null, conflict: null,
        foreshadowOf: null, payoffOf: null, irony: null, questionType: null, implied: null,
        reasons: ['empty caption'],
      };
    }
    const clause = parseClause(text, reasons);
    const { temporal, cue: temporalCue } = temporalOf(text, clause, reasons);
    const goal = goalOf(text, reasons);
    const neighbours = [captions[index - 1] ?? '', captions[index + 1] ?? ''].join(' ');
    return {
      index,
      agent: clause.agent,
      action: clause.action,
      patient: clause.patient,
      temporal,
      temporalCue,
      comparison: comparisonOf(text, clause, reasons),
      numbers: parseNumbers(text, reasons),
      place: placeOf(text, reasons),
      timeGround: timeGroundOf(text, reasons),
      goal,
      conflict: conflictOf(text, goal, reasons),
      foreshadowOf: null,
      payoffOf: null,
      irony: ironyOf(text, neighbours, reasons),
      questionType: questionOf(text, reasons),
      implied: impliedOf(text, reasons),
      reasons,
    };
  });
  linkForeshadowing(captions, out);
  return out;
}
