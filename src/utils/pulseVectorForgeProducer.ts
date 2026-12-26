import {drawPerson,personFromText} from './drawingPeople';
import {D} from './sentenceDraw';
import {splitAnimatedIllustrationParts} from './illustrationPartLayers';
import {existingPainterDirection} from './pulseExistingPainterRoles';
import {editorialIsNegated} from './editorialLanguage';
import type { CanvasElement, EntranceAnimation, LoopAnimation } from '../types/studio';
import {literalHumanPoseSuffix} from './vectorHumanPose';
import { generatedArtworkFootprint } from './vectorComposition';
import { choosePulseObjectRepresentative, isDuplicatePulseScenicProp, isFixedPulseScenicPart, pulseVisualSourceMention, type PulseVisualSourceMention } from './pulseVisualObjectIdentity';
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
import {pulseNormalizedVectorDataUrl} from './pulseNormalizedSvg';
import {
  diagramElements, screenPropElements, type VectorPresentation,
} from './vectorDesignPrinciples';
import {
  applyContrastDirection, assignSemanticTokens, chooseContrastDirection, chooseSceneTemplate,
  extractDate, extractSource, extractStat, mapScene, mapSceneElements, motionDirection,
  photoFrameGraphic, semanticTokenFor, splitDividerGraphic, textTierFor,
  type ContrastDirection, type ContrastMeta, type MapStyle, type MotionDirection,
  type SceneTemplate, type TemplateChoice, type TextTier,
} from './vectorSceneTemplates';
import {
  applyVectorSceneVariant,
  assessVectorSceneQuality,
  composeVectorScenePlan,
  planVectorPrompt, extractStagedSubjects,
  variantColor,
  type VectorBackgroundKind,
  type VectorSceneQuality,
  type VectorSceneSlot,
  type VectorSceneVariant,
  type VectorStagingVariant,
} from './vectorPromptPlanner';
import { VECTOR_FORGE_BRAIN_SUBJECTS } from './vectorForgeBrain';
import {planOpenVectorComposition,requestsOpenVectorComposition} from './vectorOpenComposition';
import {planNaturalLandscape} from './vectorNaturalLandscape';
import {planEnvironmentalScene,environmentalSceneElements,isEnvironmentalSubject,type EnvironmentalScenePlan} from './vectorEnvironmentalScene';
import {
  assessVectorForgeScene, flattenVectorGraphic, isFlatVectorGraphic, planVectorForgeScene, repairSlotsForCaption,
  type CaptionSafeArea, type VectorForgePlan, type VectorForgeQc,
} from './vectorForgeIntelligence';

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
  /** Phase 8 staging principle; PulseCut-directed, deterministic default. */
  staging?: VectorStagingVariant;
  /** Phase 8 presentation principle; auto-decided from caption when absent. */
  presentation?: VectorPresentation;
  /** Phase 9 scene template; PulseCut-directed, deterministic default. */
  template?: SceneTemplate;
  /** Phase 9 contrast direction; engine-chosen when absent. */
  contrastDirection?: ContrastDirection;
  /** Phase 9 map style override. */
  mapStyle?: MapStyle;
  /** Phase 9 semantic colour tokens from the script (actor/topic identity). */
  semanticTokens?: Readonly<Record<string, string>>;
  /** Position in the script; drives alternating contrast/camera rhythm. */
  sceneIndex?: number;
  /** Earlier scene to reuse assets from when the script returns (callback). */
  callbackSceneIndex?: number;
  topicShift?: boolean;
  /** Vector Forge intelligence: previous scene signature for variety. */
  previousSceneSignature?: string;
  /** Manual staging wins over variety reframing when true. */
  manualStaging?: boolean;
  /** ChromaCraft grade awareness for palette harmony. */
  gradeLook?: string;
  gradeArcPosition?: number;
  /** Reserve caption negative-space (opt-in until sample verdict). */
  captionSafeArea?: CaptionSafeArea;
  motifSubjects?: readonly string[];
  namedPartColors?: Readonly<Record<string, string>>;
  /** Flat 2D only: solid colour, no gradients/shadows/volumetric shading.
   * Defaults to true — Vector Forge never makes 3D-looking illustration. */
  flatStyle?: boolean;
  /** Automatic PulseCut draws literal source objects, not topic proxies. */
  sourceDirected?:boolean;
}

export interface PulseVectorForgeProduction {
  subject: string;
  /** Exact matched caption mention; absent for synthetic/template background objects. */
  sourceMention?: PulseVisualSourceMention;
  /** The exact instruction PulseCut issued to Vector Forge. */
  direction: VectorDrawingDirection;
  graphic: VectorGraphic;
  /** Addressable layers, back-to-front, each with animation/timing intent. */
  manifest: readonly VectorLayerManifestEntry[];
}

/** Caption keyword -> planner subject phrase. Ordered specific-first so that,
 * for example, "light bulb" wins over "light" and "wall clock" over "clock".
 * Subjects the planner cannot draw yet simply fail planning and yield null. */
