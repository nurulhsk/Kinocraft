/**
 * shotDirection — shot reasoning for PulseCut (no AI model).
 *
 * A shot is chosen for a reason, not rotated for variety:
 *  close-up for intimate emotion, wide for establishing/place/scale,
 *  detail insert for numbers and telling objects, two-shot for
 *  contrast/comparison, over-shoulder for looking/reading/discovering,
 *  top-down for maps and true scale, medium as the honest default.
 *
 * Continuity is tracked across the script (character / place / prop,
 * pronouns resolve to the last named character), repeated key images
 * return as motifs WITH variation, and the same shot never runs
 * three times in a row unless the script is genuinely travelling
 * through a world (place changing line to line).
 */
import { analyzeIntention } from './sentenceIntention';
import { analyzeFineEmotion } from './emotionDirection';

export interface ShotDirection {
  index: number;
  shot: 'wide-establishing' | 'medium' | 'close-up-emotion' | 'detail-insert'
    | 'two-shot-contrast' | 'over-shoulder' | 'top-down-scale';
  reason: string;
  continuity: {
    character: string | null;
    place: string | null;
    prop: string | null;
    keepFromPrevious: boolean;
  };
  motif: { name: string; occurrence: number; variation: string } | null;
}

type Shot = ShotDirection['shot'];

/* ------------------------------------------------------------ vocabularies */

const PLACES = [
  'sea', 'ocean', 'shore', 'coast', 'beach', 'harbour', 'harbor', 'river',
  'delta', 'village', 'town', 'city', 'forest', 'mangrove forest', 'field',
  'fields', 'pond', 'lake', 'market', 'home', 'house', 'kitchen', 'bedroom',
  'school', 'hospital', 'kingdom', 'empire', 'country', 'land', 'island',
  'mountain', 'valley', 'desert', 'plain', 'road', 'street', 'bridge',
  'port', 'dock', 'boat deck', 'deck', 'garden', 'courtyard', 'temple',
  'palace', 'fort', 'ruins', 'workshop', 'office', 'shop', 'bank', 'farm',
  'shore line', 'shoreline', 'bay', 'cliff', 'cave', 'well', 'ghat',
];
const PROPS = [
  'letter', 'letters', 'photograph', 'photo', 'coin', 'coins', 'key',
  'lamp', 'lamps', 'candle', 'seed', 'seeds', 'net', 'nets', 'boat',
  'boats', 'pot', 'clay pot', 'bill', 'bills', 'phone', 'screen', 'book',
  'map', 'clock', 'watch', 'ring', 'envelope', 'basket', 'bucket', 'rope',
  'anchor', 'sail', 'plough', 'plow', 'ledger', 'account', 'receipt',
  'ticket', 'umbrella', 'lantern', 'mirror', 'door', 'window', 'stair',
  'stairs', 'cup', 'plate', 'grain', 'rice', 'fish', 'goat', 'tree',
  'mangrove', 'mangroves', 'root', 'roots', 'wall', 'embankment', 'dam',
  'well', 'lamp post', 'shoe', 'shoes', 'bag', 'box', 'chest', 'sword',
  'crown', 'throne', 'scroll', 'inscription', 'coin hoard', 'clay lamp',
];
const ROLES = [
  'mother', 'father', 'daughter', 'son', 'girl', 'boy', 'woman', 'man',
  'fisherman', 'fishermen', 'farmer', 'farmers', 'king', 'queen', 'prince',
  'princess', 'shopkeeper', 'teacher', 'student', 'child', 'children',
  'grandmother', 'grandfather', 'widow', 'sailor', 'sailors', 'merchant',
  'merchants', 'worker', 'workers', 'villager', 'villagers', 'family',
  'families', 'traveller', 'traveler', 'stranger', 'friend', 'friends',
  'narrator', 'scientist', 'doctor', 'nurse', 'soldier', 'soldiers',
  'emperor', 'ruler', 'priest', 'poet', 'artist', 'weaver', 'potter',
];
/** Image-nouns that carry motif weight when they return. */
const MOTIF_NOUNS = new Set([
  'sea', 'water', 'wave', 'waves', 'tide', 'light', 'dark', 'darkness',
  'door', 'window', 'letter', 'coin', 'pot', 'leak', 'leaks', 'mangrove',
  'pond', 'lamp', 'seed', 'road', 'house', 'home', 'boat', 'net', 'fish',
  'tree', 'root', 'roots', 'wall', 'shore', 'river', 'field', 'rain',
  'storm', 'fire', 'candle', 'key', 'mirror', 'bridge', 'stair', 'stairs',
  'grain', 'rice', 'salt', 'sand', 'mud', 'stone', 'bell', 'song', 'name',
  'photograph', 'envelope', 'basket', 'anchor', 'sail', 'crown', 'throne',
  'ruin', 'ruins', 'well', 'market', 'village', 'forest', 'island',
]);
const STOP = new Set((
  'the a an and or but if then than that this these those there here where when ' +
  'while with without from into onto over under after before between through ' +
  'about would could should will shall have has had having been being were was ' +
  'are is it its they them their she her he his him we our you your i me my ' +
  'not no never every each other another same more most less many much very ' +
  'just only also still even now once again one two first second thing things ' +
  'way ways time times year years day days people person someone something ' +
  'because so as at by for of on in to up down out off per'
).split(' '));
const VERBISH = /(ing|ed|ly|es)$/;

