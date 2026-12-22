/**
 * Template selection intelligence for flat scene illustration.
 *
 * Pure and deterministic: the same cue always yields the same plan, with no
 * randomness, wall-clock reads, I/O, or external models. It scores the
 * existing scene-builder templates (`sb-*`, modular flat parts) and vector
 * motion templates (`vm-*`, flat schematics) against a narration cue's
 * subjects, tone, and story arc — in English, Bengali, and Hindi — then
 * plans a bounded part composition (background / midground / foreground)
 * whose bounding boxes avoid the caption band and the subject centre, plus
 * accent animation beats timed inside the scene.
 *
 * Nothing here draws, and no text is ever placed in the artwork: `reasons`
 * are internal diagnostics for the director, not on-screen copy.
 */
import { PARTS, SCENE_GRAPHICS, defaultParts } from './sceneBuilder';
import type { ScenePart, ScenePartKind } from './sceneBuilder';
import { VECTOR_GRAPHICS } from './vectorMotion';
import type { VectorKind } from './vectorMotion';

export type SceneTemplateId = (typeof SCENE_GRAPHICS)[number][0];
export type TemplateId = SceneTemplateId | VectorKind;
export type TemplateKind = 'scene' | 'vector';
export type Tone = 'neutral' | 'hopeful' | 'calm' | 'reflective' | 'somber' | 'urgent' | 'alarming' | 'celebratory';
export type ArcPhase = 'opening' | 'rising' | 'climax' | 'falling' | 'resolution' | 'transition';
export type Layer = 'background' | 'midground' | 'foreground';
export type Zone =
  | 'sky-left' | 'sky-centre' | 'sky-right'
  | 'mid-left' | 'mid-right'
  | 'ground-left' | 'ground-centre' | 'ground-right';

export interface CaptionBand { /** Top edge, percent of frame height. */ top: number; /** Bottom edge, percent. */ bottom: number }
export interface SubjectCentre { x: number; y: number; /** Clear radius around the subject, percent. */ radius: number }

export interface NarrationCue {
  /** Narration line for this scene (en / bn / hi, mixed scripts allowed). */
  text: string;
  /** Explicit subjects from upstream analysis; weighted above raw text. */
  subjects?: readonly string[];
  tone?: Tone | 'auto';
  arc?: ArcPhase | 'auto';
  /** Position in the story, used to infer the arc when `arc` is 'auto'. */
  index?: number;
  total?: number;
  durationSec?: number;
  /** Most recent template first; drives the variety penalty. */
  recentTemplateIds?: readonly TemplateId[];
}

export interface SelectionOptions {
  captionBand?: CaptionBand;
  subjectCentre?: SubjectCentre;
  /** Hard cap on planned parts (clamped to 3..10, default 8). */
  maxParts?: number;
  /** When false (default) the immediately previous template is never reselected. */
  allowConsecutiveRepeat?: boolean;
}

export const DEFAULT_CAPTION_BAND: CaptionBand = { top: 84, bottom: 100 };
export const DEFAULT_SUBJECT_CENTRE: SubjectCentre = { x: 50, y: 44, radius: 16 };
export const MIN_PARTS = 3;
export const MAX_PARTS = 10;

/* ------------------------------------------------------------------ */
/* Subject concepts: multilingual keyword lexicon                      */
/* ------------------------------------------------------------------ */

export type Concept =
  | 'industry' | 'village' | 'energy' | 'water' | 'power' | 'health'
  | 'port' | 'soil' | 'robot' | 'transport' | 'nature' | 'rain' | 'river';

