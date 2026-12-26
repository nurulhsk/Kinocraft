import { D, L, type Composition, type HeroFn } from './sentenceDraw';
import { HEROES_A } from './sentenceHeroesA';
import { HEROES_B } from './sentenceHeroesB';
import { HEROES_C } from './sentenceHeroesC';
import type { VectorPath } from './vectorForge';
import { analyzeIntention, type IntentionContext, type SentenceIntention } from './sentenceIntention';
import { analyzeDiscourse } from './scriptDiscourse';
import { editorialIsNegated } from './editorialLanguage';
import type { SemanticVisualAnchor } from './semanticVisualBeats';
import { detailForSentence, drawDetail, type DetailKind } from './sentenceDetails';
import { drawSetting, settingsForHero, type SceneSetting } from './sentenceSettings';
import { styleForScript, styleForScene, type StyleProfile } from './sentenceStyle';
import { drawPerson, personFromText } from './drawingPeople';
import { heroDetailPaths } from './drawingHeroDetail';
import { cloudBank, designedTree, groundTexture } from './drawingEnvironment';
import { designedPaletteForSetting, focalGrain, withoutSparkleNoise, type EmotionGrade } from './drawingTexture';
import { drawForegroundFrame, framingForSetting } from './drawingComposition';

export type { SceneSetting };
export type CameraShot = 'medium' | 'wide' | 'close-up' | 'over-shoulder' | 'top-down' | 'low-angle';
const CAMERAS: CameraShot[] = ['wide', 'close-up', 'over-shoulder', 'top-down', 'low-angle'];

export { analyzeIntention };
export type { SentenceIntention, IntentionContext };

/**
 * General sentence illustration engine (owner verdict 2026-12-22):
 * only the "clean" audio came out right; every other audio collapsed to
 * the same seeded fallback image in different colours. That is rejected.
 * Here every sentence is matched by MEANING (weighted subject + verb +
 * object patterns, not one keyword) to a designed hero composition, and
 * layout / setting / hero variant rotate structurally — a recolour of
 * the same composition never counts as a different scene (see QC below).
 */

export const HEROES: Record<string, HeroFn> = { ...HEROES_A, ...HEROES_B, ...HEROES_C };

type CoarseSetting = 'meadow' | 'interior' | 'night' | 'ocean' | 'city' | 'field' | 'space' | 'stage';
export type Setting = SceneSetting;

export interface GeneralMatch {
  family: string;      // hero key, or 'abstract-<motif>' when unmatched
  hero: string | null;
  setting: CoarseSetting;
  score: number;
  people: boolean;     // sentence is about people acting/speaking
  sourceAnchor?: string; // exact matched words; never borrowed from style metadata
}

type Rule = [hero: string, setting: CoarseSetting, rx: RegExp, weight: number];

