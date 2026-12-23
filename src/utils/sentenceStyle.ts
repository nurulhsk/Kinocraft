import type { SettingPalette } from './sentenceSettings';
import { selectDiagram } from './diagramComponents';

/**
 * Style follows the script, never a house template (owner, 2026-12-22:
 * "there should be no specific style of illustration. it always depend
 * on the scripts or audio").
 *
 * The whole script (topic, tone, era, place, emotion) chooses a style
 * profile: palette family, line weight, detail tint, backdrop mood.
 * Within a script the style can shift with intention — a warning turns
 * stark, a question goes minimal, a reveal brightens — while the base
 * profile keeps the video one work. Different scripts must not look
 * like one template recoloured.
 */

export type StyleId =
  | 'folk-earthy'      // village / rural / family story
  | 'editorial-modern' // money / business / explainer
  | 'archival-sepia'   // history / past / heritage
  | 'cosmic-dark'      // science / space / technology wonder
  | 'natural-green'    // climate / nature / agriculture
  | 'urban-neon'       // city / media / youth / phone
  | 'clinical-soft'    // health / care
  | 'stark-warning'    // danger / crisis / conflict
  | 'minimal-question' // inquiry / philosophy / emotion
  | 'warm-home'        // home / childhood / memory
  | 'ocean-deep';      // underwater / ocean depth journey

/** Primary visual TYPE of a scene. Illustration types (poster/spot/
 * papercut) are NOT mandatory (owner 2026-12-23): a data/system
 * sentence is carried by a diagram, an abstract claim by typography,
 * and only a concrete story/place sentence by illustration. */
export type VisualType =
  | 'poster-landscape' | 'editorial-spot' | 'papercut'
  | 'diagram' | 'typographic';
export interface StyleProfile {
  id: StyleId;
  /** Composition/rendering TYPE (not just palette): poster = faceted
   * value planes + foreground occluders, spot = cream duotone editorial
   * object, papercut = flat silhouette value steps. */
  visualType: VisualType;
  palette: SettingPalette;
  /** Detail-object tint fed to drawDetail. */
  detail: { accent: string; accentDark: string; ink: string; lineScale: number };
  /** Preferred settings, most characteristic first. */
  settings: string[];
  /** 0..1 — how busy the backdrop may be. */
  density: number;
}

export const STYLES: Record<StyleId, StyleProfile> = {
  'folk-earthy': {
    id: 'folk-earthy', visualType: 'poster-landscape',
    palette: { sky: '#f7e3bc', far: '#d9a05b', mid: '#a9713f', ground: '#6e4a26', accent: '#b8432f', wall: '#f3e2c4' },
    detail: { accent: '#c96f2e', accentDark: '#8a4a1c', ink: '#3a2413', lineScale: 1.25 },
    settings: ['field', 'garden', 'riverbank', 'home-interior', 'market', 'kitchen'],
    density: 0.8,
  },
  'editorial-modern': {
    id: 'editorial-modern', visualType: 'editorial-spot',
    palette: { sky: '#eef1f6', far: '#b9c4d6', mid: '#5b6b82', ground: '#2e3a4a', accent: '#e8a13a', wall: '#f7f8fa' },
    detail: { accent: '#e8a13a', accentDark: '#b87718', ink: '#1d2735', lineScale: 0.9 },
    settings: ['office', 'bank-hall', 'market', 'street', 'home-interior', 'kitchen'],
    density: 0.55,
  },
  'archival-sepia': {
    id: 'archival-sepia', visualType: 'papercut',
    palette: { sky: '#ead9b8', far: '#c8a878', mid: '#96754a', ground: '#5f4626', accent: '#8c3b2e', wall: '#f0e2c6' },
    detail: { accent: '#a8793a', accentDark: '#74521f', ink: '#38260f', lineScale: 1.1 },
    settings: ['library', 'street', 'garden', 'station', 'home-interior', 'field'],
    density: 0.65,
  },
  'cosmic-dark': {
    id: 'cosmic-dark', visualType: 'poster-landscape',
    palette: { sky: '#141b3d', far: '#2c3a6e', mid: '#46589c', ground: '#1d2748', accent: '#ffd968', wall: '#232c52' },
    detail: { accent: '#ffd968', accentDark: '#d9a83a', ink: '#0e1330', lineScale: 0.85 },
    settings: ['rooftop', 'night-street', 'office', 'library', 'classroom'],
    density: 0.5,
  },
  'natural-green': {
    id: 'natural-green', visualType: 'poster-landscape',
    palette: { sky: '#cfeadf', far: '#8fc7ae', mid: '#4d9161', ground: '#26563a', accent: '#e8834f', wall: '#eef7ee' },
    detail: { accent: '#e8834f', accentDark: '#b85c2c', ink: '#173d28', lineScale: 1.0 },
    settings: ['field', 'riverbank', 'garden', 'market', 'home-interior'],
    density: 0.75,
  },
  'urban-neon': {
    id: 'urban-neon', visualType: 'editorial-spot',
    palette: { sky: '#dfe9f2', far: '#b9cddd', mid: '#7d9db8', ground: '#54748f', accent: '#e07a3f', wall: '#eef4f9' },
    detail: { accent: '#e07a3f', accentDark: '#b85c28', ink: '#26384a', lineScale: 0.9 },
    settings: ['night-street', 'street', 'station', 'office', 'home-interior'],
    density: 0.7,
  },
  'clinical-soft': {
    id: 'clinical-soft', visualType: 'editorial-spot',
    palette: { sky: '#e3f2f2', far: '#a8d4d4', mid: '#5da3a3', ground: '#357070', accent: '#e8836b', wall: '#f4fbfb' },
    detail: { accent: '#e8836b', accentDark: '#bc5a42', ink: '#1d4040', lineScale: 0.85 },
    settings: ['hospital-room', 'home-interior', 'kitchen', 'garden'],
    density: 0.45,
  },
  'stark-warning': {
    id: 'stark-warning', visualType: 'papercut',
    palette: { sky: '#e8e2d8', far: '#b8ab96', mid: '#7a6a52', ground: '#40382a', accent: '#c22e2e', wall: '#efe9dc' },
    detail: { accent: '#c22e2e', accentDark: '#8c1c1c', ink: '#241d12', lineScale: 1.3 },
    settings: ['street', 'field', 'home-interior', 'night-street'],
    density: 0.4,
  },
  'minimal-question': {
    id: 'minimal-question', visualType: 'editorial-spot',
    palette: { sky: '#f2efe8', far: '#d8d2c2', mid: '#a89e86', ground: '#6b6250', accent: '#3f6b8c', wall: '#faf8f2' },
    detail: { accent: '#3f6b8c', accentDark: '#2a4a63', ink: '#33302a', lineScale: 0.8 },
    settings: ['home-interior', 'garden', 'library', 'rooftop'],
    density: 0.3,
  },
  'ocean-deep': {
    id: 'ocean-deep', visualType: 'poster-landscape',
    palette: { sky: '#0d3d57', far: '#14586f', mid: '#0a3247', ground: '#041a29', accent: '#ffd968', wall: '#0d3d57' },
    detail: { accent: '#ffd968', accentDark: '#d9a83a', ink: '#e8f6ff', lineScale: 0.9 },
    settings: ['riverbank', 'night-street'],
    density: 0.6,
  },
  'warm-home': {
    id: 'warm-home', visualType: 'papercut',
    palette: { sky: '#fde8d2', far: '#f0bd8e', mid: '#d98e54', ground: '#9c5f30', accent: '#b8432f', wall: '#fdf1de' },
    detail: { accent: '#d98e54', accentDark: '#a86a34', ink: '#40260f', lineScale: 1.05 },
    settings: ['home-interior', 'kitchen', 'garden', 'market'],
    density: 0.6,
  },
};

