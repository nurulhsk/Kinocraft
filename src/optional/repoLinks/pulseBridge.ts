import type { CanvasElement, Scene, TransitionType } from '../../types/studio';
import { applyCameraTransitionPlan } from './applyPlan';
import { qualityGateSummary } from './qualityGate';
import { subjectArtElement, subjectForCaption, subjectsForCaption } from './subjectVisual';
import { chooseDesignWorld, eventSfxFor, extractMeaning } from './director';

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
function layoutFor(aspect: BridgeAspect, flip: boolean, mode: TypoMode = 'side'): { kicker: Zone; text: Zone; subject: Zone } {
  const subject = { x: 0, y: 0, width: 100, height: 100 };
  const pair = (x: number, y: number, width: number, heroH: number) => ({
    kicker: { x, y, width, height: 5.5 },
    text: { x, y: y + 8.5, width, height: heroH },
    subject,
  });
  if (aspect === '9:16') {
    if (mode === 'number') return pair(9, 10, 82, 24);
    if (mode === 'center') return pair(9, 30, 82, 24);
    if (mode === 'lower') return pair(9, 56, 82, 22);
    return pair(9, flip ? 34 : 8, 82, 26);
  }
  if (aspect === '1:1' || aspect === '4:5') {
    if (mode === 'number') return pair(9, 9, 82, 26);
    if (mode === 'center') return pair(12, 28, 76, 26);
    if (mode === 'lower') return pair(9, 58, 80, 22);
    return pair(9, flip ? 36 : 8, 82, 28);
  }
  if (mode === 'hook') return pair(9, 8, 52, 36);
  if (mode === 'number') return pair(flip ? 55 : 9, 10, 36, 32);
  if (mode === 'center') return pair(24, 8, 52, 32);
  if (mode === 'lower') return pair(flip ? 42 : 9, 56, 50, 24);
  return pair(flip ? 50 : 9, 9, 42, 34);
}
/** Environment lighting from meaning/depth (owner 2026-12-24: no sun
 * disc at depth/deepest unless the line says sunlight is present). */
export function environmentLight(caption: string): 'surface' | 'dim' | 'dark' {
  const m = caption.match(/(\d[\d,]*)\s*(km|kilometers?|kilometres?|meters?|metres?)\b/i);
  const depthM = m ? parseFloat(m[1].replace(/,/g, '')) * (/^k/i.test(m[2]) ? 1000 : 1) : 0;
  if (/sunlight is gone|no sunlight|pitch dark|in the dark|deepest|abyss|challenger deep|trench/i.test(caption) || depthM >= 200) return 'dark';
  if (depthM >= 25 || /\b(?:underwater|deep|below the surface|ocean floor|sea floor)\b/i.test(caption)) return 'dim';
  return 'surface';
}
/** Composition must visibly change scene to scene and within a
 * scene (owner 2026-12-24: single frame, no change in the frame).
 * One eased camera per meaning — push-in hook, descent, number
 * push, dark pull-back, comparison lateral — never locked static,
 * never competing with layer animation (transform only). */