const R: Rule[] = [
  // money / business / economy
  ['money-coins', 'stage', /\b(money|rupee|rupees|dollar|dollars|cash|coin|coins|wealth|rich|poor|poverty|income|salary|wage|wages|debt|loan|price|cost|expensive|cheap|pay|paid|payment|earn|earns|earned|savings|save money|saving|borrow\w*|grocer\w*|leak\w*|subscription\w*|charges|orders|rent|fees|spent|spending|budget|fortune|bill|bills|account empties)\b/i, 3],
  ['bank', 'city', /\b(bank|banks|banking|account|deposit|interest rate|central bank)\b/i, 4],
  ['chart-growth', 'stage', /\b(grow|grows|growth|rise|rises|rising|rose|increase|increases|increased|surge|boom|profit|profits|revenue|sales|market|markets|stock|stocks|share|shares|invest|investment|economy|economic|gdp|inflation|percent|percentage|million|billion|trillion)\b/i, 3],
  ['chart-fall', 'stage', /\b(fall|falls|falling|fell|drop|drops|dropped|decline|declines|crash|crisis|recession|loss|losses|collapse|collapsed|shrink|unemployment|jobless)\b/i, 3],
  ['briefcase-office', 'interior', /\b(job|jobs|office|work|working|career|business|company|companies|corporation|corporate|startup|entrepreneur|meeting|boss|employee|employees)\b/i, 2],
  ['handshake', 'stage', /\b(deal|agreement|agree|agreed|partner|partnership|trade|treaty|promise|promised|trust|contract)\b/i, 3],
  ['worker-tools', 'field', /\b(worker|workers|labour|labor|build|builds|built|building|construct|construction|repair|factory worker|engineer|mechanic|craft|make|makes|made|manufactur\w+)\b/i, 2],
  // politics / power / history / justice / war
  ['crown', 'stage', /\b(king|queen|royal|empire|emperor|throne|dynasty|monarch|prince|princess|palace)\b/i, 4],
  ['parliament', 'city', /\b(government|parliament|election|elections|vote|votes|voting|minister|prime minister|president|politic\w+|democracy|policy|policies|lawmakers|assembly|constitution)\b/i, 3],
  ['justice-scales', 'interior', /\b(court|judge|justice|law|laws|legal|trial|verdict|guilty|innocent|rights|freedom|equality|protest|protests)\b/i, 3],
  ['soldier-shield', 'field', /\b(war|wars|army|soldier|soldiers|battle|attack|attacks|weapon|weapons|military|defence|defense|enemy|fight|fighting|conflict|violence|killed|border)\b/i, 3],
  ['monument-history', 'meadow', /\b(history|historical|ancient|century|centuries|ruins|monument|heritage|civilization|civilisation|independence|freedom fighter|old times|the past|years ago)\b/i, 3],
  ['clock-time', 'stage', /\b(clock|hour|hours|minute|minutes|wait|waiting|deadline)\b/i, 2],
  ['key-lock', 'stage', /\b(secret|secrets|hidden|lock|locked|unlock|key|keys|password|privacy|private|safe|safety|secure|security|closed|open the door)\b/i, 3],
  ['map-globe', 'stage', /\b(world|globe|global|country|countries|nation|nations|map|maps|international|across|everywhere|earth|planet)\b/i, 2],
  ['bridge', 'ocean', /\b(bridge|connect|connects|connected|connection|link|links|between|across the river|join|joined|together)\b/i, 2],
  ['lighthouse', 'ocean', /\b(lighthouse|guide|guidance|direction|lost|find the way|hope|signal|warning|danger|dangerous|risk|risks)\b/i, 2],
  // science / space / technology
  ['rocket', 'space', /\b(rocket|spacecraft|launch|launched|mission to|orbit|astronaut|space station|mars|moon landing)\b/i, 4],
  ['planet', 'space', /\b(planet|planets|mars|venus|jupiter|saturn|moon|stars|star|galaxy|universe|solar system|astronomy)\b/i, 3],
  ['telescope', 'night', /\b(telescope|observe|observed|discover|discovered|discovery|scientists found|look at the sky|astronomer)\b/i, 3],
  ['microscope', 'interior', /\b(microscope|bacteria|virus|viruses|cell|cells|lab|laboratory|experiment|experiments|research|scientist|scientists|science|scientific)\b/i, 3],
  ['dna', 'stage', /\b(dna|gene|genes|genetic|genetics|heredity|evolution|species|organism|biology)\b/i, 4],
  ['robot-ai', 'interior', /\b(robot|robots|artificial intelligence|ai|machine learning|algorithm|algorithms|automation|chatbot|neural)\b/i, 4],
  ['smartphone', 'stage', /\b(phone|phones|smartphone|mobile|app|apps|social media|instagram|youtube|whatsapp|message|messages|screen|screens|feed|recommendation|tap|clips|watching|creators|outrage|video|videos)\b/i, 3],
  ['computer', 'interior', /\b(computer|computers|laptop|software|internet|online|website|data|digital|technology|technologies|code|coding|program|programming)\b/i, 3],
  ['satellite', 'space', /\b(satellite|satellites|gps|signal from space|weather satellite)\b/i, 4],
  ['lightbulb-idea', 'stage', /\b(idea|ideas|invent|invented|invention|innovation|innovative|imagine|imagination|think|thinking|thought|thoughts|mind|brain|learn|learned|understand|understood|realise|realize|realised)\b/i, 2],
  ['camera-media', 'city', /\b(camera|photo|photos|photograph|video|videos|film|films|movie|movies|news|media|journalist|reporter|television|tv|channel)\b/i, 3],
  // education / health / mind
  ['book-education', 'interior', /\b(book|books|read|reading|story|stories|write|writing|written|author|poem|poetry|literature|library|knowledge|study|studying|exam|exams)\b/i, 3],
  ['school', 'meadow', /\b(school|schools|student|students|teacher|teachers|class|classroom|education|college|university|children learn|lesson|lessons)\b/i, 3],
  ['hospital-heart', 'interior', /\b(hospital|hospitals|doctor|doctors|patient|patients|heart|disease|diseases|illness|sick|health|healthy|treatment|surgery|clinic|nurse)\b/i, 3],
  ['medicine', 'stage', /\b(medicine|medicines|drug|drugs|vaccine|vaccines|dose|pill|pills|pharmacy|cure|cured|therapy)\b/i, 4],
  ['brain-mind', 'stage', /\b(brain|mental|memory|memories|remember|remembered|forget|forgot|dream|dreams|sleep|sleeping|conscious|psychology|emotion|emotions|feel|feels|feeling|feelings)\b/i, 2],
  // nature / ocean / climate / agriculture / animals
  ['ocean-wave', 'ocean', /\b(ocean|oceans|sea|seas|wave|waves|tide|tides|coast|coastal|beach|shore|island|islands)\b/i, 3],
  ['ocean-wave', 'ocean', /\b(mangrove\w*|embankment|coastal|shore|sea rises|forest standing in the water)\b/i, 5],
  ['village-home', 'meadow', /\b(pond|ponds|ghat|tubewell\w*|bathing steps)\b/i, 5],
  ['ship-boat', 'ocean', /\b(ship|ships|boat|boats|sail|sailing|voyage|port|harbour|harbor|fisherman|fishermen|fishing)\b/i, 3],
  ['fish', 'ocean', /\b(fish|fishes|underwater|coral|reef|marine|whale|shark|dolphin)\b/i, 4],
  ['elephant', 'meadow', /\b(elephant|elephants|wildlife|wild animal|jungle|safari|tiger|lion|leopard|rhino)\b/i, 3],
  ['cow-goat', 'field', /\b(cow|cows|goat|goats|buffalo|cattle|livestock|dairy|milk|hen|hens|chicken|chickens|duck|ducks)\b/i, 3],
  ['bird', 'meadow', /\b(bird|birds|fly|flies|flying|wings|feather|feathers|nest|pigeon|parrot|crow|eagle|owl)\b/i, 3],
  ['farm-crop', 'field', /\b(farm|farms|farmer|farmers|crop|crops|field|fields|harvest|rice|wheat|grain|grains|seed|seeds|soil|agriculture|grow food|plant|plants|planted)\b/i, 3],
  ['tractor', 'field', /\b(tractor|tractors|plough|plow|machinery in the field)\b/i, 4],
  ['storm-rain', 'meadow', /\b(rain|rains|raining|storm|storms|flood|floods|flooded|monsoon|cloud|clouds|thunder|lightning|cyclone\w*|drought|weather|climate|temperature|heatwave|waves slow)\b/i, 3],
  ['sun-heat', 'meadow', /\b(sun|sunlight|sunrise|sunset|hot|heat|summer|warm|warming|global warming|solar)\b/i, 2],
  ['water-drop', 'stage', /\b(water|river|rivers|lake|lakes|pond|ponds|drink|drinking|thirst|well|wells|groundwater|dam|dams|irrigation|mangrove\w*|roots|embankment|ghat|tubewell\w*|silt|granary|monsoon stored|fetch water)\b/i, 3],
  ['fire-flame', 'night', /\b(fire|fires|flame|flames|burn|burns|burning|burnt|smoke|ashes|forest fire|wildfire)\b/i, 3],
  // place / home / city / transport / food / people
  ['village-home', 'meadow', /\b(village|villages|home|homes|house|houses|hut|huts|courtyard|neighbour|neighbours|neighbor|neighbors|community|family home|coastal village|bedrooms|grain stores)\b/i, 2],
  ['family-home', 'interior', /\b(family|families|mother|father|parents|parent|daughter|son|children|child|baby|babies|husband|wife|marriage|married|wedding|grandmother|grandfather)\b/i, 3],
  ['child-play', 'meadow', /\b(play|playing|played|game|games|toy|toys|childhood|kids|kid|schoolboy|schoolgirl)\b/i, 3],
  ['city-towers', 'city', /\b(city|cities|urban|town|towns|street|streets|building|buildings|skyline|apartment|apartments|traffic|metro)\b/i, 3],
  ['car-road', 'city', /\b(car|cars|road|roads|drive|driving|journey|travel|travelled|traveled|bus|buses|vehicle|vehicles|highway|street)\b/i, 2],
  ['train', 'meadow', /\b(train|trains|railway|station|stations|rail|metro train)\b/i, 4],
  ['airplane', 'meadow', /\b(plane|planes|airplane|aeroplane|flight|flights|airport|fly to|flew)\b/i, 4],
  ['food-plate', 'interior', /\b(food|eat|eats|eating|ate|meal|meals|rice and|cook|cooking|kitchen|hungry|hunger|breakfast|lunch|dinner|tea|fruit|fruits|vegetable|vegetables|market food)\b/i, 3],
  ['crowd', 'city', /\b(people|person|man|woman|men|women|crowd|crowds|everyone|everybody|public|society|human|humans|population|millions of people|thousands of people)\b/i, 2],
];

