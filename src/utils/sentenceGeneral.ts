import { D, L, type Composition, type HeroFn } from './sentenceDraw';
import { HEROES_A } from './sentenceHeroesA';
import { HEROES_B } from './sentenceHeroesB';
import { HEROES_C } from './sentenceHeroesC';
import type { VectorPath } from './vectorForge';
import { analyzeIntention, type IntentionContext, type SentenceIntention } from './sentenceIntention';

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

export type Setting = 'meadow' | 'interior' | 'night' | 'ocean' | 'city' | 'field' | 'space' | 'stage';

export interface GeneralMatch {
  family: string;      // hero key, or 'abstract-<motif>' when unmatched
  hero: string | null;
  setting: Setting;
  score: number;
  people: boolean;     // sentence is about people acting/speaking
}

type Rule = [hero: string, setting: Setting, rx: RegExp, weight: number];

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
  ['monument-history', 'meadow', /\b(history|historical|ancient|century|centuries|ruins|monument|heritage|civilization|civilisation|independence|freedom fighter|old times|past|years ago)\b/i, 3],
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
  [/\briver bank\b/gi, 'river shore'], [/\bfilm star\b/gi, 'actor'],
  [/\bcall it\b/gi, 'name it'], [/\bsun rose\b/gi, 'sunrise'],
  [/\btrain (your|the|a) mind\b/gi, 'teach mind'],
  [/\bheart of (our|the|her|his) home\b/gi, 'centre of home'],
  [/\bheart sank\b/gi, 'grief sorrow'], [/\bwave of anger\b/gi, 'crowd anger'],
  [/\bdrowned in debt\b/gi, 'debt burden'], [/\bthrough the roof\b/gi, 'very high'],
  [/\bmarket is a jungle\b/gi, 'market danger'],
  [/\bbridge between\b/gi, 'connection between'],
];
export function matchGeneral(caption: string, contextText = ''): GeneralMatch {
  let text = caption.trim();
  for (const [rx, rep] of POLYSEMY) text = text.replace(rx, rep);
  // Whole-script context at low weight: pronouns/references inherit the
  // previous sentence's subject instead of falling to an abstract motif.
  const context = contextText.trim();
  const scores = new Map<string, { score: number; setting: Setting; first: number }>();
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
  const boost = (hero: string, setting: Setting, rx: RegExp, w: number) => {
    if (!rx.test(text)) return;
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
      best = { family: hero, hero, setting: s.setting, score: s.score, people: PEOPLE_RX.test(text) };
    }
  }
  return best;
}

/* ---------- palettes (structure varies first; palette is secondary) ---------- */
const PALETTES = [
  { sky: '#bfe3f2', far: '#8fc3a8', mid: '#5da271', ground: '#3f7d55', accent: '#f2c14e', wall: '#f3e9d2' },
  { sky: '#f7d9b8', far: '#e0a878', mid: '#c47b4a', ground: '#8a5a35', accent: '#d95f6e', wall: '#f9ecd8' },
  { sky: '#d8e6f7', far: '#9db8d8', mid: '#6d8fb8', ground: '#46648c', accent: '#f2c14e', wall: '#eef3fa' },
  { sky: '#e6dcf5', far: '#b8a3d9', mid: '#8a6fc0', ground: '#5d478c', accent: '#ffd968', wall: '#f4eefc' },
  { sky: '#fdeec9', far: '#f2c98a', mid: '#d99a4e', ground: '#a86f2f', accent: '#3f7d8c', wall: '#fdf6e0' },
  { sky: '#cfe8dd', far: '#8fc7ae', mid: '#4d9161', ground: '#2f6b45', accent: '#e8834f', wall: '#eef7ee' },
];