const CONCEPT_KEYWORDS: Record<Concept, readonly string[]> = {
  industry: ['factory', 'industry', 'industrial', 'manufacturing', 'plant', 'emissions', 'smoke', 'chimney',
    'কারখানা', 'শিল্প', 'ধোঁয়া', 'চিমনি', 'উৎপাদন',
    'उद्योग', 'कारखाना', 'धुआं', 'धुँआ', 'चिमनी', 'उत्पादन'],
  village: ['village', 'rural', 'house', 'home', 'farmer', 'settlement', 'courtyard',
    'গ্রাম', 'বাড়ি', 'কৃষক', 'উঠান', 'বসতি',
    'गाँव', 'गांव', 'घर', 'किसान', 'आँगन', 'बस्ती'],
  energy: ['solar', 'wind turbine', 'turbine', 'renewable', 'clean energy', 'panel',
    'সৌর', 'বায়ু', 'টারবাইন', 'নবায়নযোগ্য', 'প্যানেল',
    'सौर', 'पवन', 'टर्बाइन', 'नवीकरणीय', 'पैनल'],
  water: ['water treatment', 'clean water', 'drinking water', 'purify', 'sewage', 'treatment plant',
    'পানি শোধন', 'জল পরিশোধন', 'বিশুদ্ধ পানি', 'খাবার পানি',
    'जल उपचार', 'पानी साफ', 'शुद्ध पानी', 'पीने का पानी'],
  power: ['power station', 'electricity', 'thermal', 'generator', 'grid', 'transmission',
    'বিদ্যুৎ', 'তাপবিদ্যুৎ', 'জেনারেটর', 'গ্রিড',
    'बिजली', 'ताप विद्युत', 'विद्युत', 'जनरेटर', 'ग्रिड'],
  health: ['blood', 'heart', 'circulation', 'oxygen', 'lungs', 'health', 'body',
    'রক্ত', 'হৃদয়', 'অক্সিজেন', 'ফুসফুস', 'স্বাস্থ্য', 'শরীর',
    'रक्त', 'खून', 'हृदय', 'दिल', 'ऑक्सीजन', 'फेफड़े', 'स्वास्थ्य', 'शरीर'],
  port: ['port', 'container', 'ship', 'crane', 'harbour', 'harbor', 'cargo', 'dock',
    'বন্দর', 'জাহাজ', 'কন্টেইনার', 'ক্রেন', 'পণ্য',
    'बंदरगाह', 'जहाज', 'कंटेनर', 'क्रेन', 'माल'],
  soil: ['soil', 'erosion', 'sediment', 'runoff', 'topsoil', 'landslide',
    'মাটি', 'ভূমিক্ষয়', 'মাটি ক্ষয়', 'পলি',
    'मिट्टी', 'मिट्टी कटाव', 'भूमि कटाव', 'कटाव', 'गाद'],
  robot: ['robot', 'automation', 'assembly', 'conveyor', 'machine arm', 'automated',
    'রোবট', 'স্বয়ংক্রিয়', 'অ্যাসেম্বলি', 'কনভেয়ার',
    'रोबोट', 'स्वचालित', 'असेंबली', 'कन्वेयर'],
  transport: ['truck', 'road', 'traffic', 'highway', 'transport', 'vehicle',
    'ট্রাক', 'রাস্তা', 'সড়ক', 'যানবাহন', 'মহাসড়ক',
    'ट्रक', 'सड़क', 'यातायात', 'वाहन', 'राजमार्ग'],
  nature: ['tree', 'forest', 'green', 'nature', 'leaf', 'garden',
    'গাছ', 'বন', 'সবুজ', 'প্রকৃতি', 'পাতা',
    'पेड़', 'जंगल', 'वन', 'हरियाली', 'प्रकृति', 'पत्ते'],
  rain: ['rain', 'flood', 'storm', 'monsoon', 'drought', 'cloud',
    'বৃষ্টি', 'বন্যা', 'ঝড়', 'মেঘ', 'খরা', 'বর্ষা',
    'बारिश', 'बाढ़', 'तूफान', 'बादल', 'सूखा', 'मानसून'],
  river: ['river', 'boat', 'stream', 'bank', 'ferry',
    'নদী', 'নৌকা', 'খাল', 'পাড়',
    'नदी', 'नाव', 'नहर', 'किनारा'],
};

const TONE_KEYWORDS: Record<Exclude<Tone, 'neutral'>, readonly string[]> = {
  hopeful: ['hope', 'future', 'tomorrow', 'promise', 'grow', 'আশা', 'ভবিষ্যৎ', 'আগামী', 'আশার', 'आशा', 'भविष्य', 'कल', 'उम्मीद'],
  calm: ['calm', 'quiet', 'gentle', 'peace', 'slow', 'শান্ত', 'নীরব', 'ধীরে', 'शांत', 'चुप', 'धीरे'],
  reflective: ['remember', 'memory', 'once', 'past', 'story', 'মনে', 'স্মৃতি', 'একসময়', 'गुज़रा', 'याद', 'कभी', 'कहानी'],
  somber: ['loss', 'decline', 'empty', 'gone', 'sad', 'ক্ষতি', 'পতন', 'শূন্য', 'হারিয়ে', 'हानि', 'गिरावट', 'खाली', 'खो'],
  urgent: ['now', 'must', 'immediately', 'hurry', 'এখনই', 'জরুরি', 'তাড়াতাড়ি', 'अभी', 'तुरंत', 'जल्दी', 'ज़रूरी'],
  alarming: ['crisis', 'danger', 'threat', 'collapse', 'alarm', 'সংকট', 'বিপদ', 'হুমকি', 'ধ্বংস', 'संकट', 'खतरा', 'धमकी', 'तबाही'],
  celebratory: ['celebrate', 'festival', 'joy', 'victory', 'উৎসব', 'আনন্দ', 'জয়', 'उत्सव', 'खुशी', 'जीत', 'जश्न'],
};