const PEOPLE_RX = /\b(he|she|they|we|i|people|man|woman|men|women|children|child|mother|father|farmer|worker|teacher|student|doctor|king|queen|leader|friend|friends|family|villager|villagers|said|says|asked|told|spoke|speaks|looked|walked|went|came|stood|sat|smiled|laughed|cried)\b/i;

/** Meaning match: weighted subject/verb/object patterns; ties broken by
 *  earliest strong pattern. Score 0 = no semantic hero found. */
const POLYSEMY: [RegExp, string][] = [
  [/\b(?:river|stream|canal|lake)\s+banks?\b|\bbanks?\s+of\s+(?:the\s+)?(?:river|stream|canal|lake)\b/gi, 'river shore'], [/\bfilm star\b/gi, 'actor'],
  [/\bpay(?:s|ing|ed)?\s+attention\b/gi, 'notice'], [/\bcall it\b/gi, 'name it'], [/\bsun rose\b/gi, 'sunrise'],
  [/\btrain (your|the|a) mind\b/gi, 'teach mind'],
  [/\bheart of (our|the|her|his) home\b/gi, 'centre of home'],
  [/\bheart sank\b/gi, 'grief sorrow'], [/\bwave of anger\b/gi, 'crowd anger'],
  [/\bdrowned in debt\b/gi, 'debt burden'], [/\bthrough the roof\b/gi, 'very high'],
  [/\bmarket is a jungle\b/gi, 'market danger'],
  [/\bbridge between\b/gi, 'connection between'],
];
// A generic rise/fall/grow/drop is a motion verb, not evidence for a
// financial chart. Require an actual measure/economic trend or explicit
// data/diagram language, rather than translating a falling rock into a graph.
const CHART_EVIDENCE = /\b(?:charts?|graphs?|statistics|metrics?|trends?|percent(?:age)?s?|revenue|profits?|losses|sales|market prices?|prices?|stock market|share prices?|gdp|inflation|income|wages?|unemployment rates?|economic growth|economy|recession)\b|[০-৯०-९0-9]\s*%/iu;
const TREND_EVIDENCE = /\b(?:rise|rises|rising|rose|fall|falls|falling|fell|drop(?:s|ped|ping)?|grow(?:s|ing|th)?|grew|increas\w*|decreas\w*|declin\w*|crash\w*|collapse\w*|shrinks?|surge\w*|boom\w*|recession|unemployment|inflation|charts?|graphs?|statistics|trends?|percent(?:age)?s?)\b|[০-৯०-९0-9]\s*%/iu;
const BANK_EVIDENCE = /\b(?:banking|central bank|bank accounts?|accounts?|loans?|deposits?|withdra\w*|money|cash|interest rates?|credit|debit|finance|financial)\b/i;
export function matchGeneral(caption: string, _contextText = ''): GeneralMatch {
  const source = caption.trim();
  let text = source;
  for (const [rx, rep] of POLYSEMY) text = text.replace(rx, rep);
  const chart = CHART_EVIDENCE.test(text) && TREND_EVIDENCE.test(text);
  const scores = new Map<string, { score: number; setting: CoarseSetting; first: number; sourceAnchor?: string }>();
  R.forEach(([hero, setting, rx, w], i) => {
    if (hero.startsWith('chart-') && !chart) return;
    if (hero === 'bank' && !BANK_EVIDENCE.test(text)) return;
    // Whole-script and style metadata cannot add evidence for a scene hero.
    const hits = [...text.matchAll(new RegExp(rx.source, 'gi'))];
    if (!hits.length) return;
    const distinct = new Set(hits.map(h => h[0].toLowerCase())).size;
    const cur = scores.get(hero) ?? { score: 0, setting, first: i };
    cur.score += w + Math.min(2, distinct - 1) * 2;
    // A literal source anchor is only attached if the same phrase exists in
    // the original caption. A synthetic word in a disambiguation is not
    // evidence for its own word timing.
    const originals = [...source.matchAll(new RegExp(rx.source, 'gi'))];
    const literal = originals.find(h => hits.some(t => t[0].toLowerCase() === h[0].toLowerCase()));
    if (literal && !cur.sourceAnchor) cur.sourceAnchor = literal[0];
    scores.set(hero, cur);
  });
  // Verb+object boosts: direction of change beats the noun alone.
  const boost = (hero: string, setting: CoarseSetting, rx: RegExp, w: number) => {
    if ((hero.startsWith('chart-') && !chart) || !rx.test(text)) return;
    const cur = scores.get(hero) ?? { score: 0, setting, first: 99 };
    cur.score += w;
    scores.set(hero, cur);
  };
  boost('chart-fall', 'stage', /\b(market|price|prices|sales|economy|shares?)\b[^.?!]*\b(crash\w*|fell|fall\w*|drop\w*|declin\w*|collapse\w*)\b|\b(crash\w*|collapse\w*)\b[^.?!]*\b(market|economy)\b/i, 6);
  boost('chart-growth', 'stage', /\b(price|prices|cost|sales|market|income|wages?)\b[^.?!]*\b(rose|rise\w*|increas\w*|grow\w*|surge\w*)\b/i, 5);
  boost('bridge', 'ocean', /\b(build|built|building|construct\w*|cross\w*)\b[^.?!]*\bbridge\b|\bbridge\b[^.?!]*\b(river|across)\b/i, 6);
  boost('satellite', 'space', /\bsatellite\b/i, 5);
  boost('storm-rain', 'meadow', /\b(rain|flood\w*|storm|monsoon)\b[^.?!]*\b(flood\w*|village|road|home|field|destroy\w*)\b/i, 5);
  boost('ship-boat', 'ocean', /\b(boat|ship)\b[^.?!]*\b(carried|carry|sail\w*|cross\w*|across)\b/i, 5);
  boost('handshake', 'stage', /\b(sign\w*|made|reach\w*)\b[^.?!]*\b(deal|agreement|treaty)\b/i, 5);
  let best: GeneralMatch = {
    family: 'abstract', hero: null, setting: 'stage', score: 0,
    people: PEOPLE_RX.test(text),
  };
  for (const [hero, s] of scores) {
    if (s.score > best.score) {
      best = { family: hero, hero, setting: s.setting, score: s.score, people: PEOPLE_RX.test(text), ...(s.sourceAnchor ? { sourceAnchor: s.sourceAnchor } : {}) };
    }
  }
  return best;
}

/** Honest, nonrepresentational editorial fallback: names describe the
 * geometry itself, not an unverified person, place or object. */
const ABSTRACT_MOTIFS = ['concentric-contours', 'offset-polygons', 'horizontal-bands', 'soft-planes', 'offset-rings', 'vertical-bands', 'triangle-contours', 'diagonal-planes'] as const;

