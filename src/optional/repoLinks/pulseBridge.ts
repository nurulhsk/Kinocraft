import type { CanvasElement, Scene, TransitionType } from '../../types/studio';
import { applyCameraTransitionPlan } from './applyPlan';
import { qualityGateSummary } from './qualityGate';
import { stagedObjectBox, stagedSubjectElements, subjectArtElement, subjectForCaption, subjectsForCaption, type StageGrammar } from './subjectVisual';
import { chooseDesignWorld, eventSfxFor, extractMeaning } from './director';
import { applyNarrationMotion, comfortCamera, companionMotionFor, fitEntranceDuration, fitEyebrowFont, graphicElement, particleElement, planSceneMotion, rebaseMotionTracks, reconcileExitWithTransition, snapFrameTime, storyMotionContexts, voiceEnergyIn, voicePauseAfter, voiceWordTime, type VoiceTiming } from './motionDirector';
import { GENERIC_SUBJECT_KINDS, modelBgmPlan, modelCameraPose, modelComparisonRatio, modelGrammarSvg, type ModelArt, type ModelScenePlan } from './qwenModel';
import { understandWholeAudio, type BgmPlan, brainEyebrow, brainHero, emotionGrade, conceptArtSvg, readableEyebrow, contrastRatio, rotateHue, colorDistance, luminance, scrimSvg, bgmPlanFor, bgmGainAt, SECTION_GAIN, metaphorIn, comparisonArtSvg } from './pulseBrain';

/**
 * Engine bridge (owner 2026-12-23: "Integrate them with PulseCut
 * and with other engine. But do not change PulseCut previous
 * logic."; owner 2026-12-24: "Nothing change. It's still creating
 * same type video").
 *
 * PulseCut, the script builder and the caption/song engine keep
 * building scenes exactly as before — none of their files import
 * this module, and their logic is unchanged. The editor passes
 * their finished scenes through here on the way into the
 * timeline, where the repo tools now direct the PRESENTATION so
 * consecutive scenes visibly differ instead of repeating one
 * template:
 *
 * - a different colour world per scene (meaning first, then
 *   rotation; consecutive scenes never share a background);
 * - a different composition frame per scene (accent rail / band /
 *   corner circle / ghost scene number, rotating);
 * - camera from the meaning plan, flipped when it would repeat
 *   the previous scene's move;
 * - an earned transition, rotated when it would repeat the
 *   previous scene's transition (manual choices are kept);
 * - layer cue stagger only where every visible unlocked layer
 *   still starts at 0 (engine-set timing is never overwritten);
 * - a layer starting at/after the scene end is pulled back, and
 *   an out-of-range transition duration is clamped.
 *
 * Captions, durations (voiceover sync), layer content and scene
 * order are never touched. Scenes with a background image keep
 * it. Pure: originals are not mutated, and re-running the bridge
 * replaces its own variety layers instead of stacking them.
 */
export interface EngineBridgeResult {
  scenes: Scene[];
  /** Director world chosen for THIS PulseCut script (main flow). */
  worldName: string;
  /** Quality-gate summary of the bridged scenes, for the toast. */
  quality: string;
  /** How many scenes the repo tools visibly re-directed. */
  enhanced: number;
  /** Brain BGM section plan for App to apply (music engine). */
  bgmPlan: BgmPlan | null;
  /** Shared Qwen3 4B model that directed this run, if it was
   * running locally; null = existing brain only (never faked). */
  modelUsed: string | null;
}

interface Palette { base: string; gradient: string; accent: string; soft: string }
const PALETTES: Palette[] = [
  { base: '#14101F', gradient: 'linear-gradient(135deg, #14101F 0%, #3D1678 100%)', accent: '#FFB35C', soft: '#C6B2FF' },
  { base: '#0A1622', gradient: 'linear-gradient(150deg, #0A1622 0%, #0E4A7A 100%)', accent: '#5CD6FF', soft: '#A8E4FF' },
  { base: '#0C1F16', gradient: 'linear-gradient(140deg, #0C1F16 0%, #11663C 100%)', accent: '#8FE388', soft: '#B6E3B0' },
  { base: '#22101A', gradient: 'linear-gradient(135deg, #22101A 0%, #701C40 100%)', accent: '#FF8FB2', soft: '#FFC2D4' },
  { base: '#1F1808', gradient: 'linear-gradient(150deg, #1F1808 0%, #7A5510 100%)', accent: '#FFD35C', soft: '#FFE29A' },
  { base: '#0D1B22', gradient: 'linear-gradient(140deg, #0D1B22 0%, #0E5C66 100%)', accent: '#5CFFE0', soft: '#A8FFF0' },
];
const MEANING_PALETTE: [RegExp, number][] = [
  [/\b(?:forest|tree|nature|river|ocean|water|rain|earth|planet)\b|গাছ|নদী|जंगल|पानी/i, 2],
  [/\b(?:money|profit|cost|price|market|growth)\b|টাকা|पैसा/i, 4],
  [/\b(?:danger|warning|risk|problem|crisis|death|dark|gone)\b|বিপদ|खतरा/i, 3],
  [/\b(?:deep|depth|below|under|meters|metres)\b|ocean floor/i, 1],
  [/\b(?:future|technology|network|digital|space|mars|star|stars)\b/i, 0],
];

function paletteFor(scene: Scene, index: number, previous: Palette | null): Palette {
  const meaning = MEANING_PALETTE.find(([rx]) => rx.test(scene.caption))?.[1];
  let pick = PALETTES[(meaning ?? index) % PALETTES.length];
  if (previous && pick.gradient === previous.gradient)
    pick = PALETTES[(PALETTES.indexOf(pick) + 1) % PALETTES.length];
  return pick;
}

export type BridgeAspect = '16:9' | '9:16' | '1:1' | '4:5';
interface Zone { x: number; y: number; width: number; height: number }
/**
 * One layout grid per aspect, composed natively for that frame
 * (owner 2026-12-24: one whole frame, padding/margin must match,
 * nothing randomly here and there). Zones never overlap: kicker,
 * text column, subject, and the caption reserve at the bottom.
 */
export type TypoMode = 'hook' | 'number' | 'center' | 'lower' | 'side';
/** Typography composition follows the line's meaning (owner
 * 2026-12-24: not the same top-left title every scene; few words,
 * only when needed). Number lines set the number large beside the
 * measure; questions/comparisons centre; dark/deep reveals sit in
 * the lower third above the caption; hooks open top-left. Eyebrow
 * and hero zones are always disjoint with a real gap — the eyebrow
 * is never clipped or overlapped by hero text or art. */
export function typoModeFor(caption: string, hero: string, light: 'surface'|'dim'|'dark', index: number): TypoMode {
  // Meaning first (owner: understand whole audio, then decide):
  // intent from extractMeaning drives grammar, not keywords alone.
  const meaning = extractMeaning(caption);
  if (index === 0 && !/\d/.test(hero)) return 'hook';
  if (meaning.numbers.length && /\d/.test(hero)) return 'number';
  if (meaning.intent === 'question' || meaning.intent === 'comparison') return 'center';
  if (light === 'dark') return 'lower';
  return 'side';
}
/** Visible composition grammar per scene (owner 2026-12-24: frame
 * must visibly change, not same art flipped). Role/mode picks the
 * grammar; a repeated subject never repeats the previous grammar,
 * and consecutive scenes never share one. */
export function grammarFor(mode: TypoMode, index: number, isLast: boolean,
  prevGrammar: StageGrammar | null, sameSubjectAsPrev: boolean,
  recentGrammars: StageGrammar[] = []): StageGrammar {
  // Meaning picks the preferred grammar, but a grammar used in
  // either of the last two scenes is not cast again (owner
  // 2026-12-24: same frame again and again). Measured baseline:
  // a 12-line script repeated its headline anchor every 4 scenes
  // (only 4 distinct anchors in 16:9, 3 in 9:16) because mode
  // alone fixed the grammar — every question was 'poster', every
  // side line cycled index%4. Each mode now has meaning-true
  // alternates, so the frame keeps changing without randomising
  // the meaning away. Hook (first) and the closing poster keep
  // their grammar unless it would repeat the previous scene.
  const sideCycle: StageGrammar[] = ['hero-right', 'band', 'hero-left', 'close', 'poster'];
  const alternates: Record<TypoMode, StageGrammar[]> = {
    hook: ['poster', 'band'],
    center: ['poster', 'band', 'close'],
    number: ['close', 'hero-right', 'band'],
    lower: ['band', 'hero-left', 'poster'],
    side: sideCycle.map((_, k) => sideCycle[(index + k) % sideCycle.length]),
  };
  const preferred: StageGrammar[] = isLast && index > 0
    ? ['poster', 'band', 'close']
    : alternates[mode];
  const recent = new Set(recentGrammars.slice(-2));
  if (prevGrammar) recent.add(prevGrammar);
  // A repeated subject must not repeat its framing either.
  const pick = preferred.find(g => !recent.has(g))
    ?? preferred.find(g => g !== prevGrammar)
    ?? preferred[0];
  void sameSubjectAsPrev; // covered by the recent-grammar window
  return pick;
}
export function layoutFor(aspect: BridgeAspect, flip: boolean, mode: TypoMode = 'side', grammar: StageGrammar = 'hero-right'): { kicker: Zone; text: Zone; subject: Zone } {
  void flip; // grammar owns the side now; flip was the old mirror
  const subject = { x: 0, y: 0, width: 100, height: 100 };
  const pair = (x: number, y: number, width: number, heroH: number) => ({
    kicker: { x, y, width, height: 5.5 },
    text: { x, y: y + 8.5, width, height: heroH },
    subject,
  });
  // Every grammar owns a visibly different type anchor in EVERY
  // aspect (owner 2026-12-24: same frame again). Before, 4 of 5
  // grammars put type at x=9 in 16:9 and all five at x=9/w=82 in
  // 9:16, so changing grammar changed almost nothing the eye
  // could see. Anchors stay inside the 9% margin, clear of the
  // caption reserve, and the subject keeps its margin — variety
  // comes from where type sits, never from enlarging the object.
  if (aspect === '9:16') {
    // Native tall composition: type in the top negative space,
    // subject staged in the middle, caption reserve free.
    if (mode === 'center') return pair(9, 24, 82, 20);
    if (grammar === 'poster') return pair(9, 8, 82, 22); // full-width poster head
    if (grammar === 'band') return pair(9, 8, 62, 22); // left band, narrower column
    if (grammar === 'close') return pair(14, 13, 72, 20); // centred, lower, nearer subject
    if (grammar === 'hero-left') return pair(35, 11, 56, 24); // subject left, type right
    return pair(9, 11, 56, 24); // hero-right: subject right, type left
  }
  if (aspect === '1:1' || aspect === '4:5') {
    if (mode === 'center') return pair(12, 22, 76, 22);
    if (grammar === 'poster') return pair(9, 7, 82, 24);
    if (grammar === 'band') return pair(9, 7, 62, 24);
    if (grammar === 'close') return pair(14, 6, 72, 22);
    if (grammar === 'hero-left') return pair(37, 10, 54, 26);
    return pair(9, 10, 54, 26);
  }
  // 16:9: text column sits in the grammar's negative space.
  if (grammar === 'hero-right') return pair(9, 12, 40, 34);
  if (grammar === 'hero-left') return pair(51, 12, 40, 34);
  if (grammar === 'close') return pair(60.5, 7, 30.5, 30); // visible7: eyebrow lifted clear of art focal lines (lighthouse beam top edge crossed 'THE') // inside 91% margin; subject shifted left keeps beam clear // iter1: beam tip still touched hero at x60 // visible6: type right of the subject focal point (lamp/beam), subject staged left
  if (grammar === 'band') return pair(9, 5.5, 66, 26); // wide top band
  return pair(21, 4.5, 58, 30); // poster: centred head lifted, subject low — hero baseline clear of art top
}
/** Eyebrow one-line fit by render measurement (visible6: 9:16
 * 'PULLING THE WALLS' wrapped — fitEyebrowFont measures against a
 * 1280-wide frame whatever the aspect, but StageCanvas scales type
 * by stageW/baseRef, so a 62% zone in 9:16 holds far fewer tracked
 * caps than the fit assumed). Measured tracked bold caps run
 * ~0.88em/char incl. 0.18em tracking; cap at 0.92em/char against
 * the aspect's real baseRef so the eyebrow never wraps, and widen
 * the zone first (below) so size only steps down when truly long. */
export function eyebrowFontFor(text: string, zoneWidthPct: number, aspect: BridgeAspect): number {
  const baseRef = aspect === '16:9' ? 1040 : aspect === '9:16' ? 680 : 760;
  const cap = Math.floor((zoneWidthPct / 100) * baseRef / (Math.max(1, text.length) * 0.92));
  return Math.max(15, Math.min(fitEyebrowFont(text, zoneWidthPct, aspect), cap));
}
export function eyebrowZoneWidth(text: string, zoneWidthPct: number, aspect: BridgeAspect): number {
  const baseRef = aspect === '16:9' ? 1040 : aspect === '9:16' ? 680 : 760;
  const needed = 31 * 0.92 * text.length / baseRef * 100 + 2;
  return Math.min(82, Math.max(zoneWidthPct, needed));
}
/** Environment lighting from meaning/depth (owner 2026-12-24: no sun
 * disc at depth/deepest unless the line says sunlight is present). */
export function environmentLight(caption: string): 'surface' | 'dim' | 'dark' {
  const m = caption.match(/(\d[\d,]*)\s*(km|kilometers?|kilometres?|meters?|metres?)\b/i);
  const depthM = m ? parseFloat(m[1].replace(/,/g, '')) * (/^k/i.test(m[2]) ? 1000 : 1) : 0;
  if (/sunlight is gone|no sunlight|pitch dark|in the dark|deepest|abyss|challenger deep|trench|bottom of (?:the |our |this )?(?:own )?(?:ocean|sea)|ocean bottom|sea bottom/i.test(caption) || depthM >= 200) return 'dark';
  if (depthM >= 25 || /\b(?:underwater|deep|below the surface|ocean floor|sea floor)\b/i.test(caption)) return 'dim';
  return 'surface';
}
/** Composition must visibly change scene to scene and within a
 * scene (owner 2026-12-24: single frame, no change in the frame).
 * One eased camera per meaning — push-in hook, descent, number
 * push, dark pull-back, comparison lateral — never locked static,
 * never competing with layer animation (transform only). */
export function cameraForMeaning(caption: string, mode: TypoMode, flip: boolean) {
  // Gentle, reasoned movement only (owner 2026-12-24: motion
  // glitchy pulling, no reason for movement). Pan travel halved
  // and zoom capped ~1.04: the frame breathes toward the meaning
  // (descent down, number in), it never drags the whole world.
  const base = { enabled: true, easing: 'smooth' as const, start: 0, end: 100 };
  if (/\b(?:down|deep|deeper|sink|sinking|descend|below|underwater)\b/i.test(caption) && mode !== 'hook')
    return { ...base, from: { x: 50, y: 47, zoom: 1.02 }, to: { x: flip ? 51.5 : 48.5, y: 52.5, zoom: 1.045 } };
  switch (mode) {
    case 'hook': return { ...base, from: { x: 50, y: 50, zoom: 1 }, to: { x: 51.5, y: 50.5, zoom: 1.035 } };
    case 'number': return { ...base, from: { x: 50, y: 50, zoom: 1.01 }, to: { x: flip ? 52 : 48, y: 48, zoom: 1.045 } };
    case 'center': return { ...base, from: { x: 48.5, y: 50, zoom: 1.03 }, to: { x: 51.5, y: 50, zoom: 1.03 } };
    case 'lower': return { ...base, from: { x: 50, y: 52, zoom: 1.045 }, to: { x: 50, y: 50, zoom: 1.015 } };
    default: return { ...base, from: { x: flip ? 52 : 48, y: 50, zoom: 1.02 }, to: { x: 50, y: 50.5, zoom: 1.04 } };
  }
}
/** Emotion drives generation (owner: PulseCut understands script,
 * emotion, whatever): palette, type scale, motion pace per line.
 * BGM mood already runs in PulseCut via planPulseEmotion; SFX only
 * for named events, timed to the word. */
export const EMOTION_DIRECTION = {
  wonder: { accent: '#FFD35C', tint: '#3D1678', typeScale: 1.08, pace: 1.0 },
  fear:   { accent: '#9FB6C9', tint: '#0A1622', typeScale: 1.12, pace: 0.8 },
  joy:    { accent: '#FF8A5C', tint: '#701C40', typeScale: 1.1, pace: 0.7 },
  sad:    { accent: '#8FA8C8', tint: '#16202C', typeScale: 0.88, pace: 1.25 },
  urgent: { accent: '#FF5C5C', tint: '#3A0E0E', typeScale: 1.16, pace: 0.55 },
  calm:   { accent: '#5CFFE0', tint: '#0E4A7A', typeScale: 1.0, pace: 1.05 },
} as const;
// Owner verdict 2026-12-24: background a little better, but ONE
// illustration/object per scene is not mandatory — a scene is a
// composition of the related elements the line actually names.
// Any concrete drawable kind may compose beside the primary;
// only abstract labels and full-frame underwater worlds (they
// ARE the frame) stay out. relationIsReal still guards against
// unrelated stacking: the line must truly put them together.
const RELATION_SECONDARY = new Set(['cafe','home','farm','animal','sport','food','transport','school','city','village','forest','factory','solar','technology','music','lighthouse','submarine','diver','sea','rain','mountain','boat','train','bus','bicycle','truck','bridge','market','library','moon','volcano','whale','bee','candle','kite','mushroom','orchard','robot','people','money','health','climate','winter','space','heart','runner','singer','map','wedding','pottery','mangrove','clockwork','cyclone','saltpan','vault','eclipse']);
const SUN_KINDS = new Set(['sea','forest','village','mountain','farm','lighthouse','winter','rain','solar','cafe','home','sport','city','school','animal']);
/** A secondary object is drawn only when the line truly puts
 * the two things together. A simile compares ideas — it does
 * not place a lamp beside a song; a bee's home is its hive,
 * already in the bee art, not a house key on top of the bee
 * (blind probe: secondary art riding over the hero). */
export function relationIsReal(caption: string,
  primary: { kind: string; cue: string; cueIndex: number },
  secondary: { kind: string; cue: string; cueIndex: number }): boolean {
  if ((primary.kind === 'bee' || primary.kind === 'animal') && secondary.kind === 'home') return false;
  const [first, second] = primary.cueIndex <= secondary.cueIndex ? [primary, secondary] : [secondary, primary];
  const between = caption.slice(first.cueIndex + first.cue.length, second.cueIndex);
  if (/\b(?:like|as if|as though|resembles?)\b/i.test(between)) return false;
  return /\b(?:in|at|on|over|under|near|beside|into|from|to|with|for|across|through|above|below|behind|inside|outside|toward|towards|against|around|along|past|before|after|way|home|and|plus)\b|[,;]/i.test(between)
    || between.trim().split(/\s+/).filter(Boolean).length <= 2;
}
/** Relation object sits in the quiet corner under the type,
 * opposite the subject's focus — never centred over hero art,
 * never in the caption reserve. */
export function relationZone(aspect: BridgeAspect, text: Zone): Zone {
  if (aspect === '9:16') return text.y > 40
    ? { x: 58, y: 10, width: 34, height: 20 }
    : { x: 58, y: 58, width: 34, height: 20 };
  const leftText = text.x + text.width / 2 < 50;
  // Taller zone: the art's drawing sits low in its frame, so a
  // short zone squashed composed elements into a bottom strip
  // (proof sheet 2026-12-24). Bottom stays at the caption reserve.
  return leftText ? { x: 6, y: 43, width: 32, height: 38 }
    : { x: 62, y: 43, width: 32, height: 38 };
}
/** Third element sits smaller, toward frame centre from the
 * relation corner, clear of the caption reserve. */