/* ------------------------------------------------------------------ */
/* Template catalogue                                                  */
/* ------------------------------------------------------------------ */

interface TemplateProfile {
  id: TemplateId;
  kind: TemplateKind;
  concepts: Partial<Record<Concept, number>>;
  tones: Partial<Record<Tone, number>>;
  arcs: Partial<Record<ArcPhase, number>>;
  /** Core flat parts, in recipe order (scene templates seed from defaultParts). */
  recipe: readonly ScenePartKind[];
}

export const TEMPLATE_CATALOG: readonly TemplateProfile[] = [
  { id: 'sb-industry', kind: 'scene',
    concepts: { industry: 10, transport: 4, power: 3, robot: 2 },
    tones: { somber: 2, alarming: 3, urgent: 2, neutral: 1 },
    arcs: { rising: 2, climax: 2, opening: 1 },
    recipe: ['sun', 'cloud', 'factory', 'smoke', 'tree', 'road', 'truck'] },
  { id: 'sb-village', kind: 'scene',
    concepts: { village: 10, river: 5, nature: 4, rain: 3, soil: 2 },
    tones: { calm: 3, reflective: 3, hopeful: 2, neutral: 1 },
    arcs: { opening: 3, resolution: 3, falling: 2 },
    recipe: ['sun', 'cloud', 'river', 'house', 'tree', 'tree', 'boat'] },
  { id: 'sb-energy', kind: 'scene',
    concepts: { energy: 10, nature: 3, power: 3, village: 1 },
    tones: { hopeful: 3, celebratory: 2, calm: 1, neutral: 1 },
    arcs: { resolution: 3, rising: 2, climax: 1 },
    recipe: ['sun', 'cloud', 'tree', 'turbine', 'turbine', 'solar'] },
  { id: 'vm-water-treatment', kind: 'vector',
    concepts: { water: 10, river: 3, rain: 2, health: 2, village: 1 },
    tones: { neutral: 2, hopeful: 1, calm: 1 },
    arcs: { rising: 2, transition: 2 },
    recipe: ['cloud', 'river', 'tree'] },
  { id: 'vm-power-station', kind: 'vector',
    concepts: { power: 10, industry: 4, energy: 2 },
    tones: { neutral: 2, urgent: 2, alarming: 1 },
    arcs: { rising: 2, climax: 2 },
    recipe: ['cloud', 'smoke', 'tree'] },
  { id: 'vm-blood-circulation', kind: 'vector',
    concepts: { health: 10 },
    tones: { neutral: 2, calm: 1, reflective: 1 },
    arcs: { rising: 2, transition: 1 },
    recipe: ['cloud', 'tree'] },
  { id: 'vm-container-port', kind: 'vector',
    concepts: { port: 10, transport: 4, industry: 3, river: 2 },
    tones: { neutral: 2, urgent: 1, celebratory: 1 },
    arcs: { rising: 2, climax: 1, transition: 2 },
    recipe: ['cloud', 'river', 'truck'] },
  { id: 'vm-soil-erosion', kind: 'vector',
    concepts: { soil: 10, rain: 5, nature: 4, river: 2 },
    tones: { somber: 3, alarming: 3, reflective: 1 },
    arcs: { climax: 2, falling: 2, rising: 1 },
    recipe: ['cloud', 'rain', 'tree'] },
  { id: 'vm-assembly-robot', kind: 'vector',
    concepts: { robot: 10, industry: 5, transport: 1 },
    tones: { neutral: 2, hopeful: 1, urgent: 1 },
    arcs: { rising: 2, climax: 2, transition: 1 },
    recipe: ['cloud', 'factory', 'tree'] },
];

/** Which flat parts each subject concept calls for. */
const CONCEPT_PARTS: Record<Concept, Partial<Record<ScenePartKind, number>>> = {
  industry: { factory: 10, smoke: 7, truck: 3, road: 2 },
  village: { house: 10, tree: 5, river: 3, boat: 2 },
  energy: { turbine: 9, solar: 9, sun: 5, tree: 2 },
  water: { river: 8, rain: 4, cloud: 3, boat: 2 },
  power: { factory: 6, smoke: 5, solar: 3, turbine: 3 },
  health: { sun: 3, tree: 3, cloud: 2 },
  port: { boat: 8, river: 6, truck: 5, road: 3 },
  soil: { rain: 7, tree: 5, river: 4, cloud: 4 },
  robot: { factory: 6, truck: 3, road: 2 },
  transport: { truck: 10, road: 8, tree: 2 },
  nature: { tree: 10, sun: 4, cloud: 3, river: 2 },
  rain: { rain: 10, cloud: 8, river: 3, tree: 2 },
  river: { river: 10, boat: 8, tree: 3, house: 2 },
};

