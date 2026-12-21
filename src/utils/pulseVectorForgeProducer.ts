import type { CanvasElement, EntranceAnimation, LoopAnimation } from '../types/studio';
import { generatedArtworkFootprint } from './vectorComposition';
import {
  compileVectorForgeDirection,
  vectorDirectionManifest,
  type VectorAnimationIntent,
  type VectorDrawingDirection,
  type VectorLayerManifestEntry,
  type VectorPartDirection,
  type VectorPartRole,
} from './vectorDirectedDrawing';
import { vectorDataUrl, type VectorGraphic, type VectorPath } from './vectorForge';
import {
  applyVectorSceneVariant,
  assessVectorSceneQuality,
  composeVectorScenePlan,
  planVectorPrompt,
  variantColor,
  type VectorBackgroundKind,
  type VectorSceneQuality,
  type VectorSceneSlot,
  type VectorSceneVariant,
} from './vectorPromptPlanner';

/**
 * PulseCut -> Vector Forge producer.
 *
 * PulseCut decides, from a scene caption, whether a layered illustrated graphic
 * belongs in the scene and exactly what it should be; Vector Forge executes the
 * direction deterministically offline. No external AI model or API is involved:
 * subject detection is a bounded keyword grammar over the caption (English plus
 * the Bengali/Hindi topic words the offline director already recognises), and
 * drawing is the offline procedural planner. When no supported subject is
 * literally present, the producer returns null and the caller keeps its
 * existing treatment — it never substitutes an unrelated illustration.
 */

export interface PulseVectorForgeRequest {
  caption: string;
  /** Scene duration in seconds; part animation timing is scaled to fit. */
  durationSec: number;
  /** Scene accent as #rrggbb; becomes the artwork's main accent when valid. */
  accentColor?: string;
  /** Scene-relative start of the graphic, seconds. Defaults to 0. */
  startSec?: number;
}

export interface PulseVectorForgeProduction {
  subject: string;
  /** The exact instruction PulseCut issued to Vector Forge. */
  direction: VectorDrawingDirection;
  graphic: VectorGraphic;
  /** Addressable layers, back-to-front, each with animation/timing intent. */
  manifest: readonly VectorLayerManifestEntry[];
}

/** Caption keyword -> planner subject phrase. Ordered specific-first so that,
 * for example, "light bulb" wins over "light" and "wall clock" over "clock".
 * Subjects the planner cannot draw yet simply fail planning and yield null. */