type SubjectEntry={subject:string;rx:RegExp;literal?:RegExp};
// rx keeps the established conceptual/topic aliases for design and manual
// requests. literal separates actual named objects from those proxies on
// the automatic source-directed scene path. Ordinary exact species,
// tools, vehicles and people already have concrete alias patterns.
const SUBJECTS: readonly SubjectEntry[] = [
  // Round 12: dutch windmill before wind turbine — ডাচ বায়ুকল /
  // डच पवन चक्की contain the turbine words (substring trap);
  // bare windmill/বায়ুকল still draws the 105 turbine.
  { subject: 'dutch windmill', rx: /\b(dutch windmill|traditional windmill|old windmill|stone windmill)\b|ডাচ বায়ুকল|পুরনো বায়ুকল|डच पवन चक्की/iu },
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
  // Leopard/cheetah before tiger: চিতাবাঘ contains বাঘ (substring trap).
  { subject: 'leopard', rx: /\b(leopard|leopards)\b|চিতাবাঘ|লেপার্ড|तेंदुआ/iu },
  { subject: 'cheetah', rx: /\b(cheetah|cheetahs)\b|চিতা(?!বাঘ)|चीता/iu },
  { subject: 'tiger', rx: /\b(tiger|tigers)\b|বাঘ|बाघ|baagh/iu },
  { subject: 'whale', rx: /\b(whale|whales)\b|তিমি|व्हेल/iu },
  { subject: 'eagle', rx: /\b(eagle|eagles)\b|ঈগল|गरुड़|बाज़ पक्षी|baaz pakshi/iu },
  { subject: 'fish', rx: /\b(fish|fishes)\b|মাছ|मछली|machhli/iu },
  { subject: 'bee', rx: /\b(bee|bees|honeybee)\b|মৌমাছি|मधुमक्खी|madhumakkhi/iu },
  { subject: 'snake', rx: /\b(snake|snakes|cobra)\b|সাপ|সাপের|साँप|saanp/iu },
  { subject: 'cow', rx: /\b(cow|cows|cattle)\b|গরু|गाय|gaay/iu },
  { subject: 'goat', rx: /\b(goat|goats)\b|ছাগল|बकरी|bakri/iu },
  // Hippo before horse: दरियाई घोड़ा contains घोड़ा (substring trap).
  { subject: 'hippo', rx: /\b(hippo|hippos|hippopotamus)\b|জলহস্তী|दरियाई घोड़ा/iu },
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
  // VectorForge brain subjects (2026-12-24): beyond the 105 families,
  // decomposed and drawn by vectorForgeBrain via planVectorPrompt.
  { subject: 'hot dog cart', rx: /\b(hot ?dog (cart|stand))\b|হট ডগ কার্ট|हॉट डॉग कार्ट/iu },
  { subject: 'dog', rx: /\b(dog|dogs|puppy|puppies)\b|কুকুর|कुत्ता|kutta/iu },
  { subject: 'cat', rx: /\b(cat|cats|kitten)\b|বিড়াল|बिल्ली|billi/iu },
  { subject: 'fennec fox', rx: /\b(fennec fox|fennec)\b|ফেনেক শিয়াল|ফেনেক|फेनेक लोमड़ी|फेनेक/iu }, // round 20: before fox (শিয়াল/लोमड़ी inside)
  { subject: 'fox', rx: /\b(fox|foxes)\b|শিয়াল|लोमड़ी|lomdi/iu },
  { subject: 'lion', rx: /\b(lion|lions)\b|সিংহ|शेर|sher/iu },
  { subject: 'red panda', rx: /\b(red panda|red pandas)\b|লাল পান্ডা|लाल पांडा/iu },
  { subject: 'panda', rx: /\b(panda|pandas)\b|পান্ডা|पांडा/iu },
  { subject: 'bear', rx: /\b(bear|bears)\b|ভালুক|भालू|bhalu/iu },
  { subject: 'rabbit', rx: /\b(rabbit|rabbits|bunny)\b|খরগোশ|खरगोश|khargosh/iu },
  // Round 7: warthog before pig (বুনো শূকর contains শূকর).
  { subject: 'warthog', rx: /\b(warthog|warthogs|wild boar)\b|বুনো শূকর|জংলি শূকর|जंगली सूअर/iu },
  { subject: 'pig', rx: /\b(pig|pigs|piglet)\b|শূকর|सूअर|suar/iu },
  { subject: 'sheep', rx: /\b(sheep|lamb)\b|ভেড়া|भेड़|bhed/iu },
  { subject: 'zebra', rx: /\b(zebra|zebras)\b|জেব্রা|ज़ेब्रा/iu },
  { subject: 'kangaroo', rx: /\b(kangaroo|kangaroos)\b|ক্যাঙ্গারু|कंगारू/iu },
  { subject: 'penguin', rx: /\b(penguin|penguins)\b|পেঙ্গুইন|पेंगुइन/iu },
  { subject: 'owl', rx: /\b(owl|owls)\b|পেঁচা|उल्लू|ullu/iu },
  { subject: 'duck', rx: /\b(duck|ducks|duckling)\b|হাঁস|बत्तख|battakh/iu },
  { subject: 'hen', rx: /\b(hen|chicken|rooster)\b|মুরগি|मुर्गी|murgi/iu },
  { subject: 'parrot', rx: /\b(parrot|parrots)\b|টিয়া|तोता|tota/iu },
  { subject: 'peacock', rx: /\b(peacock|peacocks)\b|ময়ূর|मोर|mor/iu },
  { subject: 'flamingo', rx: /\b(flamingo|flamingos)\b|ফ্ল্যামিঙ্গো/iu },
  { subject: 'frog', rx: /\b(frog|frogs|toad)\b|ব্যাঙ|मेंढक|mendhak/iu },
  { subject: 'turtle', rx: /\b(turtle|turtles|tortoise)\b|কচ্ছপ|कछुआ|kachhua/iu },
  { subject: 'octopus', rx: /\b(octopus)\b|অক্টোপাস|ऑक्टोपस/iu },
  { subject: 'crab', rx: /\b(crab|crabs)\b|কাঁকড়া|केकड़ा|kekda/iu },
  { subject: 'snail', rx: /\b(snail|snails)\b|শামুক|घोंघा|ghongha/iu },
  { subject: 'jellyfish', rx: /\b(jellyfish)\b|জেলিফিশ/iu },
  { subject: 'dolphin', rx: /\b(dolphin|dolphins)\b|ডলফিন|डॉल्फ़िन/iu },
  { subject: 'shark', rx: /\b(shark|sharks)\b|হাঙর|शार्क/iu },
  { subject: 'umbrella', rx: /\b(umbrella|umbrellas)\b|ছাতা|छाता|chhata/iu },
  { subject: 'bicycle', rx: /\b(bicycle|bicycles|bike|cycling)\b|সাইকেল|साइकिल|cycle/iu },
  { subject: 'guitar', rx: /\b(guitar|guitars)\b|গিটার|गिटार/iu },
  { subject: 'chair', rx: /\b(chair|chairs|armchair)\b|চেয়ার|कुर्सी|kursi/iu },
  { subject: 'teapot', rx: /\b(teapot|kettle)\b|কেটলি|केतली|ketli/iu },
  { subject: 'backpack', rx: /\b(backpack|school bag|rucksack)\b|স্কুল ব্যাগ|स्कूल बैग/iu },
  { subject: 'kite', rx: /\b(kite|kites)\b|ঘুড়ি|पतंग|patang/iu },
  { subject: 'tent', rx: /\b(tent|tents|camping)\b|তাঁবু|तंबू|tambu/iu },
  { subject: 'candle', rx: /\b(candle|candles)\b|মোমবাতি|मोमबत्ती|mombatti/iu },
  { subject: 'mushroom', rx: /\b(mushroom|mushrooms)\b|মাশরুম|मशरूम/iu },
  { subject: 'cactus', rx: /\b(cactus)\b|ক্যাকটাস|कैक्टस/iu },
  // Round 9 brain subjects. Order matters: cauliflower before
  // flower (ফুলকপি contains ফুল), traffic light before car
  // (its regex claims bare "traffic").
  { subject: 'cauliflower', rx: /\b(cauliflower|cauliflowers)\b|ফুলকপি|फूलगोभी/iu },
  { subject: 'traffic light', rx: /\b(traffic light|traffic signal|stoplight)\b|ট্রাফিক লাইট|ट्रैफिक लाइट/iu },
  { subject: 'walrus', rx: /\b(walrus|walruses)\b|ওয়ালরাস|वालरस/iu },
  { subject: 'puffin', rx: /\b(puffin|puffins)\b|পাফিন|पफिन/iu },
  { subject: 'forklift', rx: /\b(forklift|forklifts|fork lift)\b|ফর্কলিফ্ট|फोर्कलिफ्ट/iu },
  { subject: 'watering can', rx: /\b(watering can|watering pot)\b|ঝারি|हज़ारा|हज़ारे/iu },
  { subject: 'parachute', rx: /\b(parachute|parachutes)\b|প্যারাশুট|पैराशूट/iu },
  // Round 10 brain subjects. Order matters: grandfather clock
  // before wall clock (ঘড়ি), ঠেলাগাড়ি before car (গাড়ি).
  { subject: 'grandfather clock', rx: /\b(grandfather clock|longcase clock)\b|দাদু ঘড়ি|दादा घड़ी/iu },
  { subject: 'ferris wheel', rx: /\b(ferris wheel|big wheel|observation wheel)\b|নাগরদোলা|झूला चक्र/iu },
  { subject: 'wheelbarrow', rx: /\b(wheelbarrow|wheel barrow)\b|ঠেলাগাড়ি|ठेला|ठेले/iu },
  { subject: 'bulldozer', rx: /\b(bulldozer|dozer)\b|বুলডোজার|बुलडोज़र/iu },
  { subject: 'moose', rx: /\b(moose)\b|মুস|मूस/iu },
  { subject: 'kiwi', rx: /\b(kiwi bird|kiwi)\b|কিউই পাখি|কিউই|कीवी/iu },
  { subject: 'eggplant', rx: /\b(eggplant|aubergine|brinjal)\b|বেগুন|बैंगन/iu },
  // Round 11 brain subjects. Order matters: road roller before
  // car (রাস্তা/सड़क), watermill before wind turbine is moot
  // (জলকল/पनचक्की are their own words), reindeer before deer.
  { subject: 'reindeer', rx: /\b(reindeer|caribou)\b|বল্গাহরিণ|बारहसिंगा/iu },
  { subject: 'pangolin', rx: /\b(pangolin|pangolins)\b|প্যাঙ্গোলিন|पैंगोलिन/iu },
  { subject: 'road roller', rx: /\b(road roller|steamroller|steam roller)\b|রোড রোলার|रोड रोलर/iu },
  { subject: 'airship', rx: /\b(airship|blimp|zeppelin|dirigible)\b|এয়ারশিপ|हवाई पोत/iu },
  { subject: 'saxophone', rx: /\b(saxophone|saxophones)\b|স্যাক্সোফোন|सैक्सोफोन/iu },
  { subject: 'watermill', rx: /\b(watermill|water mill)\b|জলকল|পানিকল|पनचक्की/iu },
  // Round 12 brain subjects. Order matters: cable car before car
  // (গাড়ি/गाड़ी), snowplow before truck/car, anteater's
  // পিঁপড়েখেকো is not the ant পিঁপড়ে.
  { subject: 'anteater', rx: /\b(anteater|anteaters|ant eater|giant anteater)\b|পিঁপড়েখেকো|चींटीखोर/iu },
  { subject: 'narwhal', rx: /\b(narwhal|narwhals)\b|নারহোয়াল|नारव्हाल/iu },
  { subject: 'snowplow', rx: /\b(snowplow|snowplows|snow plow|snowplough|snow plough)\b|তুষার লাঙল|বরফ সরানো গাড়ি|बर्फ़ हल/iu },
  { subject: 'cable car', rx: /\b(cable car|cable cars|gondola lift|aerial tramway)\b|কেবল কার|केबल कार/iu },
  { subject: 'violin', rx: /\b(violin|violins|fiddle)\b|বেহালা|वायलिन/iu },
  // Round 13 brain subjects. Order matters: dump truck before
  // truck/car (ডাম্প ট্রাক contains ট্রাক), greenhouse is not a
  // house (\bhouse\b never matches inside it), harp is not sharp.
  { subject: 'alpaca', rx: /\b(alpaca|alpacas)\b|আলপাকা|अल्पाका/iu },
  { subject: 'axolotl', rx: /\b(axolotl|axolotls)\b|অ্যাক্সোলটল|एक्सोलोटल/iu },
  { subject: 'dump truck', rx: /\b(dump truck|dump trucks|tipper truck|dumper truck)\b|ডাম্প ট্রাক|डंप ट्रक/iu },
  { subject: 'harp', rx: /\b(harp|harps)\b|হার্প|हार्प/iu },
  { subject: 'accordion', rx: /\b(accordion|accordions|squeezebox)\b|অ্যাকর্ডিয়ন|अकॉर्डियन/iu },
  { subject: 'greenhouse', rx: /\b(greenhouse|greenhouses|glasshouse)\b|গ্রিনহাউস|ग्रीनहाउस|काँचघर/iu },
  // Round 14 brain subjects. Order matters: tow truck before
  // truck/car (টো ট্রাক contains ট্রাক), carousel is not a car
  // (\bcar\b never matches inside it), capybara/quokka own words.
  { subject: 'capybara', rx: /\b(capybara|capybaras)\b|ক্যাপিবারা|कैपीबारा/iu },
  { subject: 'quokka', rx: /\b(quokka|quokkas)\b|কোয়োকা|क्वोका/iu },
  { subject: 'tow truck', rx: /\b(tow truck|tow trucks|wrecker|breakdown truck)\b|টো ট্রাক|टो ट्रक/iu },
  { subject: 'banjo', rx: /\b(banjo|banjos)\b|ব্যাঞ্জো|बैंजो/iu },
  { subject: 'carousel', rx: /\b(carousel|carousels|merry-go-round|merry go round)\b|ক্যারোসেল|মেরি-গো-রাউন্ড|कैरोसेल|मेरी-गो-राउंड/iu },
  { subject: 'igloo', rx: /\b(igloo|igloos)\b|ইগলু|इग्लू/iu },
  { subject: 'wombat', rx: /\b(wombat|wombats)\b|ওমব্যাট|वॉम्बैट/iu },
  { subject: 'leafy seadragon', rx: /\b(leafy sea ?dragon|sea ?dragon)\b|পাতা সিড্রাগন|सिड्रैगन|पत्ती सीड्रैगन/iu },
  { subject: 'concrete pump', rx: /\b(concrete pump|boom pump)\b|কংক্রিট পাম্প|कंक्रीट पंप/iu },
  { subject: 'mandolin', rx: /\b(mandolin|mandolins)\b|ম্যান্ডোলিন|मैंडोलिन/iu },
  { subject: 'bumper car', rx: /\b(bumper car|dodgem)\b|বাম্পার কার|बम्पर कार/iu },
  { subject: 'teepee', rx: /\b(teepee|tipi|tepee)\b|টিপি|टीपी/iu },
  // Round 16 brain subjects. Order matters: go-kart/asphalt
  // paver before car/truck (গাড়ি/गाड़ी traps), ukulele is not
  // a guitar, yurt is not a tent.
  { subject: 'aardvark', rx: /\b(aardvarks?)\b|আর্ডভার্ক|आर्डवार्क/iu },
  { subject: 'cuttlefish', rx: /\b(cuttlefish)\b|কাটলফিশ|कटलफिश/iu },
  { subject: 'asphalt paver', rx: /\b(asphalt paver|road paver|paving machine)\b|অ্যাসফল্ট পেভার|रাস্তা পাকা করার মেশিন|अस्फाल्ट पेवर|सड़क बनाने की मशीन/iu },
  { subject: 'ukulele', rx: /\b(ukulele|ukuleles|uke)\b|উকুলেলে|उकुलेले/iu },
  { subject: 'go-kart', rx: /\b(go-?karts?)\b|গো-কার্ট|গো কার্ট|गो-कार्ट|गो कार्ट/iu },
  { subject: 'yurt', rx: /\b(yurts?|ger)\b|ইয়ুর্ট|यर्ट/iu },
  // Round 17 brain subjects. Order matters: numbat before bat
  // is moot (\bbat\b never matches inside numbat), motor grader
  // /snowmobile before car/truck/phone words, roundhouse before
  // house, harmonica is not a saxophone.
  { subject: 'numbat', rx: /\b(numbats?|banded anteater)\b|নামবাট|नंबैट/iu },
  { subject: 'squid', rx: /\b(squids?)\b|স্কুইড|स्क्विड/iu },
  { subject: 'motor grader', rx: /\b(motor grader|road grader|grader)\b|মোটর গ্রেডার|मोटर ग्रेडर/iu },
  { subject: 'harmonica', rx: /\b(harmonicas?|mouth organ)\b|হারমোনিকা|মাউথ অর্গান|हारमोनिका/iu },
  { subject: 'snowmobile', rx: /\b(snowmobiles?|snow scooter)\b|স্নোমোবাইল|स्नो मोबाइल/iu },
  { subject: 'roundhouse', rx: /\b(roundhouse|railway roundhouse)\b|রাউন্ডহাউস|राउंडहाउस/iu },
  // Round 18 brain subjects. Order matters: combine harvester
  // before tractor/car words, jet ski is not a scooter, water
  // tower before tower/house words, concertina is not an accordion.
  { subject: 'echidna', rx: /\b(echidnas?|spiny anteater)\b|একিডনা|एकिडना/iu },
  { subject: 'nautilus', rx: /\b(nautilus|chambered nautilus)\b|নটিলাস|नॉटिलस/iu },
  { subject: 'combine harvester', rx: /\b(combine harvester|harvester machine)\b|কম্বাইন হারভেস্টার|कंबाइन हार्वेस्टर/iu },
  { subject: 'concertina', rx: /\b(concertinas?)\b|কনসার্টিনা|कॉन्सर्टिना/iu },
  { subject: 'jet ski', rx: /\b(jet ?ski|personal watercraft)\b|জেট স্কি|जेट स्की/iu },
  { subject: 'water tower', rx: /\b(water ?tower)\b|পানির টাওয়ার|জলের ট্যাংক|पानी की टंकी|वाटर टावर/iu },
  // Round 19 brain subjects. Order matters: snow groomer before
  // snowmobile/car words, grain silo before house/tower words,
  // hurdy-gurdy is not a guitar.
  { subject: 'okapi', rx: /\b(okapis?)\b|ওকাপি|ओकापी/iu },
  { subject: 'mudskipper', rx: /\b(mud ?skippers?)\b|মাডস্কিপার|मडस्किपर/iu },
  { subject: 'snow groomer', rx: /\b(snow groomer|piste basher|snowcat)\b|স্নো গ্রুমার|পিস্ট বাশার|स्नो ग्रूमर|पिस्ट बाशर/iu },
  { subject: 'hurdy-gurdy', rx: /\b(hurdy[- ]gurdy)\b|হার্ডি-গার্ডি|हर्डी-गर्डी/iu },
  { subject: 'hovercraft', rx: /\b(hovercraft|air cushion vehicle)\b|হোভারক্রাফট|होवरक्राफ्ट/iu },
  { subject: 'grain silo', rx: /\b(grain silo)\b|শস্য সাইলো|अनाज साइलो/iu },
  // Round 20 brain subjects. Order matters: road sweeper before
  // car/road words below, cherry picker is not a crane, kalimba's
  // thumb piano is not a piano.
  { subject: 'tapir', rx: /\b(tapirs?|malayan tapir)\b|টাপির|टापिर/iu },
  { subject: 'road sweeper', rx: /\b(road sweeper|street sweeper|sweeper truck)\b|রোড সুইপার|রাস্তা পরিষ্কারের গাড়ি|रोड स्वीपर|सड़क सफ़ाई गाड़ी/iu },
  { subject: 'cherry picker', rx: /\b(cherry picker|boom lift|aerial lift)\b|চেরি পিকার|चेरी पिकर/iu },
  { subject: 'dulcimer', rx: /\b(hammered dulcimer|dulcimer)\b|ডালসিমার|डलसीमर/iu },
  { subject: 'kalimba', rx: /\b(kalimba|thumb piano)\b|কালিম্বা|कलिंबा/iu },
  // Round 21 brain subjects. Order matters: water truck before
  // truck/car below, scissor lift is not scissors, serval is
  // not a cheetah, steelpan's steel drum is not a drum kit.
  { subject: 'binturong', rx: /\b(binturong|bearcat)\b|বিণ্টুরং|बिंटुरोंग/iu },
  { subject: 'serval', rx: /\b(serval)\b|সার্ভাল|सर्वाल/iu },
  { subject: 'water truck', rx: /\b(water truck|water tanker|tanker truck)\b|পানির ট্রাক|জলের ট্রাক|पानी का ट्रक|वाटर ट्रक/iu },
  { subject: 'scissor lift', rx: /\b(scissor lift|scissor platform)\b|সিজার লিফট|सीज़र लिफ्ट|कैंची लिफ्ट/iu },
  { subject: 'erhu', rx: /\b(erhu)\b|এরহু|एरहू/iu },
  { subject: 'steelpan', rx: /\b(steelpan|steel pan|steel drum)\b|স্টিলপ্যান|স্টিল প্যান|स्टीलपैन/iu },
  // Round 22 brain subjects. Order matters: vacuum truck before
  // truck/car below, telehandler is not a forklift/crane, cajon
  // box drum is not a drum kit.
  { subject: 'fossa', rx: /\b(fossa)\b|ফোসা|फोसा/iu },
  { subject: 'caracal', rx: /\b(caracal|desert lynx)\b|কারাকাল|काराकल/iu },
  { subject: 'vacuum truck', rx: /\b(vacuum truck|vacuum tanker|hydrovac truck|sewer vacuum truck)\b|ভ্যাকুয়াম ট্রাক|वैक्यूम ट्रक/iu },
  { subject: 'telehandler', rx: /\b(telehandler|telescopic handler|reach forklift)\b|টেলিহ্যান্ডলার|टेलीहैंडलर/iu },
  { subject: 'shamisen', rx: /\b(shamisen)\b|শামিসেন|शमिसेन/iu },
  { subject: 'cajon', rx: /\b(cajón|cajon|box drum)\b|কাহোন|काहोन/iu },
  // Round 23 brain subjects. Order matters: hydro excavator
  // before excavator below, rough-terrain crane before crane
  // truck, civet/margay are not cats.
  { subject: 'civet', rx: /\b(civets?|african civet)\b|সিভেট|सिवेट/iu },
  { subject: 'margay', rx: /\b(margays?)\b|মার্গে|मारगे/iu },
  { subject: 'hydro excavator', rx: /\b(hydro excavator|hydrovac excavator|hydro excavation truck)\b|হাইড্রো এক্সকাভেটর|हाइड्रो एक्सकेवेटर/iu },
  { subject: 'rough-terrain crane', rx: /\b(rough[- ]terrain crane|rt crane)\b|রাফ[- ]টেরেইন ক্রেন|रफ-टेरेन क्रेन/iu },
  { subject: 'koto', rx: /\b(koto)\b|কোতো|कोतो/iu },
  { subject: 'djembe', rx: /\b(djembe|jembe)\b|জেম্বে|जेम्बे/iu },
  // Round 24 brain subjects. Order matters: crawler crane
  // before crane truck, suction dredger is not a vacuum truck,
  // genet/ocelot are not cats, conga is not a drum kit.
  { subject: 'genet', rx: /\b(genets?|common genet)\b|জেনেট|जेनेट/iu },
  { subject: 'ocelot', rx: /\b(ocelots?)\b|ওসেলট|ओसेलॉट/iu },
  { subject: 'crawler crane', rx: /\b(crawler crane|lattice boom crane)\b|ক্রলার ক্রেন|क्रॉलर क्रेन/iu },
  { subject: 'suction dredger', rx: /\b(cutter suction dredger|suction dredger|dredger)\b|সাকশন ড্রেজার|सक्शन ड्रेजर/iu },
  { subject: 'conga', rx: /\b(conga drum|congas?|tumbadora)\b|কঙ্গা|कोंगा/iu },
  { subject: 'gayageum', rx: /\b(gayageum|kayagum)\b|গায়াগেউম|गायागुम/iu },
  // Round 31+32 brain subjects. Order matters: laden/empty
  // container handlers before reach stacker's bare "container
  // handler" below, marbled/bay/rusty/flat-headed cats before
  // cat, TBM/roadheader are not excavators, krar/masenqo/
  // likembe/soku are not harp/banjo.
  { subject: 'rusty-spotted cat', rx: /\b(rusty[- ]spotted cat)\b|মরচে-দাগি বিড়াল|जंग-धब्बेदार बिल्ली/iu },
  { subject: 'flat-headed cat', rx: /\b(flat[- ]headed cat)\b|চ্যাপ্টা-মাথা বিড়াল|चपटे सिर वाली बिल्ली/iu },
  { subject: 'marbled cat', rx: /\b(marbled cat)\b|মার্বেল-দাগি বিড়াল|संगमरमरी बिल्ली/iu },
  { subject: 'bay cat', rx: /\b(bay cat|borneo bay cat)\b|খয়েরি বিড়াল|खैरी बिल्ली/iu },
  { subject: 'empty container handler', rx: /\b(empty container handler|empty handler)\b|খালি কন্টেইনার হ্যান্ডলার|खाली कंटेनर हैंडलर/iu },
  { subject: 'laden container handler', rx: /\b(laden container handler|laden handler|loaded container handler)\b|লোডেড কন্টেইনার হ্যান্ডলার|लदा कंटेनर हैंडलर/iu },
  { subject: 'roadheader', rx: /\b(roadheader|road header)\b|রোডহেডার|रोडहेडर/iu },
  { subject: 'tunnel boring machine', rx: /\b(tunnel boring machine|tunnel borer)\b|টানেল বোরিং মেশিন|सुरंग बोरिंग मशीन/iu },
  { subject: 'likembe', rx: /\b(likembe|dikembe)\b|লিকেম্বে|लिकेम्बे/iu },
  { subject: 'soku', rx: /\b(soku)\b|সোকু|सोकु/iu },
  { subject: 'krar', rx: /\b(krar)\b|ক্রার|क्रार/iu },
  { subject: 'masenqo', rx: /\b(masenqo|masenko)\b|মাসেনকো|मासेंको/iu },
  // Round 25 brain subjects. Order matters: bucket-wheel
  // excavator before excavator below, reach stacker is not a
  // telehandler, kinkajou/jaguarundi are not cats/bears.
  { subject: 'kinkajou', rx: /\b(kinkajous?|honey bear)\b|কিঙ্কাজু|किंकाजू/iu },
  { subject: 'jaguarundi', rx: /\b(jaguarundis?)\b|জাগুয়ারুন্ডি|जगुआरुंडी/iu },
  { subject: 'reach stacker', rx: /\b(reach stacker|container handler)\b|রিচ স্ট্যাকার|रीच स्टैकर/iu },
  { subject: 'bucket-wheel excavator', rx: /\b(bucket[- ]wheel excavator)\b|বাকেট[- ]হুইল এক্সকাভেটর|बकेट[- ]व्हील एक्सकेवेटर/iu },
  { subject: 'berimbau', rx: /\b(berimbaus?)\b|বেরিম্বাউ|बेरिंबाउ/iu },
  { subject: 'geomungo', rx: /\b(geomungo|komungo)\b|গেওমুঙ্গো|गेओमुंगो/iu },
  // Round 26 brain subjects. Order matters: dragline excavator
  // before excavator below, straddle carrier is not a crane,
  // tayra/oncilla are not cats/otters, kora/balafon not harp/drum.
  { subject: 'tayra', rx: /\b(tayras?)\b|টায়রা|टायरा/iu },
  { subject: 'oncilla', rx: /\b(oncillas?|little spotted cat)\b|অনসিলা|ऑनसिला|ऑन्सिला/iu },
  { subject: 'straddle carrier', rx: /\b(straddle ?carrier)\b|স্ট্র্যাডল ক্যারিয়ার|स्ट्रैडल कैरियर/iu },
  { subject: 'dragline excavator', rx: /\b(dragline excavator|dragline)\b|ড্র্যাগলাইন( এক্সকাভেটর)?|ड्रैगलाइन( एक्सकेवेटर)?/iu },
  { subject: 'kora', rx: /\b(kora)\b|কোরা|कोरा/iu },
  { subject: 'balafon', rx: /\b(balafons?)\b|বালাফন|बालाफ़ोन|बालाफोन/iu },
  // Round 27 brain subjects. Order matters: gantry crane is not
  // a straddle carrier, rope shovel before excavator below,
  // olinguito/kodkod are not cats/raccoons, ngoni/mbira not harp.
  { subject: 'olinguito', rx: /\b(olinguito)\b|অলিঙ্গুইতো|ओलिंगुइतो/iu },
  { subject: 'kodkod', rx: /\b(kodkod|guina)\b|কডকড|कोडकोड/iu },
  { subject: 'rubber-tyred gantry crane', rx: /\b(rubber[- ]tyred gantry crane|rubber[- ]tired gantry crane|rtg crane|gantry crane)\b|রাবার-টায়ার গ্যান্ট্রি ক্রেন|গ্যান্ট্রি ক্রেন|रबर-टायर गैंट्री क्रेन|गैंट्री क्रेन/iu },
  { subject: 'rope shovel', rx: /\b(rope shovel|electric rope shovel|mining shovel)\b|রোপ শোভেল|रोप शॉवेल/iu },
  { subject: 'ngoni', rx: /\b(ngoni)\b|ঙোনি|न्गोनी/iu },
  { subject: 'mbira', rx: /\b(mbira)\b|এমবিরা|एम्बिरा/iu },
  // Round 28 brain subjects. Order matters: terminal tractor
  // before tractor below, bucket chain excavator before
  // excavator below, pampas cat is not a house cat, olingo is
  // not the olinguito, xalam/sansa are not harp/mbira.
  { subject: 'olingo', rx: /\b(olingo)\b|অলিঙ্গো|ओलिंगो/iu },
  { subject: 'pampas cat', rx: /\b(pampas cat|colocolo)\b|পাম্পাস বিড়াল|पम्पास बिल्ली/iu },
  { subject: 'terminal tractor', rx: /\b(terminal tractor|yard hostler|yard tractor|shunt truck)\b|টার্মিনাল ট্রাক্টর|टर्मिनल ट्रैक्टर/iu },
  { subject: 'bucket chain excavator', rx: /\b(bucket[- ]chain excavator|chain excavator)\b|বাকেট চেইন এক্সকাভেটর|बकेट चेन एक्सकेवेटर/iu },
  { subject: 'xalam', rx: /\b(xalam|khalam)\b|জালাম|ख़ालाम/iu },
  { subject: 'sansa', rx: /\b(sansa)\b|সানসা|सांसा/iu },
  // Round 29 brain subjects. Order matters: mobile harbour crane
  // before crane truck below, continuous miner is not an
  // excavator, geoffroy's cat is not a house cat, ringtail is not
  // a raccoon, akonting/kundi are not harp/banjo.
  { subject: 'ringtail', rx: /\b(ringtails?|ring-tailed cat|cacomistle)\b|রিংটেইল|रिंगटेल/iu },
  { subject: "geoffroy's cat", rx: /\b(geoffroy'?s cat|geoffroy cat)\b|জিওফ্রে বিড়াল|जियोफ्रे बिल्ली/iu },
  { subject: 'mobile harbour crane', rx: /\b(mobile harbou?r crane|harbou?r crane)\b|মোবাইল হারবার ক্রেন|मोबाइल हार्बर क्रेन/iu },
  { subject: 'continuous miner', rx: /\b(continuous miner)\b|কন্টিনিউয়াস মাইনার|कंटीन्यूअस माइनर/iu },
  { subject: 'akonting', rx: /\b(akonting|ekonting)\b|আকোন্টিং|अकोंटिंग/iu },
  { subject: 'kundi', rx: /\b(kundi)\b|কুন্ডি|कुंडी/iu },
  // Round 30 brain subjects. Order matters: andean/fishing cats
  // before cat below, STS crane before crane truck, longwall
  // shearer is not a continuous miner, bolon/seperewa not harp.
  { subject: 'andean mountain cat', rx: /\b(andean mountain cat|andean cat)\b|আন্দিয়ান পাহাড়ি বিড়াল|एंडियन पहाड़ी बिल्ली/iu },
  { subject: 'fishing cat', rx: /\b(fishing cat)\b|মেছো বিড়াল|ফিশিং ক্যাট|मछुआ बिल्ली/iu },
  { subject: 'ship-to-shore crane', rx: /\b(ship[- ]to[- ]shore crane|sts crane|quayside crane)\b|শিপ-টু-শোর ক্রেন|शिप-टू-शोर क्रेन/iu },
  { subject: 'longwall shearer', rx: /\b(longwall shearer)\b|লংওয়াল শিয়ারার|लॉन्गवॉल शियरर/iu },
  { subject: 'bolon', rx: /\b(bolon|bolombata)\b|বোলোন|बोलोन/iu },
  { subject: 'seperewa', rx: /\b(seperewa)\b|সেপেরেওয়া|सेपेरेवा/iu },
  { subject: 'flower', rx: /\b(flower|flowers|tulip|rose)\b|ফুল|फूल|phool/iu },
  { subject: 'sunflower', rx: /\b(sunflower|sunflowers)\b|সূর্যমুখী|सूरजमुखी/iu },
  { subject: 'apple', rx: /\b(apple|apples)\b|আপেল|सेब|seb/iu },
  { subject: 'banana', rx: /\b(banana|bananas)\b|কলা|केला|kela/iu },
  { subject: 'mango', rx: /\b(mango|mangoes)\b|আম(?!ার|রা|ি|াকে|াদের)|आम|aam/iu },
  { subject: 'pineapple', rx: /\b(pineapple|pineapples)\b|আনারস|अनानास|ananas/iu },
  { subject: 'grapes', rx: /\b(grapes|grape)\b|আঙুর|अंगूर|angoor/iu },
  { subject: 'strawberry', rx: /\b(strawberry|strawberries)\b|স্ট্রবেরি|स्ट्रॉबेरी/iu },
  // Round 5 brain subjects. Order matters: ice cream van before
  // ice cream (a cone is not a van), police car before car/গাড়ি.
  { subject: 'ice cream van', rx: /\b(ice ?cream (van|truck))\b|আইসক্রিম ভ্যান|आइसक्रीम वैन/iu },
  { subject: 'police car', rx: /\b(police car|police vehicle)\b|পুলিশের গাড়ি|पुलिस गाड़ी|police gaadi/iu },
  { subject: 'gorilla', rx: /\b(gorilla|gorillas)\b|গরিলা|गोरिल्ला/iu },
  { subject: 'rhinoceros', rx: /\b(rhinoceros|rhino|rhinos)\b|গণ্ডার|गैंडा|gainda/iu },
  { subject: 'toucan', rx: /\b(toucan|toucans)\b|টুকান|टूकन/iu },
  { subject: 'bat', rx: /\b(bat|bats)\b|বাদুড়|चमगादड़|chamgadar/iu },
  // Round 6 brain subjects (leopard before cheetah: চিতাবাঘ contains
  // চিতা; cement mixer before truck below; hippo swimming pose).
  { subject: 'meerkat', rx: /\b(meerkat|meerkats)\b|মিরক্যাট|मीरकैट/iu },
  { subject: 'cement mixer', rx: /\b(cement mixer|concrete mixer)\b|সিমেন্ট মিক্সার|सीमेंट मिक्सर/iu },
  { subject: 'excavator', rx: /\b(excavator|excavators|digger)\b|এক্সকাভেটর|खुदाई मशीन/iu },
  // Round 7 brain subjects. Porcupine BN/HI use the transliterated
  // name: সজারু/साही already name the hedgehog in this table, and
  // stealing them would break hedgehog captions.
  { subject: 'garbage truck', rx: /\b(garbage truck|rubbish truck|trash truck)\b|আবর্জনার ট্রাক|ময়লার গাড়ি|कचरा ट्रक/iu },
  { subject: 'sewing machine', rx: /\b(sewing machine)\b|সেলাই মেশিন|सिलाई मशीन/iu },
  { subject: 'typewriter', rx: /\b(typewriter|typewriters)\b|টাইপরাইটার|टाइपराइटर/iu },
  { subject: 'porcupine', rx: /\b(porcupine|porcupines)\b|পর্কুপাইন|काँटेदार साही|पॉर्क्यूपाइन/iu },
  { subject: 'chameleon', rx: /\b(chameleon|chameleons)\b|গিরগিটি|गिरगिट/iu },
  { subject: 'pumpkin', rx: /\b(pumpkin|pumpkins)\b|কুমড়ো|कद्दू/iu },
  { subject: 'corn', rx: /\b(corn|corn cob|maize)\b|ভুট্টা|मक्का/iu },
  // Round 8 brain subjects (crane truck before truck/car below;
  // bare "crane" stays the bird; coconut নারকেল is not banana কলা).
  { subject: 'crane truck', rx: /\b(crane truck|mobile crane|crane lorry)\b|ক্রেন ট্রাক|क्रेन ट्रक/iu },
  { subject: 'platypus', rx: /\b(platypus|platypuses)\b|প্লাটিপাস|प्लेटिपस/iu },
  { subject: 'pelican', rx: /\b(pelican|pelicans)\b|পেলিক্যান|গগণবেড়|पेलेकन/iu },
  { subject: 'gramophone', rx: /\b(gramophone|phonograph)\b|গ্রামোফোন|ग्रामोफोन/iu },
  { subject: 'lantern', rx: /\b(lantern|lanterns|hurricane lantern)\b|লণ্ঠন|হারিকেন|लालटेन/iu },
  { subject: 'coconut', rx: /\b(coconut|coconuts)\b|নারকেল|নারিকেল|नारियल/iu },
  { subject: 'broccoli', rx: /\b(broccoli)\b|ব্রকলি|ब्रोकली/iu },
  { subject: 'ice cream', rx: /\b(ice ?cream)\b|আইসক্রিম|आइसक्रीम/iu },
  { subject: 'cupcake', rx: /\b(cupcake|cupcakes|muffin)\b|কাপকেক/iu },
  { subject: 'watermelon', rx: /\b(watermelon|watermelons)\b|তরমুজ|तरबूज|tarbooz/iu },
  { subject: 'crocodile', rx: /\b(crocodile|crocodiles|alligator)\b|কুমির|मगरमच्छ|magarmachh/iu },
  { subject: 'spider', rx: /\b(spider|spiders|web)\b|মাকড়সা|मकड़ी|makdi/iu },
  { subject: 'ant', rx: /\b(ant|ants)\b|পিঁপড়ে|পিঁপড়া|चींटी|cheenti/iu },
  { subject: 'ladybug', rx: /\b(ladybug|ladybird)\b|লেডিবাগ/iu },
  { subject: 'dragonfly', rx: /\b(dragonfly|dragonflies)\b|ফড়িং|ड्रैगनफ़्लाई/iu },
  { subject: 'bus', rx: /\b(bus|buses)\b|বাস|बस/iu },
  { subject: 'helicopter', rx: /\b(helicopter|helicopters|chopper)\b|হেলিকপ্টার|हेलीकॉप्टर/iu },
  { subject: 'fire truck', rx: /\b(fire truck|fire trucks|fire engine)\b|দমকল গাড়ি|दमकल गाड़ी|अग्निशमन वाहन/iu },
  { subject: 'truck', rx: /\b(truck|trucks|lorry)\b|ট্রাক(?![\u09cd])|ट्रक/iu },
  // Round 3 brain subjects (camel/deer/goat already 105 above).
  { subject: 'koala', rx: /\b(koala|koalas)\b|কোয়ালা|कोआला/iu },
  { subject: 'hedgehog', rx: /\b(hedgehog|hedgehogs)\b|শজারু|साही/iu },
  { subject: 'otter', rx: /\b(otter|otters)\b|ভোঁদড়|ऊदबिलाव/iu },
  { subject: 'raccoon', rx: /\b(raccoon|raccoons)\b|র‍্যাকুন|रैकून/iu },
  { subject: 'scooter', rx: /\b(scooter|scooters|vespa|moped)\b|স্কুটার|स्कूटर/iu },
  { subject: 'ambulance', rx: /\b(ambulance|ambulances)\b|অ্যাম্বুলেন্স|एम्बुलेंस|रोगी वाहन/iu },
  // Round 4 brain subjects (hot air balloon already 105 above).
  { subject: 'beaver', rx: /\b(beaver|beavers)\b|বিভার|बीवर/iu },
  { subject: 'skunk', rx: /\b(skunk|skunks)\b|স্কাঙ্ক|स्कंक/iu },
  { subject: 'sloth', rx: /\b(sloth|sloths)\b|শ্লথ|स्लॉथ/iu },
  { subject: 'armadillo', rx: /\b(armadillo|armadillos)\b|আর্মাডিলো|आर्माडिलो/iu },
  { subject: 'tractor', rx: /\b(tractor|tractors)\b|ট্রাক্টর|ट्रैक्टर/iu },
  { subject: 'light bulb', rx: /\b(light ?bulb|bulb|idea)\b|বাল্ব|बल्ब/iu, literal: /\b(?:light ?bulbs?|bulbs?)\b|বাল্ব|बल्ब/iu },
  { subject: 'wall clock', rx: /\b(clock|time|hour|minute|deadline|schedule)\b|ঘড়ি|সময়|घड़ी|समय/iu, literal: /\b(?:wall clocks?|clocks?)\b|ঘড়ি|घड़ी/iu },
  { subject: 'potted plant', rx: /\b(plant|plants|seedling|sapling|growth|grow|growing)\b|চারা|पौधा/iu, literal: /\b(?:potted plants?|houseplants?|plants?|seedlings?|saplings?)\b|গাছের চারা|চারা|গাছপালা|উদ্ভিদ|पौधा|पौधे/iu },
  { subject: 'camera', rx: /\b(camera|photograph|photography|photo|lens)\b|ক্যামেরা|ছবি|कैमरा|तस्वीर/iu, literal: /\b(?:cameras?|lenses)\b|ক্যামেরা|कैमरा/iu },
  { subject: 'satellite', rx: /\b(satellite|orbit|orbital)\b|উপগ্রহ|उपग्रह/iu, literal: /\b(?:satellites?)\b|উপগ্রহ|उपग्रह/iu },
  { subject: 'rocket', rx: /\b(rocket|spaceship|spacecraft|launch|space)\b|রকেট|মহাকাশ|रॉकेट|अंतरिक्ष/iu, literal: /\b(?:rockets?|spaceships?|spacecraft)\b|রকেট|रॉकेट/iu },
  { subject: 'tree', rx: /\b(tree|trees|forest|forests|deforestation|jungle)\b|গাছ|বন|জঙ্গল|जंगल|पेड़|\bped\b/iu, literal: /\b(?:trees?|forests?|jungle)\b|গাছ|বন|জঙ্গল|जंगल|पेड़|\bped\b/iu },
  { subject: 'mountain', rx: /\b(mountain|mountains|peak|peaks|hill|hills|himalaya\w*)\b|পাহাড়|পর্বত|पहाड़|पर्वत/iu, literal: /\b(?:mountains?|peaks?|hills?|himalaya\w*)\b|পাহাড়|পর্বত|पहाड़|पर्वत/iu },
  { subject: 'river', rx: /\b(river|rivers|stream|waterfall)\b|(?<![\p{L}\p{M}])(?:নদী(?:র|তে|টা|টির|গুলো|গুলোর|গুলি|গুলির)?|নদ(?:ে|র)?)(?![\p{L}\p{M}])|नदी/iu, literal: /\b(?:rivers?|streams?)\b|(?<![\p{L}\p{M}])(?:নদী(?:র|তে|টা|টির|গুলো|গুলোর|গুলি|গুলির)?|নদ(?:ে|র)?)(?![\p{L}\p{M}])|नदी/iu },
  { subject: 'ocean wave', rx: /\b(ocean|sea|wave|waves|tide|coast|beach)\b|সমুদ্র|ঢেউ|समुद्र|लहर/iu, literal: /\b(?:oceans?|seas?|waves?|tides?)\b|সমুদ্র|ঢেউ|समुद्र|लहर/iu },
  { subject: 'sun', rx: /\b(sun|sunlight|solar|sunrise|sunset|daylight)\b|সূর্য|রোদ|सूर्य|धूप/iu, literal: /\bsun\b|সূর্য|सूर्य|सूरज/iu },
  { subject: 'rain cloud', rx: /\b(rain|raining|cloud|clouds|storm|monsoon|weather)\b|বৃষ্টি|মেঘ|ঝড়|बारिश|बादल|तूफान/iu, literal: /\b(?:clouds?|rain|raining|storm)\b|বৃষ্টি|মেঘ|ঝড়|बारिश|बादल|तूफान/iu },
  { subject: 'city skyline', rx: /\b(city|cities|urban|skyline|skyscraper|buildings?)\b|শহর|নগর|शहर|इमारत/iu, literal: /\b(?:city|cities|skyline|skyscrapers?|buildings?)\b|শহর|নগর|शहर|इमारत/iu },
  { subject: 'house', rx: /\b(house|houses|home|homes|housing|village)\b|বাড়ি|ঘর|গ্রাম|घर|गाँव|gaon/iu, literal: /\b(?:houses?|homes?|cottages?)\b|বাড়ি|বাড়ি|ঘর|घर|मकान/iu },
  { subject: 'bridge', rx: /\b(bridge|bridges)\b|সেতু|पुल/iu, literal: /\b(?:bridges?)\b|সেতু|पुल/iu },
  { subject: 'factory', rx: /\b(factory|factories|industrial|industry|manufacturing|plant workers?)\b|কারখানা|शिल्प|कारखाना/iu, literal: /\b(?:factories|factory)\b|কারখানা|कारखाना/iu },
  { subject: 'farm', rx: /\b(farm|farms|agriculture|crop|crops|field|fields)\b|কৃষি|ফসল|মাঠ|फसल|खेत/iu, literal: /\b(?:farms?|fields?)\b|মাঠ|খেত|खेत/iu },
  // Long localized train nouns claim the entire span before generic car.
  { subject: 'train', rx: /\b(train|trains|railway|rail|station)\b|রেলগাড়ি|রেলগাড়ি|ট্রেন|রেল|रेलगाड़ी|रेलगाडी|ट्रेन|रेल/iu, literal: /\b(?:trains?)\b|রেলগাড়ি|রেলগাড়ি|ট্রেন|रेलगाड़ी|रेलगाडी|ट्रेन/iu },
  { subject: 'car', rx: /\b(car|cars|vehicle|vehicles|traffic|road|roads)\b|গাড়ি|রাস্তা|गाड़ी|सड़क/iu, literal: /\b(?:cars?|automobiles?)\b|গাড়ি|গাড়ি|गाड़ी/iu },
  { subject: 'boat', rx: /\b(boat|boats|ship|ships|ferry|sail\w*)\b|নৌকা|জাহাজ|नाव|जहाज|naav/iu, literal: /\b(?:boats?|ferries|ferry|sailboats?|yachts?)\b|নৌকা|नाव|naav/iu },
  { subject: 'airplane', rx: /\b(airplane|aeroplane|plane|flight|flights|airport|aviation)\b|বিমান|हवाई|विमान/iu, literal: /\b(?:airplanes?|aeroplanes?|planes?|aircraft|jets?)\b|বিমান|विमान/iu },
  { subject: 'book', rx: /\b(book|books|reading|library|education|school|learn\w*)\b|বই|শিক্ষা|স্কুল|किताब|शिक्षा|स्कूल/iu, literal: /\b(?:books?)\b|বই|किताब/iu },
  { subject: 'smartphone', rx: /\b(smartphone|phone|mobile|app|apps)\b|ফোন|মোবাইল|मोबाइल|फ़ोन/iu, literal: /\b(?:smartphones?|phones?|mobiles?)\b|ফোন|মোবাইল|मोबाइल|फ़ोन/iu },
  { subject: 'laptop', rx: /\b(laptop|computer|computers|software|internet|technology|digital|network)\b|কম্পিউটার|প্রযুক্তি|कंप्यूटर|तकनीक/iu, literal: /\b(?:laptops?|notebooks?)\b|ল্যাপটপ|लैपटॉप/iu },
  { subject: 'coin', rx: /\b(money|coin|coins|cost|price|profit|wealth|tax|budget|income)\b|টাকা|অর্থ|লাভ|पैसा|धन|लाभ/iu, literal: /\b(?:coins?)\b|মুদ্রা|কয়েন|কয়েন|सिक्का|सिक्के/iu },
  { subject: 'bar chart', rx: /\b(chart|graph|data|statistics|percent\w*|growth rate)\b|তথ্য|চার্ট|গ্রাফ|डेटा|चार्ट/iu, literal: /\b(?:bar charts?|bar graphs?)\b|বার চার্ট|बार चार्ट/iu },
  { subject: 'heart', rx: /\b(heart|health|hospital|patients?|disease|medical)\b|হৃদয়|স্বাস্থ্য|হাসপাতাল|दिल|स्वास्थ्य|अस्पताल/iu, literal: /\b(?:hearts?)\b|হৃদয়|হৃদপিণ্ড|दिल|हृदय/iu },
  { subject: 'brain', rx: /\b(brain|mind|memory|thinking|intelligence|psychology)\b|মস্তিষ্ক|(?<![\u0980-\u09ff])মন|दिमाग|मन(?!ुष्य)/iu, literal: /\b(?:brains?)\b|মস্তিষ্ক|दिमाग|मस्तिष्क/iu },
  { subject: 'globe', rx: /\b(globe|earth|world|global|planet|countries|country|climate)\b|পৃথিবী|বিশ্ব|দেশ|जलवायु|दुनिया|देश|पृथ्वी/iu, literal: /\b(?:globe|planet earth|earth)\b|পৃথিবী|पृथ्वी/iu },
  { subject: 'gear', rx: /\b(gear|gears|machine|machines|mechanism|engine|engineering)\b|যন্ত্র|मशीन|इंजन/iu, literal: /\b(?:gears?|cogs?|cogwheels?)\b|গিয়ার|গিয়ার|गियर/iu },
  { subject: 'shield', rx: /\b(shield|security|protect\w*|safety|defen[cs]e)\b|নিরাপত্তা|সুরক্ষা|सुरक्षा|रक्षा/iu, literal: /\b(?:shields?)\b|ঢাল|ढाल/iu },
  { subject: 'speech bubble', rx: /\b(speech|talk|talking|conversation|voice|language|story|stories)\b|কথা|ভাষা|গল্প|बात|भाषा|कहानी/iu, literal: /\b(?:speech bubbles?|speech balloons?|chat bubbles?)\b/iu },
  { subject: 'map pin', rx: /\b(map|location|place|places|region|district|destination)\b|মানচিত্র|জায়গা|এলাকা|नक्शा|जगह|क्षेत्र/iu, literal: /\b(?:map pins?|map markers?|location pins?)\b/iu },
  { subject: 'magnifying glass', rx: /\b(search|searching|research|study|studies|discover\w*|investigat\w*)\b|গবেষণা|খোঁজ|शोध|खोज/iu, literal: /\b(?:magnifying glass|magnifiers?)\b|আতস কাচ|आवर्धक काँच/iu },
  { subject: 'key', rx: /\b(key|keys|unlock\w*|access|password)\b|চাবি|चाबी/iu, literal: /\b(?:keys?)\b|চাবি|चाबी/iu },
  { subject: 'trophy', rx: /\b(trophy|win|wins|winning|champion|award|success|victory)\b|জয়|সাফল্য|जीत|सफलता/iu, literal: /\b(?:trophies|trophy)\b|ট্রফি|ट्रॉफी/iu },
  { subject: 'person', rx: /\b(person|people|human|humans|man|woman|men|women|worker|workers|community|communities|child|children|doctor|teacher|farmer|farmers|student|students)\b|মানুষ|লোক|সমাজ|কৃষক|শিশু|ডাক্তার|শিক্ষক|लोग|समाज|इंसान|व्यक्ति|आदमी|किसान|बच्चे|डॉक्टर/iu, literal: /\b(?:person|people|humans?|man|woman|men|women|workers?|child|children|doctors?|teachers?|farmers?|students?)\b|মানুষ|লোক|কৃষক|শিশু|ডাক্তার|শিক্ষক|लोग|इंसान|व्यक्ति|आदमी|किसान|बच्चे|डॉक्टर/iu },
];

/** Romanized bilingual aliases also need whole-token boundaries. A
 * bare mor inside "memories" must never create a peacock. Local language
 * inflections are preserved by the source mention metadata. */
function subjectHits(caption:string,entry:SubjectEntry,sourceDirected=false):RegExpMatchArray[]{
 const rx=sourceDirected&&entry.literal?entry.literal:entry.rx;
 const scan=new RegExp(rx.source,rx.flags.includes('g')?rx.flags:rx.flags+'g');
 return [...caption.matchAll(scan)].filter(m=>{
  const at=m.index??0,end=at+m[0].length;
  if(/^[\p{Script=Latin}\p{N}]/u.test(m[0])&&at>0&&/[\p{L}\p{M}\p{N}]/u.test(caption[at-1]))return false;
  if(/[\p{Script=Latin}\p{N}]$/u.test(m[0])&&end<caption.length&&/[\p{L}\p{M}\p{N}]/u.test(caption[end]))return false;
  return true;
 });
}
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
    // Owner architecture verdict 2026-12-24: background NEVER moves.
    // Sky/land/celestial/depth/grade are the background itself — fade
    // in and hold still (a sway loop rotates the whole full-frame
    // plane 1.6deg and exposes its edges; shimmer pulses it). Only
    // atmosphere that sits OVER the background (rain, clouds, stars,
    // bunting) may move, and pulseVectorForgeElements re-labels those
    // as background-effect layers on an oversized box.
    if (/rain/.test(key)) return { ...base, kind: 'fall', delaySec: 0, loop: 'bob' };
    if (/cloud|stars|bunting/.test(key)) return { ...base, kind: 'fade', delaySec: 0, loop: 'sway' };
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
  sourceMention?: PulseVisualSourceMention,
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
    description: caption.trim().slice(0,500),
    parts,
    timing: { startSec: start, durationSec: Number((durationSec - start).toFixed(3)) },
    ...(accent ? { palette: [accent] } : {}),
  };
  const compiled = compileVectorForgeDirection(direction).graphic;
  return { subject, ...(sourceMention ? {sourceMention} : {}), direction, graphic: compiled, manifest: vectorDirectionManifest(direction, compiled) };
}

