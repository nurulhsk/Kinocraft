import type { CanvasElement, Scene, TransitionType } from '../../types/studio';
import { applyCameraTransitionPlan } from './applyPlan';
import { qualityGateSummary } from './qualityGate';
import { illustrationSubject, subjectArtElement, subjectForCaption } from './subjectVisual';
import { chooseDesignWorld } from './director';
import { keywordAnchor, storyboardShots } from './repoCapabilities';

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
const TRANSITION_CYCLE: TransitionType[] = ['dissolve', 'slide', 'zoom', 'wipe', 'blur-dissolve', 'slide-up'];

function paletteFor(scene: Scene, index: number, previous: Palette | null): Palette {
  const meaning = MEANING_PALETTE.find(([rx]) => rx.test(scene.caption))?.[1];
  let pick = PALETTES[(meaning ?? index) % PALETTES.length];
  if (previous && pick.gradient === previous.gradient)
    pick = PALETTES[(PALETTES.indexOf(pick) + 1) % PALETTES.length];
  return pick;
}

function varietyLayers(scene: Scene, index: number, palette: Palette): CanvasElement[] {
  const base = {
    color: palette.accent, fontSize: 30, opacity: 1,
    animation: 'fade' as const, delay: 0, animDuration: 0.5, zIndex: -10,
  };
  const num = String(index + 1).padStart(2, '0');
  const ghost = (x: number, y: number): CanvasElement => ({
    ...base, id: `${scene.id}-repo-variety-num`, type: 'heading',
    label: 'Repo variety number', x, y, width: 26, height: 20,
    text: num, fontSize: 120, opacity: 0.16, zIndex: -9,
  });
  const shape = (
    id: string, shapeKind: CanvasElement['shapeKind'],
    x: number, y: number, width: number, height: number, opacity: number,
  ): CanvasElement => ({
    ...base, id: `${scene.id}-repo-variety-${id}`, type: 'shape',
    label: 'Repo variety frame', shapeKind, x, y, width, height, opacity,
  });
  switch (index % 5) {
    case 0: return [shape('rail', 'rect', 0, 0, 1.6, 100, 0.95), ghost(76, 8)];
    case 1: return [shape('band', 'rect', 0, 0, 100, 2.2, 0.95), shape('orb', 'circle', 84, 74, 22, 30, 0.22)];
    case 2: return [shape('band', 'rect', 0, 97.8, 100, 2.2, 0.95), ghost(2, 76)];
    case 3: return [shape('rail', 'rect', 98.4, 0, 1.6, 100, 0.95), shape('orb', 'circle', -6, -8, 22, 30, 0.22)];
    default: return [
      shape('bar-a', 'rect', 0, 6, 18, 1.6, 0.9),
      shape('bar-b', 'rect', 82, 92, 18, 1.6, 0.9),
      ghost(76, 72),
    ];
  }
}

