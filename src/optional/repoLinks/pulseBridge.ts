import type { CanvasElement, Scene, TransitionType } from '../../types/studio';
import { applyCameraTransitionPlan } from './applyPlan';
import { qualityGateSummary } from './qualityGate';
import { stagedObjectBox, stagedSubjectElements, subjectArtElement, subjectForCaption, subjectsForCaption, type StageGrammar } from './subjectVisual';
import { chooseDesignWorld, eventSfxFor, modelPulseEffectFor, extractMeaning } from './director';
import { applyNarrationMotion, backgroundEffectMotionFor, comfortCamera, companionMotionFor, fitEntranceDuration, fitEyebrowFont, graphicElement, particleElement, planSceneMotion, reactingPeopleMotionFor, motionSeedOf, settingFadeFor, rebaseMotionTracks, reconcileExitWithTransition, snapFrameTime, storyMotionContexts, voiceEnergyIn, voicePauseAfter, voiceWordTime, type VoiceTiming } from './motionDirector';
import { GENERIC_SUBJECT_KINDS, modelBgmPlan, modelCameraPose, modelComparisonRatio, modelGrammarSvg, type ModelArt, type ModelScenePlan } from './qwenModel';
import { understandWholeAudio, type BgmPlan, brainEyebrow, brainHero, emotionGrade, conceptArtSvg, readableEyebrow, contrastRatio, rotateHue, colorDistance, luminance, scrimSvg, bgmPlanFor, bgmGainAt, SECTION_GAIN, metaphorIn, comparisonArtSvg } from './pulseBrain';
import { suppressNewPulseEffects } from '../../utils/pulseSilence';
import {pulseEffectOccurrence,hasOnlyDeniedLocalNamedEffect} from '../../utils/pulseAssertedEffects';
import {spokenWordTime} from '../../utils/pulseSfxDirection';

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
        + `<circle cx="50" cy="52" r="47" fill="url(#concept-stage)"/>${/M50 86V48/.test(svg) ? '<path d="M26 94 Q50 80 74 94 Q50 99 26 94Z" fill="#3A2A1C" stroke="none"/><path d="M34 92 Q50 84 66 92 Q50 96 34 92Z" fill="#5E4632" stroke="none"/>' : `<path d="M26 94 Q50 82 74 94 Q50 99 26 94Z" fill="${accent}" opacity=".2"/>`}`) // visible29: pointed pale plate outline around soil gone — rounded earth mound only
      .replace(/<ellipse cx="50" cy="88" rx="30" ry="4\.5"[^>]*\/>/,
        `<ellipse cx="50" cy="88" rx="35" ry="6" fill="url(#concept-shadow)"/>`)
      // visible23: Patience sprout was thin line over quiet
      // ground — filled leaf bodies, thicker stem backing and
      // two small side sprouts behind the original line art,
      // same box/scale (concept choice/art untouched).
      // visible24: Patience ground was a loud teal horizontal bar
      // (baked M28 86h44 in bright accent) and the sprout read
      // line-led. Bar becomes a soft soil mound with root curves;
      // leaves fill stronger with veins, stem backing thicker —
      // same box/scale, concept choice untouched.
      .replace(/<path d="M28 86h44"[^>]*\/>/,
        `<path d="M32 89 Q50 82 68 89 Q50 93 32 89Z" fill="#5E4632" stroke="none" opacity=".9"/><g fill="#3A2A1C" opacity=".6"><circle cx="38" cy="87" r="1.6"/><circle cx="50" cy="85" r="1.8"/><circle cx="62" cy="87" r="1.6"/><circle cx="44" cy="90" r="1.3"/><circle cx="57" cy="90" r="1.3"/></g><g stroke="#3A2A1C" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".55"><path d="M50 87q-6 4-13 4M50 87q6 4 13 4M50 88v5"/></g>`)
      .replace('<path d="M50 86V48',
        `<path d="M50 60c-10 0-16-7-17-17 10 0 16 6 17 17z" fill="#2E7D5B" opacity=".92"/><path d="M50 48c0-10 6-16 16-17 0 10-6 16-16 17z" fill="#3E9E63" opacity=".95"/><g stroke="#1E5C40" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"><path d="M50 59Q42 52 35 45M50 47Q57 40 64 33"/></g><path d="M50 86V48" stroke="#2E7D5B" stroke-width="6" fill="none" stroke-linecap="round" opacity=".8"/><g stroke="#2E7D5B" stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".75"><path d="M30 88v-9M30 82c-4 0-6-3-6-7 4 0 6 3 6 7zM70 88v-11M70 80c0-4 3-6 7-7 0 4-3 6-7 7z"/></g><path d="M50 86V48`);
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
  ['grow', /^(?:grow|grows|grew|growing|grown|rise|rises|rose|rising|risen|sprout|sprouts|sprouted|bloom|blooms|bloomed|blooming|blossom|blossoms|blossomed|blossoming|expand|expands|expanded|expanding|climb|climbs|climbed|climbing|ascend|ascends|ascended|ascending|soar|soars|soared|swell|swells|swelled|swollen|swelling|double|doubles|doubled|doubling|triple|triples|tripled|tripling|increase|increases|increased|increasing|multiply|multiplies|multiplied|multiplying|fill|fills|filled|filling|brighten|brightens|brightened|brightening|flood|floods|flooded|flooding|overflow|overflows|overflowed|overflowing|improve|improves|improved|improving|widen|widens|widened|widening|spread|spreads|spreading|gather|gathers|gathered|gathering|raise|raises|raised|raising|surge|surges|surged|surging|lengthen|lengthens|lengthened|lengthening|thicken|thickens|thickened|thickening|germinate|germinates|germinated|germinating|erupt|erupts|erupted|erupting|deepen|deepens|deepened|deepening|strengthen|strengthens|strengthened|strengthening|broaden|broadens|broadened|broadening|heighten|heightens|heightened|heightening|flourish|flourishes|flourished|flourishing|thrive|thrives|thrived|throve|thriving|prosper|prospers|prospered|prospering|boom|booms|boomed|booming|ripen|ripens|ripened|ripening|matures|matured|maturing|accelerate|accelerates|accelerated|accelerating|intensify|intensifies|intensified|intensifying|refill|refills|refilled|refilling|promote|promotes|promoted|promoting|graduate|graduates|graduated|graduating|qualify|qualifies|qualified|qualifying|score|scores|scored|scoring|top|tops|topped|topping|exceed|exceeds|exceeded|exceeding|surpass|surpasses|surpassed|surpassing|overtake|overtakes|overtook|overtaken|overtaking|outgrow|outgrows|outgrew|outgrown|outgrowing|outrun|outruns|outran|outrunning|outlast|outlasts|outlasted|outlasting|outnumber|outnumbers|outnumbered|outnumbering|outweigh|outweighs|outweighed|outweighing|outpace|outpaces|outpaced|outpacing)$/],
  ['sink', /^(?:sink|sinks|sank|sinking|sunk|fall|falls|fell|falling|fallen|drop|drops|dropped|descend|descends|descended|descending|collapse|collapses|collapsed|collapsing|shrink|shrinks|shrank|shrunk|shrinking|fade|fades|faded|fading|decline|declines|declined|declining|halve|halves|halved|halving|decrease|decreases|decreased|decreasing|melt|melts|melted|melting|dry|dries|dried|drying|thaw|thaws|thawed|thawing|darken|darkens|darkened|worsen|worsens|worsened|worsening|break|breaks|broke|broken|breaking|narrow|narrows|narrowed|narrowing|thin|thins|thinned|thinning|shatter|shatters|shattered|shattering|snap|snaps|snapped|snapping|crash|crashes|crashed|crashing|lower|lowers|lowered|lowering|tumble|tumbles|tumbled|tumbling|dip|dips|dipped|dipping|recede|recedes|receded|receding|dims|dimmed|dimming|eases|eased|easing|crumble|crumbles|crumbled|crumbling|soften|softens|softened|softening|subside|subsides|subsided|subsiding|wane|wanes|waned|waning|ebbs|ebbed|ebbing|shorten|shortens|shortened|shortening|weaken|weakens|weakened|weakening|dwindle|dwindles|dwindled|dwindling|lessen|lessens|lessened|lessening|diminish|diminishes|diminished|diminishing|reduce|reduces|reduced|reducing|deteriorate|deteriorates|deteriorated|deteriorating|wither|withers|withered|withering|wilt|wilts|wilted|wilting|erode|erodes|eroded|eroding|silt|silts|silted|silting|slow|slows|slowed|slowing|settle|settles|settled|settling|pales|paled|paling|demote|demotes|demoted|demoting|fail|fails|failed|failing|defeat|defeats|defeated|defeating|surrender|surrenders|surrendered|surrendering|convict|convicts|convicted|convicting|sentence|sentences|sentenced|sentencing|fines|fined|fining|tax|taxes|taxed|taxing|pollute|pollutes|polluted|polluting|contaminate|contaminates|contaminated|contaminating|overturn|overturns|overturned|overturning|drain|drains|drained|draining)$/],
  ['vanish', /^(?:disappear|disappears|disappeared|disappearing|vanish|vanishes|vanished|vanishing|gone|empty|empties|emptied|emptying|stop|stops|stopped|stopping|end|ends|ended|ending|close|closes|closed|closing|shut|shuts|shutting|slam|slams|slammed|slamming|die|dies|died|dying|burst|bursts|bursting|explode|explodes|exploded|exploding|burn|burns|burned|burnt|burning|cover|covers|covered|covering|lift|lifts|lifted|lifting|clear|clears|cleared|clearing|pop|pops|popped|popping|disperse|disperses|dispersed|dispersing|evaporate|evaporates|evaporated|evaporating|blanketed|blanketing|dissolve|dissolves|dissolved|dissolving|perish|perishes|perished|perishing|remove|removes|removed|removing|destroy|destroys|destroyed|destroying|demolish|demolishes|demolished|demolishing|ruin|ruins|ruined|ruining|wreck|wrecks|wrecked|wrecking|lose|loses|lost|losing|extinguish|extinguishes|extinguished|extinguishing|depart|departs|departed|departing|exit|exits|exited|exiting|finish|finishes|finished|finishing|cancel|cancels|cancelled|canceled|cancelling|canceling|delete|deletes|deleted|deleting|bury|buries|buried|burying|conceal|conceals|concealed|concealing|dismiss|dismisses|dismissed|dismissing|suspend|suspends|suspended|suspending|expel|expels|expelled|expelling|abandon|abandons|abandoned|abandoning|evacuate|evacuates|evacuated|evacuating|flee|flees|fled|fleeing|retreat|retreats|retreated|retreating|arrest|arrests|arrested|arresting|detain|detains|detained|detaining|imprison|imprisons|imprisoned|imprisoning|ban|bans|banned|banning|prohibit|prohibits|prohibited|prohibiting|forbid|forbids|forbade|forbidden|forbidding|reject|rejects|rejected|rejecting|exclude|excludes|excluded|excluding)$/],
  ['arrive', /^(?:return|returns|returned|returning|arrive|arrives|arrived|arriving|reach|reaches|reached|reaching|enter|enters|entered|entering|come|comes|came|coming|appear|appears|appeared|appearing|open|opens|opened|opening|begin|begins|began|begun|beginning|start|starts|started|starting|light|lights|lit|lighting|wake|wakes|waking|woke|land|lands|landed|landing|dock|docks|docked|docking|heal|heals|healed|healing|recover|recovers|recovered|recovering|revive|revives|revived|reviving|emerge|emerges|emerged|emerging|surface|surfaces|surfaced|surfacing|awaken|awakens|awakened|awakening|build|builds|built|building|make|makes|made|making|create|creates|created|creating|craft|crafts|crafted|crafting|form|forms|formed|forming|assemble|assembles|assembled|assembling|construct|constructs|constructed|constructing|produce|produces|produced|producing|find|finds|found|finding|uncover|uncovers|uncovered|uncovering|unveil|unveils|unveiled|unveiling|reveal|reveals|revealed|revealing|rebuild|rebuilds|rebuilt|rebuilding|reopen|reopens|reopened|reopening|restart|restarts|restarted|restarting|unearth|unearths|unearthed|unearthing|excavate|excavates|excavated|excavating|expose|exposes|exposed|exposing|release|releases|released|releasing|frees|freed|freeing|liberate|liberates|liberated|liberating|allow|allows|allowed|allowing|permit|permits|permitted|permitting|approve|approves|approved|approving|authorise|authorises|authorised|authorising|authorize|authorizes|authorized|authorizing|acquit|acquits|acquitted|acquitting|pardon|pardons|pardoned|pardoning|include|includes|included|including|fund|funds|funded|funding|finance|finances|financed|financing|sponsor|sponsors|sponsored|sponsoring|subsidise|subsidises|subsidised|subsidising|subsidize|subsidizes|subsidized|subsidizing|allocate|allocates|allocated|allocating|grant|grants|granted|granting|launch|launches|launched|launching|cause|causes|caused|causing|trigger|triggers|triggered|triggering|spark|sparks|sparked|sparking|provoke|provokes|provoked|provoking|result|results|resulted|resulting|culminate|culminates|culminated|culminating)$/],
  ['turn', /^(?:turn|turns|turned|turning|cross|crosses|crossed|crossing|leave|leaves|left|leaving|pass|passes|passed|passing|move|moves|moved|moving|change|changes|changed|changing|become|becomes|became|becoming|crack|cracks|cracked|cracking|freeze|freezes|froze|freezing|drift|drifts|drifted|drifting|flow|flows|flowed|flowing|sail|sails|sailed|sailing|roll|rolls|rolled|rolling|scatter|scatters|scattered|scattering|blow|blows|blew|blowing|boil|boils|boiled|boiling|fly|flies|flew|flying|swim|swims|swam|swimming|jump|jumps|jumped|jumping|leap|leaps|leapt|leaping|split|splits|splitting|merge|merges|merged|merging|join|joins|joined|joining|separate|separates|separated|separating|shake|shakes|shook|shaking|rock|rocks|rocked|rocking|tremble|trembles|trembled|trembling|flicker|flickers|flickered|flickering|rustle|rustles|rustled|rustling|flutter|flutters|fluttered|fluttering|walk|walks|walked|walking|run|runs|ran|running|ride|rides|rode|riding|crawl|crawls|crawled|crawling|march|marches|marched|marching|wander|wanders|wandered|wandering|roam|roams|roamed|roaming|stroll|strolls|strolled|strolling|gallop|gallops|galloped|galloping|trot|trots|trotted|trotting|hurry|hurries|hurried|hurrying|rush|rushes|rushed|rushing|dash|dashes|dashed|dashing|race|races|raced|racing|speed|speeds|sped|speeding|creep|creeps|crept|creeping|slide|slides|slid|sliding|glide|glides|glided|gliding|limp|limps|limped|limping|dance|dances|danced|dancing|sway|sways|swayed|swaying|swing|swings|swung|swinging|wave|waves|waved|waving|spin|spins|spun|spinning|rotate|rotates|rotated|rotating|twirl|twirls|twirled|twirling|wobble|wobbles|wobbled|wobbling|glow|glows|glowed|glowing|shine|shines|shone|shining|twinkle|twinkles|twinkled|twinkling|sparkle|sparkles|sparkled|sparkling|pour|pours|poured|pouring|rusts|rusted|rusting|curdle|curdles|curdled|curdling|rots|rotted|rotting|decay|decays|decayed|decaying|steams|steamed|steaming|simmer|simmers|simmered|simmering|sizzle|sizzles|sizzled|sizzling|tighten|tightens|tightened|tightening|loosen|loosens|loosened|loosening|harden|hardens|hardened|hardening|peel|peels|peeled|peeling|greys|greyed|greying|grays|grayed|graying|sours|soured|souring|stales|staled|staling|spoil|spoils|spoiled|spoiling|choke|chokes|choked|choking|ices|iced|icing|stream|streams|streamed|streaming|steadies|steadied|steadying|bark|barks|barked|barking|purr|purrs|purred|purring|chirp|chirps|chirped|chirping|howl|howls|howled|howling|whistle|whistles|whistled|whistling|tick|ticks|ticked|ticking|laugh|laughs|laughed|laughing|cry|cries|cried|crying|cheer|cheers|cheered|cheering|whisper|whispers|whispered|whispering|cluck|clucks|clucked|clucking|ring|rings|rang|ringing|sing|sings|sang|singing|play|plays|played|playing|sound|sounds|sounded|sounding|patter|patters|pattered|pattering|rumble|rumbles|rumbled|rumbling|creak|creaks|creaked|creaking|groan|groans|groaned|groaning|buzz|buzzes|buzzed|buzzing|croak|croaks|croaked|croaking|bleat|bleats|bleated|bleating|neigh|neighs|neighed|neighing|hiss|hisses|hissed|hissing|crackle|crackles|crackled|crackling|giggle|giggles|giggled|giggling|chuckle|chuckles|chuckled|chuckling|sob|sobs|sobbed|sobbing|applaud|applauds|applauded|applauding|shout|shouts|shouted|shouting|wail|wails|wailed|wailing|beat|beats|beating|clap|claps|clapped|clapping|hum|hums|hummed|humming|roar|roars|roared|roaring|growl|growls|growled|growling|squeak|squeaks|squeaked|squeaking|chime|chimes|chimed|chiming|toll|tolls|tolled|tolling|murmur|murmurs|murmured|murmuring|scream|screams|screamed|screaming|yell|yells|yelled|yelling|moan|moans|moaned|moaning|sigh|sighs|sighed|sighing|snore|snores|snored|snoring|cough|coughs|coughed|coughing|sneeze|sneezes|sneezed|sneezing|bang|bangs|banged|banging|knock|knocks|knocked|knocking|gurgle|gurgles|gurgled|gurgling|bubble|bubbles|bubbled|bubbling|dig|digs|dug|digging|paint|paints|painted|painting|sew|sews|sewed|sewn|sewing|harvest|harvests|harvested|harvesting|sell|sells|sold|selling|buy|buys|bought|buying|read|reads|reading|write|writes|wrote|written|writing|measure|measures|measured|measuring|repair|repairs|repaired|repairing|cook|cooks|cooked|cooking|row|rows|rowed|rowing|fished|wash|washes|washed|washing|heat|heats|heated|heating|soak|soaks|soaked|soaking|bend|bends|bent|bending|tie|ties|tied|tying|untie|unties|untied|untying|lays|laid|laying|sweep|sweeps|swept|sweeping|shape|shapes|shaped|shaping|sharpen|sharpens|sharpened|sharpening|splash|splashes|splashed|splashing|smile|smiles|smiled|smiling|cut|cuts|cutting|tear|tears|tore|torn|tearing|rain|rains|rained|raining|snow|snows|snowed|snowing|drizzle|drizzles|drizzled|drizzling|hail|hails|hailed|hailing|thunder|thunders|thundered|thundering|flash|flashes|flashed|flashing|push|pushes|pushed|pushing|pull|pulls|pulled|pulling|throw|throws|threw|thrown|throwing|plant|plants|planted|planting|load|loads|loaded|loading|eat|eats|ate|eaten|eating|drink|drinks|drank|drunk|drinking|feed|feeds|fed|feeding|teach|teaches|taught|teaching|treat|treats|treated|treating|serve|serves|served|serving|catch|catches|caught|catching|pick|picks|picked|picking|collect|collects|collected|collecting|sort|sorts|sorted|sorting|pack|packs|packed|packing|fold|folds|folded|folding|lock|locks|locked|locking|unlock|unlocks|unlocked|unlocking|clean|cleans|cleaned|cleaning|mend|mends|mended|mending|grind|grinds|ground|grinding|weave|weaves|wove|woven|weaving|carve|carves|carved|carving|stitch|stitches|stitched|stitching|give|gives|gave|given|giving|hand|hands|handed|handing|send|sends|sent|sending|offer|offers|offered|offering|lend|lends|lent|lending|share|shares|shared|sharing|deliver|delivers|delivered|delivering|bring|brings|brought|bringing|receive|receives|received|receiving|take|takes|took|taken|taking|show|shows|showed|shown|showing|ask|asks|asked|asking|answer|answers|answered|answering|argue|argues|argued|arguing|call|calls|called|calling|tell|tells|told|telling|say|says|said|saying|promise|promises|promised|promising|warn|warns|warned|warning|thank|thanks|thanked|thanking|greet|greets|greeted|greeting|invite|invites|invited|inviting|question|questions|questioned|questioning|reply|replies|replied|replying|discuss|discusses|discussed|discussing|announce|announces|announced|announcing|explain|explains|explained|explaining|speak|speaks|spoke|spoken|speaking|talk|talks|talked|talking|chat|chats|chatted|chatting|declare|declares|declared|declaring|admit|admits|admitted|admitting|deny|denies|denied|denying|confess|confesses|confessed|confessing|boast|boasts|boasted|boasting|complain|complains|complained|complaining|protest|protests|protested|protesting|plead|pleads|pleaded|pleading|beg|begs|begged|begging|order|orders|ordered|ordering|command|commands|commanded|commanding|request|requests|requested|requesting|suggest|suggests|suggested|suggesting|recommend|recommends|recommended|recommending|mention|mentions|mentioned|mentioning|describe|describes|described|describing|report|reports|reported|reporting|narrate|narrates|narrated|narrating|recite|recites|recited|reciting|chant|chants|chanted|chanting|nod|nods|nodded|nodding|bow|bows|bowed|bowing|point|points|pointed|pointing|stamp|stamps|stamped|stamping|shrug|shrugs|shrugged|shrugging|hang|hangs|hung|hanging|place|places|placed|placing|wrap|wraps|wrapped|wrapping|arrange|arranges|arranged|arranging|stack|stacks|stacked|stacking|lay|plough|ploughs|ploughed|ploughing|plow|plows|plowed|plowing|sow|sows|sowed|sown|sowing|water|waters|watered|watering|milk|milks|milked|milking|chop|chops|chopped|chopping|slice|slices|sliced|slicing|stir|stirs|stirred|stirring|mix|mixes|mixed|mixing|knead|kneads|kneaded|kneading|fry|fries|fried|frying|bake|bakes|baked|baking|roast|roasts|roasted|roasting|scrub|scrubs|scrubbed|scrubbing|rinse|rinses|rinsed|rinsing|wipe|wipes|wiped|wiping|polish|polishes|polished|polishing|dust|dusts|dusted|dusting|prune|prunes|pruned|pruning|thresh|threshes|threshed|threshing|winnow|winnows|winnowed|winnowing|fix|fixes|fixed|fixing|draw|draws|drew|drawn|drawing|knit|knits|knitted|knitting|decorate|decorates|decorated|decorating|restore|restores|restored|restoring|design|designs|designed|designing|pay|pays|paid|paying|earn|earns|earned|earning|spend|spends|spent|spending|save|saves|saved|saving|borrow|borrows|borrowed|borrowing|repay|repays|repaid|repaying|charge|charges|charged|charging|count|counts|counted|counting|visit|visits|visited|visiting|meet|meets|met|meeting|help|helps|helped|helping|remember|remembers|remembered|remembering|forget|forgets|forgot|forgotten|forgetting|choose|chooses|chose|chosen|choosing|learn|learns|learned|learnt|learning|search|searches|searched|searching|win|wins|won|winning|wear|wears|wore|worn|wearing|brush|brushes|brushed|brushing|use|uses|used|using|try|tries|tried|trying|mop|mops|mopped|mopping|iron|irons|ironed|ironing|unpack|unpacks|unpacked|unpacking|churn|churns|churned|churning|grate|grates|grated|grating|squeeze|squeezes|squeezed|squeezing|fan|fans|fanned|fanning|stoke|stokes|stoked|stoking|sculpt|sculpts|sculpted|sculpting|photograph|photographs|photographed|photographing|film|films|filmed|filming|kick|kicks|kicked|kicking|touch|touches|touched|touching|hug|hugs|hugged|hugging|kiss|kisses|kissed|kissing|taste|tastes|tasted|tasting|pat|pats|patted|patting|stroke|strokes|stroked|stroking|grab|grabs|grabbed|grabbing|embrace|embraces|embraced|embracing|tap|taps|tapped|tapping|apologise|apologises|apologised|apologising|apologize|apologizes|apologized|apologizing|forgive|forgives|forgave|forgiven|forgiving|blame|blames|blamed|blaming|refuse|refuses|refused|refusing|accept|accepts|accepted|accepting|welcome|welcomes|welcomed|welcoming|introduce|introduces|introduced|introducing|donate|donates|donated|donating|praise|praises|praised|praising|scold|scolds|scolded|scolding|approach|approaches|approached|approaching|follow|follows|followed|following|chase|chases|chased|chasing|escape|escapes|escaped|escaping|hide|hides|hid|hidden|hiding|drive|drives|drove|driven|driving|cycle|cycles|cycled|cycling|skip|skips|skipped|skipping|dive|dives|dived|dove|diving|float|floats|floated|floating|paddle|paddles|paddled|paddling|steer|steers|steered|steering|meow|meows|meowed|meowing|moo|moos|mooed|mooing|caw|caws|cawed|cawing|coo|coos|cooed|cooing|bray|brays|brayed|braying|trumpet|trumpets|trumpeted|trumpeting|crow|crows|crowed|crowing|baa|baas|baaed|baaing|oink|oinks|oinked|oinking|quack|quacks|quacked|quacking|hoot|hoots|hooted|hooting|twitter|twitters|twittered|twittering|grunt|grunts|grunted|grunting|snort|snorts|snorted|snorting|whinny|whinnies|whinnied|whinnying|cackle|cackles|cackled|cackling|honk|honks|honked|honking|warble|warbles|warbled|warbling|trill|trills|trilled|trilling|yelp|yelps|yelped|yelping|weigh|weighs|weighed|weighing|blink|blinks|blinked|blinking|yawn|yawns|yawned|yawning|stretch|stretches|stretched|stretching|kneel|kneels|knelt|kneeling|lean|leans|leaned|leant|leaning|hammer|hammers|hammered|hammering|drill|drills|drilled|drilling|nail|nails|nailed|nailing|screw|screws|screwed|screwing|glue|glues|glued|gluing|tape|tapes|taped|taping|weld|welds|welded|welding|saws|sawed|sawn|sawing|sand|sands|sanded|sanding|bolt|bolts|bolted|bolting|solder|solders|soldered|soldering|chisel|chisels|chiselled|chiseled|chiselling|chiseling|frown|frowns|frowned|frowning|grin|grins|grinned|grinning|glare|glares|glared|glaring|stare|stares|stared|staring|wink|winks|winked|winking|mutter|mutters|muttered|muttering|mumble|mumbles|mumbled|mumbling|stammer|stammers|stammered|stammering|exclaim|exclaims|exclaimed|exclaiming|interrupt|interrupts|interrupted|interrupting|gasp|gasps|gasped|gasping|scowl|scowls|scowled|scowling|beams|beamed|beaming|rent|rents|rented|renting|book|books|booked|booking|reserve|reserves|reserved|reserving|study|studies|studied|studying|practise|practises|practised|practising|practice|practices|practiced|practicing|rehearse|rehearses|rehearsed|rehearsing|memorise|memorises|memorised|memorising|memorize|memorizes|memorized|memorizing|revise|revises|revised|revising|husk|husks|husked|husking|shell|shells|shelled|shelling|dice|dices|diced|dicing|bathe|bathes|bathed|bathing|dress|dresses|dressed|dressing|comb|combs|combed|combing|shave|shaves|shaved|shaving|bounce|bounces|bounced|bouncing|dribble|dribbles|dribbled|dribbling|irrigate|irrigates|irrigated|irrigating|weed|weeds|weeded|weeding|transplant|transplants|transplanted|transplanting|board|boards|boarded|boarding|alight|alights|alighted|alighting|embark|embarks|embarked|embarking|disembark|disembarks|disembarked|disembarking|breathe|breathes|breathed|breathing|shiver|shivers|shivered|shivering|faint|faints|fainted|fainting|sweat|sweats|sweated|sweating|pant|panted|panting|queue|queues|queued|queueing|queuing|underline|underlines|underlined|underlining|highlight|highlights|highlighted|highlighting|circle|circles|circled|circling|mark|marks|marked|marking|drip|drips|dripped|dripping|leak|leaks|leaked|leaking|spill|spills|spilled|spilt|spilling|trickle|trickles|trickled|trickling|flock|flocks|flocked|flocking|unplug|unplugs|unplugged|unplugging|annotate|annotates|annotated|annotating|footnote|footnotes|footnoted|footnoting|type|types|typed|typing|print|prints|printed|printing|copy|copies|copied|copying|sign|signs|signed|signing|list|lists|listed|listing|note|notes|noted|noting|email|emails|emailed|emailing|phone|phones|phoned|phoning|text|texts|texted|texting|file|files|filed|filing|seal|seals|sealed|sealing|post|posts|posted|posting|mail|mails|mailed|mailing|examine|examines|examined|examining|inspect|inspects|inspected|inspecting|check|checks|checked|checking|test|tests|tested|testing|grade|grades|graded|grading|assess|assesses|assessed|assessing|evaluate|evaluates|evaluated|evaluating|scan|scans|scanned|scanning|diagnose|diagnoses|diagnosed|diagnosing|vaccinate|vaccinates|vaccinated|vaccinating|bandage|bandages|bandaged|bandaging|cure|cures|cured|curing|prescribe|prescribes|prescribed|prescribing|inject|injects|injected|injecting|nurse|nurses|nursed|nursing|operate|operates|operated|operating|tidy|tidies|tidied|tidying|store|stores|stored|storing|season|seasons|seasoned|seasoning|garnish|garnishes|garnished|garnishing|patch|patches|patched|patching|embroider|embroiders|embroidered|embroidering|nest|nests|nested|nesting|hatch|hatches|hatched|hatching|graze|grazes|grazed|grazing|hunt|hunts|hunted|hunting|swarm|swarms|swarmed|swarming|perch|perches|perched|perching|burrow|burrows|burrowed|burrowing|forage|forages|foraged|foraging|peck|pecks|pecked|pecking|travel|travels|travelled|traveled|travelling|traveling|journey|journeys|journeyed|journeying|tour|tours|toured|touring|commute|commutes|commuted|commuting|migrate|migrates|migrated|migrating|celebrate|celebrates|celebrated|celebrating|marry|marries|married|marrying|bargain|bargains|bargained|bargaining|negotiate|negotiates|negotiated|negotiating|invest|invests|invested|investing|hire|hires|hired|hiring|fire|fires|fired|firing|elect|elects|elected|electing|vote|votes|voted|voting|fasten|fastens|fastened|fastening|unfasten|unfastens|unfastened|unfastening|button|buttons|buttoned|buttoning|unbutton|unbuttons|unbuttoned|unbuttoning|zip|zips|zipped|zipping|unzip|unzips|unzipped|unzipping|lace|laces|laced|lacing|thread|threads|threaded|threading|braid|braids|braided|braiding|buckle|buckles|buckled|buckling|unbuckle|unbuckles|unbuckled|unbuckling|strap|straps|strapped|strapping|rescue|rescues|rescued|rescuing|protect|protects|protected|protecting|defend|defends|defended|defending|attack|attacks|attacked|attacking|guard|guards|guarded|guarding|shield|shields|shielded|shielding|shelter|shelters|sheltered|sheltering|download|downloads|downloaded|downloading|upload|uploads|uploaded|uploading|install|installs|installed|installing|perform|performs|performed|performing|act|acts|acted|acting|compose|composes|composed|composing|directs|directed|directing|edit|edits|edited|editing|record|records|recorded|recording|translate|translates|translated|translating|summarise|summarises|summarised|summarising|summarize|summarizes|summarized|summarizing|fertilise|fertilises|fertilised|fertilising|fertilize|fertilizes|fertilized|fertilizing|spray|sprays|sprayed|spraying|compost|composts|composted|composting|mulch|mulches|mulched|mulching|graft|grafts|grafted|grafting|pollinate|pollinates|pollinated|pollinating|shear|shears|sheared|shearing|manure|manures|manured|manuring|calculate|calculates|calculated|calculating|estimate|estimates|estimated|estimating|survey|surveys|surveyed|surveying|total|totals|totalled|totalling|totaled|totaling|average|averages|averaged|averaging|dilute|dilutes|diluted|diluting|filter|filters|filtered|filtering|purify|purifies|purified|purifying|distil|distils|distill|distills|distilled|distilling|ferment|ferments|fermented|fermenting|pickle|pickles|pickled|pickling|smoke|smokes|smoked|smoking|bottle|bottles|bottled|bottling|canned|canning|label|labels|labelled|labelling|labeled|labeling|crate|crates|crated|crating|budget|budgets|budgeted|budgeting|audit|audits|audited|auditing|invoice|invoices|invoiced|invoicing|insure|insures|insured|insuring|licence|licences|license|licenses|licensed|licensing|register|registers|registered|registering|enrol|enrols|enroll|enrolls|enrolled|enrolling|discharge|discharges|discharged|discharging|refer|refers|referred|referring|dye|dyes|dyed|dyeing|pave|paves|paved|paving|plaster|plasters|plastered|plastering|whitewash|whitewashes|whitewashed|whitewashing|varnish|varnishes|varnished|varnishing|stain|stains|stained|staining|resurface|resurfaces|resurfaced|resurfacing|tile|tiles|tiled|tiling|retile|retiles|retiled|retiling|fit|fits|fitted|fitting|connect|connects|connected|connecting|wire|wires|wired|wiring|plumb|plumbs|plumbed|plumbing|brick|bricks|bricked|bricking|cement|cements|cemented|cementing|replant|replants|replanted|replanting|repaint|repaints|repainted|repainting|rewrite|rewrites|rewrote|rewritten|rewriting|repave|repaves|repaved|repaving|recharge|recharges|recharged|recharging|reconnect|reconnects|reconnected|reconnecting|rewire|rewires|rewired|rewiring|unfold|unfolds|unfolded|unfolding|unwrap|unwraps|unwrapped|unwrapping|untangle|untangles|untangled|untangling|scrape|scrapes|scraped|scraping|unload|unloads|unloaded|unloading|pile|piles|piled|piling|air|airs|aired|airing|level|levels|levelled|levelling|leveled|leveling|smooth|smooths|smoothed|smoothing|hem|hems|hemmed|hemming|latch|latches|latched|latching|knot|knots|knotted|knotting|organise|organises|organised|organising|organize|organizes|organized|organizing|trim|trims|trimmed|trimming|train|trains|trained|training|coach|coaches|coached|coaching|distribute|distributes|distributed|distributing|trade|trades|traded|trading|support|supports|supported|supporting|assist|assists|assisted|assisting|select|selects|selected|selecting|award|awards|awarded|awarding|reward|rewards|rewarded|rewarding|honour|honours|honoured|honouring|honor|honors|honored|honoring|appoint|appoints|appointed|appointing|transfer|transfers|transferred|transferring|rank|ranks|ranked|ranking|rate|rates|rated|rating|certify|certifies|certified|certifying|surround|surrounds|surrounded|surrounding|occupy|occupies|occupied|occupying|invade|invades|invaded|invading|conquer|conquers|conquered|conquering|capture|captures|captured|capturing|seize|seizes|seized|seizing|trap|traps|trapped|trapping|ambush|ambushes|ambushed|ambushing|raid|raids|raided|raiding|besiege|besieges|besieged|besieging|fight|fights|fought|fighting|resist|resists|resisted|resisting|strike|strikes|struck|striking|hit|hits|hitting|drag|drags|dragged|dragging|block|blocks|blocked|blocking|accuse|accuses|accused|accusing|sue|sues|sued|suing|prosecute|prosecutes|prosecuted|prosecuting|govern|governs|governed|governing|manage|manages|managed|managing|represent|represents|represented|representing|recycle|recycles|recycled|recycling|reuse|reuses|reused|reusing|preserve|preserves|preserved|preserving|conserve|conserves|conserved|conserving|appeal|appeals|appealed|appealing|challenge|challenges|challenged|challenging|dispute|disputes|disputed|disputing|uphold|upholds|upheld|upholding|anchor|anchors|anchored|anchoring|park|parks|parked|parking|tow|tows|towed|towing|moor|moors|moored|mooring|dam|dams|dammed|damming|divert|diverts|diverted|diverting|dredge|dredges|dredged|dredging|renovate|renovates|renovated|renovating|map|maps|mapped|mapping|chart|charts|charted|charting|monitor|monitors|monitored|monitoring|track|tracks|tracked|tracking|forecast|forecasts|forecasted|forecasting|host|hosts|hosted|hosting|accompany|accompanies|accompanied|accompanying|escort|escorts|escorted|escorting|mentor|mentors|mentored|mentoring|guide|guides|guided|guiding|lead|leads|led|leading|program|programs|programme|programmes|programmed|programming|code|codes|coded|coding|debug|debugs|debugged|debugging|update|updates|updated|updating|broadcast|broadcasts|broadcasted|broadcasting|publish|publishes|published|publishing|decide|decides|decided|deciding|plan|plans|planned|planning|agree|agrees|agreed|agreeing|disagree|disagrees|disagreed|disagreeing|prefer|prefers|preferred|preferring|lease|leases|leased|leasing|charter|charters|chartered|chartering|sublet|sublets|subletting|mortgage|mortgages|mortgaged|mortgaging|pawn|pawns|pawned|pawning)$/],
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
  // Audible activity and the progressive forms of the
  // change families belong here too (probe 2026-12-24: "the
  // dog barked", "the children laughed", "the bell rang",
  // "the market was closing", "the ferry was returning",
  // "the gate was opening" all answered nothing — the layer
  // sat still through the line's own sound and its ongoing
  // change, while "was sinking / were rising" already
  // answered). Noun spellings after a determiner ("the ring",
  // "a cry", "the beat") and closing/opening compounds
  // ("closing time", "opening day") are guarded below.
  // Everyday work verbs belong here too (probe 2026-12-24:
  // "the workers dug the well", "he built a house", "they
  // painted the boat", "she sewed a shirt", "the farmer
  // harvested the rice", "he rowed the boat", "the women
  // washed clothes", "he lifted the sack" all answered
  // nothing — the layer sat still through the line's own
  // work, while the audible/locomotion rounds had covered
  // sound and travel). Building arrives the thing built;
  // the rest turn the patient it is done to (ownership in
  // beatsForLayer). Noun spellings ("the paint", "the
  // harvest", "the cook", "a row of houses", "the building",
  // "palm leaves", "tears of joy") are guarded below, and
  // stillness (slept/rested/waited) stays silent.
  // Handling/craft/care verbs belong here too (probe
  // 2026-12-24: "she pushed the cart", "he pulled the
  // rope", "the farmer planted the seedlings", "workers
  // loaded the sacks", "the children ate the mangoes", "she
  // folded the clothes", "he locked the gate", "she wove
  // the cloth", "he carved the wood" all answered nothing
  // — the layer sat still through the line's own handling
  // of its thing, while digging/painting/washing already
  // answered). The patient it is done to owns the beat
  // (ownership in beatsForLayer). Bare carry stays silent
  // transport, and holding is a state, not a change. Noun
  // spellings ("the plant grew", "the catch filled", "the
  // ground shook", "clean energy") and idioms ("pushed her
  // luck", "threw a party", "ate his words", "fed up") are
  // guarded below.
  // Transfer verbs belong here too (probe 2026-12-24: "she
  // gave the letter to the postman", "he handed her the
  // basket", "she sent the parcel to the village", "she
  // received the letter", "he took the basket from the
  // shelf" all answered nothing — the thing changing hands,
  // the line's whole event, sat still while pushing/folding
  // it already answered). The thing given owns the beat,
  // never the recipient (ownership in beatsForLayer, both
  // "gave the letter to the postman" and "gave the postman
  // the letter"). Idioms ("gave up", "gave a speech", "took
  // a photo", "passed the exam") and noun spellings ("her
  // hand shook", "the pass opened", "the show began") are
  // guarded below; passing away vanishes, it does not turn.
  // Speech/communication verbs belong here too (probe
  // 2026-12-24: "she asked the boatman", "he answered the
  // teacher", "he told the story", "she warned the farmers",
  // "she explained the map" all answered nothing — the layer
  // sat still through the line's own speaking, while
  // shouting/whispering/laughing already answered). The
  // person or thing spoken to/about owns the beat, never a
  // prepositional neighbour (ownership in beatsForLayer);
  // telling/promising name recipient and thing in either
  // order like transfer. Noun spellings ("the call came",
  // "her answer surprised", "the question rose") are guarded
  // below; calling off a thing vanishes it (phrasal below).
  // Gesture and placement verbs belong here too (probe
  // 2026-12-25: "she nodded to the boatman", "he bowed
  // before the teacher", "she pointed at the lighthouse",
  // "she hung the lantern on the wall", "he placed the
  // basket on the table", "workers stacked the sacks" all
  // answered nothing — the layer sat still through the
  // line's own gesture and putting-down, while waving and
  // laying already answered). The person/thing gestured to
  // and the thing placed own the beat (ownership in
  // beatsForLayer); removing a thing vanishes it (vanish
  // family above). Hanging/laying as a state ("the picture
  // hung on the wall", "the boat lay beside the jetty") and
  // noun spellings ("the place filled", "a nod answered")
  // are guarded below; nodding off sinks, bowing out and
  // taking a picture down vanish (phrasals below). Bare
  // put/set stay out: established controls keep "put out
  // her hand / the book" and "set the table" silent — only
  // their phrasals (put out/down, set out/in, sun set)
  // answer.
  // Farm/kitchen/cleaning work belongs here too (probe
  // 2026-12-25: "the farmer ploughed the field", "she sowed
  // the seeds", "he watered the plants", "she milked the
  // cow", "he chopped the onions", "she stirred the curry",
  // "he scrubbed the floor", "she rinsed the rice", "he
  // wiped the table" all answered nothing — the layer sat
  // still through the line's own daily work, while digging/
  // painting/washing already answered). The patient owns
  // the beat (ownership in beatsForLayer). Bare water/milk/
  // dust are usually the noun ("poured water", "swept
  // dust") and answer only with a plain object after them;
  // other noun spellings ("the plough", "a slice", "the
  // sow") and idioms ("watered down the story", "stirred
  // up trouble", "milked the crowd") are guarded below.
  // Wiping a thing OUT destroys it (phrasal below).
  // Making/destroying/mending belongs here too (probe
  // 2026-12-25: "she made a clay pot", "the workers created
  // a road", "the flood destroyed the bridge", "he fixed
  // the gate", "she drew a boat", "she knitted a shawl",
  // "they restored the temple" all answered nothing — the
  // layer sat still through the line's own making and
  // unmaking, while building/shaping/mending/breaking
  // already answered). A thing made arrives like a thing
  // built; a thing destroyed vanishes; fixing/drawing/
  // knitting/decorating/restoring turn their patient
  // (ownership in beatsForLayer). Idioms ("made up her
  // mind", "made a decision", "destroyed her hopes",
  // "fixed her eyes on the boat", "drew a conclusion") and
  // noun spellings ("the form", "her craft", "the design")
  // are guarded below.
  // Money and social/cognition verbs belong here too (probe
  // 2026-12-25: "she paid the boatman", "he earned money",
  // "they spent the savings", "she counted the coins", "she
  // visited her grandmother", "he met the teacher", "they
  // helped the farmers", "she chose the seeds", "he
  // remembered the road" all answered nothing — and "she
  // repaid the loan after harvest" turned the noun harvest
  // instead). The thing paid/counted/chosen and the person
  // visited/met/helped own the beat (ownership in
  // beatsForLayer); paying is ditransitive like giving.
  // Idioms ("paid attention", "spent time", "counted on
  // her", "met the deadline", "helped themselves") and noun
  // spellings ("the pay", "the visit", "after harvest") are
  // guarded below. Owing is a state, not an event, and
  // stays silent, and deciding to do a thing is intention
  // (established controls keep "decided to leave" silent).
  // Finding/losing/winning/wearing/using belong here too
  // (probe 2026-12-25: "she searched for the key", "he
  // found the coin", "they lost the boat", "she won the
  // prize", "she wore the blue sari", "she brushed her
  // hair", "he used the old pump", "she put on her shawl"
  // all answered nothing — the layer sat still through
  // the line's own finding and handling, while catching/
  // throwing/drinking already answered). A thing found
  // arrives, a thing lost vanishes, the rest turn their
  // patient (ownership in beatsForLayer); wearing out and
  // using up vanish their thing (phrasals below). Idioms
  // ("lost her temper", "won her heart", "found time",
  // "used to sing", "tried to leave", "wore a smile") and
  // noun spellings ("the search", "the brush", "the use",
  // "the lost boat") are guarded below. Holding/carrying/
  // waiting/sleeping stay silent states, as before.
  // Home/kitchen/image work belongs here too (probe
  // 2026-12-25: "she mopped the floor", "he ironed the
  // shirt", "she unpacked the suitcase", "he churned the
  // curd", "she grated the coconut", "he squeezed the
  // lemon", "she fanned the fire", "he sculpted the clay",
  // "she photographed the sunset", "he filmed the
  // festival" all answered nothing — the layer sat still
  // through the line's own daily work, while sweeping/
  // washing/packing/drawing already answered).
  // Extinguishing a candle vanishes it (vanish family
  // above); the rest turn their patient (ownership in
  // beatsForLayer). Noun spellings ("the iron", "the mop",
  // "the film", "a fan", "iron gate", "film festival") and
  // idioms ("ironed out the differences", "fanned the
  // anger", "grated on her nerves", "extinguished her
  // hope") are guarded below.
  // Contact verbs belong here too (probe 2026-12-25: "she
  // kicked the ball", "he touched the wet paint", "she
  // hugged her daughter", "he kissed the baby", "she tasted
  // the soup", "he patted the dog", "she stroked the cat",
  // "he grabbed the rope", "she embraced her mother", "he
  // tapped the window" all answered nothing — the layer sat
  // still through the line's own contact, while pushing/
  // knocking/shaking already answered). The thing or person
  // contacted owns the beat (ownership in beatsForLayer).
  // Idioms ("kicked the habit", "touched her heart",
  // "tasted success", "grabbed her attention", "embraced
  // change", "tapped into savings") and noun spellings
  // ("a touch", "the tap", "a stroke of luck") are guarded
  // below. Holding stays a silent state, as before.
  // Social-response verbs belong here too (probe
  // 2026-12-25: "she apologised to the teacher", "he
  // forgave his brother", "they blamed the boatman", "she
  // refused the money", "he accepted the letter", "they
  // welcomed the visitors", "she introduced the singer",
  // "he donated the books", "she praised the children",
  // "he scolded the boys" all answered nothing — the layer
  // sat still through the line's own social act, while
  // thanking/greeting/inviting already answered). The
  // person or thing responded to owns the beat (ownership
  // in beatsForLayer; apologising aims through "to" like a
  // gesture, donating/forgiving name recipient and thing
  // in either order like transfer). Refusing TO do a thing
  // and accepting defeat/fate move no layer, and noun
  // spellings ("the welcome", "her praise") are guarded
  // below.
  // Movement verbs belong here too (probe 2026-12-25: "she
  // approached the gate", "the dog followed the children",
  // "the cat chased the mouse", "the goat escaped from the
  // pen", "she hid behind the tree", "he drove the bus",
  // "she cycled to school", "the children skipped across
  // the yard", "the frog dived into the pond", "the leaf
  // floated on the water", "he paddled the canoe", "she
  // steered the boat" all answered nothing — the layer sat
  // still through the line's own movement, while walking/
  // running/swimming already answered). The mover owns the
  // beat, except a driven/paddled/steered vehicle, which is
  // the thing that moves (ownership in beatsForLayer);
  // chasing away still vanishes the chased thing (phrasal
  // above). Idioms ("approached the problem", "followed
  // the rules", "chased his dreams", "escaped poverty",
  // "hid his feelings", "drove her mad", "skipped lunch",
  // "dived into the book", "floated an idea", "steered the
  // conversation") and noun spellings ("the chase", "a
  // dive", "the following morning") are guarded below.
  // Animal/vehicle sound verbs belong here too (probe
  // 2026-12-25: "the cat meowed", "the cow mooed", "the crow
  // cawed", "the pigeons cooed", "the donkey brayed", "the
  // elephant trumpeted", "the rooster crowed", "the duck
  // quacked", "the owl hooted", "the hens cackled", "the bus
  // honked at the crossing" all answered nothing — or, for
  // the bus, the noun crossing turned instead — while
  // barking/purring/croaking already answered). The sounding
  // animal/vehicle owns the beat; honking a horn turns the
  // horn (ownership in beatsForLayer). Boasting idioms
  // ("crowed about his victory", "trumpeted her success",
  // "honked his nose") and noun spellings ("the crow sat",
  // "a hoot of laughter", "the moo of the cow", "at the
  // crossing") are guarded below.
  // Departure/finish/reveal/weighing and body verbs belong
  // here too (probe 2026-12-25: "the bird ascended", "she
  // exited the hall", "the train departed", "he finished
  // the work", "she uncovered the basket", "he weighed the
  // rice", "she blinked/yawned", "he stretched his arms",
  // "she knelt", "he leaned against the wall" all answered
  // nothing, while entering/arriving/beginning/covering/
  // measuring/nodding already answered). Ascending grows
  // the mover; departing/exiting/finishing vanish the
  // leaver or the finished thing; uncovering/revealing
  // arrives the revealed thing; weighing turns its patient
  // and body verbs turn their person (ownership in
  // beatsForLayer — the station/hall/wall never owns it).
  // Idioms ("weighed his options", "stretched the truth",
  // "leaned on her friend for help") and noun spellings
  // ("the exit", "the finish line", "a stretch of road")
  // are guarded below. Sitting/standing/sleeping/waiting
  // stay silent states, as before.
  // Tool-work verbs belong here too (probe 2026-12-25:
  // "he hammered the nail", "she drilled the board", "he
  // nailed the picture", "she screwed the hinge", "he glued
  // the paper", "she taped the box", "he welded the gate",
  // "she sawed the plank", "he sanded the chair" all
  // answered nothing, while polishing/carving/fixing
  // already answered). The thing worked on owns the beat
  // (ownership in beatsForLayer); a bolting horse/person
  // keeps its own beat, only a bolted door is a patient.
  // Bare "saw" stays out — it is usually seeing. Idioms
  // ("hammered home the point", "nailed the interview",
  // "screwed up", "glued to the screen", "welded the team
  // together") and noun spellings ("the hammer", "nail
  // polish", "sand covered the path") are guarded below.
  // Expression and low-speech verbs belong here too (probe
  // 2026-12-25: "she frowned at the letter", "he grinned at
  // the children", "she glared/stared/winked", "he muttered/
  // mumbled/stammered", "she exclaimed/gasped", "he
  // interrupted the teacher", "she scowled/beamed" all
  // answered nothing, while smiling/laughing/whispering/
  // shouting already answered). The person or thing the
  // expression aims at, the words mumbled and the person
  // interrupted own the beat (ownership in beatsForLayer).
  // Bare "beam" stays out — it is usually the noun. Idioms
  // ("frowned upon", a light "winking out", a "glaring
  // mistake", a "staring contest") and noun spellings ("the
  // frown", "her grin", "a stare") are guarded below.
  // Booking, study, kitchen-prep, care, play and farm
  // patient verbs belong here too (probe 2026-12-25: "she
  // rented a room", "he booked a ticket", "she reserved a
  // seat", "she studied the map", "he practised the song",
  // "they rehearsed the play", "she husked the coconut",
  // "he shelled the peas", "she bathed the baby", "he
  // dressed the child", "she combed her hair", "he bounced/
  // dribbled the ball", "she irrigated the field", "he
  // weeded the garden" all answered nothing, while reading/
  // learning/chopping/brushing/planting already answered).
  // The thing booked, studied, prepared, cared for, played
  // with or tended owns the beat (ownership in
  // beatsForLayer); cancelling vanishes the cancelled
  // thing. Idioms ("weeded out", "bounced a cheque",
  // "bathed in light", "reserved judgement") and noun
  // compounds ("the booking office", "her study", "dress
  // rehearsal") are guarded below.
  // Boarding/alighting and body-state verbs belong here
  // too (probe 2026-12-25: "she boarded the ferry", "he
  // alighted from the train", "they embarked on the boat",
  // "she disembarked at the jetty", "she breathed slowly",
  // "he shivered in the cold", "she fainted in the heat",
  // "he sweated in the sun", "he panted after the run" all
  // answered nothing, while trembling/gasping/shaking
  // already answered). Their owner is the mover/person
  // (the clause subject in beatsForLayer), never the
  // vehicle boarded or a prepositional neighbour; a
  // boarded ferry in the passive keeps its subject beat.
  // Idioms ("boarded up the windows", "embarked on a
  // project", "breathed his last", a light set alight)
  // and noun/adjective spellings ("the boarding house",
  // "a faint light", "the sweat", "a shiver") are guarded
  // below. Bare "pants" stays out — it is usually
  // clothing.
  // Everyday small events belong here too (probe
  // 2026-12-25: "children queued at the counter", "she
  // underlined the sentence", "water dripped from the
  // tap", "the roof leaked", "she spilled the milk", "the
  // birds flocked to the tree" all answered nothing, while
  // boarding/ticking/crossing already answered). The
  // queueing/flocking/dripping thing owns the beat; the
  // thing underlined/highlighted/circled/marked/spilled
  // owns it as patient (ownership in beatsForLayer).
  // Getting/stepping/hopping aboard, lining up and
  // switching/plugging a device are phrasals below, so
  // their bare verbs enact nothing. Idioms ("underlined
  // the importance", "the news leaked", "spilled the
  // secret", a noun "queue/flock/drip") are guarded below.
  // Document and message work belongs here too (probe
  // 2026-12-25: "she annotated the page", "she typed the
  // letter", "he printed the report", "she copied the
  // notes", "he signed the form", "she listed the names",
  // "he noted the address", "she emailed the teacher", "he
  // phoned the clinic", "she texted her sister", "he filed
  // the papers", "he sealed the envelope", "she posted the
  // letter", "he mailed the parcel" all answered nothing,
  // while writing/reading/marking/stamping already
  // answered). The document worked on, and the person
  // emailed/phoned/texted, own the beat (ownership in
  // beatsForLayer). Noun spellings ("the type of boat",
  // "a print dress", "the sign board", "her notes", "the
  // phone rang", "a text message", "the post office", "the
  // seal swam") and idioms ("signed up for the class",
  // "sealed her fate", "filed for divorce") are guarded
  // below.
  // Assessment and medical/care patient verbs belong here
  // too (probe 2026-12-25: "the doctor examined the
  // child", "she tested the water", "he graded the
  // papers", "they vaccinated the children", "she
  // bandaged the wound", "the medicine cured the fever",
  // "she checked the ticket", "he inspected the bridge",
  // "she prescribed the medicine", "they operated on the
  // child" all answered nothing, while treating/measuring/
  // weighing/marking already answered). The person or
  // thing examined, tested, graded, vaccinated, bandaged,
  // cured or operated on owns the beat (ownership in
  // beatsForLayer; prescribing/injecting name recipient
  // and medicine in either order like transfer). Noun
  // spellings ("the test", "a grade", "the cure", "a
  // bandage", "the nurses") and idioms ("tested her
  // patience", "cured her loneliness", "nursed a grudge",
  // "checked in") are guarded below.
  // Home, kitchen and craft patient verbs belong here too
  // (probe 2026-12-25: "she tidied the room", "he stored
  // the grain", "she seasoned the curry", "he garnished
  // the dish", "she patched the net", "she embroidered the
  // cloth" all answered nothing, while cleaning/cooking/
  // mending/decorating already answered). The room, grain,
  // curry, dish, net or cloth worked on owns the beat
  // (ownership in beatsForLayer). Noun/adjective spellings
  // ("a tidy room", "the store", "the season", "the
  // garnish", "a patch of land") and idioms ("seasoned her
  // words", "embroidered the story", "patched things up")
  // are guarded below.
  // Animal-life verbs belong here too (probe 2026-12-25:
  // "birds nested in the tree", "the eggs hatched", "cows
  // grazed in the field", "the owl hunted mice", "bees
  // swarmed around the hive", "birds perched on the wire",
  // "rabbits burrowed under the fence", "goats foraged on
  // the hill", "hens pecked the grain" all answered
  // nothing, while animal sounds and movement already
  // answered). The animal (or eggs) owns the beat, except
  // hatching/hunting/pecking, whose patient owns it like
  // contact work (ownership in beatsForLayer). Noun
  // spellings ("the nest", "a swarm", "the hunt") and
  // idioms ("hatched a plan", "hunted for answers",
  // "pecked her cheek") are guarded below.
  // Journey and life-event verbs belong here too (probe
  // 2026-12-25: "families travelled to the island", "she
  // journeyed across the hills", "they toured the old
  // fort", "workers commuted to the city", "birds
  // migrated south", "villagers celebrated the harvest",
  // "Tara married Mina" all answered nothing, while
  // walking/riding/cheering already answered). The mover
  // or celebrating/marrying person owns the beat, not the
  // place toured or the harvest celebrated (default subject
  // ownership in beatsForLayer). Noun spellings ("the
  // journey", "the tour", "the commute") and figurative
  // uses ("news travelled fast", "married to her work",
  // "commuted her sentence") are guarded below.
  // Market, work and civic verbs belong here too (probe
  // 2026-12-25: "she bargained with the seller", "they
  // negotiated the fare", "he invested the savings", "the
  // factory hired/fired workers", "villagers elected Tara",
  // "villagers voted for Tara" all answered nothing, while
  // buying/selling/paying/choosing already answered). The
  // fare, savings, workers or person elected/voted for own
  // the beat as patient; bargaining/negotiating WITH a
  // person, investing IN a thing and voting IN an election
  // keep the actor as owner (ownership in beatsForLayer).
  // Noun spellings ("the bargain", "the vote", "the fire",
  // "votes filled the box") and idioms ("elected to stay",
  // "voted with her feet", "invested in hope", "fired
  // questions") are guarded below.
  // Fastening, dressing and grooming patient verbs belong
  // here too (probe 2026-12-25: "he fastened the belt",
  // "she buttoned her coat", "he zipped his bag", "she
  // laced her shoes", "he threaded the needle", "she
  // braided her hair", "he buckled the strap" all answered
  // nothing, while tying/untying/combing/dressing already
  // answered). The belt, coat, bag, shoes, needle, hair or
  // strap worked on owns the beat (ownership in
  // beatsForLayer). Noun spellings ("the button", "the
  // zip", "her braid") and idioms ("buttoned her lip",
  // "zipped through the market", "threaded her way",
  // "fastened her eyes on the boat", "buckled under
  // pressure") are guarded below.
  // Rescue, protection and attack patient verbs belong
  // here too (probe 2026-12-25: "workers rescued the
  // children", "the wall protected the village",
  // "villagers defended the bridge", "wolves attacked
  // the sheep", "guards guarded the gate", "trees
  // shielded the houses", "the roof sheltered the
  // family" all answered nothing, while helping/curing/
  // chasing already answered). The person or thing
  // rescued, protected, defended, attacked, guarded,
  // shielded or sheltered owns the beat (ownership in
  // beatsForLayer); sheltering FROM rain keeps the
  // sheltering subject as owner. Noun spellings ("the
  // rescue", "the attack", "the guard", "the shield",
  // "the shelter") and figurative objects ("rescued her
  // reputation", "guarded her secret") are guarded below.
  // Digital file verbs belong here too (probe 2026-12-25:
  // "she downloaded the file", "he uploaded the video",
  // "they installed the app", "she deleted the photo" all
  // answered nothing, while printing/copying/emailing/
  // filming already answered). The file, video or app
  // downloaded, uploaded or installed turns as patient;
  // deleting vanishes the deleted thing like cancelling
  // (ownership in beatsForLayer). Noun spellings ("the
  // download", "the upload") and figurative objects
  // ("deleted his doubts", "installed hope") are guarded
  // below.
  // Performance and production patient verbs belong here
  // too (probe 2026-12-25: "she performed the song",
  // "children acted the play", "she composed the song",
  // "he directed the film", "she edited the video", "she
  // recorded the song", "he translated the letter", "she
  // summarised the report" all answered nothing, while
  // rehearsing/filming/listing already answered). The
  // song, play, film, video, letter or report performed,
  // acted, composed, directed, edited, recorded,
  // translated or summarised owns the beat (ownership in
  // beatsForLayer); performing on stage or acting in a
  // film keeps the performer as owner. Bare "direct" is
  // the adjective ("the direct road") and stays out.
  // Noun spellings ("the act", "the record", "the edit")
  // and idioms ("composed herself", "directed her
  // attention", "acted as guide") are guarded below.
  // Field-treatment and reckoning patient verbs belong
  // here too (probe 2026-12-25: "farmers fertilised the
  // fields", "farmers sprayed the crops", "he composted
  // the leaves", "she mulched the seedlings", "she
  // grafted the mango", "bees pollinated the flowers",
  // "he sheared the sheep", "she calculated the cost",
  // "she estimated the harvest", "workers surveyed the
  // land", "she totalled the bill", "he averaged the
  // scores" all answered nothing, while ploughing/
  // sowing/irrigating and measuring/counting/weighing
  // already answered). The field, crop, plant, sheep,
  // cost, harvest, land, bill or scores worked on owns
  // the beat (ownership in beatsForLayer). Noun and
  // adjective spellings ("the spray", "the estimate",
  // "the survey", "the total", "average income", "a
  // calculated risk", "the compost heap") and figurative
  // objects ("calculated her chances") are guarded below.
  // Preserving/processing and admin patient verbs belong
  // here too (probe 2026-12-25: "she diluted the juice",
  // "he filtered the water", "she pickled the mangoes",
  // "he smoked the fish", "she bottled the juice", "she
  // labelled the jars", "workers crated the mangoes",
  // "she budgeted the money", "auditors audited the
  // accounts", "he insured the boat", "she registered
  // the children", "the clinic discharged the patient",
  // "she referred the patient" all answered nothing,
  // while washing/cooking/packing and counting/paying
  // already answered). The juice, water, mangoes, fish,
  // jars, money, accounts, boat, children or patient
  // worked on owns the beat (ownership in
  // beatsForLayer). Bare "can" is the modal and stays
  // out; only canned/canning enact. Noun spellings
  // ("the filter", "the label", "the budget", "the
  // audit") and idioms ("bottled up her anger", "smoked
  // out the bees", "labelled her a rebel", "referred to
  // the book") are guarded below.
  // Surface-finishing and fitting patient verbs belong
  // here too (probe 2026-12-25: "she dyed the cloth",
  // "workers paved the road", "he plastered the wall",
  // "she whitewashed the courtyard", "he varnished the
  // table", "she stained the wood", "workers resurfaced
  // the lane", "she fitted the pipe", "he connected the
  // wires", "she wired the house", "workers bricked the
  // wall", "he cemented the floor" all answered nothing,
  // while painting/repairing/installing already
  // answered). The cloth, road, wall, courtyard, table,
  // wood, lane, pipe, wires, house or floor worked on
  // owns the beat (ownership in beatsForLayer);
  // resurfacing with no object keeps the thing that
  // reappears as owner. Noun spellings ("the dye", "the
  // plaster", "the stain", "the tiles", "the wires",
  // "the cement") and idioms ("paved the way",
  // "whitewashed the scandal", "stained her reputation",
  // "connected the dots", "cemented the friendship")
  // are guarded below.
  // Redo/undo and handling patient verbs belong here
  // too (probe 2026-12-25: "she replanted the
  // seedlings", "workers rebuilt the bridge", "she
  // repainted the wall", "he refilled the tank", "she
  // rewrote the letter", "she reopened the shop", "she
  // recharged the battery", "he restarted the engine",
  // "she unfolded the cloth", "he untangled the net",
  // "she scraped the pan", "workers unloaded the
  // sacks", "she piled the bricks", "she aired the
  // quilts" all answered nothing, while planting/
  // building/painting/filling/folding/loading/stacking
  // already answered). Kind follows the base verb:
  // rebuilding/reopening/restarting arrive, refilling
  // grows, the rest turn the patient worked on
  // (ownership in beatsForLayer). Noun spellings ("the
  // pile", "the air", "a scrape") and idioms ("rebuilt
  // trust", "rewrote history", "aired her views",
  // "scraped by") are guarded below.
  // Burying/unearthing and everyday patient verbs
  // belong here too (probe 2026-12-25: "she buried
  // the box", "she unearthed the pot", "workers
  // excavated the site", "she concealed the letter",
  // "she exposed the pipes", "workers levelled the
  // ground", "she smoothed the clay", "she hemmed
  // the sari", "she latched the window", "she knotted
  // the string", "she organised the shelf", "she
  // trimmed the hedge", "she trained the workers",
  // "she coached the team", "she distributed the
  // books", "she traded the grain", "she supported
  // the families", "she assisted the elders", "she
  // selected the fish" all answered nothing, while
  // digging/covering/uncovering and arranging/
  // teaching/collecting already answered). Kind
  // follows the change: burying/concealing vanish
  // the patient, unearthing/excavating/exposing
  // arrive it, the rest turn the patient worked on
  // (ownership in beatsForLayer). Noun/adjective
  // spellings ("the train", "the level ground", "a
  // smooth road", "the selected children") and
  // idioms ("buried the hatchet", "smoothed over",
  // "latched onto", "traded places", "supported the
  // idea") are guarded below.
  // Recognition/appointment and result verbs belong
  // here too (probe 2026-12-25: "the committee
  // awarded the prize", "she rewarded the workers",
  // "the village honoured the teacher", "the school
  // promoted the students", "the council appointed
  // the teacher", "the school dismissed the guard",
  // "she ranked the boats", "she scored forty
  // marks", "she failed the exam", "the students
  // graduated" all answered nothing — or, for marks,
  // the noun answered instead of the scoring — while
  // winning/praising/electing/hiring already
  // answered). Kind follows the change: promoting/
  // graduating/qualifying/scoring/topping grow,
  // demoting/failing sink, dismissing/suspending/
  // expelling vanish the patient, the rest turn the
  // person or thing recognised, appointed, moved,
  // ranked or certified (ownership in
  // beatsForLayer); scoring/failing/topping keep
  // the subject as owner. Noun spellings ("the
  // award", "her rank", "the rate", "the score")
  // and idioms ("honoured her promise", "dismissed
  // the idea", "suspended judgement", "failed to
  // arrive") are guarded below.
  // Conflict, capture and release verbs belong here
  // too (probe 2026-12-25: "workers surrounded the
  // village", "soldiers captured the fort", "she
  // seized the boat", "she released the bird", "she
  // trapped the fish", "she fought the wolves",
  // "she defeated the wolves", "she struck the
  // bell", "she dragged the sack", "families fled
  // the village", "guards arrested the thief" all
  // answered nothing, while attacking/rescuing/
  // protecting/chasing already answered). Kind
  // follows the change: defeating/surrendering
  // sink, abandoning/evacuating/fleeing/retreating
  // and arresting/detaining/imprisoning vanish,
  // releasing/freeing/liberating arrive the freed
  // thing, the rest turn the place, person or
  // thing surrounded, captured, seized, trapped,
  // fought, struck, hit or dragged (ownership in
  // beatsForLayer; fleeing/retreating/surrendering
  // keep the leaver as owner, and evacuating a
  // place or abandoning a thing keeps the leaver,
  // while evacuating people or abandoning a baby
  // makes them the patient). Bare "free" is the
  // adjective ("free water", "the free bird") and
  // stays out. Noun spellings ("the trap", "the
  // fight", "the strike", "hit songs") and idioms
  // ("seized the opportunity", "captured her
  // attention", "struck a deal", "hit the road",
  // "dragged her feet", "abandoned hope") are
  // guarded below.
  // Permission and judgement verbs belong here too
  // (probe 2026-12-25: "the council allowed the
  // children", "the council approved the plan",
  // "the officer authorised the payment", "the
  // council banned plastic bags", "workers blocked
  // the road", "the bank rejected the application",
  // "the court convicted the thief", "the judge
  // acquitted the woman", "the police fined the
  // driver", "she sued the company" all answered
  // nothing, while admitting/electing/hiring and
  // arresting/releasing already answered). Kind
  // follows the decision: allowing/permitting/
  // approving/authorising/acquitting/pardoning/
  // including arrive the person or thing let in,
  // passed or cleared; banning/prohibiting/
  // forbidding/rejecting/excluding vanish the
  // thing refused; convicting/sentencing/fining
  // sink the person punished; blocking/accusing/
  // suing/prosecuting turn the road, person or
  // company acted on (ownership in beatsForLayer).
  // Bare "fine" is usually the adjective ("fine
  // sand") and stays out. Noun spellings ("the
  // permit", "the ban", "the sentence", "the
  // block") and idioms ("approved of the plan",
  // "allowed for rain", "acquitted herself well",
  // "pardon me") are guarded below.
  // Weather verbs and the present forms of waking/landing
  // belong here too (probe 2026-12-24: "it rained all
  // night", "it snowed", "lightning flashed", "she wakes
  // before dawn", "the plane lands at noon", "the ferry
  // docks" answered nothing while "snow fell", "the baby
  // woke" and "the plane landed" already answered — the
  // layer sat still through the line's own weather and
  // arrival). Their noun spellings ("the rain fell", "rain
  // clouds gathered", "the land dried", "the dock stood
  // empty", "the painting hung") are guarded below.
  // Everyday locomotion and oscillation belong with fly/swim/
  // jump (probe 2026-12-24: "the children ran to the school",
  // "she walked away", "the horse galloped", "the train sped",
  // "he rode the bicycle", "the trees swayed", "the lamp
  // swung", "the wheel spun", "the stars twinkled" all
  // answered nothing — the layer sat still through the line's
  // own movement). Static geography and managing a business
  // are guarded in captionBeats ("the road ran beside the
  // river", "she ran the shop" do not move).
  // Technology verbs belong here too (probe
  // 2026-12-25: "workers programmed the
  // computer", "she coded the application",
  // "he debugged the software", "they updated
  // the database", "the station broadcast the
  // programme", "she published the report" all
  // answered nothing -- or, for "she publishes
  // reports", the noun reports turned instead
  // -- while downloading/uploading/installing
  // already answered). The computer,
  // application, software, database, programme
  // or report acted on owns the beat
  // (ownership in beatsForLayer). Noun
  // spellings ("the programme", "the code",
  // "the weather update", "the radio
  // broadcast", "the publishing house") and
  // figurative objects ("programmed her mind",
  // "published her fears") are guarded below.
];
/** Irregular participles are change-verbs only with their
 * auxiliary: "the boat has sunk / was sunk" is an event the
 * layer answers; "the fallen lighthouse rose" is an adjective
 * and must not sink the lighthouse before it rises. */
const BEAT_PARTICIPLES = /^(?:grown|risen|swollen|sunk|fallen|shrunk|begun|sown|chosen|forgotten|worn|forgiven|hidden|driven)$/;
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
  // Passing away is a dying, not a handing-on in place;
  // showing up is an arriving, not a displaying.
  ['vanish', /^(?:pass|passes|passed|passing)$/, /^away$/],
  ['arrive', /^(?:show|shows|showed|shown|showing)$/, /^up$/],
  // Calling off a fair/meeting cancels it; it does not turn
  // it in place. Bare calling ("called the children home")
  // keeps its speech turn.
  ['vanish', /^(?:call|calls|called|calling)$/, /^off$/],
  // Nodding off is falling asleep; bowing out is leaving;
  // taking a picture/coat down removes it (taking down
  // notes/a name is recording, guarded in phrasalKind).
  ['sink', /^(?:nod|nods|nodded|nodding)$/, /^off$/],
  ['vanish', /^(?:bow|bows|bowed|bowing)$/, /^out$/],
  ['vanish', /^(?:take|takes|took|taken|taking)$/, /^down$/],
  // Wiping out a village/bridge destroys it; bare wiping a
  // table is cleaning and keeps its turn.
  ['vanish', /^(?:wipe|wipes|wiped|wiping)$/, /^out$/],
  // Wearing out / using up ends the thing; putting ON a
  // garment is the wearing itself (guarded in phrasalKind
  // to clothing, so "put on a show / weight" stays silent).
  ['vanish', /^(?:wear|wears|wore|wearing)$/, /^out$/],
  ['vanish', /^(?:use|uses|used|using)$/, /^up$/],
  ['turn', /^(?:put|puts|putting)$/, /^on$/],
  // Getting/stepping/hopping aboard or off, lining up and
  // switching/plugging a device are everyday events with
  // no bare-verb family (probe 2026-12-25: "she got on
  // the bus", "he got off the train", "she stepped aboard
  // the ferry", "they lined up at the gate", "she switched
  // off the fan", "he plugged in the charger" all answered
  // nothing, while boarding and turning a lamp off already
  // answered). Context guards in phrasalKind keep the
  // idioms out: getting on with work, getting off lightly,
  // stepping down as leader, lining up a job and switching
  // off after work move no layer. The mover owns the
  // boarding beat; the device switched/plugged owns its
  // beat as patient (ownership in beatsForLayer).
  ['turn', /^(?:get|gets|got|getting)$/, /^(?:on|off|onto|into|out)$/],
  ['turn', /^(?:step|steps|stepped|stepping)$/, /^(?:aboard|onto|off|into|out)$/],
  // Stepping in a direction is the mover's own move
  // (probe 2026-12-25: "women stepped up to the
  // counter", "stepped back from the edge", "stepped
  // forward/aside/inside/outside" all answered nothing,
  // while stepping aboard already answered). Context
  // guards in phrasalKind keep the idioms out: stepping
  // up efforts/to the challenge, stepping down as
  // leader and a noun step forward move no layer. The
  // mover owns the beat (default subject ownership).
  ['turn', /^(?:step|steps|stepped|stepping)$/, /^(?:up|back|forward|aside|inside|outside|down)$/],
  ['turn', /^(?:hop|hops|hopped|hopping)$/, /^(?:on|off|aboard|onto)$/],
  ['turn', /^(?:climb|climbs|climbed|climbing)$/, /^aboard$/],
  ['turn', /^(?:line|lines|lined|lining)$/, /^up$/],
  ['arrive', /^(?:switch|switches|switched|switching)$/, /^on$/],
  ['vanish', /^(?:switch|switches|switched|switching)$/, /^off$/],
  ['turn', /^(?:plug|plugs|plugged|plugging)$/, /^in$/],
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
    const pastVerb = (/(?:ed)$/.test(words[idx])
        && !/^(?:exceed|speed)$/.test(words[idx]))
      || /^(?:grew|rose|sank|fell|shrank|dried|broke|came|left|became|froze|blew|spread|shut|lit|gone|woke|flew|swam|took|sat|stood|burst|split|leapt|shot|gave|shook|ran|rode|sped|swung|spun|shone|crept|slid|throve|overtook|outgrew|outran|built|dug|wrote|sold|bought|bent|tore|laid|swept|sewn|written|threw|ate|drank|fed|taught|caught|wove|ground|gave|sent|lent|showed|delivered|offered|shared|received|handed|passed|given|taken|shown|told|said|spoke|hung|put|set|made|drew|knitted|paid|spent|chose|met|forgot|learnt|found|lost|won|wore|forgave|got)$/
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
    // Trailing marker after its verb's own phrase ("rises
    // tomorrow", "rise next year", "rises again tomorrow",
    // "leaves for the city tomorrow", "rise in the market
    // next year" — probe 2026-12-24: the marker four words
    // out enacted the leaving/rising now). It must stay in
    // the verb's phrase: a comma, a today/now boundary, a
    // conjunction/subordinator or another change-verb in
    // between gives the marker to the next clause ("prices
    // rise, next year they fall": only the fall is future;
    // "she sings when the ferry returns tomorrow": only the
    // return is; "he arrives today, not tomorrow" arrives).
    for (let j = idx + 1; j <= Math.min(words.length - 1, idx + 6); j++)
      if (markerAt(j) && !boundary(idx, j) && !punctBetween(idx, j)
        && words.slice(idx + 1, j).every(w =>
          !/^(?:and|but|then|when|while|if|until|once|as)$/.test(w)
          && !BEAT_FAMILIES.some(([, re]) => re.test(w))))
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
    /^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its)$/.test(words[idx - 1] ?? '')
    && (/(?:ed)$/.test(words[idx]) || /^(?:empty|gone|lit|broken|frozen|burnt|shut|written|built|sewn|torn|bent|woven|folded|locked|given|shown|taken|sent|lent|spoken|told|said|hung|sown|made|drawn|chosen|forgotten|spent|paid|lost|found|worn|forgiven|hidden|driven)$/.test(words[idx]));
  // A participle describing the next noun is not the event
  // either: "the snow covered trees stood", "the gathered
  // crowd waited" — the -ed word sits between a modifier and
  // its noun, and the clause's real verb follows (probe
  // 2026-12-24). A verb with a plain object ("snow covered
  // the trees") or a prepositional tail ("market closed at
  // dawn") still answers.
  const adjectivePhrase = (idx: number) => /(?:ed|written|built|sewn|torn|bent|woven|sown)$/.test(words[idx])
    // "she scored forty marks": marks spells like a
    // marking verb, but here it is the counted noun
    // and scored is the line's event, not an
    // adjective describing forty.
    && !(/^(?:scored|topped)$/.test(words[idx])
      && /^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|\d+)$/.test(words[idx + 1] ?? ''))
    && !!words[idx + 1]
    && !/^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its|in|on|at|by|with|to|from|over|under|across|behind|beside|near|up|down|out|away|again|and|but|then|into|onto|through|toward|towards|against|along|around|between|among|upon|within|without|after|before|past|below|above|beneath)$/
      .test(words[idx + 1])
    && (/(?:ed)$/.test(words[idx + 2] ?? '')
      || /^(?:was|were|is|are|stood|sat|lay|held|kept|hung|shone|grew|rose|fell|came|went|ran|spread|shut|lit|remained|stayed|waited)$/.test(words[idx + 2] ?? '')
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
    // Lifting/clearing a plain thing is work on a patient,
    // not weather vanishing (probe 2026-12-24: "he lifted
    // the heavy sack", "workers cleared the road", "she
    // cleared the table" answered nothing). The kind
    // override below grows the lifted thing and turns the
    // cleared one; only the weather reading vanishes.
    if (/^(?:the|a|an|this|that|these|those|his|her|their|my|your|our|its)$/
      .test(words[idx + 1] ?? '')) return false;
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
  // "Cut down on salt" is the reduce idiom, not a cutting;
  // the phrasal guard already refuses the felling, and the
  // bare work verb must not turn the salt either.
  const cutDownOnIdiom = (idx: number) =>
    /^(?:cut|cuts|cutting)$/.test(words[idx])
    && words[idx + 1] === 'down' && words[idx + 2] === 'on';
  const popVisit = (idx: number) =>
    /^(?:pop|pops|popped|popping)$/.test(words[idx])
    && words[idx + 1] === 'into';
  // "Closing time came" / "opening day drew a crowd" name a
  // moment, they do not close or open anything on screen;
  // "the closing of the market" is a noun phrase the same
  // way. "The market was closing" and "the closing market"
  // keep their beat, like "the rising sun".
  const ingCompound = (idx: number) =>
    /^(?:closing|opening)$/.test(words[idx])
    && /^(?:time|day|ceremony|credits|bell|of)$/.test(words[idx + 1] ?? '');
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
  // light before it vanishes (probe 2026-12-24). A possessive
  // does the same ("her whisper reached the child", "their
  // return surprised the village" — the whisper/return is a
  // thing, the reaching/surprising is the event), and so
  // does one adjective between determiner and noun ("a thin
  // cry hung", "a loud bark woke the village", "the old
  // ring slipped"). A real verb after its subject ("the
  // children laugh") has no determiner right before it.
  const nounAfterDeterminer = (idx: number) => {
    const ambiguous = /^(?:flood|light|crack|break|fill|double|triple|increase|decrease|burn|freeze|thaw|melt|spread|drift|flow|cover|lift|gather|scatter|roll|sail|blow|burst|split|crash|landing|wake|jump|leap|walk|run|ride|race|rush|speed|dance|march|crawl|slide|glide|wave|waves|swing|spin|glow|pour|rock|rocks|slow|surface|spoils|icing|stream|blanket|peel|boom|mature|bark|ring|cry|laugh|cheer|whisper|tick|beat|hum|roar|shout|sigh|cough|clap|play|sound|toll|chime|hiss|buzz|croak|groan|moan|scream|yell|sob|whistle|howl|chirp|cluck|bang|knock|bubble|rumble|crackle|lighting|end|return|fall|open|close|paint|harvest|measure|repair|cook|row|rows|wash|heat|shape|splash|building|leaves|tears|cut|read|buy|dig|rain|rains|snow|snows|flash|flashes|thunder|hail|drizzle|land|dock|wake|plant|plants|throw|catch|feed|drink|load|pack|fold|lock|locks|sort|clean|treat|pick|push|pull|ground|hand|hands|show|shows|pass|share|offer|smile|call|answer|question|reply|talk|chat|report|order|request|promise|mention|protest|chant|command|boast|warning|greeting|nod|bow|point|points|stamp|shrug|place|places|stack|stacks|wrap|set|plough|plow|sow|water|waters|milk|chop|chops|slice|slices|stir|mix|fry|bake|scrub|rinse|wipe|polish|dust|prune|roast|form|forms|craft|design|fix|draw|knit|pay|charge|count|visit|help|meet|meeting|search|win|brush|use|try|mop|iron|churn|grate|squeeze|fan|stoke|sculpt|photograph|film|kick|kicks|touch|touches|hug|hugs|kiss|kisses|taste|tastes|pat|pats|stroke|strokes|grab|grabs|embrace|embraces|tap|taps|welcome|welcomes|praise|praises|blame|blames|refuse|approach|chase|escape|hide|drive|cycle|skip|dive|float|paddle|steer|crossing|crow|trumpet|hoot|moo|caw|coo|grunt|snort|honk|quack|oink|baa|yelp|trill|warble|cackle|bray|meow|twitter|exit|finish|stretch|yawn|blink|hammer|hammers|drill|drills|nail|nails|screw|screws|glue|tape|saws|sand|sands|bolt|bolts|chisel|chisels|frown|grin|glare|stare|wink|gasp|scowl|beam|beams|rent|rents|book|books|reserve|cancel|study|studies|practise|practice|rehearse|memorise|memorize|revise|husk|shell|shells|dice|bathe|dress|dresses|comb|combs|shave|bounce|dribble|irrigate|weed|weeds|transplant|board|boards|faint|sweat|shiver|queue|underline|highlight|circle|mark|drip|leak|spill|trickle|flock|type|types|print|prints|copy|copies|sign|signs|list|lists|note|notes|email|emails|phone|phones|text|texts|file|files|seal|seals|post|posts|mail|mails|footnote|footnotes|check|checks|test|tests|grade|grades|cure|cures|bandage|bandages|scan|scans|nurse|nurses)$/
      .test(words[idx]);
    if (!ambiguous) return false;
    const determiner = /^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its)$/;
    return determiner.test(words[idx - 1] ?? '')
      || (/^(?:thin|loud|soft|old|small|big|long|short|sharp|faint|clear|deep|high|low|gentle|quiet|sudden|single|last|first|whole|strange|dry|green|fallen|palm|banana|mango|tea|summer|winter|morning|evening|midday|cold|hot|fresh|wet|damp|lucky|bright|dark|print|sign|listed|noted|typed|printed|signed|sealed|posted|mailed|filed|copied)$/
          .test(words[idx - 1] ?? '')
        && (determiner.test(words[idx - 2] ?? '')
          // "simmered on low heat", "in soft light": the
          // adjective+noun sits inside a prepositional phrase
          // with no determiner at all.
          || /^(?:on|in|with|under|over)$/.test(words[idx - 2] ?? '')));
  };
  // Bare "thin/narrow" before a noun is the adjective ("the
  // thin ice broke", "the narrow lane led to the river"),
  // like bare "slow"; after its subject or a copula ("the
  // road narrowed", "the ice grew thin") it is the change.
  // A state after a posture/remain verb is how the thing
  // already is, not a change: "the door stood open", "the
  // market stayed closed", "the house stood empty" must not
  // arrive/vanish the layer (probe 2026-12-24). A thing
  // swinging/flying open, and activity after posture ("stood
  // laughing"), still answer.
  const stateAfterPosture = (idx: number) =>
    /^(?:open|closed|empty|shut|lit|gone|broken|frozen)$/.test(words[idx])
    && /^(?:stood|sat|lay|stayed|remained|stands|sits|lies|stays|remains)$/
      .test(words[idx - 1] ?? '');
  const thinNarrowAdjective = (idx: number) =>
    /^(?:thin|narrow)$/.test(words[idx])
    && /^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its)$/
      .test(words[idx - 1] ?? '')
    && !!words[idx + 1]
    && !/^(?:after|before|in|on|at|by|with|to|from|down|up|again|and|but|then|now|today)$/
      .test(words[idx + 1]);
  // A plural noun subject that spells like a verb: "leaves
  // fell down", "the lights faded" — the change-verb right
  // after it makes the first word the thing, not a second
  // event (probe 2026-12-24: leaves turned AND fell). A real
  // verb use ("the boat leaves the harbour") has its object
  // or tail after it, not another change-verb.
  const nounBeforeVerb = (idx: number) =>
    // Compound-noun leaves/tears with no verb after them:
    // "she wove a mat from palm leaves" turned the leaves,
    // "tears of joy filled her eyes" would tear (probe
    // 2026-12-24). A subject before leaves ("the boat
    // leaves the harbour") keeps its leaving beat.
    (/^(?:leaves|tears)$/.test(words[idx])
      && (/^(?:palm|banana|mango|tea|dry|green|fallen|dead)$/
          .test(words[idx - 1] ?? '')
        || (words[idx] === 'tears' && words[idx + 1] === 'of')))
    // A determiner-led -ing noun subject is the thing, not
    // the work: "the painting hung on the wall", "the
    // cooking filled the house", "a painting of the river"
    // turned their layer before the line's real verb (probe
    // 2026-12-24; the possessive twin "her cooking filled"
    // was already guarded). "She was painting the boat" has
    // no determiner before the gerund and keeps its beat.
    || (/(?:ing)$/.test(words[idx])
      && /^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its)$/.test(words[idx - 1] ?? '')
      && !!words[idx + 1]
      && (BEAT_FAMILIES.some(([, re]) => re.test(words[idx + 1]))
        || /(?:ed)$/.test(words[idx + 1])
        || /^(?:of|hung|showed|stood|sat|lay|remained|stayed|waited|is|are|was|were)$/
          .test(words[idx + 1])))
    // Weather compound noun: "rain clouds gathered", "rain
    // water filled the pond" — the weather word names the
    // thing, the following verb is the change.
    || (/^(?:rain|snow|thunder|hail)$/.test(words[idx])
      && /^(?:cloud|clouds|season|water|day|days|shower|showers|storm|field|fields)$/
        .test(words[idx + 1] ?? ''))
    || (/^(?:leaves|tears|lights|falls|drops|burns|cracks|waves|runs|walks|stream|peel|surface|icing|boom|rain|rains|snow|snows|thunder|hail|drizzle|plants|locks|ground|hand|hands|show|pass|share|offer|smile|call|answer|question|reply|talk|chat|report|order|request|promise|mention|protest|chant|command|boast|warning|greeting|nod|bow|point|points|stamp|shrug|place|places|stack|stacks|wrap|set|plough|plow|sow|water|waters|milk|chop|slice|stir|mix|fry|bake|scrub|rinse|wipe|polish|dust|prune|roast|form|forms|craft|design|fix|draw|pay|charge|count|visit|visits|help|meeting|search|win|brush|use|try|mop|iron|churn|grate|squeeze|fan|stoke|sculpt|photograph|film|kick|kicks|touch|touches|hug|hugs|kiss|kisses|taste|tastes|pat|pats|stroke|strokes|grab|grabs|embrace|embraces|tap|taps|sand|sands|hammer|drill|nail|screw|glue|tape|bolt|chisel|frown|grin|glare|stare|wink|gasp|scowl|beam|beams|rent|rents|book|books|reserve|cancel|study|studies|practise|practice|rehearse|memorise|memorize|revise|husk|shell|shells|dice|bathe|dress|dresses|comb|combs|shave|bounce|dribble|irrigate|weed|weeds|transplant|boards|sweats|shivers|sweat|shiver|type|types|print|prints|copy|copies|sign|signs|list|lists|note|notes|email|emails|phone|phones|text|texts|file|files|seal|seals|post|posts|mail|mails|footnote|footnotes|queues|highlights|circles|marks|drips|leaks|spills|trickles|flocks|checks|tests|grades|cures|bandages|scans|nurses|nest|nests|hatch|hatches|swarm|swarms|perch|perches|burrow|burrows|hunt|hunts|forage|peck|pecks|journeys|tours|commutes|travels)$/.test(words[idx])
    && !!words[idx + 1] && !punctBetween(idx, idx + 1)
    && (BEAT_FAMILIES.some(([, re]) => re.test(words[idx + 1]))
      || /(?:ed)$/.test(words[idx + 1])
      || /^(?:go|goes|went|turn|turns|turned|is|are|was|were)$/.test(words[idx + 1])));
  // A noun compound names a thing, it does not enact
  // either half: "the download speed rose" turned on
  // speed before it rose, "the upload button glowed"
  // buttoned, "the washing/sewing machine hummed"
  // washed/sewed, and the same leak ran through
  // swimming pool, reading room, cooking pot, teaching
  // aids, painting class, singing bowl, dancing shoes,
  // drawing board, starting line, breaking news, bus
  // stop, ferry crossing, school run, boat ride, price
  // rise, water flow, door lock and growing season, in
  // subject and object place alike ("she repaired the
  // washing machine" washed too; probe 2026-12-25).
  // The gerund half only rests before an inanimate
  // purpose head, so a participle describing its noun
  // keeps its beat ("the rising sun shone", "the
  // singing children laughed", "the cooking women
  // laughed"); the head half only rests after a noun
  // modifier inside a determiner-led phrase, so a real
  // verb after its subject ("the children run to
  // school", "workers update records") still answers.
  const compoundNoun = (idx: number) => {
    const det = /^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its)$/;
    const phraseStart = (m: number) => m === 0
      || det.test(words[m - 1] ?? '')
      || /^(?:two|three|four|five|six|seven|eight|nine|ten|many|several|few)$/
        .test(words[m - 1] ?? '')
      || (det.test(words[m - 2] ?? '')
        && /^(?:old|new|big|small|fast|slow|long|short|quiet|loud|bright|dark|young|busy|empty|full)$/
          .test(words[m - 1] ?? ''));
    const gerundHead = /^(?:machine|machines|pool|room|desk|pot|pan|tray|bowl|spoon|board|shoes|class|centre|center|aids|line|news|season|point|net|table)$/;
    // The same leak in plain noun compounds: "the
    // street/traffic light glowed" lit before it
    // glowed, "the school play / bus strike began"
    // played/struck, "the price check / climate
    // change / power cut / day break / hairpin turn"
    // enacted their head, and "the fire station /
    // engine / alarm / brigade", "the change room",
    // "the drop zone" and "the turn over" enacted
    // their modifier (probe 2026-12-25). A real verb
    // after its subject keeps its beat because the
    // phrase is not determiner-led ("children play",
    // "workers strike/check", "prices change") or
    // its object follows ("the school plays
    // football", "the bus strikes the gate").
    const head = /^(?:speed|speeds|button|buttons|rate|rates|level|levels|load|stop|crossing|run|ride|rise|flow|lock|board|season|light|lights|play|plays|strike|strikes|check|checks|change|turn|drop|cut|break|exit|escape|station|stations|engine|engines|alarm|bell|brigade|department|wood|room|zone|over|point|ground|water|house|off|drill)$/;
    const modifier = /^(?:download|upload|interest|exchange|birth|growth|heart|flow|success|failure|water|sea|noise|work|bus|ferry|border|river|level|school|boat|price|wage|pay|air|cash|traffic|blood|door|floor|notice|harvest|street|night|porch|harbour|harbor|signal|warning|stage|radio|power|hunger|general|railway|dock|health|background|climate|name|shift|hairpin|rain|budget|hair|day|tea|lunch|fire|change|drop|turn|check|play|strike|break|light|cut)$/;
    if (/(?:ing)$/.test(words[idx]) && gerundHead.test(words[idx + 1] ?? '')
      && phraseStart(idx)) return true;
    if (modifier.test(words[idx]) && head.test(words[idx + 1] ?? '')
      && phraseStart(idx)) return true;
    if (!head.test(words[idx])) return false;
    const m = idx - 1;
    if (!(modifier.test(words[m] ?? '') || /(?:ing)$/.test(words[m] ?? ''))
      || !phraseStart(m)) return false;
    const after = words[idx + 1] ?? '';
    return !after || /(?:ed)$/.test(after)
      || BEAT_FAMILIES.some(([, re]) => re.test(after))
      || /^(?:in|on|at|of|for|from|with|near|beside|behind|under|over|and|but|yesterday|today|now|again)$/
        .test(after);
  };
  // A purpose infinitive is an intention, not a happening:
  // "built a dam to stop the flood" vanished the flood,
  // "planted seeds to grow the rice" grew it now (probe
  // 2026-12-24). Aspectual "began/started/continued to sink"
  // is the event itself and still answers; only patient
  // verbs are suppressed, so "turned to leave" keeps leaving.
  const purposeInfinitive = (idx: number) => words[idx - 1] === 'to'
    && /^(?:sink|drop|close|open|empty|stop|end|start|begin|grow|expand|shrink|turn|move|change|fade|melt|dry|double|triple|halve|increase|decrease|fill|flood|burn|break|heal|light|freeze|thaw|brighten|darken|vanish|disappear|die|shut|cover|widen|narrow|spread|gather|scatter|drift|flow|carry|sweep|wash|tear|cut|knock|bring|send|take|throw|chase|drive|push|pull|blow|go|put|run|set|catch|burst|calm|slow|wake|land|explode|snap|split|merge|fly|swim|jump|leap|pick|cool|warm|heat|stand|sit|slip|crash|join|separate|walk|ride|crawl|march|wander|hurry|rush|gallop|trot|dance|sway|swing|spin|glow|pour|blossom|disperse|deepen|strengthen|broaden|heighten|shorten|weaken|lessen|reduce|tighten|loosen|harden|peel|settle|revive|dissolve|blanket|choke|spoil|erode|flourish|thrive|prosper|ripen|return|arrive|reach|enter|come|appear|disappear|vanish|die|wave|bark|laugh|cry|whisper|sing|ring|cheer|shout|yell|scream|clap|play|knock|howl|giggle|sigh|cough|hum|roar|beat|toll|chime|dig|paint|sew|harvest|sell|buy|read|write|measure|repair|cook|row|wash|heat|soak|bend|tie|untie|sweep|shape|sharpen|splash|smile|build|wake|land|dock|rain|snow|flash|push|pull|throw|plant|load|eat|drink|feed|teach|treat|serve|catch|pick|collect|sort|pack|fold|lock|unlock|clean|mend|grind|weave|carve|stitch|give|hand|send|offer|lend|share|deliver|bring|receive|take|show|pass|ask|answer|argue|call|tell|say|promise|warn|thank|greet|invite|question|reply|discuss|announce|explain|speak|talk|chat|declare|admit|deny|confess|boast|complain|protest|plead|beg|order|command|request|suggest|recommend|mention|describe|report|narrate|recite|chant|nod|bow|point|stamp|shrug|hang|place|remove|wrap|arrange|stack|put|set|lay|plough|plow|sow|water|milk|chop|slice|stir|mix|knead|fry|bake|roast|scrub|rinse|wipe|polish|dust|prune|thresh|winnow|make|create|craft|form|assemble|construct|produce|destroy|demolish|ruin|wreck|fix|draw|knit|decorate|restore|design|pay|earn|spend|save|borrow|repay|charge|count|visit|meet|help|remember|forget|choose|decide|learn|search|find|lose|win|wear|brush|use|try|mop|iron|unpack|churn|grate|squeeze|fan|stoke|extinguish|sculpt|photograph|film|kick|touch|hug|kiss|taste|pat|stroke|grab|embrace|tap|approach|follow|chase|escape|hide|drive|cycle|skip|dive|float|paddle|steer|meow|moo|caw|coo|bray|trumpet|crow|baa|oink|quack|hoot|twitter|grunt|snort|whinny|cackle|honk|warble|trill|yelp|ascend|depart|exit|finish|uncover|unveil|reveal|weigh|blink|yawn|stretch|kneel|lean|hammer|drill|nail|screw|glue|tape|weld|sand|bolt|solder|chisel|frown|grin|glare|stare|wink|mutter|mumble|stammer|exclaim|interrupt|gasp|scowl|rent|book|reserve|cancel|study|practise|practice|rehearse|memorise|memorize|revise|husk|shell|dice|bathe|dress|comb|shave|bounce|dribble|irrigate|weed|transplant|board|alight|embark|disembark|breathe|shiver|faint|sweat|pant|get|step|hop|queue|line|underline|highlight|circle|mark|switch|plug|unplug|drip|leak|spill|trickle|flock|annotate|footnote|type|print|copy|sign|list|note|email|phone|text|file|seal|post|mail|examine|inspect|check|test|grade|assess|evaluate|scan|diagnose|vaccinate|bandage|cure|prescribe|inject|nurse|operate|tidy|store|season|garnish|patch|embroider|nest|hatch|graze|hunt|swarm|perch|burrow|forage|peck|travel|journey|tour|commute|migrate|celebrate|marry|bargain|negotiate|invest|hire|fire|elect|vote|fasten|button|zip|lace|thread|braid|buckle|strap|rescue|protect|defend|attack|guard|shield|shelter|download|upload|install|delete|perform|act|compose|direct|edit|record|translate|summarise|summarize|fertilise|fertilize|spray|compost|mulch|graft|pollinate|shear|manure|calculate|estimate|survey|total|average|dilute|filter|purify|distil|distill|ferment|pickle|smoke|bottle|label|crate|budget|audit|invoice|insure|licence|license|register|enrol|enroll|discharge|refer|dye|pave|plaster|whitewash|varnish|stain|resurface|tile|retile|fit|connect|wire|plumb|brick|cement|replant|rebuild|repaint|refill|rewrite|reopen|repave|recharge|restart|reconnect|rewire|unfold|unwrap|untangle|scrape|unload|pile|air|bury|conceal|unearth|excavate|expose|level|smooth|hem|latch|knot|organise|organize|trim|train|coach|distribute|trade|support|assist|select|award|reward|honour|honor|promote|demote|transfer|appoint|dismiss|suspend|expel|rank|rate|certify|graduate|qualify|score|fail|top|surround|occupy|invade|conquer|capture|seize|trap|ambush|raid|besiege|fight|resist|strike|hit|drag|abandon|evacuate|flee|retreat|arrest|detain|imprison|release|free|liberate|defeat|surrender|allow|permit|approve|authorise|authorize|acquit|pardon|include|convict|sentence|fine|ban|prohibit|forbid|reject|exclude|block|accuse|sue|prosecute|fund|finance|sponsor|subsidise|subsidize|allocate|grant|tax|govern|manage|represent|recycle|reuse|preserve|conserve|pollute|contaminate|appeal|challenge|dispute|overturn|uphold|launch|anchor|park|tow|moor|drain|dam|divert|dredge|renovate|map|chart|monitor|track|forecast|host|accompany|escort|mentor|guide|lead|program|programme|code|debug|update|broadcast|publish|exceed|surpass|overtake|outgrow|outrun|outlast|outnumber|outweigh|outpace|plan|agree|disagree|prefer|cause|trigger|spark|provoke|lease|charter|sublet|mortgage|pawn|result|culminate)$/
      .test(words[idx])
    && !/^(?:began|begins|begin|started|starts|start|continued|continues|kept|managed)$/
      .test(words[idx - 2] ?? '');
  // Handling idioms are not handling: "pushed her luck",
  // "pulled her leg", "threw a party", "planted a rumour",
  // "ate his words", "drank in the view", "caught a cold",
  // "fed up with waiting" and serving AS a thing (function,
  // not food) move no layer (probe 2026-12-24). Bare "clean"
  // before a plain noun is the adjective explainer lines
  // live on ("clean energy grew"); the verb takes a
  // determiner/possessive object ("clean the courtyard").
  const handlingIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    if (/^(?:push|pushes|pushed|pushing)$/.test(w)
      && /^(?:her|his|their|my|your)$/.test(n1) && n2 === 'luck') return true;
    if (/^(?:pull|pulls|pulled|pulling)$/.test(w)
      && /^(?:her|his|their|my|your)$/.test(n1) && n2 === 'leg') return true;
    if (/^(?:throw|throws|threw|throwing)$/.test(w)
      && /^(?:a|an|the)$/.test(n1) && /^(?:party|tantrum|fit)$/.test(n2)) return true;
    if (/^(?:plant|plants|planted|planting)$/.test(w)
      && /^(?:a|an|the)$/.test(n1) && /^(?:rumour|rumor|idea|story)$/.test(n2)) return true;
    if (/^(?:eat|eats|ate|eating)$/.test(w)
      && /^(?:her|his|their|my|your)$/.test(n1) && n2 === 'words') return true;
    if (/^(?:drink|drinks|drank|drinking)$/.test(w) && n1 === 'in') return true;
    if (/^(?:catch|catches|caught|catching)$/.test(w)
      && /^(?:a|an|the)$/.test(n1) && /^(?:cold|flu|bus|train)$/.test(n2)) return true;
    if (/^(?:feed|feeds|fed|feeding)$/.test(w) && n1 === 'up') return true;
    if (/^(?:serve|serves|served|serving)$/.test(w) && n1 === 'as') return true;
    if (w === 'clean'
      && !/^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its|up|out)$/.test(n1))
      return true;
    return false;
  };
  // Transfer idioms change no hands: "gave up the boat"
  // (quit), "gave a speech / her a smile / birth / thanks",
  // "handed in her notice", "lent a hand", "sent for the
  // doctor" (summoned), "offered to carry" (intention),
  // "brought up the children / the topic", "delivered a
  // speech", "passed the exam / the time", "took a photo /
  // a seat / care / part / place" move no thing layer
  // (probe 2026-12-24). Giving way keeps its phrasal sink
  // and passing away its vanish — neither is listed here.
  const transferIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '',
      n3 = words[idx + 3] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/^(?:give|gives|gave|given|giving)$/.test(w)
      && (n1 === 'up' || /^(?:birth|chase|thanks)$/.test(n1)
        || (det.test(n1) && /^(?:speech|talk|lecture|smile|look|laugh|answer)$/.test(n2))
        || (/^(?:her|him|them|me|us)$/.test(n1) && det.test(n2)
          && /^(?:smile|look|laugh)$/.test(n3)))) return true;
    if (/^(?:hand|hands|handed|handing)$/.test(w)
      && n1 === 'in' && det.test(n2)
      && /^(?:notice|resignation)$/.test(n3)) return true;
    if (/^(?:lend|lends|lent|lending)$/.test(w)
      && det.test(n1) && n2 === 'hand') return true;
    if (/^(?:send|sends|sent|sending)$/.test(w) && n1 === 'for') return true;
    if (/^(?:offer|offers|offered|offering)$/.test(w) && n1 === 'to') return true;
    if (/^(?:bring|brings|brought|bringing)$/.test(w)
      && n1 === 'up' && det.test(n2)
      && /^(?:children|child|topic|subject|idea|matter)$/.test(n3)) return true;
    if (/^(?:deliver|delivers|delivered|delivering)$/.test(w)
      && det.test(n1) && /^(?:speech|lecture|address)$/.test(n2)) return true;
    if (/^(?:pass|passes|passed|passing)$/.test(w)
      && det.test(n1)
      && /^(?:exam|test|time|judgement|judgment|sentence)$/.test(n2)) return true;
    if (/^(?:take|takes|took|taken|taking)$/.test(w)
      && n1 === 'down' && det.test(n2)
      && /^(?:notes|note|name|names|address)$/.test(n3)) return true;
    if (/^(?:take|takes|took|taken|taking)$/.test(w)
      && ((det.test(n1)
          && /^(?:photo|photograph|picture|seat|bath|rest|look|breath|nap|walk|turn)$/.test(n2))
        || /^(?:place|care|part|offence|offense|note)$/.test(n1))) return true;
    return false;
  };
  // Hanging/laying with no plain object is a state, not a
  // placing: "the picture hung on the wall", "the price
  // hung over the market", "the boat lay beside the jetty"
  // must not move their layer; "she hung the lantern",
  // "hung up the coat" and "lay the cloth on the table"
  // place their thing and answer. Hanging up ON a person
  // is the phone idiom, not a coat on a hook.
  const placementState = (idx: number) => {
    const w = words[idx];
    // "The meeting took place" happens; nothing is placed.
    if (w === 'place'
      && /^(?:take|takes|took|taken|taking)$/.test(words[idx - 1] ?? ''))
      return true;
    if (/^(?:hang|hangs|hung|hanging)$/.test(w)
      && words[idx + 1] === 'up' && words[idx + 2] === 'on')
      return true;
    if (!/^(?:hang|hangs|hung|hanging|lay)$/.test(w)) return false;
    const obj = words[idx + 1] === 'up' ? idx + 2 : idx + 1;
    return !/^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its)$/
      .test(words[obj] ?? '');
  };
  // Weather only hoped/wished/waited for has not arrived:
  // "she hoped for rain over the village" turned the rain
  // layer as if it were falling (probe 2026-12-25). Rain
  // that then falls in the same line still answers on its
  // own verb.
  const hopedForWeather = (idx: number) =>
    /^(?:rain|rains|snow|snows|drizzle|hail|thunder)$/.test(words[idx])
    && words[idx - 1] === 'for'
    && /^(?:hoped|hope|hopes|wished|wish|wishes|prayed|pray|prays|waited|wait|waits|longed)$/
      .test(words[idx - 2] ?? '');
  // Farm/kitchen idioms and bare-noun spellings work on no
  // patient: watering DOWN a story dilutes it, stirring UP
  // trouble incites it, milking a crowd exploits it. Bare
  // water/milk/dust with no plain object after it is the
  // thing itself ("poured water into the pot", "swept dust
  // from the floor", "the milk filled the pail" — the
  // determiner guard already takes the last); "they water
  // the plants" / "milk the cow" / "dust the shelves" keep
  // their work beat.
  const workIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    if (/^(?:water|waters|watered|watering)$/.test(w) && n1 === 'down')
      return true;
    if (/^(?:stir|stirs|stirred|stirring)$/.test(w) && n1 === 'up'
      && /^(?:trouble|anger|hatred|fear|conflict|unrest)$/.test(n2))
      return true;
    if (/^(?:milk|milks|milked|milking)$/.test(w)
      && /^(?:the|a|an|this|that)$/.test(n1)
      && /^(?:crowd|audience|moment|situation)$/.test(n2)) return true;
    if (/^(?:water|milk|dust)$/.test(w)
      && !/^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its)$/
        .test(n1)) return true;
    // Home-work idioms and noun compounds work on no
    // patient: ironing OUT differences, fanning/stoking
    // anger or fear, a noise grating ON nerves, unpacking
    // an argument, extinguishing hope, and the material/
    // event compounds "iron gate" / "film festival" (the
    // base form names the thing, the next verb is the
    // event). Mopping UP spilled water and squeezing a
    // lemon keep their patient beat.
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/^(?:iron|irons|ironed|ironing)$/.test(w) && n1 === 'out')
      return true;
    if (w === 'iron'
      && /^(?:gate|gates|rod|rods|bridge|sheet|bar|bars|pan|pot|nail|nails)$/.test(n1))
      return true;
    if (w === 'film'
      && /^(?:festival|industry|club|school|director|maker|makers)$/.test(n1))
      return true;
    if (/^(?:fan|fans|fanned|fanning|stoke|stokes|stoked|stoking)$/.test(w)
      && (/^(?:anger|hatred|fear|conflict|unrest)$/.test(n1)
        || (det.test(n1)
          && /^(?:anger|hatred|fear|conflict|unrest)$/.test(n2))
        || (/^(?:flames|flame)$/.test(n2) && words[idx + 3] === 'of'
          && /^(?:anger|hatred|fear|conflict|unrest)$/.test(words[idx + 4] ?? ''))))
      return true;
    if (/^(?:grate|grates|grated|grating)$/.test(w) && n1 === 'on')
      return true;
    if (/^(?:unpack|unpacks|unpacked|unpacking)$/.test(w)
      && det.test(n1)
      && /^(?:argument|idea|claim|meaning|question)$/.test(n2)) return true;
    if (/^(?:extinguish|extinguishes|extinguished|extinguishing)$/.test(w)
      && (/^(?:hope|hopes|dream|dreams|debt)$/.test(n1)
        || (det.test(n1)
          && /^(?:hope|hopes|dream|dreams|debt)$/.test(n2)))) return true;
    if (/^(?:churn|churns|churned|churning)$/.test(w)
      && /^(?:stomach|mind)$/.test(words[idx - 1] ?? '')) return true;
    if (/^(?:squeeze|squeezes|squeezed|squeezing)$/.test(w)
      && /^(?:through|into|past)$/.test(n1)) return true;
    return false;
  };
  // Making idioms make no thing: making up a mind / a
  // decision / a scene / a mistake, forming an opinion,
  // destroying hopes, fixing eyes/a gaze (or a match),
  // drawing a conclusion/a breath, restoring order, and a
  // gerund subject whose clause verb is "took" ("making a
  // pot took all morning" — the taking is the beat, the
  // making is its subject, not a second pulse).
  const makingIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/(?:ing)$/.test(w) && idx === 0
      && words.slice(idx + 1, idx + 6).some(x => x === 'took'))
      return true;
    if (/^(?:make|makes|made|making)$/.test(w)
      && (n1 === 'up'
        || (det.test(n1) && /^(?:decision|scene|mistake|friends|peace|amends|difference)$/.test(n2))))
      return true;
    if (/^(?:create|creates|created|creating)$/.test(w)
      && det.test(n1) && /^(?:scene|impression)$/.test(n2)) return true;
    if (/^(?:form|forms|formed|forming)$/.test(w)
      && det.test(n1) && /^(?:opinion|idea|impression)$/.test(n2)) return true;
    if (/^(?:destroy|destroys|destroyed|destroying|ruin|ruins|ruined|ruining)$/.test(w)
      && det.test(n1) && /^(?:hopes|hope|dreams|dream|plans|plan)$/.test(n2))
      return true;
    if (/^(?:fix|fixes|fixed|fixing)$/.test(w)
      && ((det.test(n1) && /^(?:eyes|gaze|match|game|race)$/.test(n2))
        || /^(?:eyes|gaze)$/.test(n1))) return true;
    if (/^(?:draw|draws|drew|drawn|drawing)$/.test(w)
      && ((det.test(n1) && /^(?:conclusion|breath|attention|crowd|audience|visitors|people)$/.test(n2))
        || n1 === 'near')) return true;
    if (/^(?:restore|restores|restored|restoring)$/.test(w)
      && /^(?:order|peace|calm)$/.test(n1)) return true;
    // "restored order": the noun order is not a commanding.
    if (w === 'order'
      && /^(?:restore|restores|restored|restoring)$/.test(words[idx - 1] ?? ''))
      return true;
    return false;
  };
  // Money/social idioms move no layer: paying attention or
  // a compliment, spending time, earning trust, counting ON
  // a person (relying), meeting a deadline/need, helping
  // oneself to food, and a temporal noun harvest ("after
  // harvest" names when, it does not harvest anything).
  const moneySocialIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (w === 'harvest'
      && /^(?:after|before|during|since|until)$/.test(words[idx - 1] ?? ''))
      return true;
    if (/^(?:pay|pays|paid|paying)$/.test(w)
      && (n1 === 'attention'
        || (det.test(n1) && /^(?:attention|compliment|visit|price)$/.test(n2))))
      return true;
    if (/^(?:spend|spends|spent|spending)$/.test(w)
      && /^(?:time|a|an)$/.test(n1)
      && (n1 === 'time' || /^(?:hour|day|week|month|year|morning|evening|night)$/.test(n2)))
      return true;
    if (/^(?:earn|earns|earned|earning)$/.test(w)
      && det.test(n1) && /^(?:trust|respect)$/.test(n2)) return true;
    if (/^(?:count|counts|counted|counting)$/.test(w) && n1 === 'on')
      return true;
    if (/^(?:meet|meets|met|meeting)$/.test(w)
      && det.test(n1) && /^(?:deadline|need|needs|requirement|requirements|standard|standards|target)$/.test(n2))
      return true;
    if (/^(?:help|helps|helped|helping)$/.test(w)
      && /^(?:themselves|himself|herself|myself|yourself|itself)$/.test(n1))
      return true;
    if (/^(?:charge|charges|charged|charging)$/.test(w) && n1 === 'with')
      return true;
    return false;
  };
  // Finding/losing idioms find and lose no thing: losing
  // temper/way/hope, winning a heart, finding time/a way,
  // searching a heart, brushing aside, wearing a smile,
  // habitual "used to sing" and attempted "tried to leave"
  // (the attempt is not the event) move no layer.
  const findingIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/^(?:lose|loses|lost|losing)$/.test(w)
      && ((det.test(n1)
          && /^(?:temper|way|heart|hope|faith|patience|balance|consciousness|track|count)$/.test(n2))
        || (n1 === 'in'
          && /^(?:thought|thoughts|translation|admiration|wonder|memory|dreams)$/.test(n2)))) return true;
    if (/^(?:win|wins|won|winning)$/.test(w)
      && det.test(n1) && /^(?:heart|trust|respect|support)$/.test(n2)) return true;
    if (/^(?:find|finds|found|finding)$/.test(w)
      && (n1 === 'time'
        || (det.test(n1) && /^(?:way|voice|peace)$/.test(n2))
        || /^(?:himself|herself|themselves|myself)$/.test(n1))) return true;
    if (/^(?:search|searches|searched|searching)$/.test(w)
      && det.test(n1) && /^(?:heart|soul|memory|memories)$/.test(n2)) return true;
    if (/^(?:brush|brushes|brushed|brushing)$/.test(w) && n1 === 'aside')
      return true;
    if (/^(?:wear|wears|wore|wearing)$/.test(w)
      && ((det.test(n1) && /^(?:smile|look|expression|welcome)$/.test(n2))
        || n1 === 'thin'
        || (n1 === 'out' && det.test(n2) && words[idx + 3] === 'welcome')))
      return true;
    if (/^(?:use|uses|used|using)$/.test(w) && n1 === 'to') return true;
    if (/^(?:try|tries|tried|trying)$/.test(w)
      && (n1 === 'to' || n1 === 'hard'
        || (n1 === 'in' && n2 === 'vain')
        || (det.test(n1) && /^(?:luck|patience)$/.test(n2)))) return true;
    return false;
  };
  // Contact idioms touch no layer: kicking a habit, a song
  // touching a heart, touching ON a subject, tasting
  // success, grabbing attention or a chance, embracing an
  // idea, tapping INTO savings, and patting oneself on the
  // back move no thing on screen.
  const contactIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/^(?:kick|kicks|kicked|kicking)$/.test(w)
      && det.test(n1) && /^(?:habit|bucket)$/.test(n2)) return true;
    if (/^(?:touch|touches|touched|touching)$/.test(w)
      && (n1 === 'on'
        || (det.test(n1) && /^(?:heart|hearts|soul)$/.test(n2)))) return true;
    if (/^(?:taste|tastes|tasted|tasting)$/.test(w)
      && /^(?:success|victory|freedom|defeat)$/.test(n1)) return true;
    if (/^(?:grab|grabs|grabbed|grabbing)$/.test(w)
      && (n1 === 'attention'
        || (det.test(n1)
          && /^(?:attention|chance|opportunity|headline|headlines)$/.test(n2))))
      return true;
    if (/^(?:embrace|embraces|embraced|embracing)$/.test(w)
      && (/^(?:change|technology|idea|ideas|future)$/.test(n1)
        || (det.test(n1)
          && /^(?:change|technology|idea|ideas|future)$/.test(n2)))) return true;
    // The abstract thing embraced is a noun, not its own
    // change ("embraced change" turned the change layer).
    if (w === 'change'
      && (/^(?:embrace|embraces|embraced|embracing)$/.test(words[idx - 1] ?? '')
        || (det.test(words[idx - 1] ?? '')
          && /^(?:embrace|embraces|embraced|embracing)$/.test(words[idx - 2] ?? ''))))
      return true;
    if (/^(?:tap|taps|tapped|tapping)$/.test(w) && n1 === 'into')
      return true;
    if (/^(?:pat|pats|patted|patting)$/.test(w)
      && /^(?:himself|herself|themselves|myself|yourself)$/.test(n1))
      return true;
    return false;
  };
  // Social-response idioms respond to no layer: refusing
  // TO do a thing is the not-doing, accepting defeat/fate
  // is coming to terms, and introducing oneself names no
  // patient layer. Refusing/accepting a thing, welcoming
  // visitors and introducing a singer keep their beat.
  const socialResponseIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/^(?:refuse|refuses|refused|refusing)$/.test(w) && n1 === 'to')
      return true;
    if (/^(?:accept|accepts|accepted|accepting)$/.test(w)
      && (/^(?:defeat|fate|reality)$/.test(n1)
        || (det.test(n1) && /^(?:defeat|fate|reality)$/.test(n2))))
      return true;
    if (/^(?:introduce|introduces|introduced|introducing)$/.test(w)
      && /^(?:himself|herself|themselves|myself|yourself)$/.test(n1))
      return true;
    return false;
  };
  // Movement idioms move no layer: approaching a problem or
  // its end, following rules/a recipe (or being followed BY
  // the next thing in sequence), chasing dreams, escaping
  // poverty or notice, hiding feelings, driving a person
  // mad, cycling through notes, skipping lunch/a meeting,
  // a price diving or diving into a book, floating an idea
  // (or an idea floating), and steering a conversation or
  // steering clear are not travel. Approaching a gate,
  // following children, escaping a pen, hiding behind a
  // tree, driving a bus, skipping across a yard, diving
  // into a pond, a leaf floating and steering a boat keep
  // their movement beat.
  const movementIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your|its)$/;
    const after = words.slice(idx + 1, idx + 5);
    if (w === 'following'
      && (det.test(words[idx - 1] ?? '')
        || /^(?:day|morning|evening|night|week|month|year|chapter|page)$/.test(n1)))
      return true;
    if (/^(?:approach|approaches|approached|approaching)$/.test(w)
      && ((det.test(n1)
          && /^(?:problem|question|topic|subject|matter|deadline)$/.test(n2))
        || (/^(?:its|their|the)$/.test(n1)
          && /^(?:end|deadline|limit)$/.test(n2)))) return true;
    if (/^(?:follow|follows|followed|following)$/.test(w)
      && ((w === 'followed' && n1 === 'by')
        || n1 === 'suit'
        || (det.test(n1)
          && /^(?:rules|rule|recipe|instructions|instruction|advice|example|pattern|trend|lead|market)$/.test(n2))))
      return true;
    if (/^(?:chase|chases|chased|chasing)$/.test(w)
      && ((det.test(n1)
          && /^(?:dreams|dream|ambition|fame|money|success)$/.test(n2))
        || (n1 === 'after'
          && /^(?:fame|money|success|dreams)$/.test(n2)))) return true;
    if (/^(?:escape|escapes|escaped|escaping)$/.test(w)
      && (/^(?:poverty|debt|notice|attention|punishment|blame)$/.test(n1)
        || (det.test(n1)
          && /^(?:poverty|debt|notice|attention|punishment|blame)$/.test(n2))))
      return true;
    if (/^(?:hide|hides|hid|hidden|hiding)$/.test(w)
      && det.test(n1)
      && /^(?:feelings|feeling|emotions|emotion|fear|anger|truth)$/.test(n2))
      return true;
    if (/^(?:drive|drives|drove|driven|driving)$/.test(w)
      && (after.some(x => /^(?:mad|crazy|insane|wild|bargain)$/.test(x))
        // Weather/hunger driving people indoors forces them;
        // it does not drive a vehicle layer.
        || (/^(?:rain|wind|storm|hunger|fear)$/.test(words[idx - 1] ?? '')
          && /^(?:us|them|him|her|me)$/.test(n1))))
      return true;
    if (/^(?:cycle|cycles|cycled|cycling)$/.test(w)
      && n1 === 'through'
      && after.some(x => /^(?:notes|options|settings|slides)$/.test(x)))
      return true;
    if (/^(?:skip|skips|skipped|skipping)$/.test(w)
      && (/^(?:lunch|breakfast|dinner|meal)$/.test(n1)
        || (det.test(n1)
          && /^(?:lunch|breakfast|dinner|meal|meeting|class|school|work|turn)$/.test(n2))))
      return true;
    if (/^(?:dive|dives|dived|dove|diving)$/.test(w)
      && (/^(?:price|prices|market|sales|shares)$/.test(words[idx - 1] ?? '')
        || (n1 === 'into' && det.test(n2)
          && /^(?:book|work|project|subject)$/.test(words[idx + 3] ?? ''))))
      return true;
    if (/^(?:float|floats|floated|floating)$/.test(w)
      && (/^(?:idea|proposal|plan|rumour|rumor)$/.test(words[idx - 1] ?? '')
        || (det.test(n1)
          && /^(?:idea|proposal|plan|rumour|rumor)$/.test(n2))))
      return true;
    if (/^(?:steer|steers|steered|steering)$/.test(w)
      && (n1 === 'clear'
        || (det.test(n1)
          && /^(?:conversation|discussion|meeting|topic|debate)$/.test(n2))))
      return true;
    return false;
  };
  // Animal-sound idioms sound no layer: crowing ABOUT a
  // victory is boasting, trumpeting success/news is
  // announcing it, honking one's nose is blowing it, and
  // twittering about a thing is posting, not birdsong. A
  // rooster crowing, an elephant trumpeting, a bus honking
  // and birds twittering at dawn keep their beat.
  const animalSoundIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/^(?:crow|crows|crowed|crowing)$/.test(w) && n1 === 'about')
      return true;
    if (/^(?:trumpet|trumpets|trumpeted|trumpeting)$/.test(w)
      && (/^(?:success|victory|news|achievements?)$/.test(n1)
        || (det.test(n1)
          && /^(?:success|victory|news|achievements?)$/.test(n2))))
      return true;
    if (/^(?:honk|honks|honked|honking)$/.test(w)
      && /^(?:her|his|their|my|your)$/.test(n1) && n2 === 'nose')
      return true;
    if (/^(?:twitter|twitters|twittered|twittering)$/.test(w)
      && n1 === 'about')
      return true;
    return false;
  };
  // Departure/body idioms move no layer: weighing options
  // or words, a worry weighing ON a mind, stretching the
  // truth or a budget, and leaning on a person for help
  // are not weighing/stretching/leaning a thing on screen.
  // Weighing rice, stretching arms and leaning against a
  // wall keep their beat.
  const departureBodyIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/^(?:weigh|weighs|weighed|weighing)$/.test(w)
      && (n1 === 'on'
        || (det.test(n1) && /^(?:options|words|pros|cons)$/.test(n2))))
      return true;
    if (/^(?:stretch|stretches|stretched|stretching)$/.test(w)
      && det.test(n1) && /^(?:truth|budget|patience|imagination)$/.test(n2))
      return true;
    // "for help" names the thing asked for, not a helping.
    if (w === 'help' && words[idx - 1] === 'for') return true;
    if (/^(?:lean|leans|leaned|leant|leaning)$/.test(w) && n1 === 'on'
      && words.slice(idx + 2, idx + 7).some(x => /^(?:help|support)$/.test(x)))
      return true;
    return false;
  };
  // Tool-work idioms work on no layer: hammering home a
  // point or hammering OUT an agreement, nailing an
  // interview/test, screwing UP, being glued TO a screen,
  // taping a conversation (recording it), and welding a
  // team/family together move no thing on screen. Hammering
  // a nail, nailing a picture, gluing paper, taping a box
  // and welding a gate keep their patient beat. Compound
  // nouns (nail polish, tape measure, sand bank) name the
  // thing; the following verb is the event.
  const toolWorkIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/^(?:hammer|hammers|hammered|hammering)$/.test(w)
      && ((n1 === 'home' && det.test(n2)) || n1 === 'out')) return true;
    if (/^(?:nail|nails|nailed|nailing)$/.test(w)
      && det.test(n1)
      && /^(?:interview|test|audition|performance|exam|presentation)$/.test(n2))
      return true;
    if (w === 'nail' && /^(?:polish|file|clipper|clippers)$/.test(n1))
      return true;
    if (/^(?:screw|screws|screwed|screwing)$/.test(w) && n1 === 'up')
      return true;
    if (/^(?:glue|glues|glued|gluing)$/.test(w) && n1 === 'to')
      return true;
    if (/^(?:tape|tapes|taped|taping)$/.test(w)
      && ((det.test(n1)
          && /^(?:conversation|interview|show|programme|program)$/.test(n2))
        || /^(?:measure|recorder|deck)$/.test(n1))) return true;
    if (/^(?:weld|welds|welded|welding)$/.test(w)
      && det.test(n1)
      && /^(?:team|family|community|nation|group)$/.test(n2)) return true;
    if (w === 'sand'
      && /^(?:bank|banks|dune|dunes|castle|castles|pit|pits)$/.test(n1))
      return true;
    if (w === 'hammer' && /^(?:blow|blows)$/.test(n1)) return true;
    if (w === 'measure' && words[idx - 1] === 'tape') return true;
    return false;
  };
  // Expression idioms express at no layer: frowning ON/UPON
  // a practice disapproves of it, a light winking OUT goes
  // out, a glaring mistake/light and a staring contest are
  // adjective/compound spellings, and interrupting silence
  // breaks no person's speech. Frowning at a letter,
  // winking at a sister and interrupting a teacher keep
  // their beat.
  const expressionIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/^(?:frown|frowns|frowned|frowning)$/.test(w)
      && /^(?:on|upon)$/.test(n1)) return true;
    if (/^(?:wink|winks|winked|winking)$/.test(w) && n1 === 'out')
      return true;
    if (w === 'glaring'
      && /^(?:mistake|error|light|sun|sunlight|omission|inconsistency)$/.test(n1))
      return true;
    if (w === 'staring' && /^(?:contest|match|game)$/.test(n1))
      return true;
    if (/^(?:interrupt|interrupts|interrupted|interrupting)$/.test(w)
      && ((det.test(n1) && /^(?:silence|quiet|flow)$/.test(n2))
        || /^(?:silence|quiet)$/.test(n1))) return true;
    return false;
  };
  // Booking/study/care idioms act on no layer: weeding OUT
  // removes by selection, a bounced cheque fails payment,
  // shaving seconds off trims a time, bathing in light/
  // glory is figurative, and reserving judgement withholds
  // it. Noun compounds (booking office, study room, shell
  // company, dress rehearsal/code, practice session) name
  // the thing; the following verb is the event. Booking a
  // ticket, weeding a garden, bouncing a ball and bathing
  // a baby keep their patient beat.
  const everydayPatientIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/^(?:weed|weeds|weeded|weeding)$/.test(w) && n1 === 'out')
      return true;
    if (/^(?:bounce|bounces|bounced|bouncing)$/.test(w)
      && ((det.test(n1) && /^(?:cheque|check)$/.test(n2))
        || /^(?:cheque|check)$/.test(n1)
        || /^(?:cheque|check)$/.test(words[idx - 1] ?? ''))) return true;
    if (w === 'light' && words[idx - 1] === 'in'
      && /^(?:bathe|bathes|bathed|bathing)$/.test(words[idx - 2] ?? ''))
      return true;
    if (/^(?:shave|shaves|shaved|shaving)$/.test(w)
      && /^(?:seconds|minutes|time)$/.test(n1)) return true;
    if (/^(?:bathe|bathes|bathed|bathing)$/.test(w) && n1 === 'in'
      && /^(?:light|glory|sunlight|moonlight)$/.test(n2)) return true;
    if (/^(?:reserve|reserves|reserved|reserving)$/.test(w)
      && ((det.test(n1) && /^(?:judgement|judgment)$/.test(n2))
        || /^(?:judgement|judgment)$/.test(n1))) return true;
    if (w === 'booking'
      && /^(?:office|clerk|window|counter|form)$/.test(n1)) return true;
    if (w === 'study'
      && /^(?:room|hall|table|desk|group|material|materials)$/.test(n1))
      return true;
    if (w === 'shell' && /^(?:company|companies)$/.test(n1)) return true;
    if (w === 'dress'
      && /^(?:rehearsal|code|shop|maker|shirt)$/.test(n1)) return true;
    if (w === 'practice'
      && /^(?:session|sessions|match|matches|ground|grounds)$/.test(n1))
      return true;
    // Plural noun spellings heading into a preposition are
    // the thing ("donated the school books beside the
    // boat", "her studies in the village"), not a third-
    // person verb — that reading needs its object after it
    // ("she books a ticket") or a pronoun subject.
    if (/^(?:books|studies|shells|dresses)$/.test(w)
      && !/^(?:she|he|it|they|we|you|i)$/.test(words[idx - 1] ?? '')
      && (n1 === '' || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|and|but|then)$/.test(n1)))
      return true;
    return false;
  };
  // Boarding/body idioms move no layer: boarding UP a
  // window covers it, a boarding house/pass/school names a
  // place or card, embarking on a project/career is
  // figurative, a lamp set/was alight is a state, breathing
  // one's last is dying (not a breath), breathing a sigh
  // is the sigh's beat, and feeling faint is a state.
  // Boarding a ferry, alighting from a train, shivering in
  // the cold and fainting in the heat keep their beat.
  const boardingBodyIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    if (/^(?:board|boards|boarded|boarding)$/.test(w) && n1 === 'up')
      return true;
    if (w === 'boarding'
      && /^(?:house|pass|school|gate|time|card|kennels)$/.test(n1))
      return true;
    if (/^(?:embark|embarks|embarked|embarking)$/.test(w)
      && n1 === 'on' && det.test(n2)
      && (/^(?:project|career|programme|program|campaign)$/
          .test(words[idx + 3] ?? '')
        || /^(?:new|long|big|major)$/.test(words[idx + 3] ?? '')
          && /^(?:project|career|programme|program|campaign)$/
            .test(words[idx + 4] ?? ''))) return true;
    // "Boarding began at dawn" names the process; the
    // beginning is the event, not a second boarding beat.
    if (w === 'boarding'
      && /^(?:began|begins|beginning|started|starts|was|is|took|takes)$/
        .test(n1)) return true;
    // A determiner-led -ing body/boarding word describing
    // the next noun is not the event: "a shivering child
    // waited", "the panting dog rested" — the clause's
    // real verb follows. "She was shivering" and
    // "children shivering in the cold" keep their beat.
    if (/^(?:shivering|breathing|fainting|sweating|panting|boarding|alighting|embarking|disembarking)$/
        .test(w)
      && /^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its)$/
        .test(words[idx - 1] ?? '')
      && !!n1 && !/^(?:in|on|at|with|from|to|and|but|then)$/.test(n1)
      && (/(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are)$/
          .test(n2))) return true;
    if (w === 'alight'
      && words.slice(Math.max(0, idx - 3), idx).some(x =>
        /^(?:set|sets|setting|caught|catch|catches|was|were|is|are|been)$/
          .test(x))) return true;
    if (/^(?:breathe|breathes|breathed|breathing)$/.test(w)
      && ((/^(?:his|her|their|my|your)$/.test(n1) && n2 === 'last')
        || (det.test(n1) && n2 === 'sigh'))) return true;
    if (w === 'faint'
      && /^(?:feel|feels|felt|look|looks|looked|grow|grows|grew|become|became)$/
        .test(words[idx - 1] ?? '')) return true;
    if (w === 'faint' && !!n1
      && !/^(?:in|on|at|with|from|away|and|but|then)$/.test(n1)
      && !/(?:ly)$/.test(n1)
      && /^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its)$/
        .test(words[idx - 1] ?? '')) return true;
    return false;
  };
  // Small-event idioms act on no layer: underlining or
  // highlighting an importance/risk is emphasis, circling
  // back is returning to a topic, ticking all the boxes
  // is satisfying requirements, crossing out an idea is
  // rejecting it, news leaking and spilling a secret are
  // telling, and a marked improvement is a degree, not a
  // mark on a thing. Plural noun spellings heading into a
  // preposition ("the queues at the counter", "her
  // highlights in the book") name the thing; the following
  // verb is the event. Underlining a sentence, circling
  // an answer, water dripping, a roof leaking, milk
  // spilling, birds flocking and children queueing keep
  // their beat.
  const smallEventIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const object = det.test(n1) ? n2 : n1;
    if (/^(?:underline|underlines|underlined|underlining|highlight|highlights|highlighted|highlighting)$/.test(w)
      && /^(?:importance|risk|risks|need|problem|fact|point|difference|danger|value)$/.test(object))
      return true;
    if (/^(?:circle|circles|circled|circling)$/.test(w)) {
      if (n1 === 'back' || n1 === 'of') return true;
      const marking = /^(?:answer|word|name|date|box|page|paragraph|line|number|sentence|place|spot|route)$/.test(object)
        || words.slice(idx + 1, idx + 8).some(x => /^(?:map|page)$/.test(x));
      // Circling a place or overhead is movement, not
      // marking (probe 2026-12-25: "the plane circled
      // the village", "birds circled above the lake"
      // answered nothing, while circling an answer
      // already answered). The mover owns that beat
      // (ownership in beatsForLayer); abstract subjects
      // circling ("thoughts circled", "rumours circled
      // the village") enact nothing.
      const subject = words.slice(Math.max(0, idx - 3), idx)
        .filter(x => !/^(?:the|a|an|this|that|these|those|had|has|have|was|were|is|are|slowly|then)$/.test(x))
        .pop() ?? '';
      const movement = !/^(?:thought|thoughts|rumour|rumours|rumor|rumors|news|story|stories|idea|ideas|memory|memories)$/.test(subject)
        && (/^(?:above|around|over|round|about|overhead)$/.test(n1)
          || /^(?:village|lake|island|table|tree|tower|field|fields|harbour|harbor|house|market|well|boat|ferry|hill|pond|garden|courtyard|shore|bay|mountain|roof|fire|gate|bridge|school|clinic)$/.test(object)
          || (/^(?:plane|bird|birds|eagle|eagles|kite|kites|helicopter|gull|gulls|vulture|vultures|hawk|hawks)$/.test(subject)
            && /^(?:in|on|at|above|around|over|overhead|)$/.test(n1)));
      if (!marking && !movement) return true;
    }
    if (/^(?:mark|marks|marked|marking)$/.test(w)
      && (/^(?:improvement|change|difference|occasion|anniversary|beginning|end|contrast)$/.test(object)
        || (object === 'marked'
          && /^(?:improvement|change|difference|contrast)$/.test(words[idx + 3] ?? ''))
        || (n1 === 'my' && n2 === 'words')
        || words[idx - 1] === 'question'
        || (words[idx - 1] === 'water' && words[idx - 2] === 'high')))
      return true;
    if (/^(?:tick|ticks|ticked|ticking)$/.test(w)
      && /^(?:all|every)$/.test(n1)
      && (/^(?:box|boxes)$/.test(n2)
        || (det.test(n2) && /^(?:box|boxes)$/.test(words[idx + 3] ?? ''))))
      return true;
    if (/^(?:cross|crosses|crossed|crossing)$/.test(w) && n1 === 'out'
      && /^(?:idea|plan|option|possibility)$/.test(det.test(n2) ? words[idx + 3] ?? '' : n2))
      return true;
    if (/^(?:drip|drips|dripped|dripping)$/.test(w) && n1 === 'with')
      return true;
    if (/^(?:leak|leaks|leaked|leaking)$/.test(w)
      && (/^(?:news|information|details|secret|secrets)$/.test(words[idx - 1] ?? '')
        || /^(?:news|information|details|secret|secrets)$/.test(object)))
      return true;
    if (/^(?:spill|spills|spilled|spilt|spilling)$/.test(w)
      && /^(?:secret|secrets|beans)$/.test(object))
      return true;
    if (/^(?:unplug|unplugs|unplugged|unplugging)$/.test(w)
      && (n1 === 'from'
        || (!det.test(n1)
          && !/^(?:was|were|is|are|been)$/.test(words[idx - 1] ?? ''))))
      return true;
    // A determiner-led -ing small-event word describing
    // the next noun is not the event: "the queueing
    // children waited", "the dripping tap filled".
    if (/^(?:queueing|queuing|underlining|highlighting|circling|marking|dripping|leaking|spilling|trickling|flocking)$/.test(w)
      && det.test(words[idx - 1] ?? '')
      && !!n1 && !/^(?:in|on|at|with|from|to|for|and|but|then)$/.test(n1)
      && (/(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell)$/.test(n2)))
      return true;
    // Compound noun spill: "an oil spill spread" names
    // the spill; the spreading is the event.
    if (w === 'spill'
      && /^(?:oil|water|chemical|fuel)$/.test(words[idx - 1] ?? ''))
      return true;
    if (/^(?:queues|highlights|circles|marks|drips|leaks|spills|trickles|flocks)$/.test(w)
      && (idx === 0 || det.test(words[idx - 1] ?? '')
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(words[idx - 1] ?? ''))
      && (n1 === '' || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then)$/.test(n1)))
      return true;
    return false;
  };
  // Document/message idioms and noun compounds work on no
  // patient: signing up/off/in, sealing a fate or the
  // deal, filing for divorce, and the compounds type of /
  // print dress / copy book / sign board / note book /
  // email address / phone number / text message / file
  // cabinet / post office / mail boat name the thing, not
  // the work. Plural noun spellings heading into a
  // preposition ("signs of rain", "her notes in the book")
  // name the thing; the following verb is the event.
  // Typing a letter, signing a form, emailing a teacher,
  // sealing an envelope and posting a letter keep their
  // beat.
  const documentIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const object = det.test(n1) ? n2 : n1;
    if (/^(?:sign|signs|signed|signing)$/.test(w)
      && /^(?:up|off|in|out)$/.test(n1)) return true;
    if (/^(?:seal|seals|sealed|sealing)$/.test(w)
      && /^(?:fate|deal)$/.test(object)) return true;
    if (/^(?:file|files|filed|filing)$/.test(w) && n1 === 'for')
      return true;
    if (/^(?:post|posts|posted|posting)$/.test(w) && n1 === 'online')
      return true;
    if (/^(?:type|types|list|lists|copy|copies|print|prints|sign|signs|note|notes)$/.test(w)
      && n1 === 'of') return true;
    if (w === 'print'
      && /^(?:dress|fabric|shirt|shop|maker|makers)$/.test(n1)) return true;
    if (w === 'copy' && /^(?:book|shop|editor)$/.test(n1)) return true;
    if (w === 'sign'
      && /^(?:board|language|post|posts|maker)$/.test(n1)) return true;
    if (w === 'note' && /^(?:book|books|pad)$/.test(n1)) return true;
    if (w === 'email' && /^(?:address|account|inbox)$/.test(n1))
      return true;
    if (w === 'phone'
      && /^(?:number|call|box|booth|charger)$/.test(n1)) return true;
    if (w === 'text' && /^(?:message|messages|book|books)$/.test(n1))
      return true;
    if (w === 'file' && /^(?:cabinet|folder|folders)$/.test(n1))
      return true;
    if (w === 'post'
      && /^(?:office|box|card|cards|man|woman)$/.test(n1)) return true;
    if (w === 'mail'
      && /^(?:box|boat|train|bag|bags|room)$/.test(n1)) return true;
    // A determiner-led -ing document word describing the
    // next noun is not the work: "the typing children
    // waited", "a printing press stood".
    if (/^(?:annotating|footnoting|typing|printing|copying|signing|listing|noting|emailing|phoning|texting|filing|sealing|posting|mailing)$/.test(w)
      && det.test(words[idx - 1] ?? '')
      && !!n1 && !/^(?:in|on|at|with|from|to|for|and|but|then)$/.test(n1)
      && (/(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|rang)$/.test(n2)))
      return true;
    // A singular document noun heading into a preposition
    // is the thing ("mail in the box faded", "the phone
    // in her hand rang"); the verb reading needs its
    // patient after it ("mail the parcel").
    if (/^(?:type|print|copy|sign|list|note|email|phone|text|file|seal|post|mail|footnote)$/.test(w)
      && (idx === 0 || det.test(words[idx - 1] ?? ''))
      && (n1 === '' || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then)$/.test(n1)))
      return true;
    if (/^(?:types|prints|copies|signs|lists|notes|emails|phones|texts|files|seals|posts|mails|footnotes)$/.test(w)
      && (idx === 0 || det.test(words[idx - 1] ?? '')
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry|waiting|bank)$/.test(words[idx - 1] ?? ''))
      && (n1 === '' || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then)$/.test(n1)))
      return true;
    return false;
  };
  // Assessment/medical idioms and noun compounds work on
  // no patient: checking in/out, testing patience or the
  // limits, examining a conscience, curing loneliness,
  // nursing a grudge, and the compounds check list / test
  // paper / grade book / bandage roll / scan report name
  // the thing, not the work. A determiner-led participle
  // describing the next noun ("the tested recipes filled",
  // "vaccinated children waited" after a determiner) is
  // not the event; examining a child, testing water,
  // grading papers, vaccinating children, bandaging a
  // wound and curing a fever keep their beat.
  const medicalIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const object = det.test(n1) ? n2 : n1;
    if (/^(?:check|checks|checked|checking)$/.test(w)
      && /^(?:in|out|up)$/.test(n1)) return true;
    if (/^(?:test|tests|tested|testing)$/.test(w)
      && /^(?:patience|limits|limit)$/.test(object)) return true;
    if (/^(?:examine|examines|examined|examining)$/.test(w)
      && object === 'conscience') return true;
    if (/^(?:cure|cures|cured|curing)$/.test(w)
      && /^(?:loneliness|sadness|boredom)$/.test(object)) return true;
    if (/^(?:nurse|nurses|nursed|nursing)$/.test(w)
      && /^(?:grudge|drink)$/.test(object)) return true;
    if (/^(?:inject|injects|injected|injecting)$/.test(w)
      && /^(?:humour|humor|energy|life)$/.test(object)) return true;
    if (w === 'check'
      && /^(?:list|lists|point|points|up)$/.test(n1)) return true;
    if (w === 'test'
      && /^(?:paper|papers|tube|tubes|result|results|match|matches)$/.test(n1))
      return true;
    if (w === 'grade' && /^(?:book|books|level|levels)$/.test(n1))
      return true;
    if (w === 'bandage' && /^(?:roll|rolls|box)$/.test(n1)) return true;
    if (w === 'scan' && /^(?:report|reports|image|images)$/.test(n1))
      return true;
    if (/^(?:roll|rolls)$/.test(w)
      && /^(?:bandage|paper)$/.test(words[idx - 1] ?? '')) return true;
    if (/^(?:examined|inspected|checked|tested|graded|assessed|evaluated|scanned|diagnosed|vaccinated|bandaged|cured|prescribed|injected|nursed|operated|examining|inspecting|checking|testing|grading|assessing|evaluating|scanning|diagnosing|vaccinating|bandaging|curing|prescribing|injecting|nursing|operating)$/.test(w)
      && det.test(words[idx - 1] ?? '')
      && !!n1 && !/^(?:in|on|at|with|from|to|for|and|but|then|positive|negative)$/.test(n1)
      && (/(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|rang|worked)$/.test(n2)))
      return true;
    if (/^(?:check|test|grade|cure|bandage|scan|nurse)$/.test(w)
      && (idx === 0 || det.test(words[idx - 1] ?? ''))
      && (n1 === '' || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|worked|began|appeared|covered)$/.test(n1)))
      return true;
    if (/^(?:checks|tests|grades|cures|bandages|scans|nurses)$/.test(w)
      && (idx === 0 || det.test(words[idx - 1] ?? '')
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(words[idx - 1] ?? ''))
      && (n1 === '' || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|filled|grew|fell|waited|worked)$/.test(n1)))
      return true;
    return false;
  };
  // Home/kitchen/craft idioms and noun/adjective spellings
  // work on no patient: seasoning words, garnishing or
  // embroidering a story, tidying thoughts, storing
  // memories and patching things (or a quarrel) up are
  // figurative; a tidy room, the store/season/garnish/
  // patch, stores/seasons/garnishes/patches heading into
  // their own verb, the seasoning packet and a determiner-
  // led -ing word describing the next noun ("the tidying
  // children waited") name the thing, not the work.
  // Tidying a room, storing grain, seasoning curry,
  // garnishing a dish, patching a net (up) and
  // embroidering cloth keep their beat.
  const homeCraftIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    const object = n1 === 'up' ? objectAt(idx + 2) : objectAt(idx + 1);
    if (/^(?:tidy|tidies|tidied|tidying|store|stores|stored|storing|season|seasons|seasoned|seasoning|garnish|garnishes|garnished|garnishing|embroider|embroiders|embroidered|embroidering)$/.test(w)
      && /^(?:words|story|stories|truth|tale|tales|thoughts|memories|memory|mind)$/.test(object))
      return true;
    if (/^(?:patch|patches|patched|patching)$/.test(w)
      && ((n1 === 'things' && n2 === 'up')
        || /^(?:quarrel|differences|relationship)$/.test(object)))
      return true;
    // "tidy" after a determiner, or heading a noun phrase,
    // is the adjective; the verb takes its patient after
    // it ("tidy the room", "tidied up the room").
    if (w === 'tidy' && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1) && n1 !== 'up')
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    if (/^(?:store|season|garnish|patch)$/.test(w)
      && ((idx === 0 || det.test(prev)) && nounNext
        // Compound head before its own verb: "the grain
        // store filled" — but a named subject working
        // with a preposition ("cooks season with salt")
        // keeps its verb.
        || (/(?:ed)$/.test(n1)
          && !/^(?:she|he|they|we|you|i|it|to|will|would|can|could|must|began|kept)$/.test(prev))))
      return true;
    if (/^(?:stores|seasons|garnishes|patches)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    // "seasoning" as the noun (the seasoning packet,
    // seasoning covered the dish) and determiner-led -ing
    // words describing the next noun are not the work.
    if (/^(?:tidying|storing|seasoning|garnishing|patching|embroidering)$/.test(w)
      && (det.test(prev) || (w === 'seasoning' && idx === 0))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|and|but|then|up)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered)$/.test(n2)))
      return true;
    return false;
  };
  // Animal-life idioms and noun spellings enact nothing:
  // hatching a plan, hunting/foraging for answers, pecking
  // a cheek (a kiss), grazing a knee (a scrape), thoughts
  // swarming and burrowing into a blanket are figurative;
  // the nest/hatch/swarm/perch/burrow/hunt/forage/peck and
  // their plurals heading into their own verb, and a
  // determiner-led -ing/-ed word describing the next noun
  // ("the grazing cows waited", "the hatched eggs waited"),
  // name the thing, not the living act. Nesting birds,
  // hatching eggs, grazing cows, hunting owls, swarming
  // bees, perching birds, burrowing rabbits, foraging
  // goats and pecking hens keep their beat.
  const animalLifeIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    const object = objectAt(idx + 1);
    if (/^(?:hatch|hatches|hatched|hatching)$/.test(w)
      && /^(?:plan|plans|plot|plots|scheme|schemes|idea|ideas)$/.test(object))
      return true;
    if (/^(?:hunt|hunts|hunted|hunting|forage|forages|foraged|foraging)$/.test(w)
      && n1 === 'for'
      && /^(?:answer|answers|truth|meaning)$/.test(objectAt(idx + 2)))
      return true;
    if (/^(?:peck|pecks|pecked|pecking)$/.test(w)
      && /^(?:cheek|cheeks|forehead)$/.test(object))
      return true;
    if (/^(?:graze|grazes|grazed|grazing)$/.test(w)
      && /^(?:knee|knees|elbow|elbows|arm|arms|leg|legs|skin|cheek|cheeks)$/
        .test(object))
      return true;
    if (/^(?:swarm|swarms|swarmed|swarming)$/.test(w)
      && /^(?:thoughts|memories|questions|worries)$/.test(prev))
      return true;
    if (/^(?:burrow|burrows|burrowed|burrowing)$/.test(w)
      && n1 === 'into'
      && /^(?:blanket|blankets|book|books|papers)$/.test(objectAt(idx + 2)))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    if (/^(?:nest|hatch|swarm|perch|burrow|hunt|forage|peck)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:nests|hatches|swarms|perches|burrows|hunts|pecks)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:nesting|hatching|grazing|hunting|swarming|perching|burrowing|foraging|pecking|nested|hatched|grazed|hunted|swarmed|perched|burrowed|foraged|pecked)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|and|but|then|up|around|under|over|beside|near|behind|below|above)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered)$/.test(n2)))
      return true;
    return false;
  };
  // Journey/life-event idioms and noun spellings enact
  // nothing: news/thoughts travelling, being married to
  // one's work and commuting a sentence are figurative;
  // the journey/tour/commute and their plurals heading
  // into their own verb, and a determiner-led -ing/-ed
  // word describing the next noun ("the travelling
  // families waited", "the married couple waited"), name
  // the thing or state, not the act. Travelling families,
  // migrating birds and marrying people keep their beat
  // when the verb itself is asserted.
  const journeyIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    if (/^(?:travel|travels|travelled|traveled|travelling|traveling|journey|journeys|journeyed|journeying)$/.test(w)
      && /^(?:news|thoughts|memories|rumours|rumors|mind|song|songs|story|stories|voice|voices|words)$/.test(prev))
      return true;
    if (/^(?:marry|marries|married|marrying)$/.test(w)
      && n1 === 'to'
      && /^(?:work|job|career)$/.test(objectAt(idx + 2)))
      return true;
    if (/^(?:commute|commutes|commuted|commuting)$/.test(w)
      && /^(?:sentence|sentences)$/.test(objectAt(idx + 1)))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    if (/^(?:journey|tour|commute)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    // Bare "travel" heading into its own verb is the noun
    // ("travel filled the summer"); "travel to the island"
    // keeps the imperative/mover reading.
    if (w === 'travel' && idx === 0
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:journeys|tours|commutes|travels)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:travelling|traveling|journeying|touring|commuting|migrating|celebrating|marrying|married)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|and|but|then|up|around|under|over|beside|near|behind|below|above|across|south|north)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered)$/.test(n2)))
      return true;
    return false;
  };
  // Market/work/civic idioms and noun spellings enact
  // nothing: electing TO stay is intention, voting with
  // one's feet, investing in hope/time, bargaining for
  // time and firing questions are figurative; the bargain/
  // vote/fire and their plurals heading into their own
  // verb, and a determiner-led -ing/-ed word describing
  // the next noun ("the voting villagers waited", "the
  // elected leader waited", "hired workers waited"), name
  // the thing or state, not the act. Bargaining with a
  // seller, negotiating a fare, investing savings, hiring
  // or firing workers, electing a person and voting for
  // one keep their beat.
  const civicMarketIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    const object = objectAt(idx + 1);
    if (/^(?:elect|elects|elected|electing)$/.test(w) && n1 === 'to')
      return true;
    if (/^(?:vote|votes|voted|voting)$/.test(w)
      && ((n1 === 'with' && /^(?:feet|foot)$/.test(objectAt(idx + 2)))
        || (n1 === 'of' && /^(?:thanks|confidence)$/.test(objectAt(idx + 2)))))
      return true;
    if (/^(?:invest|invests|invested|investing)$/.test(w)
      && (/^(?:hope|trust|faith|time|energy)$/.test(object)
        || (n1 === 'in'
          && /^(?:hope|trust|faith|future)$/.test(objectAt(idx + 2)))))
      return true;
    if (/^(?:bargain|bargains|bargained|bargaining)$/.test(w)
      && n1 === 'for' && objectAt(idx + 2) === 'time')
      return true;
    if (/^(?:fire|fires|fired|firing)$/.test(w)
      && /^(?:questions|question)$/.test(object))
      return true;
    // "caught fire" / "set fire to" / "on fire" name the
    // flame, not a firing.
    if (/^(?:fire|fires)$/.test(w)
      && /^(?:caught|catch|catches|set|sets|on|under)$/.test(prev))
      return true;
    // The noun "questions" after firing is not speech.
    if (/^(?:questions|question)$/.test(w)
      && /^(?:fire|fires|fired|firing)$/.test(prev))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    if (/^(?:bargain|vote|fire)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:bargains|votes|fires)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    // An -ing noun subject heading into its own verb
    // ("hiring began", "voting filled the morning") names
    // the activity, not an act by a layer.
    if (/^(?:bargaining|negotiating|investing|hiring|firing|electing|voting)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:bargaining|negotiating|investing|hiring|firing|electing|voting|bargained|negotiated|invested|hired|fired|elected|voted)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered)$/.test(n2)))
      return true;
    return false;
  };
  // Fastening idioms and noun spellings enact nothing:
  // buttoning a lip / zipping a mouth is silence, zipping
  // or threading THROUGH a place is travel with no patient,
  // threading one's way, fastening eyes/gaze on a thing or
  // fastening ON an idea, lacing a drink, being strapped
  // FOR cash and buckling UNDER pressure work on no layer;
  // the button/zip/braid/thread/strap/lace/buckle and
  // their plurals heading into their own verb, and a
  // determiner-led -ing/-ed word describing the next noun
  // ("the buttoned coat waited", "the braided river
  // split"), name the thing or state, not the act.
  // Fastening a belt, buttoning a coat, zipping a bag,
  // lacing shoes, threading a needle, braiding hair and
  // buckling/strapping a strap keep their beat.
  const fasteningIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    const object = objectAt(idx + 1);
    if (/^(?:button|buttons|buttoned|buttoning|zip|zips|zipped|zipping)$/.test(w)
      && /^(?:lip|lips|mouth)$/.test(object))
      return true;
    if (/^(?:button|buttons|buttoned|buttoning)$/.test(w)
      && n1 === 'up' && /^(?:project|deal|plan|matter|case)$/.test(objectAt(idx + 2)))
      return true;
    if (/^(?:zip|zips|zipped|zipping|thread|threads|threaded|threading)$/.test(w)
      && /^(?:through|along|past|around|between)$/.test(n1))
      return true;
    if (/^(?:thread|threads|threaded|threading)$/.test(w)
      && /^(?:way)$/.test(object))
      return true;
    if (/^(?:fasten|fastens|fastened|fastening)$/.test(w)
      && (/^(?:eyes|eye|gaze|attention)$/.test(object)
        || /^(?:on|upon)$/.test(n1)))
      return true;
    if (/^(?:lace|laces|laced|lacing)$/.test(w)
      && /^(?:tea|coffee|drink|milk|soup)$/.test(object))
      return true;
    if (/^(?:strap|straps|strapped|strapping)$/.test(w) && n1 === 'for')
      return true;
    if (/^(?:buckle|buckles|buckled|buckling)$/.test(w) && n1 === 'under')
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    if (/^(?:button|zip|braid|thread|strap|lace|buckle)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:buttons|zips|braids|threads|straps|laces|buckles)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:fastening|buttoning|zipping|lacing|threading|braiding|buckling|strapping)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:fastening|buttoning|zipping|lacing|threading|braiding|buckling|strapping|fastened|buttoned|zipped|laced|threaded|braided|buckled|strapped|unfastened|unbuttoned|unzipped|unbuckled)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|and|but|then|up|around|under|over|beside|near|behind|below|above)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|split)$/.test(n2)))
      return true;
    return false;
  };
  // Rescue/protection/attack idioms and noun spellings
  // enact nothing: rescuing a reputation, protecting
  // pride, defending a decision, guarding a secret and
  // attacking a problem/poverty work on no layer; the
  // rescue/attack/guard/shield/shelter and their plurals
  // heading into their own verb, a compound noun ("the
  // rescue boat sailed") and a determiner-led -ing/-ed
  // word describing the next noun ("the protected
  // village waited", "the rescued children waited"),
  // name the thing or state, not the act. Rescuing
  // children, protecting a village, defending a bridge,
  // attacking sheep, guarding a gate, shielding houses
  // and sheltering a family keep their beat, as does
  // sheltering from rain (the subject's own act).
  const protectionIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    const object = objectAt(idx + 1);
    if (/^(?:rescue|rescues|rescued|rescuing|protect|protects|protected|protecting|defend|defends|defended|defending|guard|guards|guarded|guarding)$/.test(w)
      && /^(?:reputation|pride|decision|secret|secrets|privacy|honour|honor|image)$/.test(object))
      return true;
    if (/^(?:attack|attacks|attacked|attacking)$/.test(w)
      && /^(?:problem|poverty|hunger)$/.test(object))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    if (/^(?:rescue|attack|guard|shield|shelter)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:rescues|attacks|guards|shields|shelters)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:rescuing|protecting|defending|attacking|guarding|shielding|sheltering)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:rescue|attack|guard|shield|shelter|rescuing|protecting|defending|attacking|guarding|shielding|sheltering|rescued|protected|defended|attacked|guarded|shielded|sheltered)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered)$/.test(n2)))
      return true;
    return false;
  };
  // Digital idioms and noun spellings enact nothing:
  // downloading worries, deleting doubts, uploading anger
  // and installing hope/fear work on no layer; the
  // download/upload and their plurals heading into their
  // own verb, a compound noun ("the download speed rose")
  // and a determiner-led -ing/-ed word describing the next
  // noun ("the installed app waited", "the deleted photo
  // vanished"), name the thing or state, not the act.
  // Downloading a file, uploading a video, installing an
  // app and deleting a photo keep their beat.
  const digitalIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    const object = objectAt(idx + 1);
    if (/^(?:download|downloads|downloaded|downloading|upload|uploads|uploaded|uploading|install|installs|installed|installing|delete|deletes|deleted|deleting)$/.test(w)
      && /^(?:worries|worry|doubts|doubt|anger|hope|fear|confidence|sorrow|memories|memory)$/.test(object))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    if (/^(?:download|upload)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:downloads|uploads)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:downloading|uploading|installing|deleting)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:download|upload|downloading|uploading|installing|deleting|downloaded|uploaded|installed|deleted)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened)$/.test(n2)))
      return true;
    return false;
  };
  // Performance and production idioms and noun spellings
  // enact nothing: composing herself/thoughts or a thing
  // composed of bamboo, directing her attention, acting
  // as a guide or acting up, and work translating into
  // fame work on no layer; the act/record/edit and their
  // plurals heading into their own verb, a compound noun
  // ("the record player played") and a determiner-led
  // -ing/-ed word describing the next noun ("the recorded
  // song played", "the edited video opened"), name the
  // thing or state, not the act. Performing a song,
  // acting a play, composing a tune, directing a film,
  // editing a video, recording a song, translating a
  // letter and summarising a report keep their beat.
  const performanceIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    const object = objectAt(idx + 1);
    if (/^(?:compose|composes|composed|composing)$/.test(w)
      && (/^(?:herself|himself|themselves|thoughts)$/.test(object)
        || n1 === 'of'))
      return true;
    if (/^(?:directs|directed|directing)$/.test(w)
      && /^(?:attention|gaze|eyes)$/.test(object))
      return true;
    if (/^(?:act|acts|acted|acting)$/.test(w)
      && /^(?:as|up)$/.test(n1))
      return true;
    if (/^(?:translate|translates|translated|translating)$/.test(w)
      && n1 === 'into'
      && /^(?:success|fame|money|victory)$/.test(objectAt(idx + 2)))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    if (/^(?:act|record|edit)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:acts|records|edits)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:performing|acting|composing|directing|editing|recording|translating|summarising|summarizing)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:perform|performing|performed|act|acting|acted|compose|composing|composed|directing|directed|edit|editing|edited|record|recording|recorded|translate|translating|translated|summarise|summarising|summarised|summarize|summarizing|summarized)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played)$/.test(n2)))
      return true;
    return false;
  };
  // Field-treatment and reckoning noun/adjective spellings
  // enact nothing: the spray/estimate/survey/total and
  // their plurals heading into their own verb, a compound
  // noun ("the compost heap steamed", "average income
  // rose", "the spray cans filled") and a determiner-led
  // -ing/-ed word describing the next noun ("the sprayed
  // crops waited", "a calculated risk", "the estimated
  // cost rose"), name the thing or state, not the act;
  // calculating chances/odds works on no layer.
  // Fertilising a field, spraying crops, composting
  // leaves, mulching seedlings, grafting a tree,
  // pollinating flowers, shearing sheep, calculating a
  // cost, estimating a harvest, surveying land, totalling
  // a bill and averaging scores keep their beat.
  const fieldReckoningIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    const object = objectAt(idx + 1);
    if (/^(?:calculate|calculates|calculated|calculating|estimate|estimates|estimated|estimating)$/.test(w)
      && /^(?:chances|odds)$/.test(object))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    if (/^(?:spray|compost|mulch|manure|graft|shear|estimate|survey|total|average)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:sprays|estimates|surveys|totals|averages)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:fertilising|fertilizing|spraying|composting|mulching|grafting|pollinating|shearing|manuring|calculating|estimating|surveying|totalling|totaling|averaging)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:fertilise|fertilising|fertilised|fertilize|fertilizing|fertilized|spray|spraying|sprayed|compost|composting|composted|mulch|mulching|mulched|graft|grafting|grafted|pollinate|pollinating|pollinated|shear|shearing|sheared|manure|manuring|manured|calculate|calculating|calculated|estimate|estimating|estimated|survey|surveying|surveyed|total|totalling|totaling|totalled|totaled|average|averaging|averaged)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed)$/.test(n2)))
      return true;
    return false;
  };
  // Preserving/processing and admin noun/adjective
  // spellings enact nothing: the filter/label/crate/
  // budget/audit/invoice/register and their plurals
  // heading into their own verb, and a determiner-led
  // -ing/-ed word describing the next noun ("the
  // bottled juice waited", "the labelled jars waited"),
  // name the thing or state, not the act. Figurative
  // uses work on no layer: diluting the truth, bottling
  // up anger, smoking out bees, canning a project,
  // labelling a person, registering a protest,
  // discharging a duty and referring to a book in
  // speech. Filtering water, pickling mangoes, bottling
  // juice, labelling jars, budgeting money, auditing
  // accounts, registering children, discharging and
  // referring a patient keep their beat.
  const preservingAdminIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    const object = objectAt(idx + 1);
    if (/^(?:dilute|dilutes|diluted|diluting)$/.test(w)
      && /^(?:truth|quality|effect|impact|message)$/.test(object))
      return true;
    if (/^(?:bottle|bottles|bottled|bottling)$/.test(w) && n1 === 'up')
      return true;
    if (/^(?:smoke|smokes|smoked|smoking)$/.test(w) && n1 === 'out')
      return true;
    if (/^(?:canned|canning)$/.test(w)
      && /^(?:project|plan)$/.test(object))
      return true;
    if (/^(?:label|labels|labelled|labelling|labeled|labeling)$/.test(w)
      && /^(?:her|him|them|me|us)$/.test(n1))
      return true;
    if (/^(?:register|registers|registered|registering)$/.test(w)
      && object === 'protest')
      return true;
    if (/^(?:discharge|discharges|discharged|discharging)$/.test(w)
      && /^(?:duty|duties|responsibility|responsibilities)$/.test(object))
      return true;
    if (/^(?:refer|refers|referred|referring)$/.test(w) && n1 === 'to')
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    if (/^(?:filter|pickle|smoke|bottle|label|crate|budget|audit|invoice|licence|license|register|discharge)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:filters|pickles|bottles|labels|crates|budgets|audits|invoices|licences|licenses|registers|discharges)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:diluting|filtering|purifying|distilling|fermenting|pickling|smoking|bottling|canning|labelling|labeling|crating|budgeting|auditing|invoicing|insuring|licensing|registering|enrolling|discharging|referring)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:dilute|diluting|diluted|filter|filtering|filtered|purify|purifying|purified|distil|distill|distilling|distilled|ferment|fermenting|fermented|pickle|pickling|pickled|smoke|smoking|smoked|bottle|bottling|bottled|canning|canned|label|labelling|labeling|labelled|labeled|crate|crating|crated|budget|budgeting|budgeted|audit|auditing|audited|invoice|invoicing|invoiced|insure|insuring|insured|licence|license|licensing|licensed|register|registering|registered|enrol|enroll|enrolling|enrolled|discharge|discharging|discharged|refer|referring|referred)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed)$/.test(n2)))
      return true;
    return false;
  };
  // Surface-finishing and fitting noun/adjective
  // spellings enact nothing: the dye/plaster/varnish/
  // stain/tiles/wires/bricks/cement heading into their
  // own verb, and a determiner-led -ing/-ed word
  // describing the next noun ("the dyed cloth waited",
  // "the paved road waited", "the fitted kitchen
  // waited"), name the thing or state, not the act.
  // Figurative uses work on no layer: paving the way,
  // whitewashing a scandal, staining a reputation,
  // fitting a description or the bill, connecting the
  // dots, wiring money, plumbing the depths and
  // cementing a friendship or deal. Dyeing cloth,
  // paving a road, plastering a wall, fitting a pipe,
  // connecting wires, wiring a house, bricking a wall
  // and cementing a floor keep their beat.
  const surfaceFittingIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    const object = objectAt(idx + 1);
    if (/^(?:pave|paves|paved|paving)$/.test(w) && object === 'way')
      return true;
    if (/^(?:whitewash|whitewashes|whitewashed|whitewashing)$/.test(w)
      && /^(?:scandal|report|record|history|truth)$/.test(object))
      return true;
    if (/^(?:stain|stains|stained|staining)$/.test(w)
      && /^(?:reputation|name|honour|honor)$/.test(object))
      return true;
    if (/^(?:fit|fits|fitted|fitting)$/.test(w)
      && /^(?:description|bill|profile|pattern)$/.test(object))
      return true;
    if (/^(?:connect|connects|connected|connecting)$/.test(w)
      && object === 'dots')
      return true;
    if (/^(?:wire|wires|wired|wiring)$/.test(w)
      && /^(?:money|funds|payment)$/.test(object))
      return true;
    if (/^(?:plumb|plumbs|plumbed|plumbing)$/.test(w)
      && /^(?:depths|depth)$/.test(object))
      return true;
    if (/^(?:cement|cements|cemented|cementing)$/.test(w)
      && /^(?:friendship|deal|bond|relationship|alliance)$/.test(object))
      return true;
    if (/^(?:resurface|resurfaces|resurfaced|resurfacing)$/.test(w)
      && /^(?:memories|memory|rumours|rumors|fears|doubts)$/.test(prev))
      return true;
    // A plural spelling right after its verb is the
    // object noun, not a second act: "he connects
    // wires" answered on both connects and wires.
    if (/^(?:dyes|stains|tiles|fits|wires|bricks)$/.test(w)
      && BEAT_FAMILIES.some(([, re]) => re.test(prev)))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    if (/^(?:dye|plaster|varnish|stain|tile|fit|wire|brick|cement)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:dyes|stains|tiles|fits|wires|bricks)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:dyeing|paving|plastering|whitewashing|varnishing|staining|resurfacing|tiling|retiling|fitting|connecting|wiring|plumbing|bricking|cementing)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:dye|dyeing|dyed|pave|paving|paved|plaster|plastering|plastered|whitewash|whitewashing|whitewashed|varnish|varnishing|varnished|stain|staining|stained|resurface|resurfacing|resurfaced|tile|tiling|tiled|retile|retiling|retiled|fit|fitting|fitted|connect|connecting|connected|wire|wiring|wired|plumb|plumbing|plumbed|brick|bricking|bricked|cement|cementing|cemented)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed)$/.test(n2)))
      return true;
    return false;
  };
  // Redo/undo and handling noun/adjective spellings
  // enact nothing: the pile/air/scrape/restart heading
  // into their own verb, and a determiner-led -ing/-ed
  // word describing the next noun ("the rebuilt bridge
  // waited", "the unloaded sacks waited"), name the
  // thing or state, not the act. Figurative uses work
  // on no layer: rebuilding trust, rewriting history,
  // reopening a debate or wound, recharging her
  // batteries, reconnecting with friends, a story
  // unfolding, untangling a mystery, scraping by or
  // through an exam, unloading worries and airing
  // views. Replanting seedlings, rebuilding a bridge,
  // refilling a tank, unfolding cloth, scraping a pan,
  // unloading sacks, piling bricks and airing quilts
  // keep their beat.
  const redoUndoHandlingIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const objectAt = (j: number) => det.test(words[j] ?? '')
      ? (words[j + 1] ?? '') : (words[j] ?? '');
    const object = objectAt(idx + 1);
    if (/^(?:rebuild|rebuilds|rebuilt|rebuilding)$/.test(w)
      && /^(?:trust|confidence|relationship|life|reputation)$/.test(object))
      return true;
    if (/^(?:rewrite|rewrites|rewrote|rewritten|rewriting)$/.test(w)
      && /^(?:history|rules|rule|past|record)$/.test(object))
      return true;
    if (/^(?:reopen|reopens|reopened|reopening)$/.test(w)
      && /^(?:debate|wound|argument|discussion)$/.test(object))
      return true;
    if (/^(?:recharge|recharges|recharged|recharging)$/.test(w)
      && /^(?:batteries|battery)$/.test(object)
      && /^(?:her|his|their|my|your)$/.test(n1))
      return true;
    if (/^(?:reconnect|reconnects|reconnected|reconnecting)$/.test(w)
      && n1 === 'with')
      return true;
    if (/^(?:unfold|unfolds|unfolded|unfolding)$/.test(w)
      && /^(?:story|events|event|drama|scene)$/.test(prev))
      return true;
    if (/^(?:untangle|untangles|untangled|untangling)$/.test(w)
      && /^(?:mystery|mess|problem|truth)$/.test(object))
      return true;
    if (/^(?:scrape|scrapes|scraped|scraping)$/.test(w)
      && /^(?:by|through)$/.test(n1))
      return true;
    if (/^(?:unload|unloads|unloaded|unloading)$/.test(w)
      && /^(?:worries|worry|burden|anger)$/.test(object))
      return true;
    if (/^(?:air|airs|aired|airing)$/.test(w)
      && /^(?:views|view|grievances|grievance|opinions|opinion|complaints)$/.test(object))
      return true;
    // A plural spelling right after its verb is the
    // object noun, not a second act: "she piles
    // bricks" answered on bricks alone before pile
    // itself had a beat.
    if (/^(?:piles|airs|scrapes)$/.test(w)
      && BEAT_FAMILIES.some(([, re]) => re.test(prev)))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own verb
    // is the subject thing, modifier or not: "the
    // compost pile steamed" answered on pile as well
    // as steamed. "Workers pile bricks" keeps its
    // beat — bricks is no verb.
    if (/^(?:pile|air|scrape|restart|recharge)$/.test(w)
      && (/(?:ed)$/.test(n1)
        || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:pile|air|scrape|restart|recharge)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:piles|airs|scrapes)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:replanting|rebuilding|repainting|refilling|rewriting|reopening|repaving|recharging|restarting|reconnecting|rewiring|unfolding|unwrapping|untangling|scraping|unloading|piling|airing)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:replant|replanting|replanted|rebuild|rebuilding|rebuilt|repaint|repainting|repainted|refill|refilling|refilled|rewrite|rewriting|rewrote|rewritten|reopen|reopening|reopened|repave|repaving|repaved|recharge|recharging|recharged|restart|restarting|restarted|reconnect|reconnecting|reconnected|rewire|rewiring|rewired|unfold|unfolding|unfolded|unwrap|unwrapping|unwrapped|untangle|untangling|untangled|scrape|scraping|scraped|unload|unloading|unloaded|pile|piling|piled|air|airing|aired)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed)$/.test(n2)))
      return true;
    return false;
  };
  // Burying/unearthing and everyday noun/adjective
  // spellings enact nothing: the train/coach/trade/
  // support heading into its own verb, a determiner-led
  // -ing/-ed word describing the next noun ("the buried
  // box waited", "the selected children waited"), and
  // bare level/smooth/trim naming the thing. Figurative
  // uses work on no layer: burying the hatchet or past,
  // concealing feelings, unearthing truth, exposing a
  // lie, levelling an accusation, smoothing over,
  // hemming in, latching onto, a knotted stomach,
  // trimming a budget, training her eyes, trading
  // places and supporting an idea. Burying a box,
  // unearthing a pot, levelling ground, training
  // workers and selecting fish keep their beat.
  const burialEverydayIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    if (/^(?:bury|buries|buried|burying)$/.test(w)
      && (/^(?:hatchet|past|herself|himself|themselves)$/.test(object)
        || n1 === 'in'))
      return true;
    if (/^(?:conceal|conceals|concealed|concealing)$/.test(w)
      && /^(?:feelings|emotions|truth|identity)$/.test(object))
      return true;
    if (/^(?:unearth|unearths|unearthed|unearthing)$/.test(w)
      && /^(?:truth|secret|secrets|scandal)$/.test(object))
      return true;
    if (/^(?:expose|exposes|exposed|exposing)$/.test(w)
      && /^(?:lie|lies|truth|fraud|corruption)$/.test(object))
      return true;
    if (/^(?:level|levels|levelled|levelling|leveled|leveling)$/.test(w)
      && (/^(?:accusation|charge|charges|criticism)$/.test(object)
        || n1 === 'with'))
      return true;
    if (/^(?:smooth|smooths|smoothed|smoothing)$/.test(w)
      && (n1 === 'over' || /^(?:way|path)$/.test(object)))
      return true;
    if (/^(?:hem|hems|hemmed|hemming)$/.test(w) && n1 === 'in')
      return true;
    if (/^(?:latch|latches|latched|latching)$/.test(w) && n1 === 'onto')
      return true;
    if (/^(?:knot|knots|knotted|knotting)$/.test(w)
      && /^(?:stomach|brow)$/.test(prev))
      return true;
    if (/^(?:trim|trims|trimmed|trimming)$/.test(w)
      && /^(?:budget|costs|cost|expenses|spending)$/.test(object))
      return true;
    if (/^(?:train|trains|trained|training)$/.test(w)
      && /^(?:eyes|gaze|sights)$/.test(object))
      return true;
    if (/^(?:trade|trades|traded|trading)$/.test(w)
      && /^(?:places|insults|blows)$/.test(object))
      return true;
    if (/^(?:support|supports|supported|supporting)$/.test(w)
      && /^(?:idea|claim|argument|theory|view)$/.test(object))
      return true;
    // A plural spelling right after its verb is the
    // object noun, not a second act: "he trains
    // coaches" answered on both before this guard.
    if (/^(?:levels|hems|latches|knots|trims|trains|coaches|trades|supports|ground|places)$/.test(w)
      && BEAT_FAMILIES.some(([, re]) => re.test(prev)))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own verb
    // is the subject thing: "the train arrived", "the
    // support came". "Workers train farmers" keeps its
    // beat — farmers is no verb.
    if (/^(?:level|hem|latch|knot|trim|train|coach|trade|support)$/.test(w)
      && !/s$/.test(prev)
      && (/(?:ed)$/.test(n1)
        || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:level|smooth|hem|latch|knot|trim|train|coach|trade|support)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:levels|hems|latches|knots|trims|trains|coaches|trades|supports|selects)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:burying|concealing|unearthing|excavating|exposing|levelling|leveling|smoothing|hemming|latching|knotting|organising|organizing|trimming|training|coaching|distributing|trading|supporting|assisting|selecting)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:bury|burying|buried|conceal|concealing|concealed|unearth|unearthing|unearthed|excavate|excavating|excavated|expose|exposing|exposed|level|levelling|leveling|levelled|leveled|smooth|smoothing|smoothed|hem|hemming|hemmed|latch|latching|latched|knot|knotting|knotted|organise|organising|organised|organize|organizing|organized|trim|trimming|trimmed|train|training|trained|coach|coaching|coached|distribute|distributing|distributed|trade|trading|traded|support|supporting|supported|assist|assisting|assisted|select|selecting|selected)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed)$/.test(n2)))
      return true;
    return false;
  };
  // Recognition/appointment noun spellings enact
  // nothing: the award/reward/honour/rank/rate/
  // score/transfer/top/graduate heading into its
  // own verb, a determiner-led -ing/-ed word
  // describing the next noun ("the appointed
  // teacher waited", "the dismissed guard waited"
  // — guard there is the person, not a guarding),
  // and marks after a number ("scored forty marks"
  // is the scoring, not a marking). Figurative
  // uses work on no layer: honouring a promise,
  // dismissing an idea, suspending judgement,
  // failing to arrive, awarding herself a rest.
  // Awarding a prize, promoting students,
  // dismissing a guard, scoring marks and failing
  // an exam keep their beat.
  const recognitionIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    if (/^(?:honour|honours|honoured|honouring|honor|honors|honored|honoring)$/.test(w)
      && /^(?:promise|commitment|word|agreement|contract)$/.test(object))
      return true;
    if (/^(?:dismiss|dismisses|dismissed|dismissing)$/.test(w)
      && /^(?:idea|claim|thought|concern|concerns|suggestion|notion)$/.test(object))
      return true;
    if (/^(?:suspend|suspends|suspended|suspending)$/.test(w)
      && /^(?:judgement|judgment|disbelief)$/.test(object))
      return true;
    if (/^(?:fail|fails|failed|failing)$/.test(w)
      && (n1 === 'to' || (n1 === 'at' && n2 === 'first')))
      return true;
    if (/^(?:award|awards|awarded|awarding|reward|rewards|rewarded|rewarding)$/.test(w)
      && /^(?:herself|himself|themselves|myself)$/.test(n1))
      return true;
    if (/^(?:appoint|appoints|appointed|appointing)$/.test(w)
      && /^(?:time|hour|day|place)$/.test(object))
      return true;
    // The person/thing named right after these verbs
    // is the patient noun, not a second act: "the
    // school dismissed the guard" answered on guard
    // as well, "she scored forty marks" on marks.
    if (w === 'guard'
      && /^(?:dismiss|dismisses|dismissed|dismissing|suspend|suspends|suspended|suspending|expel|expels|expelled|expelling|appoint|appoints|appointed|appointing|promote|promotes|promoted|promoting|demote|demotes|demoted|demoting|transfer|transfers|transferred|transferring)$/.test(prev))
      return true;
    if (w === 'marks'
      && (/^(?:score|scores|scored|scoring)$/.test(prev)
        || /^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|\d+)$/.test(prev)))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own verb
    // is the subject thing: "rank rose", "the rate
    // fell", "score rose". "Workers rank boats" and
    // "she rates boats" keep their beat — boats is
    // no verb.
    if (/^(?:award|reward|honour|honor|rank|rate|score|transfer|top|graduate|fail)$/.test(w)
      && !/s$/.test(prev)
      && (/(?:ed)$/.test(n1)
        || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:award|reward|honour|honor|rank|rate|score|transfer|top|graduate|fail)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:awards|rewards|honours|honors|ranks|rates|scores|transfers|tops|graduates|fails)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry|high|low|top|first|final)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:awarding|rewarding|honouring|honoring|promoting|demoting|transferring|appointing|dismissing|suspending|expelling|ranking|rating|certifying|graduating|qualifying|scoring|failing|topping)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:award|awarding|awarded|reward|rewarding|rewarded|honour|honouring|honoured|honor|honoring|honored|promote|promoting|promoted|demote|demoting|demoted|transfer|transferring|transferred|appoint|appointing|appointed|dismiss|dismissing|dismissed|suspend|suspending|suspended|expel|expelling|expelled|rank|ranking|ranked|rate|rating|rated|certify|certifying|certified|graduate|graduating|graduated|qualify|qualifying|qualified|score|scoring|scored|fail|failing|failed|top|topping|topped)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above|as|first|second|third)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed|celebrated)$/.test(n2)))
      return true;
    return false;
  };
  // Conflict/capture/release idioms and noun
  // spellings enact nothing: seizing an opportunity,
  // capturing attention, freeing a mind, fighting
  // fears, striking a deal, hitting the road and
  // dragging feet work on no layer; the trap/fight/
  // strike/hit/drag/raid/arrest/release/capture
  // heading into its own verb, a determiner-led
  // -ing/-ed word describing the next noun ("the
  // captured fort waited", "the released bird
  // waited") and an adjective label ("hit songs
  // played") name the thing or state, not the act.
  // Capturing a fort, releasing a bird, defeating
  // wolves, striking a bell and dragging a sack
  // keep their beat.
  const conflictIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    if (/^(?:defeat|defeats)$/.test(w)
      && /^(?:accept|accepts|accepted|accepting|admit|admits|admitted|admitting|face|faces|faced|facing|suffer|suffers|suffered|suffering)$/.test(prev))
      return true;
    if (/^(?:seize|seizes|seized|seizing|capture|captures|captured|capturing)$/.test(w)
      && /^(?:opportunity|moment|day|attention|imagination|heart|hearts)$/.test(object))
      return true;
    if (/^(?:release|releases|released|releasing|frees|freed|freeing|liberate|liberates|liberated|liberating)$/.test(w)
      && /^(?:anger|mind|energy|tension|breath|sigh|time|schedule)$/.test(object))
      return true;
    if (/^(?:free|frees|freed|freeing)$/.test(w) && n1 === 'up'
      && /^(?:time|schedule|money|funds)$/.test(det.test(n2) ? (words[idx + 3] ?? '') : n2))
      return true;
    if (/^(?:trap|traps|trapped|trapping|imprison|imprisons|imprisoned|imprisoning)$/.test(w)
      && /^(?:thoughts|mind|attention)$/.test(object))
      return true;
    if (w === 'trapped' && n1 === 'in'
      && /^(?:debt|traffic|meeting|poverty)$/.test(det.test(n2) ? (words[idx + 3] ?? '') : n2))
      return true;
    if (/^(?:fight|fights|fought|fighting|defeat|defeats|defeated|defeating|conquer|conquers|conquered|conquering|resist|resists|resisted|resisting)$/.test(w)
      && /^(?:fear|fears|doubt|doubts|temptation|urge|desire|cancer|illness|disease)$/.test(object))
      return true;
    if (/^(?:strike|strikes|struck|striking)$/.test(w)
      && (/^(?:deal|chord|balance|pose|gold|oil|bargain)$/.test(object)
        || n1 === 'out'
        || (prev === 'clock' && /^(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)$/.test(n1))))
      return true;
    if (/^(?:hit|hits|hitting)$/.test(w)
      && /^(?:road|books|sack|hay|bottle|jackpot)$/.test(object))
      return true;
    if (/^(?:hit|hits|hitting|strike|strikes|struck|striking)$/.test(w)
      && /^(?:news|idea|thought|reality|truth)$/.test(prev)
      && /^(?:her|him|them|me|us)$/.test(n1))
      return true;
    if (/^(?:drag|drags|dragged|dragging)$/.test(w)
      && (/^(?:feet|meeting|conversation)$/.test(object) || n1 === 'on'))
      return true;
    if (/^(?:abandon|abandons|abandoned|abandoning)$/.test(w)
      && /^(?:hope|plan|project|search|idea)$/.test(object))
      return true;
    if (/^(?:flee|flees|fled|fleeing)$/.test(w)
      && /^(?:responsibilities|responsibility|duty|duties)$/.test(object))
      return true;
    if (/^(?:invade|invades|invaded|invading)$/.test(w)
      && /^(?:privacy|space|thoughts|mind)$/.test(object))
      return true;
    if (/^(?:surround|surrounds|surrounded|surrounding|occupy|occupies|occupied|occupying)$/.test(w)
      && /^(?:herself|himself|themselves|myself|mind|time|thoughts)$/.test(n1))
      return true;
    if (w === 'surrounded' && n1 === 'by'
      && /^(?:trees|hills|mountains|fields|water)$/.test(det.test(n2) ? (words[idx + 3] ?? '') : n2))
      return true;
    if (/^(?:occupied|occupying)$/.test(w) && n1 === 'with')
      return true;
    if (/^(?:arrest|arrests|arrested|arresting)$/.test(w)
      && /^(?:development|growth|attention|decline)$/.test(object))
      return true;
    if (/^(?:besiege|besieges|besieged|besieging|ambush|ambushes|ambushed|ambushing)$/.test(w)
      && (/^(?:questions|requests)$/.test(object)
        || words.slice(idx + 1, idx + 6).some((x, k, a) =>
          x === 'with' && /^(?:questions|requests)$/.test(a[k + 1] ?? ''))))
      return true;
    if (/^(?:evacuate|evacuates|evacuated|evacuating)$/.test(w)
      && /^(?:thoughts|mind|fear|fears)$/.test(object))
      return true;
    if (/^(?:surround|surrounds|surrounded|surrounding)$/.test(w)
      && /^(?:trees|hills|mountains|walls|fields)$/.test(prev))
      return true;
    // The thing named right after these verbs is the
    // patient noun, not a second act: "captured the
    // guard" answered on guard as well, "conquered
    // the land" on land, "fought the fire" on fire.
    if (/^(?:guard|land|fire|march|charge|decline|growth|development|attention|questions)$/.test(w)
      && words.slice(Math.max(0, idx - 4), idx).some(x =>
        /^(?:surround|surrounds|surrounded|surrounding|occupy|occupies|occupied|occupying|invade|invades|invaded|invading|conquer|conquers|conquered|conquering|capture|captures|captured|capturing|seize|seizes|seized|seizing|trap|traps|trapped|trapping|ambush|ambushes|ambushed|ambushing|raid|raids|raided|raiding|besiege|besieges|besieged|besieging|fight|fights|fought|fighting|resist|resists|resisted|resisting|strike|strikes|struck|striking|hit|hits|hitting|drag|drags|dragged|dragging|abandon|abandons|abandoned|abandoning|evacuate|evacuates|evacuated|evacuating|arrest|arrests|arrested|arresting|detain|detains|detained|detaining|imprison|imprisons|imprisoned|imprisoning|release|releases|released|releasing|frees|freed|freeing|liberate|liberates|liberated|liberating|defeat|defeats|defeated|defeating|allow|allows|allowed|allowing|permit|permits|permitted|permitting|approve|approves|approved|approving|authorise|authorises|authorised|authorising|authorize|authorizes|authorized|authorizing|acquit|acquits|acquitted|acquitting|pardon|pardons|pardoned|pardoning|include|includes|included|including|convict|convicts|convicted|convicting|sentence|sentences|sentenced|sentencing|fines|fined|fining|ban|bans|banned|banning|prohibit|prohibits|prohibited|prohibiting|forbid|forbids|forbade|forbidden|forbidding|reject|rejects|rejected|rejecting|exclude|excludes|excluded|excluding|block|blocks|blocked|blocking|accuse|accuses|accused|accusing|sue|sues|sued|suing|prosecute|prosecutes|prosecuted|prosecuting)$/.test(x)))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own verb
    // is the subject thing: "the trap waited", "the
    // strike closed the factory", "defeat came".
    // "Workers trap fish" and "she strikes bells"
    // keep their beat — fish/bells is no verb.
    if (/^(?:capture|release|trap|fight|strike|hit|drag|raid|retreat|surrender|arrest|ambush|defeat)$/.test(w)
      && !/s$/.test(prev)
      && (/(?:ed)$/.test(n1)
        || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:capture|release|trap|fight|strike|hit|drag|raid|retreat|surrender|arrest|ambush|defeat)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:captures|releases|traps|fights|strikes|hits|drags|raids|retreats|surrenders|arrests|ambushes|defeats)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry|high|low|top|first|final)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:surrounding|occupying|invading|conquering|capturing|seizing|trapping|ambushing|raiding|besieging|fighting|resisting|striking|hitting|dragging|abandoning|evacuating|fleeing|retreating|arresting|detaining|imprisoning|releasing|freeing|liberating|defeating|surrendering)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:surround|surrounding|surrounded|occupy|occupying|occupied|invade|invading|invaded|conquer|conquering|conquered|capture|capturing|captured|seize|seizing|seized|trap|trapping|trapped|ambush|ambushing|ambushed|raid|raiding|raided|besiege|besieging|besieged|fight|fighting|fought|resist|resisting|resisted|strike|striking|struck|hit|hitting|drag|dragging|dragged|abandon|abandoning|abandoned|evacuate|evacuating|evacuated|flee|fleeing|fled|retreat|retreating|retreated|arrest|arresting|arrested|detain|detaining|detained|imprison|imprisoning|imprisoned|release|releasing|released|frees|freeing|freed|liberate|liberating|liberated|defeat|defeating|defeated|surrender|surrendering|surrendered)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above|as|first|second|third)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed|celebrated|rang|flew)$/.test(n2)))
      return true;
    return false;
  };
  // Permission/judgement idioms and noun spellings
  // enact nothing: approving OF a plan is an opinion,
  // allowing FOR rain is an allowance in a plan,
  // acquitting herself is performing, "pardon me"
  // is speech, and a price including tax is a state.
  // The permit/ban/block/sentence heading into its
  // own verb, a determiner-led -ing/-ed word
  // describing the next noun ("the approved plan
  // waited", "the banned bags waited", "the
  // convicted thief waited") and the accused/
  // excluded as a noun name the thing or state, not
  // the decision. Allowing children, approving a
  // plan, banning bags, convicting a thief and
  // acquitting a woman keep their beat.
  const permissionJudgementIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    if (/^(?:approve|approves|approved|approving)$/.test(w) && n1 === 'of')
      return true;
    if (/^(?:allow|allows|allowed|allowing)$/.test(w) && n1 === 'for')
      return true;
    if (/^(?:rain|snow|thunder|hail|drizzle)$/.test(w)
      && prev === 'for'
      && /^(?:allow|allows|allowed|allowing)$/.test(words[idx - 2] ?? ''))
      return true;
    if (/^(?:allow|allows|allowed|allowing|permit|permits|permitted|permitting|acquit|acquits|acquitted|acquitting)$/.test(w)
      && /^(?:herself|himself|themselves|myself)$/.test(n1))
      return true;
    if (w === 'pardon' && /^(?:me|us)$/.test(n1))
      return true;
    if (/^(?:include|includes|included|including)$/.test(w)
      && ((/^(?:price|cost|total|fare|fee)$/.test(prev)
          && /^(?:tax|taxes|fees|charges)$/.test(object))
        || (w === 'included' && /^(?:tax|taxes|fees|charges)$/.test(prev))))
      return true;
    if (/^(?:reject|rejects|rejected|rejecting)$/.test(w)
      && /^(?:idea|advances|possibility)$/.test(object))
      return true;
    if (/^(?:exclude|excludes|excluded|excluding)$/.test(w)
      && /^(?:possibility|doubt)$/.test(object))
      return true;
    // The thing named right after these verbs is the
    // patient noun, not a second act: "approved the
    // design" answered on design as well, "accused
    // the guard" on guard, "blocked the flow" on
    // flow.
    if (/^(?:guard|design|visit|march|charge|offer|flow|decline|growth|attention|questions|land|fire)$/.test(w)
      && words.slice(Math.max(0, idx - 4), idx).some(x =>
        /^(?:allow|allows|allowed|allowing|permit|permits|permitted|permitting|approve|approves|approved|approving|authorise|authorises|authorised|authorising|authorize|authorizes|authorized|authorizing|acquit|acquits|acquitted|acquitting|pardon|pardons|pardoned|pardoning|include|includes|included|including|convict|convicts|convicted|convicting|sentence|sentences|sentenced|sentencing|fines|fined|fining|ban|bans|banned|banning|prohibit|prohibits|prohibited|prohibiting|forbid|forbids|forbade|forbidden|forbidding|reject|rejects|rejected|rejecting|exclude|excludes|excluded|excluding|block|blocks|blocked|blocking|accuse|accuses|accused|accusing|sue|sues|sued|suing|prosecute|prosecutes|prosecuted|prosecuting)$/.test(x)))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own verb
    // is the subject thing: "the permit waited",
    // "the ban ended", "fines rose". "Workers permit
    // boats" and "she bans bags" keep their beat —
    // boats/bags is no verb.
    if (/^(?:permit|ban|block|sentence|pardon)$/.test(w)
      && !/s$/.test(prev)
      && (/(?:ed)$/.test(n1)
        || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:permit|ban|block|sentence|pardon)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:permits|bans|blocks|sentences|pardons|fines)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry|high|low|top|first|final|fishing|plastic|city|court)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:allowing|permitting|approving|authorising|authorizing|acquitting|pardoning|including|convicting|sentencing|fining|banning|prohibiting|forbidding|rejecting|excluding|blocking|accusing|suing|prosecuting)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:allowed|permitted|approved|authorised|authorized|acquitted|pardoned|included|convicted|sentenced|fined|banned|prohibited|forbidden|rejected|excluded|blocked|accused|sued|prosecuted)$/.test(w)
      && det.test(prev) && nounNext)
      return true;
    if (/^(?:allow|allowing|allowed|permit|permitting|permitted|approve|approving|approved|authorise|authorising|authorised|authorize|authorizing|authorized|acquit|acquitting|acquitted|pardon|pardoning|pardoned|include|including|included|convict|convicting|convicted|sentence|sentencing|sentenced|fining|fined|ban|banning|banned|prohibit|prohibiting|prohibited|forbid|forbidding|forbidden|reject|rejecting|rejected|exclude|excluding|excluded|block|blocking|blocked|accuse|accusing|accused|sue|suing|sued|prosecute|prosecuting|prosecuted)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above|as|first|second|third)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || BEAT_FAMILIES.some(([, re]) => re.test(n2))
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed|celebrated|rang|flew|began|started|arrived|entered|left|closed)$/.test(n2)))
      return true;
    return false;
  };
  // Funding/governance idioms and noun spellings
  // enact nothing: managing TO reach a place is
  // succeeding, representing herself is appearing,
  // fear governing her choices and financing her
  // dreams name no layer that changes, and a thing
  // taken for granted is assumed. The fund/tax/
  // grant heading into its own verb ("the fund
  // rose", "taxes rose"), a finance/tax compound
  // ("the finance minister arrived") and a
  // determiner-led -ing/-ed word describing the
  // next noun ("the funded clinic waited", "the
  // taxed boats waited") name the thing or state,
  // not the act. Funding a clinic, taxing boats,
  // managing a store and representing workers keep
  // their beat.
  const fundingGovernanceIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    if (/^(?:manage|manages|managed|managing)$/.test(w) && n1 === 'to')
      return true;
    if (/^(?:represent|represents|represented|representing|govern|governs|governed|governing)$/.test(w)
      && /^(?:herself|himself|themselves|myself)$/.test(n1))
      return true;
    if (/^(?:govern|governs|governed|governing)$/.test(w)
      && /^(?:choices|mind|life|heart|thoughts)$/.test(object))
      return true;
    if (/^(?:fund|funds|funded|funding|finance|finances|financed|financing)$/.test(w)
      && /^(?:dreams|dream|hope|hopes)$/.test(object))
      return true;
    if (/^(?:grant|grants|granted|granting)$/.test(w)
      && (/^(?:wish|wishes)$/.test(object) || prev === 'for'))
      return true;
    if (/^(?:fund|tax|grant|finance)$/.test(w)
      && /^(?:minister|ministry|office|department|committee|manager|collector|rate|rates)$/.test(n1))
      return true;
    // A bare noun spelling as another verb's object
    // is the thing named, not a second act: "the
    // price included tax" answered on tax as well.
    if (/^(?:fund|tax|grant|finance)$/.test(w)
      && BEAT_FAMILIES.some(([, re]) => re.test(prev)))
      return true;
    // The thing named right after these verbs is the
    // patient noun, not a second act: "managed the
    // store" answered on store as well, "governed
    // the land" on land, "funded the design" on
    // design; a passive subject ("the store was
    // managed") likewise keeps only the act's beat.
    if (/^(?:store|stores|land|design|funds|taxes|grants|visit|march|charge|offer|flow|guard|fire|growth|decline|attention|questions)$/.test(w)
      && (words.slice(Math.max(0, idx - 4), idx).some(x =>
        /^(?:fund|funds|funded|funding|finance|finances|financed|financing|sponsor|sponsors|sponsored|sponsoring|subsidise|subsidises|subsidised|subsidising|subsidize|subsidizes|subsidized|subsidizing|allocate|allocates|allocated|allocating|grant|grants|granted|granting|tax|taxes|taxed|taxing|govern|governs|governed|governing|manage|manages|managed|managing|represent|represents|represented|representing)$/.test(x))
        || (/^(?:was|were|is|are)$/.test(n1)
          && /^(?:fund|funds|funded|funding|finance|finances|financed|financing|sponsor|sponsors|sponsored|sponsoring|subsidise|subsidises|subsidised|subsidising|subsidize|subsidizes|subsidized|subsidizing|allocate|allocates|allocated|allocating|grant|grants|granted|granting|tax|taxes|taxed|taxing|govern|governs|governed|governing|manage|manages|managed|managing|represent|represents|represented|representing)$/.test(n2))))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own verb
    // is the subject thing: "the fund rose", "taxes
    // rose". "Workers fund clinics" and "she taxes
    // boats" keep their beat — clinics/boats is no
    // verb.
    if (/^(?:fund|tax|grant|finance)$/.test(w)
      && !/s$/.test(prev)
      && (/(?:ed)$/.test(n1)
        || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:fund|tax|grant|finance)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:funds|taxes|grants)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:long|short|big|small|old|new|red|black|white|wet|dry|high|low|top|first|final|local|public)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:funding|financing|sponsoring|subsidising|subsidizing|allocating|granting|taxing|governing|managing|representing)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:funded|financed|sponsored|subsidised|subsidized|allocated|granted|taxed|governed|managed|represented)$/.test(w)
      && det.test(prev) && nounNext)
      return true;
    if (/^(?:fund|funds|funded|funding|finance|finances|financed|financing|sponsor|sponsors|sponsored|sponsoring|subsidise|subsidises|subsidised|subsidising|subsidize|subsidizes|subsidized|subsidizing|allocate|allocates|allocated|allocating|grant|grants|granted|granting|tax|taxes|taxed|taxing|govern|governs|governed|governing|manage|manages|managed|managing|represent|represents|represented|representing)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above|as|first|second|third)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || BEAT_FAMILIES.some(([, re]) => re.test(n2))
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed|celebrated|rang|flew|began|started|arrived|entered|left|closed)$/.test(n2)))
      return true;
    return false;
  };
  // Environment idioms and noun spellings enact
  // nothing: preserving silence, polluting young
  // minds and recycling old ideas name no layer
  // that changes. The preserve heading into its
  // own verb ("the preserve stood empty",
  // "preserves waited"), a recycling compound
  // ("the recycling plant opened") and a
  // determiner-led -ing/-ed word describing the
  // next noun ("the recycled bottles waited",
  // "the polluted river waited") name the thing
  // or state, not the act. Recycling bottles,
  // preserving seeds, conserving a forest and
  // polluting a river keep their beat.
  const environmentIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    const object2 = det.test(n1) ? (words[idx + 3] ?? '') : n2;
    if (/^(?:recycle|recycles|recycled|recycling|reuse|reuses|reused|reusing|preserve|preserves|preserved|preserving|conserve|conserves|conserved|conserving|pollute|pollutes|polluted|polluting|contaminate|contaminates|contaminated|contaminating)$/.test(w)
      && [object, object2].some(x =>
        /^(?:silence|dignity|composure|mind|minds|thoughts|idea|ideas|excuse|excuses)$/.test(x)))
      return true;
    if (/^(?:recycling|reusing|preserving|conserving|polluting|contaminating)$/.test(w)
      && /^(?:plant|centre|center|bin|bins|programme|program|scheme|unit|pan|jars)$/.test(n1))
      return true;
    // The thing named right after these verbs is the
    // patient noun, not a second act: "recycled the
    // bottles" answered on bottles as well,
    // "preserved leaves" on leaves; a passive
    // subject ("the bottle was recycled") likewise
    // keeps only the act's beat.
    if (/^(?:bottle|bottles|leaves|plant|plants|design|flow|land|store|guard|fire|visit|march|charge|offer|growth|decline|attention|questions)$/.test(w)
      && (words.slice(Math.max(0, idx - 4), idx).some(x =>
        /^(?:recycle|recycles|recycled|recycling|reuse|reuses|reused|reusing|preserve|preserves|preserved|preserving|conserve|conserves|conserved|conserving|pollute|pollutes|polluted|polluting|contaminate|contaminates|contaminated|contaminating)$/.test(x))
        || (/^(?:was|were|is|are)$/.test(n1)
          && /^(?:recycle|recycles|recycled|recycling|reuse|reuses|reused|reusing|preserve|preserves|preserved|preserving|conserve|conserves|conserved|conserving|pollute|pollutes|polluted|polluting|contaminate|contaminates|contaminated|contaminating)$/.test(n2))))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own verb
    // is the subject thing: "the preserve stood
    // empty", "preserves waited". "She preserves
    // seeds" keeps its beat — seeds is no verb.
    if (/^(?:preserve|preserves)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:recycling|reusing|preserving|conserving|polluting|contaminating)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:recycled|reused|preserved|conserved|polluted|contaminated)$/.test(w)
      && det.test(prev) && nounNext)
      return true;
    if (/^(?:recycle|recycles|recycled|recycling|reuse|reuses|reused|reusing|preserve|preserves|preserved|preserving|conserve|conserves|conserved|conserving|pollute|pollutes|polluted|polluting|contaminate|contaminates|contaminated|contaminating)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above|as|first|second|third)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || BEAT_FAMILIES.some(([, re]) => re.test(n2))
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed|celebrated|rang|flew|began|started|arrived|entered|left|closed)$/.test(n2)))
      return true;
    return false;
  };
  // Legal idioms and noun spellings enact
  // nothing: appealing to her taste, appealing
  // for help, challenging him to a race and
  // disputing her memory name no layer that
  // changes. The appeal heading into its own
  // verb ("the appeal began", "disputes rose",
  // "the land dispute ended"), an appeal court
  // or challenge cup compound and a
  // determiner-led -ing/-ed word describing the
  // next noun ("the overturned boat waited",
  // "the upheld law waited") name the thing or
  // state, not the act. Appealing a decision,
  // challenging a ruling, disputing a claim,
  // overturning a verdict and upholding a law
  // keep their beat.
  const legalIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    const object2 = det.test(n1) ? (words[idx + 3] ?? '') : n2;
    if (/^(?:appeal|appeals|appealed|appealing|challenge|challenges|challenged|challenging|dispute|disputes|disputed|disputing|overturn|overturns|overturned|overturning|uphold|upholds|upheld|upholding)$/.test(w)
      && [object, object2].some(x =>
        /^(?:silence|dignity|composure|mind|minds|thoughts|idea|ideas|fears|memory|conscience|taste|senses|help|mercy)$/.test(x)))
      return true;
    // Appealing TO a taste or FOR help asks, it
    // does not contest a decision; challenging
    // someone TO a race invites, it does not
    // contest a ruling.
    if (/^(?:appeal|appeals|appealed|appealing)$/.test(w)
      && /^(?:to|for)$/.test(n1)
      && !/^(?:court|judge|tribunal|authority|committee|council|panel)$/
        .test(det.test(n2) ? (words[idx + 3] ?? '') : n2))
      return true;
    if (/^(?:challenge|challenges|challenged|challenging)$/.test(w)
      && (n2 === 'to' || object2 === 'to'))
      return true;
    if (/^(?:appeal|challenge|dispute)$/.test(w)
      && /^(?:court|fund|cup|match|resolution|process)$/.test(n1))
      return true;
    // The thing named right after these verbs is
    // the patient noun, not a second act:
    // "challenged the guard" answered on guard
    // as well; a passive subject ("the verdict
    // was overturned") likewise keeps only the
    // act's beat.
    if (/^(?:decision|decisions|ruling|claim|claims|verdict|law|guard|land|design|flow|store|fire|visit|march|charge|offer|growth|decline|attention|questions)$/.test(w)
      && (words.slice(Math.max(0, idx - 4), idx).some(x =>
        /^(?:appeal|appeals|appealed|appealing|challenge|challenges|challenged|challenging|dispute|disputes|disputed|disputing|overturn|overturns|overturned|overturning|uphold|upholds|upheld|upholding)$/.test(x))
        || (/^(?:was|were|is|are)$/.test(n1)
          && /^(?:appeal|appeals|appealed|appealing|challenge|challenges|challenged|challenging|dispute|disputes|disputed|disputing|overturn|overturns|overturned|overturning|uphold|upholds|upheld|upholding)$/.test(n2))))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own
    // verb is the subject thing: "the appeal
    // began", "disputes rose", "the land dispute
    // ended". "She appeals decisions" and
    // "workers dispute the claim" keep their
    // beat — decisions/claim is no verb.
    if (/^(?:appeal|challenge|dispute)$/.test(w)
      && /^(?:beyond|without|under)$/.test(prev))
      return true;
    if (/^(?:appeal|appeals|challenge|challenges|dispute|disputes)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:land|border|wage|pay|family|legal|final|public|local|long|short|big|small|old|new|beyond|without|under)$/.test(prev))
      && nounNext)
      return true;
    if (/^(?:appealing|challenging|disputing|overturning|upholding)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:appealed|challenged|disputed|overturned|upheld)$/.test(w)
      && det.test(prev) && nounNext)
      return true;
    if (/^(?:appeal|appeals|appealed|appealing|challenge|challenges|challenged|challenging|dispute|disputes|disputed|disputing|overturn|overturns|overturned|overturning|uphold|upholds|upheld|upholding)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above|as|first|second|third)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || BEAT_FAMILIES.some(([, re]) => re.test(n2))
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed|celebrated|rang|flew|began|started|arrived|entered|left|closed)$/.test(n2)))
      return true;
    return false;
  };
  // Transport-operation idioms and noun
  // spellings enact nothing: launching an
  // attack or a campaign, anchoring her hopes,
  // parking her worries and towing the line
  // name no vehicle that moves. The launch,
  // anchor or park heading into its own verb
  // ("the launch waited", "the anchor fell",
  // "the park filled"), a launch pad, parking
  // lot or tow truck compound and a
  // determiner-led -ing/-ed word describing
  // the next noun ("the parked car waited",
  // "the anchored ferry waited") name the
  // thing or state, not the act. Launching a
  // boat, anchoring a ferry, parking a
  // rickshaw, towing a cart and mooring a
  // boat keep their beat.
  const transportIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    const object2 = det.test(n1) ? (words[idx + 3] ?? '') : n2;
    if (/^(?:launch|launches|launched|launching|anchor|anchors|anchored|anchoring|park|parks|parked|parking|tow|tows|towed|towing|moor|moors|moored|mooring)$/.test(w)
      && [object, object2].some(x =>
        /^(?:attack|campaign|inquiry|investigation|appeal|programme|program|scheme|hope|hopes|worry|worries|thoughts|silence|dignity|composure|mind|minds|idea|ideas|fears|memory|conscience|taste|senses)$/.test(x)))
      return true;
    if (/^(?:tow|tows|towed|towing)$/.test(w) && object === 'line')
      return true;
    if (/^(?:launch|parking|anchor|tow|mooring)$/.test(w)
      && /^(?:pad|site|date|lot|space|place|point|truck|rope|post|line|bench|gate)$/.test(n1))
      return true;
    // The vehicle named right after these verbs
    // is the patient noun, not a second act:
    // "launched the boat" answered on boat as
    // well; a passive subject ("the boat was
    // launched") likewise keeps only the act's
    // beat.
    if (/^(?:boat|boats|ferry|ferries|rickshaw|rickshaws|cart|carts|car|cars|guard|land|design|flow|store|fire|visit|march|charge|offer|growth|decline|attention|questions)$/.test(w)
      && (words.slice(Math.max(0, idx - 4), idx).some(x =>
        /^(?:launch|launches|launched|launching|anchor|anchors|anchored|anchoring|park|parks|parked|parking|tow|tows|towed|towing|moor|moors|moored|mooring)$/.test(x))
        || (/^(?:was|were|is|are)$/.test(n1)
          && /^(?:launch|launches|launched|launching|anchor|anchors|anchored|anchoring|park|parks|parked|parking|tow|tows|towed|towing|moor|moors|moored|mooring)$/.test(n2))))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own
    // verb is the subject thing: "the launch
    // waited", "the anchor fell", "the park
    // filled". "She parks rickshaws" and "crews
    // anchor ferries" keep their beat —
    // rickshaws/ferries is no verb.
    if (/^(?:launch|launches|anchor|anchors|park|parks)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    if (/^(?:launching|anchoring|parking|towing|mooring)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:launched|anchored|parked|towed|moored)$/.test(w)
      && det.test(prev) && nounNext)
      return true;
    if (/^(?:launch|launches|launched|launching|anchor|anchors|anchored|anchoring|park|parks|parked|parking|tow|tows|towed|towing|moor|moors|moored|mooring)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above|as|first|second|third)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || BEAT_FAMILIES.some(([, re]) => re.test(n2))
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed|celebrated|rang|flew|began|started|arrived|entered|left|closed)$/.test(n2)))
      return true;
    return false;
  };
  // Water/land-works idioms and noun spellings
  // enact nothing: draining her energy, damming
  // her tears, diverting attention, dredging up
  // memories and renovating her image name no
  // pond, stream, river, canal or building that
  // changes. The drain or dam heading into its
  // own verb ("the drain filled", "the dam
  // held"), a drain pipe or dam wall compound
  // and a determiner-led -ing/-ed word
  // describing the next noun ("the drained pond
  // waited", "the renovated school waited") name
  // the thing or state, not the act. Draining a
  // pond, damming a stream, diverting a river,
  // dredging a canal and renovating a school
  // keep their beat.
  const waterWorksIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    const object2 = det.test(n1) ? (words[idx + 3] ?? '') : n2;
    if (/^(?:drain|drains|drained|draining|dam|dams|dammed|damming|divert|diverts|diverted|diverting|dredge|dredges|dredged|dredging|renovate|renovates|renovated|renovating)$/.test(w)
      && [object, object2].some(x =>
        /^(?:energy|strength|savings|tears|attention|memory|memories|past|image|reputation|hope|hopes|worry|worries|thoughts|silence|dignity|composure|mind|minds|idea|ideas|fears|conscience|taste|senses|patience|enthusiasm)$/.test(x)))
      return true;
    if (/^(?:drain|dam)$/.test(w)
      && /^(?:pipe|cover|channel|wall|site|gate)$/.test(n1))
      return true;
    // The thing named right after these verbs is
    // the patient noun, not a second act:
    // "crews dam streams" answered on streams as
    // well; a passive subject ("the pond was
    // drained") likewise keeps only the act's
    // beat.
    if (/^(?:stream|streams|spring|springs|fall|falls|guard|land|design|flow|store|fire|visit|march|charge|offer|growth|decline|attention|questions)$/.test(w)
      && (words.slice(Math.max(0, idx - 4), idx).some(x =>
        /^(?:drain|drains|drained|draining|dam|dams|dammed|damming|divert|diverts|diverted|diverting|dredge|dredges|dredged|dredging|renovate|renovates|renovated|renovating)$/.test(x))
        || (/^(?:was|were|is|are)$/.test(n1)
          && /^(?:drain|drains|drained|draining|dam|dams|dammed|damming|divert|diverts|diverted|diverting|dredge|dredges|dredged|dredging|renovate|renovates|renovated|renovating)$/.test(n2))))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had|held|kept|hung|shone|grew|rose|fell|came|went|ran|spread|shut|lit)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own
    // verb is the subject thing: "the drain
    // filled", "the dam held". "She drains
    // ponds" and "crews dam streams" keep their
    // beat — ponds/streams is no verb of theirs.
    if (/^(?:drain|drains|dam|dams)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    // A determiner-led dam/drain with a
    // prepositional tail is the built thing, not
    // the act: "workers constructed a dam across
    // the river" arrives on constructed alone.
    if (/^(?:drain|drains|dam|dams)$/.test(w)
      && det.test(prev)
      && /^(?:across|beside|near|over|under|behind|below|above|in|on|at|by|from|to|of|with|through|along|between|among|upon|within|without|after|before|past|beneath)$/.test(n1))
      return true;
    if (/^(?:draining|damming|diverting|dredging|renovating)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:drained|dammed|diverted|dredged|renovated)$/.test(w)
      && det.test(prev) && nounNext)
      return true;
    if (/^(?:drain|drains|drained|draining|dam|dams|dammed|damming|divert|diverts|diverted|diverting|dredge|dredges|dredged|dredging|renovate|renovates|renovated|renovating)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above|as|first|second|third)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || BEAT_FAMILIES.some(([, re]) => re.test(n2))
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed|celebrated|rang|flew|began|started|arrived|entered|left|closed|held|kept|hung|shone|came|went|ran|spread|shut|lit)$/.test(n2)))
      return true;
    return false;
  };
  // Monitoring/mapping idioms and noun spellings
  // enact nothing: mapping out her future,
  // charting a course for her life, losing track
  // of the ferry and monitoring her thoughts
  // name no village, river, well, ferry or storm
  // watched. The map, chart, monitor, track or
  // forecast heading into its own verb ("the map
  // waited", "the weather forecast warned"), a
  // map room / chart paper / monitor screen /
  // track record / forecast office compound and
  // a determiner-led -ing/-ed word describing
  // the next noun ("the mapped village waited",
  // "the tracked ferry waited") name the thing
  // or state, not the act. Mapping a village,
  // charting a river, monitoring a well,
  // tracking a ferry and forecasting a storm
  // keep their beat.
  const monitoringIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    const object2 = det.test(n1) ? (words[idx + 3] ?? '') : n2;
    if (/^(?:map|maps|mapped|mapping|chart|charts|charted|charting|monitor|monitors|monitored|monitoring|track|tracks|tracked|tracking|forecast|forecasts|forecasted|forecasting)$/.test(w)
      && ([object, object2].some(x =>
        /^(?:thoughts|mind|minds|memory|memories|hope|hopes|fears|silence|conscience|taste|senses|patience|enthusiasm)$/.test(x))
        || words.slice(idx + 1, idx + 6).some(x =>
          /^(?:future|life|career|destiny)$/.test(x))))
      return true;
    if (/^(?:track|tracks)$/.test(w)
      && /^(?:lose|loses|lost|losing|keep|keeps|kept|keeping)$/.test(prev))
      return true;
    if (/^(?:lose|loses|lost|losing|keep|keeps|kept|keeping)$/.test(w)
      && /^(?:track|tracks)$/.test(n1))
      return true;
    if (/^(?:map|chart|monitor|track|forecast)$/.test(w)
      && /^(?:room|paper|screen|record|office|desk|board|wall|table|data|system|station|centre|center)$/.test(n1))
      return true;
    // The thing named right after these verbs is
    // the patient noun, not a second act:
    // "workers forecast rain" answered on rain
    // as well; a passive subject ("the rain was
    // forecast") likewise keeps only the act's
    // beat.
    if (/^(?:rain|rains|water|waters|ferry|ferries|level|levels|price|prices|growth|decline|attention|questions|land|design|flow|store|fire|visit|march|charge|offer|guard|stream|streams|spring|springs|fall|falls|record|records|future)$/.test(w)
      && (words.slice(Math.max(0, idx - 4), idx).some(x =>
        /^(?:map|maps|mapped|mapping|chart|charts|charted|charting|monitor|monitors|monitored|monitoring|track|tracks|tracked|tracking|forecast|forecasts|forecasted|forecasting)$/.test(x))
        || (/^(?:was|were|is|are)$/.test(n1)
          && /^(?:map|maps|mapped|mapping|chart|charts|charted|charting|monitor|monitors|monitored|monitoring|track|tracks|tracked|tracking|forecast|forecasts|forecasted|forecasting)$/.test(n2))))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had|held|kept|hung|shone|grew|rose|fell|came|went|ran|spread|shut|lit)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own
    // verb is the subject thing: "the map
    // waited", "the weather forecast warned".
    // "She maps villages" and "crews track
    // ferries" keep their beat — villages is no
    // verb and she/crews is no determiner or
    // compound modifier.
    if (/^(?:map|maps|chart|charts|monitor|monitors|track|tracks|forecast|forecasts)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:weather|rain|snow|storm|flood|railway|village|river|sea|road|dirt|race)$/.test(prev))
      && nounNext)
      return true;
    // A determiner-led map/track with a
    // prepositional tail is the thing, not the
    // act: "workers drew a map of the village"
    // answers on drew alone.
    if (/^(?:map|maps|chart|charts|monitor|monitors|track|tracks|forecast|forecasts)$/.test(w)
      && det.test(prev)
      && /^(?:across|beside|near|over|under|behind|below|above|in|on|at|by|from|to|of|with|through|along|between|among|upon|within|without|after|before|past|beneath)$/.test(n1))
      return true;
    if (/^(?:mapping|charting|monitoring|tracking|forecasting)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:mapped|charted|monitored|tracked|forecasted)$/.test(w)
      && det.test(prev) && nounNext)
      return true;
    if (/^(?:map|maps|mapped|mapping|chart|charts|charted|charting|monitor|monitors|monitored|monitoring|track|tracks|tracked|tracking|forecast|forecasts|forecasted|forecasting)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above|as|first|second|third)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || BEAT_FAMILIES.some(([, re]) => re.test(n2))
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed|celebrated|rang|flew|began|started|arrived|entered|left|closed|held|kept|hung|shone|came|went|ran|spread|shut|lit)$/.test(n2)))
      return true;
    return false;
  };
  // Guidance idioms and noun spellings enact
  // nothing: hosting her fears, accompanying
  // her thoughts, escorting her memories,
  // mentoring her hopes, guiding her thoughts
  // and leading a quiet life name no visitor,
  // child or student who moves. A road, lane
  // or steps leading to a place is geography,
  // not a person guiding anyone, and leading
  // to trouble or leading her to believe is
  // cause, not guidance. The host, guide,
  // escort, mentor or lead heading into its
  // own verb ("the guide waited", "the lead
  // singer opened"), a guide book / host
  // family / mentor programme compound and a
  // determiner-led -ing/-ed word describing
  // the next noun ("the guided visitors
  // waited", "the guiding light shone") name
  // the person, thing or state, not the act.
  // Hosting visitors, accompanying children,
  // escorting visitors, mentoring students,
  // guiding visitors and leading children keep
  // their beat, and the person or event guided
  // owns it (ownership in beatsForLayer).
  const guidanceIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    const object2 = det.test(n1) ? (words[idx + 3] ?? '') : n2;
    if (/^(?:host|hosts|hosted|hosting|accompany|accompanies|accompanied|accompanying|escort|escorts|escorted|escorting|mentor|mentors|mentored|mentoring|guide|guides|guided|guiding|lead|leads|led|leading)$/.test(w)
      && !(/^(?:lead|leads|led|leading)$/.test(w) && n1 === 'to')
      && [object, object2].some(x =>
        /^(?:fear|fears|thought|thoughts|memory|memories|hope|hopes|worry|worries|silence|dignity|composure|mind|minds|idea|ideas|conscience|taste|senses|patience|enthusiasm|life|trouble|success|failure|confusion|chaos|decline)$/.test(x)))
      return true;
    if (/^(?:lead|leads|led|leading)$/.test(w)
      && (/^(?:road|path|lane|track|trail|steps|stairs|bridge|corridor|passage|route)$/.test(prev)
        || (n1 === 'to' && /^(?:believe|think|hope|fear)$/.test(n2))
        || (/^(?:her|him|them|us|me)$/.test(n1) && n2 === 'to'
          && /^(?:believe|think|hope|fear)$/.test(words[idx + 3] ?? ''))))
      return true;
    if (/^(?:host|hosts|hosted|hosting|accompany|accompanies|accompanied|accompanying|escort|escorts|escorted|escorting|mentor|mentors|mentored|mentoring|guide|guides|guided|guiding|lead|leads|led|leading)$/.test(w)
      && n1 === 'by'
      && /^(?:fear|fears|thought|thoughts|memory|memories|hope|hopes|worry|worries|silence|dignity|composure|mind|minds|idea|ideas|conscience|taste|senses|patience|enthusiasm)$/.test(n2))
      return true;
    if (/^(?:host|hosts)$/.test(w) && n1 === 'of')
      return true;
    if (/^(?:host|hosts|guide|guides|escort|escorts|mentor|mentors|lead|leads)$/.test(w)
      && prev === 'as')
      return true;
    if ((/^(?:host)$/.test(w)
        && /^(?:family|city|country|venue|server|computer|organisation|organization)$/.test(n1))
      || (/^(?:guide)$/.test(w)
        && /^(?:book|dog|tour)$/.test(n1))
      || (/^(?:escort)$/.test(w)
        && /^(?:vehicle|service|agency)$/.test(n1))
      || (/^(?:mentor)$/.test(w)
        && /^(?:programme|program|scheme)$/.test(n1))
      || (/^(?:lead)$/.test(w)
        && /^(?:singer|actor|actress|role|pipe|poisoning|guitarist)$/.test(n1))
      || (/^(?:hosting|mentoring|guiding|leading)$/.test(w)
        && /^(?:programme|program|platform|service|session|tour|walk|light)$/.test(n1)))
      return true;
    // The person named right after these verbs
    // is the patient noun, not a second act:
    // "she guided the guards" and "she led the
    // march" answered on guards/march as well; a
    // passive subject ("the march was led")
    // likewise keeps only the act's beat. An
    // actor noun heading into the guidance verb
    // ("guards escorted visitors", "guides led
    // visitors") is the subject person, not a
    // second act either.
    if (/^(?:guard|guards|guide|guides|host|hosts|mentor|mentors|escort|escorts|lead|leads|march|visit|charge|walk|dance|crossing|light|lights|land|design|flow|store|fire|growth|decline|attention|questions)$/.test(w)
      && (words.slice(Math.max(0, idx - 4), idx).some(x =>
        /^(?:host|hosts|hosted|hosting|accompany|accompanies|accompanied|accompanying|escort|escorts|escorted|escorting|mentor|mentors|mentored|mentoring|guide|guides|guided|guiding|lead|leads|led|leading)$/.test(x))
        || (/^(?:was|were|is|are)$/.test(n1)
          && /^(?:host|hosts|hosted|hosting|accompany|accompanies|accompanied|accompanying|escort|escorts|escorted|escorting|mentor|mentors|mentored|mentoring|guide|guides|guided|guiding|lead|leads|led|leading)$/.test(n2))
        || /^(?:host|hosts|hosted|hosting|accompany|accompanies|accompanied|accompanying|escort|escorts|escorted|escorting|mentor|mentors|mentored|mentoring|guide|guides|guided|guiding|lead|leads|led|leading)$/.test(n1)))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had|held|kept|hung|shone|grew|rose|fell|came|went|ran|spread|shut|lit)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own
    // verb is the subject person or thing: "the
    // guide waited", "the lead waited". "She
    // guides visitors" and "teachers mentor
    // students" keep their beat — visitors and
    // students are no verb and she/teachers is
    // no determiner.
    if (/^(?:host|hosts|guide|guides|escort|escorts|mentor|mentors|lead|leads)$/.test(w)
      && (idx === 0 || det.test(prev)) && nounNext)
      return true;
    // A determiner-led host/guide/lead with a
    // prepositional tail is the person or thing,
    // not the act: "she took the lead in the
    // village" answers on took alone.
    if (/^(?:host|hosts|guide|guides|escort|escorts|mentor|mentors|lead|leads)$/.test(w)
      && det.test(prev)
      && /^(?:across|beside|near|over|under|behind|below|above|in|on|at|by|from|to|of|with|through|along|between|among|upon|within|without|after|before|past|beneath|for)$/.test(n1))
      return true;
    if (/^(?:hosting|accompanying|escorting|mentoring|guiding|leading)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:hosted|accompanied|escorted|mentored|guided)$/.test(w)
      && det.test(prev) && nounNext)
      return true;
    if (/^(?:host|hosts|hosted|hosting|accompany|accompanies|accompanied|accompanying|escort|escorts|escorted|escorting|mentor|mentors|mentored|mentoring|guide|guides|guided|guiding|lead|leads|led|leading)$/.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above|as|first|second|third)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || BEAT_FAMILIES.some(([, re]) => re.test(n2))
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed|celebrated|rang|flew|began|started|arrived|entered|left|closed|held|kept|hung|shone|came|went|ran|spread|shut|lit)$/.test(n2)))
      return true;
    return false;
  };
  // Technology idioms and noun spellings enact
  // nothing: programming her mind, coding her
  // thoughts, debugging her fears, updating
  // her hopes, broadcasting her silence and
  // publishing her fears name no computer,
  // application, software, database, programme
  // or report acted on. The programme, code,
  // update or broadcast heading into its own
  // verb ("the code waited", "the weather
  // update warned", "the radio broadcast
  // began"), a programme schedule / code book /
  // update meeting / broadcast station /
  // publishing house compound and a
  // determiner-led -ing/-ed word describing
  // the next noun ("the updated database
  // waited", "the published report waited",
  // "the broadcasting station waited") name
  // the thing or state, not the act.
  // Programming a computer, coding an
  // application, debugging software, updating
  // a database, broadcasting a programme and
  // publishing a report keep their beat, and
  // the thing acted on owns it (ownership in
  // beatsForLayer).
  const technologyIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    const object2 = det.test(n1) ? (words[idx + 3] ?? '') : n2;
    const tech = /^(?:program|programs|programme|programmes|programmed|programming|code|codes|coded|coding|debug|debugs|debugged|debugging|update|updates|updated|updating|broadcast|broadcasts|broadcasted|broadcasting|publish|publishes|published|publishing)$/;
    if (tech.test(w)
      && [object, object2].some(x =>
        /^(?:fear|fears|thought|thoughts|memory|memories|hope|hopes|worry|worries|silence|dignity|composure|mind|minds|idea|ideas|conscience|taste|senses|patience|enthusiasm|life|trouble|success|failure|confusion|chaos|decline)$/.test(x)))
      return true;
    if (tech.test(w) && n1 === 'by'
      && /^(?:fear|fears|thought|thoughts|memory|memories|hope|hopes|worry|worries|silence|dignity|composure|mind|minds|idea|ideas|conscience|taste|senses|patience|enthusiasm)$/.test(n2))
      return true;
    if ((/^(?:program|programme)$/.test(w)
        && /^(?:schedule|guide|book|notes)$/.test(n1))
      || (/^(?:code)$/.test(w)
        && /^(?:book|name|word|conduct)$/.test(n1))
      || (/^(?:update)$/.test(w)
        && /^(?:meeting|report)$/.test(n1))
      || (/^(?:broadcast)$/.test(w)
        && /^(?:station|schedule)$/.test(n1))
      || (/^(?:publishing)$/.test(w)
        && /^(?:house|company)$/.test(n1))
      || (/^(?:broadcasting)$/.test(w)
        && /^(?:station|company)$/.test(n1))
      || (/^(?:programming|coding)$/.test(w)
        && /^(?:language|course|class|school|session)$/.test(n1))
      || (/^(?:debugging)$/.test(w)
        && /^(?:session|tool)$/.test(n1)))
      return true;
    // The thing named right after these verbs is
    // the patient noun, not a second act: "she
    // publishes reports", "workers update the
    // records" and "she coded the program"
    // answered on reports/records/program as
    // well; a passive subject ("the report was
    // published") likewise keeps only the act's
    // beat. A patient noun heading into the
    // technology verb ("the code updated the
    // database") is the subject thing, not a
    // second act either.
    // Broadcast/programme overlap verb and noun:
    // "stations broadcast programmes" and "the
    // programme was broadcast" use broadcast as
    // the verb, not the patient noun.
    const verbUse = tech.test(w)
      && (/^(?:was|were|is|are)$/.test(prev)
        || (idx > 0 && !det.test(prev) && !!n1
          && !/^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then)$/.test(n1)));
    if (!verbUse
      && /^(?:report|reports|record|records|program|programs|programme|programmes|code|codes|update|updates|broadcast|broadcasts|march|visit|charge|walk|dance|crossing|light|lights|land|design|flow|store|fire|growth|decline|attention|questions)$/.test(w)
      && (words.slice(Math.max(0, idx - 4), idx).some(x => tech.test(x))
        || (/^(?:was|were|is|are)$/.test(n1) && tech.test(n2))
        || tech.test(n1)))
      return true;
    const nounNext = n1 === ''
      || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had|held|kept|hung|shone|grew|rose|fell|came|went|ran|spread|shut|lit)$/.test(n1)
      || /(?:ed)$/.test(n1)
      || BEAT_FAMILIES.some(([, re]) => re.test(n1));
    // A bare noun spelling heading into its own
    // verb is the subject thing: "the programme
    // waited", "the weather update warned".
    // "She programs computers" and "stations
    // broadcast programmes" keep their beat --
    // computers/programmes is no verb and
    // she/stations is no determiner or compound
    // modifier.
    if (/^(?:program|programs|programme|programmes|code|codes|update|updates|broadcast|broadcasts)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:computer|training|dress|building|postal|weather|news|status|radio|television|live|mentor|school|village|hosting)$/.test(prev))
      && nounNext)
      return true;
    // A determiner-led programme/code/update/
    // broadcast with a prepositional tail is the
    // thing, not the act: "she read the code in
    // the book" answers on read alone.
    if (/^(?:program|programs|programme|programmes|code|codes|update|updates|broadcast|broadcasts)$/.test(w)
      && det.test(prev)
      && /^(?:across|beside|near|over|under|behind|below|above|in|on|at|by|from|to|of|with|through|along|between|among|upon|within|without|after|before|past|beneath|for)$/.test(n1))
      return true;
    if (/^(?:programming|coding|debugging|updating|broadcasting|publishing)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (/(?:ed)$/.test(n1) || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:programmed|coded|debugged|updated|broadcasted|published)$/.test(w)
      && det.test(prev) && nounNext)
      return true;
    if (tech.test(w)
      && (idx === 0 || det.test(prev))
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|with|from|to|for|against|and|but|then|up|around|under|over|beside|near|behind|below|above|as|first|second|third)$/.test(n1)
      && (/(?:ed)$/.test(n1) || /(?:ed)$/.test(n2)
        || BEAT_FAMILIES.some(([, re]) => re.test(n2))
        || /^(?:waited|stood|sat|lay|rested|remained|stayed|was|were|is|are|filled|grew|fell|covered|rose|opened|played|steamed|celebrated|rang|flew|began|started|arrived|entered|left|closed|held|kept|hung|shone|came|went|ran|spread|shut|lit)$/.test(n2)))
      return true;
    return false;
  };
  // Comparison/magnitude verbs grow the thing
  // that passes the mark, not the mark it
  // passes: "prices exceeded the limit",
  // "demand surpassed supply", "the ferry
  // overtook the boat", "women outnumbered
  // men" and "exports outpaced imports" sat
  // still while doubling/topping already grew
  // (probe 2026-12-25). Figurative references
  // enact nothing ("exceeded her hopes",
  // "outran her fears", "outgrew her
  // childhood", "surpassed her dreams" name
  // no limit, boat or count passed on
  // screen), and a determiner-led -ed/-ing
  // word describing the next noun ("the
  // exceeded limit waited", "the outnumbered
  // men waited") is the state, not the act.
  // Exceeding expectations keeps its beat:
  // that is the data line itself. Ownership
  // stays with the subject that passes the
  // mark (beatsForLayer); a passive by-agent
  // ("the limit was exceeded by prices")
  // owns it there, never the limit.
  const comparisonIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const object = det.test(n1) ? n2 : n1;
    const object2 = det.test(n1) ? (words[idx + 3] ?? '') : n2;
    const cmp = /^(?:exceed|exceeds|exceeded|exceeding|surpass|surpasses|surpassed|surpassing|overtake|overtakes|overtook|overtaken|overtaking|outgrow|outgrows|outgrew|outgrown|outgrowing|outrun|outruns|outran|outrunning|outlast|outlasts|outlasted|outlasting|outnumber|outnumbers|outnumbered|outnumbering|outweigh|outweighs|outweighed|outweighing|outpace|outpaces|outpaced|outpacing)$/;
    // The reference named right after these
    // verbs is a noun, not a second act:
    // "bridges outlast floods" answered on
    // floods as well.
    if (/^(?:flood|floods|growth|decline|rise|fall|change|light|lights|land|flow|store|fire|march|visit|charge|walk|dance|crossing|questions|attention|report|reports|record|records)$/.test(w)
      && words.slice(Math.max(0, idx - 4), idx).some(x => cmp.test(x)))
      return true;
    if (!cmp.test(w)) return false;
    if ([object, object2].some(x =>
      /^(?:fear|fears|thought|thoughts|memory|memories|hope|hopes|dream|dreams|worry|worries|silence|childhood|past|shadow|conscience|patience|enthusiasm)$/.test(x)))
      return true;
    if (/(?:ed|ing|overtaken|outgrown)$/.test(w) && det.test(prev)
      && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|by|with|from|to|for|and|but|then)$/.test(n1))
      return true;
    return false;
  };
  // Decision/agreement verbs turn the thing
  // decided, planned, agreed, disagreed or
  // preferred: "workers decided the route",
  // "she planned the journey", "villagers
  // agreed the price", "children preferred
  // the boat" sat still while choosing the
  // same thing already answered (probe
  // 2026-12-25). Deciding/agreeing/planning
  // TO do a thing is intention and stays
  // silent, established ("decided to leave"
  // enacts neither the deciding nor the
  // leaving). Figurative objects enact
  // nothing ("decided her fate", "agreed
  // with her hopes", "preferred silence"),
  // the plan heading into its own verb or
  // prepositional tail is the noun ("the
  // plan waited", "plans for the village
  // grew"), and a determiner-led -ed/-ing
  // word describing the next noun ("the
  // agreed price waited", "the planned
  // journey waited", "the deciding vote
  // waited") is the state, not the act.
  // The thing decided/planned/agreed/
  // preferred owns the beat, including
  // through on/with/for ("decided on the
  // route", "agreed with the farmers",
  // "planned for the journey"); ownership
  // in beatsForLayer.
  const decisionIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const dec = /^(?:decide|decides|decided|deciding|plan|plans|planned|planning|agree|agrees|agreed|agreeing|disagree|disagrees|disagreed|disagreeing|prefer|prefers|preferred|preferring)$/;
    // The thing named right after these verbs
    // is the patient noun, not a second act:
    // "she planned the journey" answered on
    // journey as well; a passive subject
    // ("the journey was planned") likewise
    // keeps only the act's beat.
    if (/^(?:journey|journeys|travel|escape|meeting|vote|votes|plan|plans|march|visit|charge|walk|dance|crossing|light|lights|land|design|flow|store|fire|growth|decline|attention|questions|report|reports|record|records)$/.test(w)
      && (words.slice(Math.max(0, idx - 4), idx).some(x => dec.test(x))
        || (/^(?:plan|plans)$/.test(w)
          && BEAT_FAMILIES.some(([, re]) => re.test(prev)))
        || (/^(?:was|were|is|are)$/.test(n1) && dec.test(n2))))
      return true;
    if (!dec.test(w)) return false;
    // Intention infinitive: deciding/agreeing/
    // planning/preferring to do a thing.
    if (n1 === 'to') return true;
    // "A throw of the dice decided it" names
    // fate, not a thing decided on screen.
    if (/^(?:decide|decides|decided|deciding)$/.test(w) && n1 === 'it')
      return true;
    const object = /^(?:on|with|for)$/.test(n1)
      ? (det.test(n2) ? (words[idx + 3] ?? '') : n2)
      : (det.test(n1) ? n2 : n1);
    const object2 = /^(?:on|with|for)$/.test(n1)
      ? (det.test(n2) ? (words[idx + 4] ?? '') : (words[idx + 3] ?? ''))
      : (det.test(n1) ? (words[idx + 3] ?? '') : n2);
    if ([object, object2].some(x =>
      /^(?:fear|fears|thought|thoughts|memory|memories|hope|hopes|dream|dreams|worry|worries|silence|fate|destiny|conscience|patience|enthusiasm|dignity|composure)$/.test(x)))
      return true;
    // The plan as noun: determiner-led or
    // line-initial plan/plans heading into
    // its own verb or a prepositional tail.
    // "She plans the journey" and "workers
    // plan journeys" keep their beat.
    if (/^(?:plan|plans)$/.test(w)
      && (idx === 0 || det.test(prev)
        || /^(?:village|district|school|development|action|master|floor|lesson|travel)$/.test(prev))
      && (n1 === ''
        || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|for|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had|held|kept|hung|shone|grew|rose|fell|came|went|ran|spread|shut|lit)$/.test(n1)
        || /(?:ed)$/.test(n1)
        || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:deciding|planning|agreeing|disagreeing|preferring|decided|planned|agreed|disagreed|preferred)$/.test(w)
      && det.test(prev) && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|by|with|from|to|for|and|but|then)$/.test(n1))
      return true;
    return false;
  };
  // Causal verbs arrive their effect: "the
  // storm caused the flood", "workers caused
  // the delay", "the rain triggered floods",
  // "the news sparked protests" sat still —
  // or answered on the wrong noun ("floods
  // caused damage" grew the floods, "the news
  // sparked protests" turned the protests)
  // while the effect the line names never
  // arrived (probe 2026-12-25). The effect
  // owns the beat (ownership in
  // beatsForLayer), never the cause.
  // Figurative objects enact nothing
  // ("caused her fears", "sparked her
  // hopes"), the cause/trigger/spark heading
  // into its own verb or prepositional tail
  // is the noun ("the cause waited", "the
  // spark faded"), a determiner-led -ed/-ing
  // word describing the next noun is the
  // state, and a reduced relative ("damage
  // caused by floods spread", "protests
  // sparked by the news spread") names the
  // cause behind the main verb, which alone
  // answers; the passive with its auxiliary
  // ("the flood was caused by the storm")
  // keeps the effect's beat. An effect noun
  // beside a causal or preventing verb is
  // the patient, not a second act ("the dam
  // prevented floods" grew the floods it
  // stopped).
  const causalIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const cau = /^(?:cause|causes|caused|causing|trigger|triggers|triggered|triggering|spark|sparks|sparked|sparking|provoke|provokes|provoked|provoking)$/;
    const ctx = /^(?:cause|causes|caused|causing|trigger|triggers|triggered|triggering|spark|sparks|sparked|sparking|provoke|provokes|provoked|provoking|prevent|prevents|prevented|preventing)$/;
    if (/^(?:flood|floods|flooding|damage|delay|delays|protest|protests|anger|disease|diseases|hunger|fire|fires|panic|shortage|shortages|loss|losses|death|deaths|injury|injuries|pain|illness|erosion|pollution|conflict|conflicts|violence|unrest|migration|displacement|poverty|debt|debts|famine|landslide|landslides|accident|accidents|growth|decline|rise|fall|change|light|lights|land|flow|store|march|visit|charge|walk|dance|crossing|questions|attention|report|reports|record|records)$/.test(w)
      && (words.slice(Math.max(0, idx - 4), idx).some(x => ctx.test(x))
        || ctx.test(n1)
        || (prev === 'by'
          && words.slice(Math.max(0, idx - 4), idx).some(x => cau.test(x)))))
      return true;
    // A gerund subject naming the cause is
    // the cause, not its own act: "smoking
    // causes disease" turned the smoking.
    if (/(?:ing)$/.test(w) && cau.test(n1)) return true;
    if (!cau.test(w)) return false;
    const object = det.test(n1) ? n2 : n1;
    const object2 = det.test(n1) ? (words[idx + 3] ?? '') : n2;
    if ([object, object2].some(x =>
      /^(?:fear|fears|thought|thoughts|memory|memories|hope|hopes|dream|dreams|worry|worries|silence|fate|destiny|conscience|patience|enthusiasm|dignity|composure)$/.test(x)))
      return true;
    // The cause/trigger/spark as noun:
    // determiner-led or line-initial heading
    // into its own verb or a prepositional
    // tail. "Workers cause delays" and "the
    // news sparked protests" keep their beat.
    if (/^(?:cause|causes|trigger|triggers|spark|sparks)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (n1 === ''
        || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|for|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had|held|kept|hung|shone|grew|rose|fell|came|went|ran|spread|shut|lit|faded)$/.test(n1)
        || /(?:ed)$/.test(n1)
        || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:causing|triggering|sparking|provoking|caused|triggered|sparked|provoked)$/.test(w)
      && det.test(prev) && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|by|with|from|to|for|and|but|then)$/.test(n1))
      return true;
    // Reduced relative: participle + by with
    // no auxiliary before it.
    if (/^(?:caused|triggered|sparked|provoked)$/.test(w)
      && n1 === 'by'
      && !/^(?:was|were|is|are|been|has|have|had)$/.test(prev))
      return true;
    return false;
  };
  // Tenure transactions turn the thing
  // leased, chartered, sublet, mortgaged
  // or pawned: "farmers leased the field",
  // "workers chartered the ferry", "she
  // sublet the room", "farmers mortgaged
  // the house", "she pawned the necklace"
  // sat still while renting, hiring,
  // borrowing, lending, buying and selling
  // the same things already answered
  // (probe 2026-12-25). Owning and owing
  // are states and stay silent, but their
  // patient noun is not an act either
  // ("workers owe rent" turned the rent,
  // "farmers own land" arrived the land).
  // Figurative objects enact nothing
  // ("leased her hopes"), the lease/
  // charter/mortgage heading into its own
  // verb, tail or compound head is the
  // noun ("the lease waited", "she read
  // the lease", "the charter school
  // opened"), a determiner-led -ed/-ing
  // word describing the next noun is the
  // state, and a reduced relative ("the
  // field leased by farmers spread") names
  // the deal behind the main verb, which
  // alone answers; the passive with its
  // auxiliary keeps the patient's beat.
  // The thing leased/chartered/sublet/
  // mortgaged/pawned owns the beat;
  // ownership in beatsForLayer.
  const tenureIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    const prev = words[idx - 1] ?? '';
    const ten = /^(?:lease|leases|leased|leasing|charter|charters|chartered|chartering|sublet|sublets|subletting|mortgage|mortgages|mortgaged|mortgaging|pawn|pawns|pawned|pawning)$/;
    const ctx = /^(?:lease|leases|leased|leasing|charter|charters|chartered|chartering|sublet|sublets|subletting|mortgage|mortgages|mortgaged|mortgaging|pawn|pawns|pawned|pawning|owe|owes|owed|owing|own|owns|owned|owning)$/;
    // The thing named beside a tenure or
    // state verb is the patient noun, not
    // a second act.
    if (/^(?:rent|land|charge|store|light|lights|march|visit|walk|dance|crossing|flow|growth|decline|watch|play|report|reports|record|records|questions|attention)$/.test(w)
      && words.slice(Math.max(0, idx - 4), idx).some(x => ctx.test(x)))
      return true;
    if (!ten.test(w)) return false;
    const object = det.test(n1) ? n2 : n1;
    const object2 = det.test(n1) ? (words[idx + 3] ?? '') : n2;
    if ([object, object2].some(x =>
      /^(?:fear|fears|thought|thoughts|memory|memories|hope|hopes|dream|dreams|worry|worries|silence|fate|destiny|conscience|patience|enthusiasm|dignity|composure)$/.test(x)))
      return true;
    // The lease/charter/mortgage/pawn as
    // noun: determiner-led or line-initial
    // heading into its own verb, a
    // prepositional tail or a compound
    // head. "She leases a shop" and
    // "workers charter ferries" keep
    // their beat.
    if (/^(?:lease|leases|charter|charters|mortgage|mortgages|pawn|pawns)$/.test(w)
      && (idx === 0 || det.test(prev))
      && (n1 === ''
        || /^(?:beside|near|with|under|over|behind|below|above|in|on|at|by|from|to|of|for|and|but|then|stood|sat|lay|waited|remained|stayed|was|were|is|are|did|does|do|will|would|can|could|has|have|had|held|kept|hung|shone|grew|rose|fell|came|went|ran|spread|shut|lit|faded|agreement|document|deed|papers|term|period|school|flight|boat|loan|rate|rates|payment|payments|shop|ticket|broker|office)$/.test(n1)
        || /(?:ed)$/.test(n1)
        || BEAT_FAMILIES.some(([, re]) => re.test(n1))))
      return true;
    if (/^(?:leasing|chartering|subletting|mortgaging|pawning|leased|chartered|sublet|mortgaged|pawned)$/.test(w)
      && det.test(prev) && !!n1 && !det.test(n1)
      && !/^(?:in|on|at|by|with|from|to|for|and|but|then)$/.test(n1))
      return true;
    // Reduced relative: participle + by
    // with no auxiliary before it.
    if (/^(?:leased|chartered|sublet|mortgaged|pawned)$/.test(w)
      && n1 === 'by'
      && !/^(?:was|were|is|are|been|has|have|had)$/.test(prev))
      return true;
    return false;
  };
  // Result phrases arrive their effect:
  // "the drought resulted in hunger", "the
  // talks led to hunger", "the storm gave
  // rise to floods", "workers brought about
  // change", "the dispute ended in violence"
  // and "the campaign culminated in victory"
  // sat still, answered on the wrong noun
  // ("talks" and "led" both turned, "gave",
  // "rise" and "floods" all answered) or
  // vanished the subject instead of arriving
  // the effect (probe 2026-12-25), while
  // causing the same effect already arrived
  // it. The effect owns the beat (ownership
  // in beatsForLayer), never the cause; in
  // "hunger resulted from the drought" the
  // subject is the effect and keeps it.
  // Geography ("the lane led to the river"),
  // guidance ("she led the children home"),
  // mental leading ("led her to believe"),
  // a plain thing brought ("brought the
  // basket"), an ending with no outcome
  // ("the dispute ended", "ended the
  // meeting", "ended in the hall") and
  // figurative effects ("resulted in her
  // fears", "brought about her fears") keep
  // their old reading or stay silent. The
  // result heading into its own verb or tail
  // is the noun ("the result waited", "she
  // read the result").
  const resultShape = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '', n2 = words[idx + 2] ?? '';
    const det = /^(?:the|a|an|this|that|her|his|their|my|your)$/;
    let prep = -1;
    if (/^(?:result|results|resulted|resulting)$/.test(w)
      && /^(?:in|from)$/.test(n1)) prep = idx + 1;
    else if (/^(?:culminate|culminates|culminated|culminating|end|ends|ended|ending)$/.test(w)
      && n1 === 'in') prep = idx + 1;
    else if (/^(?:lead|leads|led|leading)$/.test(w) && n1 === 'to') prep = idx + 1;
    else if (/^(?:give|gives|gave|given|giving)$/.test(w)
      && n1 === 'rise' && n2 === 'to') prep = idx + 2;
    else if (/^(?:bring|brings|brought|bringing)$/.test(w)
      && n1 === 'about') prep = idx + 1;
    if (prep < 0) return null;
    let effect = prep + 1;
    if (det.test(words[effect] ?? '')) effect++;
    return { prep, effect,
      effectWords: [words[effect] ?? '', words[effect + 1] ?? ''] };
  };
  const resultPhrase = (idx: number) => {
    const shape = resultShape(idx);
    if (!shape) return false;
    const w = words[idx];
    // Determiner-led base form is the noun:
    // "he announced the results in the
    // square" announces, nothing results.
    if (/^(?:result|results)$/.test(w)
      && /^(?:the|a|an|this|that|her|his|their|my|your)$/
        .test(words[idx - 1] ?? '')) return false;
    const figurative = /^(?:fear|fears|thought|thoughts|memory|memories|hope|hopes|dream|dreams|worry|worries|silence|fate|destiny|conscience|patience|enthusiasm|dignity|composure)$/;
    if (shape.effectWords.some(x => figurative.test(x))) return false;
    // Leading to a place is geography and
    // leading a person to believe is mental;
    // neither arrives an effect.
    if (/^(?:lead|leads|led|leading)$/.test(w)
      && (/^(?:road|path|lane|track|trail|steps|stairs|bridge|corridor|passage|route|street)$/
          .test(words[idx - 1] ?? '')
        || /^(?:believe|think|hope|fear)$/.test(words[idx + 2] ?? '')))
      return false;
    const outcome = /^(?:hunger|famine|flood|floods|flooding|drought|violence|conflict|war|peace|victory|defeat|success|failure|chaos|confusion|trouble|change|changes|growth|decline|damage|delay|delays|protest|protests|anger|panic|shortage|shortages|loss|losses|death|deaths|injury|injuries|pain|illness|disease|diseases|erosion|pollution|unrest|migration|displacement|poverty|debt|debts|landslide|landslides|accident|accidents|agreement|agreements|reform|reforms|celebration|celebrations|tears|laughter|arrest|arrests|divorce|closure|fall|rise|improvement|improvements|recovery|spread|fire|fires)$/;
    // Led/ended/culminated name an outcome,
    // not a place: "ended in the hall" and
    // "led to the village" keep their old
    // reading, the outcome arrives.
    if (/^(?:lead|leads|led|leading|end|ends|ended|ending|culminate|culminates|culminated|culminating)$/.test(w))
      return shape.effectWords.some(x => outcome.test(x));
    // Resulted/gave rise/brought about take
    // a broader effect, but not a person or
    // a place named as the thing produced.
    return !shape.effectWords.some(x =>
      /^(?:children|child|workers|villagers|people|families|students|village|river|market|home|school|town|city|house|hall|door|gate|basket|letter)$/.test(x));
  };
  const resultIdiom = (idx: number) => {
    const w = words[idx], n1 = words[idx + 1] ?? '';
    // The effect or subject noun beside a
    // result phrase is the patient, not a
    // second act: "talks led to hunger",
    // "gave rise to floods" and "brought
    // about change" answered on every noun.
    if (/^(?:talk|talks|flood|floods|flooding|hunger|change|changes|rise|fall|growth|decline|damage|delay|delays|protest|protests|anger|disease|diseases|panic|shortage|shortages|loss|losses|death|deaths|injury|injuries|pain|illness|erosion|pollution|conflict|conflicts|violence|unrest|migration|displacement|poverty|debt|debts|famine|landslide|landslides|accident|accidents|fire|fires|light|lights|land|flow|store|march|visit|charge|walk|dance|crossing|questions|attention|report|reports|record|records|tears|defeat|victory|agreement|agreements|reform|reforms|trouble)$/.test(w)
      && (words[idx - 1] === 'resulting'
        || words.some((_, j) => j !== idx && Math.abs(j - idx) <= 5
        && !!resultShape(j))))
      return true;
    // A result phrase whose effect does not
    // arrive (figurative, geography, mental,
    // place or person) enacts nothing on
    // its verb either.
    const shape = resultShape(idx);
    if (shape && !resultPhrase(idx)
      // Ending/culminating in a place still
      // ends/culminates the subject itself;
      // only a figurative outcome is silent.
      && !(/^(?:end|ends|ended|ending|culminate|culminates|culminated|culminating)$/.test(w)
        && !shape.effectWords.some(x =>
          /^(?:fear|fears|thought|thoughts|memory|memories|hope|hopes|dream|dreams|worry|worries|silence|fate|destiny)$/.test(x))))
      return true;
    // Bare result is the noun, or a label:
    // only resulted/resulting in/from a
    // thing is the act.
    if (/^(?:result|results|resulted|resulting)$/.test(w)
      && !resultShape(idx)) return true;
    return false;
  };
  // A prevented change does not happen: "she saved the boat
  // from sinking", "he stopped her from leaving" — the
  // gerund after from is what was stopped, not an event
  // (probe 2026-12-25: the boat sank on screen while being
  // saved). The saving/stopping verb itself still answers.
  const preventedGerund = (idx: number) =>
    /(?:ing)$/.test(words[idx]) && words[idx - 1] === 'from'
    && words.slice(Math.max(0, idx - 5), idx - 1).some(w =>
      /^(?:save|saves|saved|saving|stop|stops|stopped|stopping|prevent|prevents|prevented|preventing|keep|keeps|kept|keeping|protect|protects|protected|protecting|rescue|rescues|rescued|rescuing|defend|defends|defended|defending|guard|guards|guarded|guarding|shield|shields|shielded|shielding|shelter|shelters|sheltered|sheltering)$/
        .test(w));
  // Speech idioms that speak to no layer: "thanks to the
  // rain" credits it, "the job calls for patience" requires
  // it — neither is a person speaking to a thing on screen.
  const speechIdiom = (idx: number) =>
    (words[idx] === 'thanks' && words[idx + 1] === 'to')
    || (/^(?:call|calls|called|calling)$/.test(words[idx])
      && words[idx + 1] === 'for');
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
            && /^(?:go|goes|went|going|gone|turn|turns|turned|turning|switch|switches|switched|switching)$/
              .test(words[idx])
            && !/^(?:light|lights|lamp|radio|machine|fan|television|tv|heater|stove|alarm|engine|motor|computer|phone|kettle|charger|fridge|printer|router)$/
              .test(subjectBefore())
            && !words.slice(idx + 1, j + 4).some(w =>
              /^(?:light|lights|lamp|radio|machine|fan|television|tv|heater|stove|alarm|engine|motor|computer|phone|kettle|charger|fridge|printer|router)$/.test(w)))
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
          // Putting on is wearing only with a garment named;
          // "put on a show / weight / the kettle" is not.
          if (/^(?:put|puts|putting)$/.test(words[idx])
            && words[j] === 'on'
            && !words.slice(idx + 1, j + 4).some(w =>
              /^(?:shawl|coat|hat|shoes|shoe|sari|dress|shirt|jacket|gloves|glove|scarf|cap|uniform|clothes|kurta|blouse|skirt|trousers|socks|boots|sandals|veil|turban)$/.test(w)))
            return null;
          // Taking down notes/a name records it; taking down
          // a picture/coat removes it.
          if (/^(?:take|takes|took|taken|taking)$/.test(words[idx])
            && words[j] === 'down'
            && words.slice(j + 1, j + 4).some(w =>
              /^(?:notes|note|name|names|address)$/.test(w)))
            return null;
          // Getting/stepping/hopping aboard or off is a
          // mover boarding a vehicle or place, not getting
          // on with work, getting off lightly, getting into
          // trouble or stepping down as leader: a vehicle
          // or place must be named after the particle
          // ("aboard" alone already says it).
          if (/^(?:get|gets|got|getting|step|steps|stepped|stepping|hop|hops|hopped|hopping|climb|climbs|climbed|climbing)$/
              .test(words[idx])
            && /^(?:on|off|onto|into|out|aboard)$/.test(words[j])
            && words[j] !== 'aboard'
            && !words.slice(j + 1, j + 5).some(w =>
              /^(?:bus|train|ferry|boat|ship|tram|car|taxi|bicycle|bike|motorbike|horse|ladder|stage|platform|curb|kerb|deck|bed|rickshaw|van|truck|plane|aircraft|carriage|coach|roof|shore|bank|jetty|dock|porch|veranda|balcony|stairs)$/.test(w)))
            return null;
          // Stepping in a direction is literal only for a
          // mover: stepping up efforts or to the challenge,
          // stepping down as/from a post, prices stepping
          // up and a noun step/steps forward (determiner
          // or possessive before it) move no layer.
          if (/^(?:step|steps|stepped|stepping)$/.test(words[idx])
            && /^(?:up|back|forward|aside|inside|outside|down)$/.test(words[j])
            && ((/^(?:step|steps)$/.test(words[idx])
                && /^(?:the|a|an|this|that|these|those|her|his|their|my|your|our|its|first|next|big|small|final|last)$/
                  .test(words[idx - 1] ?? ''))
              || /^(?:price|prices|cost|costs|rate|rates|rent|rents)$/
                .test(subjectBefore())
              || (words[j] === 'up'
                && words.slice(j + 1, j + 5).some(w =>
                  /^(?:efforts|effort|challenge|game|production|pace)$/.test(w)))
              || (words[j] === 'down'
                && /^(?:as|from)$/.test(words[j + 1] ?? '')
                && words.slice(j + 1, j + 6).some(w =>
                  /^(?:leader|chair|post|role|position|office|head|captain)$/.test(w)))))
            return null;
          // Lining up a job/interview is arranging it, and
          // lining up behind a leader is supporting them;
          // children lining up at a gate keep their beat.
          if (/^(?:line|lines|lined|lining)$/.test(words[idx])
            && words[j] === 'up'
            && (words[j + 1] === 'behind'
              || words.slice(j + 1, j + 4).some(w =>
                /^(?:job|interview|meeting|deal|work)$/.test(w))))
            return null;
          // Plugging in needs a device named (or no plain
          // object at all: "she plugged in beside the
          // boat"); plugging a leak in a pipe is sealing.
          if (/^(?:plug|plugs|plugged|plugging)$/.test(words[idx])
            && words[j] === 'in'
            && words.slice(idx + 1, j + 4).some(w =>
              /^(?:the|a|an|this|that|her|his|their|my|your)$/.test(w))
            && !words.slice(idx + 1, j + 4).some(w =>
              /^(?:charger|kettle|lamp|light|computer|phone|television|tv|fridge|machine|radio|heater|fan|stove|printer|router|battery)$/.test(w)))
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
        /^(?:tried|try|trying|attempted|attempt|failed|fail|refused|refuse|declined|unable|decided|agreed|planned|preferred|promised|ordered|told|asked|begged|invited|commanded|requested|warned)$/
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
  // activity with no change-verb ("began the journey")
  // keeps its arrival; "it began to rain" yields to the
  // weather verb itself.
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
      && /^(?:stop|stops|stopped|stopping|cease|ceases|ceased|ceasing|quit|quits|quitting|finish|finishes|finished|finishing)$/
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
    const liftClearPatient =
      /^(?:lift|lifts|lifted|lifting|clear|clears|cleared|clearing)$/.test(word)
      && /^(?:the|a|an|this|that|these|those|his|her|their|my|your|our|its)$/
        .test(words[idx + 1] ?? '');
    const kind = asp.kind ?? comp?.kind
      ?? (resultPhrase(idx) ? 'arrive' as const : null) ?? phrasalKind(idx)
      ?? (liftClearPatient ? (/^lift/.test(word) ? 'grow' : 'turn')
        : celestialSet(idx) ? 'sink' : dawnBreak(idx) ? 'arrive' : fam?.[0]);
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
    if (kind && !purposeComp && !compFuture && !nonAsserted(idx, beatIdx) && !questioned.has(idx) && participleEvent(idx) && !stateAdjective(idx) && !adjectivePhrase(idx) && !burnWithoutObject(idx) && !liftClearNotWeather(idx) && !dryAdjective(idx) && !ingCompound(idx) && !slowAdjective(idx) && !thinNarrowAdjective(idx) && !stateAfterPosture(idx) && !popVisit(idx) && !cutDownOnIdiom(idx) && !landedIdiom(idx) && !handlingIdiom(idx) && !transferIdiom(idx) && !speechIdiom(idx) && !placementState(idx) && !hopedForWeather(idx) && !workIdiom(idx) && !makingIdiom(idx) && !moneySocialIdiom(idx) && !findingIdiom(idx) && !contactIdiom(idx) && !socialResponseIdiom(idx) && !movementIdiom(idx) && !animalSoundIdiom(idx) && !departureBodyIdiom(idx) && !toolWorkIdiom(idx) && !expressionIdiom(idx) && !everydayPatientIdiom(idx) && !boardingBodyIdiom(idx) && !smallEventIdiom(idx) && !documentIdiom(idx) && !medicalIdiom(idx) && !homeCraftIdiom(idx) && !animalLifeIdiom(idx) && !journeyIdiom(idx) && !civicMarketIdiom(idx) && !fasteningIdiom(idx) && !protectionIdiom(idx) && !digitalIdiom(idx) && !performanceIdiom(idx) && !fieldReckoningIdiom(idx) && !preservingAdminIdiom(idx) && !surfaceFittingIdiom(idx) && !redoUndoHandlingIdiom(idx) && !burialEverydayIdiom(idx) && !recognitionIdiom(idx) && !conflictIdiom(idx) && !permissionJudgementIdiom(idx) && !fundingGovernanceIdiom(idx) && !environmentIdiom(idx) && !legalIdiom(idx) && !transportIdiom(idx) && !waterWorksIdiom(idx) && !monitoringIdiom(idx) && !guidanceIdiom(idx) && !technologyIdiom(idx) && !comparisonIdiom(idx) && !decisionIdiom(idx) && !causalIdiom(idx) && !tenureIdiom(idx) && !resultIdiom(idx) && !preventedGerund(idx) && !nounAfterDeterminer(idx) && !nounBeforeVerb(idx) && !compoundNoun(idx) && !locomotionNotEvent(idx) && !purposeInfinitive(idx) && !negated(idx) && !imagined(idx) && (comp || !future(idx))) beats.push({ word: beatWord, kind, wordIndex: beatIdx,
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
    // Passive comparison: "the limit was
    // exceeded by prices" grows the prices
    // that passed the mark, never the limit
    // named before the verb.
    if (/^(?:exceeded|surpassed|overtaken|outgrown|outlasted|outnumbered|outweighed|outpaced)$/
        .test(beat.word)
      && /^(?:was|were|is|are|been)$/.test(tokens[bi - 1]?.word ?? '')
      && tokens[bi + 1]?.word === 'by') {
      const agent = mentions.find(m => m.idx > bi + 1 && m.idx - bi <= 6);
      if (agent) return new Set([agent.cue]);
    }
    const particleAfter = tokens.slice(bi + 1, bi + 6)
      .some(t => /^(?:away|off|down|back|up|on)$/.test(t.word));
    // Evacuating a place and abandoning a thing are
    // the leaver's move ("families evacuated the
    // village", "she abandoned the house" — the
    // village/house stays); evacuating people and
    // abandoning a baby make them the patient
    // ("workers evacuated the families").
    const conflictObject = /^(?:the|a|an|this|that|her|his|their|my|your)$/
      .test(tokens[bi + 1]?.word ?? '')
      ? tokens[bi + 2]?.word ?? '' : tokens[bi + 1]?.word ?? '';
    const leavingPlace = /^(?:evacuate|evacuates|evacuated|evacuating)$/
        .test(beat.word)
      && /^(?:village|house|houses|building|buildings|town|city|area|region|school|hospital|office|factory|island|coast|valley|district|neighbourhood|neighborhood|home|homes)$/
        .test(conflictObject);
    const abandoningThing = /^(?:abandon|abandons|abandoned|abandoning)$/
        .test(beat.word)
      && !/^(?:baby|child|children|family|families|people|villagers|residents|workers|students|patients|passengers|mother|father|sister|brother|daughter|son|man|woman|men|women|boy|boys|girl|girls|teacher|teachers|nurse|nurses|doctor|doctors|farmer|farmers|guard|guards|soldier|soldiers|thief|thieves|prisoner|prisoners|dog|dogs|cat|cats|bird|birds|goat|goats|cow|cows|horse|horses|sheep|fish|animal|animals)$/
        .test(conflictObject);
    if (/^(?:sink|sinks|sank|sunk|drop|drops|dropped|close|closes|closed|shut|shuts|slam|slams|slammed|open|opens|opened|empty|empties|emptied|stop|stops|stopped|end|ends|ended|start|starts|started|begin|begins|began|begun|grow|grows|grew|grown|expand|expands|expanded|shrink|shrinks|shrank|shrunk|turn|turns|turned|move|moves|moved|change|changes|changed|fade|fades|faded|melt|melts|melted|dry|dries|dried|thaw|thaws|thawed|double|doubles|doubled|triple|triples|tripled|halve|halves|halved|increase|increases|increased|decrease|decreases|decreased|fill|fills|filled|flood|floods|flooded|brighten|brightens|brightened|darken|darkens|darkened|burn|burns|burned|burnt|break|breaks|broke|heal|heals|healed|light|lights|lit|crack|cracks|cracked|freeze|freezes|froze|shatter|shatters|shattered|widen|widens|widened|narrow|narrows|narrowed|thin|thins|thinned|cover|covers|covered|spread|spreads|scatter|scatters|scattered|carry|carries|carried|carrying|sweep|sweeps|swept|sweeping|wash|washes|washed|washing|take|takes|took|taken|send|sends|sent|drive|drives|drove|driven|throw|throws|threw|thrown|chase|chases|chased|push|pushes|pushed|tear|tears|tore|torn|cut|cuts|cutting|knock|knocks|knocked|pull|pulls|pulled|bring|brings|brought|put|puts|calm|calms|calmed|slow|slows|slowed|wake|wakes|woke|pick|picks|picked|cool|cools|cooled|warm|warms|warmed|heat|heats|heated|explode|explodes|exploded|split|splits|merge|merges|merged|join|joins|joined|separate|separates|separated|dims|dimmed|eases|eased|thicken|thickens|thickened|soften|softens|softened|crumble|crumbles|crumbled|deepen|deepens|deepened|strengthen|strengthens|strengthened|broaden|broadens|broadened|heighten|heightens|heightened|ripen|ripens|ripened|shorten|shortens|shortened|weaken|weakens|weakened|lessen|lessens|lessened|reduce|reduces|reduced|diminish|diminishes|diminished|erode|erodes|eroded|tighten|tightens|tightened|loosen|loosens|loosened|harden|hardens|hardened|peel|peels|peeled|settle|settles|settled|blanket|blankets|blanketed|choke|chokes|choked|dissolve|dissolves|dissolved|revive|revives|revived|spoil|spoils|spoiled|sours|soured|steadies|steadied|dig|digs|dug|paint|paints|painted|sew|sews|sewed|harvest|harvests|harvested|sell|sells|sold|buy|buys|bought|read|reads|write|writes|wrote|measure|measures|measured|repair|repairs|repaired|cook|cooks|cooked|row|rows|rowed|soak|soaks|soaked|bend|bends|bent|tie|ties|tied|untie|unties|untied|lays|laid|shape|shapes|shaped|sharpen|sharpens|sharpened|build|builds|built|wake|wakes|land|lands|lift|lifts|lifted|clear|clears|cleared|push|pushes|pushed|pull|pulls|pulled|throw|throws|threw|plant|plants|planted|load|loads|loaded|eat|eats|ate|drink|drinks|drank|feed|feeds|fed|teach|teaches|taught|treat|treats|treated|serve|serves|served|catch|catches|caught|pick|picks|picked|collect|collects|collected|sort|sorts|sorted|pack|packs|packed|fold|folds|folded|lock|locks|locked|unlock|unlocks|unlocked|clean|cleans|cleaned|mend|mends|mended|grind|grinds|ground|weave|weaves|wove|carve|carves|carved|stitch|stitches|stitched|give|gives|gave|given|giving|hand|hands|handed|handing|send|sends|sent|sending|offer|offers|offered|offering|lend|lends|lent|lending|share|shares|shared|sharing|deliver|delivers|delivered|delivering|bring|brings|brought|bringing|receive|receives|received|receiving|take|takes|took|taken|taking|show|shows|showed|shown|showing|pass|passes|passed|passing|ask(?:s|ed|ing)?|answer(?:s|ed|ing)?|argue(?:s|d|ing)?|call(?:s|ed|ing)?|tell(?:s|ing)?|told|say(?:s|ing)?|said|promise(?:s|d|ing)?|warn(?:s|ed|ing)?|thank(?:s|ed|ing)?|greet(?:s|ed|ing)?|invite(?:s|d|ing)?|question(?:s|ed|ing)?|reply|replies|replied|replying|discuss(?:es|ed|ing)?|announce(?:s|d|ing)?|explain(?:s|ed|ing)?|speak(?:s|ing)?|spoke|spoken|talk(?:s|ed|ing)?|chat(?:s|ted|ting)?|declare(?:s|d|ing)?|admit(?:s|ted|ting)?|deny|denies|denied|denying|confess(?:es|ed|ing)?|boast(?:s|ed|ing)?|complain(?:s|ed|ing)?|protest(?:s|ed|ing)?|plead(?:s|ed|ing)?|beg(?:s|ged|ging)?|order(?:s|ed|ing)?|command(?:s|ed|ing)?|request(?:s|ed|ing)?|suggest(?:s|ed|ing)?|recommend(?:s|ed|ing)?|mention(?:s|ed|ing)?|describe(?:s|d|ing)?|report(?:s|ed|ing)?|narrate(?:s|d|ing)?|recite(?:s|d|ing)?|chant(?:s|ed|ing)?|nod(?:s|ded|ding)?|bow(?:s|ed|ing)?|point(?:s|ed|ing)?|stamp(?:s|ed|ing)?|shrug(?:s|ged|ging)?|hang|hangs|hung|hanging|place(?:s|d|ing)?|remove(?:s|d|ing)?|wrap(?:s|ped|ping)?|arrange(?:s|d|ing)?|stack(?:s|ed|ing)?|put|puts|putting|set|sets|setting|lay|plough(?:s|ed|ing)?|plow(?:s|ed|ing)?|sow(?:s|ed|ing)?|sown|water(?:s|ed|ing)?|milk(?:s|ed|ing)?|chop(?:s|ped|ping)?|slice(?:s|d)?|slicing|stir(?:s|red|ring)?|mix(?:es|ed|ing)?|knead(?:s|ed|ing)?|fry|fries|fried|frying|bake(?:s|d)?|baking|roast(?:s|ed|ing)?|scrub(?:s|bed|bing)?|rinse(?:s|d)?|rinsing|wipe(?:s|d)?|wiping|polish(?:es|ed|ing)?|dust(?:s|ed|ing)?|prune(?:s|d)?|pruning|thresh(?:es|ed|ing)?|winnow(?:s|ed|ing)?|make|makes|made|making|create(?:s|d)?|creating|craft(?:s|ed|ing)?|form(?:s|ed|ing)?|assemble(?:s|d)?|assembling|construct(?:s|ed|ing)?|produce(?:s|d)?|producing|destroy(?:s|ed|ing)?|demolish(?:es|ed|ing)?|ruin(?:s|ed|ing)?|wreck(?:s|ed|ing)?|fix(?:es|ed|ing)?|draw|draws|drew|drawn|drawing|knit(?:s|ted|ting)?|decorate(?:s|d)?|decorating|restore(?:s|d)?|restoring|design(?:s|ed|ing)?|pay|pays|paid|paying|earn(?:s|ed|ing)?|spend|spends|spent|spending|save(?:s|d)?|saving|borrow(?:s|ed|ing)?|repay|repays|repaid|repaying|charge(?:s|d)?|charging|count(?:s|ed|ing)?|visit(?:s|ed|ing)?|meet|meets|met|meeting|help(?:s|ed|ing)?|remember(?:s|ed|ing)?|forget|forgets|forgot|forgotten|forgetting|choose|chooses|chose|chosen|choosing|learn(?:s|ed|ing)?|learnt|search(?:es|ed|ing)?|find|finds|found|finding|lose|loses|lost|losing|win|wins|won|winning|wear|wears|wore|worn|wearing|brush(?:es|ed|ing)?|use|uses|used|using|try|tries|tried|trying|mop|mops|mopped|mopping|iron|irons|ironed|ironing|unpack|unpacks|unpacked|unpacking|churn|churns|churned|churning|grate|grates|grated|grating|squeeze|squeezes|squeezed|squeezing|fan|fans|fanned|fanning|stoke|stokes|stoked|stoking|extinguish|extinguishes|extinguished|extinguishing|sculpt|sculpts|sculpted|sculpting|photograph|photographs|photographed|photographing|film|films|filmed|filming|kick|kicks|kicked|kicking|touch|touches|touched|touching|hug|hugs|hugged|hugging|kiss|kisses|kissed|kissing|taste|tastes|tasted|tasting|pat|pats|patted|patting|stroke|strokes|stroked|stroking|grab|grabs|grabbed|grabbing|embrace|embraces|embraced|embracing|tap|taps|tapped|tapping|apologise|apologises|apologised|apologising|apologize|apologizes|apologized|apologizing|forgive|forgives|forgave|forgiven|forgiving|blame|blames|blamed|blaming|refuse|refuses|refused|refusing|accept|accepts|accepted|accepting|welcome|welcomes|welcomed|welcoming|introduce|introduces|introduced|introducing|donate|donates|donated|donating|praise|praises|praised|praising|scold|scolds|scolded|scolding|driving|paddle|paddles|paddled|paddling|steer|steers|steered|steering|honk|honks|honked|honking|finish|finishes|finished|finishing|uncover|uncovers|uncovered|uncovering|unveil|unveils|unveiled|unveiling|reveal|reveals|revealed|revealing|weigh|weighs|weighed|weighing|hammer|hammers|hammered|hammering|drill|drills|drilled|drilling|nail|nails|nailed|nailing|screw|screws|screwed|screwing|glue|glues|glued|gluing|tape|tapes|taped|taping|weld|welds|welded|welding|saws|sawed|sawn|sawing|sand|sands|sanded|sanding|bolt|bolts|bolted|bolting|solder|solders|soldered|soldering|chisel|chisels|chiselled|chiseled|chiselling|chiseling|frown|frowns|frowned|frowning|grin|grins|grinned|grinning|glare|glares|glared|glaring|stare|stares|stared|staring|wink|winks|winked|winking|mutter|mutters|muttered|muttering|mumble|mumbles|mumbled|mumbling|stammer|stammers|stammered|stammering|exclaim|exclaims|exclaimed|exclaiming|interrupt|interrupts|interrupted|interrupting|gasp|gasps|gasped|gasping|scowl|scowls|scowled|scowling|beams|beamed|beaming|rent|rents|rented|renting|book|books|booked|booking|reserve|reserves|reserved|reserving|study|studies|studied|studying|practise|practises|practised|practising|practice|practices|practiced|practicing|rehearse|rehearses|rehearsed|rehearsing|memorise|memorises|memorised|memorising|memorize|memorizes|memorized|memorizing|revise|revises|revised|revising|husk|husks|husked|husking|shell|shells|shelled|shelling|dice|dices|diced|dicing|bathe|bathes|bathed|bathing|dress|dresses|dressed|dressing|comb|combs|combed|combing|shave|shaves|shaved|shaving|bounce|bounces|bounced|bouncing|dribble|dribbles|dribbled|dribbling|irrigate|irrigates|irrigated|irrigating|weed|weeds|weeded|weeding|transplant|transplants|transplanted|transplanting|cancel|cancels|cancelled|canceled|cancelling|canceling|underline|underlines|underlined|underlining|highlight|highlights|highlighted|highlighting|circle|circles|circled|circling|mark|marks|marked|marking|tick|ticks|ticked|ticking|switch|switches|switched|switching|plug|plugs|plugged|plugging|unplug|unplugs|unplugged|unplugging|line|lines|lined|lining|drip|drips|dripped|dripping|leak|leaks|leaked|leaking|spill|spills|spilled|spilt|spilling|trickle|trickles|trickled|trickling|annotate|annotates|annotated|annotating|footnote|footnotes|footnoted|footnoting|type|types|typed|typing|print|prints|printed|printing|copy|copies|copied|copying|sign|signs|signed|signing|list|lists|listed|listing|note|notes|noted|noting|email|emails|emailed|emailing|phone|phones|phoned|phoning|text|texts|texted|texting|file|files|filed|filing|seal|seals|sealed|sealing|post|posts|posted|posting|mail|mails|mailed|mailing|examine|examines|examined|examining|inspect|inspects|inspected|inspecting|check|checks|checked|checking|test|tests|tested|testing|grade|grades|graded|grading|assess|assesses|assessed|assessing|evaluate|evaluates|evaluated|evaluating|scan|scans|scanned|scanning|diagnose|diagnoses|diagnosed|diagnosing|vaccinate|vaccinates|vaccinated|vaccinating|bandage|bandages|bandaged|bandaging|cure|cures|cured|curing|prescribe|prescribes|prescribed|prescribing|inject|injects|injected|injecting|nurse|nurses|nursed|nursing|operate|operates|operated|operating|tidy|tidies|tidied|tidying|store|stores|stored|storing|season|seasons|seasoned|seasoning|garnish|garnishes|garnished|garnishing|patch|patches|patched|patching|embroider|embroiders|embroidered|embroidering|hatch|hatches|hatched|hatching|hunt|hunts|hunted|hunting|peck|pecks|pecked|pecking|bargain|bargains|bargained|bargaining|negotiate|negotiates|negotiated|negotiating|invest|invests|invested|investing|hire|hires|hired|hiring|fire|fires|fired|firing|elect|elects|elected|electing|vote|votes|voted|voting|fasten(?:s|ed|ing)?|unfasten(?:s|ed|ing)?|button(?:s|ed|ing)?|unbutton(?:s|ed|ing)?|zip|zips|zipped|zipping|unzip|unzips|unzipped|unzipping|lace(?:s|d)?|lacing|thread(?:s|ed|ing)?|braid(?:s|ed|ing)?|buckle(?:s|d)?|buckling|unbuckle(?:s|d)?|unbuckling|strap|straps|strapped|strapping|rescue(?:s|d)?|rescuing|protect(?:s|ed|ing)?|defend(?:s|ed|ing)?|attack(?:s|ed|ing)?|guard(?:s|ed|ing)?|shield(?:s|ed|ing)?|shelter(?:s|ed|ing)?|download(?:s|ed|ing)?|upload(?:s|ed|ing)?|install(?:s|ed|ing)?|delete(?:s|d)?|deleting|perform(?:s|ed|ing)?|act(?:s|ed|ing)?|compose(?:s|d)?|composing|direct(?:s|ed|ing)?|edit(?:s|ed|ing)?|record(?:s|ed|ing)?|translate(?:s|d)?|translating|summarise(?:s|d)?|summarising|summarize(?:s|d)?|summarizing|fertilise(?:s|d)?|fertilising|fertilize(?:s|d)?|fertilizing|spray(?:s|ed|ing)?|compost(?:s|ed|ing)?|mulch(?:es|ed|ing)?|graft(?:s|ed|ing)?|pollinate(?:s|d)?|pollinating|shear(?:s|ed|ing)?|manure(?:s|d)?|manuring|calculate(?:s|d)?|calculating|estimate(?:s|d)?|estimating|survey(?:s|ed|ing)?|total(?:s|led|ling)?|totaled|totaling|average(?:s|d)?|averaging|dilute(?:s|d)?|diluting|filter(?:s|ed|ing)?|purify|purifies|purified|purifying|distil(?:s|led|ling)?|distill(?:s|ed|ing)?|ferment(?:s|ed|ing)?|pickle(?:s|d)?|pickling|smoke(?:s|d)?|smoking|bottle(?:s|d)?|bottling|canned|canning|label(?:s|led|ling)?|labeled|labeling|crate(?:s|d)?|crating|budget(?:s|ed|ing)?|audit(?:s|ed|ing)?|invoice(?:s|d)?|invoicing|insure(?:s|d)?|insuring|licence(?:s|d)?|license(?:s|d)?|licensing|register(?:s|ed|ing)?|enrol(?:s|led|ling)?|enroll(?:s|ed|ing)?|discharge(?:s|d)?|discharging|refer(?:s|red|ring)?|dye(?:s|d)?|dyeing|pave(?:s|d)?|paving|plaster(?:s|ed|ing)?|whitewash(?:es|ed|ing)?|varnish(?:es|ed|ing)?|stain(?:s|ed|ing)?|resurface(?:s|d)?|resurfacing|tile(?:s|d)?|tiling|retile(?:s|d)?|retiling|fit|fits|fitted|fitting|connect(?:s|ed|ing)?|wire(?:s|d)?|wiring|plumb(?:s|ed|ing)?|brick(?:s|ed|ing)?|cement(?:s|ed|ing)?|replant(?:s|ed|ing)?|rebuild(?:s|ing)?|rebuilt|repaint(?:s|ed|ing)?|refill(?:s|ed|ing)?|rewrite(?:s)?|rewrote|rewritten|rewriting|reopen(?:s|ed|ing)?|repave(?:s|d)?|repaving|recharge(?:s|d)?|recharging|restart(?:s|ed|ing)?|reconnect(?:s|ed|ing)?|rewire(?:s|d)?|rewiring|unfold(?:s|ed|ing)?|unwrap(?:s|ped|ping)?|untangle(?:s|d)?|untangling|scrape(?:s|d)?|scraping|unload(?:s|ed|ing)?|pile(?:s|d)?|piling|air(?:s|ed|ing)?|bury|buries|buried|burying|conceal(?:s|ed|ing)?|unearth(?:s|ed|ing)?|excavate(?:s|d)?|excavating|expose(?:s|d)?|exposing|level(?:s|led|ling)?|leveled|leveling|smooth(?:s|ed|ing)?|hem|hems|hemmed|hemming|latch(?:es|ed|ing)?|knot|knots|knotted|knotting|organise(?:s|d)?|organising|organize(?:s|d)?|organizing|trim|trims|trimmed|trimming|train(?:s|ed|ing)?|coach(?:es|ed|ing)?|distribute(?:s|d)?|distributing|trade(?:s|d)?|trading|support(?:s|ed|ing)?|assist(?:s|ed|ing)?|select(?:s|ed|ing)?|award(?:s|ed|ing)?|reward(?:s|ed|ing)?|honour(?:s|ed|ing)?|honor(?:s|ed|ing)?|promote(?:s|d)?|promoting|demote(?:s|d)?|demoting|transfer(?:s|red|ring)?|appoint(?:s|ed|ing)?|dismiss(?:es|ed|ing)?|suspend(?:s|ed|ing)?|expel(?:s|led|ling)?|rank(?:s|ed|ing)?|rate(?:s|d)?|rating|certify|certifies|certified|certifying|graduate(?:s|d)?|graduating|qualify|qualifies|qualified|qualifying|surround|surrounds|surrounded|surrounding|occupy|occupies|occupied|occupying|invade|invades|invaded|invading|conquer|conquers|conquered|conquering|capture|captures|captured|capturing|seize|seizes|seized|seizing|trap|traps|trapped|trapping|ambush|ambushes|ambushed|ambushing|raid|raids|raided|raiding|besiege|besieges|besieged|besieging|fight|fights|fought|fighting|resist|resists|resisted|resisting|strike|strikes|struck|striking|hit|hits|hitting|drag|drags|dragged|dragging|abandon|abandons|abandoned|abandoning|evacuate|evacuates|evacuated|evacuating|arrest|arrests|arrested|arresting|detain|detains|detained|detaining|imprison|imprisons|imprisoned|imprisoning|release|releases|released|releasing|frees|freed|freeing|liberate|liberates|liberated|liberating|defeat|defeats|defeated|defeating|allow|allows|allowed|allowing|permit|permits|permitted|permitting|approve|approves|approved|approving|authorise|authorises|authorised|authorising|authorize|authorizes|authorized|authorizing|acquit|acquits|acquitted|acquitting|pardon|pardons|pardoned|pardoning|include|includes|included|including|convict|convicts|convicted|convicting|sentence|sentences|sentenced|sentencing|fines|fined|fining|ban|bans|banned|banning|prohibit|prohibits|prohibited|prohibiting|forbid|forbids|forbade|forbidden|forbidding|reject|rejects|rejected|rejecting|exclude|excludes|excluded|excluding|block|blocks|blocked|blocking|accuse|accuses|accused|accusing|sue|sues|sued|suing|prosecute|prosecutes|prosecuted|prosecuting|fund|funds|funded|funding|finance|finances|financed|financing|sponsor|sponsors|sponsored|sponsoring|subsidise|subsidises|subsidised|subsidising|subsidize|subsidizes|subsidized|subsidizing|allocate|allocates|allocated|allocating|grant|grants|granted|granting|tax|taxes|taxed|taxing|govern|governs|governed|governing|manage|manages|managed|managing|represent|represents|represented|representing|recycle|recycles|recycled|recycling|reuse|reuses|reused|reusing|preserve|preserves|preserved|preserving|conserve|conserves|conserved|conserving|pollute|pollutes|polluted|polluting|contaminate|contaminates|contaminated|contaminating|appeal|appeals|appealed|appealing|challenge|challenges|challenged|challenging|dispute|disputes|disputed|disputing|overturn|overturns|overturned|overturning|uphold|upholds|upheld|upholding|launch|launches|launched|launching|anchor|anchors|anchored|anchoring|park|parks|parked|parking|tow|tows|towed|towing|moor|moors|moored|mooring|drain|drains|drained|draining|dam|dams|dammed|damming|divert|diverts|diverted|diverting|dredge|dredges|dredged|dredging|renovate|renovates|renovated|renovating|map|maps|mapped|mapping|chart|charts|charted|charting|monitor|monitors|monitored|monitoring|track|tracks|tracked|tracking|forecast|forecasts|forecasted|forecasting|host|hosts|hosted|hosting|accompany|accompanies|accompanied|accompanying|escort|escorts|escorted|escorting|mentor|mentors|mentored|mentoring|guide|guides|guided|guiding|lead|leads|led|leading|program|programs|programme|programmes|programmed|programming|code|codes|coded|coding|debug|debugs|debugged|debugging|update|updates|updated|updating|broadcast|broadcasts|broadcasted|broadcasting|publish|publishes|published|publishing|decide|decides|decided|deciding|plan|plans|planned|planning|agree|agrees|agreed|agreeing|disagree|disagrees|disagreed|disagreeing|prefer|prefers|preferred|preferring|cause|causes|caused|causing|trigger|triggers|triggered|triggering|spark|sparks|sparked|sparking|provoke|provokes|provoked|provoking|lease|leases|leased|leasing|charter|charters|chartered|chartering|sublet|sublets|subletting|mortgage|mortgages|mortgaged|mortgaging|pawn|pawns|pawned|pawning|result|results|resulted|resulting|culminate|culminates|culminated|culminating)$/
      .test(beat.word)
      && !leavingPlace && !abandoningThing
      // Bare chasing is the chaser's movement; only chasing
      // AWAY makes the chased thing the patient that leaves.
      && !(/^(?:chase|chases|chased|chasing)$/.test(beat.word)
        && !particleAfter)
      // Circling a place is the mover's movement; only
      // circling a marking object (answer/date/word)
      // makes that object the patient.
      && !(/^(?:circle|circles|circled|circling)$/.test(beat.word)
        && !/^(?:answer|word|name|date|box|page|paragraph|line|number|sentence|place|spot|route)$/
          .test(/^(?:the|a|an|this|that|her|his|their|my|your)$/
            .test(tokens[bi + 1]?.word ?? '')
            ? tokens[bi + 2]?.word ?? '' : tokens[bi + 1]?.word ?? '')
        && !tokens.slice(bi + 1, bi + 8).some(t => /^(?:map|page)$/.test(t.word)))
      || (particleAfter
        && /^(?:blow|blows|blew|blown|blowing|drift|drifts|drifted|drifting|sail|sails|sailed|sailing|roll|rolls|rolled|rolling|float|floats|floated|floating)$/
          .test(beat.word))
      // Crossing OUT a word marks the word; crossing a
      // river keeps the crosser as owner.
      || (/^(?:cross|crosses|crossed|crossing)$/.test(beat.word)
        && tokens[bi + 1]?.word === 'out')) {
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
        && tokens.slice(from + 1, m.idx).every((t, k) =>
          // A gesture aims through its preposition: "nodded
          // to the boatman", "pointed at the lighthouse",
          // "bowed before the teacher" — the person/thing
          // gestured to owns the beat, not the gesturer.
          (k === 0 && /^(?:nod|nods|nodded|nodding|bow|bows|bowed|bowing|point|points|pointed|pointing|shrug|shrugs|shrugged|shrugging|apologise|apologises|apologised|apologising|apologize|apologizes|apologized|apologizing|frown|frowns|frowned|frowning|grin|grins|grinned|grinning|glare|glares|glared|glaring|stare|stares|stared|staring|wink|winks|winked|winking|gasp|gasps|gasped|gasping|scowl|scowls|scowled|scowling|beams|beamed|beaming)$/
              .test(beat.word)
            && /^(?:to|at|before|toward|towards)$/.test(t.word))
          || (k === 0 && /^(?:operate|operates|operated|operating)$/.test(beat.word)
            && t.word === 'on')
          // Voting aims through its preposition: "voted for
          // Tara", "voted against the plan", "voted on the
          // fare" — the person/thing voted on owns the beat;
          // voting IN an election keeps the voter as owner.
          || (k === 0 && /^(?:vote|votes|voted|voting)$/.test(beat.word)
            && /^(?:for|against|on)$/.test(t.word))
          // Deciding/agreeing/planning aim through
          // their preposition: "decided on the
          // route", "agreed with the farmers",
          // "disagreed with the traders", "planned
          // for the journey" — the thing or person
          // on the other side owns the beat.
          // Result phrases aim through their
          // preposition: "resulted in hunger",
          // "led to hunger", "gave rise to
          // floods", "brought about change",
          // "ended in violence" — the effect
          // on the other side owns the beat.
          || (/^(?:result|results|resulted|resulting|culminate|culminates|culminated|culminating|end|ends|ended|ending)$/.test(beat.word)
            && t.word === 'in')
          || (/^(?:lead|leads|led|leading)$/.test(beat.word)
            && t.word === 'to')
          || (/^(?:give|gives|gave|given|giving)$/.test(beat.word)
            && /^(?:rise|to)$/.test(t.word))
          || (/^(?:bring|brings|brought|bringing)$/.test(beat.word)
            && t.word === 'about')
          || (k === 0 && /^(?:decide|decides|decided|deciding|plan|plans|planned|planning|agree|agrees|agreed|agreeing|disagree|disagrees|disagreed|disagreeing|prefer|prefers|preferred|preferring)$/.test(beat.word)
            && /^(?:on|with|for)$/.test(t.word))
          || !/^(?:beside|near|with|under|over|behind|below|above|beneath|past|toward|towards|against|along|around|between|among|upon|within|without|of|in|on|at|by|from|to|after|before|into|onto|through|across|and|but|then|than|as|when|while|until|once|it|them|him|her)$/
            .test(t.word));
      // Ditransitive transfer names recipient and thing in
      // either order: "gave the letter to the postman" (thing
      // first, "to" bounds it) and "gave the postman the
      // letter" (recipient first) — the thing changing hands
      // owns the beat in both, never the recipient (probe
      // 2026-12-24). A pronoun recipient ("handed her the
      // basket") is not a layer and must not bound the thing.
      const ditransitive =
        /^(?:give|gives|gave|given|giving|hand|hands|handed|handing|pass|passes|passed|passing|send|sends|sent|sending|offer|offers|offered|offering|lend|lends|lent|lending|deliver|delivers|delivered|delivering|bring|brings|brought|bringing|show|shows|showed|shown|showing|tell|tells|told|telling|promise|promises|promised|promising|pay|pays|paid|paying|repay|repays|repaid|repaying|charge|charges|charged|charging|donate|donates|donated|donating|forgive|forgives|forgave|forgiven|forgiving|prescribe|prescribes|prescribed|prescribing|inject|injects|injected|injecting)$/
          .test(beat.word);
      const plainFirst = !!after.length && (plainObject(after[0], bi)
        || (ditransitive && tokens.slice(bi + 1, after[0].idx)
          .every(t => /^(?:the|a|an|her|him|them|me|us)$/.test(t.word))));
      if (plainFirst) {
        const recipientFirst = ditransitive && !!after[1]
          && after[1].idx - after[0].idx <= 4
          && tokens.slice(after[0].idx + 1, after[1].idx)
            .every(t => /^(?:the|a|an)$/.test(t.word))
          && !beats.some(b => b.word === tokens[after[1].idx + 1]?.word);
        const startAt = recipientFirst ? 1 : 0;
        const patients = [after[startAt]];
        for (const m of after.slice(startAt + 1)) {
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
    // A boarding/queueing beat with no named mover before
    // it ("she got on the bus", "she queued at the
    // counter") must not hand the beat to the vehicle or
    // counter named after it; the softer fallback remains.
    if (!before.length
      && /^(?:get|gets|got|getting|step|steps|stepped|stepping|hop|hops|hopped|hopping|climb|climbs|climbed|climbing|queue|queues|queued|queueing|queuing)$/
        .test(beat.word)
      && mentions.some(m => m.idx > bi && m.idx - bi <= 5
        && /^(?:bus|train|ferry|boat|ship|tram|car|taxi|bicycle|bike|platform|stage|counter|gate|deck|jetty|dock)$/.test(m.cue)))
      return null;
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
// Existing user-owned/locked/hidden layers are not director material.
// Keep the complete original layer, including nested motion/typography
// data, even if its ID is also one the director would regenerate.
const bridgeProtectedLayer = (e: CanvasElement): boolean =>
  !!(e.locked || e.hidden || e.manualAdded || e.manualEdit || e.manualFields?.length);
function restoreBridgeProtectedLayers(elements: CanvasElement[], originals: ReadonlyMap<string, CanvasElement>): CanvasElement[] {
  if (!originals.size) return elements;
  const seen = new Set<string>();
  const restored = elements.flatMap(e => {
    const original = originals.get(e.id);
    if (!original) return [e];
    if (seen.has(e.id)) return [];
    seen.add(e.id);
    return [structuredClone(original)];
  });
  originals.forEach((e,id) => { if (!seen.has(id)) restored.push(structuredClone(e)); });
  return restored;
}
export function enhanceGeneratedScenes(scenes: Scene[], aspect: BridgeAspect = '16:9', options: BridgeOptions = {}): EngineBridgeResult {
  const song = !!options.song;
  const protectedByScene = scenes.map(scene => new Map(scene.elements
    .filter(bridgeProtectedLayer).map(e => [e.id, structuredClone(e)])));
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
    const protectedLayers = protectedByScene[i];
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
    const ownElements = scene.elements.filter(e => !protectedLayers.has(e.id) && !e.label.startsWith('Repo variety') && !e.label.startsWith('Director '));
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
      // Visible18: washed grey grounds slipped every guard above
      // (lighthouse 2/4/6 mauve-grey #4b5063/#4f5769, bakery dough
      // #3b3731 — saturation ~0.24, just over the 0.24 floor, topic
      // family itself grey so the floor could not restore hue).
      // Rest a low-saturation ground toward a designed colour in
      // its own hue family: blue-grey to slate-teal (coherent with
      // the night/sea neighbours, blue-dominant so never mauve),
      // warm grey to umber. Rendering only; felt/mood untouched,
      // warm close and sad slate (saturation above the cut) keep
      // theirs. Neighbour separation below still runs last.
      if (!warmClose && saturationOf(bgA) < 0.3) {
        const [gr, , gb] = [1, 3, 5].map(k => parseInt(bgA.slice(k, k + 2), 16));
        const rest = gb >= gr ? '#2F5D6B' : '#6B4A2E';
        bgA = mixHex(bgA, rest, 0.5);
        bgB = mixHex(bgB, rest, 0.42);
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
        relationText: secondaryHit?.cue ?? null,
        tertiaryText: tertiaryHit?.cue ?? null,
        subjectText: captionHit?.cue ?? null,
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
      // Absent/non-event line: directed silence. The model
      // already nulls its named SFX here; the headline whoosh
      // below must not re-enact the event that did not happen
      // ("the ferry failed to arrive" carried silk-whoosh).
      const directedSilent = !song && (suppressNewPulseEffects(scene.caption)||hasOnlyDeniedLocalNamedEffect(scene.caption));
      const sfxEvent = directedSilent ? null : modelLine
        ? modelPulseEffectFor(scene.caption,modelLine.sfx)
        : eventSfxFor(scene.caption);
      const sfxSpec = sfxEvent ? { soundFx: {
        enabled: true, preset: sfxEvent.preset, trigger: 'on-enter' as const,
        physicsCoupling: false, volume: 0.5, pitchShift: 0, brightness: 0.7,
        spatialPan: 'auto' as const, delayOffsetMs: 0,
        narrationCueSec: sfxEvent.wordIndex!==undefined
          ? (voiceWordTime(options.voice,sceneStarts[i],scene.duration,spokenWordTime(scene,sfxEvent.wordIndex),sfxEvent.word,
              pulseEffectOccurrence(scene.caption,sfxEvent.word,sfxEvent.wordIndex))??spokenWordTime(scene,sfxEvent.wordIndex))
          : (realWord(modelLine?.cueWord || sfxEvent.word) ?? wordTime(scene.caption, modelLine?.cueWord || sfxEvent.word, scene.duration)),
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
            .map(el => el.id.endsWith('-backdrop')
                ? { ...el, ...settingFadeFor(scene.caption, felt, 'backdrop') }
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
        let leftCast: ReturnType<typeof companionMotionFor> | null = null;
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
          // Each side moves as what IT is (owner: motion same
          // in every scene). Probe 2026-12-24 late: both sides
          // faded in at exactly 0.8s, looped by slot rotation
          // (scene+side)%3 at the subject's copied speed, and
          // left on the same exit for the same duration — a
          // whale and a bus, a candle and a lighthouse, a
          // mountain and a village all shared one cast. The
          // right side answers on a different channel than
          // the left, and grief/fear/still lines stay still.
          // Stillness is scoped to its owner (integration
          // 2026-12-24: "the still candle is smaller than the
          // lighthouse" popped the candle in, because only
          // scene-wide stillness was checked — the left side
          // is the subject, the right its relation, so each
          // side honours its own scope; a still subject does
          // not freeze the side beside it).
          const own = companionMotionFor({
            kind: specific?.kind ?? null, ownText: text,
            caption: specific ? scene.caption : drawn?.label ?? text,
            avoidEntrance: side === 'right' && leftCast ? [leftCast.animation] : [],
            avoidLoop: side === 'right' && leftCast ? [leftCast.loopAnimation] : [],
            avoidExit: side === 'right' && leftCast ? [leftCast.exitAnimation] : [],
            still: motion.stillness.scene
              || (side === 'left' ? motion.stillness.subject
                : motion.stillness.relation),
          });
          if (side === 'left') leftCast = own;
          const delay = realWord(text) ?? wordTime(scene.caption, text, scene.duration);
          const exitDuration = snapFrameTime(Math.max(0.24,
            motion.exit.subjectSec * own.exitFactor));
          return base ? { ...base, zIndex: 13, animation: own.animation, easing: own.easing,
            delay,
            animDuration: fitEntranceDuration(0.8 * own.entranceFactor, delay, scene.duration, exitDuration),
            loopAnimation: own.loopAnimation,
            loopSpeed: +(motion.subject.loopSpeed * own.loopFactor
              * (0.92 + (motionSeedOf(`${scene.caption}|${text}`, side === 'left' ? 83 : 89) % 17) / 100)).toFixed(3),
            exitAnimation: own.exitAnimation, exitDuration,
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
            color: emo.accent, fontSize: 16, opacity: 1,
            // Labelled bars grow upward on the left side's
            // spoken word, like the data graphic they are —
            // not a constant 0.2s fade in every comparison.
            animation: motion.stillness.scene ? 'fade' : 'slide-up',
            easing: 'ease-in-out',
            delay: (realWord(cmp.left) ?? wordTime(scene.caption, cmp.left, scene.duration)),
            animDuration: fitEntranceDuration(0.8,
              (realWord(cmp.left) ?? wordTime(scene.caption, cmp.left, scene.duration)),
              scene.duration, motion.exit.subjectSec), zIndex: 13, hidden: false,
            loopAnimation: motion.subject.loopAnimation, loopSpeed: motion.subject.loopSpeed,
            exitAnimation: motion.exit.subjectAnimation, exitDuration: motion.exit.subjectSec } as CanvasElement);
        }
      }
      const grammarSvg = modelLine && !song ? modelGrammarSvg(modelLine, emo.accent, world.soft) : null;
      const visible = ownElements.filter(e => !e.hidden && !e.locked);
      const untouched = [...protectedLayers.values()].map(e => structuredClone(e));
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
                  ...settingFadeFor(scene.caption, felt, 'backdrop'),
                  exitAnimation: 'none' as const,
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
                    : motion.stillness.scene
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
        ...(!subject && sfxEvent ? sfxSpec : !sfxEvent && !directedSilent ? { soundFx: {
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
          : rawGrade && luminance(rawGrade.color) < 0.05
            ? { ...rawGrade, opacity: Math.min(rawGrade.opacity, 0.28) } // visible27: fear grade at .42 over the subject made potter 3 / storm boat brown-on-black — deliberately dark, still readable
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
          patternKind: light === 'surface' ? world.pattern : 'wave-mesh', visualSeed: seed + i * 7, fontSize: 16, opacity: light === 'surface' ? world.patternOpacity * 0.28 : Math.min(world.patternOpacity, 0.028), // visible22: pattern specks quieter
          animation: 'fade', ...settingFadeFor(scene.caption, felt, 'effect'), zIndex: -11,
          // Effect moves only when the line's atmosphere earns
          // it (water/light/leaves/air); otherwise still — the
          // same float in every scene read as background motion.
          ...backgroundEffectMotionFor(scene.caption,
            captionHit?.kind ?? null, felt),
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
          const conceptScene = !!(brain.lines[i].concept || modelLine?.grammar === 'concept'); // visible21: concept art owns the stage — poster shelves crossed the Patience sprout stem
          const shelfCol = warmPale ? '#8A5A3B' : '#A8744A'; const loafCol = warmPale ? '#C98A4A' : '#D99A4E'; // visible27: Batch boards are warm wood, loaves golden — pale grey-cream forms read as stone, not a bakery shelf
          // visible33: Batch bell apex clear below hero baseline (rim/bulb unchanged); Patience wheat readable but quiet.
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">`
            + `<defs><radialGradient id="pa" cx=".5" cy=".38" r=".62"><stop offset="0" stop-color="${archCol}" stop-opacity="${warmPale ? '.78' : '.42'}"/><stop offset=".6" stop-color="${archCol}" stop-opacity="${warmPale ? '.55' : '.3'}"/><stop offset=".88" stop-color="${archCol}" stop-opacity=".08"/><stop offset="1" stop-color="${archCol}" stop-opacity="0"/></radialGradient>`
            + `<radialGradient id="pg" cx=".5" cy=".34" r=".85"><stop offset="0" stop-color="#33506B" stop-opacity=".5"/><stop offset=".55" stop-color="#22384E" stop-opacity=".28"/><stop offset="1" stop-color="#0B1420" stop-opacity="0"/></radialGradient></defs>`
            // Visible11: dark poster corners were plain near-black
            // outside the arch; designed night glow to the edges.
            + (luminance(bgA) <= 0.38 ? `<rect x="-24" y="-24" width="${W + 48}" height="${H + 48}" fill="url(#pg)"/><!-- visible23: dim poster stars gone -->` : `<defs><radialGradient id="pv" cx=".5" cy=".42" r=".85"><stop offset=".55" stop-color="#0B0F0C" stop-opacity="0"/><stop offset="1" stop-color="#0B0F0C" stop-opacity=".18"/></radialGradient></defs><rect x="-24" y="-24" width="${W + 48}" height="${H + 48}" fill="url(#pv)"/>`)
            + `<defs><radialGradient id="pl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${stageAccent}" stop-opacity=".2"/><stop offset=".6" stop-color="${stageAccent}" stop-opacity=".08"/><stop offset="1" stop-color="${stageAccent}" stop-opacity="0"/></radialGradient>`
            + `<radialGradient id="ps" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#05080C" stop-opacity=".15"/><stop offset="1" stop-color="#05080C" stop-opacity="0"/></radialGradient></defs>`
            + `<path d="M${archX} ${archB} V${archY + archW / 2} A${archW / 2} ${archW / 2} 0 0 1 ${archX + archW} ${archY + archW / 2} V${archB} Z" fill="url(#pa)"/>`
            // Visible16: the two inset arch outlines read as a wire
            // doorway with straight verticals ending mid-frame
            // (bakery 3/5 poster). Feathered interior instead: an
            // inner arch filled with radial stage light dissolving
            // at every edge, plus one blurred top arc band — no
            // wire contour, no verticals, type/concept lead.
            + `<defs><radialGradient id="pi" cx=".5" cy=".36" r=".6"><stop offset="0" stop-color="${archCol}" stop-opacity="${warmPale ? '.5' : '.3'}"/><stop offset=".6" stop-color="${archCol}" stop-opacity="${warmPale ? '.3' : '.16'}"/><stop offset="1" stop-color="${archCol}" stop-opacity="0"/></radialGradient>`
            + `<linearGradient id="pf" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${stageAccent}" stop-opacity="0"/><stop offset=".25" stop-color="${stageAccent}" stop-opacity=".8"/><stop offset=".75" stop-color="${stageAccent}" stop-opacity=".8"/><stop offset="1" stop-color="${stageAccent}" stop-opacity="0"/></linearGradient>` // visible18: ledge gradient in archCol (near-bg) was invisible on the dark poster; stage accent carries the shelf line
            + `<filter id="pb" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter></defs>`
            + `<path d="M${inX} ${archB} V${inY + inW / 2} A${inW / 2} ${inW / 2} 0 0 1 ${inX + inW} ${inY + inW / 2} V${archB} Z" fill="url(#pi)"/>`
            + `<path d="M${inX + 12} ${inY + inW / 2} A${inW / 2 - 12} ${inW / 2 - 12} 0 0 1 ${inX + inW - 12} ${inY + inW / 2}" fill="none" stroke="${archCol}" stroke-width="10" stroke-linecap="round" opacity=".13" filter="url(#pb)"/>`
            // Visible15: designed interior ledges inside the arch
            // (bakery 3 lower half was abstract hills under left
            // type) — shelf lines the eye rests on between type
            // and horizon, world colour, behind type/caption.
            // Visible16: ledge strokes fade out at both ends
            // (gradient) instead of ending as hard ruled lines.
            // Visible18: shelf silhouettes in archCol at .5 were
            // near-bg specks — the poster lower half stayed abstract
            // hills (bakery 3, both aspects, emptiest frame). Larger
            // rounded shelf forms in the stage accent rest ON the
            // ledges, with a third row of ground forms on the near
            // hill, so type -> shelves -> horizon reads designed.
            // visible24: Batch shelf unit overlapped the hero
            // baseline — arch verticals + pendant stem crossed the
            // letters (both aspects). Unit drops below the baseline:
            // verticals start under it, pendant hangs clear, boards/
            // loaves/third shelf shift down with it (below), caption
            // reserve still clear. Hero type size untouched.
            + (conceptScene ? '' : `<path d="M${W * .3} ${H * (H > W ? .66 : .7)} V${H * (H > W ? .53 : .61)} A${W * (H > W ? .17 : .2)} ${H > W ? W * .17 : H * .13} 0 0 1 ${W * .44} ${H * (H > W ? .475 : .555)} M${W * .56} ${H * (H > W ? .475 : .555)} A${W * (H > W ? .17 : .2)} ${H > W ? W * .17 : H * .13} 0 0 1 ${W * .7} ${H * (H > W ? .53 : .61)} V${H * (H > W ? .66 : .7)}" fill="none" stroke="${stageAccent}" stroke-width="3" opacity=".045"/><path d="M${W * .5} ${H * (H > W ? .42 : .462)} v${H * (H > W ? .037 : .016)}" stroke="#8A6A42" stroke-width="3.5" stroke-linecap="round"/><circle cx="${W * .5}" cy="${H * (H > W ? .428 : .47)}" r="4.5" fill="#8A6A42"/>${H > W
              ? `<rect x="${W * .488}" y="${H * .448}" width="${W * .024}" height="${H * .012}" rx="2" fill="#8A5A34"/><path d="M${W * .5} ${H * .452} Q${W * .472} ${H * .458} ${W * .466} ${H * .47} Q${W * .462} ${H * .48} ${W * .452} ${H * .486} Q${W * .5} ${H * .494} ${W * .548} ${H * .486} Q${W * .538} ${H * .48} ${W * .534} ${H * .47} Q${W * .528} ${H * .458} ${W * .5} ${H * .452}Z" fill="#C98A4A"/><path d="M${W * .478} ${H * .462} Q${W * .472} ${H * .474} ${W * .466} ${H * .484}" stroke="#F2D8A7" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".6"/><ellipse cx="${W * .5}" cy="${H * .488}" rx="${W * .045}" ry="${H * .0075}" fill="#5E3B22"/><circle cx="${W * .5}" cy="${H * .494}" r="${W * .011}" fill="#FFE9A8"/>`
              : `<rect x="${W * .49}" y="${H * .468}" width="${W * .02}" height="${H * .014}" rx="2" fill="#8A5A34"/><path d="M${W * .5} ${H * .472} Q${W * .478} ${H * .48} ${W * .474} ${H * .5} Q${W * .47} ${H * .516} ${W * .462} ${H * .524} Q${W * .5} ${H * .534} ${W * .538} ${H * .524} Q${W * .53} ${H * .516} ${W * .526} ${H * .5} Q${W * .522} ${H * .48} ${W * .5} ${H * .472}Z" fill="#C98A4A"/><path d="M${W * .484} ${H * .486} Q${W * .48} ${H * .504} ${W * .476} ${H * .52}" stroke="#F2D8A7" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".6"/><ellipse cx="${W * .5}" cy="${H * .526}" rx="${W * .036}" ry="${H * .009}" fill="#5E3B22"/><circle cx="${W * .5}" cy="${H * .536}" r="${W * .009}" fill="#FFE9A8"/>`} // visible34: Batch bell profile restored — narrow concave bell with collar, no mushroom cap, apex clear of hero baseline, bulb clear of centre jar<ellipse cx="${W * .5}" cy="${H * (H > W ? .518 : .59)}" rx="${W * .19}" ry="${H * .036}" fill="url(#pl)"/>`) // visible31: bell shade with depth/rim/highlight, bulb clear of jar lid, cord clear of hero baseline; visible30: pendant shade proportioned as lamp; visible29: pendant reads as a lamp — cord, bell shade, rim, bulb, glow (was floating trapezoid)
            + `<ellipse cx="${W * .5}" cy="${H * .54}" rx="${W * .4}" ry="${H * .18}" fill="url(#pl)"/>`
            // visible32 iter2: concept middle-left was quiet — faint
            // wheat stalks standing on the far dune, world accent,
            // behind the concept subject and clear of the type.
            + (conceptScene ? `<g stroke="${stageAccent}" stroke-width="3.8" fill="none" stroke-linecap="round" opacity=".55">${[.13, .175, .22].map((fx, i) => { const bx = W * fx, by = H * (H > W ? .665 : .655), th = H * (H > W ? .11 : .13) * (1 - i * .14); return `<path d="M${bx} ${by} Q${bx + W * .008} ${by - th * .55} ${bx + W * .004} ${by - th}"/><path d="M${bx + W * .004} ${by - th * .82} l${-W * .016} ${-H * .022}M${bx + W * .004} ${by - th * .82} l${W * .016} ${-H * .022}M${bx + W * .003} ${by - th * .66} l${-W * .015} ${-H * .02}M${bx + W * .003} ${by - th * .66} l${W * .015} ${-H * .02}M${bx + W * .004} ${by - th} v${-H * .026}"/>`; }).join('')}</g>` : '')
            + (conceptScene ? `<path d="M-24 ${H + 24} V${H * 0.55} Q${W * 0.28} ${H * 0.532} ${W * 0.54} ${H * 0.548} Q${W * 0.79} ${H * 0.532} ${W + 24} ${H * 0.55} V${H + 24} Z" fill="${hillFar}" opacity=".46"/><path d="M-24 ${H + 24} V${H * 0.655} Q${W * 0.3} ${H * 0.638} ${W * 0.56} ${H * 0.652} Q${W * 0.8} ${H * 0.638} ${W + 24} ${H * 0.655} V${H + 24} Z" fill="${hillMid}" opacity=".52"/><path d="M-24 ${H + 24} V${H * 0.76} Q${W * 0.32} ${H * 0.742} ${W * 0.58} ${H * 0.758} Q${W * 0.82} ${H * 0.742} ${W + 24} ${H * 0.76} V${H + 24} Z" fill="${hillNear}" opacity=".58"/><path d="M-24 ${H + 24} V${H * 0.72} Q${W * 0.26} ${H * 0.675} ${W * 0.54} ${H * 0.715} Q${W * 0.8} ${H * 0.75} ${W + 24} ${H * 0.725} V${H + 24} Z" fill="${hillMid}" opacity=".32"/><path d="M-24 ${H + 24} V${H * 0.815} Q${W * 0.3} ${H * 0.775} ${W * 0.58} ${H * 0.81} Q${W * 0.82} ${H * 0.84} ${W + 24} ${H * 0.815} V${H + 24} Z" fill="${hillNear}" opacity=".36"/>` : `<path d="M-24 ${H + 24} V${H * 0.545} H${W + 24} V${H + 24} Z" fill="${hillFar}" opacity=".42"/><path d="M-24 ${H + 24} V${H * 0.66} H${W + 24} V${H + 24} Z" fill="${hillMid}" opacity=".48"/><path d="M-24 ${H + 24} V${H * 0.775} H${W + 24} V${H + 24} Z" fill="${hillNear}" opacity=".54"/><path d="M-24 ${H * 0.545} H${W + 24}" stroke="${stageAccent}" stroke-width="3" opacity=".12"/>`) // visible30: shelf poster wall/floor straight bands, no wavy hill behind shelves; concept keeps dunes
            + (conceptScene ? '' : `<g fill="#05080C" opacity=".06"><ellipse cx="${W * .5}" cy="${H * (H > W ? .557 : .652)}" rx="${W * .24}" ry="${H * .012}"/><ellipse cx="${W * .5}" cy="${H * (H > W ? .607 : .717)}" rx="${W * .2}" ry="${H * .011}"/></g><g fill="${shelfCol}" opacity=".88"><rect x="${inX + 34}" y="${H * (H > W ? .54 : .635) - 1}" width="${inW - 68}" height="7" rx="3"/><rect x="${inX + 50}" y="${H * (H > W ? .59 : .70) - 1}" width="${inW - 100}" height="7" rx="3"/><path d="M${inX + 52} ${H * (H > W ? .547 : .602)} l10 ${H * .02} h-10Z"/><path d="M${inX + inW - 62} ${H * (H > W ? .547 : .602)} l-10 ${H * .02} h10Z"/><path d="M${inX + 68} ${H * (H > W ? .597 : .657)} l10 ${H * .018} h-10Z"/><path d="M${inX + inW - 78} ${H * (H > W ? .597 : .657)} l-10 ${H * .018} h10Z"/></g>`) // visible22: Batch boards+brackets+shadow) // visible21: solid shorter boards, wide shelves lowered clear of hero baseline
            + (conceptScene ? '' : `<g stroke="${stageAccent}" stroke-width="4" stroke-linecap="round" opacity=".0"><path d="M${inX + 22} ${H * (H > W ? .485 : .52)} H${inX + inW - 22}"/><path d="M${inX + 38} ${H * (H > W ? .535 : .575)} H${inX + inW - 38}"/></g>` // visible20: ledges drawn AFTER hills — before, hill fill buried the shelf lines and loaves floated on abstract hills
            + `<g transform="translate(0 ${H * (H > W ? .055 : .06)})" fill="${loafCol}" opacity=".92">${H > W ? `<path d="M${W*0.307} ${H*0.485} Q${W*0.307} ${H*0.455} ${W*0.370} ${H*0.455} Q${W*0.432} ${H*0.455} ${W*0.432} ${H*0.485} Z"/><path d="M${W*0.468} ${H*0.485} V${H*0.463} Q${W*0.468} ${H*0.457} ${W*0.486} ${H*0.454} H${W*0.514} Q${W*0.532} ${H*0.457} ${W*0.532} ${H*0.463} V${H*0.485} Z"/><rect x="${W*0.482}" y="${H*0.448}" width="${W*0.036}" height="${H*0.007}" rx="2"/><path d="M${W*0.573} ${H*0.485} Q${W*0.573} ${H*0.455} ${W*0.630} ${H*0.455} Q${W*0.688} ${H*0.455} ${W*0.688} ${H*0.485} Z"/><path d="M${W*0.378} ${H*0.535} Q${W*0.378} ${H*0.511} ${W*0.430} ${H*0.511} Q${W*0.482} ${H*0.511} ${W*0.482} ${H*0.535} Z"/><path d="M${W*0.545} ${H*0.535} V${H*0.518} Q${W*0.545} ${H*0.511} ${W*0.562} ${H*0.510} H${W*0.588} Q${W*0.605} ${H*0.511} ${W*0.605} ${H*0.518} V${H*0.535} Z"/>` : `<path d="M${W*0.307} ${H*0.575} Q${W*0.307} ${H*0.512} ${W*0.370} ${H*0.512} Q${W*0.432} ${H*0.512} ${W*0.432} ${H*0.575} Z"/><path d="M${W*0.468} ${H*0.575} V${H*0.545} Q${W*0.468} ${H*0.518} ${W*0.486} ${H*0.515} H${W*0.514} Q${W*0.532} ${H*0.518} ${W*0.532} ${H*0.545} V${H*0.575} Z"/><rect x="${W*0.482}" y="${H*0.524}" width="${W*0.036}" height="${H*0.016}" rx="2"/><path d="M${W*0.573} ${H*0.575} Q${W*0.573} ${H*0.512} ${W*0.630} ${H*0.512} Q${W*0.688} ${H*0.512} ${W*0.688} ${H*0.575} Z"/><path d="M${W*0.378} ${H*0.640} Q${W*0.378} ${H*0.592} ${W*0.430} ${H*0.652} Q${W*0.482} ${H*0.592} ${W*0.482} ${H*0.640} Z"/><path d="M${W*0.545} ${H*0.640} V${H*0.616} Q${W*0.545} ${H*0.592} ${W*0.562} ${H*0.590} H${W*0.588} Q${W*0.605} ${H*0.592} ${W*0.605} ${H*0.616} V${H*0.640} Z"/>`}</g>`
            + `<g transform="translate(0 ${H * (H > W ? .055 : .06)})" stroke="#5A4632" stroke-width="2.4" stroke-linecap="round" opacity=".55">${H > W ? `<path d="M${W*0.352} ${H*0.466} l${W*0.02} ${H*0.009}M${W*0.378} ${H*0.465} l${W*0.02} ${H*0.009}"/><path d="M${W*0.612} ${H*0.466} l${W*0.02} ${H*0.009}M${W*0.638} ${H*0.465} l${W*0.02} ${H*0.009}"/><path d="M${W*0.416} ${H*0.521} l${W*0.018} ${H*0.007}"/>` : `<path d="M${W*0.352} ${H*0.532} l${W*0.02} ${H*0.013}M${W*0.378} ${H*0.529} l${W*0.02} ${H*0.013}"/><path d="M${W*0.612} ${H*0.532} l${W*0.02} ${H*0.013}M${W*0.638} ${H*0.529} l${W*0.02} ${H*0.013}"/><path d="M${W*0.416} ${H*0.598} l${W*0.018} ${H*0.010}"/>`}</g>` // visible19: wide low loaves + lidded jar with slash marks replace tall rounded tombstone silhouettes; same ledges, smaller height
            ) + `<g fill="#05080C" opacity=".05"><ellipse cx="${W * .3}" cy="${H * .705}" rx="${W * .055}" ry="${H * .011}"/><ellipse cx="${W * .5}" cy="${H * .725}" rx="${W * .065}" ry="${H * .013}"/><ellipse cx="${W * .7}" cy="${H * .705}" rx="${W * .055}" ry="${H * .011}"/></g>`
            // visible23: Batch lower third was spare under the
            // shelves / Patience lower frame quiet — designed
            // ground row (crates with loaves) or offset concept
            // dunes, behind type, caption reserve clear below.
            + (conceptScene
              ? `<ellipse cx="${W * (H > W ? .5 : .68)}" cy="${H * .56}" rx="${W * .34}" ry="${H * .17}" fill="url(#pl)"/><path d="M-24 ${H * .62} Q${W * .3} ${H * .53} ${W * .58} ${H * .6} Q${W * .82} ${H * .66} ${W + 24} ${H * .61} L${W + 24} ${H * .68} Q${W * .8} ${H * .73} ${W * .56} ${H * .67} Q${W * .3} ${H * .6} -24 ${H * .69} Z" fill="${hillMid}" opacity=".2"/>` // visible25: Patience quiet band between hero and sprout — designed mid horizon + light pool behind the sprout, type/caption clear
              + `<path d="M-24 ${H + 24} V${H * .7} Q${W * .3} ${H * .655} ${W * .58} ${H * .695} Q${W * .82} ${H * .73} ${W + 24} ${H * .7} V${H + 24} Z" fill="${hillMid}" opacity=".52"/><path d="M-24 ${H + 24} V${H * .79} Q${W * .26} ${H * .74} ${W * .54} ${H * .785} Q${W * .8} ${H * .825} ${W + 24} ${H * .79} V${H + 24} Z" fill="${hillNear}" opacity=".6"/><path d="M-24 ${H * .7} Q${W * .3} ${H * .655} ${W * .58} ${H * .695} Q${W * .82} ${H * .73} ${W + 24} ${H * .7} L${W + 24} ${H * .725} Q${W * .82} ${H * .755} ${W * .58} ${H * .72} Q${W * .3} ${H * .685} -24 ${H * .725} Z" fill="${stageAccent}" opacity=".1"/>`
               : `<g transform="translate(0 ${H * (H > W ? .035 : .045)})"><ellipse cx="${W * .5}" cy="${H * (H > W ? .725 : .765)}" rx="${W * .24}" ry="${H * .012}" fill="#05080C" opacity=".11"/><g fill="${loafCol}" opacity=".92"><path d="M${W * .297} ${H * (H > W ? .675 : .715)} q${W * .006} ${-H * .03} ${W * .05} ${-H * .03} q${W * .044} 0 ${W * .05} ${H * .03}Z"/><path d="M${W * .45} ${H * (H > W ? .675 : .715)} q${W * .006} ${-H * .03} ${W * .05} ${-H * .03} q${W * .044} 0 ${W * .05} ${H * .03}Z"/><path d="M${W * .603} ${H * (H > W ? .675 : .715)} q${W * .006} ${-H * .03} ${W * .05} ${-H * .03} q${W * .044} 0 ${W * .05} ${H * .03}Z"/></g><rect x="${W * .285}" y="${H * (H > W ? .675 : .715)}" width="${W * .43}" height="7" rx="3" fill="${shelfCol}" opacity=".88"/><path d="M${W * .33} ${H * (H > W ? .685 : .725)} l10 ${H * .02} h-10Z M${W * .67} ${H * (H > W ? .685 : .725)} l-10 ${H * .02} h10Z" fill="${shelfCol}" opacity=".7"/></g>`)
            // visible22: poster ground dots gone
            + `<ellipse cx="${W * .5}" cy="${H * .815}" rx="${W * .34}" ry="${H * .045}" fill="url(#ps)"/></svg>`;
          return { id: `${scene.id}-director-backdrop`, type: 'image', label: 'Director backdrop: poster',
            x: 0, y: 0, width: 100, height: 100, color: world.accent, fontSize: 16, opacity: 1,
            animation: 'fade', ...settingFadeFor(scene.caption, felt, 'backdrop'), exitAnimation: 'none', zIndex: 9,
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
          animation: 'fade', ...(() => { const g = settingFadeFor(scene.caption, felt, 'grade'); return { delay: g.delay, animDuration: fitEntranceDuration(g.animDuration, g.delay, scene.duration, motion.exit.subjectSec) }; })(), zIndex: 12, hidden: false,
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
          fontSize: 16, opacity: 0.42, animation: 'fade', delay: 0, animDuration: settingFadeFor(scene.caption, felt, 'grade').animDuration,
          zIndex: 13, hidden: false, exitAnimation: 'none',
        } as CanvasElement] : []),
        ...(motion.particles ? [particleElement(scene.id, motion.particles,
          // Atmosphere does not establish at the same instant
          // in every scene either (probe: delay 0.2 always).
          +(0.08 + (motionSeedOf(scene.caption, 79) % 1000) / 1000 * 0.27).toFixed(3),
          motion.relation.exitDuration, motion.relation.exitAnimation)] : []),
        ...(!song && !cmp && !modelGrammarScene && motion.graphic ? [graphicElement(scene.id, motion.graphic,
          aspect === '9:16' ? { x: 46, y: 52, width: 50, height: 32 } : { x: 50, y: 40, width: 46, height: 44 },
          (realWord(motion.graphic.cue) ?? wordTime(scene.caption, motion.graphic.cue, scene.duration)), emo.accent, world.soft, motion.relation.exitDuration, motion.relation.exitAnimation, emotion, motion.stillness.scene)] : []),
        // Payoff/reaction: people in the foreground reacting to the
        // subject — a cheering headline over object-only art was a
        // visible gap. Existing people art, no new rule system.
        ...(!song && !cmp && reactionLine && captionHit && captionHit.kind !== 'people' ? (() => {
          const people = reactingPeopleMotionFor({
            caption: scene.caption,
            avoidEntrance: [motion.subject.animation],
            avoidLoop: [motion.subject.loopAnimation],
            avoidExit: [motion.exit.subjectAnimation] });
          // A named reaction nobody asserted ("no one cheered")
          // brings no crowd; an asserted one arrives on its own
          // spoken word, not a hard-coded "cheered" (probe:
          // laughed/wept/gasped people landed at 0.15s, present
          // before their reaction was spoken).
          if (people.deniedOnly) return [];
          const cue = people.cueWord ?? 'cheered';
          const at = realWord(cue)
            ?? wordTime(scene.caption, cue, scene.duration);
          return [{
          ...subjectArtElement('people', 'People reacting', `${scene.id}-director-people`,
            world.accent, world.soft,
            // Foreground people zone (visible5): lower-left ground
            // of their own, subject shifted up/right (payoff stage),
            // feet above the caption reserve, clear of the type.
            // visible29: on counter scenes people stand IN FRONT of
            // the paneled counter front (torsos overlap it), clear of
            // the subject — not cut at the hip behind the counter edge.
            ['food', 'oven', 'cafe'].includes(captionHit.kind)
              ? (aspect === '9:16' ? { x: 3, y: 68, width: 44, height: 16 }
                : { x: 2.5, y: 54, width: 27, height: 29 })
              : aspect === '9:16' ? { x: 3, y: 65, width: 46, height: 16.5 }
              : { x: 2.5, y: 51, width: 28, height: 30 },
            null, { variant: seed + i, light }),
          zIndex: 15,
          // Reacting people move as the reaction the line names
          // (cheer pops, laughter bounces, grief fades/sways,
          // a gathering crowd arrives), at their own speed and
          // leaving on their own channel — never the subject's
          // loop speed/exit copied (probe 2026-12-24 late:
          // pop/bob/subject-speed/subject-exit every scene).
          animation: people.animation, easing: people.easing,
          loopAnimation: people.loopAnimation, loopSpeed: people.loopSpeed,
          delay: at,
          animDuration: fitEntranceDuration(people.entranceDuration, at, scene.duration, motion.relation.exitDuration),
          exitAnimation: people.exitAnimation, exitDuration: motion.relation.exitDuration,
          } as CanvasElement]; })() : []),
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
          ? (() => {
            // Each extra also avoids the extras cast before it
            // (probe 2026-12-25: extra-1/extra-2 both sway in
            // lockstep — avoid lists named only the composed
            // three), and salts its seed clock by neighbour
            // index so same-nature extras are not one clock.
            const extraCasts: ReturnType<typeof companionMotionFor>[] = [];
            return extraHits.map((hit, k) => {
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
                caption: scene.caption, ownText: hit.cue, salt: k,
                avoidEntrance: [motion.subject.animation,
                  motion.relation.animation, motion.tertiary.animation,
                  ...extraCasts.map(c => c.animation)],
                avoidLoop: [motion.subject.loopAnimation,
                  motion.relation.loopAnimation, motion.tertiary.loopAnimation,
                  ...extraCasts.map(c => c.loopAnimation)],
                avoidExit: [motion.subject.exitAnimation,
                  motion.relation.exitAnimation, motion.tertiary.exitAnimation,
                  ...extraCasts.map(c => c.exitAnimation)],
                still: motion.stillness.scene });
              extraCasts.push(own);
              return { ...subjectArtElement(hit.kind, hit.label, `${scene.id}-director-extra-${k + 1}`,
                world.accent, world.soft, zone,
                null, { treatment: world.treatment, variant: occurrence + seed + 5 + k * 3, light, cue: hit.cue }),
                zIndex: 13 - k, opacity: 0.9,
                animation: own.animation,
                easing: own.easing,
                loopAnimation: own.loopAnimation,
                // Own nature tempo, not the tertiary layer's
                // borrowed speed/durations (probe: every extra
                // object breathed and arrived at another
                // layer's pace whatever it was).
                loopSpeed: +(motion.tertiary.loopSpeed * own.loopFactor).toFixed(3),
                motionTracks: beatTracks(undefined, ...beatArgs(extraBeatLayers[k], delay, 0.9, 0.45)),
                exitAnimation: own.exitAnimation,
                // Base windows: the extra hears its own clause
                // (own factor), never the relation clause's
                // calm or storm shading the relation window.
                exitDuration: +(motion.relation.exitBaseDuration * own.exitFactor).toFixed(3),
                animDuration: fitEntranceDuration(motion.relation.entranceBaseDuration * own.entranceFactor, delay, scene.duration, motion.relation.exitBaseDuration * own.exitFactor),
                delay };
            });
          })()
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

    // Restore retained IDs before any downstream timing or repair pass.
    next.elements = restoreBridgeProtectedLayers(next.elements, protectedLayers);
    // Layer timing: stagger only the untimed, pull back the late.
    const movable = next.elements.filter(e => !protectedLayers.has(e.id) && !e.hidden && !e.locked && !e.label.startsWith('Repo variety'));
    const untimed = movable.length > 1 && movable.every(e => !(e.delay > 0));
    next.elements = next.elements.map(element => {
      if (protectedLayers.has(element.id) || bridgeProtectedLayer(element) || element.label.startsWith('Repo variety')) return element;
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
    const narrationInput: Scene = protectedLayers.size ? { ...next,
      elements: next.elements.map(e => protectedLayers.has(e.id) ? { ...e, locked: true } : e) } : next;
    const narrated = song ? narrationInput
      : applyNarrationMotion(narrationInput,
          options.modelPlan?.lines.find(l => l.i === i)?.emotion ?? wholeMeanings[i].emotion,
          options.voice, sceneStarts[i]);
    if (narrated !== next) {
      Object.assign(next, narrated, {elements: restoreBridgeProtectedLayers(narrated.elements, protectedLayers)});
      changed = true;
    }
    if (changed) enhanced += 1;
    return next;
  });
  // Self-check/repair against captions (PulseCut brain, engines are
  // hands): eyebrow clear of hero, hero few words, no transition
  // repeated three times running, every scene has a visual or
  // honest typography. Repair in place; captions/sync untouched.
  bridged.forEach((sc, i) => {
    const protectedLayers = protectedByScene[i];
    const generatedEditable = (e:CanvasElement) => !protectedLayers.has(e.id) && !bridgeProtectedLayer(e);
    const eye = sc.elements.find(e => e.label === 'Director eyebrow' && generatedEditable(e));
    const head = sc.elements.find(e => e.label === 'Director headline' && generatedEditable(e));
    // Pure updates: even a reused engine layer must never mutate caller data.
    sc.elements = sc.elements.map(e => {
      if (e !== eye && e !== head) return e;
      const width = Math.min(e.width, 82);
      const next = {...e, width, x: Math.max(9, Math.min(e.x, 91 - width))};
      if (e === eye) {
        if (head && e.y + e.height >= head.y) next.y = Math.max(4, head.y - e.height - 2.5);
        next.fontSize = eyebrowFontFor(e.text ?? '', width, aspect);
      }
      if (e === head && (e.text ?? '').split(/\s+/).length > 3)
        next.text = (e.text ?? '').split(/\s+/).slice(0, 3).join(' ');
      return next;
    });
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
  const reconciled = bridged.map((sc, i) => {
    const result = reconcileExitWithTransition(sc,
      i + 1 >= bridged.length || song ? 'cut' : bridged[i + 1].transition);
    return protectedByScene[i].size ? {...result,
      elements: restoreBridgeProtectedLayers(result.elements, protectedByScene[i])} : result;
  });
  return { scenes: reconciled, quality: qualityGateSummary(reconciled), enhanced, worldName: world.name, bgmPlan, modelUsed: options.modelPlan?.model ?? null };
}