/** Tone nudges: hopeful light, somber weather, and so on. */
const TONE_PARTS: Partial<Record<Tone, Partial<Record<ScenePartKind, number>>>> = {
  hopeful: { sun: 4, tree: 2 },
  celebratory: { sun: 4, boat: 1 },
  calm: { cloud: 2, river: 2 },
  reflective: { cloud: 2, tree: 1, boat: 1 },
  somber: { cloud: 3, rain: 2, smoke: 1 },
  alarming: { smoke: 3, rain: 3, cloud: 2 },
  urgent: { truck: 2, smoke: 1 },
};

const PART_LAYER: Record<ScenePartKind, Layer> = {
  sun: 'background', cloud: 'background', smoke: 'background', rain: 'background',
  river: 'midground', road: 'midground', factory: 'midground', house: 'midground',
  turbine: 'midground', solar: 'midground',
  tree: 'foreground', truck: 'foreground', boat: 'foreground',
};
const LAYER_ORDER: Record<Layer, number> = { background: 0, midground: 1, foreground: 2 };
const LAYER_SCALE: Record<Layer, number> = { background: 0.82, midground: 1, foreground: 1.14 };
const LAYER_OPACITY: Record<Layer, number> = { background: 0.88, midground: 1, foreground: 1 };

/** Per-kind repetition caps so one part can never flood the frame. */
export const MAX_PER_KIND: Record<ScenePartKind, number> = {
  tree: 3, cloud: 2, turbine: 2, house: 2,
  factory: 1, smoke: 1, road: 1, truck: 1, sun: 1, river: 1, boat: 1, rain: 1, solar: 1,
};

const BASE_SIZE: Record<ScenePartKind, number> = {
  tree: 30, factory: 52, smoke: 26, road: 72, truck: 26, cloud: 28, sun: 18,
  house: 34, river: 72, boat: 24, rain: 30, turbine: 48, solar: 44,
};
/** Half-extent of the drawn part, as a fraction of `size`, in frame percent. */
const FOOTPRINT: Record<ScenePartKind, { halfW: number; halfH: number }> = {
  tree: { halfW: 0.34, halfH: 0.55 }, factory: { halfW: 0.46, halfH: 0.42 },
  smoke: { halfW: 0.34, halfH: 0.42 }, road: { halfW: 0.5, halfH: 0.14 },
  truck: { halfW: 0.4, halfH: 0.3 }, cloud: { halfW: 0.44, halfH: 0.3 },
  sun: { halfW: 0.36, halfH: 0.42 }, house: { halfW: 0.38, halfH: 0.46 },
  river: { halfW: 0.5, halfH: 0.18 }, boat: { halfW: 0.4, halfH: 0.44 },
  rain: { halfW: 0.42, halfH: 0.5 }, turbine: { halfW: 0.3, halfH: 0.58 },
  solar: { halfW: 0.44, halfH: 0.3 },
};
const PREFERRED_SLOT: Record<ScenePartKind, { x: number; y: number }> = {
  sun: { x: 82, y: 16 }, cloud: { x: 24, y: 16 }, smoke: { x: 66, y: 18 },
  rain: { x: 76, y: 30 }, factory: { x: 26, y: 52 }, house: { x: 24, y: 54 },
  turbine: { x: 74, y: 50 }, solar: { x: 74, y: 66 }, river: { x: 50, y: 74 },
  road: { x: 50, y: 74 }, tree: { x: 12, y: 62 }, truck: { x: 78, y: 70 },
  boat: { x: 76, y: 72 },
};
const BASE_SPEED: Record<ScenePartKind, number> = {
  tree: 0.8, factory: 1, smoke: 1.2, road: 1, truck: 1, cloud: 0.55, sun: 0.7,
  house: 1, river: 0.9, boat: 0.9, rain: 1.3, turbine: 1.1, solar: 0.8,
};

/* ------------------------------------------------------------------ */
/* Text analysis                                                       */
/* ------------------------------------------------------------------ */

const normalize = (s: string): string => s.normalize('NFC').toLowerCase();
const clamp = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;

/** Occurrences of a keyword, capped so repetition cannot stuff the score.
 *  Latin keywords need word boundaries ("port" must not match "important");
 *  Bengali/Hindi keywords match as substrings so inflected forms still hit. */