function settingLayers(d: D, setting: Setting, pal: typeof PALETTES[number], seed: number): { back: VectorPath[]; mid: VectorPath[]; front: VectorPath[]; bg: string } {
  const back: VectorPath[] = [], mid: VectorPath[] = [], front: VectorPath[] = [];
  let bg = pal.sky;
  if (setting === 'space' || setting === 'night') {
    bg = setting === 'space' ? '#141b3d' : '#232a52';
    back.push(d.sky(bg));
    for (let i = 0; i < 42; i++) {
      const x = ((i * 37 + seed * 11) % 100) / 100, y = ((i * 23 + seed * 7) % 62) / 100;
      back.push(d.sparkle(`Star ${i}`, x, y, 0.008 + (i % 3) * 0.005, i % 4 ? '#ffffff' : '#ffd968'));
    }
    back.push(d.ellipse('Moon', 0.84, 0.14, 0.055, 0.055, '#f7eecb'));
    back.push(d.ellipse('Moon shade', 0.865, 0.125, 0.048, 0.048, bg));
    if (setting === 'space') {
      mid.push(d.ellipse('Planet limb', 0.5, 1.32, 0.85, 0.85, '#3f6fb8'));
      mid.push(d.ellipse('Planet limb light', 0.38, 1.24, 0.7, 0.7, '#5d8fd0'));
      mid.push(d.ellipse('Planet patch', 0.3, 0.88, 0.09, 0.045, '#7fb069'));
      mid.push(d.ellipse('Planet patch two', 0.68, 0.93, 0.12, 0.05, '#7fb069'));
    } else {
      mid.push(d.ground('Night hills far', 0.68, '#33406e', 0.03, seed));
      front.push(d.ground('Night ground', 0.82, '#232c50', 0.02, seed + 2));
      front.push(...d.pine('Night pine left', 0.08, 0.98, 0.34, '#1b2342', '#27325c'));
      front.push(...d.pine('Night pine right', 0.93, 0.98, 0.4, '#1b2342', '#27325c'));
    }
  } else if (setting === 'interior') {
    bg = pal.wall;
    back.push(d.sky(bg));
    // window with view, wall panels, floor — interior structure
    back.push(d.rect('Window frame', 0.62, 0.08, 0.3, 0.42, 0.015, '#8a5a2b'));
    back.push(d.rect('Window view', 0.645, 0.105, 0.25, 0.37, 0.01, pal.sky));
    back.push(d.ellipse('Window sun', 0.82, 0.18, 0.04, 0.04, '#ffd968'));
    back.push(d.poly('Window hills', [[0.645,0.475],[0.645,0.4],[0.72,0.36],[0.8,0.41],[0.895,0.38],[0.895,0.475]], pal.mid));
    back.push(d.rect('Window bar vertical', 0.762, 0.105, 0.012, 0.37, 0.003, '#8a5a2b'));
    back.push(d.rect('Window bar horizontal', 0.645, 0.28, 0.25, 0.014, 0.003, '#8a5a2b'));
    back.push(d.rect('Wall panel left', 0.05, 0.1, 0.2, 0.3, 0.012, 'none', pal.far, 0.006));
    back.push(d.rect('Wall picture', 0.09, 0.15, 0.12, 0.16, 0.008, pal.far));
    back.push(d.ellipse('Picture sun', 0.15, 0.21, 0.028, 0.028, pal.accent));
    mid.push(d.poly('Floor', [[-0.3, 0.78], [1.3, 0.78], [1.3, 1.3], [-0.3, 1.3]], '#b98a5e'));
    mid.push(d.poly('Floor shade', [[-0.3, 0.9], [1.3, 0.9], [1.3, 1.3], [-0.3, 1.3]], '#a1764f'));
    front.push(d.ellipse('Rug', 0.5, 0.95, 0.34, 0.07, pal.mid));
    front.push(d.ellipse('Rug inner', 0.5, 0.95, 0.26, 0.05, pal.far));
  } else if (setting === 'ocean') {
    bg = pal.sky;
    back.push(d.sky(bg));
    back.push(d.ellipse('Sun disc', 0.14, 0.14, 0.06, 0.06, '#ffd968'));
    back.push(d.cloud('Cloud one', 0.72, 0.13, 1, '#ffffff'));
    back.push(...d.birds('Birds', 0.42, 0.16, 1, '#46648c'));
    mid.push(d.ground('Sea far', 0.52, '#3f8fb8', 0.018, seed));
    mid.push(d.ground('Sea mid', 0.64, '#2f74a0', 0.02, seed + 3));
    front.push(d.ground('Sea front', 0.8, '#1f5a80', 0.022, seed + 6));
    for (let i = 0; i < 10; i++) {
      const x = ((i * 29 + seed * 7) % 96) / 100 + 0.02, y = 0.6 + ((i * 13) % 34) / 100;
      front.push(d.line(`Wave crest ${i}`, [[x - 0.035, y], [x, y - 0.014], [x + 0.035, y]], '#cfeaf7', 0.006));
    }
  } else if (setting === 'city') {
    bg = pal.sky;
    back.push(d.sky(bg));
    back.push(d.ellipse('Sun disc', 0.88, 0.12, 0.055, 0.055, '#ffd968'));
    const towers: [number, number, number, string][] = [
      [-0.04, 0.16, 0.52, pal.far], [0.1, 0.13, 0.66, pal.mid], [0.72, 0.15, 0.6, pal.mid],
      [0.86, 0.17, 0.46, pal.far], [0.24, 0.1, 0.4, pal.far], [0.62, 0.1, 0.38, pal.far],
    ];
    towers.forEach(([x, w, h, c], i) => {
      back.push(d.rect(`Tower ${i}`, x, 0.82 - h, w, h, 0.008, c));
      for (let r = 0; r < 5; r++) for (let col = 0; col < 3; col++) {
        back.push(d.rect(`Tower ${i} window ${r}-${col}`, x + w * (0.15 + col * 0.3), 0.82 - h + 0.04 + r * (h / 6), w * 0.16, 0.035, 0.004, '#fdf3d0'));
      }
    });
    mid.push(d.poly('Street', [[-0.3, 0.82], [1.3, 0.82], [1.3, 1.3], [-0.3, 1.3]], '#5d6b7a'));
    front.push(d.poly('Street shade', [[-0.3, 0.94], [1.3, 0.94], [1.3, 1.3], [-0.3, 1.3]], '#47535f'));
    for (let i = 0; i < 6; i++) front.push(d.rect(`Road dash ${i}`, 0.04 + i * 0.17, 0.9, 0.08, 0.016, 0.006, '#f7e3ac'));
  } else if (setting === 'field') {
    bg = pal.sky;
    back.push(d.sky(bg));
    back.push(d.ellipse('Sun disc', 0.86, 0.13, 0.06, 0.06, '#ffd968'));
    back.push(d.cloud('Cloud one', 0.24, 0.12, 1.05, '#ffffff'));
    back.push(d.ground('Far hills', 0.5, pal.far, 0.035, seed));
    mid.push(d.ground('Field mid', 0.64, pal.mid, 0.02, seed + 2));
    // crop rows converging — field structure
    for (let i = 0; i < 9; i++) {
      const xTop = 0.14 + i * 0.09, xBot = -0.12 + i * 0.155;
      front.push(d.line(`Crop row ${i}`, [[xTop, 0.68], [xBot, 1.05]], pal.ground, 0.01));
    }
    front.push(d.ground('Field front edge', 0.96, pal.ground, 0.012, seed + 5));
  } else if (setting === 'stage') {
    bg = pal.wall;
    back.push(d.sky(bg));
    // arch backdrop + steps — editorial stage structure
    const archPts = (x0: number, x1: number, top: number): [number, number][] => {
      const pts: [number, number][] = [[x0, 0.86], [x0, top + 0.22]];
      for (let i = 1; i < 8; i++) {
        const a = Math.PI - (i / 8) * Math.PI;
        pts.push([0.5 + Math.cos(a) * (x1 - x0) / 2, top + 0.22 - Math.sin(a) * 0.22]);
      }
      pts.push([x1, top + 0.22], [x1, 0.86]);
      return pts;
    };
    back.push(d.poly('Arch backdrop', archPts(0.14, 0.86, 0.04), pal.far));
    back.push(d.poly('Arch inner', archPts(0.2, 0.8, 0.1), pal.sky));
    back.push(d.ellipse('Stage sun', 0.5, 0.3, 0.09, 0.09, pal.accent));
    mid.push(d.poly('Stage floor', [[-0.3, 0.86], [1.3, 0.86], [1.3, 1.3], [-0.3, 1.3]], pal.mid));
    front.push(d.rect('Step one', 0.22, 0.9, 0.56, 0.045, 0.01, pal.ground));
    front.push(d.rect('Step two', 0.3, 0.945, 0.4, 0.045, 0.01, pal.mid));
  } else { // meadow
    bg = pal.sky;
    back.push(d.sky(bg));
    back.push(d.ellipse('Sun disc', 0.13, 0.13, 0.062, 0.062, '#ffd968'));
    back.push(d.cloud('Cloud one', 0.68, 0.12, 1.1, '#ffffff'));
    back.push(d.cloud('Cloud two', 0.36, 0.2, 0.75, '#f4fbf2'));
    back.push(...d.birds('Birds', 0.5, 0.15, 1, '#3f7d55'));
    back.push(d.ground('Far hills', 0.52, pal.far, 0.04, seed));
    mid.push(d.ground('Mid meadow', 0.68, pal.mid, 0.025, seed + 2));
    mid.push(...d.roundTree('Side tree left', 0.07, 0.86, 0.34, pal.ground, pal.mid));
    mid.push(...d.pine('Side pine right', 0.94, 0.88, 0.36, pal.ground, pal.mid));
    front.push(d.ground('Front meadow', 0.86, pal.ground, 0.018, seed + 4));
    front.push(...d.grass('Front grass', 0.99, pal.mid, seed));
  }
  return { back, mid, front, bg };
}