const lower = (s: string) => s.toLowerCase();
function wordsOf(text: string): string[] {
  return lower(text).replace(/[^a-z\s'-]/g, ' ').split(/\s+/).filter(Boolean);
}
function singular(w: string): string {
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith('sses')) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1);
  return w;
}
/** First vocabulary entry present in the line (longest entries first). */
function findIn(text: string, vocab: readonly string[]): string | null {
  const padded = ` ${lower(text).replace(/[^a-z\s]/g, ' ')} `;
  for (const entry of [...vocab].sort((a, b) => b.length - a.length)) {
    if (padded.includes(` ${entry} `) || padded.includes(` ${entry}s `)) {
      return singular(entry.split(' ').pop() ?? entry);
    }
  }
  return null;
}
const NOT_NAME = /^(January|February|March|April|May|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|The|A|An|She|He|They|It|We|You|But|So|If|When|After|Before|Because|Today|Yesterday|Tomorrow|Beneath|Above|Below|Satellite|Saving|Cut|Oh|Well|Just|How|What|Why|Where|Who|This|That|There|Here|In|On|At|For|With|Without|Every|Each|One|Two|First|Then|Now|Once|Long|Hundred|Never|Always|Still|Again|Finally|Suddenly|Quietly|Slowly|Together|Alone)$/;
/**
 * Names in the whole script: capitalised mid-sentence, or opening a
 * sentence that then refers to her/him by pronoun ("Rina earns more
 * than her father..."). Gerunds and common openers are not names.
 */
