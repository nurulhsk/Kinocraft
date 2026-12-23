import {canonical,words} from './pulseAssetNames';
import { D, L, type Composition, type HeroFn } from './sentenceDraw';
import { HEROES_A } from './sentenceHeroesA';
import { HEROES_B } from './sentenceHeroesB';
import { HEROES_C, SUBJECT_HEROES_C } from './sentenceHeroesC';
import type { VectorPath } from './vectorForge';
import { analyzeIntention, type IntentionContext, type SentenceIntention } from './sentenceIntention';
import { detailForSentence, drawDetail, type DetailKind } from './sentenceDetails';
import { drawSetting, settingsForHero, type SceneSetting } from './sentenceSettings';
import { styleForScript, styleForScene, type StyleProfile } from './sentenceStyle';
import { drawPerson, personFromText } from './drawingPeople';
import { heroDetailPaths } from './drawingHeroDetail';
import { cloudBank, designedTree, groundTexture } from './drawingEnvironment';
import { designedPaletteForSetting, focalGrain, withoutSparkleNoise, type EmotionGrade } from './drawingTexture';
import { drawForegroundFrame, framingForSetting } from './drawingComposition';

export type { SceneSetting };
export type CameraShot = 'wide' | 'close-up' | 'over-shoulder' | 'top-down' | 'low-angle';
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

export const HEROES: Record<string, HeroFn> = { ...HEROES_A, ...HEROES_B, ...HEROES_C, ...SUBJECT_HEROES_C };

type CoarseSetting = 'meadow' | 'interior' | 'night' | 'ocean' | 'city' | 'field' | 'space' | 'stage';
export type Setting = SceneSetting;

export interface GeneralMatch {
  family: string;      // hero key, or 'abstract-<motif>' when unmatched
  hero: string | null;
  setting: CoarseSetting;
  score: number;
  people: boolean;     // sentence is about people acting/speaking
}

type Rule = [hero: string, setting: CoarseSetting, rx: RegExp, weight: number];