function keywordHits(haystack: string, keyword: string): number {
  const kw = normalize(keyword);
  if (!kw) return 0;
  if (/^[a-z0-9 ]+$/.test(kw)) {
    const re = new RegExp(`(?<![a-z0-9])${kw.replace(/ /g, '\\s+')}(?![a-z0-9])`, 'g');
    return Math.min(2, haystack.match(re)?.length ?? 0);
  }
  let hits = 0, at = haystack.indexOf(kw);
  while (at !== -1 && hits < 2) { hits++; at = haystack.indexOf(kw, at + kw.length); }
  return hits;
}

export interface ConceptMatch { concept: Concept; weight: number; keywords: string[] }

/** Subject concepts present in the cue, strongest first. Explicit subjects
 *  count 1.5x a mention in the narration text. */
export function matchConcepts(cue: NarrationCue): ConceptMatch[] {
  const text = normalize(cue.text ?? '');
  const subjects = (cue.subjects ?? []).map(normalize).join(' \n ');
  const out: ConceptMatch[] = [];
  for (const concept of Object.keys(CONCEPT_KEYWORDS) as Concept[]) {
    let weight = 0;
    const keywords: string[] = [];
    // An explicit subject naming the concept itself is the strongest signal.
    if (keywordHits(subjects, concept) > 0) { weight += 3; keywords.push(concept); }
    for (const kw of CONCEPT_KEYWORDS[concept]) {
      const inText = keywordHits(text, kw);
      const inSubjects = keywordHits(subjects, kw);
      if (inText || inSubjects) keywords.push(kw);
      weight += inText + 1.5 * inSubjects;
    }
    if (weight > 0) out.push({ concept, weight: Math.min(weight, 6), keywords });
  }
  return out.sort((a, b) => b.weight - a.weight || a.concept.localeCompare(b.concept));
}

export function inferTone(cue: NarrationCue): Tone {
  if (cue.tone && cue.tone !== 'auto') return cue.tone;
  const text = normalize(`${cue.text ?? ''} ${(cue.subjects ?? []).join(' ')}`);
  let best: Tone = 'neutral', bestScore = 0;
  for (const tone of Object.keys(TONE_KEYWORDS) as Exclude<Tone, 'neutral'>[]) {
    const score = TONE_KEYWORDS[tone].reduce((sum, kw) => sum + keywordHits(text, kw), 0);
    if (score > bestScore) { best = tone; bestScore = score; }
  }
  return best;
}

export function inferArc(cue: NarrationCue): ArcPhase {
  if (cue.arc && cue.arc !== 'auto') return cue.arc;
  const total = cue.total ?? 0, index = cue.index ?? 0;
  if (total <= 1) return 'opening';
  const at = clamp(index / (total - 1), 0, 1);
  if (at < 0.15) return 'opening';
  if (at < 0.55) return 'rising';
  if (at < 0.75) return 'climax';
  if (at < 0.92) return 'falling';
  return 'resolution';
}

/* ------------------------------------------------------------------ */
/* Scoring                                                             */
/* ------------------------------------------------------------------ */

export interface ScoreBreakdown { subject: number; tone: number; arc: number; variety: number; total: number }
export interface TemplateScore {
  templateId: TemplateId;
  kind: TemplateKind;
  breakdown: ScoreBreakdown;
  matchedConcepts: Concept[];
  /** True when this was the immediately previous template. */
  repeatsPrevious: boolean;
}

const VARIETY_PENALTY = [26, 10, 4] as const; // previous, two ago, three ago

export function scoreTemplates(cue: NarrationCue): TemplateScore[] {
  const matches = matchConcepts(cue);
  const tone = inferTone(cue), arc = inferArc(cue);
  const recent = cue.recentTemplateIds ?? [];
  const scored = TEMPLATE_CATALOG.map((profile, order) => {
    let subject = 0;
    const matched: Concept[] = [];
    for (const m of matches) {
      const affinity = profile.concepts[m.concept] ?? 0;
      if (affinity > 0) { subject += affinity * Math.min(m.weight, 3); matched.push(m.concept); }
    }
    const toneScore = (profile.tones[tone] ?? 0) * 2;
    const arcScore = (profile.arcs[arc] ?? 0) * 1.5;
    const ago = recent.indexOf(profile.id);
    const variety = ago >= 0 && ago < VARIETY_PENALTY.length ? -VARIETY_PENALTY[ago] : 0;
    const total = subject + toneScore + arcScore + variety;
    return {
      order,
      score: {
        templateId: profile.id, kind: profile.kind,
        breakdown: { subject, tone: toneScore, arc: arcScore, variety, total },
        matchedConcepts: matched, repeatsPrevious: ago === 0,
      } satisfies TemplateScore,
    };
  });
  // Deterministic: score desc, catalogue order breaks ties.
  return scored.sort((a, b) => b.score.breakdown.total - a.score.breakdown.total || a.order - b.order)
    .map((s) => s.score);
}