const TOPIC_RULES: [StyleId, RegExp, number][] = [
  ['ocean-deep', /\b(underwater|ocean trench|challenger deep|abyss|deep sea|ocean floor|seabed|snailfish|anglerfish|bioluminescen\w*|meters deep|deepest ocean|titanic)\b/gi, 6],
  ['archival-sepia', /\b(centuries|century|ancient|history|historical|king|queen|empire|dynasty|ruins|monument|heritage|independence|years ago|old times|past|war|battle|soldiers?|freedom struggle)\b/gi, 3],
  ['cosmic-dark', /\b(rocket|space|planet|mars|moon|stars?|galaxy|universe|satellite|orbit|astronaut|telescope|scientists?|laboratory|microscope|bacteria|virus|dna|gene|robot|artificial intelligence|algorithm)\b/gi, 3],
  ['editorial-modern', /\b(money|salary|bank|market|price|prices|business|company|corporation|economy|investment|savings?|debt|loan|rent|budget|income|profit|stock|shares|subscription|charges|fees|groceries|spending|account)\b/gi, 3],
  ['natural-green', /\b(climate|forest|river|ocean|sea|rain|flood|monsoon|mangrove|farm|farmer|crop|field|harvest|tree|trees|nature|environment|earth|soil|seed|drought|storm|coast|village pond|garden|butterfly|caterpillar|flower|flowers|leaf|leaves|bee|bees)\b/gi, 3],
  ['folk-earthy', /\b(village|villagers?|goat|cow|buffalo|hut|courtyard|pond|ghat|tubewell|clay|earthen|bamboo|paddy|granary|embankment|farmer|harvest|rice field|wet field)\b/gi, 4],
  ['urban-neon', /\b(phone|smartphone|social media|instagram|youtube|app|apps|screen|feed|video|videos|city|metro|traffic|neon|night life|creators?|outrage|clips)\b/gi, 3],
  ['clinical-soft', /\b(hospital|doctor|patient|medicine|vaccine|disease|illness|treatment|surgery|clinic|nurse|health|medical)\b/gi, 3],
  ['warm-home', /\b(mother|father|family|children|childhood|home|grandmother|grandfather|daughter|son|kitchen|cooked|meal|memory|remember)\b/gi, 2],
  ['stark-warning', /\b(danger|dangerous|warning|crisis|collapse|destroy|destruction|threat|disaster|death|killed|violence|attack)\b/gi, 2],
  ['minimal-question', /\b(why|question|wonder|meaning|truth|silence|quiet|feeling|dream|mind|soul|existence)\b/gi, 2],
];