const R: Rule[] = [
  ['riverside-village', 'meadow', /\briver\b[^.?!]*\b(bridge|cottages?|village)\b|\b(suspension bridge)\b|\briverside\b[^.?!]*\b(village|mountain|sunset)\b/i, 20],
  // money / business / economy
  ['money-coins', 'stage', /\b(money|rupee|rupees|dollar|dollars|cash|coin|coins|wealth|rich|poor|poverty|income|salary|wage|wages|debt|loan|price|cost|expensive|cheap|pay|paid|payment|earn|earns|earned|savings|save money|saving|borrow\w*|grocer\w*|leak\w*|subscription\w*|charges|orders|rent|fees|spent|spending|budget|fortune|bill|bills|account empties)\b/i, 3],
  ['bank', 'city', /\b(bank|banks|banking|account|deposit|interest rate|central bank)\b/i, 4],
  ['chart-growth', 'stage', /\b(grow|grows|growth|rise|rises|rising|rose|increase|increases|increased|surge|boom|profit|profits|revenue|stock|stocks|share|shares|invest|investment|economy|economic|gdp|inflation|percent|percentage|million|billion|trillion)\b/i, 3],
  ['chart-fall', 'stage', /\b(fall|falls|falling|fell|drop|drops|dropped|decline|declines|crash|crisis|recession|loss|losses|collapse|collapsed|shrink|unemployment|jobless)\b/i, 3],
  ['briefcase-office', 'interior', /\b(job|jobs|office|work|working|career|business|company|companies|corporation|corporate|startup|entrepreneur|meeting|boss|employee|employees)\b/i, 2],
  ['handshake', 'stage', /\b(deal|agreement|agree|agreed|partner|partnership|trade|treaty|promise|promised|trust|contract)\b/i, 3],
  ['worker-tools', 'field', /\b(worker|workers|labour|labor|build|builds|built|building|construct|construction|repair|factory worker|engineer|mechanic|craft|make|makes|made|manufactur\w+)\b/i, 2],
  // politics / power / history / justice / war
  ['crown', 'stage', /\b(king|queen|royal|empire|emperor|throne|dynasty|monarch|prince|princess|palace)\b/i, 4],
  ['parliament', 'city', /\b(government|parliament|election|elections|vote|votes|voting|minister|prime minister|president|politic\w+|democracy|policy|policies|lawmakers|assembly|constitution)\b/i, 3],
  ['justice-scales', 'interior', /\b(court|judge|justice|law|laws|legal|trial|verdict|guilty|innocent|rights|freedom|equality|protest|protests)\b/i, 3],
  ['soldier-shield', 'field', /\b(war|wars|army|soldier|soldiers|battle|attack|attacks|weapon|weapons|military|defence|defense|enemy|fight|fighting|conflict|violence|killed|border)\b/i, 3],
  ['monument-history', 'meadow', /\b(history|historical|ancient|century|centuries|ruins|monument|heritage|civilization|civilisation|independence|freedom fighter|old times|past|years ago)\b/i, 3],
  ['earth-sun-orbit', 'space', /\bearth\b[^.?!]*\borbit\w*\b[^.?!]*\bsun\b/i, 15],
  ['sundial', 'stage', /\bsundial\b/i, 8],
  ['seated-dog', 'meadow', /\b(dog|dogs|puppy|puppies)\b/i, 9],
  ['dark-sky', 'night', /\b(dark sky|sky darkened|dark clouds)\b/i, 8],
  ['literal-person', 'meadow', /\b(farmer carr(?:y|ies|ying|ied) (?:a |the )?basket|childhood|little girl|little boy|girl walking|woman walking|person sitting|child walking|moment of silence|silent reflection)\b/i, 9],
  ['clock-time', 'stage', /\b(clock|hour|hours|minute|minutes|wait|waiting|deadline)\b/i, 2],
  ['key-lock', 'stage', /\b(secret|secrets|hidden|lock|locked|unlock|key|keys|password|privacy|private|safe|safety|secure|security|closed|open the door)\b/i, 3],
  ['map-globe', 'stage', /\b(world|globe|global|country|countries|nation|nations|map|maps|international|across|everywhere|earth|planet)\b/i, 2],
  ['bridge', 'ocean', /\b(bridge|connect|connects|connected|connection|link|links|between|across the river|join|joined)\b/i, 2],
  ['lighthouse', 'ocean', /\b(lighthouse|guide|guidance|direction|lost|find the way|signal|warning|danger|dangerous|risk|risks)\b/i, 2],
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
  ['diver', 'ocean', /\b(diver|diving|scuba)\b/i, 6],
  ['fish', 'ocean', /\b(fish|fishes|underwater|coral|reef|marine|whale|shark|dolphin)\b/i, 4],
  ['elephant', 'meadow', /\b(elephant|elephants|wildlife|wild animal|jungle|safari|tiger|lion|leopard|rhino)\b/i, 3],
  ['goat', 'field', /\b(goat|goats)\b/i, 5],
  ['camel', 'field', /\b(camel|camels|caravan|dunes?|oasis)\b/i, 8],
  ['cow-goat', 'field', /\b(cow|cows|buffalo|cattle|livestock|dairy|milk|hen|hens|chicken|chickens|duck|ducks)\b/i, 3],
  // Carrying/fetching water is a person with a pot or bucket by the
  // water — never a boat (boat only when a boat/ship/sail is named).
  ['water-carrier', 'ocean', /\b(carry|carries|carrying|carried|fetch\w*|bring\w*|collect\w*|haul\w*)\b[^.?!]*\b(water|pot|pitcher|bucket|pail|vessel)\b|\b(pot|pitcher|bucket|pail)\b[^.?!]*\b(river|well|pond|tap|water)\b/i, 7],
  // Selling produce at a market/bazaar is a physical stall with crates
  // — never a chart (chart only when numbers/growth are named).
  ['market-stall', 'city', /\b(sell|sells|selling|sold|vendor|stall|shopkeeper|hawk\w*)\b[^.?!]*\b(vegetables?|fruit|produce|goods|market|bazaar|haat|shop)\b|\b(vegetables?|fruit|produce)\b[^.?!]*\b(market|bazaar|haat|stall)\b|\b(market|bazaar|haat)\s+stall\b/i, 6],
  ['market-stall', 'city', /\b(market|bazaar|haat)\b/i, 3],
  ['bird', 'meadow', /\b(bird|birds|fly|flies|flying|wings|feather|feathers|nest|pigeon|parrot|crow|eagle|owl)\b/i, 3],
  ['farm-crop', 'field', /\b(farm|farms|farmer|farmers|crop|crops|field|fields|harvest|rice|wheat|grain|grains|seed|seeds|soil|agriculture|grow food|plant|plants|planted)\b/i, 3],
  // Village scene heroes: the named place is the scene, people at
  // true scale inside it (never a giant witness over a generic crop).
  ['paddy-field', 'field', /\b(paddy|rice field|rice fields|wet field)\b/i, 7],
  ['paper-boats', 'meadow', /\bpaper boats?\b/i, 8],
  ['mother-cooking', 'interior', /\b(cook|cooks|cooking|cooked)\b[^.?!]*\b(rice|food|meal|curry|dal)\b|\bmother cooks\b/i, 7],
  ['canal-field', 'field', /\bcanals?\b/i, 6],
  ['village-pond', 'meadow', /\bponds?\b/i, 6],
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
  // proposition catalogue subjects (owner 2026-12-23): a named subject
  // must match its own hero, never an abstract motif or a duplicate.
  ['caterpillar', 'meadow', /\bcaterpillars?\b/i, 6],
  ['butterfly', 'meadow', /\bbutterfl(?:y|ies)\b/i, 6],
  ['river-flood', 'meadow', /\b(river|stream)\b[^.?!]*\bflood\w*\b|\bflood\w*\b[^.?!]*\b(village|homes?|houses?|fields?|roads?)\b|\bflooded village\b/i, 6],
  ['box', 'stage', /\b(box|crate|chest)\b[^.?!]*\b(contains?|holds?|inside|full of|filled)\b|\b(inside|in) the (box|crate|chest)\b/i, 5],
  ['earth', 'space', /\b(the earth|planet earth|earth's|above the earth|around the earth|orbit\w* earth)\b/i, 5],
  ['mars', 'space', /\bmars\b/i, 5],
  ['ocean-floor', 'ocean', /\b(ocean floor|sea floor|seabed|bottom of (?:our |the )?(?:own )?ocean)\b/i, 6],
];

const PEOPLE_RX = /\b(he|she|they|we|i|people|man|woman|men|women|children|child|mother|father|farmer|worker|teacher|student|doctor|king|queen|leader|friend|friends|family|villager|villagers|said|says|asked|told|spoke|speaks|looked|walked|went|came|stood|sat|smiled|laughed|cried)\b/i;

/** Meaning match: weighted subject/verb/object patterns; ties broken by
 *  earliest strong pattern. Score 0 = no semantic hero found. */
const POLYSEMY: [RegExp, string][] = [
  [/\briver bank\b/gi, 'river shore'], [/\bfilm star\b/gi, 'actor'],
  [/\bcall it\b/gi, 'name it'], [/\bsun rose\b/gi, 'sunrise'],
  [/\btrain (your|the|a) mind\b/gi, 'teach mind'],
  [/\bheart of (our|the|her|his) home\b/gi, 'centre of home'],
  [/\bheart sank\b/gi, 'grief sorrow'], [/\bwave of anger\b/gi, 'crowd anger'],
  [/\bdrowned in debt\b/gi, 'debt burden'], [/\bthrough the roof\b/gi, 'very high'],
  [/\bmarket is a jungle\b/gi, 'market danger'],
  [/\bbridge between\b/gi, 'connection between'],
];
const localNarrativeRules:readonly [RegExp,string][]=[
 [/কুকুর|कुत्ता|कुत्ते/u,'dog'],
 [/পাখি|পক্ষী|पक्षी|चिड़िया/u,'bird'],
 [/মস্তিষ্ক|दिमाग|मस्तिष्क/u,'brain'],
 [/আকাশ[^।.!]{0,18}(?:কালো|অন্ধকার)|आकाश[^।.!]{0,18}(?:काला|अंधेरा)/u,'dark sky'],
 [/ছোটবেলা|बचपन/u,'childhood'],
 [/মেয়ে[^।.!]{0,40}হাঁট|लड़की[^।.!]{0,40}चल/u,'little girl walking'],
 [/মেয়ে|মেয়েটি|लड़की/u,'little girl'],
 [/গ্রাম|गाँव|गांव/u,'village'],
 [/পুকুর|तालाब/u,'pond'],
 [/সকাল|সকালে|सुबह/u,'sunrise'],
 [/চুপচাপ[^।.!]{0,18}বস|चुपचाप[^।.!]{0,18}बैठ/u,'person sitting'],
 [/ভাবি|ভাবতে|सोचते|सोचता/u,'brain'],
 [/কেন[^।.!]{0,35}মৃত্যু[^।.!]{0,30}ভয়|मृत्यु[^।.!]{0,30}डर/u,'brain psychology'],
 [/পৃথিবী[^।.!]{0,30}সূর্য[^।.!]{0,40}(?:ঘোরে|ঘুরছে)|पृथ्वी[^।.!]{0,30}सूर्य[^।.!]{0,40}(?:घूमती|चक्कर)/u,'earth orbits sun'],
];
const localNarrativeText=(text:string)=>localNarrativeRules.filter(([rx])=>rx.test(text)).map(([,english])=>english).join(' ');
export function matchGeneral(caption: string, contextText = ''): GeneralMatch {
  let text = caption.trim();
  const equivalent=words(caption).filter(w=>canonical(w)!==w).map(canonical);
  const local=localNarrativeText(caption);if(local)text+=' '+local;
  if(/\bmorning\b/i.test(caption))text+=' sunrise';
  if(equivalent.length)text+=' '+[...new Set(equivalent)].join(' ');
  for (const [rx, rep] of POLYSEMY) text = text.replace(rx, rep);
  // Whole-script context at low weight: pronouns/references inherit the
  // previous sentence's subject instead of falling to an abstract motif.
  const context = contextText.trim();
  const scores = new Map<string, { score: number; setting: CoarseSetting; first: number }>();
  R.forEach(([hero, setting, rx, w], i) => {
    // Count distinct keyword hits: "signed a deal with a partner" is a
    // stronger handshake signal than one stray keyword.
    const hits = new Set((text.match(new RegExp(rx.source, 'gi')) ?? []).map(h => h.toLowerCase())).size;
    if (!hits) return;
    const cur = scores.get(hero) ?? { score: 0, setting, first: i };
    cur.score += w + Math.min(2, hits - 1) * 2;
    if (context && rx.test(context)) cur.score += 1;
    scores.set(hero, cur);
  });
  // Verb+object boosts: direction of change beats the noun alone.
  const boost = (hero: string, setting: CoarseSetting, rx: RegExp, w: number) => {
    if (!rx.test(text)) return;
    const cur = scores.get(hero) ?? { score: 0, setting, first: 99 };
    cur.score += w;
    scores.set(hero, cur);
  };
  boost('brain-mind','stage',/\bbrain\b/i,8);
  boost('sun-heat','meadow',/\bmorning\b|\bsunrise\b/i,2);
  boost('chart-fall', 'stage', /\b(market|price|prices|sales|economy|shares?)\b[^.?!]*\b(crash\w*|fell|fall\w*|drop\w*|declin\w*|collapse\w*)\b|\b(crash\w*|collapse\w*)\b[^.?!]*\b(market|economy)\b/i, 6);
  boost('chart-growth', 'stage', /\b(price|prices|cost|sales|market|income|wages?|revenue|profit)\b[^.?!]*\b(rose|rise\w*|increas\w*|grow\w*|surge\w*|doubl\w*|percent|\d)\b/i, 5);
  boost('bridge', 'ocean', /\b(build|built|building|construct\w*|cross\w*)\b[^.?!]*\bbridge\b|\bbridge\b[^.?!]*\b(river|across)\b/i, 6);
  boost('satellite', 'space', /\bsatellite\b/i, 5);
  boost('storm-rain', 'meadow', /\b(rain|storm|monsoon)\b[^.?!]*\b(flood\w*|village|road|home|field|destroy\w*)\b/i, 5);
  boost('ship-boat', 'ocean', /\b(boat|ship)\b[^.?!]*\b(carried|carry|sail\w*|cross\w*|across)\b/i, 5);
  boost('soldier-shield', 'field', /\b(soldiers|army|troops|guards?|guarded)\b/i, 5);
  boost('camel', 'field', /\b(camels?|caravan)\b/i, 6);
  boost('handshake', 'stage', /\b(sign\w*|made|reach\w*)\b[^.?!]*\b(deal|agreement|treaty)\b/i, 5);
  // Named subject + place beats time/emotion modifiers (muted test):
  // sunrise/hope/together describe the scene, they are not its hero.
  boost('paddy-field','field',/\b(farmer|farmers)\b[^.?!]*\b(paddy|field|fields|crop|crops|harvest)\b|\b(paddy|rice field)\b/i,9);
  boost('paper-boats','meadow',/\b(children|child|kids?)\b[^.?!]*\b(paper boats?|play\w*|sail\w*)\b|\bpaper boats?\b/i,9);
  boost('village-well','field',/\b(well|wells)\b[^.?!]*\b(dry|empty|no water|worries|worry)\b|\b(dry|empty)\b[^.?!]*\bwell\b/i,9);
  boost('canal-field','field',/\b(dig\w*|build\w*|make|making)\b[^.?!]*\b(canal|ditch|channel)\b|\bcanal\b[^.?!]*\b(field|village|water|irrigation)\b/i,9);
  boost('mother-cooking','interior',/\b(cook\w*|cooking)\b[^.?!]*\b(rice|food|meal|curry)\b/i,8);
  boost('village-pond','meadow',/\b(monsoon|rain|rains)\b[^.?!]*\bpond\b|\bpond\b[^.?!]*\b(rain|monsoon|fills|full)\b/i,8);
  boost('satellite','space',/\b(solar panels?|satellite|space station)\b/i,8);
  boost('planet','space',/\bearth\b[^.?!]*\b(small|tiny|blue light|behind|far away)\b/i,8);
  let best: GeneralMatch = {
    family: 'abstract', hero: null, setting: 'stage', score: 0,
    people: PEOPLE_RX.test(text),
  };
  for (const [hero, s] of scores) {
    if (s.score > best.score) {
      best = { family: hero, hero, setting: s.setting, score: s.score, people: PEOPLE_RX.test(text) };
    }
  }
  return best;
}

/**
 * The family that would actually be DRAWN for a caption (hero key
 * from meaning match on the intention focus), not the coarse
 * specific-family bucket. Repetition counting must use this:
 * money-coins stamped four times was invisible to the coarse count
 * because those captions sat in different coarse buckets
 * (owner verdict 2026-12-23: same image again and again).
 */
export function drawnFamilyFor(caption: string): string {
  const intention = analyzeIntention(caption);
  return matchGeneral(intention.focusText, intention.contextText).family;
}

/** How many earlier captions would draw the same hero family as
 * this one — the true repetition count for break-the-stamp. */
export function drawnFamilyRepeatCount(
  captions: readonly string[], index: number,
): number {
  if (index <= 0 || index >= captions.length + 1) return 0;
  const mine = drawnFamilyFor(captions[index] ?? '');
  if (mine === 'abstract') return 0;
  return captions.slice(0, index).filter(c => drawnFamilyFor(c) === mine).length;
}

/** Abstract motifs for unmatched sentences — each a different STRUCTURE
 *  (arch / path / doorway / flag / speech / steps / circle window), so
 *  consecutive unmatched scenes never repeat one image recoloured. */
const ABSTRACT_MOTIFS = ['arch-sun', 'winding-path', 'doorway-light', 'flag-hill', 'speech-bubbles', 'rising-steps', 'circle-window', 'river-bend'] as const;

function abstractHero(d: D, motif: string, pal: StyleProfile['palette']): VectorPath[] {
  const p: VectorPath[] = [];
  if (motif === 'arch-sun') {
    p.push(d.blob('Great arch', [[0.24, 0.88], [0.24, 0.4], [0.36, 0.16], [0.5, 0.1], [0.64, 0.16], [0.76, 0.4], [0.76, 0.88]], pal.mid));
    p.push(d.blob('Arch opening', [[0.33, 0.88], [0.33, 0.44], [0.42, 0.24], [0.5, 0.2], [0.58, 0.24], [0.67, 0.44], [0.67, 0.88]], pal.sky));
    p.push(d.ellipse('Arch sun', 0.5, 0.46, 0.11, 0.11, pal.accent));
    p.push(...d.person('Figure in arch', 0.5, 0.88, 0.3, '#c68863', '#31435c', '#22304a'));
  } else if (motif === 'winding-path') {
    p.push(d.poly('Winding path', [[0.44, 1.02], [0.52, 0.8], [0.4, 0.66], [0.5, 0.54], [0.56, 0.54], [0.48, 0.66], [0.6, 0.8], [0.62, 1.02]], '#e8d9ae'));
    p.push(...d.roundTree('Path tree', 0.78, 0.82, 0.42, pal.ground, pal.mid));
    p.push(...d.pine('Path pine', 0.18, 0.8, 0.4, pal.ground, pal.mid));
    p.push(...d.person('Walker', 0.53, 0.86, 0.3, '#8a5a3b', '#7a3b4f', '#5d2c3c'));
    p.push(d.ellipse('Distant sun', 0.5, 0.3, 0.08, 0.08, pal.accent));
  } else if (motif === 'doorway-light') {
    p.push(d.rect('Door frame', 0.36, 0.18, 0.28, 0.7, 0.02, '#8a5a2b'));
    p.push(d.rect('Door light', 0.395, 0.215, 0.21, 0.635, 0.015, '#ffe9a8'));
    p.push(d.poly('Light spill', [[0.395, 0.85], [0.605, 0.85], [0.78, 1.02], [0.22, 1.02]], '#f7d98a'));
    p.push(...d.person('Figure at door', 0.5, 0.88, 0.34, '#e0aa7e', '#2f5d50', '#21463c'));
  } else if (motif === 'flag-hill') {
    p.push(d.ground('Flag hill', 0.62, pal.mid, 0.05, 3));
    p.push(d.rect('Flag pole', 0.495, 0.16, 0.012, 0.5, 0.004, '#5d4632'));
    p.push(d.poly('Flag', [[0.507, 0.16], [0.72, 0.22], [0.507, 0.32]], pal.accent));
    p.push(...d.person('Flag bearer', 0.42, 0.78, 0.28, '#c68863', '#a03d3d', '#7a2c2c'));
    p.push(...d.person('Companion', 0.6, 0.8, 0.26, '#8a5a3b', '#31435c', '#22304a'));
  } else if (motif === 'speech-bubbles') {
    const bubble = (cx: number, cy: number, r: number, c: string, tail: number) => [
      d.ellipse(`Bubble ${cx}`, cx, cy, r, r * 0.78, c),
      d.poly(`Bubble tail ${cx}`, [[cx - r * 0.3, cy + r * 0.6], [cx + tail, cy + r * 1.25], [cx + r * 0.25, cy + r * 0.62]], c),
    ];
    p.push(...bubble(0.36, 0.34, 0.17, '#ffffff', -0.08));
    p.push(...bubble(0.66, 0.26, 0.13, pal.accent, 0.07));
    p.push(...bubble(0.56, 0.52, 0.1, pal.far, 0.05));
    [0.3, 0.36, 0.42].forEach((x, i) => p.push(d.ellipse(`Bubble dot ${i}`, x, 0.34, 0.018, 0.018, pal.ground)));
    p.push(...d.person('Speaker left', 0.3, 0.95, 0.36, '#c68863', '#31435c', '#22304a'));
    p.push(...d.person('Speaker right', 0.7, 0.95, 0.36, '#8a5a3b', '#7a3b4f', '#5d2c3c'));
  } else if (motif === 'rising-steps') {
    for (let i = 0; i < 5; i++) {
      p.push(d.rect(`Step block ${i}`, 0.12 + i * 0.15, 0.88 - i * 0.13, 0.17, 0.13 + i * 0.13, 0.012, i % 2 ? pal.mid : pal.far));
    }
    p.push(...d.person('Climber', 0.62, 0.62, 0.3, '#e0aa7e', '#a03d3d', '#7a2c2c'));
    p.push(d.ellipse('Goal sun', 0.86, 0.18, 0.075, 0.075, pal.accent));
    p.push(d.sparkle('Goal sparkle', 0.86, 0.18, 0.12, '#ffd968'));
  } else if (motif === 'circle-window') {
    p.push(d.ellipse('Great circle', 0.5, 0.44, 0.3, 0.3, pal.far));
    p.push(d.ellipse('Circle view', 0.5, 0.44, 0.26, 0.26, pal.sky));
    p.push(d.ellipse('Circle sun', 0.6, 0.34, 0.06, 0.06, pal.accent));
    p.push(d.ground('Circle hills', 0.56, pal.mid, 0.02, 5));
    p.push(...d.roundTree('Circle tree', 0.42, 0.66, 0.24, pal.ground, pal.mid));
    p.push(...d.person('Watcher', 0.5, 0.98, 0.3, '#c68863', '#31435c', '#22304a'));
  } else { // river-bend
    p.push(d.poly('River bend', [[0.3, 1.02], [0.42, 0.78], [0.62, 0.66], [0.58, 0.52], [0.72, 0.52], [0.74, 0.68], [0.56, 0.8], [0.52, 1.02]], '#5da8c8'));
    p.push(...d.roundTree('River tree', 0.2, 0.84, 0.4, pal.ground, pal.mid));
    p.push(...d.pine('River pine', 0.86, 0.82, 0.42, pal.ground, pal.mid));
    p.push(d.ellipse('River sun', 0.5, 0.22, 0.07, 0.07, pal.accent));
    p.push(...d.birds('River birds', 0.66, 0.3, 0.9, '#46648c'));
  }
  return p;
}

export interface GeneralPlan {
  intention: SentenceIntention;
  family: string;
  hero: string | null;
  setting: SceneSetting;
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

function planOne(caption: string, sceneIndex: number, ctx: IntentionContext, used: Set<string>, usedSettings: Set<string>): GeneralPlan {
  const intention = analyzeIntention(caption, { captions: ctx.captions, index: ctx.index ?? sceneIndex });
  const hint = ctx.visualHint?.trim() ?? '';
  let m = matchGeneral(intention.focusText, [intention.contextText, hint].filter(Boolean).join(' '));
  // Direction authoritative (owner 2026-12-23): model subject/setting
  // decide hero/setting/style. Caption keyword (dropped->chart,
  // make->worker) must never override directed subject.
  const dir = ctx.direction;
  // Exact local subject words in this caption are stronger than a carried
  // English context subject. Never turn Bengali water into a previous office.
  const localConcrete=words(caption).some(w=>canonical(w)!==w&&
    ['water','river','tree','forest','factory','electricity','sun','moon','home','food'].includes(canonical(w)));
  const localMatch=localConcrete||localNarrativeText(caption)||/\bmorning\b|\bbrain\b|moment of silence|silent reflection/i.test(caption)?matchGeneral(caption):undefined;

  const continuity=/^(?:then|but|after|the next day|everything)|তারপর|পরের দিন|কিন্তু|সেই মুহূর্ত|लेकिन|अगले दिन|उसके बाद/u.test(caption.trim());
  const idx=ctx.index??sceneIndex;
  const previous=continuity&&idx>0?matchGeneral(ctx.captions?.[idx-1]??''):undefined;
  if(localMatch?.hero)m=localMatch;
  else if(!matchGeneral(caption).hero&&previous?.hero)m=previous;
  else if (dir?.subject) {
    const subjectMatch = matchGeneral(dir.plan?.layers.find(l => l.role === 'hero')?.name ?? dir.subject);
    const dm = subjectMatch.hero ? subjectMatch : matchGeneral(`${dir.subject} ${dir.setting}`);
    if (dm.hero) m = { ...dm, people: m.people };
    else m = { family: 'composed', hero: null, setting: dm.setting, score: 99, people: m.people };
  } else if (!m.hero && (hint || intention.contextText)) {
    // Context/hint only fills in an unnamed subject (pronoun scenes);
    // it must never replace a subject this caption names itself —
    // that turned goats into the previous scene's crop and a boat
    // into the previous scene's chart.
    m = matchGeneral(hint || intention.contextText);
  }
  const h = hash(caption.trim().toLowerCase());
  const family = m.hero ?? (ctx.direction ? `composed-${ctx.direction.setting.toLowerCase().replace(/[^a-z]+/g,'-').slice(0,28)}` : `abstract-${ABSTRACT_MOTIFS[(h + sceneIndex) % ABSTRACT_MOTIFS.length]}`);
  const details = detailForSentence(caption);
  // Style follows the script/audio, never a house template.
  const dirText = ctx.direction ? `${ctx.direction.subject} ${ctx.direction.setting} ${ctx.direction.style}` : '';
  const baseStyle = dirText
    ? styleForScript([dirText, ...(ctx.captions ?? [caption])])
    : styleForScript(ctx.captions?.length ? ctx.captions : [caption]);
  const style = styleForScene(baseStyle, intention.intention);
  // Setting candidates: hero-plausible first, then style-preferred, then all.
  const candidates: SceneSetting[] = [];
  const HERO_SETTING_OVERRIDE: Record<string, SceneSetting[]> = {
    goat: ['field', 'garden', 'riverbank'],
    'seated-dog':['riverbank','garden','field'],
    'dark-sky':['field','riverbank','night-street'],
    'literal-person':['field','riverbank','street'],
    'water-carrier': ['riverbank', 'field', 'garden'],
    'market-stall': ['market', 'street'],
    // Subject places are pinned (owner 2026-12-23: same background
    // still): rotation among generic settings erased subject identity.
    // Variety comes from layout/camera/seed inside the subject place.
    'paddy-field': ['paddy-terrace'],
    'paper-boats': ['village-pond'],
    'mother-cooking': ['courtyard'],
    'village-well': ['dry-well'],
    'canal-field': ['canal-bank'],
    'village-pond': ['village-pond'],
    smartphone: ['tech-studio'],
    computer: ['tech-studio'],
    'robot-ai': ['tech-studio'],
    microscope: ['science-lab'],
  };
  const plausible = m.hero
    ? (HERO_SETTING_OVERRIDE[m.hero] ?? settingsForHero(m.hero))
    : (style.settings as SceneSetting[]);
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
    // Village scenes are already staged wide scenes: top-down would
    // shrink them onto a tabletop, over-shoulder would add a giant
    // foreground head. Eye-level low-angle keeps them grounded.
    const camera = m.hero && ['paddy-field','paper-boats','mother-cooking','village-well','canal-field','village-pond'].includes(m.hero)
      ? 'low-angle' as CameraShot
      : CAMERAS[(Math.floor(h / 5) + sceneIndex + Math.floor(attempt / 2)) % CAMERAS.length];
    const rotated = (Math.floor(h / 7) + sceneIndex + attempt) % 3;
    // Variant must match the named subject, not rotation luck: a cow
    // caption must never draw the goat variant (or vice versa), a
    // vegetable stall shows vegetables, a bucket is carried as a bucket.
    const subjectText = `${caption} ${ctx.direction?.subject ?? ''}`;
    const variant = m.hero === 'cow-goat' ? 0
      : m.hero === 'market-stall'
        ? /\bvegetables?\b/i.test(subjectText) ? 0
          : /\b(fruit|mango\w*|orange\w*|banana\w*)\b/i.test(subjectText) ? 1
          : /\b(grain|rice|sacks?)\b/i.test(subjectText) ? 2 : rotated
      : m.hero === 'storm-rain'
        ? /\bumbrella\b/i.test(subjectText) ? 1
          : /\b(tornado|cyclone|twister)\b/i.test(subjectText) ? 2 : 0
      : m.hero === 'water-carrier'
        ? /\b(bucket|pail)\b/i.test(subjectText) ? 1
          : /\b(pole|two pots|shoulder)\b/i.test(subjectText) ? 2
          : /\b(pot|pitcher|vessel|head)\b/i.test(subjectText) ? 0 : rotated
      : rotated;
    const signature = `${family}|${setting}|L${layout}|${camera}|V${variant}|${details.join('+') || 'nodetail'}|${intention.intention}`;
    const compositionKey = `${setting}|L${layout}|${camera}|${family}`;
    if (used.has(signature) || used.has(compositionKey)) continue;
    // Prefer a setting not yet used in this video.
    if (attempt < candidates.length && usedSettings.has(setting)) continue;
    chosen = {
      intention, family, hero: m.hero, setting, layout, variant,
      palette: 0, camera, details, style, signature,
    };
    break outer;
  }
  if (!chosen) { // exhaustive fallback, still varied by index
    const setting = candidates[sceneIndex % candidates.length];
    chosen = {
      intention, family, hero: m.hero, setting,
      layout: sceneIndex % 4, variant: m.hero === 'cow-goat' ? 0 : sceneIndex % 3, palette: 0,
      camera: m.hero && ['paddy-field','paper-boats','mother-cooking','village-well','canal-field','village-pond'].includes(m.hero) ? 'low-angle' : CAMERAS[sceneIndex % CAMERAS.length], details, style,
      signature: `${family}|${setting}|L${sceneIndex % 4}|${CAMERAS[sceneIndex % CAMERAS.length]}|V${sceneIndex % 3}|${details.join('+') || 'nodetail'}|${intention.intention}|${sceneIndex}`,
    };
  }
  used.add(chosen.signature);
  used.add(`${chosen.setting}|L${chosen.layout}|${chosen.camera}|${chosen.family}`);
  usedSettings.add(chosen.setting);
  return chosen;
}

/** Plan with whole-video memory: when captions are known, earlier
 *  scenes are planned first so this scene cannot repeat them. */
export function planGeneral(caption: string, sceneIndex: number, ctx: IntentionContext = {}): GeneralPlan {
  const used = new Set<string>();
  const usedSettings = new Set<string>();
  if (ctx.captions?.length) {
    const idx = ctx.index ?? sceneIndex;
    let plan: GeneralPlan | null = null;
    for (let i = 0; i <= idx && i < ctx.captions.length; i++) {
      plan = planOne(ctx.captions[i], i, { captions: ctx.captions, index: i, direction: ctx.directions?.[i] ?? (i===idx?ctx.direction:undefined), directions: ctx.directions }, used, usedSettings);
    }
    if (plan && ctx.captions[idx] === caption) return plan;
  }
  return planOne(caption, sceneIndex, ctx, used, usedSettings);
}

export function planVideo(captions: string[]): GeneralPlan[] {
  const used = new Set<string>();
  const usedSettings = new Set<string>();
  return captions.map((c, i) => planOne(c, i, { captions, index: i }, used, usedSettings));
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


/** Catalogue-miss composition: subject shapes in its setting world,
 * never a random worker/chart/abstract motif. */
function composedSubjectPaths(d: D, subject: string, setting: string, pal: StyleProfile['palette'], cx: number, baseY: number, h: number): VectorPath[] {
  const t = `${subject} ${setting}`.toLowerCase();
  const p: VectorPath[] = [];
  const cy = baseY - h * 0.45;
  if (/mountain|peak|everest|hill/.test(t)) {
    // Faceted massif, never a plain triangle: shoulders, light/shade
    // faces, central ridge, snow cap with gullies, strata, scree.
    p.push(d.poly('Composed mountain shoulder left', [[cx-0.44,baseY],[cx-0.3,cy+h*0.08],[cx-0.2,baseY]], pal.far));
    p.push(d.poly('Composed mountain shoulder right', [[cx+0.44,baseY],[cx+0.32,cy+h*0.12],[cx+0.18,baseY]], pal.far));
    p.push(d.poly('Composed mountain light face', [[cx-0.36,baseY],[cx-0.24,cy+h*0.06],[cx-0.17,cy+h*0.12],[cx-0.09,cy-h*0.14],[cx-0.04,cy-h*0.06],[cx,baseY-h*0.78],[cx,baseY]], pal.mid));
    p.push(d.poly('Composed mountain shade face', [[cx,baseY-h*0.78],[cx+0.08,cy-h*0.12],[cx+0.13,cy-h*0.02],[cx+0.22,cy+h*0.16],[cx+0.36,baseY],[cx,baseY]], pal.ground));
    p.push(d.poly('Composed mountain ridge facet', [[cx,baseY-h*0.78],[cx+0.08,cy-h*0.12],[cx+0.04,cy+h*0.2],[cx,baseY]], pal.ground));
    p.push(d.poly('Composed mountain snow cap', [[cx-0.1,baseY-h*0.6],[cx-0.04,baseY-h*0.68],[cx,baseY-h*0.78],[cx+0.07,baseY-h*0.62],[cx+0.11,baseY-h*0.54],[cx+0.05,baseY-h*0.6],[cx+0.01,baseY-h*0.52],[cx-0.04,baseY-h*0.62]], '#ffffff'));
    p.push(d.poly('Composed mountain snow gully', [[cx-0.08,baseY-h*0.5],[cx-0.03,baseY-h*0.58],[cx-0.01,baseY-h*0.34],[cx-0.05,baseY-h*0.28]], '#eef4f8'));
    [0.05,0.18,0.3].forEach((oy,i)=>p.push(d.line(`Composed mountain strata ${i}`,[[cx-0.28+oy*0.3,baseY-h*(0.34-oy)],[cx-0.08,baseY-h*(0.4-oy)],[cx+0.12,baseY-h*(0.36-oy)],[cx+0.27-oy*0.25,baseY-h*(0.3-oy)]],pal.ground,0.008)));
    p.push(d.poly('Composed mountain scree', [[cx-0.42,baseY],[cx-0.22,baseY-h*0.1],[cx+0.05,baseY-h*0.06],[cx+0.3,baseY-h*0.1],[cx+0.44,baseY]], pal.far));
  } else if (/ship|boat|titanic|wreck|submarine|submersible/.test(t)) {
    // Liner with tiers, funnels, masts and porthole rows.
    p.push(d.poly('Composed vessel hull', [[cx-0.42,cy],[cx+0.3,cy-h*0.04],[cx+0.44,cy+h*0.05],[cx+0.34,cy+h*0.2],[cx-0.3,cy+h*0.24],[cx-0.4,cy+h*0.14]], pal.ground));
    p.push(d.poly('Composed vessel hull bottom', [[cx-0.4,cy+h*0.15],[cx+0.38,cy+h*0.08],[cx+0.34,cy+h*0.2],[cx-0.3,cy+h*0.24]], pal.accent));
    p.push(d.poly('Composed vessel deck tier', [[cx-0.34,cy],[cx-0.32,cy-h*0.13],[cx+0.26,cy-h*0.16],[cx+0.28,cy-h*0.03]], '#f2ede2'));
    p.push(d.poly('Composed vessel deck tier two', [[cx-0.28,cy-h*0.13],[cx-0.26,cy-h*0.22],[cx+0.2,cy-h*0.24],[cx+0.22,cy-h*0.15]], '#faf6ea'));
    [-0.22,-0.08,0.06,0.18].forEach((o,i)=>{
      p.push(d.poly(`Composed vessel funnel ${i}`, [[cx+o,cy-h*0.22],[cx+o-0.015,cy-h*0.42],[cx+o+0.05,cy-h*0.42],[cx+o+0.065,cy-h*0.22]], '#c98d4d'));
      p.push(d.poly(`Composed vessel funnel cap ${i}`, [[cx+o-0.015,cy-h*0.42],[cx+o+0.05,cy-h*0.42],[cx+o+0.047,cy-h*0.36],[cx+o-0.01,cy-h*0.36]], '#26313d'));
    });
    p.push(d.line('Composed vessel foremast', [[cx+0.34,cy-h*0.02],[cx+0.37,cy-h*0.34]], pal.ground, 0.008));
    p.push(d.line('Composed vessel aft mast', [[cx-0.37,cy],[cx-0.4,cy-h*0.3]], pal.ground, 0.008));
    for (let i=0;i<9;i++) p.push(d.ellipse(`Composed vessel porthole ${i}`,cx-0.34+i*0.085,cy+h*0.07-i*0.004,0.014,0.016,'#f4e3b0'));
    for (let i=0;i<8;i++) p.push(d.ellipse(`Composed vessel deck window ${i}`,cx-0.28+i*0.075,cy-h*0.07,0.011,0.013,'#3d5a74'));
  } else if (/fish|whale|shark|snailfish|creature|animal|bird/.test(t)) {
    p.push(d.blob('Composed creature subject', [[cx-0.32,cy],[cx-0.1,cy-h*0.28],[cx+0.2,cy-h*0.2],[cx+0.34,cy],[cx+0.18,cy+h*0.22],[cx-0.12,cy+h*0.24]], pal.mid));
    p.push(d.poly('Composed creature tail', [[cx-0.3,cy],[cx-0.46,cy-h*0.24],[cx-0.42,cy+h*0.2]], pal.mid));
    p.push(d.ellipse('Composed creature eye', cx+0.2, cy-h*0.05, 0.025, 0.025, '#ffffff'));
  } else if (/planet|mars|moon|star|rocket|space/.test(t)) {
    p.push(d.ellipse('Composed planet subject', cx, cy, h*0.34, h*0.34, pal.accent));
    p.push(d.blob('Composed planet land', [[cx-0.14,cy-h*0.12],[cx+0.02,cy-h*0.2],[cx+0.1,cy],[cx-0.06,cy+h*0.1]], pal.mid));
    p.push(d.ellipse('Composed planet ring', cx, cy, h*0.46, h*0.14, 'none', pal.far, 0.012));
  } else if (/tree|forest|plant|flower/.test(t)) {
    p.push(...d.roundTree('Composed tree subject', cx, baseY, h*1.15, pal.ground, pal.mid));
  } else if (/house|building|city|tower|temple|palace|home|village/.test(t)) {
    p.push(d.rect('Composed building subject', cx-0.22, cy-h*0.1, 0.44, h*0.62, 0.015, pal.wall));
    p.push(d.poly('Composed building roof', [[cx-0.27,cy-h*0.1],[cx,cy-h*0.42],[cx+0.27,cy-h*0.1]], pal.accent));
    [-0.12,0.02].forEach((o,i)=>p.push(d.rect(`Composed building window ${i}`,cx+o,cy+h*0.08,0.09,h*0.16,0.008,pal.mid)));
    p.push(d.rect('Composed building door', cx-0.045, baseY-h*0.3, 0.09, h*0.3, 0.008, pal.ground));
  } else if (/person|man|woman|farmer|diver|child|mother|king|queen|worker|teacher/.test(t)) {
    p.push(...d.person('Composed person subject', cx, baseY, h*1.05, '#c68863', pal.accent, pal.ground));
  } else {
    // Landmark silhouette from the setting itself: arch + disc + ground,
    // tinted by world palette — reads as that place, not random object.
    p.push(d.blob('Composed setting landmark', [[cx-0.3,baseY],[cx-0.26,cy-h*0.2],[cx,cy-h*0.55],[cx+0.26,cy-h*0.2],[cx+0.3,baseY]], pal.mid));
    p.push(d.blob('Composed setting opening', [[cx-0.17,baseY],[cx-0.14,cy],[cx,cy-h*0.34],[cx+0.14,cy],[cx+0.17,baseY]], pal.sky));
    p.push(d.ellipse('Composed setting disc', cx, cy-h*0.05, 0.09, 0.09, pal.accent));
  }
  return p;
}

/** No repeated background pattern template for ANY script/world.
 * Background is clean colour (cleanComposition); place illustration
 * only when place is the meaning. Light only from a real source in
 * the hero itself, never decorative ray trapezoids. */
function worldFeelingPaths(_d: D, _styleId: string, _setting: string, _pal: StyleProfile['palette'], _seed: number): VectorPath[] {
  return [];
}

export function generalComposition(caption: string, sceneIndex: number, landscape: boolean, ctx: IntentionContext = {}): { family: string; composition: Composition; signature: string } {
  const plan = planGeneral(caption, sceneIndex, ctx);
  const m = matchGeneral(plan.intention.focusText, plan.intention.contextText);
  const d = new D(landscape);
  // Emotion colour grading follows the script (flat steps, no gradient).
  const gradeMap: Record<string, EmotionGrade> = {
    warning: 'fear', negation: 'sorrow', conclusion: 'hope', reveal: 'hope', question: 'neutral',
  };
  const pal = designedPaletteForSetting(plan.setting, plan.style.palette,
    gradeMap[plan.intention.intention] ?? 'neutral', { strength: 0.45 });
  const seed = (hash(caption) % 89) + sceneIndex * 3;
  const { back, mid, front, bg } = drawSetting(d, plan.setting, pal, seed);

  // Layout: hero placement/size + support people genuinely move.
  const layouts = [
    { cx: 0.5, baseY: 0.9, h: 0.66 },
    { cx: 0.38, baseY: 0.92, h: 0.7 },
    { cx: 0.62, baseY: 0.92, h: 0.7 },
    { cx: 0.5, baseY: 0.97, h: 0.82 },
  ];
  const lay = { ...layouts[plan.layout] };
  const WIDE: Record<string, number> = { bridge: 1.3, handshake: 1.25, crowd: 1.2, 'city-towers': 1.15, 'farm-crop': 1.15, 'ocean-wave': 1.2, parliament: 1.15, bank: 1.1, goat: 1.12, 'market-stall': 1.15, 'water-carrier': 1.1 };
  if (plan.hero && WIDE[plan.hero]) lay.h = Math.min(0.82, lay.h * WIDE[plan.hero]);
  // Camera shot changes framing genuinely, not just position.
  if (plan.camera === 'close-up') { lay.h = Math.min(0.85, lay.h * 1.3); lay.baseY = 0.98; }
  if (plan.camera === 'wide') { lay.h *= 0.82; lay.baseY = 0.88; }
  if (plan.camera === 'low-angle') { lay.h = Math.min(0.8, lay.h * 1.15); lay.baseY = 0.96; }
  if (plan.camera === 'top-down') { lay.h *= 0.6; lay.baseY = 0.78; }
  if (!landscape) { lay.h *= 0.56; lay.baseY = Math.min(0.92, lay.baseY); }
  // Sentence-specific detail objects are co-heroes: when the sentence
  // names a cracked pot / grocery bag / medical bill, THAT object takes
  // the frame and the generic hero shrinks to support. This is what
  // stops eight money frames repeating giant coin + bag.
  const DETAIL_HERO_DUP: Record<string, string[]> = {
    'river-boat': ['ship-boat', 'ocean-wave', 'fish', 'water-carrier', 'paper-boats', 'village-pond'],
    'water-tap': ['water-carrier', 'village-well'],
    'grocery-bag': ['market-stall'],
    'shopping-bags': ['market-stall'],
    'wheat-sheaf': ['farm-crop', 'tractor', 'paddy-field', 'canal-field', 'mother-cooking'],
    'hospital-cross': ['hospital-heart', 'medicine'],
    'school-bag': ['school', 'book-education'],
  };
  // Village scene heroes already contain their named objects; a
  // detail co-hero would shrink/shift the whole scene off its ground.
  const VILLAGE_SCENES = ['paddy-field','paper-boats','mother-cooking','village-well','canal-field','village-pond'];
  const details = (plan.hero && VILLAGE_SCENES.includes(plan.hero) ? [] : plan.details)
    .filter(k => !(plan.hero && ((DETAIL_HERO_DUP[k] ?? []).includes(plan.hero)||k==='question-sign'))
    && !(plan.hero==='literal-person'&&k==='wheat-sheaf'&&!/\b(?:wheat|harvest|crops?|grain|paddy)\b/i.test(caption)));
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
    if(plan.hero==='literal-person'){
      const description=caption+' '+localNarrativeText(caption)+(/moment of silence|silent reflection/i.test(caption)?' person sitting':'');
      return drawPerson(d,cx,baseY,h,{...personFromText(description),name:'Narrated person'});
    }
    if (!plan.hero || !HEROES[plan.hero]) return [];
    const det = heroDetailPaths(d, cx, baseY, h, plan.hero, pal, { variant: plan.variant });
    return [...det.under, ...HEROES[plan.hero](d, cx, baseY, h, plan.variant), ...det.over];
  };
  const heroPaths: VectorPath[] = details.length >= 2
    ? [] // detail objects carry the sentence; generic hero would repeat
    : plan.hero && (HEROES[plan.hero]||plan.hero==='literal-person')
      ? heroWithDetail(lay.cx, lay.baseY, lay.h)
      : plan.family.startsWith('composed-')
        ? composedSubjectPaths(d, ctx.direction?.subject ?? caption, ctx.direction?.setting ?? '', pal, lay.cx, lay.baseY, lay.h)
        : abstractHero(d, plan.family.replace('abstract-', ''), pal);
  if (plan.camera === 'top-down') {
    // Tabletop plane under objects — top-down reads instantly.
    detailPaths.unshift(d.ellipse('Tabletop', 0.5, 0.82, 0.42, 0.16, pal.far));
    detailPaths.unshift(d.ellipse('Tabletop shade', 0.5, 0.85, 0.42, 0.16, pal.mid));
  }
  if (plan.camera === 'over-shoulder') {
    // Big foreground shoulder/head silhouette, hero beyond it.
    const sx = plan.layout % 2 ? 0.1 : 0.9;
    detailPaths.push(d.ellipse('Over-shoulder head', sx, 0.78, 0.07, 0.07, '#2c2118'));
    detailPaths.push(d.blob('Over-shoulder body', [
      [sx - 0.11, 1.05], [sx - 0.09, 0.88], [sx - 0.03, 0.83], [sx + 0.05, 0.85],
      [sx + 0.1, 0.92], [sx + 0.11, 1.05],
    ], '#31435c'));
  }

  const support: VectorPath[] = [];
  const heroHasPerson = ['water-carrier', 'market-stall', 'family-home', 'child-play', 'crowd','literal-person','paddy-field','paper-boats','mother-cooking','village-well','canal-field','village-pond']
    .includes(plan.hero ?? '');
  if (m.people && plan.hero && !heroHasPerson) {
    // Proper figures: pose/emotion/clothing read from the sentence.
    // Correctly sized against the scene (owner 2026-12-23: farmer
    // huge over the field) — an adult is roughly half the frame
    // height in landscape, feet on the ground plane, never a giant.
    const px = plan.layout === 1 ? 0.8 : plan.layout === 2 ? 0.2 : 0.18;
    support.push(...drawPerson(d, px, 0.94, landscape ? 0.46 : 0.5,
      { ...personFromText(caption), name: 'Witness' }));
    if (plan.layout === 0) {
      support.push(...drawPerson(d, 0.84, 0.94, landscape ? 0.4 : 0.44,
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
    const other = matchGeneral(inten.otherText, inten.contextText);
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
  const grainPaths = focalGrain(d, 'Paper grain', pal.ground, [lay.cx, 0.5],
    { density: 20, seed } as never);

  const feelingPaths = worldFeelingPaths(d, plan.style.id, plan.setting, pal, seed);
  const rawLayers = [
    L('Setting background', back, 'fade', 0),
    L('Setting midground', mid, 'slide-up', 0.08),
    ...(feelingPaths.length ? [L(`World feeling ${plan.style.id}`, feelingPaths, 'fade' as const, 0.1, 'float' as const)] : []),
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
  // Path budget: no layer may exceed the drawing limit (512 paths).
  const chunked = rawLayers.flatMap((layer) => {
    if (layer.paths.length <= 460) return [layer];
    const parts = [];
    for (let i = 0; i < layer.paths.length; i += 460) {
      parts.push({ ...layer, name: `${layer.name} ${parts.length + 1}`, paths: layer.paths.slice(i, i + 460) });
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
  return { family: plan.family, composition, signature: plan.signature };
}