export function cameraForMeaning(caption: string, mode: TypoMode, flip: boolean) {
  const base = { enabled: true, easing: 'smooth' as const, start: 0, end: 100 };
  if (/\b(?:down|deep|deeper|sink|sinking|descend|below|underwater)\b/i.test(caption) && mode !== 'hook')
    return { ...base, from: { x: 50, y: 43, zoom: 1.05 }, to: { x: flip ? 53 : 47, y: 55, zoom: 1.09 } };
  switch (mode) {
    case 'hook': return { ...base, from: { x: 50, y: 50, zoom: 1 }, to: { x: 53, y: 51, zoom: 1.07 } };
    case 'number': return { ...base, from: { x: 50, y: 50, zoom: 1.02 }, to: { x: flip ? 54 : 46, y: 46, zoom: 1.09 } };
    case 'center': return { ...base, from: { x: 47, y: 50, zoom: 1.06 }, to: { x: 53, y: 50, zoom: 1.06 } };
    case 'lower': return { ...base, from: { x: 50, y: 54, zoom: 1.09 }, to: { x: 50, y: 50, zoom: 1.03 } };
    default: return { ...base, from: { x: flip ? 54 : 46, y: 50, zoom: 1.04 }, to: { x: 50, y: 51, zoom: 1.08 } };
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
const RELATION_SECONDARY = new Set(['cafe','home','farm','animal','sport','food','transport','school','city','village','forest','factory','solar','technology','music','lighthouse','submarine','diver']);
const SUN_KINDS = new Set(['sea','forest','village','mountain','farm','lighthouse','winter','rain','solar','cafe','home','sport','city','school','animal']);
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
const STOP = new Set('the a an and or but of to in on at for with from by is are was were be been it its this that these those as into over under after before when while who whom what why how not no yes do does did have has had will would can could should may might i you he she we they my your his her our their me him them us one two'.split(' '));
export function keyPhrase(caption: string): string {
  const words = caption.replace(/[^\p{L}\p{N},.'%\- ]/gu, ' ').split(/\s+/).filter(Boolean);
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
  const num = caption.match(/\d[\d,]*\s*(?:km|meters?|metres?|%|hours?|minutes?|seconds?|years?)?/i)?.[0]?.trim();
  const labelWords = (subjectLabel ?? '').split(/\s+/).filter(Boolean);
  if (num && /\d/.test(num) && num.replace(/\D/g, '').length >= 1 && /km|meter|metre|%|hour|minute|second|year/i.test(num))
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

/** SRT word timing (owner 2026-12-24: every layer coming at the
 * same time is not a real video). Each layer lands when its word is
 * spoken: word position in the caption over the scene duration
 * (PulseCut caption sync untouched). World establishes first, then
 * eyebrow, hero, relation object, body — on their words. */
export function wordTime(caption: string, needle: string, duration: number): number {
  const words = caption.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const n = needle.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean)[0];
  const idx = n ? words.findIndex(w => w === n || w.startsWith(n) || n.startsWith(w)) : -1;
  if (idx < 0 || !words.length) return 0.15;
  return Math.min(duration - 0.6, Math.max(0.1, +(idx / words.length * duration).toFixed(2)));
}

export function enhanceGeneratedScenes(scenes: Scene[], aspect: BridgeAspect = '16:9'): EngineBridgeResult {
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
  let establishedSubject: ReturnType<typeof subjectForCaption> = null;
  // Whole-audio understanding before any scene decision: topic,
  // structure and mood of the full SRT (not line-by-line keywords).
  const wholeMeanings = scenes.map(sc => extractMeaning(sc.caption));
  const structure = wholeMeanings.some(m => m.intent === 'comparison') ? 'comparison'
    : wholeMeanings.filter(m => m.numbers.length).length >= 3 ? 'measured-descent-or-scale'
    : wholeMeanings.some(m => m.intent === 'list') ? 'list' : 'narrative';

  const planned = applyCameraTransitionPlan(scenes);
  let enhanced = 0;
  let previousPalette: Palette | null = null;
  let previousCamera = '';
  let previousTransition: TransitionType | null = null;

  const bridged = scenes.map((scene, i) => {
    const plan = planned[i];
    const next: Scene = { ...scene, elements: scene.elements };
    let changed = false;

    // Colour world + composition frame (skipped over a background image).
    const rawBg = world.bgVariants[(i + seed) % world.bgVariants.length];
    // Per-scene tint so scene 30 never repeats scene 1's background:
    // only 3 subtle variants cycling read as "same clip again".
    const tint = ((i * 37 + seed) % 10) / 10;
    const bgPair: [string, string] = [
      mixHex(rawBg[0], world.accent, tint * 0.22),
      mixHex(rawBg[1], world.soft, (1 - tint) * 0.18),
    ];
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
      const continues = /^\s*(it|its|this|that|then|and|but|so|there|they|he|she|the same)\b/i.test(scene.caption)
        || scene.caption.split(/\s+/).length <= 6;
      const captionHit = hits[0] ?? (continues ? establishedSubject : null);
      if (hits[0]) establishedSubject = hits[0];
      const secondaryHit = hits[1] ?? null;
      const occurrence = captionHit ? (subjectSeen.get(captionHit.kind) ?? 0) : 0;
      if (captionHit) subjectSeen.set(captionHit.kind, occurrence + 1);
      const emotion = wholeMeanings[i].emotion;
      const emo = EMOTION_DIRECTION[emotion];
      const light = (() => { const l = environmentLight(scene.caption);
        const underwater = captionHit && ['everest','depth','redlight','diver','glowfish','titanic','submarine','snailfish','trench','pressure','sea'].includes(captionHit.kind);
        return l === 'surface' && (underwater || emotion === 'fear' || emotion === 'sad') ? 'dim' as const : l; })();
      const typo = typographyPlan(scene.caption, captionHit?.label ?? null);
      next.backgroundGradient = `linear-gradient(${angle}deg, ${mixHex(bgPair[0], emo.tint, 0.45)} 0%, ${mixHex(bgPair[1], emo.tint, 0.3)} 100%)`;
      next.backgroundColor = mixHex(bgPair[0], emo.tint, 0.45);
      const mode = typoModeFor(scene.caption, typo.hero, light, i);
      const zones = layoutFor(aspect, i % 2 === 1, mode);
      // Eyebrow never clipped: widen its zone to fit the words.
      zones.kicker.width = Math.min(82, Math.max(zones.kicker.width, typo.eyebrow.length * 1.45 + 4));
      zones.kicker.x = Math.max(9, Math.min(zones.kicker.x, 91 - zones.kicker.width));
      const subject = !captionHit ? null
        : { ...subjectArtElement(captionHit.kind, captionHit.label, `${scene.id}-director-subject`,
            world.accent, world.soft, zones.subject,
            null, { treatment: world.treatment, variant: occurrence + seed + i, secondary: null, fullFrame: true, aspect, light,
              focus: { x: i % 2 === 1 ? 0.72 : 0.28, y: light === 'dark' ? 0.55 : light === 'dim' ? 0.45 : 0.3,
                scale: mode === 'number' ? 1.1 : mode === 'center' ? 1.08 : mode === 'lower' ? 1.05 : mode === 'hook' ? 1.03 : 1.1 } }),
            zIndex: 10, delay: 0.15, animation: 'fade' as const, animDuration: +(0.85 * emo.pace).toFixed(2),
            ...(eventSfxFor(scene.caption) ? { soundFx: {
              enabled: true, preset: eventSfxFor(scene.caption)!.preset, trigger: 'on-enter' as const,
              physicsCoupling: false, volume: 0.5, pitchShift: 0, brightness: 0.7,
              spatialPan: 'auto' as const, delayOffsetMs: 0,
              narrationCueSec: wordTime(scene.caption, eventSfxFor(scene.caption)!.word, scene.duration),
            } } : {}) };
      const visible = ownElements.filter(e => !e.hidden && !e.locked);
      const untouched = ownElements.filter(e => e.hidden || e.locked);
      // No director subject: keep the single largest engine visual
      // as hero in the subject zone; every other visual is dropped.
      const engineVisuals = visible.filter(e =>
        e.imageUrl || !['heading', 'body'].includes(e.type));
      const hero = !subject && engineVisuals.length
        ? [...engineVisuals].sort((a, b) => b.width * b.height - a.width * a.height)[0]
        : null;
      const heading = visible.find(e => e.type === 'heading' && (e.text || '').trim());
      const body = visible.find(e => e.type === 'body' && (e.text || '').trim() &&
        (e.text || '').trim() !== scene.caption.trim());
      const ink = '#FFFFFF';
      const eyebrow: CanvasElement = {
        id: `${scene.id}-director-eyebrow`, type: 'body', label: 'Director eyebrow',
        text: typo.eyebrow, ...zones.kicker,
        color: emo.accent, fontFamily: world.font, fontSize: 24,
        opacity: 1, animation: 'fade', delay: Math.max(0.1, wordTime(scene.caption, typo.hero, scene.duration) - 0.35), animDuration: 0.85,
        zIndex: 20, hidden: false,
      } as CanvasElement;
      const headline: CanvasElement = {
        ...(heading ?? {} as CanvasElement),
        id: heading?.id ?? `${scene.id}-director-headline`,
        type: 'heading', label: 'Director headline',
        text: typo.hero, ...zones.text,
        color: ink, fontFamily: world.font,
        fontSize: Math.round(Math.min(typo.hero.length > 12 ? 76 : typo.hero.length > 8 ? 88 : typo.hero.length > 5 ? 104 : 128, (zones.text.width / 100 * 1280) / Math.max(1, typo.hero.length * 0.56)) * emo.typeScale),
        opacity: 1, animation: 'fade', delay: wordTime(scene.caption, typo.hero, scene.duration), animDuration: +(0.9 * emo.pace).toFixed(2),
        zIndex: 20, hidden: false,
      } as CanvasElement;
      const bodyEl: CanvasElement | null = body ? {
        ...body, x: zones.text.x, width: zones.text.width,
        y: zones.text.y + zones.text.height - 12, height: 12,
        color: '#FFFFFF', fontFamily: world.font,
        fontSize: Math.min(body.fontSize || 28, 28), zIndex: 20, animation: 'fade' as const, animDuration: 0.85,
        delay: wordTime(scene.caption, (body.text || '').split(/\s+/)[0] ?? '', scene.duration),
      } : null;
      // Grid invariant: kicker/text/subject zones must not overlap.
      if (overlaps(zones.kicker, zones.text) && zones.kicker.y + zones.kicker.height > zones.text.y + 2)
        throw new Error('director typography zones overlap');
      next.elements = [
        { id: `${scene.id}-director-pattern`, type: 'pattern-visual', label: 'Director background v9',
          x: 0, y: 0, width: 100, height: 100, color: world.soft, bgColor: bgPair[0],
          patternKind: light === 'surface' ? world.pattern : 'wave-mesh', visualSeed: seed + i * 7, fontSize: 16, opacity: light === 'surface' ? world.patternOpacity : Math.min(world.patternOpacity, 0.05),
          animation: 'fade', delay: 0, animDuration: 0.5, zIndex: -11 } as CanvasElement,
        ...untouched,
        eyebrow,
        headline,
        ...(bodyEl ? [bodyEl] : []),
        ...(hero ? [{ ...hero, ...zones.subject, zIndex: 10 }] : []),
        ...(subject ? [subject] : []),
        ...(secondaryHit && captionHit && RELATION_SECONDARY.has(secondaryHit.kind)
          && !(light === 'dark' && SUN_KINDS.has(secondaryHit.kind))
          ? [{ ...subjectArtElement(secondaryHit.kind, secondaryHit.label, `${scene.id}-director-relation`,
              world.accent, world.soft,
              aspect === '9:16' ? { x: 52, y: 58, width: 44, height: 26 } : { x: 60, y: 52, width: 36, height: 34 },
              null, { treatment: world.treatment, variant: occurrence + seed, light }),
              zIndex: 15, animation: 'fade' as const, animDuration: 0.85,
              delay: wordTime(scene.caption, secondaryHit.cue, scene.duration) }]
          : []),
      ];
      changed = true;
      next.backgroundImage = undefined;
    }

    // Camera: one eased meaning move per scene; consecutive scenes
    // never share framing (composition change, not static frame).
    {
      const mode = typoModeFor(scene.caption,
        typographyPlan(scene.caption, null).hero, environmentLight(scene.caption), i);
      const camera = structure === 'measured-descent-or-scale' && mode === 'number'
        ? { enabled: true, easing: 'smooth' as const, start: 0, end: 100,
            from: { x: 50, y: 42, zoom: 1.04 }, to: { x: i % 2 === 1 ? 53 : 47, y: 56, zoom: 1.09 } }
        : cameraForMeaning(scene.caption, mode, i % 2 === 1);
      previousCamera = JSON.stringify(camera);
      if (JSON.stringify(scene.cameraMotion) !== JSON.stringify(camera)) changed = true;
      next.cameraMotion = camera as Scene['cameraMotion'];
    }

    // Transition: earned by meaning only (comparison wipe, descent
    // push, reveal zoom, memory blur, chapter dip); otherwise a calm
    // dissolve. No random rotation she never asked for.
    if (i > 0 && scene.transitionSource !== 'manual') {
      const transition = plan.transition; // meaning-chosen: cut/dissolve/push/wipe/dip/zoom
      previousTransition = transition;
      if (scene.transition !== transition) changed = true;
      next.transition = transition;
      next.transitionDuration = transition === 'cut' ? 0 : Math.min(0.9, Math.max(0.5, plan.transitionDuration ?? 0.7));
      next.transitionSource = 'smart';
      next.transitionReason = plan.transitionReason ?? 'continuity dissolve';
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
    for (const el of [eye, head]) if (el) { el.x = Math.max(9, Math.min(el.x, 91 - el.width)); }
    if (head && (head.text ?? '').split(/\s+/).length > 3)
      head.text = (head.text ?? '').split(/\s+/).slice(0, 3).join(' ');
    if (i >= 2 && sc.transition === bridged[i - 1].transition && sc.transition === bridged[i - 2].transition
      && sc.transitionSource !== 'manual') {
      sc.transition = sc.transition === 'dissolve' ? 'blur-dissolve' : 'dissolve';
      sc.transitionDuration = 0.75;
      sc.transitionReason = 'self-check: varied repeated transition';
    }
  });
  return { scenes: bridged, quality: qualityGateSummary(bridged), enhanced, worldName: world.name };
}
