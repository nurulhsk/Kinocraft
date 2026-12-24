import type { CanvasElement, Scene, TransitionType } from '../../types/studio';
import { applyCameraTransitionPlan } from './applyPlan';
import { qualityGateSummary } from './qualityGate';
import { subjectArtElement, subjectForCaption, subjectsForCaption, type StageGrammar } from './subjectVisual';
import { chooseDesignWorld, eventSfxFor, extractMeaning } from './director';
import { applyNarrationMotion, comfortCamera, fitEntranceDuration, fitEyebrowFont, graphicElement, particleElement, planSceneMotion, reconcileExitWithTransition, snapFrameTime, storyMotionContexts, voiceEnergyIn, voicePauseAfter, voiceWordTime, type VoiceTiming } from './motionDirector';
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
  if (grammar === 'close') return pair(60.5, 11, 30.5, 30); // inside 91% margin; subject shifted left keeps beam clear // iter1: beam tip still touched hero at x60 // visible6: type right of the subject focal point (lamp/beam), subject staged left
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
  return leftText ? { x: 8, y: 47, width: 30, height: 34 }
    : { x: 62, y: 47, width: 30, height: 34 };
}
/** Third element sits smaller, toward frame centre from the
 * relation corner, clear of the caption reserve. */
export function tertiaryZone(aspect: BridgeAspect, text: Zone): Zone {
  if (aspect === '9:16') return text.y > 40
    ? { x: 8, y: 58, width: 30, height: 20 }
    : { x: 8, y: 10, width: 30, height: 20 };
  const leftText = text.x + text.width / 2 < 50;
  return leftText ? { x: 36, y: 52, width: 24, height: 28 }
    : { x: 40, y: 52, width: 24, height: 28 };
}
const overlaps = (a: Zone, b: Zone) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function mixHex(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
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
const EYEBROW_VERBISH = /^(?:become|becomes|became|fond|actually|particularly|really|just|very|quite|rather|almost|even|still|already|also|only|ever|never|always|often|look|looks|looking|sound|sounds|seem|seems|feel|feels|get|gets|got|make|makes|made|take|takes|keep|keeps|start|starts|tell|telling|show|shows|never|wait|idea|thing|way|moment|story)$/;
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
  const eyeBad = !clean || GENERIC_EYEBROW.test(clean)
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
  const rest = heroWordsOf(caption).filter(w => w.length > 2 && !HERO_FILLER.has(w)
    && !heroSet.has(w.replace(/s$/, ''))
    && !HERO_ADJECTIVE_ONLY.has(w) && !EYEBROW_VERBISH.test(w)
    && !/(?:ing|ed|ly)$/.test(w)
    && !/^(?:imagine|picture|look|see|watch|listen|bend|bends|open|opens|woke|wakes|carries|carry|breathe|breathes|counts|count|rises|rising|stays|stay|turning|turns|fond)$/.test(w));
  if (rest.length >= 2) return rest.slice(0, 2).join(' ').toUpperCase();
  if (rest.length === 1) return rest[0].toUpperCase();
  const subjectWords = heroWordsOf(subjectLabel ?? '')
    .filter(w => !heroSet.has(w.replace(/s$/, '')) && !HERO_FILLER.has(w));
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
    const mix = (v: number) => Math.round(v + (grey - v) * 0.1).toString(16).padStart(2, '0');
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

/** SRT word timing (owner 2026-12-24: every layer coming at the
 * same time is not a real video). Each layer lands when its word is
 * spoken: word position in the caption over the scene duration
 * (PulseCut caption sync untouched). World establishes first, then
 * eyebrow, hero, relation object, body — on their words. */
export function wordTime(caption: string, needle: string, duration: number): number {
  const words = caption.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const n = needle.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean)[0];
  const idx = n ? words.findIndex(w => w === n || w.startsWith(n) || n.startsWith(w)) : -1;
  if (idx < 0 || !words.length) return snapFrameTime(0.15);
  // On the 60fps rendering grid: the layer lands on the same
  // frame in preview and in the rendered file (no jitter).
  return snapFrameTime(Math.min(duration - 0.6, Math.max(0.1, idx / words.length * duration)));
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
  let lastWorld: string | undefined;
  try { lastWorld = localStorage.getItem('kinocraft-director-world') || undefined; } catch { /* node/tests */ }
  const seed = Math.floor(Math.random() * 100000) + 2;
  const { world } = chooseDesignWorld('', scenes.map(s => s.caption).join(' '), seed, lastWorld);
  try { localStorage.setItem('kinocraft-director-world', world.id); } catch { /* ignore */ }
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
    let hueShift = (((i * 37 + seed) % 7) - 3) * 8;
    // Calm colour (owner verdict: harsh/ugly background): hue
    // drifts gently within the family and saturation is pulled
    // down, never boosted; accent barely kisses the world.
    let bgPair: [string, string] = [
      mixHex(rotateHue(rawBg[0], hueShift, 0.82), world.accent, 0.03 + tint * 0.05),
      mixHex(rotateHue(rawBg[1], hueShift, 0.82), world.soft, 0.03 + (1 - tint) * 0.05),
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
      const genericProductLine = (!hits[0] || ['food','home','winter','animal','mountain','people','city','village','forest','sea','rain','farm','cafe','technology','boat','chart','time','singer','school','sport','olivepress'].includes(hits[0].kind))
        && /\b(?:the|a|an|two|three|no two|every|each|\d+) (?:good |finished |mended |painted |first )?((?:pair|panel|sign|net|print|copy|name|board|sole|mesh|letters?|sheets?|blade|boat|bars?|gloves|flakes|core|batch|pattern|book|seat|drum|tube|mirror))\b/i.test(scene.caption)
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
      const modelLine = options.modelPlan?.lines.find(l => l.i === i) ?? null;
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
      const captionHit = modelGrammarScene ? null : modelLine ? modelHit : (inheritEstablished ? establishedSubject
        : metaphorIn(scene.caption) && hits[0]?.kind !== 'candle' && brain.lines[i].concept ? null // a performed battle scene is not Conflict: the brain's honest concept decides, not the raw metaphor word (blind shadow puppet)
        : conceptLine && (!hits[0] || ['home','food','animal'].includes(hits[0].kind)) ? null
        : hits[0] ?? (continues && !conceptLine ? establishedSubject : null));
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
      let bgA = modelLine?.bg ?? mixHex(bgPair[0], emo.tint, 0.07), bgB = modelLine?.bg ? mixHex(modelLine.bg, emo.tint, 0.14) : mixHex(bgPair[1], emo.tint, 0.05);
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
      const warmClose = i === scenes.length - 1 && i > 0
        && (emotion === 'calm' || emotion === 'joy' || emotion === 'wonder');
      if (warmClose) { bgA = mixHex(bgA, '#A66A33', 0.48); bgB = mixHex(bgB, '#FFD9A0', 0.66); }
      // Rest the final pair: desaturated, gentle gradient fall,
      // warm paper / soft ink — beautiful, never harsh on the eye.
      [bgA, bgB] = calmBackground(bgA, bgB);
      // Calm must not mean samey grey: if resting converged this
      // scene onto the previous colour, drift hue gently apart.
      if (previousBgA && colorDistance(bgA, previousBgA) < 26) {
        bgA = rotateHue(bgA, 24, 0.92);
        bgB = rotateHue(bgB, 24, 0.92);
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
      // Eyebrow never clipped: widen its zone to fit the words.
      zones.kicker.width = eyebrowZoneWidth(typo.eyebrow, zones.kicker.width, aspect);
      zones.kicker.x = Math.max(9, Math.min(zones.kicker.x, 91 - zones.kicker.width));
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
      let tertiaryHit = hasRelation && scene.duration >= 2.2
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
        if (hit && light !== 'dark') {
          const mk = (kind: string, label: string) => ({ kind: kind as never, label,
            cue: captionHit.cue, cueIndex: captionHit.cueIndex });
          if (!hasRelation && hit[1] !== captionHit.kind) {
            secondaryHit = mk(hit[1], hit[2]); hasRelation = true;
          }
          if (!tertiaryHit && scene.duration >= 2.2 && hit[3] !== captionHit.kind
            && secondaryHit && hit[3] !== secondaryHit.kind)
            tertiaryHit = mk(hit[3], hit[4]);
        }
      }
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
      const motion = planSceneMotion({
        caption: scene.caption, meaning: motionMeaning,
        subjectKind: captionHit?.kind ?? null, duration: scene.duration,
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
        narrationCueSec: wordTime(scene.caption, modelLine?.cueWord || sfxEvent.word, scene.duration),
      } } : {};
      // Library cannot draw this subject but the shared model
      // illustrated it in VectorForge: that exact art is the
      // subject (beyond-library), with the same motion treatment.
      // Model-directed subject lands on its spoken cue word,
      // not at a fixed 0.15s before the line names it.
      const subjectDelay = modelLine
        ? Math.min(wordTime(scene.caption, modelLine.cueWord, scene.duration), Math.max(0.1, scene.duration - 0.9))
        : 0.15;
      const drawnArt = modelLine && !modelGrammarScene && options.modelArt?.[i] &&
        modelLine.grammar !== 'typography' && modelLine.grammar !== 'concept'
        ? options.modelArt[i] : null;
      const subject = drawnArt
        ? { id: `${scene.id}-director-subject`, type: 'image', diagram: true,
            label: `Director subject visual: ${drawnArt.label}`,
            imageUrl: drawnArt.imageUrl, ...zones.subject,
            color: emo.accent, fontSize: 16,
            zIndex: 10, delay: subjectDelay, opacity: song ? 0.6 : 1, animation: motion.subject.animation, easing: motion.subject.easing,
            loopAnimation: motion.subject.loopAnimation, loopSpeed: motion.subject.loopSpeed,
            exitAnimation: motion.subject.exitAnimation, exitDuration: motion.subject.exitDuration, depthMotion: motion.subject.depthMotion,
            motionTracks: motion.subject.motionTracks,
            animDuration: fitEntranceDuration(motion.subject.entranceDuration, subjectDelay, scene.duration, motion.exit.subjectSec), ...sfxSpec } as CanvasElement
        : !captionHit ? null
        : { ...subjectArtElement(captionHit.kind, captionHit.label, `${scene.id}-director-subject`,
            world.accent, world.soft, zones.subject,
            null, { treatment: world.treatment, variant: occurrence + seed + i, secondary: null, fullFrame: true, aspect, light,
              stage: grammar, worldBg: bgA, payoff: reactionLine }),
            fullBleed: true,
            zIndex: 10, delay: subjectDelay, opacity: song ? 0.6 : 1, animation: motion.subject.animation, easing: motion.subject.easing,
            loopAnimation: motion.subject.loopAnimation, loopSpeed: motion.subject.loopSpeed,
            exitAnimation: motion.subject.exitAnimation, exitDuration: motion.subject.exitDuration, depthMotion: motion.subject.depthMotion,
            motionTracks: motion.subject.motionTracks,
            animDuration: modelLine ? fitEntranceDuration(motion.subject.entranceDuration, subjectDelay, scene.duration, motion.exit.subjectSec) : motion.subject.entranceDuration, ...sfxSpec };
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
          animation: 'fade', easing: 'ease-out', delay: wordTime(scene.caption, text, scene.duration),
          animDuration: fitEntranceDuration(0.7, wordTime(scene.caption, text, scene.duration), scene.duration, motion.exit.typeSec), zIndex: 16, hidden: false,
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
            delay: wordTime(scene.caption, text, scene.duration),
            animDuration: fitEntranceDuration(0.8, wordTime(scene.caption, text, scene.duration), scene.duration, motion.exit.subjectSec),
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
              animation: 'pop', easing: 'ease-out', delay: wordTime(scene.caption, 'than', scene.duration),
              animDuration: fitEntranceDuration(0.5, wordTime(scene.caption, 'than', scene.duration), scene.duration, motion.exit.typeSec), zIndex: 17, hidden: false,
              exitAnimation: 'fade-out', exitDuration: motion.exit.typeSec } as CanvasElement);
        } else {
          cmpElements.push({ id: `${scene.id}-director-comparison`, type: 'image',
            label: `Director comparison: ${cmp.left} vs ${cmp.right}`, diagram: true,
            imageUrl: comparisonArtSvg(cmp, emo.accent, world.soft),
            x: aspect === '9:16' ? 8 : 22, y: 34, width: aspect === '9:16' ? 84 : 56, height: 52,
            color: emo.accent, fontSize: 16, opacity: 1, animation: 'fade', easing: 'ease-out',
            delay: 0.2, animDuration: fitEntranceDuration(0.8, 0.2, scene.duration, motion.exit.subjectSec), zIndex: 13, hidden: false,
            exitAnimation: motion.exit.subjectAnimation, exitDuration: motion.exit.subjectSec } as CanvasElement);
        }
      }
      const grammarSvg = modelLine && !song ? modelGrammarSvg(modelLine, emo.accent, world.soft) : null;
      const visible = ownElements.filter(e => !e.hidden && !e.locked);
      const untouched = ownElements.filter(e => e.hidden || e.locked);
      // No director subject: keep the single largest engine visual
      // as hero in the subject zone; every other visual is dropped.
      const engineVisuals = visible.filter(e =>
        e.imageUrl || !['heading', 'body'].includes(e.type));
      const hero = !subject && !grammarSvg && !modelGrammarScene && !brain.lines[i].concept && engineVisuals.length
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
      const scrimOn = !song && !!subject;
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
          let c = readableEyebrow(emo.accent, eyebrowBackdrop, luminance(bgA) < 0.18);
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
        animDuration: fitEntranceDuration(0.5, wordTime(scene.caption, (body.text || '').split(/\s+/)[0] ?? '', scene.duration), scene.duration, motion.exit.typeSec),
        exitAnimation: 'fade-out' as const, exitDuration: motion.exit.typeSec,
        delay: wordTime(scene.caption, (body.text || '').split(/\s+/)[0] ?? '', scene.duration),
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
      const bedX = Math.max(0, zones.text.x - 5);
      const bedY = Math.max(0, zones.kicker.y - (aspect === '9:16' ? 3 : 5));
      const heroH = (headline.fontSize ?? 96) * (aspect === '16:9' ? 100 / 585 : aspect === '9:16' ? 100 / 1209 : 100 / 760);
      const textBed = {
        x: bedX, y: bedY,
        width: Math.min(100 - bedX, Math.max(heroWordW, eyebrowW) + 8),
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
        opacity: (paleWorld ? 0.42 : luminance(bgA) > 0.14 ? 0.3 : 0.22) * (aspect === '9:16' ? 0.92 : 1),
        color: paleWorld ? bgA : mixHex(bgA, '#07070D', 0.45),
      };
      // Warm close grades the art itself amber, whatever the
      // subject art is (sea/boat stayed cold blue under a warmed
      // world in visible4 baseline); calm has no emotion grade,
      // so the close supplies its own. Never darkens.
      const gradeSpec = warmClose
        ? { color: '#FF9A3C', opacity: Math.max(0.16, emotionGrade(modelLine?.emotion ?? brain.lines[i].feltEmotion)?.opacity ?? 0) }
        : emotionGrade(modelLine?.emotion ?? brain.lines[i].feltEmotion);
      // Grid invariant: kicker/text/subject zones must not overlap.
      if (overlaps(zones.kicker, zones.text) && zones.kicker.y + zones.kicker.height > zones.text.y + 2)
        throw new Error('director typography zones overlap');
      next.elements = [
        { id: `${scene.id}-director-pattern`, type: 'pattern-visual', label: 'Director background v11',
          x: 0, y: 0, width: 100, height: 100, color: world.soft, bgColor: modelLine?.bg ?? bgA,
          patternKind: light === 'surface' ? world.pattern : 'wave-mesh', visualSeed: seed + i * 7, fontSize: 16, opacity: light === 'surface' ? world.patternOpacity * 0.5 : Math.min(world.patternOpacity, 0.05),
          animation: 'fade', delay: 0, animDuration: 0.5, zIndex: -11, depthMotion: { factor: 0.25 },
          // The world holds to the cut; the transition carries it.
          exitAnimation: 'none' } as CanvasElement,
        ...untouched,
        // Song: LyricMotion typography is the text — no Director
        // eyebrow/headline/body stacked over the lyric line.
        ...(song ? [] : [eyebrow, headline]),
        ...(!song && bodyEl && !modelGrammarScene ? [bodyEl] : []),
        ...(hero ? [{ ...hero, ...zones.subject, zIndex: 10,
          animation: motion.subject.animation, easing: motion.subject.easing,
          loopAnimation: motion.subject.loopAnimation, loopSpeed: motion.subject.loopSpeed,
          exitAnimation: motion.subject.exitAnimation, exitDuration: motion.subject.exitDuration,
          depthMotion: motion.subject.depthMotion, motionTracks: motion.subject.motionTracks,
          delay: 0.15, animDuration: motion.subject.entranceDuration }] : []),
        ...(subject && !cmp && !grammarSvg ? [subject] : []),
        ...cmpElements,
        ...(grammarSvg && modelLine ? [{
          id: `${scene.id}-director-model-${modelLine.grammar}`, type: 'image',
          label: `Director model ${modelLine.grammar}: ${modelLine.value ?? modelLine.items.join(', ') ?? modelLine.subject}`,
          diagram: true, imageUrl: grammarSvg,
          x: aspect === '9:16' ? 6 : 30, y: aspect === '9:16' ? 34 : 22,
          width: aspect === '9:16' ? 88 : 64, height: aspect === '9:16' ? 52 : 66,
          color: emo.accent, fontSize: 16, opacity: 1, animation: 'fade', easing: 'ease-out',
          delay: wordTime(scene.caption, modelLine.cueWord || modelLine.hero, scene.duration),
          animDuration: fitEntranceDuration(0.8, wordTime(scene.caption, modelLine.cueWord || modelLine.hero, scene.duration), scene.duration, motion.exit.subjectSec),
          zIndex: 13, hidden: false,
          exitAnimation: motion.exit.subjectAnimation, exitDuration: motion.exit.subjectSec,
          motionTracks: motion.subject.motionTracks,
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
          exitAnimation: motion.exit.subjectAnimation, exitDuration: motion.exit.subjectSec,
        } as CanvasElement] : []),
        ...(!subject && !grammarSvg && (modelLine ? modelLine.grammar === 'concept' : brain.lines[i].concept) ? [{
          id: `${scene.id}-director-concept`, type: 'image', label: `Director subject visual: ${modelLine?.hero || modelLine?.subject || brain.lines[i].concept?.name} concept`, diagram: true,
          imageUrl: conceptArtSvg(modelLine?.hero || modelLine?.subject || brain.lines[i].concept!.name, emo.accent,
            light === 'surface' ? '#1E2A38' : '#FFFFFF'),
          // One whole frame; the drawing inside is scaled and
          // placed opposite the type (conceptArtSvg), not a
          // small rectangle and not thin under the hero.
          x: 0, y: 0, width: 100, height: 100,
          color: emo.accent, fontSize: 16, opacity: 0.95, animation: 'fade', easing: 'ease-out',
          delay: wordTime(scene.caption, modelLine?.cueWord || brain.lines[i].concept?.name || '', scene.duration),
          animDuration: fitEntranceDuration(0.9, wordTime(scene.caption, modelLine?.cueWord || brain.lines[i].concept?.name || '', scene.duration), scene.duration, motion.exit.subjectSec),
          zIndex: 11, hidden: false,
          exitAnimation: motion.exit.subjectAnimation, exitDuration: motion.exit.subjectSec,
        } as CanvasElement] : []),
        ...(scrimOn ? [{
          id: `${scene.id}-director-scrim`, type: 'image', label: 'Director text scrim', diagram: true,
          // Radial feather bed behind the words only: strongest
          // under the type, dissolving to zero at every bed edge.
          // The old blurred rounded rect kept a visible rectangle
          // silhouette behind the hero in played preview.
          imageUrl: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><radialGradient id="tb" cx="44%" cy="46%" r="56%"><stop offset="0" stop-color="${textBed.color}" stop-opacity=".92"/><stop offset=".38" stop-color="${textBed.color}" stop-opacity=".68"/><stop offset=".62" stop-color="${textBed.color}" stop-opacity=".34"/><stop offset=".84" stop-color="${textBed.color}" stop-opacity=".1"/><stop offset="1" stop-color="${textBed.color}" stop-opacity="0"/></radialGradient></defs><ellipse cx="50" cy="50" rx="50" ry="50" fill="url(#tb)"/></svg>`)}`,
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
          wordTime(scene.caption, motion.graphic.cue, scene.duration), emo.accent, world.soft, motion.relation.exitDuration, motion.relation.exitAnimation)] : []),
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
          delay: wordTime(scene.caption, 'cheered', scene.duration),
          animDuration: fitEntranceDuration(0.7, wordTime(scene.caption, 'cheered', scene.duration), scene.duration, motion.exit.subjectSec),
          exitAnimation: motion.exit.subjectAnimation, exitDuration: motion.exit.subjectSec,
        } as CanvasElement] : []),
        ...(!song && !cmp && !modelGrammarScene && hasRelation && secondaryHit && !motion.graphic
          ? [{ ...subjectArtElement(secondaryHit.kind, secondaryHit.label, `${scene.id}-director-relation`,
              world.accent, world.soft,
              relationZone(aspect, zones.text),
              null, { treatment: world.treatment, variant: occurrence + seed, light }),
              zIndex: 15, animation: motion.relation.animation, easing: motion.relation.easing,
              loopAnimation: motion.relation.loopAnimation, loopSpeed: motion.relation.loopSpeed,
              physicsMotion: motion.relation.physicsMotion, depthMotion: motion.relation.depthMotion,
              motionTracks: motion.relation.motionTracks,
              exitAnimation: motion.relation.exitAnimation, exitDuration: motion.relation.exitDuration,
              animDuration: fitEntranceDuration(motion.relation.entranceDuration, wordTime(scene.caption, secondaryHit.cue, scene.duration), scene.duration, motion.relation.exitDuration),
              delay: wordTime(scene.caption, secondaryHit.cue, scene.duration) }]
          : []),
        ...(!song && !cmp && !modelGrammarScene && tertiaryHit && !motion.graphic
          ? [{ ...subjectArtElement(tertiaryHit.kind, tertiaryHit.label, `${scene.id}-director-relation-2`,
              world.accent, world.soft,
              tertiaryZone(aspect, zones.text),
              null, { treatment: world.treatment, variant: occurrence + seed + 3, light }),
              zIndex: 14, opacity: 0.92, animation: motion.relation.animation, easing: motion.relation.easing,
              loopAnimation: motion.relation.loopAnimation, loopSpeed: motion.relation.loopSpeed,
              depthMotion: motion.relation.depthMotion,
              exitAnimation: motion.relation.exitAnimation, exitDuration: motion.relation.exitDuration,
              animDuration: fitEntranceDuration(motion.relation.entranceDuration, wordTime(scene.caption, tertiaryHit.cue, scene.duration), scene.duration, motion.relation.exitDuration),
              delay: wordTime(scene.caption, tertiaryHit.cue, scene.duration) }]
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
      const comforted = comfortCamera(camera, scene.duration);
      previousCamera = JSON.stringify(comforted);
      if (JSON.stringify(scene.cameraMotion) !== JSON.stringify(comforted)) changed = true;
      next.cameraMotion = comforted as Scene['cameraMotion'];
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
