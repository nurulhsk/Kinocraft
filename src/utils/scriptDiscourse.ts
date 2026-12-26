/**
 * Script discourse & entity analysis (pure TypeScript, no AI model).
 *
 * PulseCut / Vector Forge consume narration captions sentence by sentence.
 * A caption in isolation is ambiguous: "It destroyed the bridge" needs the
 * river from the previous sentence, "but" flips the visual mood, "her heart
 * sank" must not be drawn as a literal sinking heart, and "not fear but
 * courage" must affirm courage, not fear. This module resolves those
 * cross-sentence signals deterministically:
 *
 *  - discourse relation of each sentence to the previous one, with the
 *    discourse markers that justify it;
 *  - entity tracking: recurring noun subjects / noun phrases / proper names,
 *    pronoun resolution (it / they / he / she / this / ...) to the most
 *    salient compatible antecedent, and an entity-continuity score;
 *  - metaphor / idiom detection with subject vs vehicle and a plain
 *    meaning, so illustration draws the intended image, not the literal one;
 *  - negation scope: the negated span and, where the sentence supplies one,
 *    the affirmed span ("not X but Y", "without X, Y");
 *  - rhetorical devices: rhetorical question, repetition / anaphora,
 *    rule of three / list, direct address (plus parallelism / hyperbole);
 *  - whole-script thesis extraction: topic terms by term frequency,
 *    a thesis-sentence pick, and a short topic label.
 *
 * Everything is lexicon + heuristic scoring: deterministic, offline, and
 * safe to run per script revision. Confidence fields mark heuristic picks
 * so downstream engines can fall back instead of trusting a weak guess.
 */

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type DiscourseRelation =
  | 'opening'
  | 'continuation'
  | 'cause'
  | 'contrast'
  | 'example'
  | 'conclusion'
  | 'question-answer'
  | 'elaboration'
  | 'sequence'
  | 'turning-point';

/** A caption as PulseCut holds it, or a bare sentence string. */
export type DiscourseCaptionInput =
  | string
  | { text: string }
  | { caption: string };

export interface DiscourseMarker {
  /** Surface form found in the sentence, lower-cased. */
  marker: string;
  relation: Exclude<DiscourseRelation, 'opening'>;
  /** Character offset of the marker inside the sentence text. */
  start: number;
  /** True when the marker opens the sentence (strongest signal). */
  sentenceInitial: boolean;
  /** Lexicon strength 0..1 before position weighting. */
  strength: number;
}

export type EntityKind = 'person' | 'group' | 'place' | 'thing' | 'abstract' | 'name' | 'unknown';
export type EntityGender = 'female' | 'male' | 'person' | 'thing' | 'unknown';
export type EntityNumber = 'singular' | 'plural' | 'unknown';

export interface EntityMention {
  sentenceIndex: number;
  /** Surface text of this mention ("the river", "Maria", "it"). */
  text: string;
  kind: 'name' | 'noun-phrase' | 'subject' | 'pronoun';
  /** Set when kind === 'pronoun'. */
  pronoun?: string;
  /** Character offset inside the sentence text. */
  start: number;
}

export interface TrackedEntity {
  /** Normalised head lemma, e.g. "river", "farmer", "maria". */
  id: string;
  /** Most informative surface label seen, e.g. "clean water", "Maria". */
  label: string;
  kind: EntityKind;
  gender: EntityGender;
  number: EntityNumber;
  mentions: EntityMention[];
  mentionCount: number;
  firstSentence: number;
  lastSentence: number;
  /** Mentioned in at least two sentences (pronoun mentions included). */
  isRecurring: boolean;
  /** Times the entity was the grammatical subject of its sentence. */
  subjectCount: number;
}

export interface PronounResolution {
  pronoun: string;
  sentenceIndex: number;
  start: number;
  /** Resolved entity id, or null for expletive / generic / unresolved. */
  entityId: string | null;
  entityLabel: string | null;
  confidence: number; // 0..1
  reason: string;
}

export interface MetaphorHit {
  kind: 'idiom' | 'metaphor' | 'simile';
  /** Matched surface text. */
  text: string;
  /** Canonical form, e.g. "heart sank", "X is a Y". */
  canonical: string;
  /** What is really being talked about (the tenor). */
  subject: string;
  /** The figurative image borrowed to describe it. */
  vehicle: string;
  /** Plain-language meaning for narration / illustration direction. */
  plainMeaning: string;
  /** What an illustration should show instead of the literal vehicle. */
  intendedVisual: string;
  start: number;
  confidence: number; // 0..1
}

export interface NegationScope {
  /** Negation cue: "not", "never", "no", "without", "n't", ... */
  cue: string;
  start: number;
  /** The span being denied, e.g. "fear" in "not fear but courage". */
  negatedSpan: string;
  /** The span the sentence affirms instead, when it supplies one. */
  affirmedSpan: string | null;
  scope: 'contrast-pair' | 'clause' | 'phrase' | 'absence';
}

export type RhetoricalDeviceType =
  | 'rhetorical-question'
  | 'anaphora'
  | 'repetition'
  | 'rule-of-three'
  | 'list'
  | 'direct-address'
  | 'parallelism'
  | 'hyperbole';

export interface RhetoricalDevice {
  type: RhetoricalDeviceType;
  text: string;
  confidence: number; // 0..1
  detail: string;
  /** Extracted items for list / rule-of-three devices. */
  items?: string[];
}

export interface SentenceDiscourse {
  index: number;
  /** Index of the input caption this sentence came from. */
  captionIndex: number;
  text: string;
  relation: DiscourseRelation;
  relationConfidence: number; // 0..1
  relationReasons: string[];
  markers: DiscourseMarker[];
  isQuestion: boolean;
  /** Entity ids mentioned (directly or via resolved pronoun) here. */
  entityIds: string[];
  /** Entity id of the grammatical subject, when identified. */
  subjectEntityId: string | null;
  newEntityIds: string[];
  recurringEntityIds: string[];
  pronounResolutions: PronounResolution[];
  /**
   * 0..1 overlap of this sentence's entities with the previous sentence.
   * 1 = same subject/entities carry over (keep the scene), low = topic
   * break (a cut / new establishing shot is justified). Opening = 1.
   */
  entityContinuity: number;
  metaphors: MetaphorHit[];
  negations: NegationScope[];
  devices: RhetoricalDevice[];
}

export interface TopicTerm {
  term: string;
  count: number;
  sentenceCount: number;
  score: number;
}

export interface ThesisPick {
  sentenceIndex: number;
  text: string;
  score: number;
  confidence: number; // 0..1, margin over the runner-up
  reasons: string[];
}

export interface DiscourseAnalysis {
  version: 1;
  sentences: SentenceDiscourse[];
  /** All tracked entities, most-mentioned first. */
  entities: TrackedEntity[];
  /** Entities mentioned in >= 2 sentences, most-mentioned first. */
  recurringEntities: TrackedEntity[];
  relationCounts: Partial<Record<DiscourseRelation, number>>;
  /** Mean entityContinuity over non-opening sentences (1 if none). */
  averageContinuity: number;
  topicTerms: TopicTerm[];
  thesis: ThesisPick | null;
  /** Short human label, e.g. "Clean Water". Empty for an empty script. */
  topicLabel: string;
}

// ---------------------------------------------------------------------------
// Lexicons
// ---------------------------------------------------------------------------

const STOPWORDS = new Set((
  'the a an and or but if then else when while although though because since so as at by for from in into of off on onto out over to under up upon with within without ' +
  'is are was were be been being am do does did done have has had having will would shall should can could may might must ought ' +
  'i you he she it we they me him her us them my your his its our their mine yours hers ours theirs this that these those there here ' +
  'what which who whom whose why how where when ' +
  'not no nor never none nothing nobody nowhere neither either both each every any some all one two first second ' +
  'very too also just only even still already yet again more most much many few own same than then now ' +
  'about above after before between through during per via among against along across behind beyond plus except ' +
  'say said says get gets got go goes went come came make made take took see saw know knew think thought ' +
  'really actually basically literally simply quite rather pretty almost nearly often sometimes always usually ever back yourself yourselves myself himself herself itself themselves imagine suppose ' +
  'thing things way ways part parts kind sort lot bit something anything everything someone anyone everyone'
).split(' '));

/** Words that end a noun phrase (verbs, auxiliaries, prepositions...). */
const NP_STOP = new Set((
  'is are was were be been being am do does did have has had will would shall should can could may might must ' +
  'and or but if then than as at by for from in into of off on onto out over to under up upon with within without about above after before between through during among against along across behind beyond ' +
  'not no never very too also just only even still already yet again now there here who whom which that this these those it they he she we you i ' +
  'when while because since although though unless until so such more most much many few own same other another'
).split(' '));

const COMMON_VERBS = new Set((
  'go goes went come comes came run runs ran walk walks walked stand stands stood sit sits sat fall falls fell rise rises rose ' +
  'grow grows grew build builds built make makes made take takes took give gives gave keep keeps kept hold holds held ' +
  'bring brings brought carry carries carried lead leads led follow follows followed turn turns turned change changes changed ' +
  'open opens opened close closes closed begin begins began start starts started end ends ended stop stops stopped ' +
  'live lives lived die dies died kill kills killed save saves saved help helps helped protect protects protected ' +
  'destroy destroys destroyed break breaks broke broken flood floods flooded flow flows flowed rain rains rained ' +
  'shine shines shone burn burns burned cover covers covered fill fills filled spread spreads call calls called ' +
  'work works worked play plays played speak speaks spoke talk talks talked listen listens listened watch watches watched ' +
  'look looks looked see sees saw hear hears heard feel feels felt know knows knew think thinks thought believe believes believed ' +
  'want wants wanted need needs needed love loves loved hate hates hated hope hopes hoped fear fears feared wait waits waited ' +
  'arrive arrives arrived leave leaves left return returns returned stay stays stayed remain remains remained become becomes became ' +
  'show shows showed prove proves proved mean means meant matter matters seem seems seemed happen happens happened ' +
  'plant plants planted harvest harvests harvested collect collects collected drink drinks drank eat eats ate ' +
  'smile smiles smiled laugh laughs laughed cry cries cried sing sings sang dance dances danced ' +
  'cross crosses crossed climb climbs climbed swim swims swam fly flies flew drive drives drove ride rides rode ' +
  'write writes wrote read reads tell tells told ask asks asked answer answers answered ' +
  'win wins won lose loses lost fight fights fought defend defends defended attack attacks attacked ' +
  'pay pays paid buy buys bought sell sells sold cost costs earn earns earned spend spends spent ' +
  'rise set sets put puts lay lays laid hang hangs hung shake shakes shook tremble trembles trembled ' +
  'whisper whispers whispered shout shouts shouted scream screams screamed ' +
  'remember remembers remembered forget forgets forgot dream dreams dreamed ' +
  'suffer suffers suffered survive survives survived recover recovers recovered heal heals healed ' +
  'prevent prevents prevented cause causes caused create creates created produce produces produced ' +
  'provide provides provided supply supplies supplied support supports supported ' +
  'destroy vanish vanishes vanished disappear disappears disappeared appear appears appeared ' +
  'surrender surrenders surrendered rebuild rebuilds rebuilt wait rebuilds ' +
  'destroyed flooded washed swept drowned sank sunk exploded collapsed crumbled'
).split(' '));

const ADJECTIVES = new Set((
  'clean dirty pure fresh safe dangerous healthy sick strong weak big small large little huge tiny long short high low deep shallow ' +
  'old young new ancient modern early late first last next other same different certain sure true false real whole full empty ' +
  'good bad great poor rich happy sad angry afraid brave kind cruel gentle rough smooth soft hard bright dark light heavy ' +
  'dry wet hot cold warm cool green red blue white black golden silver quiet loud silent busy empty crowded lonely ' +
  'beautiful ugly pretty plain simple difficult easy hard important necessary possible impossible ready able free ' +
  'faded torn broken cracked dusty muddy fertile barren lush dense sparse narrow wide steep flat round sharp blunt'
).split(' '));