const SUBJECTS: readonly { subject: string; rx: RegExp }[] = [
  { subject: 'fishing boat', rx: /\b(fishing boat|fishing boats)\b|মাছ ধরার নৌকা|मछली पकड़ने की नाव|machhli pakadne ki naav/iu },
  { subject: 'wind turbine', rx: /\b(wind turbine|wind turbines|windmill)\b|বায়ুকল|पवन चक्की|pawan chakki/iu },
  { subject: 'solar panel', rx: /\b(solar panel|solar panels|solar power)\b|সৌর প্যানেল|सौर पैनल|solar panel/iu },
  { subject: 'oil rig', rx: /\b(oil rig|oil platform)\b|তেলের প্ল্যাটফর্ম|तेल रिग/iu },
  { subject: 'bullock cart', rx: /\b(bullock cart|ox cart)\b|গরুর গাড়ি|बैलगाड़ी|bailgadi/iu },
  { subject: 'tea garden', rx: /\b(tea garden|tea plantation)\b|চা বাগান|चाय बागान|chai bagan/iu },
  { subject: 'rice paddy', rx: /\b(rice paddy|paddy field|rice field)\b|ধানক্ষেত|ধান ক্ষেত|धान का खेत|dhaan ka khet/iu },
  { subject: 'balloon', rx: /\b(hot air balloon|balloon)\b|বেলুন|गुब्बारा|gubbara/iu },
  { subject: 'elephant', rx: /\b(elephant|elephants)\b|হাতি|हाथी|haathi/iu },
  { subject: 'giraffe', rx: /\b(giraffe|giraffes)\b|জিরাফ|जिराफ़|jiraf/iu },
  { subject: 'tiger', rx: /\b(tiger|tigers)\b|বাঘ|बाघ|baagh/iu },
  { subject: 'whale', rx: /\b(whale|whales)\b|তিমি|व्हेल/iu },
  { subject: 'eagle', rx: /\b(eagle|eagles)\b|ঈগল|गरुड़|बाज़ पक्षी|baaz pakshi/iu },
  { subject: 'fish', rx: /\b(fish|fishes)\b|মাছ|मछली|machhli/iu },
  { subject: 'bee', rx: /\b(bee|bees|honeybee)\b|মৌমাছি|मधुमक्खी|madhumakkhi/iu },
  { subject: 'snake', rx: /\b(snake|snakes|cobra)\b|সাপ|সাপের|साँप|saanp/iu },
  { subject: 'cow', rx: /\b(cow|cows|cattle)\b|গরু|गाय|gaay/iu },
  { subject: 'goat', rx: /\b(goat|goats)\b|ছাগল|बकरी|bakri/iu },
  { subject: 'horse', rx: /\b(horse|horses)\b|ঘোড়া|घोड़ा|ghoda/iu },
  { subject: 'monkey', rx: /\b(monkey|monkeys)\b|বানর|बंदर|bandar/iu },
  { subject: 'camel', rx: /\b(camel|camels)\b|উট|ऊँट|oont/iu },
  { subject: 'woman', rx: /\b(woman|women|lady)\b|মহিলা|নারী|महिला|औरत|mahila|aurat/iu },
  { subject: 'child', rx: /\b(child|children|kid|kids)\b|শিশু|বাচ্চা|बच्चा|बच्चे|bachcha/iu },
  { subject: 'elderly', rx: /\b(elderly|old man|old woman|senior citizen)\b|বৃদ্ধ|বুড়ো|बूढ़ा|बुज़ुर्ग|buddha|buzurg/iu },
  { subject: 'farmer', rx: /\b(farmer|farmers)\b|কৃষক|কৃষকের|किसान|kisan/iu },
  { subject: 'doctor', rx: /\b(doctor|doctors|physician)\b|ডাক্তার|डॉक्टर|doctor/iu },
  { subject: 'teacher', rx: /\b(teacher|teachers)\b|শিক্ষক|শিক্ষিকা|शिक्षक|अध्यापक|shikshak/iu },
  { subject: 'fisherman', rx: /\b(fisherman|fishermen|fisher)\b|জেলে|জেলের|मछुआरा|machhuaara/iu },
  { subject: 'worker', rx: /\b(worker|workers|labourer|laborer)\b|শ্রমিক|मज़दूर|mazdoor/iu },
  { subject: 'scientist', rx: /\b(scientist|scientists|researcher)\b|বিজ্ঞানী|वैज्ञानिक|vaigyanik/iu },
  { subject: 'volcano', rx: /\b(volcano|volcanic eruption)\b|আগ্নেয়গিরি|ज्वालामुखी|jwalaamukhi/iu },
  { subject: 'glacier', rx: /\b(glacier|iceberg|melting ice)\b|হিমবাহ|ग्लेशियर|हिमनद/iu },
  { subject: 'waterfall', rx: /\b(waterfall|waterfalls)\b|ঝরনা|झरना|jharna/iu },
  { subject: 'desert', rx: /\b(desert|dunes)\b|মরুভূমি|रेगिस्तान|registaan/iu },
  { subject: 'coral', rx: /\b(coral reef|coral)\b|প্রবাল|मूँगा|moonga/iu },
  { subject: 'dna', rx: /\b(dna|double helix)\b|ডিএনএ|डीएनए/iu },
  { subject: 'atom', rx: /\b(atom|atomic)\b|পরমাণু|परमाणु|parmanu/iu },
  { subject: 'virus', rx: /\b(virus|bacteria|germ|infection)\b|ভাইরাস|वायरस|virus/iu },
  { subject: 'telescope', rx: /\b(telescope)\b|টেলিস্কোপ|दूरबीन|doorbeen/iu },
  { subject: 'microscope', rx: /\b(microscope)\b|অণুবীক্ষণ|सूक्ष्मदर्शी/iu },
  { subject: 'dam', rx: /\b(dam|hydroelectric)\b|বাঁধ|बाँध|baandh/iu },
  { subject: 'submarine', rx: /\b(submarine)\b|ডুবোজাহাজ|पनडुब्बी|pandoobbi/iu },
  { subject: 'lighthouse', rx: /\b(lighthouse)\b|বাতিঘর|प्रकाश स्तंभ/iu },
  { subject: 'drone', rx: /\b(drone|drones)\b|ড্রোন|ड्रोन|drone/iu },
  { subject: 'robot', rx: /\b(robot|robots)\b|রোবট|रोबोट|robot/iu },
  { subject: 'temple', rx: /\b(temple|ancient temple|ruins)\b|মন্দির|मंदिर|mandir/iu },
  { subject: 'pyramid', rx: /\b(pyramid|pyramids)\b|পিরামিড|पिरामिड|piramid/iu },
  { subject: 'hut', rx: /\b(hut|village hut|thatched hut)\b|কুঁড়েঘর|झोपड़ी|jhopdi/iu },
  { subject: 'rickshaw', rx: /\b(rickshaw|rickshaws)\b|রিকশা|रिक्शा|rickshaw/iu },
  { subject: 'flood', rx: /\b(flood|floods|flooding|flooded)\b|বন্যা|বন্যায়|बाढ़|baadh/iu },
  { subject: 'drought', rx: /\b(drought|cracked earth|dry land)\b|খরা|খরায়|सूखा|सूखे|sookha/iu },
  { subject: 'wildfire', rx: /\b(wildfire|forest fire)\b|দাবানল|जंगल की आग|jungle ki aag/iu },
  { subject: 'earthquake', rx: /\b(earthquake|earthquakes)\b|ভূমিকম্প|भूकंप|bhookamp/iu },
  { subject: 'crowd', rx: /\b(crowd|protest|protesters|protesting)\b|ভিড়|প্রতিবাদ|भीड़|प्रदर्शन|bheed|pradarshan/iu },
  { subject: 'parliament', rx: /\b(parliament)\b|সংসদ|संसद|samsad/iu },
  { subject: 'court', rx: /\b(court|courtroom|gavel|justice system)\b|আদালত|अदालत|adaalat/iu },
  { subject: 'hospital', rx: /\b(hospital|hospitals)\b|হাসপাতাল|अस्पताल|aspataal/iu },
  { subject: 'bazaar', rx: /\b(bazaar|market|markets)\b|বাজার|बाज़ार|bazaar/iu },
  { subject: 'vault', rx: /\b(bank vault|vault)\b|ভল্ট|तिजोरी|tijori/iu },
  { subject: 'crash', rx: /\b(stock crash|market crash|crash|crashing)\b|ধস|शेयर बाज़ार गिरा|bazaar gira/iu },
  { subject: 'hourglass', rx: /\b(hourglass|sand timer|running out of time)\b|বালিঘড়ি|रेत घड़ी/iu },
  { subject: 'domino', rx: /\b(domino|dominoes|domino effect)\b|ডমিনো|डोमिनो/iu },
  { subject: 'puzzle', rx: /\b(puzzle|jigsaw)\b|ধাঁধা|पहेली|paheli/iu },
  { subject: 'magnet', rx: /\b(magnet|magnets|attraction)\b|চুম্বক|चुंबक|chumbak/iu },
  { subject: 'anchor', rx: /\b(anchor|anchors)\b|নোঙর|लंगर|langar/iu },
  { subject: 'crown', rx: /\b(crown|king|queen|royal)\b|মুকুট|राजा|मुकुट|mukut/iu },
  { subject: 'mask', rx: /\b(mask|masks)\b|মুখোশ|मुखौटा|mukhauta/iu },
  { subject: 'scales', rx: /\b(balance scales|weighing scales|scales of justice|balance)\b|দাঁড়িপাল্লা|तराज़ू|taraazu/iu },
  { subject: 'light bulb', rx: /\b(light ?bulb|bulb|idea)\b|বাল্ব|बल्ब/iu },
  { subject: 'wall clock', rx: /\b(clock|time|hour|minute|deadline|schedule)\b|ঘড়ি|সময়|घड़ी|समय/iu },
  { subject: 'potted plant', rx: /\b(plant|plants|seedling|sapling|growth|grow|growing)\b|চারা|पौधा/iu },
  { subject: 'camera', rx: /\b(camera|photograph|photography|photo|lens)\b|ক্যামেরা|ছবি|कैमरा|तस्वीर/iu },
  { subject: 'satellite', rx: /\b(satellite|orbit|orbital)\b|উপগ্রহ|उपग्रह/iu },
  { subject: 'rocket', rx: /\b(rocket|spaceship|spacecraft|launch|space)\b|রকেট|মহাকাশ|रॉकेट|अंतरिक्ष/iu },
  { subject: 'tree', rx: /\b(tree|trees|forest|forests|deforestation|jungle)\b|গাছ|বন|জঙ্গল|जंगल|पेड़|ped/iu },
  { subject: 'mountain', rx: /\b(mountain|mountains|peak|peaks|hill|hills|himalaya\w*)\b|পাহাড়|পর্বত|पहाड़|पर्वत/iu },
  { subject: 'river', rx: /\b(river|rivers|stream|waterfall)\b|নদী|নদ|नदी/iu },
  { subject: 'ocean wave', rx: /\b(ocean|sea|wave|waves|tide|coast|beach)\b|সমুদ্র|ঢেউ|समुद्र|लहर/iu },
  { subject: 'sun', rx: /\b(sun|sunlight|solar|sunrise|sunset|daylight)\b|সূর্য|রোদ|सूर्य|धूप/iu },
  { subject: 'rain cloud', rx: /\b(rain|raining|cloud|clouds|storm|monsoon|weather)\b|বৃষ্টি|মেঘ|ঝড়|बारिश|बादल|तूफान/iu },
  { subject: 'city skyline', rx: /\b(city|cities|urban|skyline|skyscraper|buildings?)\b|শহর|নগর|शहर|इमारत/iu },
  { subject: 'house', rx: /\b(house|houses|home|homes|housing|village)\b|বাড়ি|ঘর|গ্রাম|घर|गाँव|gaon/iu },
  { subject: 'bridge', rx: /\b(bridge|bridges)\b|সেতু|पुल/iu },
  { subject: 'factory', rx: /\b(factory|factories|industrial|industry|manufacturing|plant workers?)\b|কারখানা|शिल्प|कारखाना/iu },
  { subject: 'farm', rx: /\b(farm|farms|agriculture|crop|crops|field|fields)\b|কৃষি|ফসল|মাঠ|फसल|खेत/iu },
  { subject: 'car', rx: /\b(car|cars|vehicle|vehicles|traffic|road|roads)\b|গাড়ি|রাস্তা|गाड़ी|सड़क/iu },
  { subject: 'train', rx: /\b(train|trains|railway|rail|station)\b|ট্রেন|রেল|ट्रेन|रेल/iu },
  { subject: 'boat', rx: /\b(boat|boats|ship|ships|ferry|sail\w*)\b|নৌকা|জাহাজ|नाव|जहाज|naav/iu },
  { subject: 'airplane', rx: /\b(airplane|aeroplane|plane|flight|flights|airport|aviation)\b|বিমান|हवाई|विमान/iu },
  { subject: 'book', rx: /\b(book|books|reading|library|education|school|learn\w*)\b|বই|শিক্ষা|স্কুল|किताब|शिक्षा|स्कूल/iu },
  { subject: 'smartphone', rx: /\b(smartphone|phone|mobile|app|apps)\b|ফোন|মোবাইল|मोबाइल|फ़ोन/iu },
  { subject: 'laptop', rx: /\b(laptop|computer|computers|software|internet|technology|digital|network)\b|কম্পিউটার|প্রযুক্তি|कंप्यूटर|तकनीक/iu },
  { subject: 'coin', rx: /\b(money|coin|coins|cost|price|profit|wealth|tax|budget|income)\b|টাকা|অর্থ|লাভ|पैसा|धन|लाभ/iu },
  { subject: 'bar chart', rx: /\b(chart|graph|data|statistics|percent\w*|growth rate)\b|তথ্য|চার্ট|গ্রাফ|डेटा|चार्ट/iu },
  { subject: 'heart', rx: /\b(heart|health|hospital|patients?|disease|medical)\b|হৃদয়|স্বাস্থ্য|হাসপাতাল|दिल|स्वास्थ्य|अस्पताल/iu },
  { subject: 'brain', rx: /\b(brain|mind|memory|thinking|intelligence|psychology)\b|মস্তিষ্ক|মন|दिमाग|मन/iu },
  { subject: 'globe', rx: /\b(globe|earth|world|global|planet|countries|country|climate)\b|পৃথিবী|বিশ্ব|দেশ|जलवायु|दुनिया|देश|पृथ्वी/iu },
  { subject: 'gear', rx: /\b(gear|gears|machine|machines|mechanism|engine|engineering)\b|যন্ত্র|मशीन|इंजन/iu },
  { subject: 'shield', rx: /\b(shield|security|protect\w*|safety|defen[cs]e)\b|নিরাপত্তা|সুরক্ষা|सुरक्षा|रक्षा/iu },
  { subject: 'speech bubble', rx: /\b(speech|talk|talking|conversation|voice|language|story|stories)\b|কথা|ভাষা|গল্প|बात|भाषा|कहानी/iu },
  { subject: 'map pin', rx: /\b(map|location|place|places|region|district|destination)\b|মানচিত্র|জায়গা|এলাকা|नक्शा|जगह|क्षेत्र/iu },
  { subject: 'magnifying glass', rx: /\b(search|searching|research|study|studies|discover\w*|investigat\w*)\b|গবেষণা|খোঁজ|शोध|खोज/iu },
  { subject: 'key', rx: /\b(key|keys|unlock\w*|access|password)\b|চাবি|चाबी/iu },
  { subject: 'trophy', rx: /\b(trophy|win|wins|winning|champion|award|success|victory)\b|জয়|সাফল্য|जीत|सफलता/iu },
  { subject: 'person', rx: /\b(person|people|human|humans|man|woman|men|women|worker|workers|community|communities|child|children|doctor|teacher|farmer|farmers|student|students)\b|মানুষ|লোক|সমাজ|কৃষক|শিশু|ডাক্তার|শিক্ষক|लोग|समाज|इंसान|किसान|बच्चे|डॉक्टर/iu },
];