export interface PartScore { kind: ScenePartKind; score: number; concepts: Concept[] }

export function scoreParts(cue: NarrationCue): PartScore[] {
  const matches = matchConcepts(cue);
  const tone = inferTone(cue);
  const totals = new Map<ScenePartKind, { score: number; concepts: Concept[] }>();
  const add = (kind: ScenePartKind, pts: number, concept?: Concept) => {
    const entry = totals.get(kind) ?? { score: 0, concepts: [] };
    entry.score += pts;
    if (concept && !entry.concepts.includes(concept)) entry.concepts.push(concept);
    totals.set(kind, entry);
  };
  for (const m of matches) {
    for (const [kind, affinity] of Object.entries(CONCEPT_PARTS[m.concept]) as [ScenePartKind, number][]) {
      add(kind, affinity * Math.min(m.weight, 3), m.concept);
    }
  }
  for (const [kind, pts] of Object.entries(TONE_PARTS[tone] ?? {}) as [ScenePartKind, number][]) add(kind, pts);
  return PARTS.map(({ kind }) => ({
    kind, score: totals.get(kind)?.score ?? 0, concepts: totals.get(kind)?.concepts ?? [],
  })).sort((a, b) => b.score - a.score || a.kind.localeCompare(b.kind));
}

/* ------------------------------------------------------------------ */
/* Composition plan                                                    */
/* ------------------------------------------------------------------ */

export interface PlannedPart extends ScenePart {
  layer: Layer;
  zIndex: number;
  zone: Zone;
  /** Relevance score that earned this part its place. */
  score: number;
}

export interface Bounds { left: number; top: number; right: number; bottom: number }

export function partBounds(part: Pick<ScenePart, 'kind' | 'x' | 'y' | 'size'>): Bounds {
  const f = FOOTPRINT[part.kind];
  return {
    left: part.x - f.halfW * part.size, right: part.x + f.halfW * part.size,
    top: part.y - f.halfH * part.size, bottom: part.y + f.halfH * part.size,
  };
}

const boundsClear = (b: Bounds, band: CaptionBand, subject: SubjectCentre): boolean => {
  if (b.left < 1 || b.right > 99 || b.top < 1) return false;
  // Whole part stays above the caption band.
  if (b.bottom > band.top - 0.5) return false;
  // Rectangle vs subject clear-circle.
  const nearX = clamp(subject.x, b.left, b.right), nearY = clamp(subject.y, b.top, b.bottom);
  return Math.hypot(subject.x - nearX, subject.y - nearY) >= subject.radius;
};

const zoneOf = (x: number, y: number): Zone => {
  const col = x < 38 ? 'left' : x > 62 ? 'right' : 'centre';
  if (y < 34) return `sky-${col}` as Zone;
  if (y < 62) return (col === 'centre' ? (x < 50 ? 'mid-left' : 'mid-right') : `mid-${col}`) as Zone;
  return `ground-${col}` as Zone;
};

/** Small deterministic hash so consecutive scenes can mirror their layout
 *  for variety without any randomness. */
function layoutVariant(cue: NarrationCue, templateId: TemplateId): number {
  const seed = `${templateId}|${cue.index ?? 0}|${normalize(cue.text ?? '')}`;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 2; // 0 = as authored, 1 = mirrored
}

function placePart(
  kind: ScenePartKind, size: number, mirror: boolean,
  band: CaptionBand, subject: SubjectCentre, placed: PlannedPart[],
): { x: number; y: number; size: number } {
  const pref = PREFERRED_SLOT[kind];
  const px = mirror ? 100 - pref.x : pref.x, py = pref.y;
  // Candidate grid ordered by distance to the preferred slot (stable order).
  const candidates: { x: number; y: number; d: number }[] = [];
  for (let x = 6; x <= 94; x += 4) for (let y = 6; y <= 94; y += 4) {
    candidates.push({ x, y, d: Math.hypot(x - px, (y - py) * 1.4) });
  }
  candidates.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
  const crowded = (x: number, y: number) =>
    placed.some((p) => p.layer === PART_LAYER[kind] && Math.hypot(p.x - x, p.y - y) < 13);
  // Shrink stepwise until a clear slot exists; the smallest size always
  // fits a corner above the caption band.
  for (let s = size; s >= 10; s = Math.floor(s * 0.85)) {
    for (const c of candidates) {
      if (crowded(c.x, c.y)) continue;
      if (boundsClear(partBounds({ kind, x: c.x, y: c.y, size: s }), band, subject)) {
        return { x: c.x, y: c.y, size: s };
      }
    }
    if (s <= 12) break;
  }
  // Last resort: smallest part in whichever top corner is farther from the subject.
  const x = subject.x <= 50 ? 90 : 10;
  return { x, y: 10, size: 10 };
}