// A neutral shape composition is an explicit abstention, not a claim
// that an unsupported subject is a flag bearer, house, river or speaker.
// Keep variety in geometry and palette without inventing scene entities.
function abstractHero(d: D, motif: string, pal: StyleProfile['palette']): VectorPath[] {
  const p: VectorPath[] = [];
  const k = ABSTRACT_MOTIFS.indexOf(motif as (typeof ABSTRACT_MOTIFS)[number]);
  if (k === 0) {
    p.push(d.ellipse('Neutral outer contour', 0.5, 0.47, 0.22, 0.22, pal.far));
    p.push(d.ellipse('Neutral inner contour', 0.5, 0.47, 0.15, 0.15, pal.mid));
    p.push(d.ellipse('Neutral centre accent', 0.5, 0.47, 0.055, 0.055, pal.accent));
  } else if (k === 1) {
    p.push(d.poly('Neutral angular contour', [[0.18,0.32],[0.6,0.2],[0.82,0.68],[0.34,0.8]], pal.far));
    p.push(d.poly('Neutral overlapping contour', [[0.28,0.55],[0.62,0.29],[0.77,0.59],[0.44,0.74]], pal.mid));
    p.push(d.ellipse('Neutral accent', 0.62, 0.49, 0.045, 0.045, pal.accent));
  } else if (k === 2) {
    p.push(d.rect('Neutral wide band', 0.17, 0.28, 0.66, 0.14, 0.015, pal.far));
    p.push(d.rect('Neutral middle band', 0.28, 0.45, 0.44, 0.12, 0.015, pal.mid));
    p.push(d.rect('Neutral narrow accent', 0.39, 0.61, 0.22, 0.07, 0.015, pal.accent));
  } else if (k === 3) {
    p.push(d.blob('Neutral broad plane', [[0.25,0.32],[0.68,0.25],[0.77,0.6],[0.46,0.77],[0.2,0.59]], pal.far));
    p.push(d.blob('Neutral layered plane', [[0.36,0.35],[0.63,0.33],[0.67,0.54],[0.47,0.65],[0.31,0.53]], pal.mid));
    p.push(d.ellipse('Neutral inset accent', 0.5, 0.5, 0.06, 0.06, pal.accent));
  } else if (k === 4) {
    p.push(d.ellipse('Neutral offset ring left', 0.39, 0.44, 0.18, 0.18, 'none', pal.mid, 0.02));
    p.push(d.ellipse('Neutral offset ring right', 0.61, 0.55, 0.18, 0.18, 'none', pal.far, 0.022));
    p.push(d.ellipse('Neutral overlap accent', 0.5, 0.5, 0.06, 0.06, pal.accent));
  } else if (k === 5) {
    p.push(d.rect('Neutral tall band', 0.26, 0.18, 0.14, 0.64, 0.012, pal.far));
    p.push(d.rect('Neutral middle vertical band', 0.43, 0.27, 0.14, 0.46, 0.012, pal.mid));
    p.push(d.rect('Neutral narrow vertical accent', 0.61, 0.38, 0.10, 0.24, 0.012, pal.accent));
  } else if (k === 6) {
    p.push(d.poly('Neutral wide triangle', [[0.2,0.72],[0.5,0.19],[0.8,0.72]], pal.far));
    p.push(d.poly('Neutral inset triangle', [[0.34,0.65],[0.5,0.34],[0.66,0.65]], pal.mid));
    p.push(d.ellipse('Neutral triangle accent', 0.5, 0.54, 0.05, 0.05, pal.accent));
  } else {
    p.push(d.poly('Neutral diagonal plane', [[0.17,0.56],[0.56,0.17],[0.83,0.42],[0.44,0.81]], pal.far));
    p.push(d.poly('Neutral crossing plane', [[0.23,0.32],[0.76,0.54],[0.7,0.68],[0.17,0.46]], pal.mid));
    p.push(d.ellipse('Neutral crossing accent', 0.5, 0.49, 0.06, 0.06, pal.accent));
  }
  return p;
}

export interface GeneralPlan {
  intention: SentenceIntention;
  family: string;
  hero: string | null;
  setting: SceneSetting | 'neutral-stage';
  sourceAnchor?: SemanticVisualAnchor;
  layout: number;   // 0 centre, 1 hero-left, 2 hero-right, 3 hero-large
  variant: number;  // hero structural variant 0..2
  palette: number;  // legacy index, style palette is authoritative
  camera: CameraShot;
  details: DetailKind[];
  style: StyleProfile;
  signature: string; // structural identity — palette excluded on purpose
}

function hash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}

/** Restrict diversity to composition, not the explicitly narrated place.
 * Only supported, literal location phrases are decisive. A bare topic
 * word (e.g. "bank rates") does not establish a physical setting. */