/** Abstract motifs for unmatched sentences — each a different STRUCTURE
 *  (arch / path / doorway / flag / speech / steps / circle window), so
 *  consecutive unmatched scenes never repeat one image recoloured. */
const ABSTRACT_MOTIFS = ['arch-sun', 'winding-path', 'doorway-light', 'flag-hill', 'speech-bubbles', 'rising-steps', 'circle-window', 'river-bend'] as const;

function abstractHero(d: D, motif: string, pal: typeof PALETTES[number]): VectorPath[] {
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
  setting: Setting;
  layout: number;   // 0 centre, 1 hero-left, 2 hero-right, 3 hero-large
  variant: number;  // hero structural variant 0..2
  palette: number;
  signature: string; // structural identity — palette excluded on purpose
}

function hash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}

/** Structural plan for one sentence. Layout/variant rotate with scene
 *  index so consecutive scenes differ in structure even when the same
 *  family repeats; palette rotation alone never counts. */
export function planGeneral(caption: string, sceneIndex: number, ctx: IntentionContext = {}): GeneralPlan {
  const intention = analyzeIntention(caption, { captions: ctx.captions, index: ctx.index ?? sceneIndex });
  // Hero from the clause the sentence lands on, in script context —
  // never the negated span, discarded contrast side, or metaphor vehicle.
  let m = matchGeneral(intention.focusText, intention.contextText);
  if (intention.contextText) { // pronoun/fragment/weak focus inherits subject
    const cm = matchGeneral(intention.contextText);
    if (!m.hero || cm.score > m.score + 2) m = cm;
  }
  const h = hash(caption.trim().toLowerCase());
  const layout = (h + sceneIndex) % 4;
  const variant = (Math.floor(h / 7) + sceneIndex) % 3;
  const palette = (Math.floor(h / 13) + sceneIndex) % PALETTES.length;
  const family = m.hero ?? `abstract-${ABSTRACT_MOTIFS[(h + sceneIndex) % ABSTRACT_MOTIFS.length]}`;
  const setting: Setting = m.hero ? m.setting : (['meadow', 'stage', 'night', 'field'] as Setting[])[(h + sceneIndex) % 4];
  return {
    intention,
    family, hero: m.hero, setting, layout, variant, palette,
    signature: `${family}|${setting}|L${layout}|V${variant}|${intention.intention}`,
  };
}

