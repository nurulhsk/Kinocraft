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
  { subject: 'light bulb', rx: /\b(light ?bulb|bulb|idea)\b|বাল্ব|बल्ब/iu },
  { subject: 'wall clock', rx: /\b(clock|time|hour|minute|deadline|schedule)\b|ঘড়ি|সময়|घड़ी|समय/iu },
  { subject: 'potted plant', rx: /\b(plant|plants|seedling|sapling|growth|grow|growing)\b|গাছ|চারা|पौधा/iu },
  { subject: 'camera', rx: /\b(camera|photograph|photography|photo|lens)\b|ক্যামেরা|ছবি|कैमरा|तस्वीर/iu },
  { subject: 'satellite', rx: /\b(satellite|orbit|orbital)\b|উপগ্রহ|उपग्रह/iu },
  { subject: 'rocket', rx: /\b(rocket|spaceship|spacecraft|launch|space)\b|রকেট|মহাকাশ|रॉकेट|अंतरिक्ष/iu },
  { subject: 'tree', rx: /\b(tree|trees|forest|forests|deforestation|jungle)\b|বন|জঙ্গল|जंगल|पेड़/iu },
  { subject: 'mountain', rx: /\b(mountain|mountains|peak|peaks|hill|hills|himalaya\w*)\b|পাহাড়|পর্বত|पहाड़|पर्वत/iu },
  { subject: 'river', rx: /\b(river|rivers|stream|waterfall)\b|নদী|নদ|नदी/iu },
  { subject: 'ocean wave', rx: /\b(ocean|sea|wave|waves|tide|coast|beach)\b|সমুদ্র|ঢেউ|समुद्र|लहर/iu },
  { subject: 'sun', rx: /\b(sun|sunlight|solar|sunrise|sunset|daylight)\b|সূর্য|রোদ|सूर्य|धूप/iu },
  { subject: 'rain cloud', rx: /\b(rain|raining|cloud|clouds|storm|monsoon|weather)\b|বৃষ্টি|মেঘ|ঝড়|बारिश|बादल|तूफान/iu },
  { subject: 'city skyline', rx: /\b(city|cities|urban|skyline|skyscraper|buildings?)\b|শহর|নগর|शहर|इमारत/iu },
  { subject: 'house', rx: /\b(house|houses|home|homes|housing|village)\b|বাড়ি|ঘর|গ্রাম|घर|गाँव/iu },
  { subject: 'bridge', rx: /\b(bridge|bridges)\b|সেতু|पुल/iu },
  { subject: 'factory', rx: /\b(factory|factories|industrial|industry|manufacturing|plant workers?)\b|কারখানা|शिल्प|कारखाना/iu },
  { subject: 'farm', rx: /\b(farm|farms|agriculture|crop|crops|field|fields)\b|কৃষি|ফসল|মাঠ|फसल|खेत/iu },
  { subject: 'car', rx: /\b(car|cars|vehicle|vehicles|traffic|road|roads)\b|গাড়ি|রাস্তা|गाड़ी|सड़क/iu },
  { subject: 'train', rx: /\b(train|trains|railway|rail|station)\b|ট্রেন|রেল|ट्रेन|रेल/iu },
  { subject: 'boat', rx: /\b(boat|boats|ship|ships|ferry|sail\w*)\b|নৌকা|জাহাজ|नाव|जहाज/iu },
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
const UNSUPPORTED_SUBJECTS = /\b(elephant|giraffe|lion|tiger|dog|cat|horse|cow|fish|bird|monkey|bear|deer|snake|butterfly|ant|bee)\b|হাতি|বাঘ|সিংহ|কুকুর|বিড়াল|ঘোড়া|গরু|মাছ|পাখি|हाथी|बाघ|कुत्ता|बिल्ली|घोड़ा|मछली/iu;
const COLOR_WORDS: Record<string, string> = {
  red: '#c84b54', blue: '#4379c8', green: '#4d9161', teal: '#398f91', purple: '#8c61b7',
  orange: '#da8946', yellow: '#d3a83c', pink: '#cf7299', gold: '#c7a05b', black: '#353d4d',
  লাল: '#c84b54', নীল: '#4379c8', সবুজ: '#4d9161', হলুদ: '#d3a83c',
};
const COUNT_WORDS: [RegExp, number][] = [
  [/(?:\b(?:two|pair of)\b|দুটি|দুই|दो)(?:\s+\S+)?\s*$/iu, 2],
  [/(?:\bthree\b|তিনটি|তিন|तीन)(?:\s+\S+)?\s*$/iu, 3],
  [/(?:\bfour\b|চারটি|চার|चार)(?:\s+\S+)?\s*$/iu, 4],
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
  if (/\b(night|midnight|moonlight)\b|রাতে|রাত|রাত্রি|रात/iu.test(caption)) return 'night';
  if (/\b(monsoon|rain|raining|storm|thunder)\b|বর্ষা|বৃষ্টি|ঝড়|बारिश|तूफान/iu.test(caption)) return 'monsoon';
  if (/\b(sunset|sunrise|dusk|dawn|evening)\b|সূর্যাস্ত|সূর্যোদয়|সন্ধ্যা|ভোর|शाम|सुबह/iu.test(caption)) return 'sunset';
  if (/\b(festive|festival|celebration)\b|উৎসব|ঈদ|পূজা|त्योहार/iu.test(caption)) return 'festive';
  if (/\bminimal(ist)?\b/iu.test(caption)) return 'minimal';
  return 'day';
}
function detectBackground(caption: string, subjects: string[], variant: VectorSceneVariant): { kind: VectorBackgroundKind; explicit: boolean } {
  if (/\b(space|orbit|orbital|planet|stars?)\b|মহাকাশ|अंतरिक्ष/iu.test(caption) || subjects.includes('satellite') && subjects.includes('rocket')) return { kind: 'space', explicit: true };
  if (/\b(sea|ocean|coast|beach|shore)\b|সমুদ্র|উপকূল|समुद्र/iu.test(caption) || subjects.includes('ocean wave')) return { kind: 'sea', explicit: true };
  if (/\b(city|urban|town)\b|শহর|নগর|शहर/iu.test(caption) || subjects.includes('city skyline')) return { kind: 'city', explicit: true };
  if (/\b(farm|field|fields|crop|crops)\b|মাঠ|খেত|खेत/iu.test(caption) || subjects.includes('farm')) return { kind: 'field', explicit: true };
  if (variant === 'night') return { kind: 'night', explicit: true };
  if (/\b(village|forest|mountain|river|garden|park)\b|গ্রাম|বন|পাহাড়|নদী/iu.test(caption)) return { kind: 'sky', explicit: true };
  return { kind: 'sky', explicit: false };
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
  const expanded: DetectedSubject[] = [];
  for (const entry of detected) for (let i = 0; i < entry.count && expanded.length < 4; i++) expanded.push(entry);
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
    subjects.push({
      subject: subjectPlan.subject,
      production: recolorProduction(production, variant),
      slot: subjectPlan.slot,
      zIndex: subjectPlan.zIndex,
    });
  }
  let quality = assessVectorSceneQuality({
    backgroundGraphic: backgroundProduction.graphic,
    subjects: subjects.map(s => ({ subject: s.subject, graphic: s.production.graphic, slot: s.slot })),
  });
  // In-engine repair: weak contrast gets one stronger variation pass.
  if (!quality.ok && variant !== 'day' && quality.issues.some(issue => /contrast/.test(issue))) {
    for (const subject of subjects) subject.production = recolorProduction(subject.production, variant);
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
