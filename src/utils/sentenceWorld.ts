import { D, L, type Composition, type Pt } from './sentenceDraw';
import type { EntranceAnimation, LoopAnimation, MotionEasing } from '../types/studio';
import type { VectorPath } from './vectorForge';
import { analyzeIntention, type Intention } from './sentenceIntention';

/**
 * Continuous-world sentence illustrations.
 *
 * Owner verdict (2026-12-22): the sea-depth video came out word-by-word,
 * not logical. A script that JOURNEYS through one place (surface ->
 * shallow -> deep -> abyss) must not be illustrated as unrelated keyword
 * heroes: it is ONE world, evolving. The same terrain profile and
 * landmarks persist and shift past the camera, one recurring subject
 * travels through it, palette / light / density / creatures change with
 * progression t, and words like darkness, pressure, silence and cold are
 * MODIFIERS of the world — never objects placed in the frame. A
 * sentence-specific creature appears only when it logically belongs at
 * that depth/altitude/distance (whale in the shallows, anglerfish glow
 * in the abyss — never the reverse).
 *
 * Detection is deliberately hard to trigger (see thresholds below): a
 * script must name many distinct parts of one world, across several
 * categories and several sentences, AND repeatedly move through it.
 * Mentioning the sea in a climate script, mountains behind a product in
 * a "clean" script, or water in a money metaphor is not a journey and
 * must stay with the general engine.
 */

const fade = (paths: VectorPath[], opacity: number): VectorPath[] =>
  paths.map(p => ({ ...p, appearance: { ...p.appearance, opacity } }));

export type WorldKind =
  | 'underwater' | 'space' | 'mountain' | 'river-forest'
  | 'desert' | 'cave-underground' | 'sky-flight';

export type SubjectKind =
  | 'submersible' | 'diver' | 'rocket' | 'astronaut' | 'climber'
  | 'boat' | 'canoe' | 'caravan' | 'camel-rider' | 'explorer' | 'satellite'
  | 'balloon' | 'airplane' | 'bird-flock';

/** Environmental state of the world in one scene, all 0..1. These
 *  modify palette, density, glow and motion — they are never drawn as
 *  labelled objects. `pressure` is environmental strain (water pressure,
 *  thin air, vacuum, heat) so every world has one rising cost of going
 *  further. `light` is ambient light in the world at progression t. */
export interface WorldModifiers {
  light: number;
  darkness: number;
  pressure: number;
  silence: number;
  cold: number;
  glow: number;
  /** Ambient life / particle density: lush shallows -> sparse abyss. */
  density: number;
}

export type MotionIntent =
  | 'descend' | 'ascend' | 'traverse' | 'warning' | 'reveal'
  | 'question' | 'conclusion' | 'contrast' | 'cause' | 'negation' | 'hold';

/**
 * Meaning-driven motion direction for one scene. No generic bounce or
 * pulse: descending is a slow sink with rays fading and particles
 * drifting up past the subject; warning shakes; reveal pushes in
 * slowly; question holds with a tilt; conclusion settles and rises.
 * Vectors are frame-fractions per scene; parallax speeds are relative
 * layer speeds (background slowest, foreground fastest).
 */
export interface MotionPlan {
  intent: MotionIntent;
  intention: Intention;
  subject: {
    dx: number; dy: number; speed: number;
    easing: MotionEasing;
    path: 'sink' | 'rise' | 'arc' | 'traverse' | 'hold' | 'jitter' | 'settle-rise';
    shake: number; // amplitude, warning only, else 0
  };
  camera: {
    move: 'sink-tilt-down' | 'rise-tilt-up' | 'pan-right' | 'track-forward'
      | 'push-in' | 'pull-back' | 'hold-tilt' | 'shake' | 'pan-across' | 'hold';
    dx: number; dy: number;
    scaleFrom: number; scaleTo: number;
    tiltDeg: number;
    easing: MotionEasing;
  };
  particles: { direction: [number, number]; speed: number; density: number };
  light: { from: number; to: number; change: number };
  parallax: { background: number; midground: number; subject: number; foreground: number };
  entrance: EntranceAnimation;
  loop: LoopAnimation;
}

export interface WorldSceneState {
  index: number;
  caption: string;
  /** Journey progression 0..1 (surface->abyss, ground->summit, ...). */
  t: number;
  zone: string;
  modifiers: WorldModifiers;
  subject: { kind: SubjectKind; x: number; y: number; scale: number; headingDeg: number };
  /** Sentence-specific creature/object logically present at this t, or null. */
  focus: string | null;
  motion: MotionPlan;
  signature: string;
}

export interface WorldScore {
  world: WorldKind;
  score: number;
  distinctCues: number;
  categories: number;
  cueSentences: number;
  journeyCues: number;
  strongJourneyCues: number;
  journeySentences: number;
  passes: boolean;
}

export interface WorldAnalysis {
  world: WorldKind | null;
  subject: SubjectKind | null;
  confidence: number; // 0..1, 0 when no world passes
  scores: WorldScore[];
  scenes: WorldSceneState[]; // empty when world is null
  reason: string;
}

/**
 * Anti-hijack thresholds. ALL must hold for the winning world:
 *  - >=4 distinct world cues (sea/waves/shore/coast alone is a mention,
 *    and only spans 2 categories, so climate scripts fail twice over)
 *  - cues span >=3 categories (place + inhabitant/feature + subject or
 *    condition) — one repeated noun is a topic, not a world
 *  - cues appear in >= max(2, 34% of sentences) — the world is the
 *    script's setting, not one sentence's backdrop (clean script:
 *    "mountains in the background" is 1 cue in 1 sentence)
 *  - >=2 distinct journey/progression cues, >=1 of them strong
 *    (descend / climb / launch / downstream / cross / enter the cave /
 *    fly higher), spread over >=2 sentences — the script MOVES through
 *    the world. "The sea rises" and "it will enter bedrooms" are not
 *    a descent; no journey cues, no world.
 *  - winning score beats the runner-up world by >=2, else ambiguous
 *    scripts stay with the general engine.
 */
export const WORLD_DETECTION_THRESHOLDS = {
  minDistinctCues: 4,
  minCategories: 3,
  minCueSentenceFraction: 0.34,
  minCueSentences: 2,
  minJourneyCues: 2,
  minStrongJourneyCues: 1,
  minJourneySentences: 2,
  minMarginOverRunnerUp: 2,
} as const;

// ---------------------------------------------------------------- cues

type CueCategory = 'place' | 'feature' | 'inhabitant' | 'subject' | 'condition';
type Cue = [label: string, category: CueCategory, rx: RegExp];
type JourneyCue = [label: string, strong: boolean, rx: RegExp];

const CUES: Record<WorldKind, Cue[]> = {
  underwater: [
    ['ocean', 'place', /\b(ocean|oceans|sea|seas|deep sea)\b/i],
    ['underwater', 'place', /\b(underwater|beneath the (waves|surface)|below the surface)\b/i],
    ['abyss', 'place', /\b(abyss|abyssal|hadal|midnight zone|twilight zone)\b/i],
    ['seabed', 'place', /\b(seabed|sea ?floor|ocean floor|bottom of the (sea|ocean))\b/i],
    ['trench', 'place', /\b(trench|mariana)\b/i],
    ['shallows', 'feature', /\b(shallow|shallows|sunlit (water|zone)|surface waters?)\b/i],
    ['coral-reef', 'feature', /\b(coral|reef|reefs)\b/i],
    ['kelp', 'feature', /\b(kelp|seaweed|seagrass)\b/i],
    ['vent', 'feature', /\b(hydrothermal vent|vents? on the sea ?floor|black smoker)\b/i],
    ['waves', 'feature', /\b(waves?|tide|tides|current|currents)\b/i],
    ['shore', 'feature', /\b(shore|coast|coastal|beach)\b/i],
    ['whale', 'inhabitant', /\b(whale|whales)\b/i],
    ['shark', 'inhabitant', /\b(shark|sharks)\b/i],
    ['jellyfish', 'inhabitant', /\b(jellyfish)\b/i],
    ['anglerfish', 'inhabitant', /\b(anglerfish|angler fish)\b/i],
    ['octopus-squid', 'inhabitant', /\b(octopus|squid)\b/i],
    ['turtle-dolphin', 'inhabitant', /\b(sea turtle|turtle|dolphin|dolphins)\b/i],
    ['fish-plankton', 'inhabitant', /\b(fish|fishes|plankton|krill|marine life|sea creatures?)\b/i],
    ['diver', 'subject', /\b(diver|divers|scuba|free ?div\w*|deepest dive|tank on (their|his|her) back)\b/i],
    ['submersible', 'subject', /\b(submersible|submarine|bathyscaphe|bathysphere)\b/i],
    ['pressure', 'condition', /\b(pressure|crush\w*|soda can|jumbo jets?)\b/i],
    ['light-fades', 'condition', /\b(light (fades|fading|disappears|vanishes|gone)|sunlight (fades|disappears|never reaches|gone)|no sunlight|red light|make its own light|bioluminescen\w*)\b/i],
    ['depth-metres', 'condition', /\b\d[\d,]*\s*(meters|metres|km|kilometers|kilometres)\b/i],
    ['challenger-deep', 'place', /\b(challenger deep|deepest (part|point|trench|ocean)|ocean trench)\b/i],
    ['titanic-wreck', 'feature', /\b(titanic|shipwreck|wreck)\b/i],
    ['snailfish', 'inhabitant', /\b(snailfish|deepest fish)\b/i],
    ['everest', 'feature', /\b(mount everest|everest)\b/i],
    ['cold-dark', 'condition', /\b(almost freezing|freezing water|resting in the dark|bleed green)\b/i],
  ],
  space: [
    ['space', 'place', /\b(outer space|into space|in space|deep space)\b/i],
    ['orbit', 'place', /\b(orbit|orbital)\b/i],
    ['moon-mars', 'place', /\b(moon|mars|lunar|martian)\b/i],
    ['planet', 'place', /\b(planet|planets|venus|jupiter|saturn)\b/i],
    ['galaxy', 'place', /\b(galaxy|universe|nebula|cosmos|cosmic)\b/i],
    ['stars', 'feature', /\b(stars|starlight|constellation)\b/i],
    ['asteroid-comet', 'feature', /\b(asteroid|comet|meteor)\b/i],
    ['black-hole', 'feature', /\b(black hole|event horizon)\b/i],
    ['crater', 'feature', /\b(crater|craters|regolith)\b/i],
    ['rocket', 'subject', /\b(rocket|rockets)\b/i],
    ['spacecraft', 'subject', /\b(spacecraft|space ?ship|capsule|probe|rover|lander)\b/i],
    ['astronaut', 'subject', /\b(astronaut|astronauts|cosmonaut)\b/i],
    ['satellite-station', 'subject', /\b(satellite|space station)\b/i],
    ['weightless', 'condition', /\b(weightless|zero gravity|microgravity|vacuum of space)\b/i],
    ['gravity', 'condition', /\b(gravity|gravitational)\b/i],
  ],
  mountain: [
    ['mountain', 'place', /\b(mountain|mountains|himalaya\w*|alps|andes)\b/i],
    ['peak-summit', 'place', /\b(peak|peaks|summit|summits)\b/i],
    ['ridge-slope', 'place', /\b(ridge|ridges|slope|slopes|cliff|cliffs|rock face)\b/i],
    ['base-camp', 'place', /\b(base camp|camp \w+|high camp)\b/i],
    ['glacier', 'feature', /\b(glacier|glaciers|icefall|crevasse|snowline)\b/i],
    ['pass', 'feature', /\b(mountain pass|high pass|the pass)\b/i],
    ['pine-slope', 'feature', /\b(pine forest|pine forests|alpine meadow)\b/i],
    ['avalanche', 'feature', /\b(avalanche|rockfall)\b/i],
    ['climber', 'subject', /\b(climber|climbers|mountaineer|mountaineers|sherpa|expedition)\b/i],
    ['altitude', 'condition', /\b(altitude|thin air|metres above|meters above|feet above)\b/i],
    ['summit-weather', 'condition', /\b(freezing wind|bitter cold|summit wind|death zone)\b/i],
    ['mountain-goat', 'inhabitant', /\b(mountain goat|ibex|yak|yaks)\b/i],
  ],
  'river-forest': [
    ['river', 'place', /\b(river|rivers|stream|streams|tributary)\b/i],
    ['forest', 'place', /\b(forest|forests|jungle|rainforest|woods)\b/i],
    ['waterfall', 'feature', /\b(waterfall|waterfalls|rapids)\b/i],
    ['riverbank', 'feature', /\b(riverbank|river bank|banks of the river)\b/i],
    ['canopy', 'feature', /\b(canopy|vines|undergrowth|mangrove\w*)\b/i],
    ['roots', 'feature', /\b(tangled roots|roots)\b/i],
    ['monkey', 'inhabitant', /\b(monkey|monkeys|langur|gibbon)\b/i],
    ['crocodile', 'inhabitant', /\b(crocodile|crocodiles|alligator)\b/i],
    ['forest-animal', 'inhabitant', /\b(elephant|elephants|tiger|tigers|deer|leopard)\b/i],
    ['boat', 'subject', /\b(boat|boats|canoe|raft|ferry)\b/i],
    ['explorer', 'subject', /\b(explorer|explorers|travellers?|travelers?)\b/i],
    ['humid', 'condition', /\b(humid|humidity|damp forest|mist over the river)\b/i],
  ],
  desert: [
    ['desert', 'place', /\b(desert|deserts|sahara|gobi|thar)\b/i],
    ['dunes', 'place', /\b(dune|dunes|sand sea|sea of sand)\b/i],
    ['oasis', 'feature', /\b(oasis)\b/i],
    ['cactus', 'feature', /\b(cactus|cacti)\b/i],
    ['mirage', 'feature', /\b(mirage)\b/i],
    ['salt-flat', 'feature', /\b(salt flat|dry riverbed|rock arch|canyon)\b/i],
    ['camel', 'inhabitant', /\b(camel|camels)\b/i],
    ['desert-animal', 'inhabitant', /\b(scorpion|vulture|lizard|fennec)\b/i],
    ['caravan', 'subject', /\b(caravan|nomad|nomads|bedouin)\b/i],
    ['scorching', 'condition', /\b(scorching|blistering|heat haze|sandstorm|thirst)\b/i],
    ['sand', 'feature', /\b(sand|sands|sandy)\b/i],
  ],
  'cave-underground': [
    ['cave', 'place', /\b(cave|caves|cavern|caverns|grotto)\b/i],
    ['underground', 'place', /\b(underground|beneath the (earth|ground|mountain))\b/i],
    ['tunnel-chamber', 'place', /\b(tunnel|tunnels|chamber|chambers|passageway|shaft)\b/i],
    ['stalactite', 'feature', /\b(stalactite|stalactites|stalagmite|stalagmites)\b/i],
    ['crystal', 'feature', /\b(crystal|crystals|crystal cave)\b/i],
    ['underground-water', 'feature', /\b(underground (river|lake|stream))\b/i],
    ['bat', 'inhabitant', /\b(bat|bats)\b/i],
    ['caver', 'subject', /\b(caver|cavers|spelunker|mine workers?|miners?)\b/i],
    ['pitch-black', 'condition', /\b(pitch black|total darkness|no light at all|darkness of the cave)\b/i],
    ['echo-drip', 'condition', /\b(echo|echoes|dripping water|drips)\b/i],
  ],
  'sky-flight': [
    ['sky', 'place', /\b(sky|skies|above the clouds|cloud sea|stratosphere|atmosphere)\b/i],
    ['clouds', 'feature', /\b(cloud|clouds|cloud layer)\b/i],
    ['thermals', 'feature', /\b(thermal|thermals|wind current|headwind|tailwind)\b/i],
    ['rainbow', 'feature', /\b(rainbow)\b/i],
    ['storm-cloud', 'feature', /\b(storm clouds?|thunderhead|cumulonimbus)\b/i],
    ['birds', 'inhabitant', /\b(flock of birds|birds|eagle|eagles|crane|cranes|geese|swallows)\b/i],
    ['airplane', 'subject', /\b(airplane|aeroplane|plane|planes|aircraft|pilot)\b/i],
    ['balloon-glider', 'subject', /\b(hot air balloon|balloon|glider|parachute|hang glider)\b/i],
    ['wings', 'subject', /\b(wings|wingspan)\b/i],
    ['thin-air', 'condition', /\b(thin air|cold air|high altitude air)\b/i],
  ],
};

const JOURNEY: Record<WorldKind, JourneyCue[]> = {
  underwater: [
    ['descend', true, /\b(descend\w*|sank|sink\w*|dive|dives|diving|dove)\b/i],
    ['deeper', true, /\b(deeper|further down|farther down|down into the (deep|dark|depths)|go(es)? down|went down)\b/i],
    ['below-depth', true, /\b(\d[\d,]*\s*(metres|meters|feet|fathoms)(\s+(below|down|deep))?|depth of|depths of|how deep)\b/i],
    ['reach-bottom', true, /\b(reach\w* the (bottom|sea ?floor|seabed)|touch\w* the bottom|arriv\w* at the bottom|hit the floor|touch the bottom)\b/i],
    ['keep-going-down', true, /\b(keep going|down here|hours of sinking|deepest dive)\b/i],
    ['journey-down', false, /\b(journey (down|into the deep|to the bottom)|voyage down|travel\w* down)\b/i],
    ['below-surface', false, /\b(below the surface|beneath the waves|under the surface|leav\w* the surface)\b/i],
    ['surface-start', false, /\b(from the surface|at the surface|surface of the (sea|ocean)|sunlit surface)\b/i],
  ],
  space: [
    ['launch', true, /\b(launch\w*|liftoff|lift-off|blast\w* off)\b/i],
    ['enter-orbit', true, /\b(enter\w* orbit|into orbit|reach\w* orbit|leav\w* (the )?earth)\b/i],
    ['travel-to', true, /\b(journey to|travel\w* to|voyage to|fly to|flew to|head\w* for) (the )?(moon|mars|planet|stars|station)\b/i],
    ['land', true, /\b(land\w* on the (moon|mars|planet)|touch\w* down on)\b/i],
    ['further-out', false, /\b(further (into space|from earth)|farther (into space|from earth)|deeper into space|beyond the (moon|earth))\b/i],
    ['fly-past', false, /\b(fly past|flew past|pass\w* the (moon|planet)|swing\w* around)\b/i],
  ],
  mountain: [
    ['climb', true, /\b(climb\w*|ascend\w*|scale|scaled|scaling)\b/i],
    ['higher', true, /\b(higher and higher|climb\w* higher|went higher|go(es)? higher|gain\w* altitude)\b/i],
    ['reach-summit', true, /\b(reach\w* the (summit|peak|top)|stand\w* on the summit|top of the (mountain|peak))\b/i],
    ['trek-up', false, /\b(trek\w* up|walk\w* up the (mountain|slope)|journey up|expedition (up|to the summit))\b/i],
    ['descend-mountain', false, /\b(descend\w* the mountain|climb\w* down|way down the mountain)\b/i],
  ],
  'river-forest': [
    ['downstream', true, /\b(downstream|upstream|follow\w* the river|along the river)\b/i],
    ['deeper-forest', true, /\b(deeper into the (forest|jungle)|into the heart of the (forest|jungle)|through the (forest|jungle))\b/i],
    ['cross-river', true, /\b(cross\w* the river|sail\w* (down|along|up)|row\w* (down|along|up))\b/i],
    ['journey-river', false, /\b(journey (down|along|through)|travel\w* (down|along|through) the (river|forest|jungle))\b/i],
    ['trek-forest', false, /\b(trek\w* through|walk\w* through the (forest|jungle)|push\w* through the undergrowth)\b/i],
  ],
  desert: [
    ['cross-desert', true, /\b(cross\w* the (desert|dunes|sand)|journey across|trek\w* across)\b/i],
    ['deeper-desert', true, /\b(deeper into the desert|into the heart of the desert|further into the (desert|dunes))\b/i],
    ['reach-oasis', true, /\b(reach\w* the oasis|find\w* the oasis|arriv\w* at the oasis)\b/i],
    ['wander-dunes', false, /\b(wander\w* (the|through the) dunes|walk\w* (across|through) the (sand|desert|dunes)|days? (in|across) the desert)\b/i],
  ],
  'cave-underground': [
    ['enter-cave', true, /\b(enter\w* the (cave|cavern|tunnel)|into the (cave|cavern|darkness underground)|step\w* into the cave)\b/i],
    ['deeper-underground', true, /\b(deeper (underground|into the cave|into the earth)|further (in|underground)|go(es)? deeper)\b/i],
    ['descend-cave', true, /\b(descend\w* into|climb\w* down into|lower\w* (himself|herself|themselves|down) into)\b/i],
    ['crawl-through', false, /\b(crawl\w* through|squeeze\w* through|follow\w* the (tunnel|passage)|through the tunnel)\b/i],
    ['reach-chamber', false, /\b(reach\w* the (chamber|cavern|underground (lake|river))|open\w* into a (chamber|cavern))\b/i],
  ],
  'sky-flight': [
    ['take-off', true, /\b(take ?off|took off|lift\w* off the ground|rise\w* into the (sky|air))\b/i],
    ['fly-higher', true, /\b(fly\w* higher|climb\w* above the clouds|rise\w* above the clouds|higher into the sky|soar\w*)\b/i],
    ['glide', true, /\b(glid\w*|descend\w* through the clouds|sink\w* through the (clouds|air))\b/i],
    ['journey-sky', false, /\b(journey across the sky|fly\w* (across|over) the (land|sea|mountains|fields)|cross\w* the sky)\b/i],
    ['above-clouds', false, /\b(above the clouds|through the clouds|into the clouds|cloud layer below)\b/i],
  ],
};

const SUBJECTS: Record<WorldKind, [SubjectKind, RegExp][]> = {
  underwater: [['diver', /\b(diver|divers|scuba|free ?div\w*|deepest dive|tank on (their|his|her) back)\b/i],
    ['submersible', /\b(submersible|submarine|bathyscaphe|bathysphere)\b/i]],
  space: [['astronaut', /\b(astronaut|cosmonaut)\b/i],
    ['satellite', /\b(satellite|solar panels?|space station)\b/i],
    ['rocket', /\b(rocket|spacecraft|space ?ship|capsule|probe)\b/i]],
  mountain: [['climber', /\b(climber|climbers|mountaineer|mountaineers|sherpa|expedition)\b/i]],
  'river-forest': [['canoe', /\b(canoe|raft)\b/i], ['boat', /\b(boat|ferry|explorer|traveller|traveler)\b/i]],
  desert: [['caravan', /\b(caravan|nomad|bedouin|traveller|traveler)\b/i], ['camel-rider', /\b(camel|camels)\b/i]],
  'cave-underground': [['explorer', /\b(explorer|explorers|caver|cavers|spelunker|miners?)\b/i]],
  'sky-flight': [['airplane', /\b(airplane|aeroplane|plane|aircraft|pilot)\b/i],
    ['balloon', /\b(balloon|glider|parachute)\b/i],
    ['bird-flock', /\b(flock|birds|eagle|crane|geese|swallows)\b/i]],
};
const DEFAULT_SUBJECT: Record<WorldKind, SubjectKind> = {
  underwater: 'submersible', space: 'rocket', mountain: 'climber',
  'river-forest': 'boat', desert: 'caravan', 'cave-underground': 'explorer',
  'sky-flight': 'balloon',
};

function scoreWorld(world: WorldKind, captions: string[]): WorldScore {
  const labels = new Set<string>();
  const categories = new Set<CueCategory>();
  const cueSentences = new Set<number>();
  const journeyLabels = new Set<string>();
  const journeySentences = new Set<number>();
  let strong = 0;
  captions.forEach((caption, i) => {
    for (const [label, category, rx] of CUES[world]) {
      if (rx.test(caption)) { labels.add(label); categories.add(category); cueSentences.add(i); }
    }
    for (const [label, isStrong, rx] of JOURNEY[world]) {
      if (rx.test(caption)) {
        if (!journeyLabels.has(label) && isStrong) strong++;
        journeyLabels.add(label); journeySentences.add(i);
      }
    }
  });
  const th = WORLD_DETECTION_THRESHOLDS;
  // A repeated strong journey cue across sentences IS the journey
  // (audit 2026-12-23: her sea script scored 49 with 10 cues in 6/6
  // sentences, but "200 meters" / "1000 meters" are one distinct
  // journey label, so the world was rejected and Everest became a
  // fish). Depth progression stated sentence after sentence must pass.
  const journeyPasses = (journeyLabels.size >= th.minJourneyCues
      || (strong >= th.minStrongJourneyCues
        && journeySentences.size >= Math.min(th.minJourneySentences, captions.length)))
    && strong >= th.minStrongJourneyCues
    && journeySentences.size >= Math.min(th.minJourneySentences, captions.length);
  const passes = labels.size >= th.minDistinctCues
    && categories.size >= th.minCategories
    && cueSentences.size >= Math.max(th.minCueSentences, Math.ceil(captions.length * th.minCueSentenceFraction))
    && journeyPasses;
  const score = labels.size * 2 + categories.size * 3 + cueSentences.size * 2
    + journeyLabels.size * 3 + strong * 2;
  return {
    world, score, distinctCues: labels.size, categories: categories.size,
    cueSentences: cueSentences.size, journeyCues: journeyLabels.size,
    strongJourneyCues: strong, journeySentences: journeySentences.size, passes,
  };
}