export function literalGeneralSettingMatch(caption:string):{setting:SceneSetting;sourceText:string}|undefined{
 const explicit:readonly [SceneSetting,RegExp][]=[
  ['workshop',/\b(?:in|inside|at|within)\s+(?:the |a |an |his |her |their )?(?:small |large |local )?workshop\b|\bworkshop (?:bench|floor|room)\b/iu],
  ['hospital-room',/\b(?:in|inside|at|within)\s+(?:the |a |an |his |her |their )?(?:local |small )?(?:hospital|clinic)(?: room| ward)?\b|\bhospital (?:room|ward|bed)\b/iu],
  ['office',/\b(?:in|inside|at|within)\s+(?:the |a |an |his |her |their )?(?:small |local )?office\b|\boffice (?:wall|window|desk|room)\b/iu],
  ['classroom',/\b(?:in|inside|at|within)\s+(?:the |a |an )?(?:school|classroom)\b|\bclassroom (?:wall|desk|board)\b/iu],
  ['home-interior',/\b(?:in|inside|within)\s+(?:the |a |an |his |her |their )?(?:small |family )?(?:home|house)\b|\b(?:bedroom|living room|home interior)\b/iu],
  ['kitchen',/\b(?:in|inside|at|within)\s+(?:the |a |an |his |her |their )?(?:small )?kitchen\b/iu],
  ['bank-hall',/\b(?:in|inside|at|within)\s+(?:the |a |an )?bank hall\b|\bbank counter\b/iu],
  ['library',/\b(?:in|inside|at|within)\s+(?:the |a |an )?library\b|\blibrary shelves\b/iu],
  ['station',/\b(?:in|inside|at|within)\s+(?:the |a |an )?(?:railway |train )?station\b|\b(?:railway station|train station)\b/iu],
  ['market',/\b(?:in|inside|at|within)\s+(?:the |a |an )?(?:local )?market\b|\bmarket stalls\b/iu],
  ['garden',/\b(?:in|inside|at|within)\s+(?:the |a |an |his |her )?garden\b/iu],
  ['riverbank',/\b(?:on|along|beside|by|at)\s+(?:the |a )?(?:riverbank|river bank|bank of the river)\b/iu],
  ['field',/\b(?:in|across|along|over)\s+(?:the |a )?(?:dry |green |open )?fields?\b/iu],
  ['street',/\b(?:in|on|along|beside|across|through|by)\s+(?:the |a )?(?:(?:quiet|busy|narrow|wide) )?(?:street|road)\b|রাস্তা(?:য়|য়|তে|র ধারে|র পাশে)|সড়কের পাশে|सड़क\s+(?:पर|के पास|के किनारे)/iu],
  ['workshop',/কারখানায়|কারখানায়|ওয়ার্কশপে|কর্মশালায়|কর্মশালায়|कार्यशाला\s+(?:में|के अंदर)/iu],
  ['hospital-room',/হাসপাতালে|চিকিৎসালয়ে|अस्पताल\s+(?:में|के अंदर)/iu],
  ['office',/অফিসে|कार्यालय\s+(?:में|के अंदर)|ऑफिस\s+में/iu],
  ['classroom',/স্কুলে|শ্রেণিকক্ষে|বিদ্যালয়ে|বিদ্যালয়ে|स्कूल\s+(?:में|के अंदर)|कक्षा\s+में/iu],
  ['home-interior',/ঘরের ভিতরে|ঘরের ভেতরে|বাড়ির ভিতরে|বাড়ির ভিতরে|घर\s+(?:में|के अंदर)|कमरे\s+में/iu],
  ['kitchen',/রান্নাঘরে|रसोई\s+(?:में|के अंदर)/iu],
  ['bank-hall',/ব্যাংকের কাউন্টারে|ব্যাংকের ভিতরে|बैंक\s+(?:में|के अंदर)/iu],
  ['library',/লাইব্রেরিতে|গ্রন্থাগারে|पुस्तकालय\s+में|लाइब्रेरी\s+में/iu],
  ['station',/স্টেশনে|রেলস্টেশনে|स्टेशन\s+(?:पर|में)/iu],
  ['market',/বাজারে|হাটে|बाज़ार\s+में|बाजार\s+में/iu],
  ['garden',/বাগানে|बगीचे\s+में|उद्यान\s+में/iu],
  ['riverbank',/নদীর পাশে|নদীর তীরে|নদীর ধারে|नदी\s+(?:के किनारे|के पास)/iu],
  ['field',/মাঠে|ক্ষেতে|খেতে|खेत\s+में|मैदान\s+में/iu],

 ];
 const matches=explicit.flatMap(([setting,rx])=>{const match=caption.match(rx);return match?[{setting,sourceText:match[0]}]:[];});
 const names=[...new Set(matches.map(m=>m.setting))];
 return names.length===1?matches[0]:undefined;
}
export function literalGeneralSetting(caption:string):SceneSetting|undefined{return literalGeneralSettingMatch(caption)?.setting;}

function planOne(caption: string, sceneIndex: number, ctx: IntentionContext, used: Set<string>, usedSettings: Set<string>, referent?: string): GeneralPlan {
  const intention = analyzeIntention(caption, { captions: ctx.captions, index: ctx.index ?? sceneIndex });
  // One semantic authority: the current, affirmed caption. Neither style
  // metadata, a previous scene's topic nor a variety score can nominate a
  // different hero. Only a resolved subject pronoun may fill missing focus.
  let m = matchGeneral(intention.focusText);
  let sourceAnchor: SemanticVisualAnchor | undefined = m.hero && m.sourceAnchor
    ? { sourceText: m.sourceAnchor, role: 'subject' } : undefined;
  if (!m.hero && referent) {
    const resolved = matchGeneral(referent);
    if (resolved.hero) {
      m = resolved;
      sourceAnchor = { sourceText: referent, role: 'continuation' };
    }
  }
  const h = hash(caption.trim().toLowerCase());
  const family = m.hero ?? `abstract-${ABSTRACT_MOTIFS[(h + sceneIndex) % ABSTRACT_MOTIFS.length]}`;
  const details = detailForSentence(intention.negatedText || intention.intention === 'negation' ? intention.focusText : caption);
  // Style follows the script/audio, never a house template.
  const baseStyle = styleForScript(ctx.captions?.length ? ctx.captions : [caption]);
  const style = styleForScene(baseStyle, intention.intention);
  // Setting candidates: hero-plausible first, then style-preferred, then all.
  const candidates: GeneralPlan['setting'][] = [];
  const namedSetting=literalGeneralSetting(intention.focusText);
  if(ctx.sourceDirected){
    // Source context, not hero family or index, controls the actual
    // setting. A conceptual illustration can still be richly painted
    // without claiming the narrator is in an invented kitchen/office.
    const setting=literalGeneralSetting(caption)??namedSetting??'neutral-stage';
    const shot=ctx.sourceShot?.shot;
    const camera:CameraShot=shot==='wide-establishing'&&setting!=='neutral-stage'?'wide'
      : (shot==='detail-insert'||shot==='close-up-emotion')&&m.hero?'close-up':'medium';
    // A real two-sided relation owns side-by-side space. A single object
    // is placed once; do not create a shoulder, tabletop or scenery just
    // to execute a camera label that has no physical source support.
    const other=intention.otherText?matchGeneral(intention.otherText):undefined;
    const layout=other?.hero&&(intention.intention==='contrast'||intention.intention==='cause')?1:0;
    const variant=0;
    return {intention,family,hero:m.hero,setting,sourceAnchor,layout,variant,palette:0,camera,details,style,
      signature:family+'|'+setting+'|L'+layout+'|'+camera+'|V'+variant+'|'+details.join('+')+'|'+intention.intention};
  }

  const plausible: GeneralPlan['setting'][] = namedSetting?[namedSetting]:m.hero ? settingsForHero(m.hero) : ['neutral-stage'];
  for (const c of plausible) {
    if (!candidates.includes(c)) candidates.push(c);
  }
  // Greedy whole-video uniqueness: no setting+layout+camera+hero
  // composition repeats anywhere in the video (owner: "every time
  // repeat this type is not good"). Arch/stage no longer exists here.
  let chosen: GeneralPlan | null = null;
  outer:
  for (let attempt = 0; attempt < 80; attempt++) {
    const setting = candidates[(h + sceneIndex + attempt) % candidates.length];
    const layout = (h + sceneIndex + Math.floor(attempt / 3)) % 4;
    const camera = m.hero ? CAMERAS[(Math.floor(h / 5) + sceneIndex + Math.floor(attempt / 2)) % CAMERAS.length] : 'wide';
    const variant = (Math.floor(h / 7) + sceneIndex + attempt) % 3;
    const signature = `${family}|${setting}|L${layout}|${camera}|V${variant}|${details.join('+') || 'nodetail'}|${intention.intention}`;
    const compositionKey = `${setting}|L${layout}|${camera}|${family}`;
    if (used.has(signature) || used.has(compositionKey)) continue;
    // Prefer a setting not yet used in this video.
    if (attempt < candidates.length && usedSettings.has(setting)) continue;
    // Prefer a camera not yet used while unused cameras remain, so
    // framing variety does not depend on which hero family a line got.
    const usedCameras = new Set([...used].flatMap((k) => k.split('|'))
      .filter((t) => (CAMERAS as string[]).includes(t)));
    if (m.hero && attempt < CAMERAS.length * 2 && usedCameras.has(camera)
      && usedCameras.size < CAMERAS.length) continue;
    chosen = {
      intention, family, hero: m.hero, setting, sourceAnchor, layout, variant,
      palette: 0, camera, details, style, signature,
    };
    break outer;
  }
  if (!chosen) { // exhaustive fallback, still varied by index
    const setting = candidates[sceneIndex % candidates.length];
    chosen = {
      intention, family, hero: m.hero, setting, sourceAnchor,
      layout: sceneIndex % 4, variant: sceneIndex % 3, palette: 0,
      camera: m.hero ? CAMERAS[sceneIndex % CAMERAS.length] : 'wide', details, style,
      signature: `${family}|${setting}|L${sceneIndex % 4}|${CAMERAS[sceneIndex % CAMERAS.length]}|V${sceneIndex % 3}|${details.join('+') || 'nodetail'}|${intention.intention}|${sceneIndex}`,
    };
  }
  used.add(chosen.signature);
  used.add(`${chosen.setting}|L${chosen.layout}|${chosen.camera}|${chosen.family}`);
  usedSettings.add(chosen.setting);
  return chosen;
}