/**
 * QC (owner rule): consecutive scenes must differ in composition /
 * structure, not only palette. Returns violations with scene indexes.
 * A recolour of the same composition is a violation.
 */
export function qcConsecutiveStructure(captions: string[]): { index: number; signature: string }[] {
  const violations: { index: number; signature: string }[] = [];
  let prev = '';
  captions.forEach((caption, i) => {
    const sig = planGeneral(caption, i).signature;
    if (sig === prev) violations.push({ index: i, signature: sig });
    prev = sig;
  });
  return violations;
}

export function generalComposition(caption: string, sceneIndex: number, landscape: boolean, ctx: IntentionContext = {}): { family: string; composition: Composition; signature: string } {
  const plan = planGeneral(caption, sceneIndex, ctx);
  const m = matchGeneral(plan.intention.focusText, plan.intention.contextText);
  const d = new D(landscape);
  const pal = PALETTES[plan.palette];
  const seed = (hash(caption) % 89) + sceneIndex * 3;
  const { back, mid, front, bg } = settingLayers(d, plan.setting, pal, seed);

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
  if (!landscape) { lay.h *= 0.62; lay.baseY = Math.min(0.92, lay.baseY); }
  const heroPaths: VectorPath[] = plan.hero && HEROES[plan.hero]
    ? HEROES[plan.hero](d, lay.cx, lay.baseY, lay.h, plan.variant)
    : abstractHero(d, plan.family.replace('abstract-', ''), pal);

  const support: VectorPath[] = [];
  if (m.people && plan.hero) {
    const px = plan.layout === 1 ? 0.78 : plan.layout === 2 ? 0.22 : 0.16;
    support.push(...d.person('Witness', px, 0.94, 0.34, '#c68863', '#31435c', '#22304a'));
    if (plan.layout === 0 || plan.layout === 3) {
      support.push(...d.person('Witness two', 0.85, 0.94, 0.32, '#8a5a3b', '#7a3b4f', '#5d2c3c'));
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
    if (plan.hero && HEROES[plan.hero]) {
      heroPaths.length = 0;
      heroPaths.push(...HEROES[plan.hero](d, 0.72, 0.92, landscape ? 0.56 : 0.38, plan.variant));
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
    overlayPaths.push(d.sparkle('Metaphor sparkle', 0.8, 0.16, 0.035, pal.accent));
    overlayPaths.push(d.sparkle('Metaphor sparkle two', 0.2, 0.22, 0.025, '#ffd968'));
  } else if (inten.intention === 'conclusion') {
    heroDelay = 0.34;
    overlayPaths.push(d.ellipse('Conclusion sun', 0.5, 0.16, 0.07, 0.07, '#ffd968'));
    overlayPaths.push(d.sparkle('Conclusion sparkle', 0.5, 0.16, 0.11, pal.accent));
    overlayPaths.push(d.rect('Conclusion step', 0.3, 0.93, 0.4, 0.04, 0.01, pal.ground));
  } else if (inten.intention === 'question') {
    [0.42, 0.5, 0.58].forEach((x, i) =>
      overlayPaths.push(d.ellipse(`Inquiry dot ${i}`, x, 0.14 + i * 0.02, 0.016, 0.016, pal.accent)));
  }
  const rawLayers = [
    L('Setting background', back, 'fade', 0),
    L('Setting midground', mid, 'slide-up', 0.08),
    ...(relationPaths.length ? [L(`Relation ${inten.intention}`, relationPaths, 'slide-left' as const, 0.12)] : []),
    L(`Hero ${plan.family}`, heroPaths, inten.intention === 'warning' ? 'slide-down' : 'zoom-in', heroDelay,
      inten.intention === 'warning' ? 'heartbeat' : 'pulse'),
    L('Foreground and people', [...front, ...support], 'slide-up', 0.28),
    ...(overlayPaths.length ? [L(`Intention ${inten.intention}`, overlayPaths, 'pop' as const, heroDelay + 0.08)] : []),
  ];
  // No near-empty layers: enrich thin layers with setting detail so
  // every animated layer carries real structure.
  const layers = rawLayers.map((layer, li) => {
    if (layer.paths.length >= 3) return layer;
    const extra: VectorPath[] = [
      d.sparkle(`Layer detail sparkle ${li}`, 0.12 + li * 0.22, 0.2 + li * 0.08, 0.03, pal.accent),
      d.sparkle(`Layer detail sparkle two ${li}`, 0.82 - li * 0.12, 0.16 + li * 0.06, 0.022, '#ffd968'),
      d.sparkle(`Layer detail sparkle three ${li}`, 0.3 + li * 0.18, 0.3 + li * 0.1, 0.018, pal.accent),
    ];
    return { ...layer, paths: [...layer.paths, ...extra] };
  });
  const composition: Composition = { background: bg, texts: [], layers };
  return { family: plan.family, composition, signature: plan.signature };
}