export function tertiaryZone(aspect: BridgeAspect, text: Zone): Zone {
  if (aspect === '9:16') return text.y > 40
    ? { x: 8, y: 58, width: 30, height: 20 }
    : { x: 8, y: 10, width: 30, height: 20 };
  const leftText = text.x + text.width / 2 < 50;
  return leftText ? { x: 39, y: 46, width: 27, height: 34 }
    : { x: 34, y: 46, width: 27, height: 34 };
}
const overlaps = (a: Zone, b: Zone) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function mixHex(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

/** Visible16: concept art's baked stage disc was a flat circle
 * with a hard rim (bakery 5 sprout sat on a pale disc slab) and
 * its ground shadow a hard ellipse. Rendering-only feather here
 * in the bridge: the disc becomes radial stage light dissolving
 * at its edge, the shadow a diffuse pool. Concept choice and
 * line art are untouched; any unexpected art shape passes
 * through unchanged. */
function featherConceptStage(url: string, accent: string): string {
  try {
    const comma = url.indexOf(',');
    if (!url.startsWith('data:image/svg+xml') || comma < 0) return url;
    const svg = decodeURIComponent(url.slice(comma + 1));
    if (!/<circle cx="50" cy="52" r="40"/.test(svg)) return url;
    const feathered = svg
      .replace(/<circle cx="50" cy="52" r="40"[^>]*\/>/,
        `<defs><radialGradient id="concept-stage" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${accent}" stop-opacity=".16"/><stop offset=".55" stop-color="${accent}" stop-opacity=".07"/><stop offset=".85" stop-color="${accent}" stop-opacity=".03"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>`
        + `<radialGradient id="concept-shadow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".24"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>`
        + `<circle cx="50" cy="52" r="47" fill="url(#concept-stage)"/>`)
      .replace(/<ellipse cx="50" cy="88" rx="30" ry="4\.5"[^>]*\/>/,
        `<ellipse cx="50" cy="88" rx="35" ry="6" fill="url(#concept-shadow)"/>`);
    return url.slice(0, comma + 1) + encodeURIComponent(feathered);
  } catch { return url; }
}

/** Designed typography: a short meaning phrase set large, interacting
 * with the caption — never the whole caption duplicated as a title.
 * Numbers and the named subject lead; stopwords fall away. */
const STOP = new Set('the a an and or but of to in on at for with from by is are was were be been it its this that these those there here as into over under after before when while who whom what why how not no yes do does did have has had will would can could should may might i you he she we they my your his her our their me him them us one two'.split(' '));
export function keyPhrase(caption: string): string {
  const words = caption.replace(/[^\p{L}\p{N}.'%\- ]/gu, ' ').split(/\s+/).map(w => w.replace(/^[.'-]+|[.'-]+$/g, '')).filter(Boolean);
  const num = words.find(w => /\d/.test(w));
  const content = words.filter(w => !STOP.has(w.toLowerCase()) && w.length > 2);
  const picked = (num ? [num, ...content.filter(w => w !== num)] : content).slice(0, 3);
  const phrase = picked.join(' ');
  return phrase ? phrase[0].toUpperCase() + phrase.slice(1) : caption.trim().slice(0, 40);
}

/** Designed hierarchy: eyebrow (context) + hero (few words). Number
 * lines lead with the number; subject lines lead with the subject.
 * Never the whole caption/script as headline. */
export function typographyPlan(caption: string, subjectLabel: string | null): { eyebrow: string; hero: string } {
  const num = caption.match(/\d[\d,]*\s*(?:km|kilometers?|kilometres?|meters?|metres?|%|hours?|minutes?|seconds?|years?)?/i)?.[0]?.trim();
  const labelWords = (subjectLabel ?? '').split(/\s+/).filter(Boolean);
  if (num && /\d/.test(num) && num.replace(/\D/g, '').length >= 1 && /km|kilometer|kilometre|meter|metre|%|hour|minute|second|year/i.test(num))
    return { eyebrow: (labelWords.join(' ') || 'Depth').toUpperCase(), hero: num.replace(/\s+/, ' ') };
  if (labelWords.length) {
    const proper = caption.split(/\s+/).slice(1).filter(w => /^[A-Z][a-z]+$/.test(w.replace(/[^A-Za-z]/g, ''))).pop();
    const generic = /^(object|visual|scene|thing)$/i.test(labelWords[labelWords.length - 1]);
    const hero = proper ? proper.replace(/[^A-Za-z]/g, '') : generic ? keyPhrase(caption).split(' ')[0] : labelWords[labelWords.length - 1];
    const eyebrow = labelWords.filter(w => w.toLowerCase() !== hero.toLowerCase()).join(' ')
      || keyPhrase(caption).split(' ').slice(0, 2).join(' ');
    return { eyebrow: eyebrow.toUpperCase(), hero: hero[0].toUpperCase() + hero.slice(1) };
  }
  const kp = keyPhrase(caption).split(' ');
  return { eyebrow: kp.slice(1).join(' ').toUpperCase(), hero: kp[0] ?? '' };
}

/** Owner verdict 2026-12-24 (live f956145): typography words felt
 * random — lifted from anywhere, unnecessary, not matching the
 * line ("There's" huge over the corporations line, eyebrow
 * WHERE IT STARTS saying nothing). Final gate before type is set:
 * the hero must be a needed, meaningful word/phrase grounded in
 * THIS line (its subject, concept, number or named thing), never
 * a contraction/stopword, a lone adjective, a generic label, or a
 * word the line never says. The eyebrow likewise must name this
 * line's own context, never a frame template. */
const HERO_FILLER = new Set(('there here it this that what who why how when where which whose whom ' +
  'is are was were be been being am do does did have has had will would can could should may might must ' +
  'the a an and or but if then than so as at by for from in into of on onto over to under with without ' +
  'i you he she we they me him her us them my your his its our their mine yours ours theirs ' +
  'just very really quite rather almost even still already also only ever never always often ' +
  'thing things stuff way ways lot bit kind sort part side end top one two first last next same other another').split(' '));
const HERO_ADJECTIVE_ONLY = new Set(('beautiful lovely pretty nice good great big small large little huge tiny ' +
  'new old young ancient early late long short high low deep shallow bright dark quiet loud soft hard ' +
  'warm cold hot cool dry wet clean dirty empty full free busy ready wrong right true false real ' +
  'strange simple easy difficult important special certain sure glad sorry happy sad angry afraid').split(' '));
const heroWordsOf = (s: string) => s.toLowerCase().replace(/['’](?:s|re|ve|ll|d|m)\b/g, '')
  .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
const titleCase = (s: string) => s.split(/\s+/).map(w => w ? w[0].toUpperCase() + w.slice(1) : w).join(' ');
/** The line's own meaningful phrase: adjective+noun the line
 * actually says ("a beautiful word"), else its first content noun
 * (never a verb/adjective lifted at random). */
export function meaningfulPhrase(caption: string): string {
  const adjNoun = caption.match(/\b(?:a|an|the|one|this|that)\s+([a-z]{3,})\s+([a-z]{3,})(?=\s+(?:that|which|who|for|in|on|of|to|with|and|but|,|\.|$))/i);
  if (adjNoun && HERO_ADJECTIVE_ONLY.has(adjNoun[1].toLowerCase())
    && !HERO_FILLER.has(adjNoun[2].toLowerCase()) && !HERO_ADJECTIVE_ONLY.has(adjNoun[2].toLowerCase()))
    return titleCase(`${adjNoun[1]} ${adjNoun[2]}`);
  const words = heroWordsOf(caption).filter(w => w.length > 2
    && !HERO_FILLER.has(w) && !HERO_ADJECTIVE_ONLY.has(w)
    && !/(?:ing|ed|ly)$/.test(w));
  return words.length ? titleCase(words[0]) : '';
}
export function meaningfulHero(caption: string, hero: string, subjectLabel?: string | null): string {
  const words = heroWordsOf(hero);
  const captionWords = new Set(heroWordsOf(caption));
  const grounded = words.some(w => captionWords.has(w)
    || [...captionWords].some(c => c.replace(/s$/, '') === w.replace(/s$/, '')));
  const subjectWords = heroWordsOf(subjectLabel ?? '');
  const subjectGrounded = words.some(w => subjectWords.includes(w));
  const bad = !words.length
    || words.every(w => HERO_FILLER.has(w))
    || (words.length === 1 && HERO_ADJECTIVE_ONLY.has(words[0]))
    || /^(?:space|object|visual|scene|thing|image|picture|moment|story)$/i.test(hero.trim())
    || (!grounded && !subjectGrounded && !/\d/.test(hero) && !/\bvs\b/i.test(hero));
  if (!bad) return hero;
  // Subject the line names leads; else the line's own phrase.
  const subjectHead = subjectWords.filter(w => !HERO_FILLER.has(w)).pop();
  if (subjectHead && captionWords.has(subjectHead)) return titleCase(subjectHead);
  return meaningfulPhrase(caption) || hero;
}
const GENERIC_EYEBROW = /^(?:THE OPENING|WHERE IT STARTS|FIRST,? THIS|THE FIRST SCENE|THE QUESTION|THE ANSWER|WHAT IT MEANS|THE REVEAL|REMEMBER THIS|THE LAST WORD|WHAT REMAINS|THE COMPARISON|THE STORY|IN THE END|THE END|PICTURE THIS|EVERYTHING SHIFTS|THE MEASURE|THE TURN|THE MOMENT)$/;
const EYEBROW_VERBISH = /^(?:become|becomes|became|fond|actually|particularly|really|just|very|quite|rather|almost|even|still|already|also|only|ever|never|always|often|look|looks|looking|sound|sounds|seem|seems|feel|feels|get|gets|got|make|makes|made|take|takes|keep|keeps|start|starts|tell|telling|show|shows|wait|idea|thing|way|moment|story|like|every|each|while|past|near|behind|honest|better|worse|more|most|less|much|many|own|same|other|another|first|last|next|over|under|into|onto|upon|about|above|below|between|through|across|against|along|around|before|after|since|until|than|then|there|here|where|when|what|which|whose|whom)$/;
/** Words that can never head a rebuilt eyebrow: irregular/base
 * verbs, prenominal modifiers and number words. The rebuild used
 * to lift the first two content words whatever they were —
 * RUN SUMMER, FROZE OVERNIGHT, SINGLE LIT, BURNT TAUGHT,
 * FORTY TREES (probe 2026-12-24): a sentence fragment set as
 * typography is exactly the random type the owner rejected.
 * Only plausible context nouns may rebuild an eyebrow. */
const EYEBROW_NON_NOUN = new Set(('run runs ran come comes came go goes went cross crosses crossed reach reaches reached arrive arrives arrived leave leaves left wait waits waited plant plants planted count counts counted buy buys bought sell sells sold keep keeps kept make makes made take takes took give gives gave bring brings brought carry carries carried watch watches watched warn warns warned lock locks locked close closes closed open opens opened rise rises rose fall falls fell grow grows grew sink sinks sank flow flows flowed drift drifts drifted shake shakes shook cool cools cooled double doubles doubled lit taught froze sold bought kept brought took gave went came saw seen made found left felt became began spoke written wrote sang sung slept woke fallen shook stood sat ran grown risen sunk drank drunk ate eaten won lost paid sent built caught thought heard told held meant spent drew drawn drove driven rode ridden hid hidden blew blown broke broken chose chosen forgot forgotten hung led lent read shone shot stole stolen swam swum tore torn wore worn bound dug fed fought laid lay slid stuck struck swore sworn swung understood withdrew wound ' +
  'single burnt overnight away alone asleep awake alive local rural urban modern traditional natural global national regional ' +
  'three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion dozen half twice').split(' '));
/** Things the line says are ABSENT never name its eyebrow:
 * "without a bridge, children crossed…" rebuilt BRIDGE
 * CHILDREN, "without a single drop of electricity" rebuilt
 * WATER SINGLE (probe 2026-12-24). The negated phrase's nouns
 * are removed; "not only…" asserts, so it negates nothing. */
function eyebrowNegatedWords(caption: string): Set<string> {
  const out = new Set<string>();
  for (const m of caption.toLowerCase().matchAll(/\b(without|no|not|never)\s+([^,.;]+)/g)) {
    if (m[1] === 'not' && /^(?:only|just|merely)\b/.test(m[2])) continue;
    for (const w of heroWordsOf(m[2]).slice(0, 6)) {
      // A modifier inside the negated phrase ("a single drop of
      // electricity") is skipped, not a boundary; a verb ends it
      // ("no bridge crosses…" negates the bridge alone).
      if (HERO_FILLER.has(w) || HERO_ADJECTIVE_ONLY.has(w) || w === 'single') continue;
      if (EYEBROW_NON_NOUN.has(w) || EYEBROW_VERBISH.test(w) || /(?:ing|ed|ly)$/.test(w)) break;
      out.add(w.replace(/s$/, ''));
    }
  }
  return out;
}
export function meaningfulEyebrow(caption: string, eyebrow: string, hero: string, subjectLabel?: string | null): string {
  const clean = eyebrow.trim().toUpperCase();
  const heroSet = new Set(heroWordsOf(hero).map(w => w.replace(/s$/, '')));
  const eyeWords = heroWordsOf(clean);
  // An eyebrow that repeats the hero (CLEAN ENERGY over Energy,
  // THE RIVER over River), is only filler/adjective/verb/adverb
  // (THE BECOME, HONEST ACTUALLY, BUT WAIT), or is a frame
  // template is unnecessary typography — rebuild it from this
  // line's own context, or drop it entirely. No eyebrow is
  // better than a random one (owner verdict 2026-12-24).
  // Grounding: an eyebrow naming a thing this line never says
  // ("FACTORY" over "But I have a question. Clean where?" —
  // played proof 2026-12-24) is random type, however plausible
  // it was in the previous scene. Every content word must be
  // spoken in this caption or be the subject's own label.
  const captionSet = new Set(heroWordsOf(caption).map(w => w.replace(/s$/, '')));
  const ungrounded = eyeWords.some(w => !HERO_FILLER.has(w)
    && !captionSet.has(w.replace(/s$/, '')));
  const eyeBad = !clean || GENERIC_EYEBROW.test(clean) || ungrounded
    || eyeWords.some(w => heroSet.has(w.replace(/s$/, '')))
    || eyeWords.every(w => HERO_FILLER.has(w) || HERO_ADJECTIVE_ONLY.has(w) || EYEBROW_VERBISH.test(w) || /ly$/.test(w))
    || eyeWords.some(w => EYEBROW_VERBISH.test(w) || /ly$/.test(w));
  if (!eyeBad) return clean;
  // Name this line's own actor/context: a plural actor the line
  // names ("corporations have…"), else the subject, else the
  // line's content words that are not already the hero.
  const actor = caption.match(/\b([a-z]{4,}s)\s+(?:have|has|had|do|does|did|are|were|will|would|can|could|say|says|said|use|uses|make|makes|want|wants|need|needs)\b/i)?.[1];
  if (actor && !HERO_FILLER.has(actor.toLowerCase())
    && !heroSet.has(actor.toLowerCase().replace(/s$/, ''))) return actor.toUpperCase();
  const negated = eyebrowNegatedWords(caption);
  const rest = [...new Set(heroWordsOf(caption).filter(w => w.length > 2 && !HERO_FILLER.has(w)
    && !heroSet.has(w.replace(/s$/, ''))
    && !negated.has(w.replace(/s$/, ''))
    && !HERO_ADJECTIVE_ONLY.has(w) && !EYEBROW_VERBISH.test(w)
    && !EYEBROW_NON_NOUN.has(w)
    && !/(?:ing|ed|ly)$/.test(w)
    && !/^(?:imagine|picture|look|see|watch|listen|bend|bends|open|opens|woke|wakes|carries|carry|breathe|breathes|counts|count|rises|rising|stays|stay|turning|turns|fond)$/.test(w)))];
  if (rest.length >= 2) return rest.slice(0, 2).join(' ').toUpperCase();
  if (rest.length === 1) return rest[0].toUpperCase();
  const subjectWords = heroWordsOf(subjectLabel ?? '')
    .filter(w => !heroSet.has(w.replace(/s$/, '')) && !HERO_FILLER.has(w)
      && captionSet.has(w.replace(/s$/, '')));
  if (subjectWords.length) return subjectWords.join(' ').toUpperCase();
  return '';
}
/** Calm, beautiful background (owner verdict 2026-12-24: the
 * background was harsh, ugly, no beauty). Saturation is pulled
 * DOWN, never boosted; the gradient's two stops are drawn close
 * so the frame glows gently instead of banding between two loud
 * colours; light worlds rest toward warm paper, dark worlds
 * toward soft ink. Variety stays — it comes from hue family and
 * layout, not from saturation. */
export function calmBackground(a: string, b: string): [string, string] {
  const desat = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const grey = Math.round(0.299 * r + 0.587 * g + 0.114 * bl);
    // Visible8: a flat 10% rest left neon-lime / signal-red worlds
    // loud (bakery process/decline, lighthouse close). Rest in
    // proportion to saturation; quiet worlds keep the light touch.
    const sat = (Math.max(r, g, bl) - Math.min(r, g, bl)) / Math.max(1, Math.max(r, g, bl));
    const k = sat > 0.24 ? 0.32 : sat > 0.16 ? 0.2 : 0.1; // pale neon sits at sat ~0.27
    const mix = (v: number) => Math.round(v + (grey - v) * k).toString(16).padStart(2, '0');
    return `#${mix(r)}${mix(g)}${mix(bl)}`;
  };
  let ca = desat(a), cb = desat(b);
  // Resting must not wash every scene to the same sage-grey
  // (probe 2026-12-24: 12 scenes all #c8d4c8-ish — calm had
  // become identical, the same frame again). A light rest only;
  // hue family variety below carries the beauty.
  const rest = luminance(ca) > 0.2 ? '#F7F1E4' : '#171B21';
  ca = mixHex(ca, rest, 0.07);
  cb = mixHex(mixHex(cb, rest, 0.07), ca, 0.25); // gentle stop-to-stop fall
  return [ca, cb];
}

/** Topic-matched designed background (owner verdict live
 * 9638a16: "background super bad, random, unrelated to the
 * audio/script, faded whiteish full white"). Root causes:
 * the design world was picked with a RANDOM seed while
 * excluding last build's world, several worlds are near-white
 * paper, calmBackground rested everything toward warm paper,
 * and a pale Qwen bg overrode the world outright. The ground
 * now comes from what the line is ABOUT — corporate/industrial
 * slate-indigo, clean/nature teal-green, technology deep
 * blue, mountain blue-grey, sea deep teal, question plum —
 * deep enough to be a designed colour, never faded white.
 * The world still tints it; neighbours still separate. */
export function topicBackground(caption: string, kind: string | null,
  concept: string | null): [string, string] {
  const text = `${caption} ${kind ?? ''} ${concept ?? ''}`;
  const families: [RegExp, [string, string]][] = [
    [/\b(?:corporations?|companies|company|industrial|factory|factories|advertisement|product|brand|market|money|business|office|guardian of nature)\b/i, ['#2A3A63', '#1C2949']],
    [/\b(?:clean|green|solar|climate|forest|nature|tree|leaf|leaves|environment|carbon|emission|future)\b/i, ['#1E5B4A', '#143F36']],
    [/\b(?:technology|computer|digital|data|transportation|transport|bus|bicycle|train|journey|future)\b/i, ['#17456B', '#102F4D']],
    [/\b(?:mountains?|hills?|peaks?|valley|everest)\b/i, ['#33566E', '#223C52']],
    [/\b(?:sea|ocean|underwater|waves?|river|rain|water|lake|coast|harbou?r)\b/i, ['#0E4D64', '#093A52']],
    [/\b(?:village|home|family|kitchen|food|bread|bakery|market woman|farm|field|garden)\b/i, ['#6B4A2A', '#4A3018']],
    [/\b(?:night|dark|space|star|moon|mars|galaxy|deep|depth)\b/i, ['#23204E', '#171438']],
    [/\b(?:question|why|where|what if|wonder|mystery)\b/i, ['#3B2A5E', '#281C46']],
    [/\b(?:danger|warning|risk|crisis|fire|smoke|pollution|death|gone|empty)\b/i, ['#5E2A33', '#40202A']],
  ];
  return families.find(([rx]) => rx.test(text))?.[1] ?? ['#2E4057', '#1F2E42'];
}

/** SRT word timing (owner 2026-12-24: every layer coming at the
 * same time is not a real video). Each layer lands when its word is
 * spoken: word position in the caption over the scene duration
 * (PulseCut caption sync untouched). World establishes first, then
 * eyebrow, hero, relation object, body — on their words. */
/** First PRESENT mention of a cue, as an occurrence index into
 * its hits. A thing the line first names as absent and later
 * brings in ("No boat came that winter, but the boat returned")
 * must land on the present mention, not arrive while the
 * narration is still saying it is not there (probe 2026-12-24:
 * boat layer entered at 0.48s on "No boat"). All mentions
 * absent keeps the first — the layer still establishes. */
export function presentOccurrence(words: string[], hits: number[]): number {
  const absent = (idx: number) =>
    words.slice(Math.max(0, idx - 3), idx)
      .some(w => /^(?:no|none|without|never|not)$/.test(w))
    || /^(?:gone|missing|absent)$/.test(words[idx + 2] ?? '')
      && /^(?:was|were|is|are)$/.test(words[idx + 1] ?? '');
  const present = hits.findIndex(idx => !absent(idx));
  return present < 0 ? 0 : present;
}

export function wordTime(caption: string, needle: string, duration: number): number {
  const words = caption.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const n = needle.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean)[0];
  const hits = n ? words.map((w, j) => ({ w, j }))
    .filter(({ w }) => w === n || w.startsWith(n) || n.startsWith(w))
    .map(({ j }) => j) : [];
  const idx = hits.length ? hits[presentOccurrence(words, hits)] : -1;
  if (idx < 0 || !words.length) return snapFrameTime(0.15);
  // Speech does not fill the whole scene: a 2-word line in a
  // 3.2s scene is spoken in ~1s, then the scene holds. The
  // old idx/words*duration put "energy" (word 2 of 2) at
  // 1.6s — half the scene empty, object visible only at the
  // end (played-proof harness 2026-12-24). Estimate the
  // spoken span (~0.45s/word, capped by the scene) and land
  // the layer inside it; real Whisper times still win where
  // the caller has them.
  const speechSpan = Math.min(Math.max(0.6, duration - 0.6),
    Math.max(0.8, words.length * 0.45));
  return snapFrameTime(Math.min(duration - 0.6,
    Math.max(0.1, 0.1 + idx / words.length * speechSpan)));
}

/** Word-beat entrance: the layer lands on its spoken word, but
 * never so late it cannot be read before the cut (owner
 * 2026-12-24: no word-level relation — objects arrived at a
 * fixed time or in the last half-second). Short scenes keep
 * the word time; long captions cap at duration-1.15s. */
export function wordBeatDelay(caption: string, cue: string, duration: number,
  realSec?: number | null): number {
  // Real spoken-word time (Whisper) wins over the proportional
  // estimate: a pause before the word must not let its object
  // arrive seconds early (probe 2026-12-24: boat spoken 3.4s,
  // layer landed 1.0s). Readable cap still applies.
  const t = realSec ?? wordTime(caption, cue, duration);
  return snapFrameTime(Math.max(0.1, Math.min(t, Math.max(0.35, duration - 1.15))));
}

export interface CaptionBeat { word: string; at: number; kind: 'grow' | 'sink' | 'vanish' | 'arrive' | 'turn';
  wordIndex?: number; strength?: number }
/** Caption interaction beats: the change-verbs inside the line.
 * A scene is not one object + background held for the whole
 * line (owner 2026-12-24) — when the caption says the thing
 * grows / sinks / vanishes / returns, its layer answers on
 * that word. Families only, no keyword scene invention. */
const BEAT_FAMILIES: [CaptionBeat['kind'], RegExp][] = [
  // Quantity/phase verbs belong here too (probe 2026-12-24:
  // "prices doubled", "the river dried up", "the ice melted"
  // answered nothing — the layer sat still through the line's
  // whole change). Bare "dry" is an adjective ("the dry
  // fields"), so only its verb forms answer; "burn" answers
  // only with a plain object after it (see captionBeats), so
  // a candle burning in the home does not vanish.
  // Everyday narration change-verbs belong here too (probe
  // 2026-12-24: "the gate shut", "snow covered the trees",
  // "the river flowed", "clouds gathered", "the road widened"
  // all answered nothing). Mist/fog lifting or clearing is a
  // vanishing of the mist, guarded to those subjects in
  // captionBeats so "workers cleared the road" does not
  // vanish the road.
  ['grow', /^(?:grow|grows|grew|growing|grown|rise|rises|rose|rising|risen|sprout|sprouts|sprouted|bloom|blooms|bloomed|blooming|blossom|blossoms|blossomed|blossoming|expand|expands|expanded|climb|climbs|climbed|soar|soars|soared|swell|swells|swelled|swollen|double|doubles|doubled|doubling|triple|triples|tripled|increase|increases|increased|increasing|multiply|multiplies|multiplied|fill|fills|filled|filling|brighten|brightens|brightened|flood|floods|flooded|flooding|overflow|overflows|overflowed|improve|improves|improved|widen|widens|widened|widening|spread|spreads|spreading|gather|gathers|gathered|gathering|raise|raises|raised|raising|surge|surges|surged|surging|lengthen|lengthens|lengthened|lengthening|thicken|thickens|thickened|thickening|germinate|germinates|germinated|germinating|erupt|erupts|erupted|erupting|deepen|deepens|deepened|deepening|strengthen|strengthens|strengthened|strengthening|broaden|broadens|broadened|broadening|heighten|heightens|heightened|heightening|flourish|flourishes|flourished|flourishing|thrive|thrives|thrived|throve|thriving|prosper|prospers|prospered|prospering|boom|booms|boomed|booming|ripen|ripens|ripened|ripening|matures|matured|maturing|accelerate|accelerates|accelerated|accelerating|intensify|intensifies|intensified|intensifying)$/],
  ['sink', /^(?:sink|sinks|sank|sinking|sunk|fall|falls|fell|falling|fallen|drop|drops|dropped|descend|descends|descended|collapse|collapses|collapsed|shrink|shrinks|shrank|shrunk|fade|fades|faded|decline|declines|declined|halve|halves|halved|decrease|decreases|decreased|decreasing|melt|melts|melted|melting|dry|dries|dried|drying|thaw|thaws|thawed|thawing|darken|darkens|darkened|worsen|worsens|worsened|break|breaks|broke|broken|narrow|narrows|narrowed|narrowing|thin|thins|thinned|thinning|shatter|shatters|shattered|shattering|snap|snaps|snapped|snapping|crash|crashes|crashed|crashing|lower|lowers|lowered|lowering|tumble|tumbles|tumbled|tumbling|dip|dips|dipped|dipping|recede|recedes|receded|receding|dims|dimmed|dimming|eases|eased|easing|crumble|crumbles|crumbled|crumbling|soften|softens|softened|softening|subside|subsides|subsided|subsiding|wane|wanes|waned|waning|ebbs|ebbed|ebbing|shorten|shortens|shortened|shortening|weaken|weakens|weakened|weakening|dwindle|dwindles|dwindled|dwindling|lessen|lessens|lessened|lessening|diminish|diminishes|diminished|diminishing|reduce|reduces|reduced|reducing|deteriorate|deteriorates|deteriorated|deteriorating|wither|withers|withered|withering|wilt|wilts|wilted|wilting|erode|erodes|eroded|eroding|silt|silts|silted|silting|slow|slows|slowed|slowing|settle|settles|settled|settling|pales|paled|paling)$/],
  ['vanish', /^(?:disappear|disappears|disappeared|vanish|vanishes|vanished|gone|empty|empties|emptied|stop|stops|stopped|end|ends|ended|close|closes|closed|shut|shuts|shutting|slam|slams|slammed|die|dies|died|burst|bursts|bursting|explode|explodes|exploded|exploding|burn|burns|burned|burnt|burning|cover|covers|covered|covering|lift|lifts|lifted|lifting|clear|clears|cleared|clearing|pop|pops|popped|popping|disperse|disperses|dispersed|dispersing|evaporate|evaporates|evaporated|evaporating|blanketed|blanketing|dissolve|dissolves|dissolved|dissolving|perish|perishes|perished|perishing)$/],
  ['arrive', /^(?:return|returns|returned|arrive|arrives|arrived|reach|reaches|reached|enter|enters|entered|come|comes|came|appear|appears|appeared|open|opens|opened|begin|begins|began|begun|start|starts|started|light|lights|lit|woke|landed|landing|heal|heals|healed|recover|recovers|recovered|revive|revives|revived|reviving|emerge|emerges|emerged|emerging|surface|surfaces|surfaced|surfacing|awaken|awakens|awakened)$/],
  ['turn', /^(?:turn|turns|turned|cross|crosses|crossed|leave|leaves|left|pass|passes|passed|move|moves|moved|change|changes|changed|become|becomes|became|crack|cracks|cracked|freeze|freezes|froze|freezing|drift|drifts|drifted|drifting|flow|flows|flowed|flowing|sail|sails|sailed|sailing|roll|rolls|rolled|rolling|scatter|scatters|scattered|scattering|blow|blows|blew|blowing|boil|boils|boiled|boiling|fly|flies|flew|flying|swim|swims|swam|swimming|jump|jumps|jumped|jumping|leap|leaps|leapt|leaping|split|splits|splitting|merge|merges|merged|merging|join|joins|joined|joining|separate|separates|separated|separating|shake|shakes|shook|shaking|rock|rocks|rocked|rocking|tremble|trembles|trembled|trembling|flicker|flickers|flickered|flickering|rustle|rustles|rustled|rustling|flutter|flutters|fluttered|fluttering|walk|walks|walked|walking|run|runs|ran|running|ride|rides|rode|riding|crawl|crawls|crawled|crawling|march|marches|marched|marching|wander|wanders|wandered|wandering|roam|roams|roamed|roaming|stroll|strolls|strolled|strolling|gallop|gallops|galloped|galloping|trot|trots|trotted|trotting|hurry|hurries|hurried|hurrying|rush|rushes|rushed|rushing|dash|dashes|dashed|dashing|race|races|raced|racing|speed|speeds|sped|speeding|creep|creeps|crept|creeping|slide|slides|slid|sliding|glide|glides|glided|gliding|limp|limps|limped|limping|dance|dances|danced|dancing|sway|sways|swayed|swaying|swing|swings|swung|swinging|wave|waves|waved|waving|spin|spins|spun|spinning|rotate|rotates|rotated|rotating|twirl|twirls|twirled|twirling|wobble|wobbles|wobbled|wobbling|glow|glows|glowed|glowing|shine|shines|shone|shining|twinkle|twinkles|twinkled|twinkling|sparkle|sparkles|sparkled|sparkling|pour|pours|poured|pouring|rusts|rusted|rusting|curdle|curdles|curdled|curdling|rots|rotted|rotting|decay|decays|decayed|decaying|steams|steamed|steaming|simmer|simmers|simmered|simmering|sizzle|sizzles|sizzled|sizzling|tighten|tightens|tightened|tightening|loosen|loosens|loosened|loosening|harden|hardens|hardened|hardening|peel|peels|peeled|peeling|greys|greyed|greying|grays|grayed|graying|sours|soured|souring|stales|staled|staling|spoil|spoils|spoiled|spoiling|choke|chokes|choked|choking|ices|iced|icing|stream|streams|streamed|streaming|steadies|steadied|steadying)$/],
  // Everyday magnitude/life verbs belong here too (probe
  // 2026-12-24: "the line shortened", "the well deepened",
  // "trade dwindled", "the market revived", "the garden
  // flourished", "the rope tightened", "the knot loosened",
  // "the paint peeled", "dust settled", "snow blanketed the
  // village", "the lake iced over", "tears streamed" all
  // answered nothing — or, for tears, the wrong thing: the
  // noun "tears" matched the tear-down phrasal across its
  // own verb "streamed"). Bare adjective spellings (slow,
  // pale, grey, sour, stale) stay out or are guarded below
  // so "the slow river" and "the sour milk" enact nothing.
  // Everyday change-of-state verbs belong here too (probe
  // 2026-12-24: "the volcano erupted", "the water
  // evaporated", "the wall crumbled", "the flood receded",
  // "the lamp dimmed", "the pain eased", "the mist
  // thickened", "the iron rusted", "the kettle steamed" all
  // answered nothing). Bare noun/adjective spellings (dim,
  // ease, rust, steam, rot, ebb) are excluded so "a dim
  // lamp" and "with ease" enact nothing.
  // Everyday locomotion and oscillation belong with fly/swim/
  // jump (probe 2026-12-24: "the children ran to the school",
  // "she walked away", "the horse galloped", "the train sped",
  // "he rode the bicycle", "the trees swayed", "the lamp
  // swung", "the wheel spun", "the stars twinkled" all
  // answered nothing — the layer sat still through the line's
  // own movement). Static geography and managing a business
  // are guarded in captionBeats ("the road ran beside the
  // river", "she ran the shop" do not move).
];
/** Irregular participles are change-verbs only with their
 * auxiliary: "the boat has sunk / was sunk" is an event the
 * layer answers; "the fallen lighthouse rose" is an adjective
 * and must not sink the lighthouse before it rises. */
const BEAT_PARTICIPLES = /^(?:grown|risen|swollen|sunk|fallen|shrunk|begun)$/;
/** Phrasal change-verbs: the particle carries the change, so
 * the bare verb is no beat at all ("the boat carried the
 * children across the river" is transport, present) while
 * "the boat was carried away", "the flood washed the village
 * away", "the workers tore the bridge down", "she brought
 * the boat back" are the line's whole change and answered
 * nothing (probe 2026-12-24 — the known phrasal-passive gap,
 * and its active twin). Away/down/off vanish the thing;
 * back arrives it. The particle may sit right after the verb
 * ("carried away the boat", passive "was carried away") or
 * after its object ("carried the boat away", "blew the roof
 * off"). */
const PHRASAL_BEATS: [CaptionBeat['kind'], RegExp, RegExp][] = [
  ['vanish', /^(?:carry|carries|carried|carrying|sweep|sweeps|swept|sweeping|wash|washes|washed|washing|take|takes|took|taken|send|sends|sent|drive|drives|drove|driven|throw|throws|threw|thrown|chase|chases|chased|push|pushes|pushed|go|goes|went)$/, /^away$/],
  ['vanish', /^(?:tear|tears|tore|torn|cut|cuts|cutting|knock|knocks|knocked|pull|pulls|pulled|bring|brings|brought)$/, /^down$/],
  ['vanish', /^(?:blow|blows|blew|blown|blowing|tear|tears|tore|torn|cut|cuts|cutting|knock|knocks|knocked|wash|washes|washed|washing)$/, /^off$/],
  ['arrive', /^(?:bring|brings|brought|carry|carries|carried|carrying|send|sends|sent|take|takes|took|taken|drive|drives|drove|driven|pull|pulls|pulled)$/, /^back$/],
  // A turn verb with an away particle is a leaving, not a
  // turning in place: "the boat drifted away", "the wind blew
  // the roof away" vanish the thing that leaves.
  ['vanish', /^(?:drift|drifts|drifted|drifting|sail|sails|sailed|sailing|roll|rolls|rolled|rolling|blow|blows|blew|blown|blowing|float|floats|floated|floating)$/, /^(?:away|off|down)$/],
  // Direction phrasals are everyday narration change with no
  // bare-verb family (probe 2026-12-24: "the price went up",
  // "the sun went down", "the candle went out", "she put out
  // the lamp", "the house caught fire", "the river ran dry",
  // "the money ran out", "the boat set out at dawn", "the
  // river slowed down" all answered nothing — the layer sat
  // still through the line's whole change). Context guards in
  // phrasalKind keep the idioms out: a burning thing going
  // out vanishes while a boat going out departs; putting out
  // a hand/book/sign is not extinguishing; running out is a
  // resource ending, not children running out of the house.
  ['grow', /^(?:go|goes|went|going|gone)$/, /^up$/],
  ['sink', /^(?:go|goes|went|going|gone)$/, /^down$/],
  ['turn', /^(?:go|goes|went|going|gone)$/, /^out$/],
  ['vanish', /^(?:put|puts|putting)$/, /^out$/],
  ['arrive', /^(?:catch|catches|caught|catching)$/, /^fire$/],
  ['sink', /^(?:run|runs|ran|running)$/, /^dry$/],
  ['vanish', /^(?:run|runs|ran|running)$/, /^out$/],
  ['turn', /^(?:set|sets|setting)$/, /^(?:out|off)$/],
  ['arrive', /^(?:set|sets|setting)$/, /^in$/],
  ['sink', /^(?:calm|calms|calmed|calming|slow|slows|slowed|slowing)$/, /^down$/],
  // More everyday direction phrasals (probe 2026-12-24: "the
  // plane took off", "prices came down" arrived upward, "the
  // cat climbed down" grew, "the children woke up", "she sat
  // down", "the soup cooled down", "the lights went off"
  // lit the lights, "she turned off the radio", "the boat
  // slipped away" all answered nothing or the wrong way).
  // Context guards in phrasalKind keep the idioms out:
  // taking off a coat vanishes the coat, not a departure;
  // turning on a person is not switching a lamp on.
  ['grow', /^(?:take|takes|took|taken|taking)$/, /^off$/],
  ['sink', /^(?:come|comes|came|coming)$/, /^down$/],
  ['grow', /^(?:come|comes|came|coming)$/, /^up$/],
  ['sink', /^(?:climb|climbs|climbed|climbing)$/, /^down$/],
  ['arrive', /^(?:wake|wakes|woke|waking|stand|stands|stood|standing)$/, /^up$/],
  ['sink', /^(?:sit|sits|sat|sitting)$/, /^down$/],
  ['sink', /^(?:cool|cools|cooled|cooling)$/, /^down$/],
  ['grow', /^(?:warm|warms|warmed|warming|heat|heats|heated|heating)$/, /^up$/],
  ['arrive', /^(?:go|goes|went|going|gone|turn|turns|turned|turning)$/, /^on$/],
  ['vanish', /^(?:go|goes|went|going|gone|turn|turns|turned|turning)$/, /^off$/],
  ['vanish', /^(?:slip|slips|slipped|slipping)$/, /^away$/],
  ['sink', /^(?:slip|slips|slipped|slipping)$/, /^into$/],
  ['arrive', /^(?:pick|picks|picked|picking)$/, /^up$/],
  ['sink', /^(?:put|puts|putting)$/, /^down$/],
  ['sink', /^(?:die|dies|died|dying)$/, /^down$/],
  ['vanish', /^(?:fade|fades|faded|fading)$/, /^away$/],
  ['vanish', /^(?:break|breaks|broke|broken|breaking)$/, /^up$/],
  // Everyday magnitude/structure phrasals (probe 2026-12-24:
  // "prices shot up", "the bridge gave way", "the roof caved
  // in", "the market bounced back" answered nothing — the
  // layer sat still through the line's whole change).
  ['grow', /^(?:shoot|shoots|shot|shooting)$/, /^up$/],
  ['sink', /^(?:give|gives|gave|given|giving)$/, /^way$/],
  ['sink', /^(?:cave|caves|caved|caving)$/, /^in$/],
  ['arrive', /^(?:bounce|bounces|bounced|bouncing)$/, /^back$/],
  // Locomotion with a leaving/returning particle is the
  // leaving itself, not movement in place (probe 2026-12-24:
  // "she walked away from the village", "the children ran
  // back home", "he rode off" answered nothing). Walking
  // down a road stays the bare turn — it is travel along,
  // not a sinking.
  ['vanish', /^(?:walk|walks|walked|walking|run|runs|ran|running|ride|rides|rode|riding|crawl|crawls|crawled|crawling|march|marches|marched|marching|wander|wanders|wandered|wandering|hurry|hurries|hurried|hurrying|rush|rushes|rushed|rushing|dash|dashes|dashed|dashing|gallop|gallops|galloped|galloping|trot|trots|trotted|trotting|creep|creeps|crept|creeping|slide|slides|slid|sliding)$/, /^(?:away|off|out)$/],
  ['arrive', /^(?:walk|walks|walked|walking|run|runs|ran|running|ride|rides|rode|riding|crawl|crawls|crawled|crawling|march|marches|marched|marching|hurry|hurries|hurried|hurrying|rush|rushes|rushed|rushing|dash|dashes|dashed|dashing|gallop|gallops|galloped|galloping|trot|trots|trotted|trotting|creep|creeps|crept|creeping|slide|slides|slid|sliding)$/, /^back$/],
  // Blowing/turning out a burning thing extinguishes it
  // (probe 2026-12-24: "she blew out the candle" only
  // turned). Guarded in phrasalKind to a burning subject or
  // object, so "turned out to be a dream" keeps its turn.
  ['vanish', /^(?:blow|blows|blew|blown|blowing|turn|turns|turned|turning)$/, /^out$/],
];
export function captionBeats(caption: string, duration: number,
  resolve?: (word: string, occurrence: number) => number | null): CaptionBeat[] {
  const words = caption.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  // A beat the line negates, imagines or only asks about must
  // not happen on screen (probe 2026-12-24: "the boat did not
  // sink" sank the boat). Negation/hypothesis scope is the few
  // words before the verb, so "did not sink, it rose" still
  // answers "rose"; a questioned change gets no enacted beat.
  // Question scope is its sentence, not the whole caption
  // (probe 2026-12-24: "Did the boat sink? The lighthouse
  // rose" sank the boat — only a trailing "?" was checked —
  // while the declarative answer must still answer).
  const questioned = new Set<number>();
  {
    let wordAt = 0;
    for (const part of caption.split(/(?<=[.!?])\s+/)) {
      const count = part.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ')
        .split(/\s+/).filter(Boolean).length;
      if (/\?\s*$/.test(part.trim()))
        for (let k = wordAt; k < wordAt + count; k++) questioned.add(k);
      wordAt += count;
    }
  }
  // Token spans, so clause punctuation the word list strips
  // can still bound a scope ("prices rise, next year they
  // fall" — the comma makes next year the fall's, not the
  // rise's; probe 2026-12-24).
  const spans = [...caption.matchAll(/[\p{L}\p{N}]+/gu)]
    .map(m => ({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
  const punctBetween = (a: number, b: number) => spans[a] && spans[b]
    && /[,;:]/.test(caption.slice(spans[a].end, spans[b].start));
  const negated = (idx: number) => {
    // A contrast boundary ends negation scope: "did not sink
    // but rose" asserts the rise (probe 2026-12-24: both beats
    // were suppressed, the layer never answered the line).
    let from = Math.max(0, idx - 3);
    for (let j = idx - 1; j >= from; j--)
      if (/^(?:but|yet|however)$/.test(words[j])) { from = j + 1; break; }
    // A clause comma ends negation scope the same way
    // (probe 2026-12-24: "the boat did not sink, it floated
    // away" answered nothing — the "not" reached across the
    // comma and suppressed the asserted float). Coordinated
    // negation ("did not sink, or rise") keeps its scope.
    for (let j = idx - 1; j >= from; j--)
      if (punctBetween(j, j + 1) && j + 1 < idx
        && !/^(?:or|nor|in|indeed|however|really|actually)$/
          .test(words[j + 1] ?? '')) { from = j + 1; break; }
    const before = words.slice(from, idx);
    // "not only/just/merely sank, it vanished" ASSERTS the sink
    // (probe 2026-12-24: the asserted beat was suppressed, only
    // "vanished" answered). That "not" scopes the "only", not
    // the verb — drop it before judging; a second real negation
    // in the window still counts.
    const scoped = before.filter((w, j) => !(w === 'not'
      && /^(?:only|just|merely)$/.test(before[j + 1] ?? '')));
    return scoped.some(w => /^(?:not|never|no|didn|doesn|don|won|cannot|couldn|wouldn|isn|aren|wasn|weren|hardly|without)$/.test(w))
      || scoped.some((w, j) => w === 'can' && scoped[j + 1] === 't');
  };
  const imagined = (idx: number) => words.slice(Math.max(0, idx - 4), idx)
    .some(w => /^(?:if|would|could|might|maybe|perhaps|imagine|suppose)$/.test(w));
  // A future change must not happen in the present scene
  // (probe 2026-12-24: "the boat will sink tomorrow" sank the
  // boat now; "plans to leave" left). The future auxiliary
  // governs its clause, including coordinated verbs ("will
  // sink and vanish"), until a contrast/time boundary starts a
  // new clause ("will sink, but today it rose" — rose answers).
  // Past and present beats are untouched: "sank yesterday and
  // will rise tomorrow" answers only the sink.
  const future = (idx: number) => {
    let start = 0;
    for (let j = idx - 1; j >= 0; j--) {
      if (/^(?:but|yet|however|today|now|yesterday)$/.test(words[j])) { start = j + 1; break; }
    }
    const before = words.slice(start, idx);
    if (before.some(w => /^(?:will|shall|ll)$/.test(w))) return true;
    const near = words.slice(Math.max(0, idx - 3), idx).join(' ');
    if (/\b(?:going to|about to|plans? to|planned to|intends? to|intended to|hopes? to|hoped to|wants? to|wanted to|wished to|expected to)$/.test(near)
      || /^(?:going|about)$/.test(words[idx - 2] ?? '') && words[idx - 1] === 'to')
      return true;
    // A future time word with a present-tense verb is the
    // same future without "will" (probe 2026-12-24:
    // "Tomorrow the boat sinks", "next year prices rise",
    // "the boat sank yesterday, tomorrow it rises" all
    // enacted now). The marker may lead or trail its verb
    // ("prices rise next year"); a contrast boundary between
    // marker and verb ends its scope, and a past-tense verb
    // is never future ("tomorrow's tide rose" still rose).
    const pastVerb = /(?:ed)$/.test(words[idx])
      || /^(?:grew|rose|sank|fell|shrank|dried|broke|came|left|became|froze|blew|spread|shut|lit|gone|woke|flew|swam|took|sat|stood|burst|split|leapt|shot|gave|shook|ran|rode|sped|swung|spun|shone|crept|slid|throve)$/
        .test(words[idx]);
    if (pastVerb) return false;
    const markerAt = (j: number) => words[j] === 'tomorrow'
      || (words[j] === 'next'
        && /^(?:year|week|month|season)$/.test(words[j + 1] ?? ''))
      || ((words[j] === 'in' || words[j] === 'within')
        && /^(?:a|an|one|two|three|four|five|few|\d+)$/.test(words[j + 1] ?? '')
        && /^(?:day|days|week|weeks|month|months|year|years)$/.test(words[j + 2] ?? ''));
    const boundary = (a: number, b: number) => words
      .slice(Math.min(a, b), Math.max(a, b))
      .some(w => /^(?:but|yet|however|today|now|yesterday)$/.test(w));
    for (let j = Math.max(start, idx - 6); j < idx; j++)
      if (markerAt(j) && !boundary(j, idx)) return true;
    // Trailing marker only right after its verb ("rises
    // tomorrow", "rise next year", "rises again tomorrow") —
    // further away it belongs to the next clause ("prices
    // rise, next year they fall": only the fall is future).
    for (let j = idx + 1; j <= Math.min(words.length - 1, idx + 2); j++)
      if (markerAt(j) && !boundary(idx, j) && !punctBetween(idx, j)
        && (j === idx + 1
          || /^(?:again|soon|slowly|fast)$/.test(words[idx + 1] ?? '')))
        return true;
    return false;
  };
  const participleEvent = (idx: number) => !BEAT_PARTICIPLES.test(words[idx])
    || words.slice(Math.max(0, idx - 3), idx)
      .some(w => /^(?:has|have|had|was|were|is|are|be|been|being|got|gets)$/.test(w));
  // A state adjective is not an event: "the closed market
  // opened", "the empty boat returned", "a faded photograph"
  // — the -ed/empty word after a determiner describes how the
  // thing already is; enacting it vanishes/fades the layer
  // before the line's real change (probe 2026-12-24). The
  // verb form after its subject ("the market closed") and
  // ongoing gerunds ("rising prices") still answer.
  const stateAdjective = (idx: number) =>
    /^(?:the|a|an|this|that|these|those)$/.test(words[idx - 1] ?? '')
    && (/(?:ed)$/.test(words[idx]) || /^(?:empty|gone|lit|broken|frozen|burnt|shut)$/.test(words[idx]));
  // A participle describing the next noun is not the event
  // either: "the snow covered trees stood", "the gathered
  // crowd waited" — the -ed word sits between a modifier and
  // its noun, and the clause's real verb follows (probe
  // 2026-12-24). A verb with a plain object ("snow covered
  // the trees") or a prepositional tail ("market closed at
  // dawn") still answers.
  const adjectivePhrase = (idx: number) => /(?:ed)$/.test(words[idx])
    && !!words[idx + 1]
    && !/^(?:the|a|an|this|that|these|those|in|on|at|by|with|to|from|over|under|across|behind|beside|near|up|down|out|away|again|and|but|then)$/
      .test(words[idx + 1])
    && (/(?:ed)$/.test(words[idx + 2] ?? '')
      || /^(?:was|were|is|are|stood|sat|lay|held|kept|hung|shone|grew|rose|fell|came|went|ran|spread|shut|lit)$/.test(words[idx + 2] ?? '')
      || BEAT_FAMILIES.some(([, re]) => re.test(words[idx + 2] ?? '')));
  // Burning is a present activity, not a vanishing, unless
  // something is being burned: "a candle burned in the home"
  // keeps its candle; "the fire burned the dry fields"
  // vanishes the fields (probe 2026-12-24). A plain object
  // (determiner right after the verb) is one difference. The
  // other is a place/thing burning away itself (probe
  // 2026-12-24: "the village burned to ashes", "the house
  // burned down", "the forest burned for nine days" answered
  // nothing — the layer sat still through its destruction):
  // a destructive subject or a burned-away complement
  // (to ashes / down / out) vanishes; a candle/lamp/fire
  // simply burning stays present.
  const burnWithoutObject = (idx: number) => {
    if (!/^(?:burn|burns|burned|burnt|burning)$/.test(words[idx]))
      return false;
    if (/^(?:the|a|an|this|that|these|those)$/.test(words[idx + 1] ?? ''))
      return false;
    if ((words[idx + 1] === 'to' && words[idx + 2] === 'ashes')
      || /^(?:down|out)$/.test(words[idx + 1] ?? '')) return false;
    let j = idx - 1;
    while (/^(?:slowly|quietly|gently|still|already)$/.test(words[j] ?? '')) j--;
    return !/^(?:village|house|home|forest|field|fields|market|school|bridge|boat|ship|town|city|barn|shop|hut|roof|tree|trees|grass|crop|crops|building|warehouse|factory|temple|mosque|church)$/
      .test(words[j] ?? '');
  };
  // Mist lifting / fog clearing vanishes the mist; lifting a
  // gate or clearing a road is work on a patient, not a
  // vanishing (probe 2026-12-24). Only weather subjects.
  const liftClearNotWeather = (idx: number) => {
    if (!/^(?:lift|lifts|lifted|lifting|clear|clears|cleared|clearing)$/
      .test(words[idx])) return false;
    let j = idx - 1;
    while (/^(?:slowly|quietly|gently|finally|then)$/.test(words[j] ?? '')) j--;
    return !/^(?:mist|fog|cloud|clouds|smoke|darkness|haze|sky|air)$/
      .test(words[j] ?? '');
  };
  // Bare "dry" is usually the adjective ("the dry fields
  // waited"); it is a change-verb only as "dry up".
  // Landing a job/deal is not a plane arriving.
  const landedIdiom = (idx: number) =>
    /^(?:landed|landing)$/.test(words[idx])
    && /^(?:the|a|an)$/.test(words[idx + 1] ?? '')
    && /^(?:job|deal|role|contract|part)$/.test(words[idx + 2] ?? '');
  // Popping into a shop is a visit, not a balloon bursting.
  const popVisit = (idx: number) =>
    /^(?:pop|pops|popped|popping)$/.test(words[idx])
    && words[idx + 1] === 'into';
  const dryAdjective = (idx: number) => words[idx] === 'dry'
    && words[idx + 1] !== 'up';
  // Bare "slow" before a noun is the adjective ("a very slow
  // river flowed" must not sink on "slow"); the verb takes a
  // prepositional/adverb tail ("prices slow after the fair").
  const slowAdjective = (idx: number) => words[idx] === 'slow'
    && !!words[idx + 1]
    && !/^(?:after|before|in|on|at|by|with|to|from|down|up|again|and|but|then|now|today)$/
      .test(words[idx + 1])
    && !/(?:ly)$/.test(words[idx + 1]);
  // Ambiguous base forms right after a determiner are nouns,
  // not events: "the wall broke in the flood" must not grow
  // the flood, "the light disappeared" must not arrive the
  // light before it vanishes (probe 2026-12-24).
  const nounAfterDeterminer = (idx: number) =>
    /^(?:the|a|an|this|that|these|those)$/.test(words[idx - 1] ?? '')
    && /^(?:flood|light|crack|break|fill|double|triple|increase|decrease|burn|freeze|thaw|melt|spread|drift|flow|cover|lift|gather|scatter|roll|sail|blow|burst|split|crash|landing|wake|jump|leap|walk|run|ride|race|rush|speed|dance|march|crawl|slide|glide|wave|waves|swing|spin|glow|pour|rock|rocks|slow|surface|spoils|icing|stream|blanket|peel|boom|mature)$/
      .test(words[idx]);
  // A plural noun subject that spells like a verb: "leaves
  // fell down", "the lights faded" — the change-verb right
  // after it makes the first word the thing, not a second
  // event (probe 2026-12-24: leaves turned AND fell). A real
  // verb use ("the boat leaves the harbour") has its object
  // or tail after it, not another change-verb.
  const nounBeforeVerb = (idx: number) =>
    /^(?:leaves|lights|falls|drops|burns|cracks|waves|runs|walks|stream|peel|surface|icing|boom)$/.test(words[idx])
    && !!words[idx + 1] && !punctBetween(idx, idx + 1)
    && (BEAT_FAMILIES.some(([, re]) => re.test(words[idx + 1]))
      || /(?:ed)$/.test(words[idx + 1])
      || /^(?:go|goes|went|turn|turns|turned)$/.test(words[idx + 1]));
  // A purpose infinitive is an intention, not a happening:
  // "built a dam to stop the flood" vanished the flood,
  // "planted seeds to grow the rice" grew it now (probe
  // 2026-12-24). Aspectual "began/started/continued to sink"
  // is the event itself and still answers; only patient
  // verbs are suppressed, so "turned to leave" keeps leaving.
  const purposeInfinitive = (idx: number) => words[idx - 1] === 'to'
    && /^(?:sink|drop|close|open|empty|stop|end|start|begin|grow|expand|shrink|turn|move|change|fade|melt|dry|double|triple|halve|increase|decrease|fill|flood|burn|break|heal|light|freeze|thaw|brighten|darken|vanish|disappear|die|shut|cover|widen|narrow|spread|gather|scatter|drift|flow|carry|sweep|wash|tear|cut|knock|bring|send|take|throw|chase|drive|push|pull|blow|go|put|run|set|catch|burst|calm|slow|wake|land|explode|snap|split|merge|fly|swim|jump|leap|pick|cool|warm|heat|stand|sit|slip|crash|join|separate|walk|ride|crawl|march|wander|hurry|rush|gallop|trot|dance|sway|swing|spin|glow|pour|blossom|disperse|deepen|strengthen|broaden|heighten|shorten|weaken|lessen|reduce|tighten|loosen|harden|peel|settle|revive|dissolve|blanket|choke|spoil|erode|flourish|thrive|prosper|ripen)$/
      .test(words[idx])
    && !/^(?:began|begins|begin|started|starts|start|continued|continues|kept|managed)$/
      .test(words[idx - 2] ?? '');
  // The particle after the verb or after its object, with no
  // clause punctuation or preposition in between ("carried
  // the boat away", "blew the roof off the house"); "cut down
  // on salt" is the reduce idiom, not a felling, and a
  // determiner-led participle phrase ("the cut down trees")
  // describes the noun instead of enacting the change.
  const phrasalKind = (idx: number): CaptionBeat['kind'] | null => {
    // "burst into flames" — the into is part of the phrasal,
    // not a clause preposition bounding it.
    if (/^(?:burst|bursts|bursting)$/.test(words[idx])
      && words[idx + 1] === 'into'
      && /^(?:flames|flame|fire|laughter|tears|song|cheers)$/.test(words[idx + 2] ?? ''))
      return 'arrive';
    const subjectBefore = () => {
      let j = idx - 1;
      while (/^(?:the|a|an|this|that|these|those|slowly|quietly|gently|finally|then|had|has|have|was|were|is|are)$/
        .test(words[j] ?? '')) j--;
      return words[j] ?? '';
    };
    for (const [kind, verb, particle] of PHRASAL_BEATS) {
      if (!verb.test(words[idx])) continue;
      for (let j = idx + 1; j <= Math.min(words.length - 1, idx + 5); j++) {
        if (particle.test(words[j])) {
          if (punctBetween(idx, j)) return null;
          // The particle belongs to an intervening past-tense
          // verb, not to this word: "tears streamed down her
          // face" matched tear+down across "streamed" and
          // vanished the tears (probe 2026-12-24). A patient
          // named by an -ed noun after a determiner ("carried
          // the wounded away") keeps its phrasal beat.
          if (j > idx + 1
            && (/(?:ed)$/.test(words[j - 1])
              || BEAT_FAMILIES.some(([, re]) => re.test(words[j - 1])))
            && !/^(?:the|a|an|this|that|these|those|his|her|their|my|your)$/
              .test(words[j - 2] ?? '')) return null;
          if (words[j] === 'down' && words[j + 1] === 'on'
            && /^(?:cut|cuts|cutting)$/.test(words[idx])) return null;
          if (/^(?:the|a|an|this|that|these|those)$/.test(words[idx - 1] ?? '')
            && words[j + 1]
            && !/^(?:the|a|an|this|that|these|those|by|to|from|in|on|at|and|but|then)$/
              .test(words[j + 1])) return null;
          // Emotion idiom is not a leaving: "carried away by
          // the music" must not vanish her (probe 2026-12-24).
          if (words[j] === 'away' && words[j + 1] === 'by'
            && words.slice(j + 2, j + 5).some(w =>
              /^(?:music|song|story|beauty|emotion|feeling|memory|dream|joy|sorrow)$/.test(w)))
            return null;
          // Direction-phrasal context (see PHRASAL_BEATS): the
          // same particle is a different change by subject and
          // object, and some readings are no change at all.
          if (/^(?:go|goes|went|going|gone)$/.test(words[idx])
            && words[j] === 'out'
            && /^(?:light|candle|lamp|fire|flame|flames|lantern)$/
              .test(subjectBefore())) return 'vanish';
          // The tide going out is a receding, not a departure
          // in place (probe 2026-12-24: it only turned).
          if (/^(?:go|goes|went|going|gone)$/.test(words[idx])
            && words[j] === 'out'
            && subjectBefore() === 'tide') return 'sink';
          if (/^(?:put|puts|putting)$/.test(words[idx])
            && words[j] === 'out'
            && !/^(?:fire|lamp|candle|light|flame|flames|lantern)$/
              .test(subjectBefore())
            && !words.slice(idx + 1, j + 4).some(w =>
              /^(?:fire|lamp|candle|light|flame|flames|lantern)$/.test(w)))
            return null;
          if (/^(?:run|runs|ran|running)$/.test(words[idx])
            && words[j] === 'out'
            && !/^(?:money|time|water|food|fuel|supply|supplies|patience|luck|rice|grain)$/
              .test(subjectBefore())
            && !(words[j + 1] === 'of'
              && words.slice(j + 2, j + 5).some(w =>
                /^(?:money|time|water|food|fuel|supply|supplies|patience|luck|rice|grain)$/.test(w))))
            // Not a resource ending: a person/animal running
            // out is leaving (probe 2026-12-24: "the children
            // ran out of the house" — silent only because run
            // had no bare family). Out of breath/steam is
            // neither.
            return words[j + 1] === 'of'
              && /^(?:breath|steam)$/.test(words[j + 2] ?? '')
              ? null : 'vanish';
          if (/^(?:set|sets|setting)$/.test(words[idx])
            && /^(?:out|off)$/.test(words[j])
            && /^(?:the|a|an|this|that|these|those)$/.test(words[j + 1] ?? ''))
            return null;
          // Taking off a named thing removes it; taking off
          // with no plain object is a departure (plane,
          // prices). "took off his coat" vanishes the coat.
          if (/^(?:take|takes|took|taken|taking)$/.test(words[idx])
            && words[j] === 'off'
            && /^(?:the|a|an|this|that|these|those|his|her|their|my|your)$/
              .test(words[j + 1] ?? '')) return 'vanish';
          // Switching on/off needs a device/light subject or
          // object: "turned on him" and "went on talking" are
          // not a lamp lighting or going out.
          if (/^(?:on|off)$/.test(words[j])
            && /^(?:go|goes|went|going|gone|turn|turns|turned|turning)$/
              .test(words[idx])
            && !/^(?:light|lights|lamp|radio|machine|fan|television|tv|heater|stove|alarm|engine|motor|computer|phone)$/
              .test(subjectBefore())
            && !words.slice(idx + 1, j + 4).some(w =>
              /^(?:light|lights|lamp|radio|machine|fan|television|tv|heater|stove|alarm|engine|motor|computer|phone)$/.test(w)))
            return null;
          // A meeting/crowd/clouds breaking up disperses; ice
          // breaking up is the sink family, not a vanishing.
          if (/^(?:break|breaks|broke|broken|breaking)$/.test(words[idx])
            && words[j] === 'up'
            && !/^(?:meeting|crowd|cloud|clouds|party|gathering|group)$/
              .test(subjectBefore())) return null;
          // Coming up is a rising only for a rising thing;
          // an issue coming up is an arrival (bare family).
          if (/^(?:come|comes|came|coming)$/.test(words[idx])
            && words[j] === 'up'
            && !/^(?:sun|moon|water|price|prices|river|tide|level|levels)$/
              .test(subjectBefore())) return null;
          if (/^(?:set|sets|setting)$/.test(words[idx])
            && words[j] === 'in'
            && !/^(?:rain|darkness|night|winter|fog|mist|cold|storm|monsoon|dusk)$/
              .test(subjectBefore())) return null;
          // Blowing/turning out is extinguishing only with a
          // burning thing as subject or object; "turned out
          // to be a dream" and "blew out a breath" keep the
          // bare turn.
          if (/^(?:blow|blows|blew|blown|blowing|turn|turns|turned|turning)$/
              .test(words[idx])
            && words[j] === 'out'
            && !/^(?:candle|lamp|light|fire|flame|flames|lantern)$/
              .test(subjectBefore())
            && !words.slice(idx + 1, j + 4).some(w =>
              /^(?:candle|lamp|light|fire|flame|flames|lantern)$/.test(w)))
            return null;
          return kind;
        }
        if (/^(?:to|from|in|on|at|by|with|across|over|under|beside|behind|near|and|but|then|when|while|as)$/
          .test(words[j])) break;
      }
    }
    return null;
  };
  // Comparative change: the adjective carries the direction,
  // not the copula (probe 2026-12-24: "the river got wider",
  // "the crowd got bigger", "prices got higher" answered
  // nothing; "the night grew darker", "the road grew
  // narrower", "the village grew quiet" answered GROW — the
  // layer swelled while the line darkened/narrowed/quieted;
  // "the bag became heavier" only turned). The beat lands on
  // the adjective as spoken and replaces the copula's bare
  // family beat. A comparative describing a noun ("the bigger
  // boat crossed"), a comparison of state ("taller than her
  // brother"), getting ready and becoming a teacher are
  // not this change and keep their old reading.
  const comparativeBeat = (idx: number):
    { kind: CaptionBeat['kind']; adjIdx: number } | null => {
    if (!/^(?:get|gets|got|getting|become|becomes|became|becoming|grow|grows|grew|growing|turn|turns|turned|turning|go|goes|went|going|fall|falls|fell|falling|come|comes|came|coming|draw|draws|drew|drawing|move|moves|moved|moving)$/
      .test(words[idx])) return null;
    // "more crowded / less expensive": the quantifier carries
    // the direction for adjectives with no comparative form.
    // "more and more crowded" is the same change spoken
    // longer (probe 2026-12-24: it only turned).
    if (/^(?:more|less)$/.test(words[idx + 1] ?? '')
      && /^(?:crowded|expensive|popular|common|difficult|dangerous|busy)$/
        .test(words[idx + 2] ?? ''))
      return { kind: words[idx + 1] === 'more' ? 'grow' : 'sink',
        adjIdx: idx + 2 };
    if (/^(?:more|less)$/.test(words[idx + 1] ?? '')
      && words[idx + 2] === 'and' && words[idx + 3] === words[idx + 1]
      && /^(?:crowded|expensive|popular|common|difficult|dangerous|busy|empty|dark|quiet)$/
        .test(words[idx + 4] ?? ''))
      return { kind: words[idx + 1] === 'more' ? 'grow' : 'sink',
        adjIdx: idx + 4 };
    // A degree word between copula and adjective is the same
    // change (probe 2026-12-24: "the river got much wider"
    // answered nothing, "the night grew very dark" answered
    // GROW — the layer swelled while the line darkened). With
    // a degree word the base adjective is a change too ("got
    // very big", "became so quiet").
    const degree = /^(?:much|very|far|still|even|rather|quite|so|increasingly|gradually)$/
      .test(words[idx + 1] ?? '');
    const adjIdx = idx + (degree ? 2 : 1);
    const adj = words[adjIdx] ?? '';
    // Approach verbs only arrive nearer; "came dark" and
    // "moved wider" are not readings this helper invents.
    if (/^(?:come|comes|came|coming|draw|draws|drew|drawing|move|moves|moved|moving)$/
      .test(words[idx]))
      return /^(?:closer|nearer)$/.test(adj)
        ? { kind: 'arrive', adjIdx }
        : /^(?:farther|further)$/.test(adj)
          ? { kind: 'sink', adjIdx } : null;
    if (/^(?:fall|falls|fell|falling)$/.test(words[idx])
      && !/^(?:silent|quiet|asleep|ill|sick|still)$/.test(adj))
      return null;
    const kind: CaptionBeat['kind'] | null =
      /^(?:bigger|larger|wider|higher|taller|longer|deeper|thicker|heavier|stronger|brighter|hotter|warmer|fuller|louder|faster|richer|greener|sharper|busier|better)$/
        .test(adj) ? 'grow'
      : /^(?:smaller|narrower|lower|shorter|shallower|thinner|lighter|weaker|darker|colder|cooler|softer|quieter|slower|emptier|poorer|farther|further|worse|silent|quiet|dark|cold|tired|asleep|ill|sick|still|calm|pale|old|dry)$/
        .test(adj) ? 'sink'
      : /^(?:empty)$/.test(adj) ? 'vanish'
      : /^(?:closer|nearer|awake|alive|visible)$/.test(adj) ? 'arrive'
      : /^(?:red|white|grey|gray|green|wet|hard|angry|happy|sad|famous)$/
        .test(adj) ? 'turn'
      : degree && /^(?:big|large|wide|high|tall|long|deep|thick|heavy|strong|bright|hot|warm|full|loud|fast|rich|busy)$/
        .test(adj) ? 'grow'
      : degree && /^(?:small|narrow|low|short|shallow|thin|weak|soft|slow|poor)$/
        .test(adj) ? 'sink' : null;
    return kind ? { kind, adjIdx } : null;
  };
  // A change the line says did NOT quite happen, was only
  // attempted/decided, or is merely possible/obligatory must
  // not happen on screen (probe 2026-12-24: "the boat almost
  // sank", "the boat failed to rise", "she refused to leave",
  // "the market may close", "the boat must leave", "the boat
  // should have left" all enacted the change). Scope is the
  // governing words right before the verb, so asserted twins
  // stay: "almost every boat sank" (almost scopes "every"),
  // "nearly all fell asleep", "tried hard and the gate
  // opened", "the boat had to leave" (it did), "the boat must
  // have left" (inferred actual), "the boat just sank".
  const nonAsserted = (idx: number, beatIdx: number) => {
    const nearMiss = (at: number) => /^(?:almost|nearly)$/.test(words[at] ?? '');
    if (nearMiss(idx - 1)
      || (nearMiss(idx - 2)
        && /^(?:had|has|have|was|were|is|are|completely|entirely|totally|fully)$/
          .test(words[idx - 1] ?? ''))
      || (beatIdx > idx && nearMiss(beatIdx - 1))
      || (words[idx - 2] === 'all' && words[idx - 1] === 'but'))
      return true;
    // Attempt / refusal / decision infinitive: the governing
    // verb sits just before "to" ("tried in vain to rise");
    // aspectual/managed success ("managed to rise") answers.
    if (words[idx - 1] === 'to'
      && words.slice(Math.max(0, idx - 4), idx - 1).some(w =>
        /^(?:tried|try|trying|attempted|attempt|failed|fail|refused|refuse|declined|unable|decided|agreed|promised)$/
          .test(w)))
      return true;
    // Modal possibility/obligation is not an event; "should/
    // may have sunk" is counterfactual/uncertain, while "must
    // have left" infers it happened and keeps its beat.
    if (/^(?:may|must|should|can)$/.test(words[idx - 1] ?? '')
      || (words[idx - 1] === 'have'
        && /^(?:should|may)$/.test(words[idx - 2] ?? ''))
      || (words[idx - 1] === 'to'
        && /^(?:ought|needs|need|has|have|is|are)$/.test(words[idx - 2] ?? '')))
      return true;
    return false;
  };
  // An aspectual governor and its change-verb are ONE change,
  // not two beats (probe 2026-12-24: "the boat began to sink"
  // arrived AND sank, "the river started rising" arrived AND
  // grew, "the rain stopped falling" vanished AND sank,
  // "prices stopped rising" vanished the prices while they
  // rose — the layer pulsed against itself on one word).
  // Begin/start yields: the change-verb answers alone, as
  // managed/continued already did. Stop/cease/quit owns the
  // beat and its gerund does not re-enact: precipitation or
  // wind stopping ends (vanish), anything else settles
  // (turn) — prices that stopped rising stay on screen.
  // Stopping a plain thing settles it the same way ("she
  // stopped the boat" must not fade the boat out); stopping
  // fire/flood ends it. Beginning a plain thing or an
  // activity with no change-verb ("began the journey", "it
  // began to rain") keeps its arrival.
  const changeAt = (at: number) => !!words[at]
    && (BEAT_FAMILIES.some(([, re]) => re.test(words[at]))
      || !!comparativeBeat(at) || !!phrasalKind(at));
  const subjectWord = (idx: number) => {
    let j = idx - 1;
    while (/^(?:the|a|an|this|that|these|those|slowly|quietly|gently|finally|then|had|has|have|was|were|is|are)$/
      .test(words[j] ?? '')) j--;
    return words[j] ?? '';
  };
  const aspectual = (idx: number):
    { suppress: boolean; kind?: CaptionBeat['kind'] } => {
    const word = words[idx];
    // The gerund a cessation governs does not enact beside it.
    if (/(?:ing)$/.test(word) && changeAt(idx)
      && /^(?:stop|stops|stopped|stopping|cease|ceases|ceased|ceasing|quit|quits|quitting)$/
        .test(words[idx - 1] ?? ''))
      return { suppress: true };
    if (/^(?:begin|begins|began|beginning|start|starts|started|starting)$/
      .test(word)
      && ((words[idx + 1] === 'to' && changeAt(idx + 2))
        || (/(?:ing)$/.test(words[idx + 1] ?? '') && changeAt(idx + 1))))
      return { suppress: true };
    if (/^(?:stop|stops|stopped|stopping|cease|ceases|ceased|ceasing|quit|quits|quitting)$/
      .test(word)) {
      if (/(?:ing)$/.test(words[idx + 1] ?? ''))
        return { suppress: false,
          kind: /^(?:rain|snow|storm|wind|hail)$/.test(subjectWord(idx))
            ? 'vanish' : 'turn' };
      if (/^(?:the|a|an|this|that|these|those)$/.test(words[idx + 1] ?? '')
        && words[idx + 2])
        return { suppress: false,
          kind: /^(?:fire|flood|rain|storm)$/.test(words[idx + 2])
            ? 'vanish' : 'turn' };
    }
    return { suppress: false };
  };
  // Locomotion readings that are not movement: static
  // geography ("the road ran beside the river") and managing
  // a business ("she ran the shop for ten years") must not
  // move their layer (probe 2026-12-24). A phrasal particle
  // ("the river ran dry", "time ran out") is a real change
  // and keeps its beat.
  const locomotionNotEvent = (idx: number) => {
    if (/^(?:run|runs|ran|running)$/.test(words[idx])
      && words[idx + 1] === 'out' && words[idx + 2] === 'of'
      && /^(?:breath|steam)$/.test(words[idx + 3] ?? '')) return true;
    if (!/^(?:run|runs|ran|running|walk|walks|walked|walking)$/
      .test(words[idx]) || phrasalKind(idx)) return false;
    if (/^(?:road|path|line|track|border)$/.test(subjectWord(idx)))
      return true;
    return /^(?:run|runs|ran|running)$/.test(words[idx])
      && /^(?:the|a|an|this|that)$/.test(words[idx + 1] ?? '')
      && /^(?:shop|business|company|store|market|school|hotel|farm|bakery|stall)$/
        .test(words[idx + 2] ?? '');
  };
  // The sun/moon setting is the day's sinking (probe
  // 2026-12-24: "the sun set behind the hills" answered
  // nothing while "the sun rose" grew). Setting a table or a
  // record is not, so only a celestial subject answers.
  const celestialSet = (idx: number) =>
    /^(?:set|sets|setting)$/.test(words[idx])
    && /^(?:sun|moon)$/.test(subjectWord(idx));
  // Dawn/day breaking is the day arriving, not a thing
  // breaking (probe 2026-12-24: "dawn broke over the
  // village" sank). A wall/bridge breaking keeps its sink.
  const dawnBreak = (idx: number) =>
    /^(?:break|breaks|broke|breaking)$/.test(words[idx])
    && /^(?:dawn|day)$/.test(subjectWord(idx));
  const beats: CaptionBeat[] = [];
  words.forEach((word, idx) => {
    // The adjective of a comparative beat ("became empty",
    // "became very empty", "became more and more empty")
    // must not emit its own bare-family beat beside it.
    if ([1, 2, 4].some(back => comparativeBeat(idx - back)?.adjIdx === idx))
      return;
    const asp = aspectual(idx);
    if (asp.suppress) return;
    const fam = BEAT_FAMILIES.find(([, re]) => re.test(word));
    // A phrasal particle overrides the bare verb's family
    // ("blew" alone turns, "blew the roof off" vanishes the
    // roof) and gives a beat to verbs that have none alone.
    // A comparative adjective overrides both ("grew darker"
    // sinks; it does not grow).
    const comp = comparativeBeat(idx);
    const kind = asp.kind ?? comp?.kind ?? phrasalKind(idx)
      ?? (celestialSet(idx) ? 'sink' : dawnBreak(idx) ? 'arrive' : fam?.[0]);
    const beatIdx = comp?.adjIdx ?? idx;
    const beatWord = words[beatIdx];
    // Purpose "to get wider" is intention, not happening;
    // aspectual "began to grow darker" is the event itself.
    const purposeComp = !!comp && words[idx - 1] === 'to'
      && !/^(?:began|begins|begin|started|starts|start|continued|continues|kept|managed)$/
        .test(words[idx - 2] ?? '');
    // A past copula is never future ("got wider" with a
    // trailing time word still happened); "will get wider"
    // and "tomorrow it gets wider" stay future.
    const compFuture = !!comp
      && !/^(?:got|became|grew|turned|went|fell|came|drew|moved)$/.test(word)
      && future(idx);
    if (kind && !purposeComp && !compFuture && !nonAsserted(idx, beatIdx) && !questioned.has(idx) && participleEvent(idx) && !stateAdjective(idx) && !adjectivePhrase(idx) && !burnWithoutObject(idx) && !liftClearNotWeather(idx) && !dryAdjective(idx) && !slowAdjective(idx) && !popVisit(idx) && !landedIdiom(idx) && !nounAfterDeterminer(idx) && !nounBeforeVerb(idx) && !locomotionNotEvent(idx) && !purposeInfinitive(idx) && !negated(idx) && !imagined(idx) && (comp || !future(idx))) beats.push({ word: beatWord, kind, wordIndex: beatIdx,
      // Beat on the verb as actually spoken, not its proportional
      // position (probe: "sank" spoken 4.6s, beat peaked 2.45s).
      at: snapFrameTime(Math.min(duration - 0.45, Math.max(0.15,
        // Occurrence-aware: "rose, fell, rose again" — the
        // second rise must answer on ITS spoken time, not
        // replay the first one's (probe 2026-12-24).
        resolve?.(beatWord, words.slice(0, beatIdx).filter(w => w === beatWord).length)
          ?? beatIdx / Math.max(1, words.length) * duration))) });
  });
  return beats;
}

export interface BeatLayerCue { key: string; cue: string; cueIndex?: number }
/** Which object layer a caption beat belongs to. Every layer
 * used to answer every later change-verb softer (probe
 * 2026-12-24: "the boat sank beside the lighthouse, then the
 * lighthouse rose" — the boat rose back too; the verb was the
 * lighthouse's, not the boat's). The beat's owner is read from
 * its clause: the named thing the verb is about answers full,
 * other named things do not answer it at all. A compound
 * subject ("the boat and the lighthouse sank") answers on both
 * layers full. Only when the line names no owner (pronoun or
 * abstract change) does the old softer companion answer remain,
 * so interaction is never removed — it is given to the right
 * layer. Borrowed-cue companions (concept composition) keep
 * their softer fallback instead of stealing the primary's beat. */
export function beatsForLayer(beats: CaptionBeat[], caption: string,
  layer: BeatLayerCue, layers: BeatLayerCue[], delay: number,
  fallbackStrength: number): CaptionBeat[] {
  const tokens = [...caption.matchAll(/[\p{L}\p{N}]+/gu)]
    .map(m => ({ word: m[0].toLowerCase(), start: m.index ?? 0,
      end: (m.index ?? 0) + m[0].length }));
  const cueToken = (cue: string) => {
    const parts = cue.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ')
      .split(/\s+/).filter(Boolean);
    return parts.find(p => tokens.some(t => t.word === p
      || t.word.startsWith(p) || p.startsWith(t.word))) ?? parts[0] ?? '';
  };
  const mentions: { cue: string; idx: number }[] = [];
  for (const cue of new Set(layers.map(l => cueToken(l.cue)).filter(Boolean)))
    tokens.forEach((t, idx) => {
      if (t.word === cue || t.word.startsWith(cue) || cue.startsWith(t.word))
        mentions.push({ cue, idx });
    });
  mentions.sort((a, b) => a.idx - b.idx);
  const layerCue = cueToken(layer.cue);
  const duplicateCue = layers.findIndex(l => cueToken(l.cue) === layerCue)
    !== layers.findIndex(l => l.key === layer.key);
  const ownersOf = (beat: CaptionBeat): Set<string> | null => {
    const bi = beat.wordIndex
      ?? tokens.findIndex(t => t.word === beat.word);
    if (bi < 0 || !mentions.length) return null;
    const before = mentions.filter(m => m.idx < bi);
    // Relative clause: "the lighthouse, which had risen, fell"
    // — risen and fell are the lighthouse's, not the first
    // named thing's (probe 2026-12-24: the boat answered all
    // three beats). The antecedent owns beats inside the
    // relative clause and the main verb after its closing
    // comma, unless a new named thing intervenes.
    for (let j = bi - 1; j > 0; j--) {
      if (!/^(?:which|who|that)$/.test(tokens[j].word)) continue;
      const antecedent = [...mentions].reverse().find(m => m.idx < j);
      if (!antecedent || j - antecedent.idx > 4) break;
      const intervening = mentions.some(m => m.idx > j && m.idx < bi);
      if (!intervening) return new Set([antecedent.cue]);
      break;
    }
    // Transitive change: the thing after the verb is what
    // changes, not the agent before it (probe 2026-12-24:
    // "the wave sank the boat" sank the wave layer, "the storm
    // closed the market" closed the storm). Only verbs that
    // take a patient, and only a plain object right after the
    // verb — a prepositional neighbour ("sank beside the
    // wave") and agent verbs ("crossed the river", "left the
    // harbour") keep the subject as owner.
    // Phrasal verbs take their object as patient too: "the
    // wave carried the boat away" vanishes the boat, not the
    // wave; "she brought the boat back" arrives the boat.
    // Their beat only exists with the particle, so listing
    // the verb here cannot steal a bare transport line.
    // Blow/drift/sail/roll/float are patient verbs only with
    // their particle ("blew the roof off" — the roof leaves;
    // bare "the wind blew" keeps the wind as owner).
    const particleAfter = tokens.slice(bi + 1, bi + 6)
      .some(t => /^(?:away|off|down|back|up|on)$/.test(t.word));
    if (/^(?:sink|sinks|sank|sunk|drop|drops|dropped|close|closes|closed|shut|shuts|slam|slams|slammed|open|opens|opened|empty|empties|emptied|stop|stops|stopped|end|ends|ended|start|starts|started|begin|begins|began|begun|grow|grows|grew|grown|expand|expands|expanded|shrink|shrinks|shrank|shrunk|turn|turns|turned|move|moves|moved|change|changes|changed|fade|fades|faded|melt|melts|melted|dry|dries|dried|thaw|thaws|thawed|double|doubles|doubled|triple|triples|tripled|halve|halves|halved|increase|increases|increased|decrease|decreases|decreased|fill|fills|filled|flood|floods|flooded|brighten|brightens|brightened|darken|darkens|darkened|burn|burns|burned|burnt|break|breaks|broke|heal|heals|healed|light|lights|lit|crack|cracks|cracked|freeze|freezes|froze|shatter|shatters|shattered|widen|widens|widened|narrow|narrows|narrowed|thin|thins|thinned|cover|covers|covered|spread|spreads|scatter|scatters|scattered|carry|carries|carried|carrying|sweep|sweeps|swept|sweeping|wash|washes|washed|washing|take|takes|took|taken|send|sends|sent|drive|drives|drove|driven|throw|throws|threw|thrown|chase|chases|chased|push|pushes|pushed|tear|tears|tore|torn|cut|cuts|cutting|knock|knocks|knocked|pull|pulls|pulled|bring|brings|brought|put|puts|calm|calms|calmed|slow|slows|slowed|wake|wakes|woke|pick|picks|picked|cool|cools|cooled|warm|warms|warmed|heat|heats|heated|explode|explodes|exploded|split|splits|merge|merges|merged|join|joins|joined|separate|separates|separated|dims|dimmed|eases|eased|thicken|thickens|thickened|soften|softens|softened|crumble|crumbles|crumbled|deepen|deepens|deepened|strengthen|strengthens|strengthened|broaden|broadens|broadened|heighten|heightens|heightened|ripen|ripens|ripened|shorten|shortens|shortened|weaken|weakens|weakened|lessen|lessens|lessened|reduce|reduces|reduced|diminish|diminishes|diminished|erode|erodes|eroded|tighten|tightens|tightened|loosen|loosens|loosened|harden|hardens|hardened|peel|peels|peeled|settle|settles|settled|blanket|blankets|blanketed|choke|chokes|choked|dissolve|dissolves|dissolved|revive|revives|revived|spoil|spoils|spoiled|sours|soured|steadies|steadied)$/
      .test(beat.word)
      || (particleAfter
        && /^(?:blow|blows|blew|blown|blowing|drift|drifts|drifted|drifting|sail|sails|sailed|sailing|roll|rolls|rolled|rolling|float|floats|floated|floating)$/
          .test(beat.word))) {
      // Pronoun patient: "the boat crossed the river and the
      // storm sank it" — the sink belongs to the boat, but the
      // pronoun named no layer, so the beat fell through to
      // the agent and its neighbour (probe 2026-12-24: river
      // and storm both sank full, the boat never moved). The
      // antecedent is the line's topic — its first named
      // thing — when a new agent acts on it; a coordinated
      // verb with the same subject ("the children opened the
      // gate and closed it") points back at the earlier
      // verb's patient. No antecedent (the agent is the first
      // named thing: "the storm sank it beside the
      // lighthouse") keeps the softer fallback instead of
      // sinking the agent full.
      if (/^(?:it|them)$/.test(tokens[bi + 1]?.word ?? '')) {
        const coordinated = tokens[bi - 1]?.word === 'and'
          || (tokens[bi - 2]?.word === 'and'
            && /^(?:then|slowly|quietly|gently)$/.test(tokens[bi - 1]?.word ?? ''));
        if (coordinated) {
          const prior = [...beats].reverse()
            .find(b => (b.wordIndex ?? -1) < bi);
          const patient = prior && mentions.find(m =>
            m.idx > (prior.wordIndex ?? -1) && m.idx < bi
            && tokens.slice((prior.wordIndex ?? -1) + 1, m.idx)
              .every(t => /^(?:the|a|an)$/.test(t.word)));
          if (patient) return new Set([patient.cue]);
        }
        const agent = [...before].reverse().find(m => bi - m.idx <= 3
          && tokens.slice(m.idx + 1, bi).every(t =>
            /^(?:the|a|an|had|has|have|was|were|slowly|quietly|gently)$/.test(t.word)));
        const topic = mentions[0];
        if (topic && topic.idx < bi && topic.cue !== agent?.cue)
          return new Set([topic.cue]);
        return null;
      }
      // Window reaches a compound patient's second thing even
      // with the particle in between ("cut down the trees and
      // the bushes"); the compound join below stays strict.
      const after = mentions.filter(m => m.idx > bi && m.idx - bi <= 8);
      const plainObject = (m: { idx: number }, from: number) =>
        // "brought back to the village": the village is where
        // they return to, not the patient — "to" bounds the
        // object just like the other prepositions. Two
        // particles in a row ("rolled away down the hill")
        // make the second a preposition heading a phrase, so
        // the hill is not the patient either; a single
        // particle before its object ("cut down the trees")
        // still is.
        !(m.idx > from + 2
          && /^(?:away|off|down|back)$/.test(tokens[from + 1]?.word ?? '')
          && /^(?:down|up|to|from|into|onto|across|past|toward|towards)$/
            .test(tokens[from + 2]?.word ?? ''))
        && tokens.slice(from + 1, m.idx).every(t =>
          !/^(?:beside|near|with|under|over|behind|below|above|beneath|past|toward|towards|against|along|around|between|among|upon|within|without|of|in|on|at|by|from|to|after|before|into|onto|through|across|and|but|then|than|as|when|while|until|once|it|them|him|her)$/
            .test(t.word));
      if (after.length && plainObject(after[0], bi)) {
        const patients = [after[0]];
        for (const m of after.slice(1)) {
          const prev = patients[patients.length - 1];
          if (m.idx - prev.idx <= 4
            && !beats.some(b => b.word === tokens[m.idx + 1]?.word)
            && tokens.slice(prev.idx + 1, m.idx)
              .every(t => /^(?:the|a|an|and)$/.test(t.word)))
            patients.push(m);
          else break;
        }
        return new Set(patients.map(m => m.cue));
      }
    }
    // Compound subject directly before the verb: mentions joined
    // only by determiners/and/commas ("boat, lighthouse and
    // village sank") all own the beat.
    const compound = before.filter(m => bi - m.idx <= 8
      && tokens.slice(m.idx + 1, bi).every(t =>
        /^(?:the|a|an|and)$/.test(t.word)
        || mentions.some(x => x.idx === tokens.indexOf(t))));
    if (new Set(compound.map(m => m.cue)).size >= 2
      && bi - compound[compound.length - 1].idx <= 3)
      return new Set(compound.map(m => m.cue));
    // Clause containing the verb: punctuation and subordinating
    // conjunctions bound it; "and" bounds it when a new named
    // thing follows a previous beat ("boat sank and lighthouse
    // rose") or when no named thing follows at all (coordinated
    // verb: "boat crossed the river and sank" — the river is the
    // crossed object, the boat is who sank).
    let clauseStart = 0;
    tokens.forEach((t, j) => {
      if (j === 0 || j > bi) return;
      const between = caption.slice(tokens[j - 1].end, t.start);
      if (/[,;:]/.test(between)) clauseStart = Math.max(clauseStart, j);
      if (/^(?:then|but|while|when|after|before|as|until|once)$/.test(t.word))
        clauseStart = Math.max(clauseStart, j + 1);
      if (t.word === 'and') {
        const mentionAfter = mentions.some(m => m.idx > j && m.idx < bi);
        const priorBeat = beats.some(b => (b.wordIndex ?? -1) < j);
        if (priorBeat || !mentionAfter) clauseStart = Math.max(clauseStart, j + 1);
      }
    });
    const inClause = before.filter(m => m.idx >= clauseStart);
    if (inClause.length) {
      // "the boat beside the lighthouse sank": the nearest named
      // thing sits inside a prepositional phrase; the subject is
      // the earlier named thing. "watched the boat sink" keeps
      // the boat — no preposition before it.
      const prep = /^(?:beside|near|with|under|over|behind|of|in|on|at|by|from)$/;
      const plain = inClause.filter(m => {
        let j = m.idx - 1;
        while (/^(?:the|a|an)$/.test(tokens[j]?.word ?? '')) j--;
        return !prep.test(tokens[j]?.word ?? '');
      });
      return new Set([(plain[plain.length - 1] ?? inClause[inClause.length - 1]).cue]);
    }
    if (before.length) {
      // Subject continuity across the clause boundary. A pronoun
      // ("the river carried the boat as it sank") points at the
      // nearest named thing; a bare coordinated verb ("crossed
      // the river and sank") keeps the clause's first subject.
      const pronoun = tokens.slice(clauseStart, bi)
        .some(t => /^(?:it|they|he|she)$/.test(t.word));
      return new Set([(pronoun ? before[before.length - 1] : before[0]).cue]);
    }
    // Verb before its thing ("down sank the boat", "rising
    // prices"): the named thing right after owns it.
    const after = mentions.find(m => m.idx > bi && m.idx - bi <= 4);
    return after ? new Set([after.cue]) : null;
  };
  return beats.flatMap(b => {
    const owners = ownersOf(b);
    if (!owners) return b.at > delay + 0.3
      ? [{ ...b, strength: fallbackStrength }] : [];
    if (!owners.has(layerCue)) return [];
    // The patient lands on its spoken word, which comes AFTER
    // the verb that changes it: "the wave sank the boat" —
    // boat layer delay 1.9s, sink beat 1.71s, and the old
    // at>delay+0.3 filter dropped the beat entirely, so the
    // boat never sank (probe 2026-12-24; ownership was right,
    // timing killed it). Same for a line-initial gerund
    // ("rising prices") and inversion ("down sank the boat").
    // The owner's own beat beside its mention is retimed to
    // just after its entrance lands instead of being lost;
    // a beat far from the mention stays dropped, and a
    // fallback (not-this-layer) beat is never retimed.
    const bi = b.wordIndex ?? tokens.findIndex(t => t.word === b.word);
    const besideMention = mentions.some(m => m.cue === layerCue
      && Math.abs(m.idx - bi) <= 5);
    if (b.at <= delay + 0.3 && !besideMention) return [];
    return [{ ...b, at: Math.max(b.at, delay + 0.6),
      strength: duplicateCue ? fallbackStrength : 1 }];
  });
}

/** Merge a caption beat into a layer's tracks: scale/opacity/
 * rotation only (position tracks belong to living motion), and
 * only a property the layer is not already using — the beat
 * answers the spoken verb without fighting another move. */
export function beatTracks<T extends Record<string, { at: number; value: number; easing: string }[]> | undefined>(
  tracks: T, beat: CaptionBeat | CaptionBeat[] | undefined, duration: number, baseOpacity = 1, strength = 1): T {
  const beats = (Array.isArray(beat) ? beat : beat ? [beat] : []).slice(0, 3);
  if (!beats.length || duration <= 0) return tracks;
  const out: Record<string, { at: number; value: number; easing: string }[]> = { ...(tracks ?? {}) };
  const at = (sec: number) => Math.round(Math.min(1, Math.max(0, sec / duration)) * 10000) / 10000;
  // A line can change twice ("fell sharply, then rose again"):
  // beats chain on one track from the value the last beat left,
  // instead of only the first verb being answered. Strength
  // keeps composed layers from answering in lockstep — the
  // subject answers full, companions answer softer.
  const rest: Record<string, number> = { scale: 1, rotation: 0, opacity: baseOpacity };
  const current: Record<string, number> = { ...rest };
  const keys: Record<string, { at: number; value: number; easing: string }[]> = {};
  const step = (prop: string, to: number, beatAt: number, hold: boolean) => {
    // A generic generated scale/rotation pulse must not silence
    // the caption beat (probe 2026-12-24: "tree fell, forest
    // rose" — the subject's meaning-scale track blocked both
    // beats, the layer only grew). The spoken verb wins over
    // the generic pulse; position (living motion) and opacity
    // (fades) are never taken over.
    if (out[prop]?.length && prop !== 'scale' && prop !== 'rotation') return;
    const before = at(Math.max(0, beatAt - 0.35));
    let peak = at(Math.min(duration - 0.1, beatAt + 0.45));
    if (peak - before < 0.04) return;
    const list = keys[prop] ??= [{ at: 0, value: rest[prop], easing: 'linear' }];
    if (before > list[list.length - 1].at) list.push({ at: before, value: current[prop], easing: 'smooth' });
    // Two beats close together ("turned and turned again"):
    // the first beat's return key lands after the second
    // beat's peak, and keys pushed out of order glitch the
    // interpolation (probe: at 0.4545 then 0.3977). Keys stay
    // monotonic; a crowded peak lands just after the last key
    // instead of before it.
    peak = Math.max(peak, list[list.length - 1].at + 0.02);
    if (peak >= 1) return;
    list.push({ at: peak, value: to, easing: 'smooth' });
    current[prop] = to;
    if (!hold) {
      const back = Math.max(at(Math.min(duration, beatAt + 1.0)), peak + 0.02);
      if (back <= 1) { list.push({ at: back, value: rest[prop], easing: 'smooth' }); current[prop] = rest[prop]; }
    }
  };
  for (const b of beats) {
    // A beat assigned to this layer by beatsForLayer carries
    // its own strength (owner full, unclear softer); unassigned
    // beats keep the caller's layer strength.
    const s = b.strength ?? strength;
    if (b.kind === 'grow') step('scale', current.scale + 0.07 * s, b.at, true);
    else if (b.kind === 'sink') { step('scale', current.scale - 0.07 * s, b.at, true); step('rotation', current.rotation + 2 * s, b.at, true); }
    // Vanish answers at the layer's strength too: companions
    // faded to the subject's exact 0.3 was lockstep in opacity
    // even where scale/rotation were softer (probe 2026-12-24).
    else if (b.kind === 'vanish') step('opacity',
      baseOpacity - Math.max(0, baseOpacity - 0.3) * s, b.at, true);
    else if (b.kind === 'arrive') { step('opacity', baseOpacity, b.at, true); step('scale', current.scale + 0.06 * s, b.at, false); }
    else step('rotation', current.rotation - 3 * s, b.at, false);
  }
  for (const [prop, list] of Object.entries(keys)) {
    if (list.length < 2) continue;
    if (list[list.length - 1].at < 1) list.push({ at: 1, value: current[prop], easing: 'linear' });
    out[prop] = list;
  }
  return out as T;
}

export interface BridgeOptions {
  /** Song flow: LyricMotion owns the typography; the bridge
   * directs the world behind it and casts lyric layout per line,
   * never stacking a Director headline over the lyric. */
  song?: boolean;
  lyricBase?: Partial<import('../../utils/lyricMotion').LyricSettings>;
  /** Voiceover truth for motion timing: waveform peaks, beats,
   * Whisper word times. Layers land on the real voice when it
   * verifies; captions/durations/sync are never touched. */
  voice?: VoiceTiming;
  /** Validated Qwen3 4B scene plan (qwenModel.ts). When present
   * it directs hero/eyebrow/emotion/subject/palette/transition/
   * camera; when absent the brain directs exactly as before. */
  modelPlan?: ModelScenePlan | null;
  /** VectorForge illustrations drawn by the same shared model
   * for subjects the built-in library cannot draw, by line i. */
  modelArt?: Record<number, ModelArt>;
}
export function enhanceGeneratedScenes(scenes: Scene[], aspect: BridgeAspect = '16:9', options: BridgeOptions = {}): EngineBridgeResult {
  const song = !!options.song;
  // Director INSIDE PulseCut (owner 2026-12-24: "I have PulseCut, the
  // main engine. Why are you doing it here?"): PulseCut keeps building
  // scenes and caption-audio sync exactly as before; on the way into
  // the timeline the Director chooses a design world from the whole
  // script and re-presents every scene in it — meaning composition,
  // object variants, one whole frame. No side panel needed.
  // Owner verdict live 9638a16: background random, unrelated
  // to the script. The world was chosen with a random seed
  // while excluding last build's world, so the same script
  // landed in a different (often near-white paper) world
  // every build. The script itself now decides: seed is a
  // hash of the captions, no exclusion — same script, same
  // topic world; different script, its own world.
  const scriptText = scenes.map(s => s.caption).join(' ');
  let seedHash = 5381;
  for (let k = 0; k < scriptText.length; k++)
    seedHash = ((seedHash << 5) + seedHash + scriptText.charCodeAt(k)) >>> 0;
  const seed = (seedHash % 100000) + 2;
  const { world } = chooseDesignWorld('', scriptText, seed);
  const subjectSeen = new Map<string, number>();
  // Script's main subject: lines naming no subject inherit it, so
  // EVERY scene start-to-end is directed — never the same engine
  // clip repeated (owner: only first 3-4 changed, rest same).
  // No element from a future line appears early (owner 2026-12-24:
  // scene 1 showed "2 km" before that line). A line naming no
  // subject inherits only what earlier lines already established —
  // never the script's later main subject.
  let establishedSubject: ReturnType<typeof subjectsForCaption>[number] | null = null;
  // Whole-audio understanding before any scene decision: topic,
  // structure and mood of the full SRT (not line-by-line keywords).
  const wholeMeanings = scenes.map(sc => extractMeaning(sc.caption));
  // PulseCut brain: whole-audio arc/sections/felt emotion/concepts
  // decided before any scene is presented (pulseBrain.ts).
  const brain = understandWholeAudio(scenes.map(sc => sc.caption));
  // Model present: BGM bed/sections come from its emotion arc;
  // absent: brain plan exactly as before.
  const bgmPlan = (options.modelPlan
    ? modelBgmPlan(options.modelPlan, scenes.map(sc => sc.duration)) as BgmPlan | null
    : null) ?? bgmPlanFor(scenes.map(sc => sc.caption), scenes.map(sc => sc.duration));
  const sceneStarts: number[] = []; { let acc = 0; for (const sc of scenes) { sceneStarts.push(acc); acc += sc.duration; } }
  const structure = wholeMeanings.some(m => m.intent === 'comparison') ? 'comparison'
    : wholeMeanings.filter(m => m.numbers.length).length >= 3 ? 'measured-descent-or-scale'
    : wholeMeanings.some(m => m.intent === 'list') ? 'list' : 'narrative';

  const planned = applyCameraTransitionPlan(scenes);
  // Whole-story motion read first (arc/tension/depth/camera
  // restraint) so each scene's motion serves the whole audio.
  const storyMotion = storyMotionContexts(scenes.map(sc => sc.caption));
  let enhanced = 0;
  let previousPalette: Palette | null = null;
  let previousGrammar: StageGrammar | null = null;
  const recentGrammars: StageGrammar[] = [];
  let previousKind: string | null = null;
  let previousBgA: string | null = null;
  let previousCamera = '';
  let previousTransition: TransitionType | null = null;
  // Motion casting continuity: camera plan, lyric layout and
  // chorus repeats carry across scenes (visual rhyme, no repeats).
  let previousCameraPlan: import('../../utils/cameraIntelligence').CameraSegmentPlan | undefined;
  let previousPanSign: 1 | -1 | undefined;
  let previousLyricLayout: import('../../utils/lyricMotion').LyricLayout | undefined;
  const lyricByCaption = new Map<string, { settings: Partial<import('../../utils/lyricMotion').LyricSettings> }>();

  const bridged = scenes.map((scene, i) => {
    const plan = planned[i];
    const next: Scene = { ...scene, elements: scene.elements,
      ...(bgmPlan ? { bgmSectionGain: +(0.5 * bgmGainAt(bgmPlan, sceneStarts[i] + scene.duration / 2) + 0.5 * SECTION_GAIN[options.modelPlan?.lines.find(l => l.i === i)?.emotion ?? brain.lines[i].feltEmotion]).toFixed(3) } : {}) };
    let changed = false;
    let directedCamera: Scene['cameraMotion'];

    // Colour world + composition frame (skipped over a background image).
    const rawBg = world.bgVariants[(i + seed) % world.bgVariants.length];
    // Per-scene tint so scene 30 never repeats scene 1's background:
    // only 3 subtle variants cycling read as "same clip again".
    const tint = ((i * 37 + seed) % 10) / 10;
    // Hue variety per scene (blind probe: every scene the same
    // grey-green). Rotate within the world's family; if this
    // scene still lands on the previous scene's colour, rotate
    // further — consecutive scenes must differ in colour itself.
    // Gentle hue walk within the world family: consecutive
    // scenes step 42-84 degrees apart across a +-42 degree
    // family (sage -> teal-grey -> blue-grey -> warm-grey
    // on a pale world; saturation stays pulled down, so it
    // reads calm, not loud), so the background visibly changes
    // with the scene — never harsh, never the same sage every
    // scene (probe 2026-12-24: 12 scenes all #c8d4c8-ish).
    let hueShift = (((i * 47 + seed) % 5) - 2) * 21
      + (brain.lines[i].section % 3) * 10;
    // Calm colour (owner verdict: harsh/ugly background):
    // saturation is pulled down, never boosted; accent barely
    // kisses the world. Lightness also steps scene to scene.
    const lift = [0, 0.07, -0.05][i % 3];
    const liftHex = (hex: string) => lift >= 0
      ? mixHex(hex, '#FFFFFF', lift) : mixHex(hex, '#101418', -lift);
    let bgPair: [string, string] = [
      liftHex(mixHex(rotateHue(rawBg[0], hueShift, 0.9), world.accent, 0.04 + tint * 0.06)),
      liftHex(mixHex(rotateHue(rawBg[1], hueShift, 0.9), world.soft, 0.04 + (1 - tint) * 0.06)),
    ];
    if (previousBgA && colorDistance(bgPair[0], previousBgA) < 30) {
      hueShift += 18;
      bgPair = [rotateHue(bgPair[0], 18, 0.85), rotateHue(bgPair[1], 18, 0.85)];
    }
    const angle = 120 + ((i * 53 + seed) % 90);
    const palette: Palette = { base: bgPair[0], gradient: `linear-gradient(${angle}deg, ${bgPair[0]} 0%, ${bgPair[1]} 100%)`, accent: world.accent, soft: world.soft };
    previousPalette = palette;
    const ownElements = scene.elements.filter(e => !e.label.startsWith('Repo variety') && !e.label.startsWith('Director '));
    { // every generated scene directed, incl. engine background-image scenes
      if (next.backgroundType !== 'gradient' || next.backgroundGradient !== palette.gradient) changed = true;
      next.backgroundType = 'gradient';
      next.backgroundColor = palette.base;
      next.backgroundGradient = palette.gradient;
      // Director composition OWNS the frame (owner 2026-12-24, v5
      // screenshot: engine art + director object overlapped, kicker
      // clipped behind a card, caption truncated). Conflicting
      // engine layers are suppressed, not stacked: one hero visual
      // in the subject zone, text in its column, kicker clear on
      // top, caption zone reserved. Locked/hidden layers untouched.
      const hits = subjectsForCaption(scene.caption);
      // Honest fallback: a line naming no subject inherits the
      // established world only when it continues that thought
      // (pronoun/connector/short line). A new abstract line gets
      // typography from its meaning, never a wrong/random object.
      // Existential "There's a…" introduces a NEW thing — it must
      // not inherit the previous scene's subject (corporations
      // line drew the previous Mars map / empty city frame).
      const continues = /^\s*(it|its|this|that|then|and|but|so|they|he|she|the same)\b/i.test(scene.caption)
        || scene.caption.split(/\s+/).length <= 6;
      // Abstract/concept line: honest typography + grade, never a
      // wrong inherited object (grief showed a boat).
      const conceptLine = !!brain.lines[i].concept; // metaphor/abstract: idea pictured, never literal/inherited object
      // Metaphor: picture the idea, never the literal thing.
      // Plain abstract word beside a concrete subject (market
      // celebration) keeps the concrete subject.
      // Reaction/continuation lines inherit the established craft
      // subject (known gap, blind cooper/bookbinder/farrier/weaver
      // probe): 'the children cheered', 'the librarian gasped',
      // 'the farmer filled it', 'a market woman filled it with
      // mangoes' are reactions TO the barrel/book/horseshoe/basket
      // already established — drawing generic people (or a farm)
      // loses the thing the line is about. A concrete subject
      // named in the line itself still wins; a pure abstract line
      // with no reaction/pronoun object still gets no object.
      const GENERIC_KINDS = ['people', 'home', 'chart', 'time'];
      const reactionLine = /\b(?:gasped|cheered|erupted|roared|applauded|wept|laughed|grinned|grinning|bounced|laughing|begged|smiled|fell silent|held (?:their|its|his|her) breath|found the \w+ they thought|found the lost \w+|carried (?:it|him|her|them) home|poured without a (?:drip|leak|spill)|rolled true|gathered speed|caught the (?:morning|light)|tried (?:it|them) on|settled into it|never gave an inch|spelled the \w+|ordered\b[^.]*\bon the spot|ordered the whole|tasted\b[^.]*\blaughed|nodded as|family ate|spun laughing|queued\b[^.]*\bfilling|waved as\b|burst into applause|paid\b[^.]*\basked\b[^.]*\bteach|bought every (?:drop|bottle|jar|piece)|came in just to sit by|children splashed|middled|grinned at the sound|waved and (?:shouted|cheered)|gathered to (?:hear|listen)|came out cheering|climbed in laughing|ordered [^.]*for the whole|taught them the names|crowded round[^.]*grinning|leaned[^.]*cheering|came running[^.]*laughing|team cheered|crew cheered|asked[^.]*to play[^.]*again|left a (?:jug|crate|basket|loaf)[^.]*at (?:his|her|their) door|gathered round the \w+,? laughing|set their watches by|to cheers from|share the (?:catch|harvest)|thanked (?:him|her|them)|whooped|crowded in, (?:laughing|smiling)|spilled from their doors cheering|shrieking with delight|shrieked with delight|clapped[^.]*called for[^.]*again|beamed and signed|crowded[^.]*admiring|grinned and ordered the whole|gasped,? then laughed|rode it until|(?:smiled|grinned|nodded|laughed)[^.]*\b(?:ordered|bought|asked for)\b|laughed[^.]*pressed[^.]*cheek|laughed[^.]*asked (?:him|her) to|came in[^.]*laughing|whooped[^.]*bought every|applause (?:rolled|rose|broke|swelled)|crowded close[^.]*asking|(?:heron|deer|fox|otter) (?:lifted|rose|stepped|watched))\b/i.test(scene.caption); // applause rolling, children crowding close asking, a heron lifting as they pass react to the established craft (blind bow/chocolate/canoe) // delight/beaming/admiration at the made thing reacts to the established craft (blind rocking horse/nib/corn dolly/hops/tapestry); a people-pair crowding in smiling and handling the work reacts to it too, not village/sea/people context (blind miso/batik/dhow/pandan/palm wine) // thanks with smiles / a whoop / neighbours spilling out cheering react to the established craft (blind letters/flies/pipes) // an encore asked for, a gift at the door, watches set by a shadow and a shared catch are reactions to the established subject (blind harp/vane/sundial/eel) // grinning dancers / leaning neighbours / running children / a cheering team are reactions to the established subject (blind concertina/pigeon/firefly/cave) // waving at a passing flock / gathering to hear a child / ordering for the winter are reactions to the established subject (blind crane/language/millstone) // grin/try-on/found-what-was-lost are reactions to the established craft too (blind saddler/milliner/locksmith/copper/broom/tin); tried-them-on clogs / spelled-the-name sign likewise (blind clog/sign)
      const personCue = hits.some(h => h.kind === 'people')
        || /^(?:farmer|woman|man|children|team|crowd|girl|boy|mother|father|worker|workers)$/i.test(hits[0]?.cue ?? '');
      const pronounObject = /\b\w+(?:ed|s) (?:it|them)\b|\b(?:spun|held|took|gave|kept|turned|lifted|opened|closed|shook|wound) it\b|\b\w+(?:ed|s) (?:against|on|into|over|under|with) (?:it|them)\b/i.test(scene.caption); // irregular verbs carry the pronoun too: 'she spun it once more' is the tube (blind kaleidoscope) // 'lambs pushed against it' — it is the hurdle panel (blind hurdle)
      // A generic product named with no material (the bowl, the
      // lantern) after a specific craft is that craft's product,
      // and a risk line naming no subject ('one loose binding
      // could scatter…', 'one sharp edge could slice…') is the
      // established thing at risk — both drew pottery/candle or
      // nothing and lost the craft (blind copper/broom/tin).
      const productLine = !!hits[0] && ['pottery', 'candle'].includes(hits[0].kind)
        && new RegExp(`\\bthe (?:\\w+ )?${hits[0].cue}\\b`, 'i').test(scene.caption);
      // Product inheritance was pottery/candle only (known gap):
      // a definite product noun (the pair/panel/sign/net/print/
      // name/board) named beside only generic/context hits is the
      // established craft's product, whatever the context kind.
      const productNoun = scene.caption.match(/\b(?:the|a|an|two|three|no two|every|each|\d+) (?:good |finished |mended |painted |first )?((?:pair|panel|sign|net|print|copy|name|board|sole|mesh|letters?|sheets?|blade|boat|bars?|gloves|flakes|core|batch|pattern|book|seat|drum|tube|mirror))\b/i)?.[1]?.toLowerCase();
      // The named noun IS this line's own subject ("the boat
      // crossed the river" after a candle scene): it is not the
      // established craft's product, so it must not inherit the
      // previous scene's object as primary art + hero (probe
      // 2026-12-24: boat line drew Candle). A product noun beside
      // only context hits still inherits as before.
      const ownSubjectNoun = !!hits[0] && !!productNoun
        && hits[0].cue.toLowerCase().replace(/s$/, '') === productNoun.replace(/s$/, '');
      const genericProductLine = (!hits[0] || ['food','home','winter','animal','mountain','people','city','village','forest','sea','rain','farm','cafe','technology','boat','chart','time','singer','school','sport','olivepress'].includes(hits[0].kind))
        && !!productNoun && !ownSubjectNoun
        && establishedSubject?.kind !== hits[0]?.kind;
      // A legacy/decline line is about the established craft's
      // history, not the boat/chair/field/phone it mentions:
      // outlast/outlives, empty chair, a lost relative's boat,
      // nobody uses them now, rot back into the field.
      const legacyLine = /\b(?:outlast|outlives|keeps\b[^.]*\balive long after|rot back|remembers every hand|chair (?:still )?stood empty|empty chair|belonged to (?:her|his|their) \w+,? lost|nobody (?:wears|uses|makes|orders) (?:them|it) now|rarely (?:rings|orders|comes)|faded until|closed (?:\w+ )?years ago|stood empty since|nobody\b[^.]*\bnow|last (?:\w+ )?(?:shop|workshop|mill|factory|bindery|store)\b[^.]*\bclosed|recipe book|stopped paying|stood (?:empty|roofless|rusting|rotting|idle)|lay untended|gathered dust|only one \w+ still|shut for years|mostly burned bought|now most \w+[^.]*were (?:steel|plastic|bought|imported)|lay closed|leaned forgotten|stayed quiet|now only [^.]*each year|stood empty most|only (?:two|three|four|five|few) \w+ still|stayed dark|rust ate|nobody climbed|shutters hung loose|stove stood cold|hired [^.]*instead|did the watching|told the hour|ran emptier|emptier (?:each|every) year|sits idle|stands empty|gathers dust|gather\w* dust|stays (?:shut|folded)|stands cold|pile shrinks|goes un\w+ (?:each|every) year|order book thins|(?:plastic|factory|printed|tractor|machine|synthetic|disposable)[^.]*\b(?:took|fills?|crowds?|replaced)|^\s*now\b[^.]*\bfills\b[^.]*\bfewer\b)\b|;\s*now\b/i.test(scene.caption) // then-vs-now decline is the established craft's history, not the factory/plastic/shops/machines that replaced it (blind wheel/eye/flies/letters) // replacement decline is the established craft's history, not the river/phone it mentions (blind harp/vane/sundial/eel)
        && (!hits[0] || ['food','home','winter','animal','mountain','people','city','village','forest','sea','rain','farm','cafe','technology','boat','chart','time','singer','school','sport','olivepress','train','bridge','space','solar','moon','factory','truck','music','wedding','market','quilt','jaggerymaker'].includes(hits[0].kind)); // printed blankets/white sugar beside kantha/panela are the substitute, not a quilt/jaggery picture (blind kantha/panela) // a bazaar of pen repair is where the decline happened, not a market picture (blind pen nib)
      const riskLine = (!hits[0] || ['cyclone','food','home','winter','animal','mountain','people','city','village','forest','sea','rain','stainedglass','bookbinder','gilder','moon','cafe','technology','boat','farm','singer','school','sport','olivepress','train','bridge','space','solar','money'].includes(hits[0].kind))
        && /\b(?:could|would|can) (?:scatter|slice|tear|split|ruin|break|crack|snap|unravel|leak|stain|shatter|thin|weaken|kill|fold|waste|shift|wobble|gouge|spring|spoil|lose|push|drain|burn|strand|sicken|poison|fade|flare|sag|distort|lurch|blot|feather|scorch|blind|maim|crush|drown|scald|destroy)\b|\b(?:could|would) \w+[^.]*\b(?:ruin|spoil|waste|lose|destroy|stop|end|fade|flare|sicken|slump|scorch|never dry)\b|\bwould spend (?:its|their|the) last\b|\bcould turn\b[^.]*\b(?:bitter|sour|rancid)\b|\bcould \w+ and (?:split|break|ruin|shatter|tear|collapse)\b|^\s*if\b[^.]*\b(?:would|could)\b[^.]*\b(?:fill|flood|sink|leave (?:\w+ )?behind|leave a gap|no one could|no \w+ (?:anywhere )?could|sing sharp|scatter\w*|never find|in vain|no \w+ would answer|close for days)\b|^\s*if\b[^.]*\bnot found before\b|^\s*one\b[^.]*\band\b[^.]*\b(?:snaps?|cracks?|creeps?|ruins?|breaks?|splits?|judders?|bursts?|hangs? useless)\b|^\s*if\b[^.]*\b(?:frays?|ruined|wounded|snaps?)\b|^\s*\w+ too (?:deep|hot|thin)\b[^.]*\b(?:wounded|scarred|ruined)\b|^\s*too (?:much|many|little)\b[^.]*\b(?:eats? through|destroys?)\b|\b(?:mould|mold|rot)\b[^.]*\bcreeps? through\b/i.test(scene.caption); // conditional scattering / signal in vain / way out closing / not found in time is the established subject at risk (blind pigeon/firefly/cave/rescue) // conditional flooding / left behind / unfillable gap is the established subject at risk (blind coracle/crane/aurora/language); risk naming only context (forest/village/stained glass/gilding) is the established craft at risk, not that context
      // A maker's closing words are about the established craft,
      // not the field/bride/wood the saying pictures: 'a field of
      // flowers weighs almost nothing, she said' keeps saffron art,
      // 'a moth can dress a bride' keeps silk, not a wedding
      // (blind maple/saffron/charcoal/silk probe). A concept close
      // (patience defined) still gets honest typography, no object.
      const saidCloseLine = !conceptLine // a maker's words mid-story ('the boss must sing lower…, he said') are about the established craft too, not only at the close (blind gong)
        && /,\s*(?:she|he|they|[A-Z][a-z]{2,}) (?:said|says)\b/i.test(scene.caption) // a named maker's closing words inherit too: 'A tree, Dev said…' keeps bat art, not a forest (blind bat/lavender)
        && (!hits[0] || ['food','home','winter','animal','mountain','people','city','village','forest','sea','rain','farm','cafe','technology','boat','chart','time','singer','school','sport','wedding','forge','train','bridge','space','solar','moon','transport','warning'].includes(hits[0].kind)); // 'should disappear' in a maker's saying is praise, not a warning picture (blind pen nib)
      // An aphorism close naming no subject at all ('watching
      // the trick work was joy enough') is still about the
      // established craft; typography alone loses the thing the
      // story made (blind decoy). A concept close still gets
      // honest typography, never the inherited object.
      const aphorismCloseLine = brain.lines[i].role === 'close' && !conceptLine && !hits[0];
      const inheritEstablished = !!establishedSubject
        && !GENERIC_KINDS.includes(establishedSubject.kind)
        && establishedSubject.kind !== hits[0]?.kind
        && (aphorismCloseLine || saidCloseLine || productLine || genericProductLine || legacyLine || riskLine || (reactionLine && (!hits[0] || GENERIC_KINDS.includes(hits[0].kind)
              || /^(?:farmer|woman|man|children|team|crowd|girl|boy|bride|groom|horseman|family|crew)$/i.test(hits[0].cue)
              || ['food','home','winter','animal','mountain','forge','farm','perfume','bridge','boat','sea','rain','village','forest','school','space','solar','train','moon','singer','fletcher','mushroom','quill','kenteweaver','flaxlinen'].includes(hits[0].kind))) // a neighbouring weaving craft named only by shared draping/weave vocabulary in a reaction line is context; the established weaver's cloth is what brides/neighbours handle (blind songket/raffia) // archers reacting to a bowyer's bow are not a fletcher picture (blind bowyer) // a choir asking for the hymn again reacts to the harp, not a singer picture (blind harp) // setting named in a reaction line (a bridge drifted under, snow cheered in) is not the subject (blind coracle/aurora); context named in a reaction line (a perfumer buying every drop is reacting to the lavender still, blind lavender) (cook/window/snow, a smith's forge, a cook's harvest) is not what the reaction is about
          || (pronounObject && (personCue || !hits[0] || GENERIC_KINDS.includes(hits[0].kind) || reactionLine))); // 'carried it home' — it is the basket, home is only where it goes
      const rawModelLine = options.modelPlan?.lines.find(l => l.i === i) ?? null;
      // Owner verdict live a9351b8 "nothing is good yet" — root
      // cause: a lazy Qwen plan is DEMOTED by validation to
      // typography grammar (subject emptied, layers zeroed), and
      // the bridge then trusted that grammar absolutely: no
      // caption subject, no topic composition, no companions —
      // bare headline on a poster every scene, WORSE than no
      // Qwen at all (brain alone composes three objects). A
      // grammar only suppresses composition when the line earns
      // it: data needs its value spoken, list needs its items
      // spoken, map needs a place, typography/concept need a
      // line with nothing drawable and no topic to compose.
      // Unearned grammar falls back to a subject scene and the
      // brain/topic composition below carries it.
      const captionWordSet = new Set(scene.caption.toLowerCase()
        .split(/[^a-z0-9]+/).filter(Boolean));
      // Figure equivalence: a data value "40" is spoken when the
      // line says "Forty taka" — without it earned data grammar
      // was demoted and drawn art replaced the data art.
      const figureWords: Record<string, string[]> = {
        '0': ['zero'], '1': ['one'], '2': ['two'], '3': ['three'],
        '4': ['four'], '5': ['five'], '6': ['six'], '7': ['seven'],
        '8': ['eight'], '9': ['nine'], '10': ['ten'], '11': ['eleven'],
        '12': ['twelve'], '13': ['thirteen'], '14': ['fourteen'],
        '15': ['fifteen'], '16': ['sixteen'], '17': ['seventeen'],
        '18': ['eighteen'], '19': ['nineteen'], '20': ['twenty'],
        '30': ['thirty'], '40': ['forty'], '50': ['fifty'],
        '60': ['sixty'], '70': ['seventy'], '80': ['eighty'],
        '90': ['ninety'], '100': ['hundred'], '1000': ['thousand'],
      };
      const spokenToken = (t: string) => captionWordSet.has(t)
        || captionWordSet.has(t.replace(/s$/, ''))
        || captionWordSet.has(`${t}s`)
        || (figureWords[t] ?? []).some(w => captionWordSet.has(w))
        || Object.entries(figureWords).some(([d, ws]) =>
          ws.includes(t) && captionWordSet.has(d));
      const spokenWord = (w: string | null | undefined) => !!w
        && w.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
          .every(spokenToken);
      const topicish = /\b(?:clean|green|sustainable|corporations?|companies|product|advertisement|advertising|mountains?|guardian|fond of)\b/i
        .test(scene.caption);
      const drawableLine = hits.length > 0 || topicish;
      const grammarEarned = !rawModelLine
        || rawModelLine.grammar === 'subject'
        || rawModelLine.grammar === 'comparison'
        || (rawModelLine.grammar === 'data' && spokenWord(rawModelLine.value))
        || (rawModelLine.grammar === 'list'
          && rawModelLine.items.filter(it => spokenWord(it)).length >= 2)
        || (rawModelLine.grammar === 'map'
          && /\b(?:map|journey|travel\w*|country|world|coast|river|village|city|town|island|district|region)\b/i
            .test(scene.caption))
        || (rawModelLine.grammar === 'concept'
          && !!brain.lines[i].concept
          && (!drawableLine
            // Brain and model agree the line IS the concept
            // (Patience carried the family): generic people
            // hits do not demote earned concept art.
            || [rawModelLine.subject, rawModelLine.hero].some(w =>
              !!w && brain.lines[i].concept!.name.toLowerCase()
                .includes(w.toLowerCase()))))
        || (rawModelLine.grammar === 'typography' && !drawableLine);
      // A subject the model repeats across the video on lines
      // that never name it is the lazy-model freeze she saw as
      // "one illustration repeating every scene" — drop it and
      // let this line's own subject/topic compose instead.
      const repeatedSubject = !!rawModelLine?.subject
        && !spokenWord(rawModelLine.subject)
        && (options.modelPlan?.lines.filter(l =>
          l.subject.toLowerCase() === rawModelLine.subject.toLowerCase()).length ?? 0) >= 3;
      const modelLine = rawModelLine && (!grammarEarned || repeatedSubject)
        ? { ...rawModelLine, grammar: 'subject' as const,
            subject: repeatedSubject ? '' : rawModelLine.subject }
        : rawModelLine;
      // Model grammar composes the scene: typography/concept/
      // comparison/data/list/map are not literal-subject scenes,
      // so no brain subject is stacked under them.
      const modelGrammarScene = !!modelLine && modelLine.grammar !== 'subject';
      // The model's SUBJECT alone is the library lookup; the
      // visual is an illustration brief, not search text —
      // subject+visual let setting words outvote the named
      // thing (axolotl in a library tank drew the library, a
      // tide mill beside a channel drew a mountain). A generic
      // kind (dog -> 'animal' cat art) is not the named thing
      // either: drawn VectorForge art carries those lines
      // (illustration is attempted for every generic/unknown
      // subject); without art a generic subject-alone hit is
      // the fallback (brass key -> home art draws a key), except
      // generic 'animal' for a named species (dog must not get
      // the cat). Never the brain's caption setting stacked
      // under the model's subject (axolotl drew the library).
      const modelSubjectRaw = modelLine && !modelGrammarScene
        ? subjectsForCaption(modelLine.subject)[0] ?? null : null;
      const modelSubject = modelSubjectRaw &&
        (!GENERIC_SUBJECT_KINDS.has(modelSubjectRaw.kind) ||
         modelSubjectRaw.kind !== 'animal' ||
         /^(cat|kitten|animal)$/i.test(modelSubjectRaw.cue))
        ? modelSubjectRaw : null;
      const modelHit = modelSubject ? { ...modelSubject, cue: modelLine!.cueWord || modelLine!.subject, cueIndex: 0 } : null;
      const brainHit = inheritEstablished ? establishedSubject
        : metaphorIn(scene.caption) && hits[0]?.kind !== 'candle' && brain.lines[i].concept ? null // a performed battle scene is not Conflict: the brain's honest concept decides, not the raw metaphor word (blind shadow puppet)
        : conceptLine && (!hits[0] || ['home','food','animal'].includes(hits[0].kind)) ? null
        : hits[0] ?? (continues && !conceptLine ? establishedSubject : null);
      // A model line with no drawable subject (emptied by
      // validation, beyond-library with no art drawn, repeated
      // freeze dropped above) must not erase the line's own
      // subject: brain hit carries, topic fill composes.
      let captionHit = modelGrammarScene ? null
        : modelLine ? modelHit ?? brainHit : brainHit;
      // Generic people/home/chart/time never overwrite the
      // established concrete subject a reaction is reacting to.
      if (hits[0] && !inheritEstablished && !GENERIC_KINDS.includes(hits[0].kind))
        establishedSubject = hits[0];
      // Context the line names beside the primary (forest around
      // the workshop, rain over the harbour) is the composed
      // setting Alisha asked for, not a second subject to
      // suppress; hasRelation/relationIsReal below still require
      // the line to truly put them together.
      let secondaryHit = inheritEstablished
        // Context named in the reaction line (cook/window/snow)
        // is not drawn beside the inherited craft art either.
        ? (hits.find(h => h.kind !== establishedSubject!.kind && !GENERIC_KINDS.includes(h.kind)
            && !['food','home','winter','animal','mountain','people','city','village','forest','sea','rain','farm','cafe','technology','gilder','moon','school','singer','sport','olivepress'].includes(h.kind)) ?? null)
        : hits[1] ?? null;
      const occurrence = captionHit ? (subjectSeen.get(captionHit.kind) ?? 0) : 0;
      if (captionHit) subjectSeen.set(captionHit.kind, occurrence + 1);
      const emotion = modelLine?.emotion ?? wholeMeanings[i].emotion;
      const emo = modelLine?.accent ? { ...EMOTION_DIRECTION[emotion], accent: modelLine.accent } : EMOTION_DIRECTION[emotion];
      const light = (() => { const l = environmentLight(scene.caption);
        const underwater = captionHit && ['everest','depth','redlight','diver','glowfish','titanic','submarine','snailfish','trench','pressure','sea'].includes(captionHit.kind);
        return l === 'surface' && (underwater || emotion === 'fear' || emotion === 'sad') ? 'dim' as const : l; })();
      const rawTypo = typographyPlan(scene.caption, captionHit?.label ?? null);
      const typo = { eyebrow: brainEyebrow(brain.lines[i], rawTypo.eyebrow),
                     hero: brainHero(brain.lines[i], rawTypo.hero) };
      // A continuing/answering line keeps the named thing in frame:
      // "But it is not moving" still heroes the Moon, never "Space".
      // Hero is never a stopword ("There" heroed the corporations
      // line in played preview): fall back to the first content word.
      if (STOP.has(typo.hero.toLowerCase().replace(/[^a-z]/g, '')))
        typo.hero = keyPhrase(scene.caption).split(' ')[0] || typo.hero;
      if (/^(space|object|visual|scene|thing)$/i.test(typo.hero) && brain.lines[i].resolvedTopic)
        typo.hero = brain.lines[i].resolvedTopic!.replace(/^Mount\s+/i, '');
      if (brain.lines[i].comparison) typo.eyebrow = 'THE COMPARISON';
      if (captionHit?.kind === 'candle') typo.hero = 'Candle'; // the named flame, not generic Hope
      // Model plan directs type when present (validated: hero is
      // 1-3 needed words, never the whole caption).
      if (modelLine?.hero) typo.hero = modelLine.hero;
      if (modelLine?.eyebrow) typo.eyebrow = modelLine.eyebrow;
      // Final meaningful-type gate (owner verdict: random lifted
      // words, unnecessary, not matching): whatever brain or
      // model proposed, the hero must be a needed word grounded
      // in this line and the eyebrow must name this line's own
      // context — never "There's" / WHERE IT STARTS.
      typo.hero = meaningfulHero(scene.caption, typo.hero, captionHit?.label ?? modelLine?.subject ?? null);
      typo.eyebrow = meaningfulEyebrow(scene.caption, typo.eyebrow, typo.hero, captionHit?.label ?? modelLine?.subject ?? null);
      // Emotion tints, it does not repaint: 45% dark tint washed
      // every world to grey. A light touch keeps world colour.
      // Topic ground first (owner verdict live 9638a16: faded
      // white, random, unrelated). The world pair only tints
      // the topic family; a pale Qwen bg never overrides it —
      // a deep model bg may kiss it, nothing more.
      const topicPair = topicBackground(scene.caption, captionHit?.kind ?? null,
        brain.lines[i].concept?.name ?? null);
      let bgA = mixHex(topicPair[0], bgPair[0], 0.1), bgB = mixHex(topicPair[1], bgPair[1], 0.1);
      if (modelLine?.bg && luminance(modelLine.bg) < 0.35) {
        bgA = mixHex(bgA, modelLine.bg, 0.3);
        bgB = mixHex(bgB, modelLine.bg, 0.22);
      }
      bgA = mixHex(bgA, emo.tint, 0.05); bgB = mixHex(bgB, emo.tint, 0.04);
      // Final colour, after emotion tint, must still differ from
      // the previous scene — near-black world variants barely
      // move under hue rotation alone, so pull toward the accent.
      if (previousBgA && colorDistance(bgA, previousBgA) < 30) {
        bgA = mixHex(rotateHue(bgA, 20, 0.85), world.accent, 0.12);
        bgB = mixHex(rotateHue(bgB, 20, 0.85), world.soft, 0.1);
      }
      // Final-scene mood: a calm/joyful/wonder close must not render
      // dark or fearful — warm the world toward amber dawn. By the
      // line's existing emotion only: a sad/fear/urgent final is
      // never warmed just for being last (visible4: lighthouse
      // final stayed brown-grey under its sea art).
      const felt = modelLine?.emotion ?? brain.lines[i].feltEmotion;
      // A closing QUESTION is not a golden close: "Clean
      // where?" warmed to tan unrelated to the line (played
      // proof 2026-12-24) — the question keeps its topic ground.
      let warmClose = i === scenes.length - 1 && i > 0
        && !/\?/.test(scene.caption)
        && (felt === 'calm' || felt === 'joy' || felt === 'wonder'); // visible8: felt mood, not the near-always-calm line emotion
      if (warmClose) {
        const darkWorld = luminance(bgA) < 0.2;
        // Visible11: a CALM close warmed at joy strength turned the
        // bakery winter-oven final mauve-tan/peach (amber over a
        // lavender-grey base, exempt from the pink guard below).
        // Calm only kisses warm; joy/wonder keep the golden close.
        // If even that lands mauve (red-dominant, blue near green),
        // warming is withdrawn and the final rests in designed
        // muted slate instead — never a mauve slab.
        const k = felt === 'calm' ? (darkWorld ? 0.3 : 0.13) : (darkWorld ? 0.44 : 0.3);
        const kB = felt === 'calm' ? (darkWorld ? 0.4 : 0.2) : (darkWorld ? 0.58 : 0.45);
        const warmedA = mixHex(bgA, '#A66A33', k), warmedB = mixHex(bgB, '#FFD9A0', kB);
        const [wr, wg, wb] = [1, 3, 5].map(n => parseInt(warmedA.slice(n, n + 2), 16));
        if (!darkWorld && wr - wb >= 6 && wb >= wg - 12) {
          warmClose = false;
          bgA = mixHex(bgA, '#7E93A8', 0.52); bgB = mixHex(bgB, '#93A7B8', 0.44);
        } else { bgA = warmedA; bgB = warmedB; }
      }
      // Visible9: a dark joy/payoff scene sat in the same brown-olive
      // as the golden close after it — neighbours read identical.
      // Dusk-teal celebration vs golden close: designed difference,
      // no neon/signal slab.
      else if (felt === 'joy' && luminance(bgA) < 0.2) { bgA = mixHex(bgA, '#2F5D6B', 0.42); bgB = mixHex(bgB, '#2F5D6B', 0.34); } // visible9 iter2: 0.24 still read brown-olive
      // Rest the final pair: desaturated, gentle gradient fall,
      // warm paper / soft ink — beautiful, never harsh on the eye.
      [bgA, bgB] = calmBackground(bgA, bgB);
      // Visible8: fear/sad on a PALE world landed sage-grey — the
      // quietest, greyest frame of the story (potter kiln-risk),
      // mood read as washed-out rather than afraid. Pull the pale
      // world toward the emotion's own blue accent so the scene
      // keeps a designed cool colour; dark worlds stay dark.
      if ((felt === 'fear' || felt === 'sad') && luminance(bgA) > 0.2) {
        const cool = EMOTION_DIRECTION[felt].accent;
        // Visible11: 0.38 left potter kiln-risk 9:16 lavender-grey
        // (#c7c5cc, red second) — the backdrop egg read mauve.
        bgA = mixHex(bgA, cool, 0.55);
        bgB = mixHex(bgB, cool, 0.46);
      }
      // Visible8: typography-only scene (no subject/concept art)
      // sat on a beige slab; give the poster type a designed
      // world-accent ground so the frame reads composed.
      if (!captionHit && !brain.lines[i].concept && luminance(bgA) > 0.2) {
        bgA = mixHex(bgA, world.accent, 0.3); // visible9: deeper designed ground, not beige slab
        bgB = mixHex(bgB, world.soft, 0.24);
      }
      // Calm must not mean samey grey: if resting converged this
      // scene onto the previous colour, drift hue/lightness
      // apart until the change is actually visible (distance
      // >= 34), alternating direction so scenes do not march
      // one way around the wheel into harsh colour.
      for (let k = 0; previousBgA && colorDistance(bgA, previousBgA) < 34 && k < 4; k++) {
        const dir = i % 2 ? 1 : -1;
        // Visible8 iter2: hue-rotating a fear/sad blue turned the
        // decline lavender-pink; mood colour holds, lightness moves.
        const rot = (felt === 'fear' || felt === 'sad') ? 0 : dir * 20;
        // Pale worlds have tiny chroma: hue rotation alone moves
        // RGB almost nothing, so saturation and lightness must
        // step too — still far below harsh (sat < 0.35 here).
        // Visible8: 1.7x saturation boost turned a rested warm
        // close signal-pink (bakery final); lightness carries
        // the neighbour difference, saturation barely steps.
        bgA = mixHex(rotateHue(bgA, rot, 1.05), dir > 0 ? '#FFFFFF' : '#101418', 0.14);
        bgB = mixHex(rotateHue(bgB, rot, 1.05), dir > 0 ? '#FFFFFF' : '#101418', 0.14);
      }
      // Visible9: pale pink/mauve slab (bakery decline + patience
      // concept, potter payoff) — red-dominant with blue at/above
      // green reads as washed pink, not designed colour. Rest it
      // toward sage paper AFTER neighbour separation (iter1: the
      // separation hue-rotation brought the mauve straight back);
      // warm tan (green well above blue) and the warm close keep
      // their warmth. Joy pink rests to warm cream, still warm.
      if (luminance(bgA) > 0.2) {
        const [pr, pg, pb] = [1, 3, 5].map(k => parseInt(bgA.slice(k, k + 2), 16));
        // visible10 iter2: pale mauve (r-b 8-11) slipped the 12 threshold and hills amplified it
        // Visible11 iter2: warm close is no longer exempt — neighbour
        // hue-rotation after the warm gate rotated the bakery final
        // back to mauve-pink (#c4aba8) and the exemption kept it.
        // A mauve final withdraws warming (grade included) and
        // rests in muted slate; non-final mauve rests sage as before.
        if (pr - pb >= 8 && pb >= pg - 10) {
          if (warmClose) { warmClose = false; bgA = mixHex(bgA, '#7E93A8', 0.62); bgB = mixHex(bgB, '#93A7B8', 0.55); }
          else { bgA = mixHex(bgA, '#D9DEC6', 0.58); bgB = mixHex(bgB, '#D9DEC6', 0.52); }
        }
        // Visible11: lavender-grey (blue top, red second, green
        // last) slipped that guard and read mauve in the backdrop
        // egg; rest it toward designed blue-grey, not sage.
        else if (!warmClose && pb >= pg && pr >= pg) { bgA = mixHex(bgA, '#A9BCCB', 0.55); bgB = mixHex(bgB, '#A9BCCB', 0.48); }
      }
      // Visible10: pale mint worlds (bakery dough/payoff, potter
      // kneading) rendered near-white green — subject and hills
      // floated on wash, the weakest frames in the story. Deepen
      // a very pale green-dominant world toward muted sage so the
      // frame has designed depth; still pale, never neon, deep
      // ink type keeps its contrast, neighbours stay apart
      // (cream/tan/blue worlds are not green-dominant pale).
      if (!warmClose && luminance(bgA) > 0.55) {
        const [mr, mg, mb] = [1, 3, 5].map(k => parseInt(bgA.slice(k, k + 2), 16));
        if (mg >= mr && mg >= mb) { bgA = mixHex(bgA, '#8FAE8B', 0.34); bgB = mixHex(bgB, '#7E9C7E', 0.3); }
      }
      // The mauve/mint rests above run after neighbour
      // separation and can converge this scene back onto the
      // previous colour (probe 2026-12-24: distance 12 at
      // "become particularly fond of"). Lightness-only steps
      // re-separate without undoing the rest's hue.
      for (let k = 0; previousBgA && colorDistance(bgA, previousBgA) < 34 && k < 4; k++) {
        const dir = i % 2 ? 1 : -1;
        bgA = mixHex(bgA, dir > 0 ? '#FFFFFF' : '#101418', 0.14);
        bgB = mixHex(bgB, dir > 0 ? '#FFFFFF' : '#101418', 0.14);
      }
      // Depth floor (owner verdict live 9638a16: faded
      // whiteish full-white background). Whatever the rests
      // above did, the ground never washes back to paper:
      // pull toward the topic family until it is a designed
      // colour again, then re-separate from the neighbour by
      // lightness only.
      for (let k = 0; luminance(bgA) > 0.11 && k < 5; k++) {
        bgA = mixHex(bgA, topicPair[0], 0.35);
        bgB = mixHex(bgB, topicPair[1], 0.35);
      }
      // Saturation floor: calm rests + neighbour whitening
      // turned the topic colour into grey wash (#727e90) —
      // designed colour, not faded grey. Pull back toward
      // the topic family until the hue actually reads.
      const saturationOf = (hex: string) => {
        const [r, g, b] = [1, 3, 5].map(n => parseInt(hex.slice(n, n + 2), 16));
        return (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, Math.max(r, g, b));
      };
      for (let k = 0; saturationOf(bgA) < 0.24 && k < 4; k++) {
        bgA = mixHex(bgA, topicPair[0], 0.4);
        bgB = mixHex(bgB, topicPair[1], 0.4);
      }
      for (let k = 0; previousBgA && colorDistance(bgA, previousBgA) < 34 && k < 4; k++) {
        // Separate by darkening a mid ground, never by
        // whitening it back into the faded wash she rejected.
        const dir = luminance(bgA) > 0.08 ? -1 : i % 2 ? 1 : -1;
        const nextA = mixHex(bgA, dir > 0 ? '#FFFFFF' : '#101418', 0.14);
        if (luminance(nextA) > 0.2) break;
        bgA = nextA;
        bgB = mixHex(bgB, dir > 0 ? '#FFFFFF' : '#101418', 0.14);
      }
      // Visible12: the depth/saturation floors above pull every
      // ground back toward its topic family AFTER the warm close,
      // so a calm lighthouse final rested teal-slate (#2b4c56)
      // and a joyful potter final grey-blue — the golden close
      // was undone before it reached the frame. Re-warm a warm
      // close last, at the floors' own dark depth: calm reads
      // golden-warm (r>g>b, green well above blue, so never
      // mauve) without joy strength; joy keeps its tan. A sad
      // final never enters here and stays slate.
      if (warmClose) {
        const k = felt === 'calm' ? 0.58 : 0.55; // visible12 iter2: 0.45 rested olive-khaki (#696142), not golden
        bgA = mixHex(bgA, '#B57A2A', k);
        bgB = mixHex(bgB, '#C08A34', k * 0.85);
      } else if (i === scenes.length - 1 && i > 0 && felt === 'sad') {
        // Visible12 iter2: a sad final rests in muted slate at
        // the floors' depth whatever the topic palette does —
        // bakery winter-oven final drifted warm brown (#44392a)
        // under palette changes, reading warmed when it must not.
        bgA = mixHex(bgA, '#46586B', 0.62);
        bgB = mixHex(bgB, '#3E4F61', 0.55);
      } else if (luminance(bgA) <= 0.2) {
        // Visible12: dark mauve (bakery burnt-batch #583c43)
        // slipped the pale-only mauve guard once the depth floor
        // darkened every ground. Same signature (red-dominant,
        // blue near green — warm browns keep green well above
        // blue and are untouched), rested to designed slate.
        const [pr, pg, pb] = [1, 3, 5].map(k => parseInt(bgA.slice(k, k + 2), 16));
        if (pr - pb >= 8 && pb >= pg - 10) {
          bgA = mixHex(bgA, '#46586B', 0.6);
          bgB = mixHex(bgB, '#3E4F61', 0.55);
        }
      }
      for (let k = 0; previousBgA && colorDistance(bgA, previousBgA) < 34 && k < 4; k++) {
        bgA = mixHex(bgA, '#101418', 0.14);
        bgB = mixHex(bgB, '#101418', 0.14);
      }
      previousBgA = bgA;
      next.backgroundGradient = `linear-gradient(${angle}deg, ${bgA} 0%, ${bgB} 100%)`;
      next.backgroundColor = bgA;
      const mode = brain.lines[i].concept && !captionHit && i > 0 ? 'side' as const
        : typoModeFor(scene.caption, typo.hero, light, i); // concept art right, type left — never stacked
      const grammar = grammarFor(mode, i, i === scenes.length - 1, previousGrammar,
        !!captionHit && captionHit.kind === previousKind, recentGrammars);
      previousGrammar = grammar;
      recentGrammars.push(grammar);
      previousKind = captionHit?.kind ?? previousKind;
      const zones = layoutFor(aspect, brain.lines[i].concept && !captionHit ? false : i % 2 === 1, mode, grammar);
      // Model typography grammar IS the scene: type takes the
      // central band at full width (bigger hero), not the side
      // column a subject scene leaves for it — otherwise the
      // model's grammar decision changed nothing but removing
      // the subject, leaving a sparse corner of type.
      if (modelLine?.grammar === 'typography' && !song) {
        zones.kicker = { x: 14, y: 32, width: 72, height: 5.5 };
        zones.text = { x: 14, y: 40, width: 72, height: 26 };
      }
      // Visible8: a line with no subject art and no concept art
      // (bakery burnt-batch) left type in a side column over a
      // dead empty slab, worst in 9:16. Layout only: the words
      // take the central band like a typography scene.
      if (!captionHit && !options.modelArt?.[i] && !brain.lines[i].concept && !song) {
        // Visible10: type sits inside the designed arch/horizon
        // ground added below, upper-middle of the frame — the
        // poster fills top to caption instead of words floating
        // in a dead slab (bakery burnt-batch, both aspects).
        // Visible15: type sat left of the centred arch (bakery 3,
        // both aspects) over abstract dead hills. Centre the
        // words IN the arch: zone width hugs the estimated hero
        // word (font fit below still clears it), x centres it on
        // the arch axis, and the block drops a step toward the
        // horizon so arch/type/ground read as one poster.
        const heroCap = typo.hero.length > 12 ? 76 : typo.hero.length > 8 ? 88 : typo.hero.length > 5 ? 104 : 128;
        const heroEstW = Math.min(82, Math.max(30,
          heroCap * 0.66 * Math.max(...typo.hero.split(/\s+/).map(w => w.length))
            / (aspect === '16:9' ? 1040 : aspect === '9:16' ? 680 : 760) * 100 * 1.06));
        zones.kicker = { x: 14, y: aspect === '9:16' ? 23 : 21, width: 10, height: 5.5 }; // width hugs words via eyebrowZoneWidth below, then centres
        zones.text = { x: (100 - heroEstW) / 2, y: aspect === '9:16' ? 31 : 29, width: heroEstW, height: 26 };
      }
      // Eyebrow never clipped: widen its zone to fit the words.
      zones.kicker.width = eyebrowZoneWidth(typo.eyebrow, zones.kicker.width, aspect);
      zones.kicker.x = Math.max(9, Math.min(zones.kicker.x, 91 - zones.kicker.width));
      // Visible15: no-subject poster eyebrow centres on the arch
      // axis with the hero (above), one line, inside margins.
      if (!captionHit && !options.modelArt?.[i] && !brain.lines[i].concept && !song)
        zones.kicker.x = Math.max(9, Math.min((100 - zones.kicker.width) / 2, 91 - zones.kicker.width));
      // Motion engines, called by PulseCut per scene meaning
      // (owner 2026-12-24: all motion together, each engine only
      // for its job, as needed — never forced, never panel-only).
      let hasRelation = !!(secondaryHit && captionHit && 'cueIndex' in captionHit && RELATION_SECONDARY.has(secondaryHit.kind)
        && relationIsReal(scene.caption, captionHit, secondaryHit)
        && !(light === 'dark' && SUN_KINDS.has(secondaryHit.kind)));
      // Third composed element (owner 2026-12-24: not one object
      // per scene): a third distinct thing the line names, truly
      // joined to the primary, in a scene long enough for it to
      // land on its spoken word and be read. Capped at three
      // elements total — composition, not clutter.
      let tertiaryHit = hasRelation && captionHit && secondaryHit && scene.duration >= 2.2
        ? hits.find(h => h.kind !== captionHit!.kind && h.kind !== secondaryHit!.kind
            && RELATION_SECONDARY.has(h.kind)
            && relationIsReal(scene.caption, captionHit!, h)
            && !(light === 'dark' && SUN_KINDS.has(h.kind))) ?? null
        : null;
      // Concept composition (owner verdict 2026-12-24: why only
      // ONE object/illustration in a complete scene?): a short
      // abstract claim line names no second concrete thing, so
      // relation/tertiary above never fire and the scene is one
      // lone object or bare type. When the line itself names a
      // clean/green concept, its canonical companions compose
      // the scene — clean energy is solar with climate and
      // forest, clean transportation is bus and bicycle. Only
      // for the named concept, never decoration on other lines;
      // abstract/metaphor lines stay honest typography.
      if (captionHit && 'cueIndex' in captionHit && (!hasRelation || !tertiaryHit)) {
        const companions: [RegExp, string, string, string, string][] = [
          [/\b(?:clean|green|renewable|sustainable)\s+(?:energy|power|fuel)\b/i, 'climate', 'Climate', 'forest', 'Forest'],
          [/\b(?:clean|green|sustainable)\s+technology\b/i, 'solar', 'Energy', 'climate', 'Climate'],
          [/\b(?:clean|green|sustainable)\s+(?:transportation|transport|transit|mobility)\b/i, 'bus', 'Bus', 'bicycle', 'Bicycle'],
          [/\b(?:clean|green|sustainable)\s+future\b/i, 'forest', 'Forest', 'solar', 'Energy'],
        ];
        const hit = companions.find(([re]) => re.test(scene.caption));
        if (hit && captionHit && light !== 'dark') {
          const mk = (kind: string, label: string) => ({ kind: kind as never, label,
            cue: captionHit!.cue, cueIndex: captionHit!.cueIndex });
          if (!hasRelation && hit[1] !== captionHit.kind) {
            secondaryHit = mk(hit[1], hit[2]); hasRelation = true;
          }
          if (!tertiaryHit && scene.duration >= 2.2 && hit[3] !== captionHit.kind
            && secondaryHit && hit[3] !== secondaryHit.kind)
            tertiaryHit = mk(hit[3], hit[4]);
        }
      }
      // Model-planned layers (owner verdict: many separate
      // object layers, word-level relation): the Qwen plan's
      // extra objects compose the scene as their own elements,
      // each landing on its planned spoken cue word — not one
      // object plus typography. Validated grounded in the line
      // already; here each maps to drawable art, distinct from
      // the primary and each other.
      // Beyond-library primary (owner verdict live 9638a16:
      // Qwen illustrating 0/4, then ONE illustration repeating):
      // the drawn subject has no library captionHit, so requiring
      // captionHit here dropped every planned companion layer and
      // left the drawn object alone. Planned layers compose
      // whenever a primary object will actually be on screen —
      // library subject or model-drawn art alike.
      const hasPrimaryArt = !!captionHit || !!options.modelArt?.[i];
      let modelExtraHits: typeof hits = [];
      if (modelLine?.layers?.length && hasPrimaryArt && !modelGrammarScene) {
        // Drawn art IS the primary: captionHit may be a planned
        // companion (lighthouse) the brain picked first, and
        // filtering it as "the primary" dropped that layer.
        const primaryKind = options.modelArt?.[i]
          ? modelSubjectRaw?.kind
          : captionHit?.kind ?? modelSubjectRaw?.kind;
        const primaryName = (modelLine.subject || '').toLowerCase();
        const planned = modelLine.layers
          .map(layer => ({ layer, hit: subjectsForCaption(layer.object)[0] ?? null }))
          .filter(x => x.hit && x.hit.kind !== primaryKind
            && x.layer.object.toLowerCase() !== primaryName
            && !GENERIC_SUBJECT_KINDS.has(x.hit.kind)
            && !(light === 'dark' && SUN_KINDS.has(x.hit.kind)));
        const seenKinds = new Set<string>();
        const extra = planned.filter(x => !seenKinds.has(x.hit!.kind) && seenKinds.add(x.hit!.kind))
          .map(x => ({ ...x.hit!, cue: x.layer.cueWord,
            cueIndex: Math.max(0, scene.caption.toLowerCase()
              .indexOf(x.layer.cueWord.toLowerCase())) }));
        if (extra[0]) {
          secondaryHit = extra[0];
          hasRelation = true;
        }
        if (extra[1] && scene.duration >= 2.2)
          tertiaryHit = extra[1];
        // Plan layers past the composed three are not dropped:
        // a five-layer plan used to render three objects, the
        // 4th/5th named things silently missing from the scene.
        modelExtraHits = extra.slice(tertiaryHit ? 2 : 1);
      }
      // Topic composition fill (owner verdict live 9638a16:
      // only ONE illustration in the entire video, repeating
      // every scene; several scenes had no object at all).
      // Lines about a claim/product/advertisement/mountain/
      // corporation name no library subject, so they inherited
      // the previous object or sat as bare type on pale paper.
      // The line's own topic composes the scene from its real
      // constituents — the green claim beside the factory and
      // the forest it claims to guard, the advertisement
      // painted green over city and trees, mountains with
      // forest and river. Only fills what is missing; a line
      // already composed by caption/model layers is untouched,
      // and metaphor/abstract lines with no topic here stay
      // honest typography.
      if (!song && !modelGrammarScene && light !== 'dark'
          && (!captionHit || !hasRelation || !tertiaryHit)) {
        type TopicObj = [string, string];
        const topicScenes: [RegExp, TopicObj, TopicObj, TopicObj][] = [
          // Specific claims first: "industrial corporation
          // becomes a guardian of nature" also matches the
          // corporations pattern below, whose relation (factory)
          // IS the primary there — the scene stayed one object.
          [/\bguardian of nature\b|\bindustrial corporation\b/i,
            ['factory', 'Factory'], ['forest', 'Forest'], ['mountain', 'Mountain']],
          [/\bclean where\b|\bquestion\b[^.]*\bclean\b/i,
            ['climate', 'Climate'], ['factory', 'Factory'], ['rain', 'Rain & river']],
          [/\bfond of\b/i,
            ['factory', 'Factory'], ['climate', 'Climate'], ['forest', 'Forest']],
          [/\bbeautiful word\b|\bcorporations?\b|\bcompanies\b/i,
            ['climate', 'Climate'], ['factory', 'Factory'], ['forest', 'Forest']],
          [/^\s*clean\.?\s*$/i,
            ['solar', 'Energy'], ['climate', 'Climate'], ['forest', 'Forest']],
          [/\bproduct\b/i,
            ['market', 'Market'], ['technology', 'Technology'], ['forest', 'Forest']],
          [/\badvertisement\b|\badvertising\b|\bpaint\w*[^.]*\bgreen\b/i,
            ['city', 'City'], ['forest', 'Forest'], ['climate', 'Climate']],
          [/\bmountains?\b/i,
            ['mountain', 'Mountain'], ['forest', 'Forest'], ['rain', 'Rain & river']],
          [/\b(?:clean|green|sustainable)\b/i,
            ['solar', 'Energy'], ['forest', 'Forest'], ['climate', 'Climate']],
        ];
        const topic = topicScenes.find(([re]) => re.test(scene.caption));
        if (topic) {
          const cueWord = scene.caption.split(/\s+/).find(w =>
            /word|clean|green|corporation|product|advertisement|mountain|guardian|question|fond|paint/i.test(w))
            ?? captionHit?.cue ?? 'clean';
          const mkTopic = ([kind, label]: TopicObj) => ({ kind: kind as never, label,
            cue: cueWord, cueIndex: Math.max(0, scene.caption.toLowerCase().indexOf(cueWord.toLowerCase())) });
          const [, primary, relation, tertiary] = topic;
          // An inherited subject is continuity, not this line's
          // topic: "paint the advertisement green" inherited
          // Climate and the city never appeared; "Clean where?"
          // inherited Factory alone. When the line names a new
          // topic and no subject of its own, the topic primary
          // replaces the inherited object.
          const inheritedOnly = !!captionHit && !!establishedSubject
            && captionHit.kind === establishedSubject.kind && !hits.length
            && captionHit.kind !== modelHit?.kind;
          if ((!captionHit || inheritedOnly) && !options.modelArt?.[i])
            captionHit = mkTopic(primary);
          if (!hasRelation && relation[0] !== captionHit?.kind) {
            secondaryHit = mkTopic(relation); hasRelation = true;
          }
          if (!tertiaryHit && scene.duration >= 1.8
              && tertiary[0] !== captionHit?.kind
              && secondaryHit && tertiary[0] !== secondaryHit.kind)
            tertiaryHit = mkTopic(tertiary);
        }
      }
      // Many layers, many objects as the line needs (owner
      // 2026-12-24: single object + typography will not work;
      // how many objects depends on the caption). Beyond the
      // composed three, further things the line truly names
      // and joins get their own separate transparent layer,
      // entering on their spoken word — capped at five objects
      // total so composition never becomes clutter, and only
      // in scenes long enough for each to land and be read.
      const usedKinds = new Set([captionHit?.kind, secondaryHit?.kind, tertiaryHit?.kind].filter(Boolean));
      // Drawn primary is a sixth body the usedKinds count does
      // not see when captionHit is really a companion kind.
      const drawnPrimary = !!options.modelArt?.[i] && !!captionHit
        && captionHit.kind !== modelSubjectRaw?.kind;
      const extraCap = Math.max(0, 5 - usedKinds.size
        - (captionHit ? 0 : 1) - (drawnPrimary ? 1 : 0));
      const extraHits = scene.duration >= 3
        ? [...modelExtraHits.filter(h => !usedKinds.has(h.kind)),
            ...(captionHit && 'cueIndex' in captionHit
              ? hits.filter(h => !usedKinds.has(h.kind)
                  && !modelExtraHits.some(m => m.kind === h.kind)
                  && RELATION_SECONDARY.has(h.kind)
                  && relationIsReal(scene.caption, captionHit, h)
                  && !(light === 'dark' && SUN_KINDS.has(h.kind)))
              : [])]
            .slice(0, extraCap)
        : [];
      const lyricKey = scene.caption.trim().toLowerCase().replace(/\s+/g, ' ');
      // Motion casting reads the MODEL's emotion/intent when the
      // model directed this line: entrance/exit pace, graph curve
      // and physics were still cast from the brain's read, so a
      // model-sad line could pop/zoom at brain-urgent pace while
      // its colours/BGM already followed the model.
      const motionMeaning = modelLine
        ? { ...wholeMeanings[i], emotion: modelLine.emotion,
            intent: modelLine.grammar === 'comparison' ? 'comparison' as const
              : modelLine.grammar === 'list' ? 'list' as const : wholeMeanings[i].intent }
        : wholeMeanings[i];
      // Word-layer relation on the real voice: exact Whisper word
      // time (else waveform onset near the estimate) for every
      // object layer and caption beat, not only the hero cue.
      // A cue the line does not speak keeps the estimate/fallback.
      const captionWords = scene.caption.toLowerCase()
        .replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
      const realWord = (needle: string, occurrence = 0): number | null => {
        const n = needle.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ')
          .split(/\s+/).filter(Boolean)[0];
        const hits = captionWords.map((w, j) => ({ w, j }))
          .filter(({ w }) => !!n && (w === n || w.startsWith(n) || n.startsWith(w)));
        if (!n || !hits.length) return null;
        // A layer cue first named absent, then present, lands on
        // the present mention (see presentOccurrence); an explicit
        // later occurrence (repeated beat verb) is untouched.
        if (occurrence === 0 && hits.length > 1)
          occurrence = presentOccurrence(captionWords, hits.map(h => h.j));
        // Estimate from THIS occurrence's caption position, so a
        // repeated verb's waveform fallback also lands near its
        // own mention, not the first one.
        const at = hits[Math.min(occurrence, hits.length - 1)].j;
        const estimate = Math.max(0.1, Math.min(scene.duration - 0.6,
          at / Math.max(1, captionWords.length) * scene.duration));
        return voiceWordTime(options.voice, sceneStarts[i], scene.duration,
          estimate, needle, occurrence);
      };
      const motion = planSceneMotion({
        caption: scene.caption, meaning: motionMeaning,
        subjectKind: captionHit?.kind ?? null,
        // Companions move as what they ARE, not by slot/complement.
        relationKind: secondaryHit?.kind ?? null,
        tertiaryKind: tertiaryHit?.kind ?? null,
        duration: scene.duration,
        index: i, seed, accent: emo.accent, hero: typo.hero,
        // Cue lands on the real voice (Whisper word time /
        // waveform onset) when it verifies, else the estimate.
        cueSec: voiceWordTime(options.voice, sceneStarts[i], scene.duration,
          wordTime(scene.caption, modelLine?.cueWord || typo.hero, scene.duration), modelLine?.cueWord || typo.hero)
          ?? wordTime(scene.caption, modelLine?.cueWord || typo.hero, scene.duration),
        voiceEnergy: voiceEnergyIn(options.voice, sceneStarts[i], scene.duration),
        // Hold rests through the voice's own pause after the cue.
        voicePause: options.voice
          ? voicePauseAfter(options.voice, sceneStarts[i], scene.duration,
              wordTime(scene.caption, modelLine?.cueWord || typo.hero, scene.duration))
          : undefined,
        hasRelation,
        total: scenes.length, song, lyricBase: options.lyricBase,
        previousLyricLayout, lyricRepeatOf: song ? lyricByCaption.get(lyricKey) ?? null : null,
        previousCameraPlan, previousPanSign, story: storyMotion[i],
        // The transition into the NEXT scene decides the exit:
        // a dissolve/push carries the subject out itself, so the
        // layer must not fade first (double fade); a cut needs
        // the full paced exit. Manual/song choices are honoured.
        outgoingTransition: i + 1 >= scenes.length || song ? 'cut'
          : scenes[i + 1].transitionSource === 'manual' ? scenes[i + 1].transition
          : planned[i + 1].transition,
      });
      previousCameraPlan = motion.camera.plan;
      previousPanSign = motion.camera.panSign;
      directedCamera = motion.camera.motion;
      if (song && motion.lyric) {
        if (!lyricByCaption.has(lyricKey)) lyricByCaption.set(lyricKey, motion.lyric);
        previousLyricLayout = motion.lyric.settings.layout;
        next.lyricMotion = motion.lyric.settings;
      }
      // SFX: model line present = model decides (its named event,
      // mapped to a real preset, timed on its cue word; null or
      // unmappable = no SFX, never decoration). No model = brain
      // named-event rule exactly as before.
      const sfxEvent = modelLine
        ? (modelLine.sfx ? eventSfxFor(modelLine.sfx) : null)
        : eventSfxFor(scene.caption);
      const sfxSpec = sfxEvent ? { soundFx: {
        enabled: true, preset: sfxEvent.preset, trigger: 'on-enter' as const,
        physicsCoupling: false, volume: 0.5, pitchShift: 0, brightness: 0.7,
        spatialPan: 'auto' as const, delayOffsetMs: 0,
        narrationCueSec: realWord(modelLine?.cueWord || sfxEvent.word) ?? wordTime(scene.caption, modelLine?.cueWord || sfxEvent.word, scene.duration),
      } } : {};
      // Library cannot draw this subject but the shared model
      // illustrated it in VectorForge: that exact art is the
      // subject (beyond-library), with the same motion treatment.
      // Subject lands on its spoken cue word, model or not
      // (owner 2026-12-24: no word-level relation — the object
      // arrived at a fixed 0.15s, before the line named it,
      // while relation objects already landed on their words).
      // An inherited subject whose cue is not in this line
      // keeps the early establish time via wordTime's fallback.
      const subjectCue = modelLine?.cueWord || captionHit?.cue || typo.hero;
      // Entrance START anticipates the spoken word so the object
      // LANDS on it instead of beginning there (played proof
      // 2026-12-24: hook scene empty for 1.4s, companions at
      // 2.05s of 3.2s — most of the scene was bare background).
      // A topic-fill subject whose cue is not its own name
      // (Climate cued by "word", Factory by "question") is not
      // named by the line at all, so it establishes the scene
      // early and its companions stagger after it.
      const cueNamesSubject = !!captionHit && heroWordsOf(
        `${captionHit.label} ${captionHit.kind}`).some(w =>
        w.replace(/s$/, '') === subjectCue.toLowerCase().replace(/s$/, ''));
      const subjectWordAt = realWord(subjectCue)
        ?? wordTime(scene.caption, subjectCue, scene.duration);
      const subjectDelay = Math.min(
        captionHit && !cueNamesSubject
          ? Math.min(subjectWordAt, 0.25)
          : Math.max(0.15, subjectWordAt - 0.4),
        Math.max(0.1, scene.duration - 0.9));
      const drawnArt = modelLine && !modelGrammarScene && options.modelArt?.[i] &&
        modelLine.grammar !== 'typography' && modelLine.grammar !== 'concept'
        ? options.modelArt[i] : null;
      // Owner architecture verdict 2026-12-24: background and object
      // are SEPARATE layers. The backdrop (arch/horizon/shadow) is
      // background; the object is a transparent cut-out in its own
      // box — selectable/movable/resizable alone, and subject motion
      // animates the object only, never the whole frame. Model-drawn
      // art likewise sits in the object's own box, not a 100x100 box.
      // Caption interaction: each object answers the change-verb
      // spoken about IT after it has landed (grows/sinks/
      // vanishes/returns on that word), so the scene evolves
      // inside the line instead of holding one frame. Beat
      // ownership is read from the verb's clause (beatsForLayer):
      // another object's verb no longer moves this layer.
      const beats = song ? [] : captionBeats(scene.caption, scene.duration, realWord);
      const comparisonPlanned = modelLine
        ? modelLine.grammar === 'comparison' && !!modelLine.left && !!modelLine.right
        : !!brain.lines[i].comparison;
      const composedLayer = !song && !comparisonPlanned
        && !modelGrammarScene && !motion.graphic;
      const subjectBeatLayer: BeatLayerCue = { key: 'subject',
        cue: drawnArt?.label || captionHit?.cue || subjectCue,
        cueIndex: captionHit && 'cueIndex' in captionHit ? captionHit.cueIndex : 0 };
      const relationBeatLayer: BeatLayerCue | null = composedLayer && hasRelation && secondaryHit
        ? { key: 'relation', cue: secondaryHit.cue, cueIndex: secondaryHit.cueIndex } : null;
      const tertiaryBeatLayer: BeatLayerCue | null = composedLayer && tertiaryHit
        ? { key: 'tertiary', cue: tertiaryHit.cue, cueIndex: tertiaryHit.cueIndex } : null;
      const extraBeatLayers: BeatLayerCue[] = composedLayer
        ? extraHits.map((hit, k) => ({ key: `extra-${k + 1}`,
            cue: hit.cue, cueIndex: hit.cueIndex })) : [];
      const beatLayers = [subjectBeatLayer, relationBeatLayer,
        tertiaryBeatLayer, ...extraBeatLayers].filter(Boolean) as BeatLayerCue[];
      const beatArgs = (layer: BeatLayerCue, delay: number,
        baseOpacity: number, fallbackStrength: number) =>
        [beatsForLayer(beats, scene.caption, layer, beatLayers, delay,
          fallbackStrength), scene.duration, baseOpacity,
          fallbackStrength] as const;
      // Living-loop tempo varies by scene content (owner:
      // motion same every scene) — same bob/sway/float family
      // at one metronome speed read as one repeated animation.
      // Deterministic hash of caption+subject: 0.78x–1.22x.
      const loopHash = [...`${scene.caption}|${captionHit?.kind ?? ''}`]
        .reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
      const subjectMotion = {
        zIndex: 10, delay: subjectDelay, opacity: song ? 0.6 : 1, animation: motion.subject.animation, easing: motion.subject.easing,
        loopAnimation: motion.subject.loopAnimation,
        loopSpeed: +(motion.subject.loopSpeed * (0.78 + (loopHash % 45) / 100)).toFixed(3),
        exitAnimation: motion.subject.exitAnimation, exitDuration: motion.subject.exitDuration, depthMotion: motion.subject.depthMotion,
        ...sfxSpec,
      };
      // Subject tracks are offsets around rest; pose x/y is
      // absolute. Rebase onto the object's own box or the
      // separated object teleports to the frame corner on play.
      const drawnBox = stagedObjectBox(aspect, grammar, reactionLine);
      const subjectLayers: CanvasElement[] = drawnArt
        ? [{ id: `${scene.id}-director-subject`, type: 'image', diagram: true, fullBleed: false,
            label: `Director subject visual: ${drawnArt.label}`,
            imageUrl: drawnArt.imageUrl, ...drawnBox,
            color: emo.accent, fontSize: 16, ...subjectMotion,
            motionTracks: beatTracks(rebaseMotionTracks(motion.subject.motionTracks, drawnBox), ...beatArgs(subjectBeatLayer, subjectDelay, 1, 1)),
            animDuration: fitEntranceDuration(motion.subject.entranceDuration, subjectDelay, scene.duration, motion.exit.subjectSec) } as CanvasElement]
        : !captionHit ? []
        : stagedSubjectElements(captionHit.kind, captionHit.label, `${scene.id}-director-subject`,
            world.accent, world.soft,
            { treatment: world.treatment, variant: occurrence + seed + i, secondary: null, fullFrame: true, aspect, light, cue: captionHit.cue,
              stage: grammar, worldBg: bgA, payoff: reactionLine,
              // Visible10 layout only (type logic itself untouched):
              // where eyebrow/hero will be suppressed because the
              // composed objects carry the scene, the staged frame
              // rises/reaches to fill the top type would have held.
              typeSuppressed: !song && ((hasRelation || !!tertiaryHit || extraHits.length > 0)
                || typo.hero.trim().toLowerCase() === captionHit.label.trim().toLowerCase())
                && !/\d/.test(typo.hero) && !/\?/.test(scene.caption) })
            .map(el => el.id.endsWith('-backdrop') ? el
              : { ...el, ...subjectMotion,
                  motionTracks: beatTracks(rebaseMotionTracks(motion.subject.motionTracks, el), ...beatArgs(subjectBeatLayer, subjectDelay, 1, 1)),
                  animDuration: fitEntranceDuration(motion.subject.entranceDuration, subjectDelay, scene.duration, motion.exit.subjectSec) });
      const subject = subjectLayers.find(el => !el.id.endsWith('-backdrop')) ?? null;
      // Comparison: BOTH sides visible, sized by the claim
      // (blind sheet showed whale alone, no bus). Subject art per
      // side when known; labelled bars otherwise. Baseline shared.
      // Model present = model decides the grammar: its comparison
      // sides win over the brain's read, and a model subject/data/
      // typography scene gets no brain comparison stacked on it.
      const cmp = modelLine
        ? (modelLine.grammar === 'comparison' && modelLine.left && modelLine.right
          ? { left: modelLine.left, right: modelLine.right, direction: 'versus' as const, ratio: modelComparisonRatio(modelLine) } : null)
        : brain.lines[i].comparison;
      const cmpElements: CanvasElement[] = [];
      if (cmp && !song) {
        const leftHit = subjectForCaption(cmp.left), rightHit = subjectForCaption(cmp.right);
        // Ratio is left/right: a left-smaller claim must draw
        // the LEFT smaller (previously left was always big).
        const clampScale = (v: number) => Math.min(1.6, Math.max(0.62, v));
        const zoneFor = (side: 'left' | 'right') => {
          const scale = clampScale(side === 'left' ? Math.sqrt(cmp.ratio) : 1 / Math.sqrt(cmp.ratio));
          const w = 30 * scale, h = 30 * scale;
          const cx = aspect === '9:16' ? 50 : side === 'left' ? 27 : 73;
          const cy = aspect === '9:16' ? (side === 'left' ? 46 : 72) : 82 - h / 2;
          return { x: cx - w / 2, y: cy - h / 2, width: w, height: h };
        };
        const label = (text: string, side: 'left' | 'right'): CanvasElement => ({
          id: `${scene.id}-director-cmp-${side}-label`, type: 'body', label: `Director comparison ${side}`,
          text: text.replace(/^(?:a|an|the)\s+/i, '').replace(/^./, c => c.toUpperCase()),
          x: aspect === '9:16' ? 20 : side === 'left' ? 7 : 53,
          y: aspect === '9:16' ? (side === 'left' ? 60 : 82) : 82, width: 40, height: 6,
          color: '#FFFFFF', fontFamily: world.font, fontSize: 30, opacity: 1,
          animation: 'fade', easing: 'ease-out', delay: (realWord(text) ?? wordTime(scene.caption, text, scene.duration)),
          animDuration: fitEntranceDuration(0.7, (realWord(text) ?? wordTime(scene.caption, text, scene.duration)), scene.duration, motion.exit.typeSec), zIndex: 16, hidden: false,
          exitAnimation: 'fade-out', exitDuration: motion.exit.typeSec,
        } as CanvasElement);
        // A side is shown only by art that IS that side: its
        // own VectorForge drawing (shared Qwen), or a specific
        // library kind. A generic kind is a category, not the
        // named thing — dog vs wolf both hit 'animal' and drew
        // the same cat twice under two labels. No honest art
        // for a side = labelled bars below, never wrong art.
        const sideArt = options.modelArt?.[i];
        const specificHit = (hit: typeof leftHit, text: string) => hit &&
          (!GENERIC_SUBJECT_KINDS.has(hit.kind) ||
           (hit.kind === 'animal' && /\b(cat|kitten|animal)s?\b/i.test(text))) ? hit : null;
        const sideElement = (side: 'left' | 'right', text: string, hit: typeof leftHit) => {
          const drawn = sideArt?.[side];
          const specific = specificHit(hit, text);
          const base = drawn?.imageUrl
            ? { id: `${scene.id}-director-cmp-${side}`, type: 'image', diagram: true,
                label: `Director comparison ${side} visual: ${drawn.label}`,
                imageUrl: drawn.imageUrl, ...zoneFor(side), color: emo.accent, fontSize: 16 }
            : specific
            ? { ...subjectArtElement(specific.kind, specific.label, `${scene.id}-director-cmp-${side}`,
                world.accent, world.soft, zoneFor(side), null,
                { treatment: world.treatment, variant: seed + i + (side === 'right' ? 3 : 0), light }) }
            : null;
          return base ? { ...base, zIndex: 13, animation: 'fade', easing: 'ease-out',
            delay: (realWord(text) ?? wordTime(scene.caption, text, scene.duration)),
            animDuration: fitEntranceDuration(0.8, (realWord(text) ?? wordTime(scene.caption, text, scene.duration)), scene.duration, motion.exit.subjectSec),
            // Primary drawn subjects live in the hold (owner
            // verdict live 9638a16: the one object had no
            // animation/motion at all). Comparison sides bypassed
            // subjectMotion, so they faded in and froze; each side
            // now carries its own offset loop, gated by the same
            // grief/fear/still stillness as the subject loop.
            loopAnimation: motion.subject.loopAnimation === 'none' ? 'none' as const
              : (['float', 'bob', 'sway'] as const)[(i + (side === 'right' ? 1 : 0)) % 3],
            loopSpeed: motion.subject.loopSpeed,
            exitAnimation: motion.exit.subjectAnimation, exitDuration: motion.exit.subjectSec,
            motionTracks: motion.comparison[side] } as CanvasElement : null;
        };
        const leftEl = sideElement('left', cmp.left, leftHit);
        const rightEl = sideElement('right', cmp.right, rightHit);
        if (leftEl && rightEl) {
          cmpElements.push(leftEl, rightEl,
            label(cmp.left, 'left'), label(cmp.right, 'right'),
            { id: `${scene.id}-director-cmp-vs`, type: 'heading', label: 'Director comparison vs',
              text: 'VS', x: 44, y: aspect === '9:16' ? 60 : 52, width: 12, height: 9,
              color: emo.accent, fontFamily: world.font, fontSize: 44, opacity: 1,
              animation: 'pop', easing: 'ease-out', delay: (realWord('than') ?? wordTime(scene.caption, 'than', scene.duration)),
              animDuration: fitEntranceDuration(0.5, (realWord('than') ?? wordTime(scene.caption, 'than', scene.duration)), scene.duration, motion.exit.typeSec), zIndex: 17, hidden: false,
              exitAnimation: 'fade-out', exitDuration: motion.exit.typeSec } as CanvasElement);
        } else {
          cmpElements.push({ id: `${scene.id}-director-comparison`, type: 'image',
            label: `Director comparison: ${cmp.left} vs ${cmp.right}`, diagram: true,
            imageUrl: comparisonArtSvg(cmp, emo.accent, world.soft),
            x: aspect === '9:16' ? 8 : 22, y: 34, width: aspect === '9:16' ? 84 : 56, height: 52,
            color: emo.accent, fontSize: 16, opacity: 1, animation: 'fade', easing: 'ease-out',
            delay: 0.2, animDuration: fitEntranceDuration(0.8, 0.2, scene.duration, motion.exit.subjectSec), zIndex: 13, hidden: false,
            loopAnimation: motion.subject.loopAnimation, loopSpeed: motion.subject.loopSpeed,
            exitAnimation: motion.exit.subjectAnimation, exitDuration: motion.exit.subjectSec } as CanvasElement);
        }
      }
      const grammarSvg = modelLine && !song ? modelGrammarSvg(modelLine, emo.accent, world.soft) : null;
      const visible = ownElements.filter(e => !e.hidden && !e.locked);
      const untouched = ownElements.filter(e => e.hidden || e.locked);
      // No director subject: a compiled sentence illustration is
      // already separate planes (still background, midground, hero
      // object, foreground, effect). Preserve every plane as its
      // own editable layer. The old largest-visual rule kept only
      // the first full-frame plane — the background — dropped all
      // object planes, then gave that background subject motion:
      // exactly the baked background/object architecture the owner
      // rejected. Other single engine visuals keep the hero path.
      const engineVisuals = visible.filter(e =>
        e.imageUrl || !['heading', 'body'].includes(e.type));
      const compiledPlanes = !subject && !grammarSvg && !modelGrammarScene
        && !brain.lines[i].concept && !song
        ? visible.filter(e => e.type === 'image' && e.fullBleed
            && e.label.startsWith('Sentence illustration /'))
            .sort((a, b) => a.zIndex - b.zIndex)
        : [];
      const compiledLayers: CanvasElement[] = compiledPlanes.length >= 2
        ? [
            ...compiledPlanes.map((el, planeIndex) => planeIndex === 0
              ? { ...el, animation: 'fade' as const, easing: 'ease-out' as const,
                  delay: 0, animDuration: 0.5, exitAnimation: 'none' as const,
                  loopAnimation: 'none' as const, motionTracks: undefined,
                  depthMotion: undefined, zIndex: -12 }
              : { ...el, zIndex: 10 + planeIndex,
                  // Object planes live in the hold (owner
                  // 9638a16: primary object frozen) — but a
                  // compiled plane already carries its own
                  // drift tracks, and stacking the same
                  // float/bob/sway rotation on EVERY plane
                  // (setting midground, market ground, paper
                  // grain included) made every scene move the
                  // same way and set the setting itself
                  // bobbing (owner a9351b8: "motion is same
                  // in every scene", all of it hated). A loop
                  // is added only to a plane with no motion
                  // of its own that is not setting/effect/
                  // device architecture; grief stays still.
                  loopAnimation: el.loopAnimation && el.loopAnimation !== 'none'
                    ? el.loopAnimation
                    : motion.subject.loopAnimation === 'none'
                      || Object.values(el.motionTracks ?? {}).some(k => k?.length)
                      || /\/ (Setting|Environment detail|Paper grain|Foreground frame|Intention|Relation)\b/.test(el.label)
                      || /\b(ground|midground|distant|field|yard|rug|counter|cabinet)\b/i.test(el.label.split('/').pop() ?? '')
                      ? 'none' as const
                    : (['float', 'bob', 'sway'] as const)[(i + planeIndex) % 3],
                  loopSpeed: el.loopSpeed ?? motion.subject.loopSpeed,
                  exitAnimation: el.exitAnimation ?? 'none' as const }),
            // The illustration's own designed word is a separate
            // typography layer; it replaces a bridge headline
            // stamped over the objects.
            ...visible.filter(e => e.type === 'heading'
              && e.label.startsWith('Sentence illustration /')
              && (e.text || '').trim())
              .map(el => ({ ...el, zIndex: 20 })),
          ]
        : [];
      const hero = !subject && !grammarSvg && !modelGrammarScene && !brain.lines[i].concept
        && !compiledLayers.length && engineVisuals.length
        ? [...engineVisuals].sort((a, b) => b.width * b.height - a.width * a.height)[0]
        : null;
      const heading = visible.find(e => e.type === 'heading' && (e.text || '').trim());
      const body = visible.find(e => e.type === 'body' && (e.text || '').trim() &&
        (e.text || '').trim() !== scene.caption.trim());
      // Type sits on the scrim when one is laid, on the world
      // otherwise — choose ink against that backdrop, not the
      // raw gradient (dark eyebrow over dark scrim was unreadable).
      // Full-frame subject art always has mixed luminance behind
      // the type (played preview: white hero unreadable on pale
      // sky in a scene classified dark) — the feathered scrim
      // is laid whenever subject art sits behind type; on truly
      // dark art it is invisible, on pale art it saves the type.
      // Typography only when needed (owner 2026-12-24: much
      // typography is unnecessary; typography alone will not
      // do, objects must be used — many layers, many objects
      // as the line needs). When the line composes two or
      // more separate object layers, the objects carry the
      // scene and the caption carries the words; a headline
      // naming one of those objects again is decoration.
      // Type stays where it IS the information: numbers,
      // questions, the opening hook, comparison/concept/
      // typography grammars, and single-object scenes.
      const composedObjects = !!subject && !cmp && !grammarSvg && !modelGrammarScene
        && !motion.graphic && (hasRelation || !!tertiaryHit || extraHits.length > 0);
      // Single object whose headline only names that object
      // again ("Boat" over the boat) is the unnecessary
      // typography she rejected — the object + caption carry
      // it. Type stays for numbers/questions/hook and where
      // the hero adds meaning the object does not show.
      const heroDuplicatesObject = !!subject && !!captionHit
        && typo.hero.trim().toLowerCase() === captionHit.label.trim().toLowerCase();
      const typeNeeded = compiledLayers.length
        ? /\d/.test(typo.hero) || /\?/.test(scene.caption)
        : (!composedObjects && !heroDuplicatesObject) || (i === 0 && !composedObjects)
          || /\d/.test(typo.hero) || /\?/.test(scene.caption);
      // Object entrances on their spoken words, readable caps;
      // an invented companion (cue borrowed from the primary)
      // enters after the things the line actually names.
      const relationDelay = secondaryHit
        ? Math.min(secondaryHit.cue === captionHit?.cue
            ? subjectDelay + 0.3
            : Math.max(0.15, wordBeatDelay(scene.caption, secondaryHit.cue, scene.duration, realWord(secondaryHit.cue)) - 0.3),
          Math.max(0.35, scene.duration - 1.15))
        : 0;
      const tertiaryDelay = tertiaryHit
        ? Math.min(tertiaryHit.cue === captionHit?.cue
            || tertiaryHit.cue === secondaryHit?.cue
            ? Math.max(relationDelay + 0.35, subjectDelay + 0.65)
            : Math.max(0.15, wordBeatDelay(scene.caption, tertiaryHit.cue, scene.duration, realWord(tertiaryHit.cue)) - 0.3),
          Math.max(0.35, scene.duration - 1.15))
        : 0;
      const scrimOn = !song && !!subject && typeNeeded;
      const typeBackdrop = scrimOn
        ? [mixHex(bgA, '#07070D', 0.75), mixHex(bgB, '#07070D', 0.75)]
        : [bgA, bgB];
      // Hero ink by background luminance at render (visible5
      // baseline: white hero on the palest worlds leaned on text
      // shadow + a faint dark bed and still washed out). Pale
      // world: deep tinted ink (accent walked toward near-black
      // until it clears 4.5:1 against the world top stop) — the
      // type itself carries the contrast, no shadow blob needed.
      // Mid/dark world: white hero as before.
      const paleWorld = luminance(bgA) > 0.2;
      const ink = paleWorld
        ? (() => {
            let c = mixHex(emo.accent, '#0B0F0A', 0.62);
            for (let t = 0; t < 14 && contrastRatio(c, bgA) < 4.5; t++)
              c = mixHex(c, '#000000', 0.3);
            return c;
          })()
        : scrimOn ? '#FFFFFF'
        : readableEyebrow(world.ink === '#FFFFFF' ? '#FFFFFF' : world.ink, typeBackdrop, luminance(bgA) < 0.18);
      // The eyebrow sits at the scrim's feathered top edge, not
      // its dark centre — choosing its colour against the
      // centre backdrop left it low-contrast on pale art in
      // played preview. Judge it against the edge backdrop
      // (edge-darkened world, scrim now spread wider so the eyebrow sits in its plateau) so it walks further toward white.
      // The bed behind the eyebrow is only ~0.31 opacity of a
      // 0.66-dark tint at its plateau, and the eyebrow sits near
      // its feathered top — effective darkening is ~0.18, not
      // 0.65. Judging against 0.65 left teal-on-green eyebrows
      // at ~2:1 in the visible4 proof frames (THE VILLAGE /
      // GONE QUIET barely readable). Judge against what the
      // eye actually sees and let readableEyebrow guarantee
      // 4.5:1 in both scrim and non-scrim paths.
      // Eyebrow sits at the top of the frame: judge it against
      // the gradient's top stop only. Including the far stop
      // (often pale when the top is dark) made 4.5:1 impossible
      // against both and the compromise eyebrow failed both.
      const eyebrowBackdrop = scrimOn
        ? [mixHex(bgA, '#07070D', 0.18)]
        : typeBackdrop;
      const eyebrow: CanvasElement = {
        id: `${scene.id}-director-eyebrow`, type: 'body', label: 'Director eyebrow',
        text: typo.eyebrow, ...zones.kicker,
        // On the local text bed (below) the eyebrow walks most of
        // the way to white: peach-on-tan payoff eyebrow was the
        // weakest contrast in the frame (visible3 baseline).
        // Pale world: eyebrow goes deep-tinted accent (readable on
        // the pale world itself, so the bed can stay near-invisible);
        // dark world: accent walked toward white as before.
        color: (() => {
          // readableEyebrow caps its walk at 0.75 to keep hue;
          // on mid-pale worlds that lands ~4.3:1. Finish the
          // last step here so the eyebrow truly clears 4.5:1
          // against the effective backdrop.
          // Visible14: calm's mint-cyan eyebrow sat neon on the
          // golden warm close (potter/lighthouse finals). A warm
          // close seeds warm cream instead; the contrast walk
          // below still guarantees 4.5:1.
          // Visible15: calm's raw mint-cyan seed (#5CFFE0) walked
          // to neon #b6fff1 on warm/earthy worlds (bakery, potter)
          // and read mismatched everywhere but a close. Seed from
          // the WORLD: emotion accent kissed toward the world
          // accent, then rested toward warm cream on warm grounds
          // / pale slate on cool grounds. Rendering colour only —
          // eyebrow words/rules untouched; contrast walk below
          // still guarantees 4.5:1 on one line.
          const [er, , eb] = [1, 3, 5].map(n => parseInt(bgA.slice(n, n + 2), 16));
          const eyeSeed = warmClose ? '#FFD9A0'
            : mixHex(mixHex(emo.accent, world.accent, 0.55),
                er - eb > 12 ? '#E8D9B8' : '#D8E2E8', 0.55);
          let c = readableEyebrow(eyeSeed, eyebrowBackdrop, luminance(bgA) < 0.18);
          const worstOf = (c: string) => Math.min(...eyebrowBackdrop.map(bg => contrastRatio(c, bg)));
          const target = worstOf('#000000') >= worstOf('#FFFFFF') ? '#000000' : '#FFFFFF';
          if (worstOf(c) < worstOf(target)) c = mixHex(c, target, 0.55);
          for (let t = 0; t < 14 && worstOf(c) < 4.5; t++)
            c = mixHex(c, target, 0.3);
          return c;
        })(), fontFamily: world.font,
        fontSize: eyebrowFontFor(typo.eyebrow, zones.kicker.width, aspect),
        opacity: 1, animation: 'fade', easing: 'ease-out', typeMotion: motion.eyebrowType,
        depthMotion: { factor: 1 },
        // Reveal budget (motionDirector.heroRevealPlan): eyebrow
        // first, hero anticipates and LANDS on its spoken word.
        delay: motion.heroTiming.eyebrowStartSec,
        animDuration: motion.heroTiming.eyebrowDurationSec,
        exitAnimation: 'fade-out', exitDuration: motion.exit.typeSec,
        zIndex: 20, hidden: false,
      } as CanvasElement;
      const headline: CanvasElement = {
        ...(heading ?? {} as CanvasElement),
        id: heading?.id ?? `${scene.id}-director-headline`,
        type: 'heading', label: 'Director headline',
        text: typo.hero, ...zones.text,
        color: ink, fontFamily: world.font,
        fontSize: Math.round(Math.min(
          typo.hero.length > 12 ? 76 : typo.hero.length > 8 ? 88 : typo.hero.length > 5 ? 104 : 128,
          // Fit the longest word inside the zone at this aspect's
          // real text scale (StageCanvas: fontSize * stageW/baseRef)
          // so long words never clip at the frame edge.
          (zones.text.width / 100) * (aspect === '16:9' ? 1040 : aspect === '9:16' ? 680 : 760)
            / Math.max(1, Math.max(...typo.hero.split(/\s+/).map(w => w.length)) * 0.58),
        ) * emo.typeScale * ((grammar === 'poster' || grammar === 'band') && typo.hero.length > 8 ? 0.86 : grammar === 'poster' ? 0.93 : 1)), // poster hero a step down so its baseline clears the art top
        opacity: 1, animation: 'fade', easing: 'ease-out', typeMotion: motion.headlineType,
        depthMotion: { factor: 1 },
        // Element fade is quick so TypeMotion is the one reveal;
        // fitted to the reveal budget (short scenes compress it
        // too), done by land, then hold before the type exit.
        delay: motion.heroTiming.headlineStartSec,
        animDuration: motion.heroTiming.headlineFadeSec,
        exitAnimation: 'fade-out', exitDuration: motion.exit.typeSec,
        zIndex: 20, hidden: false,
        // Named-event SFX rides the headline when no subject
        // element exists to carry it (never lost, never doubled).
        // Movement SFX (owner 2026-12-24: NO sound effect in
        // preview): the bridge rebuilds elements and dropped the
        // Foley directPulseAudio assigned, so preview was silent
        // unless a named event existed. One soft whoosh on the
        // hero's entrance per scene — at the movement moment,
        // under the voice, never decorative spam.
        ...(!subject && sfxEvent ? sfxSpec : !sfxEvent ? { soundFx: {
          enabled: true, preset: 'silk-whoosh', trigger: 'on-enter' as const,
          physicsCoupling: false, volume: 0.32, pitchShift: 0, brightness: 0.7,
          spatialPan: 'auto' as const, delayOffsetMs: -40,
          narrationCueSec: motion.heroTiming.headlineStartSec,
        } } : {}),
      } as CanvasElement;
      const bodyEl: CanvasElement | null = body ? {
        ...body, x: zones.text.x, width: zones.text.width,
        y: zones.text.y + zones.text.height - 12, height: 12,
        color: ink, fontFamily: world.font,
        fontSize: Math.min(body.fontSize || 28, 28), zIndex: 20, animation: 'fade' as const,
        animDuration: fitEntranceDuration(0.5, (realWord((body.text || '').split(/\s+/)[0] ?? '') ?? wordTime(scene.caption, (body.text || '').split(/\s+/)[0] ?? '', scene.duration)), scene.duration, motion.exit.typeSec),
        exitAnimation: 'fade-out' as const, exitDuration: motion.exit.typeSec,
        delay: (realWord((body.text || '').split(/\s+/)[0] ?? '') ?? wordTime(scene.caption, (body.text || '').split(/\s+/)[0] ?? '', scene.duration)),
      } : null;
      // Local text bed: a soft blurred shadow sized to the actual
      // words (eyebrow + hero extent), not a full-frame radial
      // oval/column over the art (visible3 baseline). Strength by
      // world luminance at render: pale worlds get a firmer bed,
      // dark worlds barely any.
      const bedBaseRef = aspect === '16:9' ? 1040 : aspect === '9:16' ? 680 : 760;
      const heroWordW = (headline.fontSize ?? 96) * 0.62 * Math.max(...typo.hero.split(/\s+/).map(w => w.length)) / bedBaseRef * 100;
      const eyebrowW = (eyebrow.fontSize ?? 22) * 0.9 * typo.eyebrow.length / bedBaseRef * 100; // measured tracked caps ~0.88em
      // Bed hugs the words (visible4 baseline: the wide bed read
      // as a big soft oval shadow stamped on pale worlds, most of
      // it empty dark area right of/below the hero). Tight extent
      // + a long soft feather + luminance-adaptive strength: pale
      // worlds get just enough for white type, dark worlds almost
      // none, so the bed itself is near-invisible.
      // Bed covers BOTH type zones: a widened eyebrow zone can
      // start well left of the headline zone ("UNDERWATER
      // SUNLIGHT" at x37 over a bed starting x55 — eyebrow sat
      // outside its own scrim).
      const bedX = Math.max(0, Math.min(zones.text.x, zones.kicker.x) - 5);
      const bedY = Math.max(0, zones.kicker.y - (aspect === '9:16' ? 3 : 5));
      const heroH = (headline.fontSize ?? 96) * (aspect === '16:9' ? 100 / 585 : aspect === '9:16' ? 100 / 1209 : 100 / 760);
      const textBed = {
        x: bedX, y: bedY,
        width: Math.min(100 - bedX, Math.max(
          zones.text.x + heroWordW, zones.kicker.x + eyebrowW) - bedX + 4),
        height: (zones.text.y - bedY) + heroH * 0.94 + (aspect === '9:16' ? 2.5 : 4),
        // Pale world: hero ink is deep now, so the bed flips to a
        // faint light lift (separates type from busy art without
        // a visible dark oval/shadow blob). Mid world: firmer
        // dark bed under the white hero. Dark world: barely any.
        // Owner verdict 2026-12-24: an illogical background sat
        // behind the typography, not matching the scene, an
        // overlay on top. The bed is now the SCENE'S OWN colour
        // (bgA itself on pale worlds, bgA deepened on dark) — it
        // quiets busy art behind the words by returning to the
        // scene background, never a foreign grey/white blob.
        opacity: (paleWorld ? 0.15 : luminance(bgA) > 0.14 ? 0.18 : 0.13) * (aspect === '9:16' ? 0.92 : 1), // visible7: bed near-invisible; deep ink / white type carries contrast itself
        color: paleWorld ? bgA : mixHex(bgA, '#07070D', 0.45),
      };
      // Warm close grades the art itself amber, whatever the
      // subject art is (sea/boat stayed cold blue under a warmed
      // world in visible4 baseline); calm has no emotion grade,
      // so the close supplies its own. Never darkens.
      const rawGrade = emotionGrade(modelLine?.emotion ?? brain.lines[i].feltEmotion);
      // Visible7: a fear/sad grade at full strength over a PALE
      // world slabbed the designed colour to grey-olive and the
      // ungraded pale bed oval floated on it (potter 3-4). On pale
      // worlds the grade only cools the scene; dark worlds keep it.
      const gradeSpec = warmClose
        ? { color: '#FF9A3C', opacity: felt === 'calm' ? 0.06 : Math.max(0.11, Math.min(0.13, rawGrade?.opacity ?? 0)) } // visible8: 0.16 orange-washed the close art; visible11: calm grade halved with gentler warming
        : rawGrade && paleWorld && luminance(rawGrade.color) < 0.05
          ? { ...rawGrade, opacity: Math.min(rawGrade.opacity, 0.11) }
          // Visible9: full orange joy grade over a dark dusk-teal
          // payoff browned it back toward the golden close.
          : rawGrade && felt === 'joy' && !paleWorld && !warmClose
            ? { ...rawGrade, opacity: Math.min(rawGrade.opacity, 0.06) }
            : rawGrade;
      // Grid invariant: kicker/text/subject zones must not overlap.
      if (overlaps(zones.kicker, zones.text) && zones.kicker.y + zones.kicker.height > zones.text.y + 2)
        throw new Error('director typography zones overlap');
      next.elements = [
        // Effect layer OVER the background (owner 2026-12-24): the
        // background itself never moves; this separate pattern effect
        // may drift gently so movement is felt. Oversized so its
        // drift never exposes an edge / empty screen.
        { id: `${scene.id}-director-pattern`, type: 'pattern-visual', label: 'Director background effect v11',
          x: -1.5, y: -1.5, width: 103, height: 103, color: world.soft, bgColor: bgA,
          patternKind: light === 'surface' ? world.pattern : 'wave-mesh', visualSeed: seed + i * 7, fontSize: 16, opacity: light === 'surface' ? world.patternOpacity * 0.5 : Math.min(world.patternOpacity, 0.05),
          animation: 'fade', delay: 0, animDuration: 0.5, zIndex: -11,
          loopAnimation: 'float', loopSpeed: 0.35,
          // The world holds to the cut; the transition carries it.
          exitAnimation: 'none' } as CanvasElement,
        ...untouched,
        // Visible10: no-subject poster ground. A typography-only
        // scene was words on a flat slab with dead top and bottom
        // (bakery burnt-batch). Same designed stage language as
        // subject scenes — arch behind the type, layered horizon
        // ground under it, world colours only — so the frame is
        // composed edge to edge in both aspects. Background layer,
        // below type, caption reserve untouched.
        ...(!subject && !captionHit && !grammarSvg && !song && typeNeeded && !compiledLayers.length ? [(() => {
          const W = aspect === '9:16' ? 270 : aspect === '16:9' ? 480 : 300;
          const H = aspect === '9:16' ? 480 : aspect === '16:9' ? 270 : 300;
          const archW = W * (aspect === '9:16' ? 0.8 : 0.58), archX = (W - archW) / 2;
          const archY = H * 0.06, archB = H * 0.74;
          // Visible11: warm pale poster (bakery burnt-batch) arch
          // deepened the peach-tan ground into a salmon slab the
          // type sat inside. Warm world: arch lifts to pale cream
          // (type contrast up), hills go burnt umber — warm-burnt
          // balance, no peach slab. Cool/dark keep prior colours.
          const [ar, , ab] = [1, 3, 5].map(n => parseInt(bgA.slice(n, n + 2), 16));
          const warmPale = luminance(bgA) > 0.2 && ar - ab > 20;
          // Visible14: a warm world accent kissed into this cool
          // dark poster turned its hills mauve-grey (bakery
          // burnt-batch, both aspects). Same slate stage tint as
          // subject scenes; warm worlds keep their accent.
          const [acr, , acb] = /^#[0-9A-Fa-f]{6}$/.test(world.accent)
            ? [1, 3, 5].map(n => parseInt(world.accent.slice(n, n + 2), 16)) : [0, 0, 0];
          const stageAccent = ab >= ar - 8 && acr - acb > 50 ? '#7E93A8' : world.accent;
          const archCol = warmPale ? mixHex(bgA, '#F6ECD8', 0.62)
            : mixHex(mixHex(bgA, stageAccent, luminance(bgA) > 0.2 ? 0.14 : 0.18), '#101408', luminance(bgA) > 0.2 ? 0.1 : 0);
          const hillFar = warmPale ? mixHex(bgA, '#8A5A34', 0.34)
            : mixHex(mixHex(bgA, stageAccent, 0.1), luminance(bgA) > 0.2 ? '#101408' : '#FFFFFF', luminance(bgA) > 0.2 ? 0.16 : 0.1);
          const hillMid = warmPale ? mixHex(bgA, '#7A4E2C', 0.4)
            : mixHex(mixHex(bgA, stageAccent, 0.17), luminance(bgA) > 0.2 ? '#101408' : '#0A121E', luminance(bgA) > 0.2 ? 0.2 : 0.12);
          const hillNear = warmPale ? mixHex(bgA, '#6B4226', 0.46)
            : mixHex(mixHex(bgA, stageAccent, 0.24), luminance(bgA) > 0.2 ? '#101408' : '#05090F', luminance(bgA) > 0.2 ? 0.24 : 0.18);
          // Visible14: the arch interior was spare — type over a
          // faint arch, then two quiet hills and a dead lower
          // half. Designed interior now: inset arch line, a
          // diffuse light pool under the type, three horizon
          // layers with contour pattern and ground detail, and a
          // soft ground shadow above the caption. All behind the
          // type (contrast untouched), world colours only, no
          // salmon/peach slab on warm worlds.
          const inW = archW - 30, inX = (W - inW) / 2, inY = archY + 15;
          const dots = [[.16, .665], [.3, .7], [.46, .675], [.62, .705], [.78, .67], [.24, .79], [.52, .8], [.72, .785]]
            .map(([fx, fy], k) => `<circle cx="${W * fx}" cy="${H * fy}" r="${k % 2 ? 1.5 : 2}" opacity="${k % 2 ? '.16' : '.22'}"/>`).join('');
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">`
            + `<defs><radialGradient id="pa" cx=".5" cy=".38" r=".62"><stop offset="0" stop-color="${archCol}" stop-opacity="${warmPale ? '.78' : '.42'}"/><stop offset=".6" stop-color="${archCol}" stop-opacity="${warmPale ? '.55' : '.3'}"/><stop offset=".88" stop-color="${archCol}" stop-opacity=".08"/><stop offset="1" stop-color="${archCol}" stop-opacity="0"/></radialGradient>`
            + `<radialGradient id="pg" cx=".5" cy=".34" r=".85"><stop offset="0" stop-color="#33506B" stop-opacity=".5"/><stop offset=".55" stop-color="#22384E" stop-opacity=".28"/><stop offset="1" stop-color="#0B1420" stop-opacity="0"/></radialGradient></defs>`
            // Visible11: dark poster corners were plain near-black
            // outside the arch; designed night glow to the edges.
            + (luminance(bgA) <= 0.38 ? `<rect x="-24" y="-24" width="${W + 48}" height="${H + 48}" fill="url(#pg)"/><g fill="#DCE9F2"><circle cx="${W * .1}" cy="${H * .1}" r="1.8" opacity=".55"/><circle cx="${W * .88}" cy="${H * .08}" r="1.6" opacity=".5"/><circle cx="${W * .78}" cy="${H * .2}" r="1.3" opacity=".4"/><circle cx="${W * .18}" cy="${H * .24}" r="1.3" opacity=".4"/></g>` : `<defs><radialGradient id="pv" cx=".5" cy=".42" r=".85"><stop offset=".55" stop-color="#0B0F0C" stop-opacity="0"/><stop offset="1" stop-color="#0B0F0C" stop-opacity=".18"/></radialGradient></defs><rect x="-24" y="-24" width="${W + 48}" height="${H + 48}" fill="url(#pv)"/>`)
            + `<defs><radialGradient id="pl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${stageAccent}" stop-opacity=".2"/><stop offset=".6" stop-color="${stageAccent}" stop-opacity=".08"/><stop offset="1" stop-color="${stageAccent}" stop-opacity="0"/></radialGradient>`
            + `<radialGradient id="ps" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#05080C" stop-opacity=".26"/><stop offset="1" stop-color="#05080C" stop-opacity="0"/></radialGradient></defs>`
            + `<path d="M${archX} ${archB} V${archY + archW / 2} A${archW / 2} ${archW / 2} 0 0 1 ${archX + archW} ${archY + archW / 2} V${archB} Z" fill="url(#pa)"/>`
            // Visible16: the two inset arch outlines read as a wire
            // doorway with straight verticals ending mid-frame
            // (bakery 3/5 poster). Feathered interior instead: an
            // inner arch filled with radial stage light dissolving
            // at every edge, plus one blurred top arc band — no
            // wire contour, no verticals, type/concept lead.
            + `<defs><radialGradient id="pi" cx=".5" cy=".36" r=".6"><stop offset="0" stop-color="${archCol}" stop-opacity="${warmPale ? '.5' : '.3'}"/><stop offset=".6" stop-color="${archCol}" stop-opacity="${warmPale ? '.3' : '.16'}"/><stop offset="1" stop-color="${archCol}" stop-opacity="0"/></radialGradient>`
            + `<linearGradient id="pf" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${archCol}" stop-opacity="0"/><stop offset=".25" stop-color="${archCol}" stop-opacity=".55"/><stop offset=".75" stop-color="${archCol}" stop-opacity=".55"/><stop offset="1" stop-color="${archCol}" stop-opacity="0"/></linearGradient>`
            + `<filter id="pb" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter></defs>`
            + `<path d="M${inX} ${archB} V${inY + inW / 2} A${inW / 2} ${inW / 2} 0 0 1 ${inX + inW} ${inY + inW / 2} V${archB} Z" fill="url(#pi)"/>`
            + `<path d="M${inX + 12} ${inY + inW / 2} A${inW / 2 - 12} ${inW / 2 - 12} 0 0 1 ${inX + inW - 12} ${inY + inW / 2}" fill="none" stroke="${archCol}" stroke-width="10" stroke-linecap="round" opacity=".13" filter="url(#pb)"/>`
            // Visible15: designed interior ledges inside the arch
            // (bakery 3 lower half was abstract hills under left
            // type) — shelf lines the eye rests on between type
            // and horizon, world colour, behind type/caption.
            // Visible16: ledge strokes fade out at both ends
            // (gradient) instead of ending as hard ruled lines.
            + `<g stroke="url(#pf)" stroke-width="3" stroke-linecap="round"><path d="M${inX + 22} ${H * .485} H${inX + inW - 22}"/><path d="M${inX + 38} ${H * .565} H${inX + inW - 38}"/></g>`
            + `<g fill="${stageAccent}" opacity=".3"><circle cx="${W * .38}" cy="${H * .463}" r="4"/><circle cx="${W * .5}" cy="${H * .463}" r="4.6"/><circle cx="${W * .62}" cy="${H * .463}" r="4"/><circle cx="${W * .44}" cy="${H * .543}" r="3.6"/><circle cx="${W * .56}" cy="${H * .543}" r="3.6"/></g>`
            + `<ellipse cx="${W * .5}" cy="${H * .54}" rx="${W * .4}" ry="${H * .18}" fill="url(#pl)"/>`
            + `<path d="M-24 ${H + 24} V${H * 0.54} Q${W * 0.28} ${H * 0.46} ${W * 0.54} ${H * 0.53} Q${W * 0.79} ${H * 0.46} ${W + 24} ${H * 0.54} V${H + 24} Z" fill="${hillFar}" opacity=".46"/>`
            + `<path d="M-24 ${H + 24} V${H * 0.65} Q${W * 0.3} ${H * 0.57} ${W * 0.56} ${H * 0.64} Q${W * 0.8} ${H * 0.57} ${W + 24} ${H * 0.65} V${H + 24} Z" fill="${hillMid}" opacity=".52"/>`
            + `<path d="M-24 ${H + 24} V${H * 0.76} Q${W * 0.32} ${H * 0.69} ${W * 0.58} ${H * 0.75} Q${W * 0.82} ${H * 0.69} ${W + 24} ${H * 0.76} V${H + 24} Z" fill="${hillNear}" opacity=".56"/>`
            + `<g fill="none" stroke="${stageAccent}" stroke-width="2" stroke-linecap="round"><path d="M-24 ${H * 0.65} Q${W * 0.3} ${H * 0.57} ${W * 0.56} ${H * 0.64} Q${W * 0.8} ${H * 0.57} ${W + 24} ${H * 0.65}" opacity=".14"/><path d="M${W * .06} ${H * .71} Q${W * .32} ${H * .64} ${W * .56} ${H * .7} Q${W * .78} ${H * .645} ${W * .94} ${H * .705}" opacity=".1"/><path d="M-24 ${H * 0.76} Q${W * 0.32} ${H * 0.69} ${W * 0.58} ${H * 0.75} Q${W * 0.82} ${H * 0.69} ${W + 24} ${H * 0.76}" opacity=".12"/><path d="M${W * .08} ${H * .825} Q${W * .34} ${H * .765} ${W * .58} ${H * .815} Q${W * .8} ${H * .77} ${W * .92} ${H * .82}" opacity=".09"/></g>`
            + `<g fill="#E8EEF2">${dots}</g>`
            + `<ellipse cx="${W * .5}" cy="${H * .815}" rx="${W * .34}" ry="${H * .045}" fill="url(#ps)"/></svg>`;
          return { id: `${scene.id}-director-backdrop`, type: 'image', label: 'Director backdrop: poster',
            x: 0, y: 0, width: 100, height: 100, color: world.accent, fontSize: 16, opacity: 1,
            animation: 'fade', delay: 0, animDuration: 0.5, exitAnimation: 'none', zIndex: 9,
            diagram: true, fullBleed: true,
            imageUrl: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) } as CanvasElement;
        })()] : []),
        // Song: LyricMotion typography is the text — no Director
        // eyebrow/headline/body stacked over the lyric line.
        // No meaningful eyebrow for this line = no eyebrow layer
        // at all, never a blank/random one she must delete.
        ...(song || !typeNeeded ? [] : typo.eyebrow ? [eyebrow, headline] : [headline]),
        ...(!song && bodyEl && !modelGrammarScene && typeNeeded ? [bodyEl] : []),
        ...compiledLayers,
        ...(hero ? [{ ...hero, ...zones.subject, zIndex: 10,
          animation: motion.subject.animation, easing: motion.subject.easing,
          loopAnimation: motion.subject.loopAnimation, loopSpeed: motion.subject.loopSpeed,
          exitAnimation: motion.subject.exitAnimation, exitDuration: motion.subject.exitDuration,
          depthMotion: motion.subject.depthMotion,
          motionTracks: rebaseMotionTracks(motion.subject.motionTracks, zones.subject),
          delay: 0.15, animDuration: motion.subject.entranceDuration }] : []),
        ...(subject && !cmp && !grammarSvg ? subjectLayers : []),
        ...cmpElements,
        ...(grammarSvg && modelLine ? [{
          id: `${scene.id}-director-model-${modelLine.grammar}`, type: 'image',
          label: `Director model ${modelLine.grammar}: ${modelLine.value ?? modelLine.items.join(', ') ?? modelLine.subject}`,
          diagram: true, imageUrl: grammarSvg,
          x: aspect === '9:16' ? 6 : 30, y: aspect === '9:16' ? 34 : 22,
          width: aspect === '9:16' ? 88 : 64, height: aspect === '9:16' ? 52 : 66,
          color: emo.accent, fontSize: 16, opacity: 1,
          // Earned grammar art enters like a subject (owner:
          // motion same every scene / almost none) — fade-only
          // on every grammar scene read as static.
          animation: motion.subject.animation === 'fade' ? 'slide-up' : motion.subject.animation,
          easing: motion.subject.easing,
          delay: (realWord(modelLine.cueWord || modelLine.hero) ?? wordTime(scene.caption, modelLine.cueWord || modelLine.hero, scene.duration)),
          animDuration: fitEntranceDuration(0.8, (realWord(modelLine.cueWord || modelLine.hero) ?? wordTime(scene.caption, modelLine.cueWord || modelLine.hero, scene.duration)), scene.duration, motion.exit.subjectSec),
          zIndex: 13, hidden: false,
          // Model-grammar art is the primary drawn subject of
          // its scene; it carries the subject loop like any
          // drawn object, not a frozen fade (owner 9638a16).
          loopAnimation: motion.subject.loopAnimation, loopSpeed: motion.subject.loopSpeed,
          exitAnimation: motion.exit.subjectAnimation, exitDuration: motion.exit.subjectSec,
          motionTracks: rebaseMotionTracks(motion.subject.motionTracks,
            { x: aspect === '9:16' ? 6 : 30, y: aspect === '9:16' ? 34 : 22 }),
        } as CanvasElement] : []),
        // Emotion grades the art itself; scrim keeps type readable
        // over bright busy art (brain decisions, pulseBrain.ts).
        ...(subject && gradeSpec ? [{
          id: `${scene.id}-director-grade`, type: 'image', label: 'Director grade overlay', diagram: true,
          imageUrl: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><rect width="100" height="100" fill="${gradeSpec.color}"/></svg>`)}`,
          x: 0, y: 0, width: 100, height: 100,
          color: gradeSpec.color,
          bgColor: gradeSpec.color,
          fontSize: 16, opacity: gradeSpec.opacity,
          animation: 'fade', delay: 0.1, animDuration: fitEntranceDuration(0.9, 0.1, scene.duration, motion.exit.subjectSec), zIndex: 12, hidden: false,
          // Full-frame effect overlay fades; it never takes the
          // object's slide/rotate exit (whole frame moving).
          exitAnimation: 'fade-out', exitDuration: motion.exit.subjectSec,
        } as CanvasElement] : []),
        ...(!subject && !grammarSvg && (modelLine ? modelLine.grammar === 'concept' : brain.lines[i].concept) ? [{
          id: `${scene.id}-director-concept`, type: 'image', label: `Director subject visual: ${modelLine?.hero || modelLine?.subject || brain.lines[i].concept?.name} concept`, diagram: true,
          imageUrl: featherConceptStage(conceptArtSvg(modelLine?.hero || modelLine?.subject || brain.lines[i].concept!.name, emo.accent === '#5CFFE0' ? '#79B3A0' : emo.accent, // visible9: calm cyan bar under concept art was the loudest thing in frame; rested teal
            luminance(bgA) < 0.38 ? '#EDE3CC' : '#1E2A38'), emo.accent === '#5CFFE0' ? '#79B3A0' : emo.accent), // visible13: concept line-art ink follows world luminance — dark navy sprout was unreadable on dark teal; visible16: stage disc feathered, no slab rim
          // Transparent object in its OWN box (owner verdict:
          // object separate from background, individually editable);
          // square art keeps its designed size inside that box.
          ...(aspect === '9:16' ? { x: 13, y: 41, width: 74, height: 40 } // visible13: below the type stack, ground clear of caption; was centred over type on plain corners
            : aspect === '16:9' ? { x: 47, y: 24, width: 45, height: 64 } // visible13: right of the hero word, smaller than frame-filling, caption clear
            // Square/portrait aspects are the user's choice too: the
            // concept object owns a box below the type with margin,
            // never the full 100×100 frame — a full-frame object
            // slides the whole plane on entrance, fills the frame
            // with no breathing room and eats every stage click.
            : aspect === '4:5' ? { x: 16, y: 40, width: 68, height: 42 }
            : { x: 18, y: 42, width: 64, height: 40 }),
          color: emo.accent, fontSize: 16, opacity: 0.95,
          animation: motion.subject.animation === 'fade' ? 'slide-up' : motion.subject.animation,
          easing: motion.subject.easing,
          delay: (realWord(modelLine?.cueWord || brain.lines[i].concept?.name || '') ?? wordTime(scene.caption, modelLine?.cueWord || brain.lines[i].concept?.name || '', scene.duration)),
          animDuration: fitEntranceDuration(0.9, (realWord(modelLine?.cueWord || brain.lines[i].concept?.name || '') ?? wordTime(scene.caption, modelLine?.cueWord || brain.lines[i].concept?.name || '', scene.duration)), scene.duration, motion.exit.subjectSec),
          zIndex: 11, hidden: false,
          // Concept art is the primary drawn subject here; same
          // living loop as a drawn object (owner 9638a16).
          loopAnimation: motion.subject.loopAnimation, loopSpeed: motion.subject.loopSpeed,
          motionTracks: rebaseMotionTracks(motion.subject.motionTracks,
            aspect === '9:16' ? { x: 13, y: 41 } : aspect === '16:9' ? { x: 47, y: 24 }
              : aspect === '4:5' ? { x: 16, y: 40 } : { x: 18, y: 42 }),
          exitAnimation: motion.exit.subjectAnimation, exitDuration: motion.exit.subjectSec,
        } as CanvasElement] : []),
        ...(scrimOn ? [{
          id: `${scene.id}-director-scrim`, type: 'image', label: 'Director text scrim', diagram: true,
          // Radial feather bed behind the words only: strongest
          // under the type, dissolving to zero at every bed edge.
          // The old blurred rounded rect kept a visible rectangle
          // silhouette behind the hero in played preview.
          imageUrl: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><radialGradient id="tb" cx="44%" cy="46%" r="56%"><stop offset="0" stop-color="${textBed.color}" stop-opacity=".6"/><stop offset=".38" stop-color="${textBed.color}" stop-opacity=".4"/><stop offset=".62" stop-color="${textBed.color}" stop-opacity=".18"/><stop offset=".84" stop-color="${textBed.color}" stop-opacity=".05"/><stop offset="1" stop-color="${textBed.color}" stop-opacity="0"/></radialGradient></defs><ellipse cx="50" cy="50" rx="50" ry="50" fill="url(#tb)"/></svg>`)}`,
          x: textBed.x, y: textBed.y, width: textBed.width, height: textBed.height,
          color: '#07070D', bgColor: '#07070D', fontSize: 16, opacity: textBed.opacity,
          animation: 'fade', delay: Math.max(0.05, motion.heroTiming.eyebrowStartSec - 0.05),
          animDuration: motion.heroTiming.eyebrowDurationSec, zIndex: 19, hidden: false,
          exitAnimation: 'fade-out', exitDuration: motion.exit.typeSec,
        } as CanvasElement] : []),
        // Song dim: lyric typography must read over bright art
        // (played preview: cream lyric vanished on a pale world).
        ...(song ? [{
          id: `${scene.id}-director-song-dim`, type: 'image', label: 'Director song dim', diagram: true,
          imageUrl: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><rect width="100" height="100" fill="#07070D"/></svg>')}`,
          x: 0, y: 0, width: 100, height: 100, color: '#07070D', bgColor: '#07070D',
          fontSize: 16, opacity: 0.42, animation: 'fade', delay: 0, animDuration: 0.5,
          zIndex: 13, hidden: false, exitAnimation: 'none',
        } as CanvasElement] : []),
        ...(motion.particles ? [particleElement(scene.id, motion.particles, 0.2, motion.relation.exitDuration, motion.relation.exitAnimation)] : []),
        ...(!song && !cmp && !modelGrammarScene && motion.graphic ? [graphicElement(scene.id, motion.graphic,
          aspect === '9:16' ? { x: 46, y: 52, width: 50, height: 32 } : { x: 50, y: 40, width: 46, height: 44 },
          (realWord(motion.graphic.cue) ?? wordTime(scene.caption, motion.graphic.cue, scene.duration)), emo.accent, world.soft, motion.relation.exitDuration, motion.relation.exitAnimation)] : []),
        // Payoff/reaction: people in the foreground reacting to the
        // subject — a cheering headline over object-only art was a
        // visible gap. Existing people art, no new rule system.
        ...(!song && !cmp && reactionLine && captionHit && captionHit.kind !== 'people' ? [{
          ...subjectArtElement('people', 'People reacting', `${scene.id}-director-people`,
            world.accent, world.soft,
            // Foreground people zone (visible5): lower-left ground
            // of their own, subject shifted up/right (payoff stage),
            // feet above the caption reserve, clear of the type.
            aspect === '9:16' ? { x: 3, y: 65, width: 46, height: 16.5 }
              : { x: 2.5, y: 51, width: 28, height: 30 },
            null, { variant: seed + i, light }),
          zIndex: 15, animation: 'pop', easing: 'ease-out',
          // Reacting people are living foreground, not a frozen
          // cut-out after the pop (owner 9638a16).
          loopAnimation: 'bob' as const, loopSpeed: motion.subject.loopSpeed,
          delay: realWord('cheered') ?? wordTime(scene.caption, 'cheered', scene.duration),
          animDuration: fitEntranceDuration(0.7, realWord('cheered') ?? wordTime(scene.caption, 'cheered', scene.duration), scene.duration, motion.exit.subjectSec),
          exitAnimation: motion.exit.subjectAnimation, exitDuration: motion.exit.subjectSec,
        } as CanvasElement] : []),
        ...(!song && !cmp && !modelGrammarScene && hasRelation && secondaryHit && !motion.graphic
          ? [{ ...subjectArtElement(secondaryHit.kind, secondaryHit.label, `${scene.id}-director-relation`,
              world.accent, world.soft,
              relationZone(aspect, zones.text),
              null, { treatment: world.treatment, variant: occurrence + seed, light, cue: secondaryHit.cue }),
              zIndex: 15, animation: motion.relation.animation, easing: motion.relation.easing,
              loopAnimation: motion.relation.loopAnimation, loopSpeed: motion.relation.loopSpeed,
              physicsMotion: motion.relation.physicsMotion, depthMotion: motion.relation.depthMotion,
              motionTracks: beatTracks(motion.relation.motionTracks, ...beatArgs(relationBeatLayer!, relationDelay, 1, 0.6)),
              exitAnimation: motion.relation.exitAnimation, exitDuration: motion.relation.exitDuration,
              animDuration: fitEntranceDuration(motion.relation.entranceDuration, relationDelay, scene.duration, motion.relation.exitDuration),
              delay: relationDelay }]
          : []),
        ...(!song && !cmp && !modelGrammarScene && tertiaryHit && !motion.graphic
          ? [{ ...subjectArtElement(tertiaryHit.kind, tertiaryHit.label, `${scene.id}-director-relation-2`,
              world.accent, world.soft,
              tertiaryZone(aspect, zones.text),
              null, { treatment: world.treatment, variant: occurrence + seed + 3, light, cue: tertiaryHit.cue }),
              // Third element moves in its own cast, never in
              // lockstep copy of the relation object.
              zIndex: 14, opacity: 0.92, animation: motion.tertiary.animation, easing: motion.tertiary.easing,
              loopAnimation: motion.tertiary.loopAnimation, loopSpeed: motion.tertiary.loopSpeed,
              depthMotion: motion.tertiary.depthMotion,
              exitAnimation: motion.tertiary.exitAnimation, exitDuration: motion.tertiary.exitDuration,
              motionTracks: beatTracks(undefined, ...beatArgs(tertiaryBeatLayer!, tertiaryDelay, 0.92, 0.45)),
              animDuration: fitEntranceDuration(motion.tertiary.entranceDuration, tertiaryDelay, scene.duration, motion.tertiary.exitDuration),
              delay: tertiaryDelay }]
          : []),
        // Further named things: own transparent layer each,
        // entering on their word, varied entrance/loop, never
        // lockstep with the composed three.
        ...(!song && !cmp && !modelGrammarScene && !motion.graphic
          ? extraHits.map((hit, k) => {
              const delay = wordBeatDelay(scene.caption, hit.cue, scene.duration, realWord(hit.cue));
              const leftText = zones.text.x + zones.text.width / 2 < 50;
              const zone = aspect === '9:16'
                ? { x: k === 0 ? 62 : 8, y: 38, width: 30, height: 18 }
                : { x: k === 0 ? (leftText ? 70 : 10) : (leftText ? 10 : 70), y: 14, width: 20, height: 26 };
              // Extra object moves as what it IS (owner: motion
              // same in every scene) — was pure slot rotation
              // entrance (i+k)%4 / loop (i+k+1)%3 at constant
              // 0.9 speed, faster than the subject's slow breath.
              const own = companionMotionFor({ kind: hit.kind,
                caption: scene.caption,
                avoidEntrance: [motion.subject.animation,
                  motion.relation.animation, motion.tertiary.animation],
                avoidLoop: [motion.subject.loopAnimation,
                  motion.relation.loopAnimation, motion.tertiary.loopAnimation],
                avoidExit: [motion.subject.exitAnimation,
                  motion.relation.exitAnimation, motion.tertiary.exitAnimation],
                still: motion.subject.loopAnimation === 'none' });
              return { ...subjectArtElement(hit.kind, hit.label, `${scene.id}-director-extra-${k + 1}`,
                world.accent, world.soft, zone,
                null, { treatment: world.treatment, variant: occurrence + seed + 5 + k * 3, light, cue: hit.cue }),
                zIndex: 13 - k, opacity: 0.9,
                animation: own.animation,
                easing: own.easing,
                loopAnimation: own.loopAnimation,
                loopSpeed: motion.tertiary.loopSpeed,
                motionTracks: beatTracks(undefined, ...beatArgs(extraBeatLayers[k], delay, 0.9, 0.45)),
                exitAnimation: own.exitAnimation,
                exitDuration: motion.relation.exitDuration,
                animDuration: fitEntranceDuration(motion.relation.entranceDuration, delay, scene.duration, motion.relation.exitDuration),
                delay };
            })
          : []),
      ];
      changed = true;
      next.backgroundImage = undefined;
    }

    // Camera: one eased meaning move per scene; consecutive scenes
    // never share framing (composition change, not static frame).
    {
      // CameraIntelligence cast from the motion director; the
      // measured-descent number shot keeps its downward tilt.
      const mode = typoModeFor(scene.caption,
        typographyPlan(scene.caption, null).hero, environmentLight(scene.caption), i);
      // Model camera wins over the measured-descent tilt too:
      // a model-static grief scene in a numbers script still
      // tilted because the brain structure check ran first.
      const modelCamera = options.modelPlan?.lines.find(l => l.i === i)?.camera;
      const camera = modelCamera
        ? modelCameraPose(modelCamera, i % 2 === 1)
        : structure === 'measured-descent-or-scale' && mode === 'number' && !song
        ? { enabled: true, easing: 'smooth' as const, start: 0, end: 100,
            from: { x: 50, y: 46, zoom: 1.03 }, to: { x: 50, y: 54, zoom: 1.03 } }
        : directedCamera ?? cameraForMeaning(scene.caption, mode, i % 2 === 1);
      // Background never moves (owner 2026-12-24): a scene camera
      // transform moves background + objects together — exactly the
      // whole-frame motion she rejected. Generated scenes therefore
      // carry NO camera motion; movement lives in the separate
      // object layers and the effect layer over the background.
      void camera; void comfortCamera;
      const stillCamera = { enabled: false, easing: 'smooth' as const, start: 0, end: 100,
        from: { x: 50, y: 50, zoom: 1 }, to: { x: 50, y: 50, zoom: 1 } };
      previousCamera = JSON.stringify(stillCamera);
      if (JSON.stringify(scene.cameraMotion) !== JSON.stringify(stillCamera)) changed = true;
      next.cameraMotion = stillCamera as Scene['cameraMotion'];
    }

    // Transition: earned by meaning only (comparison wipe, descent
    // push, reveal zoom, memory blur, chapter dip); otherwise a calm
    // dissolve. No random rotation she never asked for.
    if (song && i > 0 && scene.transitionSource !== 'manual') {
      // Song cuts land on the lyric line change (the beat the
      // singer gives); a dissolve would smear the next line in.
      if (scene.transition !== 'cut') changed = true;
      next.transition = 'cut';
      next.transitionDuration = 0;
      next.transitionSource = 'smart';
      next.transitionReason = 'song: cut on the lyric line';
      previousTransition = 'cut';
    } else if (i > 0 && scene.transitionSource !== 'manual') {
      const transition = options.modelPlan?.lines.find(l => l.i === i)?.transition ?? plan.transition; // model- or meaning-chosen
      previousTransition = transition;
      if (scene.transition !== transition) changed = true;
      next.transition = transition;
      next.transitionDuration = transition === 'cut' ? 0 : Math.min(0.9, Math.max(0.5, plan.transitionDuration ?? 0.7));
      next.transitionSource = 'smart';
      next.transitionReason = options.modelPlan ? `Qwen plan: ${options.modelPlan.lines.find(l => l.i === i)?.role ?? 'scene'} turn` : plan.transitionReason ?? 'clean cut';
    } else if (
      scene.transitionDuration !== undefined &&
      (scene.transitionDuration < 0.2 || scene.transitionDuration > 1.5)
    ) {
      next.transitionDuration = Math.min(1.5, Math.max(0.2, scene.transitionDuration));
      changed = true;
    }
    if (i === 0) previousTransition = next.transition;

    // Layer timing: stagger only the untimed, pull back the late.
    const movable = next.elements.filter(e => !e.hidden && !e.locked && !e.label.startsWith('Repo variety'));
    const untimed = movable.length > 1 && movable.every(e => !(e.delay > 0));
    next.elements = next.elements.map(element => {
      if (element.label.startsWith('Repo variety')) return element;
      const plannedDelay = plan.elements.find(e => e.id === element.id)?.delay;
      if (untimed && !element.hidden && !element.locked && plannedDelay !== undefined) {
        if (plannedDelay !== element.delay) changed = true;
        return { ...element, delay: plannedDelay };
      }
      if (!element.hidden && (element.delay || 0) >= scene.duration) {
        changed = true;
        return { ...element, delay: Math.max(0, +(scene.duration - 0.8).toFixed(3)) };
      }
      return element;
    });

    // NarrationMotion: reveals land on spoken beats (motion
    // engine; captions/durations/sync untouched).
    const narrated = song ? next
      : applyNarrationMotion(next,
          options.modelPlan?.lines.find(l => l.i === i)?.emotion ?? wholeMeanings[i].emotion,
          options.voice, sceneStarts[i]);
    if (narrated !== next) { Object.assign(next, narrated); changed = true; }
    if (changed) enhanced += 1;
    return next;
  });
  // Self-check/repair against captions (PulseCut brain, engines are
  // hands): eyebrow clear of hero, hero few words, no transition
  // repeated three times running, every scene has a visual or
  // honest typography. Repair in place; captions/sync untouched.
  bridged.forEach((sc, i) => {
    const eye = sc.elements.find(e => e.label === 'Director eyebrow');
    const head = sc.elements.find(e => e.type === 'heading');
    if (eye && head && eye.y + eye.height >= head.y) eye.y = Math.max(4, head.y - eye.height - 2.5);
    for (const el of [eye, head]) if (el) {
      el.width = Math.min(el.width, 82);
      el.x = Math.max(9, Math.min(el.x, 91 - el.width));
    }
    if (eye) eye.fontSize = eyebrowFontFor(eye.text ?? '', eye.width, aspect);
    if (head && (head.text ?? '').split(/\s+/).length > 3)
      head.text = (head.text ?? '').split(/\s+/).slice(0, 3).join(' ');
    // Model-directed transitions are exempt: validation already
    // breaks 3x non-cut runs, so a surviving repeat is the
    // model's deliberate sharp cuts — varying the third into a
    // dissolve overrode its decision (brain over model again).
    if (!song && i >= 2 && sc.transition === bridged[i - 1].transition && sc.transition === bridged[i - 2].transition
      && sc.transitionSource !== 'manual'
      && !options.modelPlan?.lines.some(l => l.i === i)) {
      sc.transition = 'cut';
      sc.transitionDuration = 0;
      sc.transitionReason = 'self-check: varied repeated transition';
    }
  });
  // Exit invariant on the FINAL transitions: self-check above
  // may have varied a transition after exits were planned
  // (repeated cuts -> dissolve), which would resurrect the
  // double fade. Reconcile every scene against what follows it.
  const reconciled = bridged.map((sc, i) => reconcileExitWithTransition(sc,
    i + 1 >= bridged.length || song ? 'cut' : bridged[i + 1].transition));
  return { scenes: reconciled, quality: qualityGateSummary(reconciled), enhanced, worldName: world.name, bgmPlan, modelUsed: options.modelPlan?.model ?? null };
}