/** One conservative cross-caption decision: a confidently resolved
 * subject pronoun, identified by the existing discourse parser. Expletive
 * or generic pronouns deliberately abstain. No previous-topic substitution
 * for ordinary short captions or scenes introducing a new noun. */
function resolvedSubjectReferences(captions: readonly string[]): (string | undefined)[] {
  const discourse = analyzeDiscourse(captions);
  return captions.map((caption, i) => {
    const current = discourse.sentences.find(s => s.captionIndex === i);
    const ref = current?.pronounResolutions.find(r => r.start <= 3 && r.entityLabel && r.confidence >= 0.84);
    if (!ref || !/^\s*(?:it|he|she|they|this|that|these|those)\b/i.test(caption)) return undefined;
    return ref.entityLabel ?? undefined;
  });
}

/** Plan with whole-video memory: when captions are known, earlier
 *  scenes are planned first so this scene cannot repeat them. */
export function planGeneral(caption: string, sceneIndex: number, ctx: IntentionContext = {}): GeneralPlan {
  const used = new Set<string>();
  const usedSettings = new Set<string>();
  if (ctx.captions?.length) {
    const idx = ctx.index ?? sceneIndex;
    const references = resolvedSubjectReferences(ctx.captions);
    let plan: GeneralPlan | null = null;
    for (let i = 0; i <= idx && i < ctx.captions.length; i++) {
      plan = planOne(ctx.captions[i], i, { captions: ctx.captions, index: i, ...(ctx.sourceDirected?{sourceDirected:true,sourceShot:i===idx?ctx.sourceShot:undefined}:{}) }, used, usedSettings, references[i]);
    }
    if (plan && ctx.captions[idx] === caption) return plan;
  }
  return planOne(caption, sceneIndex, ctx, used, usedSettings);
}

export function planVideo(captions: string[]): GeneralPlan[] {
  const used = new Set<string>();
  const usedSettings = new Set<string>();
  const references = resolvedSubjectReferences(captions);
  return captions.map((c, i) => planOne(c, i, { captions, index: i }, used, usedSettings, references[i]));
}

/**
 * QC (owner rule): NO scene may repeat the same setting+layout+camera+
 * hero composition anywhere in the video, and no signature may repeat.
 * A recolour, a badge change, or the same arch+coin+bag is a violation.
 */
export function qcVideoStructure(captions: string[]): { index: number; signature: string }[] {
  const plans = planVideo(captions);
  const violations: { index: number; signature: string }[] = [];
  const seen = new Set<string>();
  plans.forEach((plan, i) => {
    const key = `${plan.setting}|L${plan.layout}|${plan.camera}|${plan.family}`;
    if (seen.has(plan.signature) || seen.has(key)) violations.push({ index: i, signature: plan.signature });
    seen.add(plan.signature); seen.add(key);
  });
  return violations;
}

export function qcConsecutiveStructure(captions: string[]): { index: number; signature: string }[] {
  return qcVideoStructure(captions);
}