function nameCensus(captions: readonly string[]): Set<string> {
  const names = new Set<string>();
  for (const text of captions) {
    const tokens = text.split(/\s+/);
    tokens.forEach((token, i) => {
      const clean = token.replace(/[^A-Za-z'-]/g, '');
      if (!/^[A-Z][a-z]{2,}$/.test(clean) || NOT_NAME.test(clean)) return;
      if (i > 0) names.add(clean);
      else if (!/ing$/i.test(clean) && /\b(she|he|her|his|him)\b/i.test(text)) {
        names.add(clean);
      }
    });
  }
  return names;
}
function properName(text: string, names: Set<string>): string | null {
  for (const token of text.split(/\s+/)) {
    const clean = token.replace(/[^A-Za-z'-]/g, '');
    if (names.has(clean)) return clean;
  }
  return null;
}

/* ----------------------------------------------------------------- scoring */

interface Candidate { shot: Shot; score: number; reason: string }

function candidatesFor(
  text: string, index: number, total: number,
  intention: string, emotion: string, intensity: number,
  intentionHinted = false,
): Candidate[] {
  const t = lower(text);
  const out: Candidate[] = [];
  const add = (shot: Shot, score: number, reason: string) => {
    if (score > 0) out.push({ shot, score, reason });
  };

  const place = findIn(text, PLACES);
  const prop = findIn(text, PROPS);
  const hasNumber = /\d/.test(text) ||
    /\b(hundred|hundreds|thousand|thousands|million|millions|billion|percent|per cent|half|double|twice|dozens?)\b/.test(t);
  const money = /(\$|₹|£|€|\b(rupees?|dollars?|taka|price|cost|bill|debt|salary|rent|fee|fees|charge|charges|account|budget)\b)/.test(t);
  const intimate = /\b(heart|tears?|smil\w+|laugh\w*|whisper\w*|face|eyes|hands?|breath|voice|remember\w*|memory|miss\w*|alone|lonely|grief|love\w*|afraid|fear|hope\w*|dream\w*|cry\w*|weep\w*)\b/.test(t);
  const contrast = intention === 'contrast' ||
    /\b(but|however|yet|although|while|whereas|instead|rather than|more than|less than|richer|poorer|stronger|weaker|versus|vs\.?)\b/.test(t);
  const looking = /\b(look|looks|looking|watch|watching|read|reading|stare|staring|gaze|gazing|screen|map|photograph|letter|ledger|list|listed|shows|showed)\b/.test(t);
  const scale = /\b(map|satellite|from above|aerial|whole (country|coast|delta|planet|world|kingdom|empire)|across the (country|land|sea|coast|delta)|thousands of|millions of|kilometres|kilometers|miles|hectares|acres|pattern across)\b/.test(t);
  const vast = /\b(vast|endless|immense|whole|entire|horizon|landscape|kingdom|empire|century|centuries|generations|world)\b/.test(t);
  const journey = /\b(travel|travelled|traveled|journey|sailed|sailing|crossed|crossing|arrived|reached|left for|set out|voyage)\b/.test(t);

  // Wide: opening place, geography, history, scale of a world.
  let wide = 0;
  const wideWhy: string[] = [];
  if (index === 0 && place) { wide += intentionHinted ? 2.4 : 4; wideWhy.push(`opening establishes the ${place}`); }
  if (place && (vast || journey)) { wide += 2.5; wideWhy.push(`place and scale (${place}) need room`); }
  if (/\b(years ago|century|centuries|in \d{3,4}|ancient|once,|long ago)\b/.test(t)) {
    wide += 2; wideWhy.push('history opens wide before it narrows');
  }
  if (journey) { wide += 1.5; wideWhy.push('journey line: show the world being crossed'); }
  if (index === total - 1 && total > 2 && (place || vast)) {
    wide += 1.2; wideWhy.push('closing line widens to the whole place');
  }
  add('wide-establishing', wide, wideWhy.join('; ') || 'establishing geography');

  // Top-down: true scale / pattern / map logic beats a pretty wide.
  add('top-down-scale', scale ? 4 : 0,
    'scale/map line: read the pattern from above, not at eye level');

  // Two-shot: contrast needs both sides in frame together — unless
  // the contrast is inside one person ("hopeful, but afraid"), which
  // is a close-up, not two subjects.
  const innerContrast = contrast && intimate &&
    !/\b(more than|less than|richer|poorer|stronger|weaker|versus|vs\.?)\b/.test(t);
  add('two-shot-contrast',
    contrast ? (innerContrast ? 1.7 : intention === 'contrast' ? 3.6 : 2.8) : 0,
    'contrast/comparison: both sides must share the frame');

  // Detail insert: numbers and telling objects are read, not watched.
  let detail = 0;
  const detailWhy: string[] = [];
  if (hasNumber) { detail += 2.6; detailWhy.push('number/quantity line: insert makes it legible'); }
  if (money && (hasNumber || prop)) { detail += 2.0; detailWhy.push('money made concrete in an object'); }
  if (prop && /\b(small|tiny|single|one|each|every|dozens?|hundred|broken|empty|full|cracked)\b/.test(t)) {
    detail += 1.6; detailWhy.push(`telling object (${prop}) carries the point`);
  }
  if (intention === 'reveal' && prop) { detail += 2.0; detailWhy.push(`revealed object (${prop}) in insert`); }
  add('detail-insert', detail, detailWhy.join('; ') || 'detail insert');

  // Over-shoulder: we look WITH the character at what they read/see.
  add('over-shoulder',
    looking && (intention === 'reveal' || intention === 'question' || prop || /\b(screen|map|letter|ledger|list)\b/.test(t))
      ? 2.9 : 0,
    'looking/reading line: over the shoulder, sharing the discovery');

  // Close-up: intimate or high-intensity emotion, a face carrying it.
  let close = 0;
  const closeWhy: string[] = [];
  if (intensity >= 0.62) { close += 2.6; closeWhy.push(`high emotional intensity (${intensity.toFixed(2)})`); }
  else if (intensity >= 0.48 && intimate) { close += 1.8; closeWhy.push('intimate emotion at real strength'); }
  const personHere = /\b(she|he|her|his|they|mother|father|girl|boy|woman|man|child|children|family|families|villagers|workers|fishermen|farmers|i)\b/.test(t);
  const faceIntimate = /\b(heart|tears?|smil\w+|laugh\w*|whisper\w*|face|eyes|voice|cry\w*|weep\w*|alone|lonely|grief)\b/.test(t);
  if (intimate && personHere) {
    close += 1.4; closeWhy.push('a person\'s feeling is the subject');
  }
  // No person, no face to close on: a strong fact is not a close-up.
  // Intensity alone (broken pots, dark mud) is not a face either.
  if (!personHere && !intimate) close = Math.min(close, 0.8);
  else if (!faceIntimate && !intimate) close = Math.min(close, 1.2);
  else if (!faceIntimate) close = Math.min(close, 2.2);
  if (['sorrow', 'fear', 'love', 'joy'].includes(emotion) && intensity >= 0.45) {
    close += 1; closeWhy.push(`${emotion} reads on a face, not a landscape`);
  }
  add('close-up-emotion', close, closeWhy.join('; ') || 'close on the feeling');

  // Medium: the honest default for action/dialogue/explanation;
  // hands-on work (cleaning, building, carrying) is watched, not
  // closed on, however strong the surrounding feeling.
  const working = /\b(cleaning|cleaned|lifting|lifted|carrying|carried|building|built|digging|dug|planting|planted|repairing|cooking|washing|mending|rowing|harvesting|helped clean|helping)\b/.test(t);
  add('medium', working ? 2.7 : 1.6,
    working ? 'hands-on work watched at working distance'
      : intention === 'cause' ? 'cause/mechanism explained at working distance'
      : intention === 'warning' ? 'warning held at working distance, consequence visible'
      : 'action/explanation at working distance');

  return out.sort((a, b) => b.score - a.score);
}

const isJourneyLine = (text: string): boolean =>
  /\b(travel|travelled|traveled|journey|sailed|sailing|crossed|crossing|arrived|reached|set out|voyage|across|through|from .+ to)\b/i.test(text) ||
  findIn(text, PLACES) !== null;

/* ------------------------------------------------------------------- motif */

function motifNounsOf(text: string): string[] {
  const out: string[] = [];
  for (const raw of wordsOf(text)) {
    const w = singular(raw.replace(/['-]/g, ''));
    if (w.length < 3 || STOP.has(w) || STOP.has(raw)) continue;
    if (MOTIF_NOUNS.has(w) || MOTIF_NOUNS.has(raw)) { out.push(w); continue; }
    // General repeated content noun: not verb/adverb-shaped.
    if (w.length >= 4 && !VERBISH.test(raw) && !STOP.has(w)) out.push(w);
  }
  return out;
}

const STATE_WORDS = [
  'empty', 'full', 'broken', 'cracked', 'dark', 'bright', 'quiet', 'loud',
  'clean', 'dirty', 'dry', 'wet', 'rising', 'falling', 'gone', 'lost',
  'returning', 'returned', 'open', 'closed', 'locked', 'old', 'new',
  'small', 'vast', 'still', 'moving', 'safe', 'dangerous', 'alive', 'dead',
  'warm', 'cold', 'golden', 'grey', 'gray', 'green', 'red',
];
function stateNear(text: string, noun: string): string | null {
  const ws = wordsOf(text).map(singular);
  const at = ws.indexOf(noun);
  if (at < 0) return null;
  for (let d = 1; d <= 3; d++) {
    for (const j of [at - d, at + d]) {
      if (ws[j] && STATE_WORDS.includes(ws[j])) return ws[j];
    }
  }
  return null;
}

/* ------------------------------------------------------------------- main */

export function directShots(
  captions: readonly string[],
  hints?: readonly { intention?: string; emotion?: string; intensity?: number }[],
): ShotDirection[] {
  const list = (Array.isArray(captions) ? captions : [])
    .map((c) => (typeof c === 'string' ? c : ''));
  if (list.length === 0) return [];

  // Fine emotion supplies intensity/emotion when hints do not.
  const fine = analyzeFineEmotion(list);

  // Motif census: a key image must genuinely return (>= 2 lines).
  const census = new Map<string, number[]>();
  list.forEach((text, i) => {
    for (const noun of new Set(motifNounsOf(text))) {
      const arr = census.get(noun) ?? [];
      arr.push(i);
      census.set(noun, arr);
    }
  });
  const motifCount = new Map<string, number>();
  const motifFirstState = new Map<string, string | null>();
  const motifFirstValence = new Map<string, number>();

  const names = nameCensus(list);
  let lastCharacter: string | null = null;
  let prevHadSubject = false;
  let lastPlace: string | null = null;
  let lastProp: string | null = null;
  const chosen: Shot[] = [];

  return list.map((text, index) => {
    const hint = hints?.[index];
    const intention = hint?.intention ??
      analyzeIntention(text, { captions: list, index }).intention;
    const emotion = hint?.emotion ?? fine[index].primary;
    const intensity = typeof hint?.intensity === 'number' && Number.isFinite(hint.intensity)
      ? Math.min(1, Math.max(0, hint.intensity))
      : fine[index].intensity;

    const ranked = candidatesFor(text, index, list.length, intention, emotion, intensity, hint?.intention !== undefined);
    let pick = ranked[0];

    /* Never the same shot three times running — unless the script is
       travelling through a world (wide shots, place changing), where
       repetition IS the journey. */
    const prevTwo = chosen.slice(-2);
    if (prevTwo.length === 2 && prevTwo[0] === pick.shot && prevTwo[1] === pick.shot) {
      const worldJourney = pick.shot === 'wide-establishing' &&
        [list[index - 2], list[index - 1], text].every(isJourneyLine);
      if (!worldJourney) {
        const alternative = ranked.find((c) => c.shot !== pick.shot) ??
          { shot: 'medium' as Shot, score: 0, reason: 'working distance' };
        pick = {
          ...alternative,
          reason: `${alternative.reason}; varied to avoid ${pick.shot} three times running`,
        };
      }
    }
    chosen.push(pick.shot);

    /* Continuity: explicit names/roles/places/props update the tracked
       world; pronouns and continuation words keep it. A newly named
       different place breaks continuity honestly. */
    const named = properName(text, names);
    const role = findIn(text, ROLES);
    const placeHere = findIn(text, PLACES);
    const propHere = findIn(text, PROPS);
    const pronounLed = /^\s*(she|he|they|it|her|his|their)\b/i.test(text) ||
      /\b(she|he|they)\b/i.test(text);
    const character = named ?? role ??
      (pronounLed ? lastCharacter : null);
    const place = placeHere ?? lastPlace;
    const prop = propHere ?? lastProp;
    // Narrowing village -> pond -> kitchen is the same world, not a
    // break. Only a jump between large places with travel/time
    // markers breaks continuity honestly.
    const MACRO = new Set(['sea', 'ocean', 'city', 'town', 'kingdom', 'empire',
      'country', 'island', 'desert', 'mountain', 'valley', 'delta', 'coast']);
    const hardBreak = placeHere !== null && lastPlace !== null &&
      placeHere !== lastPlace && MACRO.has(placeHere) && MACRO.has(lastPlace) &&
      /\b(travel\w*|journey|sailed|crossed|arrived|years later|meanwhile|another|far away)\b/i.test(text);
    const continuation = /\b(then|still|again|there|now|next|after that|meanwhile)\b/i.test(text);
    const prevNouns = index > 0 ? new Set(motifNounsOf(list[index - 1])) : new Set<string>();
    const sharedNoun = motifNounsOf(text).some((n) => prevNouns.has(n));
    const shared = sharedNoun ||
      (intention === 'cause' && lastPlace !== null) ||
      (character !== null && character === lastCharacter) ||
      (placeHere !== null && placeHere === lastPlace) ||
      (propHere !== null && propHere === lastProp) ||
      (pronounLed && (lastCharacter !== null || prevHadSubject || lastProp !== null)) ||
      (placeHere === null && lastPlace !== null && (continuation || pronounLed || propHere !== null)) ||
      (continuation && (lastPlace !== null || lastCharacter !== null));
    const keepFromPrevious = index > 0 && !hardBreak && shared;
    prevHadSubject = character !== null || pronounLed;
    if (character) lastCharacter = character;
    if (placeHere) lastPlace = placeHere;
    if (propHere) lastProp = propHere;

    /* Motif: the most-returning key noun in this line, from its
       second appearance on, with how it has changed. */
    let motif: ShotDirection['motif'] = null;
    const present = [...new Set(motifNounsOf(text))]
      .filter((n) => (census.get(n)?.length ?? 0) >= 2)
      .sort((a, b) =>
        (census.get(b)!.length - census.get(a)!.length) ||
        (MOTIF_NOUNS.has(b) ? 1 : 0) - (MOTIF_NOUNS.has(a) ? 1 : 0) ||
        a.localeCompare(b));
    if (present.length > 0) {
      const name = present[0];
      const occurrence = (motifCount.get(name) ?? 0) + 1;
      motifCount.set(name, occurrence);
      const state = stateNear(text, name);
      if (occurrence === 1) {
        motifFirstState.set(name, state);
        motifFirstValence.set(name, fine[index].valence);
      } else {
        const firstState = motifFirstState.get(name) ?? null;
        const valenceShift = fine[index].valence - (motifFirstValence.get(name) ?? 0);
        let variation: string;
        if (state && firstState && state !== firstState) {
          variation = `the ${name} returns ${state}, where it was ${firstState} before`;
        } else if (state && !firstState) {
          variation = `the ${name} returns, now ${state}`;
        } else if (valenceShift <= -0.3) {
          variation = `the ${name} returns under a darker feeling than its first appearance`;
        } else if (valenceShift >= 0.3) {
          variation = `the ${name} returns under a brighter, more hopeful feeling`;
        } else if (/\b(not|never|no longer|without|gone|lost|empty)\b/i.test(text)) {
          variation = `the ${name} returns diminished or denied`;
        } else {
          variation = `the ${name} returns, reframed by what has happened since`;
        }
        motif = { name, occurrence, variation };
      }
    }

    return {
      index,
      shot: pick.shot,
      reason: pick.reason,
      continuity: { character, place, prop, keepFromPrevious },
      motif,
    };
  });
}