const FEMALE_NOUNS = new Set('woman girl mother sister daughter wife queen princess grandmother aunt lady widow bride heroine actress nun female widow'.split(' '));
const MALE_NOUNS = new Set('man boy father brother son husband king prince grandfather uncle gentleman widower groom hero actor monk male'.split(' '));
const PERSON_NOUNS = new Set((
  'person people child baby farmer teacher doctor nurse worker leader chief elder neighbour neighbor friend stranger visitor guest ' +
  'student pupil writer singer artist engineer soldier guard officer merchant trader fisherman hunter shepherd priest monk nun ' +
  'mother father sister brother daughter son wife husband woman man girl boy grandmother grandfather queen king princess prince ' +
  'lady gentleman aunt uncle cousin widow widower bride groom hero heroine actor actress author poet scientist ' +
  'villager citizen resident owner driver cook baker tailor weaver potter blacksmith carpenter'
).split(' '));
// Existing lexical human-class ontology, exposed to the native scene
// graph. This is a class capability, not a guessed named identity.
export function literalPersonClass(head:string){
 const word=lemma(head.toLowerCase());
 if(!PERSON_NOUNS.has(word)&&!MALE_NOUNS.has(word)&&!FEMALE_NOUNS.has(word))return null;
 const gender=MALE_NOUNS.has(word)?'male' as const:FEMALE_NOUNS.has(word)?'female' as const:'neutral' as const;
 const exact=/^(?:person|people|human|man|woman|boy|girl|child|baby|mother|father|elder|grandmother|grandfather)$/u.test(word);
 return {word,gender,exact};
}
const GROUP_NOUNS = new Set('family village town city community crowd team group government army tribe clan committee council company school hospital market nation country world generation'.split(' '));
const PLACE_NOUNS = new Set((
  'village town city river lake sea ocean mountain hill valley forest field farm garden road bridge house home school hospital market temple mosque church ' +
  'country land island desert coast shore bank cliff cave well pond stream waterfall harbour harbor port station shop palace hut cottage'
).split(' '));
const ABSTRACT_NOUNS = new Set((
  'hope fear anger joy sorrow grief love hate courage pride shame guilt pain hunger thirst debt wealth poverty freedom justice truth lie dream memory ' +
  'time life death birth future past history story idea thought mind heart soul spirit faith doubt trust power strength weakness beauty ' +
  'silence noise light darkness shadow anger peace war hunger disease health illness knowledge wisdom ignorance ' +
  'rain drought flood storm wind fire earth water air' // elements behave as things; kept abstract-ish for metaphor subjects
).split(' '));
const TEMPORAL_NOUNS = new Set('day night morning evening afternoon year month week hour minute moment today tomorrow yesterday season summer winter spring autumn fall dawn dusk noon midnight'.split(' '));
const META_NOUNS = new Set('example fact reason result conclusion question answer way thing part kind sort case point matter issue side end beginning'.split(' '));