export function generalComposition(caption: string, sceneIndex: number, landscape: boolean, ctx: IntentionContext = {}): { family: string; composition: Composition; signature: string; sourceAnchor?: SemanticVisualAnchor } {
  const plan = planGeneral(caption, sceneIndex, ctx);
  const d = new D(landscape);
  // Emotion colour grading follows the script (flat steps, no gradient).
  const gradeMap: Record<string, EmotionGrade> = {
    warning: 'fear', negation: 'sorrow', conclusion: 'hope', reveal: 'hope', question: 'neutral',
  };
  const pal = designedPaletteForSetting(plan.setting, plan.style.palette,
    gradeMap[plan.intention.intention] ?? 'neutral', { strength: 0.45 });
  const seed = (hash(caption) % 89) + sceneIndex * 3;
  const neutral = plan.setting === 'neutral-stage';
  const { back, mid, front, bg } = plan.setting === 'neutral-stage'
    ? { back: [d.rect('Neutral backdrop', 0, 0, 1, 1, 0, pal.wall)], mid: [], front: [], bg: pal.wall }
    : drawSetting(d, plan.setting, pal, seed);

  // Layout: hero placement/size + support people genuinely move.
  const layouts = [
    { cx: 0.5, baseY: 0.88, h: 0.58 },
    { cx: 0.36, baseY: 0.9, h: 0.62 },
    { cx: 0.64, baseY: 0.9, h: 0.62 },
    { cx: 0.5, baseY: 0.96, h: 0.74 },
  ];
  const lay = { ...layouts[plan.layout] };
  const WIDE: Record<string, number> = { bridge: 1.3, handshake: 1.25, crowd: 1.2, 'city-towers': 1.15, 'farm-crop': 1.15, 'ocean-wave': 1.2, parliament: 1.15, bank: 1.1 };
  if (plan.hero && WIDE[plan.hero]) lay.h = Math.min(0.82, lay.h * WIDE[plan.hero]);
  // Camera shot changes framing genuinely, not just position.
  if (plan.camera === 'close-up') { lay.h = Math.min(0.85, lay.h * 1.3); lay.baseY = 0.98; }
  if (plan.camera === 'wide') { lay.h *= 0.72; lay.baseY = 0.84; }
  if (plan.camera === 'low-angle') { lay.h = Math.min(0.8, lay.h * 1.15); lay.baseY = 0.96; }
  if (plan.camera === 'top-down') { lay.h *= 0.6; lay.baseY = 0.78; }
  if (!landscape) { lay.h *= 0.62; lay.baseY = Math.min(0.92, lay.baseY); }
  // Sentence-specific detail objects are co-heroes: when the sentence
  // names a cracked pot / grocery bag / medical bill, THAT object takes
  // the frame and the generic hero shrinks to support. This is what
  // stops eight money frames repeating giant coin + bag.
  const DETAIL_HERO_DUP: Record<string, string[]> = {
    'river-boat': ['ship-boat', 'ocean-wave', 'fish'],
    'hospital-cross': ['hospital-heart', 'medicine'],
    'school-bag': ['school', 'book-education'],
  };
  const details = plan.details.filter(k => !(plan.hero && (DETAIL_HERO_DUP[k] ?? []).includes(plan.hero)));
  const detailPaths: VectorPath[] = [];
  if (details.length) {
    const spots = plan.camera === 'top-down'
      ? [{ cx: 0.3, y: 0.72, h: 0.42 }, { cx: 0.68, y: 0.8, h: 0.36 }, { cx: 0.5, y: 0.55, h: 0.3 }]
      : [{ cx: lay.cx < 0.5 ? 0.66 : 0.34, y: 0.94, h: 0.5 }, { cx: lay.cx < 0.5 ? 0.86 : 0.14, y: 0.96, h: 0.34 }];
    details.slice(0, 2).forEach((kind, i) => {
      const sp = spots[i];
      detailPaths.push(...drawDetail(d, kind, sp.cx, sp.y, landscape ? sp.h : sp.h * 0.7, plan.style.detail));
    });
    lay.h *= details.length >= 2 ? 0.6 : 0.7;
    lay.cx = lay.cx < 0.5 ? 0.24 : 0.76;
    lay.baseY = 0.92;
  }
  const heroWithDetail = (cx: number, baseY: number, h: number): VectorPath[] => {
    if (!plan.hero || !HEROES[plan.hero]) return [];
    const det = heroDetailPaths(d, cx, baseY, h, plan.hero, pal, { variant: plan.variant });
    return [...det.under, ...HEROES[plan.hero](d, cx, baseY, h, plan.variant), ...det.over];
  };
  const heroPaths: VectorPath[] = details.length >= 2 || (!plan.hero && details.length > 0)
    ? [] // detail objects carry the sentence; generic hero would repeat
    : plan.hero && HEROES[plan.hero]
      ? heroWithDetail(lay.cx, lay.baseY, lay.h)
      : abstractHero(d, plan.family.replace('abstract-', ''), pal);
  if (plan.hero && plan.camera === 'top-down') {
    // Tabletop plane under objects — top-down reads instantly.
    detailPaths.unshift(d.ellipse('Tabletop', 0.5, 0.82, 0.42, 0.16, pal.far));
    detailPaths.unshift(d.ellipse('Tabletop shade', 0.5, 0.85, 0.42, 0.16, pal.mid));
  }
  if (plan.hero && plan.camera === 'over-shoulder') {
    // Big foreground shoulder/head silhouette, hero beyond it.
    const sx = plan.layout % 2 ? 0.1 : 0.9;
    detailPaths.push(d.ellipse('Over-shoulder head', sx, 0.78, 0.07, 0.07, '#2c2118'));
    detailPaths.push(d.blob('Over-shoulder body', [
      [sx - 0.11, 1.05], [sx - 0.09, 0.88], [sx - 0.03, 0.83], [sx + 0.05, 0.85],
      [sx + 0.1, 0.92], [sx + 0.11, 1.05],
    ], '#31435c'));
  }

  const support: VectorPath[] = [];
  if (PEOPLE_RX.test(plan.intention.focusText) && plan.hero) {
    // Proper figures: pose/emotion/clothing read from the sentence.
    const px = plan.layout === 1 ? 0.78 : plan.layout === 2 ? 0.22 : 0.16;
    support.push(...drawPerson(d, px, 0.95, landscape ? 0.52 : 0.4,
      { ...personFromText(caption), name: 'Witness' }));
    if (plan.layout === 0 && /\b(?:people|men|women|workers|farmers|children|students|villagers|friends|they|we)\b|কর্মীরা|মানুষজন|लोग|कामगार/iu.test(plan.intention.focusText)) {
      support.push(...drawPerson(d, 0.87, 0.95, landscape ? 0.46 : 0.36,
        { name: 'Witness two', facing: -1, skinTone: 4, variant: 7, gender: 'male', outfit: 'kurta', hair: 'short', topColor: '#7a3b4f', bottomColor: '#4a2c3c' } as never));
    }
  }
  // Intention composition: the frame argues what the sentence does.
  const inten = plan.intention;
  const relationPaths: VectorPath[] = [];
  const overlayPaths: VectorPath[] = [];
  let heroDelay = 0.16;
  if ((inten.intention === 'contrast' || inten.intention === 'cause' || inten.intention === 'question')
    && inten.otherText) {
    // Two-hero relation: other side left/smaller, focus right/larger,
    // divider for contrast, arrow for cause, inquiry dots for question.
    const other = matchGeneral(editorialIsNegated(inten.otherText) ? '' : inten.otherText);
    if (other.hero && HEROES[other.hero]) {
      relationPaths.push(...HEROES[other.hero](d, 0.24, 0.9, landscape ? 0.42 : 0.3, (plan.variant + 1) % 3));
    }
    if (inten.intention === 'contrast') {
      relationPaths.push(d.rect('Contrast divider', 0.492, 0.08, 0.016, 0.8, 0.008, '#ffffff'));
      relationPaths.push(d.ellipse('Contrast badge', 0.5, 0.16, 0.045, 0.045, pal.accent));
    } else if (inten.intention === 'cause') {
      relationPaths.push(d.line('Cause arrow shaft', [[0.38, 0.52], [0.56, 0.52]], pal.accent, 0.014));
      relationPaths.push(d.poly('Cause arrow head', [[0.56, 0.46], [0.63, 0.52], [0.56, 0.58]], pal.accent));
    } else {
      [0.42, 0.5, 0.58].forEach((x, i) =>
        overlayPaths.push(d.ellipse(`Inquiry dot ${i}`, x, 0.14 + i * 0.02, 0.016, 0.016, pal.accent)));
    }
    // Shift focus hero right so both sides read.
    if (plan.hero && HEROES[plan.hero] && details.length < 2) {
      heroPaths.length = 0;
      heroPaths.push(...heroWithDetail(0.72, 0.92, landscape ? 0.5 : 0.34));
    }
  }
  if (inten.intention === 'warning') {
    // Danger framing: warning triangle, amber/red frame — future risk.
    overlayPaths.push(d.poly('Warning triangle', [[0.86, 0.06], [0.95, 0.22], [0.77, 0.22]], '#f2c14e', '#a03d3d', 0.008));
    overlayPaths.push(d.rect('Warning bar', 0.852, 0.12, 0.016, 0.055, 0.006, '#a03d3d'));
    overlayPaths.push(d.ellipse('Warning dot', 0.86, 0.195, 0.01, 0.01, '#a03d3d'));
    overlayPaths.push(d.rect('Danger frame top', 0, 0, 1, 0.025, 0, '#a03d3d'));
  } else if (inten.intention === 'negation') {
    // Crossed badge for the denied span; affirmed hero stays present.
    overlayPaths.push(d.ellipse('Negation ring', 0.88, 0.14, 0.055, 0.055, 'none', '#a03d3d', 0.012));
    overlayPaths.push(d.line('Negation slash', [[0.845, 0.185], [0.915, 0.095]], '#a03d3d', 0.012));
  } else if (inten.intention === 'reveal') {
    heroDelay = 0.42; // hero arrives late — unveiling
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      overlayPaths.push(d.line(`Reveal ray ${i}`,
        [[0.5 + Math.cos(a) * 0.2, 0.42 + Math.sin(a) * 0.2],
         [0.5 + Math.cos(a) * 0.3, 0.42 + Math.sin(a) * 0.3]], '#ffd968', 0.01));
    }
    overlayPaths.push(d.poly('Reveal curtain left', [[0, 0], [0.14, 0], [0.08, 1], [0, 1]], pal.ground));
    overlayPaths.push(d.poly('Reveal curtain right', [[1, 0], [0.86, 0], [0.92, 1], [1, 1]], pal.ground));
  } else if (inten.intention === 'metaphor') {
    // Symbolic ring isolates the subject-as-symbol on its stage.
    overlayPaths.push(d.ellipse('Metaphor ring', 0.5, 0.44, 0.34, 0.34, 'none', pal.accent, 0.01));
  } else if (inten.intention === 'conclusion') {
    heroDelay = 0.34;
    overlayPaths.push(d.ellipse('Conclusion sun', 0.5, 0.16, 0.07, 0.07, '#ffd968'));
    overlayPaths.push(d.rect('Conclusion step', 0.3, 0.93, 0.4, 0.04, 0.01, pal.ground));
  } else if (inten.intention === 'question') {
    [0.42, 0.5, 0.58].forEach((x, i) =>
      overlayPaths.push(d.ellipse(`Inquiry dot ${i}`, x, 0.14 + i * 0.02, 0.016, 0.016, pal.accent)));
  }
  // Layered environment enrichment: designed clouds/trees/ground texture
  // outdoors, foreground framing opposite the hero, light paper grain.
  const outdoor = ['street', 'market', 'field', 'night-street', 'rooftop', 'riverbank', 'garden', 'station']
    .includes(plan.setting);
  const envPaths: VectorPath[] = [];
  if (outdoor) {
    envPaths.push(...cloudBank(d, pal, { cy: 0.08, count: 2, scale: 0.3, seed }));
    // Tree/grass only where they belong — never street/market/rooftop.
    if (['field', 'riverbank', 'garden'].includes(plan.setting)) {
      const species = plan.setting === 'riverbank' ? 'palm' as const
        : plan.setting === 'garden' ? 'blossom' as const : 'round' as const;
      envPaths.push(...designedTree(d, species, pal,
        { cx: lay.cx < 0.5 ? 0.93 : 0.07, baseY: 0.9, height: 0.36, seed, depth: 'midground' }));
      envPaths.push(...groundTexture(d, plan.setting === 'riverbank' ? 'sand' : 'grass', pal,
        { y: 0.88, density: 0.3, seed, clearCentre: true, band: false } as never));
    }
  }
  const frameKind = framingForSetting(plan.setting,
    inten.intention === 'warning' ? 'warning' : 'neutral', plan.variant);
  // Branch framing read as a brown slab in renders — quiet frame only.
  const framePaths: VectorPath[] = [];
  const grainPaths = neutral || ctx.sourceDirected ? [] : focalGrain(d, 'Paper grain', pal.ground, [lay.cx, 0.5],
    { density: 20, seed } as never);

  const rawLayers = [
    L('Setting background', back, 'fade', 0),
    L('Setting midground', mid, 'slide-up', 0.08),
    ...(relationPaths.length ? [L(`Relation ${inten.intention}`, relationPaths, 'slide-left' as const, 0.12)] : []),
    L(`Hero ${plan.family}`, heroPaths, inten.intention === 'warning' ? 'slide-down' : 'zoom-in', heroDelay,
      inten.intention === 'warning' ? 'heartbeat' : 'pulse'),
    ...(detailPaths.length ? [L(`Sentence details ${plan.details.join(' ')}`, detailPaths, 'pop' as const, heroDelay + 0.06)] : []),
    ...(envPaths.length ? [L('Environment detail', envPaths, 'fade' as const, 0.2)] : []),
    L('Foreground and people', [...front, ...support], 'slide-up', 0.28),
    ...(framePaths.length ? [L(`Foreground frame ${frameKind}`, framePaths, 'fade' as const, 0.32)] : []),
    ...(overlayPaths.length ? [L(`Intention ${inten.intention}`, overlayPaths, 'pop' as const, heroDelay + 0.08)] : []),
    L('Paper grain', grainPaths, 'fade', 0.4),
  ];
  // No near-empty layers: enrich thin layers with setting detail so
  // every animated layer carries real structure.
  // Path budget: no layer may exceed the drawing limit (128 paths).
  const chunked = rawLayers.flatMap((layer) => {
    if (layer.paths.length <= 110) return [layer];
    const parts = [];
    for (let i = 0; i < layer.paths.length; i += 110) {
      parts.push({ ...layer, name: `${layer.name} ${parts.length + 1}`, paths: layer.paths.slice(i, i + 110) });
    }
    return parts;
  });
  const cleaned = chunked
    .map((layer) => ({ ...layer, paths: withoutSparkleNoise(layer.paths) }))
    .filter((layer) => layer.paths.length > 0);
  // Thin layers merge into the previous layer — no sparkle padding.
  const layers: typeof cleaned = [];
  for (const layer of cleaned) {
    if (layer.paths.length < 3 && layers.length) {
      const prev = layers[layers.length - 1];
      layers[layers.length - 1] = { ...prev, paths: [...prev.paths, ...layer.paths] };
    } else layers.push(layer);
  }
  const composition: Composition = { background: bg, texts: [], layers };
  return { family: plan.family, composition, signature: plan.signature, ...(heroPaths.length && plan.sourceAnchor ? { sourceAnchor: plan.sourceAnchor } : {}) };
}