/**
 * Bounded part composition for a template: its core recipe first, then the
 * highest-scoring subject parts that still fit the caps. Returned in layer
 * order (background, midground, foreground) ready for `drawSceneParts`.
 * For vector templates the parts are a sparse flat framing set around the
 * schematic, never a second scene.
 */
export function planComposition(
  templateId: TemplateId, cue: NarrationCue, options: SelectionOptions = {},
): PlannedPart[] {
  const profile = TEMPLATE_CATALOG.find((p) => p.id === templateId) ?? TEMPLATE_CATALOG[0];
  const band = options.captionBand ?? DEFAULT_CAPTION_BAND;
  const subject = options.subjectCentre ?? DEFAULT_SUBJECT_CENTRE;
  const cap = Math.round(clamp(options.maxParts ?? 8, MIN_PARTS, MAX_PARTS));
  const tone = inferTone(cue), arc = inferArc(cue);
  const partScores = new Map(scoreParts(cue).map((p) => [p.kind, p.score]));

  // Recipe seeds from the authored layout for scene templates.
  const chosen: ScenePartKind[] = [];
  const counts = new Map<ScenePartKind, number>();
  const take = (kind: ScenePartKind): boolean => {
    if (chosen.length >= cap) return false;
    if ((counts.get(kind) ?? 0) >= MAX_PER_KIND[kind]) return false;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    chosen.push(kind);
    return true;
  };
  const recipe = profile.kind === 'scene'
    ? defaultParts(templateId as SceneTemplateId).map((p) => p.kind)
    : [...profile.recipe];
  for (const kind of recipe) take(kind);
  // Fill remaining slots with subject-relevant parts the recipe lacks.
  for (const { kind, score } of scoreParts(cue)) {
    if (chosen.length >= cap) break;
    if (score >= 6) take(kind);
  }
  // Guarantee a readable minimum even for an unmatched cue.
  for (const kind of ['sun', 'cloud', 'tree'] as ScenePartKind[]) {
    if (chosen.length >= MIN_PARTS) break;
    take(kind);
  }

  const mirror = layoutVariant(cue, templateId) === 1;
  const tempo = tone === 'urgent' || tone === 'alarming' ? 1.25 : tone === 'calm' || tone === 'reflective' ? 0.8 : 1;
  const accentScale = arc === 'climax' ? 1.1 : arc === 'opening' ? 0.94 : 1;
  const placed: PlannedPart[] = [];
  // Place largest/most structural parts first so accents fit around them,
  // then emit in layer order.
  const placementOrder = [...chosen].sort(
    (a, b) => BASE_SIZE[b] - BASE_SIZE[a] || a.localeCompare(b));
  for (const kind of placementOrder) {
    const layer = PART_LAYER[kind];
    const wanted = clamp(
      Math.round(BASE_SIZE[kind] * LAYER_SCALE[layer] * accentScale), 12, kind === 'road' || kind === 'river' ? 84 : 60);
    const { x, y, size } = placePart(kind, wanted, mirror, band, subject, placed);
    placed.push({
      id: `${templateId}-part-${placed.length}-${kind}`,
      kind, x, y, size, rotation: 0,
      opacity: LAYER_OPACITY[layer],
      speed: clamp(BASE_SPEED[kind] * tempo, 0.4, 1.6),
      color: PARTS.find((p) => p.kind === kind)?.color ?? '#80d4c7',
      visible: true, layer, zIndex: 0, zone: zoneOf(x, y),
      score: partScores.get(kind) ?? 0,
    });
  }
  placed.sort((a, b) => LAYER_ORDER[a.layer] - LAYER_ORDER[b.layer] || b.size - a.size || a.id.localeCompare(b.id));
  placed.forEach((p, i) => { p.zIndex = i; p.id = `${templateId}-part-${i}-${p.kind}`; });
  return placed;
}

/* ------------------------------------------------------------------ */
/* Accent animation beats                                              */
/* ------------------------------------------------------------------ */

export type BeatKind = 'rise' | 'drift' | 'pulse' | 'sweep' | 'settle';
export interface AccentBeat {
  kind: BeatKind;
  /** Planned part the beat animates. */
  partId: string;
  partKind: ScenePartKind;
  startSec: number;
  durationSec: number;
  /** 0..1 */
  intensity: number;
  easing: 'ease-out' | 'ease-in-out' | 'linear';
}