/** Style for a whole script: topic/tone/era/place decide, not a template. */
export function styleForScript(captions: readonly string[]): StyleProfile {
  const text = captions.join(' ');
  let best: StyleId = 'editorial-modern';
  let bestScore = 0;
  for (const [id, rx, w] of TOPIC_RULES) {
    const hits = new Set((text.match(rx) ?? []).map((h) => h.toLowerCase())).size;
    const score = hits * w;
    if (score > bestScore) { bestScore = score; best = id; }
  }
  return STYLES[best];
}

/**
 * Within-script shift: intention can bend the style for one scene
 * (warning → stark, question → minimal, reveal → brightened base)
 * without losing the script's identity.
 */
export function styleForScene(base: StyleProfile, intention: string): StyleProfile {
  if (intention === 'warning' && base.id !== 'stark-warning') {
    return { ...STYLES['stark-warning'], settings: base.settings };
  }
  if (intention === 'question' && base.density > 0.5) {
    return { ...base, density: 0.35 };
  }
  if (intention === 'reveal' || intention === 'conclusion') {
    return { ...base, density: Math.min(1, base.density + 0.15) };
  }
  return base;
}

/** Abstract domains where a diagram/type carries the meaning better
 * than a drawn object: money, business, data, tech, systems. */
const ABSTRACT_DOMAIN = /\b(money|salary|bank|account|budget|debt|loan|savings?|investment|income|profit|price|prices|pricing|market|company|business|economy|percent|percentage|data|chart|graph|benchmark|score|efficiency|system|process|workflow|pipeline|network|timeline|model|software|app|platform|subscription|revenue|costs?|growth|users?|performance|accuracy|algorithm)\b/i;
/** Concrete story world: people/places/creatures doing something.
 * These stay illustration even if a scale word appears ("birds rise"). */
const CONCRETE_STORY = /\b(village|farmer|children|mother|father|grandmother|hut|pond|river|forest|field|paddy|canal|goat|cow|bird|birds|tree|trees|rain|storm|monsoon|king|queen|soldiers?|palace|monument|bridge|market day|boat|boats|sea|ocean|fish|whale|mountain|garden|home|kitchen|street|city crowd|planet|mars|moon|earth|orbit|star|stars|sun|tiger|animal|blood|brain|body|heart)\b/i;
const ABSTRACT_CLAIM = /\b(budget|profit|security|savings?|investment|income|company|business|economy|debt|account|salary|money|idea|truth|meaning|future|freedom|hope|trust|power|success|failure|risk|choice|habit|system|process)\b/i;

export interface PrimaryVisualChoice { type: VisualType; reason: string }

/**
 * Primary visual type for ONE scene, decided by that sentence's
 * meaning inside its script — diagram/typographic are primary
 * dispatches, not decorations over an illustration:
 *  - magnitude/system/depth sentence in an abstract domain, or with
 *    literal figures -> diagram (ladder / node-link / zoom-map)
 *  - abstract claim with no concrete hero to draw -> typographic
 *    (the meaningful phrase itself is the visual)
 *  - concrete story/place sentence -> the script style's
 *    illustration type (poster / spot / papercut)
 * A repeated generic illustration family (caller passes how often
 * this scene's family already appeared) also breaks to
 * typographic/diagram instead of stamping the same image again.
 */
export function primaryVisualType(
  captions: readonly string[],
  caption: string,
  opts: { repeatedFamily?: number } = {},
): PrimaryVisualChoice {
  const style = styleForScript(captions);
  const text = caption.trim();
  const scriptAbstract = ABSTRACT_DOMAIN.test(captions.join(' '));
  const concrete = CONCRETE_STORY.test(text);
  const diagram = selectDiagram(text);
  const literalFigure = /\d+(?:\.\d+)?\s*(%|percent|x|×|times|dollars?|rupees?|meters?|metres?|km|million|billion)|\$|₹|€|£/i.test(text);
  if (diagram && (ABSTRACT_DOMAIN.test(text) || literalFigure
    || (scriptAbstract && !concrete))) {
    return { type: 'diagram', reason: `${diagram.kind}: ${diagram.reason}` };
  }
  if (literalFigure && /\b(than|compared|versus|vs\.?|from|to|grow|rise|fall|increase|decrease)\b/i.test(text)) {
    return { type: 'diagram', reason: 'literal figures compared — diagram carries the numbers' };
  }
  const repeated = (opts.repeatedFamily ?? 0) >= 2;
  if (!concrete && ABSTRACT_CLAIM.test(text)
    && (scriptAbstract || repeated || style.id === 'editorial-modern' || style.id === 'minimal-question')) {
    return { type: 'typographic', reason: 'abstract claim, no concrete hero — meaningful phrase as type' };
  }
  if (repeated && !concrete) {
    return { type: diagram ? 'diagram' : 'typographic', reason: 'same illustration family repeated — break the stamp' };
  }
  return { type: style.visualType, reason: `concrete sentence — ${style.id} illustration` };
}