// ---------------------------------------------------------- progression

/** Sentence cues that pin progression t. Overview lines ("from the
 *  surface to the abyss") name both ends and pin neither. */
const ANCHORS: Record<WorldKind, [RegExp, number][]> = {
  underwater: [
    [/\b(at|from|on) the surface|surface of the (sea|ocean)|sunlit surface|waves above\b/i, 0.03],
    [/\b(shallow|shallows|sunlight (still|reaches)|sunlit|coral|reef|kelp|whale|turtle|dolphin)\b/i, 0.18],
    [/\b(twilight zone|light (fades|fading|thins)|blue (darkens|deepens)|jellyfish)\b/i, 0.45],
    [/\b(deeper|further down|darkness (grows|deepens|closes)|pressure|cold(er)? water|squid)\b/i, 0.65],
    [/\b(abyss|midnight zone|anglerfish|pitch black|total darkness|no sunlight|bioluminescen\w*|glowing creatures?)\b/i, 0.86],
    [/\b(bottom of the (sea|ocean)|sea ?floor|seabed|trench|hydrothermal vent|reach\w* the bottom|silence at the bottom)\b/i, 0.97],
  ],
  space: [
    [/\b(launch\w*|liftoff|lift-off|leav\w* (the )?earth|on the (launch )?pad)\b/i, 0.05],
    [/\b(enter\w* orbit|into orbit|above the atmosphere|earth (shrinks|below|falls away))\b/i, 0.3],
    [/\b(weightless|space station|satellite|passing the moon|beyond the moon)\b/i, 0.5],
    [/\b(deep space|further from earth|farther from earth|asteroid|comet|nebula)\b/i, 0.72],
    [/\b(mars|another planet|land\w* on|black hole|edge of the (solar system|galaxy))\b/i, 0.93],
  ],
  mountain: [
    [/\b(foot of the mountain|valley|trailhead|village below|base of the (mountain|peak))\b/i, 0.05],
    [/\b(pine forest|pine forests|alpine meadows?|lower slopes?|terraced fields?)\b/i, 0.25],
    [/\b(base camp|above the (trees|tree ?line)|rock face|steep slope|glacier)\b/i, 0.5],
    [/\b(thin air|high camp|snowline|crevasse|freezing wind|death zone)\b/i, 0.74],
    [/\b(summit|peak|top of the (mountain|peak|world)|stand\w* on the summit)\b/i, 0.96],
  ],
  'river-forest': [
    [/\b(source of the river|spring|edge of the (forest|jungle)|riverbank village|where the river begins)\b/i, 0.05],
    [/\b(along the river|riverbank|canopy|monkeys?|birds? in the trees)\b/i, 0.28],
    [/\b(rapids|waterfall|deeper into the (forest|jungle)|tangled roots|humid)\b/i, 0.52],
    [/\b(heart of the (forest|jungle)|crocodile|tiger|elephant|undergrowth|no path)\b/i, 0.76],
    [/\b(mouth of the river|where the river meets|clearing|far bank|journey'?s end|reach\w* the (sea|clearing|far bank))\b/i, 0.95],
  ],
  desert: [
    [/\b(edge of the desert|last (well|village)|where the (road|grass) ends)\b/i, 0.05],
    [/\b(first dunes?|sand begins|cactus|caravan sets? out)\b/i, 0.26],
    [/\b(deeper into the desert|sea of sand|scorching|mirage|heat haze)\b/i, 0.52],
    [/\b(heart of the desert|sandstorm|thirst|no (water|shade|landmark)|salt flat)\b/i, 0.78],
    [/\b(oasis|reach\w* the oasis|far side of the desert|canyon|journey'?s end)\b/i, 0.95],
  ],
  'cave-underground': [
    [/\b(mouth of the cave|entrance|enter\w* the cave|daylight behind|step\w* into the cave)\b/i, 0.05],
    [/\b(tunnel|passage|bats?|dripping|echo)\b/i, 0.3],
    [/\b(deeper underground|stalactite|stalagmite|pitch black|total darkness|crawl\w* through)\b/i, 0.55],
    [/\b(chamber|cavern|crystal|underground (river|lake)|no light at all)\b/i, 0.8],
    [/\b(deepest (chamber|point)|heart of the (cave|mountain|earth)|bottom of the (cave|shaft))\b/i, 0.96],
  ],
  'sky-flight': [
    [/\b(take ?off|took off|leav\w* the ground|runway|fields below)\b/i, 0.05],
    [/\b(climb\w* (through|above)|through the clouds|cloud layer|birds? (beside|below))\b/i, 0.3],
    [/\b(above the clouds|cloud sea|soar\w*|thermal|rainbow)\b/i, 0.55],
    [/\b(high above|thin air|storm clouds?|headwind|far below|tiny (fields|villages|river))\b/i, 0.78],
    [/\b(descend\w*|glid\w* down|coming down|landing|touch\w* down|journey'?s end)\b/i, 0.95],
  ],
};

const ZONES: Record<WorldKind, [number, string][]> = {
  underwater: [[0.12, 'surface'], [0.34, 'shallow'], [0.58, 'twilight'], [0.82, 'deep'], [1.01, 'abyss']],
  space: [[0.16, 'launch'], [0.4, 'orbit'], [0.64, 'deep-space'], [0.86, 'far'], [1.01, 'destination']],
  mountain: [[0.16, 'foothills'], [0.4, 'forest-slope'], [0.64, 'high-slope'], [0.86, 'summit-zone'], [1.01, 'summit']],
  'river-forest': [[0.16, 'river-edge'], [0.4, 'riverbank'], [0.64, 'deep-forest'], [0.86, 'heart'], [1.01, 'far-bank']],
  desert: [[0.16, 'desert-edge'], [0.4, 'first-dunes'], [0.64, 'deep-desert'], [0.86, 'heart'], [1.01, 'oasis']],
  'cave-underground': [[0.16, 'entrance'], [0.4, 'tunnel'], [0.64, 'deep-passage'], [0.86, 'chamber'], [1.01, 'deepest']],
  'sky-flight': [[0.16, 'takeoff'], [0.4, 'cloud-layer'], [0.64, 'above-clouds'], [0.86, 'high-sky'], [1.01, 'descent']],
};
const zoneFor = (world: WorldKind, t: number) =>
  ZONES[world].find(([max]) => t < max)?.[1] ?? ZONES[world][ZONES[world].length - 1][1];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Ambient light as a pure function of t (so underwater light strictly
 *  decreases as the journey deepens; sentence glow is separate). */
function lightAt(world: WorldKind, t: number): number {
  switch (world) {
    case 'underwater': return clamp01(1 - Math.pow(t, 1.12));
    case 'cave-underground': return clamp01(0.92 - t * 0.94);
    case 'space': return clamp01(0.86 - t * 0.42);
    case 'mountain': return clamp01(0.72 + t * 0.26);
    case 'sky-flight': return clamp01(0.8 + Math.sin(Math.min(1, t) * Math.PI) * 0.18);
    case 'desert': return clamp01(0.96 - t * 0.2);
    case 'river-forest': return clamp01(0.9 - t * 0.38);
  }
}

function modifiersFor(world: WorldKind, caption: string, t: number): WorldModifiers {
  const s = caption.toLowerCase();
  const cue = (rx: RegExp, boost: number) => (rx.test(s) ? boost : 0);
  const light = lightAt(world, t);
  const deepWorld = world === 'underwater' || world === 'cave-underground' || world === 'space';
  return {
    light,
    darkness: clamp01((1 - light) * 0.94 + cue(/\b(dark|darkness|black|night|pitch)\b/, 0.12)),
    pressure: clamp01(
      (world === 'desert' ? t * 0.8 : world === 'river-forest' ? t * 0.45 : t)
      + cue(/\b(pressure|crush\w*|thin air|weight|heavy|strain)\b/, 0.15)),
    silence: clamp01((deepWorld ? 0.18 + t * 0.72 : world === 'desert' ? 0.3 + t * 0.5 : 0.12 + t * 0.4)
      + cue(/\b(silence|silent|quiet|utterly still|no sound|empty)\b/, 0.22)
      - cue(/\b(noise|roar|thunder|crash|shout\w*|song|sing\w*)\b/, 0.25)),
    cold: clamp01(
      (world === 'desert' ? 0.08 : world === 'river-forest' ? 0.15 + t * 0.2 : 0.16 + t * 0.74)
      + cue(/\b(cold|freezing|frozen|ice|icy|chill\w*)\b/, 0.18)
      - cue(/\b(warm|hot|scorching|sunlit|sunshine)\b/, 0.2)),
    glow: clamp01(
      (world === 'underwater' ? Math.max(0, t - 0.45) * 1.3
        : world === 'space' ? 0.3 + t * 0.6
        : world === 'cave-underground' ? Math.max(0, t - 0.5) * 1.1
        : 0.18 + t * 0.25)
      + cue(/\b(glow\w*|bioluminescen\w*|shining|lights? of|lantern|lamp|torch|headlamp)\b/, 0.3)),
    density: clamp01(
      world === 'underwater' ? 0.92 - t * 0.72
        : world === 'river-forest' ? 0.45 + t * 0.5
        : world === 'desert' ? 0.4 - t * 0.26
        : world === 'cave-underground' ? 0.55 - t * 0.35
        : world === 'space' ? 0.35 + t * 0.45
        : 0.6 - t * 0.3),
  };
}

/** Sentence-specific focus, gated to where it logically belongs. A
 *  whale named in an abyss sentence (or an anglerfish in the shallows)
 *  is not drawn — the world stays logical, not word-by-word. */
interface FocusRule { kind: string; rx: RegExp; minT: number; maxT: number }
const FOCUS: Record<WorldKind, FocusRule[]> = {
  underwater: [
    { kind: 'glowing-creatures', rx: /\b(glowing|bioluminescent|glow-in-the-dark)\s+(creatures?|fish|jellyfish|animals?|life)\b|\bcreatures?\s+(that\s+)?(glow\w*|make (their|its) own light)\b/i, minT: 0, maxT: 1 },
    { kind: 'everest-underwater', rx: /\b(mount everest|everest|peak would still|dropped .* into .* (ocean|trench))\b/i, minT: 0, maxT: 0.45 },
    { kind: 'sunlight-gone', rx: /\b(sunlight (is )?(gone|disappears|never reaches)|no sunlight|pitch black|total darkness)\b/i, minT: 0.3, maxT: 1 },
    { kind: 'red-light-loss', rx: /\b(red light|light (almost )?(disappears|fades|faded))\b/i, minT: 0, maxT: 0.7 },
    { kind: 'bleed-green', rx: /\b(bleed green|cut your hand|blood (looks|appears) green)\b/i, minT: 0, maxT: 0.7 },
    { kind: 'diver-depth', rx: /\b(deepest dive|tank on (their|his|her) back|human has (ever )?made)\b/i, minT: 0.1, maxT: 0.7 },
    { kind: 'bioluminescence', rx: /\b(make its own light|own light|bioluminescen\w*)\b/i, minT: 0.35, maxT: 1 },
    { kind: 'titanic-wreck', rx: /\b(titanic|shipwreck)\b/i, minT: 0.4, maxT: 1 },
    { kind: 'snailfish', rx: /\b(snailfish|deepest fish)\b/i, minT: 0.35, maxT: 1 },
    { kind: 'abyss-pressure', rx: /\b(abyss|soda can|crush\w*|pressure could|almost freezing)\b/i, minT: 0.55, maxT: 1 },
    { kind: 'challenger-deep', rx: /\b(challenger deep|hit the floor|touch the bottom|11,?000 meters)\b/i, minT: 0.7, maxT: 1 },
    { kind: 'jumbo-weight', rx: /\b(jumbo jets?|weight of .* (car|jets?)|pushes on you)\b/i, minT: 0.6, maxT: 1 },
    { kind: 'mars-map', rx: /\b(maps? of mars|mars than|bottom of our own ocean)\b/i, minT: 0.55, maxT: 1 },
    { kind: 'whale', rx: /\bwhale\w*\b/i, minT: 0, maxT: 0.45 },
    { kind: 'turtle', rx: /\b(sea )?turtle\w*\b/i, minT: 0, maxT: 0.4 },
    { kind: 'dolphin', rx: /\bdolphin\w*\b/i, minT: 0, maxT: 0.4 },
    { kind: 'coral', rx: /\bcoral|reef\b/i, minT: 0, maxT: 0.42 },
    { kind: 'kelp', rx: /\bkelp|seaweed\b/i, minT: 0, maxT: 0.4 },
    { kind: 'shark', rx: /\bshark\w*\b/i, minT: 0.05, maxT: 0.62 },
    { kind: 'jellyfish', rx: /\bjellyfish\b/i, minT: 0.22, maxT: 0.85 },
    { kind: 'squid', rx: /\bsquid\b/i, minT: 0.4, maxT: 1 },
    { kind: 'octopus', rx: /\boctopus\b/i, minT: 0.25, maxT: 1 },
    { kind: 'anglerfish', rx: /\banglerfish|angler fish\b/i, minT: 0.55, maxT: 1 },
    { kind: 'vent', rx: /\bhydrothermal vents?|black smokers?\b/i, minT: 0.68, maxT: 1 },
    { kind: 'plankton-glow', rx: /\bplankton|bioluminescen\w*|glowing creatures?\b/i, minT: 0.45, maxT: 1 },
    { kind: 'boat', rx: /\b(boat|ship|sail\w*|ferry)\b/i, minT: 0, maxT: 0.4 },
    { kind: 'anglerfish', rx: /\blanternfish\b/i, minT: 0.4, maxT: 1 },
    { kind: 'fish-school', rx: /\b(fish|fishes|school of)\b/i, minT: 0, maxT: 0.6 },
  ],
  space: [
    { kind: 'earth', rx: /\bearth\b/i, minT: 0, maxT: 0.55 },
    { kind: 'station', rx: /\bspace station\b/i, minT: 0.2, maxT: 0.75 },
    { kind: 'moon', rx: /\bmoon|lunar\b/i, minT: 0.15, maxT: 1 },
    { kind: 'asteroid', rx: /\basteroid|comet|meteor\b/i, minT: 0.35, maxT: 1 },
    { kind: 'planet', rx: /\bmars|planet|venus|jupiter|saturn\b/i, minT: 0.4, maxT: 1 },
    { kind: 'nebula', rx: /\bnebula|galaxy\b/i, minT: 0.45, maxT: 1 },
    { kind: 'black-hole', rx: /\bblack hole\b/i, minT: 0.6, maxT: 1 },
  ],
  mountain: [
    { kind: 'pine-stand', rx: /\bpine|forest\b/i, minT: 0, maxT: 0.5 },
    { kind: 'goat', rx: /\bmountain goat|ibex|yak\b/i, minT: 0.15, maxT: 0.85 },
    { kind: 'glacier', rx: /\bglacier|icefall|crevasse\b/i, minT: 0.35, maxT: 1 },
    { kind: 'camp', rx: /\b(base camp|high camp|camp)\b/i, minT: 0.3, maxT: 0.9 },
    { kind: 'avalanche', rx: /\bavalanche|rockfall\b/i, minT: 0.3, maxT: 1 },
    { kind: 'flag', rx: /\bflag|summit\b/i, minT: 0.8, maxT: 1 },
    { kind: 'eagle', rx: /\beagle\b/i, minT: 0.2, maxT: 1 },
  ],
  'river-forest': [
    { kind: 'waterfall', rx: /\bwaterfall\b/i, minT: 0.15, maxT: 0.9 },
    { kind: 'rapids', rx: /\brapids\b/i, minT: 0.2, maxT: 0.9 },
    { kind: 'monkey', rx: /\bmonkey|langur|gibbon\b/i, minT: 0, maxT: 0.9 },
    { kind: 'crocodile', rx: /\bcrocodile|alligator\b/i, minT: 0.3, maxT: 1 },
    { kind: 'elephant', rx: /\belephant\b/i, minT: 0.25, maxT: 1 },
    { kind: 'tiger', rx: /\btiger|leopard\b/i, minT: 0.4, maxT: 1 },
    { kind: 'deer', rx: /\bdeer\b/i, minT: 0, maxT: 0.85 },
  ],
  desert: [
    { kind: 'cactus', rx: /\bcactus|cacti\b/i, minT: 0, maxT: 0.7 },
    { kind: 'mirage', rx: /\bmirage\b/i, minT: 0.3, maxT: 0.95 },
    { kind: 'sandstorm', rx: /\bsandstorm\b/i, minT: 0.3, maxT: 1 },
    { kind: 'scorpion', rx: /\bscorpion|lizard\b/i, minT: 0.2, maxT: 1 },
    { kind: 'vulture', rx: /\bvulture\b/i, minT: 0.2, maxT: 1 },
    { kind: 'oasis', rx: /\boasis\b/i, minT: 0.65, maxT: 1 },
    { kind: 'canyon', rx: /\bcanyon|rock arch\b/i, minT: 0.4, maxT: 1 },
  ],
  'cave-underground': [
    { kind: 'bats', rx: /\bbat|bats\b/i, minT: 0, maxT: 0.6 },
    { kind: 'stalactites', rx: /\bstalactite|stalagmite\b/i, minT: 0.25, maxT: 1 },
    { kind: 'crystal', rx: /\bcrystal\b/i, minT: 0.45, maxT: 1 },
    { kind: 'underground-lake', rx: /\bunderground (lake|river|stream)\b/i, minT: 0.45, maxT: 1 },
    { kind: 'blind-fish', rx: /\bblind fish|cave fish\b/i, minT: 0.5, maxT: 1 },
  ],
  'sky-flight': [
    { kind: 'bird-flock', rx: /\bflock|birds|crane|geese|swallows\b/i, minT: 0.05, maxT: 0.9 },
    { kind: 'rainbow', rx: /\brainbow\b/i, minT: 0.2, maxT: 0.95 },
    { kind: 'storm-cloud', rx: /\bstorm|thunderhead\b/i, minT: 0.35, maxT: 1 },
    { kind: 'eagle', rx: /\beagle\b/i, minT: 0.2, maxT: 1 },
    { kind: 'cloud-sea', rx: /\bcloud sea|above the clouds\b/i, minT: 0.4, maxT: 1 },
  ],
};
function focusFor(world: WorldKind, caption: string, t: number): string | null {
  for (const rule of FOCUS[world]) {
    if (rule.rx.test(caption) && t >= rule.minT && t <= rule.maxT) return rule.kind;
  }
  return null;
}

// --------------------------------------------------------------- motion

const DESCEND_WORLDS: WorldKind[] = ['underwater', 'cave-underground'];
const ASCEND_WORLDS: WorldKind[] = ['space', 'mountain', 'sky-flight'];

/**
 * Motion is directed by meaning first (intention), then by the journey
 * vector of the world. A warning while descending still sinks — slowly,
 * under a shake; a reveal in the abyss pushes in on the glow instead of
 * bouncing a hero at the viewer.
 */
export function motionForScene(
  world: WorldKind, caption: string, index: number, captions: string[],
  t: number, dt: number, modifiers: WorldModifiers,
): MotionPlan {
  const intention = analyzeIntention(caption, { captions, index }).intention;
  const direction: MotionIntent = DESCEND_WORLDS.includes(world) ? 'descend'
    : ASCEND_WORLDS.includes(world) ? 'ascend' : 'traverse';
  const special: MotionIntent[] = ['warning', 'reveal', 'question', 'conclusion', 'contrast', 'cause', 'negation'];
  const intent: MotionIntent = special.includes(intention as MotionIntent)
    ? (intention as MotionIntent) : direction;
  // Journey vector for this world (frame fractions per scene).
  const journey = direction === 'descend'
    ? { dx: 0.035, dy: 0.07 + dt * 0.35, path: 'sink' as const }
    : direction === 'ascend'
      ? { dx: 0.04, dy: -(0.06 + dt * 0.35), path: 'rise' as const }
      : { dx: 0.09 + dt * 0.3, dy: 0.012, path: 'traverse' as const };
  const still = intent === 'question' || intent === 'negation';
  const subject = {
    dx: still ? journey.dx * 0.15 : intent === 'conclusion' ? journey.dx * 0.4 : journey.dx,
    dy: still ? journey.dy * 0.1
      : intent === 'conclusion' ? -0.035 // settle, then rise toward the light
      : intent === 'reveal' ? journey.dy * 0.25
      : journey.dy,
    speed: still ? 0.12 : intent === 'warning' ? 0.55 : intent === 'reveal' ? 0.3
      : intent === 'conclusion' ? 0.35 : 0.5,
    easing: (intent === 'warning' ? 'ease-in' : intent === 'conclusion' ? 'ease-out' : 'ease-in-out') as MotionEasing,
    path: (intent === 'warning' ? 'jitter' : still ? 'hold'
      : intent === 'conclusion' ? 'settle-rise' : journey.path) as MotionPlan['subject']['path'],
    shake: intent === 'warning' ? 0.012 : 0,
  };
  const camera: MotionPlan['camera'] =
    intent === 'warning'
      ? { move: 'shake', dx: 0, dy: 0, scaleFrom: 1.02, scaleTo: 1.05, tiltDeg: 0.6, easing: 'ease-in' }
    : intent === 'reveal'
      ? { move: 'push-in', dx: journey.dx * 0.4, dy: journey.dy * 0.4, scaleFrom: 1, scaleTo: 1.13, tiltDeg: 0, easing: 'ease-in-out' }
    : intent === 'question'
      ? { move: 'hold-tilt', dx: 0, dy: 0, scaleFrom: 1.03, scaleTo: 1.03, tiltDeg: 2.2, easing: 'ease-in-out' }
    : intent === 'conclusion'
      ? { move: 'pull-back', dx: -journey.dx * 0.3, dy: -0.02, scaleFrom: 1.09, scaleTo: 1, tiltDeg: 0, easing: 'ease-out' }
    : intent === 'contrast'
      ? { move: 'pan-across', dx: -0.07, dy: 0, scaleFrom: 1.04, scaleTo: 1.04, tiltDeg: 0, easing: 'ease-in-out' }
    : intent === 'negation'
      ? { move: 'hold', dx: 0, dy: 0, scaleFrom: 1.02, scaleTo: 1.02, tiltDeg: 0, easing: 'linear' }
    : direction === 'descend'
      ? { move: 'sink-tilt-down', dx: -0.02, dy: 0.045, scaleFrom: 1, scaleTo: 1.05, tiltDeg: 1.4, easing: 'ease-in-out' }
    : direction === 'ascend'
      ? { move: 'rise-tilt-up', dx: -0.02, dy: -0.045, scaleFrom: 1, scaleTo: 1.05, tiltDeg: -1.4, easing: 'ease-in-out' }
      : { move: 'pan-right', dx: -0.06, dy: 0, scaleFrom: 1, scaleTo: 1.04, tiltDeg: 0, easing: 'ease-in-out' };
  // Particles stream opposite the subject's travel: sinking, marine
  // snow drifts up; climbing, air/stars stream down; traversing, dust
  // and leaves blow back past the subject.
  const particleDirection: [number, number] = intent === 'warning' ? [0.3, -0.7]
    : still ? [0.12, direction === 'descend' ? -0.35 : 0.2]
    : direction === 'descend' ? [-0.14, -1]
    : direction === 'ascend' ? [-0.14, 1]
    : [-1, -0.16];
  const half = Math.min(0.06, Math.max(0.02, dt / 2));
  let lightFrom = lightAt(world, clamp01(t - half));
  let lightTo = lightAt(world, clamp01(t + half));
  if (intent === 'reveal') lightTo = clamp01(lightTo + 0.14 + modifiers.glow * 0.1);
  if (intent === 'conclusion') lightTo = clamp01(lightTo + 0.12);
  if (intent === 'warning' || intent === 'negation') lightTo = clamp01(lightTo - 0.1);
  if (world === 'underwater' && intent !== 'reveal' && intent !== 'conclusion') {
    // Descending, rays only fade within the scene.
    lightTo = Math.min(lightTo, lightFrom - 0.015);
  }
  const baseParallax = still ? 0.25 : intent === 'reveal' ? 0.5 : 1;
  return {
    intent, intention, subject, camera,
    particles: {
      direction: particleDirection,
      speed: (still ? 0.18 : intent === 'warning' ? 0.8 : 0.45) * (0.5 + modifiers.density),
      density: modifiers.density,
    },
    light: { from: lightFrom, to: lightTo, change: lightTo - lightFrom },
    parallax: {
      background: 0.14 * baseParallax,
      midground: 0.38 * baseParallax,
      subject: 0.62 * baseParallax,
      foreground: 1 * baseParallax,
    },
    entrance: intent === 'warning' ? 'slide-down'
      : intent === 'reveal' ? 'zoom-in'
      : direction === 'descend' ? 'slide-down'
      : direction === 'ascend' ? 'slide-up'
      : 'slide-right',
    // Pulse/heartbeat is reserved for warning; everything else drifts.
    loop: intent === 'warning' ? 'heartbeat'
      : intent === 'reveal' ? 'shimmer'
      : intent === 'negation' ? 'none'
      : intent === 'question' ? 'sway'
      : 'float',
  };
}

// ------------------------------------------------------------- analysis

function subjectFor(world: WorldKind, captions: string[]): SubjectKind {
  // The recurring subject is whoever the script keeps returning to,
  // not whoever is mentioned once (an astronaut in one scene of a
  // rocket journey does not replace the rocket).
  const joined = captions.join(' ');
  let best: SubjectKind = DEFAULT_SUBJECT[world];
  let bestCount = 0;
  for (const [kind, rx] of SUBJECTS[world]) {
    // Astronaut/satellite own their named scenes (per-scene subject)
    // but are not the journey vehicle that fills unnamed scenes.
    if (kind === 'astronaut' || kind === 'satellite') continue;
    const count = (joined.match(new RegExp(rx.source, 'gi')) ?? []).length;
    if (count > bestCount) { best = kind; bestCount = count; }
  }
  return best;
}

function subjectPosition(world: WorldKind, t: number, index: number, n: number) {
  const drift = n > 1 ? (index / (n - 1)) * 0.05 : 0; // subject visibly moves every scene
  switch (world) {
    case 'underwater': return { x: 0.34 + t * 0.26 + drift, y: 0.24 + t * 0.46, scale: 1 - t * 0.22, headingDeg: 14 + t * 18 };
    case 'cave-underground': return { x: 0.26 + t * 0.42 + drift, y: 0.42 + t * 0.3, scale: 1 - t * 0.18, headingDeg: 10 + t * 14 };
    case 'space': return { x: 0.36 + t * 0.24 + drift, y: 0.76 - t * 0.48, scale: 1 - t * 0.3, headingDeg: -32 + t * 20 };
    case 'mountain': return { x: 0.2 + t * 0.52 + drift, y: 0.84 - t * 0.52, scale: 1 - t * 0.34, headingDeg: -24 };
    case 'river-forest': return { x: 0.24 + t * 0.48 + drift, y: 0.66 - t * 0.1, scale: 1 - t * 0.2, headingDeg: 0 };
    case 'desert': return { x: 0.22 + t * 0.5 + drift, y: 0.72 - t * 0.06, scale: 1 - t * 0.24, headingDeg: 0 };
    case 'sky-flight': return { x: 0.3 + t * 0.34 + drift, y: 0.72 - Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.72) * 0.46, scale: 1 - t * 0.26, headingDeg: -12 + t * 22 };
  }
}

/** Metres -> journey t, piecewise: light dies fast, abyss stretches. */
export function depthProgression(metres: number): number {
  const pts: [number, number][] = [[0,0.05],[30,0.2],[300,0.4],[1000,0.58],[3800,0.74],[6000,0.84],[8300,0.91],[11000,0.98]];
  if (metres <= 0) return 0.05;
  for (let i=1;i<pts.length;i++) {
    if (metres <= pts[i][0]) {
      const [x0,y0]=pts[i-1],[x1,y1]=pts[i];
      const f=(Math.log10(metres+1)-Math.log10(x0+1))/(Math.log10(x1+1)-Math.log10(x0+1));
      return y0+(y1-y0)*Math.min(1,Math.max(0,f));
    }
  }
  return 0.98;
}
export function captionDepthMetres(caption: string): number | null {
  const m=caption.match(/\b([\d,]+(?:\.\d+)?)\s*(meters|metres|km|kilometers|kilometres)\b/i);
  if(!m) return null;
  const v=parseFloat(m[1].replace(/,/g,''));
  return /km|kilo/i.test(m[2]) ? v*1000 : v;
}
function buildScenes(world: WorldKind, captions: string[], subject: SubjectKind): WorldSceneState[] {
  const n = captions.length;
  const step = n > 1 ? Math.min(0.03, 0.72 / (n - 1)) : 0;
  const states: WorldSceneState[] = [];
  let prevT = 0;
  let prevModifiers: WorldModifiers | null = null;
  captions.forEach((caption, index) => {
    const arc = n > 1 ? index / (n - 1) : 0.5;
    const overview = /\bfrom\b[^.?!]*\bto\b/i.test(caption)
      && ANCHORS[world].filter(([rx]) => rx.test(caption)).length >= 2;
    const hits = overview ? [] : ANCHORS[world].filter(([rx]) => rx.test(caption)).map(([, v]) => v);
    // Cue-pinned where the sentence says where we are, arc otherwise;
    // capped near the arc so an early mention of the abyss cannot
    // teleport scene one to the bottom.
    // Closest anchor to the arc wins: "descend through the clouds"
    // names the cloud layer it leaves and the descent it makes — the
    // journey position is the one the arc has reached.
    const depthM = world === 'underwater' ? captionDepthMetres(caption) : null;
    const cueValue = depthM !== null ? depthProgression(depthM)
      : hits.length
      ? hits.reduce((best, v) => (Math.abs(v - arc) < Math.abs(best - arc) ? v : best), hits[0])
      : null;
    let desired = cueValue !== null ? 0.62 * cueValue + 0.38 * arc : arc;
    desired = depthM !== null ? Math.min(arc + 0.42, Math.max(arc - 0.42, 0.82 * cueValue! + 0.18 * arc)) : Math.min(arc + 0.3, Math.max(arc - 0.3, desired));
    if (index === 0) desired = Math.min(desired, 0.16);
    if (index === n - 1 && n > 1) desired = Math.max(desired, 0.86);
    // Smoothed monotonic: never go back up the journey, never jump more
    // than a third of it in one cut, always move a little.
    const t = index === 0 ? clamp01(desired)
      : clamp01(Math.max(prevT + step, Math.min(desired, prevT + 0.34)));
    const modifiers = modifiersFor(world, caption, t);
    if (prevModifiers && (world === 'underwater' || world === 'cave-underground')) {
      // Going deeper never gets brighter, softer or quieter in reverse.
      modifiers.darkness = Math.max(modifiers.darkness, prevModifiers.darkness);
      modifiers.pressure = Math.max(modifiers.pressure, prevModifiers.pressure);
      modifiers.silence = Math.max(modifiers.silence, Math.min(1, prevModifiers.silence));
    }
    const pos = subjectPosition(world, t, index, n);
    // A subject named in THIS caption owns this scene; the recurring
    // subject only fills scenes that name none (astronaut/satellite
    // scenes must not show the journey rocket instead).
    const sceneSubject = SUBJECTS[world].find(([, rx]) => rx.test(caption))?.[0] ?? subject;
    const focus = focusFor(world, caption, t);
    const motion = motionForScene(world, caption, index, captions, t, Math.max(step, t - prevT), modifiers);
    const zone = zoneFor(world, t);
    const signature = [
      `world-${world}`, zone, `t${Math.round(t * 20)}`, focus ?? 'ambient',
      `subj${Math.round(pos.x * 20)}x${Math.round(pos.y * 20)}`,
      motion.intent, motion.camera.move,
      `light${Math.round(modifiers.light * 10)}`, `dens${Math.round(modifiers.density * 10)}`,
    ].join('|');
    states.push({
      index, caption, t, zone, modifiers,
      subject: { kind: sceneSubject, ...pos }, focus, motion, signature,
    });
    prevT = t;
    prevModifiers = modifiers;
  });
  return states;
}

let cacheKey = '';
let cacheValue: WorldAnalysis | null = null;

/** Whole-script world detection. Returns world:null (with per-world
 *  scores explaining why) unless one world clears every threshold. */
export function analyzeWorld(captions: string[]): WorldAnalysis {
  const clean = captions.map((c) => c.trim()).filter(Boolean);
  const key = clean.join('\u0001');
  if (cacheValue && key === cacheKey) return cacheValue;
  const scores = (Object.keys(CUES) as WorldKind[])
    .map((w) => scoreWorld(w, clean))
    .sort((a, b) => b.score - a.score);
  const best = scores[0];
  const runnerUp = scores[1];
  let result: WorldAnalysis;
  if (!clean.length || !best.passes) {
    result = {
      world: null, subject: null, confidence: 0, scores, scenes: [],
      reason: clean.length
        ? `no world journey: best ${best.world} cues=${best.distinctCues} categories=${best.categories} cueSentences=${best.cueSentences}/${clean.length} journey=${best.journeyCues} (strong ${best.strongJourneyCues}) in ${best.journeySentences} sentences`
        : 'no captions',
    };
  } else if (runnerUp.passes && best.score - runnerUp.score < WORLD_DETECTION_THRESHOLDS.minMarginOverRunnerUp) {
    result = {
      world: null, subject: null, confidence: 0, scores, scenes: [],
      reason: `ambiguous worlds: ${best.world} ${best.score} vs ${runnerUp.world} ${runnerUp.score}`,
    };
  } else {
    const subject = subjectFor(best.world, clean);
    result = {
      world: best.world, subject,
      confidence: Math.min(0.98, clamp01(0.55 + (best.score - 24) / 90)),
      scores,
      scenes: buildScenes(best.world, clean, subject),
      reason: `${best.world} journey: ${best.distinctCues} distinct cues in ${best.categories} categories across ${best.cueSentences}/${clean.length} sentences, ${best.journeyCues} journey cues (${best.strongJourneyCues} strong) across ${best.journeySentences} sentences, margin ${best.score - runnerUp.score} over ${runnerUp.world}`,
    };
  }
  cacheKey = key;
  cacheValue = result;
  return result;
}

// -------------------------------------------------------------- drawing

interface Palette { bg: string; far: string; mid: string; near: string; accent: string; glow: string }
const PALETTES: Record<WorldKind, [Palette, Palette, Palette]> = {
  underwater: [
    { bg: '#7fd4e8', far: '#3d9dbd', mid: '#1f7d9e', near: '#14586f', accent: '#ffb454', glow: '#fff3b0' },
    { bg: '#14586f', far: '#0e4257', mid: '#0a3247', near: '#06222f', accent: '#ff9d5c', glow: '#ffe9a8' },
    { bg: '#0a2e42', far: '#082638', mid: '#0e3a52', near: '#12455f', accent: '#ffd968', glow: '#a8f0ff' },
  ],
  space: [
    { bg: '#1b2a52', far: '#2c4478', mid: '#16264a', near: '#0d1834', accent: '#ffb454', glow: '#fff3b0' },
    { bg: '#0d1834', far: '#1c2f5c', mid: '#101f42', near: '#081226', accent: '#ff9d5c', glow: '#ffe9a8' },
    { bg: '#04081a', far: '#101c3e', mid: '#0a142e', near: '#050a1e', accent: '#ffd968', glow: '#cfe8ff' },
  ],
  mountain: [
    { bg: '#a8dcf0', far: '#7aa8c4', mid: '#4d7d5c', near: '#2f5d40', accent: '#e4572e', glow: '#fff3b0' },
    { bg: '#c4e4f2', far: '#8fb4cc', mid: '#5d7d6e', near: '#3d5c4a', accent: '#e4572e', glow: '#ffffff' },
    { bg: '#dceef8', far: '#a8c4dc', mid: '#7d94a8', near: '#4d6478', accent: '#e4572e', glow: '#ffffff' },
  ],
  'river-forest': [
    { bg: '#bfe8c8', far: '#6db87d', mid: '#3d8c57', near: '#1f5d3a', accent: '#ffb454', glow: '#fff3b0' },
    { bg: '#8fd0a8', far: '#4d9e66', mid: '#2a7045', near: '#17452c', accent: '#ff9d5c', glow: '#ffe9a8' },
    { bg: '#5da888', far: '#357a52', mid: '#1d5c38', near: '#0f3822', accent: '#ffd968', glow: '#d8ffb0' },
  ],
  desert: [
    { bg: '#fde8b8', far: '#f2c078', mid: '#e09a4d', near: '#b06a2c', accent: '#2a7d8c', glow: '#fff3b0' },
    { bg: '#fbd49a', far: '#eab06a', mid: '#d4853d', near: '#9c5a24', accent: '#2a7d8c', glow: '#ffe9a8' },
    { bg: '#f2c48c', far: '#dda05c', mid: '#c47a34', near: '#8c4f1e', accent: '#3da88c', glow: '#fff3b0' },
  ],
  'cave-underground': [
    { bg: '#4d4238', far: '#3a3129', mid: '#2c241d', near: '#1c1611', accent: '#ffb454', glow: '#ffe9a8' },
    { bg: '#241c16', far: '#1c1510', mid: '#33291f', near: '#120d0a', accent: '#ff9d5c', glow: '#ffe9a8' },
    { bg: '#0d0a08', far: '#161009', mid: '#241a12', near: '#080605', accent: '#a8f0ff', glow: '#cfe8ff' },
  ],
  'sky-flight': [
    { bg: '#a8dcf8', far: '#d8f0fc', mid: '#ffffff', near: '#7db87d', accent: '#e4572e', glow: '#fff3b0' },
    { bg: '#8cc8f2', far: '#c8e8fa', mid: '#ffffff', near: '#5da888', accent: '#e4572e', glow: '#ffffff' },
    { bg: '#6db0e8', far: '#b8dcf8', mid: '#f4faff', near: '#4d94c4', accent: '#ffb454', glow: '#ffffff' },
  ],
};

function mix(a: string, b: string, f: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * clamp01(f)).toString(16).padStart(2, '0')).join('')}`;
}
function paletteAt(world: WorldKind, t: number): Palette {
  const [p0, p1, p2] = PALETTES[world];
  const [a, b, f] = t < 0.5 ? [p0, p1, t * 2] as const : [p1, p2, (t - 0.5) * 2] as const;
  return {
    bg: mix(a.bg, b.bg, f), far: mix(a.far, b.far, f), mid: mix(a.mid, b.mid, f),
    near: mix(a.near, b.near, f), accent: mix(a.accent, b.accent, f), glow: mix(a.glow, b.glow, f),
  };
}
/** Deterministic pseudo-random in [0,1) — same world every render. */
const rand = (seed: number) => {
  let x = Math.imul(seed ^ 0x9e3779b9, 2654435761) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
};
/** The world's fixed terrain profile, shifted by travel: the same
 *  ridges/dunes/seabed pass the camera, they are not redrawn per scene. */
function profile(baseY: number, amp: number, shift: number, seed: number, n = 16): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const x = -0.3 + (i / n) * 1.6;
    const u = x + shift;
    pts.push([x, baseY + Math.sin(u * 5.1 + seed) * amp + Math.sin(u * 11.7 + seed * 2.3) * amp * 0.45]);
  }
  return pts;
}
const wrapX = (x: number) => ((x % 1.5) + 1.5) % 1.5 - 0.25;

const U = (d: D, v: number) => (v * d.S) / d.W; // short-side unit -> x fraction
const V = (d: D, v: number) => (v * d.S) / d.H;

function drawSubject(d: D, kind: SubjectKind, cx: number, cy: number, s: number, pal: Palette): VectorPath[] {
  const u = (v: number) => U(d, v * s), v = (t: number) => V(d, t * s);
  const dark = '#22304a';
  switch (kind) {
    case 'submersible': return [
      d.poly('Subject submersible light beam', [[cx + u(0.17), cy - v(0.03)], [cx + u(0.42), cy - v(0.16)], [cx + u(0.42), cy + v(0.18)], [cx + u(0.17), cy + v(0.05)]], mix(pal.bg, '#fff3b0', 0.55)),
      d.poly('Subject submersible fin', [[cx - u(0.18), cy], [cx - u(0.3), cy - v(0.15)], [cx - u(0.27), cy], [cx - u(0.3), cy + v(0.15)]], '#ff8c42'),
      d.ellipse('Subject submersible hull', cx, cy, 0.2 * s, 0.12 * s, '#ffd23f'),
      d.blob('Subject submersible tower', [[cx - u(0.06), cy - v(0.1)], [cx - u(0.04), cy - v(0.2)], [cx + u(0.07), cy - v(0.2)], [cx + u(0.09), cy - v(0.1)]], '#ffffff'),
      ...[-0.1, 0, 0.1].flatMap((o, i) => [
        d.ellipse(`Subject submersible porthole rim ${i}`, cx + u(o), cy - v(0.01), 0.042 * s, 0.042 * s, '#ffffff'),
        d.ellipse(`Subject submersible porthole ${i}`, cx + u(o), cy - v(0.01), 0.03 * s, 0.03 * s, '#35d0e6')]),
      d.line('Subject submersible skid', [[cx - u(0.13), cy + v(0.17)], [cx + u(0.14), cy + v(0.17)]], '#ffffff', 0.02 * s),
      d.line('Subject submersible skid strut', [[cx - u(0.08), cy + v(0.11)], [cx - u(0.1), cy + v(0.17)]], '#ffffff', 0.014 * s),
      d.line('Subject submersible skid strut two', [[cx + u(0.09), cy + v(0.11)], [cx + u(0.11), cy + v(0.17)]], '#ffffff', 0.014 * s),
    ];
    case 'diver': return [
      // Horizontal human silhouette: head+mask right, tank on the back,
      // two bent arms, two bent legs, two separated yellow fins. Thick
      // limbs and bright suit/fins so it reads at thumbnail size.
      d.line('Subject diver arm far', [[cx + u(0.13), cy - v(0.01)], [cx + u(0.05), cy + v(0.13)], [cx + u(0.15), cy + v(0.2)]], '#ffb454', 0.05 * s),
      d.line('Subject diver leg far', [[cx - u(0.08), cy + v(0.02)], [cx - u(0.24), cy + v(0.09)], [cx - u(0.36), cy + v(0.07)]], '#ffb454', 0.058 * s),
      d.poly('Subject diver fin far', [[cx - u(0.35), cy + v(0.03)], [cx - u(0.54), cy - v(0.03)], [cx - u(0.55), cy + v(0.08)], [cx - u(0.37), cy + v(0.12)]], '#ffd23f'),
      d.blob('Subject diver torso', [[cx - u(0.17), cy + v(0.05)], [cx - u(0.08), cy - v(0.07)], [cx + u(0.12), cy - v(0.09)], [cx + u(0.23), cy - v(0.02)], [cx + u(0.18), cy + v(0.07)], [cx - u(0.04), cy + v(0.1)]], '#ffa53d'),
      d.line('Subject diver belt', [[cx - u(0.1), cy - v(0.06)], [cx - u(0.08), cy + v(0.09)]], '#ffffff', 0.03 * s),
      d.blob('Subject diver tank', [[cx - u(0.11), cy - v(0.15)], [cx + u(0.09), cy - v(0.17)], [cx + u(0.15), cy - v(0.12)], [cx + u(0.09), cy - v(0.07)], [cx - u(0.09), cy - v(0.06)], [cx - u(0.14), cy - v(0.11)]], '#eef2f5'),
      d.line('Subject diver tank band', [[cx - u(0.01), cy - v(0.165)], [cx, cy - v(0.065)]], '#ffd23f', 0.035 * s),
      d.line('Subject diver leg near', [[cx - u(0.1), cy + v(0.06)], [cx - u(0.26), cy + v(0.16)], [cx - u(0.38), cy + v(0.2)]], '#ffa53d', 0.062 * s),
      d.poly('Subject diver fin near', [[cx - u(0.37), cy + v(0.16)], [cx - u(0.56), cy + v(0.15)], [cx - u(0.55), cy + v(0.27)], [cx - u(0.38), cy + v(0.26)]], '#ffd23f'),
      d.line('Subject diver arm near', [[cx + u(0.16), cy + v(0.02)], [cx + u(0.25), cy + v(0.12)], [cx + u(0.35), cy + v(0.16)]], '#ffa53d', 0.052 * s),
      d.ellipse('Subject diver hand near', cx + u(0.36), cy + v(0.16), 0.032 * s, 0.032 * s, '#e8a87c'),
      d.ellipse('Subject diver head', cx + u(0.3), cy - v(0.04), 0.078 * s, 0.078 * s, '#e8a87c'),
      d.blob('Subject diver hood', [[cx + u(0.23), cy - v(0.06)], [cx + u(0.26), cy - v(0.12)], [cx + u(0.35), cy - v(0.11)], [cx + u(0.37), cy - v(0.05)], [cx + u(0.3), cy - v(0.07)]], '#ffa53d'),
      d.blob('Subject diver mask', [[cx + u(0.27), cy - v(0.085)], [cx + u(0.39), cy - v(0.085)], [cx + u(0.4), cy - v(0.02)], [cx + u(0.28), cy - v(0.015)]], '#35d0e6'),
      d.line('Subject diver mask shine', [[cx + u(0.31), cy - v(0.07)], [cx + u(0.36), cy - v(0.07)]], '#ffffff', 0.016 * s),
      d.line('Subject diver regulator hose', [[cx + u(0.35), cy + v(0.03)], [cx + u(0.24), cy - v(0.06)], [cx + u(0.13), cy - v(0.11)]], '#ffffff', 0.018 * s),
    ];
    case 'rocket': return [
      d.poly('Subject rocket flame', [[cx - u(0.05), cy + v(0.24)], [cx, cy + v(0.46)], [cx + u(0.05), cy + v(0.24)]], '#ffb454'),
      d.poly('Subject rocket flame core', [[cx - u(0.025), cy + v(0.24)], [cx, cy + v(0.37)], [cx + u(0.025), cy + v(0.24)]], '#fff3b0'),
      d.blob('Subject rocket body', [[cx - u(0.09), cy + v(0.24)], [cx - u(0.09), cy - v(0.08)], [cx - u(0.04), cy - v(0.26)], [cx, cy - v(0.34)], [cx + u(0.04), cy - v(0.26)], [cx + u(0.09), cy - v(0.08)], [cx + u(0.09), cy + v(0.24)]], '#eef2f5'),
      d.poly('Subject rocket fin left', [[cx - u(0.09), cy + v(0.08)], [cx - u(0.19), cy + v(0.27)], [cx - u(0.09), cy + v(0.27)]], pal.accent),
      d.poly('Subject rocket fin right', [[cx + u(0.09), cy + v(0.08)], [cx + u(0.19), cy + v(0.27)], [cx + u(0.09), cy + v(0.27)]], pal.accent),
      d.ellipse('Subject rocket window', cx, cy - v(0.1), 0.04 * s, 0.04 * s, '#3d9dbd'),
      d.rect('Subject rocket stripe', cx - u(0.09), cy + v(0.1), u(0.18), v(0.045), 0.004, pal.accent),
    ];
    case 'astronaut': return [
      d.blob('Subject astronaut pack', [[cx - u(0.16), cy - v(0.14)], [cx - u(0.05), cy - v(0.16)], [cx - u(0.05), cy + v(0.12)], [cx - u(0.16), cy + v(0.1)]], '#c8d4dc'),
      d.blob('Subject astronaut body', [[cx - u(0.09), cy + v(0.22)], [cx - u(0.1), cy - v(0.08)], [cx, cy - v(0.14)], [cx + u(0.1), cy - v(0.08)], [cx + u(0.09), cy + v(0.22)]], '#eef2f5'),
      d.ellipse('Subject astronaut helmet', cx, cy - v(0.22), 0.095 * s, 0.095 * s, '#eef2f5'),
      d.ellipse('Subject astronaut visor', cx + u(0.015), cy - v(0.22), 0.068 * s, 0.068 * s, '#22304a'),
      d.ellipse('Subject astronaut visor shine', cx - u(0.02), cy - v(0.26), 0.022 * s, 0.022 * s, pal.glow),
      d.line('Subject astronaut arm', [[cx + u(0.09), cy - v(0.04)], [cx + u(0.2), cy + v(0.08)]], '#eef2f5', 0.05 * s),
      d.line('Subject astronaut leg', [[cx + u(0.04), cy + v(0.2)], [cx + u(0.13), cy + v(0.36)]], '#d8e2e8', 0.055 * s),
      d.line('Subject astronaut tether', [[cx - u(0.14), cy], [cx - u(0.3), cy + v(0.1)], [cx - u(0.42), cy - v(0.02)]], pal.accent, 0.012 * s),
    ];
    case 'satellite': return [
      d.rect('Subject satellite panel left', cx - u(0.42), cy - v(0.11), u(0.26), v(0.22), 0.004, '#2b6cb0'),
      d.rect('Subject satellite panel right', cx + u(0.16), cy - v(0.11), u(0.26), v(0.22), 0.004, '#2b6cb0'),
      ...[-0.36,-0.28,-0.2,0.22,0.3,0.38].map((o,i)=>d.line(`Subject satellite cell ${i}`,[[cx+u(o),cy-v(0.11)],[cx+u(o),cy+v(0.11)]],'#90cdf4',0.008*s)),
      d.line('Subject satellite boom left',[[cx-u(0.16),cy],[cx-u(0.08),cy]],'#c8d4dc',0.02*s),
      d.line('Subject satellite boom right',[[cx+u(0.08),cy],[cx+u(0.16),cy]],'#c8d4dc',0.02*s),
      d.blob('Subject satellite body',[[cx-u(0.09),cy+v(0.14)],[cx-u(0.09),cy-v(0.14)],[cx+u(0.09),cy-v(0.14)],[cx+u(0.09),cy+v(0.14)]],'#e8edf2'),
      d.ellipse('Subject satellite dish',cx,cy+v(0.2),0.09*s,0.045*s,'#c8d4dc'),
      d.line('Subject satellite antenna',[[cx,cy-v(0.14)],[cx,cy-v(0.26)]],'#c8d4dc',0.012*s),
      d.ellipse('Subject satellite beacon',cx,cy-v(0.28),0.025*s,0.025*s,pal.accent),
    ];
    case 'climber': case 'explorer': {
      const baseY = cy + v(0.24);
      return [
        ...(kind === 'explorer'
          ? [d.poly('Subject explorer light cone', [[cx + u(0.05), cy - v(0.2)], [cx + u(0.5), cy - v(0.3)], [cx + u(0.5), cy + v(0.02)]], mix(pal.bg, pal.glow, 0.22))]
          : [d.line('Subject climber rope', [[cx - u(0.34), cy + v(0.3)], [cx - u(0.1), cy + v(0.02)], [cx + u(0.02), cy - v(0.04)]], pal.accent, 0.012 * s)]),
        d.blob('Subject pack', [[cx - u(0.13), cy - v(0.12)], [cx - u(0.04), cy - v(0.16)], [cx - u(0.03), cy + v(0.08)], [cx - u(0.12), cy + v(0.1)]], pal.accent),
        ...d.person(`Subject ${kind}`, cx, baseY, v(0.52), '#c68863', kind === 'climber' ? '#c23b2e' : '#2f5d50', dark),
        d.ellipse('Subject headlamp', cx + u(0.045), cy - v(0.22), 0.022 * s, 0.022 * s, pal.glow),
        d.line('Subject staff', [[cx + u(0.12), cy - v(0.02)], [cx + u(0.17), baseY]], '#6b4a35', 0.014 * s),
      ];
    }
    case 'boat': case 'canoe': return [
      d.poly('Subject boat hull', [[cx - u(0.3), cy + v(0.08)], [cx - u(0.22), cy + v(0.2)], [cx + u(0.24), cy + v(0.2)], [cx + u(0.34), cy + v(0.05)], [cx + u(0.2), cy + v(0.1)], [cx - u(0.18), cy + v(0.1)]], '#8a5a2b'),
      d.rect('Subject boat rim', cx - u(0.26), cy + v(0.045), u(0.56), v(0.04), 0.004, '#6b4220'),
      ...(kind === 'boat' ? [
        d.line('Subject boat mast', [[cx, cy + v(0.06)], [cx, cy - v(0.34)]], '#6b4220', 0.014 * s),
        d.poly('Subject boat sail', [[cx + u(0.02), cy - v(0.33)], [cx + u(0.02), cy + v(0.03)], [cx + u(0.24), cy + v(0.03)]], '#fdf6e0'),
        d.poly('Subject boat sail shade', [[cx - u(0.02), cy - v(0.3)], [cx - u(0.02), cy + v(0.03)], [cx - u(0.17), cy + v(0.03)]], mix('#fdf6e0', pal.mid, 0.35)),
        d.poly('Subject boat flag', [[cx, cy - v(0.34)], [cx + u(0.11), cy - v(0.31)], [cx, cy - v(0.27)]], pal.accent),
      ] : [
        ...d.person('Subject paddler', cx - u(0.05), cy + v(0.09), v(0.3), '#8a5a3b', '#a03d3d', dark),
        d.line('Subject paddle', [[cx + u(0.08), cy - v(0.1)], [cx + u(0.2), cy + v(0.16)]], '#6b4220', 0.016 * s),
        d.ellipse('Subject paddle blade', cx + u(0.21), cy + v(0.18), 0.03 * s, 0.045 * s, '#8a5a2b'),
      ]),
      d.line('Subject boat wake', [[cx - u(0.42), cy + v(0.24)], [cx - u(0.2), cy + v(0.27)], [cx + u(0.05), cy + v(0.24)]], mix(pal.bg, '#ffffff', 0.55), 0.012 * s),
    ];
    case 'caravan': case 'camel-rider': {
      const camel = (ox: number, oy: number, sc: number, name: string): VectorPath[] => {
        const w = (t: number) => u(t * sc), h = (t: number) => v(t * sc);
        return [
          d.blob(`${name} body`, [[cx + ox - w(0.16), cy + oy - h(0.02)], [cx + ox - w(0.1), cy + oy - h(0.13)], [cx + ox - w(0.02), cy + oy - h(0.17)], [cx + ox + w(0.05), cy + oy - h(0.12)], [cx + ox + w(0.13), cy + oy - h(0.13)], [cx + ox + w(0.16), cy + oy - h(0.03)], [cx + ox + w(0.08), cy + oy + h(0.03)], [cx + ox - w(0.08), cy + oy + h(0.03)]], '#c98d4d'),
          d.blob(`${name} neck`, [[cx + ox + w(0.12), cy + oy - h(0.1)], [cx + ox + w(0.2), cy + oy - h(0.24)], [cx + ox + w(0.26), cy + oy - h(0.24)], [cx + ox + w(0.19), cy + oy - h(0.06)]], '#c98d4d'),
          d.ellipse(`${name} head`, cx + ox + w(0.28), cy + oy - h(0.24), 0.045 * s * sc, 0.035 * s * sc, '#b57a3d'),
          ...[-0.11, -0.04, 0.07, 0.13].map((lx, i) =>
            d.line(`${name} leg ${i}`, [[cx + ox + w(lx), cy + oy + h(0.02)], [cx + ox + w(lx + (i % 2 ? 0.03 : -0.02)), cy + oy + h(0.24)]], '#a86f36', 0.026 * s * sc)),
          d.rect(`${name} load`, cx + ox - w(0.07), cy + oy - h(0.2), w(0.13), h(0.09), 0.004, pal.accent),
        ];
      };
      return kind === 'caravan'
        ? [...camel(u(-0.22), v(0.03), 0.82, 'Subject caravan camel two'),
           ...camel(u(0.14), 0, 1, 'Subject caravan camel'),
           ...d.person('Subject caravan walker', cx - u(0.02), cy + v(0.25), v(0.34), '#8a5a3b', '#31435c', dark)]
        : [...camel(0, 0, 1.15, 'Subject camel'),
           ...d.person('Subject camel rider', cx, cy - v(0.12), v(0.32), '#c68863', '#7a3b4f', dark)];
    }
    case 'balloon': return [
      d.ellipse('Subject balloon envelope', cx, cy - v(0.16), 0.17 * s, 0.2 * s, pal.accent),
      d.blob('Subject balloon stripe', [[cx - u(0.055), cy - v(0.35)], [cx + u(0.055), cy - v(0.35)], [cx + u(0.07), cy + v(0.02)], [cx - u(0.07), cy + v(0.02)]], '#fdf6e0'),
      d.blob('Subject balloon shade', [[cx + u(0.08), cy - v(0.32)], [cx + u(0.16), cy - v(0.16)], [cx + u(0.08), cy + v(0.0)], [cx + u(0.04), cy - v(0.16)]], mix(pal.accent, dark, 0.3)),
      d.line('Subject balloon rope left', [[cx - u(0.08), cy + v(0.0)], [cx - u(0.045), cy + v(0.18)]], dark, 0.01 * s),
      d.line('Subject balloon rope right', [[cx + u(0.08), cy + v(0.0)], [cx + u(0.045), cy + v(0.18)]], dark, 0.01 * s),
      d.rect('Subject balloon basket', cx - u(0.055), cy + v(0.18), u(0.11), v(0.1), 0.004, '#8a5a2b'),
      d.ellipse('Subject balloon burner', cx, cy + v(0.13), 0.025 * s, 0.035 * s, '#ffb454'),
    ];
    case 'airplane': return [
      d.poly('Subject airplane tail fin', [[cx - u(0.3), cy - v(0.04)], [cx - u(0.4), cy - v(0.24)], [cx - u(0.26), cy - v(0.22)], [cx - u(0.18), cy - v(0.06)]], '#ff8c42'),
      d.blob('Subject airplane fuselage', [[cx - u(0.36), cy + v(0.02)], [cx - u(0.22), cy - v(0.08)], [cx + u(0.18), cy - v(0.09)], [cx + u(0.38), cy - v(0.01)], [cx + u(0.2), cy + v(0.07)], [cx - u(0.2), cy + v(0.08)]], '#ffffff'),
      d.line('Subject airplane stripe', [[cx - u(0.34), cy + v(0.03)], [cx + u(0.34), cy + v(0.02)]], '#ff8c42', 0.032 * s),
      d.poly('Subject airplane wing', [[cx - u(0.02), cy + v(0.04)], [cx - u(0.17), cy + v(0.25)], [cx + u(0.01), cy + v(0.25)], [cx + u(0.13), cy + v(0.04)]], '#ff8c42'),
      d.ellipse('Subject airplane engine', cx - u(0.04), cy + v(0.17), 0.075 * s, 0.04 * s, '#35d0e6'),
      ...[-0.2, -0.08, 0.04, 0.16].map((o, i) => d.ellipse(`Subject airplane porthole ${i}`, cx + u(o), cy - v(0.035), 0.022 * s, 0.022 * s, '#35d0e6')),
      d.ellipse('Subject airplane cockpit porthole', cx + u(0.29), cy - v(0.04), 0.038 * s, 0.026 * s, '#35d0e6'),
    ];
    case 'bird-flock': return [0, 1, 2, 3, 4].flatMap((i) => {
      const ox = u((i - 2) * 0.13), oy = v(Math.abs(i - 2) * 0.07 - 0.05);
      return [
        d.blob(`Subject bird ${i} body`, [[cx + ox - u(0.07), cy + oy], [cx + ox, cy + oy - v(0.035)], [cx + ox + u(0.08), cy + oy - v(0.01)], [cx + ox, cy + oy + v(0.035)]], dark),
        d.poly(`Subject bird ${i} wing`, [[cx + ox - u(0.01), cy + oy - v(0.02)], [cx + ox - u(0.09), cy + oy - v(0.13)], [cx + ox + u(0.04), cy + oy - v(0.05)]], mix(dark, pal.bg, 0.25)),
        d.poly(`Subject bird ${i} beak`, [[cx + ox + u(0.08), cy + oy - v(0.015)], [cx + ox + u(0.13), cy + oy], [cx + ox + u(0.08), cy + oy + v(0.015)]], '#ffb454'),
      ];
    });
  }
}

function drawFocus(d: D, kind: string, cx: number, cy: number, s: number, pal: Palette): VectorPath[] {
  const u = (v: number) => U(d, v * s), v = (t: number) => V(d, t * s);
  const sil = mix(pal.mid, '#0a1420', 0.45);
  const fishBody = (name: string, w: number, h: number, color: string, flip = 1): VectorPath[] => [
    d.blob(name, [[cx - u(w) * flip, cy], [cx - u(w * 0.4) * flip, cy - v(h)], [cx + u(w * 0.55) * flip, cy - v(h * 0.8)],
      [cx + u(w) * flip, cy], [cx + u(w * 0.55) * flip, cy + v(h * 0.8)], [cx - u(w * 0.4) * flip, cy + v(h)]], color),
    d.poly(`${name} tail`, [[cx - u(w * 0.9) * flip, cy], [cx - u(w * 1.35) * flip, cy - v(h * 0.9)],
      [cx - u(w * 1.25) * flip, cy], [cx - u(w * 1.35) * flip, cy + v(h * 0.9)]], color),
    d.ellipse(`${name} eye`, cx + u(w * 0.62) * flip, cy - v(h * 0.2), 0.018 * s, 0.018 * s, '#ffffff'),
  ];
  // Jellyfish + glow fish: translucent bell with inner organs and
  // radial canals, frilly oral arms, many fine tentacles, a smaller
  // jellyfish behind for depth. Muted teal/rose, not candy spots.
  const jellyfishArt = (ox: number, oy: number, sc: number, name: string, bell: string): VectorPath[] => {
    const w = (t: number) => u(t * sc), h = (t: number) => v(t * sc);
    return [
      ...[-0.32,-0.27,-0.22,-0.17,-0.12,-0.07,-0.02,0.03,0.08,0.13,0.18,0.23,0.28,0.32].map((o, i) =>
        d.line(`${name} tentacle ${i}`,
          [[cx + ox + w(o), cy + oy + h(0.02)],
           [cx + ox + w(o + 0.018), cy + oy + h(0.16)],
           [cx + ox + w(o - 0.012), cy + oy + h(0.32)],
           [cx + ox + w(o + 0.02), cy + oy + h(0.48 + (i % 3) * 0.05)]],
          mix(bell, '#8ce8d8', 0.45), 0.0055 * s * sc)),
      ...[-0.1, -0.035, 0.035, 0.1].map((o, i) =>
        fade([d.blob(`${name} oral arm ${i}`,
          [[cx + ox + w(o - 0.024), cy + oy], [cx + ox + w(o + 0.024), cy + oy],
           [cx + ox + w(o + 0.038), cy + oy + h(0.16)], [cx + ox + w(o), cy + oy + h(0.27)],
           [cx + ox + w(o - 0.038), cy + oy + h(0.15)]],
          mix(bell, '#ffffff', 0.3))], 0.75)).flat(),
      d.blob(`${name} bell`, [[cx + ox - w(0.36), cy + oy + h(0.03)], [cx + ox - w(0.34), cy + oy - h(0.18)],
        [cx + ox - w(0.18), cy + oy - h(0.32)], [cx + ox + w(0.04), cy + oy - h(0.36)],
        [cx + ox + w(0.24), cy + oy - h(0.28)], [cx + ox + w(0.34), cy + oy - h(0.12)],
        [cx + ox + w(0.35), cy + oy + h(0.03)], [cx + ox + w(0.2), cy + oy - h(0.03)],
        [cx + ox + w(0.05), cy + oy + h(0.02)], [cx + ox - w(0.1), cy + oy - h(0.03)],
        [cx + ox - w(0.24), cy + oy + h(0.02)]], bell),
      d.blob(`${name} bell shade`, [[cx + ox + w(0.08), cy + oy - h(0.35)], [cx + ox + w(0.24), cy + oy - h(0.28)],
        [cx + ox + w(0.34), cy + oy - h(0.12)], [cx + ox + w(0.35), cy + oy + h(0.03)],
        [cx + ox + w(0.16), cy + oy - h(0.04)]], mix(bell, '#1c3d5c', 0.32)),
      d.blob(`${name} bell light`, [[cx + ox - w(0.3), cy + oy - h(0.14)], [cx + ox - w(0.16), cy + oy - h(0.3)],
        [cx + ox - w(0.02), cy + oy - h(0.32)], [cx + ox - w(0.14), cy + oy - h(0.12)]],
        mix(bell, '#ffffff', 0.45)),
      ...[[-0.13, -0.17], [0.1, -0.19]].map(([o, oyy], i) =>
        d.ellipse(`${name} inner organ ${i}`, cx + ox + w(o), cy + oy + h(oyy),
          0.04 * s * sc, 0.03 * s * sc, mix(bell, '#c44d7d', 0.4))),
      ...[-0.24, -0.12, 0, 0.12, 0.24].map((o, i) =>
        d.line(`${name} radial canal ${i}`,
          [[cx + ox, cy + oy - h(0.3)], [cx + ox + w(o), cy + oy - h(0.02)]],
          mix(bell, '#ffffff', 0.4), 0.005 * s * sc)),
    ];
  };
  const glowingCreatures = (): VectorPath[] => [
    ...jellyfishArt(u(0.3), v(-0.2), 0.52, 'Focus distant jellyfish', mix('#7db8cc', pal.bg, 0.35)),
    ...jellyfishArt(u(-0.16), v(-0.02), 1, 'Focus glowing jellyfish', '#96788f'),
    d.poly('Focus glow fish tail', [[cx + u(0.2), cy + v(0.24)], [cx + u(0.08), cy + v(0.14)],
      [cx + u(0.12), cy + v(0.24)], [cx + u(0.08), cy + v(0.34)]], '#2a9d8f'),
    d.blob('Focus glow fish body', [[cx + u(0.18), cy + v(0.24)], [cx + u(0.3), cy + v(0.14)],
      [cx + u(0.46), cy + v(0.16)], [cx + u(0.55), cy + v(0.24)], [cx + u(0.46), cy + v(0.33)],
      [cx + u(0.3), cy + v(0.34)]], '#35b8a8'),
    d.blob('Focus glow fish belly shade', [[cx + u(0.24), cy + v(0.3)], [cx + u(0.46), cy + v(0.33)],
      [cx + u(0.3), cy + v(0.34)]], '#1f7d72'),
    d.poly('Focus glow fish dorsal fin', [[cx + u(0.3), cy + v(0.16)], [cx + u(0.38), cy + v(0.06)],
      [cx + u(0.44), cy + v(0.17)]], '#2a9d8f'),
    d.poly('Focus glow fish pectoral fin', [[cx + u(0.36), cy + v(0.27)], [cx + u(0.31), cy + v(0.35)],
      [cx + u(0.42), cy + v(0.32)]], '#2a9d8f'),
    ...[0.26,0.31,0.36,0.41,0.46].map((o, i) =>
      d.ellipse(`Focus glow fish light spot ${i}`, cx + u(o), cy + v(0.285), 0.013 * s, 0.013 * s, '#ffe9a8')),
    d.line('Focus glow fish gill curve', [[cx + u(0.44), cy + v(0.18)], [cx + u(0.41), cy + v(0.24)],
      [cx + u(0.44), cy + v(0.31)]], '#1f7d72', 0.01 * s),
    d.ellipse('Focus glow fish eye', cx + u(0.49), cy + v(0.21), 0.02 * s, 0.02 * s, '#14202e'),
  ];
  switch (kind) {
    case 'glowing-creatures': return glowingCreatures();
    case 'everest-underwater': return [
      // A real mountain under a real surface: jagged multi-facet rock
      // massif (light face, shade face, central ridge), snow cap with
      // gullies, rock strata, scree apron on a sediment seabed. The
      // peak stops well below the surface band — that gap IS the claim.
      d.poly('Focus Everest far shoulder left', [[cx - u(0.58), cy + v(0.44)], [cx - u(0.4), cy + v(0.08)],
        [cx - u(0.3), cy + v(0.2)], [cx - u(0.18), cy + v(0.44)]], '#5d84a6'),
      d.poly('Focus Everest far shoulder right', [[cx + u(0.58), cy + v(0.44)], [cx + u(0.42), cy + v(0.12)],
        [cx + u(0.3), cy + v(0.24)], [cx + u(0.16), cy + v(0.44)]], '#4d7294'),
      d.poly('Focus Everest light face', [[cx - u(0.46), cy + v(0.44)], [cx - u(0.34), cy + v(0.18)],
        [cx - u(0.27), cy + v(0.24)], [cx - u(0.16), cy - v(0.04)], [cx - u(0.1), cy + v(0.05)],
        [cx - u(0.03), cy - v(0.2)], [cx + u(0.02), cy - v(0.34)], [cx + u(0.02), cy + v(0.44)]], '#8fb4cc'),
      d.poly('Focus Everest shade face', [[cx + u(0.02), cy - v(0.34)], [cx + u(0.1), cy - v(0.14)],
        [cx + u(0.15), cy - v(0.04)], [cx + u(0.24), cy + v(0.14)], [cx + u(0.3), cy + v(0.1)],
        [cx + u(0.42), cy + v(0.34)], [cx + u(0.46), cy + v(0.44)], [cx + u(0.02), cy + v(0.44)]], '#5d84a6'),
      d.poly('Focus Everest central ridge facet', [[cx + u(0.02), cy - v(0.34)], [cx + u(0.1), cy - v(0.14)],
        [cx + u(0.06), cy + v(0.12)], [cx + u(0.02), cy + v(0.44)]], '#46657f'),
      d.poly('Focus Everest snow cap', [[cx - u(0.09), cy - v(0.18)], [cx - u(0.04), cy - v(0.26)],
        [cx + u(0.02), cy - v(0.34)], [cx + u(0.07), cy - v(0.2)], [cx + u(0.1), cy - v(0.14)],
        [cx + u(0.05), cy - v(0.18)], [cx + u(0.02), cy - v(0.12)], [cx - u(0.02), cy - v(0.2)],
        [cx - u(0.05), cy - v(0.13)]], '#f4f9fc'),
      d.poly('Focus Everest snow gully left', [[cx - u(0.1), cy - v(0.06)], [cx - u(0.04), cy - v(0.14)],
        [cx - u(0.02), cy + v(0.08)], [cx - u(0.07), cy + v(0.16)]], '#e8f2f8'),
      d.poly('Focus Everest snow gully right', [[cx + u(0.12), cy - v(0.04)], [cx + u(0.07), cy - v(0.12)],
        [cx + u(0.08), cy + v(0.1)], [cx + u(0.14), cy + v(0.16)]], '#d8e8f2'),
      ...[[-0.3, 0.16], [-0.18, 0.28], [0.12, 0.2], [0.2, 0.32]].map(([o, oy], i) =>
        d.line(`Focus Everest rock strata ${i}`,
          [[cx + u(o), cy + v(oy)], [cx + u(o + 0.09), cy + v(oy - 0.025)],
           [cx + u(o + 0.17), cy + v(oy + 0.01)]],
          '#6e94b0', 0.009 * s)),
      d.poly('Focus Everest scree apron', [[cx - u(0.52), cy + v(0.44)], [cx - u(0.3), cy + v(0.34)],
        [cx, cy + v(0.38)], [cx + u(0.32), cy + v(0.34)], [cx + u(0.54), cy + v(0.44)]], '#7d9db4'),
      d.poly('Focus Everest seabed sediment', [[cx - u(0.62), cy + v(0.52)], [cx - u(0.34), cy + v(0.43)],
        [cx + u(0.08), cy + v(0.47)], [cx + u(0.44), cy + v(0.43)], [cx + u(0.62), cy + v(0.52)],
        [cx + u(0.62), cy + v(0.58)], [cx - u(0.62), cy + v(0.58)]], '#b8a27a'),
      ...[[-0.44, 0.47, 0.05], [0.38, 0.48, 0.065], [0.5, 0.45, 0.04]].map(([o, oy, r], i) =>
        d.poly(`Focus Everest seabed rock ${i}`,
          [[cx + u(o - r), cy + v(oy + r * 0.5)], [cx + u(o), cy + v(oy - r * 0.6)],
           [cx + u(o + r), cy + v(oy + r * 0.5)]], '#8a7a5c')),
      // Small distant fish give the water scale; surface band above.
      ...[[-0.42, -0.24], [-0.32, -0.18], [0.36, -0.26]].flatMap(([o, oy], i) => [
        d.poly(`Focus Everest distant fish tail ${i}`,
          [[cx + u(o), cy + v(oy)], [cx + u(o - 0.05), cy + v(oy - 0.035)],
           [cx + u(o - 0.05), cy + v(oy + 0.035)]], '#d8b45c'),
        d.blob(`Focus Everest distant fish ${i}`,
          [[cx + u(o), cy + v(oy)], [cx + u(o + 0.05), cy + v(oy - 0.03)],
           [cx + u(o + 0.1), cy + v(oy)], [cx + u(o + 0.05), cy + v(oy + 0.03)]], '#e8c46a'),
      ])];
    case 'sunlight-gone': return [
      // No sun, no shafts: the last faint blue disc far above dies,
      // darkness closes in. Muted test: light is gone.
      ...fade([d.ellipse('Focus sunlight gone last light disc', cx, cy - v(0.52), 0.16 * s, 0.05 * s, '#7fb8cc')], 0.35),
      ...fade([d.poly('Focus sunlight gone dying ray', [[cx - u(0.1), cy - v(0.5)], [cx + u(0.1), cy - v(0.5)], [cx + u(0.03), cy - v(0.18)], [cx - u(0.03), cy - v(0.18)]], '#7fb8cc')], 0.12),
      d.poly('Focus sunlight gone darkness left', [[cx - u(0.62), cy - v(0.55)], [cx - u(0.12), cy - v(0.3)], [cx - u(0.2), cy + v(0.55)], [cx - u(0.62), cy + v(0.55)]], mix(pal.bg, '#000000', 0.55)),
      d.poly('Focus sunlight gone darkness right', [[cx + u(0.62), cy - v(0.55)], [cx + u(0.12), cy - v(0.3)], [cx + u(0.2), cy + v(0.55)], [cx + u(0.62), cy + v(0.55)]], mix(pal.bg, '#000000', 0.55)),
      ...[[-0.3, 0.1], [0.28, 0.22], [-0.12, 0.34], [0.4, -0.05]].map(([o, oy], i) =>
        fade([d.ellipse(`Focus sunlight gone dark mote ${i}`, cx + u(o), cy + v(oy), 0.012 * s, 0.012 * s, '#c8d4dc')], 0.3)).flat()];
    case 'bleed-green': return [
      // A hand in blue-green water, droplets leaving the cut reading
      // green because red light is gone — not red blood.
      d.blob('Focus bleed green hand palm', [[cx - u(0.3), cy + v(0.18)], [cx - u(0.28), cy - v(0.05)], [cx - u(0.08), cy - v(0.14)], [cx + u(0.12), cy - v(0.1)], [cx + u(0.16), cy + v(0.1)], [cx + u(0.02), cy + v(0.24)], [cx - u(0.18), cy + v(0.26)]], '#c98a64'),
      ...[[-0.22, -0.3], [-0.08, -0.36], [0.06, -0.34], [0.18, -0.26]].map(([o, oy], i) =>
        d.line(`Focus bleed green finger ${i}`, [[cx + u(o * 0.7), cy - v(0.1)], [cx + u(o), cy + v(oy)]], '#c98a64', 0.055 * s)),
      d.line('Focus bleed green cut', [[cx - u(0.12), cy + v(0.02)], [cx + u(0.08), cy - v(0.04)]], '#2e7d5b', 0.02 * s),
      ...[[0.16, 0.08, 0.035], [0.26, 0.2, 0.028], [0.34, 0.34, 0.022], [0.08, 0.24, 0.02]].map(([o, oy, r], i) =>
        d.ellipse(`Focus bleed green droplet ${i}`, cx + u(o), cy + v(oy), r * s, r * 1.3 * s, '#3fae7a')),
      ...fade([d.ellipse('Focus bleed green water tint', cx + u(0.3), cy + v(0.28), 0.22 * s, 0.12 * s, '#3fae7a')], 0.18)];
    case 'red-light-loss': {
      // Staged so it reads muted: sun + surface at top, coloured light
      // shafts entering the water — red dies shallow, orange deeper,
      // green/blue reach down. The same red fish near the surface is
      // bright red; deeper it turns dull grey-blue because the red
      // light that would show its colour is gone. No arrows, no drop.
      const fishAt = (ox: number, oy: number, sc: number, color: string, name: string): VectorPath[] => [
        d.poly(`${name} tail`, [[cx + u(ox - 0.1 * sc), cy + v(oy)],
          [cx + u(ox - 0.19 * sc), cy + v(oy - 0.07 * sc)],
          [cx + u(ox - 0.16 * sc), cy + v(oy)],
          [cx + u(ox - 0.19 * sc), cy + v(oy + 0.07 * sc)]], mix(color, '#000000', 0.18)),
        d.blob(`${name} body`, [[cx + u(ox - 0.11 * sc), cy + v(oy)],
          [cx + u(ox - 0.02 * sc), cy + v(oy - 0.075 * sc)],
          [cx + u(ox + 0.1 * sc), cy + v(oy - 0.05 * sc)],
          [cx + u(ox + 0.17 * sc), cy + v(oy)],
          [cx + u(ox + 0.1 * sc), cy + v(oy + 0.055 * sc)],
          [cx + u(ox - 0.02 * sc), cy + v(oy + 0.075 * sc)]], color),
        d.poly(`${name} dorsal fin`, [[cx + u(ox - 0.02 * sc), cy + v(oy - 0.06 * sc)],
          [cx + u(ox + 0.04 * sc), cy + v(oy - 0.13 * sc)],
          [cx + u(ox + 0.08 * sc), cy + v(oy - 0.05 * sc)]], mix(color, '#000000', 0.25)),
        d.ellipse(`${name} eye`, cx + u(ox + 0.11 * sc), cy + v(oy - 0.02 * sc),
          0.016 * s * sc, 0.016 * s * sc, '#14202e'),
      ];
      const shaft = (x0: number, depth: number, color: string, name: string, op: number) =>
        fade([d.poly(name, [[cx + u(x0), cy - v(0.34)], [cx + u(x0 + 0.11), cy - v(0.34)],
          [cx + u(x0 + 0.2), cy + v(depth)], [cx + u(x0 + 0.02), cy + v(depth)]], color)], op);
      return [
        d.ellipse('Focus red light sun glow disc', cx - u(0.34), cy - v(0.44), 0.13 * s, 0.13 * s, '#ffe9a8'),
        d.ellipse('Focus red light sun disc', cx - u(0.34), cy - v(0.44), 0.085 * s, 0.085 * s, '#ffd23f'),
        ...shaft(-0.42, -0.02, '#e84d3d', 'Focus red light shaft shallow', 0.38),
        ...shaft(-0.28, 0.14, '#f08a3d', 'Focus orange light shaft', 0.42),
        ...shaft(-0.14, 0.3, '#e8d44d', 'Focus yellow light shaft', 0.34),
        ...shaft(0.0, 0.44, '#4db87d', 'Focus green light shaft deep', 0.34),
        ...shaft(0.14, 0.5, '#3d8cc4', 'Focus blue light shaft deepest', 0.3),
        // Fading red remnants where the red shaft dies.
        ...[[-0.3, 0.04], [-0.24, 0.1], [-0.33, 0.14]].map(([o, oy], i) =>
          fade([d.ellipse(`Focus red light fading remnant ${i}`, cx + u(o), cy + v(oy),
            0.03 * s, 0.018 * s, '#e84d3d')], 0.28 - i * 0.07)).flat(),
        ...fishAt(-0.3, -0.2, 0.95, '#e84d3d', 'Focus red fish in sunlight'),
        ...fishAt(0.02, 0.16, 1.05, '#8a7d84', 'Focus same fish colour lost'),
        ...fishAt(0.34, 0.38, 0.9, '#3d5a74', 'Focus deep fish in blue dark'),
        d.blob('Focus red light seabed rise', [[cx - u(0.58), cy + v(0.56)], [cx - u(0.2), cy + v(0.48)],
          [cx + u(0.25), cy + v(0.52)], [cx + u(0.58), cy + v(0.48)], [cx + u(0.58), cy + v(0.58)],
          [cx - u(0.58), cy + v(0.58)]], mix(pal.bg, '#000000', 0.35)),
      ];
    }
    case 'diver-depth': return drawSubject(d,'diver',cx,cy,s*1.25,pal).map(p=>({...p,name:p.name.replace('Subject','Focus')}));
    case 'bioluminescence': return glowingCreatures();
    case 'titanic-wreck': {
      // A great liner at rest in the dark, not a toy: long dark hull
      // with rust-red bottom, tiered white superstructure with window
      // rows, four buff funnels with black caps, masts, bow and stern,
      // hull break, rust streaks, sediment and a debris field.
      const hullY = (o: number) => 0.1 - (o + 0.52) * 0.1; // gentle bow-up tilt
      const windows = (yOff: number, n: number, x0: number, x1: number, name: string, color: string) =>
        Array.from({ length: n }, (_, i) => {
          const o = x0 + (i / Math.max(1, n - 1)) * (x1 - x0);
          return d.ellipse(`${name} ${i}`, cx + u(o), cy + v(hullY(o) + yOff),
            0.013 * s, 0.016 * s, color);
        });
      return [
        d.poly('Focus Titanic sediment mound', [[cx - u(0.64), cy + v(0.54)], [cx - u(0.36), cy + v(0.42)],
          [cx + u(0.05), cy + v(0.47)], [cx + u(0.42), cy + v(0.42)], [cx + u(0.64), cy + v(0.52)],
          [cx + u(0.64), cy + v(0.6)], [cx - u(0.64), cy + v(0.6)]], '#8a7a5c'),
        // Debris field: fallen plates, a boiler, scattered wreckage.
        d.poly('Focus Titanic debris plate left', [[cx - u(0.56), cy + v(0.44)], [cx - u(0.44), cy + v(0.4)],
          [cx - u(0.4), cy + v(0.47)], [cx - u(0.52), cy + v(0.5)]], '#5c4a3a'),
        d.ellipse('Focus Titanic debris boiler', cx + u(0.5), cy + v(0.44), 0.055 * s, 0.045 * s, '#6e5640'),
        d.ellipse('Focus Titanic debris boiler mouth', cx + u(0.53), cy + v(0.44), 0.03 * s, 0.028 * s, '#2e241a'),
        ...[[-0.3, 0.5], [0.18, 0.52], [0.34, 0.49]].map(([o, oy], i) =>
          d.poly(`Focus Titanic debris fragment ${i}`,
            [[cx + u(o - 0.04), cy + v(oy)], [cx + u(o), cy + v(oy - 0.035)],
             [cx + u(o + 0.045), cy + v(oy)]], '#7d6a4e')),
        // Hull: black topsides, rust-red bottom, raked bow to the right.
        d.poly('Focus Titanic hull', [[cx - u(0.52), cy + v(hullY(-0.52))],
          [cx + u(0.38), cy + v(hullY(0.38))], [cx + u(0.56), cy + v(hullY(0.38) + 0.1)],
          [cx + u(0.44), cy + v(0.3)], [cx - u(0.34), cy + v(0.38)],
          [cx - u(0.5), cy + v(0.3)]], '#2e3440'),
        d.poly('Focus Titanic hull rust bottom', [[cx - u(0.5), cy + v(0.28)],
          [cx + u(0.46), cy + v(0.2)], [cx + u(0.44), cy + v(0.3)],
          [cx - u(0.34), cy + v(0.38)], [cx - u(0.5), cy + v(0.3)]], '#8a4a34'),
        d.line('Focus Titanic hull sheer line',
          [[cx - u(0.52), cy + v(hullY(-0.52) + 0.015)], [cx + u(0.4), cy + v(hullY(0.4) + 0.015)]],
          '#c8b18a', 0.012 * s),
        ...windows(0.07, 13, -0.46, 0.36, 'Focus Titanic porthole row', '#e8d8a8'),
        ...windows(0.15, 11, -0.42, 0.32, 'Focus Titanic lower porthole', '#b8a888'),
        // Superstructure tiers with window rows.
        d.poly('Focus Titanic superstructure tier one', [[cx - u(0.44), cy + v(hullY(-0.44))],
          [cx - u(0.42), cy + v(hullY(-0.42) - 0.09)], [cx + u(0.34), cy + v(hullY(0.34) - 0.09)],
          [cx + u(0.36), cy + v(hullY(0.36))]], '#d8d4c8'),
        d.poly('Focus Titanic superstructure tier two', [[cx - u(0.38), cy + v(hullY(-0.38) - 0.09)],
          [cx - u(0.36), cy + v(hullY(-0.36) - 0.16)], [cx + u(0.28), cy + v(hullY(0.28) - 0.16)],
          [cx + u(0.3), cy + v(hullY(0.3) - 0.09)]], '#e6e2d6'),
        ...windows(-0.045, 12, -0.4, 0.32, 'Focus Titanic deck window', '#3d5a74'),
        ...windows(-0.125, 10, -0.34, 0.26, 'Focus Titanic upper window', '#3d5a74'),
        // Bridge front + masts fore and aft.
        d.poly('Focus Titanic bridge', [[cx + u(0.28), cy + v(hullY(0.28) - 0.16)],
          [cx + u(0.3), cy + v(hullY(0.3) - 0.22)], [cx + u(0.4), cy + v(hullY(0.4) - 0.2)],
          [cx + u(0.38), cy + v(hullY(0.38) - 0.1)]], '#efece2'),
        d.line('Focus Titanic foremast', [[cx + u(0.44), cy + v(hullY(0.44))],
          [cx + u(0.47), cy + v(hullY(0.44) - 0.34)]], '#8a7a5c', 0.012 * s),
        d.line('Focus Titanic aft mast', [[cx - u(0.47), cy + v(hullY(-0.47))],
          [cx - u(0.5), cy + v(hullY(-0.47) - 0.3)]], '#8a7a5c', 0.012 * s),
        // Four funnels, buff with black caps, raked aft.
        ...[-0.3, -0.13, 0.04, 0.21].flatMap((o, i) => {
          const base = hullY(o) - 0.16;
          return [
            d.poly(`Focus Titanic funnel ${i}`, [[cx + u(o), cy + v(base)],
              [cx + u(o - 0.025), cy + v(base - 0.24)], [cx + u(o + 0.065), cy + v(base - 0.24)],
              [cx + u(o + 0.09), cy + v(base)]], '#c98d4d'),
            d.poly(`Focus Titanic funnel shade ${i}`, [[cx + u(o + 0.045), cy + v(base - 0.24)],
              [cx + u(o + 0.065), cy + v(base - 0.24)], [cx + u(o + 0.09), cy + v(base)],
              [cx + u(o + 0.06), cy + v(base)]], '#a86f36'),
            d.poly(`Focus Titanic funnel cap ${i}`, [[cx + u(o - 0.025), cy + v(base - 0.24)],
              [cx + u(o + 0.065), cy + v(base - 0.24)], [cx + u(o + 0.06), cy + v(base - 0.17)],
              [cx + u(o - 0.018), cy + v(base - 0.17)]], '#1c2129'),
          ];
        }),
        // Hull break + rust streaks: wreck, not a model ship.
        d.line('Focus Titanic hull break', [[cx + u(0.3), cy + v(hullY(0.3) - 0.02)],
          [cx + u(0.26), cy + v(0.14)], [cx + u(0.31), cy + v(0.27)]], '#4a3428', 0.01 * s),
        ...[-0.36, -0.18, 0.02, 0.18].map((o, i) =>
          fade([d.line(`Focus Titanic rust streak ${i}`,
            [[cx + u(o), cy + v(hullY(o) + 0.03)], [cx + u(o - 0.015), cy + v(hullY(o) + 0.2)]],
            '#a85c3a', 0.014 * s)], 0.55)).flat(),
        // Sediment drifted against the hull.
        d.poly('Focus Titanic sediment drift', [[cx - u(0.5), cy + v(0.42)], [cx - u(0.2), cy + v(0.34)],
          [cx + u(0.2), cy + v(0.37)], [cx + u(0.48), cy + v(0.42)], [cx + u(0.2), cy + v(0.47)],
          [cx - u(0.25), cy + v(0.47)]], '#b8a27a'),
      ];
    }
    case 'abyss-pressure': return [
      // Crushed soda can, readable: crumpled aluminium body with top
      // rim and label bands, pressure arrows pressing in from all
      // sides, ice crystals for near-freezing water.
      ...[[-0.46,0,1,0],[0.46,0,-1,0],[0,-0.46,0,1],[0,0.46,0,-1]].map(([o,oy,dx,dy],i)=>
        d.poly(`Focus abyss pressure arrow ${i}`,[
          [cx+u(o-dy*0.05),cy+v(oy-dx*0.05)],[cx+u(o+dx*0.16-dy*0.05),cy+v(oy+dy*0.16-dx*0.05)],
          [cx+u(o+dx*0.16-dy*0.11),cy+v(oy+dy*0.16-dx*0.11)],[cx+u(o+dx*0.3),cy+v(oy+dy*0.3)],
          [cx+u(o+dx*0.16+dy*0.11),cy+v(oy+dy*0.16+dx*0.11)],[cx+u(o+dx*0.16+dy*0.05),cy+v(oy+dy*0.16+dx*0.05)],
          [cx+u(o+dy*0.05),cy+v(oy+dx*0.05)]],'#ffd23f')),
      d.poly('Focus crushed soda can',[[cx-u(0.14),cy-v(0.3)],[cx+u(0.16),cy-v(0.26)],[cx+u(0.06),cy-v(0.1)],[cx+u(0.17),cy+v(0.04)],[cx+u(0.07),cy+v(0.17)],[cx+u(0.14),cy+v(0.3)],[cx-u(0.12),cy+v(0.3)],[cx-u(0.06),cy+v(0.13)],[cx-u(0.17),cy+v(0.0)],[cx-u(0.07),cy-v(0.14)]],'#d84f35'),
      d.ellipse('Focus crushed can top rim',cx+u(0.01),cy-v(0.28),0.15*s,0.035*s,'#cfd6da'),
      d.line('Focus crushed can white stripe',[[cx-u(0.1),cy-v(0.12)],[cx+u(0.1),cy-v(0.07)]],'#ffffff',0.045*s),
      d.line('Focus crushed can label stripe',[[cx-u(0.08),cy+v(0.14)],[cx+u(0.09),cy+v(0.18)]],'#ffffff',0.035*s),
      d.line('Focus crushed can crease',[[cx-u(0.05),cy-v(0.2)],[cx+u(0.04),cy],[cx-u(0.03),cy+v(0.22)]],'#8c2f1f',0.014*s),
      ...[[-0.36,-0.34],[0.38,-0.3],[-0.4,0.36],[0.36,0.38]].flatMap(([o,oy],i)=>[
        d.line(`Focus abyss ice crystal ${i}`,[[cx+u(o-0.05),cy+v(oy)],[cx+u(o+0.05),cy+v(oy)]],'#bfe8f5',0.012*s),
        d.line(`Focus abyss ice crystal cross ${i}`,[[cx+u(o),cy+v(oy-0.05)],[cx+u(o),cy+v(oy+0.05)]],'#bfe8f5',0.012*s)])];
    case 'snailfish': return [
      d.poly('Focus snailfish tail fin', [[cx - u(0.18), cy - v(0.02)], [cx - u(0.48), cy - v(0.13)],
        [cx - u(0.52), cy], [cx - u(0.48), cy + v(0.13)], [cx - u(0.18), cy + v(0.05)]],
        mix('#e8c8ce', pal.bg, 0.35)),
      d.blob('Focus snailfish pale body', [[cx - u(0.24), cy - v(0.03)], [cx - u(0.08), cy - v(0.15)],
        [cx + u(0.16), cy - v(0.16)], [cx + u(0.32), cy - v(0.06)], [cx + u(0.34), cy + v(0.05)],
        [cx + u(0.18), cy + v(0.15)], [cx - u(0.06), cy + v(0.14)], [cx - u(0.22), cy + v(0.06)]],
        mix('#f2d8dc', pal.bg, 0.18)),
      d.blob('Focus snailfish belly shade', [[cx - u(0.06), cy + v(0.14)], [cx + u(0.18), cy + v(0.15)],
        [cx + u(0.3), cy + v(0.08)], [cx + u(0.1), cy + v(0.06)]], mix('#d8a8b2', pal.bg, 0.3)),
      d.ellipse('Focus snailfish inner organ', cx + u(0.02), cy + v(0.03), 0.09 * s, 0.065 * s,
        mix('#c47d8c', pal.bg, 0.3)),
      d.line('Focus snailfish gill curve', [[cx + u(0.17), cy - v(0.1)], [cx + u(0.13), cy],
        [cx + u(0.17), cy + v(0.1)]], mix('#b88a94', pal.bg, 0.25), 0.011 * s),
      d.blob('Focus snailfish pectoral fin', [[cx + u(0.08), cy + v(0.09)], [cx + u(0.2), cy + v(0.24)],
        [cx + u(0.26), cy + v(0.1)], [cx + u(0.16), cy + v(0.05)]], mix('#e8c8ce', pal.bg, 0.3)),
      d.blob('Focus snailfish dorsal fin', [[cx - u(0.12), cy - v(0.12)], [cx + u(0.02), cy - v(0.22)],
        [cx + u(0.12), cy - v(0.13)]], mix('#e8c8ce', pal.bg, 0.35)),
      d.ellipse('Focus snailfish eye', cx + u(0.24), cy - v(0.04), 0.024 * s, 0.024 * s, '#1c2c3d'),
      d.ellipse('Focus snailfish eye light', cx + u(0.248), cy - v(0.048), 0.008 * s, 0.008 * s, '#ffffff'),
      d.line('Focus snailfish mouth', [[cx + u(0.27), cy + v(0.05)], [cx + u(0.33), cy + v(0.04)]],
        mix('#b88a94', pal.bg, 0.2), 0.009 * s),
      ...[[-0.34, -0.26], [-0.05, -0.3], [0.28, -0.24], [0.42, 0.14]].map(([o, oy], i) =>
        fade([d.ellipse(`Focus snailfish water mote ${i}`, cx + u(o), cy + v(oy),
          0.01 * s, 0.01 * s, pal.glow)], 0.45)).flat()];
    case 'challenger-deep': return [
      // Two rock trench walls with strata, V opening between them, and a
      // yellow submersible with its light on at the very bottom.
      d.poly('Focus Challenger Deep trench wall left', [[cx - u(0.46), cy - v(0.44)], [cx - u(0.22), cy - v(0.44)], [cx - u(0.14), cy + v(0.28)], [cx - u(0.2), cy + v(0.44)], [cx - u(0.56), cy + v(0.44)]], '#5d4a38'),
      d.poly('Focus Challenger Deep trench wall right', [[cx + u(0.46), cy - v(0.44)], [cx + u(0.22), cy - v(0.44)], [cx + u(0.14), cy + v(0.28)], [cx + u(0.2), cy + v(0.44)], [cx + u(0.56), cy + v(0.44)]], '#5d4a38'),
      d.poly('Focus Challenger Deep wall facet left', [[cx - u(0.46), cy - v(0.44)], [cx - u(0.34), cy - v(0.44)], [cx - u(0.25), cy + v(0.08)], [cx - u(0.3), cy + v(0.44)], [cx - u(0.56), cy + v(0.44)]], '#7a6248'),
      d.poly('Focus Challenger Deep wall facet right', [[cx + u(0.46), cy - v(0.44)], [cx + u(0.34), cy - v(0.44)], [cx + u(0.25), cy + v(0.08)], [cx + u(0.3), cy + v(0.44)], [cx + u(0.56), cy + v(0.44)]], '#7a6248'),
      ...[-0.2, 0.02, 0.24].flatMap((oy, i) => [
        d.line(`Focus Challenger Deep strata left ${i}`, [[cx - u(0.5), cy + v(oy)], [cx - u(0.21 - oy * 0.1), cy + v(oy + 0.03)]], '#fff3d8', 0.02 * s),
        d.line(`Focus Challenger Deep strata right ${i}`, [[cx + u(0.5), cy + v(oy)], [cx + u(0.21 - oy * 0.1), cy + v(oy + 0.03)]], '#fff3d8', 0.02 * s)]),
      d.ellipse('Focus Challenger Deep floor mound', cx, cy + v(0.41), 0.3 * s, 0.08 * s, '#e8c88a'),
      d.poly('Focus Challenger Deep submersible light beam', [[cx + u(0.13), cy + v(0.2)], [cx + u(0.36), cy + v(0.43)], [cx + u(0.04), cy + v(0.45)]], '#fff3b0'),
      d.poly('Focus Challenger Deep submersible fin', [[cx - u(0.16), cy + v(0.2)], [cx - u(0.27), cy + v(0.09)], [cx - u(0.24), cy + v(0.2)], [cx - u(0.27), cy + v(0.31)]], '#ff8c42'),
      d.ellipse('Focus Challenger Deep submersible hull', cx, cy + v(0.2), 0.18 * s, 0.105 * s, '#ffd23f'),
      d.blob('Focus Challenger Deep submersible tower', [[cx - u(0.07), cy + v(0.13)], [cx - u(0.05), cy + v(0.05)], [cx + u(0.08), cy + v(0.05)], [cx + u(0.1), cy + v(0.13)]], '#ffffff'),
      ...[-0.09, 0, 0.09].map((o, i) => d.ellipse(`Focus Challenger Deep submersible porthole ${i}`, cx + u(o), cy + v(0.19), 0.032 * s, 0.032 * s, '#35d0e6')),
      d.line('Focus Challenger Deep submersible skid', [[cx - u(0.12), cy + v(0.35)], [cx + u(0.13), cy + v(0.35)]], '#ffffff', 0.018 * s)];
    case 'jumbo-weight': return [
      // One recognisable jumbo jet (fuselage, swept wing, tail fin,
      // engine, cabin portholes) pressing down with three fat arrows
      // onto a small submersible below.
      ...[-0.32, 0, 0.32].map((o, i) => d.poly(`Focus jumbo weight streak ${i}`,
        [[cx + u(o - 0.035), cy + v(0.16)], [cx + u(o + 0.035), cy + v(0.16)], [cx + u(o + 0.035), cy + v(0.28)],
         [cx + u(o + 0.09), cy + v(0.28)], [cx + u(o), cy + v(0.38)], [cx + u(o - 0.09), cy + v(0.28)], [cx + u(o - 0.035), cy + v(0.28)]], '#ffd23f')),
      d.ellipse('Focus jumbo weight submersible hull', cx, cy + v(0.46), 0.17 * s, 0.075 * s, '#ffd23f'),
      ...[-0.08, 0, 0.08].map((o, i) => d.ellipse(`Focus jumbo weight submersible porthole ${i}`, cx + u(o), cy + v(0.45), 0.026 * s, 0.026 * s, '#35d0e6')),
      d.poly('Focus jumbo jet tail fin', [[cx - u(0.44), cy - v(0.2)], [cx - u(0.54), cy - v(0.44)], [cx - u(0.38), cy - v(0.42)], [cx - u(0.28), cy - v(0.24)]], '#ff8c42'),
      d.poly('Focus jumbo jet tailplane', [[cx - u(0.46), cy - v(0.1)], [cx - u(0.56), cy], [cx - u(0.4), cy], [cx - u(0.34), cy - v(0.08)]], '#ffb454'),
      d.blob('Focus jumbo jet fuselage', [[cx - u(0.48), cy - v(0.18)], [cx - u(0.34), cy - v(0.3)], [cx + u(0.2), cy - v(0.32)],
        [cx + u(0.44), cy - v(0.26)], [cx + u(0.55), cy - v(0.18)], [cx + u(0.42), cy - v(0.1)], [cx - u(0.2), cy - v(0.08)], [cx - u(0.44), cy - v(0.1)]], '#ffffff'),
      d.line('Focus jumbo jet stripe', [[cx - u(0.46), cy - v(0.14)], [cx + u(0.48), cy - v(0.16)]], '#ff8c42', 0.035 * s),
      d.poly('Focus jumbo jet wing', [[cx + u(0.02), cy - v(0.1)], [cx - u(0.15), cy + v(0.13)], [cx + u(0.02), cy + v(0.15)], [cx + u(0.21), cy - v(0.09)]], '#ff8c42'),
      d.ellipse('Focus jumbo jet engine', cx - u(0.03), cy + v(0.07), 0.09 * s, 0.045 * s, '#35d0e6'),
      d.ellipse('Focus jumbo jet engine intake', cx + u(0.04), cy + v(0.07), 0.032 * s, 0.04 * s, '#ffffff'),
      ...[-0.32, -0.2, -0.08, 0.04, 0.16, 0.28].map((o, i) =>
        d.ellipse(`Focus jumbo jet cabin porthole ${i}`, cx + u(o), cy - v(0.23), 0.024 * s, 0.024 * s, '#35d0e6')),
      d.ellipse('Focus jumbo jet cockpit porthole', cx + u(0.43), cy - v(0.22), 0.042 * s, 0.028 * s, '#35d0e6')];
    case 'mars-map': return [
      // Left: Mars in clear light — banded, cratered, polar cap,
      // terminator shading: a world we can see. Right: our own ocean
      // floor in near-dark — sediment, rocks, a fish passing — the
      // place we cannot see. Light vs dark states the comparison.
      d.ellipse('Focus Mars atmosphere glow disc', cx - u(0.27), cy - v(0.03), 0.31 * s, 0.31 * s, '#8a4a3a'),
      d.ellipse('Focus Mars red planet', cx - u(0.27), cy - v(0.03), 0.285 * s, 0.285 * s, '#c45c3a'),
      d.blob('Focus Mars dark basalt plain', [[cx - u(0.52), cy + v(0.02)], [cx - u(0.36), cy - v(0.08)],
        [cx - u(0.14), cy - v(0.04)], [cx - u(0.04), cy + v(0.08)], [cx - u(0.2), cy + v(0.16)],
        [cx - u(0.44), cy + v(0.14)]], '#9e4630'),
      d.blob('Focus Mars bright dust region', [[cx - u(0.46), cy - v(0.2)], [cx - u(0.28), cy - v(0.28)],
        [cx - u(0.1), cy - v(0.18)], [cx - u(0.2), cy - v(0.1)], [cx - u(0.42), cy - v(0.12)]], '#d97d54'),
      d.blob('Focus Mars polar cap', [[cx - u(0.42), cy - v(0.24)], [cx - u(0.27), cy - v(0.315)],
        [cx - u(0.12), cy - v(0.24)], [cx - u(0.2), cy - v(0.19)], [cx - u(0.34), cy - v(0.2)]], '#f2ece2'),
      ...[[-0.4, -0.13, 0.05], [-0.15, 0.1, 0.065], [-0.33, 0.18, 0.04], [-0.2, -0.02, 0.032]].flatMap(([o, oy, r], i) => [
        d.ellipse(`Focus Mars crater rim ${i}`, cx + u(o), cy + v(oy), r * s, r * 0.82 * s, '#d97d54'),
        d.ellipse(`Focus Mars crater floor ${i}`, cx + u(o), cy + v(oy), r * 0.62 * s, r * 0.5 * s, '#8a3d28')]),
      d.blob('Focus Mars terminator shade', [[cx - u(0.06), cy - v(0.24)], [cx + u(0.015), cy - v(0.1)],
        [cx + u(0.015), cy + v(0.12)], [cx - u(0.08), cy + v(0.22)], [cx - u(0.13), cy + v(0.02)],
        [cx - u(0.12), cy - v(0.16)]], '#6e3020'),
      d.blob('Focus Mars limb light', [[cx - u(0.54), cy - v(0.12)], [cx - u(0.5), cy - v(0.22)],
        [cx - u(0.42), cy - v(0.1)], [cx - u(0.46), cy + v(0.04)]], '#e89a6e'),
      // Ocean floor: dark sediment plain, rock outcrops, one fish.
      d.blob('Focus ocean floor dark sediment', [[cx + u(0.06), cy + v(0.34)], [cx + u(0.14), cy + v(0.16)],
        [cx + u(0.34), cy + v(0.2)], [cx + u(0.52), cy + v(0.14)], [cx + u(0.56), cy + v(0.34)],
        [cx + u(0.3), cy + v(0.4)]], '#4a4234'),
      d.poly('Focus ocean floor rock outcrop', [[cx + u(0.1), cy + v(0.3)], [cx + u(0.16), cy + v(0.12)],
        [cx + u(0.24), cy + v(0.2)], [cx + u(0.26), cy + v(0.32)]], '#3a3428'),
      d.poly('Focus ocean floor rock outcrop two', [[cx + u(0.42), cy + v(0.32)], [cx + u(0.48), cy + v(0.16)],
        [cx + u(0.55), cy + v(0.24)], [cx + u(0.56), cy + v(0.34)]], '#443c2e'),
      ...[[0.2, 0.3], [0.36, 0.33], [0.47, 0.3]].map(([o, oy], i) =>
        d.line(`Focus ocean floor sediment ripple ${i}`,
          [[cx + u(o - 0.05), cy + v(oy)], [cx + u(o), cy + v(oy - 0.015)],
           [cx + u(o + 0.05), cy + v(oy)]], '#6e6046', 0.009 * s)),
      d.poly('Focus ocean floor fish tail', [[cx + u(0.24), cy - v(0.08)], [cx + u(0.16), cy - v(0.14)],
        [cx + u(0.18), cy - v(0.08)], [cx + u(0.16), cy - v(0.02)]], '#7d6a4e'),
      d.blob('Focus ocean floor fish', [[cx + u(0.23), cy - v(0.08)], [cx + u(0.32), cy - v(0.14)],
        [cx + u(0.44), cy - v(0.08)], [cx + u(0.32), cy - v(0.02)]], '#96835e'),
      d.ellipse('Focus ocean floor fish eye', cx + u(0.4), cy - v(0.09), 0.014 * s, 0.014 * s, '#1c1810'),
      // Faint motes in the dark water above the floor.
      ...[[0.16, -0.26], [0.3, -0.2], [0.44, -0.28], [0.52, -0.16], [0.24, -0.34]].map(([o, oy], i) =>
        fade([d.ellipse(`Focus ocean floor water mote ${i}`, cx + u(o), cy + v(oy),
          0.008 * s, 0.008 * s, '#c8d4dc')], 0.4)).flat()];
    case 'boat': return drawSubject(d,'boat',cx,cy,s*1.3,pal).map(p=>({...p,name:p.name.replace('Subject','Focus')}));
    case 'whale': return [...fishBody('Focus whale', 0.34, 0.13, '#2c5d7d', -1),
      d.poly('Focus whale fin', [[cx, cy + v(0.08)], [cx - u(0.08), cy + v(0.22)], [cx + u(0.08), cy + v(0.12)]], '#2c5d7d'),
      ...[0, 1, 2].map((i) => d.line(`Focus whale spray ${i}`, [[cx - u(0.2), cy - v(0.12)], [cx - u(0.24 + i * 0.05), cy - v(0.26)]], mix(pal.bg, '#ffffff', 0.7), 0.01 * s))];
    case 'shark': return [...fishBody('Focus shark', 0.3, 0.1, '#5d7d94', -1),
      d.poly('Focus shark dorsal', [[cx - u(0.02), cy - v(0.09)], [cx + u(0.06), cy - v(0.24)], [cx + u(0.12), cy - v(0.08)]], '#5d7d94')];
    case 'dolphin': return [...fishBody('Focus dolphin', 0.26, 0.085, '#6db3cc', -1),
      d.poly('Focus dolphin dorsal', [[cx, cy - v(0.08)], [cx + u(0.07), cy - v(0.2)], [cx + u(0.12), cy - v(0.07)]], '#6db3cc')];
    case 'turtle': return [
      d.ellipse('Focus turtle shell', cx, cy, 0.2 * s, 0.13 * s, '#3d7d57'),
      d.ellipse('Focus turtle shell pattern', cx, cy - v(0.02), 0.12 * s, 0.075 * s, '#5da87d'),
      d.ellipse('Focus turtle head', cx + u(0.23), cy - v(0.02), 0.05 * s, 0.045 * s, '#7db894'),
      d.poly('Focus turtle flipper', [[cx + u(0.1), cy + v(0.1)], [cx + u(0.22), cy + v(0.22)], [cx + u(0.02), cy + v(0.16)]], '#5da87d'),
      d.poly('Focus turtle flipper two', [[cx - u(0.12), cy + v(0.1)], [cx - u(0.24), cy + v(0.2)], [cx - u(0.04), cy + v(0.16)]], '#5da87d')];
    case 'coral': return [0, 1, 2, 3, 4].flatMap((i) => {
      const ox = u((i - 2) * 0.09), hgt = 0.16 + (i % 3) * 0.07;
      const color = ['#ff8c69', '#ff6b8c', '#ffb454'][i % 3];
      return [d.line(`Focus coral branch ${i}`, [[cx + ox, cy + v(0.18)], [cx + ox + u(0.02), cy + v(0.18 - hgt)]], color, 0.035 * s),
        d.line(`Focus coral twig ${i}`, [[cx + ox + u(0.01), cy + v(0.1)], [cx + ox - u(0.07), cy + v(0.02)]], color, 0.024 * s),
        d.ellipse(`Focus coral tip ${i}`, cx + ox + u(0.02), cy + v(0.17 - hgt), 0.026 * s, 0.026 * s, color)];
    });
    case 'kelp': return [0, 1, 2, 3].flatMap((i) => {
      const ox = u((i - 1.5) * 0.11);
      return [d.blob(`Focus kelp blade ${i}`, [[cx + ox - u(0.03), cy + v(0.24)], [cx + ox - u(0.06), cy - v(0.05)],
        [cx + ox + u(0.02), cy - v(0.3)], [cx + ox + u(0.06), cy - v(0.02)], [cx + ox + u(0.03), cy + v(0.24)]], i % 2 ? '#2a7d57' : '#3da87d')];
    });
    case 'jellyfish': return [
      ...jellyfishArt(u(0.3), v(-0.22), 0.55, 'Focus jellyfish distant', mix('#7db8cc', pal.bg, 0.35)),
      ...jellyfishArt(u(-0.3), v(0.08), 0.7, 'Focus jellyfish companion', mix('#c48cae', pal.bg, 0.2)),
      ...jellyfishArt(u(0.02), v(-0.06), 1.05, 'Focus jellyfish', '#96788f')];
    case 'anglerfish': return [
      d.ellipse('Focus anglerfish glow disc', cx + u(0.2), cy - v(0.24), 0.11 * s, 0.11 * s, mix(pal.bg, pal.glow, 0.5)),
      ...fishBody('Focus anglerfish', 0.24, 0.16, '#1c2c3d', 1),
      d.line('Focus anglerfish lure stalk', [[cx + u(0.05), cy - v(0.14)], [cx + u(0.16), cy - v(0.24)]], '#1c2c3d', 0.012 * s),
      d.ellipse('Focus anglerfish lure', cx + u(0.2), cy - v(0.24), 0.04 * s, 0.04 * s, pal.glow),
      ...[0, 1, 2, 3].map((i) => d.poly(`Focus anglerfish tooth ${i}`,
        [[cx + u(0.12 + i * 0.045), cy + v(0.03)], [cx + u(0.14 + i * 0.045), cy - v(0.04)], [cx + u(0.16 + i * 0.045), cy + v(0.03)]], '#ffffff'))];
    case 'squid': return [
      d.blob('Focus squid mantle', [[cx - u(0.09), cy + v(0.05)], [cx - u(0.06), cy - v(0.22)], [cx, cy - v(0.32)],
        [cx + u(0.06), cy - v(0.22)], [cx + u(0.09), cy + v(0.05)]], '#c47da8'),
      d.ellipse('Focus squid eye', cx - u(0.04), cy, 0.028 * s, 0.028 * s, '#22304a'),
      d.ellipse('Focus squid eye two', cx + u(0.04), cy, 0.028 * s, 0.028 * s, '#22304a'),
      ...[-0.07, -0.025, 0.025, 0.07].map((o, i) => d.line(`Focus squid tentacle ${i}`,
        [[cx + u(o), cy + v(0.05)], [cx + u(o * 1.8), cy + v(0.24)], [cx + u(o * 1.2), cy + v(0.38)]], '#c47da8', 0.02 * s))];
    case 'octopus': return [
      d.blob('Focus octopus head', [[cx - u(0.14), cy + v(0.08)], [cx - u(0.13), cy - v(0.12)], [cx, cy - v(0.2)],
        [cx + u(0.13), cy - v(0.12)], [cx + u(0.14), cy + v(0.08)]], '#d4695c'),
      d.ellipse('Focus octopus eye', cx - u(0.055), cy - v(0.04), 0.026 * s, 0.026 * s, '#22304a'),
      d.ellipse('Focus octopus eye two', cx + u(0.055), cy - v(0.04), 0.026 * s, 0.026 * s, '#22304a'),
      ...[-0.12, -0.06, 0, 0.06, 0.12].map((o, i) => d.line(`Focus octopus arm ${i}`,
        [[cx + u(o), cy + v(0.08)], [cx + u(o * 1.7), cy + v(0.2)], [cx + u(o * 2.1), cy + v(0.14)]], '#d4695c', 0.03 * s))];
    case 'vent': return [
      d.poly('Focus vent chimney', [[cx - u(0.09), cy + v(0.26)], [cx - u(0.035), cy - v(0.1)], [cx + u(0.035), cy - v(0.1)], [cx + u(0.09), cy + v(0.26)]], '#2c2118'),
      d.poly('Focus vent chimney two', [[cx + u(0.08), cy + v(0.26)], [cx + u(0.13), cy + v(0.02)], [cx + u(0.18), cy + v(0.02)], [cx + u(0.2), cy + v(0.26)]], '#3d2c1e'),
      ...[0, 1, 2, 3].map((i) => d.ellipse(`Focus vent smoke ${i}`, cx + u((i % 2) * 0.05 - 0.02), cy - v(0.16 + i * 0.11), (0.05 + i * 0.02) * s, (0.04 + i * 0.016) * s, mix(pal.bg, '#8c94a0', 0.55))),
      ...[0, 1, 2, 3, 4].map((i) => d.ellipse(`Focus vent glow ${i}`, cx + u((i - 2) * 0.06), cy + v(0.24), 0.02 * s, 0.02 * s, '#ff8c42'))];
    case 'plankton-glow': return glowingCreatures();
    case 'fish-school': return Array.from({ length: 14 }, (_, i) => {
      const ox = u((rand(i * 7 + 3) - 0.5) * 0.62), oy = v((rand(i * 13 + 5) - 0.5) * 0.44);
      return d.blob(`Focus school fish ${i}`, [[cx + ox - u(0.045), cy + oy], [cx + ox, cy + oy - v(0.022)],
            [cx + ox + u(0.05), cy + oy], [cx + ox, cy + oy + v(0.022)]], i % 2 ? '#ffd968' : '#ffb454');
    });
    case 'earth': case 'planet': case 'moon': {
      const base = kind === 'earth' ? '#3d8cc4' : kind === 'moon' ? '#d8dce2' : '#d4695c';
      return [d.ellipse(`Focus ${kind}`, cx, cy, 0.24 * s, 0.24 * s, base),
        d.blob(`Focus ${kind} land`, [[cx - u(0.16), cy - v(0.1)], [cx - u(0.04), cy - v(0.18)], [cx + u(0.05), cy - v(0.08)],
          [cx - u(0.02), cy + v(0.02)], [cx - u(0.14), cy + v(0.04)]], kind === 'moon' ? '#b8bec8' : '#5da87d'),
        d.blob(`Focus ${kind} land two`, [[cx + u(0.06), cy + v(0.06)], [cx + u(0.17), cy + v(0.02)], [cx + u(0.15), cy + v(0.15)], [cx + u(0.05), cy + v(0.16)]], kind === 'moon' ? '#c4cad2' : '#4d9e66'),
        d.blob(`Focus ${kind} shade`, [[cx + u(0.1), cy - v(0.2)], [cx + u(0.23), cy - v(0.05)], [cx + u(0.23), cy + v(0.12)], [cx + u(0.1), cy + v(0.2)]], mix(base, '#04081a', 0.45))];
    }
    case 'station': return [
      d.rect('Focus station module', cx - u(0.16), cy - v(0.05), u(0.32), v(0.1), 0.004, '#eef2f5'),
      d.rect('Focus station panel left', cx - u(0.42), cy - v(0.11), u(0.22), v(0.22), 0.004, '#2c5d94'),
      d.rect('Focus station panel right', cx + u(0.2), cy - v(0.11), u(0.22), v(0.22), 0.004, '#2c5d94'),
      d.line('Focus station truss', [[cx - u(0.42), cy], [cx + u(0.42), cy]], '#c8d4dc', 0.014 * s),
      d.ellipse('Focus station light', cx, cy, 0.028 * s, 0.028 * s, pal.glow)];
    case 'asteroid': return [
      d.blob('Focus asteroid', [[cx - u(0.2), cy + v(0.05)], [cx - u(0.14), cy - v(0.14)], [cx + u(0.04), cy - v(0.2)],
        [cx + u(0.2), cy - v(0.06)], [cx + u(0.15), cy + v(0.14)], [cx - u(0.05), cy + v(0.18)]], '#8c7d6e'),
      d.ellipse('Focus asteroid crater', cx - u(0.06), cy - v(0.05), 0.05 * s, 0.04 * s, '#6e5f52'),
      d.ellipse('Focus asteroid crater two', cx + u(0.09), cy + v(0.06), 0.035 * s, 0.03 * s, '#6e5f52'),
      ...[0, 1, 2].map((i) => d.ellipse(`Focus asteroid pebble ${i}`, cx + u(0.3 + i * 0.1), cy - v(0.14 - i * 0.12), 0.025 * s, 0.025 * s, '#8c7d6e'))];
    case 'nebula': return [0, 1, 2, 3].map((i) =>
      d.ellipse(`Focus nebula cloud ${i}`, cx + u((i - 1.5) * 0.13), cy + v((i % 2) * 0.1 - 0.05),
        (0.17 - i * 0.02) * s, (0.1 - i * 0.012) * s, ['#7d5ca8', '#c45c94', '#4d7dc4', '#5ca8c4'][i]));
    case 'black-hole': return [
      d.ellipse('Focus black hole disc', cx, cy, 0.3 * s, 0.1 * s, '#ffb454'),
      d.ellipse('Focus black hole disc inner', cx, cy, 0.22 * s, 0.07 * s, '#ffe9a8'),
      d.ellipse('Focus black hole core', cx, cy, 0.11 * s, 0.11 * s, '#000000'),
      d.ellipse('Focus black hole ring', cx, cy, 0.13 * s, 0.13 * s, 'none', pal.glow, 0.012 * s)];
    case 'pine-stand': return [0, 1, 2].flatMap((i) =>
      d.pine(`Focus pine ${i}`, cx + u((i - 1) * 0.16), cy + v(0.24), v(0.44 - i * 0.06), pal.near, pal.mid));
    case 'goat': return [
      d.blob('Focus goat body', [[cx - u(0.15), cy], [cx - u(0.08), cy - v(0.11)], [cx + u(0.1), cy - v(0.11)], [cx + u(0.15), cy], [cx + u(0.05), cy + v(0.06)], [cx - u(0.08), cy + v(0.06)]], '#e8e2d4'),
      d.ellipse('Focus goat head', cx + u(0.19), cy - v(0.13), 0.05 * s, 0.045 * s, '#e8e2d4'),
      d.line('Focus goat horn', [[cx + u(0.17), cy - v(0.17)], [cx + u(0.1), cy - v(0.26)]], '#8c7d6e', 0.014 * s),
      ...[-0.1, -0.03, 0.07, 0.12].map((o, i) => d.line(`Focus goat leg ${i}`,
        [[cx + u(o), cy + v(0.05)], [cx + u(o), cy + v(0.24)]], '#d4ccba', 0.024 * s))];
    case 'glacier': return [
      d.poly('Focus glacier ice', [[cx - u(0.34), cy + v(0.24)], [cx - u(0.2), cy - v(0.08)], [cx - u(0.02), cy - v(0.2)],
        [cx + u(0.16), cy - v(0.1)], [cx + u(0.34), cy + v(0.24)]], '#dceef8'),
      d.poly('Focus glacier shade', [[cx, cy - v(0.18)], [cx + u(0.16), cy - v(0.1)], [cx + u(0.34), cy + v(0.24)], [cx + u(0.08), cy + v(0.24)]], '#a8cce4'),
      d.line('Focus glacier crevasse', [[cx - u(0.1), cy - v(0.02)], [cx - u(0.04), cy + v(0.12)], [cx - u(0.12), cy + v(0.22)]], '#5d94c4', 0.014 * s),
      d.line('Focus glacier crevasse two', [[cx + u(0.12), cy], [cx + u(0.18), cy + v(0.14)]], '#5d94c4', 0.012 * s)];
    case 'camp': return [0, 1].flatMap((i) => {
      const ox = u((i - 0.5) * 0.3);
      return [d.poly(`Focus camp tent ${i}`, [[cx + ox - u(0.14), cy + v(0.2)], [cx + ox, cy - v(0.08)], [cx + ox + u(0.14), cy + v(0.2)]], i ? '#ffb454' : '#e4572e'),
        d.poly(`Focus camp door ${i}`, [[cx + ox - u(0.045), cy + v(0.2)], [cx + ox, cy + v(0.02)], [cx + ox + u(0.045), cy + v(0.2)]], '#22304a')];
    });
    case 'avalanche': return [
      d.poly('Focus avalanche slope', [[cx - u(0.36), cy + v(0.26)], [cx + u(0.05), cy - v(0.3)], [cx + u(0.36), cy + v(0.26)]], '#e8f2f8'),
      ...[0, 1, 2, 3, 4].map((i) => d.ellipse(`Focus avalanche snow ${i}`,
        cx + u(-0.12 + i * 0.07), cy + v(-0.05 + i * 0.07), (0.07 + i * 0.015) * s, (0.05 + i * 0.012) * s, '#ffffff'))];
    case 'flag': return [
      d.line('Focus summit flag pole', [[cx, cy + v(0.26)], [cx, cy - v(0.3)]], '#5d4632', 0.016 * s),
      d.poly('Focus summit flag', [[cx, cy - v(0.3)], [cx + u(0.24), cy - v(0.22)], [cx, cy - v(0.13)]], pal.accent),
      d.poly('Focus summit snow', [[cx - u(0.3), cy + v(0.28)], [cx, cy + v(0.02)], [cx + u(0.3), cy + v(0.28)]], '#ffffff'),
      ...[0, 1, 2].map((i) => d.sparkle(`Focus summit sparkle ${i}`, cx + u(-0.2 + i * 0.2), cy - v(0.34), 0.035 * s, pal.glow))];
    case 'eagle': case 'bird-flock': return drawSubject(d, 'bird-flock', cx, cy, s * (kind === 'eagle' ? 0.8 : 1), pal)
      .map((p) => ({ ...p, name: p.name.replace('Subject', 'Focus') }));
    case 'waterfall': return [
      d.poly('Focus waterfall cliff', [[cx - u(0.3), cy + v(0.3)], [cx - u(0.3), cy - v(0.32)], [cx - u(0.08), cy - v(0.32)], [cx - u(0.08), cy + v(0.3)]], pal.near),
      d.poly('Focus waterfall cliff two', [[cx + u(0.1), cy + v(0.3)], [cx + u(0.1), cy - v(0.32)], [cx + u(0.3), cy - v(0.32)], [cx + u(0.3), cy + v(0.3)]], pal.near),
      d.poly('Focus waterfall fall', [[cx - u(0.07), cy - v(0.32)], [cx + u(0.09), cy - v(0.32)], [cx + u(0.13), cy + v(0.26)], [cx - u(0.11), cy + v(0.26)]], '#bfe8f8'),
      ...[0, 1, 2].map((i) => d.ellipse(`Focus waterfall foam ${i}`, cx + u((i - 1) * 0.11), cy + v(0.3), 0.07 * s, 0.035 * s, '#ffffff'))];
    case 'rapids': return [0, 1, 2, 3].flatMap((i) => {
      const oy = v((i - 1.5) * 0.11);
      return [d.line(`Focus rapids foam ${i}`, [[cx - u(0.34), cy + oy], [cx - u(0.1), cy + oy - v(0.03)], [cx + u(0.14), cy + oy], [cx + u(0.34), cy + oy - v(0.02)]], '#ffffff', 0.02 * s),
        d.ellipse(`Focus rapids rock ${i}`, cx + u((i % 2) * 0.24 - 0.12), cy + oy + v(0.04), 0.06 * s, 0.04 * s, '#7d8c94')];
    });
    case 'monkey': return [
      d.line('Focus monkey branch', [[cx - u(0.34), cy - v(0.2)], [cx + u(0.3), cy - v(0.26)]], '#6b4a35', 0.03 * s),
      d.ellipse('Focus monkey body', cx, cy, 0.11 * s, 0.13 * s, '#8a5a3b'),
      d.ellipse('Focus monkey head', cx, cy - v(0.17), 0.075 * s, 0.075 * s, '#a87a52'),
      d.ellipse('Focus monkey face', cx, cy - v(0.16), 0.05 * s, 0.045 * s, '#e0c4a0'),
      d.line('Focus monkey arm', [[cx - u(0.08), cy - v(0.06)], [cx - u(0.18), cy - v(0.22)]], '#8a5a3b', 0.035 * s),
      d.line('Focus monkey tail', [[cx + u(0.1), cy + v(0.08)], [cx + u(0.26), cy + v(0.02)], [cx + u(0.28), cy - v(0.14)]], '#8a5a3b', 0.02 * s)];
    case 'crocodile': return [
      d.blob('Focus crocodile body', [[cx - u(0.36), cy + v(0.02)], [cx - u(0.15), cy - v(0.07)], [cx + u(0.2), cy - v(0.07)],
        [cx + u(0.38), cy - v(0.01)], [cx + u(0.2), cy + v(0.06)], [cx - u(0.15), cy + v(0.07)]], '#3d6e45'),
      d.ellipse('Focus crocodile eye', cx + u(0.24), cy - v(0.08), 0.028 * s, 0.028 * s, '#22304a'),
      ...[0, 1, 2, 3].map((i) => d.poly(`Focus crocodile tooth ${i}`,
        [[cx + u(0.22 + i * 0.04), cy + v(0.01)], [cx + u(0.24 + i * 0.04), cy + v(0.06)], [cx + u(0.26 + i * 0.04), cy + v(0.01)]], '#ffffff')),
      ...[0, 1, 2].map((i) => d.poly(`Focus crocodile ridge ${i}`,
        [[cx + u(-0.2 + i * 0.14), cy - v(0.07)], [cx + u(-0.14 + i * 0.14), cy - v(0.13)], [cx + u(-0.08 + i * 0.14), cy - v(0.07)]], '#2a5232'))];
    case 'elephant': return [
      d.ellipse('Focus elephant body', cx - u(0.05), cy, 0.22 * s, 0.17 * s, '#94a3b4'),
      d.ellipse('Focus elephant head', cx + u(0.2), cy - v(0.06), 0.12 * s, 0.12 * s, '#94a3b4'),
      d.ellipse('Focus elephant ear', cx + u(0.13), cy - v(0.05), 0.085 * s, 0.1 * s, '#7d8ca0'),
      d.line('Focus elephant trunk', [[cx + u(0.3), cy], [cx + u(0.34), cy + v(0.18)], [cx + u(0.28), cy + v(0.28)]], '#94a3b4', 0.05 * s),
      ...[-0.18, 0.02].map((o, i) => d.rect(`Focus elephant leg ${i}`, cx + u(o), cy + v(0.1), u(0.09), v(0.2), 0.004, '#8494a8'))];
    case 'tiger': case 'deer': {
      const color = kind === 'tiger' ? '#e08c3d' : '#b57a52';
      return [d.blob(`Focus ${kind} body`, [[cx - u(0.2), cy], [cx - u(0.1), cy - v(0.12)], [cx + u(0.14), cy - v(0.12)],
          [cx + u(0.2), cy], [cx + u(0.08), cy + v(0.07)], [cx - u(0.1), cy + v(0.07)]], color),
        d.ellipse(`Focus ${kind} head`, cx + u(0.25), cy - v(0.14), 0.07 * s, 0.065 * s, color),
        ...(kind === 'deer'
          ? [d.line('Focus deer antler', [[cx + u(0.24), cy - v(0.2)], [cx + u(0.18), cy - v(0.34)]], '#8a6a4a', 0.016 * s),
             d.line('Focus deer antler two', [[cx + u(0.28), cy - v(0.2)], [cx + u(0.32), cy - v(0.34)]], '#8a6a4a', 0.016 * s)]
          : [0, 1, 2].map((i) => d.line(`Focus tiger stripe ${i}`,
              [[cx + u(-0.08 + i * 0.09), cy - v(0.11)], [cx + u(-0.05 + i * 0.09), cy + v(0.04)]], '#22304a', 0.018 * s))),
        ...[-0.14, -0.05, 0.09, 0.15].map((o, i) => d.line(`Focus ${kind} leg ${i}`,
          [[cx + u(o), cy + v(0.06)], [cx + u(o), cy + v(0.26)]], color, 0.032 * s)),
        d.line(`Focus ${kind} tail`, [[cx - u(0.2), cy - v(0.04)], [cx - u(0.3), cy + v(0.08)]], color, 0.02 * s)];
    }
    case 'cactus': return [0, 1].flatMap((i) => {
      const ox = u((i - 0.5) * 0.3), sc = 1 - i * 0.3;
      return [d.blob(`Focus cactus ${i}`, [[cx + ox - u(0.05 * sc), cy + v(0.26)], [cx + ox - u(0.05 * sc), cy - v(0.24 * sc)],
          [cx + ox, cy - v(0.3 * sc)], [cx + ox + u(0.05 * sc), cy - v(0.24 * sc)], [cx + ox + u(0.05 * sc), cy + v(0.26)]], '#3d8c57'),
        d.line(`Focus cactus arm ${i}`, [[cx + ox + u(0.05 * sc), cy - v(0.05)], [cx + ox + u(0.14 * sc), cy - v(0.05)], [cx + ox + u(0.14 * sc), cy - v(0.18 * sc)]], '#3d8c57', 0.055 * s * sc),
        d.ellipse(`Focus cactus flower ${i}`, cx + ox, cy - v(0.3 * sc), 0.03 * s, 0.03 * s, '#ff8c69')];
    });
    case 'mirage': case 'oasis': return [
      d.ellipse(`Focus ${kind} pool`, cx, cy + v(0.18), 0.3 * s, 0.09 * s, '#5dc4d8'),
      d.ellipse(`Focus ${kind} pool shine`, cx - u(0.08), cy + v(0.16), 0.16 * s, 0.04 * s, '#bfeef8'),
      ...[0, 1].flatMap((i) => {
        const ox = u((i - 0.5) * 0.44);
        return [d.line(`Focus ${kind} palm trunk ${i}`, [[cx + ox, cy + v(0.2)], [cx + ox + u(0.05), cy - v(0.22)]], '#8a5a2b', 0.03 * s),
          ...[-0.16, -0.05, 0.08, 0.18].map((o, j) => d.line(`Focus ${kind} frond ${i}-${j}`,
            [[cx + ox + u(0.05), cy - v(0.22)], [cx + ox + u(0.05 + o), cy - v(0.3 - Math.abs(o) * 0.4)]], '#3d9e57', 0.02 * s))];
      })];
    case 'sandstorm': return Array.from({ length: 10 }, (_, i) =>
      d.line(`Focus sandstorm streak ${i}`, [[cx - u(0.36), cy + v((i - 4.5) * 0.07)],
        [cx + u(0.1), cy + v((i - 4.5) * 0.07 - 0.04)], [cx + u(0.38), cy + v((i - 4.5) * 0.07)]], mix(pal.mid, '#ffffff', 0.35), 0.018 * s));
    case 'scorpion': return [
      d.ellipse('Focus scorpion body', cx, cy + v(0.08), 0.15 * s, 0.08 * s, '#7a4a2c'),
      d.line('Focus scorpion tail', [[cx - u(0.13), cy + v(0.04)], [cx - u(0.26), cy - v(0.1)], [cx - u(0.18), cy - v(0.24)]], '#7a4a2c', 0.035 * s),
      d.poly('Focus scorpion sting', [[cx - u(0.18), cy - v(0.24)], [cx - u(0.12), cy - v(0.3)], [cx - u(0.13), cy - v(0.2)]], '#5d3820'),
      d.ellipse('Focus scorpion claw', cx + u(0.2), cy - v(0.02), 0.06 * s, 0.045 * s, '#8c5a36'),
      ...[-0.08, 0, 0.08].map((o, i) => d.line(`Focus scorpion leg ${i}`,
        [[cx + u(o), cy + v(0.13)], [cx + u(o - 0.05), cy + v(0.24)]], '#7a4a2c', 0.018 * s))];
    case 'vulture': return [
      d.blob('Focus vulture body', [[cx - u(0.09), cy], [cx, cy - v(0.05)], [cx + u(0.1), cy], [cx, cy + v(0.05)]], '#4a3a2c'),
      d.poly('Focus vulture wing left', [[cx - u(0.04), cy - v(0.02)], [cx - u(0.38), cy - v(0.14)], [cx - u(0.34), cy + v(0.02)], [cx - u(0.08), cy + v(0.04)]], '#5d4a38'),
      d.poly('Focus vulture wing right', [[cx + u(0.04), cy - v(0.02)], [cx + u(0.38), cy - v(0.14)], [cx + u(0.34), cy + v(0.02)], [cx + u(0.08), cy + v(0.04)]], '#5d4a38'),
      d.ellipse('Focus vulture head', cx + u(0.12), cy - v(0.03), 0.035 * s, 0.035 * s, '#e8dcc8')];
    case 'canyon': return [
      d.poly('Focus canyon wall left', [[cx - u(0.38), cy + v(0.3)], [cx - u(0.38), cy - v(0.3)], [cx - u(0.14), cy - v(0.3)], [cx - u(0.2), cy + v(0.3)]], '#b06a3d'),
      d.poly('Focus canyon wall right', [[cx + u(0.16), cy + v(0.3)], [cx + u(0.12), cy - v(0.3)], [cx + u(0.38), cy - v(0.3)], [cx + u(0.38), cy + v(0.3)]], '#9c5a30'),
      d.poly('Focus canyon strata', [[cx - u(0.38), cy - v(0.08)], [cx - u(0.16), cy - v(0.08)], [cx - u(0.18), cy + v(0.02)], [cx - u(0.38), cy + v(0.02)]], '#d48c54'),
      d.line('Focus canyon river', [[cx - u(0.02), cy + v(0.3)], [cx + u(0.02), cy + v(0.05)], [cx - u(0.01), cy - v(0.3)]], '#5dc4d8', 0.03 * s)];
    case 'bats': return Array.from({ length: 6 }, (_, i) => {
      const ox = u((rand(i * 3 + 1) - 0.5) * 0.6), oy = v((rand(i * 5 + 2) - 0.5) * 0.4);
      return d.poly(`Focus bat ${i}`, [[cx + ox - u(0.09), cy + oy - v(0.03)], [cx + ox - u(0.03), cy + oy + v(0.02)],
        [cx + ox, cy + oy - v(0.02)], [cx + ox + u(0.03), cy + oy + v(0.02)], [cx + ox + u(0.09), cy + oy - v(0.03)],
        [cx + ox + u(0.03), cy + oy + v(0.05)], [cx + ox - u(0.03), cy + oy + v(0.05)]], '#1c1611');
    });
    case 'stalactites': return [0, 1, 2, 3, 4].flatMap((i) => {
      const ox = u((i - 2) * 0.13), len = 0.2 + (i % 3) * 0.12;
      return [d.poly(`Focus stalactite ${i}`, [[cx + ox - u(0.05), cy - v(0.3)], [cx + ox + u(0.05), cy - v(0.3)], [cx + ox, cy - v(0.3 - len)]], mix(pal.mid, '#c8b8a0', 0.4)),
        d.poly(`Focus stalagmite ${i}`, [[cx + ox - u(0.045), cy + v(0.3)], [cx + ox + u(0.045), cy + v(0.3)], [cx + ox, cy + v(0.3 - len * 0.7)]], mix(pal.mid, '#b8a890', 0.35))];
    });
    case 'crystal': return [0, 1, 2, 3].map((i) => {
      const ox = u((i - 1.5) * 0.11), hgt = 0.24 + (i % 2) * 0.14;
      return d.poly(`Focus crystal ${i}`, [[cx + ox - u(0.045), cy + v(0.26)], [cx + ox - u(0.03), cy + v(0.26 - hgt)],
        [cx + ox, cy + v(0.2 - hgt)], [cx + ox + u(0.035), cy + v(0.26 - hgt)], [cx + ox + u(0.045), cy + v(0.26)]],
        ['#a8f0ff', '#c4a8ff', '#8ce8d8', '#ffd8f0'][i]);
    });
    case 'underground-lake': return [
      d.ellipse('Focus underground lake', cx, cy + v(0.14), 0.34 * s, 0.11 * s, '#1d5c7d'),
      d.ellipse('Focus underground lake shine', cx - u(0.08), cy + v(0.11), 0.18 * s, 0.045 * s, mix('#1d5c7d', pal.glow, 0.55)),
      ...[0, 1, 2].map((i) => d.line(`Focus underground lake ripple ${i}`,
        [[cx - u(0.2 - i * 0.05), cy + v(0.16 + i * 0.035)], [cx + u(0.2 - i * 0.05), cy + v(0.16 + i * 0.035)]], mix('#1d5c7d', '#ffffff', 0.5), 0.01 * s))];
    case 'blind-fish': return [...fishBody('Focus blind fish', 0.2, 0.07, '#e8dcc8', 1),
      d.ellipse('Focus blind fish glow', cx + u(0.3), cy - v(0.14), 0.035 * s, 0.035 * s, pal.glow)];
    case 'rainbow': return ['#e4572e', '#ffb454', '#ffd968', '#5da87d', '#4d94c4'].map((color, i) =>
      d.ellipse(`Focus rainbow band ${i}`, cx, cy + v(0.26), (0.36 - i * 0.045) * s, (0.36 - i * 0.045) * s, 'none', color, 0.04 * s));
    case 'storm-cloud': return [
      d.cloud('Focus storm cloud', cx, cy - v(0.08), s * 1.5, '#5d6e82'),
      d.cloud('Focus storm cloud shade', cx + u(0.08), cy, s * 1.2, '#46586c'),
      d.poly('Focus storm lightning', [[cx, cy + v(0.08)], [cx - u(0.07), cy + v(0.26)], [cx - u(0.01), cy + v(0.26)],
        [cx - u(0.05), cy + v(0.42)], [cx + u(0.09), cy + v(0.2)], [cx + u(0.02), cy + v(0.2)]], '#ffd968'),
      ...[0, 1, 2].map((i) => d.line(`Focus storm rain ${i}`,
        [[cx + u(-0.18 + i * 0.16), cy + v(0.1)], [cx + u(-0.22 + i * 0.16), cy + v(0.3)]], '#7db8d8', 0.014 * s))];
    case 'cloud-sea': return [0, 1, 2, 3].map((i) =>
      d.cloud(`Focus cloud sea ${i}`, cx + u((i - 1.5) * 0.22), cy + v((i % 2) * 0.09), s * 1.15, i % 2 ? '#ffffff' : pal.far));
    default: return [d.sparkle('Focus glow', cx, cy, 0.09 * s, pal.glow),
      d.ellipse('Focus glow core', cx, cy, 0.04 * s, 0.04 * s, pal.accent),
      d.ellipse('Focus glow ring', cx, cy, 0.13 * s, 0.13 * s, 'none', pal.glow, 0.01 * s)];
  }
}

function bands(d: D, pal: Palette, name: string): VectorPath[] {
  return [d.poly(`${name} field`, [[-0.3, -0.3], [1.3, -0.3], [1.3, 1.3], [-0.3, 1.3]], pal.bg)];
}
const groundFrom = (d: D, name: string, pts: Pt[], color: string) =>
  d.poly(name, [...pts, [1.3, 1.3], [-0.3, 1.3]], color);
const ceilingFrom = (d: D, name: string, pts: Pt[], color: string) =>
  d.poly(name, [[-0.3, -0.3], [1.3, -0.3], ...[...pts].reverse()], color);

function ambientLife(d: D, world: WorldKind, state: WorldSceneState, pal: Palette): VectorPath[] {
  // Living midground (owner 2026-12-23: one flat layer, nothing to
  // see): distant life silhouettes + god rays where light remains.
  const out: VectorPath[] = [];
  const { t, modifiers } = state;
  if (world === 'underwater') {
    if (modifiers.light > 0.25) {
      for (let i = 0; i < 4; i++) {
        const x = 0.08 + i * 0.24;
        out.push(...fade([d.poly(`God ray ${i}`,
          [[x, -0.05], [x + 0.09, -0.05], [x + 0.24, 0.75], [x + 0.1, 0.75]],
          mix(pal.bg, '#ffe9a8', 0.55))], 0.1 + modifiers.light * 0.14));
      }
    }
    const fishCount = Math.round(3 + modifiers.density * 6);
    for (let i = 0; i < fishCount; i++) {
      const x = wrapX(rand(i * 31 + 7) - t * 0.5);
      const y = 0.18 + rand(i * 17 + 3) * 0.55;
      const sc = 0.5 + rand(i * 13) * 0.7;
      const col = mix(pal.mid, '#0a1c2c', 0.35 + rand(i) * 0.3);
      out.push(d.poly(`Distant fish tail ${i}`,
        [[x, y], [x - 0.035 * sc, y - 0.028 * sc], [x - 0.035 * sc, y + 0.028 * sc]], col));
      out.push(d.blob(`Distant fish ${i}`,
        [[x, y], [x + 0.04 * sc, y - 0.026 * sc], [x + 0.085 * sc, y], [x + 0.04 * sc, y + 0.026 * sc]], col));
    }
    if (modifiers.glow > 0.3) {
      for (let i = 0; i < 10; i++) {
        out.push(d.ellipse(`Bioluminescent plankton ${i}`,
          wrapX(rand(i * 41 + 11) - t * 0.3), 0.15 + rand(i * 29 + 5) * 0.7,
          0.008, 0.008, mix(pal.glow, '#8ce8d8', 0.5)));
      }
    }
  } else if (world === 'river-forest' || world === 'mountain') {
    for (let i = 0; i < 5; i++) {
      const x = wrapX(rand(i * 37 + 9) - t * 0.6);
      const y = 0.12 + rand(i * 21) * 0.25;
      out.push(d.line(`Distant bird ${i}`, [[x - 0.03, y], [x, y - 0.018], [x + 0.03, y]],
        mix(pal.mid, '#14202e', 0.5), 0.006));
    }
  }
  return out;
}

function scenery(d: D, world: WorldKind, state: WorldSceneState, pal: Palette):
  { back: VectorPath[]; far: VectorPath[]; mid: VectorPath[] } {
  const { t, modifiers } = state;
  const back = bands(d, pal, 'World');
  const far: VectorPath[] = [];
  const mid: VectorPath[] = [];
  if (world === 'underwater') {
    // Clean underwater field: depth colour only, no ray/bubble/fish pattern.
    // Seabed rises into frame only near the bottom of the journey.
    const seabedY = 1.08 - Math.max(0, t - 0.52) * 0.62;
    // Distant rock walls frame the water column (layered place, not
    // an empty field) and drift past as the journey descends.
    far.push(d.poly('Far rock wall left', [[-0.3, 1.3], [-0.3, 0.1], [0.02, 0.34], [0.1, 0.72], [0.16, 1.3]], mix(pal.far, '#06121e', 0.45)));
    far.push(d.poly('Far rock wall right', [[1.3, 1.3], [1.3, 0.16], [1.0, 0.4], [0.92, 0.78], [0.86, 1.3]], mix(pal.far, '#06121e', 0.55)));
    far.push(d.poly('Far ridge silhouette', [[-0.3, 1.3], [-0.3, 0.86], [0.22, 0.76], [0.55, 0.84], [0.85, 0.74], [1.3, 0.88], [1.3, 1.3]], mix(pal.far, '#06121e', 0.3)));
    mid.push(groundFrom(d, 'Seabed', profile(seabedY, 0.028, t * 0.85, 11), pal.near));
    for (let i = 0; i < 6; i++) {
      const x = wrapX(0.08 + i * 0.19 - t * 0.85);
      mid.push(d.ellipse(`Seabed rock ${i}`, x, seabedY + 0.035 + (i % 3) * 0.02, 0.045, 0.028, mix(pal.near, '#000000', 0.25)));
      if (t < 0.45) mid.push(d.line(`Shallow coral silhouette ${i}`,
        [[x + 0.05, seabedY + 0.02], [x + 0.06, seabedY - 0.07]], mix(pal.mid, '#ff8c69', 0.6), 0.014));
      if (t > 0.8) mid.push(d.ellipse(`Abyss vent glow ${i}`, x + 0.05, seabedY + 0.03, 0.013, 0.013, '#ff8c42'));
    }
  } else if (world === 'space') {
    back.push(d.poly('Milky way', [[-0.1, 0.75], [0.55, -0.1], [0.78, -0.1], [0.2, 0.85]], mix(pal.bg, pal.glow, 0.16)));
    for (let i = 0; i < 34; i++) {
      back.push(d.ellipse(`Starfield ${i}`, wrapX(rand(i * 19 + 2) - t * 0.2), rand(i * 23 + 5),
        0.006 + rand(i) * 0.008, 0.006 + rand(i) * 0.008, pal.glow));
    }
    // Earth shrinks behind; the destination grows ahead. Same journey.
    const er = 0.21 * (1 - t * 0.68);
    far.push(d.ellipse('Earth receding', 0.16 - t * 0.07, 0.84 + t * 0.08, er, er, '#3d8cc4'));
    far.push(d.blob('Earth receding land', [[0.08 - t * 0.07, 0.76 + t * 0.08], [0.17 - t * 0.07, 0.72 + t * 0.08],
      [0.2 - t * 0.07, 0.82 + t * 0.08], [0.1 - t * 0.07, 0.86 + t * 0.08]], '#5da87d'));
    const pr = 0.045 + t * 0.16;
    far.push(d.ellipse('Destination planet', 0.86, 0.22, pr, pr, '#d4695c'));
    far.push(d.blob('Destination planet shade', [[0.86 + pr * 0.3, 0.22 - pr * 0.8], [0.86 + pr * 0.95, 0.22],
      [0.86 + pr * 0.3, 0.22 + pr * 0.8]], mix('#d4695c', '#04081a', 0.5)));
    for (let i = 0; i < 5; i++) {
      const x = wrapX(0.15 + i * 0.24 - t * 0.7);
      mid.push(d.blob(`Passing asteroid ${i}`, [[x - 0.035, 0.3 + (i % 3) * 0.2], [x, 0.25 + (i % 3) * 0.2],
        [x + 0.04, 0.31 + (i % 3) * 0.2], [x, 0.37 + (i % 3) * 0.2]], mix(pal.mid, '#8c7d6e', 0.6)));
    }
  } else if (world === 'mountain') {
    back.push(d.ellipse('Mountain sun', 0.82, 0.16, 0.07, 0.07, pal.glow));
    back.push(d.cloud('Mountain cloud', wrapX(0.3 - t * 0.25), 0.18, 0.9, '#ffffff'));
    back.push(d.cloud('Mountain cloud two', wrapX(0.72 - t * 0.25), 0.3, 0.7, mix('#ffffff', pal.far, 0.3)));
    far.push(groundFrom(d, 'Far peaks', profile(0.54, 0.1, t * 0.3, 5), pal.far));
    far.push(groundFrom(d, 'Far snowline', profile(0.47, 0.1, t * 0.3, 5), mix(pal.far, '#ffffff', 0.35 + t * 0.4)));
    far.push(groundFrom(d, 'Far ridge', profile(0.66, 0.06, t * 0.45, 15), mix(pal.far, pal.mid, 0.45)));
    for (let i = 0; i < 4; i++) {
      far.push(d.ellipse(`Far peak snow ${i}`, wrapX(0.1 + i * 0.27 - t * 0.3), 0.42 + (i % 2) * 0.05, 0.045, 0.028, '#ffffff'));
    }
    // The one mountain being climbed: summit approaches as t rises.
    const peakX = 1.02 - t * 0.34, peakY = 0.58 - t * 0.4;
    mid.push(d.poly('Main mountain slope', [[-0.15, 1.08], [peakX, peakY], [1.2, 1.08]], pal.mid));
    mid.push(d.poly('Main mountain shade', [[peakX, peakY], [1.2, 1.08], [peakX + 0.12, 1.08]], pal.near));
    const cap = 0.1 + t * 0.14;
    mid.push(d.poly('Summit snow cap', [[peakX - cap, peakY + cap * 1.15], [peakX, peakY], [peakX + cap, peakY + cap * 1.15],
      [peakX + cap * 0.4, peakY + cap * 0.85], [peakX, peakY + cap * 1.05], [peakX - cap * 0.4, peakY + cap * 0.85]], '#ffffff'));
    mid.push(d.line('Climb path', [[0.08, 0.96], [0.3, 0.82], [0.24, 0.72], [0.46, 0.58], [0.42, 0.5], [peakX - 0.06, peakY + 0.1]],
      mix(pal.mid, '#ffffff', 0.45), 0.008));
    const pines = Math.max(0, Math.round((1 - t * 1.15) * 6));
    for (let i = 0; i < pines; i++) {
      mid.push(...d.pine(`Slope pine ${i}`, 0.08 + i * 0.13, 0.94 - i * 0.045, 0.2, pal.near, pal.mid));
    }
  } else if (world === 'river-forest') {
    back.push(d.ellipse('Forest sun gap', 0.5, 0.14, 0.08, 0.08, mix(pal.bg, pal.glow, modifiers.light)));
    for (let i = 0; i < 7; i++) {
      const x = wrapX(i * 0.19 - t * 0.3);
      far.push(d.ellipse(`Canopy crown ${i}`, x, 0.06 + (i % 3) * 0.045, 0.13, 0.1, mix(pal.far, pal.near, t * 0.6)));
    }
    far.push(groundFrom(d, 'Far bank', profile(0.62, 0.03, t * 0.35, 9), pal.far));
    // One river, winding past: its bend profile shifts downstream.
    const bend = Math.sin(t * 4.2) * 0.09;
    mid.push(d.poly('River', [[0.42 + bend, 0.58], [0.58 + bend, 0.58], [0.78 - bend, 1.08], [0.14 - bend, 1.08]], '#4da8c4'));
    mid.push(d.poly('River shine', [[0.47 + bend, 0.6], [0.53 + bend, 0.6], [0.6 - bend, 1.08], [0.4 - bend, 1.08]], mix('#4da8c4', '#ffffff', 0.4)));
    mid.push(groundFrom(d, 'Near bank left', profile(0.86, 0.025, t * 0.8, 13).map(([x, y]): Pt => [Math.min(x, 0.3), y]), pal.near));
    const treeX = wrapX(0.88 - t * 1.05);
    mid.push(...d.roundTree('Landmark river tree', treeX, 0.88, 0.52, pal.near, pal.mid));
    mid.push(...d.roundTree('Bank tree', wrapX(0.14 - t * 1.05), 0.84, 0.4, pal.near, pal.mid));
    for (let i = 0; i < 3; i++) {
      mid.push(d.ellipse(`River mist ${i}`, 0.3 + i * 0.22, 0.56 + i * 0.05, 0.16, 0.035, mix(pal.bg, '#ffffff', 0.55)));
    }
  } else if (world === 'desert') {
    back.push(d.ellipse('Desert sun', 0.2 + t * 0.55, 0.18 + t * 0.13, 0.075, 0.075, mix(pal.glow, '#ff9d5c', t * 0.6)));
    far.push(groundFrom(d, 'Far dunes', profile(0.56, 0.055, t * 0.35, 4), pal.far));
    far.push(groundFrom(d, 'Far dune shade', profile(0.63, 0.055, t * 0.35, 4), mix(pal.far, pal.mid, 0.55)));
    const mesaX = wrapX(0.24 - t * 0.35);
    far.push(d.poly('Far mesa', [[mesaX - 0.14, 0.58], [mesaX - 0.1, 0.4], [mesaX + 0.1, 0.4], [mesaX + 0.14, 0.58]], mix(pal.far, pal.near, 0.35)));
    far.push(d.poly('Far mesa strata', [[mesaX - 0.12, 0.48], [mesaX + 0.12, 0.48], [mesaX + 0.13, 0.53], [mesaX - 0.13, 0.53]], mix(pal.far, '#ffffff', 0.25)));
    mid.push(groundFrom(d, 'Near dunes', profile(0.78, 0.045, t * 0.85, 8), pal.mid));
    mid.push(d.line('Dune crest line', profile(0.78, 0.045, t * 0.85, 8), mix(pal.mid, '#ffffff', 0.4), 0.007));
    const rockX = wrapX(0.8 - t * 1.1);
    mid.push(d.blob('Landmark desert rock', [[rockX - 0.07, 0.86], [rockX - 0.04, 0.66], [rockX + 0.03, 0.6],
      [rockX + 0.07, 0.86]], mix(pal.near, '#7a4a2c', 0.55)));
    if (t > 0.72) { // the oasis is earned at the end of the crossing
      const ox = 0.86, sc = (t - 0.72) / 0.28;
      mid.push(d.ellipse('Oasis pool ahead', ox, 0.84, 0.05 + sc * 0.09, 0.02 + sc * 0.035, '#5dc4d8'));
      mid.push(d.line('Oasis palm ahead', [[ox + 0.06, 0.84], [ox + 0.09, 0.84 - sc * 0.24]], '#8a5a2b', 0.012));
      mid.push(d.ellipse('Oasis palm crown ahead', ox + 0.09, 0.82 - sc * 0.24, 0.02 + sc * 0.06, 0.015 + sc * 0.03, '#3d9e57'));
    }
  } else if (world === 'cave-underground') {
    // Entrance daylight shrinks behind; the chamber opens ahead.
    const mouth = Math.max(0.015, 0.3 * (1 - t * 0.92));
    back.push(d.ellipse('Cave entrance light', 0.05, 0.42, mouth, mouth * 1.25, mix(pal.bg, pal.glow, 0.75)));
    back.push(d.ellipse('Cave entrance glow', 0.05, 0.42, mouth * 1.7, mouth * 2.1, mix(pal.bg, pal.glow, 0.28)));
    far.push(ceilingFrom(d, 'Cave ceiling far', profile(0.2, 0.05, t * 0.35, 6), pal.far));
    far.push(groundFrom(d, 'Cave floor far', profile(0.84, 0.04, t * 0.35, 10), pal.far));
    for (let i = 0; i < 4; i++) {
      const x = wrapX(0.14 + i * 0.26 - t * 0.35);
      far.push(d.poly(`Far stalactite ${i}`, [[x - 0.035, 0.16], [x + 0.035, 0.16], [x, 0.16 + 0.12 + (i % 2) * 0.07]], pal.mid));
    }
    mid.push(ceilingFrom(d, 'Cave ceiling', profile(0.13, 0.045, t * 0.85, 6), pal.near));
    mid.push(groundFrom(d, 'Cave floor', profile(0.9, 0.035, t * 0.85, 10), pal.near));
    for (let i = 0; i < 7; i++) {
      const x = wrapX(0.06 + i * 0.17 - t * 0.85);
      const len = 0.1 + (i % 3) * 0.07;
      mid.push(d.poly(`Ceiling stalactite ${i}`, [[x - 0.03, 0.1], [x + 0.03, 0.1], [x, 0.1 + len]], mix(pal.mid, '#c8b8a0', 0.3)));
      mid.push(d.poly(`Floor stalagmite ${i}`, [[x - 0.028, 0.94], [x + 0.028, 0.94], [x + 0.02, 0.94 - len * 0.7]], mix(pal.mid, '#b8a890', 0.25)));
    }
    if (t > 0.45) {
      mid.push(d.poly('Underground stream', [[-0.05, 0.97], [0.4, 0.93], [0.75, 0.97], [1.05, 0.94], [1.05, 1.05], [-0.05, 1.05]],
        mix('#1d5c7d', pal.glow, modifiers.glow * 0.3)));
    }
    if (t > 0.6) {
      for (let i = 0; i < 5; i++) {
        const x = wrapX(0.2 + i * 0.2 - t * 0.6);
        mid.push(d.poly(`Deep crystal ${i}`, [[x - 0.02, 0.92], [x, 0.8 - (i % 2) * 0.05], [x + 0.02, 0.92]],
          mix(pal.mid, pal.glow, 0.65)));
      }
    }
  } else { // sky-flight
    back.push(d.ellipse('Sky sun', 0.84, 0.15, 0.07, 0.07, pal.glow));
    for (let i = 0; i < 4; i++) {
      far.push(d.cloud(`Far cloud ${i}`, wrapX(0.12 + i * 0.3 - t * 0.3), 0.2 + (i % 2) * 0.16, 0.85, pal.far));
    }
    // Ground recedes below, then a sea of cloud rises to replace it.
    const groundY = 0.8 + t * 0.42;
    if (groundY < 1.08) {
      far.push(groundFrom(d, 'Ground far below', profile(groundY, 0.02, t * 0.5, 12), pal.near));
      far.push(d.poly('Field patch below', [[0.18, groundY + 0.03], [0.42, groundY + 0.03], [0.46, 1.08], [0.12, 1.08]], mix(pal.near, '#ffd968', 0.45)));
      far.push(d.poly('River below', [[0.6, groundY], [0.66, groundY], [0.78, 1.08], [0.66, 1.08]], '#5dc4d8'));
    }
    const cloudSeaY = 1.12 - Math.max(0, t - 0.35) * 0.55;
    if (cloudSeaY < 1.1) {
      for (let i = 0; i < 6; i++) {
        mid.push(d.cloud(`Cloud sea ${i}`, wrapX(i * 0.22 - t * 0.7), cloudSeaY + (i % 2) * 0.05, 1.25, i % 2 ? '#ffffff' : pal.far));
      }
    }
    mid.push(d.cloud('Near cloud left', wrapX(0.05 - t * 1.1), 0.62, 1.1, '#ffffff'));
    mid.push(d.cloud('Near cloud right', wrapX(0.95 - t * 1.1), 0.4, 0.95, mix('#ffffff', pal.far, 0.25)));
  }
  mid.push(...ambientLife(d, world, state, pal));
  return { back, far, mid };
}

function foregroundParticles(d: D, world: WorldKind, state: WorldSceneState, pal: Palette): VectorPath[] {
  // Foreground plane (was an empty stub — scenes had no front layer):
  // marine snow / bubbles underwater, dust/snow/pollen elsewhere.
  const out: VectorPath[] = [];
  const { t, modifiers } = state;
  const count = world === 'underwater' ? 26 : 16;
  for (let i = 0; i < count; i++) {
    const x = wrapX(rand(i * 53 + 13) - t * 0.9);
    const y = rand(i * 47 + 7);
    const r = 0.004 + rand(i * 7) * 0.01;
    const col = world === 'underwater'
      ? mix(pal.bg, '#ffffff', 0.35 + modifiers.glow * 0.4)
      : mix(pal.bg, '#ffffff', 0.5);
    out.push(...fade([d.ellipse(`Foreground particle ${i}`, x, y, r, r, col)], 0.25 + rand(i * 3) * 0.45));
  }
  if (world === 'underwater' && modifiers.light > 0.2) {
    for (let i = 0; i < 7; i++) {
      const x = wrapX(rand(i * 61 + 17) - t * 0.7);
      const y = 0.25 + rand(i * 43) * 0.65;
      out.push(d.ellipse(`Rising bubble ${i}`, x, y, 0.012, 0.012, 'none',
        mix(pal.bg, '#ffffff', 0.65), 0.004));
    }
  }
  return out;
}

function modifierOverlay(d: D, world: WorldKind, state: WorldSceneState, pal: Palette, focusPos: [number, number] | null): VectorPath[] {
  const { modifiers, motion, subject } = state;
  const out: VectorPath[] = [];
  // Darkness closes in from the edges — a modifier, not an object.
  if (modifiers.glow > 0.32) {
    const [gx, gy] = focusPos ?? [subject.x, subject.y];
    out.push(d.ellipse('Glow halo', gx, gy, 0.13, 0.13, 'none', mix(pal.bg, pal.glow, modifiers.glow * 0.7), 0.008));
    out.push(d.ellipse('Glow halo inner', gx, gy, 0.075, 0.075, 'none', mix(pal.bg, pal.glow, modifiers.glow * 0.85), 0.006));
  }
  if (modifiers.pressure > 0.78 && (world === 'underwater' || world === 'cave-underground')) {
    // Pressure as tightening rings around the subject, never a label.
    for (let i = 0; i < 3; i++) {
      out.push(d.ellipse(`Pressure ring ${i}`, subject.x, subject.y,
        0.17 - i * 0.03, 0.17 - i * 0.03, 'none',
        mix(pal.bg, '#ffffff', 0.25 + modifiers.pressure * 0.3), 0.006));
    }
  }
  if (modifiers.cold > 0.6) {
    for (let i = 0; i < 8; i++) {
      out.push(d.sparkle(`Cold frost speck ${i}`, rand(i * 41 + 6), rand(i * 43 + 8) * 0.5, 0.016,
        mix(pal.bg, '#ffffff', 0.7)));
    }
  }
  if (motion.intent === 'warning') {
    out.push(d.rect('Warning frame top', 0, 0, 1, 0.028, 0, '#a03d3d'));
    out.push(d.rect('Warning frame bottom', 0, 0.972, 1, 0.028, 0, '#a03d3d'));
    out.push(d.ellipse('Warning pulse ring', subject.x, subject.y, 0.27, 0.27, 'none', '#f2c14e', 0.01));
  } else if (motion.intent === 'reveal' && focusPos) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      out.push(d.line(`Reveal ray ${i}`,
        [[focusPos[0] + Math.cos(a) * 0.17, focusPos[1] + Math.sin(a) * 0.17],
         [focusPos[0] + Math.cos(a) * 0.26, focusPos[1] + Math.sin(a) * 0.26]], pal.glow, 0.008));
    }
  } else if (motion.intent === 'conclusion') {
    out.push(d.ellipse('Conclusion light', 0.5, 0.1, 0.09, 0.09, mix(pal.bg, pal.glow, 0.75)));
    out.push(d.sparkle('Conclusion light sparkle', 0.5, 0.1, 0.14, pal.glow));
  }
  return out;
}

const FOCUS_Y: Record<string, number> = { 'everest-underwater':0.5,'titanic-wreck':0.52,'snailfish':0.46,'challenger-deep':0.5,'mars-map':0.5,'abyss-pressure':0.5,'bioluminescence':0.46,'glowing-creatures':0.46,'red-light-loss':0.5,'sunlight-gone':0.5,'bleed-green':0.5,'jumbo-weight':0.5,'diver-depth':0.5,
  coral: 0.74, kelp: 0.62, vent: 0.68, camp: 0.68, glacier: 0.66, flag: 0.4,
  waterfall: 0.52, oasis: 0.66, mirage: 0.68, cactus: 0.66, canyon: 0.54,
  crystal: 0.64, 'underground-lake': 0.72, stalactites: 0.5, 'cloud-sea': 0.72,
  rainbow: 0.44, 'storm-cloud': 0.36, earth: 0.36, planet: 0.34, moon: 0.3,
  'black-hole': 0.4, nebula: 0.38, elephant: 0.62, crocodile: 0.68, rapids: 0.68,
};

/**
 * One scene of the continuous world. Precondition: analyzeWorld(captions)
 * returned a world — callers must gate on that so non-journey scripts
 * stay with the general engine. Returns family/composition/signature
 * like generalComposition, plus the scene state and motion plan.
 */
export function worldComposition(
  caption: string, index: number, landscape: boolean, captions: string[],
): { family: string; composition: Composition; signature: string; state: WorldSceneState | null; motion: MotionPlan | null } {
  const script = captions?.length ? captions : [caption];
  const analysis = analyzeWorld(script);
  if (!analysis.world || !analysis.scenes.length) {
    return {
      family: 'no-world', signature: `no-world|${index}`, state: null, motion: null,
      composition: { background: '#101820', texts: [], layers: [] },
    };
  }
  const world = analysis.world;
  const state = analysis.scenes[Math.min(Math.max(index, 0), analysis.scenes.length - 1)];
  const d = new D(landscape);
  const pal = paletteAt(world, state.t);
  const { back, far, mid } = scenery(d, world, state, pal);
  const focusOwnsScene = !!state.focus && state.focus !== 'diver-depth';
  const scale = (landscape ? 1 : 0.84) * state.subject.scale * (focusOwnsScene ? 0.52 : 1);
  const subjectPaths = drawSubject(d, state.subject.kind,
    focusOwnsScene ? Math.min(state.subject.x, 0.2) : state.subject.x,
    focusOwnsScene ? Math.max(state.subject.y, 0.72) : state.subject.y, scale, pal);
  const focusPos: [number, number] | null = state.focus
    ? [state.subject.x < 0.55 ? 0.74 : 0.26, FOCUS_Y[state.focus] ?? 0.44]
    : null;
  const focusPaths = state.focus && focusPos
    ? drawFocus(d, state.focus, focusPos[0], focusPos[1], landscape ? 1 : 0.84, pal)
    : [];
  const motion = state.motion;
  const layers = [
    L(`World background ${world} ${state.zone}`, back, 'fade', 0,
      state.modifiers.glow > 0.5 ? 'shimmer' : 'none'),
    L(`World far terrain ${state.zone}`, far, motion.intent === 'traverse' || motion.intent === 'cause' ? 'slide-left' : 'fade', 0.07),
    L(`World midground ${state.zone}`, mid, 'slide-up', 0.14,
      world === 'underwater' || world === 'sky-flight' ? 'float' : 'sway'),
    ...(focusPaths.length
      ? [L(`World focus ${state.focus}`, focusPaths,
          motion.intent === 'reveal' ? 'zoom-in' : 'fade', 0.24,
          state.modifiers.glow > 0.45 ? 'shimmer' : 'float')]
      : []),
    L(`Subject ${state.subject.kind}`, subjectPaths, motion.entrance, 0.2, motion.loop),
    L(`World particles ${state.zone}`, foregroundParticles(d, world, state, pal), 'fade', 0.34,
      motion.intent === 'warning' ? 'heartbeat' : 'sway'),
    L(`World modifiers ${state.zone}`, modifierOverlay(d, world, state, pal, focusPos), 'fade', 0.42,
      motion.intent === 'warning' ? 'heartbeat' : motion.intent === 'reveal' ? 'shimmer' : 'none'),
  ];
  return {
    family: `world-${world}-${state.zone}`,
    composition: { background: pal.bg, texts: [], layers },
    signature: state.signature,
    state, motion,
  };
}

// ------------------------------------------------------------------- QC

export interface WorldQcViolation { index: number; kind: string; message: string }

/**
 * QC for a world journey: progression must move monotonically forward,
 * underwater light must keep decreasing, signatures must be distinct,
 * the recurring subject must be present in every scene, focus creatures
 * must be logical at their t, and motion must stay meaning-driven
 * (no bounce-in, pulse reserved for warning).
 */
export function qcWorldJourney(captions: string[]): WorldQcViolation[] {
  const analysis = analyzeWorld(captions);
  if (!analysis.world) {
    return [{ index: -1, kind: 'no-world', message: analysis.reason }];
  }
  const violations: WorldQcViolation[] = [];
  const seen = new Set<string>();
  analysis.scenes.forEach((state, i) => {
    const prev = analysis.scenes[i - 1];
    if (prev && state.t < prev.t - 0.001) {
      violations.push({ index: i, kind: 'progression', message: `t went backwards ${prev.t.toFixed(2)} -> ${state.t.toFixed(2)}` });
    }
    if (prev && analysis.world === 'underwater' && state.modifiers.light >= prev.modifiers.light - 0.001) {
      violations.push({ index: i, kind: 'light', message: `underwater light did not decrease ${prev.modifiers.light.toFixed(2)} -> ${state.modifiers.light.toFixed(2)}` });
    }
    if (seen.has(state.signature)) {
      violations.push({ index: i, kind: 'signature', message: `duplicate signature ${state.signature}` });
    }
    seen.add(state.signature);
    if (state.focus) {
      const rule = FOCUS[analysis.world!].find((r) => r.kind === state.focus);
      if (rule && (state.t < rule.minT || state.t > rule.maxT)) {
        violations.push({ index: i, kind: 'focus-logic', message: `${state.focus} illogical at t=${state.t.toFixed(2)}` });
      }
    }
    if (state.motion.entrance === 'bounce-in'
      || (state.motion.loop === 'pulse')
      || (state.motion.loop === 'heartbeat' && state.motion.intent !== 'warning')) {
      violations.push({ index: i, kind: 'motion', message: `generic motion ${state.motion.entrance}/${state.motion.loop} for intent ${state.motion.intent}` });
    }
    const { composition } = worldComposition(state.caption, i, true, captions);
    if (!composition.layers.some((l) => l.name.startsWith('Subject '))) {
      violations.push({ index: i, kind: 'subject', message: 'recurring subject missing from scene' });
    }
    if (!composition.layers.some((l) => l.name.startsWith('Subject ') && l.paths.length >= 3)) {
      violations.push({ index: i, kind: 'structure', message: `thin composition: ${composition.layers.map((l) => l.paths.length).join(',')}` });
    }
  });
  return violations;
}