const hex = /^#[\da-f]{6}$/i;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function roleFor(name: string): VectorPartRole {
  const key = name.toLowerCase();
  if (/^background/.test(key)) return 'background';
  if (/shadow/.test(key)) return 'shadow';
  if (/glass|highlight|glint|reflection|shine|glow/.test(key)) return 'highlight';
  if (/flame|filament|hand|marker|band|accent|indicator|light/.test(key)) return 'accent';
  if (/body|frame|face|pot|foliage|panel|dish|housing/.test(key)) return 'subject';
  return 'detail';
}

function animationFor(name: string, role: VectorPartRole, index: number, count: number, durationSec: number): VectorAnimationIntent {
  const entrance = clamp(durationSec * 0.35, 0.45, 1.4);
  const delaySec = count <= 1 ? 0 : (entrance * 0.55 * index) / (count - 1);
  const key = name.toLowerCase();
  const base = { delaySec: Number(delaySec.toFixed(3)), durationSec: Number(clamp(entrance * 0.7, 0.3, 1).toFixed(3)), easing: 'ease-out' as const };
  if (role === 'background') {
    if (/rain/.test(key)) return { ...base, kind: 'fall', delaySec: 0, loop: 'bob' };
    if (/cloud|stars|bunting/.test(key)) return { ...base, kind: 'fade', delaySec: 0, loop: 'sway' };
    if (/celestial/.test(key)) return { ...base, kind: 'fade', delaySec: 0, loop: 'shimmer' };
    if (/grade/.test(key)) return { ...base, kind: 'fade', delaySec: 0, loop: 'shimmer' };
    if (/depth/.test(key)) return { ...base, kind: 'fade', delaySec: 0, loop: 'sway' };
    return { ...base, kind: 'fade', delaySec: 0 };
  }
  if (role === 'shadow') return { ...base, kind: 'fade', delaySec: 0 };
  if (/flame|glow|filament/.test(key)) return { ...base, kind: 'pop', loop: 'pulse' };
  if (/glass|highlight|glint|reflection|shine/.test(key)) return { ...base, kind: 'fade', loop: 'shimmer' };
  if (/foliage|leaf|leaves|wave|cloud/.test(key)) return { ...base, kind: 'rise', loop: 'sway' };
  if (/hand|marker|dial|gear/.test(key)) return { ...base, kind: 'rotate-in' };
  if (role === 'subject') return { ...base, kind: 'rise' };
  if (role === 'accent') return { ...base, kind: 'pop', easing: 'spring' };
  return { ...base, kind: 'fade' };
}