/**
 * Direct Vector Forge to draw the illustrated graphic for one scene caption.
 * Returns null when the caption names no supported subject — the existing
 * scene treatment then stands, unchanged.
 */
export function directPulseVectorGraphic(request: PulseVectorForgeRequest): PulseVectorForgeProduction | null {
  const caption = typeof request.caption === 'string' ? request.caption.trim() : '';
  if (!caption || !(request.durationSec > 0)) return null;
  const natural=planNaturalLandscape(caption,16/9);
  if(natural) return null; // native landscape requires separate object scene path; never fall back to a random stock object.
  if (requestsOpenVectorComposition(caption)) {
    const open = planOpenVectorComposition(caption);
    if (!open.ok) return null;
    const start = clamp(request.startSec ?? 0, 0, Math.max(0, request.durationSec - 0.1));
    const direction:VectorDrawingDirection = {...open.direction,timing:{startSec:start,durationSec:request.durationSec-start}};
    const graphic=compileVectorForgeDirection(direction).graphic;
    return {subject:open.blueprint.title,direction,graphic,manifest:vectorDirectionManifest(direction,graphic)};
  }
  const match = SUBJECTS.find(entry => subjectHits(caption,entry,request.sourceDirected).length>0
    && !(entry.subject === 'fish' && /fish in (its|the) pouch|থলিতে মাছ|थैली में मछली/iu.test(caption))
    // Round 15: carousel horses belong to the carousel.
    && !(entry.subject === 'horse' && /\bcarousel\b|ক্যারোসেল|कैरोसेल/iu.test(caption)));
  if (!match) return null;
  // A colour word right before the subject ("a red scooter",
  // "লাল স্কুটার") colours the drawing itself, not just scenes.
  const literal = subjectHits(caption,match,request.sourceDirected)[0];
  const matchAt = literal?.index ?? 0;
  const beforeSubject = caption.slice(Math.max(0, matchAt - 42), matchAt);
  const captionColorWord = Object.keys(COLOR_WORDS).find(word =>
    new RegExp(`(^|\\s)${word}(\\s+\\S+){0,2}\\s*$`, 'iu').test(beforeSubject.trimEnd() + ' ') ||
    beforeSubject.toLowerCase().trimEnd().endsWith(word));
  const accent = request.accentColor && hex.test(request.accentColor) ? request.accentColor.toLowerCase()
    : captionColorWord ? COLOR_WORDS[captionColorWord] : undefined;
  const prompt = `A polished detailed ${accent ? accent + ' ' : ''}${match.subject}${captionDirection(caption, match.subject, detectSceneSubjects(caption,request.sourceDirected))}`;
  let planned: VectorDrawingDirection;
  try {
    planned = planVectorPrompt(prompt);
  } catch {
    return null; // Planner cannot draw this subject yet; never substitute.
  }
  return productionFromDirection(planned, match.subject, caption, request.durationSec, request.startSec ?? 0, accent,
    literal ? pulseVisualSourceMention(caption,literal[0],matchAt,match.subject) : undefined);
}