const BEAT_FOR_PART: Partial<Record<ScenePartKind, BeatKind>> = {
  sun: 'rise', cloud: 'drift', smoke: 'rise', rain: 'sweep', truck: 'sweep',
  boat: 'drift', turbine: 'pulse', solar: 'pulse', river: 'sweep', tree: 'drift',
};

/** Four accent beats spread across the scene, aimed at the most relevant
 *  animated parts. Intensity follows tone/arc; beats never overlap the
 *  scene end. */
export function planAccentBeats(
  parts: readonly PlannedPart[], cue: NarrationCue,
): AccentBeat[] {
  const duration = clamp(cue.durationSec ?? 6, 2, 30);
  const tone = inferTone(cue), arc = inferArc(cue);
  const energy = clamp(
    0.45 + (arc === 'climax' ? 0.3 : arc === 'resolution' ? -0.15 : 0)
    + (tone === 'alarming' || tone === 'urgent' ? 0.2 : tone === 'calm' ? -0.15 : 0), 0.15, 1);
  const targets = [...parts]
    .filter((p) => BEAT_FOR_PART[p.kind])
    .sort((a, b) => b.score - a.score || b.zIndex - a.zIndex);
  if (!targets.length) return [];
  const fractions = [0.1, 0.36, 0.6, 0.84];
  const kinds: BeatKind[] = ['rise', 'drift', 'pulse', 'settle'];
  return fractions.map((fraction, i) => {
    const target = targets[i % targets.length];
    const startSec = Math.round(fraction * duration * 100) / 100;
    const beatDuration = Math.min(Math.round(duration * 0.16 * 100) / 100, duration - startSec);
    return {
      kind: i === fractions.length - 1 ? 'settle' : (BEAT_FOR_PART[target.kind] ?? kinds[i]),
      partId: target.id, partKind: target.kind,
      startSec, durationSec: Math.max(0.1, beatDuration),
      intensity: Math.round(clamp(energy * (i === 2 ? 1 : 0.75), 0.1, 1) * 100) / 100,
      easing: i === 0 ? 'ease-out' : i === fractions.length - 1 ? 'ease-in-out' : 'linear',
    } satisfies AccentBeat;
  });
}

/* ------------------------------------------------------------------ */
/* Selection                                                           */
/* ------------------------------------------------------------------ */

export interface TemplateSelection {
  templateId: TemplateId;
  kind: TemplateKind;
  tone: Tone;
  arc: ArcPhase;
  matchedConcepts: ConceptMatch[];
  /** Winner first; every catalogue template, scored. */
  ranked: TemplateScore[];
  composition: PlannedPart[];
  beats: AccentBeat[];
  /** Internal director diagnostics — never rendered into the artwork. */
  reasons: string[];
}

export function selectSceneTemplate(cue: NarrationCue, options: SelectionOptions = {}): TemplateSelection {
  const ranked = scoreTemplates(cue);
  const winner = (options.allowConsecutiveRepeat
    ? ranked[0]
    : ranked.find((s) => !s.repeatsPrevious) ?? ranked[0]);
  const tone = inferTone(cue), arc = inferArc(cue);
  const matchedConcepts = matchConcepts(cue);
  const composition = planComposition(winner.templateId, cue, options);
  const beats = planAccentBeats(composition, cue);
  const reasons = [
    matchedConcepts.length
      ? `subjects: ${matchedConcepts.map((m) => m.concept).join(', ')}`
      : 'no subject match; tone/arc decided',
    `tone ${tone}, arc ${arc}`,
    winner.repeatsPrevious
      ? 'previous template repeated (explicitly allowed)'
      : 'variety: differs from previous template',
    `${composition.length} flat parts, caption band and subject centre kept clear`,
  ];
  return {
    templateId: winner.templateId, kind: winner.kind, tone, arc,
    matchedConcepts, ranked, composition, beats, reasons,
  };
}

/** Select for a whole narration sequence, threading variety history so no
 *  template repeats back-to-back across the story. */
export function selectTemplateSequence(
  cues: readonly NarrationCue[], options: SelectionOptions = {},
): TemplateSelection[] {
  const recent: TemplateId[] = [];
  return cues.map((cue, i) => {
    const selection = selectSceneTemplate(
      { ...cue, index: cue.index ?? i, total: cue.total ?? cues.length, recentTemplateIds: [...recent] },
      options);
    recent.unshift(selection.templateId);
    return selection;
  });
}
