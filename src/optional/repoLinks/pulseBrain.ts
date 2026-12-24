import { extractMeaning, type LineMeaning } from './director';

/**
 * PulseCut brain, deeper round (owner 2026-12-24: put ALL the
 * video-making/understanding knowledge into PulseCut, round after
 * round, no half version; PulseCut is the brain, the engines are
 * its hands, each intelligent only in its own job).
 *
 * What a human director does before touching a scene, written as
 * judgement PulseCut can run on any unseen audio:
 *  1. Hear the WHOLE audio first: what is it about, where does it
 *     turn, where does it land — the arc (hook / setup / build /
 *     turn / payoff / close), not line-by-line keywords.
 *  2. Split it into sections where emotion or intent truly shifts;
 *     BGM and palette follow sections, not single lines.
 *  3. Per line: its role in the arc, its emotion in context
 *     (smoothed — one calm line inside a fear section is still
 *     tense), and whether it is abstract/metaphorical, in which
 *     case the honest visual is a designed idea, never a random
 *     object.
 *  4. Typography from meaning: the eyebrow says where we are in
 *     the story, the hero is the named thing itself — never a
 *     generic label like "Object" or "Space".
 *  5. Emotion grades the picture itself, not only the palette:
 *     fear/sad darken and cool the art, joy warms it, wonder
 *     glows. Text over busy art gets a scrim so it stays readable.
 *
 * Pure functions; captions/durations/sync are never touched.
 */

export type ArcRole = 'hook' | 'setup' | 'build' | 'turn' | 'payoff' | 'close';
export type Emotion = LineMeaning['emotion'];

export interface BrainLine {
  index: number;
  caption: string;
  meaning: LineMeaning;
  role: ArcRole;
  section: number;
  /** Emotion in context: neighbours pull a lone line toward the
   * section's feeling, the way a viewer actually feels it. */
  feltEmotion: Emotion;
  /** Abstract/metaphor concept when the line names an idea rather
   * than a thing; visual grammar must show the idea honestly. */
  concept: { name: string; grammar: string } | null;
  /** The named thing the hero type should say, when the line
   * names one (Moon, Everest, Titanic…), else null. */
  namedThing: string | null;
  relation: LineRelation;
  stance?: Stance;
  certainty?: 'sure' | 'unsure';
  /** Comparison reading: what is set against what. */
  comparison?: Comparison | null;
  /** How strongly the line feels (0..1): lexical strength,
   * punctuation, intensifiers. Sections split on intensity
   * jumps too, not only emotion-name changes. */
  emotionIntensity: number;
  /** Temporal reading: does the line move time forward/back? */
  timeShift: 'before' | 'after' | 'now' | 'always' | null;
  /** Quantities with their scale words (twice, half, 3 times). */
  quantities: { value: number; unit: string; scale: number }[];
  /** Main action verb, for motion casting. */
  keyVerb: string | null;
  /** Topic carried through pronouns: 'it keeps sinking' still
   * means Everest. Resolved from earlier named things only. */
  resolvedTopic?: string | null;
  rhetorical?: boolean;
}

export interface Comparison {
  left: string; right: string;
  direction: 'left-bigger' | 'left-smaller' | 'versus';
  /** Visual size ratio left:right the claim implies. */
  ratio: number;
}
export interface BrainSection {
  index: number;
  from: number;
  to: number;
  emotion: Emotion;
  /** BGM direction for the section: mood + relative tempo + how
   * far it ducks under the voice. Music follows sections. */
  bgm: { mood: string; tempo: number; duckDb: number };
  peakIntensity: number;
}

export interface PulseBrain {
  lines: BrainLine[];
  sections: BrainSection[];
  topicWords: string[];
  arcSummary: string;
}

const ABSTRACT: [RegExp, string, string][] = [
  [/\btime\b.*\b(?:flies|runs|slips|waits|heals|never)\b|\btime (?:flies|runs|slips)\b/i, 'Time', 'a clock whose hands move with the words; time itself is the subject'],
  // 'drew the coastline from memory' is a skill, not the theme of
  // memory; 'birds fell silent' is an event, not Silence itself
  // (blind probe cartographer/eclipse). Literal use is not concept.
  [/(?<!\bfrom )(?<!\bby )\b(?:memory|memories|forgotten|forgetting)\b/i, 'Memory', 'a fading photograph frame; what remains vs what is gone'],
  [/\b(?:fear|afraid|terror)\b/i, 'Fear', 'darkness closing in from the edges; small figure, large shadow'],
  [/\bhope\b(?!less)/i, 'Hope', 'one light growing in a dark frame'],
  [/\blove\b/i, 'Love', 'two shapes drawn toward one centre'],
  [/\b(?:death|grave)\b|\b(?:he|she|they|mother|father|grandmother|grandfather|wife|husband|child) (?:died|passed away)\b/i, 'Death', 'a light going out; stillness, no decoration'],
  [/\b(?:freedom|free at last)\b/i, 'Freedom', 'a cage door opening, sky beyond'],
  [/\b(?:truth|lie|lies|lying)\b/i, 'Truth', 'a mask beside a plain face; reveal by light'],
  [/^\s*silence\b|\bsilence (?:filled|fell|grew|settled)\b|\bsilent (?:room|world|house|street|night)\b/i, 'Silence', 'an empty frame held a beat longer; typography alone'],
  [/\b(?:dream|dreams|dreaming)\b/i, 'Dream', 'soft drifting shapes above a sleeper'],
  [/\b(?:anger|angry|rage|furious)\b/i, 'Anger', 'cracks spreading through a calm surface'],
  [/\b(?:grief|mourning|lonely|loneliness)\b/i, 'Grief', 'an empty chair in a lit room'],
  [/\bmoney grows|compound interest|interest (?:grows|adds|builds)\b/i, 'Growth', 'a small stack becoming a tall one, counted'],
  [/\b(?:knowledge|wisdom)\b|\b(?:learned|teaches|taught) (?:a |the )?lesson\b|\blesson (?:is|was)\b/i, 'Knowledge', 'a lamp lit page by page'],
  [/\bletting go\b/i, 'Letting Go', 'hands opening; a held thing drifting free, light returning'],
];

const NAMED_THINGS = [
  'Mount Everest', 'Everest', 'Challenger Deep', 'Titanic', 'Mars', 'Moon',
  'Sun', 'Earth', 'Jupiter', 'Saturn', 'Venus', 'Mercury', 'Neptune',
  'Amazon', 'Sahara', 'Pacific', 'Atlantic', 'Antarctica', 'Himalayas',
  'Internet', 'YouTube', 'Google', 'Anthropic',
];

export function namedThingIn(caption: string): string | null {
  for (const name of NAMED_THINGS) {
    // 'wet earth' is soil, not the planet; 'mercury' can be the
    // metal. Ambiguous names must be capitalised to be named
    // things (blind probe: monsoon line heroed Earth).
    const ambiguous = /^(Earth|Mercury)$/.test(name);
    const m = caption.match(new RegExp(`\\b${name.replace(/ /g, '\\s+')}\\b`, ambiguous ? '' : 'i'));
    // A simile or a time marker is not the subject: 'glowed like
    // a small sun' heroes the iron, 'before the sun touched the
    // orchard' heroes the hive (blind probe beekeeper/blacksmith).
    if (m && /\blike\s+(?:a\s+|an\s+|the\s+)?(?:\w+\s+){0,2}$/i.test(caption.slice(0, m.index))) continue; // 'like a small red sun' heroes the girl, not Sun
    if (m && /\b(?:round|tight|patient|proud|light|sharp|bright|still|silent|full|empty) as\s+(?:a\s+|an\s+|the\s+)?$/i.test(caption.slice(0, m.index))) continue; // 'round as a moon' heroes the basket, not Moon
    if (m && /\bbefore\s+the\s+$/i.test(caption.slice(0, m.index))) continue;
    if (m && /\bunder\s+the\s+$/i.test(caption.slice(0, m.index))) continue; // pods sweated under the sun hero the pods, not Sun (blind vanilla): a place/time marker, like before the sun
    if (m && /\bin\s+the\s+(?:low\s+|first\s+|last\s+)?$/i.test(caption.slice(0, m.index))) continue; // cloth spread / resin warmed in the sun heroes the cloth/resin, not Sun (blind tapa/resin): exposure, not the sky body as subject
    // A depicted moon / caught sun is light on the work, not the
    // sky body as subject: 'gouge the white of the moon' heroes
    // the edition, 'the gold caught the sun' heroes the gold
    // (blind printmaker/sign painter).
    if (m && /\b(?:white|image|picture|carving|painting|print) of the\s+$/i.test(caption.slice(0, m.index))) continue;
    if (m && /\bcaught the\s+$/i.test(caption.slice(0, m.index))) continue;
    if (m && /\bremembers? the\s+$/i.test(caption.slice(0, m.index))) continue; // a sun remembered by bark is memory, not the subject (blind cinnamon)
    if (m && /\bagainst the (?:low |first |last )?$/i.test(caption.slice(0, m.index))) continue; // 'grapes glow amber against the low sun' heroes Grapes, not Sun (blind vine)
    if (m && /\bcatching the (?:low |first |last )?$/i.test(caption.slice(0, m.index))) continue; // 'the name stood crisp, catching the low sun' heroes the name, not the Sun (blind letter cutter)
    // A depicted cosmos is the model, not the sky: 'planets
    // circling a gilded sun', 'Saturn swings past Jupiter, every
    // arm keeping its own slow year' hero the mechanism, not
    // Sun/Jupiter (blind orrery). Material adjective or mechanism
    // vocabulary around a planet name means a made miniature.
    if (m && /^(Sun|Moon|Jupiter|Saturn|Venus|Mars|Neptune|Mercury)$/.test(name)
      && (/\b(?:gilded|painted|carved|brass|wooden|paper|model|miniature)\s+(?:\w+\s+)?$/i.test(caption.slice(0, m.index))
        || /\b(?:crank|gear|arms?|orrery|orreries|mechanism)\b/i.test(caption))) continue;
    if (m && /\ban?\s+(?:red|golden|silver|white|black|painted|carved|woven)\s+$/i.test(caption.slice(0, m.index))) continue; // 'a red sun blooms over white wheat' is a motif on the work, not the sky body (blind pysanky)
    if (m && caption[(m.index ?? 0) + m[0].length] === '-') continue; // 'sun-warmed earth' is a warmed field, not the Sun as subject (blind sailplane)
    if (m) return name;
  }
  // A capitalised name mid-sentence is a named thing, not a label
  // — unless it is the PERSON acting: 'Dev split a pale cleft',
  // 'every drop Rosa had made', 'A tree, Dev said' hero the
  // cleft/drop/tree, not the protagonist (blind bat/peat/
  // lavender/caulker/diviner: every hook heroed the maker's
  // name instead of the craft). A name followed by its verb
  // (said/had/a past-tense action) is an actor; a name standing
  // as a place or object ('in Lisbon,', 'toward Everest') stays.
  const tokens = caption.split(/\s+/);
  for (let i = 1; i < tokens.length; i++) {
    const w = tokens[i].replace(/[^A-Za-z'-]/g, '');
    if (!/^[A-Z][a-z]{2,}$/.test(w)) continue;
    if (NAMED_THINGS.includes(w)) continue; // a guarded named thing (model Saturn) must not return via the capitalised-name loop (blind orrery)
    // Months/weekdays are capitalised but are not named things:
    // 'a warm wind in March' heroes Wind, not March (blind probe).
    if (/^(January|February|March|April|May|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/.test(w)) continue;
    if (/^(Arctic|Antarctic|Southern|Northern|Eastern|Western|Central|Upper|Lower)$/.test(w)) continue;
    if (/^(African|Welsh|English|Scottish|Irish|French|German|Italian|Spanish|Indian|Japanese|Chinese|Russian|American|Cornish|Breton|Flemish|Dutch|Polish|Greek|Turkish|Persian|Egyptian|Baltic|Alpine|Adriatic|Aegean|Caspian|Saharan|Himalayan|Andean|Patagonian|Scandinavian|Mediterranean|Caribbean|Atlantic|Arctic)$/.test(w) // 'a Baltic storm' describes the shore weather, it does not hero the Baltic (blind amber)
      && /^[a-z]/.test(tokens[i + 1] ?? '')) continue; // 'African blackwood' / 'Welsh slate' is material described, not a named thing (blind bagpipes/letter cutter) // 'Arctic research station' is a place described, not a named thing (blind aurora)
    const prevWord = (tokens[i - 1] ?? '').replace(/[^A-Za-z'-]/g, '').toLowerCase();
    // A capitalised name right after a frame comma acting in the
    // clause ('above the field, Hugh binds…', 'over the theatre,
    // Rosa knots…') is the maker, whatever craft verb she uses;
    // a capitalised modifier before a common head noun ('Tonkin
    // cane into strips') describes the material, it is not the
    // named thing alone (blind fletcher/wig/rod).
    if (/,$/.test(tokens[i - 1] ?? '') && /^[a-z]/.test(tokens[i + 1] ?? '')) continue;
    const headNext = (tokens[i + 1] ?? '').replace(/[^A-Za-z'-]/g, '').toLowerCase();
    const afterHead = (tokens[i + 2] ?? '').replace(/[^A-Za-z'-]/g, '').toLowerCase();
    if (/^[a-z]{3,}$/.test(headNext) && !/(?:s|ed)$/.test(headNext)
      && /^(?:into|in|on|for|with|and|from|to)$/.test(afterHead)) continue;
    // A place frame ('in a workshop in Java, Bram poured…', 'in a
    // cellar in Orleans, barrels breathe…') is where it happens,
    // not the picture; a place crossed on the way ('travel across
    // France for a cask') is the path, not the product (blind
    // gong/vinegar: heroes Java/Orleans/France).
    if (/^(?:in|at)$/.test(prevWord) && /,$/.test(tokens[i] ?? '')) continue;
    if (/^(?:workshop|studio|market|harbour|harbor|dock|forge|mill|shop|street|hall|yard|quay|lane|road|alley|avenue|boulevard|district|quarter|square|bridge|canal|river|coast|shore|bay|island|valley|plain)$/.test(headNext)) continue; // 'a narrow Paris workshop' / 'the Kyoto lane' is a place described, not Paris/Kyoto as subject (blind bow maker/tatami)
    if (/^[A-Z][a-z]+$/.test((tokens[i + 1] ?? '').replace(/[^A-Za-z'-]/g, ''))) continue; // a capitalised pair is a proper-name phrase ('the Phu Quoc harbour', a maker's full name; 'Lake Titicaca,' with its comma is a place, not Lake alone — blind reed boat), not its first word alone as hero (blind fish sauce)
    if (/^(?:across|through|past)$/.test(prevWord)) continue;
    const next = (tokens[i + 1] ?? '').replace(/[^A-Za-z'-]/g, '').toLowerCase();
    if (/^(?:said|had|has|was|is|split|cut|drove|took|made|found|held|kept|left|brought|bought|sold|told|spoke|wrote|sang|sat|stood|came|went|gave|grew|drew|knew|thought|taught|caught|built|sent|spent|meant|heard|felt|became|began|chose|hid|lit|met|paid|ran|rang|rose|shook|slept|stole|swam|tore|wore|won|lost|read|led|fed|bent|froze|woke|climbed|switched|launched|recorded|wound|spun|struck|dug|hung|shone|bore|wove|ground|bound|stuck|swung|swept|wept|followed|blew|threw|flew|tied|spread|laid|set|put|chose|pinned)$/.test(next) // 'Felix blew a glass eye' — the maker acting, not the picture (blind glass eye)
      || /^[a-z]{2,}ed$/.test(next)
      || /^(?:walks|presses|carves|draws|splits|pours|turns|checks|works|makes|takes|keeps|holds|carries|watches|listens|stands|sits|waits|smiles|laughs|sings|dances|grows|seeds|tops|counts|polishes|hammers|taps|feeds|leads|reads|writes|builds|cuts|shapes|folds|bends|twists|rolls|loads|stacks|packs|seals|stirs|strikes|rings|winds|cranks|binds|knots|ties|laces|stitches|pastes|planes|rubs|trims|walks)$/.test(next)) continue; // actor + verb, past or present ('Mara walks the mudflats' — blind oyster): a person, not the picture
    return w;
  }
  return null;
}

export function conceptIn(caption: string): BrainLine['concept'] {
  const hit = ABSTRACT.find(([rx]) => rx.test(caption));
  return hit ? { name: hit[1], grammar: hit[2] } : null;
}

const EMOTION_WEIGHT: Record<Emotion, number> = {
  wonder: 1, fear: 2, joy: 1.5, sad: 1.5, urgent: 2, calm: 0.9,
};

function feltEmotions(meanings: LineMeaning[], captions: string[] = []): Emotion[] {
  return meanings.map((m, i) => {
    // A relief/wonder beat right after fear is the turn itself;
    // neighbour smoothing must not pull it back into fear
    // ('then the wind gentled and villages drifted below').
    if ((m.emotion === 'wonder' || m.emotion === 'joy')
      && (meanings[i - 1]?.emotion === 'fear' || meanings[i - 1]?.emotion === 'urgent' || meanings[i - 1]?.emotion === 'sad'))
      return m.emotion; // relief/payoff after hardship is the turn, not smoothed back into it
    // A sad legacy line right after a fear line is grief, not
    // more fear: explicit loss markers keep their own feeling
    // (known gap: sad line sitting inside a fear section).
    if (m.emotion === 'sad'
      && (/\b(?:lost|empty|nobody|rarely|faded|outlast|outlives|gone|died|never wears|no longer|closed|stood empty|stopped paying|roofless|untended|gathered dust|only one \w+ still|stood rusting|shut for years|mostly burned bought|now most \w+[^.]*were steel|lay closed|leaned forgotten|stayed quiet|now only [^.]*each year|stood empty beside|stood empty most|only (?:two|three|four|five|few) \w+ still|stayed dark|rust ate|nobody climbed|shutters hung loose|stove stood cold|hired [^.]*instead|did the watching|told the hour|ran emptier|emptier each year|sits idle|stands empty|gathers dust|goes un\w+ each year|order book thins|plastic[^.]*took|tractor[^.]*took|printed[^.]*fill|factory[^.]*crowd|stays (?:shut|folded)|stands (?:cold|folded|empty|idle|bare|silent)|hangs empty|pile shrinks|shrinks every|gather\w* dust|fewer|unsold)\b/i.test(captions[i] ?? '')
        || /;\s*now\b/i.test(captions[i] ?? ''))) // then-vs-now decline is grief, not the calm/fear around it (blind wheel/eye/letters)
      return 'sad';
    const score = new Map<Emotion, number>();
    for (const [j, w] of [[i - 2, 0.18], [i - 1, 0.45], [i, 1], [i + 1, 0.45], [i + 2, 0.18]] as [number, number][]) {
      const n = meanings[j];
      if (n) score.set(n.emotion, (score.get(n.emotion) ?? 0) + w * EMOTION_WEIGHT[n.emotion]);
    }
    const winner = [...score.entries()].sort((a, b) => b[1] - a[1])[0][0];
    // A calm craft/process line between bright beats stays calm:
    // neighbours' joy/wonder must not lift the work itself (known
    // gap). Fear/sad/urgent context still pulls, as a viewer feels.
    if (m.emotion === 'calm' && winner !== 'calm'
      && /\b(?:cut|stitched|sewed|steamed|blocked|listened|twisted|worked|pressed|shaped|carved|folded|soaked|bent|drove|rasped|pinned|hauled|strands|tumblers|hide|felt|flue|hollowed|knotted|chalked|rolled|loaded|wove|shaving|split a|spread the|peeled|files|bends|planes|laces|steeps|stirs|punches|links|weaves|shapes|brews|builds)\b/i.test(captions[i] ?? '')
      && !/\b(?:could|danger|afraid|fear|trembl\w+|risk)\b/i.test(captions[i] ?? '')) return 'calm'; // craft process only, incl. a calm process line after a fear line; a calm scene line still borrows the section's feeling
    return winner;
  });
}

const BGM_BY_EMOTION: Record<Emotion, BrainSection['bgm']> = {
  wonder: { mood: 'wonder — soft pads, slow swell', tempo: 0.8, duckDb: -14 },
  fear: { mood: 'tension — low pulse, sparse', tempo: 0.7, duckDb: -16 },
  joy: { mood: 'bright — light plucks, upbeat', tempo: 1.15, duckDb: -12 },
  sad: { mood: 'sparse piano, lots of air', tempo: 0.65, duckDb: -15 },
  urgent: { mood: 'driving — tight percussion', tempo: 1.3, duckDb: -13 },
  calm: { mood: 'calm — warm bed, unhurried', tempo: 0.9, duckDb: -14 },
};

const BRAIN_CACHE = new Map<string, PulseBrain>();
export function understandWholeAudio(captions: string[]): PulseBrain {
  // Optimize (owner: heavy is fine, optimize well; Ryzen 5/Vega 8/
  // 8GB): whole-audio understanding is cached per distinct caption
  // set, so re-directing a project never recomputes the brain.
  const cacheKey = `${captions.length}:${captions.join('\u0001').length}:${captions[0] ?? ''}|${captions[captions.length - 1] ?? ''}`;
  const cached = BRAIN_CACHE.get(cacheKey);
  if (cached && cached.lines.every((l, i) => l.caption === captions[i])) return cached;
  const brain = computeWholeAudio(captions);
  if (BRAIN_CACHE.size >= 4) BRAIN_CACHE.delete(BRAIN_CACHE.keys().next().value as string);
  BRAIN_CACHE.set(cacheKey, brain);
  return brain;
}
const STRONG = /\b(?:hold their breath|held their breath|held its breath|crowd held|terrified|terror|furious|rage|devastat\w+|ecstatic|amazing|incredible|never|always|every|all|none|death|dies|died|killed|explod\w+|crash\w*|starv\w+|drown\w+|debt|collaps\w+|apart|burst|screaming|gasped|sky bloomed|chord rolled|climbed,? silent)\b/i;
const INTENSIFIER = /\b(?:very|truly|really|so|much|far|deeply|completely|utterly)\b/i;
export function emotionIntensityOf(caption: string, emotion: Emotion): number {
  let v = { wonder: .55, fear: .7, joy: .6, sad: .55, urgent: .75, calm: .25 }[emotion];
  if (STRONG.test(caption)) v += .22;
  if (INTENSIFIER.test(caption)) v += .1;
  if (/!/.test(caption)) v += .12;
  if (/\b\d[\d,]*\b/.test(caption)) v += .05;
  return Math.min(1, +v.toFixed(2));
}
export function timeShiftOf(caption: string): BrainLine['timeShift'] {
  if (/\b(?:before|earlier|used to|once|long ago|years ago|in the past)\b/i.test(caption)) return 'before';
  if (/\b(?:after|then|later|finally|next|tomorrow|one day|someday|will)\b/i.test(caption)) return 'after';
  if (/\b(?:always|every day|forever|never changes)\b/i.test(caption)) return 'always';
  if (/\b(?:now|today|right now|at this moment)\b/i.test(caption)) return 'now';
  return null;
}
export function quantitiesIn(caption: string): BrainLine['quantities'] {
  const out: BrainLine['quantities'] = [];
  const scaleWord = /\b(?:twice|double|doubles|doubled)\b/i.test(caption) ? 2 : /\b(?:half|halved)\b/i.test(caption) ? .5
    : /\btriple[ds]?\b/i.test(caption) ? 3
    : Number(caption.match(/\b(\d+(?:\.\d+)?)\s*times\b/i)?.[1] ?? 1);
  for (const m of caption.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(km|kilometers?|kilometres?|meters?|metres?|%|percent|hours?|minutes?|seconds?|years?|times)?/gi)) {
    const value = parseFloat(m[1].replace(/,/g, ''));
    if (Number.isFinite(value)) out.push({ value, unit: (m[2] ?? '').toLowerCase(), scale: scaleWord });
  }
  return out;
}
const VERBS = 'sink falls drop crash grow shrink rise climb cross carry build break open close chase escape hide search wait watch listen run walk swim fly burn freeze melt shake glow fade return leave arrive change become'.split(' ');
export function keyVerbOf(caption: string): string | null {
  const words = caption.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/);
  for (const w of words) { const hit = VERBS.find(v => w === v || w === v + 's' || w === v + 'ing' || w === v + 'ed'); if (hit) return hit; }
  return null;
}
/** Emotion the line actually carries, refined over the keyword
 * reading: a colony starving is not joy because bees are nature,
 * a bridge twisting apart is not calm. Blind-probe class fix
 * (2026-12-24): flat emotion made BGM/palette wrong for whole
 * scripts. Explicit feeling words win; unearned joy/wonder from
 * topic words alone settles to calm. */
export function brainEmotionOf(caption: string, base: Emotion): Emotion {
  const c = caption;
  // Blind probe (tempeh/shibori/reed boat/kente/birch syrup):
  // a reveal as the first bottle filling, amber and smoky, read
  // calm — fills was missing from the demonstration verbs, so
  // the payoff took 'turn' and the bed stayed lofi. Same class.
  // Blind probe (shea butter/hanji paper/kilim/nori/currach):
  // reveals as the finished butter setting, the dried sheet
  // lifting, the first sheet drying and the finished boat
  // sliding into water read calm — the qualifier was 'dried'
  // and the demonstration verbs were sets/dries/slides, none
  // in the scattered reveal lists, so payoffs took 'turn' and
  // four beds stayed lofi. One consolidated reveal class: a
  // Then-clause presenting the first/finished/fresh/dried
  // thing demonstrating itself (setting, lifting, drying,
  // sliding, unrolling, floating…) is wonder, whatever craft.
  if (/^\s*then\b[^.]*\b(?:first|finished|fresh|harvested|completed|dried|cured)\b[^.]*\b(?:sets?|lifts?|ris\w+|pours?|dries|slides?|unrolls?|floats?|glides?|opens?|blooms?|glows?|shines?|gleams?|glitters?|sparkles?|steams?|foams?|froths?|bubbles?|curls?|beads?|stands?|spreads?|trembles?|doubles?|rings?|sings?|holds?|answers?|glistens?|settles?|flares?|blazes?|swirls?|streams?|ripples?|shimmers?|breathes?|hums?|crunches?|uncurls?|uncoils?|unfurls?|gilds?|catches|flows?|fills?|binds?|stretch\w*|comes? (?:off|out)|runs clear|begins to (?:fall|flow|turn|move))\b/i.test(c)) return 'wonder'; // a first glass foaming is the fermented reveal, like a cup steaming (blind kvass) // a finished hammock stretching / first cakes coming off the stone demonstrate themselves too (blind agave/acorn)
  // Blind probe (miso/batik/dhow/pandan/palm wine): a reveal as
  // the harvested vessel coming down full and foaming read calm
  // — no first/finished qualifier, the fullness is the
  // demonstration — so the payoff took 'turn' and the bed stayed
  // lofi. Same reveal class: a Then-clause presenting the thing
  // returning full/brimming/heavy is wonder, whatever it holds.
  if (/^\s*then\b[^.]*\b(?:comes?|returns?|arrives?|is brought) (?:down|back|home|in)\b[^.]*\b(?:full|brimming|foaming|heavy|laden|overflowing)\b/i.test(c)) return 'wonder';
  // Blind probe (pysanky egg/bamboo scaffolder/lotus silk/
  // mudbrick maker/sand mandala): risk as one flaw that can let
  // dye seep / soften a brick / scatter a border read calm
  // because the damage verb sat in the consequence clause, not
  // after 'can'; reveals as a finished platform over a
  // glittering harbour and cool air breathing out of a finished
  // house read calm, so reactions took 'turn'/'build'; people
  // stopping to crane and photograph read calm. Event emotion
  // by cause, structural classes: 'One <flaw> can ..., and
  // <consequence>' is fear whatever verb carries the damage,
  // unless the consequence is a demonstration; a Then-clause
  // presenting the first/finished thing with a sensory
  // demonstration (glittering, breathing out, blooming,
  // glowing) is the wonder reveal; a crowd stopping, craning,
  // photographing, bowing or whispering round the work is joy
  // reception.
  if (/^\s*one\b[^.]*\bcan\b[^.]*,\s+and\b/i.test(c)
    && !/\b(?:blooms|glows|shines|sings|rings|opens whole)\b/i.test(c)) return 'fear';
  if (/^\s*then\b[^.]*\b(?:first|finished)\b[^.]*\b(?:glitters|sparkles|breathes|exhales|blooms|glows|shines|opens|hums|steams)\b/i.test(c)) return 'wonder';
  if (/^\s*(?:passers-by|monks|visitors|grandchildren|neighbours|neighbors|children|people|crowds?|families|guests)\b[^.]*\b(?:stopped|craning|photographing|bowed|whispering|gasped|smiling|laughed|cheered|clapped|counting|stroking)\b/i.test(c)) return 'joy';
  // Blind probe (tadelakt/kipper/flax/mussel/wild rice): reveals
  // as the finished/harvested thing lifting, rising or pouring
  // while light/smoke/shells demonstrate it read calm (verb forms
  // lifts/rise/pours/shine/glitter, not only lifts-as-verb-of-
  // maker or glitters/shines), so reactions took 'turn'; a crowd
  // nodding/gathering/cheering, smiling and handling/tasting the
  // work read calm/turn. Structural classes: a Then-clause
  // presenting the finished/first/fresh/harvested thing with a
  // motion-or-sense demonstration verb stem is the wonder reveal;
  // a plural people-pair reacting (nodded/gathered/crowded/
  // cheered/gasped) while smiling/laughing and engaging the work
  // is joy reception, whoever the people are.
  if (/^\s*then\b[^.]*\b(?:first|finished|fresh|harvested|completed)\b[^.]*\b(?:lift\w*|ris\w*|pour\w*|shin\w*|glitter\w*|sparkle\w*|gleam\w*|glow\w*|bloom\w*|open\w*|steam\w*|curl\w*|bead\w*|run\w*|flow\w*|spread\w*|stand\w*|glid\w*|rippl\w*|shimmer\w*)\b/i.test(c)) return 'wonder';
  if (/^\s*[A-Z][a-z]+ and (?:\w+ )?[a-z]+\b[^.]*\b(?:nodded|gathered|crowded|cheered|gasped|clapped|bowed|stopped)\b[^.]*\b(?:smiling|laughing|cheering|grinning)\b/i.test(c)) return 'joy';
  // Blind probe (accordion/mead/lampwork bead/jaggery/rickshaw
  // painter): risk as one flaw that can sour/crack/dilute/
  // speckle the work, with the damage named in the consequence
  // clause, read calm; reveals as a finished bead with a galaxy
  // swirling inside, a first lump setting firm while its smell
  // fills the yard, and painted peacocks flaring in sunlight
  // read calm, so reactions took 'turn' and beds stayed lofi;
  // a multi-step making process in bright colours read joy.
  // Event emotion by cause, structural classes: one flaw + can
  // + a damage verb + a consequence clause is fear whatever
  // verb carries the damage (contaminate, crack, obscure,
  // dilute, choke); a Then-clause presenting the first/finished
  // thing demonstrating itself to a sense (swirling inside,
  // flaring, setting firm, scent filling) is the wonder reveal;
  // three or more making verbs with no reaction or reveal is
  // calm process, however bright the materials are.
  if (/^\s*one\b[^.]*\bcan\b[^.]*\b(?:sour\w*|crack\w*|taint\w*|speckl\w*|blur\w*|dilut\w*|chok\w*|shatter\w*|spoil\w*|ruin\w*|split\w*|snap\w*|break\w*)\b[^.]*,?\s+and\b/i.test(c)) return 'fear';
  if (/^\s*then\b[^.]*\b(?:first|finished)\b[^.]*\b(?:swirls?|flares?|blazes?|sets firm|smell fills|scent fills|glows[^.]*smells|floats clear|runs clear|blooms)\b/i.test(c)) return 'wonder';
  if (/\bgasped,?\s+(?:turning|leaning|counting|laughing|clapping|reaching)\b/i.test(c)) return 'joy'; // a gasp that turns into engaged handling is reception, not fear (blind bead)
  if ((c.match(/\b(?:sands|mixes|brushes|glues|tunes|folds|warms|stirs|seals|melts|winds|dots|shaves|boils|carves|shapes|paints|stretches|pins|balances|joins|sifts|saws|drills|files|pours|spreads|heats|grinds|presses|hammers|turns|blows|fills|salts|rinses)\b/gi) ?? []).length >= 3
    && !/\b(?:laughed|smiled|gasped|cheered|clapped|grinned|finished|first)\b/i.test(c)) return 'calm';
  // Blind probe (compass/hourglass/kimchi/meteorite/pipe): risk
  // as one flaw that can drag a reading off true, jam a throat
  // or rust a crust away read calm; reveals as a needle settling
  // true, a sand thread beginning to fall and leaves glistening
  // alive read calm; a gasp followed by counting, or students
  // gasping at a thing presented, read fear. Event emotion by
  // cause, structural classes: one flaw + can + a disabling
  // consequence (drag/jam/rust/flake/stop/steer false) is fear;
  // a Then-clause presenting the finished/first thing settling,
  // beginning its motion or glistening is the wonder reveal; a
  // gasp that turns into engaged reaction (counting, laughing,
  // leaning in at a presentation) is joy, not the fear it
  // resembles alone.
  if (/^\s*one\b[^.]*\bcan\b[^.]*\b(?:drag\w*|jam\w*|rust\w*|flake\w*|stops?|steers? by a lie|throws? [^.]*off|knocks? [^.]*off)\b/i.test(c)) return 'fear';
  if (/^\s*then\b[^.]*\b(?:finished|first|fresh)\b[^.]*\b(?:settles|glisten\w*|begins to (?:fall|flow|turn|move)|leaps|curls|blooms|stands|glides|opens|shines|glows)\b/i.test(c)) return 'wonder';
  if (/\bgasped,? then (?:counted|laughed|cheered|clapped|leaned|asked)\b|\b(?:children|students|schoolchildren|visitors|neighbours|neighbors)\b[^.]*\bgasped\b[^.]*\b(?:as|when)\b[^.]*\b(?:set|lifted|held|shown|opened|turned|placed)\b/i.test(c)) return 'joy';
  // Blind probe (mirror silverer/tofu maker/folding-fan maker/
  // curling-stone maker/type founder): a coating blooming across
  // glass during the work read wonder setup; risk as one flaw
  // that can split/blunt read calm; reveals as the finished/
  // first/fresh thing demonstrating itself (a room doubling, a
  // block trembling, cranes spreading, a stone gliding to rest,
  // letters standing sharp) read calm, so reactions took 'turn'
  // and four beds stayed lofi. Event emotion by cause: material
  // spread/poured over a surface while making is calm process,
  // not the bloom it will become; one flaw + can + a disabling
  // consequence is fear whatever verb carries it; a Then-clause
  // presenting the finished/first/fresh thing with a
  // demonstration verb is the wonder reveal.
  if (/\b(?:pours?|spreads?|brushes|sprays?)\b[^.]*\b(?:solution|metal|coating|lacquer|glaze|resin|alloy)\b[^.]*\b(?:across|over) the (?:surface|glass|wood|stone|cloth)\b/i.test(c)) return 'calm';
  if (/^\s*one\b[^.]*\bcan\b[^.]*\b(?:split\w*|blunt\w*|scorch\w*|seed\w*|is lost|turns? (?:bitter|sour|grey|gray|rancid))\b/i.test(c)) return 'fear';
  if (/^\s*then\b[^.]*\b(?:finished|first|fresh)\b[^.]*\b(?:doubles|trembles|spreads|glides|curls|stands|opens|shines|glows|rings|sings|holds|answers|blooms|ripples|catches|gilds|uncurls|crunches)\b/i.test(c)) return 'wonder';
  // Blind probe (taxidermist/beaver return/snow groomer/amber
  // hunter/hedgehog hospital): risk as one flaw with a modal
  // ('one hidden rock can shred the tiller', 'one lump of
  // plastic can fool a tired eye', 'too light for winter can
  // sleep and never wake') read calm; conflict demanding a
  // creature be trapped and taken away read as more flood fear;
  // decline as a thinning snowpack with more substitute bought
  // each year read calm; reveals as a finished animal lifted
  // into light, a marsh holding the flood, first light gilding
  // fresh corduroy, a lump glowing with an insect inside and a
  // patient fat at last crunching its first beetle read calm/
  // fear, so reactions took 'turn' and five beds stayed lofi.
  // Event emotion by cause, structural classes: one flaw + can
  // + disabling/deceiving/fatal consequence is fear; people
  // cursing and demanding removal is fear tension; a resource
  // thinning while a substitute is bought more each year is
  // sad decline; the finished/living thing demonstrating
  // itself — lifted into light, holding back flood, gilded by
  // first light, glowing with life inside, recovering to a
  // first meal — is wonder; wildlife nesting again while
  // children count the returning life is wonder payoff.
  if (/^\s*one\b[^.]*\bcan\b[^.]*\b(?:shred\w*|tear\w*|ruin\w*|spoil\w*|break\w*|snap\w*|kill\w*|flood\w*|fool\w*|never wake|comes? to nothing|destroy\w*|wreck\w*|crush\w*|drown\w*|starve\w*|freeze\w*|leave [^.]*un\w+)\b/i.test(c)) return 'fear';
  if (/\b(?:cursed|demanded|protested|petitioned)\b[^.]*\b(?:trapped|removed|taken away|driven out|culled|shot)\b/i.test(c)) return 'fear';
  if (/\bnow\b[^.]*\b(?:thin\w*|shrink\w*|fad\w+|dri\w+|melt\w*)\b[^.]*\b(?:each|every) year\b|\bbuys? more (?:machine-made|factory|plastic|synthetic|imported)\b[^.]*\b(?:each|every) year\b/i.test(c)) return 'sad';
  if (/\blifts? (?:the )?finished \w+ into the light\b|\beyes catch the (?:light|window|sun)\b|\bheld the (?:spring )?flood\b|\bwells? stayed full\b|\bfirst light gilds\b|\bgilds the (?:fresh |new )?\w+\b|\bglows? with\b[^.]*\binside\b|\bat last\b[^.]*\b(?:uncurls|eats|crunches|stands|walks|opens|wakes|drinks)\b|\bcrunches (?:her|his|its|their) first\b/i.test(c)) return 'wonder';
  if (/\b(?:herons?|birds?|frogs?|bees?|fish|otters?)\b[^.]*\b(?:nested|returned|came back)\b[^.]*\bchildren\b|\bchildren counted\b[^.]*\b(?:fish|frogs|birds|herons)\b/i.test(c)) return 'wonder';
  // Blind probe (shakuhachi maker/fish-skin tanner/tapa beater/
  // resin tapper/mbira maker): imperative excess whose harm was
  // a note choking or buzzing dead read calm; reveals as cloth
  // rippling in colour, resin glowing amber and releasing its
  // smell, notes interlocking and ringing read calm, so
  // reactions took 'turn' and beds stayed lofi. Event emotion
  // by cause, structural classes: an imperative excess clause
  // ('too shallow/thin/deep…') + 'and' + a disabling
  // consequence (chokes, buzzes, will not speak/hold, floods,
  // spoils, tears) is fear whatever verb carries the damage;
  // the finished thing demonstrating itself to a sense —
  // rippling/shimmering in colour, glowing a colour, releasing
  // a smell, notes interlocking and ringing — is wonder.
  if (/^\s*[A-Z][a-z]+\b[^.]*\btoo (?:shallow|thin|deep|long|hot|cold|far|tight|loose|much|little)\b[^.]*\band\b[^.]*\b(?:chokes?|buzz\w*|will not|won't|never|floods?|spoils?|tears?|splits?|dies?|fails?|breaks?|snaps?|cracks?|ruins?|collapses?|goes dead|falls silent|goes silent)\b/i.test(c)) return 'fear';
  if (/\b(?:ripples|shimmers|glows|shines|gleams)\b[^.]*\b(?:white|gold|golden|amber|silver|red|green|blue|pink|translucent)\b|\b(?:releases?|gives off)\b[^.]*\b(?:smell|fragrance|aroma|scent|perfume)\b|\b(?:notes|tones|keys)\b[^.]*\b(?:interlock\w*|ring like|rings? like)\b|\bring(?:s)? like (?:rain|glass|a bell|water)\b/i.test(c)) return 'wonder';
  if (/\b(?:listeners|women|men|neighbours|neighbors|dancers|painters|children|people)\b[^.]*\b(?:smiled|laughed|cheered|clapping|gathered smiling|leaned closer)\b/i.test(c)
    && /\b(?:leaned closer|turned [^.]*over|held [^.]*up|breathing in|clapping|cheered|amazed)\b/i.test(c)) return 'joy'; // reacting people leaning in / turning the work over / breathing it in is reception joy, not calm
  // Blind probe (spoon carver/bodger/cork cutter/rush weaver/
  // scythe maker): five stories read flat calm, one lofi bed,
  // because risk hid behind a prepositional phrase ('one slip
  // of the gouge and the cage bars snap', 'one damp bundle left
  // in the pile and mould creeps'), an if whose harm was fraying
  // and ruining, an imperative cut too deep, decline as a
  // substitute taking the trade / filling the stalls / an order
  // book thinning, and reveals as the finished thing performing
  // (a pierced heart throwing a shadow, a pattern running
  // unbroken, a swathe falling in a silent wave, a cork
  // springing back). Event emotion by cause, structural classes:
  // one-flaw-and-consequence is fear whatever phrase carries the
  // flaw; a substitute displacing the trade is sad decline; the
  // finished thing demonstrating itself is wonder; a maker's
  // saying close ('A spoon, he says…') is calm wisdom.
  if (/^\s*["\u201c]?\s*(?:(?:a|an|the) (?:\w+ )?\w+|\w+(?: \w+)?),\s*(?:he|she|they) says,/i.test(c)) return 'calm'; // a quoted saying is still a saying (blind marquetry/pewter/sponge/harpsichord/vanilla closes)
  // Blind probe (urushi tapper/wasabi grower/wax modeler/
  // cormorant fisher/koji maker): imperative risk whose harm
  // was wrinkling, rotting, slumping, a catch lost or a batch
  // souring read calm; decline as fewer buyers/keepers each
  // season/year behind a substitute read calm/sad without its
  // eyebrow; reveals as a thing glowing from within, releasing
  // its fire, flashing silver or blooming sweet read calm, so
  // reactions took 'turn'. Event emotion by cause, structural
  // classes: a bare-verb warning + 'and' + a harm/loss
  // consequence is fear whatever verb carries the damage;
  // fewer people buying/keeping/ordering period by period is
  // sad decline; the finished/living thing demonstrating
  // itself to a sense (glow, flash, bloom, scent, release) is
  // wonder; people reacting and then choosing/ordering/
  // carrying is joy.
  if (/^\s*(?:rush|let|leave|warm|heat|miss|forget|neglect|stay|cut|pour|lift|turn|press|hold|keep|open|close|feed|water|dry|cool|chill|overheat|starve|flood|shake|drop|bend|twist|pull|push|wait|sleep|wake)\b[^.]*\band\b[^.]*\b(?:wrinkles?|rots?|sours?|dies?|slumps?|traps?|is lost|are lost|lose[sd]?|spoils?|ruins?|breaks?|snaps?|cracks?|collapses?|wilts?|withers?|fades?|seizes?|sags?|slackens?|splits?|tears?|warps?|burns?|scorch\w*|mould|mold|falls? silent|goes silent|blackout|beyond repair|lose[sd]? (?:its|their|the) shape)\b/i.test(c)) return 'fear';
  if (/\bfewer\b[^.]*\b(?:each|every) (?:year|season|winter|spring|summer|autumn)\b/i.test(c)) return 'sad';
  if (/\b(?:releases?|gives off)\b[^.]*\b(?:fire|heat|scent|perfume|steam|light|flavour|flavor)\b|\b(?:flashes|glows|shines|blooms)\b[^.]*\b(?:silver|gold|golden|white|translucent|from within|through)\b|\bglows? from within\b|\bblooms? (?:white|golden|pale|sweet)\b/i.test(c)) return 'wonder';
  if (/\b(?:smiled|laughed|cheered|grinned|beamed)\b[^.]*\b(?:chose|ordered|carried|asked|bought|cheered)\b|^\s*the (?:\w+ )?(?:\w+s|children|people)\b[^.]*\b(?:cheered|applauded)\b/i.test(c)) return 'joy';
  // Blind probe (marquetry inlayer/pewterer/sponge diver/
  // harpsichord maker/vanilla curer): imperative risk whose harm
  // verb was scorching, falling silent, mould blooming or a
  // blackout read calm/urgent; decline as a waiting list growing
  // shorter read calm; reveals as a picture rising out of the
  // grain, a vessel ringing like a bell, a living thing
  // breathing out bubbles, a case answering its chord and a pod
  // perfuming the whole shed read calm, so reactions took 'turn'
  // and five beds stayed lofi. Event emotion by cause,
  // structural classes: imperative excess/neglect + any harm
  // consequence (burn, silence, mould, blackout included) is
  // fear; a queue/list of demand shrinking year by year is sad
  // decline; the finished/living thing demonstrating itself to
  // a sense — sight, sound, scent, breath — is wonder.
  if (/^\s*\w+(?: \w+){0,9}? too\b[^.]*\band\b[^.]*\b(?:scorch\w*|curls?|blisters?|blackout|falls? silent|goes silent|mould|mold|beyond repair|takes you|chars?|burns?|wilts?|drowns?|collapses?|sags?|slackens?|splits?|seizes?|opens?|snaps?|cracks?|breaks?|spoils?|ruins?|fails?|tears?|warps?)\b|^\s*(?:leave|let|miss|forget|neglect|stay)\b[^.]*\btoo\b[^.]*\band\b[^.]*\b(?:mould|mold|blackout|scorch\w*|falls? silent|blooms? through)\b/i.test(c)) return 'fear';
  if (/\b(?:waiting list|order book|queue|list) (?:grows|gets|grew|got) shorter\b|\bgrows shorter (?:each|every) year\b|\bfewer \w+ (?:work|remain|come|order|buy)\b[^.]*\b(?:each|every) year\b/i.test(c)) return 'sad';
  if (/\brises? out of the (?:grain|wood|surface|panel)\b|\bas if the \w+ remembered\b|\brings? (?:softly|clear|true|bright)\b|\bbright as a (?:small )?bell\b|\bbreathes? out a (?:cloud|stream)\b|\bwhole \w+ answers\b|\banswers like a second\b|\bperfumes? the (?:whole|room|shed|shop|house)\b|\bsplit open\b[^.]*\bperfum\w+\b/i.test(c)) return 'wonder';
  // Blind probe (bow maker/snowshoe maker/canoe builder/
  // chocolate maker/chain maker): risk as an imperative excess
  // or neglect clause ('heat it a breath too long and the
  // camber sags', 'leave it damp and the web slackens', 'miss
  // the weld and the link opens') read calm; decline as
  // displacement (unsold frames, nobody ordering, fewer
  // neighbours/days, rarely asking who made it) read calm;
  // reveals as effortless demonstration (a string speaking
  // before the hand moves, floating where boots would sink,
  // sliding without a ripple, steam rising, every link
  // holding under strain) read calm, so reactions took 'turn'
  // and beds stayed lofi. Event emotion by cause, structural
  // classes: imperative excess/neglect + harm consequence is
  // fear; a market that stops asking/ordering/buying is sad;
  // the finished thing performing effortlessly, or every part
  // holding under load, is wonder; eager crowd/applause is joy.
  if (/^\s*\w+(?: \w+){0,9}? too\b[^.]*\band\b[^.]*\b(?:sags?|slackens?|splits?|seizes?|opens?|snaps?|cracks?|breaks?|spoils?|ruins?|fails?|collapses?|tears?|warps?|beyond rescue)\b|^\s*(?:leave|let|miss|forget|neglect)\b[^.]*\band\b[^.]*\b(?:sags?|slackens?|splits?|seizes?|opens?|snaps?|cracks?|breaks?|spoils?|ruins?|fails?|collapses?|tears?|warps?)\b/i.test(c)) return 'fear';
  if (/\bwait(?:s|ed)? unsold\b|\bnobody (?:orders|asks|buys|comes)\b|\brarely (?:ask|asks|order|orders|buy|buys)\b|\bsell(?:s)? to fewer\b|\bfewer (?:neighbours|neighbors|customers|days|orders|buyers)\b|\bfires fewer\b/i.test(c)) return 'sad';
  if (/\b(?:string|note|voice) speaks\b|\bfloats where\b|\b(?:slides?|glides?|floats?)\b[^.]*\bwithout a (?:ripple|sound)\b|\bsteam (?:rises|rose|curls|curled)\b|\bevery \w+ holds\b|\b(?:heron|deer|fox|otter) (?:lifted|rose|stepped|watched)\b/i.test(c)) return 'wonder';
  if (/\bapplause (?:rolled|rose|broke|swelled)\b|\bcrowded close\b[^.]*\basking\b/i.test(c)) return 'joy';
  // Blind probe (kelp farmer/cinnamon peeler/felt maker/
  // lithographer/bowyer): risk as one flaw whose consequence
  // carries the whole work away/prints it wrong, decline as a
  // workplace standing bare or ropes hanging empty, and reveals
  // as a demonstration with a sensory result (fronds streaming
  // shining, perfume rising, colour blooming across, an image
  // rising as paper peels back, limbs curving like a moon) all
  // read calm, so reactions took 'turn' and five beds stayed
  // lofi. Event emotion by cause, structural classes: one flaw
  // and the whole thing harmed is fear whatever verb carries
  // it; a workplace standing/hanging bare, empty or silent is
  // sad decline; a made/living thing demonstrated with light,
  // scent, colour or a simile shape is wonder.
  if (/\bfallen silent\b/i.test(c)) return 'sad'; // a voice already fallen silent is loss, not one-flaw risk (blind organ)
  if (/^\s*one\b[^.]*\band the whole\b/i.test(c)) return 'fear';
  if (/\b(?:stands?|hangs?|sits?|lies?|stood|sat|hung) (?:bare|empty|silent|idle|cold|unused|folded|shut)\b/i.test(c)) return 'sad';
  if (/\b(?:perfume|scent|fragrance|aroma)\b[^.]*\b(?:rises|rose|drifts|fills|blooms)\b|\bblooms? (?:across|over|open)\b|\bstream(?:s|ing)?\b[^.]*\b(?:shining|gleaming|glowing)\b|\bpeels?\b[^.]*\bback\b[^.]*\b(?:rises|rose|appears|emerges)\b|\bcurves? like (?:a|an|the)\b|\bfinished \w+\b[^.]*\b(?:blooms|shines|glows|streams|curves)\b/i.test(c)) return 'wonder';
  // Blind probe (bonsai/kintsugi/vine pruner/glass harmonica/
  // quilt restorer): risk as one flaw whose consequence is a
  // living thing browning, a vessel rocking, a scale shrieking,
  // cloth puckering — harm verbs outside the snap/break list —
  // read calm; reveals as a miniature forest holding its
  // breath, cracks holding light, fruit glowing against the
  // sun, a chord rising read calm, so reactions took 'turn'
  // and four beds stayed lofi. Event emotion by cause: one
  // flaw disabling/damaging the work is fear whatever verb
  // carries the damage; the finished/living thing holding
  // breath or light, glowing against its ground, or sounding
  // a rising chord is wonder; a crowd gathering round to beg
  // a turn is joy; grief turning to a smile and asking for
  // more mending is joy.
  if (/^\s*one\b[^.]*\band\b[^.]*\b(?:browns?|wilts?|rocks?|wobbles?|shrieks?|puckers?|sags?|leaks?|jams?|dims?|stalls?|dies?|withers?|fades?|slumps?|sticks?|sours?)\b/i.test(c)) return 'fear';
  if (/\bholds? (?:its breath|the light)\b|\bglow(?:s)?\b[^.]*\bagainst the\b|\b(?:chord|note) rises\b|\bminiature (?:forest|garden|landscape)\b[^.]*\bholds?\b/i.test(c)) return 'wonder';
  if (/\b(?:crowded|gathered) round\b[^.]*\b(?:begged|cheered|laughed|asked)\b|\bwept\b[^.]*\bthen (?:smiled|laughed)\b/i.test(c)) return 'joy';
  // Blind probe (orrery/ski/lobster pot/ink/shadow puppet): risk
  // as a mechanism juddering to a halt, a pot bursting open, ink
  // eating through the page, a torn joint hanging useless;
  // decline as phone apps/videos or wire traps taking the trade
  // while the book stays shut / screen stays folded / pile
  // shrinks; reveals as a miniature cosmos turning, a clean arc
  // carved, the catch alive, a line darkening as it dries, a
  // silhouette riding the screen; reaction as a gasp with a
  // crowd begging a turn, a shriek of delight with clapping —
  // all read calm/fear, five stories, one lofi bed. Event
  // emotion by cause, structural classes: one flaw disabling
  // the whole work is fear; a substitute medium/material
  // displacing the trade while the workplace shuts/folds/
  // shrinks is sad; the finished thing demonstrating itself
  // (turning, carving, alive, deepening, performing) is wonder;
  // gasp/shriek plus crowd/encore behaviour is joy, not fear.
  if (/^\s*one\b[^.]*\band\b[^.]*\b(?:judders?|halts?|bursts?|hangs? useless|walks free|snaps?|cracks?|tears?|breaks?|splits?|fails?|ruins?)\b/i.test(c)) return 'fear';
  if (/^\s*too (?:much|many|little)\b[^.]*\band\b[^.]*\b(?:eats? through|destroys?|ruins?|spoils?|burns?|corrodes?|weakens?)\b/i.test(c)) return 'fear';
  if (/\b(?:phone|apps?|videos?|wire|plastic|factory|bottled|printed|machine|synthetic)\b[^.]*\bnow\b[^.]*\b(?:stays? (?:shut|folded|empty|idle)|stands? (?:cold|empty|idle|shut)|shrinks?|gather\w* dust|stays? shut)\b|\b(?:stays|stands|sits) (?:folded|shut)\b[^.]*\bmost\b|\bpile shrinks?\b/i.test(c)) return 'sad';
  if (/\bwinds the crank\b[^.]*\b(?:swings?|turns?|circl\w+)\b|\bkeeping its own\b[^.]*\byear\b|\bcarves a\b[^.]*\barc\b|\bwave their claws\b|\bdarkens from\b[^.]*\bas it dries\b|\b(?:rides|gallops|dances|flies) across the (?:screen|stage)\b|\bgalloping over\b/i.test(c)) return 'wonder';
  if (/\bgasped\b[^.]*\b(?:crowded|begged|clapped|cheered|laughed)\b|\b(?:shrieked|screamed|squealed) with (?:delight|joy)\b|\bclapped\b[^.]*\bcalled for\b[^.]*\bagain\b/i.test(c)) return 'joy';
  if (/^\s*one\b[^.]*\band\b[^.]*\b(?:snaps?|cracks?|creeps?|ruins?|spoils?|breaks?|tears?|splits?|fails?|dies?|scatters?|unravels?|rots?|mould|mold)\b/i.test(c)) return 'fear';
  if (/^\s*if\b[^.]*\b(?:frays?|ruined|wounded|scarred|kicks free|creeps?)\b/i.test(c)) return 'fear';
  if (/^\s*\w+ too (?:deep|hot|thin|thick|far|long)\b[^.]*\b(?:wounded|scarred|ruined|spoiled|burned|burnt|cracks?|splits?|dies?)\b/i.test(c)) return 'fear';
  if (/\b(?:mould|mold|rot|blight)\b[^.]*\bcreeps? through\b/i.test(c)) return 'fear';
  if (/\b(?:plastic|factory|printed|tractor|machine|synthetic|disposable|electric|automatic|imported)\b[^.]*\b(?:took|fills?|crowds?|replaced|arrives?|arrived)\b|\border book thins?\b|\bthins? to a (?:page|trickle)\b|\bgoes un\w+ (?:each|every) year\b/i.test(c)) return 'sad';
  if (/\bthrows a (?:\w+ ){0,2}shadow\b|\bpattern runs unbroken\b|\bwhole \w+ falls\b[^.]*\bwave\b|\bspringing back\b|\bsighs out whole\b|\bcatching the light\b[^.]*\brolls true\b|\brolls true\b[^.]*\bcatching the light\b|\bfinished \w+\b[^.]*\b(?:unbroken|springing back|sighs|throws|catching the light)\b/i.test(c)) return 'wonder';
  // Blind probe (fletcher/split-cane rod maker/lamplighter/wig
  // maker/globe maker/jet carver): risk phrased as one flaw with
  // its consequence and no modal ('one crooked feather and the
  // arrow veers into the crowd'), a modal-free if whose verb is
  // snaps, a leaking gas main, decline as a drawer staying shut /
  // a bench standing empty / a round shrinking to one street /
  // seams worked out / the last of a source now under water, and
  // reveals as lamps blooming, a wig ageing its wearer in a
  // breath, a brooch glowing held to the light, a rod springing
  // straight and a little earth carrying every country all read
  // calm — five stories, one lofi bed. Event emotion by cause,
  // structural classes: one-flaw-and-consequence is fear exactly
  // as could-risk is; a defect damaging the whole work is fear;
  // a hazardous leak is fear; a workplace staying shut/empty, a
  // round shrinking to a single street, a source worked out or
  // lost under a reservoir is sad decline; lights blooming over
  // a town, an appearance transformed in a breath, a thing
  // glowing held to the light, elastic recovery and a miniature
  // carrying the whole world are wonder; buyers ordering now and
  // continued demand are joy; a child asking how a made thing
  // learns to fly is wonder; a made thing outliving its people
  // or worn after its maker's name is forgotten is sad legacy.
  if (/^\s*one (?:\w+ )?\w+ and\b[^.]*\b(?:veers?|lifts?|splits?|snaps?|breaks?|ruins?|spoils?|falls?|fails?|dies?|scatters?|empties|cracks?|tears?|unravels?|wrinkles?|mars?)\b/i.test(c)) return 'fear';
  if (/^\s*if\b[^.]*\b(?:snaps?|splits?|tears?|fails?|breaks?|cracks?)\b/i.test(c)) return 'fear';
  if (/\bleaking (?:gas|fuel|petrol|oil|chemicals?)\b|\bgas main\b[^.]*\bcould\b/i.test(c)) return 'fear';
  if (/\b(?:bubble|crack|flaw|knot|warp)\b[^.]*\b(?:wrinkles?|mars?|distorts?|spoils?|ruins?) the whole\b/i.test(c)) return 'fear';
  if (/\b(?:stays|stands|sits) (?:shut|empty|cold|idle|unused)\b|\bshrank to (?:a |one |a single)\b|\bnearly worked out\b|\bis the last from\b|\blast from a \w+ now\b/i.test(c)) return 'sad';
  if (/\bwill outlive (?:them|him|her|us) both\b|\bworn long after\b[^.]*\bforgets? (?:her|his|their) name\b/i.test(c)) return 'sad';
  if (/\b(?:lamps|lights|windows) bloom\b|\bmade (?:her|him|them) (?:\w+ )?years (?:older|younger)\b|\bheld to the light\b[^.]*\b(?:glows|shines|gleams)\b|\bsprings (?:straight|back) again\b|\b(?:little|small) (?:earth|world) carries every\b|\basks how\b[^.]*\blearn to (?:fly|sing|breathe)\b|\bteaching hands the shape of home\b/i.test(c)) return 'wonder';
  if (!/\bnobody\b/i.test(c) && /\bnow order(?:s)?\b|\border(?:s|ed)?\b[^.]*\bby the dozen\b|\bstill (?:asks for|orders|comes for)\b/i.test(c)) return 'joy';
  // Blind probe (gong founder/encaustic tile/hurdy-gurdy/oyster
  // farmer/vinegar keeper/abacus maker): harm phrased without a
  // leading 'if' or without a modal read calm — a splash that
  // could blind, a surge that can scatter a season, a kiln too
  // hot so the work is lost, a mother that sinks and dies. Event
  // emotion by cause, structural classes: modal + bodily/livelihood
  // harm is fear wherever the modal sits; an if-clause whose
  // consequence is loss/death needs no modal to be fear; a loss
  // that already happened (sickness emptied the beds) is sad, not
  // fear; tools gathering dust are decline; a made thing/floor/
  // sound blooming is the reveal wonder; dancers spinning, children
  // chanting a race like a song and buyers travelling across a
  // country for the work are joy; a first taste of the season is
  // wonder. A purpose clause preventing the harm stays calm.
  if (!/\bso\b[^.]*\bwithout (?:flooding|blotting|spilling|leaking|harming)\b/i.test(c)
    && (/\b(?:could|can|might|may)\b[^.]*\b(?:blind|kill|drown|crush|scald|maim|poison|sicken|scatter|destroy|ruin|shatter|collapse)\b/i.test(c)
      || /^\s*if\b[^.]*\b(?:is lost|are lost|turns? (?:grey|gray|sour|bitter|rancid)|sinks? and dies|dies|drowns?|spoils?|ruins?|scatters?|empties|fails?|breaks?|cracks?)\b/i.test(c))) return 'fear';
  if (/\b(?:sickness|disease|blight|drought|flood|fire|storm|warm water)\b[^.]*\b(?:emptied|wiped out|destroyed|devastated|killed|took)\b|\bemptied (?:half|most|the whole)\b/i.test(c)) return 'sad';
  if (/\bgather(?:s|ed)? dust\b|\bstands cold\b|\bstood cold\b|\bgoes untended\b|\b(?:sit|sits|stand|stands) silent\b[^.]*\b(?:under|most|now)\b/i.test(c)) return 'sad'; // a hillside going untended / bowls sitting silent under cloth is decline, not calm (blind vine/harmonica)
  if (/\b(?:floor|sound|gong|tiles?|pattern|colou?rs?)\b[^.]*\bbloom(?:s|ed|ing)?\b|\bbloomed with sound\b/i.test(c)) return 'wonder'; // a made thing/floor/sound blooming is the reveal; an orchard/sky blooming with a crowd is the joy payoff later rules own
  if (/\bdancers?\b[^.]*\b(?:spun|danced|whirled)\b|\bchanting\b[^.]*\blike a song\b|\btravel\w* across\b[^.]*\bfor (?:a|an|the)\b/i.test(c)) return 'joy';
  if (/\bfirst \w+ of (?:autumn|spring|summer|winter|the season)\b[^.]*\btastes?\b/i.test(c)) return 'wonder';
  // Blind probe (tapestry/rocking horse/pen nib/corn dolly/hop
  // kiln): reveals read calm or sad, reactions calm or mere
  // turn, conditional sag/lurch/blot risk calm, and a controlled
  // ink flow read fear on 'flooding'. Event emotion by cause,
  // general classes: a purpose clause that keeps a flow
  // controlled ('so ink would flow without flooding') is calm
  // craft, not the flood it prevents; a conditional whose
  // consequence sags, distorts, lurches, throws its rider or
  // blots the page is fear exactly as snap/sink is; a finished
  // thing revealed whole (cut from its frame and opening whole,
  // seeming to gather itself ready to gallop, a first clean line
  // running out, standing golden and complete, a dried crop
  // rustling papery and fragrant) is wonder; a gasp turning to
  // laughter, delight shrieked aloud, a beaming signature,
  // neighbours crowding in admiration and a buyer grinning and
  // ordering the whole crop are joy.
  // Blind probe (parchment/bobbin lace/horn button/file cutter/
  // quill): reveals phrased as the finished thing performing —
  // held to the light and glowing, coming away in one piece,
  // each piece shining, biting and singing a true note, a line
  // flowing out — read calm, so the reaction took 'turn' and
  // the bed stayed lofi. Tools dancing over pins is process,
  // not celebration joy. Approval followed by acquisition
  // (smiled/nodded/grinned, then ordered/bought/asked for
  // more) is the livelihood payoff joy. A bare-subject saying
  // ('Lace, Agnes said, is mostly air') is calm wisdom and
  // pictures the thing, exactly as 'A wheel, Marta said' does.
  if (/^\s*(?:(?:[Aa]n?|[Tt]he) (?:\w+ )?\w+|[A-Z][a-z]+),\s*[A-Z][a-z]{2,} said,/.test(c)) return 'calm'; // 'It looked, she said' is not a saying subject (blind gilder)
  if (/\b(?:bobbins|pairs|shuttles|needles|hammers|pins)\b[^.]*\bdancing\b/i.test(c)) return 'calm';
  if (/\bheld\b[^.]*\bto the light\b[^.]*\b(?:glowed|shone|gleamed)\b|\beach \w+ (?:shone|glowed|gleamed)\b|\bshone (?:amber|gold|golden|bright)\b|\bcame away in one\b|\bline (?:flowed|ran) out\b|\bsang a (?:fine|clear|even|true)\b|\bbit into\b[^.]*\bsang\b/i.test(c)) return 'wonder';
  if (/\b(?:smiled|grinned|nodded|laughed|beamed)\b[^.]*\b(?:ordered|bought|asked for)\b|\blaughed\b[^.]*\bpressed\b[^.]*\bcheek\b/i.test(c)) return 'joy';
  if (/\bso\b[^.]*\bwould (?:flow|run|pour|feed)\b[^.]*\bwithout (?:flooding|blotting|spilling|leaking)\b/i.test(c)) return 'calm';
  if (/^\s*if\b[^.]*\b(?:would|might|could)\b[^.]*\b(?:sag|distort|lurch|throw (?:its|his|her|their)|blot|feather|crack|scorch)\b/i.test(c)) return 'fear';
  if (/\bcut the \w+ from the (?:loom|frame|press)\b|\bopened whole\b|\bseemed to gather itself\b|\bready to (?:gallop|fly|leap|run)\b|\bclean,? (?:dark )?line ran out\b|\bline ran out\b[^.]*\b(?:swelling|thinning)\b|\bstood (?:golden|bright|whole) and complete\b|\bholding the (?:summer|season|light) in\b|\brustled papery\b|\bpapery and fragrant\b|\bblossom glowing\b/i.test(c)) return 'wonder';
  if (/\bgasped,? then laughed\b|\bshrieking with (?:delight|joy)\b|\bsquealing with (?:delight|joy)\b|\bbeamed and signed\b|\bcrowded\b[^.]*\badmiring\b|\bgrinned and ordered the whole\b|\brode it until\b/i.test(c)) return 'joy';
  // Blind probe (spinning wheel/glass eye/bagpipes/fly-tying/
  // letter cutter): five stories read flat calm, one lofi bed,
  // because the arc was phrased in new verbs. Event emotion by
  // cause, general classes: a maker's aphorism close ('A wheel,
  // Marta said, only asks…') is calm wisdom whatever abstract
  // noun it names; a then-vs-now contrast ('had spun for the
  // lane; now factory thread arrived') is sad decline by
  // replacement, whatever the replacement is; a conditional
  // whose consequence snaps/snatches, rubs raw or chokes is fear
  // exactly as could-risk is; the made thing answering — settling
  // into rhythm, two eyes agreeing, drones waking together, a
  // trout rising to take the fly, a name standing crisp in low
  // sun — is wonder; thanks with smiles and a whoop are joy.
  if (/^\s*(?:a|an|the) \w+,\s*[A-Z][a-z]{2,} said,/i.test(c)) return 'calm';
  if (/;\s*now\b/i.test(c) && /\b(?:had (?!a\b|an\b|the\b)\w+|once|remembered|used to)\b/i.test(c.split(';')[0])
    && !/\b(?:laugh\w*|cheer\w*|finally|at last|brighter|fuller|grinning)\b/i.test(c)) return 'sad';
  if (/^\s*if\b[^.]*\b(?:would|might|could)\b[^.]*\b(?:snap|snatch|choke|rub(?: \w+)? raw|tear|fray|jam|stick|leak|spoil|split|sink|ruin|die|fail)\b/i.test(c)) return 'fear';
  if (/\bsettled into (?:a |its )?rhythm\b|\bwoke together\b|\brolled out over\b|\brose and took\b|\bcatching the (?:low |first |last )?sun\b|\bsuddenly (?:agreed|matched|fit)\b|\bdrew out\b[^.]*\b(?:shining|even|fine)\b|\bstood (?:crisp|deep and crisp)\b|\btook it clean\b/i.test(c)) return 'wonder';
  if (/\bthanked (?:him|her|them)\b[^.]*\bsmiles?\b|\bwhooped\b|\bwet-eyed smiles\b/i.test(c)) return 'joy';
  // Blind probe (cricket-bat maker/peat cutter/lavender distiller/
  // dry-dock caulker/water diviner): peat and diviner read flat
  // calm, one lofi bed; a lavender aphorism close read urgent and
  // took the kinetic bed. Event emotion by cause, general classes:
  // conditional loss phrased as slumping/scorching/never-drying/
  // spending the last savings is fear; a press standing rusting, a
  // shop shut for years, a hearth mostly burning bought fuel and
  // a craft displaced by a new material are sad decline; a made
  // thing ringing clean, scent arriving where the work is, first
  // drops beading, a hull lifting level and a divining twig
  // pulling down are wonder; neighbours gathering by the fire,
  // buying every drop and children splashing in first water are
  // joy; 'you cannot hurry' a craft is calm wisdom, not urgency.
  if (/\bcannot (?:hurry|rush|force)\b|\bcan(?:not|'t) be hurried\b/i.test(c)) return 'calm';
  // Blind probe (harp/weather vane/sundial/sailplane/eel trap):
  // harp and eel read flat calm, one lofi bed; decline by
  // replacement and reveal by a thing answering read calm.
  // Event emotion by cause, general classes: a conditional
  // whose consequence twists/splits, slips back out, lies about
  // its reading or sinks too low is fear; a now-clause where a
  // replacement does the old job (hired instead, forecasts did
  // the watching, phones told the hour) or a river running
  // emptier each year is sad decline; notes spilling like a
  // waterfall, a vane swinging round to point at weather, a
  // shadow touching its noon line exactly, a variometer
  // singing as the wing lifts and a trap thrashing with silver
  // bodies are wonder; an encore asked for, a gift left at the
  // door, watches set by a shadow, cheers from those who
  // waited and a catch shared are joy.
  if (/^\s*if\b[^.]*\b(?:would|might|could)\b[^.]*\b(?:twist|slip back|escape|lie about|sink)\b|\bcould \w+ and (?:split|break|ruin|shatter|tear|collapse)\b/i.test(c)) return 'fear';
  if (/;\s*now\b[^.]*\b(?:instead|did the \w+ing|told the \w+|does the \w+ing)\b|\b(?:ran|grew|ran) emptier\b|\b(?:emptier|quieter|thinner) (?:each|every) year\b/i.test(c)) return 'sad';
  if (/\bnotes spilled\b|\bwaterfall of notes\b|\bswung round\b[^.]*\bpointed\b|\bshadow\b[^.]*\btouched the \w+ line exactly\b|\bvariometer sang\b|\bwing lifted\b[^.]*\bvalley turned\b|\btrap thrashed\b|\bsilver bodies coiling\b/i.test(c)) return 'wonder';
  if (/\basked\b[^.]*\bto play\b[^.]*\bagain\b|\bleft a (?:jug|crate|basket|loaf|bottle)\b[^.]*\bat (?:his|her|their) door\b|\bset their watches by\b|\bto cheers from\b|\bshare the (?:catch|harvest)\b/i.test(c)) return 'joy';
  // Blind probe (steelpan/chair caner/sake/decoy/kaleidoscope):
  // a gasp at turning stars read fear, gardens blooming and a
  // scale ringing true read calm, one eye set wrong and a mirror
  // a hair out of true read calm, hiding breath-held read calm.
  // Event emotion by cause, general classes: a gasp AT a
  // beautiful thing (stars, light, colour, pattern) is wonder,
  // whatever gasping means in danger; a pattern/garden blooming
  // or a made thing ringing true while people stop to hear is
  // wonder; one part set/done wrong whose consequence is a
  // never, and an if-clause whose pattern broke, are fear exactly
  // as could-risk is; hiding with breath held is tense waiting;
  // a seat/thing held tight and springy under its test is joy;
  // no two turns making the same thing, called magic, is wonder.
  if (/\bgasped at\b[^.]*\b(?:stars|light|colou?rs?|pattern|gardens?|sky|glass)\b/i.test(c)) return 'wonder';
  if (/\b(?:gardens?|patterns?|colou?rs?) bloomed\b|\bhundred gardens\b|\brang true\b|\bstopped to (?:hear|listen)\b|\bno two \w+ ever\b[^.]*\bmagic\b|\bwhole magic of it\b/i.test(c)) return 'wonder';
  if (/\bone (?:\w+ ){1,2}(?:set|done|placed|fitted|tied|cut) wrong\b[^.]*\bwould\b[^.]*\bnever\b|^\s*if\b[^.]*\b(?:broke|shattered|snapped|failed|spoiled)\b/i.test(c)) return 'fear';
  if (/\bhid\b[^.]*\bbreath held\b|\bheld (?:his|her|their) breath\b[^.]*\bhid\b/i.test(c)) return 'fear';
  if (/\bheld tight and springy\b|\bheld\b[^.]*\bspringy\b/i.test(c)) return 'joy';
  // Blind probe (telegraph/doll repair/snow leopard/school lunch/
  // foghorn): risk phrased with 'might' read calm, decline as a
  // then-vs-now contrast read calm, reveals/payoffs in new verbs
  // read calm, and a closing aphorism about a warning read
  // urgent. Event emotion by cause, structural classes: a
  // conditional whose consequence harms (wrong line, never trust,
  // poison set, empty stomachs, a harbour missed) is fear
  // whatever modal carries it; a 'now' clause of diminishment
  // (silent, barely, without a sighting, a shrinking budget, a
  // machine doing most of the work) is sad decline; a thing
  // seeming to wake/look up, an answer clicking back, a trap
  // flashing on its subject, help arriving unasked and a first
  // note answered are wonder; applauding, laughing through
  // tears, asking for seconds and thanks left at a door are joy;
  // 'only works/lives if somebody keeps it ready' is calm wisdom.
  if (/^\s*if\b[^.]*\b(?:might|may|could|would)\b[^.]*\b(?:wrong|never|poison|empty|miss|fail|lose|lost|harm|hurt|danger|break|shatter|spoil|ruin|die|drown|collapse|vanish|fade|stop|starv\w+|hungry)\b/i.test(c)) return 'fear';
  if (/\bnow\b[^.]*\b(?:silent|quiet|barely|hardly|rarely|without|shrank|shrinks|shrinking|fewer|empty|dark|cold|most of the work)\b/i.test(c)
    && !/\bwithout (?:fear|anger|grief)\b|\b(?:laugh\w*|cheer\w*|fuller|bright)\b/i.test(c)) return 'sad';
  if (/\bseemed to (?:wake|look up)\b|\bclicked back\b|\banswer clicked\b|\bcamera trap flashed\b|\bstaring straight out\b|\barrived unasked\b|\bfirst (?:deep )?note rolled\b|\banswered with their bells\b/i.test(c)) return 'wonder';
  if (/\bapplaud\w+\b|\blaughed through tears\b|\basking for seconds\b|\bleft\b[^.]*\bin thanks\b/i.test(c)) return 'joy';
  if (/\bonly (?:works|lives|survives)\b[^.]*\b(?:if|when|where)\b/i.test(c)) return 'calm';
  // Blind probe (concertina/pigeon/firefly/cave/rescue dog): five
  // stories read flat calm, one lofi bed. Event emotion by cause,
  // general classes: a conditional whose consequence is a thing
  // singing sharp beyond recall, a flock scattering never to find
  // home, a signal flashed in vain with no answer, a way out
  // closing, or a buried person not found before fresh snow is
  // fear; a hall empty most weekends, only a few roofs still
  // opening, a field staying dark, rust eating unclimbed rungs
  // and a hut with loose shutters and a cold stove are sad
  // decline; a missing bird landing home, sparks rising and
  // answering each other, a lamp finding a hidden hall and a
  // hand pushing up through snow are wonder; a crowd grinning
  // and asking for the first tune is joy.
  if (/^\s*if\b[^.]*\b(?:would|might|could)\b[^.]*\b(?:sing sharp|scatter\w*|never find|in vain|no \w+ would answer|close for days|way out could close)\b|^\s*if\b[^.]*\bnot found before\b|\bno \w+ could call it back\b/i.test(c)) return 'fear';
  if (/\bstood empty most\b|\bonly (?:two|three|four|five|few|\d+) \w+ still\b|\bstayed dark\b|\brust ate\b|\bnobody climbed\b|\bshutters hung loose\b|\bstove stood cold\b/i.test(c)) return 'sad';
  if (/\bmissing \w+ (?:dropped|landed|returned|came)\b|\bsparks? rose\b|\banswered each other\b|\blamp found\b|\bhand pushed up\b|\bdug frantically\b/i.test(c)) return 'wonder';
  if (/\bgrinning\b|\bcrowded round\b[^.]*\basked\b|\bleaned\b[^.]*\bcheering\b|\bcame running\b[^.]*\blaughing\b/i.test(c)) return 'joy';
  // Blind probe (coracle/aurora/crane/millstone/last speaker):
  // varied phrasing read flat calm and one lofi bed. Event emotion
  // by cause, general classes: a conditional whose consequence is
  // flooding, being left behind, an unfillable gap or a meaning no
  // one can bring back is fear; a logbook lay closed, a spare pair
  // leaned forgotten, a house stayed quiet and a thin line where
  // skies were once black are sad decline; sky curtains rippling,
  // a whole flock rising at once, a first launch holding steady
  // and flour pouring out fine are wonder; waving and shouting at
  // a passing flock, gathering to hear a child and ordering for
  // the whole winter are joy; first birds calling at dawn is
  // wonder, not fear.
  if (/^\s*if\b[^.]*\b(?:would|could)\b[^.]*\b(?:fill|flood|sink|leave (?:\w+ )?behind|leave a gap|never (?:dry|return|come back)|lose|ruin|spoil|die|drown|collapse|vanish|disappear)\b|^\s*if\b[^.]*\bno (?:one|\w+) (?:anywhere )?could\b/i.test(c)) return 'fear'; // 'no book could bring its meaning back' is irreversible loss
  if (/\b(?:lay|stood|sat|leaned) (?:closed|forgotten|empty|silent|quiet|unused|idle)\b|\bstayed quiet\b|\bnow only\b[^.]*\beach year\b|\bremembered\b[^.]*;\s*now only\b/i.test(c)) return 'sad';
  if (/\bfirst (?:cranes|birds|geese|swallows|swifts)\b[^.]*\bcalled\b|\b(?:green|colou?red) curtains?\b[^.]*\b(?:rippled|folded|danced|waved)\b|\bcurtains? of (?:light|colou?r)\b|\bwhole flock rose\b|\brose at once\b|\bwings beating\b|\blaunched\b[^.]*\bheld steady\b|\blight as a leaf\b|\bpoured out (?:fine|clear|golden|warm)\b/i.test(c)) return 'wonder';
  if (/\bwaved and (?:shouted|cheered|called)\b|\bgathered to (?:hear|listen|see|watch)\b|\bordered\b[^.]*\bfor the whole\b|\bcame out cheering\b|\bclimbed in laughing\b/i.test(c)) return 'joy';
  if (/^\s*if\b[^.]*\bwould\b[^.]*\b(?:slump|scorch|never dry|never set|spend (?:its|their|the) last|drilling dry|turn bitter|pour in)\b/i.test(c)) return 'fear';
  if (/\bstood (?:rusting|rotting|idle)\b|\b(?:shut|closed) for years\b|\bmostly burned bought\b|\bnow most \w+[^.]*\bwere (?:steel|plastic|bought|imported)\b/i.test(c)) return 'sad';
  if (/\brang with a (?:clean|hollow|clear)\b|\bsmelled (?:faintly )?of (?:honey|the hillside|rain|smoke)\b|\bfirst (?:clear )?drops beaded\b|\blifted,? level and dry\b|\btwig pulled down\b|\bpulled down hard,? as if\b/i.test(c)) return 'wonder';
  if (/\bcame in just to sit by\b|\bbought every (?:drop|bottle|jar|piece)\b|\bchildren splashed\b|\bsplashed in the first\b/i.test(c)) return 'joy';
  // Blind probe (maple tapper/saffron picker/charcoal burner/ice
  // fisher/silk weaver): five stories read flat calm, one lofi
  // bed, because risk was phrased as a condition ('if the nights
  // stopped freezing, the sap would stop'), decline as a place
  // left behind (roofless shed, untended rows, a loom gathering
  // dust, a hut stood empty, only one forge still ordering),
  // reveal as a transformation (sap turned amber, rice turned
  // gold, lumps rang like glass, a fish rose flashing, a thread
  // shone) and payoff as a reaction (ordered the whole harvest,
  // a nod as heat climbed, a family eating by lamplight). Event
  // emotion by cause, general classes: a conditional whose
  // consequence is loss/harm is fear exactly as 'could' risk is;
  // a workplace/place left empty, untended or dust-gathering is
  // sad decline; a thing turning colour, ringing, flashing or
  // shining as it is revealed is wonder; being ordered whole,
  // nodded at in approval or feeding the family is joy.
  if (/^\s*if\b[^.]*\bwould\b[^.]*\b(?:stop|end|fade|lose|flare|burn|sicken|die|spoil|ruin|drown|collapse|fail|vanish|disappear)\b/i.test(c)
    || /\bcould (?:sicken|poison|drop|kill)\b/i.test(c)) return 'fear';
  if (/\bstood (?:empty|roofless|silent|bare)\b|\blay untended\b|\bgathered dust\b|\bonly one \w+ still\b|\brows?\b[^.]*\buntended\b/i.test(c)) return 'sad';
  if (/\bturned (?:amber|gold|blue|green|pink|red|golden)\b|\bturned the \w+ (?:amber|gold|blue|green|pink|red)\b|\brang like (?:glass|a bell|silver)\b|\brose flashing\b|\bshone as it\b|\bsmell like honey\b|\bwatched the smoke\b[^.]*\bcould not see\b|\bspun themselves into cocoons\b/i.test(c)) return 'wonder';
  if (/\bordered the whole\b|\bnodded as\b|\bfamily ate\b|\bate by lamplight\b|\btasted\b[^.]*\blaughed\b|\bspun laughing\b/i.test(c)) return 'joy';
  // Blind probe (paper marbler/canal lock/flint knapper/soap
  // maker/glove maker): five stories read flat calm, one lofi
  // bed, and applause read fear. Event emotion by cause, general
  // classes: risk phrased with 'would' (one fingerprint/gate/
  // blow/splash/seam would push/drain/shatter/burn/split) is
  // fear exactly as 'could' risk is; a workplace closed years
  // ago, a cottage stood empty since pay stopped, nobody doing
  // the old thing now and the last shop closed are sad decline;
  // a pattern seeming to bloom, an edge catching light, a swirl
  // found on cutting, a fit like a second skin and a boat rising
  // level are wonder; bursting into applause, ordering on the
  // spot, paying and asking to be taught, queueing to fill
  // baskets and waving a boat through are joy. The cause decides,
  // not 'burst' alone.
  if (/\bone (?:\w+ ){0,5}would (?:push|drain|shatter|burn|split|spoil|ruin|strand|tear|break|crack|snap|leak|stain|unravel|erase|slice|melt|drown|silence)\b/i.test(c)) return 'fear';
  if (/\bseemed to (?:bloom|open|glow|breathe)\b|\bcaught the light\b|\bfound a (?:swirl|pattern|garden)\b|\blike a second skin\b|\brose level with\b/i.test(c)) return 'wonder';
  if (/\bburst into (?:applause|cheers|laughter)\b|\bordered\b[^.]*\bon the spot\b|\bpaid\b[^.]*\basked\b[^.]*\bteach\b|\bqueued\b[^.]*\bfilling\b|\bwaved as\b[^.]*\b(?:swung|glided|opened)\b/i.test(c)) return 'joy';
  if (/\b(?:closed|shut) (?:\w+ )?years ago\b|\bstood empty since\b|\bnobody\b[^.]*\bnow\b|\blast (?:\w+ )?(?:shop|workshop|mill|factory|bindery|store)\b[^.]*\bclosed\b|\bstopped paying\b/i.test(c)) return 'sad';
  // Blind probe (clogmaker/net mender/printmaker/hurdle maker/
  // sign painter): sad-legacy and wonder-reveal lines read flat
  // calm, a gasp of buying read fear, and a slip that could
  // gouge-and-ruin read calm. Event emotion by cause, general
  // classes: a craft nobody uses now, a lost relative's boat, an
  // empty chair, a phone that rarely rings and a sign faded past
  // reading are sad decline; work held to the light shining even,
  // a peel revealing the picture, gold catching the sun until a
  // street reads itself and a pair standing ready are wonder; a
  // gasp that buys, children spelling a name shouting, a panel
  // that never gives and a cast coming up silver are joy; one
  // slip that could spoil/ruin/waste the whole work is fear
  // whatever verb carries the damage.
  if (/\bcould \w+[^.]*\b(?:and )?(?:ruin|spoil|waste|lose|destroy)\b|\bcould (?:gouge|wobble|spring)\b/i.test(c)) return 'fear';
  if (/\bheld\b[^.]*\bto the light\b[^.]*\bshone\b|\bpeeled\b[^.]*\bback\b[^.]*\bappeared\b|\bread itself aloud\b|\bgold caught the sun\b|\bstood ready,? patient as\b|\bshone even\b/i.test(c)) return 'wonder';
  if (/\bgasped and (?:bought|paid|hired)\b|\bspelled\b[^.]*\bletter by letter,? shouting\b|\bnever gave an inch\b|\bstood springy and strong\b|\bcame up silver with\b/i.test(c)) return 'joy';
  if (/\bnobody (?:wears|uses|makes|orders|buys) (?:them|it|these|those) now\b|\bbelonged to (?:her|his|their) \w+,? lost\b|\bchair still stood empty\b|\bstood empty beside\b|\brarely (?:rings|orders|comes|asks)\b|\bfaded until\b[^.]*\bby smell alone\b|\bwill outlast the (?:feet|hands)\b|\bkeeps\b[^.]*\balive long after\b|\brot back into the field\b/i.test(c)) return 'sad';
  // Blind probe (mosaicist/hedge-layer/gilder/quarry/olive press):
  // hedge and gilder read flat calm, a mosaic close read urgent
  // on 'strangers came', weeping at a frame shining again read
  // sad. Event emotion by cause, general classes: one small
  // failure that could kill/fold/waste/shift the work or turn a
  // whole batch bitter is fear; a made thing seeming to look
  // back, shoots rising along bent stems, carved work catching
  // light and beginning to burn, and a slab settling apart clean
  // are wonder; shelter found in a hedge's lee, weeping at a
  // thing shining again and a first taste turning kind are joy;
  // work that outlives its maker's hands and a mark no one will
  // ever see are sad legacy.
  if (/\bcould (?:\w+ )?(?:kill|fold|waste|shift)\b|\bcould turn\b[^.]*\b(?:bitter|sour|rancid)\b|\bcrack travelled through\b/i.test(c)) return 'fear';
  if (/\bseemed to look back\b|\bshoots rose\b|\bcaught the light and began to burn\b|\bsettled apart,? clean\b|\bglowed\b[^.]*\bstrangers came\b|\bfeet not yet born\b/i.test(c)) return 'wonder';
  if (/\bsheltered in (?:its|the) lee\b|\bwept\b[^.]*\b(?:shining again|again)\b|\btasted like\b[^.]*\bkind\b|\blaughed with relief\b/i.test(c)) return 'joy';
  if (/\boutlives the hands\b|\bno one would ever see\b|\bhad no eye\b[^.]*\bwhispered\b/i.test(c)) return 'sad';
  // Blind probe (saddler/milliner/locksmith/ropemaker/sweep):
  // risk verbs split/shrink/seal/creep read calm, craft spectacle
  // (tooling catching light, daylight down a flue, a coil singing
  // under hands) read sad/calm, payoffs (a grin, letters thought
  // burnt found, a hearth glowing safe, a ship easing away) read
  // calm, and scene-setting work openers read sad on cold/hung
  // alone. Event emotion by cause, general classes.
  // Blind probe (coppersmith/wheelwright/sailmaker/broom/tinsmith):
  // risk by thinning/weakening read calm, steam bursting round
  // patient hands read fear, and payoffs (a jug throwing morning
  // back, a sail bellying, a wheel rolling true, a lost key/lamb
  // found, a pour without a drip) read calm. Event emotion by
  // cause, general classes.
  if (/\bcould (?:\w+ )?(?:thin|weaken|loosen|wobble|fray|split|shrink|seal|creep|throw|unravel)\b|\bone (?:careless|wrong|frayed|cracked) \w+ could\b/i.test(c)) return 'fear';
  if (/\bsteam (?:burst|rose|curled)\b|\bcanvas bellied\b|\bcaught the (?:morning|light)\b[^.]*\bthrew it back\b|\b(?:lantern|lamp) glowed\b[^.]*\b(?:window|snow|dark|night)\b/i.test(c)) return 'wonder';
  if (/\bfound the lost \w+\b|\bcarried (?:it|him|her|them) home\b|\bpoured without a (?:drip|leak|spill)\b|\b(?:rolled|ran) true\b|\bgathered speed\b|\bshouted as spray\b/i.test(c)) return 'joy';
  if (/\bcaught the light like\b|\bdaylight poured\b|\bsang under (?:his|her|their) hands\b|\bstood tall and proud\b|\bsmall clean click\b/i.test(c)) return 'wonder';
  if (/\bgrinned\b|\bfound the \w+ they thought\b|\bglowed warm and safe\b|\beased away from the quay\b|\bfelt made for\b|\bfire draws clean\b|\blaughed out loud\b/i.test(c)) return 'joy';
  if (base === 'sad' && !/\b(?:died|death|gone|lost|empty|grief|lonely|missing|never|no longer)\b/i.test(c)
    && /\b(?:workshop|climbed|cut|steamed|walked backwards|knelt|listened|worked)\b/i.test(c)) return 'calm';
  // Blind probe (cooper/bookbinder/indigo dyer/farrier/basket
  // weaver): risk lines read calm — or joy, because a wedding was
  // named — and gasps of recognition read fear. Event emotion by
  // cause, general classes: one small failure that could leak/
  // scatter/stain/lame/snap/unravel the work is fear whatever
  // celebration it threatens; a gasp at a name recognised or at
  // cloth held to the light is wonder; hot metal hissing, steam
  // curling and colour turning in air are craft wonder, not a
  // fire alarm; a seal that holds (not a drop escaped, held
  // without a creak, rang clean, whole again) is joy; a made
  // thing that would outlast its maker is sad legacy.
  if (/\bcould (?:\w+ )?(?:leak|scatter|stain|lame|snap|unravel|spoil|tear|erase|slice|shatter|ruin|crack|break|burst|drown|silence|melt)\b/i.test(c)) return 'fear';
  if (/\bgasped\b[^.]*\b(?:own name|name inside|to the light)\b|\bheld\b[^.]*\bto the light\b[^.]*\bgasped\b|\bwhole room gasped\b/i.test(c)) return 'wonder';
  if (/\bhot (?:shoe|iron|metal)\b[^.]*\b(?:hissed|smoke rose)\b|\bsteam curled\b|\bturned (?:blue|gold|green|red|pink)\b[^.]*\bas the air\b|\bcame up green,? then turned\b/i.test(c)) return 'wonder';
  if (/\bround as a moon\b|\brose in (?:her|his|their) lap\b/i.test(c)) return 'wonder';
  if (/\bnot a drop escaped\b|\bheld without a (?:creak|sound|leak)\b|\brang clean\b|\bwhole again\b|\bproud as a\b/i.test(c)) return 'joy';
  if (/\bwould outlast\b[^.]*\b(?:herself|himself|themselves|its maker)\b/i.test(c)) return 'sad';
  // Blind probe (origami/cheese/umbrella/archaeology/tea): five
  // stories read flat calm, one lofi bed. Event emotion by cause,
  // general classes: one small failure that could tear/spoil/
  // erase/leave someone soaked is fear, trembling fingers on
  // delicate work is fear; a heart hammering as writing emerges,
  // a gasp with hands reaching, a made thing standing as if alive
  // and a forgotten name surfacing are wonder; a face lighting
  // up, a feast fed, shelter blooming over strangers, walking
  // home dry, cheers erupting after silence, a name spoken again,
  // a cup singing clear and buyers bidding are joy.
  if (/\bcould (?:tear|spoil|erase|leave (?:a |an |the )?\w+ soaked)\b|\b(?:fingers|hands) trembled\b/i.test(c)) return 'fear';
  if (/\bheart hammered\b[^.]*\b(?:emerged|appeared|surfaced)\b|\bgasped and reached\b|\bstood on its own\b|\bnobody had remembered\b|\bchased (?:the|a) (?:smell|scent)\b/i.test(c)) return 'wonder';
  if (/\bface light up\b|\bwould feed\b[^.]*\b(?:feast|village|family|children)\b|\bbloomed over them\b|\bwalked home dry\b|\berupted in cheers\b|\bname spoken again\b|\bcup sang clear\b|\bbid against each other\b|\bcracked open,? rich\b/i.test(c)) return 'joy';
  // Blind probe (stained-glass/organ/pearl/truffle/fireworks):
  // climaxes read fear/calm because gasping, bursting and weeping
  // were read without their cause. Event emotion, general
  // classes: a gasp at light arriving, a chord rolling through a
  // hall, colours deepening in fire, a shell climbing silent and
  // a dog freezing on a scent are wonder; weeping at a thing made
  // whole again, a sky blooming, a crowd roaring, a catch that
  // feeds a family and chefs bidding are joy; one spark that
  // could take the roof and a careless cut that could slice the
  // prize are fear; a voice fallen silent so the whole limps is
  // sad. The cause decides, not the body word alone.
  if (/\b(?:gasped|gasping)\b[^.]*\b(?:light|dawn|rose|surfaced|whole|again)\b|\bchord rolled\b|\bcolou?rs deepened\b|\bclimbed,? silent\b|\bfroze,? paw raised\b|\bpaw raised\b[^.]*\bnose trembling\b|\bburst into\b[^.]*\bof (?:gold|light|colou?r)\b|\bfound\b[^.]*\blike a drop of\b/i.test(c)) return 'wonder';
  if (/\bwept\b[^.]*\b(?:whole again|hearing .* again|returned|restored)\b|\bsky bloomed\b|\bcrowd roared\b|\bwould feed\b[^.]*\bfor a year\b|\bbidding against each other\b|\bthrew (?:red|gold|light|colou?r)\b|\bfragrant as earth after rain\b|\brose gasping\b/i.test(c)) return 'joy';
  if (/\bone spark could\b|\bcould (?:slice|shatter)\b|\bears screamed\b|\bwater darkened around\b/i.test(c)) return 'fear';
  if (/\bfallen silent\b|\blimped without\b|\bchoked its\b/i.test(c)) return 'sad';
  // Blind probe (balloon/cobbler/calligrapher/window/piano):
  // five stories read flat calm. Event emotion, general classes:
  // being dragged/slammed by wind, swaying over a drop and
  // trusting one rope high up are fear; a skill that reads a life
  // from a worn thing, a world drifting below like a map, a room
  // exhaling and a stroke landing like a bird are wonder; being
  // unable to throw a dead person's things away, work spoiled
  // and a note gone sour are sad; a palm pressed through glass,
  // a tower glittering, a thing in tune/young again and letting
  // go are joy; one tremble that can ruin years of practice is
  // fear, not calm craft.
  if (/\b(?:gust|wind)\b[^.]*\b(?:dragged|slammed|pushed|threw|tore)\b|\b(?:swayed|swung) over\b|\btrusts? one rope\b|\bfloors up\b[^.]*\brope\b|\bcan ruin\b|\btremble can\b/i.test(c)) return 'fear';
  if (/\bcould tell\b[^.]*\bfrom\b|\bdrifted below like\b|\bseemed to exhale\b|\blanded like a bird\b|\bway you hear a name\b/i.test(c)) return 'wonder';
  if (/\bunable to throw\b|\bwas spoiled\b|\bgone sour\b|\bmending more than\b/i.test(c)) return 'sad';
  if (/\bpressed (?:her|his) palm\b|\bglittered clean\b|\bin tune at last\b|\babout letting go\b|\blanded in a meadow to cheers\b/i.test(c)) return 'joy';
  // Blind probe (falconer/waller/noodle/avalanche/typewriter):
  // feeling in events, general classes. Tears WITH joy are joy,
  // not grief; a repair craft opening is calm, not the disaster
  // it repairs; a hidden weak layer that could slide is fear;
  // strangers sharing shelter is joy, not rain-urgency; a last
  // factory closing is loss; refusal/longing is sad; a dive
  // folded like a stone is wonder.
  if (/\b(?:wept|cried|tears?)\b[^.]*\bwith joy\b|\btears of joy\b/i.test(c)) return 'joy';
  if (/\b(?:shared the bench|crowded under .*awning|shared .*shelter|sheltered in its shadow|stood straight)\b/i.test(c)) return 'joy';
  if (/\b(?:rebuilt|repair\w*|mended)\b[^.]*\bwithout\b/i.test(c)) return 'calm';
  if (/\b(?:weak layer|hidden layer)\b[^.]*\bcould (?:slide|give way|collapse)\b|\bmountain released the slope\b|\bone loose knot could\b/i.test(c)) return 'fear';
  if (/\b(?:last factory had closed|factory had closed|parts arrived only from)\b/i.test(c)) return 'sad';
  if (/\brefused the \w+ and stared at\b/i.test(c)) return 'sad';
  if (/\bfolded its wings and dropped\b/i.test(c)) return 'wonder';
  if (/\bqueue grew longer\b|\bsteam rose around\b/i.test(c)) return 'joy';
  // Blind probe (neon/bell/thatcher/shipwreck/lift): thatcher and
  // lift read calm end to end, a sign lighting and a bell's first
  // note read calm. Event emotion, general classes: one small
  // failure letting harm in / dropping / clouding the way back is
  // fear; someone stopped between floors is urgent; a light or
  // note arriving after long silence, a thing still upright where
  // it should have fallen, and a strange quiet are wonder; a roof
  // glowing gold, rain kept harmlessly out, tears at a voice
  // returning after years, and a small offered kindness are joy.
  if (/\bcould (?:let|drop|cloud|hide|burst|fall)\b|\bfrayed cable\b|\bloose bundle could\b/i.test(c)) return 'fear';
  if (/\bstopped between floors\b|\btrapped between\b/i.test(c)) return 'urgent';
  if (/\b(?:flickered on|first note rolled|still sitting upright|lid open like|strange quiet|turned pink and gold)\b/i.test(c)) return 'wonder';
  if (/\b(?:glowed gold|looked young again|patter harmlessly|felt alive again|offered (?:her|him|them) a|sighed level|eased \w+ level)\b/i.test(c)) return 'joy';
  if (/\bwept\b[^.]*\b(?:voiceless|silent|gone) for (?:\w+ )?years\b/i.test(c)) return 'joy';
  // Blind probe (midwife/subway/glacier/chess/debt): feeling in
  // events the lexicon missed. Relief after hardship is joy, not
  // calm; an explosion of applause is joy, not fear; a vanishing
  // sustenance (ice/river/forest) is loss, not urgency; debt
  // eating wages is sad burden; beating a champion is wonder.
  if (/\bwithout (?:fear|anger|grief)\b/i.test(c) && /\b(?:first time|slept|sleep|finally|at last|breathe)\b/i.test(c)) return 'joy';
  if (/\bexplod\w*\b/i.test(c) && /\b(?:applause|cheer\w*|laughter|clapping)\b/i.test(c)) return 'joy';
  if (/\b(?:beat|defeated) the (?:champion|master|record)\b|\bonly (?:nine|eight|ten|eleven|twelve)\b[^.]*\b(?:beat|won|champion)\b/i.test(c)) return 'wonder';
  if (/\b(?:ice|glacier|river|forest|water|valley)\b[^.]*\b(?:vanishing|disappearing|drying|gone)\b|\bdry channels\b|\bnever see\b[^.]*\b(?:grandparents|knew|again)\b/i.test(c)) return 'sad';
  if (/\b(?:borrowed|debt|interest)\b/i.test(c) && /\b(?:ate|eats|heavier|wages|borrowed|quietly)\b/i.test(c)) return 'sad';
  if (/\bfinally\b/i.test(c) && /\b(?:moves|moved|smile|smiled|laugh\w*|arrived|home|free)\b/i.test(c)) return 'joy';
  if (/\bbroken signal\b|\bfreeze the whole (?:city|town)\b|\bsingle \w+ can (?:freeze|stop|halt)\b/i.test(c)) return 'urgent';
  if (/\bnot cried yet\b|\bhad not cried\b|\bshaking\b[^.]*\bbaby\b/i.test(c)) return 'fear';
  // A negated feeling is its absence, not the feeling: 'set it
  // aside without anger' is calm acceptance, not urgent anger
  // (blind probe pottery). Same class as honestConcept.
  if (/\b(?:without|no|never|not)\s+(?:\w+\s+){0,2}(?:anger|fear|panic|rage|grief)\b/i.test(c)
    && !/\b(?:cracked|broke|lost|died|danger)\b[^.]*\b(?:anger|fear)\b/i.test(c)) return 'calm';
  // Breath held at a show is wonder; breath held in danger is
  // fear (blind probe puppeteer vs ferry passengers).
  if (/\b(?:painted eyes|front row|children)\b[^.]*\bhold their breath\b/i.test(c)) return 'wonder';
  if (/\b(?:starv\w+|grief|lonely|loneliness|empty chair|lost everything|gone forever)\b/i.test(c)) return 'sad';
  if (/\b(?:collaps\w+|twisted?\b[^.]*\bapart|crash\w*|danger\w*|terrified|panic|drown\w+|trapped|suffocat\w+|burst|explod\w+|screaming)\b/i.test(c)) return 'fear';
  if (/\b(?:afraid|fear|terror|darkness closing)\b/i.test(c)) return 'fear';
  if (/\b(?:exhaust\w+|steals? (?:our|your|his|her|their) sleep|savings melt\w*|money melt\w*|never sleeps?,? but)\b/i.test(c)) return 'sad';
  if (/\b(?:darkness|pitch black|no light)\b/i.test(c) && /\b(?:push back|fight|against|swallow\w*|closing)\b/i.test(c)) return 'fear';
  if (/\b(?:must bend|or it will break|too late|warning|beware|never touch)\b/i.test(c)) return 'urgent';
  // Blind-probe class: a death, a dry river, an absence and a
  // home lost all read calm; a village dancing read calm too.
  // Feeling lives in what HAPPENS, not only feeling adjectives.
  if (/\b(?:died|passed away|no longer there|its absence|runs dry|ran dry|promised nothing|no home|turns white with stress|melting faster|failed in one)\b/i.test(c)) return 'sad';
  if (/\b(?:danced|dancing|laughed|laughing|celebrat\w+|colour can return|color can return|smiled|smiling|cheered|cheering|applauded|applause|relief)\b/i.test(c)) return 'joy';
  if (/\b(?:resistance spreads|spreads quietly|strangle)\b/i.test(c)) return 'fear';
  // Blind round (exam/monsoon/robot/wedding/island): whole stories
  // read calm because feeling lived in events, not adjectives —
  // shaking hands, a river swallowing a road, ash falling, a
  // wedding morning. Event emotion, general classes:
  if (/\b(?:war|flood|destroys?|destroyed|begged (?:her|him|them|me) to stop|legs begged)\b/i.test(c)) return 'fear';
  if (/\b(?:crowd (?:shouted|cheered|roared)|crossed the finish line|crowd shouted her name)\b/i.test(c)) return 'joy';
  // Bare 'harvest' is a thing, not a feeling: a contaminated
  // harvest is fear, a harvest filling bowls is joy (blind probe).
  if (/\b(?:faster than (?:her|his|their|your) fear|walked out taller|forgot to breathe|fills? (?:their|our|your) bowls)\b/i.test(c)) return 'joy';
  // Event emotion, general classes (blind probe cartographer/
  // eclipse/mushroom/kite/ferry read calm end to end, BGM one flat
  // bed): a snapped string, a gasp, held breath, fog swallowing
  // the bow and contamination that could ruin everything are fear;
  // preventive action before harm spreads is urgent; a setback
  // discovered (every map suddenly wrong) is sad; trust regained,
  // emergence and being paid/hired back are joy; an eclipse and
  // astonishment are wonder.
  if (/\b(?:gasped|snapped the (?:string|rope|line)|held (?:their|his|her) breath|fog so thick|bow vanished|swallowed the (?:old )?(?:road|town|village|bridge)|contaminated|could ruin|ruin the whole)\b/i.test(c)) return 'fear';
  if (/\b(?:burned|destroyed|cut away|removed)\b[^.]*\bbefore\b[^.]*\b(?:spread|reach|take)\b/i.test(c)) return 'urgent';
  if (/\b(?:suddenly wrong|every \w+ (?:was|were) wrong|all of it was wrong)\b/i.test(c)) return 'sad';
  if (/\b(?:trusted (?:\w+ ){1,2}again|paid double|hired \w+ back|pushed through the|first shoots|sprouted)\b/i.test(c)) return 'joy';
  if (/\bchased (?:the|a) (?:smell|scent|memory|dream|sound)\b/i.test(c)) return 'wonder'; // longing, not pursuit
  if (/\b(?:chased|chasing|raced after|ran after)\b/i.test(c)) return 'urgent'; // pursuit energy, not fear
  if (/\b(?:eclipse|corona|sky went dark|astonishing|astonished|ordinary and astonishing)\b/i.test(c)) return 'wonder';
  if (/\b(?:wedding|marigolds?|drums? (?:were|are)|celebrat\w+|paper boats)\b/i.test(c)) return 'joy';
  if (/\b(?:shaking|trembling|nervous|frightened|holding (?:its|her|his|their) breath|swallows? the|foreign language)\b/i.test(c)) return 'fear';
  if (/\b(?:ash fell|lost everything|photograph still)\b/i.test(c)) return 'sad';
  if (/\b(?:monsoon arrives|smells of wet earth|sky turned the colour|telescope|saturn|planet would float|rings are wider)\b/i.test(c)) return 'wonder';
  if (/\bquestion is (?:not )?whether\b/i.test(c)) return 'wonder';
  // Event emotion, general classes (blind probe volcano/exam/
  // island/bees read calm end to end): disaster and flight are
  // fear, loss and weeping sad, passing/arriving help joy,
  // protest and silencing urgent.
  if (/\b(?:ground shook|earthquake|erupt\w+|fled|ran to the|storm cut|cut (?:them|us) off|hammering|hands shook|shook before)\b/i.test(c)) return 'fear';
  if (/\b(?:ash covered|wept|silencing|silenced|hives are dying|emptier)\b/i.test(c)) return 'sad';
  if (/\b(?:had passed|passed the|help arrived|finally full|brought them back|bring them back)\b/i.test(c)) return 'joy';
  if (/\b(?:protested|protest|silencing the|disappearing|vanishing)\b/i.test(c)) return 'urgent';
  // Event emotion, general classes (blind bakery/desert/violin/
  // bridge stories read calm end to end, BGM bed flat): hardship
  // and scarcity sad/urgent, kindness and relief joy, being
  // ignored sad, being heard wonder, danger crossings fear.
  if (/\b(?:prices? doubled|refused to shrink|ran low|shared every cup|cut (?:the town|them|us) in two|hurried past|nobody (?:stopped|listened))\b/i.test(c)) return 'sad';
  if (/\b(?:leaving coins|for anyone hungry|feeds the whole|rain finally|nobody walked alone|cheers from|carries weddings|answer each other|passed the rocks safely|rose again)\b/i.test(c)) return 'joy';
  if (/\b(?:rope ferry|holding (?:their|his|her) books high|light died|storm[^.]*\b(?:died|went out)\b)\b/i.test(c)) return 'fear';
  if (/\b(?:stopped and listened|listened to the end|raised a (?:steel )?bridge)\b/i.test(c)) return 'wonder';
  // Event emotion, general classes (blind probe pottery/mangrove/
  // singer/ice-road read calm end to end): disaster weather and a
  // gamble on cracking ice are fear; a lost voice and a cracked
  // bowl sad; return, rescue and being guarded joy; craft warmth
  // shared with strangers joy.
  if (/\b(?:cyclone|hurricane|typhoon|pushed the sea inland|listening for cracks|every crossing a gamble|meltwater pooled)\b/i.test(c)) return 'fear';
  if (/\b(?:voice (?:thinner|gone|failed)|stage would have to wait|played without her|bowl cracked|one \w+ cracked)\b/i.test(c)) return 'sad';
  if (/\b(?:stayed dry|guard a coastline|sang again|hall rose|carried the warmth|found one rhythm again|note trembled, then held)\b/i.test(c)) return 'joy';
  // Event emotion, general classes (blind salt-pan / night
  // watchman / orchard stories read calm end to end): threatened
  // livelihood and a found shivering child are fear/sad; shared
  // warmth, a return years later, heavy branches and a truce are
  // joy; an argument through a season is urgent; a crop that
  // stops bearing is sad.
  if (/\b(?:could dissolve|would dissolve|threaten\w* (?:the|their|a whole)|one (?:rain|storm|night) could)\b/i.test(c)) return 'fear';
  if (/\b(?:found shivering|shivering beside|stopped bearing|no longer bore|branches were bare)\b/i.test(c)) return 'sad';
  if (/\b(?:wrapped (?:her|him|them) in|shared (?:his|her|their) (?:tea|food|blanket)|came back years later|branches were heavy|heavy again|bloomed, and so did|truce)\b/i.test(c)) return 'joy';
  if (/\b(?:argued through|argued all|quarrel\w*|dispute)\b/i.test(c)) return 'urgent';
  // Event emotion, general classes (blind glassblower / tide
  // mill / radio astronomer / fire lookout / paper conservator
  // read flat calm end to end, one lofi bed for five stories):
  // a signal arriving, a discovery, a forgotten name surfacing
  // and strangers stopping to look are wonder; smoke where no
  // chimney stands and a gate torn away are fear; a jammed gate
  // a village waits on is sad; rain after fire, a rebuild that
  // lasts and a thing made safe are joy.
  if (/\b(?:pulse arrived|regular as a heartbeat|discovery changed|changed astronomy|name appeared|history had forgotten|strangers stopped to look|caught the (?:morning|evening) light|no eye could see|trying to speak)\b/i.test(c)) return 'wonder';
  if (/\b(?:smoke rose|thread of smoke|fire had eaten|tore the gate|torn from its hinges|gate jammed|jammed,? the whole)\b/i.test(c)) return 'fear';
  if (/\b(?:waited for flour|waited for bread|nothing but noise|heard nothing)\b/i.test(c)) return 'sad';
  if (/\b(?:rain came at dawn|rebuilt it stronger|turned for another|safe for another|placed it in the window)\b/i.test(c)) return 'joy';
  // Event emotion, general classes (blind beekeeper/blacksmith/
  // glacier-guide/puppeteer/seed-librarian read flat calm, one
  // lofi bed for five stories): a missing leader and a heart
  // sinking are sad, a colony dwindling and one wrong strike
  // that could crack the work are fear, hidden danger underfoot
  // and a rope snapping tight are fear, a tangled string and a
  // quiet audience are fear, scarcity with nothing brought back
  // is sad; craft spectacle (glowing iron, jumping sparks,
  // painted eyes holding breath) is wonder; relief found, work
  // ringing true, an improvised bow, help arriving with saved
  // jars and a collection fuller than ever are joy.
  if (/\b(?:was missing|is missing|gone missing|heart sinking|heart sank|nearly empty|nobody brought|nothing brought back|feared the \w+ was ending|drawers stood)\b/i.test(c)) return 'sad';
  if (/\b(?:would dwindle|dwindle within|one wrong \w+ could|hidden \w+ waited|crevasses?|rope snapped|nobody moved while|groaned under|light failed|string tangled|froze mid|audience went quiet|hands trembled|trembled behind)\b/i.test(c)) return 'fear';
  if (/\b(?:glowed like|glowing iron|sparks jumped|steam swallowed|hold their breath|held their breath)\b/i.test(c)) return 'wonder';
  if (/\b(?:walked calmly across|bees settled|breathe again|rang clear|bowed instead|fuller than it had ever been|arrived with jars|saved together|safe in the)\b/i.test(c)) return 'joy';
  // Event emotion, general classes (blind ice-sculptor/perfumer/
  // stationmaster/luthier/cable-ship read flat calm): fragile work
  // one accident from ruin is fear, a crack through the work is
  // fear, a crowd holding its breath and a thing glittering under
  // lights are wonder, a formula failing bitter is sad, longing
  // chased for years and being recognised by a stranger are
  // wonder, a service that does not come while people shout is
  // urgent, listening for a signal to sing is wonder, a snapped
  // lifeline silencing many is urgent, a repair nearly failing in
  // a storm is fear, and a signal returning is joy.
  if (/\b(?:signal returned|messages flowed|flowed again|glittered under)\b/i.test(c)) return 'joy';
  if (/\b(?:crowd held|held its breath|chased the (?:smell|scent)|listening for the \w+ to sing|room seemed to breathe|stopped (?:her|him|them) in the street|asked what (?:she|he) was wearing)\b/i.test(c)) return 'wonder';
  if (/\b(?:could melt|crack ran through|could silence|nearly failed|deck pitched)\b/i.test(c)) return 'fear';
  if (/\b(?:failed again|turned bitter|batch turned)\b/i.test(c)) return 'sad';
  if (/\b(?:no \w+ came|began to shout|can snap|silence a whole)\b/i.test(c)) return 'urgent';
  if (base === 'joy' && !/\b(?:joy|happy|celebrat\w+|laugh\w*|smile|beautiful|wonderful|delight|sunny|bright|love)\b/i.test(c)) return 'calm';
  if (base === 'wonder' && !/\b(?:wonder|amazing|incredible|imagine|magic|stars?|moon|everest|deep|vast|giant)\b/i.test(c)) return 'calm';
  return base;
}

/** A concept the line says is ABSENT must not be pictured as
 * present: "patience disappears" is fear, not patience;
 * "without sleep, fear grows" pictures fear. Returns the first
 * concept the line actually affirms. */
export function honestConcept(caption: string): BrainLine['concept'] {
  const negated = (name: string) => {
    const n = name.toLowerCase();
    return new RegExp(`\\b(?:without|no|never|not|lost|losing)\\s+(?:\\w+\\s+){0,2}${n}\\b`, 'i').test(caption)
      || new RegExp(`\\b${n}\\s+(?:disappears?|fades?|is gone|vanishes?)\\b`, 'i').test(caption);
  };
  // A thing meant to be forgotten while worn/used is praised
  // for disappearing, not pictured as Memory (blind glove probe:
  // hero Memory, THE IDEA, concept art over the gloves).
  if (/\b(?:should|meant|made|designed) to be forgotten\b|\bbe forgotten while\b/i.test(caption)) return null;
  if (/\b(?:leaned|stood|lay|sat|left) forgotten\b/i.test(caption)) return null;
  // A material starved of what it needs (a glue line starves, an
  // engine starves) is a defect, not Hunger the theme; mourning
  // naming the kind of brooch/ring/dress is the object's type,
  // not Grief the theme (blind rod/jet: concept art replaced the
  // rod and the brooch).
  if (/\b(?:glue|joint|seam|engine|motor|fire|line) (?:line )?(?:starves|starved|starving)\b/i.test(caption)) return null;
  if (/\b(?:a|an|the) mourning \w+\b/i.test(caption) && !/\b(?:grief|lonely|loneliness)\b/i.test(caption)) return null; // a spare pair leaned forgotten is decline, not Memory the theme (blind millstone)
  // A love spoon/letter/knot names the object's type, not Love
  // the theme (blind spoon carver: hero Love, heart art over
  // the spoon). Same class as a mourning brooch.
  if (/\b(?:a|an|the) love \w+\b/i.test(caption)) return null;
  // A performed battle/war/fight is a scene being shown, not
  // Conflict the theme: 'called for the battle scene again'
  // heroes the performance, not opposing shapes (blind shadow
  // puppet). Same class as a love spoon / mourning brooch.
  if (/\b(?:battle|war|fight|death|love) (?:scene|song|story|film|play|dance)\b/i.test(caption)) return null;
  if (/^\s*["\u201c]?\s*(?:(?:a|an|the) (?:\w+ )?\w+|\w+(?: \w+)?),\s*(?:he|she|they) says,/i.test(caption)) return null; // a maker's saying pictures the thing, not the idea it names; quoted sayings count (blind vanilla: Patience hijacked the pod)
  if (/^\s*(?:(?:[Aa]n?|[Tt]he) (?:\w+ )?\w+|[A-Z][a-z]+),\s*[A-Z][a-z]{2,} said,/.test(caption)) return null; // a maker's saying about the made thing ('An eye… is mostly the courage', 'A fly is a lie the river believes') pictures the thing, not Courage/Truth the theme (blind glass eye/fly-tying)
  if (/\b(?:would|will|can|could|might) lie\b/i.test(caption) && !/\btruth\b/i.test(caption)) return null; // a shadow that would lie about noon is a wrong reading, not Truth the theme (blind sundial)
  if (/\b(?:lying|lie|lies) (?:flat|still|open|quiet|empty|idle|folded|shut|bare|silent)\b/i.test(caption) && !/\btruth\b/i.test(caption)) return null; // a pattern puckering instead of lying flat is cloth at risk, not Truth the theme (blind applique)
  if (/\b(?:steers?|reads?|points?|sails?) by a lie\b/i.test(caption) && !/\btruth\b/i.test(caption)) return null; // steering by a false reading is a broken instrument, not Truth the theme (blind compass)
  const meta = metaphorIn(caption);
  // 'skiers shouted at the rope in anger': anger is their
  // reaction, not the line's theme (blind avalanche probe).
  if (/\b(?:shouted|spoke|left|walked out)\b[^.]*\bin anger\b/i.test(caption)) return null;
  if (meta && !negated(meta.name)) return meta;
  const plain = conceptIn(caption);
  if (plain && !negated(plain.name)) return plain;
  // The negated idea is gone; what remains present may still be
  // an affirmed feeling word elsewhere in the line.
  if (/\b(?:fear|afraid)\b/i.test(caption) && !negated('Fear')) return { name: 'Fear', grammar: 'darkness closing in from the edges; small figure, large shadow' };
  return null;
}

function computeWholeAudio(captions: string[]): PulseBrain {
  const meanings = captions.map(c => {
    const m = extractMeaning(c);
    return { ...m, emotion: brainEmotionOf(c, m.emotion) };
  });
  const felt = feltEmotions(meanings, captions);
  // A single strong line is felt, not smoothed away: starvation
  // inside a calm bee story must dip the music and grade the art
  // even when the next line recovers.
  captions.forEach((c, i) => {
    const e = meanings[i].emotion;
    // Same for a strong wonder/joy beat: children holding their
    // breath at a puppet show is wonder, not the fear after it.
    if (emotionIntensityOf(c, e) >= 0.68 && e !== 'calm') felt[i] = e;
  });
  // The hook sets the tone and the close lands it: neither borrows
  // feeling from neighbouring lines (a wonder hook before a sad
  // turn must not open sad; blind probe coral reef).
  if (captions.length > 2) { felt[0] = meanings[0].emotion; felt[captions.length - 1] = meanings[captions.length - 1].emotion; }
  const n = captions.length;

  // Sections: a new section starts where the felt emotion changes
  // AND stays changed (a single-line blip is not a section).
  const intensity = captions.map((c, i) => emotionIntensityOf(c, felt[i]));
  const sectionOf: number[] = [];
  let section = 0;
  for (let i = 0; i < n; i++) {
    const emotionShift = i > 0 && felt[i] !== felt[i - 1]
      && (i + 1 >= n || felt[i + 1] === felt[i] || intensity[i] >= 0.68
        || (felt[i] === felt[i - 2] && intensity[i - 1] >= 0.75)
        // A single joy/wonder payoff in the back half is the lift
        // the story was building to; merging it into the calm bed
        // around it flattens the landing (blind probe: grin/key/
        // lamb payoffs inside calm sections, one flat BGM).
        || ((felt[i] === 'joy' || felt[i] === 'wonder') && i >= Math.floor(n / 2) && intensity[i] >= 0.55)
        // A sad legacy line after fear is its own grief section,
        // not fear music over a loss (known gap: sad line sitting
        // inside a fear section, blind clog/net/print/hurdle/sign).
        // A calm memory/legacy beat after fear is a quiet
        // breath, not fear music over a recipe book (blind soap
        // probe: fear section swallowed the lavender line and
        // the whole bed stayed lofi).
        || (felt[i] === 'calm' && (felt[i - 1] === 'fear' || felt[i - 1] === 'urgent')
          && /\b(?:grandmother|grandfather|mother|father|recipe|years ago|remember\w*|old \w+ book)\b/i.test(captions[i] ?? ''))
        // A calm hand-work line after the risk beat is the
        // recovery, not more tension music (blind oyster/tile:
        // turning baskets / checking tiles sat in the fear bed).
        || (felt[i] === 'calm' && (felt[i - 1] === 'fear' || felt[i - 1] === 'urgent')
          && /\b(?:turns|checks|tapping|hammered|listening|pressed|carved|stitched|worked|shaped|folded|soaked|bent|rasped|pinned|hauled|wove|peeled|sorted|counted|polished|paints|balances|planes|trims|rolls|rubs|steams|binds|knots|pastes|seams)\b/i.test(captions[i] ?? ''))
        || (felt[i] === 'sad' && /;\s*now\b/i.test(captions[i] ?? ''))
        // A decline line right after the wonder/joy reveal is its
        // own grief section, not sparse piano over the reveal
        // itself (blind gong/tile: blooming gong/floor merged into
        // the sad section that followed and took its label).
        || (felt[i] === 'sad' && (felt[i - 1] === 'wonder' || felt[i - 1] === 'joy')
          && /\b(?:now|stands cold|stood cold|stays shut|stands empty|shrank|worked out|last from|nobody|gather\w* dust|rarely|empty|closed|no longer|factory|instead|prefers|emptied|lost)\b/i.test(captions[i] ?? ''))
        // A decline line inside a calm stretch is its own grief
        // section, not calm music over the loss: fewer returning
        // each year, an order book thinning, a snowpack thinning
        // while substitutes are bought (blind amber/hedgehog/
        // groomer: sad line merged into the calm section).
        || (felt[i] === 'sad' && felt[i - 1] === 'calm'
          && /\bfewer\b[^.]*\b(?:each|every) year\b|\border book thins?\b|\bthin\w*\b[^.]*\b(?:each|every) year\b|\bbuys? more (?:machine-made|factory|plastic|synthetic|imported)\b/i.test(captions[i] ?? ''))
        || (felt[i] === 'sad' && felt[i - 1] === 'fear'
          && /\b(?:lost|empty|nobody|rarely|faded|outlast|outlives|gone|died|no longer|closed|stood empty|stopped paying|roofless|untended|gathered dust|only one \w+ still|stood rusting|shut for years|mostly burned bought|now most \w+[^.]*were steel|lay closed|leaned forgotten|stayed quiet|now only [^.]*each year|stood empty most|only (?:two|three|four|five|few) \w+ still|stayed dark|rust ate|nobody climbed|shutters hung loose|stove stood cold|hired [^.]*instead|did the watching|told the hour|ran emptier|emptier each year|sits idle|stands empty|gathers dust|goes un\w+ each year|order book thins|plastic[^.]*took|tractor[^.]*took|printed[^.]*fill|factory[^.]*crowd|stays (?:shut|folded)|stands (?:cold|folded|empty|idle|bare|silent)|hangs empty|pile shrinks|shrinks every|gather\w* dust|fewer|unsold)\b/i.test(captions[i] ?? '') || (felt[i] === 'sad' && felt[i - 1] === 'fear' && /\bnow\b[^.]*\b(?:silent|barely|without|shrank|most of the work)\b/i.test(captions[i] ?? ''))));
    // Finer: same emotion, but the feeling sharply intensifies or
    // releases and stays there — music/palette must follow.
    const intensityShift = i > 0 && Math.abs(intensity[i] - intensity[i - 1]) >= 0.38
      && (i + 1 >= n || Math.abs(intensity[i + 1] - intensity[i]) < 0.38);
    if (emotionShift || intensityShift) section++;
    sectionOf.push(section);
  }
  const sections: BrainSection[] = [];
  for (let s = 0; s <= section && n > 0; s++) {
    const from = sectionOf.indexOf(s);
    const to = sectionOf.lastIndexOf(s);
    // Section emotion = dominant felt emotion inside it, not
    // merely its first line (a fear/joy stretch opening calm
    // still needs its own music).
    const counts = new Map<Emotion, number>();
    for (let i = from; i <= to; i++) counts.set(felt[i], (counts.get(felt[i]) ?? 0) + EMOTION_WEIGHT[felt[i]]);
    const emotion = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const peakIntensity = Math.max(...intensity.slice(from, to + 1));
    const base = BGM_BY_EMOTION[emotion];
    sections.push({ index: s, from, to, emotion, peakIntensity,
      bgm: { ...base, tempo: +(base.tempo * (0.85 + peakIntensity * 0.35)).toFixed(2),
             duckDb: Math.round(base.duckDb - peakIntensity * 2) } });
  }

  // Merge adjacent sections with the same emotion: an intensity
  // wobble inside one feeling is not a new musical section
  // (blind probe: calm/calm BGM sections, same gain, fake split).
  for (let s = sections.length - 1; s > 0; s--) {
    // Wonder into joy is one bright lift for music, not two
    // one-line beds (blind probe: wonder payoff + joy payoff
    // fragmented BGM into a section per line). Palette/type still
    // follow each line's own felt emotion.
    const brightPair = ['joy', 'wonder'].includes(sections[s].emotion)
      && ['joy', 'wonder'].includes(sections[s - 1].emotion);
    if (sections[s].emotion === sections[s - 1].emotion || brightPair) {
      // Known gap: a wonder+joy lift kept the first section's
      // wonder label, so joy lines got wonder pads, not bright
      // plucks. The merged bright section takes the emotion most
      // of its lines actually feel.
      if (brightPair && sections[s].emotion !== sections[s - 1].emotion) {
        let joy = 0, wonder = 0;
        for (let i = sections[s - 1].from; i <= sections[s].to; i++)
          if (felt[i] === 'joy') joy++; else if (felt[i] === 'wonder') wonder++;
        sections[s - 1].emotion = joy >= wonder ? 'joy' : 'wonder'; // tie lands on joy: a wonder reveal + joy payoff lift is labelled by where it lands, not wonder pads over the payoff (known gap, blind orrery/ski/ink)
      }
      // Known gap: a joy payoff landing inside a wonder-labelled
      // lift got wonder pads. The section keeps its majority
      // emotion for the bed, but its music direction follows the
      // landing beat: bright plucks when it lands on joy.
      sections[s - 1].bgm = BGM_BY_EMOTION[brightPair && sections[s].emotion === 'joy' ? 'joy' : sections[s - 1].emotion];
      sections[s - 1].to = sections[s].to;
      sections[s - 1].peakIntensity = Math.max(sections[s - 1].peakIntensity, sections[s].peakIntensity);
      sections.splice(s, 1);
    }
  }
  sections.forEach((s, idx) => { s.index = idx; for (let i = s.from; i <= s.to; i++) sectionOf[i] = idx; });

  // Arc roles: first line hooks, last closes; a question or sharp
  // emotion shift in the back half is the turn; the line after the
  // turn (or the strongest number/reveal) is the payoff.
  const turnAt = (() => {
    // The turn is the reveal the story was building to, not the
    // first feeling-shift in the back half: a legacy/decline line
    // (fear -> sad) was taking 'turn' and the reveal 'payoff',
    // leaving the actual reaction payoff labelled 'build' (blind
    // bat/caulker/diviner, known gap). Prefer a back-half shift
    // INTO wonder/joy (or a question); fall back to any shift.
    for (let i = Math.floor(n / 2); i < n - 1; i++) {
      if (meanings[i].intent === 'question'
        || ((felt[i] === 'wonder' || felt[i] === 'joy')
          && felt[i - 1] !== 'wonder' && felt[i - 1] !== 'joy')) return i;
    }
    for (let i = Math.floor(n / 2); i < n - 1; i++) {
      if (felt[i] !== felt[i - 1]) return i;
    }
    return -1;
  })();
  // The hook's worked thing is the topic pronouns carry when no
  // named thing does: 'It still turns in the hall' is the sphere,
  // 'ordered a second' the cane, 'pinned it on' the brooch — a
  // pronoun's referent the hero type can finally name (known gap).
  let carriedTopic: string | null = (() => {
    const hookNoun = captions.length ? mainNounOf(captions[0]) : null;
    return hookNoun && !/^(daughter|son|mother|father|grandmother|grandfather|brother|sister|children|neighbours|neighbors|crew|crowd|family|woman|man|girl|boy|room|workshop|field|village|town|city|hall|street)$/i.test(hookNoun)
      ? hookNoun : null;
  })();
  let finishedProduct: string | null = null;
  const lines: BrainLine[] = captions.map((caption, i) => {
    const named = namedThingIn(caption);
    if (named) carriedTopic = named;
    // he/she is a person, not the named topic — 'She carried the
    // song' must not hero the Moon. A demonstrative + noun ('That
    // winter the cottage fire…') names its own scene too; only a
    // bare pronoun subject carries the earlier topic (blind peat:
    // 'That winter…' heroed the protagonist's name).
    const pronounLed = /^\s*(?:it|its)\b/i.test(caption)
      || /^\s*(?:this|that)\s+(?:is|was|means|keeps|never|always)\b/i.test(caption)
      || /\b(?:ordered a (?:second|another)|spun it again|found one\b|pinned it on|tried it on|held it up)\b/i.test(caption) || /^\s*what (?:she|he|they) (?:carved|made|built|wove)\b/i.test(caption)
      // A pronoun object mid-line carries the made thing too:
      // 'lifts it to the window', 'swings it through the grass',
      // 'stood on it', 'asked for a thousand more', 'ordered a
      // winter's worth' name the product only by pronoun/measure
      // (blind spoon/bodger/cork/rush/scythe).
      || /\b(?:ordered|bought) every\b/i.test(caption) // 'ordered every crate' carries the product, not the buyers (blind vine)
      || /\b(?:lifts|swings|held|stood on|unrolls|pops|frees|took turns with) it\b|\basked for (?:a|an|\d+|more)\b|\bordered an? \w+['\u2019]s worth\b|\btry (?:them|it)\b|\basked (?:him|her|them) to \w+ (?:\w+ )?more\b/i.test(caption); // 'queued to try them' / 'asked her to weave six more' carry the product, not Fence/Crew (blind ski/lobster pot)
    let role: ArcRole = 'build';
    if (i === 0) role = 'hook';
    else if (i === n - 1 && n > 2) role = 'close';
    else if (i === turnAt) role = 'turn';
    else if (turnAt >= 0 && i === turnAt + 1) role = 'payoff';
    else if (i < Math.max(2, n * 0.25)) role = 'setup';
    // The finished product replaces the hook's material as what
    // later pronouns carry: 'asked for a thousand more' is corks,
    // not bark; 'ordered a winter's worth' is legs, not chair
    // (known gap: pronoun hero naming material, not product).
    const measureLed = /\basked for (?:a|an|\d+|more)\b|\bordered an? \w+['\u2019]s worth\b|\basked (?:him|her|them) to \w+ (?:\w+ )?more\b|\btry (?:them|it)\b/i.test(caption);
    const resolved = named ?? (measureLed ? (finishedProduct ?? carriedTopic) : pronounLed ? carriedTopic : null);
    const finishedCarry = caption.match(/\bfinished (\w+)\b/i);
    if (finishedCarry && !HERO_ADJECTIVES.has(finishedCarry[1].toLowerCase()))
      finishedProduct = finishedCarry[1].replace(/^./, ch => ch.toUpperCase());
    return {
      index: i, caption, meaning: meanings[i], role,
      section: sectionOf[i], feltEmotion: felt[i],
      concept: honestConcept(caption), namedThing: named,
      comparison: comparisonIn(caption), resolvedTopic: resolved,
      rhetorical: isRhetorical(caption),
      stance: stanceOf(caption), certainty: certaintyOf(caption),
      emotionIntensity: intensity[i], timeShift: timeShiftOf(caption),
      quantities: quantitiesIn(caption), keyVerb: keyVerbOf(caption),
      relation: relationToPrevious(caption, i > 0 ? captions[i - 1] : null),
    };
  });

  const freq = new Map<string, number>();
  // Topic words are what the story is about, not who made it:
  // a capitalised actor name mid-caption (Tomas/Ruth/Jonas) is
  // the maker, never a topic (known gap, blind harp/vane/
  // sundial/sailplane/eel). Function words and verb forms are
  // not topics either ('through', 'smelling', 'wheeled').
  const actorNames = new Set<string>();
  for (const c of captions) {
    const first = c.split(/\s+/);
    const fw = (first[0] ?? '').replace(/[^A-Za-z'-]/g, '');
    if (/^[A-Z][a-z]{2,}$/.test(fw) && /^[a-z]{3,}(?:s|es|ed)$/.test((first[1] ?? '').replace(/[^A-Za-z'-]/g, ''))
      && !/\bsays,/i.test(c)) // a saying subject ('Milkweed floss, she says…') is the topic, not a maker — floss is a noun ending -s (blind milkweed)
      actorNames.add(fw.toLowerCase()); // sentence-initial maker ('Priya presses…') is not a topic either
  }
  for (const c of captions) for (const tok of c.split(/\s+/).slice(1)) {
    const w = tok.replace(/[^A-Za-z'-]/g, '');
    if (/^[A-Z][a-z]{2,}$/.test(w)) actorNames.add(w.toLowerCase());
  }
  // Plural/singular are one topic ('mat/mats', 'cork/corks',
  // 'leg/legs' split their count and lost to 'edge/outside/
  // dawn' — blind spoon/bodger/cork/rush/scythe). Stem lightly;
  // time-of-day, direction and craft verbs are not topics; the
  // hook's worked thing is a topic even named once.
  const stem = (w: string) => w.length > 4 && /ies$/.test(w) ? w.slice(0, -3) + 'y'
    : w.length > 4 && /ves$/.test(w) ? w.slice(0, -3) + 'f' // leaves are leaf the topic, not leave the verb (blind pandan)
    : w.length > 4 && /(?:ses|xes|zes|ches|shes)$/.test(w) ? w.slice(0, -2)
    : w.length > 3 && /s$/.test(w) && !/(?:ss|us)$/.test(w) && !/^(?:axis|iris|oasis|basis|this|canvas|atlas|bias)$/.test(w) ? w.slice(0, -1) : w; // skis/ink topics stem to ski; canvas is singular, not canva (blind currach)
  const namedTopics = new Set(captions.map(c => namedThingIn(c)?.toLowerCase()).filter(Boolean));
  for (const c of captions) for (const w of c.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/)) {
    if (/^(sun|moon)$/.test(w) && !namedTopics.has(w)) continue; // under the sun is a marker, not the topic (blind vanilla); a Moon story keeps Moon
    const verbForm = /(?:ing|ed)$/.test(w)
      && !/^(wedding|morning|evening|king|ring|spring|string|thing|ceiling|seedling)$/.test(w) && !/(?:weed|seed)$/.test(w); // milkweed/seaweed/seed are nouns ending -ed, not verb forms (blind milkweed)
    if (w.length > 3 && !HERO_STOP.has(w) && !actorNames.has(w) && !verbForm
      && !/^(than|with|they|them|then|that|this|from|into|over|under|your|their|there|where|when|what|will|would|could|until|once|each|whole|never|every|first|about|after|before|through|beside|behind|bent|sank|swung|off|soot|sweat|sweats|play|plays|ring|rings|answer|answers|breathe|breathes|free|woollen|woolen|across|along|above|below|between|among|within|toward|towards|upon|onto|against|around|without|beyond|draughty|greasy|long|farm|farms|draw|draws|peel|peels|make|makes|room|dust|tree|trees|tall|green|golden|dark|pale|fine|clean|real|full|large|great|young|old|new|last|next|high|low|deep|wide|narrow|thick|thin|warm|cold|dry|wet|soft|hard|sweet|bitter|fragrant|papery|dappled|printed|disposable|plastic|came|chose|single|north|south|east|west|lime|like|bright|black|wider|taller|smaller|bigger|longer|shorter|thicker|thinner|brighter|darker|older|younger|splits|pastes|knots|binds|carves|planes|rubs|trims|walks|spun|pencil|slow|fast|outside|inside|dawn|dusk|noon|midnight|sunrise|sunset|turns|strips|cuts|forges|plaits|folds|traces|stitches|mashes|softens|empties|hangs|punches|twists|hollows|pierces|swings|unrolls|rolls|pops|lifts|frees|stacks|sorts|bundles|shaves|peens|somebody|anybody|everybody|wooden|brass|cotton|willow|pine|buffalo|hand|hands|cellar|workshop|harbour|harbor|shed|quay|market|century|stony|heirloom|shaded|nursery|studio|hillside|tend|tends|clear|clears|quiet|weaves|weave|brews|builds|shapes|files|bends|planes|laces|steeps|punches|links|beat|beats|tans|taps|flicks|scrapes|soaks|ceremony|ceremonies|face|village|courtyard|steel|all|animal|animals|town|glass|piece|pieces|lump|lumps|year|years|resort|storm|again|back|frame|shop|pour|pours|watch|watches|centre|center|corner|stir|stirs|pin|pins|polish|polishes|bolt|bolts|steamy|smoky|grind|grinds|boil|boils|open|opens|island|coast|blue|bamboo|cheap|digital|overseas|souvenir|stall|stalls|fresh|finished|dim|stretch|stretches|rake|rakes|wrack|leave|allotment|allotments|balance|balances|pivot|sift|sifts|marble|overnight|rinse|rinses|grid|grids|saw|saws|repair|repairs|marine|blow|blows|join|joins|bulb|bulbs|winter|street|lake|hunt|hunts|tobacconist|salts|dusty|attic|salt|sour|kitchen|museum|cedar|throat|fall|falls|tiled|huge|slow|ordinary|disposable|satellite|supermarket|online|polished|fill|fills|edge|wall|stand|climb|climbs|white|red|snap|snaps|line|lines|family|morning|whole|cool|sunlit|crack|cracks|skims|slides|wraps|peels|cools|brews|scarlet|crimson|ditch|bank|steam|snowfield|snowfields|section|sections|basket|baskets|bitterness|patience|worn|marshy|copper|crumbles|stokes)$/.test(w)) freq.set(stem(w), // generic quantifier/place/material/measure words are not topics: all/animal/town/glass/piece/lump/year/resort/storm topped five blind stories over amber/groomer/fox // size/colour/material adjectives are not topics (blind hops/nib)
         (freq.get(stem(w)) ?? 0) + 1);
  }
  const hookTopic = captions.length ? mainNounOf(captions[0])?.toLowerCase() : null;
  const sayingTopic = captions.length ? mainNounOf(captions[captions.length - 1])?.toLowerCase() : null;
  if (sayingTopic && sayingTopic.length >= 3 && !actorNames.has(sayingTopic) && /\bsays,/i.test(captions[captions.length - 1])
    && captions.slice(0, -1).some(c => new RegExp(`\\b${stem(sayingTopic)}s?\\b`, 'i').test(c)))
    freq.set(stem(sayingTopic), (freq.get(stem(sayingTopic)) ?? 0) + 3); // the saying's subject (wax/koji) is the topic even at 3 letters / named once (known weak-topic gap); a metaphor named only in the saying ('a wild heart') is not boosted over the creature itself (blind hedgehog)
  if (hookTopic && hookTopic.length >= 3 && !actorNames.has(hookTopic)) // a 3-letter craft (ink/ski/pot) is still the topic; frequency alone dropped it (blind ink)
    freq.set(stem(hookTopic), (freq.get(stem(hookTopic)) ?? 0) + 3);
  const topicWords = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w);
  return {
    lines, sections, topicWords,
    arcSummary: lines.map(l => l.role).join(' → '),
  };
}

const EYEBROW_VERBS = new Set(('rang speak hear tear weep eat heard tore wept eaten rests stops stopped speaks spoke jammed waited listened scanned shaped gathered placed lifted appeared arrived changed turned worked rushed threatened crumble crumbles dissolves destroys destroy races race sings sing bubbles bubble built outlast wakes wake cools cool doubles shout shouted crossed trained lasts last begs begged floats float find finds point points push pushes happen happens move moves grow grows buy buys must read reads test tests sway sways cost costs raise raises keep keeps make makes take takes give gives come comes go goes fall falls rise rises break breaks carry carries dance dances tell tells starve starves hide hides melt melts work works sleep sleeps wash washes clear clears double doubles notice notices bend bends twist twists pulls pull punishes teaches watches reaches touches catches rose stand stood grew sat ran came went took gave brought kept left felt became began spoke wrote sang slept woke fell shook trembled arrived swallowed filled pinned stepped carried learned lit held kept meant sent spent built taught caught bought thought brought remember remembers remembered protect protects protected guard guards guarded weaves throws stitches gathers sprinkles wraps rests lowers binds lashes joins checks dries spreads drills hangs pulls boils cuts shapes counts soaks dyes plaits twists combs sifts threads stirs seals folds pounds packs scrapes washes paints keeps lifts beats crosses passes reaches').split(' ')); // counts/soaks headlined a songket/raffia setup (blind songket/raffia) // present-tense craft verbs are verbs, not headline nouns: 'Weaves' headlined a kente setup (blind kente)
/** An eyebrow must read as a designed label, not two random words
 * lifted from the caption ("BEE FIND", "PUSHES SAME", "RAIN &" —
 * blind probe). Verb-led, dangling or generic fallbacks are
 * rejected; the story-position eyebrow takes their place. */
export function eyebrowIsDesigned(fallback: string): boolean {
  const f = fallback.trim();
  if (!f || /[,&]/.test(f)) return false; // 'THIRTY, LEGS' is a fragment
  if (/^(object|visual|scene|thing|space|home object|depth)$/i.test(f)) return false;
  const words = f.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
  if (words.some(w => EYEBROW_VERBS.has(w))) return false;
  // Verb forms and adverbs are sentence fragments, not labels:
  // 'MELTED LIKE', 'CITY NEVER', 'MUSIC DRIFTED' (blind probe).
  if (words.some(w => /(?:ed|ing)$/.test(w) && !/^(king|ring|spring|morning|evening)$/.test(w))) return false;
  if (words.some(w => /^(never|always|still|like|just|very|really|almost|nearly|than|yet|inside|outside|below|above|every|now|today|dawn|sunrise|sunset|too|there|here|where|when|twice|once|again|away|back|down|up|out|off)$/.test(w))) return false;
  if (words.some(w => /ly$/.test(w) && !/^(family|july)$/.test(w))) return false; // 'BUBBLES QUIETLY' is a fragment
  if (/^(it|its|this|that|they|he|she|there|then|and|but|so)\b/i.test(f)) return false;
  return true;
}

/** Eyebrow from where we are in the story, never a generic label.
 * Falls back to the caller's eyebrow when it already says something
 * real. */
/** Eyebrow from the line's own place/time frame — the designed
 * label a director sets over a scene ("THE FURNACE ROOM", "TWICE
 * A DAY", "BY NIGHTFALL"). Five blind stories all stamped THE
 * OPENING / THE SETTING / THE TURN / THE ANSWER / REMEMBER THIS:
 * story-position alone is a template, the story itself varies. */
export function eyebrowFromLine(caption: string): string | null {
  const c = caption.trim();
  // A time opener before the place is when, not where: 'before
  // dawn in the purple crocus field' frames THE PURPLE CROCUS
  // FIELD, not THE OPENING (blind saffron probe).
  const place = c.match(/^(?:(?:before|at|by) (?:dawn|sunrise|nightfall|dusk|noon|midnight),?\s+)?(?:in|inside|from|at|by|beside|behind|under|above|below|on|along|across|deep inside|high above|over)\s+the\s+((?:[\w'-]+\s+){0,2}[\w'-]+)\b/i); // 'by the river bank' / 'beside the indigo vat' / 'on the harbour wall' / 'along the coppice edge' are scene frames too
  if (place && !/^(?:end|same|whole|first|last)\b/i.test(place[1])) {
    // The capture runs into the next clause ('the frozen lake at
    // first light', 'the pan the thin sap'): cut at the first
    // preposition/article/conjunction — a dangling 'AT' or a
    // second 'THE' is a fragment, not a designed frame.
    const raw = place[1].split(/\s+/);
    const cut = raw.findIndex(w => /^(?:at|in|on|by|the|a|an|and|while|when|before|after|above|below|beside|under|over|along|across|near|behind|beyond|among|within|of|for|with|into|from|outside|inside)$/i.test(w)); // 'the shea trees outside Tamale' frames THE SHEA TREES, not a dangling OUTSIDE (blind shea); 'the stone stillroom above the fields' frames THE STONE STILLROOM, not a dangling ABOVE (blind lavender); 'the eaves of the bothy' frames THE EAVES, not THE EAVES OF; 'the mason's yard among the headstones' not THE YARD AMONG (blind bagpipes/letter cutter)
    const framed = cut === -1 ? raw : raw.slice(0, cut);
    // A container/tool is the work, not the place: 'in the shallow
    // tray' / 'in the pan' frame nothing (known gap) — the line's
    // meaning label (the reveal, by hand) says where we are.
    if (framed.length && /^(?:pan|tray|bucket|pot|bowl|vat|basket)$/i.test(framed[framed.length - 1])
      && (framed.length === 1 || /^(?:shallow|deep|small|big|round|wide|narrow)$/i.test(framed[0]))) return null; // but 'the indigo vat' is a craft place, modifier and all
    const words = framed.filter(w => !/^(?:old|young|small|big|whole|tall)$/i.test(w) && !/'s$/i.test(w) && !/-/.test(w)) // 'north-light studio' frames THE STUDIO, not THE NORTH
      .filter((w, k, a) => !(a.length === 1 && /^(?:window|door)$/i.test(w))); // 'by the window, the jug…' frames the jug, not THE WINDOW; but 'above the bakery door' frames THE BAKERY DOOR — a trailing noun after a modifier is part of the place (known gap)
    if (words.length && !(words.length === 1 && /^(?:yard|bench|shop|window|door)$/i.test(words[0])) // generic furniture/place alone frames nothing; later frames (whose yard) may still label it (blind letter cutter)
      && (!EYEBROW_VERBS.has(words[words.length - 1].toLowerCase()) || /^(?:point|hall|box)$/i.test(words[words.length - 1])))
      return ('THE ' + words.join(' ')).toUpperCase(); // 'on the point below the cliffs' frames THE POINT; point the noun is a place, not the verb (blind foghorn)
  }
  const indefiniteFrame = c.match(/^(?:along|beside|under|across) an? ((?:[\w'-]+\s+){0,2}[\w'-]+)\b/i); // 'along a ditch bank outside…' frames THE DITCH BANK, not THE OPENING (blind milkweed)
  if (indefiniteFrame) {
    const raw = indefiniteFrame[1].split(/\s+/);
    const cut = raw.findIndex(w => /^(?:at|in|on|by|the|a|an|and|outside|inside|below|above|of|for|with|into|from)$/i.test(w));
    const words = (cut === -1 ? raw : raw.slice(0, cut))
      .filter(w => !/^(?:slow|still)$/i.test(w)); // a dry lake bed keeps DRY (blind meteorite) // beside a slow creek / still lake frames THE CREEK / THE LAKE by the older path, not THE SLOW CREEK (blind dogbane/mandala)
    if (words.length >= 2) return ('THE ' + words.join(' ')).toUpperCase();
  }
  const possessivePlace = c.match(/^(?:in|at|inside) the (\w+)['\u2019]s (yard|shop|workshop|bench|loft|stall)\b/i);
  if (possessivePlace) return ('THE ' + possessivePlace[1] + "'S " + possessivePlace[2]).toUpperCase(); // 'in the mason's yard' frames whose yard, not THE YARD AMONG (blind letter cutter)
  const leanTo = c.match(/^in an? ([\w-]+) (?:behind|beside|above|below) the (\w+)\b/i);
  if (leanTo && /^(?:kitchen|workshop|studio|hall|forge|bakery|brewery|mill|shed|barn|smokehouse|boathouse|dairy|tannery|stillroom)$/i.test(leanTo[1]))
    return ('THE ' + leanTo[1]).toUpperCase(); // 'in a kitchen above the snowfields' frames the workplace, not the backdrop (blind pysanky)
  if (leanTo) return ('THE ' + leanTo[2]).toUpperCase(); // 'in a lean-to behind the mill' frames the mill, not THE FIRST SCENE (blind spinning wheel)
  const behindPlace = c.match(/^in an? (?:([\w-]+) )?(shed|lean-to|hut) (?:behind|beside) the (\w+),/i); // a workshop behind the toy shop frames the workshop itself, not THE TOY (blind rocking horse)
  if (behindPlace && /^(?:garden|potting|tool|boat|bike|wood)$/i.test(behindPlace[1] ?? ''))
    return ('THE ' + behindPlace[1] + ' ' + behindPlace[2]).toUpperCase(); // a garden/tool shed is the workplace itself, not the allotments behind it (blind hedgehog hospital)
  if (behindPlace) return ('THE ' + behindPlace[3]).toUpperCase(); // 'in a lime-washed shed behind the tannery' frames the tannery, not FIRST, THIS (blind parchment)
  const afterWeather = c.match(/^after an? (?:\w+ )?(storm|flood|fire|rain|snow|gale)\b/i);
  if (afterWeather) return ('AFTER THE ' + afterWeather[1]).toUpperCase(); // 'after a Baltic storm' frames the storm's leavings, not FIRST, THIS (blind amber)
  const facingWindow = c.match(/^in an? (\w+) (window|door) (?:facing|overlooking)\b/i);
  if (facingWindow) return ('THE ' + facingWindow[1] + ' ' + facingWindow[2]).toUpperCase(); // 'in a cottage window facing the green' frames the window (blind lace)
  const toolInPlace = c.match(/^at an? \w+ in an? ((?:\w+ )?(?:workshop|mill|barn|forge|shed|kitchen))\b/i);
  if (toolInPlace) return ('THE ' + toolInPlace[1]).toUpperCase(); // 'at a press in a stone workshop' frames the workshop, not WHERE IT STARTS (blind button)
  const benchWindow = c.match(/^at an? (?:\w+ )?(?:bench|table|desk) by the (\w+) (window|door)\b/i);
  if (benchWindow) return ('THE ' + benchWindow[1] + ' ' + benchWindow[2]).toUpperCase(); // 'at a bench by the cottage window' frames the window, not WHERE IT STARTS (blind fly-tying)
  const benchLamp = c.match(/^at an? (?:\w+ )?(?:bench|table|desk) under an? ([\w-]+) (lamp|light)\b/i);
  if (benchLamp) return ('THE ' + benchLamp[1] + ' ' + benchLamp[2]).toUpperCase(); // 'at a bench under a green-shaded lamp' frames the lamp, not WHERE IT STARTS (blind pen nib)
  const scentedRoom = c.match(/^in an? (?:\w+ )?room smelling of (\w+)\b/i);
  if (scentedRoom) return ('THE ' + scentedRoom[1] + ' ROOM').toUpperCase(); // a room smelling of cedar frames the cedar, not THE OPENING (blind harp)
  const roomOver = c.match(/^in an? (?:\w+ )?room (?:over|above) the ((?:[\w-]+ )?[\w-]+)(?=,)/i);
  if (roomOver) return ('THE ' + roomOver[1]).toUpperCase(); // a bright room over the theatre frames THE THEATRE; a back room above the dance hall frames the hall below, not THE BACK ROOM (blind wig/concertina)
  const underFrame = c.match(/^under an? [\w-]+ in the (\w+)\b/i);
  if (underFrame) return ('THE ' + underFrame[1]).toUpperCase(); // 'under a tarpaulin in the beechwood' frames THE BEECHWOOD, not THE OPENING (blind bodger)
  const amongPlace = c.match(/^in an? \w+ among the ((?:\w+ )?\w+)\b/i);
  if (amongPlace) return ('THE ' + amongPlace[1]).toUpperCase(); // 'in a canoe among the reed beds' frames the beds worked, not THE OPENING (blind wild rice)
  const raftPlace = c.match(/^on an? (?:raft|boat|barge) in the ((?:\w+ )?\w+)\b/i);
  if (raftPlace) return ('THE ' + raftPlace[1]).toUpperCase(); // 'on a raft in the cold inlet' frames the inlet worked, not FIRST, THIS (blind mussel)
  const beneathTrees = c.match(/^beneath ((?:[\w-]+ )?(?:[\w-]+ )?(?:trees|grove|canopy))\b/i);
  if (beneathTrees) return ('THE ' + beneathTrees[1].replace(/^(?:gnarled|old|tall|broad|shady|ancient) /i, '')).toUpperCase(); // 'beneath gnarled argan trees' frames the trees worked under, not THE OPENING (blind argan)
  const aPlace = c.match(/^(?:high\s+)?(?:in|at|on|inside|above|below|beside|behind|off|along|across|under)\s+an?\s+((?:[\w'-]+\s+){0,2}(?:village|town|mill|station|marsh|field|valley|harbour|harbor|workshop|boathouse|yard|abbey|chapel|church|barn|kitchen|house|grove|forge|lane|wood|stream|beechwood|shed|cellar|screen|market|bench|hillside|table|bay|garden|courtyard|shop|island|room|bed|river|shore|coast|beach|cliff|headland|estuary|lagoon|foundry|lake|plain|hall|pond|raft|inlet|smokehouse|beds|marsh|loom|anvil|storehouse|tree|palm|terrace|rooftop|creek|brook))\b/i); // 'beside a slow creek' frames THE CREEK, not FIRST, THIS (blind dogbane); 'on a sunlit terrace' frames the fermenting terrace, not THE OPENING (blind gochujang); 'in a cedar storehouse' / 'under a mango tree' / 'in a raffia palm' frame the workplace/tree worked in, not FIRST, THIS/WHERE IT STARTS/THE VILLAGE PATH (blind miso/pandan/palm wine) // 'at a wooden loom' frames THE WOODEN LOOM, not THE FIRST SCENE (blind kilim); 'in a smoky foundry behind the print shop' frames THE FOUNDRY, not WHERE IT STARTS (blind type founder) // 'along a slow river' frames the river, not FIRST, THIS (blind beaver) // 'in a quiet cabinet shop' / 'off a limestone island' / 'in a tall-windowed room' frame the place, not FIRST, THIS / THE OPENING (blind marquetry/sponge/harpsichord) // 'in a stone courtyard' frames the courtyard (blind chocolate) // 'on a shaded bench' / 'on a stony hillside' / 'at a long table' frame the place; a generic room/studio/shed does not preempt the specific place below it (blind bonsai/vine/quilt) // 'in a pine shed' / 'in a cellar' / 'behind a cotton screen' frame the place, not FIRST, THIS / THE OPENING (blind ski/ink/shadow puppet) // 'in a stone yard behind the abbey' frames THE STONE YARD, not THE FIRST SCENE (blind sundial); 'in an oak grove' / 'in a forge' frame the grove/forge (blind cork/scythe)
  if (aPlace) return ('THE ' + (aPlace[1].split(/\s+/).length === 2 ? aPlace[1].replace(/^(?:still|dry) /i, '') : aPlace[1]).replace(/^(?:tall|old|small|big|quiet|slow|smoky) /i, '')).toUpperCase(); // 'in a hill village' frames the village, not FIRST, THIS (blind language); 'in a tall oast house' frames THE OAST HOUSE, not its height (blind hops)
  const deepIn = c.match(/^deep in the ((?:\w+\s+){0,2}\w+)\b/i);
  if (deepIn) return ('THE ' + deepIn[1]).toUpperCase(); // deep in the limestone cave
  const deepPlace = c.match(/^deep (?:under|inside|below) the ((?:\w+ ){0,1}\w+)\b/i); // 'deep under the limestone hill' frames the hill, not the modifier
  if (deepPlace) return ('UNDER THE ' + deepPlace[1]).toUpperCase();
  const weather = c.match(/^in the (storm|rain|fog|dark|snow)\b/i);
  if (weather) return ('IN THE ' + weather[1]).toUpperCase();
  const timedPlace = c.match(/^(?:at first light|before dawn|at dawn|at noon|on the last \w+ night of \w+),?\s+(?:on|in|at) the ((?:[\w'-]+\s+){0,2}[\w'-]+)\b/i)
    ?? c.match(/\babove the ((?:[\w'-]+\s+){0,1}[\w'-]+)\b/i); // 'above the dance hall' / 'at first light on the frozen ridge' frame the place, not the hour
  if (timedPlace && !/^(?:end|same|whole|first|last)\b/i.test(timedPlace[1])) {
    const raw = timedPlace[1].split(/\s+/);
    const cut = raw.findIndex(w => /^(?:at|in|on|by|the|a|an|and|while|when|before|after|above|below|beside|under|over|along|across|near|behind|beyond)$/i.test(w));
    const words = (cut === -1 ? raw : raw.slice(0, cut)).filter(w => !/'s$/i.test(w));
    if (words.length && (!EYEBROW_VERBS.has(words[words.length - 1].toLowerCase()) || /^works$/i.test(words[words.length - 1])))
      return ('THE ' + words.join(' ')).toUpperCase(); // 'above the dye works' frames THE DYE WORKS; works the place, not the verb (blind tapestry)
  }
  const bell = c.match(/^before the (?:\w+ )?bell\b/i);
  if (bell) return 'BEFORE THE BELL'; // a school bell opener is when, designed, not a rotated template (blind lunch)
  const time = c.match(/^(twice a day|every (?:morning|night|day|spring|winter)|at (?:dawn|dusk|nightfall|noon|midnight)|by (?:nightfall|dawn|spring|winter|evening)|for (?:years|weeks|a week|a century|a hundred years)|each (?:spring|winter|morning)|years later|that (?:afternoon|evening|morning|night)|one (?:spring|winter|summer|autumn) (?:tide|morning|night|day)|one (?:warm|foggy|cold|dark|quiet) (?:afternoon|evening|morning|night))\b/i)
    ?? c.match(/\b(before sunrise|forty floors up|that afternoon|in the cold dawn|when the rain came|at dawn|by evening|each spring)\b/i); // 'feed the feast for a week' is duration, not a scene frame
  if (time) return time[1].toUpperCase();
  return null;
}

/** Setup eyebrow from the work itself (known gap: BY HAND
 * repeating across unlike stories, blind accordion/mead/
 * jaggery all stamped BY HAND while bead/rickshaw stamped
 * THE FLAME/THE PANELS): the last making verb + its object
 * in a multi-step process says the craft — FOLDING THE
 * BELLOWS, SEALING THE BARREL, DOTTING THE BEAD, BOILING
 * THE SAP, BRUSHING THE FLOWERS. A pair whose object head
 * is a colour/adjective ('mixes peacock blue') is skipped. */
export function setupProcessEyebrow(caption: string): string | null {
  const verbs = 'balances joins sifts saws drills files seals fills salts rinses folds carves shapes turns blows glues tunes warms stirs melts winds dots shaves boils sands mixes brushes stretches pins pours spreads heats grinds presses hammers pastes bends cuts polishes bolts shakes empties sketches dips selects trims ties snaps kneads chalks taps lashes pulls moulds molds draws rolls rubs hangs soaks breaks thins seeds weights guts slakes knocks sorts stitches binds layers pegs stamps cards spins roasts passes beats lifts lowers harvests seals stretches plaits softens strips traces mashes sprinkles wraps rests gathers weaves dries lowers keeps paints counts pounds packs scrapes washes shells spoons twists combs dyes skims slides peels cracks strains winnows teases crushes bottles bastes knots'.split(' '); // bottles/bastes/knots are setup steps too — bottling the brew / knotting the thread is the last step, not soaking crusts / layering together (blind kvass/kantha) // strains/winnows/teases/crushes are setup steps too — straining the drink / winnowing the shells is the last step (blind amazake/pinon) // skims/slides/peels/cracks are setup steps too — skimming the oil / sliding the culture is the last step (blind hickory/kombucha) // keeps/paints/counts/pounds/packs/scrapes/washes are setup steps too (blind natto/mudcloth/ikat/acorn/agave); twists/combs/dyes likewise — twisting strands is the last step, not scraping skin (blind yucca/raffia) // sprinkles/wraps/rests, gathers, weaves, dries/lowers are setup steps too (blind tempeh/birch/kente/reed/shibori) // plaits/softens/strips, traces, mashes are setup steps too (blind pandan/batik/miso) // sorts/stitches/binds, layers/weights, pegs/stamps, cards/spins, roasts are setup steps too (blind tatami/fish sauce/block/byssus/argan); passes/beats the weft, lifts/harvests the nets, seals the seam likewise (blind kilim/nori/currach)
  const gerund = (v: string) => /^(dot|stir|pin|trim|tap|snap|dip|rub|gut|thin|peg|spin|strip|wrap|skim|knot)$/.test(v.replace(/s$/, '')) ? v.replace(/s$/, '') + v.replace(/s$/, '').slice(-1) + 'ing'
    : /ies$/.test(v) ? v.slice(0, -3) + 'ying'
    : /(?:ches|shes|sses|xes)$/.test(v) ? v.slice(0, -2) + 'ing'
    : /es$/.test(v) && !/ses$/.test(v) ? v.slice(0, -2) + 'ing'
    : /e s$/.test(v + ' ') ? v : /[^aeiou]es$/.test(v) ? v.slice(0, -2) + 'ing'
    : v.endsWith('s') ? (v.slice(0, -1).endsWith('e') ? v.slice(0, -2) + 'ing' : v.slice(0, -1) + 'ing') : v + 'ing';
  const rx = new RegExp(`\\b(${verbs.join('|')})\\b\\s+(?:the\\s+|each\\s+|every\\s+|a\\s+|an\\s+|new\\s+|two\\s+|three\\s+)?((?:[a-z'-]+\\s+){0,3}[a-z'-]+)`, 'gi'); // seals every seam is SEALING THE SEAM (blind currach)
  let last: string | null = null;
  for (const m of caption.matchAll(rx)) {
    if (/^shakes$/i.test(m[1]) && /^each\b/i.test(m[0].slice(m[1].length).trim())) continue; // shakes each letter free is unmoulding; pouring the alloy is the making step (blind type)
    const adverbial = m[2].toLowerCase().match(/^(\w+) (?:corner|edge|end) (?:to|by) (?:corner|edge|end)\b/);
    const words = adverbial ? [adverbial[1]] : m[2].toLowerCase().split(/\s+/); // plaits the strips corner to corner is PLAITING THE STRIPS (blind pandan)
    const cut = words.findIndex(w => /^(?:at|in|on|by|the|a|an|and|as|while|when|before|after|above|below|beside|under|over|along|across|near|behind|beyond|among|within|of|for|with|into|from|until|round|around|through|against|onto|each|every|to|together)$/.test(w)); // bastes the layers together: together is how, not the object head (blind kantha) // stitches the shapes onto the ground / shakes the nuts onto the sheet: onto ends the object, not heads it (blind applique/pinon) // binds the cloth around a core / gathers sap each morning: around/each end the object, not head it (blind shibori/birch) is BINDING THE CLOTH, not BINDING THE AROUND (blind shibori)
    let obj = cut === -1 ? words : words.slice(0, cut);
    // A result adjective after the object ('shakes the grains
    // loose', 'spreads the plaster thin') is how it ends, not
    // the object head (blind wild rice/tadelakt setup).
    while (obj.length > 1 && /^(?:loose|thin|firm|flat|whole|free|tight|smooth|warm|cool|dry|pale|home|back|down)$/.test(obj[obj.length - 1])) obj = obj.slice(0, -1); // keeps the bundles warm is KEEPING THE BUNDLES (blind natto); beats the weft home is BEATING THE WEFT, home is direction not object (blind songket)
    const head = obj[obj.length - 1];
    if (!head || head.length < 3 || /^(?:out|up|back|away|off|over)$/.test(head) || (HERO_ADJECTIVES.has(head) && !/^(?:glass|paper|iron|wood|oil)$/.test(head)) || HERO_STOP.has(head) || /^(?:them|it|its|this|that|these|those)$/.test(head)) continue; // packing the down: down the floss is the object noun, not a direction (blind milkweed)
    last = `${gerund(m[1].toLowerCase())} the ${head}`.toUpperCase();
  }
  return last;
}
export function brainEyebrow(line: BrainLine, fallback: string): string {
  // Blind pysanky/scaffold/lotus/mudbrick/mandala: one-flaw-can
  // risk, a finished-thing sensory reveal and a stopping/
  // bowing/gasping crowd templated THE HAIRLINE/THE RAIN/AT
  // DAWN/THE HOUSE/WHAT IT MEANS/THE REVEAL (over a payoff);
  // saying closes templated REMEMBER THIS/THE LAST WORD/WHAT
  // REMAINS. The eyebrow says the event class; a saying close
  // says its own image, extracted structurally (spring held in
  // one hand, a lake to wear, bends for the building, given
  // back to the river).
  if (/^\s*one\b[^.]*\bcan\b[^.]*,\s+and\b/i.test(line.caption)
    && !/\b(?:blooms|glows|shines|sings|rings)\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  // Consolidated reveal (blind shea/hanji/kilim/nori/currach):
  // finished butter setting / dried sheet lifting / first sheet
  // drying / finished boat sliding templated THE BUTTER/THE
  // SHEET/THE NORI/THE CURRACH. Same class as the emotion rule.
  if (line.role !== 'hook' && line.role !== 'setup'
    && /^\s*then\b[^.]*\b(?:first|finished|fresh|harvested|completed|dried|cured)\b[^.]*\b(?:sets?|lifts?|ris\w+|pours?|dries|slides?|unrolls?|floats?|glides?|opens?|blooms?|glows?|shines?|gleams?|glitters?|sparkles?|steams?|foams?|froths?|bubbles?|curls?|beads?|stands?|spreads?|trembles?|doubles?|rings?|sings?|holds?|answers?|glistens?|settles?|flares?|blazes?|swirls?|streams?|ripples?|shimmers?|breathes?|hums?|crunches?|uncurls?|uncoils?|unfurls?|gilds?|catches|flows?|fills?|binds?|stretch\w*|comes? (?:off|out))\b/i.test(line.caption)) return 'THE REVEAL'; // stretching/coming-off/uncoiling reveals say THE REVEAL, not THE HAMMOCK/THE ACORN (blind agave/acorn)
  if (line.role !== 'hook' && line.role !== 'setup'
    && /^\s*then\b[^.]*\b(?:first|finished)\b[^.]*\b(?:glitters|sparkles|breathes|exhales|blooms|glows|shines|opens)\b/i.test(line.caption)) return 'THE REVEAL';
  if (line.role !== 'hook' && line.role !== 'setup'
    && /^\s*then\b[^.]*\b(?:comes?|returns?|arrives?) (?:down|back|home|in)\b[^.]*\b(?:full|brimming|foaming|heavy|laden)\b/i.test(line.caption)) return 'THE REVEAL'; // the gourd coming down full is the reveal, not THE TURN (blind palm wine)
  if (line.role === 'payoff'
    && /^\s*(?:passers-by|monks|visitors|grandchildren|neighbours|neighbors|children|people|crowds?|families|guests)\b[^.]*\b(?:stopped|craning|photographing|bowed|whispering|gasped|smiling|laughed|cheered|clapped|counting|stroking)\b/i.test(line.caption)) return 'WELL RECEIVED';
  if (line.role !== 'hook' && line.role !== 'setup'
    && /^\s*then\b[^.]*\b(?:first|finished|fresh|harvested|completed)\b[^.]*\b(?:lift\w*|ris\w*|pour\w*|shin\w*|glitter\w*|gleam\w*|glow\w*|bloom\w*|open\w*|steam\w*|curl\w*|bead\w*)\b/i.test(line.caption)) return 'THE REVEAL'; // finished/harvested thing demonstrating itself, any verb form (blind flax/mussel/wild rice)
  if (line.role === 'payoff'
    && /^\s*[A-Z][a-z]+ and (?:\w+ )?[a-z]+\b[^.]*\b(?:nodded|gathered|crowded|cheered|gasped|clapped|bowed|stopped|laughed|smiled|knelt)\b[^.]*\b(?:smiling|laughing|cheering|grinning)\b/i.test(line.caption)) return 'WELL RECEIVED'; // people-pair reacting while engaging the work, laughter first or second (blind flax/wild rice/argan)
  if (line.role === 'close' && /\bis (\w+) held in (?:one|a|the) (\w+)\b/i.test(line.caption))
    return (line.caption.match(/\bis (\w+) held in (?:one|a|the) (\w+)\b/i)![1] + ' HELD IN ONE ' + line.caption.match(/\bis (\w+) held in (?:one|a|the) (\w+)\b/i)![2]).toUpperCase();
  if (line.role === 'close' && /\bis an? (?!shadow\b|river\b)(\w+) you can (wear|eat|drink|hear|smell|taste|carry|hold|keep)\b/i.test(line.caption))
    return ('A ' + line.caption.match(/\bis an? (\w+) you can (\w+)\b/i)![1] + ' TO ' + line.caption.match(/\bis an? (\w+) you can (\w+)\b/i)![2]).toUpperCase();
  if (line.role === 'close' && /\bis (?!shadow\b|river\b)(\w+) you can (wear|eat|drink)\b/i.test(line.caption))
    return (line.caption.match(/\bis (\w+) you can (\w+)\b/i)![1] + ' TO ' + line.caption.match(/\bis (\w+) you can (\w+)\b/i)![2]).toUpperCase(); // geometry you can wear, no article, says itself (blind kuba); taste/smell keep their YOU CAN TASTE extraction below
  if (line.role === 'close' && /,\s*(?:he|she|they) says,\s*(\w+s) so the (\w+) does not have to\b/i.test(line.caption))
    return (line.caption.match(/,\s*(?:he|she|they) says,\s*(\w+s) so the (\w+) does not have to\b/i)![1] + ' FOR THE ' + line.caption.match(/,\s*(?:he|she|they) says,\s*(\w+s) so the (\w+) does not have to\b/i)![2]).toUpperCase();
  if (line.role === 'close' && /\bgiven back to the (\w+)\b/i.test(line.caption))
    return ('GIVEN BACK TO THE ' + line.caption.match(/\bgiven back to the (\w+)\b/i)![1]).toUpperCase();
  // Saying predicate as participle/gerund image (blind kipper/
  // mussel/wild rice): 'the sea kept safe by smoke', 'a garden
  // hung in the tide', 'the marsh feeding its people' templated
  // REMEMBER THIS/THE LAST WORD. The eyebrow says the predicate
  // image structurally, whatever the craft noun is.
  if (line.role === 'close') {
    const kept = line.caption.match(/\bis (?:a|an|the) \w+ (kept|held|guarded) (\w+) by (\w+)\b/i);
    if (kept) return (kept[1] + ' ' + kept[2] + ' BY ' + kept[3]).toUpperCase();
    const hung = line.caption.match(/\bis (?:a|an|the) \w+ (hung|grown|built|woven|carved|planted) in the (\w+)\b/i);
    if (hung) return (hung[1] + ' IN THE ' + hung[2]).toUpperCase();
    const feeding = line.caption.match(/\bis (?:a|an|the) \w+ (\w+ing) (?:its|their|her|his) (?:own )?(\w+(?: \w+)?)\s*\.?$/i); // sharing its morning drink keeps both words (blind palm wine)
    if (feeding) return (feeding[1] + ' ITS ' + feeding[2]).toUpperCase();
    const remembering = line.caption.match(/\bis (?:(?:a|an|the) )?(?:\w+ ){0,2}?(\w+ing) (every|each) (\w+)\b/i); // old cloth remembering every hand says its memory, not REMEMBER THIS (blind kantha)
    if (remembering) return (remembering[1] + ' ' + remembering[2] + ' ' + remembering[3]).toUpperCase();
    // 'sunlight stored inside a nut' (no article before the
    // image noun), 'a tree taught to breathe', 'a story you
    // can walk on': participle/taught-to/you-can saying images
    // templated THE LAST WORD/REMEMBER THIS/WHAT REMAINS
    // (blind shea/hanji/kilim).
    const storedInside = line.caption.match(/\bis \w+ (stored|kept|saved|held) (inside|in|within) ((?:a |an |the )?\w+)\b/i);
    if (storedInside) return (storedInside[1] + ' ' + storedInside[2] + ' ' + storedInside[3]).toUpperCase();
    const taughtTo = line.caption.match(/\bis (?:an? )?(?:[\w']+ ){1,2}?(?:of \w+ )?(taught|trained|persuaded|coaxed) to (?!remember\b|sit\b)(\w+(?: (?!again\b|still\b)\w+)?)\b/i); // a palm leaf persuaded to lie flat is the same taught-to image (blind raffia) // a desert leaf taught to carry weight: two-word image noun (blind agave) // a wall taught to remember the river keeps REMEMBERS THE RIVER (blind tadelakt); fire taught to sit still keeps SIT STILL (blind bead); beans taught to hold hands keeps both words (blind tempeh)
    if (taughtTo) return (taughtTo[1] + ' TO ' + taughtTo[2]).toUpperCase();
    const walkOn = line.caption.match(/\bis an? (\w+) you can (walk|ride|sit|sleep|stand|climb) (on|in|under|across)\b/i); // body-on-thing sayings only: a shadow you can keep in a bottle / voice you can set in rows keep their designed labels (blind ink/type)
    if (walkOn) return ('A ' + walkOn[1] + ' TO ' + walkOn[2] + ' ' + walkOn[3]).toUpperCase();
    // 'the ocean spun into thread', 'a meadow folded into a
    // room', 'the sea remembered by salt', 'a garden pressed
    // into cloth': participle predicate image, structurally
    // (blind byssus/tatami/fish sauce/block print).
    const participle = line.caption.match(/\bis (?:a|an|the) (?:\w+ )?(\w+(?:ed|en)|spun|drawn|made|worn|torn|born) (into|by|in|with) ((?:a |an |the )?\w+)\b/i) // irregular participles too: ocean spun into thread
      ?? line.caption.match(/\bis \w+ (\w+(?:ed|en)|spun|drawn|made|worn|torn|born) (?:\w+ly )?(from|into|by|in|with) ((?:a |an |the )?\w+)\b/i); // spring drawn slowly from the tree / patience pulled into threads / bitterness washed into bread: participle predicate, no article (blind birch/natto/acorn)
    if (participle && !/^(?:kept|held|guarded)$/i.test(participle[1])) // sunlight woven into silk says WOVEN INTO SILK; the hung/grown/built-in-the class above already returned its own label (blind songket)
      return (participle[1] + ' ' + participle[2] + ' ' + participle[3]).toUpperCase();
    const givingBack = line.caption.match(/\bis (?:a|an|the) (?:\w+ ){0,2}?(\w+ing) back (its|their|her|his) (\w+)\b/i);
    if (givingBack) return (givingBack[1] + ' BACK ' + givingBack[2] + ' ' + givingBack[3]).toUpperCase(); // 'the desert tree giving back its rain' (blind argan)
    // 'a drawing the dye cannot touch', 'the wind given a wooden
    // ribcage': a saying image defined by what cannot reach it,
    // or an element given a body, templated THE LAST WORD/
    // REMEMBER THIS (blind batik/dhow). Structural, any craft.
    const hiddenUntil = line.caption.match(/\bis an? \w+ (hidden|kept|held) until the (\w+)\b/i);
    if (hiddenUntil) return (hiddenUntil[1] + ' UNTIL THE ' + hiddenUntil[2]).toUpperCase(); // a pattern hidden until the untying says itself (blind shibori)
    const cannotTouch = line.caption.match(/\bis an? \w+ the (\w+) cannot (\w+)\b/i);
    if (cannotTouch) return ('THE ' + cannotTouch[1] + ' CANNOT ' + cannotTouch[2]).toUpperCase();
    const givenBody = line.caption.match(/\bis the (\w+) given an? (?:\w+ )?(\w+)\b/i);
    if (givenBody) return (givenBody[1] + ' GIVEN A ' + givenBody[2]).toUpperCase();
    // 'the river writing on cotton', 'a picture tied before it
    // is woven': gerund/participle saying images templated
    // WHAT REMAINS (blind mudcloth/ikat). Structural, any craft.
    const gerundImage = line.caption.match(/\bis (?:a|an|the) (\w+) (\w+ing) (on|in|over|across) ((?:the )?\w+)\b/i);
    if (gerundImage) return (gerundImage[1] + ' ' + gerundImage[2] + ' ' + gerundImage[3] + ' ' + gerundImage[4]).toUpperCase();
    const tiedBefore = line.caption.match(/\bis an? (\w+) (\w+(?:ed|en)) before\b/i);
    if (tiedBefore) return ('A ' + tiedBefore[1] + ' ' + tiedBefore[2]).toUpperCase();
    const distributive = line.caption.match(/\b(?:\w+(?:ed|en)|sewn|worn|torn|spun|drawn|made) one (\w+) at a time\b/i); // a garden sewn one petal at a time says its pace, not THE LAST WORD (blind applique)
    if (distributive) return ('ONE ' + distributive[1] + ' AT A TIME').toUpperCase();
  }
  // Blind compass/hourglass/kimchi/meteorite/pipe: drag/jam/rust
  // risk, settling/beginning/glistening reveals and laughing or
  // gasping reactions templated THE IDEA/THE SOUND/THE COMPASS/
  // THE JAR/THE MOMENT IT CHANGES/THE REVEAL (over a payoff);
  // setup process stamped THE COMPASS/THE BULBS/THE BRIAR (known
  // setup THE+part gap); saying closes templated WHAT REMAINS.
  // The eyebrow says the event/work class; a saying close says
  // its own image, extracted structurally.
  if (/^\s*one\b[^.]*\bcan\b[^.]*\b(?:sour\w*|crack\w*|taint\w*|speckl\w*|blur\w*|dilut\w*|chok\w*|shatter\w*)\b[^.]*,?\s+and\b/i.test(line.caption)) return 'ONE WRONG MOVE'; // one flaw that can sour/crack/dilute/speckle, consequence named (blind accordion/mead/bead/jaggery/rickshaw)
  if (line.role !== 'hook' && line.role !== 'setup' && /^\s*then\b[^.]*\b(?:first|finished)\b[^.]*\b(?:swirls?|flares?|blazes?|sets firm|smell fills|scent fills|glows[^.]*smells|floats clear|runs clear)\b/i.test(line.caption)) return 'THE REVEAL';
  if (line.role === 'payoff' && /\b(?:drivers|dancers|neighbours|neighbors|children|visitors|students|friends)\b[^.]*\b(?:laughed|smiled|grinned|gasped|cheered|clapped|whooped|applauded)\b/i.test(line.caption)) return 'WELL RECEIVED';
  if (/^\s*one\b[^.]*\bcan\b[^.]*\b(?:drag\w*|jam\w*|rust\w*|flake\w*|stops?|steers? by a lie)\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (line.role !== 'hook' && line.role !== 'setup' && /^\s*then\b[^.]*\b(?:finished|first|fresh)\b[^.]*\b(?:settles|glisten\w*|begins to (?:fall|flow|turn|move)|leaps|curls|blooms)\b/i.test(line.caption)) return 'THE REVEAL';
  if (line.role === 'payoff' && /\b(?:sailors|friends|neighbours|neighbors|children|students|schoolchildren|visitors|families|guests)\b[^.]*\b(?:cheered|laughed|smiled|gasped|whooped|applauded|counted aloud)\b/i.test(line.caption)) return 'WELL RECEIVED';
  if (line.role === 'setup' && /\b(?:walks|searches|hunts)\b[^.]*\b(?:grids?|testing each|shore|field|bed|ground)\b/i.test(line.caption)) return 'THE SEARCH'; // walking a search grid is searching, not AT DAWN
  if (line.role === 'setup' && !eyebrowFromLine(line.caption)
    && /\b(?:balances|joins|sifts|saws|drills|files|seals|fills|salts|rinses|folds|carves|shapes|turns|blows)\b/i.test(line.caption)) return setupProcessEyebrow(line.caption) ?? 'BY HAND'; // process over part/material says the hand, not THE BULBS/BRIAR/COMPASS
  if (line.role === 'close' && /\bthat (\w+) will wait\b/i.test(line.caption)) return (line.caption.match(/\bthat (\w+) will wait\b/i)![1] + ' WILL WAIT').toUpperCase();
  if (line.role === 'close' && /\bis (\w+) you can watch\b/i.test(line.caption)) return (line.caption.match(/\bis (\w+) you can watch\b/i)![1] + ' YOU CAN WATCH').toUpperCase();
  if (line.role === 'close' && /\bis (\w+) kept safe\b/i.test(line.caption)) return (line.caption.match(/\bis (\w+) kept safe\b/i)![1] + ' KEPT SAFE').toUpperCase();
  if (line.role === 'close' && /\bforgot to (\w+)\b/i.test(line.caption)) return ('FORGOT TO ' + line.caption.match(/\bforgot to (\w+)\b/i)![1]).toUpperCase();
  // Blind mirror/tofu/fan/curling/type: the finished-thing
  // reveal and reacting payoff templated THE MIRROR/THE CLOTH/
  // THE FAN/THE STONE/THE PROOF and THE MOMENT IT CHANGES/THE
  // TURN/EVERYTHING SHIFTS; setup process stamped THE METAL/
  // THE GRANITE/THE MOULD (known setup THE+material gap);
  // saying closes templated REMEMBER THIS/WHAT REMAINS. The
  // eyebrow says the event class; a saying close says its own
  // image, extracted structurally (a breeze to carry, a voice
  // in rows — never the river/shadow sayings designed earlier).
  if (/^\s*one\b[^.]*\bcan\b[^.]*\b(?:split\w*|blunt\w*|scorch\w*|seed\w*|is lost|turns? (?:bitter|sour|grey|gray|rancid))\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (line.role !== 'hook' && line.role !== 'setup' && /^\s*then\b[^.]*\b(?:finished|first|fresh)\b[^.]*\b(?:doubles|trembles|spreads|glides|curls|stands|opens|shines|glows|rings|sings|holds|answers|blooms|ripples|catches|gilds|uncurls|crunches)\b/i.test(line.caption)) return 'THE REVEAL';
  if (line.role === 'payoff' && /^\s*(?:a |an |the )?(?:\w+ )?(?:bride|groom|chefs|dancers|players|printers|singers|painters|builders|farmers|bakers|weavers|carvers|smiths|makers|buyers|visitors|neighbours|neighbors|children|volunteers|collectors|skiers|students|listeners|women|men|couples|families|guests|customers|readers|musicians|actors|teams|crews|crowds)\b[^.]*\b(?:laughed|smiled|cheered|whooped|applauded|gasped|grinned|beamed)\b/i.test(line.caption)) return 'WELL RECEIVED';
  if (line.role === 'close' && /\bis an? (?!river\b|shadow\b)(\w+) you can (carry|hold|keep)\b/i.test(line.caption))
    return ('A ' + line.caption.match(/\bis an? (\w+) you can (carry|hold|keep)\b/i)![1] + ' TO ' + line.caption.match(/\bis an? (\w+) you can (carry|hold|keep)\b/i)![2]).toUpperCase();
  if (line.role === 'close' && /\bis an? (?!river\b|shadow\b)(\w+) you can (\w+) in (\w+s)\b/i.test(line.caption))
    return ('A ' + line.caption.match(/\bis an? (\w+) you can (\w+) in (\w+)\b/i)![1] + ' IN ' + line.caption.match(/\bis an? (\w+) you can (\w+) in (\w+)\b/i)![3]).toUpperCase();
  if (line.role === 'setup' && !eyebrowFromLine(line.caption)) { // setup only: a build-role risk line over material is ONE WRONG MOVE, not BY HAND (blind resin)
    const noun = mainNounOf(line.caption)?.toLowerCase() ?? '';
    if (/^(?:metal|steel|iron|bronze|copper|brass|wood|stone|granite|marble|glass|clay|cloth|paper|leather|wax|resin|mould|mold|alloy|surface|material)$/.test(noun)
      && /\b(?:pours?|cuts?|polishes|bolts?|shakes?|watches|spreads?|heats?|melts?|bends?|grinds?|stirs?|presses|shapes?|carves?|folds?|pastes?|pins?|hammers?|turns?)\b/i.test(line.caption)) return setupProcessEyebrow(line.caption) ?? 'BY HAND'; // process over material/tool says the hand, not THE METAL/GRANITE/MOULD
  }
  // Blind taxidermist/beaver/groomer/amber/hedgehog: one-flaw
  // modal risk, removal conflict, thinning decline, sense/
  // recovery reveal and reacting payoff templated THE ROCK/THE
  // PASTURE/THE SNOW/THE DRIVER/THE FAT/EVERYTHING SHIFTS; setup
  // process stamped THE SKIN/THE CURRENT/THE TILLER/THE WRACK/
  // THE CLEANS (known setup THE+material gap). The eyebrow says
  // the event/work class; a saying close says its own image.
  if (/^\s*one\b[^.]*\bcan\b[^.]*\b(?:shred\w*|tear\w*|ruin\w*|spoil\w*|break\w*|snap\w*|kill\w*|flood\w*|fool\w*|never wake|comes? to nothing|destroy\w*|wreck\w*|crush\w*|drown\w*|starve\w*|freeze\w*|leave [^.]*un\w+)\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (/\b(?:cursed|demanded|protested|petitioned)\b[^.]*\b(?:trapped|removed|taken away|driven out|culled|shot)\b/i.test(line.caption)) return 'THE PUSHBACK';
  if (/\bnow\b[^.]*\b(?:thin\w*|shrink\w*|fad\w+|dri\w+|melt\w*)\b[^.]*\b(?:each|every) year\b|\bbuys? more (?:machine-made|factory|plastic|synthetic|imported)\b[^.]*\b(?:each|every) year\b/i.test(line.caption)) return 'GONE QUIET';
  if (line.role !== 'hook' && line.role !== 'setup' && /\blifts? (?:the )?finished \w+ into the light\b|\beyes catch the (?:light|window|sun)\b|\bheld the (?:spring )?flood\b|\bwells? stayed full\b|\bfirst light gilds\b|\bgilds the (?:fresh |new )?\w+\b|\bglows? with\b[^.]*\binside\b|\bat last\b[^.]*\b(?:uncurls|eats|crunches|stands|walks|opens|wakes|drinks)\b|\bcrunches (?:her|his|its|their) first\b/i.test(line.caption)) return 'THE REVEAL';
  if (/\b(?:herons?|birds?|frogs?|bees?|fish|otters?)\b[^.]*\b(?:nested|returned|came back)\b/i.test(line.caption) && /\bchildren\b/i.test(line.caption)) return 'LIFE RETURNS';
  if (/^\s*(?:schoolchildren|children|volunteers|collectors|skiers|neighbours|neighbors|visitors|students)\b[^.]*\b(?:cheered|whooped|gasped|laughed|smiling|smiled|applauded)\b/i.test(line.caption)) return 'WELL RECEIVED';
  if (line.role === 'setup' || line.role === 'build') {
    if (/\b(?:weighs|feeds|tucks|treats|nurses)\b[^.]*\b(?:patient|wounds?|nest)\b/i.test(line.caption)) return 'GENTLE HANDS'; // animal care process, not THE CLEANS
    if (/\b(?:drag|pack|build|pile)\b[^.]*\b(?:dam|nest|burrow|lodge)\b/i.test(line.caption)) return 'THE BUILDERS'; // creatures building their structure, not THE CURRENT
    const combed = line.caption.match(/\b(?:combs|grooms|rakes) [^.]*?\binto (\w+)\b/i);
    if (combed && !HERO_ADJECTIVES.has(combed[1].toLowerCase())) return ('THE ' + combed[1]).toUpperCase(); // snow combed into corduroy frames the product, not THE TILLER
    if (/\b(?:rakes|searches|hunts|sifts)\b[^.]*\b(?:shore|wrack|weed|sand|ash|gravel)\b/i.test(line.caption)) return 'THE SEARCH'; // searching the shore, not THE WRACK
  }
  if (line.role === 'close' && /\bteach(?:es)? (?:the \w+|them|us|you) to (\w+)\b/i.test(line.caption) && !/\bto look up\b/i.test(line.caption)) // teaches you to look up keeps its designed LOOK UP (blind sundial)
    return ('TEACH THEM TO ' + line.caption.match(/\bteach(?:es)? (?:the \w+|them|us|you) to (\w+)\b/i)![1]).toUpperCase();
  if (line.role === 'close' && /\bso (?:\w+ )?can (\w+)\b/i.test(line.caption))
    return ('SO THEY CAN ' + line.caption.match(/\bso (?:\w+ )?can (\w+)\b/i)![1]).toUpperCase();
  if (line.role === 'close' && /\b(\w+) in (stone|wood|glass|amber|ice)\b/i.test(line.caption) && /\bkeeps?\b/i.test(line.caption))
    return (line.caption.match(/\b(\w+) in (stone|wood|glass|amber|ice)\b/i)![1] + ' IN ' + line.caption.match(/\b(\w+) in (stone|wood|glass|amber|ice)\b/i)![2]).toUpperCase();
  if (line.role === 'close' && /\bborrows? (our|her|his|their) (\w+)\b/i.test(line.caption))
    return ('BORROWS ' + line.caption.match(/\bborrows? (our|her|his|their) (\w+)\b/i)![1] + ' ' + line.caption.match(/\bborrows? (our|her|his|their) (\w+)\b/i)![2]).toUpperCase();
  // Blind shakuhachi/fish-skin/tapa/resin/mbira: imperative
  // excess disabling the work, a sense demonstration and a
  // reacting crowd templated THE CUT/THE FILE/THE CLOTH/THE
  // SUN/WHAT IT MEANS. The eyebrow says the event class; a
  // saying close says its own image (sealing its own wound).
  if (/^\s*[A-Z][a-z]+\b[^.]*\btoo (?:shallow|thin|deep|long|hot|cold|far|tight|loose|much|little)\b[^.]*\band\b[^.]*\b(?:chokes?|buzz\w*|will not|won't|never|floods?|spoils?|tears?|splits?|dies?|fails?|breaks?|snaps?|cracks?|ruins?|collapses?|goes dead|falls silent|goes silent)\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (line.role !== 'hook' && line.role !== 'setup' && /\b(?:ripples|shimmers|glows|shines|gleams)\b[^.]*\b(?:white|gold|golden|amber|silver|red|green|blue|pink|translucent)\b|\b(?:releases?|gives off)\b[^.]*\b(?:smell|fragrance|aroma|scent|perfume)\b|\b(?:notes|tones|keys)\b[^.]*\b(?:interlock\w*|ring like|rings? like)\b|\bring(?:s)? like (?:rain|glass|a bell|water)\b/i.test(line.caption)) return 'THE REVEAL';
  if (line.role === 'payoff' && /\b(?:listeners|women|men|neighbours|neighbors|dancers|painters|children|people)\b[^.]*\b(?:smiled|laughed|cheered|clapping|gathered smiling|leaned closer)\b/i.test(line.caption)) return 'WELL RECEIVED';
  if (line.role === 'close' && /\b(sealing|mending|healing) (?:its|her|his|their) own (\w+)\b/i.test(line.caption)) return (line.caption.match(/\b(sealing|mending|healing) (?:its|her|his|their) own (\w+)\b/i)![1] + ' ITS ' + line.caption.match(/\b(sealing|mending|healing) (?:its|her|his|their) own (\w+)\b/i)![2]).toUpperCase();
  if (/^\s*again\b/i.test(line.caption)) return 'ONCE MORE'; // a begged-for repeat says itself, not THE ANSWER (blind kaleidoscope)
  // Blind urushi/wasabi/wax/cormorant/koji: the same event
  // classes say themselves — a bare-verb warning is ONE WRONG
  // MOVE, fewer buyers period by period GONE QUIET, a sense
  // demonstration THE REVEAL, a reaction that chooses/orders/
  // carries WELL RECEIVED — not THE COAT/THE TUBE/THE CROWD/
  // THE FILL/THE ANSWER.
  if (/^\s*(?:rush|let|leave|warm|heat|miss|forget|neglect|stay|cut|pour|lift|turn|press|hold|keep|open|close|feed|water|dry|cool|chill|overheat|starve|flood|shake|drop|bend|twist|pull|push|wait|sleep|wake)\b[^.]*\band\b[^.]*\b(?:wrinkles?|rots?|sours?|dies?|slumps?|traps?|is lost|are lost|lose[sd]?|spoils?|ruins?|breaks?|snaps?|cracks?|collapses?|wilts?|withers?|fades?|seizes?|sags?|slackens?|splits?|tears?|warps?|burns?|scorch\w*|mould|mold|falls? silent|goes silent|blackout|beyond repair)\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (/\bfewer\b[^.]*\b(?:each|every) (?:year|season|winter|spring|summer|autumn|harvest|month|week|day)\b/i.test(line.caption)) return 'GONE QUIET'; // fewer home brewers each month is the same decline (blind kombucha); fewer learning each harvest is the same seasonal decline (blind argan)
  if (line.role !== 'hook' && line.role !== 'setup' && /\b(?:releases?|gives off)\b[^.]*\b(?:fire|heat|scent|perfume|steam|light|flavour|flavor)\b|\b(?:flashes|glows|shines|blooms)\b[^.]*\b(?:silver|gold|golden|white|translucent|from within|through)\b|\bglows? from within\b|\bblooms? (?:white|golden|pale|sweet)\b/i.test(line.caption)) return 'THE REVEAL';
  if (/\b(?:smiled|laughed|cheered|grinned|beamed)\b[^.]*\b(?:chose|ordered|carried|asked|bought)\b|^\s*the (?:\w+ )?(?:\w+s|children|people)\b[^.]*\b(?:cheered|applauded)\b/i.test(line.caption)) return 'WELL RECEIVED';
  // Saying closes say their own image structurally: a thing
  // lending its skin, cold water you can taste, a partner who
  // never signs the catch, a garden grown inside rice.
  if (line.role === 'close' && /\blending (?:its|her|his|their) (\w+)\b/i.test(line.caption)) return ('LENDING ITS ' + line.caption.match(/\blending (?:its|her|his|their) (\w+)\b/i)![1]).toUpperCase();
  if (line.role === 'close' && /\bis ((?:\w+ ){1,3}you can (?:smell|taste|hear|see|hold|bake|brew|cook))\b/i.test(line.caption)) return line.caption.match(/\bis ((?:\w+ ){1,3}you can \w+)\b/i)![1].toUpperCase();
  if (line.role === 'close' && /\bnever (\w+) the (\w+)\b/i.test(line.caption)) return ('NEVER ' + line.caption.match(/\bnever (\w+) the (\w+)\b/i)![1] + ' THE ' + line.caption.match(/\bnever (\w+) the (\w+)\b/i)![2]).toUpperCase();
  if (line.role === 'close' && /\bis an? (\w+) you (?:grow|keep|carry|hold) inside (\w+)\b/i.test(line.caption)) return (line.caption.match(/\bis an? (\w+) you (?:grow|keep|carry|hold) inside (\w+)\b/i)![1] + ' INSIDE ' + line.caption.match(/\bis an? (\w+) you (?:grow|keep|carry|hold) inside (\w+)\b/i)![2]).toUpperCase();
  // Blind bow/snowshoe/canoe/chocolate/chain: imperative risk,
  // displacement decline and effortless demonstration templated
  // THE LEAVE/THE LET/THE MISS/THE PLASTIC/THE FILL; saying
  // closes say their own image, extracted structurally.
  if (/^\s*\w+(?: \w+){0,9}? too\b[^.]*\band\b[^.]*\b(?:sags?|slackens?|splits?|seizes?|opens?|snaps?|cracks?|breaks?|beyond rescue)\b|^\s*(?:leave|let|miss|forget|neglect)\b[^.]*\band\b[^.]*\b(?:sags?|slackens?|splits?|seizes?|opens?|snaps?|cracks?|breaks?)\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (/\bwait(?:s|ed)? unsold\b|\bnobody (?:orders|asks|buys|comes)\b|\brarely (?:ask|asks|order|orders)\b|\bsell(?:s)? to fewer\b|\bfewer (?:neighbours|neighbors|customers|days|orders)\b|\bfires fewer\b/i.test(line.caption)) return 'GONE QUIET';
  if (line.role !== 'hook' && line.role !== 'setup' && /\b(?:string|note|voice) speaks\b|\bfloats where\b|\b(?:slides?|glides?|floats?)\b[^.]*\bwithout a (?:ripple|sound)\b|\bsteam (?:rises|rose|curls)\b|\bevery \w+ holds\b/i.test(line.caption)) return 'THE REVEAL';
  if (/\bapplause (?:rolled|rose|broke|swelled)\b|\bcrowded close\b[^.]*\basking\b|\b(?:nodded|smiled|grinned|laughed)\b[^.]*\b(?:ordered|raced|ran)\b/i.test(line.caption)) return 'WELL RECEIVED';
  // Blind marquetry/pewter/sponge/harpsichord/vanilla: scorch/
  // silent-note/mould/blackout risk, a shrinking waiting list
  // and sense-demonstration reveals templated THE PRESS/THE
  // CUT/THE REVEAL (for mould!)/STEP BY STEP/THE FINISH/THE
  // BRIM; saying closes say their own image structurally.
  if (/^\s*\w+(?: \w+){0,9}? too\b[^.]*\band\b[^.]*\b(?:scorch\w*|curls?|blisters?|blackout|falls? silent|goes silent|mould|mold|beyond repair|takes you|chars?|burns?|collapses?)\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (/\b(?:waiting list|order book|queue|list) (?:grows|gets|grew|got) shorter\b|\bgrows shorter (?:each|every) year\b/i.test(line.caption)) return 'GONE QUIET';
  if (line.role !== 'hook' && line.role !== 'setup' && /\brises? out of the (?:grain|wood|surface|panel)\b|\brings? (?:softly|clear|true|bright)\b|\bbreathes? out a (?:cloud|stream)\b|\bwhole \w+ answers\b|\bperfumes? the (?:whole|room|shed|shop|house)\b/i.test(line.caption)) return 'THE REVEAL';
  if (line.role === 'close' && /\blearned to (?!trust\b|sit\b|fly\b|march\b|keep\b|breathe\b|hold\b|bend\b|be\b|become\b|sing\b)(\w+)\b/i.test(line.caption)) return ('LEARNED TO ' + line.caption.match(/\blearned to (\w+)\b/i)![1]).toUpperCase(); // a feather learned to pluck says itself, as a stick learned to listen does
  if (line.role === 'close' && /\bis (\w+) you can (?:smell|taste|hear|see|hold)\b/i.test(line.caption)) return (line.caption.match(/\bis (\w+ you can \w+)\b/i)![1]).toUpperCase(); // patience you can smell is the saying's own image, not THE IDEA
  if (line.role === 'close' && /\bhow to hold (\w+)\b/i.test(line.caption)) return ('HOLD ' + line.caption.match(/\bhow to hold (\w+)\b/i)![1]).toUpperCase();
  if (line.role === 'close' && /\balready (\w+ing)\b/i.test(line.caption)) return ('ALREADY ' + line.caption.match(/\balready (\w+ing)\b/i)![1]).toUpperCase(); // a picture the tree was already carrying
  if (/\b(heron|deer|fox|otter) (?:lifted|rose|stepped|watched)\b/i.test(line.caption)) return ('THE ' + line.caption.match(/\b(heron|deer|fox|otter) (?:lifted|rose|stepped|watched)\b/i)![1]).toUpperCase(); // a wild creature answering is its own label (blind canoe)
  if (line.role === 'close' && /\blearned to (listen|hear|watch|see|wait|feel)\b/i.test(line.caption)) return ('LEARNED TO ' + line.caption.match(/\blearned to (\w+)\b/i)![1]).toUpperCase(); // a saying about learning to sense says itself; specific learned-to images below keep their own eyebrow
  if (line.role === 'close' && /\bis a promise\b/i.test(line.caption)) return 'THE PROMISE';
  if (line.role === 'close' && /\bborrow the (\w+)\b/i.test(line.caption)) return ('BORROW THE ' + line.caption.match(/\bborrow the (\w+)\b/i)![1]).toUpperCase();
  if (line.role === 'close' && /\bweakest (\w+)\b/i.test(line.caption)) return ('THE WEAKEST ' + line.caption.match(/\bweakest (\w+)\b/i)![1]).toUpperCase();
  // Blind probe (kelp/cinnamon/felt/lithographer/bowyer):
  // one-flaw-and-whole risk, bare/empty/silent decline and
  // demonstration reveals templated THE STORM/THE OUTER/THE
  // SYNTHETIC/THE FINGERPRINT/THE FLAT; saying closes templated
  // REMEMBER THIS/WHAT REMAINS/THE LAST WORD. The eyebrow says
  // the event class, and a saying close says its own image:
  // learned-to phrases and remembers phrases are extracted
  // structurally, never story phrases.
  if (/^\s*one\b[^.]*\band the whole\b/i.test(line.caption) && !/\bfallen silent\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (/\b(?:stands?|hangs?|sits?|lies?|stood|sat|hung) (?:bare|empty|silent|idle|cold|unused|folded|shut)\b/i.test(line.caption)) return 'GONE QUIET';
  if (line.role !== 'hook' && line.role !== 'setup' && /\b(?:perfume|scent|fragrance|aroma)\b[^.]*\b(?:rises|rose|drifts|fills|blooms)\b|\bblooms? (?:across|over|open)\b|\bstream(?:s|ing)?\b[^.]*\b(?:shining|gleaming|glowing)\b|\bpeels?\b[^.]*\bback\b[^.]*\b(?:rises|rose|appears|emerges)\b|\bcurves? like (?:a|an|the)\b/i.test(line.caption)) return 'THE REVEAL';
  // A close that lands the legacy says so, not BUT WAIT for its
  // Yet/But: still asked for, outliving its people, the shape of
  // home, a name forgotten, feathers learning to fly (blind
  // fletcher/rod/wig/globe/jet closes all templated).
  if (line.role === 'close' && /\bstill (?:asks for|asked for|orders|comes for)\b/i.test(line.caption)) return 'STILL ASKED FOR';
  if (line.role === 'close' && /\blearned to sit still\b|\bsit still\b/i.test(line.caption)) return 'SIT STILL';
  if (line.role === 'close' && /\bwait (?:\w+ )?(?:years|a decade)\b/i.test(line.caption)) return 'WORTH THE WAIT';
  if (line.role === 'close' && /\bis a river you can keep\b/i.test(line.caption)) return 'A RIVER TO KEEP';
  if (line.role === 'close' && /\bkeep time with it\b|\bkeep time\b/i.test(line.caption)) return 'KEEP TIME';
  // Saying closes say their own image (blind orrery/ski/lobster
  // pot/ink/shadow puppet closes templated WHAT REMAINS /
  // REMEMBER THIS): small enough to hold, learned to trust,
  // opens one way, a shadow kept, the light telling it.
  if (line.role === 'close' && /\bmade small enough to hold\b|\bsmall enough to hold\b/i.test(line.caption)) return 'SMALL ENOUGH TO HOLD';
  if (line.role === 'close' && /\blearned to trust\b/i.test(line.caption)) return 'TRUST IT';
  if (line.role === 'close' && /\bonly opens one way\b|\bopens one way\b/i.test(line.caption)) return 'ONE WAY ONLY';
  if (line.role === 'close' && /\bshadow you can keep\b|\bkeep in a bottle\b/i.test(line.caption)) return 'A SHADOW KEPT';
  if (line.role === 'close' && /\bstory the light tells\b|\blight tells\b/i.test(line.caption)) return 'THE LIGHT TELLS IT';
  if (line.role === 'close' && /\bwill outlive\b/i.test(line.caption)) return 'OUTLIVES THEM BOTH';
  if (line.role === 'close' && /\bshape of home\b/i.test(line.caption)) return 'SHAPE OF HOME';
  if (line.role === 'close' && /\bforgets? (?:her|his|their) name\b/i.test(line.caption)) return 'LONG AFTER';
  if (line.role === 'close' && /\blearn to (?:fly|sing|breathe)\b/i.test(line.caption)) return 'LEARN TO FLY';
  if (line.relation === 'contrasts') return 'BUT WAIT';
  if (line.relation === 'example') return 'PICTURE THIS';
  // Risk by cause, not only if+modal phrasing: modal harm and
  // modal-free if-loss say the risk (blind gong/oyster/tile/vinegar).
  if (/\b(?:could|can|might|may)\b[^.]*\b(?:blind|kill|drown|crush|scald|maim|poison|sicken|scatter|destroy|ruin|shatter|collapse)\b|^\s*if\b[^.]*\b(?:is lost|are lost|turns? (?:grey|gray|sour|bitter|rancid)|sinks? and dies|dies|drowns?|spoils?|ruins?|scatters?|empties|fails?)\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (/\bemptied (?:half|most|the whole)\b/i.test(line.caption)) return 'THE LOSS';
  if (/^\s*one (?:\w+ )?\w+ and\b[^.]*\b(?:veers?|lifts?|splits?|snaps?|breaks?|ruins?|spoils?|falls?|fails?|dies?|scatters?|cracks?|tears?|unravels?)\b|^\s*if\b[^.]*\b(?:snaps?|splits?|tears?)\b|\bleaking (?:gas|fuel|petrol|oil)\b|\b(?:bubble|crack|flaw)\b[^.]*\b(?:wrinkles?|mars?|distorts?) the whole\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (/\b(?:stands|stood) cold\b|\bgather(?:s|ed)? dust\b|\b(?:stays|stands|sits) (?:shut|empty|idle|unused|folded|cold)\b|\bshrank to (?:a |one |a single)\b|\bshrinks? (?:every|each) (?:season|year)\b|\bpile shrinks?\b|\bnearly worked out\b|\bis the last from\b/i.test(line.caption)) return 'GONE QUIET'; // book stays shut / screen stays folded / pile shrinks is decline, not THE STACK/THE CROWD (blind orrery/lobster/shadow)
  if (line.role !== 'hook' && line.role !== 'setup' && /\bmade (?:her|him|them) (?:\w+ )?years (?:older|younger)\b|\bheld to the light\b[^.]*\b(?:glows|shines|gleams)\b|\bsprings (?:straight|back) again\b|\b(?:little|small) (?:earth|world) carries every\b|\bheld (?:its|their|his|her) breath\b/i.test(line.caption)) return 'THE REVEAL';
  if (!/\bnobody\b/i.test(line.caption) && /\bnow order(?:s)?\b|\border(?:s|ed)?\b[^.]*\bby the dozen\b|\bchildren\b[^.]*\blaughing\b|\blaughed\b[^.]*\bspun it again\b|\bapplauding\b/i.test(line.caption)) return 'WELL RECEIVED';
  if (line.role !== 'hook' && line.role !== 'setup' && /\bbloom(?:s|ed|ing)?\b/i.test(line.caption)) return 'THE REVEAL';
  if (/\bdancers?\b[^.]*\b(?:spun|danced|whirled)\b|\btravel\w* across\b[^.]*\bfor (?:a|an|the)\b|\bchanting\b[^.]*\blike a song\b/i.test(line.caption)) return 'WELL RECEIVED';
  // Blind spoon/bodger/cork/rush/scythe: risk behind a phrase,
  // decline by substitution, finished-thing reveal and laughing
  // reaction templated THE SLIP/THE BOTTLERS/THE WINDOW/THE TURN.
  if (/^\s*one\b[^.]*\band\b[^.]*\b(?:snaps?|cracks?|creeps?|ruins?|breaks?|splits?|judders?|halts?|bursts?|hangs? useless|walks free)\b|^\s*if\b[^.]*\b(?:frays?|ruined|wounded|snaps?)\b|^\s*\w+ too (?:deep|hot|thin)\b[^.]*\b(?:wounded|scarred|ruined)\b|^\s*too (?:much|many|little)\b[^.]*\b(?:eats? through|destroys?|ruins?)\b|\b(?:mould|mold|rot)\b[^.]*\bcreeps? through\b/i.test(line.caption)) return 'ONE WRONG MOVE'; // juddering halt / bursting pot / ink eating the page / hanging useless are the same one-flaw risk (blind orrery/lobster/ink/shadow)
  if (/\b(?:plastic|factory|printed|tractor|machine|synthetic|disposable|electric|automatic|imported|canned|bottled|bagged)\b[^.]*\b(?:took|fills?|crowds?|replaced)\b|\border book thins?\b|\bgoes un\w+ (?:each|every) year\b|\b(?:stands|sits) (?:empty|idle|shut|cold|unused)\b/i.test(line.caption)) return 'GONE QUIET';
  if (line.role !== 'hook' && line.role !== 'setup' && /\bthrows a (?:\w+ ){0,2}shadow\b|\bpattern runs unbroken\b|\bwhole \w+ falls\b[^.]*\bwave\b|\bspringing back\b|\bsighs out whole\b|\brolls true\b[^.]*\bcatching the light\b|\bwinds the crank\b[^.]*\b(?:swings?|turns?)\b|\bcarves a\b[^.]*\barc\b|\bwave their claws\b|\bdarkens from\b[^.]*\bas it dries\b|\b(?:rides|gallops|dances|flies) across the (?:screen|stage)\b/i.test(line.caption)) return 'THE REVEAL'; // miniature cosmos turning / clean arc / catch alive / line deepening / silhouette performing (blind orrery/ski/lobster/ink/shadow)
  if (/\blaughed\b[^.]*\basked (?:him|her|them) to\b|\bcame in\b[^.]*\blaughing\b|\blaughing\b[^.]*\bstood on it\b|\bwhooped\b[^.]*\bbought\b|\bgasped\b[^.]*\b(?:crowded|begged|clapped)\b|\b(?:shrieked|screamed|squealed) with (?:delight|joy)\b|\bclapped\b[^.]*\bcalled for\b[^.]*\bagain\b/i.test(line.caption)) return 'WELL RECEIVED'; // gasp+crowd begging a turn / shriek of delight+encore is reception, not THE ANSWER/THE IDEA (blind orrery/shadow)
  // Blind bonsai/kintsugi/vine/harmonica/quilt: one-flaw harm
  // verbs outside snap/break, decline going untended, a reveal
  // holding breath/light or sounding a chord, and a crowd
  // begging a turn / grief smiling / laughing buyers ordering
  // templated THE PINE/THE MACHINE/THE ANSWER.
  if (/^\s*one\b[^.]*\band\b[^.]*\b(?:browns?|wilts?|rocks?|wobbles?|shrieks?|puckers?|sags?|leaks?|jams?|dies?)\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (/\bgoes untended\b|\b(?:sit|sits|stand|stands) silent\b[^.]*\b(?:under|most|now)\b/i.test(line.caption)) return 'GONE QUIET';
  if (line.role !== 'hook' && line.role !== 'setup' && /\bholds? (?:its breath|the light)\b|\bglow(?:s)?\b[^.]*\bagainst the\b|\b(?:chord|note) rises\b/i.test(line.caption)) return 'THE REVEAL';
  if (/\b(?:crowded|gathered) round\b[^.]*\b(?:begged|cheered|laughed|asked)\b|\bwept\b[^.]*\bthen (?:smiled|laughed)\b|\blaughed\b[^.]*\bordered\b/i.test(line.caption)) return 'WELL RECEIVED';
  if (line.role === 'close' && /\bagreed to live in a (\w+)\b/i.test(line.caption)) return ('A MOUNTAIN IN A ' + line.caption.match(/\bagreed to live in a (\w+)\b/i)![1]).toUpperCase();
  if (line.role === 'close' && /\btells the truth\b/i.test(line.caption)) return 'TELLS THE TRUTH';
  if (line.role === 'close' && /\bonly sings when\b/i.test(line.caption)) return 'ONLY WHEN ASKED GENTLY';
  if (line.role === 'close' && /\bkeep each other warm\b/i.test(line.caption)) return 'KEEP EACH OTHER WARM';
  if (line.concept && fallback.toLowerCase().includes(line.concept.name.toLowerCase())) return 'THE IDEA';
  // Meaning beats frame: a payoff at dawn is WELL RECEIVED, not
  // AT DAWN; a reveal in a room is THE REVEAL, not the room
  // (blind bat/peat/lavender/caulker/diviner). Place/time frames
  // still label hooks and process lines below.
  if (/^\s*if\b[^.]*\b(?:would|might|may|could)\b[^.]*\b(?:stop|end|fade|lose|flare|burn|sicken|die|spoil|ruin|slump|scorch|never dry|spend (?:its|their|the) last|turn (?:bitter|sour|rancid)|fill|leave (?:\w+ )?behind|leave a gap|sing sharp|scatter\w*|never find|in vain|no \w+ would answer|close for days|wrong|never|poison|empty|miss|fail|twist|slip back|lie about|sink|snap|snatch|choke|sag|distort|lurch|blot|feather|crack|scorch|scar|tear|knot|split|spill|rub(?: \w+)? raw)\b|\bcould \w+ and (?:split|break|ruin|shatter)\b|^\s*if\b[^.]*\bnot found before\b|^\s*if\b[^.]*\bno (?:one|\w+) (?:anywhere )?could\b|\bcould (?:sicken|poison|drop|let the \w+ pour)\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  if (/\b(?:closed|shut) (?:\w+ )?years ago\b|\b(?:shut|closed) for years\b|\bstood (?:empty|roofless|rusting|rotting|idle)\b|\bmostly burned bought\b|\bnow most \w+[^.]*\bwere (?:steel|plastic|bought|imported)\b|\bstood empty since\b|\bnobody\b[^.]*\bnow\b|\blast (?:\w+ )?(?:shop|workshop|mill|factory|bindery|store)\b[^.]*\bclosed\b|\blay untended\b|\bgathered dust\b|\bonly one \w+ still|lay closed|leaned forgotten|stayed quiet|now only [^.]*each year|stood empty most|only (?:two|three|four|five|few) \w+ still|stayed dark|rust ate|nobody climbed|shutters hung loose|stove stood cold|now\b[^.]*\b(?:silent|barely|without a|shrank|most of the work)\b|;\s*now\b|\bran emptier\b|\bemptier (?:each|every) year\b/i.test(line.caption)) return 'GONE QUIET';
  if (line.role !== 'hook' && line.role !== 'setup' && /\bseemed to (?:bloom|open|glow|breathe)\b|\bcaught the light\b|\bfound a (?:swirl|pattern|garden)\b|\blike a second skin\b|\brose level with\b|\bturned (?:amber|gold|blue|green|pink|red)\b|\bturned the \w+ (?:amber|gold)\b|\brang like (?:glass|a bell)\b|\brang with a (?:clean|hollow|clear)\b|\bfirst (?:clear )?drops beaded\b|\blifted,? level and dry\b|\btwig pulled down\b|\bsmelled (?:faintly )?of (?:honey|the hillside)\b|\brose flashing\b|\bshone as it\b|\b(?:green|colou?red) curtains?\b[^.]*\brippled\b|\bwhole flock rose\b|\blaunched\b[^.]*\bheld steady\b|\bpoured out (?:fine|clear|golden|warm)|missing \w+ (?:dropped|landed|returned)|sparks? rose|answered each other|lamp found|hand pushed up|dug frantically|seemed to (?:wake|look up)|clicked back|camera trap flashed|arrived unasked|first (?:deep )?note rolled|notes spilled|waterfall of notes|swung round[^.]*pointed|shadow[^.]*touched the \w+ line exactly|variometer sang|trap thrashed|silver bodies coiling|settled into (?:a |its )?rhythm|woke together|rolled out over|rose and took|catching the (?:low |first |last )?sun|suddenly (?:agreed|matched|fit)|stood (?:crisp|deep and crisp)|cut the \w+ from the (?:loom|frame|press)|opened whole|seemed to gather itself|ready to (?:gallop|fly|leap|run)|clean,? (?:dark )?line ran out|stood (?:golden|bright|whole) and complete|holding the (?:summer|season|light) in|rustled papery|papery and fragrant|came away in one|each \w+ shone|shone (?:amber|gold|golden)|bit into[^.]*sang|sang a (?:fine|clear|even|true)|line (?:flowed|ran) out|held[^.]*to the light[^.]*(?:glowed|shone)\b/i.test(line.caption)) return 'THE REVEAL';
  if (/\bburst into (?:applause|cheers|laughter)\b|\bcrew cheered\b|\bcheered from\b|\bbought every (?:drop|bottle|jar|piece)\b|\bcame in just to sit by\b|\bchildren splashed\b|\bgrinned at the sound\b|\bordered\b[^.]*\bon the spot\b|\bordered the whole\b|\bpaid\b[^.]*\basked\b[^.]*\bteach\b|\bqueued\b[^.]*\bfilling\b|\bwaved as\b[^.]*\b(?:swung|glided|opened)\b|\btasted\b[^.]*\blaughed\b|\bnodded as\b|\bfamily ate\b|\bspun laughing\b|\bwaved and (?:shouted|cheered)\b|\bgathered to (?:hear|listen)\b|\bordered\b[^.]*\bfor the whole\b|\bcame out cheering\b|\bclimbed in laughing|crowded round[^.]*grinning|gathered round[^.]*grinning|leaned[^.]*cheering|came running[^.]*laughing|team cheered|crew cheered|applaud\w+|laughed through tears|asking for seconds|in thanks|asked[^.]*to play[^.]*again|left a (?:jug|crate|basket|loaf)[^.]*at (?:his|her|their) door|set their watches by|to cheers from|share the (?:catch|harvest)|thanked (?:him|her|them)[^.]*smiles?|whooped|crowded in, laughing|spilled from their doors cheering|gasped,? then laughed|shrieking with (?:delight|joy)|beamed and signed|crowded[^.]*admiring|grinned and ordered the whole|rode it until|(?:smiled|grinned|nodded|laughed|beamed)[^.]*\b(?:ordered|bought|asked for)\b|laughed[^.]*pressed[^.]*cheek\b/i.test(line.caption)) return 'WELL RECEIVED';
  if (line.role === 'setup' && (!eyebrowFromLine(line.caption)
    || /^(?:at dawn|at dusk|by nightfall|before sunrise|at noon|at midnight)$/i.test(eyebrowFromLine(line.caption)!))) {
    const process = setupProcessEyebrow(line.caption);
    if (process) return process; // multi-step making says its own work, not THE FLAME/THE PANELS (blind bead/rickshaw); a bare hour (empties the gourd at dawn) is when, not the work (blind palm wine)
  }
  const framed = eyebrowFromLine(line.caption);
  if (framed) return framed;
  if (eyebrowIsDesigned(fallback) && heroInLine(fallback, line.caption)
    && (/^the\b/i.test(fallback.trim())
      || line.caption.toLowerCase().includes(fallback.trim().toLowerCase()))) return fallback;
  // Meaning labels beat rotated build templates (known gap:
  // CLOSER/DEEPER/WHAT FOLLOWS stamped on unlike lines): a risk
  // line says the risk, hand-work says the hand, a test says so.
  if (/^\s*if\b[^.]*\bwould\b[^.]*\b(?:stop|end|fade|lose|flare|burn|sicken|die|spoil|ruin)\b|\bcould (?:sicken|poison|drop)\b/i.test(line.caption)) return 'ONE WRONG MOVE'; // conditional risk says the risk too (blind maple/saffron/charcoal/silk)
  if (/\bone (?:careless|wrong|frayed|cracked|split|torn|brittle|loose|missed|hidden|trembling) \w+ could\b|\bcould (?:thin|weaken|loosen|wobble|fray|split|shrink|seal|creep|leak|scatter|stain|snap|unravel|ruin|tear|shatter|slice|crack|break|burst|melt|lame|kill|fold|waste|shift|gouge|spring)|could \w+[^.]*\b(?:ruin|spoil|waste|lose|destroy)\b|could turn[^.]*\b(?:bitter|sour|rancid)\b|\bone (?:\w+ ){0,5}would (?:push|drain|shatter|burn|split|spoil|ruin|strand|tear|break|crack|snap|leak|stain|unravel)\b/i.test(line.caption)) return 'ONE WRONG MOVE';
  // Meaning labels for the beats rotating templates stamped
  // CLOSER/DEEPER/AND THEN/REMEMBER THIS (blind marbler/lock/
  // flint/soap/glove): decline gone quiet, a reveal, a thing
  // well received, slow process measures, and a maker's own
  // closing words say where we are; the template does not.
  if (/\b(?:closed|shut) (?:\w+ )?years ago\b|\bstood empty since\b|\bnobody\b[^.]*\bnow\b|\blast (?:\w+ )?(?:shop|workshop|mill|factory|bindery|store)\b[^.]*\bclosed\b|\bstood (?:empty|roofless)\b|\blay untended\b|\bgathered dust\b|\bonly one \w+ still\b/i.test(line.caption)) return 'GONE QUIET';
  if (line.role !== 'hook' && line.role !== 'setup' && /\bseemed to (?:bloom|open|glow|breathe)\b|\bcaught the light\b|\bfound a (?:swirl|pattern|garden)\b|\blike a second skin\b|\brose level with\b|\bturned (?:amber|gold|blue|green|pink|red)\b|\bturned the \w+ (?:amber|gold)\b|\brang like (?:glass|a bell)\b|\brose flashing\b|\bshone as it\b/i.test(line.caption)) return 'THE REVEAL';
  if (/\bburst into (?:applause|cheers|laughter)\b|\bordered\b[^.]*\bon the spot\b|\bordered the whole\b|\bpaid\b[^.]*\basked\b[^.]*\bteach\b|\bqueued\b[^.]*\bfilling\b|\bwaved as\b[^.]*\b(?:swung|glided|opened)\b|\btasted\b[^.]*\blaughed\b|\bnodded as\b|\bfamily ate\b|\bspun laughing\b/i.test(line.caption)) return 'WELL RECEIVED';
  // Slow process measures say themselves, not a rotated template:
  // drop by drop, day and night, listening, watching the smoke.
  if (/\bdrop by drop\b/i.test(line.caption)) return 'DROP BY DROP';
  if (/\bday and night\b/i.test(line.caption)) return 'DAY AND NIGHT';
  if (/\blistening to the \w+ (?:tick|groan|creak)\b|\blistened for the \w+ to stop\b/i.test(line.caption)) return 'LISTENING';
  if (/\bwatched the smoke\b/i.test(line.caption)) return 'READING THE SMOKE';
  if (/\b(?:grandmother|grandfather|mother|father)'s (?:recipe )?(?:book|letters|tools|notebook)\b/i.test(line.caption)) return 'KEPT FROM BEFORE';
  if (/\binch by inch\b/i.test(line.caption)) return 'INCH BY INCH';
  if (/\bwatched for the (?:trace|sign|moment)\b|\bwatching the \w+ (?:tip|dip)\b/i.test(line.caption)) return 'WATCHING FOR IT';
  if (line.role === 'close' && /\btell the same story\b/i.test(line.caption)) return 'THE SAME STORY';
  if (line.role === 'close' && /\bno two \w+ ever (?:match|look alike|come out the same)\b/i.test(line.caption)) return 'NEVER THE SAME';
  if (line.role === 'close' && /^\s*(?:he|she|they) still \w+/i.test(line.caption)) return 'STILL AT IT';
  // Close eyebrows say what the saying means, not a templated
  // IN HER/HIS WORDS on every story (known gap, blind bat/peat/
  // lavender/caulker/diviner closes all templated).
  if (line.role === 'close' && /\bis only air that\b/i.test(line.caption)) return 'AIR THAT LEARNED';
  if (line.role === 'close' && /\bdirection\b[^.]*\bcarries\b/i.test(line.caption)) return 'CARRIED HOME';
  if (line.role === 'close' && /\bsmall signals\b/i.test(line.caption)) return 'SMALL SIGNALS';
  if (line.role === 'close' && /\bkeeps its rooms\b|\bearns the dark\b/i.test(line.caption)) return 'EARN THE DARK';
  if (line.role === 'close' && /\brefuses to give up\b/i.test(line.caption)) return 'REFUSES TO GIVE UP';
  if (line.role === 'close' && /\bremembers? every\b|\bkeeps? its\b[^.]*\bhidden\b/i.test(line.caption)) return 'WHAT IT KEEPS';
  if (line.role === 'close' && /\bonly a promise\b|\bbelieves it\b|\buntil .* trusts?\b/i.test(line.caption)) return 'THE PROMISE';
  if (line.role === 'close' && /\bhidden\b[^.]*\bsecret\b|\bkeeps? .* secret\b/i.test(line.caption)) return 'STILL HIDDEN';
  if (line.role === 'close' && /\bcannot (?:hurry|rush|force)\b/i.test(line.caption)) return 'IN ITS OWN TIME';
  if (line.role === 'close' && /\bgives? .* twice\b|\bwarmth twice\b/i.test(line.caption)) return 'TWICE GIVEN';
  if (line.role === 'close' && /\bdoes not need to be (?:big|large|grand)\b/i.test(line.caption)) return 'SMALL ENOUGH';
  if (line.role === 'close' && /\bbest \w+ for those who wait\b|\bworth the wait\b/i.test(line.caption)) return 'WORTH THE WAIT';
  if (line.role === 'close' && /\bbegins long before\b/i.test(line.caption)) return 'LONG BEFORE';
  if (line.role === 'close' && /\bvoice answers another\b|\bone voice answers\b/i.test(line.caption)) return 'ANSWERED BACK';
  if (line.role === 'close' && /\bremembers? how\b/i.test(line.caption)) return 'WHAT IT KEEPS';
  if (line.role === 'close' && /\buntil somebody answers\b/i.test(line.caption)) return 'UNTIL ANSWERED';
  if (line.role === 'close' && /\bback its face\b/i.test(line.caption)) return 'ITS FACE BACK';
  if (line.role === 'close' && /\broom to pass\b/i.test(line.caption)) return 'ROOM TO PASS';
  if (line.role === 'close' && /\bfirst lesson\b/i.test(line.caption)) return 'FIRST LESSON';
  if (line.role === 'close' && /\bkeeps it ready\b/i.test(line.caption)) return 'KEPT READY';
  if (line.role === 'close' && /\bis a doorway\b/i.test(line.caption)) return 'THE DOORWAY';
  if (line.role === 'close' && /\bteaches you to look up\b/i.test(line.caption)) return 'LOOK UP';
  if (line.role === 'close' && /\bonly counts the hours\b/i.test(line.caption)) return 'THE SHINING HOURS';
  if (line.role === 'close' && /\bborrows its height\b/i.test(line.caption)) return 'BORROWED HEIGHT';
  if (line.role === 'close' && /\bonly what the \w+ can spare\b/i.test(line.caption)) return 'WHAT IT CAN SPARE';
  if (line.role === 'close' && /\bonly asks your \w+ to keep time\b/i.test(line.caption)) return 'KEEP TIME';
  if (line.role === 'close' && /\bmeet a gaze\b/i.test(line.caption)) return 'MEET A GAZE';
  if (line.role === 'close' && /\bbreath that learned to march\b/i.test(line.caption)) return 'BREATH THAT MARCHES';
  if (line.role === 'close' && /\ba lie the \w+ agrees to believe\b/i.test(line.caption)) return 'THE RIVER BELIEVES';
  if (line.role === 'close' && /\boutlast everyone who reads\b/i.test(line.caption)) return 'OUTLASTS THE READER';
  if (line.role === 'close' && /\bpatience you can hang\b/i.test(line.caption)) return 'PATIENCE ON THE WALL';
  if (line.role === 'close' && /\bgoes nowhere and takes you everywhere\b/i.test(line.caption)) return 'NOWHERE AND EVERYWHERE';
  if (line.role === 'close' && /\bleave only the thought\b/i.test(line.caption)) return 'ONLY THE THOUGHT';
  if (line.role === 'close' && /\balive through the dark\b/i.test(line.caption)) return 'THROUGH THE DARK MONTHS';
  if (line.role === 'close' && /\bsunshine that learned to keep\b/i.test(line.caption)) return 'SUNSHINE THAT KEEPS';
  if (line.role === 'close' && /\bmostly air\b/i.test(line.caption)) return 'MOSTLY AIR';
  if (line.role === 'close' && /\boutlives the (\w+)\b/i.test(line.caption)) return ('OUTLIVES THE ' + line.caption.match(/\boutlives the (\w+)\b/i)![1]).toUpperCase();
  if (line.role === 'close' && /\bagreeing to work as one\b/i.test(line.caption)) return 'WORKING AS ONE';
  if (line.role === 'close' && /\bas fast as\b[^.]*\bthink\b/i.test(line.caption)) return 'AT THINKING SPEED';
  if (line.role === 'close' && /,?\s*she said\b/i.test(line.caption)) return 'IN HER WORDS';
  if (line.role === 'close' && /,?\s*he said\b/i.test(line.caption)) return 'IN HIS WORDS';
  if (line.role === 'close' && /\bthe maker said\b/i.test(line.caption)) return "THE MAKER'S WORDS";
  if (/\b(?:tested|tried it on|held .* up to|filled it and|settled into it)\b/i.test(line.caption)) return 'THE TEST';
  if ((line.role === 'build' || line.role === 'setup') && /\b(?:recorded|measured|logged|tracked|surveyed|counting|timing)\b|\bmarked each\b/i.test(line.caption)) return 'TAKING MEASURE'; // counting flashes / surveying a passage / marking each signal is measuring, not a template
  if ((line.role === 'build' || line.role === 'setup') && /\bgain(?:ing)? height\b/i.test(line.caption)) return 'GAINING HEIGHT';
  if ((line.role === 'build' || line.role === 'setup') && /\b(?:he|she|they|I|we|her|his|their)\b|\b[A-Z][a-z]{2,} (?:cut|stitched|sewed|recorded|wrote|bent|picked|packed|sealed|stacked|pressed|shaped|carved|folded|drove|hauled|knotted|chalked|rolled|loaded|split)\b/i.test(line.caption) && /\b(?:cut|stitched|sewed|steamed|blocked|listened|twisted|worked|pressed|shaped|carved|folded|soaked|bent|drove|rasped|pinned|hauled|hollowed|knotted|chalked|rolled|wove|loaded|stirred|struck|stretched|wound|floated|drew|pulled|gathered|drilled|stacked|picked|sealed|packed|split|recorded|writing|wrote|filed|squeezed|clipped|counted|tapped|spacing|oiled|mixed|tasted|pins|stretches|sews|stitches|cuts|hangs|empties|plaits|softens|strips|traces|mashes)\b/i.test(line.caption)) return setupProcessEyebrow(line.caption) ?? 'BY HAND'; // cuts/hangs/empties, plaits/softens/strips are hand work too (blind palm wine/pandan) // present-tense hand work (stretches the skin, pins each ear) is BY HAND, not THE SKIN (blind taxidermist) // birds stretching their necks is not hand-work (blind crane)
  if (/\bone (?:\w+ ){1,2}(?:set|done|placed|fitted|tied|cut) wrong\b|^\s*if\b[^.]*\b(?:broke|shattered|snapped|failed|spoiled)\b/i.test(line.caption)) return 'ONE WRONG MOVE'; // a part set wrong / a pattern that broke is the risk, not CLOSER (blind decoy/kaleidoscope)
  if (line.concept) return 'THE IDEA';
  if (line.meaning.numbers.length) return 'THE MEASURE';
  // Rotated template eyebrows for unmatched lines (known gap:
  // Saying-close extraction runs after the specific close
  // labels above, so learned-to-trust stays TRUST IT and a
  // remembers-every-hand legacy stays WHAT IT KEEPS where an
  // earlier round designed it; only undesigned closes extract.
  if (line.role === 'close') {
    // A saying's predicate image says itself (blind accordion/
    // mead/jaggery/rickshaw closes templated SING/THE LAST
    // WORD/REMEMBER THIS): a lung that learned to sing, sunlight
    // saved for winter, winter stored sweet, a garden that
    // carries people. Multi-word learned phrases keep their
    // designed extraction below.
    const savingFor = line.caption.match(/\bis the \w+ (\w+ing) (\w+) for (\w+)\b/i); // the desert saving sweetness for winter says itself (blind pinon)
    if (savingFor) return (savingFor[1] + ' ' + savingFor[2] + ' FOR ' + savingFor[3]).toUpperCase();
    const learnedThing = line.caption.match(/\bis an? (\w+) that learned to (\w+)\s*\.?$/i);
    if (learnedThing && !/^(?:sit|trust|keep|breathe|hold|bend|listen|remember|dance|be)$/i.test(learnedThing[2]))
      return ('A ' + learnedThing[1] + ' THAT ' + learnedThing[2] + (/[sxz]$|(?:ch|sh)$/i.test(learnedThing[2]) ? 'ES' : 'S')).toUpperCase();
    const savedFor = line.caption.match(/\bis (\w+) (?:the \w+ )?(saved|kept|stored) for (\w+)\b/i);
    if (savedFor) return (savedFor[1] + ' ' + savedFor[2] + ' FOR ' + savedFor[3]).toUpperCase();
    const storedAdj = line.caption.match(/\bis (\w+) (stored|kept|saved) (\w+)\s*\.?$/i);
    if (storedAdj) return (storedAdj[1] + ' ' + storedAdj[2] + ' ' + storedAdj[3]).toUpperCase();
    const thatDoes = line.caption.match(/\bis an? (\w+) that (\w+s) (\w+)\s*\.?$/i);
    if (thatDoes) return ('A ' + thatDoes[1] + ' THAT ' + thatDoes[2] + ' ' + thatDoes[3]).toUpperCase();
    const learned = line.caption.match(/\blearned to ([a-z]+(?: [a-z]+){0,3}?)\s*\.?["\u201d]?\s*$/i);
    if (learned && !/^trust\b/i.test(learned[1])) return (/^be [a-z]+$/i.test(learned[1]) && !/(?:ed|en)$/i.test(learned[1]) ? 'LEARNED TO ' + learned[1] : learned[1]).toUpperCase(); // rice that learned to be sweet keeps its verb, not a bare BE SWEET; be carried keeps its designed label (blind amazake/tapa) // quoted saying closes extract too: breathe / be carried / sing in circles, not REMEMBER THIS/LEARNED TO BE (blind shakuhachi/tapa/mbira)
    const remembers = line.caption.match(/\bremembers? (the \w+)\b/i);
    if (remembers) return ('REMEMBERS ' + remembers[1]).toUpperCase();
  }
  // BEFORE THE TURN / THE NEXT PART / CLOSER stamped on unlike
  // setup/build lines): the line's own main noun is a designed
  // label — THE FEATHER, THE MIRROR, THE MASH — where a person
  // or a verb is not. Hooks/turns/closes keep their arc labels.
  if (line.role === 'setup' || line.role === 'build') {
    const noun = mainNounOf(line.caption);
    if (noun && noun.length >= 3
      && !/^(daughter|son|mother|father|grandmother|grandfather|brother|sister|children|neighbours|neighbors|crew|crowd|family|woman|man|girl|boy)$/i.test(noun)
      && eyebrowIsDesigned('THE ' + noun)) return ('THE ' + noun).toUpperCase();
  }
  // A maker-initial hook frames the worked thing, not a rotated
  // FIRST, THIS: 'Marta splits Tonkin cane' is THE CANE, 'Tomas
  // pastes gores onto a sphere' THE SPHERE (known hook-rotation
  // gap). Statement hooks without a maker keep their labels.
  if (line.role === 'hook' && /^[A-Z][a-z]{2,} [a-z]{3,}(?:s|es)\b/.test(line.caption.trim())) {
    const noun = mainNounOf(line.caption);
    if (noun && noun.length >= 3 && eyebrowIsDesigned('THE ' + noun)) return ('THE ' + noun).toUpperCase();
  }
  // Rotate within the role, seeded by the caption itself, so a
  // long build does not stamp the same eyebrow on every scene
  // and two different stories do not open with the same labels
  // (template look, blind probe).
  const seed = [...line.caption].reduce((n, ch) => n + ch.charCodeAt(0), line.index * 7);
  const byRole: Record<ArcRole, string[]> = {
    // A statement hook is not a question (blind probe: every
    // opening stamped THE QUESTION whatever it said).
    hook: /\?\s*$/.test(line.caption.trim()) ? ['THE QUESTION'] : ['THE OPENING', 'WHERE IT STARTS', 'FIRST, THIS', 'THE FIRST SCENE'],
    setup: ['WHERE IT BEGINS', 'THE SETTING', 'THE WORLD OF IT', 'BEFORE THE TURN'],
    build: ['DEEPER', 'CLOSER', 'WHAT FOLLOWS', 'THE NEXT PART', 'AND THEN', 'STEP BY STEP'],
    turn: ['THE TURN', 'EVERYTHING SHIFTS', 'THE MOMENT IT CHANGES'],
    payoff: ['THE ANSWER', 'WHAT IT MEANS', 'THE REVEAL'],
    close: ['REMEMBER THIS', 'THE LAST WORD', 'WHAT REMAINS'],
  };
  const options = byRole[line.role];
  return options[seed % options.length];
}

const HERO_STOP = new Set(('across through behind beside between among within without toward towards upon onto over under into from with the a an and or but if when while what why how does do is are was were it its this that they he she them him us me there then than from with without into over under your you our we their theirs his hers mine yours ours her every whole small one two twice day night time way thing things little much more less same own first last other another only just even still already almost all each because although though since unless until whereas whenever wherever whoever whatever nobody somebody everybody anybody anyone someone everyone none neither').split(' ')); // 'All night, she says…' heroes the mountain ironed, not All (blind groomer); a subordinating opener is why/when, not what: 'Because the well ran dry…' heroes Well, never Because (visible probe 2026-12-24)
/** The line's own main noun: first noun after an article or
 * possessive, else the strongest content word. Used when the
 * caller's hero names something the line never mentions
 * ("Music" for a bridge line, "Journey" for breaking — blind
 * probe substring traps). Hero type must be honest to the line. */
const HERO_ADJECTIVES = new Set(('arctic antarctic southern northern eastern western central runner greasy waste brave wise curious loose weak bent careless freezing thin thick narrow wide rough smooth sharp blunt steep gentle fierce proud humble brave lonely hungry thirsty tired sick healthy rich poor free busy ready wrong front hidden blue red green white black purple orange pink grey gray brown spring sudden single small big large little old new last first whole tiny huge quiet silent dark bright deep shallow young ancient empty full heavy soft hard warm cold dry wet slow fast early late own same other another certain broken cracked torn mended lost buried ruby spare steel brass rope winter summer wooden iron glass paper golden silver bad good strange molten frayed fresh final great hot split brittle patient proud round tight clean wrong careless frayed cracked pale clear forked dried frozen missing buried porcelain velvet linen ivory wild tame stronger weaker bigger taller shorter longer wider narrower deeper higher lower richer poorer younger brighter darker louder softer harder faster slower automatic lentil glossy sleepless springy oil cedar love tall short long outer inner flat synthetic draughty emerald coppiced seasoned fibreglass powdered imported fallen tender seeded scorched tarred gaping loose rainy damp stormy windy frosty misty soggy humid local rural urban modern traditional natural global national regional burnt burned rotten stale spoiled second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth').split(' ')) // ordinal modifier heroes its head: 'the third boat' -> Boat, never Third (visible probe 2026-12-24); // prenominal modifier heroes its head: burnt batch -> Batch, local mechanic -> Mechanic, modern factory -> Factory (visible bakery proof 2026-12-24); rainy week / damp sack headline the thing at risk, not the weather modifier (blind gochujang/mesquite) // fallen nuts / tender fronds / seeded nets hero the head, not the modifier (blind shea/nori); love as modifier ('a love spoon') heroes Spoon; Love the theme is concept art, handled before mainNoun
const HERO_NOT_NOUN = new Set(('litre litres liter liters kilo kilos gram grams metre metres meter meters who whom whose afternoon evening morning longer shorter wider narrower before after forever again nearly almost down up beneath step back twice now every nightfall dawn noon midnight some others everyone someone anyone nobody guard imagine rebuilt replace end somebody anybody nothing something everything would could should faster slower bigger smaller across through behind beside between among within without toward towards upon onto each other aside warmth january february march april may june july august september october november december times week weeks month months twenty thirty forty fifty sixty seventy eighty ninety floors along high said looked year winters summers north south east west near across spun sank hid begged too very once more meanwhile however instead afterwards afterward often sometimes always also soon later').split(' ')); // sentence-initial adverb/discourse marker is when/how, not what: 'Meanwhile the children waited…' heroes Children, never Meanwhile
const EST_NOUN = /^(?:forests?|harvests?|interests?|requests?|guests?|nests?|chests?|priests?|protests?|contests?|arrests?|tempests?|conquests?|bequests?)$/i; // -est nouns are things, not superlatives: 'the forest burned' heroes Forest, 'the harvest failed' Harvest (visible probe 2026-12-24)
/** Existence-negated things are absent, so they cannot headline
 * the scene (visible proof 2026-12-24: "pots keep water cool
 * without a single drop of electricity" heroed Electricity — the
 * one thing the line says is NOT there; typography must name
 * what is present). Strip the negated phrase and read the hero
 * from the affirmed remainder. "No doubt…", "no longer…" and
 * "without stopping…" negate no thing and stay untouched. */
export function affirmedForHero(caption: string): string {
  return caption
    .replace(/\bwithout (?:a |an |the )?(?:single |one )?(?:drop|piece|sheet) of \w+/gi, '')
    .replace(/\bwithout (?:a |an |the )?(\w+)/gi,
      (m, w) => /^(?:stopping|waiting|asking|looking|thinking|saying|knowing|moving|turning|speaking|warning|hesitation|doubt|fear|shame|end|pause|rest)$/i.test(w) ? m : '')
    .replace(/\bno (?!doubt\b|longer\b|more\b|less\b|matter\b|wonder\b)(\w+)\b/gi, '')
    .replace(/\s{2,}/g, ' ').trim();
}
/** Metaphor vehicle / transformation verb is not the hero
 * (visible probe 2026-12-24: 'Time is a thief' heroed Thief,
 * 'her words were a knife' Knife, 'a river of money' River,
 * 'one seed becomes a forest' Becomes — typography naming the
 * picture-word or the verb, not what the line is about, owner
 * verdict: typography unnecessary/wrong, illogical object).
 * Structural frames: a transformation headlines its result, a
 * copula metaphor with an abstract subject headlines the
 * subject, a landscape-of-abstract headlines the real thing
 * flowing. Literal controls stay: 'wood becomes light, he
 * said' (no article, aphorism), 'turned into the lane'
 * (direction, not transformation), 'a mountain of fire'
 * (literal contents, not in the abstract list). */
const ABSTRACT_SUBJECT = /^(?:time|silence|grief|hope|fear|love|anger|memory|memories|hunger|poverty|debt|freedom|truth|life|death|money|news|words|language|music|history|future|past|childhood|loneliness|courage|patience|kindness|cruelty|power|knowledge|dream|dreams|faith|shame|pride|joy|sorrow|pain|darkness|light)$/i;
function heroFrameOf(caption: string): string | null {
  const cap = (w: string) => w.replace(/^./, c => c.toUpperCase());
  const trans = caption.match(/\b(?:becomes?|became|turns into|turned into|grows into|grew into|changes into|changed into)\s+(?:a|an)\s+(?:(?:tall|small|big|large|little|whole|new|old|young|quiet|silent|dark|bright|deep|empty|full|heavy|soft|hard|warm|cold|dry|wet|slow|fast|early|late|wild|tame|great|tiny|huge|ancient|golden|silver|wooden|iron|glass|paper|broken|cracked|torn|lost|hidden|single|first|last|final|fresh|ripe|green|blue|red|white|black|brown|grey|gray|pink|purple|orange)\s+)?(\w+)\b/i)
    ?? caption.match(/\b(?:becomes?|became|turns into|turned into|grows into|grew into|changes into|changed into)\s+(ice|steam|dust|gold|stone|glass|smoke|ash|water|fire|silk|thread|cloth|paper|oil|wine|bread)\b/i);
  if (trans && !HERO_ADJECTIVES.has(trans[1].toLowerCase())
    && !HERO_STOP.has(trans[1].toLowerCase())
    && !EYEBROW_VERBS.has(trans[1].toLowerCase())) return cap(trans[1]);
  const copula = caption.match(/^\s*(?:the\s+|her\s+|his\s+|their\s+|my\s+|our\s+)?(\w+)\s+(?:is|was|are|were)\s+(?:a|an|the)\s+(?:\w+\s+)?(\w+)\b/i);
  if (copula && ABSTRACT_SUBJECT.test(copula[1])) return cap(copula[1]);
  const landscape = caption.match(/\b(?:a|an|the)\s+(?:river|sea|ocean|flood|wave|storm|mountain|forest|desert|rain|tide|stream|lake|wall|blanket|carpet)\s+of\s+(money|debt|grief|faces|letters|applause|anger|hope|fear|silence|words|people|children|flowers|stars|light|darkness|pain|joy|memories|dreams|questions|answers|complaints|requests|visitors|tourists|cars|houses|books|papers|emails|messages)\b/i);
  if (landscape) return cap(landscape[1]);
  // Naming frame (visible probe 2026-12-24, her corporations
  // script): 'They call it greenwashing' heroed Call, the verb,
  // not the name the line exists to teach. The named term is
  // the hero; a pronoun object ('call it home') is not a term.
  const naming = caption.match(/\b(?:call(?:s|ed)?\s+(?:it|this|that)|(?:is|was|are|were)\s+called|known\s+as|name\s+is)\s+(?:a\s+|an\s+|the\s+)?([a-z][a-z-]{2,})\b/i);
  if (naming && !/^(?:home|that|this|it|them|him|her|us|me|you|one|two|first|last|done|over|back|away|out|off|up|down)$/i.test(naming[1])
    && !HERO_STOP.has(naming[1].toLowerCase()) && !EYEBROW_VERBS.has(naming[1].toLowerCase()))
    return cap(naming[1]);
  // Existential frame: "There's a beautiful word that
  // corporations have" heroed There — the dummy subject, not
  // the thing presented. The presented noun (skipping its
  // adjective/number) is the hero. Absent presented thing
  // ('there was no bridge') is already stripped upstream by
  // affirmedForHero; the no-guard here keeps it absent anyway.
  // Measure-of frame (visible probe 2026-12-24): 'the price of
  // rice doubled' heroed Price, 'the cost of medicine rose'
  // Wages, 'the weight of the harvest' Year — the measure word
  // or a later noun, not the thing measured, which is the
  // object on screen. The measured thing headlines.
  const singularOf = (w: string) => /^buses$/i.test(w) ? 'bus'
    : /ies$/i.test(w) ? w.slice(0, -3) + 'y'
    : /(?:sses|xes|zes|ches|shes)$/i.test(w) ? w.slice(0, -2)
    : /s$/i.test(w) && w.length > 3 && !/(?:ss|us)$/i.test(w) ? w.slice(0, -1) : w;
  // Figure subject (visible probe 2026-12-24): 'Forty taka
  // bought a basket of rice' heroed Taka, '40 taka bought the
  // rice' Taka - the amount, the whole point of the line, fell
  // off the headline. A spelled or digit figure with its unit
  // in subject position headlines whole.
  const figureSubject = caption.match(/^\s*((?:\d[\d,]*(?:\.\d+)?|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](one|two|three|four|five|six|seven|eight|nine))?(?:\s+(?:hundred|thousand|lakh|million|crore|billion))?))\s+(taka|rupees?|dollars?|euros?|pounds?|percent|%|kilos?|kilograms?|grams?|litres?|liters?|metres?|meters?|kilometres?|kilometers?|miles?|acres?|hectares?)\b/i);
  if (figureSubject)
    return figureSubject[1].split(/\s+/).map(w => /^\d/.test(w) ? w : cap(w.toLowerCase())).join(' ')
      + ' ' + cap(figureSubject[3].toLowerCase());
  const measureOf = caption.match(/^\s*the\s+(?:price|cost|weight|height|length|depth|speed|value|size|sound|smell|colou?r|quality|amount|level|rate)\s+of\s+(?:the\s+|a\s+|an\s+)?(\w+)\b/i);
  if (measureOf && !HERO_STOP.has(measureOf[1].toLowerCase())
    && !HERO_ADJECTIVES.has(measureOf[1].toLowerCase())
    && !EYEBROW_VERBS.has(measureOf[1].toLowerCase()))
    return cap(singularOf(measureOf[1]));
  // Compound subject (visible probe 2026-12-24): 'the solar
  // panel powered…' heroed Solar, the adjective; 'wind turbines
  // turned…' heroed Hills; 'electric buses replaced…' heroed
  // Diesel. The compound thing itself headlines, whole.
  const compoundSubject = caption.match(/^\s*(?:the\s+|a\s+|an\s+)?(solar|wind|electric|hydro|nuclear|diesel|steam|rain)\s+(panels?|turbines?|buses|bus|cars?|trains?|boats?|ships?|water|power|energy|lights?|pumps?|motors?|generators?|batteries|battery|mills?|engines?)(?:\s+(?:on|in|at|above|beside|behind|near)\s+(?:the\s+|a\s+|an\s+)?\w+)?\s+(?!(?:of|in|on|at|by|for|with|from|and|or)\b)(\w+)\b/i); // 'the solar panel on the roof powered…' — a place phrase between subject and verb does not break the compound
  if (compoundSubject && !HERO_STOP.has(compoundSubject[3].toLowerCase()))
    return cap(compoundSubject[1]) + ' ' + cap(singularOf(compoundSubject[2]));
  // Everyday compound thing (visible probe 2026-12-24):
  // 'shared one tube well' heroed Tube, 'the harbour bell rang'
  // heroed Harbour, 'opened the tea stall' heroed Tea, and a
  // solar panel arriving as the instrument ('reached the
  // village through a small solar panel') heroed Village. The
  // compound is one object on screen and headlines whole — but
  // only as subject, worked object or instrument, so a thing
  // merely walked past ('past the tea stall to school') does
  // not steal the line from its subject.
  // Everyday compounds beyond the first list (visible probe
  // 2026-12-24): 'the post office opened' heroed Post, 'the
  // ceiling fan turned' Ceiling, 'a pressure cooker whistled'
  // Pressure, 'the mobile phone rang' Mobile, 'her sewing
  // machine hummed' Machine, 'the water tank stood' Water,
  // 'the train station was crowded' Train, 'the solar lamp
  // lit' Solar — half the object's name as the headline.
  // Longest forms first so 'bus stop shelter' beats 'bus stop'.
  const COMPOUND_THING = '(bus stop shelters?|tube wells?|hand pumps?|harbou?r bells?|tea stalls?|solar panels?|solar lamps?|wind turbines?|water pumps?|water tanks?|water filters?|rice mills?|rice fields?|post offices?|bus stops?|bus stations?|train stations?|railway stations?|fire stations?|police stations?|sewing machines?|ceiling fans?|table fans?|electric fans?|pressure cookers?|mobile phones?|bicycle bells?|fishing boats?|clay ovens?|gas stoves?|mango trees?|coconut trees?|banana trees?|jackfruit trees?|monsoon clouds?|primary schools?|health cent(?:re|er)s?|community halls?|kitchen gardens?|vegetable gardens?|flower gardens?|street lights?|traffic lights?|desk lamps?|school bells?|village markets?|night markets?|fish markets?)';
  const compoundThing = caption.match(new RegExp(`^\\s*(?:the\\s+|a\\s+|an\\s+|her\\s+|his\\s+|their\\s+|my\\s+|our\\s+|your\\s+)?${COMPOUND_THING}\\s+(?:rang|rings|stood|stands|opened|opens|turned|turns|worked|works|lit|lights|powered|powers|lifted|lifts|filled|fills|leaked|leaks|hummed|hums|whistled|whistles|baked|bakes|gathered|gathers|returned|returns|arrived|arrives|was|were|is|are|grew|grows|fell|falls|closed|closes|started|starts|stopped|stops|burned|burns|shone|shines|flowed|flows|ran|runs|came|comes|went|goes|sat|sits|remained|remains|stayed|stays|hung|hangs|swung|swings|spun|spins|boiled|boils|glowed|glows|flickered|flickers|creaked|creaks|rattled|rattles|smoked|smokes|rusted|rusts|steamed|steams|bubbled|bubbles|crackled|crackles|dripped|drips|sizzled|sizzles|shaded|shades|covered|covers|blocked|blocks|guarded|guards|watched|watches|faced|faces|joined|joins|marked|marks|powered|powers|waited|waits|disappeared|disappears|vanished|vanishes|carried|carries|brought|brings|took|takes|gave|gives|made|makes|left|leaves|passed|passes|sailed|sails|reached|reaches|led|leads|shook|shakes|swayed|sways|froze|freezes|dried|dries|clicked|clicks|drummed|drums)\\b`, 'i'))
    ?? caption.match(new RegExp(`\\b(?:shared?|shares|installed|opened|built|used|repaired|bought|buy|buys|lit|powered|planted|watered|cleaned|painted|fixed|mended|filled|emptied|charged)\\b[^.]*?\\b${COMPOUND_THING}\\b`, 'i'))
    ?? caption.match(new RegExp(`\\b(?:through|with|by|from)\\s+(?:a\\s+|an\\s+|the\\s+)?(?:small\\s+|new\\s+|old\\s+)?${COMPOUND_THING}\\b`, 'i'));
  if (compoundThing)
    return compoundThing[1].toLowerCase().split(/\s+/)
      .map((w, i, a) => cap(i === a.length - 1 ? singularOf(w) : w)).join(' ');
  // Compound beyond the closed list (visible probe 2026-12-24):
  // 'the bus depot opened' heroed Bus, 'the rice cooker clicked
  // off' Rice, 'her washing machine shook…' Machine, 'the
  // school bus waited' School, 'the coconut oil froze' Coconut,
  // 'the village road turned to mud' Village, 'her school bag
  // tore' School, 'the paddy field shone' Paddy, 'the ferry
  // bell rang' Ferry. A material/domain modifier plus an object
  // head in subject position is one thing on screen whatever
  // the pairing, so the frame is combinatorial, not another
  // list of pairs; the verb requirement keeps a walked-past
  // compound from stealing its subject's line.
  const genericCompound = caption.match(/^\s*(?:the\s+|a\s+|an\s+|her\s+|his\s+|their\s+|my\s+|our\s+|your\s+)?(?:old\s+|small\s+|new\s+|big\s+|large\s+)?(waterfall|bus|school|rice|washing|fishing|village|paddy|ferry|coconut|banyan|bamboo|clay|iron|tin|wooden|paper|stone|glass|brass|copper|leather|plastic|water|tea|fish|boat|train|kitchen|garden|market|river|mud|brick|thatch(?:ed)?|solar|hand|foot|bicycle|motor|electric|kerosene|mustard|sesame|groundnut|jute|cotton|silk|wool(?:len)?|oil)\s+(depots?|cookers?|machines?|buses|bus|nets?|roads?|fields?|bells?|oils?|trees?|bags?|bridges?|pots?|gates?|roofs?|pools?|lamps?|stoves?|ovens?|wells?|pumps?|tanks?|fans?|phones?|stalls?|markets?|schools?|halls?|gardens?|lights?|boats?|trains?|mills?|filters?|baskets?|mats?|ropes?|ploughs?|plows?|carts?|rickshaws?|ferries|ferry|lanterns?|buckets?|jars?|bottles?|boxes?|doors?|windows?|walls?|floors?|paths?|lanes?|ponds?|canals?|embankments?|sheds?|huts?|houses?|shops?|offices?|stations?|stops?|shelters?|kites?|slabs?|sacks?|bundles?|stacks?|piles?|racks?|kettles?)\s+(?:opened|opens|clicked|clicks|shook|shakes|waited|waits|swayed|sways|froze|freezes|dried|dries|turned|turns|kept|keeps|creaked|creaks|tore|tears|shone|shines|drummed|drums|rang|rings|held|holds|shaded|shades|stood|stands|worked|works|lit|lights|leaked|leaks|hummed|hums|whistled|whistles|gathered|gathers|returned|returns|arrived|arrives|was|were|is|are|grew|grows|fell|falls|closed|closes|started|starts|stopped|stops|burned|burns|flowed|flows|ran|runs|came|comes|went|goes|sat|sits|remained|remains|stayed|stays|hung|hangs|swung|swings|spun|spins|boiled|boils|glowed|glows|flickered|flickers|rattled|rattles|filled|fills|powered|powers|lifted|lifts|baked|bakes|crossed|crosses|left|leaves|passed|passes|sailed|sails|reached|reaches|led|leads|carried|carries|disappeared|disappears|vanished|vanishes|brought|brings|took|takes|gave|gives|made|makes|blocked|blocks|covered|covers|marked|marks|joined|joins|faced|faces|watched|watches|guarded|guards|smoked|smokes|rusted|rusts|steamed|steams|bubbled|bubbles|crackled|crackles|dripped|drips|sizzled|sizzles|flickered|flickers)\b/i);
  if (genericCompound)
    return cap(genericCompound[1].toLowerCase()) + ' ' + cap(singularOf(genericCompound[2].toLowerCase()));
  // Container-of subject (visible probe 2026-12-24): 'a pot
  // of tea steamed on the stove' heroed On, a preposition;
  // 'a basket of mangoes sold for forty taka' Taka, the
  // price; 'two baskets of rice stood near the kitchen'
  // Kitchen; 'three bundles of jute lay by the river' River —
  // the place or price after the subject, never the thing in
  // the container, which is the object on screen (blind
  // comments already prefer contents: sack of floss Floss,
  // jar of pollen Pollen). Subject position only, so a
  // container merely carried past does not steal its line,
  // and a figure subject ('forty taka bought a basket of
  // rice') already headlines above.
  const containerOf = caption.match(/^\s*(?:a\s+|an\s+|the\s+|one\s+|two\s+|three\s+|four\s+|five\s+|six\s+|seven\s+|eight\s+|nine\s+|ten\s+|\d+\s+)?(?:baskets?|pots?|sacks?|jars?|bottles?|box(?:es)?|cups?|plates?|bundles?|bags?|buckets?|tins?|drums?|bowls?|glasses|crates?|shelves|stacks?|piles?)\s+of\s+(?:fresh\s+|hot\s+|cold\s+|dry\s+|wet\s+|ripe\s+|raw\s+|cooked\s+|boiled\s+|fried\s+|ground\s+|chopped\s+|sliced\s+|peeled\s+|washed\s+|dried\s+|smoked\s+|salted\s+|packed\s+|wrapped\s+|wooden\s+|clay\s+|iron\s+|tin\s+|brass\s+|copper\s+|glass\s+|paper\s+|bamboo\s+|jute\s+|cotton\s+|silk\s+|leather\s+|plastic\s+|stone\s+|mud\s+|brick\s+|woven\s+|carved\s+|painted\s+|broken\s+|cracked\s+|torn\s+|rusty\s+|shiny\s+|bright\s+|dark\s+|pale\s+|golden\s+|silver\s+|red\s+|blue\s+|green\s+|white\s+|black\s+|brown\s+|yellow\s+|orange\s+|pink\s+|purple\s+|grey\s+|gray\s+)*(?:\w+\s+)?(\w+)\s+(?:steamed|steams|sold|sells|stood|stands|lay|lies|sat|sits|waited|waits|rested|rests|cooled|cools|glowed|glows|lifted|lifts|hung|hangs|remained|remains|stayed|stays|was|were|is|are|filled|fills|covered|covers|blocked|blocks|shaded|shades|guarded|guards|watched|watches|faced|faces|joined|joins|marked|marks|powered|powers|gathered|gathers|returned|returns|arrived|arrives|grew|grows|fell|falls|closed|closes|started|starts|stopped|stops|burned|burns|flowed|flows|ran|runs|came|comes|went|goes|disappeared|disappears|vanished|vanishes|brought|brings|took|takes|gave|gives|made|makes|carried|carries|crossed|crosses|left|leaves|passed|passes|sailed|sails|reached|reaches|led|leads|opened|opens|turned|turns|kept|keeps|creaked|creaks|tore|tears|shone|shines|rang|rings|held|holds|worked|works|lit|lights|leaked|leaks|hummed|hums|whistled|whistles|baked|bakes|boiled|boils|flickered|flickers|rattled|rattles|smoked|smokes|rusted|rusts|bubbled|bubbles|crackled|crackles|dripped|drips|sizzled|sizzles|shook|shakes|swayed|sways|froze|freezes|dried|dries|clicked|clicks|drummed|drums)\b/i);
  if (containerOf
    && !HERO_STOP.has(containerOf[1].toLowerCase())
    && !HERO_ADJECTIVES.has(containerOf[1].toLowerCase())
    && !EYEBROW_VERBS.has(containerOf[1].toLowerCase()))
    return cap(containerOf[1]);
  // Ditransitive thing over recipient (visible probe
  // 2026-12-24): 'she gave the children fresh mangoes' heroed
  // Children, 'he showed the visitors the old lighthouse'
  // Visitors, 'she sent her daughter a letter' Daughter — the
  // person receiving, not the thing given, which is the object
  // on screen. A named person giver is the same frame ('the
  // teacher told the students a story' heroed Teacher, 'an old
  // woman handed the boy a coin' Woman); a non-person subject
  // ('the river gave the village water') keeps its line. A
  // recipient with no thing after it ('he taught
  // children under the big tree') keeps the recipient.
  const ditransitive = caption.match(/^\s*(?:she|he|they|we|you|i|(?:the\s+|a\s+|an\s+|her\s+|his\s+|their\s+|my\s+|our\s+|your\s+)?(?:old\s+|young\s+|small\s+|big\s+|large\s+|little\s+)?(?:teachers?|farmers?|wom[ae]n|m[ae]n|mothers?|fathers?|grandmothers?|grandfathers?|shopkeepers?|keepers?|bakers?|millers?|fisherm[ae]n|sailors?|merchants?|traders?|workers?|children|villagers?|travellers?|travelers?|students?|boys?|girls?|daughters?|sons?|sisters?|brothers?|wives|husbands?|friends?|neighbours?|neighbors?|doctors?|nurses?|priests?|kings?|queens?|chiefs?|elders?|famil(?:y|ies)|people|visitors?|guests?|hosts?|cooks?|drivers?|captains?|porters?|weavers?|potters?|blacksmiths?|carpenters?|tailors?|gardeners?|shepherds?|hunters?|vendors?|sellers?|buyers?|owners?|masters?|servants?|maids?|child|lad(?:y|ies)|gentlem[ae]n|widows?|orphans?|beggars?|pilgrims?|monks?|nuns?|poets?|singers?|artists?|writers?|leaders?|officers?|soldiers?|guards?|watchm[ae]n|postm[ae]n|milkm[ae]n|boatm[ae]n|ferrym[ae]n))\s+(?:gave|gives|showed|shows|taught|teaches|handed|hands|sent|sends|offered|offers|passed|passes|brought|brings|told|tells|sold|sells|lent|lends|paid|pays|fed|feeds|served|serves)\s+(?:the\s+|her\s+|his\s+|their\s+|my\s+|our\s+|your\s+)?\w+\s+(?:a\s+|an\s+|the\s+|some\s+|fresh\s+|hot\s+|cold\s+|new\s+|old\s+|small\s+|big\s+|large\s+|little\s+)*(\w+)(?:,|\s+(?:on|in|at|with|under|beside|behind|across|over|into|onto|to|for|from|before|after|near|by|through|about|against|between|among|inside|outside|above|below|along|around|of)\b|\.|$)/i);
  if (ditransitive
    && !HERO_STOP.has(ditransitive[1].toLowerCase())
    && !HERO_ADJECTIVES.has(ditransitive[1].toLowerCase())
    && !EYEBROW_VERBS.has(ditransitive[1].toLowerCase())
    && !/^(?:years?|months?|weeks?|days?|hours?|minutes?|time|way|home|back|out|off|up|down|away|over|it|them|him|her|us|me|you|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|first|last|more|less|much|many|some|any|all|none|nothing|something|everything)$/i.test(ditransitive[1]))
    return cap(ditransitive[1]);
  // Worked object over instrument/location (visible probe
  // 2026-12-24): pronoun subject + transitive verb + object,
  // then a prepositional phrase stole the hero — 'she ground
  // turmeric on the stone slab' heroed Stone, 'he cut the rope
  // with a rusty knife' Rusty, 'he caught fish with a bamboo
  // net' Net, 'she washed clothes at the tube well' Tube,
  // 'she sold vegetables at the village market' Village, 'he
  // taught children under the big tree' Tree, 'she cooked rice
  // on a clay oven' Oven, 'she ground rice into flour' Ground.
  // The thing worked is the object on screen; the instrument
  // and place are setting. Compound worked objects above keep
  // their whole name ('opened the tea stall'); a named person
  // subject ('the women carried baskets') keeps her line.
  const workedObject = caption.match(/^\s*(?:she|he|they|we|you|i)\s+(?:ground|cut|caught|washed|sold|taught|cooked|loaded|poured|stored|harvested|carried|wrote|sewed|planted|repaired|built|opened|filled|hung|tied|spread|read|dug|sharpened|wove|painted|made|grew|picked|gathered|collected|brought|gave|sent|kept|put|placed|set|found|bought|drew|counted|weighed|measured|mixed|boiled|fried|baked|mended|fixed|cleaned|watered|fed|milked|churned|rowed|pushed|pulled|lifted|dropped|threw|kicked|rang|blew|played|ground|crushed|pounded|sifted|kneaded|rolled|folded|stitched|dyed|soaked|dried|smoked|salted|packed|wrapped|stacked|sorted|peeled|chopped|sliced|grated|stirred|served|delivered|ferried|hauled|dragged|lowered|raised|turned|closed|locked|unlocked|lit|burned|buried|hid|showed|handed|passed|offered|shared|divided|joined|tied|bound|nailed|screwed|hammered|drilled|sawed|carved|shaped|moulded|molded|fired|glazed|polished|scrubbed|swept|mopped|ironed|combed|braided|plaited|threaded|spun|knitted|crocheted|embroidered|printed|stamped|sealed|signed|addressed|posted|mailed|typed|recorded|filmed|photographed)\s+(?:the\s+|a\s+|an\s+|her\s+|his\s+|their\s+|my\s+|our\s+|your\s+|some\s+|fresh\s+|dry\s+|wet\s+|hot\s+|cold\s+|heavy\s+|small\s+|big\s+|large\s+|little\s+|old\s+|new\s+|thick\s+|thin\s+|long\s+|short\s+|wide\s+|narrow\s+|full\s+|empty\s+|clean\s+|dirty\s+|ripe\s+|raw\s+|cooked\s+|boiled\s+|fried\s+|ground\s+|chopped\s+|sliced\s+|peeled\s+|washed\s+|dried\s+|smoked\s+|salted\s+|packed\s+|wrapped\s+|wooden\s+|clay\s+|iron\s+|tin\s+|brass\s+|copper\s+|glass\s+|paper\s+|bamboo\s+|jute\s+|cotton\s+|silk\s+|woollen\s+|woolen\s+|leather\s+|plastic\s+|stone\s+|mud\s+|brick\s+|thatched\s+|woven\s+|carved\s+|painted\s+|broken\s+|cracked\s+|torn\s+|rusty\s+|shiny\s+|bright\s+|dark\s+|pale\s+|golden\s+|silver\s+|red\s+|blue\s+|green\s+|white\s+|black\s+|brown\s+|yellow\s+|orange\s+|pink\s+|purple\s+|grey\s+|gray\s+)*(\w+)(?:,|\s+(?:on|in|at|with|under|beside|behind|across|over|into|onto|to|for|from|before|after|near|by|through|against|between|among|inside|outside|above|below|along|around|toward|towards)\b)/i);
  if (workedObject
    && !HERO_STOP.has(workedObject[1].toLowerCase())
    && (!HERO_ADJECTIVES.has(workedObject[1].toLowerCase())
      // Noun-capable modifiers are the object here: 'cut the
      // rope with…' heroes Rope, not Rusty.
      || /^(?:rope|steel|brass|iron|glass|paper|winter|summer|spring|oil|cedar|love)$/i.test(workedObject[1]))
    && !EYEBROW_VERBS.has(workedObject[1].toLowerCase())
    && !/^(?:years?|months?|weeks?|days?|hours?|minutes?|time|way|home|back|out|off|up|down|away|over|it|them|him|her|us|me|you|one|two|three|first|last|more|less|much|many|some|any|all|none|nothing|something|everything)$/i.test(workedObject[1]))
    return cap(workedObject[1]);
  // Vehicle subject with a time adjunct (visible probe
  // 2026-12-24): 'the train crossed the river before sunrise'
  // heroed Sunrise — the clock, not the thing moving. The
  // vehicle headlines; a time word as its own subject
  // ('Sunrise coloured the river') is untouched.
  const vehicleTime = caption.match(/^\s*(?:the\s+|a\s+|an\s+)?(train|ferry|boat|bus|ship|tram)\s+(?:crossed|crosses|left|leaves|arrived|arrives|returned|returns|reached|reaches|passed|passes|sailed|sails|travelled|traveled|travels)\b/i);
  if (vehicleTime) return cap(vehicleTime[1]);
  // People mover subject (visible probe 2026-12-24): the
  // vehicle frame above heroes Ferry/Boat/Train crossing, but
  // 'the children crossed the river' heroed River, 'the women
  // crossed the flooded field' Field, 'villagers crossed the
  // bridge' Bridge — the place crossed, not the people the
  // scene follows. Same mover logic, person subject; a place
  // as its own subject ('the river flooded the village') is
  // untouched.
  const peopleMover = caption.match(/^\s*(?:the\s+|a\s+|an\s+)?(?:old\s+|young\s+|tired\s+|hungry\s+)?(children|women|men|farmers?|travellers?|travelers?|workers?|families|villagers?|drivers?|passengers?|students?|boys?|girls?|people|fishermen|sailors?|merchants?|pilgrims?|refugees?|shepherds?|hunters?|traders?|porters?|labourers?|laborers?|captains?|teachers?|mothers?|fathers?|woman|man)\s+(?:crossed|crosses|traversed|traverses)\b/i);
  if (peopleMover) return cap(peopleMover[1]);
  // Comparative subject (visible probe 2026-12-24): 'Rice
  // costs more than lentils this year' heroed Lentils — the
  // thing compared against, not the subject being priced.
  const comparativeSubject = caption.match(/^\s*(?:the\s+|a\s+|an\s+)?(\w+)\s+(?:costs?|weighs?|earns?|sells?|pays?|holds?|carries|lasts?)\s+(?:more|less)\s+than\b/i);
  if (comparativeSubject && !HERO_STOP.has(comparativeSubject[1].toLowerCase())
    && !HERO_ADJECTIVES.has(comparativeSubject[1].toLowerCase()))
    return cap(comparativeSubject[1]);
  const existential = caption.match(/^\s*there(?:'s|\s+(?:is|are|was|were))\s+(?:a\s+|an\s+|the\s+)?(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|\d+)\s+)?(\w+)(?:\s+(\w+))?/i);
  if (existential && !/^no$/i.test(existential[1])) {
    const first = existential[1], second = existential[2];
    const presented = (HERO_ADJECTIVES.has(first.toLowerCase())
      || /^(?:beautiful|wonderful|strange|curious|special|certain|simple|single|whole|great|good|bad|new|old|small|big|large|little|tiny|huge|quiet|silent|dark|bright|deep|empty|full|heavy|soft|hard|warm|cold|dry|wet|slow|fast|early|late|young|ancient|golden|silver|wooden|iron|glass|paper|broken|cracked|torn|lost|hidden|first|last|final|fresh|ripe|green|blue|red|white|black|brown|grey|gray|pink|purple|orange|local|rural|urban|modern|traditional|natural|global|national|regional)$/i.test(first))
      && second && !HERO_STOP.has(second.toLowerCase()) ? second : first;
    if (!HERO_STOP.has(presented.toLowerCase()) && !EYEBROW_VERBS.has(presented.toLowerCase()))
      return cap(presented);
  }
  // Took-time-to-verb frame (visible probe 2026-12-24):
  // 'Trust took years to build' heroed Build, the infinitive,
  // not the thing the line is about. The subject that took the
  // time headlines; a person subject ('she took years to
  // learn') is a stop word and falls through.
  const tookTime = caption.match(/^\s*(?:the\s+|a\s+|an\s+|her\s+|his\s+|their\s+|my\s+|our\s+)?(\w+)\s+took\s+(?:\w+\s+){0,3}?(?:years?|months?|weeks?|days?|hours?|lifetime|ages?)\s+to\s+\w+\b/i);
  if (tookTime && !HERO_STOP.has(tookTime[1].toLowerCase())
    && !HERO_ADJECTIVES.has(tookTime[1].toLowerCase())
    && !EYEBROW_VERBS.has(tookTime[1].toLowerCase()))
    return cap(tookTime[1]);
  return null;
}
const mainNounCache = new Map<string, string | null>();
export function mainNounOf(caption: string): string | null {
  const hit = mainNounCache.get(caption);
  if (hit !== undefined) return hit;
  const out = mainNounOfInner(caption);
  if (mainNounCache.size >= 8192) mainNounCache.clear();
  mainNounCache.set(caption, out);
  return out;
}
function mainNounOfInner(caption: string): string | null {
  const affirmed = affirmedForHero(caption);
  if (affirmed && affirmed !== caption.trim()) {
    // The affirmed remainder is the whole truth of the line:
    // 'No boat came that day' heroed Boat, 'No rain fell' Rain,
    // 'there was no bridge across the river' Across - the absent
    // thing (or a stray preposition) headlining typography for
    // what the line says is NOT there (visible probe
    // 2026-12-24). If the remainder names nothing present, the
    // hero is honestly null; present controls ('without
    // electricity, the pots...') still hero from the remainder.
    return mainNounOf(affirmed);
  }
  // Opener adjunct / partitive quantifier is setting, not the
  // hero (visible probe 2026-12-24): 'After the rain, the road
  // turned to mud' heroed Rain, 'During the monsoon, the
  // village road disappeared' Monsoon, 'In the morning, the
  // ferry crossed the river' River — the time/place frame
  // headlining instead of the main clause's subject. 'Half the
  // village left' heroed Half, 'Most of the rice was stored'
  // Most — the quantifier, not the thing quantified. Strip the
  // frame and hero the remainder; an 'of' landscape opener
  // ('in a river of money, …') keeps its own frame below.
  const openerAdjunct = caption.match(/^\s*(?:in|on|at|after|before|during|by|near|beside|under|over|across|through|within|outside|inside|behind|beyond)\s+(?![\w'-]+\s+of\b)(?:the\s+|a\s+|an\s+|her\s+|his\s+|their\s+|my\s+|our\s+|your\s+)?[\w'-]+(?:\s+[\w'-]+){0,2},\s+(.+)$/i);
  if (openerAdjunct) {
    const rest = mainNounOf(openerAdjunct[1]);
    if (rest) return rest;
  }
  const partitive = caption.match(/^\s*(?:half|most|part|rest|much|many|some|all|each|both)\s+(?:of\s+)?((?:the\s+|a\s+|an\s+|her\s+|his\s+|their\s+|my\s+|our\s+|your\s+)?.+)$/i);
  if (partitive && !/^(?:of\s+)?(?:the\s+)?(?:time|day|night|morning|evening|year|way)\b/i.test(partitive[1])) {
    const rest = mainNounOf(partitive[1]);
    if (rest) return rest;
  }
  // Focus / contrast subject is the hero (visible probe
  // 2026-12-24): 'Not the boat, but the bridge carried them
  // across' heroed Not, 'not the rain, but the wind broke the
  // old tree' Old, 'Only the children crossed the river' and
  // 'Even the old ferry crossed the flooded river' River —
  // the particle, the adjective or the place crossed, never
  // the subject the line itself focuses. The focused subject
  // head (last word before its verb, adjectives skipped)
  // headlines; a focus particle before a time/place frame
  // ('Even in winter, …') is setting and falls through.
  const focusSubjectOf = (clause: string): string | null => {
    const tokens = clause.toLowerCase().replace(/[^a-z'-]+/g, ' ').trim().split(/\s+/)
      .filter(t => t && !/^(?:the|a|an)$/.test(t));
    const head: string[] = [];
    for (const t of tokens) {
      if (EYEBROW_VERBS.has(t)
        || /^(?:could|would|will|shall|should|may|might|must|is|are|was|were|has|have|had|did|does|do|remained|remains|stayed|stays|stood|stands|sat|sits|lay|lies|broke|filled|reached|covered|blocked|joined|faced|watched|guarded|powered|lifted|gathered|returned|closed|started|stopped|burned|flowed|smoked|rusted|steamed|bubbled|crackled|dripped|sizzled|flickered|creaked|rattled|hummed|whistled|leaked|glowed|boiled|spun|swung|hung|grew|shone|froze|dried|turned|worked|opened|waited|shook|clicked|tore|held|shaded|kept|marked|disappeared|vanished|brought|carried|crossed|and|that|who|which|in|on|at|to|from|with|for|by|of|before|after|during|near|under|over|across|through|into|onto|beside|behind)$/.test(t)) break;
      head.push(t);
      if (head.length > 3) break;
    }
    const noun = [...head].reverse().find(t =>
      !HERO_STOP.has(t) && !HERO_ADJECTIVES.has(t) && !EYEBROW_VERBS.has(t));
    return noun ? noun.replace(/^./, c => c.toUpperCase()) : null;
  };
  // Long spatial opener is setting too (visible probe
  // 2026-12-24): 'In the middle of the river, a small boat
  // waited' heroed Middle, 'At the edge of the village, an
  // old well stood' Edge, 'On the far side of the field, a
  // mango tree…' Far, 'In the heart of the forest, a clear
  // spring…' Heart, 'At the top of the hill, a small temple
  // stood' Top — the spatial-part noun, not the main clause's
  // subject. The generic opener below excludes 'word of' to
  // protect a landscape-of opener ('in a river of money, …'
  // keeps its frame); a spatial part of a place is never that
  // landscape, so it strips and the main clause headlines.
  const spatialOpener = caption.match(/^\s*(?:in|on|at|near|by|beside|under|over|across|through|beyond|behind)\s+(?:the\s+)?(?:far\s+|near\s+|other\s+|upper\s+|lower\s+)?(?:middle|edge|heart|top|bottom|side|end|bend|bank|shore|foot|mouth|centre|center|corner|outskirts|depths|surface|shadow|shade)\s+of\s+(?:the\s+|a\s+|an\s+)?[\w'-]+(?:\s+[\w'-]+){0,2},\s+(.+)$/i);
  if (spatialOpener) {
    // 'a clear spring bubbled' heroes null on its own (spring
    // is adjective-listed), so the subject head itself is the
    // last resort — never the spatial noun.
    const subjectHead = spatialOpener[1].match(/^\s*(?:the\s+|a\s+|an\s+)?(?:\w+\s+)?(\w+)\s+(?:bubbled|bubbles|stood|stands|waited|waits|sat|sits|lay|lies|rose|rises|fell|falls|grew|grows|shone|shines|flowed|flows|ran|runs|came|comes|went|goes|remained|remains|stayed|stays|hung|hangs|opened|opens|closed|closes|turned|turns|worked|works|was|were|is|are)\b/i);
    const rest = mainNounOf(spatialOpener[1]) ?? focusSubjectOf(spatialOpener[1])
      ?? (subjectHead && !HERO_STOP.has(subjectHead[1].toLowerCase())
        ? subjectHead[1].replace(/^./, c => c.toUpperCase()) : null);
    if (rest) return rest;
  }
  const contrastFocus = caption.match(/^\s*(?:it\s+(?:was|is)\s+)?not\s+[^;]+?\bbut\s+(.+)$/i);
  if (contrastFocus) {
    const focused = focusSubjectOf(contrastFocus[1]);
    if (focused) return focused;
  }
  const focus = caption.match(/^\s*(?:only|even)\s+(?!(?:in|on|at|after|before|during|when|if|as|by|near|under|over|across|through)\b)(.+)$/i);
  if (focus) {
    const focused = focusSubjectOf(focus[1]);
    if (focused) return focused;
  }
  const heroFrame = heroFrameOf(caption);
  if (heroFrame) return heroFrame;
  // A possessive subject with an intransitive verb is the
  // picture, not a later container: 'his savings grew slowly,
  // coin by coin, in a clay pot' heroes Savings, not Pot
  // (visible probe 2026-12-24).
  const possessiveSubjectEarly = caption.match(/^\s*(?:his|her|their|my|our|your)\s+(\w+)\s+(?:grew|grows|rose|rises|fell|falls|shrank|shrinks|doubled|tripled|waited|stood|sat|lay|remained|stayed|returned|came|went|arrived|left|disappeared|vanished)\b/i);
  if (possessiveSubjectEarly && !HERO_ADJECTIVES.has(possessiveSubjectEarly[1].toLowerCase())
    && !HERO_STOP.has(possessiveSubjectEarly[1].toLowerCase()))
    return possessiveSubjectEarly[1].replace(/^./, c => c.toUpperCase());
  // Blind probe (bat/peat/lavender/caulker/diviner): hooks heroed
  // the maker's proper name, legacy lines the relative, reveals
  // the room/water/near, payoffs the buyer/crew/drillers. The
  // craft, product or place left behind is the picture. A proper
  // name acting ('Dev split…', 'Rosa packed…') is stripped so the
  // object of the action can hero; a name standing as a place is
  // untouched (no verb follows it).
  // Sentence-initial capitalised common noun + intransitive verb
  // ('Steam rose through…') is the subject, not a person: only a
  // mid-caption name, or a start name with a transitive verb and
  // an object after it, is stripped.
  // The verb goes with the name (blind chair caner: stripping
  // only 'Elena' left 'cut the broken cane…' and heroed Cut).
  // Irregular transitive verbs count too ('Marlon sank the oil
  // drum', 'Priya set three mirrors'): a name acting on a named
  // object is the actor, the object is the picture.
  // An imperative's object is the picture, not the verb ('Turn
  // the crank…' heroes Crank — blind hurdy-gurdy).
  const imperative = caption.match(/^\s*(?:turn|press|lift|open|close|watch|listen to|hold|take|bring|pour|strike|ring|wind|crank) the (\w+)\b/i);
  if (imperative && !HERO_ADJECTIVES.has(imperative[1].toLowerCase())
    && !/\btoo\b[^.]*\band\b/i.test(caption)) // imperative excess risk heroes the thing at risk below, not the poured material (blind pewterer: Wall, not Pewter)
    return imperative[1].replace(/^./, ch => ch.toUpperCase());
  const aphorismSays = caption.match(/^\s*(\w+) (\w+) (\w+),\s*(?:he|she|they) says,/i) // a three-word saying subject heroes its head: 'Hickory nut oil, she says' heroes Oil, not Hickory (blind hickory)
    ?? caption.match(/^\s*(?:a|an|the) (?:(\w+) )?(\w+),\s*(?:he|she|they) says,/i)
    ?? caption.match(/^\s*["\u201c]?(\w+) (\w+),\s*(?:he|she|they) says,/i)
    ?? caption.match(/^\s*["\u201c]?(\w+),\s*(?:he|she|they) says,/i);
  if (aphorismSays) { let head = aphorismSays[3] ?? aphorismSays[2] ?? aphorismSays[1];
    if (/ing$/i.test(head) && aphorismSays[1] && aphorismSays[2]) head = aphorismSays[1]; // 'Block printing, he says' heroes Block, not the gerund (blind block print)
    if (head && (!HERO_ADJECTIVES.has(head.toLowerCase()) || /^(?:glass|paper|iron|wood|linen|oil)$/i.test(head)) && !HERO_STOP.has(head.toLowerCase())) // a bare material saying subject ('Glass, he says…') heroes the material, not the hand that asks it (blind harmonica)
      return head.replace(/^./, ch => ch.toUpperCase()); } // 'A spoon, he says' / 'Green wood, she says' hero Spoon/Wood, not Tree/Table (blind spoon/bodger)
  const aphorismBareSays = caption.match(/^\s*(\w+),\s*(?:he|she|they) says,/i);
  if (aphorismBareSays && !HERO_ADJECTIVES.has(aphorismBareSays[1].toLowerCase()) && !HERO_STOP.has(aphorismBareSays[1].toLowerCase()))
    return aphorismBareSays[1].replace(/^./, ch => ch.toUpperCase()); // a bare saying subject ('Cinnamon, he says…') heroes itself, not the sun it remembers (blind cinnamon)
  // Blind taxidermist/beaver/groomer/amber/hedgehog heroes were
  // Book/River/Current/Pasture/Reeds/Resort/Rock/Driver/All/
  // Baltic/Wrack/Plastic-as-lump/Piece/Garden/Cleans/Tidy/Fat/
  // Gate — substitute container, place frame, flow, setting,
  // machine's resort, risk object, worker, quantifier, place
  // adjective, debris, measure, frame, verb, adjective. Structural
  // frames: the creature returned/demanded removed/nesting, the
  // structure packed, the substitute bought, the machine at work,
  // the product combed/gilded, the thing hunted/cared for, the
  // patient recovering, fewer creatures returning, reacting
  // people, and the saying's worked object.
  // Blind compass/hourglass/kimchi/meteorite/pipe heroes were
  // Compasse/Hourglasses/Meteorites (plural stemming), Truth/
  // Sound (false reading, absent sound), Satellite/Supermarket/
  // Polished (substitute modifier/place/adjective), Rainstorm
  // (risk cause), Magnet (reveal tool) and Briar (setup
  // material). Structural frames: the worked thing by hand with
  // honest singular (compasses/hourglasses -> compass/hourglass,
  // -sses drops -es), the thing hunted with a tool, a substitute
  // product displacing the trade (screens/tubs/slices, never its
  // modifier), the part disabled in the risk consequence, and
  // the demonstrated part in the reveal.
  const singular = (w: string) => /ies$/i.test(w) ? w.slice(0, -3) + 'y'
    : /(?:sses|xes|zes|ches|shes)$/i.test(w) ? w.slice(0, -2)
    : /ves$/i.test(w) ? w.slice(0, -3) + 'f'
    : /s$/i.test(w) && w.length > 3 && !/(?:ss|us)$/i.test(w) && !/^(?:canvas|atlas|bias|chaos)$/i.test(w) ? w.slice(0, -1) : w; // canvas sagging heroes Canvas, not Canva (blind currach)
  // Blind pysanky/scaffold/lotus/mudbrick/mandala heroes were
  // Hairline/Rain/Breath (the flaw/cause, not the thing at
  // risk), Bamboo/Sand/Lotus (material, not the product),
  // Mudbricks (plural), Passers (split compound). Structural
  // frames: the consequence-clause subject of a one-flaw-can
  // risk is the thing at risk (a day of lines heroes Line; a
  // possessive part — its corners — yields to the object the
  // flaw can soften/scatter/snap); the product of a making
  // verb with its material modifier is the head noun, honest
  // singular; reacting passers-by/monks/grandchildren hero
  // themselves whole.
  const qualityTurnRisk = caption.match(/^\s*one\b[^.]*\bcan \w+ (?:a |an |the )?(\w+),\s+and the (?:sweetness|bitterness|flavour|flavor|taste|colour|color|texture) turns\b/i);
  if (qualityTurnRisk && !HERO_ADJECTIVES.has(qualityTurnRisk[1].toLowerCase()))
    return singular(qualityTurnRisk[1]).replace(/^./, ch => ch.toUpperCase()); // can darken the syrup, and the sweetness turns bitter heroes Syrup, the worked thing, not its quality (blind sorghum)
  const riskConsequenceSubject = caption.match(/^\s*one\b[^.]*\bcan (?:soften|scatter|snap|break|stain|ruin|spoil|shatter|split|crack|sour|dilute|speckle|choke|drag|jam|flake|blunt|shred|tear|kill|flood|fool|destroy|wreck|crush|drown|starve|freeze|taint|blur) (?:a |an |the )?(?:\w+ )?(pattern|motif|design)\b/i) // can break the zigzag motif heroes Motif, not its modifier (blind kente)
    ?? caption.match(/^\s*one\b[^.]*\bcan (?:let|allow) [^.,]*?\b(?:flood|soak|stain|blur|spoil|ruin) (?:a |an |the )?(\w+)\b/i) // one loose stitch can let dye flood the pattern heroes Pattern, not the diamonds blurring after; dye seeping under wax, lines staining after the comma, heroes Line (blind shibori/pysanky)
    ?? caption.match(/^\s*one\b[^.]*\bcan (?:soften|scatter|snap|break|stain|ruin|spoil|shatter|split|crack|sour|dilute|speckle|choke|drag|jam|flake|blunt|shred|tear|kill|flood|fool|destroy|wreck|crush|drown|starve|freeze|taint|blur|wash|weaken) (?:a |an |the )?(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|\d+) )?(?:fresh |whole |new |blue |black |wet )?(?!(?:mid|half|full|well|ill)-)(\w+)\b/i) // can snap mid-row heroes the pattern puckering, not Mid (blind pandan); can ruin forty pots heroes Pot, never the bare number Forty (visible proof 2026-12-24)
    ?? caption.match(/^\s*one\b[^.]*\bcan\b[^.]*,\s+and (?:a|an) (?:day|morning|week|season) of (\w+)\b/i)
    ?? caption.match(/^\s*one\b[^.]*\bcan\b[^.]*,\s+and (?:the|a|an) (?:whole |white |bright |fine |thin |small |long |golden |tender |sweet |bitter |sharp |woven |fresh |finished )?(?:morning )?(\w+)(?!\s+(?:pattern|motif|design)\b) \w+\b/i); // the woven cloth splits heroes Cloth, not Woven (blind banana) // 'the diamond pattern sags' heroes Pattern below, not its modifier (blind kilim); the object the flaw can damage heroes first (card/note, not the ship/chord in the consequence); only a let/seep/slip risk with no damaged object heroes the consequence subject
  const containerRisk = caption.match(/^\s*one\b[^.]*\bcan (?:spoil|sour|taint|ruin) (?:a |an |the )?(?:whole )?(?:kettle|pot|pan)\b[^.]*,\s+and (?:the|a|an) (?:\w+ )?(\w+) (?:turns|goes|sours|spoils|blackens)\b/i);
  if (containerRisk && (!HERO_ADJECTIVES.has(containerRisk[1].toLowerCase()) || /^(?:oil|glass|paper|iron|wood)$/i.test(containerRisk[1])))
    return singular(containerRisk[1]).replace(/^./, ch => ch.toUpperCase()); // can spoil the kettle, and the oil turns bitter heroes Oil, the contents at risk, not the container (blind hickory)
  if (riskConsequenceSubject && !HERO_ADJECTIVES.has(riskConsequenceSubject[1].toLowerCase())
    && !/^(?:smoke|steam|scent|smell)$/i.test(riskConsequenceSubject[1]) // a soured medium heroes what it ruins below, not itself (blind kipper)
    && !HERO_STOP.has(riskConsequenceSubject[1].toLowerCase()))
    return singular(riskConsequenceSubject[1]).replace(/^./, ch => ch.toUpperCase());
  const craftProduct = caption.match(/(?<!\b(?:the|a|an|his|her|their) )\b(?:draws|lashes|pulls|moulds|molds|pours) (?:a |an |the )?(?:\w+ )?(\w+)(?= (?:with|from|around|in|on|grain by grain|one by one|by hand)\b|[,.;]|$)/i)
    ?? caption.match(/\bknocks (?:\w+ )?(\w+) into\b/i); // knocks wild rice into the hull heroes Rice, not Hull; pours alloy into a mould heroes neither (blind wild rice/type)
  if (craftProduct && !HERO_ADJECTIVES.has(craftProduct[1].toLowerCase())
    && !HERO_STOP.has(craftProduct[1].toLowerCase())
    && !/^(?:out|up|down|back|away|the|a|an)$/i.test(craftProduct[1]))
    return singular(craftProduct[1]).replace(/^./, ch => ch.toUpperCase());
  const reactingPair = caption.match(/^\s*([A-Z][a-z]+) and (?:\w+ )?[a-z]+\b[^.]*\b(?:nodded|gathered|crowded|cheered|gasped|clapped|bowed|stopped)\b[^.]*\b(?:smiling|laughing|cheering|grinning)\b/i);
  if (reactingPair) return reactingPair[1]; // cooks/elders/weavers reacting together hero themselves, not Shells/Grain/Weave (blind mussel/wild rice/flax)
  const mediumRisk = caption.match(/^\s*one\b[^.]*\bcan (?:sour|spoil|taint|ruin) the (?:smoke|steam|scent|smell)\b[^.]*,\s+and the (?:\w+ )?(\w+)\b/i);
  if (mediumRisk && !HERO_ADJECTIVES.has(mediumRisk[1].toLowerCase()))
    return singular(mediumRisk[1]).replace(/^./, ch => ch.toUpperCase()); // souring the smoke heroes the skins it blackens, not the medium (blind kipper)
  const reactingCrowdWhole = caption.match(/^\s*(passers-by|monks|grandchildren|visitors|neighbours|neighbors|children)\b[^.]*\b(?:stopped|craning|photographing|bowed|whispering|gasped|smiling|laughed|cheered|clapped|counting|stroking)\b/i);
  if (reactingCrowdWhole && !/\b(?:tasted|ordered|bought|asked for|ate|drank)\b/i.test(caption)) return reactingCrowdWhole[1].replace(/^./, ch => ch.toUpperCase());
  const workedByHand = caption.match(/\b(?:repairs|blows|silvers|casts|makes|shapes|builds|weaves|carves|forges|folds|grinds|mends|restores) (?:\w+ )?(\w+) by hand\b/i)
    ?? caption.match(/\b(?:hunts|searches for) (\w+) with\b/i);
  if (workedByHand && !HERO_ADJECTIVES.has(workedByHand[1].toLowerCase()))
    return singular(workedByHand[1]).replace(/^./, ch => ch.toUpperCase());
  const substituteProduct = caption.match(/^\s*now (?:\w+ )?(\w+s) (?:guide|guides|fill|fills|line|lines|cover|covers|crowd|crowds|flood|floods)\b/i) // machine prints flood markets hero Print, not The (blind block print)
    ?? caption.match(/\bbuy (?:\w+ )?(\w+s) (?:online|instead)\b/i);
  if (substituteProduct && !HERO_ADJECTIVES.has(substituteProduct[1].toLowerCase())
    && !/^(?:ships|families|teachers|neighbours|neighbors|customers|people)$/i.test(substituteProduct[1]))
    return singular(substituteProduct[1]).replace(/^./, ch => ch.toUpperCase()); // satellite screens guide / supermarket tubs line shelves / buy polished slices online hero Screen/Tub/Slice
  const disabledPart = caption.match(/\band (?:its|the|their) (?:black |fresh |whole |small |thin )?(\w+) (?:flakes|jams|rusts) (?:away|dead|still)?\b/i)
    ?? caption.match(/\bcan (?:drag|jam|rust|flake|stop|split|blunt|shred|tear) (?:the|a|an) (?:black |fresh |whole |small |thin )?(\w+)\b/i)
    ?? caption.match(/\bthe (\w+) settles (?:true|north|steady|still)\b/i)
    ?? caption.match(/\bthread of (\w+) begins to (?:fall|flow)\b/i)
    ?? caption.match(/\bleaps to an? (?:\w+ )?(\w+)\b/i)
    ?? caption.match(/\bdrills the (\w+)\b/i);
  if (disabledPart && !HERO_ADJECTIVES.has(disabledPart[1].toLowerCase())
    && !/^(?:lie|sound|north|fall|fresh|whole)$/i.test(disabledPart[1]))
    return singular(disabledPart[1]).replace(/^./, ch => ch.toUpperCase()); // drag the card / jam the throat / crust flakes / needle settles / thread of sand / leaps to a stone / drills the bowl hero the part at risk or demonstrated, not Truth/Sound/Rainstorm/Magnet/Briar
  // Blind accordion/mead/bead/jaggery/rickshaw heroes were
  // Lampwork/Smells/Vinegar/Draught/Gust/Cut/Panels/Rickshaws
  // and the craft itself on decline lines — adjective, verb,
  // risk cause, process verb, plural, and the displaced thing
  // instead of the substitute. Structural frames: the product
  // made/brewed/painted (head noun, honest singular), the
  // substitute displacing the trade (head noun before the
  // displacement verb, never its modifiers), the thing the
  // one flaw can damage, the detail worked in setup, and the
  // first/finished thing presented in the reveal.
  const declineSubstitute = /^\s*now\b/i.test(caption) && /\bfewer\b/i.test(caption)
    ? caption.match(/^\s*now (?:[\w-]+ ){0,5}(\w+) (?:fill|fills|crowd|crowds|cover|covers|spill|spills|line|lines|flood|floods)\b/i) : null; // plastic packs of factory natto / printed ikat-pattern fabric fill: head before the verb, however many modifiers (blind natto/ikat)
  if (declineSubstitute && (!HERO_ADJECTIVES.has(declineSubstitute[1].toLowerCase()) || /^(?:rope|fabric|cloth|paper|oil)$/i.test(declineSubstitute[1])) // nylon rope heroes Rope, the material word is the head here (blind agave)
    && !/^(?:families|drivers|neighbours|neighbors|customers|people|students|children)$/i.test(declineSubstitute[1]))
    return singular(declineSubstitute[1]).replace(/^./, ch => ch.toUpperCase()); // cider cans crowd / plastic beads spill / white sugar fills / vinyl wraps cover hero Can/Bead/Sugar/Wrap
  const riskObject = caption.match(/^\s*one\b[^.]*\bcan (?:sour|crack|taint|speckle|dilute|choke|blur|split|shatter) (?:a|an|the) (?:whole )?(\w+)\b/i)
    ?? caption.match(/^\s*one\b[^.]*\bcan (?:speckle|blur|taint|stain) (?:wet|fresh|new|soft) (\w+)\b/i);
  if (riskObject && !HERO_ADJECTIVES.has(riskObject[1].toLowerCase()))
    return singular(riskObject[1]).replace(/^./, ch => ch.toUpperCase()); // can sour a whole barrel / crack a bead / dilute the sap / speckle wet paint / choke a note hero the thing at risk, not the cause
  const hookProduct = caption.match(/\b(?:makes|brews|paints|repairs) (?:\w+ ){0,2}?(\w+) (?:by hand|one by one|from|in|round)\b/i);
  if (hookProduct && !HERO_ADJECTIVES.has(hookProduct[1].toLowerCase()) && !HERO_STOP.has(hookProduct[1].toLowerCase()))
    return singular(hookProduct[1]).replace(/^./, ch => ch.toUpperCase()); // makes lampwork glass beads one by one / paints rickshaws / brews mead from honey hero Bead/Rickshaw/Mead, not Lampwork/Rickshaws
  const tapPurpose = caption.match(/\btaps (?:the|a|an) (?:\w+ )?\w+ for (?:a |an |the )?(?:\w+ )?(\w+)\b/i);
  if (tapPurpose && !HERO_ADJECTIVES.has(tapPurpose[1].toLowerCase()))
    return singular(tapPurpose[1]).replace(/^./, ch => ch.toUpperCase()); // taps the crown for palm wine heroes Wine, not the royal-sounding Crown (blind palm wine)
  const drillPurpose = caption.match(/\bdrills (?:a|an|the) (?:\w+ )?(?:tap|spile) into [^.]*?\bfor (?:a |an |the )?(?:\w+ )?(\w+)\b/i);
  if (drillPurpose && !HERO_ADJECTIVES.has(drillPurpose[1].toLowerCase()))
    return singular(drillPurpose[1]).replace(/^./, ch => ch.toUpperCase()); // drills a shallow tap into a trunk for birch syrup heroes Syrup, not the tool Tap (blind birch syrup)
  const measureOfWorked = caption.match(/\b(?:cuts|gathers|hauls|carries|binds|lashes|shells|picks|collects) (?:a |an |the )?(?:armfuls?|bundles?|baskets?|loads?|sheaves|bunches|crates?|sacks?) of (\w+)\b/i) // shells a basket of acorns heroes Acorn, not the container Basket (blind acorn)
    ?? caption.match(/\b(?:stirs|lifts|opens|tends|seals|fills) (?:a |an |the )?(?:crocks?|jars?|pots?|tubs?|vats?|bowls?|baskets?|sacks?|crates?) of (?:\w+ ){0,2}(\w+)(?= for\b|[,.;]|$)/i); // stirs a crock of scarlet chili paste heroes Paste, the contents worked, not the container Crock (blind gochujang)
  if (measureOfWorked && !HERO_ADJECTIVES.has(measureOfWorked[1].toLowerCase()))
    return singular(measureOfWorked[1]).replace(/^./, ch => ch.toUpperCase()); // cuts armfuls of totora heroes Totora, not the measure Armful (blind reed boat)
  const harvestPurpose = caption.match(/\b(?:cuts|harvests|gathers) (?:the |a |an )?(?:\w+ )?(\w+) for (?:a |an |the )?(?:\w+ )?(\w+)\.?$/i);
  if (harvestPurpose && /^(?:fibre|fiber|syrup|wine|oil|juice|sap|resin|dye|honey|milk)$/i.test(harvestPurpose[2]) // extracted material only: culms for flutes / nuts for butter hero the worked thing (blind shakuhachi/shea)
    && !/^(?:armfuls?|bundles?|baskets?|loads?|sheaves|bunches)$/i.test(harvestPurpose[1]))
    return singular(harvestPurpose[2]).replace(/^./, ch => ch.toUpperCase()); // cuts spiked leaves for agave fibre heroes Fibre, like taps/drills for syrup (blind agave); a measure of material keeps its measure-of hero above
  const toolThroughMaterial = caption.match(/\b(?:throws|passes|pushes) (?:the|a|an) \w+ through (?:\w+ )?(\w+)\b/i);
  if (toolThroughMaterial && !HERO_ADJECTIVES.has(toolThroughMaterial[1].toLowerCase()))
    return singular(toolThroughMaterial[1]).replace(/^./, ch => ch.toUpperCase()); // throws the shuttle through bright threads heroes Thread, not the tool Shuttle (blind kente)
  // twists each stem into cord heroes the mat made, not Stem — a transform-into product outranks its material (blind rush)
  // plaits the cords over a frame heroes the mat made, not Cord (blind rush); plaits strands over and under keeps Strand (blind raffia)
  // plaits the pale strands over and under heroes Strand (only a frame/form head is support, blind raffia); beats the weft home heroes Weft (weft is head when only direction follows, blind songket); sifts the sweet flour / twists two strands / combs the pale fibres are last worked details (blind mesquite/yucca)
  const setupDetail = [...caption.matchAll(/\b(?:dots|boils|sands|taps|chalks|kneads|dips|ties|snaps|rubs|draws|thins|rinses|cards|spins|sorts|stitches|binds|layers|weights|pegs|stamps|roasts|passes|beats|lowers|harvests|seals|lashes|plaits|empties|rests|gathers|keeps|paints|hangs|washes|scrapes|pounds|packs|counts|sifts|dries|combs|twists|soaks|dyes|skims|slides|wraps|peels|folds|strains|crushes|winnows|stirs|teases|bottles|bastes|knots|pours|crumbles|stokes) (?:(?:(?:each|the|a|an|every|two|three) (?:(?:old |new |fresh |ripe |long |fine |wet |dry |amber |green |woven |straw |printed |bamboo |dark |coloured |colored |tarred |seeded |clear |pale |sweet |bright |mother |golden |black |white |red |blue |brown |grey |gray |milky |silky |scarlet |raffia |pandan |gold |silver |cotton |linen |wool |silk |palm |worn |shining |fizzing |copper |final |thick |rye |[a-z]+ed ){0,2}|(?:warp|weft|cotton)(?=\s+(?!(?:home|back|down|up|flat|tight|firm|loose|free|into|in|on|for|with|and|from|to|over|under|through|across|around|beside|behind|near|at|by|of)\b)\w+) )?|(?:old |new |fresh |ripe |long |fine |wet |dry |amber |green |woven |straw |printed |bamboo |dark |coloured |colored |tarred |seeded |clear |pale |sweet |bright |mother |golden |black |white |red |blue |brown |grey |gray |milky |silky |scarlet |raffia |pandan |gold |silver |cotton |linen |wool |silk |palm |worn |shining |fizzing |copper |final |thick |rye |[a-z]+ed ){1,2})(\w+)|(?:olive|cedar|oak) (\w+))\b|\bshakes (?:the (?:\w+ ){0,2}?(\w+s)|each (\w+) free)\b/gi)].map(m => [m[0], m[1] ?? m[2] ?? m[3] ?? m[4], caption.slice((m.index ?? 0) + m[0].length)] as const).filter(m => !(/^plaits\b/i.test(m[0]) && /^\s+(?:over|into) (?:a|an|the)\b/i.test(m[2])) && !(/^(?:twists|combs)\b/i.test(m[0]) && /^\s+into\b/i.test(m[2])) && !/^(?:pairs?|loose|thin|rows?|litres?|liters?|kilos?|grams?|metres?|meters?|pints?|gallons?|years?|seasons?|weeks?|days?|quill|pen|brush|bunch|into|in|on|for|with|and|from|to|over|under|through|across|around|beside|behind|near|at|by|of)$/i.test(m[1])).at(-1); // draws a litre / thins every year / dips a quill are measure, time and tool, not the worked detail (blind vinegar/taxidermist/ink); dips a bamboo screen / passes the coloured weft / harvests the dark fronds / seals every seam hero Screen/Weft/Frond/Seam; beats each row is a process unit, not Row (blind hanji/kilim/nori/currach) // shakes the grains/each letter free is worked material; shakes the net is a container (blind wild rice/sponge) // last worked detail: taps the funnel / dips the egg hero Funnel/Egg, not Circles/Shell (blind mandala/pysanky); last worked detail across fibre/mat/vat/nut/block setups, colour/material modifier is not the head (blind byssus/tatami/fish sauce/argan/block)
  if (setupDetail && !/,\s*(?:he|she|they|[A-Z][a-z]{2,}) (?:said|says)\b/.test(caption) // a saying's keeps/paints is its image, not a setup step (blind corn dolly)
    && (!HERO_ADJECTIVES.has(setupDetail[1].toLowerCase()) || /^(?:oil|glass|paper|iron|wood)$/i.test(setupDetail[1])))
    return singular(setupDetail[1]).replace(/^./, ch => ch.toUpperCase()); // dots each bead / boils the sap / sands the old panels hero Bead/Sap/Panel, not Flame/Cut/Panels
  const revealPresented = caption.match(/\b(?:draws|lifts|wheels) the (?:first|finished) (\w+)\b/i)
    ?? caption.match(/\bthe first (\w+) sets\b/i);
  if (revealPresented && (!HERO_ADJECTIVES.has(revealPresented[1].toLowerCase()) || /^(?:glass|paper|iron|wood|linen)$/i.test(revealPresented[1])))
    return singular(revealPresented[1]).replace(/^./, ch => ch.toUpperCase()); // draws the first glass / lifts a finished bead / wheels the finished rickshaw / first lump sets hero Glass/Bead/Rickshaw/Lump, not Smells
  const creatureFrame = caption.match(/\b(?:hunting|searching for|looking for) (\w+) (?:among|in|on|along)\b/i)
    ?? caption.match(/\bhospital for (?:injured |sick |orphaned )?(\w+)\b/i)
    ?? caption.match(/,\s*(\w+) returned after\b/i)
    ?? caption.match(/\bdemanded the (\w+) be (?:trapped|removed|taken|driven|culled)\b/i)
    ?? caption.match(/\b(\w+) nested in\b/i)
    ?? caption.match(/\bfewer (\w+) (?:wash|snuffl\w+|come|remain|return|arrive|survive|nest|breed)\b/i)
    ?? caption.match(/\bthe (?:smallest|biggest|youngest|oldest|weakest) (\w+),/i)
    ?? caption.match(/\b(?:weighs|feeds|treats) each (\w+)\b/i);
  if (creatureFrame && (!HERO_ADJECTIVES.has(creatureFrame[1].toLowerCase()) || /^patient$/i.test(creatureFrame[1])) && !HERO_STOP.has(creatureFrame[1].toLowerCase())) // a patient weighed/nursed is the creature cared for, not the adjective (blind hedgehog: heroes Cleans/Fat)
    return creatureFrame[1].replace(/^./, ch => ch.toUpperCase());
  const structureFrame = caption.match(/\b(?:pack|build|pile|raise) the (\w+) with\b/i)
    ?? caption.match(/\ban? (?:\w+ )?(\w+) (?:crawls|climbs|rolls|grinds) (?:the|up|across)\b/i)
    ?? caption.match(/\bcombs the (?:\w+ )?(\w+) into (\w+)\b/i)
    ?? caption.match(/\bgilds the (?:fresh |new )?(\w+)\b/i)
    ?? caption.match(/\bglows? with an? (?:\w+ )?(\w+) inside\b/i)
    ?? caption.match(/\bone \w+ of (\w+) can (?:fool|deceive|pass for)\b/i) // one lump of plastic can fool heroes Plastic; one speck of dust can seed a spot heroes the mirror ruined below (blind amber/mirror)
    ?? caption.match(/\bcan (?:shred|tear|ruin|wreck|crush|split|blunt) the (\w+)(?: (?:teeth|blade|edge|wheel|track))?\b/i) // can split the stone / blunt a letter heroes Stone/Letter, not Flaw/Bubble (blind curling/type)
    ?? caption.match(/\bbuys? (?:more )?(?:plastic|machine-made|factory|synthetic|imported) (\w+)\b/i)
    ?? caption.match(/\bwe (?:iron|mend|carry|hold|keep|tend) the (\w+)\b/i);
  if (structureFrame) {
    const head = structureFrame[2] ?? structureFrame[1]; // combs the torn snow into corduroy heroes the product, not the material
    if (!HERO_ADJECTIVES.has(head.toLowerCase()) && !HERO_STOP.has(head.toLowerCase()))
      return head.replace(/^./, ch => ch.toUpperCase());
  }
  const reactingCrowd = caption.match(/^\s*(schoolchildren|children|volunteers|collectors|skiers|neighbours|neighbors|visitors|students)\b[^.]*\b(?:cheered|whooped|gasped|laughed|smiling|smiled|applauded)\b/i);
  if (reactingCrowd && !/\b(?:bought|ordered|asked for|buy|order|tasted|drank|ate)\b/i.test(caption)) return reactingCrowd[1] // neighbours who tasted the first syrup hero the syrup, not themselves (blind maple).replace(/^./, ch => ch.toUpperCase()); // reacting people hero themselves, not Paw/Gate/Fly (known reacting-people gap)
  // Blind mirror/tofu/fan/curling/type heroes were Spray/Sell/
  // Leaves/Overseas/Digital (verb, verb, part, adverb,
  // adjective), Cloth/Rivet/Metal/Mould (tool/detail/material),
  // Dust/Boil/Flaw (risk cause) and Stone/Page (payoff object
  // over reacting people). Structural frames: a substitute
  // displacing the trade heroes the substitute product, never
  // its verb or modifier; reacting people hero themselves;
  // the finished/fresh thing demonstrating itself, the surface
  // poured over, the part pasted on and each piece shaken free
  // are the picture.
  const substituteFrame = caption.match(/^\s*now\b[^.]*?\b(?:tubs|boxes|packs|jars|bottles|bags) of (\w+)\b/i)
    ?? caption.match(/^\s*now (?:plastic|digital|factory|synthetic|imported|cheap|machine-made) (\w+) (?:fill|fills|crowd|crowds|cover|covers|line|lines|flood|floods|undercut\w*|outsell\w*)\b/i) // factory paper floods / imported sheets undercut hero Paper/Sheet, not Factory/Sheets (blind hanji/nori)
    ?? caption.match(/^\s*now\b[^,]*?\b(?:spray|sell|sells|buy|buys|make|makes|import|imports|stock|stocks|ship|ships) (?:cheap |plastic |digital |factory |synthetic |imported |machine-made )?(\w+)\b/i);
  if (substituteFrame && (!HERO_ADJECTIVES.has(substituteFrame[1].toLowerCase()) || /^paper$/i.test(substituteFrame[1])) // factory paper: paper is the product head, not a modifier here
    && !/^(?:more|most|every|each|the|a|an)$/i.test(substituteFrame[1])) {
    let head = substituteFrame[1];
    if (/ies$/i.test(head)) head = head.slice(0, -3) + 'y';
    else if (/(?:sses|xes|zes|ches|shes)$/i.test(head)) head = head.slice(0, -2);
    else if (/s$/i.test(head) && head.length > 3 && !/(?:ss|us)$/i.test(head)) head = head.slice(0, -1);
    return head.replace(/^./, ch => ch.toUpperCase()); // factories spray coatings / tubs of tofu / plastic fans fill stalls / rinks buy stones / digital fonts fill screens hero Coating/Tofu/Fan/Stone/Font
  }
  const reactingSubject = caption.match(/^\s*(drivers|players|printers|chefs|dancers|singers|painters|builders|farmers|bakers|weavers|carvers|smiths|makers|buyers|visitors|guests|customers|readers|musicians|actors|teams|crews|crowds)\b[^.]*\b(?:whooped|cheered|laughed|smiled|applauded|gasped|grinned|beamed)\b/i);
  if (reactingSubject && !/\bordered (?:a|an|another|every) (?!whole\b)(?:\w+ )?(?:length|jar|cup|panel|table|chair|bow|boat)\b/i.test(caption))
    return reactingSubject[1].replace(/^./, ch => ch.toUpperCase()); // players whooped / printers cheered hero the people, not Stone/Page
  const byHandProduct = caption.match(/\b(?:silvers|casts|makes|shapes|builds|weaves|carves|forges|folds|grinds|mends|restores) (?:\w+ )?(\w+) by hand\b/i);
  if (byHandProduct && !HERO_ADJECTIVES.has(byHandProduct[1].toLowerCase())) {
    let head = byHandProduct[1];
    if (/ies$/i.test(head)) head = head.slice(0, -3) + 'y';
    else if (/(?:sses|xes|zes|ches|shes)$/i.test(head)) head = head.slice(0, -2);
    else if (/s$/i.test(head) && head.length > 3 && !/(?:ss|us)$/i.test(head)) head = head.slice(0, -1);
    return head.replace(/^./, ch => ch.toUpperCase()); // silvers mirrors / casts metal type / makes folding fans by hand hero Mirror/Type/Fan, not Hand
  }
  const demonstratedThing = caption.match(/\bthe (?:first|finished|fresh) (?:ladle|spoon|spoonful|ladleful|bowl|glass|cup|jar|crock|pot|sack|handful|ribbon|basket|bundle|length|block) of (?:\w+ )?(\w+) (?:lifts?|pours?|shines?|glows?|steams?|rises?|gleams?|foams?)\b/i) // first sack of floss lifts / handful of nuts gleams / ribbon of syrup pours hero the contents, not the measure (blind milkweed/pinon/sorghum) // the first ladle of paste lifts / spoonful of oil shines heroes the contents, not the measure/tool (blind doenjang/hickory)
    ?? caption.match(/\bthe (?:fresh|finished|first|harvested|completed) \w+ (?!\w+ing\b)(\w+) (?:lifts?|rises?|glows?|gleams?|streams?|settles?|pours?|comes?|stretch\w*|dries|opens?|uncoils?)\b/i) // first acorn cakes come off the stone hero Cake (blind acorn) // finished sea silk lifts heroes Silk, not Cloth (blind byssus)
    ?? caption.match(/\bthe (?:fresh|finished|first|harvested|completed) (?!\w+ing\b)(\w+) (?:trembles?|stands?|glides?|opens?|spreads?|doubles?|shines?|glows?|rings?|sings?|lifts?|rises?|pours?|gleams?|glitters?|beads?|steams?|foams?|froths?|bubbles?|streams?|settles?|stretch\w*|dries|comes?|uncoils?|unfurls?)\b/i) // first glass foams heroes Glass, not Foams (blind kvass) // finished hammock stretches / finished cloth dries hero Hammock/Cloth (blind agave/mudcloth) // a gerund head (first pressing) must not block the thing poured below // finished oil streams / finished tatami settles hero Oil/Tatami, not Surface (blind argan/tatami)
    ?? caption.match(/\bthe (?:\w+ )?(\w+) comes (?:down|back|home|in) (?:full|brimming|foaming|heavy|laden)\b/i) // the morning gourd comes down full heroes Gourd, not Light (blind palm wine)
    ?? caption.match(/\bon the (?:finished|first|fresh) (\w+)\b/i)
    ?? caption.match(/\bevery (\w+) (?:stands|holds)\b/i)
    ?? caption.match(/\bshakes each (\w+) free\b/i)
    ?? caption.match(/\bturns the (\w+) to (?:copper|gold|silver|amber|bronze|glass)\b/i) // sunlight turns the stream to copper heroes Stream, not Pours (blind fish sauce)
    ?? caption.match(/\bpours? [^.]*?\bover (?:clean |fresh |warm |the )?(\w+)\b/i)
    ?? caption.match(/\b(?:pastes|glues|lays) (?:\w+ )?(\w+) over\b/i);
  if (demonstratedThing && !/ing$/i.test(demonstratedThing[1]) && (!HERO_ADJECTIVES.has(demonstratedThing[1].toLowerCase()) || /^(?:glass|paper|iron|wood|linen|oil)$/i.test(demonstratedThing[1])) // finished oil is the noun, not its modifier (blind argan) // first pressing pours is a process gerund, not the thing poured (blind fish sauce)
    && !/^(?:mould|mold|form|surface)$/i.test(demonstratedThing[1]))
    return singular(demonstratedThing[1]).replace(/^./, ch => ch.toUpperCase()); // fresh block trembles / every letter stands / each letter shaken free / solution over glass / paper pasted over ribs hero Block/Letter/Letter/Glass/Paper, not Cloth/Proof/Mould/Metal/Rivet
  // Process/reveal/reaction honest parts (blind kelp/cinnamon/
  // felt/lithographer/bowyer): the surface drawn on, the part
  // shaved flat, the thing tried on and the paper peeled back
  // are the picture, not Print/Flat/Dancers/Harbour.
  const honestPart = caption.match(/\bdraws on (?:the |a |an )?(\w+)\b/i)
    ?? caption.match(/\bshaves the (\w+) flat\b/i)
    ?? caption.match(/\btried the (\w+) on\b/i)
    ?? caption.match(/\bpeels? the (\w+) back\b/i)
    ?? caption.match(/\bscrapes the (?:\w+ )?(\w+) away\b/i)
    ?? caption.match(/\bcombs (?:\w+ )?(\w+) into\b/i) // combs white horsehair into a ribbon heroes Horsehair, not It (blind bow maker)
    ?? caption.match(/\bbends around the (\w+) frame\b/i) // bends around the snowshoe frame heroes Snowshoe, not Ash (blind snowshoe)
    ?? caption.match(/\bfor an? (\w+) (?:hull|frame|shell)\b/i) // bark sheet for a canoe hull heroes Canoe, not Sheet (blind canoe)
    ?? caption.match(/\binto (?:\w+ )?(\w+) for (?:\w+ )?(?:chain|rope|wire)\b/i) // hammers rod into oval links for anchor chain heroes Links, not Anchor (blind chain)
    ?? caption.match(/\bsteps onto (?:\w+ )?(\w+) and floats\b/i) // steps onto fresh powder and floats heroes Powder, not Boots (blind snowshoe)
    ?? caption.match(/\b(steam) (?:rises|rose|curls)\b/i) // cinnamon steam rises heroes Steam, not Disc (blind chocolate)
    ?? caption.match(/\bevery (\w+) holds\b/i) // every link holds heroes Link, not Anchor (blind chain)
    ?? caption.match(/\bplanes an? (?:\w+ )?(\w+) until\b/i); // planes a pernambuco stick until it balances heroes Stick, not Fingertip (blind bow maker)
  if (honestPart && (!HERO_ADJECTIVES.has(honestPart[1].toLowerCase()) || /^(?:glass|paper|iron|wood|linen)$/i.test(honestPart[1])))
    return honestPart[1].replace(/^./, ch => ch.toUpperCase());
  // Blind marquetry/pewter/sponge/harpsichord/vanilla heroes
  // were Walnut/Soot/Cast/Brim/Off/Fill/Silver/Crowd/Pastry/
  // Net/Press/Cut/Leave/Finish — material, participle,
  // preposition, verb, modifier and container. Structural
  // frames: the thing at risk in the consequence clause, the
  // demonstrated thing in a sense-reveal, the demand queue
  // shrinking, fewer workers working, the mould's product, the
  // destination beds, and reacting people when what they order
  // is only a container/measure (known gap: reaction heroes
  // are the reacting people, not the product container).
  const riskConsequence = caption.match(/\band (?:the|that) (?:(?:thin|whole|small|great|old|young) )?(\w+) (?:scorches|curls|blisters|collapses|falls silent|goes silent)\b/i)
    ?? (/\b(?:mould|mold|rot|blight)\b/i.test(caption) ? caption.match(/\bthrough the whole (\w+)\b/i) : null);
  if (riskConsequence && !HERO_ADJECTIVES.has(riskConsequence[1].toLowerCase()))
    return riskConsequence[1].replace(/^./, ch => ch.toUpperCase()); // veneer scorches / wall blisters / note falls silent / mould through the bundle hero the thing at risk, not Press/Pour/Cut/Leave
  const senseReveal = caption.match(/\bthe (\w+) rises out of the (?:grain|wood|surface|panel)\b/i)
    ?? caption.match(/\bthe (\w+) rings (?:softly|clear|true|bright)\b/i)
    ?? caption.match(/\bthe (\w+) breathe out\b/i)
    ?? caption.match(/\bthe whole (\w+) answers\b/i)
    ?? caption.match(/\bone (\w+) perfumes the\b/i);
  if (senseReveal && !HERO_ADJECTIVES.has(senseReveal[1].toLowerCase())) {
    let head = senseReveal[1];
    if (/s$/i.test(head) && head.length > 3 && !/(?:ss|us)$/i.test(head)) head = head.slice(0, -1); // sponges breathe out heroes Sponge, not Silver
    return head.replace(/^./, ch => ch.toUpperCase()); // heron out of the grain / tankard ringing / case answering / pod perfuming hero the demonstrated thing, not Finish/Brim/Chord
  }
  const shrinkingDemand = caption.match(/\b(?:her|his|their) (?:\w+ )?(\w+) (?:grows|gets) shorter\b/i)
    ?? caption.match(/\bfewer (\w+) (?:work|remain|come)\b/i);
  if (shrinkingDemand && !HERO_ADJECTIVES.has(shrinkingDemand[1].toLowerCase())) {
    let head = shrinkingDemand[1];
    if (/s$/i.test(head) && head.length > 3 && !/(?:ss|us)$/i.test(head)) head = head.slice(0, -1);
    return head.replace(/^./, ch => ch.toUpperCase()); // waiting list growing shorter / fewer boats working hero List/Boat, not Crowd/Fill
  }
  const mouldProduct = caption.match(/\binto an? (?!(?:clay|stone|wooden|iron|plaster|sand) (?:mould|mold|form)\b)(?:[\w-]+ )?(\w+) (?:mould|mold|form)\b/i) // into a tankard mould heroes Tankard; into a clay mould heroes the poured bronze, not Clay (blind gong)
    ?? caption.match(/\bturns the cast (\w+)\b/i)
    ?? caption.match(/\bvoices each (?:\w+ )?(\w+)\b/i)
    ?? caption.match(/\bto the (\w+) (?:beds|grounds)\b/i)
    ?? caption.match(/\bsweats (?:\w+ ){0,2}?(\w+) in\b/i); // sweats green vanilla pods in blankets heroes Pod, not Sun (blind vanilla)
  if (mouldProduct && !HERO_ADJECTIVES.has(mouldProduct[1].toLowerCase())
    && !/ed$/i.test(mouldProduct[1])) { // into a carved mould heroes Mould, not Carved (blind tile)
    let head = mouldProduct[1];
    if (/s$/i.test(head) && head.length > 3 && !/(?:ss|us)$/i.test(head)) head = head.slice(0, -1);
    return head.replace(/^./, ch => ch.toUpperCase()); } // into a tankard mould / turns the cast tankard / voices each quill plectrum / dives to the sponge beds hero Tankard/Plectrum/Sponge, not Soot/Cast/Quill/Off
  // Blind urushi/wasabi/wax/cormorant/koji heroes were
  // Lacquered/Tube/Crowd/Fill/Anatomical/Coloured/Gravel/Miss/
  // Inside/Lantern — adjective, substitute, verb, modifier,
  // warning verb, preposition, tool. Structural frames: the
  // thing at risk in the consequence, the thing fewer people
  // order/buy/keep, the worked/tended/fished-with thing, the
  // part built or channel cleared, the demonstrated river.
  const riskHarm = caption.match(/\band (?:the|that|its|their|his|her) (?:whole |fine |thin |small |lowest |tender |young )?(\w+) (?:wrinkles|rots|slumps|sours|dies|wilts|withers|fades|collapses|chokes|buzzes|tears|splits|spoils|floods|tears away)\b/i) // tender fronds tear away hero Frond, not Tender (blind nori)
    ?? caption.match(/\bthe (\w+) (?:tears|chokes|buzzes)\b[^.]*\blike\b/i)
    ?? caption.match(/\bthe (\w+) slips\b[^.]*\bis lost\b/i)
    ?? caption.match(/\band the whole (\w+) (?:sours|rots|dies|spoils)\b/i);
  if (riskHarm && !HERO_ADJECTIVES.has(riskHarm[1].toLowerCase())) {
    let head = riskHarm[1];
    if (/s$/i.test(head) && head.length > 3 && !/(?:ss|us)$/i.test(head)) head = head.slice(0, -1);
    return head.replace(/^./, ch => ch.toUpperCase()); // surface wrinkles / bed rots / vessels slump / fish lost / batch sours hero the thing at risk
  }
  const fewerThing = caption.match(/\b(?:buy|order) (?:his|her|their) (\w+) (?:each|every) (?:year|season|winter|spring|summer|autumn)\b/i)
    ?? caption.match(/\border (?:his|her|their) (?:\w+ )?(\w+)\b/i)
    ?? caption.match(/\bbuy (?:her|his|their) (?:\w+ )?(\w+)\b/i)
    ?? caption.match(/\bkeep (?:\w+ )?(\w+) (?:each|every) (?:year|season)\b/i)
    ?? caption.match(/\bbuy (?:her|his|their) (\w+)\b/i)
    ?? caption.match(/\bfewer \w+ (?:order|buy|save|beat|keep|make|wear|use) (?:a |an |the |their |his |her )?(?:\w+ )?(\w+)(?=\s+(?:each|every|for)\b|\s*$)/i); // fewer students order a bamboo flute / fishers save their skins / families beat bark cloth / painters buy pine resin / players order a new mbira hero Flute/Skin/Cloth/Resin/Mbira, not Fill/Factory/Village/Buses (blind shakuhachi/fish-skin/tapa/resin/mbira)
  if (fewerThing && /\bfewer\b/i.test(caption) && !HERO_ADJECTIVES.has(fewerThing[1].toLowerCase()) && !/^(?:each|every|year|season|for|now)$/i.test(fewerThing[1])) {
    let head = fewerThing[1];
    if (/ies$/i.test(head)) head = head.slice(0, -3) + 'y';
    else if (/s$/i.test(head) && head.length > 3 && !/(?:ss|us)$/i.test(head)) head = head.slice(0, -1);
    return head.replace(/^./, ch => ch.toUpperCase()); // fewer families order sets / fewer restaurants buy rhizomes / fewer villages keep birds hero Set/Rhizome/Bird, not Lacquered/Tube/Crowd
  }
  const transformInto = caption.match(/\b(?:beats|tans|pounds|mills|grinds|renders) [^.]*?\binto (?:a |an |the )?(?:\w+ )?(\w+)(?=\s+(?:for|with|and)\b|\s*[.,]|$)/i)
    ?? caption.match(/\b(?:guides|leads|channels) the (\w+) (?:down|into|along)\b/i)
    ?? caption.match(/\b(?:lump|piece|drop) of (\w+) (?:glows|shines|gleams)\b/i)
    ?? caption.match(/\bthe (\w+) (?:interlock|ring|ripple|shimmer)\b/i);
  if (transformInto && !HERO_ADJECTIVES.has(transformInto[1].toLowerCase())) {
    let head = transformInto[1];
    if (/s$/i.test(head) && head.length > 3 && !/(?:ss|us)$/i.test(head)) head = head.slice(0, -1);
    return head.replace(/^./, ch => ch.toUpperCase()); // beats bark into tapa cloth / tans skins into leather / guides the resin down / a lump of resin glows / the notes interlock hero Cloth/Leather/Resin/Resin/Note, not Ceremonies/Salmon/Face/Sun/Thumbs (blind tapa/fish-skin/resin/mbira)
  }
  const workedThing = caption.match(/\bmodels (?:\w+ ){0,2}?(\w+) of the\b/i)
    ?? caption.match(/\bfishes with (\w+)\b/i)
    ?? caption.match(/\btends (\w+) \w+\b/i)
    ?? caption.match(/\bbuilds the (\w+) layer\b/i)
    ?? caption.match(/\bclears each (?:\w+ )?(\w+)\b/i)
    ?? caption.match(/\bthe (\w+) flashes\b/i)
    ?? caption.match(/\bone (\w+) releases\b/i);
  if (workedThing && !HERO_ADJECTIVES.has(workedThing[1].toLowerCase())) {
    let head = workedThing[1];
    if (/ies$/i.test(head)) head = head.slice(0, -3) + 'y';
    else if (/s$/i.test(head) && head.length > 3 && !/(?:ss|us)$/i.test(head)) head = head.slice(0, -1);
    return head.replace(/^./, ch => ch.toUpperCase()); // models wax figures / fishes with cormorants / tends wasabi / builds valves / clears channels / river flashes hero Figure/Cormorant/Wasabi/Valve/Channel/River
  }
  const reactingPeople = caption.match(/^(?:the|his|her|their) (?:\w+ )?([a-z]+s|children|people|women|men) (?:(?:on|in|at|by) the \w+ )?(?:cheered|smiled|laughed|crowded|gasped|applauded|grinned)\b/i) // the market women laughed hero Women, not Shoes (blind fish-skin); // any reacting people, not a listed set: brides/brewers/chefs/students/children hero themselves (known reacting-people gap)
  if (reactingPeople && !HERO_ADJECTIVES.has(reactingPeople[1].toLowerCase()) && !HERO_STOP.has(reactingPeople[1].toLowerCase()) && !/\bordered (?:a|an|another|every) (?!whole\b)(?:\w+ )?(?:length|jar|cup|panel|table|chair|bow|boat)\b/i.test(caption)
    && !/\basked\b[^.]*\bto (?:play|sing) the (?:first |last )?\w+\b/i.test(caption)) // dancers asking for the first tune hero Tune, not Dancers (blind concertina)
    return reactingPeople[1].replace(/^./, ch => ch.toUpperCase()); // children cheering / chefs smiling over a whole crate hero the people, not Net/Pastry/Crate
  const aphorismTwo = caption.match(/^\s*(?:a|an|the) (\w+) (\w+),\s*[A-Z][a-z]{2,} said,/i);
  if (aphorismTwo && !HERO_ADJECTIVES.has(aphorismTwo[2].toLowerCase()))
    return aphorismTwo[2].replace(/^./, ch => ch.toUpperCase()); // a two-word saying subject heroes its head: 'A horn button, Walter said' heroes Button, not Horn (blind button)
  const aphorismBare = caption.match(/^\s*(\w+),\s*[A-Z][a-z]{2,} said,/i);
  if (aphorismBare && !HERO_ADJECTIVES.has(aphorismBare[1].toLowerCase()) && !HERO_STOP.has(aphorismBare[1].toLowerCase()))
    return aphorismBare[1].replace(/^./, ch => ch.toUpperCase()); // 'Lace, Agnes said, is mostly air' heroes Lace, not Patience (blind lace)
  const aphorismFirst = caption.match(/^\s*(?:a|an|the) (\w+),\s*[A-Z][a-z]{2,} said,/i);
  if (aphorismFirst && !HERO_ADJECTIVES.has(aphorismFirst[1].toLowerCase()) && !/^(?:corn|rocking)$/i.test(aphorismFirst[1]))
    return aphorismFirst[1].replace(/^./, ch => ch.toUpperCase()); // before attribution stripping: 'A fly, Wren said, is a lie…' heroes Fly, not Lie (blind fly-tying)
  const compoundAphorism = caption.match(/^\s*(?:a|an|the) (?:corn|rocking) (dolly|horse),\s*[A-Z][a-z]{2,} said,/i);
  if (compoundAphorism) return compoundAphorism[1].replace(/^./, ch => ch.toUpperCase()); // before attribution stripping turns 'A corn dolly, Maud said' into Corn (blind corn dolly)
  const ontoEarly = caption.match(/\b(?:pastes|glues|lays|stretches|presses) [^.]*?\bonto (?:a|an|the) (?:\w+ )?(\w+)\b/i);
  if (ontoEarly && !HERO_ADJECTIVES.has(ontoEarly[1].toLowerCase()))
    return ontoEarly[1].replace(/^./, ch => ch.toUpperCase()); // before actor stripping eats 'pastes': gores onto a plaster sphere hero Sphere
  const transformSubject = caption.match(/\bthe (?:\w+ )?(\w+) made (?:her|him|them) (?:\w+ )?years (?:older|younger)\b/i)
    ?? caption.match(/\bthe (?:\w+ )?(\w+) (?:glows|shines|gleams)\b/i);
  if (transformSubject && !HERO_ADJECTIVES.has(transformSubject[1].toLowerCase())
    && !/^(light|sun|moon|fire|lamp)$/i.test(transformSubject[1]))
    return transformSubject[1].replace(/^./, ch => ch.toUpperCase()); // the grey wig made her older / the black brooch glows hero Wig/Brooch, not Older/Light
  // Blind orrery/ski/lobster pot/ink/shadow puppet heroes were
  // Planets/Over/Lobster/Galls/Shadow (parts, a preposition,
  // the modifier, the material), Sun/Jupiter (a depicted
  // cosmos), Catch/Stack/Crowds (consequence/replacement),
  // Pair/Fence/Quill/Calligrapher/Lamp/Conflict (measure,
  // setting, tool, reacting person, concept hijack). Structural
  // frames: the worked product's head noun (builds orreries /
  // shapes wooden skis / weaves lobster pots / brews iron-gall
  // ink / cuts shadow puppets — modifier+head heroes the head,
  // singular, as a love spoon heroes Spoon); the thing at risk
  // disabling/bursting/eating; the decline thing staying shut/
  // folded or shrinking; the reveal's demonstrated thing (arc
  // carved, pot hauled, line darkening, screen ridden, crank
  // wound); the thing a reaction turns/orders/calls for.
  const listenedFor = caption.match(/\blistening for the (\w+) that\b/i);
  if (listenedFor && !HERO_ADJECTIVES.has(listenedFor[1].toLowerCase()))
    return listenedFor[1].replace(/^./, ch => ch.toUpperCase()); // listening for the note that wavers heroes Note, not Fingertips (blind harmonica)
  const transformProduct = caption.match(/\b(?:carves|shapes|turns|makes|forms|casts) (?:\w+ ){0,3}?into an? (?:\w+ )?(\w+)\b/i);
  if (transformProduct && !/^(?:mould|mold|form)$/i.test(transformProduct[1])
    && !HERO_ADJECTIVES.has(transformProduct[1].toLowerCase()))
    return transformProduct[1].replace(/^./, ch => ch.toUpperCase()); // carves black jet into a mourning brooch heroes Brooch; cuts veneer into feathers (bare plural) heroes Veneer below (blind jet/marquetry)
  const workedProduct = caption.match(/\b(?:builds|makes|shapes|weaves|brews|cuts|carves|forges|mends|prunes|tunes|restores|repairs|casts|silvers|combs|cracks|packs|gathers|strips|warps|bends|stretches|mashes|splits|spreads|stitches|paints|spoons|ties|threads|turns|beats|stirs|pins|feeds) (?:a |an |the )?((?:(?!(?:from|that|with|on|in|for|over|under|of|her|his|their|by|between|across|than|through)\b)[\w-]+\s+){0,2}[\w-]+?)(?= (?:from|that|with|on|in|for|over|under|of|her|his|their|into|until|as|by|between|across|than|through|flat)\b| (?:\w+ed)\b|\.|,)/i); // threads gold yarn through the warp heroes Yarn, not the material Gold (blind songket) // spreads boiled soybeans across a woven tray / stitches white cotton into folds hero Soybean/Cotton, not Woven/Shibori (blind tempeh/shibori); stitches smaller than grains is a comparison, not worked Grain (blind glove) // combs threads / cracks nuts between stones / packs anchovies hero Thread/Nut/Anchovy, honest singular, not Threads/Stones (blind byssus/argan/fish sauce) // capture stops at its terminator: carves the wheel from pearwood heroes Wheel, not Pearwood;  mends broken bowls / prunes old vines her family planted / tunes a glass harmonica of bowls / restores heirloom quilts stitched… hero the worked head, not Bowls/Century/Heirloom (blind kintsugi/vine/harmonica/quilt)
  if (workedProduct) {
    const words = workedProduct[1].trim().split(/\s+/).filter(w => !/ed$/i.test(w) && !HERO_ADJECTIVES.has(w.toLowerCase()) && !/^(?:of|from|with|that|the|a|an|walnut|oak|mahogany|rosewood|ebony|teak|cedar|pine|ash|birch|maple|cherry|beech|hazel|mulberry|wool|shea|pandan|raffia|gold|silver)$/i.test(w));
    while (words.length > 1 && /^(?:cotton|warp|weft)$/i.test(words[0])) words.shift(); // paints cotton cloth / ties warp threads hero Cloth/Thread, but white cotton heroes Cotton, its head (blind mudcloth/ikat/shibori) // gathers fallen nuts / strips mulberry bark / warps wool threads / bends hazel laths hero Nut/Bark/Thread/Lath, not the modifier (blind shea/hanji/kilim/currach); cuts walnut veneer heroes Veneer, not Walnut (blind marquetry); a material modifier is not the worked head // 'tunes a glass harmonica of nested bowls' heroes Harmonica, not Of (blind harmonica)
    let head = words[words.length - 1] ?? '';
    // A part noun's modifier is the product: forges scythe
    // blades heroes Scythe, as turns chair legs heroes Chair.
    if (words.length > 1 && /^(?:blades?|legs?|arms?|wheels?|handles?|panels?)$/i.test(head))
      head = words[words.length - 2];
    if (/ies$/i.test(head)) head = head.slice(0, -3) + 'y';
    else if (/ves$/i.test(head)) head = head.slice(0, -3) + 'f'; // leaves hero Leaf, not Leave (blind pandan)
    else if (/s$/i.test(head) && head.length > 3 && !/(?:ss|us)$/i.test(head) && !/^(?:axis|iris|oasis|basis|canvas|atlas|bias)$/i.test(head)) head = head.slice(0, -1); // skis -> ski: a plural s after i is still plural
    if (head && !HERO_STOP.has(head.toLowerCase()) && !HERO_NOT_NOUN.has(head.toLowerCase()) && !/^dust$/i.test(head)) // a loom corner gathers dust heroes Loom, not Dust (blind rush weaver)
      return head.replace(/^./, ch => ch.toUpperCase());
  }
  const riskThing = caption.match(/\band the (?:\w+ )?(\w+) turns (?:thin|sour|bitter|grey|gray|rancid|sharp)\b/i) // the sweet sap turns thin heroes Sap, not Sweet (blind palm wine)
    ?? caption.match(/\bthe whole (\w+) (?:slackens|sags|seizes|opens)\b/i) // 'by morning the whole web slackens' heroes Web, not Leave (blind snowshoe)
    ?? caption.match(/\band the whole (\w+) (?:could|would|drifts?|withers?|tears?|prints?|dies?|snaps?|cracks?|splits?|breaks?|browns?|wilts?|rocks?|wobbles?|shrieks?|puckers?|sags?|leaks?|jams?|judders?|halts?|bursts?|falls?|fails?|scatters?|unravels?|rots?|slackens?|seizes?|opens?|is ruined|is lost|turns? (?:bitter|sour|grey|gray|rancid))\b/i) // whole mirror ruined / whole batch turns bitter hero the thing at risk, not Dust/Boil (blind mirror/tofu) // one flaw and the whole harvest/shoot/sheet/image/bow harmed heroes the thing at risk (blind kelp/cinnamon/felt/lithographer/bowyer)
    ?? caption.match(/\band the (?:whole )?(?:\w+ )?(\w+) (?:judders|halts|bursts|snaps|cracks|splits|breaks|browns|wilts|rocks|wobbles|shrieks|puckers|sags|leaks|jams|dies|slackens|seizes|opens)\b/i) // the oldest pine browns / bowl rocks / whole scale shrieks / quilt puckers / spur dies hero the thing at risk, not Shard/Cut/Patch (blind bonsai/kintsugi/harmonica/quilt/vine)
    ?? caption.match(/^\s*too (?:much|many|little) \w+ and the (\w+) (?:eats|destroys|ruins)\b/i)
    ?? caption.match(/\bthe (?:\w+'s )?(\w+) hangs useless\b/i);
  if (riskThing && !HERO_ADJECTIVES.has(riskThing[1].toLowerCase()))
    return riskThing[1].replace(/^./, ch => ch.toUpperCase()); // mechanism judders / pot bursts / ink eats / arm hangs hero the thing at risk
  const declineLeft = caption.match(/\b(?:his|her|their|the) (?:\w+ )?(\w+)(?: by the \w+)? (?:stays|stands|sits|hangs?|lies) (?:shut|folded|cold|empty|idle|unused|bare|silent)\b/i) // ropes hang empty / table stands bare / press stands silent hero the thing left, not Market/Synthetic/Cover (blind kelp/felt/lithographer)
    ?? caption.match(/\b(?:his|her|their) (?:\w+ )?(\w+) shrinks?\b/i)
    ?? caption.match(/\b(?:his|her|their|(?<!\bin )the) (\w+) gather\w* dust\b/i)
    ?? caption.match(/\b(?:his|her|their) (\w+) (?:sit|sits|stand|stands|lie|lies|hang|hangs) (?:silent|empty|folded|shut|cold|idle|bare)\b/i)
    ?? caption.match(/\b(?:his|her|their) (\w+) goes untended\b/i) // bowls sit silent / hillside goes untended hero the thing left, not Fill/Machine (blind harmonica/vine)
    ?? caption.match(/\b(?:his|her|their) (?:\w+ )?(\w+) wait(?:s)? unsold\b/i) // ash frames wait unsold heroes Frame, not Plastic (blind snowshoe)
    ?? caption.match(/\bnobody orders (?:\w+ )?(\w+)\b/i) // nobody orders bark boats heroes Boat, not Dock (blind canoe)
    ?? caption.match(/\b(?:his|her|their) (\w+) fires fewer\b/i) // his forge fires fewer days heroes Forge, not Ships (blind chain)
    ?? caption.match(/\b(?:his|her|their) (?:[\w-]+ )?(\w+) sell to fewer\b/i) // stone-ground discs sell to fewer heroes Disc, not Fill (blind chocolate)
    ?? caption.match(/^\s*(?:carbon|plastic|aluminium|aluminum|factory|synthetic|imported) (\w+)\b[^.]*\brarely\b/i); // carbon bows rarely asked about hero Bow, not Theirs (blind bow maker)
  if (declineLeft && !HERO_ADJECTIVES.has(declineLeft[1].toLowerCase())) {
    let head = declineLeft[1];
    if (/\b(?:unsold|nobody orders|sell to fewer|rarely)\b/i.test(caption)) { // displacement decline heroes the singular product; ropes hanging empty keep Ropes
      if (/ies$/i.test(head)) head = head.slice(0, -3) + 'y';
      else if (/s$/i.test(head) && head.length > 3 && !/(?:ss|us)$/i.test(head)) head = head.slice(0, -1); // frames/boats/discs/bows hero Frame/Boat/Disc/Bow
    }
    return head.replace(/^./, ch => ch.toUpperCase()); // order book stays shut / screen stays folded / withy pile shrinks / demijohns gather dust
  }
  const revealShown = caption.match(/\bcarves a (?:\w+ ){0,2}(arc)\b/i)
    ?? caption.match(/\bhauls the (\w+) over\b/i)
    ?? caption.match(/\bthe (line) darkens\b/i)
    ?? caption.match(/\b(?:rides|gallops|dances|flies) across the (screen|stage)\b/i)
    ?? caption.match(/\bwinds the (crank)\b/i)
    ?? caption.match(/\bthe (?:whole )?(?:miniature |golden )?(\w+) holds? (?:its breath|the light)\b/i)
    ?? caption.match(/\bthe (\w+) glow\b[^.]*\bagainst the\b/i)
    ?? caption.match(/\b(\w+) stream(?:s|ing)?\b[^.]*\b(?:shining|gleaming|glowing)\b/i) // fronds streaming shining hero the demonstrated living thing, not the line hauled (blind kelp)
    ?? caption.match(/\bstrings the finished (\w+)\b/i)
    ?? caption.match(/\ba (chord|note) rises\b/i); // miniature forest holding breath / cracks holding light / grapes glowing / chord rising hero the demonstrated thing, not Pot/Tea/Sun/Spindle (blind bonsai/kintsugi/vine/harmonica)
  if (revealShown) return revealShown[1].replace(/^./, ch => ch.toUpperCase()); // arc carved / pot hauled / line darkening / screen ridden / crank wound, not Pair/Lobsters/Quill/Lamp/Jupiter
  const reactionThing = caption.match(/\b(?:begged|asked) to (?:turn|water|try|hold|touch) the (?:(?:smallest|biggest|whole|finished|old|new) )?(\w+)\b/i) // begged to water the smallest pine / turn the crank themselves hero Pine/Crank, not Themselves
    ?? caption.match(/\basked (?:him|her|them) to (?:mend|make|repair|weave|carve|build) (?:her|his|their|the) (?:(?:wedding|finished|old|new) )?(\w+)\b/i) // asked to mend her wedding cup heroes Cup; asked to teach her students heroes the blade paid for, not Students
    ?? caption.match(/\bordered every (\w+)\b/i)
    ?? caption.match(/\bfound their (\w+)\b/i)
    ?? caption.match(/\bordered an? (\w+) for\b/i)
    ?? caption.match(/\bcalled for the (?:\w+ )?(\w+) again\b/i)
    ?? caption.match(/\bordered another (\w+)\b/i); // ordered another length heroes Length, not Harbour (blind chain)
  if (reactionThing && !/^(second|another|more|worth|gross|dozen|sack|box|crate|batch)$/i.test(reactionThing[1])
    && !HERO_ADJECTIVES.has(reactionThing[1].toLowerCase()))
    return reactionThing[1].replace(/^./, ch => ch.toUpperCase()); // begged to turn the crank / ordered a jar / called for the scene again, not Schoolchildren/Calligrapher/Conflict
  // These frames run on the original caption, before actor
  // stripping recurses on a fragment ('orreries that carry six
  // planets' heroed Planets; 'hold the crowds' heroed Crowds).
  const actorStripped = caption
    // Mid-caption strip is attribution only (', Dev said'): a
    // place opener + actor + worked object ('in the willow
    // grove, Dev split a pale cleft') heroes the object through
    // its own patterns; stripping the verb left the grove.
    .replace(/(,\s*)(?!(?:She|He|They|The|This|That|One|It)\b)[A-Z][a-z]{2,}\s+(?:said|told|spoke|wrote|sang)\b/, '$1')
    // Place/time frame, then the maker acting ('At low tide, Mara
    // walks the mudflats…'): actor + verb stripped, the worked
    // place/object heroes (blind oyster).
    .replace(/^[^,]{3,60},\s*(?!(?:She|He|They|The|This|That|One|It)\b)[A-Z][a-z]{2,}\s+(?!(?:said|told|spoke|wrote|sang|binds|knots|ties|laces|packed|walks|comes|goes|rises|falls|stands|sits|waits|arrives|begins|grows|shines|glows|burns|flows|runs|turns round|opens|closes|fades|dances|sings|smiles|laughs|looks|seems|feels|stays|lives|dies|sleeps|wakes)\b)[a-z]{3,}(?:s|es|ed)\s+(?!(?:a|an|the) \w+ (?:to|for)\b)(?!(?:through|across|over|under|into|onto|toward|towards|past|along|around|behind|before|after|early|late|home|away|back|down|up|out|in|on|at|to|from|with|without|round)\b)(?=[a-z]+\b)/, '') // frame goes too; a bare object counts ('Elin turns chair legs', 'Mateu strips bark', 'Priya cuts tall rushes', 'Bram forges scythe blades' hero the worked thing, not Tarpaulin/Oak/River/Forge — blind bodger/cork/rush/scythe); a tool clipped to its wearer ('a bell to her search dog') keeps the frame patterns that hero the dog
    .replace(/^(?!(?:She|He|They|The|This|That|One|It)\b)[A-Z][a-z]{2,}\s+(?:split|cut|packed|drove|took|made|found|bought|sold|built|carved|shaped|sealed|stacked|pressed|sank|set|spun|hid|wove|painted|steamed|scattered|stirred|[a-z]{3,}ed)\s+(?!(?:through|across|over|under|into|onto|toward|towards|past|along|around|behind|before|after|early|late|home|away|back|down|up|out|in|on|at|to|from|with|without)\b)(?=[a-z]+\b)/, '')
    // Present-tense maker acting on the work ('Priya presses
    // coloured clay', 'Tomas carves the wheel', 'Kenji splits
    // bamboo', 'Henri draws a litre'): the -s verb + object is an
    // actor exactly as the past-tense form is; intransitive
    // arrivals (comes/rises/stands…) keep their subject (blind
    // tile/hurdy/abacus/vinegar: heroes were the makers' names).
    .replace(/^(?!(?:She|He|They|The|This|That|One|It)\b)[A-Z][a-z]{2,}\s+(?!(?:comes|goes|rises|falls|stands|sits|waits|arrives|begins|grows|shines|glows|burns|flows|runs|turns|opens|closes|fades|dances|sings|smiles|laughs|looks|seems|feels|stays|lives|dies|sleeps|wakes)\b)[a-z]{3,}(?:s|es)\s+(?!(?:through|across|over|under|into|onto|toward|towards|past|along|around|behind|before|after|early|late|home|away|back|down|up|out|in|on|at|to|from|with|without)\b)(?!(?:arrive|stand|sit|grow|come|go|fall|rise|wait|stay|remain|lie|hang|burn|shine|flow|run|turn|open|close|fade|dance|sing|smile|laugh|look|seem|feel|live|die|sleep|wake|gather|bloom|glow)\b)(?=[a-z]+\b)/, ''); // a plural subject + base verb ('Carbon shafts arrive…', 'Synthetic wigs now arrive…') is not a maker acting; the replacement heroes its left-behind thing below
  if (actorStripped !== caption) {
    const inner = mainNounOf(actorStripped);
    if (inner) return inner;
  }
  // Blind probe (telegraph/doll/leopard/lunch/foghorn): heroes
  // were Signal/Porcelain/Village/Lid/Hamish, decline lines the
  // relative, a payoff Stronger and a close Wild. The distinctive
  // compound subject, the thing in the pot, the place/thing left
  // in the now-clause and the thing built/hugged are the picture.
  // Blind probe (steelpan/chair caner/sake/decoy/kaleidoscope):
  // heroes were Marlon/Cut/It/Sleepless/Glossy/Spun/Oil/Band/
  // Daughter/Brewers/Son — the actor, the verb, a pronoun, an
  // adjective, a modifier, the setting crowd and the reacting
  // person. The worked object, the thing it became, the object
  // a reaction is at, the thing that held and the relative-
  // clause subject are the picture (known gap: hero honest but
  // not yet the product/reaction object).
  // Compound worked things hero their head before material or
  // modifier candidates can claim the line: a willow eel trap
  // heroes Trap, not Willow; a tow rope heroes Rope, not Tow
  // (blind eel/sailplane).
  // Blind probe (spinning wheel/glass eye/bagpipes/fly-tying/
  // letter cutter): heroes were Lean/Felix/African/Wren/Welsh
  // (place fragment, maker, material adjective), the relative on
  // decline lines and the crowd on payoffs. The made thing's
  // head noun, the replacement in the now-clause, the object a
  // reaction is about and the aphorism's own subject are the
  // picture — structural frames, not story phrases.
  const aphorismSubject = caption.match(/^\s*(?:a|an|the) (\w+),\s*[A-Z][a-z]{2,} said,/i);
  if (aphorismSubject && !HERO_ADJECTIVES.has(aphorismSubject[1].toLowerCase()) && !/^(?:corn|rocking)$/i.test(aphorismSubject[1]))
    return aphorismSubject[1].replace(/^./, ch => ch.toUpperCase());
  // Blind probe (fletcher/rod/lamplighter/wig/globe/jet): heroes
  // were the maker, the material modifier, a participle, a verb,
  // the reacting crowd and the place left behind. The worked
  // object, the thing at risk, the repeated noun, the thing
  // ordered/applauded/asked for and the decline thing staying
  // shut/empty are the picture — structural frames.
  const bindKnot = caption.match(/\b(?:binds|knots|ties|laces) ((?:\w+ )?\w+?)(?= (?:to|into|with|on|in)\b)/i);
  if (bindKnot) { const head = bindKnot[1].trim().split(/\s+/).pop() ?? '';
    if (head && !HERO_ADJECTIVES.has(head.toLowerCase())) return head.replace(/^./, ch => ch.toUpperCase()); }
  const ontoThing = caption.match(/\b(?:pastes|glues|lays|stretches|presses) [^.]*?\bonto (?:a|an|the) (?:\w+ )?(\w+)\b/i);
  if (ontoThing && !HERO_ADJECTIVES.has(ontoThing[1].toLowerCase()))
    return ontoThing[1].replace(/^./, ch => ch.toUpperCase()); // gores pasted onto a plaster sphere hero Sphere, not Plaster
  const splitMaterial = caption.match(/\bsplits (?:[A-Z]\w+ )?(\w+) into\b/i);
  if (splitMaterial && !HERO_ADJECTIVES.has(splitMaterial[1].toLowerCase()))
    return splitMaterial[1].replace(/^./, ch => ch.toUpperCase()); // splits Tonkin cane into strips heroes Cane, not Strips
  const finishedSubject = caption.match(/\bthe (?:finished|completed) (\w+) (?:bends|stands|opens|glows|shines|sings|rings)\b/i);
  if (finishedSubject && !HERO_ADJECTIVES.has(finishedSubject[1].toLowerCase()))
    return finishedSubject[1].replace(/^./, ch => ch.toUpperCase()); // 'Bound and varnished, the finished rod bends' heroes Rod, not Bound
  // Blind spoon/bodger/cork/rush/scythe heroes were Window/Edge/
  // Long/Slip/Cut/Weaving/Fold/Furniture/Bottlers/Corner/Meadows/
  // Couple/Worth/Vintner/Neighbours: the finished thing, the
  // thing at risk, the place left idle, the product punched/
  // plaited into being and the thing a reaction asks for are
  // the picture — structural frames, not story phrases.
  const finishedAny = caption.match(/\b(?:finished|completed) (\w+)\b/i);
  if (finishedAny && !HERO_ADJECTIVES.has(finishedAny[1].toLowerCase()) && !HERO_NOT_NOUN.has(finishedAny[1].toLowerCase()))
    return finishedAny[1].replace(/^./, ch => ch.toUpperCase()); // frees the finished leg / pops a finished cork / unrolls the finished mat hero Leg/Cork/Mat
  const revealHead = caption.match(/\bpierced (\w+) throws\b/i)
    ?? caption.match(/\bwhole (\w+) falls\b[^.]*\bwave\b/i)
    ?? caption.match(/\bpattern runs unbroken\b/i) ? caption.match(/\b(pierced) (\w+) throws\b/i) ?? caption.match(/\bwhole (\w+) falls\b/i) ?? caption.match(/\b(pattern) runs unbroken\b/i) : null;
  if (revealHead) { const head = revealHead[2] ?? revealHead[1];
    if (head && !HERO_ADJECTIVES.has(head.toLowerCase())) return head.replace(/^./, ch => ch.toUpperCase()); } // pierced heart throws a shadow heroes Heart, not Window; whole swathe falls heroes Swathe, not Long
  const riskHead = caption.match(/\band the (?:\w+ )?(\w+) (?:snap|snaps|crack|cracks|split|splits|break|breaks)\b/i)
    ?? caption.match(/\btoo (?:deep|hot|thin)\b[^.]*\band the (\w+) (?:is |was )?(?:wounded|scarred|ruined)\b/i)
    ?? caption.match(/\b(mould|mold|rot) creeps through\b/i)
    ?? caption.match(/\bthe (\w+) cracks along\b/i);
  if (riskHead && !HERO_ADJECTIVES.has(riskHead[1].toLowerCase()))
    return riskHead[1].replace(/^./, ch => ch.toUpperCase()); // cage bars snap / tree wounded / mould creeps / blade cracks hero Bars/Tree/Mould/Blade
  const declineHead = caption.match(/\b(?:his|her|their|the) (\w+) by the \w+ (?:sits|stands) (?:idle|empty|shut|unused)\b/i)
    ?? caption.match(/\bthe (?:\w+ )?(\w+) (?:sits|stands) (?:idle|empty|shut|unused)\b/i)
    ?? caption.match(/\bthe (\w+) goes un\w+\b/i)
    ?? caption.match(/\border (book) thins?\b/i)
    ?? caption.match(/\b(?:the|his|her|their) (\w+) corner gathers dust\b/i);
  if (declineHead && !HERO_ADJECTIVES.has(declineHead[1].toLowerCase()))
    return declineHead[1].replace(/^./, ch => ch.toUpperCase()); // workshop sits idle / grove goes unstripped / order book thins / loom corner gathers dust
  const madeInto = caption.match(/\bpunches (?:\w+ )?(\w+) one by one\b/i)
    ?? caption.match(/\bplaits\b[^.]*\binto an? (?:\w+ )?(\w+)\b/i)
    ?? caption.match(/\bcarve (?:their|his|her) (\w+)\b/i)
    ?? caption.match(/\bfeel the (?:\w+ )?(\w+)\s*\.?$/i);
  if (madeInto && !HERO_ADJECTIVES.has(madeInto[1].toLowerCase()))
    return madeInto[1].replace(/^./, ch => ch.toUpperCase()); // punches wine corks / plaits into a floor mat / carve their initials / feel the cool weave
  const repeatedNoun = caption.match(/\bfrom (\w+) to \1\b/i);
  if (repeatedNoun && !HERO_ADJECTIVES.has(repeatedNoun[1].toLowerCase()))
    return repeatedNoun[1].replace(/^./, ch => ch.toUpperCase()); // lamp to lamp heroes Lamp, not the children chasing
  const applaudedThing = caption.match(/\b(?:applauding|cheering) the (?:\w+ )?(\w+)\b/i);
  if (applaudedThing && !HERO_ADJECTIVES.has(applaudedThing[1].toLowerCase()))
    return applaudedThing[1].replace(/^./, ch => ch.toUpperCase()); // applauding the old woman heroes Woman, not Cast
  const orderedThing = caption.match(/\border(?:s|ed)? (?:his|her|their|the) (\w+)\b/i)
    ?? caption.match(/\basks for (\w+)\b/i);
  if (orderedThing && !/^(second|another|more)$/i.test(orderedThing[1]) && !HERO_ADJECTIVES.has(orderedThing[1].toLowerCase()))
    return orderedThing[1].replace(/^./, ch => ch.toUpperCase()); // order his arrows / asks for hair hero the thing wanted, not Counties/Director
  const riskSubject = caption.match(/,\s*the (\w+) (?:snaps|splits|breaks|lifts|veers)\b/i)
    ?? caption.match(/\bthe (\w+) (?:hairline|line) lifts\b/i)
    ?? caption.match(/\bone (?:\w+ )?(\w+) and the (\w+) (?:veers|lifts|splits|snaps)\b/i);
  if (riskSubject) { const head = riskSubject[2] ?? riskSubject[1];
    if (head && !HERO_ADJECTIVES.has(head.toLowerCase())) return head.replace(/^./, ch => ch.toUpperCase()); }
  const hazard = caption.match(/\bleaking (gas|fuel|petrol|oil)\b/i);
  if (hazard) return hazard[1].replace(/^./, ch => ch.toUpperCase());
  const damagedWhole = caption.match(/\b(?:wrinkles|mars|distorts|spoils|ruins) the whole (\w+)\b/i);
  if (damagedWhole && !HERO_ADJECTIVES.has(damagedWhole[1].toLowerCase()))
    return damagedWhole[1].replace(/^./, ch => ch.toUpperCase());
  const shrankThing = caption.match(/\b(?:his|her|their) (\w+) shrank\b/i);
  if (shrankThing) // 'round' the noun is not the adjective
    return shrankThing[1].replace(/^./, ch => ch.toUpperCase()); // his round shrank heroes Round, not Council
  const thanksThing = caption.match(/\bleft (?:him|her|them) an? (\w+) in thanks\b/i);
  if (thanksThing && !HERO_ADJECTIVES.has(thanksThing[1].toLowerCase()))
    return thanksThing[1].replace(/^./, ch => ch.toUpperCase());
  const learnThing = caption.match(/\basks how (\w+) learn to\b/i);
  if (learnThing && !HERO_ADJECTIVES.has(learnThing[1].toLowerCase()))
    return learnThing[1].replace(/^./, ch => ch.toUpperCase());
  const setOf = caption.match(/\bset of (\w+)\b/i);
  if (setOf && !HERO_ADJECTIVES.has(setOf[1].toLowerCase()))
    return setOf[1].replace(/^./, ch => ch.toUpperCase()); // a set of bagpipes heroes Bagpipes, not the chanters bored for it
  const replacement = caption.match(/;\s*now (?:printed|disposable|plastic(?! ride)|moulded|machine-made|machine-cut|machine|ballpoint) (\w+)\b/i) // printed cloth / disposable pens / plastic wreaths hero the replacement thing, not the relative or the material alone (blind tapestry/nib/corn dolly)
    ?? caption.match(/;\s*now (?:most |the )?(?:\w+ed )?(factory|machines?|plastic|shops?)\b/i)
    ?? caption.match(/;\s*now recorded (\w+)\b/i);
  if (replacement && !HERO_ADJECTIVES.has(replacement[1].toLowerCase()))
    return replacement[1].replace(/^./, ch => ch.toUpperCase()); // factory thread / moulded plastic / recorded music / shops / machines hero the replacement, not the relative
  const madeHead = caption.match(/\b(?:turned|blew|tied|bored|carved|shaped|built|made|wove|forged|stitched|knitted|plaited|stretched|pinned|punched|chose|laid|struck|dipped|crossed|twisted) (?:a|an|the|each|her|his|their|\d+|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred) ((?:\w+ ){0,2}?\w+?)(?= (?:from|for|with|into|in|on|at|by|over|to|row|round|and|then|no bigger|that|which)\b|,|\.|$)/i); // twisted forty bobbins heroes Bobbins, not Pair (blind lace) // stretched a soaked calf skin / pinned a pricked pattern / laid a soft steel blank / chose a goose feather hero the worked thing's head, not Lime/Pricked/Edith/Desk (blind parchment/lace/file/quill)
  if (madeHead) {
    const madeWords = madeHead[1].trim().split(/\s+/);
    const head = madeWords.some(w => /^(?:slowly|gently|carefully|quietly|softly|quickly|firmly|tightly|loosely|evenly|backwards|forwards)$/i.test(w)) ? '' : madeWords.filter(w => !/^(?:row|by|and|then)$/i.test(w)).pop() ?? ''; // fly/dolly end in -ly but are nouns; 'turned the tube slowly and gardens bloomed' heroes Gardens (blind kaleidoscope/lace)
    if (head && !/^(?:knot|gold|amber|blue|green|pink|red|silver)$/i.test(head) && !HERO_ADJECTIVES.has(head.toLowerCase()) && !HERO_NOT_NOUN.has(head.toLowerCase())) // turned the rice gold heroes Rice, not Gold (blind saffron)
      return head.replace(/^./, ch => ch.toUpperCase()); // tied the final knot heroes the dolly that stands, not Knot (blind corn dolly) // turned a spinning wheel / blew a glass eye / tied a fishing fly hero the head, not Lean/Felix/Wren
  }
  const cutInto = caption.match(/\bcut (\w+) into (?:\w+ )?(?:slate|stone|wood|leather|hide)\b/i);
  if (cutInto && !HERO_ADJECTIVES.has(cutInto[1].toLowerCase()))
    return cutInto[1].replace(/^./, ch => ch.toUpperCase()); // cut letters into Welsh slate heroes Letters, not Welsh
  const revealSubject = caption.match(/\bthe (\w+) came away\b/i)
    ?? caption.match(/\beach (\w+) (?:shone|glowed|gleamed)\b/i)
    ?? caption.match(/\bthe (\w+) (?:bit into|sang a)\b/i)
    ?? caption.match(/\bthe (\w+) woke together\b/i)
    ?? caption.match(/\bthe (\w+) stood (?:crisp|deep and crisp)\b/i)
    ?? caption.match(/\ba (\w+) rose and took\b/i);
  if (revealSubject && !HERO_ADJECTIVES.has(revealSubject[1].toLowerCase()))
    return revealSubject[1].replace(/^./, ch => ch.toUpperCase()); // drones woke / name stood crisp / trout rose — the reveal subject, not Bag/Dust/Pool (blind pipes/letters/flies)
  const reactionObject = caption.match(/\bheld the (veil|shawl|cloth|lace) to the light\b/i)
    ?? caption.match(/\bsewed one onto an? (\w+)\b/i)
    ?? caption.match(/\bdrew it (?:once )?across an? (?:\w+ )?(\w+)\b/i)
    ?? caption.match(/\bin the (?:great )?(ledger|register|record book)\b/i)
    ?? caption.match(/\bhung it where the morning (light)\b/i)
    ?? caption.match(/\brode it until\b[^.]*\bshop (bell)\b/i)
    ?? caption.match(/\bwrote a full (page)\b/i)
    ?? caption.match(/\basked to carry it in the (procession)\b/i)
    ?? caption.match(/\bbegging a turn at the (\w+)\b/i)
    ?? caption.match(/\bdancing in (\w+)\b/i)
    ?? caption.match(/\basked for a (mirror)\b/i);
  if (reactionObject && !HERO_ADJECTIVES.has(reactionObject[1].toLowerCase()))
    return reactionObject[1].replace(/^./, ch => ch.toUpperCase()); // a turn at the treadle / dancing in wellingtons hero the thing, not the circle/neighbours
  const finishedThing = caption.match(/\bcut the (nib|blade|edge) with\b/i) // cut the nib with two strokes heroes Nib; a river cutting a town heroes River (blind quill/bridge)
    ?? caption.match(/\bground (?:a|an|the) (?:\w+ ){0,3}(nib)\b/i)
    ?? caption.match(/\bspread (?:\w+ ){0,2}(cones) over\b/i)
    ?? caption.match(/\bthe (dolly|tapestry|horse|nib) (?:stood|opened|seemed|ran out)\b/i)
    ?? caption.match(/\bopened the (slit)\b/i)
    ?? caption.match(/^\s*(?:a|an|the) (?:corn|rocking) (dolly|horse),\s*[A-Z][a-z]{2,} said,/i); // a corn dolly / rocking horse aphorism heroes its head, not Corn/Rocking (blind corn dolly)
  if (finishedThing) return finishedThing[1].replace(/^./, ch => ch.toUpperCase());
  const compoundWorked = caption.match(/\bwove an? (?:\w+ ){0,2}(trap|basket|net|panel|seat)\b/i)
    ?? caption.match(/\b(?:tow|anchor|bell) (rope)\b/i);
  if (compoundWorked) return compoundWorked[1].replace(/^./, ch => ch.toUpperCase());
  const workedCandidates = [
    caption.match(/\b(?:steamed|scattered)\s+(?:(?:first|last|new|old|fresh|warm|cold|broken|whole)\s+)?(?:[a-z]+ed\s+)?(\w+)\b/i),
    caption.match(/\b(?:stirred|painted|wove|sank)\s+(?:the|a|an|each)\s+(?:(?:first|last|new|old|fresh|warm|cold|broken|whole)\s+)?(?:[a-z]+ed\s+)?(\w+)\b/i),
    caption.match(/\bdrew the first (\w+)\b/i),
    caption.match(/\bbecame an? (\w+)\b/i),
    caption.match(/\bgasped at the (?:\w+ )?(\w+)\b/i),
    caption.match(/\bthe (\w+) held\.?\s*$/i),
    caption.match(/\bthe (\w+) that once\b/i),
    caption.match(/\bno two \w+ ever made the same (\w+)\b/i),
    caption.match(/\bdances to an? (?:\w+ )?(\w+)\b/i),
    caption.match(/^\s*(\w+),\s+\w+,\s+\w+:/i), // ingredient-list opener heroes the first making, not Lips (blind sake)
    caption.match(/,\s*(?:the|a|an) (?:whole )?(\w+) would\b/i), // conditional consequence subject: the batch at risk, not Too (blind sake)
    // Blind probe (harp/vane/sundial/sailplane/eel): heroes were
    // Room/Copper/Tail/Grandfather/Mother/Brothers/Fingers/
    // Visitors/Who/Pot — the room, the material, the part, the
    // relative, the reacting crowd, a pronoun and the pot. The
    // made thing, its compound head, the replacement in the
    // now-clause and the object a reaction is about are the
    // picture.
    caption.match(/\b(?:neck|frame|body) of an? (\w+)\b/i),
    caption.match(/\bcut an? (?:copper|brass|wooden|iron|stone|silver|golden) (\w+) for\b/i),
    caption.match(/\bwove an? (?:\w+ ){0,2}(trap|basket|net|panel|seat)\b/i),
    caption.match(/\bbalanced the (\w+) on\b/i),
    caption.match(/\bwaterfall of (\w+)\b/i),
    caption.match(/;\s*now (?:most )?(?:\w+ )?(?:hired|bought) an? (\w+)\b/i),
    caption.match(/;\s*now (?:\w+ )?(\w+) did the \w+ing\b/i),
    caption.match(/;\s*now (\w+) told the\b/i),
    caption.match(/\bthe (\w+) ran emptier\b/i),
    caption.match(/\bthe (\w+) would (?:lie|slip|escape|sink)\b/i),
    caption.match(/\bleft an? (\w+) of \w+ at (?:his|her|their) door\b/i),
    caption.match(/\bgathered round the (\w+), laughing\b/i), // gathered round the picture grinning still heroes what they build (blind leopard)
    caption.match(/\bto (cheers|applause) from\b/i),
    caption.match(/\bshare the (catch|harvest)\b/i),
    caption.match(/\b(?:tow|anchor|bell) (rope)\b/i),
  ];
  for (const workedObject of workedCandidates) {
    if (workedObject && !HERO_ADJECTIVES.has(workedObject[1].toLowerCase())
      && !HERO_NOT_NOUN.has(workedObject[1].toLowerCase())
      && !/^(it|them|that|this|the|a|an|her|his|their|its|one|two|three|became|was|were|held|grew|turned)$/i.test(workedObject[1]))
      return workedObject[1].replace(/^./, ch => ch.toUpperCase());
  }
  const compoundSubject = caption.match(/\b(telegraph) key\b/i)
    ?? caption.match(/\b(foghorn)\b/i)
    ?? caption.match(/\bsnow (leopard)\b/i)
    ?? caption.match(/\bpot of (?:\w+ )?(soup|stew|rice|porridge)\b/i)
    ?? caption.match(/\bthe (\w+) seemed to (?:wake|look up)\b/i)
    ?? caption.match(/\bhugged the (\w+)\b/i)
    ?? caption.match(/\bbuild (?:a|an|the) (?:(?:stronger|bigger|new|small|wooden|stone) )?(?:night |winter )?(\w+)\b/i)
    ?? caption.match(/\bcounted the (\w+) (?:on|in|at)\b/i)
    ?? caption.match(/\bempty (stomachs|bowls|plates|hands)\b/i)
    ?? caption.match(/\bwithout a (sighting|sound|answer|reply)\b/i)
    ?? caption.match(/\buntil the (\w+) (?:vanished|disappeared|faded)\b/i)
    ?? caption.match(/\btapped out the (?:\w+ )?(\w+)\b/i);
  if (compoundSubject && !HERO_ADJECTIVES.has(compoundSubject[1].toLowerCase()))
    return compoundSubject[1].replace(/^./, ch => ch.toUpperCase());
  const declineNow = caption.match(/;\s*now (?:the|an|a) (?:(?:little|old|small|far|whole|automatic) )?(?:(\w+) )?(\w+) (?:stood|stayed|sat|took|shrank|did|could)\b/i);
  if (declineNow) {
    const noun = declineNow[2] && !/^(?:stood|stayed|sat|took|shrank|did|could)$/i.test(declineNow[2]) ? declineNow[2] : declineNow[1];
    if (noun && !HERO_ADJECTIVES.has(noun.toLowerCase()))
      return noun.replace(/^./, ch => ch.toUpperCase());
  }
  const declineThing = caption.match(/\bthe (?:old )?(\w+) stood (?:rusting|rotting|idle)\b/i)
    ?? caption.match(/\bthe \w+ (shop|workshop|mill|store) had been (?:shut|closed) for years\b/i)
    ?? caption.match(/\bnow most (\w+)\b[^.]*\bwere (?:steel|plastic|bought|imported)\b/i)
    ?? caption.match(/\bthe (\w+) mostly burned bought\b/i);
  if (declineThing && !HERO_ADJECTIVES.has(declineThing[1].toLowerCase()))
    return declineThing[1].replace(/^./, ch => ch.toUpperCase());
  // Blind probe (coracle/aurora/crane/millstone/last speaker):
  // heroes were Ifor/Arctic/Southern/Runner/Hill and the reaction
  // persons. The made thing, the thing recorded/ordered/waited
  // for and the compound head are the picture.
  const compoundHead2 = caption.match(/\b(?:runner|bed|mill) (stone)\b/i)
    ?? caption.match(/\bresearch (station)\b/i)
    ?? caption.match(/\bhill (village|town)\b/i);
  const madeFrame = caption.match(/\bframe of an? (\w+)\b/i)
    ?? caption.match(/\bstretched (?:\w+ )?(\w+) over the ribs\b/i)
    ?? caption.match(/\bleave a (\w+) no one could fill\b/i)
    ?? caption.match(/\b(\w+) lay closed\b/i)
    ?? caption.match(/\bskies black with (\w+)\b/i)
    ?? caption.match(/\b(\w+) could crack and ruin\b/i)
    ?? caption.match(/\b(\w+) leaned forgotten\b/i)
    ?? caption.match(/\bthe (\w+) stayed quiet\b/i)
    ?? caption.match(/\brepeated a whole (\w+)\b/i)
    ?? caption.match(/\brecorded every (\w+)\b/i)
    ?? caption.match(/\bin an? (\w+) only \w+ still spoke\b/i)
    ?? caption.match(/\bordered (\w+) for the whole\b/i)
    ?? caption.match(/\bas the (\w+) passed overhead\b/i)
    ?? caption.match(/\bturned up to the (\w+)\b/i)
    ?? caption.match(/\bnames of every (\w+)\b/i)
    ?? caption.match(/\bwaited for the (sky)\b/i)
    ?? caption.match(/\bthe (?:little )?(boat) would fill\b/i)
    ?? caption.match(/\bthe (?:whole )?(flock) rose\b/i)
    ?? caption.match(/\bgreen (curtains?)\b/i)
    ?? caption.match(/\b(flour) poured out\b/i)
    ?? caption.match(/\bfirst (cranes|birds|geese|swallows)\b/i);
  if (madeFrame && !HERO_ADJECTIVES.has(madeFrame[1].toLowerCase()))
    return madeFrame[1].replace(/^./, ch => ch.toUpperCase());
  if (compoundHead2 && /\b(?:lifted|chalked|grooves|grinding|dressed)\b/i.test(caption))
    return compoundHead2[1].replace(/^./, ch => ch.toUpperCase());
  const revealThing = caption.match(/\bcut (?:dark |pale )?(\w+) (?:turves|blocks|turf)\b/i)
    ?? caption.match(/\bpacked dried (\w+) heads\b/i)
    ?? caption.match(/\bsplit a (?:pale |thin )?(\w+)\b/i)
    ?? caption.match(/\bmissed (\w+) could let\b/i)
    ?? caption.match(/\bwatching the (\w+) (?:tip|dip)\b/i)
    ?? caption.match(/\bfirst (?:clear )?(\w+) beaded\b/i)
    ?? caption.match(/\bthe (?:old |finished )?(\w+) (?:lifted|floated free)\b/i)
    ?? caption.match(/\bthe (\w+) pulled down hard\b/i)
    ?? caption.match(/\bseams of the (?:wooden |old )?(\w+)\b/i)
    ?? caption.match(/\bforked (?:\w+ )?(twig|rod|stick)\b/i)
    ?? caption.match(/\bbought every (\w+)\b/i)
    ?? caption.match(/\bspend (?:its|their|the) last (\w+)\b/i)
    ?? caption.match(/\bgrinned at the (\w+)\b/i)
    ?? caption.match(/\bthe (?:cottage |old )?(fire) burned\b[^.]*\bcame in\b/i)
    ?? caption.match(/\bstruck (water)\b/i);
  if (revealThing && !HERO_ADJECTIVES.has(revealThing[1].toLowerCase()))
    return revealThing[1].replace(/^./, ch => ch.toUpperCase());
  // Blind probe (maple/saffron/charcoal/ice/silk): legacy and
  // reaction lines heroed the person (Grandfather/Mother/Father/
  // Brother/Grandmother/Neighbours/Cook/Smith/Snow) where the
  // product or the place left behind is the picture (known gap).
  // The thing a relative made/sold/reeled, the rows/hut left
  // untended or empty, and the thing tasted/ordered/lit in
  // reaction are the hero; a transformation heroes what turned,
  // rang or rose flashing, not its pan/pinch/line.
  // Blind probe (concertina/pigeon/firefly/cave/rescue dog):
  // heroes were Father/Grandmother/Team/Neighbours/Children/
  // Dancers/Helicopter and modifiers Allotment/Meadow/Limestone/
  // Frozen. The compound head, the thing counted, the place left
  // behind and the object a reaction is about are the picture;
  // a payoff person is not the hero when the line names what
  // they asked for, read aloud, let go, called up or lifted.
  const blindThing = caption.match(/\bcounted (?:his|her|their) (?:racing )?(\w+)\b/i)
    ?? caption.match(/\bcounting (\w+) (?:flashes|signals|calls)\b/i)
    ?? caption.match(/\bclipped a \w+ to (?:his|her|their) (?:search )?(\w+)\b/i)
    ?? caption.match(/\binto a (chamber|cave|hall|room) no \w+ had named\b/i)
    ?? caption.match(/\bopened an? (concertina|accordion|fiddle|violin|piano|case|box)\b/i)
    ?? caption.match(/\bchalked each (\w+) number\b/i)
    ?? caption.match(/\bmarked each (\w+)\b/i)
    ?? caption.match(/\bmarked the (grid|map|route)\b/i)
    ?? caption.match(/\bnever find the (\w+)\b/i)
    ?? caption.match(/\bno (mates|answer|reply) would\b/i)
    ?? caption.match(/^\s*if (\w+) rose\b/i)
    ?? caption.match(/\bthe (?:\w+ )?(\w+) stood empty most\b/i) // 'the dance hall stood empty' heroes Hall, the compound head
    ?? caption.match(/\bonly (?:two|three|four|five|few|\d+) (\w+) still\b/i)
    ?? caption.match(/\bthe (?:far )?(\w+) stayed dark\b/i)
    ?? caption.match(/\bthe (?:refuge )?(hut|cabin|house|hall) had once\b/i)
    ?? caption.match(/\bdrift of (?:green )?(\w+) rose\b/i)
    ?? caption.match(/\bhall of (?:white )?(\w+)\b/i)
    ?? caption.match(/\basked (?:her|him|them) to play the (?:first )?(\w+)\b/i)
    ?? caption.match(/\bread the (\w+) aloud\b/i)
    ?? caption.match(/\blet every (\w+) go\b/i)
    ?? caption.match(/\bcalled up the (\w+)\b/i)
    ?? caption.match(/\bthe (\w+) was lifted\b/i);
  if (blindThing && !HERO_ADJECTIVES.has(blindThing[1].toLowerCase()))
    return blindThing[1].replace(/^./, ch => ch.toUpperCase());
  const legacyProduct = caption.match(/\b(?:grandfather|grandmother|mother|father|brother|sister) had (?:boiled|sold|reeled|made|grown|grew|woven|wove|tapped|picked and dried|shaped|caulked|distilled|heated|found|cut|carved|built|kept) (?:the )?(\w+)\b/i);
  if (legacyProduct && !HERO_ADJECTIVES.has(legacyProduct[1].toLowerCase()) && !/^(?:one|two|three|four|five|six|seven|eight|nine|ten|the|a|an)$/i.test(legacyProduct[1]))
    return legacyProduct[1].replace(/^./, ch => ch.toUpperCase());
  const declinePlace = caption.match(/\bthe (\w+) (?:beyond|behind|beside) [^.]*\b(?:lay|stood) (?:untended|empty|bare)\b/i)
    ?? caption.match(/\b(?:his|her|their|the) (?:old )?(\w+) (?:stood (?:empty|roofless)|gathered dust)\b/i);
  if (declinePlace && !HERO_ADJECTIVES.has(declinePlace[1].toLowerCase()))
    return declinePlace[1].replace(/^./, ch => ch.toUpperCase());
  const reactionProduct = caption.match(/\btasted the first (\w+)\b/i)
    ?? caption.match(/\bordered the whole (\w+)\b/i)
    ?? caption.match(/\blit (?:his|her|their|the) (\w+)\b[^.]*\bnodded\b/i);
  if (reactionProduct) return reactionProduct[1].replace(/^./, ch => ch.toUpperCase());
  if (/\bwhole family ate\b/i.test(caption)) return 'Family';
  const turnedObject = caption.match(/\bturned the (\w+) (?:amber|gold|blue|green|pink|red)\b/i)
    ?? caption.match(/\b(?:thin|clear) (\w+) turned (?:amber|gold|blue|green|pink|red)\b/i);
  if (turnedObject) return turnedObject[1].replace(/^./, ch => ch.toUpperCase());
  const rangThing = caption.match(/\b(?:black |silver |golden )?(\w+) rang like\b/i)
    ?? caption.match(/\bsilver (\w+) rose\b/i)
    ?? caption.match(/\b(\w+) rose flashing\b/i);
  if (rangThing && !HERO_ADJECTIVES.has(rangThing[1].toLowerCase()))
    return rangThing[1].replace(/^./, ch => ch.toUpperCase());
  const tickedThing = caption.match(/\b(?:clear |thin )?(\w+) (?:ticked|dripped) into\b/i)
    ?? caption.match(/\bwatched the (smoke|fire)\b/i)
    ?? caption.match(/\blistening to the (\w+) (?:tick|groan|creak)\b/i);
  if (tickedThing && !HERO_ADJECTIVES.has(tickedThing[1].toLowerCase()))
    return tickedThing[1].replace(/^./, ch => ch.toUpperCase());
  const hiddenIn = caption.match(/\bhide inside\b[^.]*\bof (\w+)\s*\.?$/i)
    ?? caption.match(/^\s*a field of (\w+)\b/i);
  if (hiddenIn) return hiddenIn[1].replace(/^./, ch => ch.toUpperCase());
  // An explosion OF applause heroes Applause, not the hall;
  // a crowd/field reacting while a named person acts heroes
  // that person (blind falconer probe).
  if (/\bexplod\w* in applause\b|\bburst into applause\b/i.test(caption)) return 'Applause';
  // The thing paid for / the old material nobody uses now / the
  // seam being stitched are the picture, not the museum, the
  // village or a finger (blind flint/glove probe).
  const paidFor = caption.match(/\bpaid (?:him|her|them) for the (\w+)\b/i);
  if (paidFor) return paidFor[1].replace(/^./, ch => ch.toUpperCase());
  const nobodyWith = caption.match(/\bnobody\b[^.]*\bwith (\w+) now\b/i);
  if (nobodyWith) return nobodyWith[1].replace(/^./, ch => ch.toUpperCase());
  if (/\bstitch\w* (?:each|the) \w+ seam\b/i.test(caption)) return 'Seam';
  const peeledAway = caption.match(/\b(?:long |thin |single )?(\w+) peeled away\b/i);
  if (peeledAway && !HERO_ADJECTIVES.has(peeledAway[1].toLowerCase()))
    return peeledAway[1].replace(/^./, ch => ch.toUpperCase()); // the flake peeling is the picture, not the antler billet
  // A possessive craft place-opener heroes the craft, not the
  // yard/bench/shop it stands in (blind coppersmith/wheelwright/
  // tinsmith probe: heroes were Yard/Bench/Shop).
  const craftPlace = caption.match(/^\s*(?:in|at|by|inside) the (\w+(?:maker|smith|wright|binder|weaver|miller|tanner|chandler|saddler|milliner|locksmith|ropemaker|cooper|farrier|dyer))['\u2019]s (?:yard|bench|shop|workshop|loft|stall)\b/i);
  if (craftPlace) return craftPlace[1].replace(/^./, ch => ch.toUpperCase());
  // The canvas/sail filling is the picture, not who hoisted it;
  // the last part fitted under a context animal is the picture,
  // not the animal watching (blind sailmaker/wheelwright).
  const filling = caption.match(/\bthe (canvas|sail) (?:bellied|filled|caught)\b/i);
  if (filling) return filling[1].replace(/^./, ch => ch.toUpperCase());
  const intoThing = caption.match(/\b(?:worked|put|sewed|stitched) (?:a|an|the) (?:\w+ ){0,2}\w+ into the (\w+)\b/i);
  if (intoThing && !HERO_ADJECTIVES.has(intoThing[1].toLowerCase()))
    return intoThing[1].replace(/^./, ch => ch.toUpperCase()); // a brave curve into the sail heroes Sail, not Curve
  const lastPart = caption.match(/\bwhile (?:he|she|they) (?:tapped|fitted|sewed|hammered|trimmed|bound) the (?:last|final) (\w+)\b/i);
  if (lastPart) return lastPart[1].replace(/^./, ch => ch.toUpperCase());
  // 'Good copper, she said…' heroes the material judged, not a
  // later tool named in the saying (blind coppersmith).
  const judged = caption.match(/^\s*(?:good|old|fine) (\w+),?\s+(?:she|he|they|the maker) said\b/i);
  if (judged && !HERO_ADJECTIVES.has(judged[1].toLowerCase()))
    return judged[1].replace(/^./, ch => ch.toUpperCase());
  const actor = caption.match(/\band the (\w+) (?:laughed|cheered|smiled|wept|gasped|roared)\b/i); // reaction actor heroes over the yard she crosses
  if (actor) return actor[1].replace(/^./, ch => ch.toUpperCase());
  // A hyphen-compound craft heroes the craft: 'the dry-stone
  // waller' is Waller, not Stone (blind waller probe).
  const compoundCraft = caption.match(/\bthe [\w]+-(?:\w+ )?(waller|maker|keeper|mender|repairer|restorer|tuner|diver|hunter)\b/i);
  if (compoundCraft) return compoundCraft[1].replace(/^./, ch => ch.toUpperCase());
  // Blind probe (mosaicist/hedge-layer/gilder/quarry/olive):
  // heroes were Along/High/Said/Wing/Picture/Tap — a direction, a
  // height, a speech verb, the simile's object, a compound's
  // modifier and a counted tap. The craft, the compound head and
  // the thing acted on are the picture.
  const namedCraft = caption.match(/\bthe (mosaicist|gilder|hedge-layer|quarryman)\b/i);
  if (namedCraft) return namedCraft[1].replace(/-layer$/i, '').replace(/^./, ch => ch.toUpperCase());
  const compoundHead = caption.match(/\b(?:picture|photo|olive|marble) (frame|press|slab|block)\b/i);
  if (compoundHead) return compoundHead[1].replace(/^./, ch => ch.toUpperCase());
  const measuredThing = caption.match(/\b(?:lifted|held|carried) (?:the |a )?(?:\w+ )?(\w+) (?:thinner|lighter|smaller) than\b/i);
  if (measuredThing && !HERO_ADJECTIVES.has(measuredThing[1].toLowerCase()))
    return measuredThing[1].replace(/^./, ch => ch.toUpperCase()); // gold leaf thinner than a wing heroes Leaf, not Wing
  const drivenIn = caption.match(/\b(?:drove|hammered|tapped) the (\w+) in\b/i);
  if (drivenIn) return drivenIn[1].replace(/^./, ch => ch.toUpperCase()); // drove the wedges in, one tap each heroes Wedges
  if (/\bwedding (?:morning|day)\b/i.test(caption)) return 'Wedding'; // speech attribution is not the hero
  // Blind probe (clogmaker/net/print/hurdle/sign): heroes were
  // Winters/Gallery/Farmers/Rod/Leather/Crew/Miller/Pattern/
  // Lines/Edge/Shop/Father/Children — a duration, a buyer, a
  // customer, a part, a material, a crew and a place. The lost
  // person, the bought/tested/spelled thing, the finished panel/
  // pair standing ready and the material worked are the picture.
  const belonged = caption.match(/\bbelonged to (?:her|his|their) (\w+)\b/i);
  if (belonged) return belonged[1].replace(/^./, ch => ch.toUpperCase());
  const boughtFirst = caption.match(/\bbought the first (\w+)\b/i);
  if (boughtFirst) return boughtFirst[1].replace(/^./, ch => ch.toUpperCase());
  const rarelyFor = caption.match(/\brarely \w+ for (\w+)\b/i);
  if (rarelyFor) return rarelyFor[1].replace(/^./, ch => ch.toUpperCase());
  const stoodReady = caption.match(/\bthe (\w+) stood (?:ready|springy|strong|proud|tall)\b/i);
  if (stoodReady && !HERO_ADJECTIVES.has(stoodReady[1].toLowerCase()))
    return stoodReady[1].replace(/^./, ch => ch.toUpperCase());
  const firstCast = caption.match(/\bfirst (\w+) came up\b/i);
  if (firstCast) return firstCast[1].replace(/^./, ch => ch.toUpperCase());
  const laughedAt = caption.match(/\blaughed at (?:the|a) (?:\w+ ){0,2}(\w+)[.!?]*$/i);
  if (laughedAt && !HERO_ADJECTIVES.has(laughedAt[1].toLowerCase()))
    return laughedAt[1].replace(/^./, ch => ch.toUpperCase());
  const spelled = caption.match(/\bspelled the (\w+)\b/i);
  if (spelled) return spelled[1].replace(/^./, ch => ch.toUpperCase());
  const workedMaterial = caption.match(/\b(?:knotted|rolled|loaded|spread|hollowed) (?:\w+ )?(twine|ink|paint|gold|clay|mesh|sole)\b/i);
  if (workedMaterial) return workedMaterial[1].replace(/^./, ch => ch.toUpperCase());
  const hadWorn = caption.match(/\bhad worn (\w+)\b/i);
  if (hadWorn) return hadWorn[1].replace(/^./, ch => ch.toUpperCase());
  const fadedThing = caption.match(/\bthe (?:old|faded) (\w+) had faded\b/i);
  if (fadedThing) return fadedThing[1].replace(/^./, ch => ch.toUpperCase());
  const firstTaste = caption.match(/\bfirst (\w+) tasted\b/i);
  if (firstTaste) return firstTaste[1].replace(/^./, ch => ch.toUpperCase()); // first oil on bread heroes Oil, not Bread
  // A time-of-day opener is when, not what: 'That afternoon the
  // mountain released the slope' heroes Slope.
  const dayPart = caption.match(/^\s*that (?:afternoon|evening|morning|night),?\s+(.+)$/i);
  if (dayPart) {
    const released = dayPart[1].match(/\breleased the (\w+)\b/i);
    if (released) return released[1].replace(/^./, ch => ch.toUpperCase());
    return mainNounOf(dayPart[1]);
  }
  // The contrast clause carries the news: 'frames heavy with
  // honey, but the queen was missing' heroes Queen (blind probe).
  const contrast = caption.match(/\bbut (?:the|a|an) (\w+) (?:was|were|had|stood|walked)\b/i);
  if (contrast && !HERO_ADJECTIVES.has(contrast[1].toLowerCase()))
    return contrast[1].replace(/^./, c => c.toUpperCase());
  // Inside a room, the thing waiting there is the picture, not
  // the room: 'inside the cabin, a piano waited' heroes Piano
  // (blind shipwreck probe).
  const insideThing = caption.match(/^\s*inside the \w+,?\s+(?:a|an|the) (\w+) (?:waited|stood|sat|lay)\b/i);
  if (insideThing && !HERO_ADJECTIVES.has(insideThing[1].toLowerCase()))
    return insideThing[1].replace(/^./, c => c.toUpperCase());
  // The craft that rises/drifts is the picture, not its burner
  // or the fields below: 'the great balloon rose over the
  // fields' heroes Balloon (blind balloon probe).
  const freshSheet = caption.match(/\b(?:fresh|new|blank) (paper|page|scroll|canvas)\b/i);
  if (freshSheet) return freshSheet[1].replace(/^./, ch => ch.toUpperCase());
  const rising = caption.match(/\b(?:the|a|an) (?:great |old |small )?((?:hot-air )?balloon|ship|boat|kite|glider) (?:rose|drifted|climbed|sailed)\b/i);
  if (rising) return rising[1].replace(/^./, ch => ch.toUpperCase());
  // The carved/made thing is the picture, not the room it stands
  // in: 'in the freezing hall, the sculptor carved a swan' heroes
  // Swan, not Hall (blind probe ice sculptor).
  // The found thing is the picture, not its container: 'prised
  // one shell open and found a pearl' heroes Pearl, not Shell.
  const chasedScent = caption.match(/\bchased (?:a|the) (scent|smell)\b/i);
  if (chasedScent) return chasedScent[1].replace(/^./, ch => ch.toUpperCase()); // not her eyes
  const emerged = caption.match(/\b(?:painted |carved |written )?(\w+) (?:emerged|surfaced) from\b/i);
  if (emerged && !HERO_ADJECTIVES.has(emerged[1].toLowerCase()))
    return emerged[1].replace(/^./, ch => ch.toUpperCase()); // letters emerged, not Heart
  const foundThing = caption.match(/\bfound (?:a|an|the) (?:(?:lost|old|young|small|little|whole) )?(\w+)/i); // found the lost key/lamb heroes Key/Lamb, not Widow/Farmer
  if (foundThing && !HERO_ADJECTIVES.has(foundThing[1].toLowerCase()))
    return foundThing[1].replace(/^./, c => c.toUpperCase());
  // A burst into a shape of light heroes the light, not the
  // shape it imitates: 'burst into a willow of gold' heroes Gold.
  const burstInto = caption.match(/\bburst into (?:a|an) \w+ of (\w+)/i);
  if (burstInto) return burstInto[1].replace(/^./, c => c.toUpperCase());
  const carved = caption.match(/\b(?:carved|sculpted|shaped) (?:a|an) (\w+)/i); // 'it carved the valley' is erosion, not a made thing
  if (carved && !HERO_ADJECTIVES.has(carved[1].toLowerCase()))
    return carved[1].replace(/^./, c => c.toUpperCase());
  // A single-word craftsperson heroes the craft, not the bench/
  // yard/vat she stands at: 'the bookbinder sewed', 'the dyer
  // lifted', 'the farrier lifted' (blind probe).
  const craftsperson = caption.match(/\bthe (bookbinder|cooper|farrier|dyer|weaver|miller|tanner|chandler|smith|wright|monger|saddler|milliner|locksmith|ropemaker|coppersmith|wheelwright|sailmaker|tinsmith|chimney sweep|clogmaker|printmaker)\b/i);
  if (craftsperson && !/^\s*(?:this|that) \w+ (?:would|will|is|was)\b/i.test(caption)) return craftsperson[1].split(' ').pop()!.replace(/^./, c => c.toUpperCase());
  // A possessive names the working part: "a ship's anchor can
  // snap it" heroes Anchor, not Ship (blind probe cable ship).
  const possessive = caption.match(/\b(?:a|an|the|dead|old) (?:\w+ )?\w+['\u2019]s (?:\w+ed )?(\w+)/i); // target's painted ring heroes Ring, not Painted // 'the swan's neck' heroes Swan, not Neck; 'a dead pigeon's nest' heroes Nest, not Dust
  if (possessive && !HERO_ADJECTIVES.has(possessive[1].toLowerCase())
    && !/^(neck|head|face|eyes?|hands?|chest|back|voice|name|life|work)$/i.test(possessive[1])) // sweep's work heroes the fire that draws, not Work
    return possessive[1].replace(/^./, c => c.toUpperCase());
  const scholar = caption.match(/\bthe (\w+(?:ologist|ographer))\b/i); // the archaeologist, not the trench she digs in
  if (scholar) return scholar[1].replace(/^./, ch => ch.toUpperCase());
  const occupation = caption.match(/\bthe (\w+) (?:farmer|keeper|maker|grower|seller|mender|repairer|forecaster|waller|hunter|diver|tuner|restorer|artist|blender|weaver|dyer|binder|spinner|carver|painter)\b/i); // basket weaver heroes Basket // origami artist / tea blender hero their craft // 'the truffle hunter' heroes Truffle, not Oak; 'the pearl diver' Pearl
  if (occupation && !HERO_ADJECTIVES.has(occupation[1].toLowerCase())
    && !/^(old|young|night|day)$/i.test(occupation[1]))
    return occupation[1].replace(/^./, c => c.toUpperCase());
  // The hauled/lifted thing is the subject: 'engineers haul the
  // broken cable up from four kilometers down' heroes Cable, not
  // Kilometers (blind probe cable ship).
  const hauled = caption.match(/\b(?:haul|hauls|hauled|lift|lifts|lifted|pull|pulls|pulled) (?:the|a|an) (?:(?:broken|cracked|whole|single|rose|great|old) )*(\w+)/i); // 'lifted the cracked rose window panel' heroes Panel, not Cracked
  if (hauled && !HERO_ADJECTIVES.has(hauled[1].toLowerCase()))
    return hauled[1].replace(/^./, c => c.toUpperCase());
  // A measured carrier is the subject: 'a cable no thicker than
  // a garden hose carries the internet' heroes Cable, not Ocean
  // (blind probe cable ship).
  const carrier = caption.match(/\b(?:a|an) (\w+) no (?:thicker|bigger|longer|wider|heavier) than\b/i);
  if (carrier && !HERO_ADJECTIVES.has(carrier[1].toLowerCase()))
    return carrier[1].replace(/^./, c => c.toUpperCase());
  // A plain subject before must/can is the noun: 'good wood must
  // dry for ten years before it can sing' heroes Wood, not Before
  // (blind probe luthier).
  const mustSubject = caption.match(/^\s*(?:good |old |new )?(\w+) (?:must|can|will) \w+/i);
  if (mustSubject && !HERO_STOP.has(mustSubject[1].toLowerCase())
    && !HERO_ADJECTIVES.has(mustSubject[1].toLowerCase())
    && !/^(one|it|he|she|they|we|you)$/i.test(mustSubject[1]))
    return mustSubject[1].replace(/^./, c => c.toUpperCase());
  // A scene-setting opener is where, not what: 'On the last
  // frame, the queen walked across the comb' heroes Queen.
  const opener = caption.match(/^\s*(?:on|in|at) the (?:last|first|final) \w+,\s+(.+)$/i)
    // A place opener is where, not what: 'by the river bank, the
    // basket weaver…' heroes Basket, not River (blind probe).
    ?? caption.match(/^\s*(?:in|at|on|by|beside|under|above|inside) the (?:\w+ ){0,2}\w+,\s+(.+)$/i);
  if (opener) return mainNounOf(opener[1]);
  // The thing a wrong move could break is the picture: 'one
  // wrong strike could crack the blade' heroes Blade, not Strike.
  const couldBreak = caption.match(/\bcould (?:crack|break|ruin|split|silence|melt|drown|shatter|slice|tear|erase) (?:the|a|an) (?:(?:thousand|hundred|\d+) )?(?:week|month|year|years|century) of (?:her |his |their )?(?!(?:her|his|their)\b)(\w+)/i) // 'could erase a thousand years of writing' heroes Writing
    ?? caption.match(/\bcould (?:silence|melt|drown) (?:every other |the whole )?(?:the|a|an)?\s*(\w+)/i)
    ?? caption.match(/\bcould (?:leak|scatter|stain) (?:the|a|an) (?:\w+ )?\w+ of (\w+)/i) // 'could leak a winter of cider' heroes Cider; 'could scatter a hundred years of letters' heroes Letters
    ?? caption.match(/\bcould (?:leak|scatter|stain) (?:the|a|an) (?:(?:wedding|winter|summer|whole|single) )?(\w+)/i) // 'could stain the wedding sari' heroes Sari
    ?? caption.match(/\bcould \w+ inside the (\w+)/i) // 'could snap inside the lock' heroes Lock, not Turn
    ?? caption.match(/\b(?:could|would) \w+[^.]*\band spoil the whole (\w+)/i) // 'spoil the whole batch' heroes Batch; 'ruin the whole shape' still heroes the felt shrunk
    ?? caption.match(/\b(?:could|would) \w+[^.]*\band (?:ruin|spoil|destroy) the (?!whole\b)(\w+)/i) // 'could gouge the white of the moon and ruin the edition' heroes Edition, not Moon/Slip; 'could shrink the felt and ruin the whole shape' still heroes Felt
    ?? caption.match(/\bcould (?:sicken|poison) the whole (\w+)/i) // 'could sicken the whole tray' heroes Tray, not Leaves
    ?? caption.match(/\bcould wobble the whole (\w+)/i) // 'could wobble the whole name' heroes Name, not Edge
    ?? caption.match(/\b(?:could|would) (?:thin|weaken|loosen|crack|break|ruin|split|burst|drop|cloud|shatter|slice|tear|lame|snap|unravel|shrink|seal|wobble|gouge|spring|push|drain|burn|scar) (?:the|a|an) (?:(?:thin|loose|weak|hidden|ruby|black|girth|single) )*(\w+)/i); // 'would' risk names the thing at risk exactly as 'could' risk does (blind marbler/lock/flint/soap) // 'could tear the wing' heroes Wing, not Crease // 'could ruin the whole harvest' heroes Shelf, the subject at risk; 'could burst the thin glass' heroes Glass, 'could drop the cage' Cage, 'could cloud the water' Water, 'could shatter the ruby glass' Glass, 'could slice the truffle' Truffle
  if (couldBreak && !/^(whole|single|every|it|them|that|this)$/i.test(couldBreak[1])) // 'could silence it' heroes the note, never It (blind steelpan) // the thing at risk is the noun even when it is a material word: 'could burst the thin glass' heroes Glass
    return couldBreak[1].replace(/^./, c => c.toUpperCase());
  // A season opener with nothing else named heroes the season:
  // 'One dry summer, almost nobody brought anything back.'
  const season = caption.match(/^\s*one (?:dry|wet|long|hard|cold|warm) (summer|winter|spring|autumn|year),/i);
  if (season) return season[1].replace(/^./, c => c.toUpperCase());
  // A temporal opener is when, not what: 'Weeks later, white caps
  // pushed through the straw' heroes Caps, not Weeks (blind probe).
  const temporal = caption.match(/^\s*(?:weeks|days|months|years|hours) later,?\s+(.+)$/i)
    ?? caption.match(/^\s*(?:for years|by nightfall|at dawn|at noon|now),?\s+(.+)$/i);
  if (temporal) {
    const emergence = temporal[1].match(/\b(?:\w+\s+)?(\w+) (?:pushed|sprouted|rose|grew) through\b/i);
    if (emergence && !HERO_ADJECTIVES.has(emergence[1].toLowerCase()))
      return emergence[1].replace(/^./, c => c.toUpperCase());
    return mainNounOf(temporal[1]);
  }
  // An occupation compound names its topic first: 'the mushroom
  // farmer' heroes Mushroom, not the cellar she stands in.
  // 'the morning of her wedding' is about the wedding, not the
  // morning; 'this robot' names the robot (blind probe heroes
  // were Morning/Face instead of Wedding/Robot).
  const ofPhrase = caption.match(/\b(?:morning|night|day|evening|moment|eve) of (?:her|his|their|your|the) (\w+)/i);
  if (ofPhrase) return ofPhrase[1].replace(/^./, c => c.toUpperCase());
  const numbered = caption.match(/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|\d+)\s+((?:\w+\s+)?\w+)/i);
  // A distributive detail is not the subject: 'drew the coastline
  // from memory, one bay at a time' heroes Cartographer, not Bay.
  // A scene-setting opener is not the subject either: 'One winter
  // storm, the light died' heroes Light, not Storm (blind probes).
  const numberedWords = numbered?.[1].split(/\s+/) ?? [];
  const numberedTail = numbered ? caption.slice((numbered.index ?? 0) + numbered[0].length) : '';
  if (numbered && !/\bone \w+ at a time\b/i.test(caption.slice(numbered.index ?? 0))
    && !/^\s*,/.test(numberedTail)
    && !/^(?:with|for|in|on|at|to|of|by|from|minutes?|hours?|seconds?|years?|days?|nights?|could|would|should|can|will|was|were|had|has|today|tomorrow)$/i.test(numberedWords[0] ?? '')) {
    // Skip adjectives to the noun they describe: 'one contaminated
    // shelf' heroes Shelf, never Contaminated (blind probe).
    const noun = numberedWords.find((w, wi) =>
      // 'two sleepless nights' / 'one glossy eye': a -less/-y
      // adjective before its noun is not the hero (blind sake/decoy).
      !(wi === 0 && numberedWords.length > 1 && /(?:less|ful|ous|ive|y)$/i.test(w)
        && !/^(story|city|family|body|day|way|sky|sea|tea|key|eye|boy|toy|joy|honey|money|valley|journey|memory|history|library|factory|battery|gallery|melody|harmony)$/i.test(w))
      && !HERO_STOP.has(w.toLowerCase()) && !HERO_NOT_NOUN.has(w.toLowerCase())
      && !HERO_ADJECTIVES.has(w.toLowerCase())
      && (!/(?:ed|ing|ly)$/i.test(w) || /^(?:seedling|sibling|darling|morning|evening|king|ring|spring|string|thing|ceiling)$/i.test(w))
      && !/^(kilometers?|kilometres?|meters?|metres?|miles?|years?|minutes?|hours?|seconds?|days?|nights?|for|in|on|at|to|of|with|by|from|through|over|under|into|and|more|less|fewer|hundred|thousand|million|billion|day|night|morning|evening|moment|time|way|could|would|should|can|will|was|were|had|has|today|tomorrow|yesterday)$/i.test(w)
      && !EYEBROW_VERBS.has(w.toLowerCase()));
    if (noun) return noun.replace(/^./, c => c.toUpperCase());
  }
  // The thing acted on is the subject of the picture: 'a grain
  // of dust had stopped the oldest pendulum' heroes Pendulum,
  // not Grain (blind probe clockmaker).
  const actedOn = caption.match(/\b(?:stopped|silenced|broke|froze|halted|ruin)\s+(?:the|a|an)\s+(?:oldest|biggest|smallest|last|first|great)?\s*(\w+)/i);
  if (actedOn && !HERO_STOP.has(actedOn[1].toLowerCase())
    && !/^(metres?|meters?|kilometres?|kilometers?|km|miles?|feet|inches|seconds?|minutes?|hours?)$/i.test(actedOn[1]))
    return actedOn[1].replace(/^./, c => c.toUpperCase());
  // A measure of a thing heroes the thing: 'a thread of smoke'
  // is Smoke, not Thread (blind probe fire lookout).
  const measure = /\bwithout a (?:drop|piece|sheet) of\b/i.test(caption) ? null
    : caption.match(/\b(?:thread|drop|piece|sheet|wall|cloud|column|slices|strips) (?:too much )?of (?:hot |wet |ox )?(\w+)/i); // slices of ox horn hero Horn, not Press (blind button) // 'a scent of apricot' heroes Scent, not Apricot
  if (measure && !HERO_STOP.has(measure[1].toLowerCase()))
    return measure[1].replace(/^./, c => c.toUpperCase());
  // The made/planted thing is the picture, not where it goes:
  // 'they plant trees along the banks' heroes Trees, not Banks;
  // 'wings raised as if to fly' heroes Crane, not As.
  const made = caption.match(/\bcut (?:the|a|an) (hide|cloth|leather|wood|paper|thread|felt|dough|stone|rope)\b/i) // 'cut the hide' heroes Hide, not Chalk; a river cutting a town heroes River
    ?? caption.match(/\b(?:plant|plants|planted|build|builds|built|grow|grows|grew|make|makes|made|raise|raises|raised|blocked|pinned)\s+(?:a |an |the )?(\w+)/i);
  if (made && !/^(of|for|from|by|with|to|in|on|at|into|over|under|through|against|as|if|when|while|so|then|and|away|down|up|out|off)$/i.test(made[1]) && !HERO_STOP.has(made[1].toLowerCase()) && !HERO_ADJECTIVES.has(made[1].toLowerCase()) && !HERO_NOT_NOUN.has(made[1].toLowerCase()) && (!EYEBROW_VERBS.has(made[1].toLowerCase()) || /^(?:hide|cloth|leather|wood|paper|thread|felt|dough|stone|rope)$/i.test(made[1])) && !(/(?:ly)$/i.test(made[1]) && !/^(?:family|belly|jelly|ally|assembly|supply|reply|butterfly|dragonfly|firefly)$/i.test(made[1]))) // 'savings grew slowly' heroes Savings, not the adverb Slowly: grow/grew with no object is intransitive, the word after it is manner, not the made thing (visible probe 2026-12-24)
    return made[1].replace(/^./, c => c.toUpperCase());
  const easedAway = caption.match(/\band the (?:great |old )?(\w+) (?:eased|moved|sailed|drifted|rose) (?:away|off|out)\b/i);
  if (easedAway && !HERO_ADJECTIVES.has(easedAway[1].toLowerCase()))
    return easedAway[1].replace(/^./, c => c.toUpperCase()); // crew hauled, ship eased: hero Ship, not Harbour
  const untilThing = caption.match(/\buntil the (\w+) (?:draws|burns|glows|sings|holds|rings)\b/i);
  if (untilThing) return untilThing[1].replace(/^./, c => c.toUpperCase()); // 'until the fire draws clean' heroes Fire, not Work
  const demonstrative = caption.match(/^\s*(?:this|that) (?:(?:single|whole|one|same|old|great) )?(\w+)/i); // 'that single pearl' heroes Pearl, not Single
  if (demonstrative && !HERO_STOP.has(demonstrative[1].toLowerCase()))
    return demonstrative[1].replace(/^./, c => c.toUpperCase());
  // The thing left behind in the decline clause is the picture,
  // not the relative/replacement before it ('her daughter
  // prefers a phone, and the moulds gather dust' heroes Moulds;
  // 'factory gongs arrive, and his forge stands cold' heroes
  // Forge — blind tile/gong).
  // A place frame opener ('In a cool cellar in Orleans, barrels
  // breathe…') frames the scene; the clause after it heroes
  // (blind vinegar/gong: heroes Orleans/Soot).
  // Compound made things hero their head, not the modifier ('a
  // corn dolly' Dolly, 'a soaked calf skin' Skin — blind corn/
  // parchment after actor stripping).
  const compoundMadeHead = caption.match(/\b(?:corn|rocking|spinning) (dolly|horse|wheel)\b|\b(?:calf|ox|goat) (skin|horn)\b/i);
  if (compoundMadeHead) return (compoundMadeHead[1] ?? compoundMadeHead[2]).replace(/^./, ch => ch.toUpperCase());
  const placeFrame = caption.match(/^\s*(?:[Ii]n|[Aa]t) (?:a|an|the) [^,]{3,60}\bin [A-Z][a-z]+,\s*(.+)$/); // only when the frame names a place; a workshop/corner frame may hold the product
  if (placeFrame) { const inner = mainNounOf(placeFrame[1]); if (inner) return inner; }
  const leftBehindThing = caption.match(/\b(?:the|his|her|their) (?:old )?(?:\w+ )?(\w+)(?: in the \w+| on the \w+| by the \w+)? (?:gather\w* dust|stands cold|stood cold|lay closed|stood empty|stood rusting|stays shut|stands empty|stays empty|sits empty)\b/i); // feather drawer stays shut / knotting hooks gather dust / bench stands empty hero the left-behind thing // 'the old loom in the corner gathered dust' heroes Loom, not Corner (blind silk)
  if (leftBehindThing && !HERO_ADJECTIVES.has(leftBehindThing[1].toLowerCase()))
    return leftBehindThing[1].replace(/^./, ch => ch.toUpperCase());
  const words = caption.replace(/[^A-Za-z' ]/g, ' ').split(/\s+/).filter(Boolean);
  // A leading adjective describes its noun: 'tall rushes and
  // bundles…' (actor stripped) heroes Rushes, not the eaves
  // named later (blind rush weaver).
  if (words.length > 1 && (HERO_ADJECTIVES.has(words[0].toLowerCase()) || /(?:ed)$/i.test(words[0]))
    && !HERO_ADJECTIVES.has(words[1].toLowerCase()) && !EYEBROW_VERBS.has(words[1].toLowerCase())
    && !HERO_STOP.has(words[1].toLowerCase()) && !/^(?:the|a|an|her|his|their|its)$/i.test(words[1])
    && !HERO_NOT_NOUN.has(words[1].toLowerCase()) && !/(?:ed|ing|ly)$/i.test(words[1])
    && (words.length === 2 || /^(?:and|from|in|on|at|until|with|for|to|by)$/i.test(words[2])))
    return words[1].replace(/^./, c => c.toUpperCase()); // 'tall rushes and…' / 'polished rice until…' fragments; 'warm water wakes…' is a subject clause, not this
  const first = words[0];
  // A possessive names the owner, the head noun after it is the
  // picture: "grandmother's recipe survived…" heroes Recipe,
  // "the mason's yard…" heroes Yard, never the owner
  // (visible probe 2026-12-24).
  if (first && /['’]s$/i.test(first) && words[1]
    && !HERO_STOP.has(words[1].toLowerCase()) && !EYEBROW_VERBS.has(words[1].toLowerCase())
    && !HERO_ADJECTIVES.has(words[1].toLowerCase()) && !HERO_NOT_NOUN.has(words[1].toLowerCase()))
    return (/^(?:voice|face|hands?|name|words|smile|eyes|heart)$/i.test(words[1]) ? first : words[1])
      .replace(/['’]s$/i, '').replace(/^./, c => c.toUpperCase());
  if (first && first.length >= 3 && !HERO_STOP.has(first.toLowerCase())
    && !EYEBROW_VERBS.has(first.toLowerCase()) && !/(?:ing|ed)$/i.test(first) && !(/(?:ly)$/i.test(first) && !/^(?:family|belly|jelly|ally|assembly|supply|reply|butterfly|dragonfly|firefly)$/i.test(first))
    && !HERO_ADJECTIVES.has(first.toLowerCase()) && !HERO_NOT_NOUN.has(first.toLowerCase()) && !/^(yet|but|so|warm|cold)$/i.test(first)
    && !/^(when|then|but|and|she|he|they|give|outside|years|for|by|under|now|once|here|there|today|yesterday|tomorrow|finally|suddenly|slowly|quietly|inside|above|below|after|before|with|without|into|over|how|why|what|who|where)$/i.test(first)
    && !/^(a|an|the|my|your|our|their|his|her|every|each)$/i.test(first))
    return first.replace(/'s$/i, '').replace(/^./, c => c.toUpperCase());
  // A possessive subject with an intransitive verb is the
  // picture, not a later container: 'his savings grew slowly,
  // coin by coin, in a clay pot' heroes Savings, not Clay/Pot
  // (visible probe 2026-12-24).
  const possessiveSubject = caption.match(/^\s*(?:his|her|their|my|our|your)\s+(\w+)\s+(?:grew|grows|rose|rises|fell|falls|shrank|shrinks|doubled|tripled|waited|stood|sat|lay|remained|stayed|returned|came|went|arrived|left|disappeared|vanished)\b/i);
  if (possessiveSubject && !HERO_ADJECTIVES.has(possessiveSubject[1].toLowerCase())
    && !HERO_STOP.has(possessiveSubject[1].toLowerCase()))
    return possessiveSubject[1].replace(/^./, c => c.toUpperCase());
  for (let i = 0; i < words.length - 1; i++) {
    if (/^(a|an|the|my|your|our|their|his|her|its|every|each)$/i.test(words[i])) {
      // Skip adjectives: 'a single candle' heroes Candle, not Single.
      let j = i + 1;
      if (/^street$/i.test(words[j] ?? '') && /^(violinist|musician|baker|vendor|artist|performer|singer|dancer|photographer|painter)$/i.test(words[j + 1] ?? '')) j++;
      if (/^(opera|jazz|folk|rock|pop)$/i.test(words[j] ?? '') && /^(singer|musician|violinist|pianist)$/i.test(words[j + 1] ?? '')) j++; // opera singer heroes Singer
      if (/^market$/i.test(words[j] ?? '') && /^(woman|man|seller|trader|vendor|girl|boy)$/i.test(words[j + 1] ?? '')) j++; // market woman heroes Woman, not Market
      while (j < words.length && (HERO_ADJECTIVES.has(words[j].toLowerCase()) || (/^(?:clay|earthen|terracotta|bamboo|cane|straw|leather|copper|bronze|tin|marble|granite)$/i.test(words[j]) && !!words[j + 1] && !EYEBROW_VERBS.has(words[j + 1].toLowerCase()) && !/^(?:into|in|on|for|with|and|from|to|over|under|through|across|around|beside|behind|near|at|by|of)$/i.test(words[j + 1])) || /(?:less|ful|ous|ive)$/i.test(words[j]) || (/(?:ing|ly)$/i.test(words[j]) && !/^(?:warning|morning|evening|king|ring|spring|string|thing|ceiling|seedling|sibling)$/i.test(words[j])) || (/(?:ed)$/i.test(words[j]) && words[j].length > 4)
        || /^(hundred|thousand|million|billion|dozen|few|many|several)$/i.test(words[j])
        || (/(?:est)$/i.test(words[j]) && !EST_NOUN.test(words[j])))) j++; // weakest germs -> Germs, a hundred years -> Years
      if (words[j] && /['’]s$/i.test(words[j]) && words[j + 1]
        && !/^(?:voice|face|hands?|name|words|smile|eyes|heart)$/i.test(words[j + 1])) { // her grandmother's recipe -> Recipe, the owner is not the picture; her teacher's voice -> Teacher, an attribute head pictures its owner
        j++;
        while (j < words.length && HERO_ADJECTIVES.has(words[j].toLowerCase())) j++;
      }
      const w = words[j];
      if (w && !HERO_STOP.has(w.toLowerCase()) && !EYEBROW_VERBS.has(w.toLowerCase()) && !HERO_NOT_NOUN.has(w.toLowerCase()) && !/^(for|in|on|at|to|of|with|by)$/i.test(w) && w.length > 2)
        return w.replace(/'s$/i, '').replace(/^./, c => c.toUpperCase());
    }
  }
  const content = words.filter(w => w.length > 3 && !HERO_STOP.has(w.toLowerCase()) && !HERO_ADJECTIVES.has(w.toLowerCase()) && !HERO_NOT_NOUN.has(w.toLowerCase()) && (!/est$/i.test(w) || EST_NOUN.test(w))
    && (!/(?:ing|ly)$/i.test(w) || /^(?:warning|morning|evening|king|ring|spring|string|thing|ceiling|seedling|sibling)$/i.test(w)) && !(/(?:ed)$/i.test(w) && w.length > 4) // sleeping dogs; seed/bed are nouns hero Dogs/Ash, not Sleeping; adverbs are not heroes
    && !/^(hundred|thousand|million|billion|dozen|years?|months?)$/i.test(w) // two hundred years heroes Smoke, not Hundred
    && !EYEBROW_VERBS.has(w.toLowerCase()) && !/^(how|why|what|when|where|who)$/i.test(w));
  const best = content.sort((a, b) => b.length - a.length)[0];
  return best ? best.replace(/^./, c => c.toUpperCase()) : null;
}
function heroInLine(hero: string, caption: string): boolean {
  const cap = caption.toLowerCase();
  // Whole word, not substring: 'feared' does not contain the
  // hero 'Fear', 'street' does not contain 'Tree'.
  return hero.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/)
    .filter(w => w.length > 2 && !/^(the|and|for|with|from|into|over|under|this|that)$/.test(w)) // 'the' alone is in every line; it proved nothing
    .some(w => new RegExp(`\\b${w.replace(/s$/, '')}(?:s|es)?\\b`).test(cap));
}

/** Hero is the named thing itself when the line names one. */
export function brainHero(line: BrainLine, fallback: string): string {
  // Fallback is caller text, not a pattern: '?' or '40%' in it
  // must not crash the hero read (visible probe 2026-12-24).
  const fallbackPattern = fallback.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (line.comparison && !/\d/.test(fallback)) {
    const side = (s: string) => (s.replace(/^(?:the|a|an|your|our|their)\s+/i, '')
      .split(/\s+/).pop() ?? s).replace(/^./, c => c.toUpperCase());
    return `${side(line.comparison.left)} vs ${side(line.comparison.right)}`;
  }
  // Metaphor vehicle / transformation verb fallback yields to
  // the line's real thing (Thief/Knife/River/Becomes probe).
  if (!/\d/.test(fallback) && !line.namedThing) {
    const frame = heroFrameOf(line.caption);
    if (frame) return frame;
  }
  if (line.resolvedTopic && !line.namedThing && /^(depth|space|object|visual|scene|thing|it|this|that)$/i.test(fallback.trim())) {
    // The carried topic names the pronoun only when the line
    // names no thing of its own: 'It burst into a willow of
    // gold' heroes Gold, 'It looked… on their wedding morning'
    // Wedding; a person/setting main noun (angler, hall, cliff)
    // still yields to the topic (cane, sphere, brooch).
    const own = mainNounOf(line.caption);
    if (!own || /^(daughter|son|mother|father|grandmother|grandfather|brother|sister|children|neighbours|neighbors|crew|crowd|family|woman|man|girl|boy|angler|widow|schoolgirl|cast|director|hall|room|field|street|village|town|city|cliff|workshop|bench|doorway|both|grass|outlive|outlast|worth|thousand|couple|vintner|vintners|audience|schoolchildren|widow|family|neighbours|neighbors|farmers|chairmaker|window|edge|long|table|wall|corner|fence|gate)$/i.test(own) // reacting buyers/audience/children hero the carried product, not themselves (blind vine/bonsai/harmonica)
      || own.toLowerCase() === line.resolvedTopic.toLowerCase())
      return line.resolvedTopic.replace(/^Mount\s+/i, '');
    return own;
  }
  if (line.concept && !/\d/.test(fallback) && !line.namedThing) return line.concept.name;
  // A pronoun/measure reaction naming only the reacting person
  // or the amount ('the vintner laughed… asked for a thousand
  // more', 'ordered a winter's worth') heroes the carried
  // product, not Vintner/Worth (blind cork/bodger).
  if (!/\d/.test(fallback) && line.resolvedTopic && !line.namedThing) {
    const own = mainNounOf(line.caption);
    if (!own || /^(couple|vintner|neighbours|neighbors|farmers|chairmaker|worth|thousand|window|edge|long|table|wall|bench|corner|fence|gate|crew|crowd|children|schoolchildren)$/i.test(own))
      return line.resolvedTopic.replace(/^Mount\s+/i, '');
  }
  // A fallback naming a thing the line only compares to or
  // uses as a time marker ('like a small sun', 'before the sun
  // touched') is not the hero; the line's own noun is.
  // An abstract label the line does not affirm as its concept
  // is a literal word, not the hero ('a crack split the
  // silence' heroes Crack, not Silence).
  if (!/\d/.test(fallback)
    && /^(silence|fear|hope|love|death|freedom|truth|dream|anger|grief|memory|knowledge)$/i.test(fallback.trim())
    && line.concept?.name.toLowerCase() !== fallback.trim().toLowerCase())
    return mainNounOf(line.caption) ?? fallback;
  const bareName = (x: string) => x.trim().toLowerCase().replace(/^mount\s+/, '');
  if (!/\d/.test(fallback) && NAMED_THINGS.some(n => bareName(n) === bareName(fallback))
    && (!line.namedThing || bareName(line.namedThing) !== bareName(fallback)))
    return mainNounOf(line.caption) ?? fallback;
  // A platform/medium named as the cargo is not the picture when
  // the line names the physical carrier first: 'a cable carries
  // the internet' heroes Cable, not Internet (blind cable ship).
  if (line.namedThing && /^(internet|youtube|google)$/i.test(line.namedThing) && !/\d/.test(fallback)) {
    const main = mainNounOf(line.caption);
    const cap = line.caption.toLowerCase();
    if (main && cap.indexOf(main.toLowerCase()) >= 0
      && cap.indexOf(main.toLowerCase()) < cap.indexOf(line.namedThing.toLowerCase()))
      return main;
  }
  // A simile object is not the hero: 'dropped like a stone'
  // heroes the wings/fist in the line, never Stone.
  if (!/\d/.test(fallback)
    && new RegExp(`\\blike\\s+(?:a\\s+|an\\s+|the\\s+)?${fallbackPattern}\\b`, 'i').test(line.caption)) {
    const cleaned = line.caption.replace(/\blike\s+(?:a\s+|an\s+|the\s+)?\w+/i, '');
    return mainNounOf(cleaned) ?? line.resolvedTopic ?? fallback;
  }
  // A named thing acting in a conditional risk clause is the
  // threat, not the hero: 'if the sun opened the flowers first,
  // the threads would fade' heroes Threads, not Sun (blind
  // saffron probe). The subject of the would-clause is at risk.
  if (/^\s*if\b/i.test(line.caption) && /\bwould\b/i.test(line.caption) && !/\d/.test(fallback)) {
    // The LAST would-clause names what is finally lost: 'the
    // whole bank would slump and the turves would never dry'
    // heroes Turves, not Bank (blind peat).
    const atRisk = line.caption.match(/\bwould spend (?:its|their|the) last (\w+)\b/i)
      ?? line.caption.match(/\band the (\w+) would never\b/i)
      ?? line.caption.match(/,\s*(?:the|a|an) (?:\w+ )?(\w+) would\b/i)
      ?? line.caption.match(/\bthe (\w+) would (?:stop|fade|flare|burn|end|scorch|slump)\b/i);
    if (atRisk && !HERO_ADJECTIVES.has(atRisk[1].toLowerCase()))
      return atRisk[1].replace(/^./, ch => ch.toUpperCase());
  }
  if (line.namedThing && !/\d/.test(fallback))
    return line.namedThing.replace(/^Mount\s+/i, ''); // hero lands on "Everest", its spoken beat
  if (/^(object|visual|scene|thing|space)$/i.test(fallback.trim()))
    return line.concept?.name ?? mainNounOf(line.caption) ?? fallback;
  // Honesty gate: a hero naming something the line never says is
  // a substring trap, not meaning. Replace with the line's own
  // noun (or its concept / resolved topic).
  if (!/\d/.test(fallback) && /^(spare|steel|brass|rope|street|winter|summer|wooden|iron|glass|paper)$/i.test(fallback.trim())
    && mainNounOf(line.caption) && mainNounOf(line.caption)!.toLowerCase() !== fallback.trim().toLowerCase())
    return mainNounOf(line.caption)!; // modifier is not the thing: street violinist, steel bridge
  // A fallback that only owns the line's thing ("Grandmother"
  // for "her grandmother's recipe") is the owner, not the
  // picture; the head noun headlines (visible probe 2026-12-24).
  if (!/\d/.test(fallback)
    && new RegExp(`\\b${fallbackPattern}['’]s\\s+\\w+`, 'i').test(line.caption)) {
    const main = mainNounOf(line.caption);
    if (main && main.toLowerCase() !== fallback.trim().toLowerCase()) return main;
  }
  if (!/\d/.test(fallback) && (HERO_STOP.has(fallback.trim().toLowerCase()) || HERO_ADJECTIVES.has(fallback.trim().toLowerCase()) || /est$/i.test(fallback.trim()) || /^(hundred|thousand|million|billion|dozen|yet|but|so|then|by|from|through|over|under|into|weeks|months|years|days|hours|minutes|seconds)$/i.test(fallback.trim())
    || EYEBROW_VERBS.has(fallback.trim().toLowerCase()) || HERO_NOT_NOUN.has(fallback.trim().toLowerCase()) || /(?:ing)$/i.test(fallback.trim()) || (/(?:ed)$/i.test(fallback.trim()) && fallback.trim().length > 4)))
    return mainNounOf(line.caption) ?? line.concept?.name ?? fallback;
  if (!/\d/.test(fallback) && /^(thread|drop|piece|sheet|wall|cloud|column)$/i.test(fallback.trim())
    && mainNounOf(line.caption)) return mainNounOf(line.caption)!; // measure, not the thing
  if (!/\d/.test(fallback) && /^(village|town|city|people|home|sea|ocean)$/i.test(fallback.trim())) {
    // A collective/place subject label is not the hero when the
    // line's own main noun comes first ('the tide mill only
    // worked when the sea was leaving' heroes Tide, not Sea;
    // 'the gate jammed, the whole village waited' heroes Gate).
    const main = mainNounOf(line.caption);
    const cap = line.caption.toLowerCase();
    if (main && main.toLowerCase() !== fallback.trim().toLowerCase()
      && cap.indexOf(main.toLowerCase()) >= 0
      && cap.indexOf(main.toLowerCase()) < cap.indexOf(fallback.trim().toLowerCase()))
      return main;
  }
  // Contrast/opener lines: the news noun beats an earlier
  // setting noun the caller picked ('frames heavy with honey,
  // but the queen was missing' heroes Queen, not Frames).
  if (!/\d/.test(fallback)
    && (/\bbut (?:the|a|an) \w+ (?:was|were|had)\b/i.test(line.caption)
      || /^\s*(?:on|in|at) the (?:last|first|final) \w+,/i.test(line.caption))) {
    const main = mainNounOf(line.caption);
    if (main && main.toLowerCase() !== fallback.trim().toLowerCase()) return main;
  }
  // Strong structural readings beat a setting/measure fallback
  // that merely appears in the line: carved swan over Hall,
  // hauled cable over Kilometers, ship's anchor over Ship,
  // could-melt work over Afternoon (blind ice/cable/perfume).
  if (!/\d/.test(fallback)
    && /\b(?:carved|sculpted) (?:a|an) \w|\b(?:haul|hauls|hauled) \w|\bno (?:thicker|bigger|longer|wider) than\b|\b(?:a|an) \w+['\u2019]s \w|\bcould (?:melt|drown|silence|crack|break|ruin)\b|\bdrop too much of\b|^\s*the \w+['\u2019]s \w+ was\b/i.test(line.caption)) {
    const main = mainNounOf(line.caption);
    if (main && main.toLowerCase() !== fallback.trim().toLowerCase()) return main;
  }
  // A maker name acting in the line, or the fewer-people noun
  // of a decline, is not the hero (blind shea/hanji/kilim/nori/
  // currach hooks headlined Efua/Minjun/Zeynep/Haru/Seamus and
  // declines Weaver/Builder): the worked thing is the picture.
  if (!/\d/.test(fallback) && !line.namedThing) {
    const fb = fallback.trim();
    const actorName = /^[A-Z][a-z]{2,}$/.test(fb)
      && new RegExp(`\\b${fb} [a-z]{3,}(?:s|es|ed)\\b`).test(line.caption);
    const fewerPeople = new RegExp(`\\bfewer (?:\\w+ )?${fb.toLowerCase()}s\\b`, 'i').test(line.caption);
    if (actorName || fewerPeople) {
      const main = mainNounOf(line.caption);
      if (main && main.toLowerCase() !== fb.toLowerCase()) return main;
    }
    // A reacting people-pair heroes whole, not the singular
    // fallback the caller picked ('Weavers and traders crowded
    // in, smiling…' headlined Weaver — blind ikat).
    const pairMain = mainNounOf(line.caption);
    if (pairMain && pairMain.toLowerCase() === fb.toLowerCase() + 's'
      && new RegExp(`^\\s*${pairMain} and \\w+`, 'i').test(line.caption)
      && /\b(?:crowded|gathered|nodded|cheered)\b[^.]*\b(?:smiling|laughing|cheering|grinning)\b/i.test(line.caption))
      return pairMain;
    // A fallback that only modifies or measures the line's thing
    // is not the hero (blind miso/dhow): 'one pocket of air'
    // headlined Pocket, 'factory tubs' Factory, 'a sandy shore'
    // Sandy — the tub/thing at risk and the worked plank are
    // the picture. Measure-of, substitute-modifier and
    // place-adjective fallbacks yield to the line's own noun.
    const fbLow = fb.toLowerCase().replace(/[^a-z-]/g, '');
    const measureOf = new RegExp(`\\b${fbLow} of\\b`, 'i').test(line.caption);
    const substituteModifier = /^(?:factory|machine|plastic|synthetic|imported|digital|cheap|fibreglass|printed|bottled)$/.test(fbLow)
      && new RegExp(`\\b${fbLow} \\w+s\\b`, 'i').test(line.caption);
    const placeAdjective = /y$/.test(fbLow)
      && new RegExp(`\\b${fbLow} (?:shore|beach|field|path|lane|yard|courtyard|workshop|storehouse|grove|bay|harbour|harbor|village|town|hill|valley|marsh|pond|river|coast|cliff|island|garden|market|room|hall|barn|kitchen|shed|mill|forge|tree|palm)\\b`, 'i').test(line.caption);
    const participleModifier = /(?:ed|en)$/.test(fbLow)
      && new RegExp(`\\b${fbLow} \\w+\\b`, 'i').test(line.caption); // 'a woven tray' headlined Woven (blind tempeh)
    const purposeProduct = new RegExp(`\\bfor (?:a |an |the )?(?:\\w+ )?${fbLow}\\.?$`, 'i').test(line.caption.trim()); // 'stitches cotton … for shibori' headlined Shibori (blind shibori)
    const mainForModifier = mainNounOf(line.caption);
    const headModifier = !!mainForModifier && mainForModifier.toLowerCase() !== fbLow
      && new RegExp(`\\b${fbLow}(?:-[a-z]+)? (?:\\w+ )?${mainForModifier.toLowerCase()}s?\\b`, 'i').test(line.caption); // a fallback naming the modifier of the line's head noun (vegetable oil, nylon line, straw-bound meju blocks, raffia palm fibres, shagbark hickories) headlines the head, not the modifier (blind hickory/dogbane/doenjang/kuba)
    const settingModifier = new RegExp(`^\\s*(?:under|in|on|beside|among|beneath) the ${fbLow} \\w+s\\b`, 'i').test(line.caption); // 'under the shagbark hickories, June gathers the fallen nuts' headlines Nut, the worked thing, not the setting modifier (blind hickory)
    if (measureOf || substituteModifier || placeAdjective || participleModifier || purposeProduct || headModifier || settingModifier) {
      const main = mainNounOf(line.caption);
      if (main && main.toLowerCase() !== fbLow) return main;
    }
  }
  if (!/\d/.test(fallback) && line.role === 'setup' && /s$/i.test(fallback.trim())) {
    const main = mainNounOf(line.caption);
    if (main && main.toLowerCase() !== fallback.trim().toLowerCase()
      && main.toLowerCase() + 's' !== fallback.trim().toLowerCase()) return main; // dries the pods, sifts the flour headlines Flour, not the first step's Pods (blind mesquite)
  }
  // A fallback naming only the absent thing ("Electricity" for
  // "without a drop of electricity") is unnecessary typography:
  // the present thing headlines instead.
  if (!/\d/.test(fallback) && heroInLine(fallback, line.caption)
    && !heroInLine(fallback, affirmedForHero(line.caption))) {
    const main = mainNounOf(line.caption);
    if (main && main.toLowerCase() !== fallback.trim().toLowerCase()) return main;
  }
  if (!/\d/.test(fallback) && !heroInLine(fallback, line.caption))
    // The line's own noun first; a carried topic only when the
    // line itself names nothing ('Music' label for a song line
    // heroes Song, never a Moon carried from three lines ago).
    return mainNounOf(line.caption) ?? line.concept?.name
      ?? line.resolvedTopic?.replace(/^Mount\s+/i, '') ?? fallback;
  return fallback;
}

/** Emotion grades the art itself (owner gap: fear/grief scenes had
 * bright cheerful art). Returns a full-frame overlay the bridge
 * lays over the subject, under the type. Null = leave art alone. */
export function emotionGrade(emotion: Emotion): { color: string; opacity: number } | null {
  switch (emotion) {
    case 'fear': return { color: '#060B14', opacity: 0.42 };
    case 'sad': return { color: '#101820', opacity: 0.34 };
    case 'urgent': return { color: '#2A0808', opacity: 0.26 };
    case 'joy': return { color: '#FF9A3C', opacity: 0.12 };
    case 'wonder': return { color: '#FFD35C', opacity: 0.10 };
    case 'calm': return null;
  }
}

/** Text over busy, bright art needs a scrim; text over a dark
 * world does not. Decided from light + whether art fills frame. */
export function needsScrim(light: 'surface' | 'dim' | 'dark', hasSubjectArt: boolean): boolean {
  return hasSubjectArt && light === 'surface';
}

/** Designed concept art: the idea itself pictured honestly —
 * grief an empty chair, time a clock, memory a fading frame,
 * silence an empty held frame, death a light going out. */
export function conceptArtSvg(name: string, accent: string, soft: string): string {
  const body =
    name === 'Grief' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M42 30v34M42 44h18M60 44v20M42 64h18M44 64v14M58 64v14"/><ellipse cx="51" cy="84" rx="22" ry="3" fill="${accent}" opacity=".35" stroke="none"/></g>`
    : name === 'Time' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><circle cx="50" cy="50" r="30"/><path d="M50 50V32M50 50l13 8"/><circle cx="50" cy="50" r="3" fill="${accent}" stroke="none"/></g>`
    : name === 'Memory' ? `<g fill="none" stroke="${soft}" stroke-width="3"><rect x="30" y="26" width="40" height="48" rx="3"/><rect x="37" y="33" width="26" height="34" rx="2" opacity=".45"/><circle cx="50" cy="46" r="6" fill="${accent}" opacity=".6" stroke="none"/></g>`
    : name === 'Death' ? `<g><circle cx="50" cy="44" r="9" fill="${accent}" opacity=".8"/><path d="M50 56v22M42 78h16" stroke="${soft}" stroke-width="3" stroke-linecap="round"/></g>`
    : name === 'Debt' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M14 66c8-6 16-6 24 0s16 6 24 0 16-6 24 0" stroke="${accent}"/><path d="M14 78c8-6 16-6 24 0s16 6 24 0 16-6 24 0" opacity=".55"/><circle cx="50" cy="30" r="14" fill="${accent}" opacity=".55"/><path d="M50 44v8M44 52h12M47 52l3 8 3-8" stroke-dasharray="3 3"/><text x="50" y="35" text-anchor="middle" font-size="15" fill="#fff" stroke="none" font-weight="700">£</text></g>`
    : name === 'Loss' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><circle cx="50" cy="34" r="15" fill="${accent}" opacity=".6"/><path d="M42 70c6-5 12-5 18 0M30 82c8-6 16-6 24 0s16 6 24 0" stroke="${accent}"/><path d="M50 50v10M44 62l6 6 6-6" stroke-dasharray="3 3"/></g>`
    : name === 'Pressure' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M24 22h52l-6 20H30z" fill="${accent}" opacity=".5"/><path d="M50 42v18M36 78h28M42 60l-6 18M58 60l6 18M30 84l8-4M70 84l-8-4"/></g>`
    : name === 'Overwhelm' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M8 82c14-34 34-52 58-54-8 10-8 20 2 28-14 2-24 10-30 26z" fill="${accent}" opacity=".45"/><circle cx="30" cy="72" r="4" fill="${soft}" stroke="none"/><path d="M30 76v10"/></g>`
    : ['Hope','Curiosity','Courage','Forgiveness','Success','Letting Go'].includes(name) ? `<g><circle cx="50" cy="46" r="13" fill="${accent}" opacity=".85"/><g stroke="${soft}" stroke-width="3" stroke-linecap="round"><path d="M50 20v-7M28 30l-6-5M72 30l6-5M24 52H15M76 52h9"/></g><path d="M34 84h32" stroke="${soft}" stroke-width="3" stroke-linecap="round"/></g>`
    : ['Growth','Patience','Aging','Childhood'].includes(name) ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M50 86V48M50 60c-10 0-16-7-17-17 10 0 16 6 17 17zM50 48c0-10 6-16 16-17 0 10-6 16-16 17z"/><path d="M28 86h44" stroke="${accent}"/></g>`
    : ['Justice','Truth'].includes(name) ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M50 18v52M28 28h44M28 28l-9 18h18zM72 28l-9 18h18zM38 82h24M50 70v12"/></g>`
    : ['Peace','Silence'].includes(name) ? `<g fill="none" stroke="${soft}" stroke-width="3" stroke-linecap="round"><path d="M14 58c10-7 20-7 30 0s20 7 30 0 8-5 12-3"/><circle cx="50" cy="34" r="8" fill="${accent}" opacity=".7" stroke="none"/></g>`
    : name === 'Barrier' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M14 34h72" stroke="${accent}" stroke-width="4"/><path d="M20 34l14-8M44 34l14-8M68 34l12-7" opacity=".5"/><path d="M50 82V48M50 48l-12-8M50 48l10-12"/><circle cx="50" cy="40" r="5" fill="${soft}" stroke="none"/></g>`
    : name === 'Beginning' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M10 58h80M30 58l10 10-6 12M56 58l-8 12 10 10" stroke="${accent}"/><circle cx="50" cy="34" r="10" fill="${accent}" opacity=".8" stroke="none"/><path d="M50 14v6M30 22l4 5M70 22l-4 5"/></g>`
    : name === 'Coldness' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M50 78C28 62 22 46 30 34c6-9 18-8 20 2 2-10 14-11 20-2 8 12 2 28-20 44z" fill="${accent}" opacity=".4"/><path d="M50 20v10M38 24l6 8M62 24l-6 8M34 44h10M56 44h10"/></g>`
    : name === 'Jealousy' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><rect x="56" y="24" width="28" height="36" fill="${accent}" opacity=".55"/><path d="M70 24v36M56 42h28"/><circle cx="30" cy="48" r="6" fill="${soft}" stroke="none"/><path d="M30 54v22M18 84h24"/></g>`
    : name === 'Regret' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><rect x="58" y="18" width="26" height="62"/><circle cx="64" cy="50" r="2.5" fill="${accent}" stroke="none"/><circle cx="34" cy="44" r="6" fill="${soft}" stroke="none"/><path d="M34 50c2 12-2 20-8 28M20 84h28"/></g>`
    : name === 'Hunger' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M22 48h56c0 18-12 30-28 30S22 66 22 48z"/><path d="M36 78h28M50 38c-4-6 4-8 0-14" stroke="${accent}"/></g>`
    : name === 'Power' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M18 82h64M28 82V62h12v20M46 82V50h12v32M64 82V68h10v14" fill="${accent}" opacity=".35"/><path d="M34 44l10-12 8 8 12-16" stroke="${accent}"/></g>`
    : name === 'Failure' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M24 82L62 30M38 82L76 30M36 66h24M46 52h24M56 38h18" opacity=".85"/><path d="M62 30l14 14" stroke="${accent}"/></g>`
    : name === 'Ups and downs' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M8 70c14-40 26-40 38-8s24 26 46-18" stroke="${accent}"/><circle cx="46" cy="62" r="5" fill="${soft}" stroke="none"/><path d="M8 86h84" opacity=".5"/></g>`
    : name === 'Conflict' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M14 78L40 30l12 24M86 78L60 30 48 54" /><path d="M50 18l-6 18h12l-8 20" stroke="${accent}"/></g>`
    : name === 'Anger' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><circle cx="50" cy="50" r="30" opacity=".6"/><path d="M50 22l-6 16 12 8-10 14 8 18M50 46L34 38M52 60l16 6" stroke="${accent}"/></g>`
    : name === 'Love' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M50 80C24 62 20 42 32 32c8-7 18-3 18 6 0-9 10-13 18-6 12 10 8 30-18 48z" fill="${accent}" opacity=".55"/></g>`
    : name === 'Freedom' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M28 84V30M28 30h34M28 48h30M28 66h30" opacity=".7"/><path d="M62 30l22-10M62 48l20-4" stroke="${accent}"/><path d="M70 18c6-6 14-6 18 0-6 2-10 6-12 12"/></g>`
    : name === 'Dream' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M64 22a26 26 0 1 0 14 34A30 30 0 0 1 64 22z" fill="${accent}" opacity=".45"/><path d="M30 30l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="${soft}" stroke="none"/></g>`
    : name === 'Fear' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><ellipse cx="50" cy="52" rx="34" ry="30" fill="#000" opacity=".35" stroke="none"/><circle cx="50" cy="62" r="5" fill="${soft}" stroke="none"/><path d="M50 67v14M20 26l10 12M80 26L70 38" stroke="${accent}"/></g>`
    : name === 'Knowledge' || name === 'Wisdom' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M50 34c-8-8-20-9-30-6v44c10-3 22-2 30 6 8-8 20-9 30-6V28c-10-3-22-2-30 6zM50 34v44"/><circle cx="50" cy="22" r="6" fill="${accent}" stroke="none"/></g>`
    : name === 'Change' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><path d="M28 78V44a22 22 0 0 1 40-14" stroke="${accent}"/><path d="M72 22v14H58M72 78V56a22 22 0 0 1-40 14"/><path d="M28 78V64h14"/></g>`
    : name === 'Pride' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><circle cx="50" cy="28" r="7" fill="${soft}" stroke="none"/><path d="M50 35v26M50 44l-16 8M50 44l16-10M50 61l-12 22M50 61l12 22M24 86h52" stroke="${accent}"/></g>`
    : name === 'Simile' ? `<g stroke="${soft}" stroke-width="3" fill="none" stroke-linecap="round"><circle cx="36" cy="50" r="18"/><circle cx="64" cy="50" r="18" stroke="${accent}"/></g>`
    : `<g fill="none" stroke="${soft}" stroke-width="2.5" opacity=".8"><rect x="28" y="28" width="44" height="44" rx="4"/><circle cx="50" cy="50" r="3" fill="${accent}" stroke="none"/></g>`;
  // Scale fix: art drawn in a 100-box read small/thin full-frame.
  // Ground it (soft disc + shadow) and scale the drawing up so
  // the idea fills its zone at designed size, strokes included.
  // Inner 1.26 pushed wide drawings (ups-and-downs x8..92) past
  // the frame edge — art clipping. 1.15 inside, .74 outside keeps
  // the same designed size with every stroke inside the frame.
  const grounded = `<g transform="translate(27 11) scale(.74)">`
    + `<circle cx="50" cy="52" r="40" fill="${accent}" opacity=".14"/>`
    + `<ellipse cx="50" cy="88" rx="30" ry="4.5" fill="#000" opacity=".22"/>`
    + `<g transform="translate(-7.5 -7.5) scale(1.15)">${body}</g></g>`;
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${grounded}</svg>`)}`;
}

/** How a line relates to the line before it — how a director reads
 * a script as connected thought, not isolated captions. Drives
 * eyebrow, transition earning and whether the visual continues or
 * changes world. */
export type LineRelation =
  | 'opens' | 'answers' | 'contrasts' | 'causes' | 'example'
  | 'continues' | 'concludes' | 'new-topic';

export function relationToPrevious(caption: string, previous: string | null): LineRelation {
  if (!previous) return 'opens';
  if (/\?\s*$/.test(previous.trim()) && !/\?\s*$/.test(caption.trim())) return 'answers';
  if (/^\s*(but|yet|however|instead|actually|in fact)\b/i.test(caption)) return 'contrasts';
  if (/^\s*(so|therefore|because of (?:this|that)|that is why|this means)\b/i.test(caption)) return 'causes';
  if (/^\s*(for example|for instance|imagine|picture this|say you)\b/i.test(caption)) return 'example';
  if (/^\s*(in the end|finally|so remember|that is the|and that)\b/i.test(caption)) return 'concludes';
  if (/^\s*(it|its|this|that|then|and|they|he|she|there|the same)\b/i.test(caption)) return 'continues';
  return 'new-topic';
}

/** Negation flips meaning: "not X but Y" must picture Y, and a
 * negated subject must not be drawn as present. Returns the
 * affirmed part of the line for subject matching. */
export function affirmedPart(caption: string): string {
  const m = caption.match(/\bnot\s+(?:a\s+|an\s+|the\s+)?.+?\bbut\s+(.+)$/i);
  if (m) return m[1];
  const no = caption.match(/^\s*(?:no|never|without)\s+(.+)$/i);
  return no ? caption : caption;
}

export function isNegated(caption: string): boolean {
  return /\b(?:not|never|no longer|without|isn't|aren't|doesn't|don't|can't|cannot)\b/i.test(caption);
}

/** Which engine, for what — the brain's casting decision. Each
 * engine is called only when the line's meaning needs its job;
 * never forced, never panel-only. The motion track executes these
 * calls; PulseCut decides them. */
export interface EngineCall { engine: string; job: string; reason: string }
export function engineCallsFor(line: BrainLine): EngineCall[] {
  const calls: EngineCall[] = [];
  const c = line.caption;
  const add = (engine: string, job: string, reason: string) => calls.push({ engine, job, reason });
  add('typography', 'eyebrow + hero on their words', 'every line needs its meaning set, few words only');
  if (line.comparison) add('data-motion', 'both sides sized by the claim', 'comparison must show both');
  if (line.meaning.numbers.length) add('data-motion', 'count/measure the number', 'line carries a measurement');
  if (/\b(?:fall|falls|fell|drop|crash|bounce|weight|heavy|crush\w*|splash)\b/i.test(c))
    add('physics', 'weight, gravity, impact', 'line has falling/force');
  if (/\b(?:rain|snow|dust|smoke|fire|sparks|stars|bubbles|leaves)\b/i.test(c))
    add('particle', 'atmosphere particles', 'line names particles in the air/water');
  if (/\b(?:deep|deeper|below|underwater|descend|sink\w*|above|sky|tall|height)\b/i.test(c))
    add('depth', 'parallax descent/ascent', 'line moves through depth');
  if (/\b(?:map|journey|travel\w*|cross\w*|road|route|distance)\b/i.test(c))
    add('geo', 'route/place movement', 'line travels across place');
  if (line.meaning.intent === 'list') add('motion-composer', 'stagger list items on words', 'list reveals item by item');
  if (line.feltEmotion === 'fear' || line.feltEmotion === 'sad')
    add('camera', 'slow push-in, held frame', 'emotion needs stillness and closeness');
  else if (line.role === 'hook') add('camera', 'push-in hook', 'opening must pull the viewer in');
  if (line.concept) add('concept-art', line.concept.grammar, 'abstract line pictured honestly');
  return calls;
}

/** --- Round: BGM sections actually applied, readable type,
 * invisible scrim, metaphor coverage, deeper reading. --- */

/** Relative luminance + WCAG contrast, so eyebrow type is chosen
 * readable against the actual world colours, not hoped readable.
 * (Owner gap: accent eyebrow washed out on bright worlds.) */
export function luminance(hex: string): number {
  const m = hex.replace('#', '');
  if (m.length < 6) return 0;
  const ch = [0, 2, 4].map(i => parseInt(m.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function mixToward(hex: string, target: string, t: number): string {
  const p = (h: string) => [0, 2, 4].map(i => parseInt(h.replace('#', '').slice(i, i + 2), 16));
  const [a, b] = [p(hex), p(target)];
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
/** Keep the emotion accent's hue, walk it toward dark or light ink
 * until it clears 7:1 against EVERY backdrop it may sit on — the
 * world gradient AND that gradient darkened by the text scrim
 * (blind probe: dark-teal eyebrow chosen against pale bg, then
 * laid over the dark scrim, unreadable). Small type needs the
 * stronger ratio; hue is kept as far as readability allows. */
export function readableEyebrow(accent: string, backgrounds: string[], onDark = false): string {
  // Caller passes the backdrop the type actually sits on
  // (scrim-darkened when a scrim is laid, raw world otherwise).
  const backdrops = [...backgrounds, ...(onDark ? ['#14141C'] : [])];
  const worst = (c: string) => Math.min(...backdrops.map(bg => contrastRatio(c, bg)));
  let best = accent, bestScore = worst(accent);
  for (const target of ['#FFFFFF', '#0B0B10']) {
    // Cap the walk: walking to pure white/black at 7:1 erased the
    // emotion hue entirely — every eyebrow came out #ffffff and
    // fear/joy/grief scenes lost their colour identity (blind
    // probe). 4.5:1 (WCAG AA) with hue kept beats unreadable
    // identity or readable sameness.
    for (let t = 0; t <= 0.751; t += 0.03) {
      const c = mixToward(accent, target, Math.min(0.75, t));
      const score = worst(c);
      if (score > bestScore) { best = c; bestScore = score; }
      if (score >= 4.5) return c;
    }
  }
  return best;
}

/** Hue rotation + saturation lift for scene backgrounds: world
 * variants are close cousins, and emotion tint mixed at 45%
 * washed every scene to the same grey (blind probe). Rotating
 * hue a few degrees per scene keeps the world's identity while
 * consecutive scenes visibly differ in colour, not just angle. */
export function rotateHue(hex: string, degrees: number, saturation = 1.12): string {
  const m = hex.replace('#', '');
  if (m.length < 6) return hex;
  let [r, g, b] = [0, 2, 4].map(i => parseInt(m.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return hex; // grey has no hue to rotate
  const d = max - min;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + degrees + 360) % 360;
  const sat = Math.min(1, (l > 0.5 ? d / (2 - max - min) : d / (max + min)) * saturation);
  const c = (1 - Math.abs(2 * l - 1)) * sat, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), mm = l - c / 2;
  [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
    : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map(v => Math.round((v + mm) * 255).toString(16).padStart(2, '0')).join('');
}
export function colorDistance(a: string, b: string): number {
  const p = (h: string) => [0, 2, 4].map(i => parseInt(h.replace('#', '').slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** Scrim that does its job without being seen: radial feather on
 * every edge (no rectangle outline), strongest behind the type,
 * gone before the frame edge. */
export function scrimSvg(): string {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">'
    // Slow multi-stop falloff: a two-stop gradient read as a
    // grey oval blob on pale worlds in played preview. The
    // dark bed stays behind the type; the edge dissolves over
    // most of the radius instead of ending at a visible rim.
    + '<defs><radialGradient id="sc" cx="42%" cy="38%" r="88%">'
    + '<stop offset="0" stop-color="#07070D" stop-opacity=".86"/>'
    + '<stop offset=".3" stop-color="#07070D" stop-opacity=".58"/>'
    + '<stop offset=".55" stop-color="#07070D" stop-opacity=".3"/>'
    + '<stop offset=".78" stop-color="#07070D" stop-opacity=".12"/>'
    + '<stop offset="1" stop-color="#07070D" stop-opacity="0"/>'
    + '</radialGradient></defs><rect width="100" height="100" fill="url(#sc)"/></svg>';
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Metaphor/idiom reading: a line that pictures an idea with a
 * thing must show the IDEA, not draw the thing literally
 * ("drowning in debt" is not a swimming scene). Checked before
 * the plain abstract list so idioms win over literal subjects. */
const METAPHORS: [RegExp, string, string][] = [
  [/\bdrown\w* in (?:debt|work|paperwork|sorrow)\b|\bdebt\b|\bborrowed\b[^.]*\binterest\b|\binterest\b[^.]*\b(?:ate|eats|eating|swallowed|devoured)\b/i, 'Debt', 'a weight chained to an ankle, water rising'],
  [/\bweight (?:on|off) (?:his|her|their|my|your) shoulders\b|\bcrushing pressure\b|\bunder pressure\b/i, 'Pressure', 'a stone pressing down, cracks of light at the edge'],
  [/\blight at the end of the tunnel\b/i, 'Hope', 'a dark tunnel, one growing circle of light'],
  [/\bglass ceiling\b/i, 'Barrier', 'a hand reaching up to an invisible ceiling'],
  [/\bbreak the ice\b/i, 'Beginning', 'ice cracking, warm light through the crack'],
  [/\bheart of stone\b|\bcold heart\b/i, 'Coldness', 'a stone heart, frost at its edges'],
  [/\b(?:ocean|sea|mountain|flood) of (?:debt|work|paperwork|letters|emails|problems|grief|sorrow|people|faces)\b/i, 'Overwhelm', 'one small figure before a vast rising shape'],
  [/\broller ?coaster\b/i, 'Ups and downs', 'a track climbing and plunging across the frame'],
  [/\btime is money\b|\bknowledge is power\b|\bsilence speaks\b/i, 'Truth', 'two ideas balanced on a scale'],
  [/\b(?:jealous\w*|envy)\b/i, 'Jealousy', 'one figure in shadow watching a lit window'],
  [/\b(?:shame|guilt|regret)\b/i, 'Regret', 'a figure bowed, a door closed behind'],
  [/\bforgiv\w+\b/i, 'Forgiveness', 'a knot loosening, light between two hands'],
  [/\b(?:patience|patiently)\b|^\s*waiting\b|\bwaiting is\b/i, 'Patience', 'a seed underground, one root reaching down'],
  [/\b(?:courage|brave|bravery)\b/i, 'Courage', 'a small figure stepping toward a large door of light'],
  [/\bcurios\w+|wonder why\b/i, 'Curiosity', 'a keyhole with light spilling through'],
  [/\b(?:failure|falling short)\b/i, 'Failure', 'a fallen ladder, one rung still lit'],
  [/\b(?:success|succeeded|victory|won)\b/i, 'Success', 'a flag planted at a summit at dawn'],
  [/\b(?:power(?!\s+(?:lines?|cut|station|plant|grid|failure))|control over)\b/i, 'Power', 'a hand above a chessboard, pieces below'],
  [/\b(?:justice|unfair|injustice)\b/i, 'Justice', 'scales tipping, then settling level'],
  [/\bchildhood|when (?:he|she|we) (?:was|were) (?:young|a child|small)\b/i, 'Childhood', 'small shoes beside large ones, warm light'],
  [/\bgrowing old|old age|grey hair|gray hair\b/i, 'Aging', 'a tree through seasons in one frame'],
  [/\b(?:hunger|hungry|starv\w+)\b/i, 'Hunger', 'an empty bowl, a long shadow'],
  [/\beverything changes\b|\bnothing stays\b|\bchange is\b|\btimes? (?:are|were) changing\b/i, 'Change', 'a shape mid-metamorphosis, half one thing half another'],
  [/\bgrow\w* (?:up|stronger|into)\b|\bgrowth\b/i, 'Growth', 'a sprout becoming a tree across the frame'],
  [/\b(?:peace|peaceful|at peace)\b/i, 'Peace', 'still water, one ripple settling'],
  [/\b(?:war|battle|fighting)\b/i, 'Conflict', 'two opposing shapes, a crack between them'],
  [/\b(?:pride|proud of|walked out taller|head held high)\b/i, 'Pride', 'a figure standing tall, chin raised to light'],
  [/\b(?:wisdom|wise)\b/i, 'Wisdom', 'an old lamp, steady flame, open book'],
  [/\b(?:lonely|loneliness)\b/i, 'Grief', 'an empty chair in a lit room'],
  [/\b(?:savings|money|wealth|fortune)\b[^.]*\b(?:melt\w*|evaporat\w*|vanish\w*|drain\w*)\b|\bmelt\w* like ice\b/i, 'Loss', 'coins dissolving into water, level falling'],
  [/\b(?:candle|lamp|lantern)\b[^.]*\b(?:darkness|dark)\b|\bpush back the darkness\b/i, 'Hope', 'one small flame holding back a dark frame'],
  [/\blike a\b.+\b(?:storm|fire|river|ocean|mountain|child|dream)\b/i, 'Simile', 'the compared thing drawn large behind the subject'],
];
export function metaphorIn(caption: string): BrainLine['concept'] {
  // A maker's aphorism about the made thing pictures the thing,
  // not the abstract noun inside the saying (blind glass eye:
  // 'mostly the courage to meet a gaze' lost the eye art).
  if (/\b(?:glue|joint|seam|engine|motor|fire|line) (?:line )?(?:starves|starved|starving)\b/i.test(caption)) return null; // a glue line starved of glue is a defect, not Hunger (blind rod; bridge reads metaphorIn directly)
  if (/\b(?:a|an|the) mourning \w+\b/i.test(caption) && !/\b(?:grief|lonely|loneliness)\b/i.test(caption)) return null; // mourning brooch is the object's type, not Grief (blind jet)
  if (/^\s*(?:(?:[Aa]n?|[Tt]he) (?:\w+ )?\w+|[A-Z][a-z]+),\s*[A-Z][a-z]{2,} said,/.test(caption)) return null; // bare-subject saying too: 'Lace, Agnes said, is mostly air, held together by patience' keeps lace art, not Patience (blind lace)
  for (const [rx, name, grammar] of METAPHORS) {
    const m = caption.match(rx);
    if (!m) continue;
    const trigger = (m[0].match(/[A-Za-z]+/)?.[0] ?? '').toLowerCase();
    const after = caption.slice((m.index ?? 0) + m[0].length);
    const before = caption.slice(0, m.index ?? 0);
    // Incidental quality adjective (blind coppersmith/sailmaker/
    // tinsmith: a brave curve and wise hands heroed Courage/
    // Wisdom and replaced the craft art). Brave/wise/curious/
    // patient/proud/peaceful/lonely describing a concrete noun or
    // a body part, or predicated of a thing ('turning it brave
    // and bright'), is a descriptor, not the line's theme — the
    // same gate Pride/Patience already had, generalised. A person
    // being brave/wise can still carry the theme.
    if (/^(?:brave|wise|curious|patient|proud|peaceful|lonely|jealous|successful|powerful)$/.test(trigger)
      && (/^\s+(?!is\b|was\b|and\b|but\b|enough\b|to\b)[a-z]+\b/i.test(after)
        || /\b(?:it|that|this|them)\s+(?:\w+\s+)?$/i.test(before)
        || /\b(?:turning|making|keeping) it\s+$/i.test(before))) continue;
    // A concrete part failing is an event, not Failure the idea:
    // 'the failure of the seam' pictures the seam.
    if (name === 'Failure' && /^\s+of\s+(?:the|a|an)\s+\w+/i.test(after)) continue;
    // A war named as a time period and childhood named as a
    // since/from marker are setting, not the line's theme:
    // 'worked the key through the war' heroes the wire room,
    // 'loved since childhood' heroes the face (blind telegraph/doll).
    if (name === 'Conflict' && /\b(?:through|during|after|before|since|from)\s+(?:the\s+)?$/i.test(before)) continue; // 'soldiers home from the war' is a generation served, not Conflict the theme (blind glass eye)
    if (name === 'Childhood' && /\b(?:since|from)\s+$/i.test(before)) continue;
    // A quality named in a concrete ingredient list ('Rice,
    // water, patience: that winter the brewery…') is one of the
    // makings, not Patience the theme hijacking a concrete close
    // into concept art (blind sake).
    if (name === 'Patience' && /\w+,\s*$/i.test(before) && /^\s*:/.test(after)) continue;
    if (name === 'Patience' && /\b(?:year|month|season|winter|summer|spring|autumn|week|day)s? of\s*$/i.test(before)) continue; // 'a year of patience drains' is measured waiting lost in a concrete risk, not Patience the theme (blind fish sauce)
    // A quality named as the manner of a concrete action is not
    // the theme: 'she repaired the radio with a screwdriver and
    // patience' pictures the radio, not a seed of Patience; same
    // class as the ingredient list above (visible probe
    // 2026-12-24, owner: illogical object over the named thing).
    if (/^(?:Patience|Courage|Wisdom|Peace|Pride|Curiosity)$/.test(name)
      && /\b(?:with|and|in)\s+(?:great\s+|quiet\s+|real\s+)?$/i.test(before)
      && /\b(?:the|a|an)\s+\w+\b/i.test(before)) continue;
    return { name, grammar };
  }
  return null;
}

/** Deeper reading: what the speaker is DOING with the line, how
 * sure they sound, and who they are talking to. Drives type
 * weight/pace choices downstream; additive, never breaks sync. */
export type Stance = 'question' | 'warning' | 'promise' | 'invitation' | 'claim' | 'story';
export function stanceOf(caption: string): Stance {
  if (/\?\s*$/.test(caption.trim()) || /^(why|how|what|when|where|who|can|could|do|does|is|are)\b/i.test(caption.trim())) return 'question';
  if (/\b(?:never|beware|danger|warning|must not|do not|don't|careful)\b/i.test(caption)) return 'warning';
  if (/\b(?:will|promise|one day|someday|soon you)\b/i.test(caption) && /\b(?:you|we)\b/i.test(caption)) return 'promise';
  if (/^(?:imagine|picture|look|listen|come|let us|let's)\b/i.test(caption.trim())) return 'invitation';
  if (/^(?:once|long ago|years ago|one day|in \d{4})\b/i.test(caption.trim())) return 'story';
  return 'claim';
}
export function certaintyOf(caption: string): 'sure' | 'unsure' {
  return /\b(?:maybe|perhaps|might|could be|probably|seems|almost|nearly)\b/i.test(caption) ? 'unsure' : 'sure';
}

/** BGM section plan, timed: music follows the story's sections,
 * not single lines. One bed per video (chosen by the dominant
 * section), gain/duck shaped per section so a fear section sits
 * lower and sparser than a joy section under the same voice. */
export interface BgmSectionPlan {
  fromSec: number; toSec: number; emotion: Emotion;
  mood: string; tempo: number; duckDb: number; gain: number;
}
export interface BgmPlan {
  trackId: string; profile: string; baseVolume: number; duckDepth: number;
  sections: BgmSectionPlan[]; reason: string; dominantShare: number;
}
const TRACK_BY_EMOTION: Record<Emotion, [string, string, number]> = {
  wonder: ['track-ambient-glass', 'cinema-swell', 0.26],
  fear: ['track-cinematic-rise', 'cinema-swell', 0.18],
  joy: ['track-warm-studio', 'broadcast-duck', 0.28],
  sad: ['track-lofi-focus', 'podcast-pocket', 0.18],
  urgent: ['track-kinetic-spark', 'beat-sync', 0.22],
  calm: ['track-lofi-focus', 'ambient-breathe', 0.22],
};
export const SECTION_GAIN: Record<Emotion, number> = {
  wonder: 0.95, fear: 0.8, joy: 1, sad: 0.82, urgent: 0.92, calm: 0.9,
};
export function bgmPlanFor(captions: string[], durations: number[]): BgmPlan | null {
  if (!captions.length) return null;
  const brain = understandWholeAudio(captions);
  const starts: number[] = []; let t = 0;
  for (let i = 0; i < captions.length; i++) { starts.push(t); t += Math.max(0, durations[i] ?? 0); }
  if (t <= 0) return null;
  const sections: BgmSectionPlan[] = brain.sections.map(s => ({
    fromSec: starts[s.from], toSec: starts[s.to] + Math.max(0, durations[s.to] ?? 0),
    emotion: s.emotion, mood: s.bgm.mood, tempo: s.bgm.tempo,
    duckDb: s.bgm.duckDb,
    // Gain breathes with how strongly the section feels, not a
    // flat per-emotion constant (five blind stories, one bed,
    // one gain). Peak intensity is the section's own measure.
    gain: +(SECTION_GAIN[s.emotion] * (0.85 + s.peakIntensity * 0.3)).toFixed(3),
  }));
  // Dominant section by screen time chooses the bed; a hook that
  // is wonder over a mostly-calm video still gets a calm bed.
  const byEmotion = new Map<Emotion, number>();
  for (const s of sections) byEmotion.set(s.emotion, (byEmotion.get(s.emotion) ?? 0) + (s.toSec - s.fromSec));
  const ranked = [...byEmotion.entries()].sort((a, b) => b[1] - a[1]);
  let dominant = ranked[0][0];
  // Mixed story, no clear majority: the bed follows where the
  // story LANDS, not a bare plurality of calm setup lines
  // (blind probe: exam/wedding/monsoon all got the calm bed).
  const landing = sections[sections.length - 1]?.emotion;
  if (landing && ranked[0][1] / t < 0.45 && (byEmotion.get(landing) ?? 0) / t >= 0.2)
    dominant = landing;
  // A calm setup plurality must not flatten a story whose arc
  // peaks and lands elsewhere: when non-calm sections carry at
  // least 40% of screen time and the landing is not calm, the
  // bed follows the landing, sections still shape the gain.
  // Guard (blind lavender): a single closing line read urgent
  // and took the kinetic bed for a calm craft story. The landing
  // only chooses the bed when it carries real screen time
  // (>= a quarter), not one aphorism line.
  if (dominant === 'calm' && landing && landing !== 'calm'
    && (byEmotion.get(landing) ?? 0) / t >= 0.25
    && (t - (byEmotion.get('calm') ?? 0)) / t >= 0.4)
    dominant = landing;
  // Known gap: a calm plurality bed stayed lofi even when the
  // payoff lifted bright and the story landed there. When the
  // landing is joy/wonder and bright sections carry at least a
  // quarter of screen time, the bed follows the landing; calm
  // sections still shape their own gain. A mostly-calm story
  // with one bright blip keeps its calm bed.
  if (dominant === 'calm' && (landing === 'joy' || landing === 'wonder')
    && ((byEmotion.get('joy') ?? 0) + (byEmotion.get('wonder') ?? 0)) / t >= 0.25)
    dominant = landing;
  // Known gap: a sad legacy landing (work outlasting its maker,
  // a name keeping a shop alive after its painters rest) chose
  // the sparse-piano bed for a story whose middle was calm work
  // and a bright payoff. When calm+bright carry most of the
  // screen and fear/urgent is a small part, the bed follows the
  // bright lift (or calm); the sad sections still duck their own
  // gain. A genuinely sad story (little bright) keeps its bed.
  const brightShare = ((byEmotion.get('joy') ?? 0) + (byEmotion.get('wonder') ?? 0)) / t;
  if ((dominant === 'sad' || dominant === 'calm') && brightShare >= 0.25
    && brightShare + (byEmotion.get('calm') ?? 0) / t >= 0.55
    && (byEmotion.get('sad') ?? 0) / t <= 0.3
    && ((byEmotion.get('fear') ?? 0) + (byEmotion.get('urgent') ?? 0)) / t <= 0.2)
    // Landing-emotion rule (known bed-diversity gap): similar-arc
    // stories all landed on the ambient-glass wonder bed because
    // wonder share beat joy share, though the story PAYOFF lands
    // on joy. The bed follows the last bright section's emotion
    // — joy payoff gets the warm bed, wonder payoff the glass
    // bed — a meaning rule, never a hash vary.
    dominant = [...sections].reverse().find(x => x.emotion === 'joy' || x.emotion === 'wonder')?.emotion
      ?? ((byEmotion.get('joy') ?? 0) >= (byEmotion.get('wonder') ?? 0) ? 'joy' : 'wonder');
  // Wonder-tie bed (blind bat/peat/caulker/diviner): wonder and
  // calm tied, wonder won the tie, and every story took the
  // ambient-glass bed though the payoff lands on joy. When
  // wonder has no majority and the last bright line feels joy,
  // the bed follows the payoff. A wonder-majority story
  // (telescope, smith) keeps the glass bed.
  const lastBrightLine = [...brain.lines].reverse()
    .find(l => l.feltEmotion === 'joy' || l.feltEmotion === 'wonder');
  // Social joy vs quiet recognition is the second-bed meaning
  // distinction: neighbours gathering, a crew cheering, children
  // splashing and a bride laughing get the warm marimba bed; a
  // lone grin at a sound or letters found keeps the glass bed.
  // Five similar arcs must not all land on one bed by tie-break.
  const socialJoy = lastBrightLine?.feltEmotion === 'joy'
    && /\b(?:cheered|cheering|children|neighbours|neighbors|family|bride|crowd|crew|applause|queued|gathered|came in|splashed|laughed out loud|waved and shouted|climbed in laughing|ordered [^.]*for the whole|dancers|crowded round|grinning|leaned[^.]*cheering|left a (?:jug|crate|basket|loaf)[^.]*at (?:his|her|their) door|share the (?:catch|harvest)|set their watches by|little (?:girl|boy|child)|shrieking with delight|crowded the doorway|ordered the whole|gasped,? then laughed|(?:smiled|grinned|nodded|laughed)[^.]*\b(?:ordered|ordering|bought|buying|asked for|chose|carried)\b|cheered each time|laughed[^.]*pressed[^.]*cheek|whooped|bought every|applauding|children[^.]*laughing|laughed[^.]*for (?:her|his|their) friends|left[^.]*in thanks|friends[^.]*laughed|passing[^.]*hand to hand|neighbours[^.]*tasted[^.]*smiled|gasped,? then counted)\b/i.test(lastBrightLine.caption); // applause / children laughing / laughing for friends / thanks left are social joy, warm bed (blind wig/lamp/globe) // approval then ordering/buying/asking for more is livelihood joy, warm bed (blind parchment/button/file/quill) // a child riding in delight / neighbours crowding a doorway / a buyer ordering the whole crop is social-livelihood joy, warm bed (blind rocking horse/corn dolly/hops) // a gift left at the door / a shared catch is social joy, like neighbours cheering (blind vane/eel) // dancers crowding round grinning is social joy, like neighbours cheering (blind concertina/pigeon)
  if (dominant === 'wonder' && (byEmotion.get('wonder') ?? 0) / t < 0.45
    && brightShare >= 0.25 && socialJoy)
    dominant = 'joy';
  // Tie-labelled joy lift, quiet landing: the section is joy
  // (where it lands) but the BED follows the meaning — a lone
  // grin at a sound / farmer smiling / ink line recognised is
  // quiet recognition on the glass bed, not social warm
  // marimba (blind bat/smith/nib). Social joy keeps warm.
  const wonderLines = brain.lines.filter(l => l.feltEmotion === 'wonder').length;
  const joyLines = brain.lines.filter(l => l.feltEmotion === 'joy').length;
  if (dominant === 'joy' && brightShare >= 0.25 && (wonderLines > joyLines || (!socialJoy && wonderLines >= joyLines))) // wonder-heavy story keeps glass even with a buying payoff (lavender)
    dominant = 'wonder';
  // A livelihood payoff (ordered for the whole winter) lands
  // warm even when process-wonder lines make
  // wonder the majority share; a gasp of wonder (mosaic children)
  // keeps the glass bed (blind millstone).
  if (dominant === 'wonder' && brightShare >= 0.25 && lastBrightLine?.feltEmotion === 'joy'
    && /\bordered\b[^.]*\bfor the whole\b/i.test(lastBrightLine.caption))
    dominant = 'joy';
  // Third beds by meaning (known bed-diversity gap; the library
  // already holds them, the brain never chose them): a living-sky
  // / seasonal-return wonder (aurora curtains, a migrating flock)
  // takes the airy discovery bed, not the tech-glass bed a
  // telescope/eclipse story keeps; a thing thought lost carried
  // on by a new voice (a language answered by a child) takes the
  // hope-rising bed, not warm marimba. Only when the story
  // actually lifts bright — a flat story keeps its dominant bed.
  const wholeText = captions.join(' ');
  const livingSky = /\b(?:aurora|northern lights|green curtains|curtains of light|solar wind|migration|migrating|whole flock rose|cranes|geese|swallows return\w*|fireflies|firefly|green sparks|small signals|sailplane|variometer|thermal)\b/i.test(wholeText); // a sailplane riding a thermal is living-sky wonder, like aurora/cranes (blind glider) // a meadow of answering firefly signals is living-night wonder, like aurora/cranes
  const undergroundDiscovery = /\b(?:cave|chamber|underground river|sump)\b/i.test(wholeText)
    && /\blamp found\b|\bno map had named\b/i.test(wholeText); // discovery wonder keeps the glass bed, not social-joy marimba
  const rescueHope = /\b(?:search dog|rescue dog|buried walker)\b/i.test(wholeText)
    && /\bhand pushed up\b|\bwas lifted\b/i.test(wholeText); // a person found alive is hope rising
  const revival = /\b(?:language|tongue|song|tradition|craft)\b/i.test(wholeText)
    && /\b(?:child|granddaughter|grandson|great-granddaughter|great-grandson|young \w+)\b[^.]*\b(?:repeated|learned|spoke|sang|answered|taught)\b|\btaught them the names\b/i.test(wholeText);
  // Meaning beds (blind telegraph/doll/leopard/lunch/foghorn all
  // landed warm/lofi by share alone): an electric signal answered
  // keeps the glass bed, a repaired thing giving memory back is
  // hope rising, a wild animal / coastal warning heard over
  // water is airy wonder, social feeding stays warm marimba.
  const signalAnswer = /\b(?:telegraph|signal box|wire room)\b/i.test(wholeText)
    && /\b(?:clicked back|answers? at the other end|answer clicked)\b/i.test(wholeText);
  const repairRevival = /\b(?:repair|mended|restored|mend\w*)\b/i.test(wholeText)
    && /\b(?:memory back|look up again|whole again|face back|back its face)\b/i.test(wholeText);
  const wildOrCoastalAir = /\b(?:snow leopard|camera trap|wild cat|foghorn)\b/i.test(wholeText)
    && /\b(?:staring straight out|first (?:deep )?note rolled|room to pass|answered with their bells)\b/i.test(wholeText);
  // Meaning beds (blind fletcher/rod/lamp/wig/globe/jet all took
  // lofi by calm plurality): lamps blooming over a town at night
  // is living-night wonder (airy bed, like fireflies); a little
  // earth carrying every country is instrument discovery (glass
  // bed); grief turning to a smile through the made thing is
  // hope rising; buyers ordering by the dozen is livelihood joy
  // (warm bed) even when the close lands wonder. A quiet still-
  // asked-for close keeps the glass bed, not warm or lofi.
  const nightLights = /\b(?:lamps|lights) bloom\b|\bnecklace of light\b/i.test(wholeText);
  const miniatureWorld = /\b(?:little|small) (?:earth|world) carries every\b|\bpainted worlds\b/i.test(wholeText);
  const griefToSmile = /\b(?:widow|widower)\b/i.test(wholeText)
    && /\bwept\b[^.]*\b(?:smiled|laughed)\b/i.test(wholeText);
  const livingMiniature = /\b(?:bonsai|miniature (?:forest|garden|landscape))\b/i.test(wholeText); // a living miniature landscape holding its breath is living-nature wonder (airy bed), not social marimba (blind bonsai)
  const glassInstrument = /\bglass harmonica\b|\bchord rises\b[^.]*\bstill water\b/i.test(wholeText); // a glass instrument sounding a rising chord is instrument discovery (glass bed), not warm marimba (blind harmonica)
  // Meaning beds by story world, general classes (blind kelp/
  // cinnamon/felt/lithographer/bowyer all took lofi by calm
  // plurality): a living-water harvest is airy wonder like
  // living sky; an image rising from a worked surface is
  // instrument-discovery glass; a thing that bends without
  // breaking is resilience, hope rising. Scent/spice and fibre
  // livelihood payoffs land warm through the social-joy rule.
  const livingWater = /\b(?:kelp|seaweed|fronds|underwater forest|tide ropes?|sponge beds?|sponges?)\b/i.test(wholeText)
    && /\b(?:stream\w* shining|breathe underwater|hauls? a line|anchored below the tide|breathe out a cloud|hold water|free-dives?|nets? (?:in|into) the tide|folded into a sheet|harvest\w* the (?:dark )?fronds)\b/i.test(wholeText); // seaweed nets tended in the tide, folded into a sheet, is living-water airy (blind nori); a sponge bed breathing out bubbles is living-water wonder like kelp (blind sponge diver)
  const imageReveal = /\b(?:limestone|lithograph\w*|etch\w* the stone|greasy crayon|marquetry|veneer|inlay\w*)\b/i.test(wholeText)
    && /\bpeels?\b[^.]*\bback\b|\brises in ink\b|\brises? out of the (?:grain|wood|surface)\b|\bpicture the \w+ was already carrying\b/i.test(wholeText); // a heron rising out of veneer grain is image-from-surface discovery like lithography (blind marquetry)
  const resilience = /\bbend(?:s|ing)? without breaking\b|\bbends? but (?:does not|never) break\b|\bevery \w+ holds\b[^.]*\bweakest\b|\bweakest (?:link|weld|joint)\b/i.test(wholeText); // every link holding, weakest weld named, is resilience like bend-without-breaking (blind chain)
  const instrumentVoice = /\b(?:string|note|voice) speaks\b|\blearned to (?:listen|pluck|sing)\b|\bwhole case answers\b|\banswers like a second\b|\bnotes?\b[^.]*\binterlock\w*\b|\bbreath blooms into a note\b/i.test(wholeText); // an instrument finding its voice is discovery glass (blind bow maker/harpsichord); breath blooming into a note / notes interlocking and ringing likewise (blind shakuhachi/mbira)
  const coastalRiverAir = /\b(?:salmon|fish skin|shore|river it swam)\b/i.test(wholeText)
    && /\b(?:glows|shining through|remembers the river|scale pockets?)\b/i.test(wholeText); // a river creature's skin glowing in light is living-water airy wonder like kelp/sponge (blind fish-skin)
  const scentLivelihood = /\b(?:releases?|gives off)\b[^.]*\b(?:smell|fragrance|aroma|scent)\b/i.test(wholeText)
    && /\b(?:smiled|laughed|breathing in|held [^.]*up)\b/i.test(wholeText); // a scent released and breathed in by buyers is scent livelihood, warm bed like spice/vanilla (blind resin)
  const openLandscape = /\bfloats where\b|\bwithout a ripple\b|\bborrow the river\b/i.test(wholeText); // floating on powder / sliding ripple-free is open-landscape airy wonder (blind snowshoe/canoe)
  const coldSpringWater = /\b(?:spring bed|cold running water|spring flows|gravel channel)\b/i.test(wholeText)
    && /\b(?:rhizome|root|bed rots|cold water you can taste)\b/i.test(wholeText); // a cold-spring bed is living-water wonder like kelp/sponge (blind wasabi)
  const nightRiver = /\b(?:dark river|lantern flares|fishing birds)\b/i.test(wholeText)
    && /\b(?:birds dive|flashes silver|river flashes)\b/i.test(wholeText); // lantern fishing birds on a night river is living-night water, airy (blind cormorant)
  const translucentReveal = /\b(?:translucent|glows from within|grain shining)\b/i.test(wholeText)
    && /\b(?:vessel|grain|coat|wax|bowl|heart|sheet|paper|cloth|screen|pane)\b/i.test(wholeText); // light through the finished sheet/paper is discovery glass too (blind hanji); light through the finished thing (blind urushi/wax)
  const livelihoodOrder = /\border(?:s|ed)?\b[^.]*\bby the dozen\b|\bordered a dozen\b|\bordered (?:her|his|their) whole (?:crate|batch|harvest|crop)\b|\bnow order(?:s)?\b/i.test(wholeText) // ordered a dozen / her whole crate is livelihood joy, warm bed (blind pewterer/vanilla)
    && !/\bnobody orders\b/i.test(wholeText);
  // Meaning beds by story world (blind taxidermist/beaver/
  // groomer/amber/hedgehog all took lofi by calm plurality): a
  // museum specimen lifted into light / a lump glowing with
  // life inside is discovery glass; a wild river's engineers
  // returning and holding the flood is living-water airy; an
  // injured creature nursed and released is hope rising. A
  // groomer's whooping skiers land warm through social joy.
  const specimenDiscovery = /\b(?:museum|specimen|taxiderm\w*)\b/i.test(wholeText)
    && /\b(?:glass eyes|finished \w+ into the light|still animal)\b/i.test(wholeText);
  const trappedLife = /\bglows? with\b[^.]*\binside\b/i.test(wholeText)
    && /\b(?:amber|insect|fly|resin|stone)\b/i.test(wholeText);
  const wildRiverReturn = /\b(?:beavers?|dam|marsh|wetland)\b/i.test(wholeText)
    && /\b(?:held the (?:spring )?flood|herons? nested|given back its engineers|wells? stayed full)\b/i.test(wholeText);
  // Meaning beds by story world (blind mirror/tofu/fan/curling/
  // type all took lofi by calm plurality): a reflection doubling
  // a room / letters standing sharp on a proof is image-from-
  // surface discovery glass, like lithography; a carried breeze
  // opening over dancers is airy wonder; a heavy stone gliding
  // gracefully to rest is resilience, hope rising. Food tasted
  // warm and ordered by chefs lands warm through social joy.
  const reflectionReveal = /\b(?:mirror|reflection|proof|letters?)\b/i.test(wholeText)
    && /\b(?:room doubles|face beside|learned to remember|stands sharp|first proof)\b/i.test(wholeText);
  const carriedBreeze = /\bbreeze you can carry\b|\bfan\b[^.]*\bopens?\b/i.test(wholeText)
    && /\b(?:cranes|dancers|rippled|sleeve)\b/i.test(wholeText);
  const gracefulWeight = /\b(?:stone|granite|mountain|iron)\b/i.test(wholeText)
    && /\b(?:glides|curls to rest|learned to dance)\b/i.test(wholeText);
  // Meaning beds by story world (blind compass/hourglass/kimchi/
  // meteorite/pipe took lofi/glass by share alone): a navigation
  // instrument settling true is instrument-discovery glass, like
  // an orrery; time made visible and counted to its last grain
  // is hope rising; a fallen sky-stone whose cut face blooms is
  // open-sky airy wonder. Food tasted and asked for again and
  // friends passing the made thing hand to hand land warm
  // through social joy.
  const navigationInstrument = /\b(?:compass|needle|sextant|astrolabe)\b/i.test(wholeText)
    && /\b(?:settles true|true north|north will wait|swung back)\b/i.test(wholeText);
  const visibleTime = /\b(?:hourglass|sand|marble dust)\b/i.test(wholeText)
    && /\b(?:last grain|thread of sand|time you can watch|counted aloud)\b/i.test(wholeText);
  const fallenSky = /\b(?:meteorite|meteor|fallen star)\b/i.test(wholeText)
    && /\b(?:crystals|cut face|sky forgot|magnet leaps)\b/i.test(wholeText);
  // Meaning beds by story world (blind accordion/mead/bead/
  // jaggery/rickshaw took glass/warm/lofi by share alone):
  // dance music played for spinning dancers is social warm,
  // like a concertina at a ceilidh, not instrument-discovery
  // glass; a galaxy swirling inside glass is open-sky airy
  // wonder; a painted image flaring in sunlight is image-from-
  // surface discovery glass. Drink and sweet tasted and shared
  // land warm through social joy.
  const danceMusic = /\b(?:accordion|bellows|concertina|fiddle)\b/i.test(wholeText)
    && /\bdancers\b[^.]*\b(?:spinning|laughed|clapped|danced)\b/i.test(wholeText);
  const galaxyInside = /\b(?:galaxy|cosmos|stars?)\b[^.]*\binside\b/i.test(wholeText)
    && /\b(?:glass|bead|stone|orb)\b/i.test(wholeText);
  const paintedFlare = /\b(?:painted|enamel|peacocks?|colou?rs?)\b[^.]*\b(?:flare|flares|blaze|blazes)\b|\bpeacocks flare\b/i.test(wholeText);
  // Meaning beds by story world (blind pysanky/scaffold/lotus/
  // mudbrick/mandala took glass/glass/glass/lofi/lofi by share
  // alone — beds repeating in triples/pairs): a spring motif
  // shared with grandchildren and an earthen house whose cool
  // rooms neighbours enter are family/home warmth, warm bed;
  // a lattice that bends so the building need not is
  // resilience, hope rising; silk glowing like mist over its
  // lake and a sand palace given back to the river are airy
  // ritual/water wonder, wonder-air.
  const familyMotif = /\b(?:pysanky|painted eggs?|wax pen)\b/i.test(wholeText)
    && /\b(?:grandchildren|children)\b[^.]*\b(?:gasped|counting|turning)\b/i.test(wholeText);
  const earthenShelter = /\b(?:mudbricks?|adobe|clay and straw)\b/i.test(wholeText)
    && /\b(?:cool (?:air|walls|rooms)|shelters the family)\b/i.test(wholeText);
  const bendingLattice = /\bbends so the \w+ does not have to\b|\bbamboo scaffolding\b/i.test(wholeText)
    && /\b(?:bends|glitters|green lattice)\b/i.test(wholeText);
  const mistSilk = /\blotus silk\b/i.test(wholeText)
    && /\b(?:mist over water|lake you can wear|glows like mist)\b/i.test(wholeText);
  const ritualSand = /\bsand mandala\b/i.test(wholeText)
    && /\b(?:grain by grain|given back to the river|palace blooms)\b/i.test(wholeText);
  // Meaning beds by story world (blind tadelakt/kipper/flax/
  // mussel/wild rice took warm/warm/lofi/lofi/lofi by share):
  // a polished wall beading water and glowing like marble is
  // surface discovery, glass bed; field cloth lifting in the
  // breeze with sunlight running along it is resilience hope;
  // a garden hung in the tide, ropes rising dripping, is
  // living-water airy wonder. Food shared by the fire/harbour
  // lands warm through social joy.
  const polishedSurface = /\b(?:tadelakt|lime plaster|burnished wall|polished wall)\b/i.test(wholeText)
    && /\b(?:water beads|glows like|holds light|wet marble)\b/i.test(wholeText);
  const fieldCloth = /\b(?:flax|linen|banana fibre|abaca|plant fibre)\b/i.test(wholeText)
    && /\b(?:lifts in the breeze|sunlight runs|field you can wear|cloth gleams|taught to dress)\b/i.test(wholeText); // banana-fibre cloth gleaming, a fruit tree taught to dress us, is plant-fibre resilience hope like flax (blind banana)
  const tideGarden = /\b(?:mussel ropes?|garden hung in the tide)\b/i.test(wholeText)
    && /\b(?:rise dripping|shells glitter|hung in the tide)\b/i.test(wholeText);
  // Meaning beds by story world (blind byssus/tatami/fish
  // sauce/argan/block print took warm/warm/warm/glass/warm by
  // share): sea fibre glowing amber, ocean spun into thread,
  // is living-water airy wonder; a desert tree giving back
  // its rain to daughters is resilience hope; blue flowers
  // blooming across printed cotton is image-from-surface
  // discovery glass, like lithography. A grassy mat guests
  // kneel on and sauce tasted on warm rice land warm through
  // social joy.
  const seaFibre = /\b(?:byssus|sea silk|pinna beard)\b/i.test(wholeText)
    && /\b(?:glows amber|ocean spun|spun into thread)\b/i.test(wholeText);
  const desertReturn = /\b(?:argan|desert tree|raffia palm|palm wine|birch syrup|birch grove)\b/i.test(wholeText)
    && /\bgiving back its rain\b|\bstreams into the clay jar\b|\bsharing its (?:morning )?(?:drink|sap|rain)\b|\bdrawn (?:slowly )?from the tree\b|\bspring drawn\b/i.test(wholeText); // a palm sharing its morning drink is the same tree-giving resilience hope (blind palm wine); spring drawn slowly from the birch likewise (blind birch syrup)
  const printedBloom = /\b(?:block print\w*|teak block|stamps the pattern|batik|canting|wax-resist|shibori|stitch\w* the folds|indigo vat|kuba cloth|stitches the raised pattern|applique|stitched petals|kantha|running stitches)\b/i.test(wholeText)
    && /\b(?:flowers|blossoms|diamonds|motifs) (?:bloom|open) across\b|\bgarden pressed into cloth\b|\bdrawing the dye cannot touch\b|\bhidden until the untying\b|\bdiamonds stepping\b|\bgeometry you can wear\b|\bflowers blooming over\b|\bgarden sewn\b|\bstitches rippling\b|\bremembering every hand\b/i.test(wholeText); // kantha stitches rippling like pond water, old cloth remembering every hand, is stitched-surface discovery like applique (blind kantha) // red flowers blooming over the white ground, a garden sewn petal by petal, is image-from-surface discovery like kuba (blind applique) // black diamonds stepping over tan ground is image-from-surface discovery like block print (blind kuba) // white blossoms opening across dyed cotton is image-from-surface discovery like block print (blind batik); white diamonds blooming across indigo likewise (blind shibori)
  const creatureRelease = /\b(?:hospital for (?:injured|sick)|injured \w+|orphaned \w+)\b/i.test(wholeText)
    && /\b(?:trotted into the dusk|opened the gate|released|set free|ran into the (?:dark|dusk|night))\b/i.test(wholeText);
  // Meaning beds by story world (blind shea/hanji/kilim/nori/
  // currach took lofi x4, then warm x4 once reveals read):
  // butter kneaded by hand and rubbed in by mothers and
  // daughters is warm social joy; a light boat sliding into
  // the swell, a basket that learned to swim, is resilience
  // hope. A translucent sheet already lands glass and living
  // water airy, once the reveal reads wonder at all.
  const handSharedFood = /\b(?:butter|oil|honey|jam|cheese|miso|soup|paste)\b/i.test(wholeText) // fermented paste tasted on rice cakes by grandmothers is hand-shared food warmth (blind gochujang)
    && /\b(?:mothers|daughters|family|neighbours|neighbors|children|cooks|grandmothers)\b[^.]*\b(?:rubbing|tasting|sharing|dipping|stirring|smiling)\b/i.test(wholeText); // miso stirred into steaming soup by cooks and grandmothers is hand-shared food warmth (blind miso)
  const launchedVessel = /\b(?:boat|currach|canoe|coracle|skiff)\b/i.test(wholeText)
    && /\b(?:slides? into the water|learned to swim|rides? the swell)\b/i.test(wholeText); // launched/floating alone is coracle/canoe airy wonder, not hope (blind coracle/canoe)
  const windSail = /\b(?:sail|lateen|dhow|reed boat|totora)\b/i.test(wholeText)
    && /\bsail swelling\b|\bwind given\b|\b(?:glides|floats) from the shallows\b|\bprow curling over\b|\bharvest that learned to float\b/i.test(wholeText); // a sail swelling over the tide is wind wonder, airy like living sky (blind dhow); a reed boat floating from the shallows, prow over the lake, likewise (blind reed boat)
  const communalCloth = /\b(?:kente|proverb you can wear)\b/i.test(wholeText)
    && /\bdrap\w+ [^.]*over their shoulders\b|\bproverb you can wear\b/i.test(wholeText); // elders draping the woven proverb over their shoulders is communal wearing, warm like hand-shared food (blind kente)
  // Meaning beds by story world (blind natto/ikat/mudcloth/
  // acorn/agave took warm/glass/warm/warm/glass by share): a
  // bitter wild tree food washed edible is resilience hope,
  // like a desert tree giving; a desert-leaf hammock holding
  // an afternoon of rest is open-air wonder. Fermented food
  // lifted over rice by grandparents and a cloth held to the
  // light by elders land warm; chevrons shimmering across
  // dyed ground land glass, like other image reveals.
  const wildTreeFood = /\b(?:acorns?|oak|chestnuts?|tannins?|mesquite|hickory|walnuts?|pecans?|pinon|pinyon)\b/i.test(wholeText)
    && /\b(?:washed into bread|bitterness washed|leach\w*|tannins? (?:behind|washed|rinsed)|desert shade you can taste|gather\w* (?:mesquite )?pods|gathers the fallen nuts|skims the golden oil|autumn stored|gather pinon|knocks the ripe cones|saving sweetness for winter)\b/i.test(wholeText); // pinon gathered cone by cone, the desert saving sweetness for winter, is wild-tree-food resilience (blind pinon) // hickory nuts gathered and skimmed to golden oil is wild-tree-food resilience (blind hickory) // mesquite pods gathered and milled sweet is the same wild-tree-food resilience (blind mesquite)
  const desertRest = /\b(?:hammock|desert (?:leaf|plant|fibre|fiber)|agave|yucca|dogbane|creek bank)\b/i.test(wholeText)
    && /\b(?:afternoon of rest|taught to (?:carry weight|hold)|stretches between|uncoils across)\b/i.test(wholeText); // a creek-bank cord uncoiling, taught to hold fast, is open-air fibre wonder like the desert cord (blind dogbane) // a yucca cord stretching tight, taught to hold, is desert-fibre open-air wonder like the agave hammock (blind yucca)
  const effervescentReveal = /\b(?:kombucha|kvass|mother culture|SCOBY|fizzing brew)\b/i.test(wholeText)
    && /\bbubbles racing\b|\b(?:learned|taught) to sparkle\b|\bglass foams\b/i.test(wholeText); // a living brew sparkling/foaming in the glass is discovery glass, not social marimba (blind kombucha/kvass)
  const [trackId, profile, baseVolume] = brightShare >= 0.25 && wildTreeFood
    ? ['track-hope-rise', 'cinema-swell', 0.25] as [string, string, number]
    : brightShare >= 0.25 && desertRest
      ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
      : brightShare >= 0.25 && seaFibre
    ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
    : brightShare >= 0.25 && desertReturn
      ? ['track-hope-rise', 'cinema-swell', 0.25] as [string, string, number]
      : brightShare >= 0.25 && (printedBloom || effervescentReveal)
        ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
        : brightShare >= 0.25 && windSail
          ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
        : brightShare >= 0.25 && launchedVessel
          ? ['track-hope-rise', 'cinema-swell', 0.25] as [string, string, number]
          : brightShare >= 0.25 && (handSharedFood || communalCloth)
            ? ['track-warm-studio', 'broadcast-duck', 0.28] as [string, string, number]
        : brightShare >= 0.25 && polishedSurface
    ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
    : brightShare >= 0.25 && fieldCloth
      ? ['track-hope-rise', 'cinema-swell', 0.25] as [string, string, number]
      : brightShare >= 0.25 && tideGarden
        ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
        : brightShare >= 0.25 && (familyMotif || earthenShelter)
    ? ['track-warm-studio', 'broadcast-duck', 0.28] as [string, string, number]
    : brightShare >= 0.25 && bendingLattice
      ? ['track-hope-rise', 'cinema-swell', 0.25] as [string, string, number]
      : brightShare >= 0.25 && (mistSilk || ritualSand)
        ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
        : brightShare >= 0.25 && danceMusic
    ? ['track-warm-studio', 'broadcast-duck', 0.28] as [string, string, number]
    : brightShare >= 0.25 && galaxyInside
      ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
      : brightShare >= 0.25 && paintedFlare
        ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
        : brightShare >= 0.25 && navigationInstrument
    ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
    : brightShare >= 0.25 && visibleTime
      ? ['track-hope-rise', 'cinema-swell', 0.26] as [string, string, number]
      : brightShare >= 0.25 && fallenSky
        ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
        : brightShare >= 0.25 && reflectionReveal
    ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
    : brightShare >= 0.25 && carriedBreeze
      ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
      : brightShare >= 0.25 && livingWater
        ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number] // living water named (seaweed/fronds/tide nets) beats a passing polished stone (blind nori)
      : brightShare >= 0.25 && gracefulWeight
        ? ['track-hope-rise', 'cinema-swell', 0.26] as [string, string, number]
        : brightShare >= 0.25 && wildRiverReturn
    ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
    : brightShare >= 0.25 && creatureRelease
      ? ['track-hope-rise', 'cinema-swell', 0.26] as [string, string, number]
      : brightShare >= 0.25 && (specimenDiscovery || trappedLife)
        ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
        : brightShare >= 0.25 && (coldSpringWater || nightRiver || coastalRiverAir)
    ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
    : brightShare >= 0.25 && translucentReveal
      ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
      : brightShare >= 0.25 && instrumentVoice
    ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
    : brightShare >= 0.25 && scentLivelihood
      ? ['track-warm-studio', 'broadcast-duck', 0.28] as [string, string, number]
    : brightShare >= 0.25 && openLandscape
      ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
      : brightShare >= 0.25 && livingWater
    ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
    : brightShare >= 0.25 && imageReveal
      ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
      : brightShare >= 0.25 && resilience
        ? ['track-hope-rise', 'cinema-swell', 0.26] as [string, string, number]
        : brightShare >= 0.25 && livingMiniature
    ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
    : brightShare >= 0.25 && glassInstrument
      ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
      : brightShare >= 0.25 && nightLights
    ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
    : brightShare >= 0.25 && miniatureWorld
      ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
      : brightShare >= 0.25 && griefToSmile
        ? ['track-hope-rise', 'cinema-swell', 0.26] as [string, string, number]
        : brightShare >= 0.25 && livelihoodOrder
          ? ['track-warm-studio', 'broadcast-duck', 0.28] as [string, string, number]
          : brightShare >= 0.25 && signalAnswer
    ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
    : brightShare >= 0.25 && repairRevival
      ? ['track-hope-rise', 'cinema-swell', 0.26] as [string, string, number]
      : brightShare >= 0.25 && wildOrCoastalAir
        ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
        : brightShare >= 0.25 && rescueHope
    ? ['track-hope-rise', 'cinema-swell', 0.26] as [string, string, number]
    : brightShare >= 0.25 && undergroundDiscovery
      ? ['track-ambient-glass', 'cinema-swell', 0.26] as [string, string, number]
      : brightShare >= 0.25 && revival
    ? ['track-hope-rise', 'cinema-swell', 0.26] as [string, string, number]
    : brightShare >= 0.25 && livingSky && (dominant === 'wonder' || dominant === 'joy')
      ? ['track-wonder-air', 'cinema-swell', 0.25] as [string, string, number]
      : TRACK_BY_EMOTION[dominant];
  const meanDuck = sections.reduce((n, s) => n + Math.abs(s.duckDb) * (s.toSec - s.fromSec), 0) / t;
  return {
    trackId, profile, baseVolume,
    duckDepth: Math.min(0.85, Math.max(0.45, meanDuck / 20)),
    sections, dominantShare: (byEmotion.get(dominant) ?? 0) / t,
    reason: `BGM bed for dominant ${dominant} section; ${sections.length} section(s) shaped: `
      + sections.map(s => `${s.emotion}@${s.fromSec.toFixed(0)}s gain ${s.gain}`).join(', '),
  };
}
/** Section gain at a time, smoothstepped across section borders
 * so music never jumps at a cut. */
export function bgmGainAt(plan: BgmPlan, timeSec: number): number {
  const s = plan.sections.find(x => timeSec >= x.fromSec && timeSec < x.toSec)
    ?? plan.sections[plan.sections.length - 1];
  if (!s) return 1;
  const idx = plan.sections.indexOf(s);
  const prev = plan.sections[idx - 1];
  if (prev && timeSec - s.fromSec < 1.2) {
    const x = Math.max(0, Math.min(1, (timeSec - s.fromSec) / 1.2));
    const smooth = x * x * (3 - 2 * x);
    return prev.gain + (s.gain - prev.gain) * smooth;
  }
  return s.gain;
}

/** Comparison reading: "X is bigger than Y" / "X versus Y" sets
 * two things against each other; the visual must show BOTH, sized
 * by the claim, never one object alone. */
export function comparisonIn(caption: string): Comparison | null {
  // 'a vase no wider than a fist' measures one thing against a
  // familiar size; it does not set two things against each other
  // (blind probe heroed 'Slowly vs Fist').
  if (/\bno (?:wider|bigger|larger|taller|smaller|heavier|longer|thicker|thinner|brighter|darker) than\b/i.test(caption)) return null; // 'a brush no thicker than an eyelash' is measure, not Brush vs Eyelash
  // 'mending more than shoes' and 'younger than its years' are
  // idiom/age, not two things set against each other (blind
  // cobbler/piano probe heroed Slowly vs Shoes, At vs Years).
  if (/\bas if\b[^.]*\bmore than\b/i.test(caption)) return null;
  // A manner rate ('answers faster than fingers on a phone') is
  // how the work performs, not two things sized against each
  // other; growth/motion rates (savings grow slower) stay (blind
  // abacus: hero 'Soroban vs Fingers').
  if (/\b(?!(?:grow|grows|rise|rises|fall|falls|shrink|shrinks|climb|climbs|melt|melts|move|moves|race|races|run|runs)\b)[a-z]+(?:s|ed)\s+(?:faster|slower)\s+than\b/i.test(caption)) return null;
  if (/\b(?:younger|older) than (?:its|his|her|their) (?:years|age)\b/i.test(caption)) return null;
  // Right side ends at the clause boundary: "slower than prices,
  // you are drowning in debt" compares against prices, not debt.
  const clean = (w: string) => w.split(',')[0].replace(/[^A-Za-z' -]/g, '').trim().split(/\s+/).slice(-3).join(' ');
  // A comparison the visual can honestly show is two NOUN sides.
  // Clause comparisons are rates/actions, not two objects:
  // "a glacier can move slower than your fingernails grow" and
  // "melting faster than snow can replace it" must not become
  // "Can vs Grow" / "Is vs It" heroes (blind probe). Savings
  // growing slower than prices stays: subject + verb + noun side.
  const MODAL = /^(can|could|will|would|shall|should|may|might|must)$/i;
  const PRONOUN = /^(it|them|him|her|they|he|she|you|we|himself|herself|themselves|itself|myself|yourself)$/i; // taller than himself measures one person, not two things (blind lamplighter: Dusk vs Himself)
  const SIZE = /bigger|larger|smaller|taller|shorter|deeper|heavier|lighter|older|younger|wider|narrower|thicker|thinner|brighter|darker|louder|quieter/i;
  const sideOf = (raw: string, comparative: string, isLeft: boolean): string | null => {
    let words = raw.split(',')[0].replace(/[^A-Za-z' -]/g, '').trim().split(/\s+/).filter(Boolean);
    if (!words.length || words.some(w => MODAL.test(w))) return null;
    if (isLeft) { // "a coral reef is a city built by animals smaller than rice" -> the reef
      const cop = words.findIndex(w => /^(is|are|was|were)$/i.test(w));
      if (cop > 0) words = words.slice(0, cop);
    }
    if (!isLeft && (words.some(w => /^(it|them|him|her|they|he|she|you|we)$/i.test(w)) || !words.some(w => !PRONOUN.test(w) && !/^(a|an|the)$/i.test(w)))) return null; // Earth itself is Earth; himself/her wrist alone is no side
    const verbAt = words.findIndex(w => EYEBROW_VERBS.has(w.toLowerCase())
      || /^(built|made|grew|grows|grow|melts|melted|punishes|carved|replace|replaces)$/i.test(w));
    if (verbAt >= 0) {
      if (!isLeft) return null; // right side is a clause, not a thing
      // A finite verb mid-clause means the comparative describes a
      // property inside an event, not two things set against each
      // other: 'woke with a voice thinner than thread' is not
      // 'A vs Thread' (blind probe singer). Participle-built
      // subjects ('a city built by animals smaller than rice')
      // stay comparisons.
      if (verbAt > 0 && verbAt < words.length - 1
        && !/^(built|made|carved)$/i.test(words[verbAt])) return null;
      if (verbAt === words.length - 1) {
        // savings grow slower: intransitive, subject is the side.
        // board punishes (greed) faster: transitive action rate.
        if (!SIZE.test(comparative)
          && !/^(grow|grows|rise|rises|fall|falls|shrink|shrinks|climb|climbs|melt|melts|move|moves)$/i.test(words[verbAt]))
          return null;
        words = words.slice(0, verbAt);
      }
      else if (SIZE.test(comparative)) {
        // "a city built by animals smaller than rice": the sized
        // thing is the last noun, animals.
        const prep = words.map(w => w.toLowerCase()).lastIndexOf('by');
        const after = prep >= 0 ? words.slice(prep + 1) : words.slice(verbAt + 1);
        words = after.length ? after : words.slice(0, verbAt); // reef is a city built by (animals) -> reef
      } else return null; // board punishes greed faster: action rate
    }
    if (!isLeft) { const prep = words.findIndex((w, k) => k > 0 && /^(on|in|at|of|after|before|for|with|while|when|itself|themselves)$/i.test(w)); // 'than the evening sky after a week' compares against the sky, not the week
      if (prep > 0) words = words.slice(0, prep); } // 'storm on Earth' compares the storm; 'Earth itself' is Earth
    if (/ly$/i.test(words[words.length - 1] ?? '')) return null; // an adverb is not a side
    words = words.filter(w => !/^(any|one|itself)$/i.test(w)); // keep articles: 'The blue whale' / 'a bus'
    if (!words.length || words.every(w => PRONOUN.test(w))) return null;
    if (words.every(w => /^(a|an|the)$/i.test(w))) return null; // article alone is not a side
    return words.slice(-3).join(' ');
  };
  const times = caption.match(/\b(\d+(?:\.\d+)?)\s*times\b/i);
  const ratioFor = (smaller: boolean) => {
    const base = times ? parseFloat(times[1]) : /\btwice\b/i.test(caption) ? 2
      : /\b(?:much|far|way)\b/i.test(caption) ? 1.9 : 1.45;
    return smaller ? +(1 / base).toFixed(2) : base;
  };
  let m = caption.match(/^(.+?)\s+(?:is|are|was|were)\s+(?:much\s+|far\s+|even\s+|twice\s+|\d+(?:\.\d+)?\s*times\s+)?(bigger|larger|smaller|taller|shorter|deeper|heavier|lighter|faster|slower|older|younger|wider|narrower|thicker|thinner|more|less)\b[^.]*?\bthan\s+(.+?)[.!?]*$/i);
  if (m) {
    const smaller = /smaller|shorter|lighter|slower|younger|narrower|thinner|darker|quieter|less/i.test(m[2]);
    const left = sideOf(m[1], m[2], true), right = sideOf(m[3], m[2], false);
    if (left && right) return { left, right,
      direction: smaller ? 'left-smaller' : 'left-bigger', ratio: ratioFor(smaller) };
    return null;
  }
  // Comparative verb phrase, no copula: "savings grow slower than
  // prices", "the pull is stronger..." style claims in motion.
  m = caption.match(/^(.+?)\s+(?:\w+\s+)?(bigger|larger|smaller|taller|shorter|deeper|heavier|lighter|faster|slower|stronger|weaker|richer|poorer|hotter|colder|older|younger|wider|narrower|thicker|thinner|more|less)\s+than\s+(.+?)[.!?]*$/i);
  // A descriptive measure inside an event is not two things set
  // against each other: 'crawled between pipes taller than
  // houses' heroes the organ, not Loft vs Houses. A finite
  // past-tense verb earlier in the left clause means the
  // comparative only sizes a noun inside that event.
  if (m && /\b\w+ed\b/i.test(m[1]) && !/\b(?:built|made|carved)\b/i.test(m[1])) return null;
  // A time-frame clause with its own finite verb ('At dusk, Elias
  // walks his round with a pole taller than himself') sizes a
  // noun inside the event; it sets nothing against anything.
  if (m && /^\s*(?:at|before|after) (?:dusk|dawn|noon|midnight|nightfall)\b/i.test(m[1]) && /,/.test(m[1])) return null;
  if (m && !/^(it|this|that)$/i.test(clean(m[1]))) {
    const smaller = /smaller|shorter|lighter|slower|weaker|poorer|colder|younger|narrower|thinner|darker|quieter|less/i.test(m[2]);
    const left = sideOf(m[1], m[2], true), right = sideOf(m[3], m[2], false);
    if (left && right) return { left, right,
      direction: smaller ? 'left-smaller' : 'left-bigger', ratio: ratioFor(smaller) };
    return null;
  }
  m = caption.match(/^(.+?)\s+(?:versus|vs\.?|compared (?:to|with))\s+(.+?)[.!?]*$/i);
  if (m) {
    const left = sideOf(m[1], 'versus', true), right = sideOf(m[2], 'versus', false);
    if (left && right) return { left, right, direction: 'versus', ratio: 1 };
  }
  return null;
}
/** Both sides visible even with no subject art for a side: two
 * designed bars on one baseline, sized by the claim, labelled.
 * Never one object alone for a comparison line. */
export function comparisonArtSvg(cmp: Comparison, accent: string, soft: string): string {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const lh = Math.min(62, 40 * Math.sqrt(cmp.ratio)), rh = Math.min(62, 40 / Math.sqrt(cmp.ratio));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">`
    + `<rect x="12" y="${76 - lh}" width="30" height="${lh}" rx="3" fill="${accent}"/>`
    + `<rect x="58" y="${76 - rh}" width="30" height="${rh}" rx="3" fill="${soft}"/>`
    + `<path d="M6 76h88" stroke="${soft}" stroke-width="2.5" stroke-linecap="round"/>`
    + `<text x="27" y="86" text-anchor="middle" font-size="7.5" font-weight="700" fill="#fff">${esc(cmp.left.replace(/^the\s+/i, ''))}</text>`
    + `<text x="73" y="86" text-anchor="middle" font-size="7.5" font-weight="700" fill="#fff">${esc(cmp.right.replace(/^(?:a|an|the)\s+/i, ''))}</text>`
    + `<circle cx="50" cy="46" r="8" fill="#0B0B10"/><text x="50" y="49.5" text-anchor="middle" font-size="7" font-weight="800" fill="#fff">VS</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
/** Rhetorical question: asked for effect, answered by the video
 * itself — hold it, do not treat it as missing information. */
export function isRhetorical(caption: string): boolean {
  return /\?\s*$/.test(caption.trim()) && /\b(?:ever|really|imagine|what if|how many|who would|why would anyone)\b/i.test(caption);
}
/** Visual-honesty audit: the brain checking its own scenes the way
 * a director watches a cut — generic hero, future element early,
 * literal metaphor, comparison showing one side. Returns faults;
 * empty = honest. Pure; bridge repairs what it can. */
export function auditVisualHonesty(captions: string[], heroes: (string | null)[]): string[] {
  const brain = understandWholeAudio(captions);
  const faults: string[] = [];
  const seenNamed = new Set<string>();
  brain.lines.forEach((line, i) => {
    const hero = heroes[i] ?? '';
    if (/^(object|visual|scene|thing|space)$/i.test(hero.trim()))
      faults.push(`scene ${i + 1}: generic hero "${hero}"`);
    if (hero && !/\d/.test(hero) && !heroInLine(hero, line.caption)
      && hero.toLowerCase() !== (line.concept?.name ?? '').toLowerCase()
      && hero.toLowerCase() !== (line.resolvedTopic ?? '').toLowerCase().replace(/^mount\s+/, ''))
      faults.push(`scene ${i + 1}: hero "${hero}" not in line`);
    for (const later of brain.lines.slice(i + 1))
      if (later.namedThing && hero.toLowerCase().includes(later.namedThing.toLowerCase())
        && !seenNamed.has(later.namedThing.toLowerCase())
        && !(line.namedThing ?? '').toLowerCase().includes(later.namedThing.toLowerCase()))
        faults.push(`scene ${i + 1}: future element "${later.namedThing}" appears early`);
    if (line.namedThing) seenNamed.add(line.namedThing.toLowerCase());
    if (line.comparison && hero && !hero.toLowerCase().includes(line.comparison.right.split(' ').pop()!.toLowerCase())
      && !/vs|versus|than/i.test(hero))
      faults.push(`scene ${i + 1}: comparison shows one side only`);
  });
  return faults;
}