const ENTRANCE: Record<string, EntranceAnimation> = {
  none: 'none', fade: 'fade', rise: 'slide-up', fall: 'slide-down',
  'slide-left': 'slide-left', 'slide-right': 'slide-right', pop: 'pop',
  // Owner 2026-12-24: no auto blur — draw-on/shimmer land as clean fade.
  'zoom-in': 'zoom-in', 'rotate-in': 'rotate-in', 'draw-on': 'fade',
  float: 'fade', pulse: 'pop', sway: 'fade', 'spin-slow': 'rotate-in', shimmer: 'fade',
};

type ArtworkBox = { x: number; y: number; width: number; height: number };

/**
 * Tight per-part box (owner architecture verdict 2026-12-24): a part layer
 * must own its own box around its own artwork, not the whole slot — with a
 * shared box every part (flag, mast, hull) is the same 56×56 rectangle, the
 * topmost part eats every click, and drag/resize/pop act on the slot instead
 * of the object. The part's paths are remapped from the 1000×1000 artwork
 * into the part's paint bounds (padded), and the element box becomes that
 * sub-rectangle of the slot, so the composed picture is pixel-identical
 * while each layer is separately clickable, movable and animatable.
 * Stroke width and dash are rescaled by the same factor so line weight on
 * screen does not change; the region expands symmetrically when a tiny part
 * would push stroke past the validated cap. Parts carrying coordinate-space
 * effects we do not rescale (shadow/glow/live compound/corner radius)
 * keep the shared box rather than rendering wrong.
 */
function tightPartBox(
  bounds: { left: number; top: number; right: number; bottom: number },
  owned: VectorPath[],
  box: ArtworkBox,
): { paths: VectorPath[]; box: ArtworkBox } | null {
  if (owned.some(path => path.shadow || path.glow || path.innerShadow
    || path.liveCompound || path.cornerRadius !== undefined)) return null;
  let { left, top, right, bottom } = bounds;
  if (![left, top, right, bottom].every(Number.isFinite) || right <= left || bottom <= top) return null;
  const padX = Math.max(4, (right - left) * 0.02);
  const padY = Math.max(4, (bottom - top) * 0.02);
  left -= padX; right += padX; top -= padY; bottom += padY;
  // Degenerate slivers (a ground line, a mast) still need a grabbable box.
  const grow = (lo: number, hi: number, min: number) => {
    const deficit = min - (hi - lo);
    return deficit > 0 ? [lo - deficit / 2, hi + deficit / 2] as const : [lo, hi] as const;
  };
  [left, right] = grow(left, right, 24);
  [top, bottom] = grow(top, bottom, 24);
  // Expand until rescaled stroke/dash stay inside validated caps
  // (stroke width ≤ 80, dash length ≤ 400 in vectorForge validation).
  const paintStrokes = owned.flatMap(path => (path.paintStack ?? [])
    .filter(entry => entry.kind === 'stroke'));
  const maxStroke = Math.max(0, ...owned.map(path => path.width || 0),
    ...paintStrokes.map(entry => entry.kind === 'stroke' ? entry.width : 0));
  const maxDash = Math.max(0, ...owned.flatMap(path => path.strokeStyle?.dash ?? []),
    ...paintStrokes.flatMap(entry => entry.kind === 'stroke' ? entry.strokeStyle?.dash ?? [] : []));
  const maxPattern = Math.max(0, ...owned.flatMap(path => (path.paintStack ?? [])
    .flatMap(entry => entry.kind === 'pattern' ? [entry.pattern.size] : [])));
  for (let i = 0; i < 8; i++) {
    const scale = 1000 / Math.sqrt((right - left) * (bottom - top));
    const over = Math.max(maxStroke * scale / 78, maxDash * scale / 390, maxPattern * scale / 235);
    if (over <= 1) break;
    const cx = (left + right) / 2, cy = (top + bottom) / 2;
    const hw = (right - left) / 2 * over, hh = (bottom - top) / 2 * over;
    left = cx - hw; right = cx + hw; top = cy - hh; bottom = cy + hh;
  }
  const regionW = right - left, regionH = bottom - top;
  // No gain when the part already fills the artwork both ways.
  if (regionW >= 940 && regionH >= 940) return null;
  const scale = 1000 / Math.sqrt(regionW * regionH);
  const clampHandle = (v: number) => Math.max(-1000, Math.min(2000, v));
  const mapNode = (node: VectorPath['nodes'][number]) => ({
    x: Math.max(0, Math.min(1000, (node.x - left) * 1000 / regionW)),
    y: Math.max(0, Math.min(1000, (node.y - top) * 1000 / regionH)),
    ...(node.in ? { in: [clampHandle((node.in[0] - left) * 1000 / regionW), clampHandle((node.in[1] - top) * 1000 / regionH)] as [number, number] } : {}),
    ...(node.out ? { out: [clampHandle((node.out[0] - left) * 1000 / regionW), clampHandle((node.out[1] - top) * 1000 / regionH)] as [number, number] } : {}),
  });
  const scaleStrokeStyle = (style: NonNullable<VectorPath['strokeStyle']>) => ({
    ...style,
    ...(style.dash ? { dash: style.dash.map(d => d * scale) } : {}),
    ...(style.dashOffset !== undefined
      ? { dashOffset: Math.max(-1200, Math.min(1200, style.dashOffset * scale)) } : {}),
  });
  const paths = owned.map(path => ({
    ...path,
    width: (path.width || 0) * scale,
    nodes: path.nodes.map(mapNode),
    ...(path.contours ? { contours: path.contours.map(contour => contour.map(mapNode)) } : {}),
    ...(path.strokeStyle ? { strokeStyle: scaleStrokeStyle(path.strokeStyle) } : {}),
    // Paint-stack gradient/fill are bounding-box normalized and ride along;
    // stroke width, dash and pattern tile are user-space and rescale.
    ...(path.paintStack ? {
      paintStack: path.paintStack.map(entry => entry.kind === 'stroke'
        ? { ...entry, width: entry.width * scale,
            ...(entry.strokeStyle ? { strokeStyle: scaleStrokeStyle(entry.strokeStyle) } : {}) }
        : entry.kind === 'pattern'
          ? { ...entry, pattern: { ...entry.pattern, size: Math.max(12, entry.pattern.size * scale) } }
          : entry),
    } : {}),
  }));
  return {
    paths,
    box: {
      x: box.x + left / 1000 * box.width,
      y: box.y + top / 1000 * box.height,
      width: regionW / 1000 * box.width,
      height: regionH / 1000 * box.height,
    },
  };
}

/**
 * Turn a production into scene layers: one editable element per directed part,
 * each in its own tight box around its own artwork (background/effect parts
 * keep the full-frame/overscan box), animating on its own directed timing.
 */
/** Fit the actual native-path footprint into a source shot slot. Native
 * vector coordinates are square; editor coordinates are stage-percent.
 * Correct physical aspect before splitting editable parts, otherwise a
 * circular wheel or face becomes an oval on portrait canvases. */