function paletteOfPaths(paths: readonly VectorPath[]): string[] {
  const colors: string[] = [];
  const add = (color: string | undefined) => {
    if (color && hex.test(color) && !colors.includes(color.toLowerCase()) && colors.length < 6) colors.push(color.toLowerCase());
  };
  for (const path of paths) {
    add(path.fill);
    if (path.gradient && 'stops' in path.gradient) for (const stop of path.gradient.stops) add(stop.color);
    else if (path.gradient) { add(path.gradient.from); add(path.gradient.to); }
    add(path.stroke);
    for (const layer of path.paintStack ?? []) {
      if (layer.kind === 'fill') add(layer.color);
      else if (layer.kind === 'stroke') add(layer.stroke);
      else if (layer.kind === 'gradient' && 'stops' in layer.gradient)
        add(layer.gradient.stops[Math.floor(layer.gradient.stops.length / 2)]?.color);
    }
  }
  return colors;
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'part';

/**
 * Build a production from an already-planned direction: per-part identity,
 * placement, palette, z-order and animation/timing intent, proven executable
 * through the contract. Shared by single graphics, backgrounds and scenes.
 */
function productionFromDirection(
  planned: VectorDrawingDirection,
  subject: string,
  caption: string,
  durationSec: number,
  startSec: number,
  accent?: string,
): PulseVectorForgeProduction | null {
  const graphic = compileVectorForgeDirection(planned).graphic;
  const requirementNames = (planned.requirements?.parts ?? []).map(part => part.name);
  const names = [...new Set([
    ...(graphic.paths.some(path => path.name === 'Ground shadow') ? ['Ground shadow'] : []),
    ...requirementNames,
  ])];
  if (!names.length) return null;
  const parts: VectorPartDirection[] = names.map((name, index) => {
    const key = name.normalize('NFC').toLowerCase();
    const owned = graphic.paths.filter(path => {
      const pathName = path.name.normalize('NFC').trim().toLowerCase();
      return pathName === key || pathName.startsWith(key + ' / ');
    });
    const footprint = generatedArtworkFootprint({ title: graphic.title, paths: owned });
    const role = roleFor(name);
    return {
      id: slug(name),
      name,
      role,
      ...(footprint ? {
        placement: {
          left: clamp(footprint.minX - 12, 0, 999),
          top: clamp(footprint.minY - 12, 0, 999),
          right: clamp(footprint.maxX + 12, 1, 1000),
          bottom: clamp(footprint.maxY + 12, 1, 1000),
        },
      } : {}),
      palette: paletteOfPaths(owned),
      zIndex: index,
      animation: animationFor(name, role, index, names.length, durationSec),
    };
  });
  const start = clamp(startSec, 0, Math.max(0, durationSec - 0.1));
  const direction: VectorDrawingDirection = {
    ...planned,
    description: caption,
    parts,
    timing: { startSec: start, durationSec: Number((durationSec - start).toFixed(3)) },
    ...(accent ? { palette: [accent] } : {}),
  };
  const compiled = compileVectorForgeDirection(direction).graphic;
  return { subject, direction, graphic: compiled, manifest: vectorDirectionManifest(direction, compiled) };
}

/**
 * Direct Vector Forge to draw the illustrated graphic for one scene caption.
 * Returns null when the caption names no supported subject — the existing
 * scene treatment then stands, unchanged.
 */
export function directPulseVectorGraphic(request: PulseVectorForgeRequest): PulseVectorForgeProduction | null {
  const caption = typeof request.caption === 'string' ? request.caption.trim() : '';
  if (!caption || !(request.durationSec > 0)) return null;
  const match = SUBJECTS.find(entry => entry.rx.test(caption));
  if (!match) return null;
  const accent = request.accentColor && hex.test(request.accentColor) ? request.accentColor.toLowerCase() : undefined;
  const prompt = `A polished detailed ${accent ? accent + ' ' : ''}${match.subject}`;
  let planned: VectorDrawingDirection;
  try {
    planned = planVectorPrompt(prompt);
  } catch {
    return null; // Planner cannot draw this subject yet; never substitute.
  }
  return productionFromDirection(planned, match.subject, caption, request.durationSec, request.startSec ?? 0, accent);
}

const ENTRANCE: Record<string, EntranceAnimation> = {
  none: 'none', fade: 'fade', rise: 'slide-up', fall: 'slide-down',
  'slide-left': 'slide-left', 'slide-right': 'slide-right', pop: 'pop',
  'zoom-in': 'zoom-in', 'rotate-in': 'rotate-in', 'draw-on': 'blur-in',
  float: 'fade', pulse: 'pop', sway: 'fade', 'spin-slow': 'rotate-in', shimmer: 'blur-in',
};

/**
 * Turn a production into scene layers: one editable element per directed part,
 * all sharing the artwork box so the illustration stays registered while every
 * layer animates on its own PulseCut-directed timing.
 */
export function pulseVectorForgeElements(
  production: PulseVectorForgeProduction,
  box: { x: number; y: number; width: number; height: number },
  idPrefix: string,
  baseZIndex: number,
): CanvasElement[] {
  const timing = production.direction.timing;
  return production.manifest.map((entry, index) => {
    const owned = production.graphic.paths.filter(path => entry.pathIds.includes(path.pathId ?? ''));
    const groups = (production.graphic.groups ?? []).filter(group => group.members.every(member => entry.pathIds.includes(member)));
    const ownedIndices = production.graphic.paths.flatMap((path, pathIndex) => entry.pathIds.includes(path.pathId ?? '') ? [pathIndex] : []);
    const clips = (production.graphic.clips ?? [])
      .filter(clip => ownedIndices.includes(clip.target) && ownedIndices.includes(clip.source))
      .map(clip => ({ ...clip, target: ownedIndices.indexOf(clip.target), source: ownedIndices.indexOf(clip.source) }));
    const partGraphic: VectorGraphic = {
      title: `${production.graphic.title} — ${entry.name}`,
      paths: owned,
      ...(groups.length ? { groups } : {}),
      ...(clips.length ? { clips } : {}),
    };
    const intent = entry.animation;
    const loop: LoopAnimation | undefined = intent?.loop && intent.loop !== 'none' ? intent.loop : undefined;
    return {
      id: `${idPrefix}-vf-${entry.id}`,
      type: 'image',
      label: `Vector Forge / ${entry.name}`,
      x: box.x, y: box.y, width: box.width, height: box.height,
      color: entry.palette?.[0] ?? '#F4F6F8',
      fontSize: 30,
      opacity: 1,
      animation: ENTRANCE[intent?.kind ?? 'fade'] ?? 'fade',
      easing: intent?.easing ?? 'ease-out',
      animDuration: clamp(intent?.durationSec ?? 0.55, 0.2, 2.5),
      delay: Number(((timing?.startSec ?? 0) + (intent?.delaySec ?? 0)).toFixed(3)),
      ...(loop ? { loopAnimation: loop } : {}),
      ...(timing ? { clipWindow: { start: timing.startSec, end: timing.startSec + timing.durationSec } } : {}),
      zIndex: baseZIndex + index,
      vectorGraphic: partGraphic,
      imageUrl: vectorDataUrl(partGraphic),
      diagram: true,
    } satisfies CanvasElement;
  });
}

/** ---- Phase 3: single-prompt staged scenes ----
 * PulseCut parses a caption/prompt by itself — subjects, count, colour
 * attributes, setting and mood (English + Bengali/Hindi topic words) — then
 * directs Vector Forge to compose background + subjects with staggered,
 * addressable layers. Quality is self-checked in-engine; unsupported named
 * subjects decline the whole scene rather than being silently dropped. */
export interface PulseVectorSceneSubject {
  subject: string;
  production: PulseVectorForgeProduction;
  slot: VectorSceneSlot;
  zIndex: number;
}
export interface PulseVectorSceneProduction {
  variant: VectorSceneVariant;
  background: { kind: VectorBackgroundKind; production: PulseVectorForgeProduction };
  subjects: PulseVectorSceneSubject[];
  quality: VectorSceneQuality;
}
/** Named living subjects the planner cannot draw yet. Fidelity rule: if a
 * caption names one, decline rather than stage a scene missing it. */
const UNSUPPORTED_SUBJECTS = /\b(lion|dog|cat|bird|bear|deer|butterfly|ant|astronaut)\b|সিংহ|কুকুর|বিড়াল|পাখি|ভালুক|হরিণ|প্রজাপতি|পিঁপড়ে|महाकाश यात्री|सिंह|कुत्ता|बिल्ली|भालू|हिरण|तितली|चींटी/iu;
const COLOR_WORDS: Record<string, string> = {
  red: '#c84b54', blue: '#4379c8', green: '#4d9161', teal: '#398f91', purple: '#8c61b7',
  orange: '#da8946', yellow: '#d3a83c', pink: '#cf7299', gold: '#c7a05b', black: '#353d4d',
  লাল: '#c84b54', নীল: '#4379c8', সবুজ: '#4d9161', হলুদ: '#d3a83c', কমলা: '#da8946', গোলাপি: '#cf7299', সোনালি: '#c7a05b', কালো: '#353d4d', সাদা: '#e7e9e6',
  लाल: '#c84b54', नीला: '#4379c8', नीली: '#4379c8', हरा: '#4d9161', हरी: '#4d9161', पीला: '#d3a83c', पीली: '#d3a83c', नारंगी: '#da8946', गुलाबी: '#cf7299', सुनहरा: '#c7a05b', काला: '#353d4d', सफ़ेद: '#e7e9e6',
  laal: '#c84b54', neela: '#4379c8', hara: '#4d9161', peela: '#d3a83c', gulabi: '#cf7299',
};
const COUNT_WORDS: [RegExp, number][] = [
  [/(?:\b(?:two|pair of)\b|দুটি|দুইটা|দুই|दो|do)(?:\s+\S+)?\s*$/iu, 2],
  [/(?:\bthree\b|তিনটি|তিনটা|তিন|तीन|teen)(?:\s+\S+)?\s*$/iu, 3],
  [/(?:\bfour\b|চারটি|চারটা|চার|चार|chaar)(?:\s+\S+)?\s*$/iu, 4],
];
interface DetectedSubject { subject: string; index: number; count: number; accent?: string }
function detectSceneSubjects(caption: string): DetectedSubject[] {
  const found: (DetectedSubject & { span: [number, number] })[] = [];
  for (const entry of SUBJECTS) {
    const rx = new RegExp(entry.rx.source, entry.rx.flags.includes('g') ? entry.rx.flags : entry.rx.flags + 'g');
    for (const match of caption.matchAll(rx)) {
      const index = match.index ?? 0;
      const span: [number, number] = [index, index + match[0].length];
      // A more specific subject already claiming this span wins (list order).
      if (found.some(f => span[0] < f.span[1] && f.span[0] < span[1])) continue;
      if (found.some(f => f.subject === entry.subject)) continue;
      const before = caption.slice(Math.max(0, index - 42), index);
      // "by/on/at the sea" names the setting, not a wave subject.
      if (entry.subject === 'ocean wave' && /^(sea|ocean)$/i.test(match[0]) && /\b(?:by|at|near)\s+(?:the\s+)?$/i.test(before)) continue;
      if (entry.subject === 'sun' && /sunrise|sunset/i.test(match[0])) continue;
      const count = COUNT_WORDS.find(([countRx]) => countRx.test(before))?.[1] ?? 1;
      const colorWord = Object.keys(COLOR_WORDS).find(word =>
        new RegExp(`(^|\\s)${word}(\\s+\\S+){0,2}\\s*$`, 'iu').test(before.trimEnd() + ' ') ||
        before.toLowerCase().trimEnd().endsWith(word));
      found.push({ subject: entry.subject, index, count, span, ...(colorWord ? { accent: COLOR_WORDS[colorWord] } : {}) });
    }
  }
  return found.sort((a, b) => a.index - b.index).map(({ span: _span, ...rest }) => rest);
}
function detectVariant(caption: string): VectorSceneVariant {
  if (/\b(night|midnight|moonlight)\b|রাতে|রাত|রাত্রি|रात में|रात|raat/iu.test(caption)) return 'night';
  if (/\b(monsoon|rain|raining|storm|thunder|flood|flooding)\b|বর্ষা|বৃষ্টি|ঝড়|বন্যা|बारिश|तूफान|बाढ़|baarish|baadh/iu.test(caption)) return 'monsoon';
  if (/\b(sunset|sunrise|dusk|dawn|evening)\b|সূর্যাস্ত|সূর্যোদয়|সন্ধ্যায়|সন্ধ্যা|ভোর|शाम को|शाम|सुबह|shaam/iu.test(caption)) return 'sunset';
  if (/\b(festive|festival|celebration)\b|উৎসব|ঈদ|পূজা|त्योहार/iu.test(caption)) return 'festive';
  if (/\bminimal(ist)?\b/iu.test(caption)) return 'minimal';
  return 'day';
}
function detectBackground(caption: string, subjects: string[], variant: VectorSceneVariant): { kind: VectorBackgroundKind; explicit: boolean } {
  if (/\b(space|orbit|orbital|planet|stars?)\b|মহাকাশ|अंतरिक्ष/iu.test(caption) || subjects.includes('satellite') && subjects.includes('rocket')) return { kind: 'space', explicit: true };
  if (/\b(sea|ocean|coast|beach|shore)\b|সমুদ্রে|সমুদ্র|উপকূল|समुद्र में|समुद्र|samundar/iu.test(caption) || subjects.includes('ocean wave') || subjects.includes('whale') || subjects.includes('fishing boat')) return { kind: 'sea', explicit: true };
  if (/\b(laboratory|lab|hospital|clinic|office|interior|inside)\b|হাসপাতাল|অস্পতাল|अस्पताल|प्रयोगशाला/iu.test(caption) || subjects.includes('dna') || subjects.includes('virus') || subjects.includes('microscope') || subjects.includes('scientist')) return { kind: 'studio', explicit: true };
  if (/\b(city|urban|town)\b|শহরে|শহর|নগর|शहर में|शहर|sheher/iu.test(caption) || subjects.includes('city skyline') || subjects.includes('bazaar') || subjects.includes('crowd')) return { kind: 'city', explicit: true };
  if (/\b(farm|field|fields|crop|crops|savanna|jungle|village)\b|মাঠে|মাঠ|খেত|গ্রামে|গ্রাম|जंगल|गाँव में|गाँव|खेत|gaon/iu.test(caption) || subjects.includes('farm') || subjects.includes('rice paddy') || subjects.includes('tea garden')) return { kind: 'field', explicit: true };
  if (variant === 'night') return { kind: 'night', explicit: true };
  if (/\b(village|forest|mountain|river|garden|park)\b|গ্রাম|বন|পাহাড়|নদী/iu.test(caption)) return { kind: 'sky', explicit: true };
  return { kind: 'sky', explicit: false };
}
function clarityBoost(production: PulseVectorForgeProduction, variant: VectorSceneVariant): PulseVectorForgeProduction {
  const boosted = recolorProduction(production, variant === 'day' ? 'minimal' : variant);
  const lift = (hex: string) => {
    if (!/^#[\da-f]{6}$/i.test(hex)) return hex;
    const n = parseInt(hex.slice(1), 16);
    const ch = (v: number) => Math.round(v + (255 - v) * 0.22).toString(16).padStart(2, '0');
    return '#' + ch(n >> 16 & 255) + ch(n >> 8 & 255) + ch(n & 255);
  };
  const paths = boosted.graphic.paths.map(path => {
    const copy = structuredClone(path);
    if (copy.fill && copy.fill !== 'none') copy.fill = lift(copy.fill);
    if (copy.gradient && 'stops' in copy.gradient) copy.gradient.stops = copy.gradient.stops.map(st => ({ ...st, color: lift(st.color) }));
    else if (copy.gradient) { copy.gradient.from = lift(copy.gradient.from); copy.gradient.to = lift(copy.gradient.to); }
    for (const layer of copy.paintStack ?? []) {
      if (layer.kind === 'fill') layer.color = lift(layer.color);
      else if (layer.kind === 'gradient' && 'stops' in layer.gradient) layer.gradient.stops = layer.gradient.stops.map(st => ({ ...st, color: lift(st.color) }));
    }
    return copy;
  });
  return { ...boosted, graphic: { ...boosted.graphic, paths } };
}
function recolorProduction(production: PulseVectorForgeProduction, variant: VectorSceneVariant): PulseVectorForgeProduction {
  if (variant === 'day') return production;
  return {
    ...production,
    graphic: applyVectorSceneVariant(production.graphic, variant),
    manifest: production.manifest.map(entry => ({
      ...entry,
      ...(entry.palette ? { palette: entry.palette.map(color => variantColor(color, variant)) } : {}),
    })),
  };
}
/**
 * Direct a full staged scene from one caption/prompt, or return null when
 * the caption does not name a composable scene (the single-graphic or
 * existing treatment then stands). Zero manual intervention: parsing,
 * composition, variation and quality self-check all happen in-engine.
 */
export function directPulseVectorScene(request: PulseVectorForgeRequest): PulseVectorSceneProduction | null {
  const caption = typeof request.caption === 'string' ? request.caption.trim() : '';
  if (!caption || !(request.durationSec > 0)) return null;
  if (UNSUPPORTED_SUBJECTS.test(caption)) return null;
  const detected = detectSceneSubjects(caption);
  // Concrete subjects outrank setting-implied ones (weather/village words)
  // when the stage is full, so a named crowd is never crowded out by rain.
  const settingImplied = new Set(['rain cloud', 'house', 'sun', 'tree', 'city skyline']);
  const totalCount = detected.reduce((n, d) => n + d.count, 0);
  const ranked = totalCount <= 4 ? detected
    : [...detected].sort((a, b) => Number(settingImplied.has(a.subject)) - Number(settingImplied.has(b.subject)));
  const expanded: DetectedSubject[] = [];
  for (const entry of ranked) for (let i = 0; i < entry.count && expanded.length < 4; i++) expanded.push(entry);
  const variant = detectVariant(caption);
  const background = detectBackground(caption, detected.map(d => d.subject), variant);
  const isScene = expanded.length >= 2 || (expanded.length === 1 && (background.explicit || variant !== 'day'));
  if (!isScene) return null;
  const accent = request.accentColor && hex.test(request.accentColor) ? request.accentColor.toLowerCase() : undefined;
  const plan = composeVectorScenePlan({
    subjects: expanded.map(entry => ({
      subject: entry.subject,
      prompt: `A polished detailed ${entry.accent ? entry.accent + ' ' : ''}${entry.subject}`,
    })),
    background: background.kind,
    variant,
  });
  const backgroundProduction = productionFromDirection(
    plan.background.direction, 'background', caption, request.durationSec, 0, accent);
  if (!backgroundProduction) return null;
  const subjects: PulseVectorSceneSubject[] = [];
  for (const [index, subjectPlan] of plan.subjects.entries()) {
    const stagger = Math.min(index * 0.35, Math.max(0, request.durationSec * 0.4));
    const production = productionFromDirection(
      subjectPlan.direction, subjectPlan.subject, caption, request.durationSec, stagger, accent);
    if (!production) return null;
    // Scene grounding (Phase 6): a subject's own habitat ground slab is
    // silenced inside a staged scene — the subject stands in the scene's
    // landscape instead of on a floating strip. Single graphics keep it.
    const grounded = recolorProduction(production, variant);
    grounded.graphic = {
      ...grounded.graphic,
      paths: grounded.graphic.paths.map(path =>
        path.pathId === 'ground' || path.pathId === 'ground-strata'
          ? { ...path, appearance: { ...path.appearance, opacity: 0 } }
          : path),
    };
    // Content-crop staging: subjects are drawn on a 1000-unit canvas with
    // air around them; scale the slot so the subject itself fills its
    // staged area (cinematic framing, not a small figure in empty sky).
    const visible = grounded.graphic.paths.filter(path =>
      (path.appearance?.opacity ?? 1) > .05 && !/shadow/i.test(path.name));
    const xs = visible.flatMap(path => path.nodes.map(n => n.x));
    const ys = visible.flatMap(path => path.nodes.map(n => n.y));
    let slot = subjectPlan.slot;
    if (xs.length && ys.length) {
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const contentH = Math.max(120, maxY - minY), contentW = Math.max(120, maxX - minX);
      const boost = Math.min(1.85, 1000 / contentH, 1000 / contentW * 1.25, 106 / slot.height, 112 / slot.width, (slot.y + slot.height + 10) / slot.height);
      if (boost > 1.08) {
        const w = slot.width * boost, h = slot.height * boost;
        const cx = slot.x + slot.width / 2, bottom = slot.y + slot.height;
        slot = {
          x: Number(Math.max(-18, Math.min(118 - w, cx - w / 2 - ((minX + maxX) / 2 - 500) / 1000 * w)).toFixed(2)),
          y: Number(Math.max(-10, Math.min(114 - h, bottom - h + (1000 - maxY) / 1000 * h)).toFixed(2)),
          width: Number(w.toFixed(2)), height: Number(h.toFixed(2)),
        };
      }
    }
    subjects.push({
      subject: subjectPlan.subject,
      production: grounded,
      slot,
      zIndex: subjectPlan.zIndex,
    });
  }
  let quality = assessVectorSceneQuality({
    backgroundGraphic: backgroundProduction.graphic,
    subjects: subjects.map(s => ({ subject: s.subject, graphic: s.production.graphic, slot: s.slot })),
  });
  // Clarity repair: weak separation gets a lightening pass so subjects
  // read instantly against the background (never a muddy wash-out).
  if (!quality.ok && quality.issues.some(issue => /contrast/.test(issue))) {
    for (const subject of subjects) subject.production = clarityBoost(subject.production, variant);
    quality = assessVectorSceneQuality({
      backgroundGraphic: backgroundProduction.graphic,
      subjects: subjects.map(s => ({ subject: s.subject, graphic: s.production.graphic, slot: s.slot })),
    });
  }
  return {
    variant,
    background: { kind: background.kind, production: backgroundProduction },
    subjects,
    quality,
  };
}
/** Scene layers: background full-frame, then each subject in its staged slot,
 * every part independently animatable on its directed staggered timing. */
export function pulseVectorSceneElements(
  scene: PulseVectorSceneProduction,
  box: { x: number; y: number; width: number; height: number },
  idPrefix: string,
  baseZIndex: number,
): CanvasElement[] {
  const elements = pulseVectorForgeElements(scene.background.production, box, `${idPrefix}-bg`, baseZIndex)
    .filter(element => element.label !== 'Vector Forge / Background grade');
  scene.subjects.forEach((subject, index) => {
    const slotBox = {
      x: box.x + (subject.slot.x / 100) * box.width,
      y: box.y + (subject.slot.y / 100) * box.height,
      width: (subject.slot.width / 100) * box.width,
      height: (subject.slot.height / 100) * box.height,
    };
    elements.push(...pulseVectorForgeElements(
      subject.production, slotBox, `${idPrefix}-s${index}`, baseZIndex + 10 + index * 10));
  });
  // Coherent scene grade: the variant overlay + vignette sit above every
  // subject as their own animatable layer, not baked into the background.
  const gradePaths = scene.background.production.graphic.paths
    .filter(path => path.name.startsWith('Background grade'));
  if (gradePaths.length) {
    const gradeGraphic: VectorGraphic = { title: 'Scene grade', paths: gradePaths };
    elements.push({
      id: `${idPrefix}-grade`, type: 'image', label: 'Vector Forge / Scene grade',
      x: box.x, y: box.y, width: box.width, height: box.height,
      color: '#F4F6F8', fontSize: 30, opacity: 1, animation: 'fade', easing: 'ease-out',
      animDuration: 0.8, delay: 0, loopAnimation: 'shimmer', zIndex: baseZIndex + 90,
      vectorGraphic: gradeGraphic, imageUrl: vectorDataUrl(gradeGraphic), diagram: true,
    } satisfies CanvasElement);
  }
  return elements;
}

/** Subject names PulseCut's scene director uses for script understanding. */
export function detectSceneSubjectsForDirector(caption: string): string[] {
  if (UNSUPPORTED_SUBJECTS.test(caption)) return [];
  return detectSceneSubjects(caption).map(d => d.subject);
}