const DETERMINERS = new Set('the a an this that these those my your his her its our their each every any some no another'.split(' '));
const PRONOUNS = new Set('it its itself they them their theirs themselves he him his himself she her hers herself this that these those'.split(' '));

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
const r2 = (v: number) => Math.round(v * 100) / 100;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface Token { word: string; lower: string; start: number; end: number }

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  const re = /[A-Za-z][A-Za-z'’-]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out.push({ word: m[0], lower: m[0].toLowerCase().replace(/’/g, "'"), start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** Light lemma: possessives and regular plurals, a few irregulars. */
export function lemma(word: string): string {
  let w = word.toLowerCase().replace(/’/g, "'");
  if (w.endsWith("'s")) w = w.slice(0, -2);
  const irregular: Record<string, string> = {
    people: 'people', children: 'child', men: 'man', women: 'woman',
    feet: 'foot', teeth: 'tooth', geese: 'goose', mice: 'mouse', lives: 'life',
    wives: 'wife', leaves: 'leaf', wolves: 'wolf', knives: 'knife', news: 'news', series: 'series', species: 'species',
  };
  if (irregular[w]) return irregular[w];
  if (w.length > 4 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (/(sses|shes|ches|xes|zes)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

function isVerbLike(lower: string): boolean {
  if (COMMON_VERBS.has(lower)) return true;
  if (lower.length > 4 && (lower.endsWith('ed') || lower.endsWith('ing'))) {
    // Guard common non-verbs ending in -ed/-ing.
    if (['red', 'bed', 'seed', 'king', 'ring', 'string', 'morning', 'evening', 'spring', 'thing', 'during'].includes(lower)) return false;
    return true;
  }
  return false;
}

function splitSentences(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  // Protect common abbreviations / decimals from the splitter.
  const guarded = clean
    .replace(/\b(e\.g|i\.e|etc|Mr|Mrs|Ms|Dr|St|vs)\./gi, '$1\u0001')
    .replace(/(\d)\.(\d)/g, '$1\u0001$2');
  const parts = guarded.match(/[^.!?…]+(?:[.!?…]+["'”’)]*)?/g) ?? [guarded];
  return parts
    .map(p => p.replace(/\u0001/g, '.').trim())
    .filter(p => /[A-Za-z0-9]/.test(p));
}

// ---------------------------------------------------------------------------
// Discourse markers & relation to the previous sentence
// ---------------------------------------------------------------------------

type MarkerRelation = DiscourseMarker['relation'];

/** [marker, relation, strength]. Longest match wins at any position. */
const MARKERS: ReadonlyArray<readonly [string, MarkerRelation, number]> = [
  // turning point
  ['but then everything changed', 'turning-point', 1], ['everything changed', 'turning-point', 0.95],
  ['that changed everything', 'turning-point', 0.95], ['changed everything', 'turning-point', 0.9],
  ['never the same again', 'turning-point', 0.9], ['never the same', 'turning-point', 0.85],
  ['from that day on', 'turning-point', 0.9], ['from that day', 'turning-point', 0.8],
  ['from then on', 'turning-point', 0.85], ['until one day', 'turning-point', 0.9],
  ['then one day', 'turning-point', 0.85], ['one day', 'turning-point', 0.55],
  ['but then', 'turning-point', 0.8], ['suddenly', 'turning-point', 0.8],
  ['all at once', 'turning-point', 0.75], ['out of nowhere', 'turning-point', 0.8],
  ['just then', 'turning-point', 0.65], ['at that moment', 'turning-point', 0.6],
  ['turning point', 'turning-point', 0.9],
  // conclusion
  ['in conclusion', 'conclusion', 1], ['to conclude', 'conclusion', 1],
  ['in summary', 'conclusion', 1], ['to sum up', 'conclusion', 0.95],
  ['all in all', 'conclusion', 0.9], ['taken together', 'conclusion', 0.9],
  ['in short', 'conclusion', 0.85], ['the lesson is', 'conclusion', 0.9],
  ['this means that', 'conclusion', 0.85], ['this means', 'conclusion', 0.8],
  ['that is why', 'conclusion', 0.8], ["that's why", 'conclusion', 0.8],
  ['therefore', 'conclusion', 0.9], ['thus', 'conclusion', 0.8],
  ['hence', 'conclusion', 0.8], ['overall', 'conclusion', 0.75],
  ['in the end', 'conclusion', 0.7], ['ultimately', 'conclusion', 0.65],
  // example
  ['for example', 'example', 1], ['for instance', 'example', 1],
  ['to illustrate', 'example', 0.95], ['such as', 'example', 0.85],
  ['e.g.', 'example', 0.95], ['namely', 'example', 0.8],
  ['in particular', 'example', 0.65], ['consider', 'example', 0.55],
  ['take', 'example', 0.3],
  // contrast
  ['on the other hand', 'contrast', 0.95], ['in contrast', 'contrast', 0.95],
  ['even though', 'contrast', 0.9], ['in spite of', 'contrast', 0.9],
  ['nevertheless', 'contrast', 0.9], ['nonetheless', 'contrast', 0.9],
  ['conversely', 'contrast', 0.9], ['although', 'contrast', 0.85],
  ['however', 'contrast', 0.9], ['despite', 'contrast', 0.85],
  ['whereas', 'contrast', 0.85], ['instead', 'contrast', 0.7],
  ['unlike', 'contrast', 0.7], ['rather than', 'contrast', 0.65],
  ['even so', 'contrast', 0.8], ['all the same', 'contrast', 0.75],
  ['but', 'contrast', 0.75], ['yet', 'contrast', 0.7],
  ['though', 'contrast', 0.6], ['while', 'contrast', 0.45],
  // cause / result
  ['as a result of', 'cause', 0.95], ['as a result', 'cause', 0.9],
  ['as a consequence', 'cause', 0.9], ['for this reason', 'cause', 0.9],
  ['due to', 'cause', 0.9], ['owing to', 'cause', 0.9],
  ['because of', 'cause', 0.95], ['because', 'cause', 0.95],
  ['consequently', 'cause', 0.85], ['thanks to', 'cause', 0.8],
  ['so that', 'cause', 0.75], ['resulting in', 'cause', 0.8],
  ['led to', 'cause', 0.75], ['leads to', 'cause', 0.75],
  ['caused by', 'cause', 0.85], ['causes', 'cause', 0.7], ['caused', 'cause', 0.7],
  ['since', 'cause', 0.55], ['so', 'cause', 0.5],
  // sequence
  ['after that', 'sequence', 0.9], ['before that', 'sequence', 0.85],
  ['following this', 'sequence', 0.85], ['subsequently', 'sequence', 0.85],
  ['afterwards', 'sequence', 0.85], ['at first', 'sequence', 0.75],
  ['in the beginning', 'sequence', 0.7], ['meanwhile', 'sequence', 0.65],
  ['eventually', 'sequence', 0.65], ['finally', 'sequence', 0.65],
  ['next', 'sequence', 0.7], ['then', 'sequence', 0.65],
  ['later', 'sequence', 0.6], ['first', 'sequence', 0.55],
  ['second', 'sequence', 0.55], ['third', 'sequence', 0.55],
  ['after', 'sequence', 0.4], ['before', 'sequence', 0.4],
  // elaboration
  ['in other words', 'elaboration', 0.95], ['that is to say', 'elaboration', 0.95],
  ['i.e.', 'elaboration', 0.9], ['that is', 'elaboration', 0.7],
  ['in fact', 'elaboration', 0.8], ["what's more", 'elaboration', 0.85],
  ['furthermore', 'elaboration', 0.85], ['moreover', 'elaboration', 0.85],
  ['additionally', 'elaboration', 0.8], ['besides', 'elaboration', 0.7],
  ['above all', 'elaboration', 0.7], ['indeed', 'elaboration', 0.65],
  ['especially', 'elaboration', 0.6], ['particularly', 'elaboration', 0.6],
  ['specifically', 'elaboration', 0.65], ['actually', 'elaboration', 0.5],
  // continuation
  ['in the same way', 'continuation', 0.8], ['similarly', 'continuation', 0.8],
  ['likewise', 'continuation', 0.8], ['as well', 'continuation', 0.6],
  ['also', 'continuation', 0.55], ['again', 'continuation', 0.45],
  ['and', 'continuation', 0.35],
];

const CHANGE_VERBS = new Set('changed broke collapsed fell died arrived returned vanished disappeared exploded crumbled flooded washed swept destroyed saved escaped awoke woke'.split(' '));

function findMarkers(text: string): DiscourseMarker[] {
  const lower = ` ${text.toLowerCase()} `;
  const found: DiscourseMarker[] = [];
  const claimed: Array<[number, number]> = [];
  const sorted = [...MARKERS].sort((a, b) => b[0].length - a[0].length);
  for (const [marker, relation, strength] of sorted) {
    const re = new RegExp(`(?<![A-Za-z'])${escapeRe(marker)}(?![A-Za-z'])`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower)) !== null) {
      const start = m.index - 1; // undo the padding space
      const end = start + marker.length;
      if (claimed.some(([s, e]) => start < e && end > s)) continue;
      // Weak single words only count near the sentence opening, where they
      // do discourse work ("And she left", "So the village..."). Mid-sentence
      // "and"/"so"/"take" is ordinary grammar, not a discourse signal.
      const wordsBefore = text.slice(0, Math.max(0, start)).trim().split(/\s+/).filter(Boolean).length;
      if (strength < 0.6 && wordsBefore > 2) continue;
      if (marker === 'take' && wordsBefore > 0) continue;
      if (marker === 'so' && wordsBefore > 1 && !/,\s*$/.test(text.slice(0, start))) continue;
      claimed.push([start, end]);
      found.push({ marker, relation, start, sentenceInitial: wordsBefore <= 1, strength });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

interface RelationPick { relation: DiscourseRelation; confidence: number; reasons: string[] }

function pickRelation(
  index: number,
  text: string,
  markers: DiscourseMarker[],
  prev: { isQuestion: boolean; devices?: RhetoricalDevice[] } | null,
  entityContinuity: number,
): RelationPick {
  if (index === 0 || !prev) {
    return { relation: 'opening', confidence: 1, reasons: ['opening sentence of the script'] };
  }
  const scores = new Map<MarkerRelation, number>();
  const reasons = new Map<MarkerRelation, string[]>();
  const add = (rel: MarkerRelation, pts: number, why: string) => {
    scores.set(rel, (scores.get(rel) ?? 0) + pts);
    const list = reasons.get(rel) ?? [];
    list.push(why);
    reasons.set(rel, list);
  };

  for (const mk of markers) {
    // Sentence-initial markers frame the whole sentence; medial ones
    // (", but ...") still signal, but more weakly.
    const positionFactor = mk.sentenceInitial ? 1.6 : 1.0;
    add(mk.relation, mk.strength * positionFactor,
      `marker "${mk.marker}"${mk.sentenceInitial ? ' opens the sentence' : ''} signals ${mk.relation}`);
  }

  const lower = text.toLowerCase();
  const isQuestion = /\?\s*["'”’)]*$/.test(text.trim());

  if (prev.isQuestion && !isQuestion) {
    const prevRhetorical = prev.devices?.some(d => d.type === 'rhetorical-question' && d.confidence >= 0.7);
    if (prevRhetorical) {
      add('elaboration', 0.85, 'previous question was rhetorical; this sentence develops its point');
      add('question-answer', 0.5, 'this sentence follows a rhetorical question');
    } else {
      add('question-answer', 1.9, 'previous sentence asked a question and this one answers it');
    }
    if (/^\s*(yes|no)\b/.test(lower)) add('question-answer', 0.8, 'opens with yes/no, answering the question');
    if (/\bthe answer is\b/.test(lower)) add('question-answer', 0.9, '"the answer is" answers the previous question');
  }
  if (isQuestion && !prev.isQuestion) {
    add('elaboration', 0.55, 'a question probing the previous statement elaborates on it');
  }
  // Contrast + a change verb is the classic turning-point shape even when
  // no explicit turning-point phrase is present.
  const words = tokenize(text).map(t => t.lower);
  if ((scores.get('contrast') ?? 0) > 0 && words.some(w => CHANGE_VERBS.has(w))) {
    add('turning-point', 1.15, 'contrast marker combined with a change verb marks a turning point');
  }
  if (/\b(but|yet|however)\b[^.]*\b(changed|never|no longer)\b/.test(lower)) {
    add('turning-point', 0.7, 'contrast followed by change / negation of the old state');
  }
  // Entity continuity is the default glue between sentences.
  add('continuation', 0.35 + entityContinuity * 0.55,
    entityContinuity >= 0.5
      ? 'same entities carry over from the previous sentence'
      : 'no stronger discourse signal; treated as continuation');

  let best: MarkerRelation = 'continuation';
  let bestScore = -1;
  let secondScore = 0;
  for (const [rel, score] of scores) {
    if (score > bestScore) { secondScore = bestScore; bestScore = score; best = rel; }
    else if (score > secondScore) secondScore = score;
  }
  const confidence = clamp01(0.45 + (bestScore - Math.max(0, secondScore)) * 0.28 + Math.min(0.25, bestScore * 0.08));
  return { relation: best, confidence: r2(confidence), reasons: reasons.get(best) ?? [] };
}

// ---------------------------------------------------------------------------
// Entity extraction & pronoun resolution
// ---------------------------------------------------------------------------

interface MentionCandidate {
  entityId: string;
  label: string;
  text: string;
  start: number;
  end: number;
  kind: 'name' | 'noun-phrase' | 'subject';
  isSubject: boolean;
  head: string;
  headSurface: string;
}

const SENTENCE_STARTERS = new Set((
  'however therefore thus hence suddenly finally meanwhile then but and so yet still now later next first second third ' +
  'after before when while although because for in on at by with without despite instead moreover furthermore nevertheless ' +
  'consequently eventually ultimately overall indeed actually especially particularly similarly likewise otherwise instead ' +
  'the a an this that these those it they he she we you i there here what why how who where'
).split(' '));

function inferEntityTraits(headLemma: string, headSurface: string, isName: boolean): {
  kind: EntityKind; gender: EntityGender; number: EntityNumber;
} {
  const pluralSurface = ['people', 'children', 'men', 'women'].includes(headSurface)
    || (headSurface.endsWith('s') && lemma(headSurface) !== headSurface && !/(ss|us|is)$/.test(headSurface));
  const number: EntityNumber = pluralSurface ? 'plural' : 'singular';
  if (isName) return { kind: 'name', gender: 'unknown', number: 'singular' };
  if (FEMALE_NOUNS.has(headLemma)) return { kind: 'person', gender: 'female', number };
  if (MALE_NOUNS.has(headLemma)) return { kind: 'person', gender: 'male', number };
  if (PERSON_NOUNS.has(headLemma)) return { kind: 'person', gender: 'person', number };
  if (GROUP_NOUNS.has(headLemma)) return { kind: 'group', gender: 'thing', number };
  if (PLACE_NOUNS.has(headLemma)) return { kind: 'place', gender: 'thing', number };
  if (ABSTRACT_NOUNS.has(headLemma) || /(tion|sion|ness|ity|ment|ance|ence|ship|dom)$/.test(headLemma)) {
    return { kind: 'abstract', gender: 'thing', number };
  }
  return { kind: 'thing', gender: 'thing', number };
}

function acceptableHead(lower: string): boolean {
  const head = lemma(lower);
  if (STOPWORDS.has(lower) || NP_STOP.has(lower) || PRONOUNS.has(lower)) return false;
  if (TEMPORAL_NOUNS.has(head) || META_NOUNS.has(head)) return false;
  if (['back', 'away', 'together', 'apart', 'forward', 'aside', 'yourself', 'yourselves', 'myself'].includes(lower)) return false;
  // Noun/verb ambiguities ("the rains failed", "hope returned") are nouns
  // when the lemma is a known noun.
  if (isVerbLike(lower) && !ABSTRACT_NOUNS.has(head) && !PLACE_NOUNS.has(head)
    && !PERSON_NOUNS.has(head) && !GROUP_NOUNS.has(head)) return false;
  if (lower.endsWith('ly') && !['family', 'assembly'].includes(lower)) return false;
  return lower.length >= 2;
}

/** Extract noun-phrase / name mention candidates from one sentence. */
function extractMentions(text: string): MentionCandidate[] {
  const tokens = tokenize(text);
  const candidates: MentionCandidate[] = [];
  const claimed = new Set<number>(); // token indexes inside a name / NP
  // Discourse-marker phrases ("in other words", "for example") contain no
  // entities; claiming their tokens stops "words" hijacking a pronoun.
  for (const mk of findMarkers(text)) {
    tokens.forEach((t, i) => {
      if (t.start >= mk.start && t.start < mk.start + mk.marker.length) claimed.add(i);
    });
  }

  const pushNp = (fromTok: number, toTok: number, kind: MentionCandidate['kind'], textFromTok = fromTok) => {
    const headTok = tokens[toTok];
    if (!headTok || !acceptableHead(headTok.lower)) return;
    // A phrase ending in a pure adjective ("the clean") is elliptical, not
    // an entity, unless the adjective is also a known noun.
    if (ADJECTIVES.has(headTok.lower)
      && !PERSON_NOUNS.has(lemma(headTok.lower)) && !ABSTRACT_NOUNS.has(lemma(headTok.lower))
      && !PLACE_NOUNS.has(lemma(headTok.lower)) && !GROUP_NOUNS.has(lemma(headTok.lower))) return;
    const label = tokens.slice(fromTok, toTok + 1).map(t => t.word).join(' ');
    candidates.push({
      entityId: lemma(headTok.lower),
      label,
      text: tokens.slice(textFromTok, toTok + 1).map(t => t.word).join(' '),
      start: tokens[textFromTok].start,
      end: headTok.end,
      kind,
      isSubject: false,
      head: lemma(headTok.lower),
      headSurface: headTok.lower,
    });
    for (let i = textFromTok; i <= toTok; i++) claimed.add(i);
  };

  // 1) Proper names: capitalised sequences. Sentence-initial single words
  //    count only when they are not common nouns / starters and a verb
  //    follows ("Maria opened..."), so "River flooded..." stays a noun.
  for (let i = 0; i < tokens.length; i++) {
    if (claimed.has(i)) continue;
    const tok = tokens[i];
    if (!/^[A-Z]/.test(tok.word) || tok.lower === 'i') continue;
    let j = i;
    while (j + 1 < tokens.length && /^[A-Z]/.test(tokens[j + 1].word) && !SENTENCE_STARTERS.has(tokens[j + 1].lower)) j++;
    const multi = j > i;
    const head = lemma(tok.lower);
    const common = STOPWORDS.has(tok.lower) || SENTENCE_STARTERS.has(tok.lower)
      || ['price', 'exam', 'news', 'result', 'reason', 'change', 'water', 'rain', 'hope', 'fear'].includes(head)
      || PERSON_NOUNS.has(head) || PLACE_NOUNS.has(head) || ABSTRACT_NOUNS.has(head)
      || GROUP_NOUNS.has(head) || ADJECTIVES.has(tok.lower) || TEMPORAL_NOUNS.has(head);
    const nextIsVerb = j + 1 < tokens.length && (isVerbLike(tokens[j + 1].lower) || NP_STOP.has(tokens[j + 1].lower));
    if (i === 0 && !multi && (common || !nextIsVerb)) continue;
    if (i > 0 && SENTENCE_STARTERS.has(tok.lower) && !multi) continue;
    const label = tokens.slice(i, j + 1).map(t => t.word).join(' ');
    candidates.push({
      entityId: label.toLowerCase().replace(/\s+/g, '-'),
      label, text: label, start: tok.start, end: tokens[j].end,
      kind: 'name', isSubject: false, head: label.toLowerCase(), headSurface: tokens[j].lower,
    });
    for (let k = i; k <= j; k++) claimed.add(k);
    i = j;
  }

  // 2) Determiner noun phrases: "the clean water", "her heart", "a village".
  for (let i = 0; i < tokens.length; i++) {
    if (claimed.has(i) || !DETERMINERS.has(tokens[i].lower)) continue;
    const words: number[] = [];
    for (let j = i + 1; j < tokens.length && words.length < 3; j++) {
      const t = tokens[j];
      if (claimed.has(j) || NP_STOP.has(t.lower) || DETERMINERS.has(t.lower)
        || PRONOUNS.has(t.lower) || isVerbLike(t.lower)) break;
      if (t.lower.endsWith('ly') && !['family', 'assembly'].includes(t.lower)) break;
      words.push(j);
      // Stop after a known noun head so "the village school bell" does not
      // swallow a following clause; adjective+noun is the common shape.
      const head = lemma(t.lower);
      if (words.length >= 2 && (PERSON_NOUNS.has(head) || PLACE_NOUNS.has(head)
        || GROUP_NOUNS.has(head) || ABSTRACT_NOUNS.has(head))) break;
    }
    if (words.length) pushNp(words[0], words[words.length - 1], 'noun-phrase', i);
  }

  // 3) Bare subject at the opening: "Water saved...", "Clean water keeps...",
  //    "Farmers planted...", "Hope returned..." (after discourse openers).
  let s = 0;
  while (s < tokens.length && (SENTENCE_STARTERS.has(tokens[s].lower) || tokens[s].lower.endsWith('ly'))) s++;
  if (s < tokens.length && !claimed.has(s) && !DETERMINERS.has(tokens[s].lower) && !PRONOUNS.has(tokens[s].lower)) {
    const t0 = tokens[s];
    const t1 = tokens[s + 1];
    const t2 = tokens[s + 2];
    if (acceptableHead(t0.lower) && t1 && (isVerbLike(t1.lower) || NP_STOP.has(t1.lower))) {
      pushNp(s, s, 'subject');
    } else if (t1 && t2 && ADJECTIVES.has(t0.lower) && acceptableHead(t1.lower)
      && (isVerbLike(t2.lower) || NP_STOP.has(t2.lower))) {
      pushNp(s, s + 1, 'subject');
    }
  }

  // 4) Bare nouns after a preposition or a verb: "in debt", "harvested
  //    rice", "with courage". Restricted to plausible entity heads to keep
  //    the antecedent pool clean.
  const PREPS = new Set('in into of with without by from to for against under over behind beyond among within'.split(' '));
  for (let i = 1; i < tokens.length; i++) {
    if (claimed.has(i)) continue;
    const prev = tokens[i - 1].lower;
    if (!PREPS.has(prev) && !isVerbLike(prev)) continue;
    // "collect clean water" / "in clean water": adjective + noun phrase.
    if (ADJECTIVES.has(tokens[i].lower) && tokens[i + 1] && !claimed.has(i + 1)
      && acceptableHead(tokens[i + 1].lower) && !ADJECTIVES.has(tokens[i + 1].lower)) {
      pushNp(i, i + 1, 'noun-phrase');
      continue;
    }
    const t = tokens[i];
    if (!acceptableHead(t.lower) || ADJECTIVES.has(t.lower)) continue;
    const head = lemma(t.lower);
    const plausible = ABSTRACT_NOUNS.has(head) || PERSON_NOUNS.has(head) || PLACE_NOUNS.has(head)
      || GROUP_NOUNS.has(head) || FEMALE_NOUNS.has(head) || MALE_NOUNS.has(head)
      || /(tion|sion|ness|ity|ment|ance|ence)$/.test(head)
      || (isVerbLike(prev) && !STOPWORDS.has(t.lower));
    if (plausible) pushNp(i, i, 'noun-phrase');
  }

  // Bare subject after a fronted phrase: "For example, families shared...",
  // "Without water, the crops died" (crops already an NP there).
  const commaAt = text.indexOf(',');
  if (commaAt > 0) {
    const after = tokens.findIndex(t => t.start > commaAt);
    if (after >= 0 && !claimed.has(after) && !DETERMINERS.has(tokens[after].lower)
      && !PRONOUNS.has(tokens[after].lower) && acceptableHead(tokens[after].lower)) {
      const n1 = tokens[after + 1];
      const n2 = tokens[after + 2];
      if (n1 && (isVerbLike(n1.lower) || NP_STOP.has(n1.lower))) pushNp(after, after, 'subject');
      else if (n1 && n2 && ADJECTIVES.has(tokens[after].lower) && acceptableHead(n1.lower)
        && (isVerbLike(n2.lower) || NP_STOP.has(n2.lower))) pushNp(after, after + 1, 'subject');
    }
  }

  // Mark the subject: first candidate before the main verb. When a fronted
  // phrase precedes a comma ("Without water, the crops died"), the subject
  // is the first candidate after the comma, not inside the fronted phrase.
  const firstVerb = tokens.findIndex(t => isVerbLike(t.lower)
    || ['is', 'are', 'was', 'were', 'has', 'have', 'had'].includes(t.lower));
  const verbStart = firstVerb >= 0 ? tokens[firstVerb].start : text.length;
  const sorted = [...candidates].sort((a, b) => a.start - b.start);
  const fronted = commaAt > 0 && /^(without|instead of|in|on|at|by|for|after|before|when|while|although|because|however|therefore|then|suddenly|finally|meanwhile|despite)\b/i.test(text.trim());
  const subjectCand = fronted
    ? sorted.find(c => c.start > commaAt && c.start < verbStart) ?? sorted.find(c => c.start < verbStart)
    : sorted.find(c => c.start < verbStart);
  if (subjectCand) {
    subjectCand.isSubject = true;
    if (subjectCand.kind === 'noun-phrase') subjectCand.kind = 'subject';
  }
  return sorted;
}

type PronounClass = 'male' | 'female' | 'plural' | 'thing' | 'demonstrative' | 'demonstrative-plural';

function pronounClass(pronoun: string): PronounClass {
  if (['he', 'him', 'his', 'himself'].includes(pronoun)) return 'male';
  if (['she', 'her', 'hers', 'herself'].includes(pronoun)) return 'female';
  if (['they', 'them', 'their', 'theirs', 'themselves'].includes(pronoun)) return 'plural';
  if (['these', 'those'].includes(pronoun)) return 'demonstrative-plural';
  if (['this', 'that'].includes(pronoun)) return 'demonstrative';
  return 'thing'; // it / its / itself
}

interface AntecedentPoolEntry {
  entity: TrackedEntity;
  lastSentence: number;
  lastWasSubject: boolean;
  /** Mentioned earlier in the current sentence. */
  inCurrentSentence: boolean;
}

function resolvePronoun(
  pronoun: string,
  pool: AntecedentPoolEntry[],
  sentenceIndex: number,
): { entity: TrackedEntity | null; confidence: number; reason: string } {
  const cls = pronounClass(pronoun);
  let best: TrackedEntity | null = null;
  let bestScore = -Infinity;
  let secondScore = -Infinity;
  for (const entry of pool) {
    const e = entry.entity;
    let score = 0;
    // Compatibility gate.
    if (cls === 'male' || cls === 'female') {
      if (e.gender === cls) score += 3;
      else if (e.gender === 'person') score += 2.2;
      else if (e.kind === 'name') score += 1.8;
      else if (e.gender === 'male' || e.gender === 'female') continue;
      else continue; // things do not take he/she
    } else if (cls === 'plural' || cls === 'demonstrative-plural') {
      if (e.number === 'plural') score += 3;
      else if (e.kind === 'group') score += 2.6;
      else if (e.kind === 'person' || e.kind === 'name') score += 0.4; // singular they
      else score -= 1;
    } else if (cls === 'thing') {
      if (e.kind === 'thing' || e.kind === 'abstract' || e.kind === 'place') score += 3;
      else if (e.kind === 'group') score += 1.4;
      else if (e.kind === 'name') score += 0.2; // could be a place name
      else continue; // people do not take it
    } else { // demonstrative this/that: the current topic
      score += 1.6;
      if (entry.lastWasSubject) score += 1.4;
    }
    // Salience: subjects and recurring entities are the antecedents
    // speakers mean; recency decays by sentence distance.
    if (entry.lastWasSubject) score += 2.0;
    score += Math.min(1, Math.log2(1 + e.mentionCount) * 0.45);
    score += Math.min(0.8, e.subjectCount * 0.3);
    const distance = entry.inCurrentSentence ? 0 : Math.max(1, sentenceIndex - entry.lastSentence);
    score -= (distance - (entry.inCurrentSentence ? 0 : 1)) * 0.9;
    if (entry.inCurrentSentence) score += 0.5;
    if (score > bestScore) { secondScore = bestScore; bestScore = score; best = e; }
    else if (score > secondScore) secondScore = score;
  }
  if (!best || bestScore < 1.2) {
    return { entity: null, confidence: 0.2, reason: `no compatible antecedent for "${pronoun}" in the preceding discourse` };
  }
  const margin = bestScore - (secondScore === -Infinity ? 0 : secondScore);
  const confidence = clamp01(0.45 + Math.min(0.3, bestScore * 0.05) + Math.min(0.25, margin * 0.12));
  return {
    entity: best,
    confidence: r2(confidence),
    reason: `"${pronoun}" resolves to "${best.label}" (most salient compatible ${cls} antecedent)`,
  };
}

/** Pronoun tokens in a sentence that actually refer (not demonstrative
 *  adjectives "this village", relative "that", or expletive "it"). */
function referringPronouns(text: string): Array<{ pronoun: string; start: number; expletive?: string }> {
  const tokens = tokenize(text);
  const out: Array<{ pronoun: string; start: number; expletive?: string }> = [];
  const lowerText = text.toLowerCase();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!PRONOUNS.has(t.lower)) continue;
    const next = tokens[i + 1];
    if (t.lower === 'this' || t.lower === 'that' || t.lower === 'these' || t.lower === 'those') {
      // Demonstrative adjective before a noun phrase: not a pronoun.
      if (next && !isVerbLike(next.lower) && !NP_STOP.has(next.lower) && !PRONOUNS.has(next.lower)) continue;
      // Relative "that" after a noun/verb mid-sentence.
      if (t.lower === 'that' && i > 0 && next && PRONOUNS.has(next.lower)) continue;
      if (t.lower === 'that' && i > 0 && !/[,;:]\s*$/.test(text.slice(0, t.start))) {
        const prev = tokens[i - 1];
        if (prev && (isVerbLike(prev.lower) || acceptableHead(prev.lower))) continue;
      }
    }
    if (t.lower === 'it') {
      const rest = lowerText.slice(t.start);
      if (/^it\s+(is|was)\s+(important|clear|obvious|possible|necessary|true|hard|easy|difficult|time)\b/.test(rest)
        || /^it\s+(seems|appears|looks|rains|rained|snows|snowed|happens|happened)\b/.test(rest)
        || /^it\s+(is|was|has been)\s+(raining|snowing|pouring|thundering|hailing)\b/.test(rest)
        || /^it\s+(is|was)\s+\w+\s+(to|that)\b/.test(rest)) {
        out.push({ pronoun: 'it', start: t.start, expletive: 'expletive "it" (weather / cleft / impersonal), refers to nothing' });
        continue;
      }
    }
    if (t.lower === 'they' && next && ['say', 'said', 'tell', 'told'].includes(next.lower) && i === 0) {
      out.push({ pronoun: 'they', start: t.start, expletive: 'generic "they say", no specific antecedent' });
      continue;
    }
    out.push({ pronoun: t.lower, start: t.start });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Metaphor / idiom detection
// ---------------------------------------------------------------------------

/** [pattern, canonical, subject template ({s} = clause subject), vehicle,
 *  plain meaning, intended visual] */
const IDIOMS: ReadonlyArray<readonly [RegExp, string, string, string, string, string]> = [
  [/\bheart (sank|sinks|dropped)\b/i, 'heart sank', "{s}'s heart / feelings", 'a heart sinking down', 'sudden sadness or disappointment', 'a face falling with disappointment, shoulders dropping'],
  [/\b(drowned|drowning|sinking|deep) in debt\b/i, 'drowned in debt', '{s}', 'drowning under water', 'overwhelmed by owing too much money', 'bills and loan papers piling up around a worried person'],
  [/\bwave of (anger|rage|fear|joy|relief|grief|sadness|panic|hope|love|hatred|protest|violence)\b/i, 'wave of emotion', '$1', 'an ocean wave', 'a sudden strong surge of feeling', 'a crowd or face swept by a sudden surge of emotion'],
  [/\bthrough the roof\b/i, 'through the roof', '{s}', 'bursting through a roof', 'rising to an extremely high level', 'a chart line or price shooting sharply upward'],
  [/\bbreak(s|ing)? the ice\b|\bbroke the ice\b/i, 'break the ice', 'social awkwardness between people', 'cracking frozen ice', 'easing initial social awkwardness', 'people relaxing, smiling and starting to talk'],
  [/\bpiece of cake\b/i, 'piece of cake', '{s}', 'a slice of cake', 'something very easy to do', 'a task finished quickly and effortlessly'],
  [/\brain(ing|ed)? cats and dogs\b/i, 'raining cats and dogs', 'the rain', 'cats and dogs falling from the sky', 'raining very heavily', 'heavy rain hammering roofs and flooded lanes'],
  [/\btime is money\b/i, 'time is money', 'time', 'money', 'time is valuable and should not be wasted', 'a clock beside coins, work being done promptly'],
  [/\bheart of (stone|gold|glass)\b/i, 'heart of stone/gold', "{s}'s character", 'a heart made of $1', 'a cold, unfeeling (stone) or kind, generous (gold) nature', 'a stern unmoved face, or a warm generous gesture'],
  [/\bsea of (faces|people|hands|lights)\b/i, 'sea of faces', 'the crowd', 'an ocean', 'a huge crowd stretching far', 'a vast crowd filling the frame to the horizon'],
  [/\bflood of (tears|memories|letters|complaints|light)\b/i, 'flood of tears', '$1', 'flood water', 'an overwhelming amount pouring out', 'tears or memories overwhelming a person'],
  [/\bray of hope\b/i, 'ray of hope', 'hope', 'a ray of sunlight', 'a small sign that things may improve', 'first light breaking through dark clouds'],
  [/\blight at the end of the tunnel\b/i, 'light at the end of the tunnel', 'hope of relief', 'light at a tunnel exit', 'hope that a hard period is nearly over', 'a bright opening ahead after a dark passage'],
  [/\belephant in the room\b/i, 'elephant in the room', 'an obvious unspoken problem', 'an elephant indoors', 'a big problem everyone avoids mentioning', 'people pointedly not looking at an obvious problem'],
  [/\bspill(ed|s|ing)? the beans\b/i, 'spill the beans', '{s}', 'spilled beans', 'revealing a secret', 'a secret being blurted out, listeners surprised'],
  [/\bunder the weather\b/i, 'under the weather', '{s}', 'being under bad weather', 'feeling ill', 'a person resting, unwell, with a blanket'],
  [/\bcost(s)? an arm and a leg\b/i, 'cost an arm and a leg', '{s}', 'losing limbs', 'being extremely expensive', 'a shocked buyer staring at a very high price'],
  [/\bblessing in disguise\b/i, 'blessing in disguise', '{s}', 'a disguised blessing', 'a good thing that first looked bad', 'an apparent setback turning into a benefit'],
  [/\bonce in a blue moon\b/i, 'once in a blue moon', 'the event', 'a blue moon', 'very rarely', 'a calendar with one rare marked day'],
  [/\bball is in (your|his|her|their) court\b/i, 'ball in your court', 'the responsibility to act', 'a ball on a court', 'it is now the other person\'s turn to act', 'one person waiting while the other must decide'],
  [/\bburn(ed|s|ing)? (his|her|their|your)? ?bridges\b/i, 'burn bridges', '{s}', 'burning bridges', 'destroying relationships or options permanently', 'a door closing for good after an argument'],
  [/\bcold shoulder\b/i, 'cold shoulder', '{s}', 'a cold shoulder', 'deliberately ignoring someone', 'a person turning away, ignoring another'],
  [/\bcut(s|ting)? corners\b/i, 'cut corners', '{s}', 'cutting a corner', 'doing something cheaply or carelessly to save effort', 'shoddy, rushed work with visible shortcuts'],
  [/\bhit the nail on the head\b/i, 'hit the nail on the head', '{s}', 'hitting a nail exactly', 'saying exactly the right thing', 'a statement landing precisely, listeners nodding'],
  [/\bkill two birds with one stone\b/i, 'kill two birds with one stone', '{s}', 'one stone, two birds', 'achieving two aims with one action', 'one action solving two problems at once'],
  [/\blet the cat out of the bag\b/i, 'let the cat out of the bag', '{s}', 'a cat escaping a bag', 'revealing a secret by accident', 'a secret slipping out, others reacting'],
  [/\bmiss(ed|es)? the boat\b/i, 'miss the boat', '{s}', 'missing a departing boat', 'missing an opportunity', 'an opportunity departing while someone arrives too late'],
  [/\bon thin ice\b/i, 'on thin ice', '{s}', 'thin ice over water', 'in a risky, precarious position', 'a person in a fragile, risky situation'],
  [/\bpull(ing|s|ed)? (my|your|his|her|their) leg\b/i, 'pull your leg', '{s}', 'pulling a leg', 'joking or teasing', 'a joking expression, the other person laughing'],
  [/\bsit(ting|s)? on the fence\b/i, 'sit on the fence', '{s}', 'sitting on a fence', 'refusing to take a side', 'a person hesitating between two sides'],
  [/\btip of the iceberg\b/i, 'tip of the iceberg', 'the visible part of {s}', 'an iceberg tip', 'only a small visible part of a much bigger problem', 'a small visible problem with a vast hidden bulk below'],
  [/\bbite the bullet\b/i, 'bite the bullet', '{s}', 'biting a bullet', 'enduring something unpleasant bravely', 'a person steeling themselves and going ahead'],
  [/\bbreak a leg\b/i, 'break a leg', 'the performer', 'a broken leg', 'good luck (said to a performer)', 'a performer being wished luck before going on'],
  [/\bbutterflies in (his|her|their|my|your|the) stomach\b/i, 'butterflies in the stomach', "{s}'s nervousness", 'butterflies inside the stomach', 'feeling nervous excitement', 'a nervous person clutching their stomach before a big moment'],
  [/\bcry over spilt milk\b|\bcry over spilled milk\b/i, 'cry over spilt milk', '{s}', 'spilt milk', 'wasting sorrow on something already lost', 'a person mourning a small irreversible loss'],
  [/\bdown to earth\b/i, 'down to earth', '{s}', 'being on the ground', 'practical and unpretentious', 'a practical, humble person among ordinary people'],
  [/\bface the music\b/i, 'face the music', '{s}', 'facing music', 'accepting the consequences of one\'s actions', 'a person standing to accept blame or punishment'],
  [/\bget(ting)? out of hand\b|\bgot out of hand\b/i, 'get out of hand', '{s}', 'escaping a hand\'s grip', 'becoming uncontrollable', 'a situation spiralling beyond control'],
  [/\bgo(es|ing)? the extra mile\b|\bwent the extra mile\b/i, 'go the extra mile', '{s}', 'walking an extra mile', 'making more effort than required', 'someone helping beyond what was asked'],
  [/\bhead over heels\b/i, 'head over heels', '{s}', 'tumbling head over heels', 'completely in love', 'a person blissfully in love'],
  [/\bin the same boat\b/i, 'in the same boat', 'everyone involved', 'sharing one boat', 'in the same difficult situation as others', 'a group facing the same hardship together'],
  [/\bjump(ed|s|ing)? the gun\b/i, 'jump the gun', '{s}', 'starting before a starting gun', 'acting too soon', 'someone starting before the signal'],
  [/\bkick(ed|s)? the bucket\b/i, 'kick the bucket', '{s}', 'kicking a bucket', 'dying (informal)', 'a solemn scene of a death, handled gently'],
  [/\bnot rocket science\b/i, 'not rocket science', '{s}', 'rocket science', 'not difficult to understand', 'a simple task being explained easily'],
  [/\bon cloud nine\b/i, 'on cloud nine', '{s}', 'floating on a cloud', 'extremely happy', 'a delighted person, light and joyful'],
  [/\bon the same page\b/i, 'on the same page', 'everyone involved', 'reading one page', 'in agreement and understanding', 'people nodding in shared understanding'],
  [/\bout of the blue\b/i, 'out of the blue', 'the event', 'falling from a clear sky', 'completely unexpectedly', 'a sudden unexpected arrival or news'],
  [/\bread between the lines\b/i, 'read between the lines', '{s}', 'text between printed lines', 'understanding the hidden meaning', 'a person sensing what is not being said'],
  [/\brock the boat\b/i, 'rock the boat', '{s}', 'rocking a boat', 'disturbing a stable situation', 'someone unsettling a calm group'],
  [/\bsee eye to eye\b/i, 'see eye to eye', 'the people involved', 'eyes at the same level', 'agreeing with each other', 'two people in clear agreement'],
  [/\bshot in the dark\b/i, 'shot in the dark', '{s}', 'shooting in darkness', 'a wild guess', 'a guess made with little information'],
  [/\btake (it|that|this) with a grain of salt\b/i, 'take with a grain of salt', 'the claim', 'a grain of salt', 'not believing something completely', 'a listener looking sceptical at a claim'],
  [/\bthrow in the towel\b|\bthrew in the towel\b/i, 'throw in the towel', '{s}', 'throwing a towel into a ring', 'giving up', 'a person conceding defeat'],
  [/\bwalk(ing|s|ed)? on eggshells\b/i, 'walk on eggshells', '{s}', 'walking on eggshells', 'being extremely careful not to upset someone', 'a person moving cautiously around a tense mood'],
  [/\bweather the storm\b/i, 'weather the storm', '{s}', 'surviving a storm at sea', 'surviving a difficult period', 'people enduring hardship and emerging intact'],
  [/\bbeat around the bush\b/i, 'beat around the bush', '{s}', 'beating around a bush', 'avoiding saying what one means', 'a speaker circling a point without landing on it'],
  [/\bburn(ing|ed|s)? the midnight oil\b/i, 'burn the midnight oil', '{s}', 'burning lamp oil at midnight', 'working late into the night', 'a person working by lamplight late at night'],
  [/\bcall it a day\b/i, 'call it a day', '{s}', 'naming the day finished', 'stopping work for the day', 'workers packing up and heading home'],
  [/\bhit the road\b/i, 'hit the road', '{s}', 'hitting a road', 'leaving / starting a journey', 'a traveller setting off down the road'],
  [/\bhit the books\b/i, 'hit the books', '{s}', 'hitting books', 'starting to study seriously', 'a student settling down to study'],
  [/\ba blessing and a curse\b/i, 'a blessing and a curse', '{s}', 'a blessing that is also a curse', 'something with both good and bad sides', 'the same thing helping and harming'],
  [/\bdouble[- ]edged sword\b/i, 'double-edged sword', '{s}', 'a sword sharp on both sides', 'something that can help and harm', 'one tool bringing benefit and risk together'],
  [/\bsilver lining\b/i, 'silver lining', 'the hopeful side of {s}', 'a silver-edged cloud', 'a hopeful aspect of a bad situation', 'light edging a dark cloud'],
  [/\bturn(ed|s|ing)? a blind eye\b/i, 'turn a blind eye', '{s}', 'a blind eye', 'deliberately ignoring something wrong', 'an official looking away from wrongdoing'],
  [/\bback to square one\b/i, 'back to square one', '{s}', 'returning to the first square', 'starting again from the beginning', 'work restarting from the very beginning'],
  [/\bthe last straw\b/i, 'the last straw', 'the final provocation', 'a straw breaking a back', 'the final small thing that causes collapse or anger', 'one small final burden breaking patience'],
  [/\bopens? (a|the) door(s)?\b/i, 'open doors', '{s}', 'opening doors', 'creating new opportunities', 'new opportunities becoming available'],
];

const FIGURATIVE_VEHICLES = new Set((
  'journey battle war prison cage trap mirror river ocean sea storm fire flame light shadow bridge door window book story song dance race marathon sprint ' +
  'maze web chain fortress garden desert island anchor compass fuel poison medicine weapon shield sword ladder highway road path mountain burden gift ' +
  'curse blessing machine engine stage theatre theater game puzzle rollercoaster wave flood oasis beacon lighthouse key lock knot thread tapestry canvas ' +
  'monument ruin temple market battlefield chessboard lion tiger wolf snake fox lamb rock stone glass ice silk velvet thunder lightning earthquake volcano ' +
  'nightmare dream paradise hell heaven battlefield minefield tightrope cliff abyss summit valley desert jungle swamp quicksand'
).split(' '));
const STRONG_ABSTRACT_VEHICLES = new Set('trap prison nightmare blessing curse journey battle war burden gift puzzle maze cage fortress battlefield minefield abyss paradise hell'.split(' '));
const ABSTRACT_SUBJECTS = new Set((
  'time life love hope fear anger grief joy sorrow courage freedom justice truth memory dream history future past silence darkness light knowledge wisdom ' +
  'poverty wealth debt hunger power faith doubt trust beauty pain death birth childhood youth age education work money success failure fame honour honor ' +
  'voice heart mind soul spirit word words language music art nature earth world village city home family marriage friendship anger peace war disease health'
).split(' '));

function clauseSubjectLabel(text: string, before: number): string {
  const headTokens = tokenize(text.slice(0, Math.max(0, before)));
  const lastTok = headTokens[headTokens.length - 1];
  if (lastTok && ['her', 'his', 'their', 'my', 'your', 'its'].includes(lastTok.lower)) return lastTok.lower;
  const mentions = extractMentions(text.slice(0, Math.max(0, before)) || text);
  const subject = mentions.find(m => m.isSubject) ?? mentions[0];
  if (subject) return subject.label;
  const tokens = tokenize(text.slice(0, Math.max(0, before)));
  const content = tokens.filter(t => !STOPWORDS.has(t.lower) && !isVerbLike(t.lower));
  return content.length ? content[content.length - 1].word.toLowerCase() : 'the subject';
}

export function detectMetaphors(text: string): MetaphorHit[] {
  const hits: MetaphorHit[] = [];
  const claimed: Array<[number, number]> = [];
  const overlaps = (s: number, e: number) => claimed.some(([a, b]) => s < b && e > a);
  const add = (hit: MetaphorHit, end: number) => {
    if (overlaps(hit.start, end)) return;
    claimed.push([hit.start, end]);
    hits.push(hit);
  };

  // 1) Known idioms / fixed metaphors.
  for (const [pattern, canonical, subjectTpl, vehicle, plain, visual] of IDIOMS) {
    const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const subjectLabel = clauseSubjectLabel(text, m.index);
      const subject = subjectTpl
        .replace("{s}'s", ['her', 'his', 'their', 'my', 'your', 'its'].includes(subjectLabel) ? subjectLabel : `${subjectLabel}'s`)
        .replace('{s}', subjectLabel)
        .replace('$1', (m[1] ?? '').toLowerCase());
      add({
        kind: 'idiom', text: m[0], canonical, subject,
        vehicle: vehicle.replace('$1', (m[1] ?? '').toLowerCase()),
        plainMeaning: plain, intendedVisual: visual,
        start: m.index, confidence: 0.92,
      }, m.index + m[0].length);
    }
  }

  // 2) General copula metaphor: "X is a Y" where the pairing is figurative —
  //    an abstract subject, a figurative vehicle, or a person described as a
  //    non-person. Literal role/object statements are left alone.
  const copula = /\b([A-Za-z][A-Za-z'’-]*(?:\s+(?:of|the|a|an)\s+[A-Za-z][A-Za-z'’-]*)?(?:\s+[A-Za-z][A-Za-z'’-]*)?)\s+(is|was|are|were|became|becomes|seems|seemed)\s+(a|an|the)\s+([A-Za-z][A-Za-z'’-]*)(?:\s+([A-Za-z][A-Za-z'’-]*))?/g;
  let cm: RegExpExecArray | null;
  while ((cm = copula.exec(text)) !== null) {
    const subjectPhrase = cm[1].trim();
    const subjectHead = lemma(subjectPhrase.split(/\s+/).pop() ?? '');
    const vehicleWord = cm[4];
    const vehicleHead = lemma(vehicleWord);
    const vehiclePhrase = cm[5] && !NP_STOP.has(cm[5].toLowerCase()) && !isVerbLike(cm[5].toLowerCase())
      ? `${vehicleWord} ${cm[5]}` : vehicleWord;
    if (PERSON_NOUNS.has(vehicleHead) || FEMALE_NOUNS.has(vehicleHead) || MALE_NOUNS.has(vehicleHead)) continue;
    if (ADJECTIVES.has(vehicleWord.toLowerCase())) continue;
    const subjectAbstract = ABSTRACT_SUBJECTS.has(subjectHead) || ABSTRACT_NOUNS.has(subjectHead);
    const subjectPronoun = ['he', 'she', 'they'].includes(subjectHead);
    const demonstrative = ['it', 'this', 'that'].includes(subjectHead);
    const vehicleFigurative = FIGURATIVE_VEHICLES.has(vehicleHead);
    const vehicleAbstract = ABSTRACT_NOUNS.has(vehicleHead) || /(tion|ness|ity|ment|ance|ence)$/.test(vehicleHead);
    // Same-category pairings are literal ("the river is a stream").
    const sameCategory = (PLACE_NOUNS.has(subjectHead) && PLACE_NOUNS.has(vehicleHead))
      || (GROUP_NOUNS.has(subjectHead) && GROUP_NOUNS.has(vehicleHead));
    if (sameCategory) continue;
    let confidence = 0;
    if (subjectAbstract && (vehicleFigurative || vehicleAbstract)) confidence = 0.86;
    else if (subjectAbstract) confidence = 0.68;
    else if (subjectPronoun && vehicleFigurative) confidence = 0.8;
    else if (demonstrative && STRONG_ABSTRACT_VEHICLES.has(vehicleHead)) confidence = 0.72;
    else if (vehicleFigurative && !demonstrative && !PLACE_NOUNS.has(subjectHead)) confidence = 0.62;
    if (!confidence) continue;
    const start = cm.index;
    add({
      kind: 'metaphor', text: cm[0], canonical: 'X is a Y',
      subject: subjectPhrase.toLowerCase(), vehicle: vehiclePhrase.toLowerCase(),
      plainMeaning: `${subjectPhrase.toLowerCase()} is being described as if it were ${vehiclePhrase.toLowerCase()} — the qualities of the ${vehicleHead} are meant, not the literal thing`,
      intendedVisual: `show ${subjectPhrase.toLowerCase()} with the qualities of ${vehiclePhrase.toLowerCase()}, not a literal ${vehicleHead} alone`,
      start, confidence,
    }, cm.index + cm[0].length);
  }

  // 3) "X of Y" metaphors: a physical vehicle carrying an abstract tenor.
  const ofPattern = /\b(wave|flood|sea|ocean|storm|ray|beam|mountain|river|fire|flame|spark|seed|root|weight|burden|shadow|wall|tide|avalanche|blanket|curtain)\s+of\s+([A-Za-z][A-Za-z'’-]*)/gi;
  let om: RegExpExecArray | null;
  while ((om = ofPattern.exec(text)) !== null) {
    const tenor = lemma(om[2]);
    if (!ABSTRACT_NOUNS.has(tenor) && !ABSTRACT_SUBJECTS.has(tenor)) continue;
    add({
      kind: 'metaphor', text: om[0], canonical: `${om[1].toLowerCase()} of ${tenor}`,
      subject: tenor, vehicle: om[1].toLowerCase(),
      plainMeaning: `a great, overwhelming amount of ${tenor}`,
      intendedVisual: `${tenor} overwhelming the scene like a ${om[1].toLowerCase()}`,
      start: om.index, confidence: 0.8,
    }, om.index + om[0].length);
  }

  // 4) Verb metaphors with an abstract complement: "buried in work",
  //    "consumed by guilt", "paralyzed by fear".
  const verbPattern = /\b(drowned|drowning|sinking|sank|buried|swallowed|consumed|paralyzed|paralysed|frozen|burning|melting|chained|haunted|crushed|overwhelmed|trapped|blinded|deafened)\s+(in|by|with)\s+([A-Za-z][A-Za-z'’-]*)/gi;
  let vm: RegExpExecArray | null;
  while ((vm = verbPattern.exec(text)) !== null) {
    const tenor = lemma(vm[3]);
    if (!ABSTRACT_NOUNS.has(tenor) && !ABSTRACT_SUBJECTS.has(tenor)
      && !['work', 'debt', 'paperwork', 'grief', 'guilt', 'fear', 'darkness', 'silence', 'memories', 'memory', 'sorrow', 'anger', 'love', 'shame', 'worry'].includes(tenor)) continue;
    add({
      kind: 'metaphor', text: vm[0], canonical: `${vm[1].toLowerCase()} ${vm[2].toLowerCase()} ${tenor}`,
      subject: clauseSubjectLabel(text, vm.index), vehicle: vm[1].toLowerCase(),
      plainMeaning: `overwhelmed / dominated by ${tenor}`,
      intendedVisual: `a person overwhelmed by ${tenor}, shown through expression and posture`,
      start: vm.index, confidence: 0.78,
    }, vm.index + vm[0].length);
  }

  // 5) Emotion-as-force: "anger exploded", "hope died", "fear gripped her".
  const forcePattern = /\b(anger|rage|fear|hope|grief|joy|love|silence|darkness|panic|shame|guilt)\s+(exploded|erupted|boiled|died|faded|gripped|seized|swallowed|consumed|swept|spread|grew|rose)\b/gi;
  let fm: RegExpExecArray | null;
  while ((fm = forcePattern.exec(text)) !== null) {
    add({
      kind: 'metaphor', text: fm[0], canonical: `${fm[1].toLowerCase()} ${fm[2].toLowerCase()}`,
      subject: fm[1].toLowerCase(), vehicle: fm[2].toLowerCase(),
      plainMeaning: `${fm[1].toLowerCase()} acted with sudden physical force`,
      intendedVisual: `the effect of ${fm[1].toLowerCase()} on faces and the room, not a literal explosion`,
      start: fm.index, confidence: 0.72,
    }, fm.index + fm[0].length);
  }

  // 6) Similes: "like a lion", "brave as a lion".
  const simile = /\b(?:like\s+(?:a|an|the)\s+([A-Za-z][A-Za-z'’-]*)(?:\s+([A-Za-z][A-Za-z'’-]*))?|as\s+([A-Za-z][A-Za-z'’-]*)\s+as\s+(?:a|an|the)\s+([A-Za-z][A-Za-z'’-]*)|([A-Za-z][A-Za-z'’-]*)\s+as\s+(?:a|an|the)\s+([A-Za-z][A-Za-z'’-]*))/gi;
  let sm: RegExpExecArray | null;
  while ((sm = simile.exec(text)) !== null) {
    const vehicle = (sm[1] ?? sm[4] ?? sm[6] ?? '').toLowerCase();
    if (!vehicle || STOPWORDS.has(vehicle)) continue;
    // Bare "ADJ as a Y" only counts when the adjective is a quality word,
    // so "worked as a teacher" is not a simile.
    if (sm[5] && !ADJECTIVES.has(sm[5].toLowerCase())) continue;
    add({
      kind: 'simile', text: sm[0], canonical: sm[3] ? `as ${sm[3].toLowerCase()} as a ${vehicle}` : sm[5] ? `${sm[5].toLowerCase()} as a ${vehicle}` : `like a ${vehicle}`,
      subject: clauseSubjectLabel(text, sm.index), vehicle,
      plainMeaning: `compared to a ${vehicle} to show a shared quality`,
      intendedVisual: `the subject shown with the quality of a ${vehicle}`,
      start: sm.index, confidence: 0.85,
    }, sm.index + sm[0].length);
  }

  return hits.sort((a, b) => a.start - b.start);
}

// ---------------------------------------------------------------------------
// Negation scope
// ---------------------------------------------------------------------------

const trimSpan = (s: string) => s.replace(/^[\s,;:]+/, '').replace(/[\s,;:.!?]+$/, '').trim();

export function analyzeNegation(text: string): NegationScope[] {
  const out: NegationScope[] = [];
  const lower = text.toLowerCase();

  // "not only X but also Y" affirms both sides; it is not a negation of X.
  const notOnly = /\bnot only\b/i.test(text);

  // Absence phrases: "without water, the crops died" /
  // "instead of fear, she chose courage".
  const absence = /\b(without|instead of|rather than|in the absence of)\s+([^,;:]+?)(?:,|;|:)\s*(.+)$/i.exec(text);
  if (absence && absence.index < 12) {
    out.push({
      cue: absence[1].toLowerCase(), start: absence.index,
      negatedSpan: trimSpan(absence[2]), affirmedSpan: trimSpan(absence[3]),
      scope: 'absence',
    });
    return out;
  }

  const cueRe = /\b(not|never|no|none|nobody|nothing|nowhere|neither|nor|hardly|barely|scarcely|without|unable to|failed to|fail to|refused to|refuse to|lack of|lacked|lacks)\b|(\w+n't)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = cueRe.exec(text)) !== null) {
    const cue = (m[1] ?? m[2] ?? '').toLowerCase();
    if (notOnly && cue === 'not' && /\bnot only\b/i.test(text.slice(m.index, m.index + 12))) continue;
    // "no" as an answer / determiner before a noun is still negation
    // ("No rain fell"), but "no." alone is an answer, not a scope.
    const afterCue = m.index + m[0].length;
    const rest = text.slice(afterCue);

    // Contrast pair: "not X but Y" / "never X, but Y" — X is denied,
    // Y is affirmed. This is the highest-value scope for illustration.
    const contrast = /^([\s\S]+?)\s*,?\s*\bbut\b\s+([\s\S]+)$/i.exec(rest);
    if (contrast && (cue === 'not' || cue === 'never' || cue.endsWith("n't"))) {
      const negated = trimSpan(contrast[1].replace(/^(only|just|merely)\s+/i, ''));
      // Guard against a distant "but" belonging to a later clause: the
      // negated side of a contrast pair is short.
      if (negated && negated.split(/\s+/).length <= 8) {
        out.push({
          cue, start: m.index, negatedSpan: negated,
          affirmedSpan: trimSpan(contrast[2]), scope: 'contrast-pair',
        });
        continue;
      }
    }

    // General clause scope: from after the cue to the clause boundary
    // (contrast conjunction, semicolon, or end of sentence).
    const boundary = /\s*[,;]\s*(?:but|yet|however|and then)\b|;|\s+\bbut\b\s+/i.exec(rest);
    const spanText = boundary ? rest.slice(0, boundary.index) : rest;
    const negatedSpan = trimSpan(spanText.replace(/^(ever|any longer|anymore)\s+/i, ''));
    if (!negatedSpan) continue;
    let affirmedSpan: string | null = null;
    if (boundary) {
      const tail = rest.slice(boundary.index).replace(/^[\s,;]+(?:but|yet|however|and then)\s+/i, '');
      if (tail.trim()) affirmedSpan = trimSpan(tail);
    }
    out.push({
      cue, start: m.index, negatedSpan, affirmedSpan,
      scope: negatedSpan.split(/\s+/).length <= 3 ? 'phrase' : 'clause',
    });
    // One scope per clause is enough; skip cues inside a claimed span.
    cueRe.lastIndex = Math.max(cueRe.lastIndex, afterCue + spanText.length);
  }
  void lower;
  return out;
}

// ---------------------------------------------------------------------------
// Rhetorical devices
// ---------------------------------------------------------------------------

const RHETORICAL_CUES: ReadonlyArray<readonly [RegExp, string, number]> = [
  [/\bwho (could|would|can|will) (ever|possibly)\b/i, '"who could ever" expects no answer', 0.9],
  [/\bhow (could|can|would) (anyone|anybody|we|you|i)\b/i, '"how could anyone" expects no answer', 0.85],
  [/\bwhy (bother|worry|wait|not)\b/i, '"why bother" is a challenge, not a question', 0.8],
  [/\bwhat (could|can) (possibly )?go wrong\b/i, 'ironic "what could go wrong"', 0.9],
  [/\b(isn't|aren't|wasn't|weren't|don't|doesn't|didn't|can't|couldn't|won't|wouldn't) (it|that|this|we|you|they|he|she)\b/i, 'negative tag question presses for agreement', 0.8],
  [/\bhow many times\b/i, '"how many times" is an exasperated challenge', 0.75],
  [/\bwhat if\b/i, '"what if" invites imagining, not answering', 0.65],
  [/\bcan (anyone|anybody) (really|honestly|truly)\b/i, '"can anyone really" expects "no"', 0.85],
  [/\bwhat (is|was) the (point|use|purpose)\b/i, '"what is the point" expects "none"', 0.85],
  [/\bwho (cares|knows|needs)\b/i, '"who cares/knows" dismisses rather than asks', 0.8],
  [/\bsurely\b/i, '"surely" presses the listener to agree', 0.65],
  [/\bhow long (must|will|can) (we|you|they|i)\b/i, '"how long must we" is a protest', 0.8],
];

const IMPERATIVE_OPENERS = new Set('imagine look listen remember think consider picture ask watch see hear feel notice suppose let'.split(' '));

function detectDevices(
  text: string,
  index: number,
  prevTexts: string[],
  nextText: string | null,
): RhetoricalDevice[] {
  const devices: RhetoricalDevice[] = [];
  const tokens = tokenize(text);
  const lower = text.toLowerCase();
  const isQuestion = /\?\s*["'”’)]*$/.test(text.trim());

  if (isQuestion) {
    let best: { detail: string; confidence: number } | null = null;
    for (const [re, detail, confidence] of RHETORICAL_CUES) {
      if (re.test(text) && (!best || confidence > best.confidence)) best = { detail, confidence };
    }
    // A question the next sentence immediately answers is a genuine
    // question-answer setup, which lowers the rhetorical reading.
    const answeredNext = nextText !== null
      && /^\s*(yes|no|because|the answer is)\b/i.test(nextText);
    if (best && !answeredNext) {
      devices.push({ type: 'rhetorical-question', text: text.trim(), confidence: best.confidence, detail: best.detail });
    } else if (best && answeredNext) {
      devices.push({
        type: 'rhetorical-question', text: text.trim(),
        confidence: r2(best.confidence * 0.55),
        detail: `${best.detail}, but the next sentence answers it`,
      });
    }
  }

  // Direct address: second person, imperatives, vocatives, "let's".
  const secondPerson = /\b(you|your|yours|yourself|yourselves)\b/i.exec(text);
  const firstWord = tokens[0]?.lower ?? '';
  if (/\blet's\b/i.test(text)) {
    devices.push({ type: 'direct-address', text: "let's", confidence: 0.9, detail: '"let\'s" addresses the audience directly' });
  } else if (IMPERATIVE_OPENERS.has(firstWord)) {
    devices.push({ type: 'direct-address', text: tokens[0].word, confidence: 0.85, detail: `imperative "${firstWord}" addresses the audience directly` });
  } else if (secondPerson) {
    devices.push({ type: 'direct-address', text: secondPerson[0], confidence: 0.8, detail: 'second-person address to the audience' });
  } else if (/^(friends|dear|listen|look),/i.test(text.trim())) {
    devices.push({ type: 'direct-address', text: text.trim().split(',')[0], confidence: 0.85, detail: 'vocative address to the audience' });
  }

  // Rule of three / list: "rice, fish and vegetables", "he came, he saw,
  // he conquered". Items are comma segments with a final "and".
  const listText = text.replace(/^\s*(therefore|however|for example|for instance|in fact|meanwhile|finally|suddenly|then|so|but|and),\s+/i, '');
  const listMatch = /([^.;:!?]+(?:,[^.;:!?]+){1,})\s+and\s+([^.;:!?]+)/.exec(listText);
  if (listMatch) {
    const headItems = listMatch[1].split(',').map(s => trimSpan(s)).filter(Boolean);
    // "She bought rice, fish and vegetables": the first item is what
    // follows the verb. "Imagine rice, ..." likewise.
    if (headItems.length) {
      const firstWords = headItems[0].split(/\s+/);
      const verbAt = firstWords.findIndex(w => isVerbLike(w.toLowerCase()) || IMPERATIVE_OPENERS.has(w.toLowerCase()));
      if (verbAt >= 0 && verbAt < firstWords.length - 1) {
        headItems[0] = firstWords.slice(verbAt + 1).join(' ');
      }
    }
    const tail = trimSpan(listMatch[2].replace(/\s+(?:in|on|at|to|for|with|by|from)\s+.+$/i, ''));
    // The first head item may carry the clause subject/verb; keep its tail.
    const items = [...headItems, tail].filter(s => s.split(/\s+/).length <= 7);
    // Reject clause commas masquerading as lists: items after the first
    // must not contain a finite verb unless every item is a parallel clause.
    const verbItems = items.filter(s => s.split(/\s+/).some(w => isVerbLike(w.toLowerCase())));
    const parallelClauses = verbItems.length === items.length
      && new Set(items.map(s => s.split(/\s+/)[0]?.toLowerCase())).size === 1;
    if (items.length >= 3 && (verbItems.length === 0 || parallelClauses)) {
      const exact3 = items.length === 3;
      devices.push({
        type: exact3 ? 'rule-of-three' : 'list',
        text: trimSpan(listMatch[0]), confidence: exact3 ? 0.85 : 0.75,
        detail: exact3 ? 'three parallel items (rule of three)' : `${items.length}-item list`,
        items,
      });
      // Parallel openings inside the list.
      const openers = items.map(s => s.split(/\s+/)[0]?.toLowerCase());
      if (new Set(openers).size < openers.length) {
        devices.push({ type: 'parallelism', text: trimSpan(listMatch[0]), confidence: 0.7, detail: 'list items share a parallel opening' });
      }
    }
  }

  // Anaphora: this sentence opens with the same word(s) as a recent one.
  if (index > 0 && tokens.length) {
    const opener = tokens.slice(0, 3).map(t => t.lower);
    for (let back = 1; back <= Math.min(3, prevTexts.length); back++) {
      const prevTokens = tokenize(prevTexts[prevTexts.length - back]);
      let shared = 0;
      while (shared < Math.min(opener.length, prevTokens.length)
        && opener[shared] === prevTokens[shared].lower) shared++;
      const meaningful = shared >= 2 || (shared === 1 && !STOPWORDS.has(opener[0]));
      if (meaningful) {
        devices.push({
          type: 'anaphora',
          text: tokens.slice(0, shared).map(t => t.word).join(' '),
          confidence: shared >= 2 ? 0.9 : 0.65,
          detail: `opening repeated from ${back === 1 ? 'the previous sentence' : `${back} sentences ago`}`,
        });
        break;
      }
    }
  }

  // Repetition: a content word hammered three or more times.
  const counts = new Map<string, number>();
  for (const t of tokens) {
    if (STOPWORDS.has(t.lower) || t.lower.length < 3) continue;
    counts.set(lemma(t.lower), (counts.get(lemma(t.lower)) ?? 0) + 1);
  }
  for (const [word, count] of counts) {
    if (count >= 3) {
      devices.push({
        type: 'repetition', text: word, confidence: 0.8,
        detail: `"${word}" repeated ${count} times in one sentence`,
      });
    }
  }

  // Hyperbole cues.
  const hyperbole = /\b(a thousand times|a million times|forever|never in (my|his|her|their) life|the whole world|everyone knows|nobody ever|worst .{0,20} in the world|best .{0,20} in the world)\b/i.exec(lower);
  if (hyperbole) {
    devices.push({ type: 'hyperbole', text: hyperbole[0], confidence: 0.7, detail: 'exaggeration for emphasis' });
  }

  return devices;
}

// ---------------------------------------------------------------------------
// Thesis & topic extraction
// ---------------------------------------------------------------------------

const MARKER_WORDS = new Set(MARKERS.flatMap(([marker]) => marker.split(/\s+/)));

function computeTopicTerms(
  sentenceTexts: string[],
  entities: TrackedEntity[],
): { terms: TopicTerm[]; firstOccurrence: Map<string, number> } {
  const entityById = new Map(entities.map(e => [e.id, e]));
  const counts = new Map<string, { count: number; sentences: Set<number> }>();
  const firstOccurrence = new Map<string, number>();
  let position = 0;
  sentenceTexts.forEach((text, sentenceIndex) => {
    for (const tok of tokenize(text)) {
      position++;
      const term = lemma(tok.lower);
      if (term.length < 3 || STOPWORDS.has(tok.lower) || STOPWORDS.has(term)) continue;
      if (MARKER_WORDS.has(tok.lower) || PRONOUNS.has(tok.lower)) continue;
      if (TEMPORAL_NOUNS.has(term) || META_NOUNS.has(term)) continue;
      const isEntity = entityById.has(term);
      const nounish = isEntity || ABSTRACT_NOUNS.has(term) || PLACE_NOUNS.has(term)
        || PERSON_NOUNS.has(term) || GROUP_NOUNS.has(term) || ADJECTIVES.has(tok.lower);
      if (!nounish && isVerbLike(tok.lower)) continue;
      if (!nounish && /(ing|ed)$/.test(tok.lower)) continue;
      if (!firstOccurrence.has(term)) firstOccurrence.set(term, position);
      const entry = counts.get(term) ?? { count: 0, sentences: new Set<number>() };
      entry.count++;
      entry.sentences.add(sentenceIndex);
      counts.set(term, entry);
    }
  });
  const terms: TopicTerm[] = [...counts.entries()].map(([term, { count, sentences }]) => {
    const entity = entityById.get(term);
    const score = count * (1 + 0.35 * (sentences.size - 1))
      + (entity ? Math.min(1.5, entity.subjectCount * 0.5) : 0)
      + (entity?.kind === 'name' ? 0.8 : 0);
    return { term, count, sentenceCount: sentences.size, score: r2(score) };
  }).sort((a, b) => b.score - a.score || b.count - a.count
    || (firstOccurrence.get(a.term) ?? 0) - (firstOccurrence.get(b.term) ?? 0));
  return { terms: terms.slice(0, 12), firstOccurrence };
}

function pickThesis(
  sentences: SentenceDiscourse[],
  topicTerms: TopicTerm[],
): ThesisPick | null {
  if (!sentences.length) return null;
  const topScore = topicTerms[0]?.score ?? 1;
  const scored = sentences.map((s, i) => {
    let score = 0;
    const reasons: string[] = [];
    const words = tokenize(s.text);
    if (s.relation === 'conclusion') { score += 3; reasons.push('conclusion sentence'); }
    if (s.relation === 'cause') { score += 1; reasons.push('states a cause / reason'); }
    if (s.relation === 'elaboration') { score += 0.5; reasons.push('elaborates the main point'); }
    if (s.relation === 'example') { score -= 2; reasons.push('an example supports a thesis, it is not one'); }
    if (s.isQuestion) { score -= 3; reasons.push('a question poses the thesis, it does not state it'); }
    if (i === 0) { score += 1.2; reasons.push('opening statement position'); }
    if (i === sentences.length - 1 && sentences.length > 1) { score += 1.6; reasons.push('closing statement position'); }
    if (sentences.length > 3 && (i === 1 || i === sentences.length - 2)) score += 0.4;

    const present = new Set(words.map(w => lemma(w.lower)));
    let topicPts = 0;
    const covered: string[] = [];
    for (const term of topicTerms.slice(0, 8)) {
      if (present.has(term.term)) {
        topicPts += (term.score / topScore) * 1.2;
        covered.push(term.term);
      }
    }
    topicPts = Math.min(3, topicPts);
    score += topicPts;
    if (covered.length) reasons.push(`covers main topic term(s): ${covered.join(', ')}`);

    if (/\b(must|should|need to|needs to|shows|proves|means|matters|essential|important|necessary|therefore|because)\b/i.test(s.text)) {
      score += 1;
      reasons.push('contains a claim / obligation cue');
    }
    if (words.length >= 6 && words.length <= 24) { score += 0.8; reasons.push('statement-length sentence'); }
    else if (words.length < 4) score -= 1;
    else if (words.length > 36) score -= 0.8;
    const pronounCount = words.filter(w => PRONOUNS.has(w.lower)).length;
    if (pronounCount >= 3 && !covered.length) { score -= 1; reasons.push('pronoun-heavy with no topic term'); }
    return { sentenceIndex: i, text: s.text, score: r2(score), reasons };
  });
  const ranked = [...scored].sort((a, b) => b.score - a.score || a.sentenceIndex - b.sentenceIndex);
  const best = ranked[0];
  const runnerUp = ranked[1]?.score ?? 0;
  const confidence = clamp01(0.45 + Math.max(0, best.score - runnerUp) * 0.12);
  return { ...best, confidence: r2(confidence) };
}

function topicLabelFrom(
  topicTerms: TopicTerm[],
  firstOccurrence: Map<string, number>,
  entities: TrackedEntity[],
): string {
  if (!topicTerms.length) return '';
  const top = topicTerms[0];
  const nameEntity = entities.find(e => e.id === top.term && e.kind === 'name');
  if (nameEntity && top.count >= 2) return nameEntity.label;
  const selected = [top];
  for (const t of topicTerms.slice(1)) {
    if (selected.length >= 3) break;
    const strong = t.score >= top.score * (selected.length >= 2 ? 0.6 : 0.45)
      && (t.count >= 2 || t.score >= 2);
    const second = selected.length === 1 && t.score >= top.score * 0.6;
    if (strong || second) selected.push(t);
  }
  // Order by first occurrence so "clean water" does not become "Water Clean".
  selected.sort((a, b) => (firstOccurrence.get(a.term) ?? 0) - (firstOccurrence.get(b.term) ?? 0));
  return selected
    .map(t => t.term.charAt(0).toUpperCase() + t.term.slice(1))
    .join(' ');
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export function analyzeDiscourse(
  captions: readonly DiscourseCaptionInput[] | string,
): DiscourseAnalysis {
  const inputs: DiscourseCaptionInput[] = typeof captions === 'string' ? [captions] : [...captions];
  const flat: Array<{ text: string; captionIndex: number }> = [];
  inputs.forEach((input, captionIndex) => {
    const raw = typeof input === 'string' ? input : 'text' in input ? input.text : input.caption;
    for (const sentence of splitSentences(raw ?? '')) flat.push({ text: sentence, captionIndex });
  });

  const registry = new Map<string, TrackedEntity>();
  const lastMention = new Map<string, { sentence: number; wasSubject: boolean }>();
  const sentences: SentenceDiscourse[] = [];
  let prevEntityIds = new Set<string>();
  let prevSubjectId: string | null = null;

  const upsert = (cand: MentionCandidate, sentenceIndex: number): { entity: TrackedEntity; created: boolean } => {
    const existing = registry.get(cand.entityId);
    if (existing) {
      const traits = inferEntityTraits(cand.head, cand.headSurface, cand.kind === 'name');
      if (existing.gender === 'unknown' && traits.gender !== 'unknown') existing.gender = traits.gender;
      if (traits.number === 'plural') existing.number = 'plural';
      if (cand.label.length > existing.label.length && cand.kind !== 'name') existing.label = cand.label;
      return { entity: existing, created: false };
    }
    const traits = inferEntityTraits(cand.head, cand.headSurface, cand.kind === 'name');
    const entity: TrackedEntity = {
      id: cand.entityId, label: cand.label,
      kind: traits.kind, gender: traits.gender, number: traits.number,
      mentions: [], mentionCount: 0,
      firstSentence: sentenceIndex, lastSentence: sentenceIndex,
      isRecurring: false, subjectCount: 0,
    };
    registry.set(cand.entityId, entity);
    return { entity, created: true };
  };

  flat.forEach(({ text, captionIndex }, index) => {
    const candidates = extractMentions(text);
    const pronouns = referringPronouns(text);
    const tokens = tokenize(text);
    const firstVerb = tokens.find(t => isVerbLike(t.lower)
      || ['is', 'are', 'was', 'were', 'has', 'have', 'had'].includes(t.lower));
    const verbStart = firstVerb ? firstVerb.start : text.length;

    const currentIds = new Set<string>();
    const newEntityIds: string[] = [];
    const resolutions: PronounResolution[] = [];
    let subjectEntityId: string | null = candidates.find(c => c.isSubject)?.entityId ?? null;

    type Event =
      | { start: number; type: 'candidate'; cand: MentionCandidate }
      | { start: number; type: 'pronoun'; pronoun: string; expletive?: string };
    const events: Event[] = [
      ...candidates.map(cand => ({ start: cand.start, type: 'candidate' as const, cand })),
      ...pronouns.map(p => ({ start: p.start, type: 'pronoun' as const, pronoun: p.pronoun, expletive: p.expletive })),
    ].sort((a, b) => a.start - b.start);

    for (const event of events) {
      if (event.type === 'candidate') {
        const { entity, created } = upsert(event.cand, index);
        if (created) newEntityIds.push(entity.id);
        entity.mentions.push({
          sentenceIndex: index, text: event.cand.text,
          kind: event.cand.kind, start: event.cand.start,
        });
        entity.mentionCount = entity.mentions.length;
        entity.lastSentence = index;
        if (event.cand.isSubject) entity.subjectCount++;
        lastMention.set(entity.id, { sentence: index, wasSubject: event.cand.isSubject });
        currentIds.add(entity.id);
      } else {
        const isSubjectPronoun = event.start < verbStart
          && !candidates.some(c => c.start < event.start);
        if (event.expletive) {
          resolutions.push({
            pronoun: event.pronoun, sentenceIndex: index, start: event.start,
            entityId: null, entityLabel: null, confidence: 0.9, reason: event.expletive,
          });
          continue;
        }
        const pool: AntecedentPoolEntry[] = [...registry.values()]
          .filter(e => {
            const last = lastMention.get(e.id);
            return last !== undefined && (last.sentence < index || currentIds.has(e.id));
          })
          .map(e => {
            const last = lastMention.get(e.id)!;
            return {
              entity: e, lastSentence: last.sentence,
              lastWasSubject: last.wasSubject,
              inCurrentSentence: last.sentence === index,
            };
          });
        const resolved = resolvePronoun(event.pronoun, pool, index);
        resolutions.push({
          pronoun: event.pronoun, sentenceIndex: index, start: event.start,
          entityId: resolved.entity?.id ?? null,
          entityLabel: resolved.entity?.label ?? null,
          confidence: resolved.confidence, reason: resolved.reason,
        });
        if (resolved.entity) {
          const entity = resolved.entity;
          entity.mentions.push({
            sentenceIndex: index, text: event.pronoun,
            kind: 'pronoun', pronoun: event.pronoun, start: event.start,
          });
          entity.mentionCount = entity.mentions.length;
          entity.lastSentence = index;
          if (isSubjectPronoun) {
            entity.subjectCount++;
            if (!subjectEntityId) subjectEntityId = entity.id;
          }
          lastMention.set(entity.id, { sentence: index, wasSubject: isSubjectPronoun });
          currentIds.add(entity.id);
        }
      }
    }

    // Entity continuity against the previous sentence.
    let entityContinuity: number;
    if (index === 0) entityContinuity = 1;
    else if (!currentIds.size && !prevEntityIds.size) entityContinuity = 0.5;
    else if (!currentIds.size) entityContinuity = 0.3;
    else {
      const overlap = [...currentIds].filter(id => prevEntityIds.has(id)).length;
      entityContinuity = overlap / Math.sqrt(currentIds.size * Math.max(1, prevEntityIds.size));
      if (subjectEntityId && subjectEntityId === prevSubjectId) {
        entityContinuity = Math.max(entityContinuity, 0.85);
      }
      if (resolutions.some(r => r.entityId && prevEntityIds.has(r.entityId))) {
        entityContinuity = Math.max(entityContinuity, 0.7);
      }
      if (!overlap) entityContinuity = Math.max(entityContinuity, 0.05);
    }
    entityContinuity = r2(clamp01(entityContinuity));

    const markers = findMarkers(text);
    const isQuestion = /\?\s*["'”’)]*$/.test(text.trim());
    const prev = sentences[index - 1] ?? null;
    const relation = pickRelation(index, text, markers, prev, entityContinuity);

    const recurringEntityIds = [...currentIds].filter(id => {
      const entity = registry.get(id);
      return entity !== undefined && entity.firstSentence < index;
    });

    sentences.push({
      index, captionIndex, text,
      relation: relation.relation,
      relationConfidence: relation.confidence,
      relationReasons: relation.reasons,
      markers, isQuestion,
      entityIds: [...currentIds],
      subjectEntityId,
      newEntityIds, recurringEntityIds,
      pronounResolutions: resolutions,
      entityContinuity,
      metaphors: detectMetaphors(text),
      negations: analyzeNegation(text),
      devices: detectDevices(
        text, index,
        flat.slice(0, index).map(f => f.text),
        flat[index + 1]?.text ?? null,
      ),
    });

    prevEntityIds = currentIds;
    prevSubjectId = subjectEntityId;
  });

  const entities = [...registry.values()];
  for (const entity of entities) {
    entity.isRecurring = new Set(entity.mentions.map(m => m.sentenceIndex)).size >= 2;
  }
  entities.sort((a, b) => b.mentionCount - a.mentionCount
    || b.subjectCount - a.subjectCount || a.firstSentence - b.firstSentence);

  const relationCounts: Partial<Record<DiscourseRelation, number>> = {};
  for (const s of sentences) relationCounts[s.relation] = (relationCounts[s.relation] ?? 0) + 1;
  const nonOpening = sentences.slice(1);
  const averageContinuity = nonOpening.length
    ? r2(nonOpening.reduce((sum, s) => sum + s.entityContinuity, 0) / nonOpening.length)
    : 1;

  const { terms: topicTerms, firstOccurrence } = computeTopicTerms(flat.map(f => f.text), entities);
  const thesis = pickThesis(sentences, topicTerms);

  return {
    version: 1,
    sentences,
    entities,
    recurringEntities: entities.filter(e => e.isRecurring),
    relationCounts,
    averageContinuity,
    topicTerms,
    thesis,
    topicLabel: topicLabelFrom(topicTerms, firstOccurrence, entities),
  };
}

/** Convenience: thesis / topic only, without the per-sentence detail. */
export function extractThesis(captions: readonly DiscourseCaptionInput[] | string): {
  topicTerms: TopicTerm[]; thesis: ThesisPick | null; topicLabel: string;
} {
  const analysis = analyzeDiscourse(captions);
  return {
    topicTerms: analysis.topicTerms,
    thesis: analysis.thesis,
    topicLabel: analysis.topicLabel,
  };
}