export function enhanceGeneratedScenes(scenes: Scene[]): EngineBridgeResult {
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
    const bgPair = world.bgVariants[(i + seed) % world.bgVariants.length];
    const palette: Palette = { base: bgPair[0], gradient: `linear-gradient(150deg, ${bgPair[0]} 0%, ${bgPair[1]} 100%)`, accent: world.accent, soft: world.soft };
    previousPalette = palette;
    const ownElements = scene.elements.filter(e => !e.label.startsWith('Repo variety') && !e.label.startsWith('Director '));
    if (!scene.backgroundImage) {
      if (next.backgroundType !== 'gradient' || next.backgroundGradient !== palette.gradient) changed = true;
      next.backgroundType = 'gradient';
      next.backgroundColor = palette.base;
      next.backgroundGradient = palette.gradient;
      // Subject visual: only when the engine gave no visual of
      // its own, so the picture matches the script line.
      // Mismatched engine illustration (forest line, ocean art)
      // is replaced by the script subject; matched art is kept.
      const captionSubject = subjectForCaption(scene.caption)?.kind;
      const mismatched = captionSubject
        ? ownElements.filter(e => {
            const shown = illustrationSubject(e.label);
            return shown !== null && shown !== captionSubject;
          })
        : [];
      const keptElements = mismatched.length
        ? ownElements.filter(e => !mismatched.includes(e))
        : ownElements;
      const hasVisual = keptElements.some(e =>
        e.imageUrl || (e.label !== 'Topic icon' &&
          !['heading', 'body', 'shape', 'caption'].includes(e.type)));
      const captionHit = subjectForCaption(scene.caption);
      const occurrence = captionHit ? (subjectSeen.get(captionHit.kind) ?? 0) : 0;
      if (captionHit) subjectSeen.set(captionHit.kind, occurrence + 1);
      // Meaning object always visible in PulseCut output (owner:
      // director must be in the main engine, not aside): foreground,
      // world treatment + variant, even over engine art.
      const subject = !captionHit ? null
        : { ...subjectArtElement(captionHit.kind, captionHit.label, `${scene.id}-director-subject`,
            world.accent, world.soft,
            mismatched.length > 0 ? { x: 8, y: 10, width: 84, height: 68 } : { x: 62, y: 36, width: 32, height: 42 },
            null, { treatment: world.treatment, variant: occurrence + seed }), zIndex: 20, delay: Math.min(keywordAnchor(scene.caption, scene.duration).atSec, Math.max(0, scene.duration - 0.8)) };
      next.elements = [
        { id: `${scene.id}-director-pattern`, type: 'pattern-visual', label: `Director background: ${world.name}`,
          x: 0, y: 0, width: 100, height: 100, color: world.soft, bgColor: bgPair[0],
          patternKind: world.pattern, fontSize: 16, opacity: world.patternOpacity,
          animation: 'fade', delay: 0, animDuration: 0.5, zIndex: -11 } as CanvasElement,
        { id: `${scene.id}-director-kicker`, type: 'callout', label: 'Director kicker',
          text: captionHit?.label ?? world.name, x: 6, y: 5, width: 38, height: 7,
          color: world.kicker === 'plain' ? world.accent : '#1B1B2F',
          bgColor: world.kicker === 'plain' ? bgPair[0] : world.accent,
          fontFamily: world.font, fontSize: 19, opacity: 1,
          animation: world.motion.card, delay: 0.05, animDuration: world.motion.duration, zIndex: 4 } as CanvasElement,
        ...varietyLayers(scene, i, palette),
        ...keptElements.filter(e => !(subject && e.label === 'Topic icon')).map(e => {
          const recoloured = e.label === 'Accent line' || e.type === 'vector-icon'
            ? { ...e, color: palette.accent }
            : e.type === 'heading' || e.type === 'body'
              ? { ...e, color: world.ink, fontFamily: world.font }
              : e;
          // Make room for the subject panel beside wide text.
          return subject && (e.type === 'heading' || e.type === 'body') &&
            e.width > 55 && e.x < 30
            ? { ...recoloured, width: 48 }
            : recoloured;
        }),
        ...(subject ? [subject] : []),
      ];
      changed = true;
    } else {
      next.elements = ownElements;
    }

    // Camera: meaning plan, flipped when it repeats the last move.
    if (plan.cameraMotion) {
      let camera = plan.cameraMotion;
      if (JSON.stringify(camera) === previousCamera && camera.enabled) {
        camera = {
          ...camera,
          from: { ...camera.to, x: 100 - camera.to.x },
          to: { ...camera.from, x: 100 - camera.from.x },
        };
      }
      previousCamera = JSON.stringify(camera);
      if (JSON.stringify(scene.cameraMotion) !== JSON.stringify(camera)) changed = true;
      next.cameraMotion = camera;
    }

    // Transition: earned plan, rotated when it repeats; manual kept.
    if (i > 0 && scene.transitionSource !== 'manual') {
      let transition = plan.transition;
      if (transition === previousTransition || transition === 'cut')
        transition = TRANSITION_CYCLE[i % TRANSITION_CYCLE.length];
      if (transition === previousTransition)
        transition = TRANSITION_CYCLE[(i + 1) % TRANSITION_CYCLE.length];
      previousTransition = transition;
      if (scene.transition !== transition) changed = true;
      next.transition = transition;
      next.transitionDuration = plan.transitionDuration ?? scene.transitionDuration ?? 0.55;
      next.transitionSource = 'smart';
      next.transitionReason = `repo-tools variety: ${transition} into scene ${i + 1}`;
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
  return { scenes: bridged, quality: qualityGateSummary(bridged), enhanced, worldName: world.name };
}