export function sourceBoundVectorSlot(graphic:VectorGraphic,slot:{x:number;y:number;width:number;height:number},aspect:'16:9'|'9:16'|'1:1'|'4:5',bottom=false,pad=.96){
 const footprint=generatedArtworkFootprint(graphic);
 if(!footprint)return slot;
 const a=aspect==='16:9'?16/9:aspect==='9:16'?9/16:aspect==='4:5'?4/5:1;
 const fw=(footprint.maxX-footprint.minX)/1000,fh=(footprint.maxY-footprint.minY)/1000;
 if(fw<=0||fh<=0||slot.width<=0||slot.height<=0)return slot;
 const physical=Math.min(slot.width*pad*a/fw,slot.height*pad/fh),width=physical/a,height=physical;
 const occupiedW=width*fw,occupiedH=height*fh;
 const x=slot.x+(slot.width-occupiedW)/2-width*footprint.minX/1000;
 const y=slot.y+(bottom?(slot.height-occupiedH)-slot.height*.02:(slot.height-occupiedH)/2)-height*footprint.minY/1000;
 return {x,y,width,height};
}
export function pulseVectorForgeElements(
  production: PulseVectorForgeProduction,
  box: { x: number; y: number; width: number; height: number },
  idPrefix: string,
  baseZIndex: number,
  suppressSiblingProps: ReadonlySet<string> = new Set(),
): CanvasElement[] {
  const timing = production.direction.timing;
  // A secondary prop already exists as its own explicitly named sibling
  // object. Avoid rendering the same stock prop again inside this object.
  const parts=production.manifest.filter(entry => production.graphic.paths.some(path => entry.pathIds.includes(path.pathId ?? ''))
    && !(production.sourceMention && isDuplicatePulseScenicProp(production.subject,entry,suppressSiblingProps)));
  const representative=production.sourceMention ? choosePulseObjectRepresentative(production.subject,parts) : undefined;
  return parts.map((entry, index) => {
    const owned = production.graphic.paths.filter(path => entry.pathIds.includes(path.pathId ?? ''));
    const groups = (production.graphic.groups ?? []).filter(group => group.members.every(member => entry.pathIds.includes(member)));
    const ownedIndices = production.graphic.paths.flatMap((path, pathIndex) => entry.pathIds.includes(path.pathId ?? '') ? [pathIndex] : []);
    const clips = (production.graphic.clips ?? [])
      .filter(clip => ownedIndices.includes(clip.target) && ownedIndices.includes(clip.source))
      .map(clip => ({ ...clip, target: ownedIndices.indexOf(clip.target), source: ownedIndices.indexOf(clip.source) }));
    const intent = entry.animation;
    // Background/effect separation (owner verdict 2026-12-24): a part
    // named Background … is the still background, except atmosphere
    // (rain/clouds/stars/bunting), which is an effect OVER it. Effect
    // layers keep their gentle loop on a 103% box offset -1.5% so the
    // motion never exposes an edge; true background parts are forced
    // fade-only with no loop whatever intent arrived with them.
    const bgPart = /^background\s+(.+)$/i.exec(entry.name.trim())?.[1]?.toLowerCase();
    const isEffect = !!bgPart && /^(rain|clouds?|stars|bunting)\b/.test(bgPart);
    const isBackground = !!bgPart && !isEffect;
    const fixedScenery=!!production.sourceMention&&entry.id!==representative&&isFixedPulseScenicPart(production.subject,entry,owned.map(p=>p.name));
    const loop: LoopAnimation | undefined = isBackground||fixedScenery ? undefined
      : intent?.loop && intent.loop !== 'none' ? intent.loop : undefined;
    // Object parts get their own tight box; background stays full-frame
    // and the effect layer keeps its overscan (see tightPartBox).
    const tight = !bgPart ? tightPartBox(entry.bounds, owned, box) : null;
    // Both tight object parts and the producer's own named stage planes
    // are normalized coordinates. A generated sky/effect plane spans
    // the entire stage, never an aspect-contained square in its center.
    const normalizedFill=!!tight||!!bgPart;
    const partGraphic: VectorGraphic = {
      title: `${production.graphic.title} — ${entry.name}`,
      paths: tight?.paths ?? owned,
      ...(groups.length ? { groups } : {}),
      ...(clips.length ? { clips } : {}),
    };
    const elBox = isEffect
      ? { x: box.x - box.width * 0.015, y: box.y - box.height * 0.015, width: box.width * 1.03, height: box.height * 1.03 }
      : tight?.box ?? box;
    return {
      id: `${idPrefix}-vf-${entry.id}`,
      type: 'image',
      label: isEffect ? `Vector Forge / Background effect / ${bgPart}` : `Vector Forge / ${entry.name}`,
      x: elBox.x, y: elBox.y, width: elBox.width, height: elBox.height,
      color: entry.palette?.[0] ?? '#F4F6F8',
      fontSize: 30,
      opacity: 1,
      animation:fixedScenery?'none':isBackground ? 'fade' : ENTRANCE[intent?.kind ?? 'fade'] ?? 'fade',
      easing: intent?.easing ?? 'ease-out',
      animDuration: clamp(intent?.durationSec ?? 0.55, 0.2, 2.5),
      delay:fixedScenery?0:Number(((timing?.startSec ?? 0) + (intent?.delaySec ?? 0)).toFixed(3)),
      ...(loop ? { loopAnimation: loop } : {}),
      ...(timing ? { clipWindow: { start: timing.startSec, end: timing.startSec + timing.durationSec } } : {}),
      zIndex: baseZIndex + index,
      vectorGraphic: partGraphic,
      imageUrl: normalizedFill ? pulseNormalizedVectorDataUrl(partGraphic) : vectorDataUrl(partGraphic),
      ...(representative && production.sourceMention && !fixedScenery ? {
        semanticVisualObject: { ...production.sourceMention, groupId:`${idPrefix}-source-object`, subject:production.subject,
          partId:entry.id, role:entry.id===representative?'primary' as const:'component' as const,
          entranceOffsetSec:intent?.delaySec??0 },
        ...(entry.id===representative ? { semanticVisualAnchor:{sourceText:production.sourceMention.sourceText,role:production.sourceMention.editorialRole} } : {}),
      } : {}),
      diagram: true,
      ...(normalizedFill ? { diagramFit: 'fill' as const } : {}),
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
  staging: VectorStagingVariant;
  presentation: VectorPresentation;
  caption: string;
  background: { kind: VectorBackgroundKind; production: PulseVectorForgeProduction };
  subjects: PulseVectorSceneSubject[];
  quality: VectorSceneQuality;
  /** Phase 9 direction metadata: template, single text tier, contrast
   * direction with before/after measures, semantic tokens, motion. */
  template: SceneTemplate;
  templateReason: string;
  textTier: TextTier;
  contrast: ContrastMeta;
  semanticTokens: Record<string, string>;
  motion: MotionDirection;
  mapStyle?: MapStyle;
  propSubject?: string;
  components: { date?: string; source?: string; stat?: string };
  /** Vector Forge own intelligence: composition plan + self-QC verdict. */
  intelligence: VectorForgePlan;
  qc: VectorForgeQc;
  /** Explicit environmental objects, rendered as independent native layers. */
  environment?: EnvironmentalScenePlan;
}
/** Named living subjects the planner cannot draw yet. Fidelity rule: if a
 * caption names one, decline rather than stage a scene missing it. */
// Round 2 (2026-12-24): lion/dog/cat/bear/ant left this list when the
// VectorForge brain learned to draw them, and bird/deer/butterfly are
// 105-family subjects — only the astronaut is still honestly missing.
const UNSUPPORTED_SUBJECTS = /\b(astronaut|cosmonaut)\b|মহাকাশচারী|महाकाश यात्री|अंतरिक्ष यात्री/iu;
const COLOR_WORDS: Record<string, string> = {
  red: '#c84b54', blue: '#4379c8', green: '#4d9161', teal: '#398f91', purple: '#8c61b7',
  orange: '#da8946', yellow: '#d3a83c', pink: '#cf7299', gold: '#c7a05b', black: '#353d4d',
  লাল: '#c84b54', নীল: '#4379c8', সবুজ: '#4d9161', হলুদ: '#d3a83c', কমলা: '#da8946', বেগুনি: '#8c61b7', গোলাপি: '#cf7299', সোনালি: '#c7a05b', কালো: '#353d4d', সাদা: '#e7e9e6',
  लाल: '#c84b54', नीला: '#4379c8', नीली: '#4379c8', हरा: '#4d9161', हरी: '#4d9161', पीला: '#d3a83c', पीली: '#d3a83c', नारंगी: '#da8946', बैंगनी: '#8c61b7', गुलाबी: '#cf7299', सुनहरा: '#c7a05b', काला: '#353d4d', सफ़ेद: '#e7e9e6',
  laal: '#c84b54', neela: '#4379c8', hara: '#4d9161', peela: '#d3a83c', gulabi: '#cf7299',
  ফিরোজা: '#398f91', फ़िरोज़ी: '#398f91', // round 17: teal, the seventh BN/HI colour
  silver: '#a4b5bd', রুপালি: '#a4b5bd', रूपहला: '#a4b5bd', रुपहला: '#a4b5bd', // round 19: silver, the ninth colour
  brown: '#9a6a42', বাদামি: '#9a6a42', भूरा: '#9a6a42', भूरी: '#9a6a42', // round 20: brown, the tenth colour
  maroon: '#7e3542', মেরুন: '#7e3542', मैरून: '#7e3542', मरून: '#7e3542', // round 21: maroon, the eleventh colour
  olive: '#7d8c4f', জলপাই: '#7d8c4f', जैतूनी: '#7d8c4f', // round 22: olive, the twelfth colour
  lavender: '#a58fd0', ল্যাভেন্ডার: '#a58fd0', लैवेंडर: '#a58fd0', // round 23: lavender, the thirteenth colour
  mint: '#7fc8a9', মিন্ট: '#7fc8a9', मिंट: '#7fc8a9', // round 24: mint, the fourteenth colour
  peach: '#f2a56b', পীচ: '#f2a56b', पीच: '#f2a56b', // round 25: peach, the fifteenth colour
  coral: '#e86a5a', প্রবাল: '#e86a5a', मूंगा: '#e86a5a', // round 26: coral, the sixteenth colour
  turquoise: '#3aa6a0', 'ফিরোজা-সবুজ': '#3aa6a0', 'फ़िरोज़ी-हरा': '#3aa6a0', // round 27: turquoise, the seventeenth colour (hyphenated BN/HI, never bare teal)
  amber: '#e8a33d', অ্যাম্বার: '#e8a33d', एम्बर: '#e8a33d', // round 28: amber, the eighteenth colour (no collision: never এমবিরা/एम्बिरा mbira)
  magenta: '#c74b9b', ম্যাজেন্টা: '#c74b9b', मैजेंटा: '#c74b9b', // round 29: magenta, the nineteenth colour (no collision)
  indigo: '#4b5cc4', ইন্ডিগো: '#4b5cc4', इंडिगो: '#4b5cc4', // round 30: indigo, the twentieth colour (no collision)
  cyan: '#35b6c9', সায়ান: '#35b6c9', सियान: '#35b6c9', // round 31: cyan, the twenty-first colour (no collision)
  scarlet: '#d64541', স্কারলেট: '#d64541', स्कारलेट: '#d64541', // round 32: scarlet, the twenty-second colour (no collision)
};
const COUNT_WORDS: [RegExp, number][] = [
  // Round 32: twenty-eight counts too (first — twenty/আট inside it).
  [/(?:\btwenty[- ]eight\b|আটাশটি|আটাশটা|আটাশ|अट्ठाईस|atthais)(?:\s+\S+){0,5}?\s*$/iu, 28],
  // Round 31: twenty-seven counts too (first — twenty/সাত inside it).
  [/(?:\btwenty[- ]seven\b|সাতাশটি|সাতাশটা|সাতাশ|सत्ताईस|sattais)(?:\s+\S+){0,5}?\s*$/iu, 27],
  // Round 30: twenty-six counts too (first — twenty/ছয় inside it).
  [/(?:\btwenty[- ]six\b|ছাব্বিশটি|ছাব্বিশটা|ছাব্বিশ|छब्बीस|chhabbis)(?:\s+\S+){0,5}?\s*$/iu, 26],
  // Round 29: twenty-five counts too (first — twenty/पाँच inside it).
  [/(?:\btwenty[- ]five\b|পঁচিশটি|পঁচিশটা|পঁচিশ|पच्चीस|pachis)(?:\s+\S+){0,5}?\s*$/iu, 25],
  // Round 28: twenty-four counts too (first — twenty/बीस inside it).
  [/(?:\btwenty[- ]four\b|চব্বিশটি|চব্বিশটা|চব্বিশ|चौबीस|chaubis)(?:\s+\S+){0,5}?\s*$/iu, 24],
  // Round 27: twenty-three counts too (first — twenty inside it).
  [/(?:\btwenty[- ]three\b|তেইশটি|তেইশটা|তেইশ|तेईस|teis)(?:\s+\S+){0,5}?\s*$/iu, 23],
  // Round 26: twenty-two counts too (first — twenty inside it).
  [/(?:\btwenty[- ]two\b|বাইশটি|বাইশটা|বাইশ|बाईस|baais)(?:\s+\S+){0,5}?\s*$/iu, 22],
  // Round 25: twenty-one counts too (first — twenty inside it).
  [/(?:\btwenty[- ]one\b|একুশটি|একুশটা|একুশ|इक्कीस|ikkis)(?:\s+\S+){0,5}?\s*$/iu, 21],
  // Round 24: twenty counts too (first).
  [/(?:\btwenty\b|কুড়িটি|কুড়িটা|কুড়ি|बीस|bees)(?:\s+\S+){0,5}?\s*$/iu, 20],
  // Round 23: nineteen counts too (first).
  [/(?:\bnineteen\b|ঊনিশটি|ঊনিশটা|ঊনিশ|उन्नीस|unnis)(?:\s+\S+){0,5}?\s*$/iu, 19],
  // Round 22: eighteen counts too (first — আঠারো contains আট).
  [/(?:\beighteen\b|আঠারোটি|আঠারোটা|আঠারো|अट्ठारह|अठारह|atharah)(?:\s+\S+){0,5}?\s*$/iu, 18],
  // Round 21: seventeen counts too (first).
  [/(?:\bseventeen\b|সতেরোটি|সতেরোটা|সতেরো|सत्रह|satrah)(?:\s+\S+){0,5}?\s*$/iu, 17],
  // Round 20: sixteen counts too (first).
  [/(?:\bsixteen\b|ষোলোটি|ষোলোটা|ষোলো|सोलह|solah)(?:\s+\S+){0,5}?\s*$/iu, 16],
  // Round 19: fifteen counts too (first).
  [/(?:\bfifteen\b|পনেরোটি|পনেরোটা|পনেরো|पंद्रह|pandrah)(?:\s+\S+){0,5}?\s*$/iu, 15],
  // Round 18: fourteen counts too (first).
  [/(?:\bfourteen\b|চৌদ্দটি|চৌদ্দটা|চৌদ্দ|चौदह|chaudah)(?:\s+\S+){0,5}?\s*$/iu, 14],
  // Round 17: thirteen counts too (first).
  [/(?:\bthirteen\b|তেরোটি|তেরোটা|তেরো|तेरह|terah)(?:\s+\S+){0,5}?\s*$/iu, 13],
  // Round 16: twelve counts too (first, so no shorter word wins;
  // बारह needs a following space-word so बारहसिंगा reindeer in
  // the gap never counts as twelve).
  [/(?:\btwelve\b|বারোটি|বারোটা|বারো|बारह|barah)(?:\s+\S+){0,5}?\s*$/iu, 12],
  // Round 15: eleven counts too (first, so no shorter word wins).
  [/(?:\beleven\b|এগারোটি|এগারোটা|এগারো|ग्यारह|gyarah)(?:\s+\S+){0,5}?\s*$/iu, 11],
  // Round 9: five counts too, and the gap allows count+colour+
  // accessory+পরা ("দুটি লাল স্কার্ফ পরা গরিলা").
  [/(?:\b(?:two|pair of)\b|দুটি|দুইটা|দুই|दो|do)(?:\s+\S+){0,5}?\s*$/iu, 2],
  [/(?:\bthree\b|তিনটি|তিনটা|তিন|तीन|teen)(?:\s+\S+){0,5}?\s*$/iu, 3],
  [/(?:\bfour\b|চারটি|চারটা|চার|चार|chaar)(?:\s+\S+){0,5}?\s*$/iu, 4],
  [/(?:\bfive\b|পাঁচটি|পাঁচটা|পাঁচ|पाँच|पांच|paanch)(?:\s+\S+){0,5}?\s*$/iu, 5],
  // Round 10: six counts too.
  [/(?:\bsix\b|ছয়টি|ছয়টা|ছয়|छह|chhah)(?:\s+\S+){0,5}?\s*$/iu, 6],
  // Round 11: seven counts too.
  [/(?:\bseven\b|সাতটি|সাতটা|সাত|सात|saat)(?:\s+\S+){0,5}?\s*$/iu, 7],
  // Round 12: eight counts too.
  [/(?:\beight\b|আটটি|আটটা|আট|आठ|aath)(?:\s+\S+){0,5}?\s*$/iu, 8],
  // Round 13: nine counts too.
  [/(?:\bnine\b|নয়টি|নয়টা|নয়|नौ|nau)(?:\s+\S+){0,5}?\s*$/iu, 9],
  // Round 14: ten counts too.
  [/(?:\bten\b|দশটি|দশটা|দশ|दस|das)(?:\s+\S+){0,5}?\s*$/iu, 10],
];
interface DetectedSubject { subject: string; index: number; count: number; accent?: string; sourceMention?: PulseVisualSourceMention }
/** Round 6: pose + accessory words in the caption reach the brain
 * drawing (English/Bengali/Hindi), including the accessory's own
 * colour: "লাল স্কার্ফ পরা শ্লথ" -> sloth with a #c84b54 scarf, the
 * body keeping its own colour. Brain subjects only — 105 prompts
 * keep their exact grammar. */
const BRAIN_SUBJECT_SET = new Set(VECTOR_FORGE_BRAIN_SUBJECTS);
/** Round 12: the NEAREST colour word before a subject/accessory
 * owns it — "लाल रिबन, नीला चश्मा" glasses are blue, not red
 * (the first colour within two words used to win). */
function nearestColorWord(before: string): string | undefined {
  const text = before.trimEnd() + ' ';
  let best: string | undefined, bestAt = -1;
  for (const word of Object.keys(COLOR_WORDS)) {
    const m = new RegExp(`(^|\\s)${word}(\\s+\\S+){0,2}\\s*$`, 'iu').exec(text);
    const at = m ? m.index + m[1].length : (before.toLowerCase().trimEnd().endsWith(word) ? before.length - word.length : -1);
    if (at > bestAt) { bestAt = at; best = word; }
  }
  return bestAt >= 0 ? best : undefined;
}
function captionDirection(caption: string, subject: string, all: { subject: string; index: number }[] = []): string {
  // Person is a curated joint-based rig, not a generic brain
  // subject. Keep its literal single-actor action/facing through the
  // same production path, otherwise every action becomes standing.
  if(subject==='person'){
    const humans=all.filter(d=>d.subject==='person');
    if(humans.length>1||humans.some(d=>(d as {count?:number}).count!==undefined&&(d as {count?:number}).count!==1))return '';
    return literalHumanPoseSuffix(caption);
  }
  if (!BRAIN_SUBJECT_SET.has(subject)) return '';
  // Round 7: a pose/accessory belongs to the subject it stands
  // nearest to. "The gorilla wore a red scarf and the toucan sat"
  // must not dress the toucan in the gorilla's scarf.
  // Only brain subjects can own a pose/accessory: "জলহস্তীটা
  // নদীতে সাঁতার কাটছে" — the river must not steal the swimming.
  all = all.filter(d => BRAIN_SUBJECT_SET.has(d.subject));
  const owns = (at: number, len = 0) => {
    if (!all.length) return true;
    // Owner: the nearest subject BEFORE the word ("gorilla wore a
    // scarf and the toucan..."), unless a subject follows hard on
    // its heels ("a scarf-wearing toucan", "লাল স্কার্ফ পরা শ্লথ").
    const before = all.filter(d => d.index <= at).sort((a, b) => b.index - a.index)[0];
    const after = all.filter(d => d.index > at).sort((a, b) => a.index - b.index)[0];
    const gap = after ? caption.slice(at + len, after.index) : '';
    const owner = after && after.index - (at + len) <= 24 && !/\b(and|then)\b|এবং|और/iu.test(gap)
      && (!before || after.index - (at + len) < at - before.index)
      ? after : before ?? after;
    return !owner || owner.subject === subject;
  };
  const poses: [RegExp, string][] = [
    [/\bchest[- ]beating\b|বুক চাপড়|छाती पीट/iu, ' chest-beating'],
    [/\b(probing|head down|foraging)\b|মাটি খুঁড়ছে|मिट्टी खोद/iu, ' probing'],
    [/\b(digging|digs)\b|খুঁড়ছে|খুঁড়তে|खोदता|खोद रही/iu, ' digging'],
    [/\b(climbing|climbs)\b|ডালে উঠছে|উঠছে|चढ़ता|चढ़ रही/iu, ' climbing'],
    [/\b(yawning|yawns)\b|হাই তুলছে|जम्हाई/iu, ' yawning'],
    [/\b(sleeping|asleep|napping)\b|ঘুমন্ত|ঘুমিয়ে|ঘুমাচ্ছে|सोता|सोया|सो रही/iu, ' sleeping'],
    [/\b(swimming|swim)\b|সাঁতার|तैरता|तैर रही/iu, ' swimming'],
    [/\b(flying|soaring)\b|উড়ন্ত|উড়ছে|उड़ता|उड़ रही/iu, ' flying'],
    [/\b(running|racing)\b|দৌড়াচ্ছে|দৌড়ে|दौड़ता|दौड़ रही/iu, ' running'],
    [/\b(jumping|leaping|hopping)\b|লাফাচ্ছে|লাফ দিয়ে|कूदता|कूद रही/iu, ' jumping'],
    [/\b(sitting|seated)\b|বসে আছে|বসা|बैठा|बैठी/iu, ' sitting'],
    [/\b(alert|tail raised|quills raised|raised quills)\b|সতর্ক|কাঁটা খাড়া/iu, ' alert'],
    [/\b(tongue out|catching a fly)\b|জিভ বের|जीभ बाहर/iu, ' tongue-out'],
    [/\b(kneeling|kneels)\b|হাঁটু গেড়ে|घुटने टेक/iu, ' kneeling'],
    [/\b(lifting (a |the )?bin|bin lifting)\b|বিন তুলছে|बिन उठा/iu, ' raised'],
    [/\b(stitching|needle down)\b|সেলাই করছে|सिलाई कर/iu, ' stitching'],
    [/\b(ejecting|paper eject)\b|কাগজ বের|कागज़ बाहर/iu, ' ejecting'],
    [/\b(fish in (its|the) pouch|pouch full)\b|থলিতে মাছ|थैली में मछली/iu, ' with a fish in its pouch'],
    [/\b(swinging|swings)\b|দুলছে|झूलता|झूल रही/iu, ' swinging'],
    [/\b(lowering|lowers)\b|নামাচ্ছে|उतारता|उतार रही/iu, ' lowering'],
    [/\b(crank turning|turning the crank)\b|হাতল ঘুরছে|हैंडल घूम/iu, ' with its crank turning'],
    // Round 10 poses.
    [/\b(crate raised|raised crate|lifting (a |the )?crate)\b|বাক্স তুলছে|बक्सा उठा/iu, ' crate raised'],
    [/\b(descending|floating down|drifting down)\b|নামছে|उतरता|उतर रही/iu, ' descending'],
    [/\b(red light|stop light)\b|লাল আলো|लाल बत्ती/iu, ' with red light'],
    [/\b(pushing dirt|blade down)\b|মাটি ঠেলছে|मिट्टी धकेल/iu, ' pushing dirt'],
    // Round 11 poses.
    [/\b(blade raised|raised blade|blade up)\b|ব্লেড তুলছে|ब्लेड उठा/iu, ' blade raised'],
    [/\b(rotating|spinning|turning)\b|ঘুরছে|घूम रहा|घूम रही/iu, ' rotating'],
    [/\b(pendulum swinging|swinging pendulum)\b|পেন্ডুলাম দুলছে/iu, ' pendulum swinging'],
    // Round 12 poses (subject-guarded below).
    [/\b(curled (into )?(a )?ball|rolled into a ball)\b|গুটিয়ে বল|গুটানো|गेंद बना/iu, ' curled into a ball'],
    [/\b(flattening|flattening asphalt|rolling the road)\b|রাস্তা সমান করছে|সমান করছে|सड़क समतल|समतल कर रहा/iu, ' flattening'],
    [/\b(drifting|floating past)\b|ভাসছে|तैर रहा/iu, ' drifting'],
    [/\b(playing|being played)\b|বাজছে|বাজাচ্ছে|बज रहा|बजा रहा/iu, ' playing'],
    [/\b(leaping|leaps)\b|লাফ দিচ্ছে|छलांग/iu, ' jumping'],
    // Round 13 poses (subject-guarded below).
    [/\b(breaching|breaches|leaping out of the water)\b|পানি থেকে লাফ|पानी से छलांग/iu, ' breaching'],
    [/\b(spraying snow|snow spraying|throwing snow)\b|বরফ ছিটাচ্ছে|बर्फ़ उड़ा रहा/iu, ' spraying snow'],
    [/\b(dumping|tipping its load|tipping the load)\b|মাটি ফেলছে|मिट्टी गिरा रहा/iu, ' dumping'],
    // Round 14 poses (subject-guarded below).
    [/\b(pronking|pronks|stotting)\b|লাফিয়ে লাফিয়ে|उछलता/iu, ' pronking'],
    [/\b(glissando|sweeping the strings)\b|গ্লিসান্ডো|ग्लिसांडो/iu, ' glissando'],
    [/\b(bellows (stretched|open|wide))\b|বেলো টানা|धौंकनी खिंची/iu, ' bellows stretched'],
    [/\b(door open|open door|door ajar)\b|দরজা খোলা|दरवाज़ा खुला/iu, ' door open'],
    [/\b(plants growing|growing plants|sprouting)\b|চারা বড় হচ্ছে|पौधे बढ़ रहे/iu, ' plants growing'],
    [/\b(empty bed raised|bed raised empty)\b|খালি বেড তোলা|खाली बेड उठा/iu, ' empty bed raised'],
    [/\b(towing|towing a car|lifting a car)\b|টো করছে|टो कर रहा/iu, ' towing'],
    // Round 15 poses (subject-guarded below).
    [/\b(soaking|in a hot spring)\b|পানিতে ভিজছে|पानी में भीग/iu, ' soaking'],
    [/\b(hook lowering|lowering the hook|lowering the car)\b|হুক নামাচ্ছে|हुक उतार/iu, ' hook lowering'],
    [/\b(strumming|strums)\b|ব্যাঞ্জো বাজাচ্ছে/iu, ' strumming'],
    [/\b(galloping|horses galloping)\b|ঘোড়া ছুটছে|घोड़े दौड़/iu, ' galloping'],
    [/\b(door glow|glowing door)\b|দরজায় আলো|दरवाज़े पर रोशनी/iu, ' door glow'],
    [/\b(pumping|pouring concrete)\b|কংক্রিট ঢালছে|कंक्रीट डाल/iu, ' pumping'],
    [/\b(bumping|crashing)\b|ধাক্কা খাচ্ছে|टक्कर खा/iu, ' bumping'],
    // Round 16 poses (subject-guarded below).
    [/\b(tremolo)\b|ট্রেমোলো|ट्रेमोलो/iu, ' tremolo'],
    [/\b(spinning|rotating)\b|ঘুরপাক খাচ্ছে|বুম ঘুরছে|बूम घूम|घूम रही कार/iu, ' rotating'],
    [/\b(paving|laying asphalt)\b|রাস্তা পাকা করছে|পেভিং করছে|सड़क पक्की/iu, ' paving'],
    [/\b(drifting)\b|ভাসছে/iu, ' drifting'],
    // Round 17 poses (subject-guarded below).
    [/\b(colour[- ]changing|color[- ]changing|changing colou?r)\b|রঙ বদলাচ্ছে|रंग बदल रही/iu, ' colour changing'],
    [/\b(jetting|ink cloud)\b|জেট করছে|जेट कर/iu, ' jetting'],
    [/\b(screed lowered|screed down)\b|স্ক্রিড নামানো/iu, ' screed lowered'],
    [/\b(drifting|sliding sideways)\b|ড্রিফট করছে|ड्रिफ्ट कर रही/iu, ' drifting'],
    [/\b(grading|levelling|leveling)\b|গ্রেডিং করছে/iu, ' grading'],
    // Round 18 poses (subject-guarded below).
    [/\b(tongue[- ]flick|flicking its tongue|tongue flicking)\b|জিভ ঝলক|जीभ झलक/iu, ' tongue flicking'],
    [/\b(blade angled|angled blade|blade tilted)\b|ব্লেড কোণে|ब्लेड तिरछा/iu, ' blade angled'],
    [/\b(bend note|note bending|bending a note)\b|বাঁকা সুর|मुड़ी धुन/iu, ' bend note'],
    [/\b(turntable rotating|rotating turntable)\b|টার্নটেবল ঘুরছে|टर्नटेबल घूम/iu, ' turntable rotating'],
    [/\b(harvesting|reaping|cutting wheat)\b|ফসল কাটছে|फ़सल काट/iu, ' harvesting'],
    // Round 19 poses (subject-guarded below).
    [/\b(auger raised|raised auger)\b|অগার তোলা|ऑगर उठा/iu, ' auger raised'],
    [/\b(bellows pressed|pressed bellows|bellows closed)\b|বেলো চাপা|धौंकनी दबी/iu, ' bellows pressed'],
    [/\b(spraying|rooster tail)\b|স্প্রে করছে|स्प्रे कर रही/iu, ' spraying'],
    [/\b(glowing|lit up)\b|জ্বলজ্বল করছে|चमक रहा/iu, ' glowing'],
    [/\b(digging deeper|burrowing)\b|গভীর খুঁড়ছে|गहरा खोद/iu, ' digging deeper'],
    // Round 21 poses (subject-guarded below).
    [/\b(trunk sniffing|sniffing the air)\b|শুঁড় শুঁকছে|सूंड सूंघ/iu, ' trunk sniffing'],
    [/\b(ear listening|listening hard)\b|কান পেতে শুনছে|कान लगाकर सुन/iu, ' ear listening'],
    [/\b(brush spinning|brushes spinning)\b|ব্রাশ ঘুরছে|ब्रश घूम/iu, ' brush spinning'],
    [/\b(basket raised|raised basket)\b|বাস্কেট তোলা|बास्केट उठा/iu, ' basket raised'],
    [/\b(hammer striking|striking the strings)\b|হাতুড়ি মারছে|हथौड़ी मार/iu, ' hammer striking'],
    [/\b(thumb plucking|plucking the tines)\b|বুড়ো আঙুলে বাজাচ্ছে|अंगूठे से बजा/iu, ' thumb plucking'],
    // Round 20 poses (subject-guarded below).
    [/\b(neck stretching|stretching its neck|reaching for leaves)\b|ঘাড় টানছে|गर्दन तान/iu, ' neck stretching'],
    [/\b(blade lowered|lowering its blade|blade down)\b|ব্লেড নামানো|ब्लेड नीचे/iu, ' blade lowered'],
    [/\b(skirt inflating|inflating its skirt|skirt inflated)\b|স্কার্ট ফুলছে|स्कर्ट फूल/iu, ' skirt inflating'],
    [/\b(grain pouring|pouring grain)\b|শস্য পড়ছে|अनाज गिर/iu, ' grain pouring'],
    // Round 22 poses (subject-guarded below).
    [/\b(tail curling|curling its tail)\b|লেজ গুটাচ্ছে|লেজ পেঁচাচ্ছে|पूंछ लपेट/iu, ' tail curling'],
    [/\b(ear swivelling|ear swiveling|swivelling its ears)\b|কান ঘোরাচ্ছে|कान घुमा/iu, ' ear swivelling'],
    [/\b(platform rising|rising platform)\b|প্ল্যাটফর্ম উঠছে|प्लेटफ़ॉर्म उठ/iu, ' platform rising'],
    [/\b(bow playing|playing with the bow)\b|ছড়ি বাজাচ্ছে|गज बजा/iu, ' bow playing'],
    [/\b(mallet striking|striking with mallets)\b|ম্যালেট মারছে|मैलेट मार/iu, ' mallet striking'],
    [/\b(boom raised|raised boom|pallet raised)\b|বুম তোলা|बूम उठा/iu, ' boom raised'],
    [/\b(hose lowering|lowering the hose|sucking up)\b|হোস নামাচ্ছে|होज़ उतार/iu, ' hose lowering'],
    // Round 23 poses (subject-guarded below).
    [/\b(ears erect|erect ears|ears pricked)\b|কান খাড়া|कान खड़े/iu, ' ears erect'],
    [/\b(bachi striking|striking with the bachi)\b|বাচি মারছে|बाची मार/iu, ' bachi striking'],
    [/\b(hand slapping|hands slapping|slapping)\b|হাতে চাপড়|हाथ थाप/iu, ' hand slapping'],
    [/\b(sniffing|sniffing the ground)\b|শুঁকছে|सूंघ रहा/iu, ' sniffing'],
    // Round 24 poses (subject-guarded below).
    [/\b(crest raised|raised crest|crest up)\b|ঝুঁটি খাড়া|कलगी खड़ी/iu, ' crest raised'],
    [/\b(climbing a tree|climbing the branch)\b|ডালে উঠছে|चढ़ रही/iu, ' climbing'],
    [/\b(wand spraying|spraying with the wand)\b|ওয়ান্ডে পানি|वैंड से छिड़क/iu, ' wand spraying'],
    [/\b(plucking|plucking the strings)\b|তার টোকা|तार छेड़/iu, ' plucking'],
    [/\b(bass slap|bass tone)\b|বেস চাপড়|बास थाप/iu, ' bass slap'],
    // Round 25 poses (subject-guarded below).
    [/\b(tail raised|raised tail)\b|লেজ তোলা|पूंछ उठी/iu, ' tail raised'],
    [/\b(prowling|stalking low)\b|গুঁড়ি মেরে|दबे पाँव/iu, ' prowling'],
    [/\b(spoil spraying|spraying spoil)\b|মাটি ছিটাচ্ছে|मिट्टी छिड़क/iu, ' spoil spraying'],
    [/\b(slap|hand slap)\b|চাপড়|थाप/iu, ' slap'],
    // Round 28 poses (subject-guarded below).
    [/\b(container raised|raised container|lifting (a |the )?container)\b|কন্টেইনার তোলা|कंटेनर उठा/iu, ' container raised'],
    // Round 29 poses (subject-guarded below).
    [/\b(fifth[- ]wheel raised|raised fifth[- ]wheel)\b|চাকা তোলা|पहिया उठा/iu, ' fifth-wheel raised'],
    [/\b(cutting coal|drum cutting|cutting)\b|কয়লা কাটছে|कोयला काट/iu, ' cutting'],
  ];
  const poseHit = poses.map(([rx, name]) => { const m = rx.exec(caption); return { name, at: m?.index ?? -1, len: m?.[0].length ?? 0 }; })
    // Probing is kiwi/pangolin only; a meerkat digging soil is digging.
    .find(hit => hit.at >= 0 && owns(hit.at, hit.len)
      && (hit.name !== ' probing' || subject === 'kiwi' || subject === 'pangolin')
      && (hit.name !== ' curled into a ball' || ['pangolin', 'hedgehog', 'armadillo'].includes(subject))
      && (hit.name !== ' flattening' || subject === 'road roller' || subject === 'motor grader')
      && (hit.name !== ' drifting' || subject === 'airship' || subject === 'leafy seadragon' || subject === 'cuttlefish' || subject === 'go-kart')
      && (hit.name !== ' playing' || ['saxophone', 'violin', 'guitar', 'gramophone', 'harp', 'accordion', 'banjo', 'mandolin', 'ukulele', 'harmonica', 'concertina', 'hurdy-gurdy', 'dulcimer', 'kalimba', 'erhu', 'steelpan', 'shamisen', 'cajon', 'koto', 'djembe', 'conga', 'gayageum', 'berimbau', 'geomungo', 'kora', 'balafon', 'ngoni', 'mbira', 'xalam', 'sansa', 'akonting', 'kundi', 'bolon', 'seperewa'].includes(subject))
      && (hit.name !== ' breaching' || ['narwhal', 'dolphin', 'shark'].includes(subject))
      && (hit.name !== ' spraying snow' || subject === 'snowplow')
      && (hit.name !== ' dumping' || subject === 'dump truck')
      && (hit.name !== ' pronking' || subject === 'alpaca')
      && (hit.name !== ' glissando' || subject === 'harp')
      && (hit.name !== ' bellows stretched' || subject === 'accordion' || subject === 'concertina')
      && (hit.name !== ' door open' || subject === 'greenhouse')
      && (hit.name !== ' plants growing' || subject === 'greenhouse')
      && (hit.name !== ' empty bed raised' || subject === 'dump truck')
      && (hit.name !== ' towing' || subject === 'tow truck')
      && (hit.name !== ' soaking' || subject === 'capybara' || subject === 'hippo')
      && (hit.name !== ' hook lowering' || subject === 'tow truck' || subject === 'rough-terrain crane' || subject === 'crawler crane')
      && (hit.name !== ' strumming' || ['banjo', 'mandolin', 'guitar', 'ukulele'].includes(subject))
      && (hit.name !== ' galloping' || subject === 'carousel')
      && (hit.name !== ' door glow' || subject === 'igloo' || subject === 'teepee' || subject === 'yurt')
      && (hit.name !== ' pumping' || subject === 'concrete pump')
      && (hit.name !== ' bumping' || subject === 'bumper car')
      && (hit.name !== ' tremolo' || ['mandolin', 'ukulele', 'banjo'].includes(subject))
      && (hit.name !== ' rotating' || ['concrete pump', 'bumper car', 'ferris wheel', 'watermill', 'dutch windmill', 'carousel', 'cement mixer', 'gramophone', 'roundhouse'].includes(subject))
      && (hit.name !== ' paving' || subject === 'asphalt paver')
      && (hit.name !== ' door glow' || ['igloo', 'teepee', 'yurt'].includes(subject))
      && (hit.name !== ' colour changing' || ['cuttlefish', 'chameleon', 'squid'].includes(subject))
      && (hit.name !== ' jetting' || ['cuttlefish', 'squid', 'nautilus'].includes(subject))
      && (hit.name !== ' screed lowered' || subject === 'asphalt paver')
      && (hit.name !== ' grading' || subject === 'motor grader')
      && (hit.name !== ' tongue flicking' || subject === 'numbat' || subject === 'echidna')
      && (hit.name !== ' blade angled' || subject === 'motor grader')
      && (hit.name !== ' bend note' || subject === 'harmonica')
      && (hit.name !== ' turntable rotating' || subject === 'roundhouse')
      && (hit.name !== ' harvesting' || subject === 'combine harvester')
      && (hit.name !== ' auger raised' || subject === 'combine harvester')
      && (hit.name !== ' bellows pressed' || subject === 'concertina')
      && (hit.name !== ' spraying' || subject === 'jet ski' || subject === 'hovercraft' || subject === 'water truck')
      && (hit.name !== ' glowing' || subject === 'water tower' || subject === 'grain silo')
      && (hit.name !== ' digging deeper' || subject === 'echidna')
      && (hit.name !== ' neck stretching' || subject === 'okapi')
      && (hit.name !== ' blade lowered' || subject === 'snow groomer')
      && (hit.name !== ' skirt inflating' || subject === 'hovercraft')
      && (hit.name !== ' grain pouring' || subject === 'grain silo')
      && (hit.name !== ' trunk sniffing' || subject === 'tapir')
      && (hit.name !== ' ear listening' || subject === 'fennec fox')
      && (hit.name !== ' brush spinning' || subject === 'road sweeper')
      && (hit.name !== ' basket raised' || subject === 'cherry picker')
      && (hit.name !== ' hammer striking' || subject === 'dulcimer')
      && (hit.name !== ' thumb plucking' || subject === 'kalimba')
      && (hit.name !== ' tail curling' || subject === 'binturong' || subject === 'fossa')
      && (hit.name !== ' ear swivelling' || subject === 'serval')
      && (hit.name !== ' platform rising' || subject === 'scissor lift')
      && (hit.name !== ' bow playing' || subject === 'erhu')
      && (hit.name !== ' mallet striking' || subject === 'steelpan')
      && (hit.name !== ' boom raised' || subject === 'telehandler')
      && (hit.name !== ' hose lowering' || subject === 'vacuum truck')
      && (hit.name !== ' ears erect' || subject === 'caracal')
      && (hit.name !== ' bachi striking' || subject === 'shamisen')
      && (hit.name !== ' hand slapping' || subject === 'cajon' || subject === 'djembe' || subject === 'conga')
      && (hit.name !== ' sniffing' || subject === 'fossa')
      && (hit.name !== ' crest raised' || subject === 'civet')
      && (hit.name !== ' wand spraying' || subject === 'hydro excavator')
      && (hit.name !== ' plucking' || subject === 'koto' || subject === 'gayageum')
      && (hit.name !== ' bass slap' || subject === 'djembe' || subject === 'conga')
      && (hit.name !== ' tail raised' || subject === 'genet' || subject === 'tayra' || subject === 'olinguito' || subject === 'olingo' || subject === 'ringtail' || subject === 'andean mountain cat')
      && (hit.name !== ' prowling' || subject === 'ocelot' || subject === 'jaguarundi' || subject === 'oncilla' || subject === 'kodkod' || subject === 'pampas cat' || subject === "geoffroy's cat" || subject === 'fishing cat')
      && (hit.name !== ' spoil spraying' || subject === 'suction dredger')
      && (hit.name !== ' slap' || subject === 'conga')
      && (hit.name !== ' container raised' || subject === 'straddle carrier' || subject === 'reach stacker' || subject === 'rubber-tyred gantry crane' || subject === 'mobile harbour crane' || subject === 'ship-to-shore crane')
      && (hit.name !== ' fifth-wheel raised' || subject === 'terminal tractor')
      && (hit.name !== ' cutting' || subject === 'continuous miner' || subject === 'longwall shearer'));
  const pose = poseHit?.name ?? '';
  const accessories: [RegExp, string][] = [
    [/\bsunglasses\b|রোদচশমা/iu, 'sunglasses'],
    [/\bglasses\b|চশমা|चश्मा/iu, 'glasses'],
    [/\b(scarf|scarves)\b|স্কার্ফ|मफलर|गुलूबंद/iu, 'scarf'],
    [/\b(bandana|bandanas)\b|ব্যান্ডানা/iu, 'bandana'],
    [/\b(collar|collars)\b|কলার/iu, 'collar'],
    [/\b(necklace|necklaces)\b|গলার হার|हार/iu, 'necklace'],
    [/\b(bow|bows)\b|ফিতার বো|(?<![\u0980-\u09ff])বো(?![\u0980-\u09ff])|धनुष|रिबन/iu, 'bow'],
  ];
  // Round 9: two accessories on one subject, each with its own
  // colour ("লাল স্কার্ফ আর চশমা পরা গরিলা").
  const worn: string[] = [];
  for (const [rx, name] of accessories) {
    const m = rx.exec(caption);
    if (!m || !owns(m.index, m[0].length)) continue;
    // Round 22: "erhu bow playing" — instrument bow, not accessory.
    if (name === 'bow' && /^\s+(playing|moving)\b/iu.test(caption.slice(m.index + m[0].length))) continue;
    const before = caption.slice(Math.max(0, m.index - 28), m.index);
    const colorWord = nearestColorWord(before);
    worn.push(`${colorWord ? COLOR_WORDS[colorWord] + ' ' : ''}${name}`);
    if (worn.length === 4) break; // round 12: four accessories
  }
  return worn.length ? `${pose} with a ${worn.join(' and ')}` : pose;
}
const ROAD_WORDS = /^(road|roads|রাস্তা|रास्ता|सड़क)/iu;
const CONCRETE_VEHICLES = new Set(['bus', 'truck', 'fire truck', 'tractor', 'helicopter', 'scooter', 'ambulance', 'train', 'rickshaw', 'bicycle', 'bullock cart', 'police car', 'ice cream van', 'cement mixer', 'excavator', 'hot dog cart', 'garbage truck', 'crane truck', 'forklift', 'bulldozer', 'road roller', 'snowplow', 'cable car', 'dump truck', 'tow truck', 'concrete pump', 'bumper car', 'asphalt paver', 'go-kart', 'motor grader', 'snowmobile', 'combine harvester', 'jet ski', 'snow groomer', 'hovercraft', 'road sweeper', 'cherry picker', 'water truck', 'scissor lift', 'vacuum truck', 'telehandler', 'hydro excavator', 'rough-terrain crane', 'crawler crane', 'reach stacker', 'bucket-wheel excavator', 'terminal tractor', 'bucket chain excavator', 'rubber-tyred gantry crane', 'rope shovel', 'straddle carrier', 'dragline excavator', 'ship-to-shore crane', 'longwall shearer', 'mobile harbour crane', 'continuous miner']);
function detectSceneSubjects(caption: string,sourceDirected=false): DetectedSubject[] {
  const found: (DetectedSubject & { span: [number, number]; roadOnly?: boolean })[] = [];
  for (const entry of SUBJECTS) {
    for (const match of subjectHits(caption,entry,sourceDirected)) {
      const index = match.index ?? 0;
      const span: [number, number] = [index, index + match[0].length];
      // A more specific subject already claiming this span wins (list order).
      if (found.some(f => span[0] < f.span[1] && f.span[0] < span[1])) continue;
      if (found.some(f => f.subject === entry.subject)) continue;
      const before = caption.slice(Math.max(0, index - 42), index);
      // A fish in the pelican's pouch is cargo, not a subject.
      if (entry.subject === 'fish' && /fish in (its|the) pouch|থলিতে মাছ|थैली में मछली/iu.test(caption)) continue;
      // "by/on/at the sea" names the setting, not a wave subject.
      if (entry.subject === 'ocean wave' && /^(sea|ocean)$/i.test(match[0]) && /\b(?:by|at|near)\s+(?:the\s+)?$/i.test(before)) continue;
      if (entry.subject === 'sun' && /sunrise|sunset/i.test(match[0])) continue;
      // Round 15: carousel horses are part of the carousel, not a
      // separate horse subject ("ক্যারোসেলের ঘোড়া ছুটছে").
      if (entry.subject === 'horse' && /\bcarousel\b|ক্যারোসেল|कैरोसेल/iu.test(caption)) continue;
      // A visibly gathering plural human subject is a group, not an
      // isolated portrait. The small representative group is a visual
      // staging choice, never a claimed headcount; explicit numbers win.
      const after = caption.slice(index + match[0].length, index + match[0].length + 55);
      const gatheringPeople = entry.subject === 'person' && (
        /^(?:people|men|workers|students|children)$/iu.test(match[0]) && /^\s+(?:(?:are|were|have)\s+)?(?:gather\w*|assemble\w*|meet\w*|crowd\w*|congregat\w*)\b/iu.test(after) ||
        /^(?:মানুষ|লোক)$/u.test(match[0]) && /^\s*(?:জন|েরা|রা)?\s*(?:একত্র|জড়ো|জমায়েত)/u.test(after) ||
        /^(?:लोग|बच्चे)$/u.test(match[0]) && /^\s*(?:इकट्ठ|जमा|एकत्र)/u.test(after));
      let count = gatheringPeople ? 3 : 1;
      for (const [countRx, n] of COUNT_WORDS) {
        // Round 11: the LAST count word before the subject owns it
        // ("two gorillas, three koalas and two scooters" — the
        // first "two" also reaches the scooters through the gap,
        // and rejecting it must not lose the second "two").
        // Retry on shorter suffixes until the count word found
        // has no earlier subject between it and this one.
        let owned = false;
        for (let drop = 0; drop < before.length; drop++) {
          const suffix = before.slice(drop);
          const cm = countRx.exec(suffix);
          if (!cm) break;
          const countAt = index - suffix.length + cm.index;
          // Round 15: a subject named between the count word and
          // this one owns the count, even if that subject's entry
          // has not been scanned yet (pangolin is listed before
          // scooter, so "two scooters and a pangolin" made two
          // pangolins once the stage cap stopped hiding it).
          const gapText = caption.slice(countAt, index).replace(/^\S+\s+/, '')
            .replace(/বেগুনি|बैंगनी/g, ''); // purple, not eggplant
          const stolen = SUBJECTS.some(e => e.subject !== entry.subject
            && subjectHits(gapText,e,sourceDirected).length>0);
          if (stolen || found.some(f => f.span[0] > countAt && f.span[0] < index)) {
            drop = countAt - (index - before.length);
            continue;
          }
          owned = true;
          break;
        }
        if (!owned) continue;
        count = n;
        break;
      }
      const colorWord = nearestColorWord(before);
      found.push({ subject: entry.subject, index, count, span, sourceMention:pulseVisualSourceMention(caption,match[0],index,entry.subject), ...(colorWord ? { accent: COLOR_WORDS[colorWord] } : {}),
        ...(entry.subject === 'car' && ROAD_WORDS.test(match[0]) ? { roadOnly: true } : {}) } as DetectedSubject & { span: [number, number]; roadOnly?: boolean });
    }
  }
  const hasConcreteVehicle = found.some(f => CONCRETE_VEHICLES.has(f.subject));
  return found
    .filter(f => !(hasConcreteVehicle && (f as { roadOnly?: boolean }).roadOnly))
    .sort((a, b) => a.index - b.index).map(({ span: _span, roadOnly: _roadOnly, ...rest }) => rest as DetectedSubject);
}
function detectVariant(caption: string): VectorSceneVariant {
  if (/\b(night|midnight|moonlight)\b|রাতে|রাত|রাত্রি|रात में|रात|raat/iu.test(caption)) return 'night';
  if (/\b(monsoon|rain|raining|storm|thunder)\b|বর্ষা|বৃষ্টি|ঝড়|बारिश|तूफान|baarish/iu.test(caption)) return 'monsoon';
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
function clarityBoost(production: PulseVectorForgeProduction, variant: VectorSceneVariant,
  skyLuminance = 0.6): PulseVectorForgeProduction {
  const boosted = recolorProduction(production, variant === 'day' ? 'minimal' : variant);
  // Contrast-aware repair: darken+saturate against a light sky, lighten
  // against a dark sky — flat separation by value, never a muddy wash.
  const lift = (hex: string) => {
    if (!/^#[\da-f]{6}$/i.test(hex)) return hex;
    const n = parseInt(hex.slice(1), 16);
    const channels = [n >> 16 & 255, n >> 8 & 255, n & 255];
    const grey = (channels[0] + channels[1] + channels[2]) / 3;
    const ch = (v: number) => {
      const saturated = grey + (v - grey) * 1.35;
      const shifted = skyLuminance > 0.42 ? saturated * 0.72 : saturated + (255 - saturated) * 0.22;
      return Math.round(Math.max(0, Math.min(255, shifted))).toString(16).padStart(2, '0');
    };
    return '#' + channels.map(ch).join('');
  };
  const paths = boosted.graphic.paths.map(path => {
    const copy = structuredClone(path);
    if (isTirePath(copy.name)) return copy;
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
const isTirePath = (name: string) => /\btire\b|\btyre\b/i.test(name);
function protectTires(
  before: PulseVectorForgeProduction, after: PulseVectorForgeProduction,
): PulseVectorForgeProduction {
  const tireFills = new Map(before.graphic.paths
    .filter(path => isTirePath(path.name)).map(path => [path.pathId, path.fill]));
  if (!tireFills.size) return after;
  return {
    ...after,
    graphic: {
      ...after.graphic,
      paths: after.graphic.paths.map(path =>
        isTirePath(path.name)
          ? { ...path, fill: tireFills.get(path.pathId) ?? [...tireFills.values()][0] } : path),
    },
  };
}
function recolorProduction(production: PulseVectorForgeProduction, variant: VectorSceneVariant): PulseVectorForgeProduction {
  if (variant === 'day') return production;
  return protectTires(production, {
    ...production,
    graphic: applyVectorSceneVariant(production.graphic, variant),
    manifest: production.manifest.map(entry => ({
      ...entry,
      ...(entry.palette ? { palette: entry.palette.map(color => variantColor(color, variant)) } : {}),
    })),
  });
}
/** Manual production for template graphics (map): manifest per path so
 * every region/label layer stays independently animatable. */
function productionFromGraphic(
  subject: string, graphic: VectorGraphic, caption: string, durationSec: number,
): PulseVectorForgeProduction {
  const paths = graphic.paths.map((path, index) => ({ ...path, pathId: path.pathId ?? `tpl-${index}` }));
  const full: VectorGraphic = { ...graphic, paths };
  return {
    subject,
    direction: {
      version: 1, title: graphic.title, description: caption.trim().slice(0,500), commands: [],
      timing: { startSec: 0, durationSec },
    },
    graphic: full,
    manifest: paths.map((path, index) => ({
      id: path.pathId!, name: path.name, zIndex: index, pathIds: [path.pathId!],
      bounds: { left: 0, top: 0, right: 1000, bottom: 1000 },
    })),
  };
}

/**
 * Direct a full staged scene from one caption/prompt, or return null when
 * the caption does not name a composable scene (the single-graphic or
 * existing treatment then stands). Zero manual intervention: parsing,
 * composition, variation and quality self-check all happen in-engine.
 * Phase 9: PulseCut also chooses a scene template, one text tier, a
 * contrast direction, semantic colour tokens and motion metadata.
 */
const GENERIC_BIRD_MENTION=/\bbirds?\b|পাখি|पक्षी|चिड़िया/giu;
export function directPulseVectorScene(request: PulseVectorForgeRequest): PulseVectorSceneProduction | null {
  const caption = typeof request.caption === 'string' ? request.caption.trim() : '';
  if (!caption || !(request.durationSec > 0)) return null;
  if (UNSUPPORTED_SUBJECTS.test(caption)) return null;
  // The scene producer has species-specific entries but no generic bird
  // scene route. Reject any uncovered explicit bird mention rather than
  // claiming a complete scene after dropping it.
  const namedBirdSpans = SUBJECTS.flatMap(entry => [...caption.matchAll(new RegExp(entry.rx.source, entry.rx.flags.includes('g') ? entry.rx.flags : entry.rx.flags + 'g'))].map(m => [m.index!, m.index! + m[0].length]));
  if ([...caption.matchAll(GENERIC_BIRD_MENTION)].some(m => !namedBirdSpans.some(([a,b]) => a <= m.index! && b >= m.index!+m[0].length))) return null;
  if (requestsOpenVectorComposition(caption)) return null;
  const rich=planEnvironmentalScene(caption);
  const sourceSubjects=request.sourceDirected?detectSceneSubjects(caption,true):undefined;
  const richCoversLiteralActors=!sourceSubjects||sourceSubjects.every(x=>isEnvironmentalSubject(x.subject));
  if(rich?.fidelity&&richCoversLiteralActors){
    if(rich.issues.length||rich.fidelity.status==='partial')return null;
    const sky=rich.assets.find(a=>a.kind==='sky')!;
    const backgroundProduction=productionFromGraphic('background',sky.graphic,caption,request.durationSec);
    const variant=detectVariant(caption), staging=request.staging??'balanced';
    const subjectRows=Object.entries(rich.expected).filter(([role])=>role!=='sky'&&role!=='land').map(([subject,count])=>({subject,count:count??1}));
    const intelligence=planVectorForgeScene({caption,subjects:subjectRows,variant,staging,sceneIndex:request.sceneIndex,captionSafeArea:request.captionSafeArea??'none'});
    const totalPaths=rich.assets.reduce((n,a)=>n+a.graphic.paths.length,0),maxGraphicPaths=Math.max(...rich.assets.map(a=>a.graphic.paths.length));
    const contrast=applyContrastDirection(sky.graphic,null,'balanced','Natural environmental palette').meta;
    const choice:TemplateChoice={template:'scene',reason:'Independent grounded natural scene roles and explicit component audit'};
    return {variant,staging,presentation:'scene',caption,background:{kind:'sky',production:backgroundProduction},subjects:[],
      environment:rich,quality:{ok:true,issues:[],totalPaths,maxGraphicPaths},template:'scene',templateReason:choice.reason,
      textTier:textTierFor(choice,caption),contrast,semanticTokens:assignSemanticTokens(subjectRows.map(s=>s.subject),request.semanticTokens??{}),
      motion:motionDirection({template:'scene',durationSec:request.durationSec,sceneIndex:request.sceneIndex,partNames:rich.assets.map(a=>a.graphic.title)}),
      components:{},intelligence,qc:{ok:true,issues:[],repairs:['Structural role/count/component checks only; visual recognition not assessed automatically'],totalPaths,maxGraphicPaths,palette:intelligence.palette,captionIntrusionPct:0}};
  }
  const detected = detectSceneSubjects(caption,request.sourceDirected);
  // Concrete subjects outrank setting-implied ones (weather/village words)
  // when the stage is full, so a named crowd is never crowded out by rain.
  const settingImplied = new Set(['rain cloud', 'house', 'sun', 'tree', 'city skyline', 'farm']);
  const totalCount = detected.reduce((n, d) => n + d.count, 0);
  // Round 10: the stage holds six, but setting-implied subjects
  // (tree/house/rain from setting words) never eat a counted
  // subject's slot — five counted animals plus a forest word is
  // five subjects, not five plus a tree.
  const concreteCount = detected.filter(d => !settingImplied.has(d.subject))
    .reduce((n, d) => n + d.count, 0);
  const ranked = [...detected].sort((a, b) =>
    Number(settingImplied.has(a.subject)) - Number(settingImplied.has(b.subject)));
  let expanded: DetectedSubject[] = [];
  for (const entry of ranked) {
    if (settingImplied.has(entry.subject) && concreteCount >= 5) continue;
    for (let i = 0; i < entry.count && expanded.length < 28; i++) expanded.push(entry); // round 32: stage holds twenty-eight
  }
  expanded.sort((a, b) => a.index - b.index);
  const variant = detectVariant(caption);
  const background = detectBackground(caption, detected.map(d => d.subject), variant);
  // Phase 9: template first — it drives presentation, staging and text tier.
  const autoChoice = chooseSceneTemplate(caption);
  const choice: TemplateChoice = request.template && request.template !== autoChoice.template
    ? {
      template: request.template, reason: 'PulseCut-directed template: ' + request.template,
      ...(request.template === 'map' ? { mapStyle: request.mapStyle ?? autoChoice.mapStyle ?? 'dark-highlight' } : {}),
      ...(request.template === 'metaphor-prop' ? { propSubject: autoChoice.propSubject ?? 'anchor' } : {}),
      ...(request.template === 'split-screen'
        ? { splitMapSide: autoChoice.splitMapSide ?? false, splitPhotoFrame: autoChoice.splitPhotoFrame ?? true } : {}),
    }
    : { ...autoChoice, ...(request.mapStyle ? { mapStyle: request.mapStyle } : {}) };
  const template = choice.template;
  if (template === 'metaphor-prop' && choice.propSubject) {
    const others = expanded.filter(entry => entry.subject !== choice.propSubject).slice(0, 2);
    expanded = [{ subject: choice.propSubject, index: -1, count: 1 },
      ...(others.length ? others : [{ subject: 'person', index: -1, count: 1 }])];
  }
  if (template === 'map') expanded = expanded.filter(entry => entry.subject !== 'map pin').slice(0, 1);
  if (template === 'split-screen' && choice.splitMapSide && choice.splitPhotoFrame) expanded = [];
  // Phase 8: PulseCut chooses presentation + staging from caption type.
  // Owner correction: no speech-bubble/caption text in illustrations.
  // Dialogue is a staged scene; typography is a separate explicit function.
  const presentation: VectorPresentation = request.presentation === 'speech-bubble' ? 'scene'
    : request.presentation ??
    (template === 'data-diagram' ? 'diagram'
    : template === 'scene' && /\b(app|screen|data|notification)\b|অ্যাপ|ऐप|डेटा/iu.test(caption) ? 'screen'
    : 'scene');
  const staging: VectorStagingVariant = request.staging ??
    (template === 'dialogue' && expanded.length >= 2 ? 'thirds'
    : template === 'metaphor-prop' ? 'scale-contrast'
    : expanded.length >= 2 && /\b(than|compared|versus|vs|bigger|smaller|giant|tiny)\b|চেয়ে|तुलना|से ज़्यादा/iu.test(caption) ? 'scale-contrast'
    : 'balanced');
  // Vector Forge intelligence: composition plan from the instruction.
  // Manual staging wins; a repeated subject set is reframed, never repeated.
  const intelligence = planVectorForgeScene({
    caption,
    subjects: expanded.map(e => ({ subject: e.subject, count: e.count, ...('accent' in e && e.accent ? { accent: e.accent } : {}) })),
    variant,
    ...(request.manualStaging ? { staging } : {}),
    sceneIndex: request.sceneIndex,
    previousSignature: request.previousSceneSignature,
    motifSubjects: request.motifSubjects,
    gradeLook: request.gradeLook,
    gradeArcPosition: request.gradeArcPosition,
    captionSafeArea: request.captionSafeArea ?? 'none',
    namedPartColors: request.namedPartColors,
  });
  const effectiveStaging: VectorStagingVariant =
    !request.manualStaging && request.previousSceneSignature && intelligence.staging !== staging
      ? intelligence.staging : staging;
  const templateScene = template !== 'scene';
  const isScene = templateScene || expanded.length >= 2
    || (expanded.length === 1 && (background.explicit || variant !== 'day'));
  if (!isScene) return null;
  const accent = request.accentColor && hex.test(request.accentColor) ? request.accentColor.toLowerCase() : undefined;
  const semanticTokens = assignSemanticTokens(
    expanded.map(entry => entry.subject), request.semanticTokens ?? {});
  const heroToken = expanded.length ? semanticTokenFor(expanded[0].subject, semanticTokens) : undefined;
  const planEntries = expanded.filter(entry => presentation !== 'screen' || entry.subject !== 'smartphone');
  // Template scenes may carry no subjects (map, split map+photo, data,
  // kinetic): plan the background with a placeholder, then drop it.
  // Kinetic statements darken a real setting scene (house + tree).
  const dropPlanSubjects = planEntries.length === 0 && template !== 'kinetic-statement';
  const effectiveEntries = planEntries.length ? planEntries
    : template === 'kinetic-statement'
      ? [{ subject: 'house', index: -1, count: 1 }, { subject: 'tree', index: -1, count: 1 }]
      : [{ subject: 'house', index: -1, count: 1 }];
  const plan = composeVectorScenePlan({
    subjects: effectiveEntries.map(entry => ({
      subject: entry.subject,
      prompt: `A polished detailed ${'accent' in entry && entry.accent ? entry.accent + ' ' : ''}${entry.subject}${captionDirection(caption, entry.subject, detected)}`,
    })),
    background: background.kind,
    variant,
    staging: effectiveStaging,
  });
  let backgroundProduction: PulseVectorForgeProduction | null;
  if (template === 'map') {
    backgroundProduction = productionFromGraphic('map',
      mapScene(choice.mapStyle ?? 'dark-highlight', heroToken).graphic, caption, request.durationSec);
  } else {
    backgroundProduction = productionFromDirection(
      plan.background.direction, 'background', caption, request.durationSec, 0, accent);
  }
  if (!backgroundProduction) return null;
  const subjects: PulseVectorSceneSubject[] = [];
  for (const [index, subjectPlan] of (dropPlanSubjects ? [] : plan.subjects).entries()) {
    const stagger = Math.min(index * 0.35, Math.max(0, request.durationSec * 0.4));
    const production = productionFromDirection(
      subjectPlan.direction, subjectPlan.subject, caption, request.durationSec, stagger, accent,
      effectiveEntries[index]?.subject===subjectPlan.subject ? effectiveEntries[index].sourceMention : undefined);
    if (!production) return null;
    let slot = subjectPlan.slot;
    if (template === 'map') slot = { x: 3, y: 56, width: 27, height: 42 };
    if (template === 'split-screen') {
      const rightSide = choice.splitMapSide ? true : index > 0 && !choice.splitPhotoFrame;
      slot = {
        x: (rightSide ? 54 : 2) + (slot.x / 100) * 44,
        y: slot.y, width: slot.width * 0.46, height: slot.height,
      };
    }
    let subjectProduction = recolorProduction(production, variant);
    if (variant === 'night' && subjectPlan.subject === 'police car') {
      // Round 6: at night the light bar actually glows — siren glow
      // halos grow and brighten over the dark scene (flat shapes,
      // no blur), headlight gets its own warm halo.
      subjectProduction = {
        ...subjectProduction,
        graphic: {
          ...subjectProduction.graphic,
          paths: subjectProduction.graphic.paths.map(path => {
            if (!/siren glow/.test(path.name)) return path;
            const cx = path.nodes.reduce((a, n) => a + n.x, 0) / path.nodes.length;
            const cy = path.nodes.reduce((a, n) => a + n.y, 0) / path.nodes.length;
            const grow = (v: number, c: number) => Math.round((c + (v - c) * 1.9) * 100) / 100;
            return {
              ...path,
              // "wash", not "glow": the flat-style flatten strips
              // glow/shine-named shading, a flat tint wash survives.
              name: path.name.replace(/siren glow/, 'siren wash'),
              // Bright wash colours: the night recolour muted the
              // original glow to mud; the halo must read as light.
              fill: /Accent/.test(path.name) ? '#e85a6e' : '#5a93e8',
              appearance: { ...(path.appearance ?? {}), opacity: 0.45 },
              nodes: path.nodes.map(n => ({
                x: grow(n.x, cx), y: grow(n.y, cy),
                ...(n.in ? { in: [grow(n.in[0], cx), grow(n.in[1], cy)] as [number, number] } : {}),
                ...(n.out ? { out: [grow(n.out[0], cx), grow(n.out[1], cy)] as [number, number] } : {}),
              })),
            };
          }),
        },
      };
    }
    subjects.push({
      subject: subjectPlan.subject,
      production: subjectProduction,
      slot,
      zIndex: subjectPlan.zIndex,
    });
  }
  // Phase 9 contrast direction: chosen by value+saturation rules, recorded
  // with before/after measures. Map grounds are already designed saturated
  // or muted, so they are measured, not recoloured.
  const contrastChoice = request.contrastDirection
    ? { direction: request.contrastDirection, reason: 'PulseCut-directed contrast: ' + request.contrastDirection }
    : chooseContrastDirection({
      template, mapStyle: choice.mapStyle, sceneIndex: request.sceneIndex, caption, staging,
    });
  const contrastApplied = applyContrastDirection(
    backgroundProduction.graphic,
    subjects[0]?.production.graphic ?? null,
    template === 'map' ? 'balanced' : contrastChoice.direction,
    contrastChoice.reason);
  if (template !== 'map') {
    backgroundProduction = { ...backgroundProduction, graphic: contrastApplied.background };
    if (subjects[0] && contrastApplied.hero) {
      subjects[0] = { ...subjects[0], production: { ...subjects[0].production, graphic: contrastApplied.hero } };
    }
  }
  const contrast: ContrastMeta = template === 'map'
    ? { ...contrastApplied.meta, direction: contrastChoice.direction }
    : contrastApplied.meta;
  let quality = assessVectorSceneQuality({
    backgroundGraphic: backgroundProduction.graphic,
    subjects: subjects.map(s => ({ subject: s.subject, graphic: s.production.graphic, slot: s.slot })),
    staging: effectiveStaging,
  });
  // Clarity repair: weak separation gets a lightening pass so subjects
  // read instantly against the background (never a muddy wash-out).
  if (!quality.ok && quality.issues.some(issue => /contrast/.test(issue))) {
    const skyPath = backgroundProduction.graphic.paths.find(p => p.name === 'Background sky');
    const skyColor = skyPath?.fill && skyPath.fill !== 'none' ? skyPath.fill
      : skyPath?.paintStack?.find(l => l.kind === 'fill')?.color;
    const skyLum = skyColor && hex.test(skyColor)
      ? (0.2126 * parseInt(skyColor.slice(1, 3), 16) + 0.7152 * parseInt(skyColor.slice(3, 5), 16)
        + 0.0722 * parseInt(skyColor.slice(5, 7), 16)) / 255 : 0.6;
    for (const subject of subjects) subject.production = clarityBoost(subject.production, variant, skyLum);
    quality = assessVectorSceneQuality({
      backgroundGraphic: backgroundProduction.graphic,
      subjects: subjects.map(s => ({ subject: s.subject, graphic: s.production.graphic, slot: s.slot })),
      staging: effectiveStaging,
    });
  }
  // Flat 2D guarantee (default): strip volumetric shading so the scene can
  // never read as 3D / low-poly / pseudo-3D. Manual opt-out only.
  if (request.flatStyle !== false) {
    backgroundProduction = { ...backgroundProduction, graphic: flattenVectorGraphic(backgroundProduction.graphic) };
    for (const subject of subjects) {
      subject.production = { ...subject.production, graphic: flattenVectorGraphic(subject.production.graphic) };
    }
  }
  // Caption negative-space repair (opt-in) + self-QC against instruction.
  let qcRepairs: string[] = [];
  if (request.captionSafeArea && request.captionSafeArea !== 'none' && template === 'scene') {
    const repaired = repairSlotsForCaption(subjects.map(s => s.slot), request.captionSafeArea);
    repaired.slots.forEach((slot, i) => { subjects[i] = { ...subjects[i], slot }; });
    qcRepairs = repaired.repairs;
  }
  const qc: VectorForgeQc = {
    ...assessVectorForgeScene({
      expectedSubjects: expanded.map(e => e.subject),
      producedSubjects: subjects.map(s => s.subject),
      background: backgroundProduction.graphic,
      subjects: subjects.map(s => ({ subject: s.subject, graphic: s.production.graphic, slot: s.slot })),
      namedPartColors: request.namedPartColors,
      gradeLook: request.gradeLook,
      gradeArcPosition: request.gradeArcPosition,
      captionSafeArea: request.captionSafeArea ?? 'none',
    }),
    repairs: qcRepairs,
  };
  if (request.flatStyle !== false
    && ![backgroundProduction.graphic, ...subjects.map(s => s.production.graphic)].every(isFlatVectorGraphic)) {
    qc.issues.push('non-flat shading remains (gradient/shadow/glow): would read as 3D');
    qc.ok = false;
  }
  const components = {
    ...(extractDate(caption) ? { date: extractDate(caption)! } : {}),
    ...(extractSource(caption) ? { source: extractSource(caption)! } : {}),
    ...(extractStat(caption) ? { stat: extractStat(caption)! } : {}),
  };
  const motion = motionDirection({
    template, durationSec: request.durationSec, sceneIndex: request.sceneIndex,
    partNames: subjects.flatMap(s => s.production.manifest.map(entry => entry.name)),
    topicShift: request.topicShift,
    callbackSceneIndex: request.callbackSceneIndex,
    callbackSubjects: request.callbackSceneIndex !== undefined ? subjects.map(s => s.subject) : undefined,
    mapHighlight: template === 'map' || choice.splitMapSide
      ? mapScene(choice.mapStyle ?? 'dark-highlight').highlightBounds : undefined,
  });
  const environment=template==='scene'&&presentation==='scene' ? planEnvironmentalScene(caption):null;
  return {
    ...(environment&&!environment.issues.length?{environment}:{}),
    variant,
    staging: effectiveStaging,
    presentation,
    caption,
    background: { kind: background.kind, production: backgroundProduction },
    subjects,
    quality,
    template,
    templateReason: choice.reason,
    textTier: textTierFor(choice, caption),
    contrast,
    semanticTokens,
    motion,
    ...(choice.mapStyle ? { mapStyle: choice.mapStyle } : {}),
    ...(choice.propSubject ? { propSubject: choice.propSubject } : {}),
    components,
    intelligence: { ...intelligence, staging: effectiveStaging },
    qc,
  };
}
/** Scene layers: background full-frame, then each subject in its staged slot,
 * every part independently animatable on its directed staggered timing.
 * Phase 9 overlays follow the template and its single text tier. */
export function pulseVectorSceneElements(
  scene: PulseVectorSceneProduction,
  box: { x: number; y: number; width: number; height: number },
  idPrefix: string,
  baseZIndex: number,
  sourceAspect?: '16:9'|'9:16'|'1:1'|'4:5',
): CanvasElement[] {
  const environment=scene.environment;
  const elements = environment
    ? environmentalSceneElements(environment,box,idPrefix,baseZIndex).map(e=>e.vectorGraphic&&(e.diagramFit==='fill'||e.label==='Vector Forge / Background / Sky')
      ? {...e,diagramFit:'fill' as const,imageUrl:pulseNormalizedVectorDataUrl(e.vectorGraphic)} : e)
    : pulseVectorForgeElements(scene.background.production, box, `${idPrefix}-bg`, baseZIndex);
  const foreground=environment
    ? scene.subjects.filter(subject=>!isEnvironmentalSubject(subject.subject))
    : scene.subjects;
  const groundedSiblingSubjects=new Set(foreground.filter(subject=>subject.production.sourceMention).map(subject=>subject.subject.trim().toLowerCase()));
  foreground.forEach((subject, index) => {
    const slotBox = {
      x: box.x + (subject.slot.x / 100) * box.width,
      y: box.y + (subject.slot.y / 100) * box.height,
      width: (subject.slot.width / 100) * box.width,
      height: (subject.slot.height / 100) * box.height,
    };
    // Flood assets often contain a stock rescue boat, a submerged house
    // and active rainfall. Floodwater alone establishes none of those
    // events; keep only the source-supported physical parts at this seam.
    const production=subject.subject==='flood'&&subject.production.sourceMention?{
      ...subject.production,
      manifest:subject.production.manifest.filter(entry=>{
        if(/^rescue boat$/i.test(entry.name))return !groundedSiblingSubjects.has('boat') && /\b(?:boats?|rafts?|canoes?)\b|নৌকা|ভেলা|नाव/iu.test(scene.caption);
        if(/^house$/i.test(entry.name))return !groundedSiblingSubjects.has('house') && /\b(?:houses?|homes?|buildings?|village)\b|বাড়ি|বাড়ি|গ্রাম|घर|गाँव|गांव/iu.test(scene.caption);
        if(/^(?:storm cloud|rain)$/i.test(entry.name))return /\b(?:rain\w*|storms?|thunder|monsoon)\b|বৃষ্টি|ঝড়|বর্ষা|बारिश|तूफान/iu.test(scene.caption);
        return true;
      }),
    }:subject.production;
    elements.push(...pulseVectorForgeElements(
      production, sourceAspect?sourceBoundVectorSlot(production.graphic,slotBox,sourceAspect,true,foreground.length===1?.76:.78):slotBox, `${idPrefix}-s${index}`, baseZIndex + (environment?50:10) + index * 10, groundedSiblingSubjects));
  });
  const overlayZ = baseZIndex + 100;
  const heroToken = scene.subjects.length
    ? semanticTokenFor(scene.subjects[0].subject, scene.semanticTokens) : '#e2703a';
  const choice = chooseSceneTemplate(scene.caption);
  // Owner correction: illustrations carry NO burned-in caption text — no
  // speech bubble, data pill, kinetic letters, date banner, source pill or
  // in-world caption. Those are typography-function outputs, explicit only
  // (typographyElementsForCaption), never scene defaults. Graphic overlays
  // (map, split divider, photo frame, diagram layers, screen prop) remain.
  if (scene.template === 'split-screen') {
    if (choice.splitMapSide) {
      // Map graphic only; labels are typography, not burned into the scene.
      elements.push(mapSceneElements(scene.caption, scene.mapStyle ?? 'dark-highlight',
        { x: box.x, y: box.y, width: box.width * 0.52, height: box.height },
        idPrefix, overlayZ, heroToken)[0]);
    }
    if (choice.splitPhotoFrame) {
      const frame = photoFrameGraphic();
      elements.push({
        id: `${idPrefix}-photo-frame`, type: 'image', label: 'Explainer / photo frame slot (user media)',
        ...box, zIndex: overlayZ + 5, color: '#1d3557', fontSize: 30, opacity: 1,
        animation: 'slide-right', easing: 'ease-out', animDuration: 0.5, delay: 0.45,
        vectorGraphic: frame, imageUrl: vectorDataUrl(frame), diagram: true,
      } as CanvasElement);
    }
    const divider = splitDividerGraphic();
    elements.push({
      id: `${idPrefix}-split-divider`, type: 'image', label: 'Explainer / split divider',
      ...box, zIndex: overlayZ + 8, color: '#f0bd45', fontSize: 30, opacity: 1,
      animation: 'fade', easing: 'ease-out', animDuration: 0.35, delay: 0.2,
      vectorGraphic: divider, imageUrl: vectorDataUrl(divider), diagram: true,
    } as CanvasElement);
  } else if (scene.presentation === 'diagram') {
    elements.push(...diagramElements(box, idPrefix, overlayZ, heroToken));
  } else if (scene.presentation === 'screen') {
    // Screen prop graphic only — no caption text burned onto the screen.
    elements.push(screenPropElements(scene.caption,
      { x: box.x + box.width * 0.58, y: box.y + box.height * 0.08, width: box.width * 0.4, height: box.height * 0.84 },
      idPrefix, overlayZ, 'phone')[0]);
  }
  return elements;
}

/** Subject names PulseCut's scene director uses for script understanding. */
export function detectSceneSubjectsForDirector(caption: string,sourceDirected=false): string[] {
  if (UNSUPPORTED_SUBJECTS.test(caption)) return [];
  return detectSceneSubjects(caption,sourceDirected).map(d => d.subject);
}


/** Source mentions are exposed before choosing the visual engine. Unlike
 * the old whole-caption detector, a single unsupported noun does not
 * erase independent source-owned objects that the producer CAN draw. */
export function collectPulseLiteralMentions(caption:string):readonly {subject:string;mention:PulseVisualSourceMention;count:number}[]{
 return detectSceneSubjects(caption,true).flatMap(r=>r.sourceMention?[{subject:r.subject,mention:r.sourceMention,count:r.count}]:[]);
}
/** Match the existing manual planner's canonical noun exactly, never its
 * broader thematic aliases. Unlike enumerating another catalogue, this
 * automatically uses every existing literal canonical manual subject. */
function canonicalManualSpan(caption:string,canonical:string){
 const escaped=canonical.replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+');
 const plural=canonical.endsWith('y')?canonical.slice(0,-1)+'ies':canonical+'s';
 const alternatives=[escaped,plural.replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+')].join('|');
 const matches=[...caption.matchAll(new RegExp('(?<![\\p{L}\\p{M}\\p{N}])(?:'+alternatives+')(?![\\p{L}\\p{M}\\p{N}])','giu'))];
 return matches.length===1?matches[0]:undefined;
}
export function collectPulseCanonicalMentions(caption:string):readonly {subject:string;mention:PulseVisualSourceMention;count:number}[]{
 if(editorialIsNegated(caption))return [];
 const matched=extractStagedSubjects(caption).flatMap(row=>{
  const hit=canonicalManualSpan(caption,row.subject);
  const mention=hit&&pulseVisualSourceMention(caption,hit[0],hit.index!,row.subject);
  return mention?[{subject:row.subject,mention,count:row.count??1}]:[];
 });
 // The long-standing uncovered generic bird guard already knows the
 // exact EN/BN/HI words; connect that same source evidence to existing
 // canonical editable bird art, without mapping a named species to bird.
 const named=collectPulseLiteralMentions(caption);
 for(const hit of caption.matchAll(GENERIC_BIRD_MENTION)){
  const mention=pulseVisualSourceMention(caption,hit[0],hit.index!,'bird');if(!mention)continue;
  const overlaps=(m:PulseVisualSourceMention)=>m.sourceIndex<mention.sourceIndex+mention.sourceText.length&&mention.sourceIndex<m.sourceIndex+m.sourceText.length;
  if([...named,...matched].some(r=>overlaps(r.mention)))continue;
  const before=caption.slice(Math.max(0,hit.index!-16),hit.index!);
  const count=COUNT_WORDS.find(([rx])=>rx.test(before))?.[1]??1;
  matched.push({subject:'bird',mention,count});
 }
 return matched;
}
/** Existing strict, manually supported VectorForge grammar can expose an
 * exact literal canonical noun missing from PulseCut's adapter table.
 * No broad conceptual alias, translation guess or unknown substitution. */
export function directPulseExactRoleGraphic(caption:string,mention:PulseVisualSourceMention,durationSec:number,expectedSubject?:string):PulseVectorForgeProduction|null{
 try{
  if(caption.slice(mention.sourceIndex,mention.sourceIndex+mention.sourceText.length)!==mention.sourceText)return null;
  const already=directPulseVectorGraphic({caption:mention.sourceText,durationSec,sourceDirected:true});
  if(already&&(!expectedSubject||already.subject===expectedSubject))return {...already,sourceMention:mention};
  const painter=expectedSubject?existingPainterDirection(expectedSubject):null;
  if(painter&&expectedSubject)return productionFromDirection(painter,expectedSubject,caption,durationSec,0,undefined,mention);
  const rows=extractStagedSubjects(mention.sourceText).filter(r=>canonicalManualSpan(mention.sourceText,r.subject));
  const exactGeneric=collectPulseCanonicalMentions(mention.sourceText).find(r=>r.subject==='bird'&&r.mention.sourceText===mention.sourceText);
  const noun=rows.length===1?rows[0].subject:exactGeneric?'bird':undefined;if(!noun)return null;
  const planned=planVectorPrompt(noun);
  return productionFromDirection(planned,noun,caption,durationSec,0,undefined,mention);
 }catch{return null;}
}


/** Source-first person CLASS, from the existing detailed native people
 * painter. A child/person is a real editable character, not a topic icon.
 * An occupation's exact clothing/tools are not asserted by this class
 * art; the caller records partial semantic coverage where appropriate. */
export function directPulseHumanClassGraphic(caption:string,mention:PulseVisualSourceMention,durationSec:number,actorAction:string|null,gender:'male'|'female'|'neutral'):PulseVectorForgeProduction|null{
 try{
  const action=actorAction&&/^(?:sit|walk|run|reach|hold|carry|wait)$/u.test(actorAction)?({sit:'sitting',walk:'walking',run:'walking',reach:'reaching',hold:'holding',carry:'holding',wait:'waiting'} as Record<string,string>)[actorAction]:'standing';
  const options=personFromText(mention.sourceText+' '+action,{gender,prop:'none',variant:0});
  const raw=drawPerson(D.absolute(),.5,.85,.75,options);
  const groups=splitAnimatedIllustrationParts({name:'Person body',paths:raw});
  const commands:VectorDrawingDirection['commands'][number][]=[],requirements:{name:string;minPaths:number;minSpan:number}[]=[];
  let index=0;
  for(const group of groups){
   const name=group.part?'Person '+group.part.replace(/^person\s+/iu,''):'Person body';
   if(!group.paths.length||!generatedArtworkFootprint({title:name,paths:group.paths}))continue;
   for(const p of group.paths)commands.push({kind:'path',path:{...p,name:name+' / '+p.name,pathId:'human-class-'+index++}});
   requirements.push({name,minPaths:group.paths.length,minSpan:1});
  }
  if(!commands.length)return null;
  return productionFromDirection({version:1,title:'Source person class',commands,requirements:{parts:requirements}},'person',caption,durationSec,0,undefined,mention);
 }catch{return null;}
}
